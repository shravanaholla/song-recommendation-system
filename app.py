import pandas as pd
import streamlit as st

from recommender import analyze_playlist, load_engine

# 1. Page Configuration
st.set_page_config(page_title="Song Recommendation System", layout="wide")

# 2. Solid Cyber-Grid Theme + Raleway Font
st.markdown(
    """
    <style>
    @import url('https://fonts.googleapis.com/css2?family=Raleway:wght@400;500;600;700;800&display=swap');

    .stApp, .stApp * {
        font-family: 'Raleway', sans-serif !important;
    }
 
    .stApp {
        background:
            linear-gradient(rgba(44, 194, 255, 0.05) 1px, transparent 1px),
            linear-gradient(90deg, rgba(44, 194, 255, 0.05) 1px, transparent 1px),
            #04070c;
        background-size: 28px 28px;
        color: #f4f8ff;
    }

    .grid-banner {
        background: #0a1019;
        border: 1.5px solid #1f334d;
        border-radius: 10px;
        padding: 20px 26px;
        margin-bottom: 20px;
    }

    .grid-title {
        font-size: 1.9rem;
        font-weight: 800;
        letter-spacing: 0.08em;
        margin: 0;
        color: #ffffff;
    }

    .cyan-accent {
        color: #2cc2ff;
    }

    div.stTextInput > div > div > input {
        background: #080e17 !important;
        color: #f4f8ff !important;
        border: 1.5px solid #223b59 !important;
        border-radius: 8px !important;
    }

    div.stButton > button {
        background: #103e61 !important;
        color: #ffffff !important;
        font-weight: 800 !important;
        letter-spacing: 0.08em !important;
        border: 1.5px solid #2cc2ff !important;
        border-radius: 8px !important;
        padding: 0.55rem 1.4rem !important;
    }

    div.stButton > button:hover {
        background: #165685 !important;
    }
    </style>
    """,
    unsafe_allow_html=True,
)

st.markdown(
    """
    <div class="grid-banner">
        <h1 class="grid-title">SONG RECOMMENDATION <span class="cyan-accent">SYSTEM</span></h1>
    </div>
    """,
    unsafe_allow_html=True,
)


@st.cache_resource
def get_cached_engine():
    return load_engine()


try:
    get_cached_engine()
except Exception:
    st.error("Place 'hf_catalog.pkl' and 'hf_model.pkl' in the same folder as app.py first.")
    st.stop()

if "all_recommendations" not in st.session_state:
    st.session_state.all_recommendations = []
if "page_offset" not in st.session_state:
    st.session_state.page_offset = 0
if "playlist_title" not in st.session_state:
    st.session_state.playlist_title = ""

playlist_url = st.text_input(
    "Paste Public Spotify Playlist Link:",
    "https://open.spotify.com/playlist/5ofRQahanNNLIfrXqmbiCD?si=1bbacf5768cc4460",
)

if st.button("Recommend Songs"):
    try:
        with st.spinner("Analyzing playlist and finding matching recommendations..."):
            result = analyze_playlist(playlist_url=playlist_url, strict_language=True)
        st.session_state.all_recommendations = result["recommendations"]
        st.session_state.page_offset = 0
        st.session_state.playlist_title = result["playlist_title"]
    except Exception as exc:
        st.error(f"Error analyzing playlist: {exc}")

if st.session_state.all_recommendations:
    total_recs = len(st.session_state.all_recommendations)
    start = st.session_state.page_offset
    end = start + 10
    current_batch = st.session_state.all_recommendations[start:end]

    st.subheader(
        f"Top Recommended Songs For '{st.session_state.playlist_title}' "
        f"(Showing {start + 1}–{min(end, total_recs)} of {total_recs})"
    )

    display_rows = [
        {
            "Cover": row.get("image_url", ""),
            "Recommended Song": row["Recommended Song"],
            "Artist": row["Artist"],
            "Spotify Link": row["Spotify Link"],
        }
        for row in current_batch
    ]

    st.dataframe(
        pd.DataFrame(display_rows),
        column_config={
            "Cover": st.column_config.ImageColumn("Photo"),
            "Spotify Link": st.column_config.LinkColumn("Listen on Spotify"),
        },
        use_container_width=True,
        hide_index=True,
    )

    if st.button("Refresh"):
        if end < total_recs:
            st.session_state.page_offset += 10
        else:
            st.session_state.page_offset = 0
        st.rerun()
