import json
import os
import re
import threading
import time
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
import spotipy
from langdetect import DetectorFactory, detect
from spotipy.exceptions import SpotifyException
from spotipy.oauth2 import SpotifyClientCredentials

DetectorFactory.seed = 42

SPOTIPY_CLIENT_ID = os.environ.get("SPOTIPY_CLIENT_ID", "2ca5c62faf92456c9a5e87815aac3946")
SPOTIPY_CLIENT_SECRET = os.environ.get("SPOTIPY_CLIENT_SECRET", "f0c2dd473bb7431a9cb34e55051e8c17")

_BASE_DIR = os.path.dirname(os.path.abspath(__file__))

_ENGINE_CACHE: Optional[Tuple[Dict[str, Any], Any]] = None
_ENGINE_LOCK = threading.Lock()
_SPOTIFY_COOLDOWN_UNTIL = 0.0
_PLAYLIST_CACHE: Dict[str, Tuple[float, Dict[str, Any], List[Dict[str, Any]]]] = {}
_PLAYLIST_CACHE_TTL = 300.0
_ARTWORK_CACHE: Dict[str, str] = {}
_ARTWORK_LOCK = threading.Lock()


def create_spotify_client() -> spotipy.Spotify:
    """Create a Spotipy client with bounded timeouts and no multi-hour 429 sleep retries."""
    return spotipy.Spotify(
        auth_manager=SpotifyClientCredentials(
            client_id=SPOTIPY_CLIENT_ID,
            client_secret=SPOTIPY_CLIENT_SECRET,
            requests_timeout=6,
        ),
        requests_timeout=6,
        retries=0,
        status_retries=0,
        status_forcelist=(),
        backoff_factor=0,
    )


def _mark_rate_limited(exc: Exception) -> bool:
    """Record a temporary cooldown if Spotify rejected requests with HTTP 429."""
    global _SPOTIFY_COOLDOWN_UNTIL
    status = getattr(exc, "http_status", None)
    msg = str(exc).lower()
    if status == 429 or "rate/request limit" in msg or "429" in msg:
        _SPOTIFY_COOLDOWN_UNTIL = time.time() + 900.0
        return True
    return status in (401, 403)


def _fetch_playlist_via_embed(playlist_id: str) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Fallback loader using Spotify's public embed metadata when API quotas are exhausted."""
    url = f"https://open.spotify.com/embed/playlist/{playlist_id}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
    )
    with urllib.request.urlopen(req, timeout=8) as resp:
        html = resp.read().decode("utf-8", errors="replace")

    match = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html)
    if not match:
        raise ValueError("Spotify embed metadata not found for this playlist.")

    data = json.loads(match.group(1))
    entity = (
        data.get("props", {})
        .get("pageProps", {})
        .get("state", {})
        .get("data", {})
        .get("entity", {})
    )
    track_list = entity.get("trackList") or []
    if not track_list:
        raise ValueError(
            "Could not read tracks from this playlist. Make sure it is a user-created Public playlist."
        )

    cover_sources = (entity.get("visualIdentity") or {}).get("image") or (
        (entity.get("coverArt") or {}).get("sources") or []
    )
    images = [{"url": src.get("url", "")} for src in cover_sources if src.get("url")]

    playlist_meta = {
        "name": entity.get("name") or entity.get("title") or "Your Playlist",
        "images": images,
        "owner": {"display_name": entity.get("subtitle") or ""},
    }

    items: List[Dict[str, Any]] = []
    for tr in track_list:
        title = (tr.get("title") or "").strip()
        if not title:
            continue
        uri = tr.get("uri") or ""
        tid = uri.split(":")[-1] if ":" in uri else ""
        subtitle = (tr.get("subtitle") or "").strip()
        artist_names = [a.strip() for a in subtitle.split(",") if a.strip()] or ["Unknown Artist"]
        preview_url = ((tr.get("audioPreview") or {}).get("url")) or ""
        items.append(
            {
                "track": {
                    "id": tid,
                    "name": title,
                    "artists": [{"name": a} for a in artist_names],
                    "popularity": 60,
                    "preview_url": preview_url,
                    "album": {"images": []},
                }
            }
        )

    return playlist_meta, items


