import json
import os
import re
import threading
import urllib.parse
import urllib.request
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from recommender import analyze_playlist, fetch_track_artwork, load_engine

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")

_PRELOAD_STATE = {"ready": False, "error": None}
_FULL_SONG_CACHE: dict[tuple[str, str], dict[str, str]] = {}
_YT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Accept-Language": "en-US,en;q=0.9",
}


def _preload_worker():
    try:
        load_engine()
        _PRELOAD_STATE["ready"] = True
    except Exception as exc:
        _PRELOAD_STATE["error"] = str(exc)


class AnalyzeRequest(BaseModel):
    playlist_url: str = Field(..., min_length=5, description="Public Spotify playlist URL or URI")
    strict_language: bool = Field(default=True, description="Filter recommendations by dominant playlist language")


@asynccontextmanager
async def lifespan(app: FastAPI):
    thread = threading.Thread(target=_preload_worker, daemon=True)
    thread.start()
    yield


app = FastAPI(
    title="Song Recommendation System",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def disable_static_cache(request: Request, call_next):
    response = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
    return response


@app.get("/api/health")
def health_check():
    if _PRELOAD_STATE["error"]:
        raise HTTPException(status_code=500, detail=f"Model artifacts unavailable: {_PRELOAD_STATE['error']}")
    if not _PRELOAD_STATE["ready"]:
        return {"status": "warming_up"}
    try:
        catalog, nn_model = load_engine()
        return {
            "status": "ready",
            "catalog_size": int(len(catalog["df"])),
            "feature_dim": int(catalog["hybrid_features"].shape[1]),
            "model_type": type(nn_model).__name__,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Model artifacts unavailable: {exc}")


@app.post("/api/analyze")
def analyze_endpoint(payload: AnalyzeRequest):
    try:
        return analyze_playlist(
            playlist_url=payload.playlist_url,
            strict_language=payload.strict_language,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error analyzing playlist: {exc}")


def _clean_song_query(song: str, artist: str) -> tuple[str, str, list[str]]:
    clean_song = re.sub(r"\([^)]*\)|\[[^\]]*\]", "", song).split(" - ")[0].strip()
    clean_artist = artist.split(",")[0].strip()
    song_words = [w for w in re.findall(r"[a-z0-9]+", clean_song.lower()) if len(w) >= 2]
    return clean_song, clean_artist, song_words


def _search_itunes_preview(
    song_words: list[str],
    queries: list[str],
    require_piano: bool = False,
) -> tuple[str, str, str]:
    """Search iTunes for a matching 30s audio preview."""
    for q in queries:
        try:
            url = "https://itunes.apple.com/search?" + urllib.parse.urlencode(
                {"term": q, "entity": "song", "limit": 8}
            )
            req = urllib.request.Request(url, headers={"User-Agent": "SongRecommendationSystem/1.0"})
            with urllib.request.urlopen(req, timeout=2.5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except Exception:
            continue

        for item in data.get("results", []) or []:
            prev_url = item.get("previewUrl") or ""
            if not prev_url:
                continue
            t_name = str(item.get("trackName") or "")
            a_name = str(item.get("artistName") or "")
            c_name = str(item.get("collectionName") or "")
            combined = f"{t_name} {a_name} {c_name}".lower()

            if require_piano and "piano" not in combined:
                continue

            title_low = t_name.lower()
            matched_words = sum(1 for w in song_words if w in title_low)
            title_ok = (len(song_words) == 0) or (matched_words >= max(1, (len(song_words) + 1) // 2))
            if title_ok:
                return prev_url, t_name, a_name

    return "", "", ""


def _is_youtube_embeddable(video_id: str) -> bool:
    try:
        watch_url = f"https://www.youtube.com/watch?v={urllib.parse.quote(video_id)}"
        req = urllib.request.Request(watch_url, headers=_YT_HEADERS)
        with urllib.request.urlopen(req, timeout=3.5) as resp:
            html = resp.read().decode("utf-8", errors="replace")
        match = re.search(r'"playableInEmbed":(true|false)', html)
        return bool(match and match.group(1) == "true")
    except Exception:
        return False


def _search_youtube_embeddable(clean_song: str, clean_artist: str) -> tuple[str, str]:
    """Find the top embeddable full-song YouTube video ID and title."""
    queries = [
        f"{clean_song} {clean_artist} official audio".strip(),
        f"{clean_song} {clean_artist} lyrics".strip(),
    ]
    seen_ids: set[str] = set()

    for q in queries:
        try:
            url = "https://www.youtube.com/results?" + urllib.parse.urlencode({"search_query": q})
            req = urllib.request.Request(url, headers=_YT_HEADERS)
            with urllib.request.urlopen(req, timeout=4.5) as resp:
                html = resp.read().decode("utf-8", errors="replace")
        except Exception:
            continue

        match = re.search(r"var ytInitialData = (\{.*?\});</script>", html)
        candidates: list[tuple[str, str]] = []
        if match:
            try:
                data = json.loads(match.group(1))
                stack = [data]
                while stack and len(candidates) < 6:
                    node = stack.pop()
                    if isinstance(node, dict):
                        vr = node.get("videoRenderer")
                        if isinstance(vr, dict) and vr.get("videoId"):
                            vid = str(vr["videoId"])
                            title = "".join(
                                r.get("text", "") for r in (vr.get("title") or {}).get("runs", [])
                            )
                            if vid not in seen_ids:
                                seen_ids.add(vid)
                                candidates.append((vid, title))
                        else:
                            for v in node.values():
                                if isinstance(v, (dict, list)):
                                    stack.append(v)
                    elif isinstance(node, list):
                        stack.extend(reversed(node))
            except Exception:
                candidates = []

        if not candidates:
            for vid in re.findall(r'"videoId":"([a-zA-Z0-9_-]{11})"', html):
                if vid not in seen_ids:
                    seen_ids.add(vid)
                    candidates.append((vid, f"{clean_song} {clean_artist}".strip()))
                    if len(candidates) >= 4:
                        break

        for vid, title in candidates[:4]:
            if _is_youtube_embeddable(vid):
                return vid, title

    return "", ""


@app.get("/api/piano-version")
def find_piano_version(song: str, artist: str = ""):
    """Find a 30s audio preview of a piano cover for the selected playlist song."""
    clean_song, clean_artist, song_words = _clean_song_query(song, artist)
    if not clean_song:
        return {"piano_preview_url": "", "piano_track_name": "", "piano_artist_name": ""}

    prev_url, t_name, a_name = _search_itunes_preview(
        song_words,
        [f"{clean_song} {clean_artist} piano".strip(), f"{clean_song} piano cover"],
        require_piano=True,
    )
    return {
        "piano_preview_url": prev_url,
        "piano_track_name": t_name,
        "piano_artist_name": a_name,
    }


@app.get("/api/full-song")
def find_full_song(song: str, artist: str = ""):
    """Resolve an embeddable full-length YouTube stream and original 30s preview fallback."""
    clean_song, clean_artist, song_words = _clean_song_query(song, artist)
    if not clean_song:
        return {"youtube_video_id": "", "youtube_title": "", "preview_url": ""}

    cache_key = (clean_song.lower(), clean_artist.lower())
    if cache_key in _FULL_SONG_CACHE:
        return _FULL_SONG_CACHE[cache_key]

    vid, yt_title = _search_youtube_embeddable(clean_song, clean_artist)
    prev_url, _, _ = _search_itunes_preview(
        song_words,
        [f"{clean_song} {clean_artist}".strip(), clean_song],
        require_piano=False,
    )

    result = {
        "youtube_video_id": vid,
        "youtube_title": yt_title,
        "preview_url": prev_url,
    }
    if len(_FULL_SONG_CACHE) > 500:
        _FULL_SONG_CACHE.clear()
    _FULL_SONG_CACHE[cache_key] = result
    return result


@app.get("/api/track-artwork")
def track_artwork_endpoint(track_id: str = "", song: str = "", artist: str = ""):
    """Fetch album artwork URL via Spotify public oEmbed or iTunes fallback."""
    return {"image_url": fetch_track_artwork(track_id=track_id, song=song, artist=artist)}


if os.path.isdir(STATIC_DIR):
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def serve_index():
    index_path = os.path.join(STATIC_DIR, "index.html")
    if not os.path.isfile(index_path):
        raise HTTPException(status_code=404, detail="Frontend index.html not found.")
    return FileResponse(index_path)


if __name__ == "__main__":
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    uvicorn.run("server:app", host=host, port=port, reload=False)
