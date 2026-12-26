from pathlib import Path

import streamlit as st

st.set_page_config(
    page_title="Infinite Nebula — Earth-Mars Analog Game",
    page_icon=":material/rocket_launch:",
    layout="wide",
    initial_sidebar_state="collapsed",
)

static_index = Path(__file__).parent / "static" / "index.html"

with st.container(horizontal=True, vertical_alignment="bottom"):
    st.title("Infinite Nebula", anchor=False)
    st.link_button(
        "Open full screen",
        "/app/static/index.html",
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
    "/app/static/index.html",
    width="stretch",
    height=920,
    alt="Infinite Nebula interactive 3D Earth-Mars analog game",
)