def load_engine(
    catalog_path: Optional[str] = None,
    model_path: Optional[str] = None,
) -> Tuple[Dict[str, Any], Any]:
    """Load and cache the Hugging Face catalog and NearestNeighbors model."""
    global _ENGINE_CACHE
    if _ENGINE_CACHE is not None and catalog_path is None and model_path is None:
        return _ENGINE_CACHE

    with _ENGINE_LOCK:
        if _ENGINE_CACHE is not None and catalog_path is None and model_path is None:
            return _ENGINE_CACHE

        cat_file = catalog_path or os.path.join(_BASE_DIR, "hf_catalog.pkl")
        mod_file = model_path or os.path.join(_BASE_DIR, "hf_model.pkl")

        catalog = joblib.load(cat_file)
        model = joblib.load(mod_file)

        df = catalog["df"]
        df = df.loc[:, ~df.columns.duplicated()].copy()
        df["clean_artist"] = (
            df["track_artist"]
            .astype(str)
            .str.replace(r"[\[\]'\"]", "", regex=True)
            .str.strip()
        )
        catalog["df"] = df

        if catalog_path is None and model_path is None:
            _ENGINE_CACHE = (catalog, model)
        return catalog, model


def extract_playlist_id(playlist_url: str) -> Optional[str]:
    """Extract a 22-character Spotify playlist ID from a URL or URI."""
    match = re.search(r"playlist[/:]([a-zA-Z0-9]{22})", playlist_url.strip())
    return match.group(1) if match else None


def _build_spotify_link(track_id: Any, track_name: str, artist_name: str) -> str:
    tid = str(track_id).strip() if track_id is not None else ""
    if tid and tid.lower() != "nan":
        return f"https://open.spotify.com/track/{tid}"
    query = re.sub(r"\s+", "%20", f"{track_name} {artist_name}")
    return f"https://open.spotify.com/search/{query}"


def _safe_float(val: Any, default: float = 0.0) -> float:
    try:
        num = float(val)
        return default if np.isnan(num) else num
    except (TypeError, ValueError):
        return default


def _build_track_record(
    row: pd.Series,
    score: float,
    match_type: str,
    spotify_link: str,
    track_id: str = "",
    image_url: str = "",
    preview_url: str = "",
) -> Dict[str, Any]:
    t_name = str(row["track_name"]).strip()
    artist = str(row["clean_artist"]).strip()
    return {
        "Recommended Song": t_name,
        "Artist": artist,
        "Spotify Link": spotify_link,
        "score": round(float(score), 4),
        "match_pct": int(round(max(0.0, min(1.0, float(score))) * 100)),
        "match_type": match_type,
        "genre": str(row.get("track_genre", "Unknown") or "Unknown"),
        "language": str(row.get("language", "en") or "en").lower(),
        "popularity": int(round(_safe_float(row.get("track_popularity", 50), 50))),
        "danceability": round(_safe_float(row.get("danceability", 0.5), 0.5), 3),
        "energy": round(_safe_float(row.get("energy", 0.5), 0.5), 3),
        "valence": round(_safe_float(row.get("valence", 0.5), 0.5), 3),
        "acousticness": round(_safe_float(row.get("acousticness", 0.2), 0.2), 3),
        "tempo": round(_safe_float(row.get("tempo", 120.0), 120.0), 1),
        "track_id": track_id,
        "image_url": image_url,
        "preview_url": preview_url,
    }


