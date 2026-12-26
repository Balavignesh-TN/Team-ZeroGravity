from pathlib import Path
from urllib.parse import urlparse

import streamlit as st

st.set_page_config(
    page_title="Infinite Nebula — Earth-Mars Analog Game",
    page_icon=":material/rocket_launch:",
    layout="wide",
    initial_sidebar_state="collapsed",
)

static_index = Path(__file__).parent / "static" / "index.html"


def get_game_url() -> str:
    """Resolve the static game URL for both local Streamlit and Community Cloud."""
    candidates = [
        st.context.url or "",
        st.context.headers.get("x-forwarded-host", ""),
        st.context.headers.get("host", ""),
        st.context.headers.get("origin", ""),
        st.context.headers.get("referer", ""),
    ]
    for raw in candidates:
        lower = raw.lower()
        if "streamlit.app" in lower:
            parsed = urlparse(raw if "://" in raw else f"https://{raw}")
            if parsed.netloc and "streamlit.app" in parsed.netloc.lower():
                return f"https://{parsed.netloc}/~/+/app/static/index.html"
            return "/~/+/app/static/index.html"
    return "/app/static/index.html"


game_url = get_game_url()

with st.container(horizontal=True, vertical_alignment="bottom"):
    st.title("Infinite Nebula", anchor=False)
    st.link_button(
        "Open full screen",
        game_url,
        icon=":material/open_in_new:",
        type="primary",
    )

if not static_index.exists():
    st.error(
        "Built game files are missing in `static/`. Run `npm run build` and copy `dist/` to `static/`.",
        title="Missing static build",
    )
    st.stop()

st.iframe(
    game_url,
    width="stretch",
    height=920,
    alt="Infinite Nebula interactive 3D Earth-Mars analog game",
)