def fetch_track_artwork(track_id: str = "", song: str = "", artist: str = "") -> str:
    """Resolve album cover art via Spotify public oEmbed or iTunes Search without API quotas."""
    tid = (track_id or "").strip()
    clean_song = re.sub(r"\([^)]*\)|\[[^\]]*\]", "", song or "").split(" - ")[0].strip()
    clean_artist = (artist or "").split(",")[0].strip()
    cache_key = tid or f"{clean_song.lower()}::{clean_artist.lower()}"
    if not cache_key or cache_key == "::":
        return ""

    with _ARTWORK_LOCK:
        if cache_key in _ARTWORK_CACHE:
            return _ARTWORK_CACHE[cache_key]

    art_url = ""
    if tid and tid.lower() != "nan":
        try:
            oembed_url = "https://open.spotify.com/oembed?" + urllib.parse.urlencode(
                {"url": f"https://open.spotify.com/track/{tid}"}
            )
            req = urllib.request.Request(oembed_url, headers={"User-Agent": "SongRecommendationSystem/1.0"})
            with urllib.request.urlopen(req, timeout=2.5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            art_url = str(data.get("thumbnail_url") or "")
        except Exception:
            art_url = ""

    if not art_url and clean_song:
        try:
            term = f"{clean_song} {clean_artist}".strip()
            itunes_url = "https://itunes.apple.com/search?" + urllib.parse.urlencode(
                {"term": term, "entity": "song", "limit": 1}
            )
            req = urllib.request.Request(itunes_url, headers={"User-Agent": "SongRecommendationSystem/1.0"})
            with urllib.request.urlopen(req, timeout=2.5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            results = data.get("results") or []
            if results:
                raw_art = str(results[0].get("artworkUrl100") or results[0].get("artworkUrl60") or "")
                art_url = raw_art.replace("100x100", "300x300") if raw_art else ""
        except Exception:
            art_url = ""

    with _ARTWORK_LOCK:
        if len(_ARTWORK_CACHE) > 1500:
            _ARTWORK_CACHE.clear()
        _ARTWORK_CACHE[cache_key] = art_url
    return art_url


def _enrich_track_images(
    sp_client: spotipy.Spotify,
    tracks: List[Dict[str, Any]],
    skip_api: bool = False,
    fallback_limit: int = 20,
) -> None:
    """Populate album cover URLs via Spotify batches and concurrent oEmbed/iTunes fallback."""
    if not skip_api:
        ids_needed = []
        seen_ids = set()
        for item in tracks:
            tid = item.get("track_id")
            if tid and not item.get("image_url") and tid not in seen_ids:
                seen_ids.add(tid)
                ids_needed.append(tid)

        if ids_needed:
            id_to_meta: Dict[str, Tuple[str, str]] = {}
            for start in range(0, len(ids_needed), 50):
                batch = ids_needed[start : start + 50]
                try:
                    res = sp_client.tracks(batch)
                    for tr in (res or {}).get("tracks", []) or []:
                        if not tr or not tr.get("id"):
                            continue
                        imgs = (tr.get("album") or {}).get("images") or []
                        img_url = ""
                        if imgs:
                            chosen = imgs[1] if len(imgs) > 1 else imgs[0]
                            img_url = chosen.get("url", "")
                        id_to_meta[tr["id"]] = (img_url, tr.get("preview_url") or "")
                except Exception as exc:
                    _mark_rate_limited(exc)
                    break

            for item in tracks:
                tid = item.get("track_id")
                if tid and tid in id_to_meta:
                    img_url, prev_url = id_to_meta[tid]
                    if not item.get("image_url") and img_url:
                        item["image_url"] = img_url
                    if not item.get("preview_url") and prev_url:
                        item["preview_url"] = prev_url

    missing_items = [item for item in tracks if not item.get("image_url")][:fallback_limit]
    if not missing_items:
        return

    def _resolve_one(item: Dict[str, Any]) -> None:
        song = item.get("Recommended Song") or item.get("name") or ""
        artist = item.get("Artist") or item.get("artist") or ""
        tid = item.get("track_id") or ""
        art = fetch_track_artwork(track_id=tid, song=song, artist=artist)
        if art:
            item["image_url"] = art

    with ThreadPoolExecutor(max_workers=10) as pool:
        list(pool.map(_resolve_one, missing_items))


def analyze_playlist(
    playlist_url: str,
    strict_language: bool = True,
    sp_client: Optional[spotipy.Spotify] = None,
) -> Dict[str, Any]:
    """Analyze a public Spotify playlist and return ranked recommendations and taste telemetry."""
    playlist_id = extract_playlist_id(playlist_url)
    if not playlist_id:
        raise ValueError("Invalid Spotify playlist URL format.")

    catalog, nn_model = load_engine()
    df_catalog = catalog["df"]
    hybrid_features = catalog["hybrid_features"]
    sp = sp_client or create_spotify_client()

    spotify_api_blocked = sp_client is None and time.time() < _SPOTIFY_COOLDOWN_UNTIL
    cached_entry = _PLAYLIST_CACHE.get(playlist_id) if sp_client is None else None
    if cached_entry and (time.time() - cached_entry[0]) < _PLAYLIST_CACHE_TTL:
        playlist_meta, items = cached_entry[1], cached_entry[2]
    elif spotify_api_blocked:
        playlist_meta, items = _fetch_playlist_via_embed(playlist_id)
        _PLAYLIST_CACHE[playlist_id] = (time.time(), playlist_meta, items)
    else:
        try:
            try:
                playlist_meta = sp.playlist(playlist_id, fields="name,images,owner.display_name")
            except Exception as exc:
                if _mark_rate_limited(exc):
                    raise
                playlist_meta = sp.playlist(playlist_id, fields="name")

            results = sp.playlist_items(playlist_id, limit=100)
            items = results.get("items", [])
        except Exception as exc:
            if _mark_rate_limited(exc) or isinstance(exc, SpotifyException) or sp_client is None:
                spotify_api_blocked = True
                playlist_meta, items = _fetch_playlist_via_embed(playlist_id)
            else:
                raise

        if sp_client is None and items:
            _PLAYLIST_CACHE[playlist_id] = (time.time(), playlist_meta, items)

    playlist_name = playlist_meta.get("name", "Your Playlist")
    images = playlist_meta.get("images") or []
    playlist_image = images[0].get("url") if images else None
    owner_name = (playlist_meta.get("owner") or {}).get("display_name") or ""

    if not items:
        raise ValueError(
            "Could not read tracks from this playlist. Make sure it is a user-created Public playlist."
        )

    matched_indices: List[int] = []
    playlist_tracks: List[Dict[str, Any]] = []
    seen_playlist_keys = set()
    direct_matches = 0
    existing_titles = set()
    artist_counts: Counter = Counter()
    artist_display_map: Dict[str, str] = {}
    detected_langs: List[str] = []
    popularities: List[float] = []
    total_valid_tracks = 0

    for entry in items:
        track = entry.get("track") or entry.get("item")
        if track and track.get("name"):
            total_valid_tracks += 1
            title_clean = track["name"].strip()
            title_lower = title_clean.lower()
            existing_titles.add(title_lower)
            popularities.append(track.get("popularity", 50))

            primary_artist_lower = ""
            primary_artist_display = "Unknown Artist"
            if track.get("artists"):
                for art in track["artists"]:
                    a_name = art.get("name", "").strip()
                    if a_name:
                        a_low = a_name.lower()
                        artist_counts[a_low] += 1
                        artist_display_map[a_low] = a_name
                primary_artist_display = ", ".join(
                    a.get("name", "").strip() for a in track["artists"] if a.get("name", "").strip()
                ) or "Unknown Artist"
                primary_artist_lower = track["artists"][0].get("name", "").strip().lower()

            exact_match = df_catalog[
                (df_catalog["track_name"].astype(str).str.lower().str.strip() == title_lower)
                & (df_catalog["clean_artist"].str.lower().str.contains(re.escape(primary_artist_lower), na=False))
            ]
            if exact_match.empty:
                exact_match = df_catalog[
                    df_catalog["track_name"].astype(str).str.lower().str.strip() == title_lower
                ]

            track_tempo = 120.0
            track_energy = 0.65
            track_valence = 0.55
            track_dance = 0.6
            if not exact_match.empty:
                idx = exact_match.index[0]
                matched_indices.append(idx)
                direct_matches += 1
                detected_langs.append(str(df_catalog.loc[idx, "language"]).lower())
                row_m = df_catalog.loc[idx]
                track_tempo = round(_safe_float(row_m.get("tempo", 120.0), 120.0), 1)
                track_energy = round(_safe_float(row_m.get("energy", 0.65), 0.65), 3)
                track_valence = round(_safe_float(row_m.get("valence", 0.55), 0.55), 3)
                track_dance = round(_safe_float(row_m.get("danceability", 0.6), 0.6), 3)
            else:
                try:
                    detected_langs.append(detect(track["name"]))
                except Exception:
                    pass

            dedupe_key = (title_lower, primary_artist_lower)
            if dedupe_key not in seen_playlist_keys:
                seen_playlist_keys.add(dedupe_key)
                imgs = ((track.get("album") or {}).get("images")) or []
                img_url = (imgs[1] if len(imgs) > 1 else imgs[0]).get("url", "") if imgs else ""
                tid = str(track.get("id") or "").strip()
                playlist_tracks.append({
                    "name": title_clean,
                    "artist": primary_artist_display,
                    "track_id": tid,
                    "image_url": img_url,
                    "preview_url": track.get("preview_url") or "",
                    "popularity": int(round(_safe_float(track.get("popularity", 50), 50))),
                    "tempo": track_tempo,
                    "energy": track_energy,
                    "valence": track_valence,
                    "danceability": track_dance,
                    "spotify_link": _build_spotify_link(tid, title_clean, primary_artist_display),
                })

    artist_share = {
        a_low: count / max(total_valid_tracks, 1)
        for a_low, count in artist_counts.items()
    }

    dominant_lang = pd.Series(detected_langs).mode()[0] if detected_langs else "en"

    # Fallback if fewer than 3 tracks matched directly in catalog
    if len(matched_indices) < 3:
        avg_pop = np.mean(popularities) if popularities else 50
        pool = (
            df_catalog[df_catalog["language"].astype(str).str.lower() == dominant_lang]
            if strict_language
            else df_catalog
        )
        if pool.empty:
            pool = df_catalog
        matched_indices.extend((pool["track_popularity"] - avg_pop).abs().nsmallest(15).index.tolist())

    taste_vector = np.mean(hybrid_features[matched_indices], axis=0).reshape(1, -1)
    taste_norm = np.linalg.norm(taste_vector)

    def get_song_type_similarity(row_idx: int) -> float:
        vec = hybrid_features[row_idx]
        denom = taste_norm * np.linalg.norm(vec)
        if denom == 0:
            return 0.5
        return float(np.dot(taste_vector[0], vec) / denom)

    seen_titles = set(existing_titles)

    max_artist_freq = max(artist_counts.values()) if artist_counts else 0
    is_sparse_playlist = (total_valid_tracks < 12) or (max_artist_freq <= 1)

    artist_slots_per_page = 1 if is_sparse_playlist else 2
    max_tracks_per_artist = 1 if is_sparse_playlist else 2

    # POOL A: ARTIST COMPATIBILITY
    artist_pool: List[Tuple[float, Dict[str, Any]]] = []
    live_searches_done = 0

    for a_low, _count in artist_counts.most_common(25):
        share_ratio = artist_share[a_low]
        disp_name = artist_display_map[a_low]

        art_rows = df_catalog[
            df_catalog["clean_artist"].str.lower().str.contains(re.escape(a_low), na=False)
        ]
        if strict_language:
            art_rows = art_rows[art_rows["language"].astype(str).str.lower() == dominant_lang]

        found_for_artist = 0
        for idx, row in art_rows.sort_values(by="track_popularity", ascending=False).iterrows():
            t_name = str(row["track_name"]).strip()
            t_low = t_name.lower()
            if t_low in seen_titles:
                continue
            seen_titles.add(t_low)

            sim_score = get_song_type_similarity(idx)
            pop_score = float(row.get("track_popularity", 50)) / 100.0
            artist_song_score = (sim_score + pop_score) / 2.0
            artist_compat_score = (artist_song_score + share_ratio) / 2.0

            tid = str(row.get("track_id", "")).strip()
            clean_tid = tid if tid and tid.lower() != "nan" else ""
            spotify_link = _build_spotify_link(tid, t_name, row["clean_artist"])

            artist_pool.append(
                (
                    artist_compat_score,
                    _build_track_record(row, artist_compat_score, "Artist Affinity", spotify_link, clean_tid),
                )
            )
            found_for_artist += 1
            if found_for_artist >= max_tracks_per_artist:
                break

        if found_for_artist < max_tracks_per_artist and not spotify_api_blocked and live_searches_done < 8:
            try:
                live_searches_done += 1
                search_res = sp.search(q=f'artist:"{disp_name}"', type="track", limit=8)
                for t in search_res.get("tracks", {}).get("items", []):
                    t_name = t.get("name", "").strip()
                    t_low = t_name.lower()
                    if not t_name or t_low in seen_titles:
                        continue
                    t_artists = [a["name"].lower() for a in t.get("artists", [])]
                    if not any(a_low in ta for ta in t_artists):
                        continue

                    seen_titles.add(t_low)
                    pop = int(t.get("popularity", 60))
                    artist_song_score = float(pop) / 100.0
                    artist_compat_score = (artist_song_score + share_ratio) / 2.0

                    t_id = t.get("id", "")
                    spotify_link = f"https://open.spotify.com/track/{t_id}" if t_id else ""
                    imgs = (t.get("album") or {}).get("images") or []
                    img_url = (imgs[1] if len(imgs) > 1 else imgs[0]).get("url", "") if imgs else ""

                    artist_pool.append(
                        (
                            artist_compat_score,
                            {
                                "Recommended Song": t_name,
                                "Artist": disp_name,
                                "Spotify Link": spotify_link,
                                "score": round(artist_compat_score, 4),
                                "match_pct": int(round(max(0.0, min(1.0, artist_compat_score)) * 100)),
                                "match_type": "Artist Affinity",
                                "genre": "Spotify Live",
                                "language": dominant_lang,
                                "popularity": pop,
                                "danceability": None,
                                "energy": None,
                                "valence": None,
                                "acousticness": None,
                                "tempo": None,
                                "track_id": t_id,
                                "image_url": img_url,
                            },
                        )
                    )
                    found_for_artist += 1
                    if found_for_artist >= max_tracks_per_artist:
                        break
            except Exception as exc:
                if _mark_rate_limited(exc):
                    spotify_api_blocked = True

    artist_pool.sort(key=lambda x: x[0], reverse=True)

    # POOL B: SONG TYPE COMPATIBILITY
    k = min(1000, len(df_catalog))
    distances, indices = nn_model.kneighbors(taste_vector, n_neighbors=k)

    song_type_pool: List[Tuple[float, Dict[str, Any]]] = []
    discovery_artist_counts: Counter = Counter()

    for dist, idx in zip(distances[0], indices[0]):
        row = df_catalog.iloc[idx]
        song_lang = str(row["language"]).lower()

        if strict_language and song_lang != dominant_lang:
            continue

        t_name = str(row["track_name"]).strip()
        t_low = t_name.lower()
        if t_low in seen_titles:
            continue

        c_artist_low = row["clean_artist"].lower()
        if discovery_artist_counts[c_artist_low] >= 2:
            continue

        seen_titles.add(t_low)
        discovery_artist_counts[c_artist_low] += 1

        song_compat_score = float(1.0 - dist)

        tid = str(row.get("track_id", "")).strip()
        clean_tid = tid if tid and tid.lower() != "nan" else ""
        spotify_link = _build_spotify_link(tid, t_name, row["clean_artist"])

        song_type_pool.append(
            (
                song_compat_score,
                _build_track_record(row, song_compat_score, "Sonic Match", spotify_link, clean_tid),
            )
        )

        if len(song_type_pool) >= 90:
            break

    song_type_pool.sort(key=lambda x: x[0], reverse=True)

    # Combine pools in batches of 10
    unified_list: List[Dict[str, Any]] = []
    a_idx, s_idx = 0, 0

    while a_idx < len(artist_pool) or s_idx < len(song_type_pool):
        batch_artist = artist_pool[a_idx : a_idx + artist_slots_per_page]
        a_idx += len(batch_artist)

        needed_song_type = 10 - len(batch_artist)
        batch_song_type = song_type_pool[s_idx : s_idx + needed_song_type]
        s_idx += len(batch_song_type)

        if len(batch_artist) + len(batch_song_type) < 10 and a_idx < len(artist_pool):
            extra = artist_pool[a_idx : a_idx + (10 - len(batch_artist) - len(batch_song_type))]
            batch_artist.extend(extra)
            a_idx += len(extra)

        combined_batch = batch_artist + batch_song_type
        combined_batch.sort(key=lambda x: x[0], reverse=True)
        unified_list.extend([item[1] for item in combined_batch])

    _enrich_track_images(sp, playlist_tracks, skip_api=True, fallback_limit=15)
    _enrich_track_images(sp, unified_list, skip_api=spotify_api_blocked, fallback_limit=20)

    # Compute playlist taste profile summary from matched catalog tracks
    matched_df = df_catalog.loc[matched_indices] if matched_indices else df_catalog.head(0)
    audio_profile = {}
    for col, default in [
        ("energy", 0.6),
        ("danceability", 0.6),
        ("valence", 0.5),
        ("acousticness", 0.2),
        ("speechiness", 0.08),
        ("tempo", 120.0),
    ]:
        if col in matched_df.columns and not matched_df.empty:
            audio_profile[col] = round(float(matched_df[col].mean()), 3)
        else:
            audio_profile[col] = default

    top_genres = []
    if "track_genre" in matched_df.columns and not matched_df.empty:
        top_genres = [
            {"name": g, "count": int(c)}
            for g, c in Counter(matched_df["track_genre"].dropna().astype(str)).most_common(4)
        ]

    top_artists = [
        {
            "name": artist_display_map[a_low],
            "count": int(cnt),
            "share_pct": round(artist_share[a_low] * 100, 1),
        }
        for a_low, cnt in artist_counts.most_common(5)
    ]

    return {
        "playlist_title": playlist_name,
        "playlist_id": playlist_id,
        "playlist_image": playlist_image,
        "owner_name": owner_name,
        "total_tracks": total_valid_tracks,
        "catalog_matches": direct_matches,
        "dominant_language": dominant_lang,
        "strict_language": strict_language,
        "ratio_label": f"{artist_slots_per_page}:{10 - artist_slots_per_page}",
        "is_sparse_playlist": is_sparse_playlist,
        "avg_popularity": round(float(np.mean(popularities)) if popularities else 50.0, 1),
        "audio_profile": audio_profile,
        "top_genres": top_genres,
        "top_artists": top_artists,
        "playlist_tracks": playlist_tracks,
        "recommendations": unified_list,
    }
