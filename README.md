# Infinite Nebula

**By Team ZeroGravity**  
*A browser-based educational 3D game for the NASA Space Apps Challenge.*

---

## 🚀 Story & Mission

An astronaut crash-lands on Mars after an anomalous ion storm causes catastrophic thruster failure. A friendly Martian xenogeologist, **Xylar the Cartographer**, holds the 5 critical spaceship components needed to rebuild the craft. In exchange, Xylar requires the astronaut to analyze planetary telemetry and determine which locations on Earth serve as true geological analogs for 5 distinct Martian zones.

**5 Zones = 5 Questions = 5 Spaceship Modules. Rebuild the ship to win!**

---

## 🛠️ Tech Stack & Philosophy

- **Vite + Three.js**
- **Plain JavaScript (ES Modules)**, 100% frontend, zero backend.
- **Pure Mathematical Scoring Engine** (`/src/scoring.js`) with isolated unit tests.
- **Strict Data Decoupling**: Hard Rule #1 enforced — zero hardcoded numbers, temperatures, weights, or names in code. Everything is loaded dynamically from `/data/*.json` and `/data/config.json`.
- **Full Transparency**: Every environmental parameter displays a `MEASURED` or `MODELED` tag, a visible `DEMO DATA` badge on placeholder values, and its exact scientific instrument source (e.g. *NASA Mars 2020 MEDA*, *Curiosity REMS*, *MGS MOLA*, *NOAA*, *USGS 3DEP*).
- **Planetary Limits Isolation**: Surface gravity ($3.71\text{ m/s}^2$), barometric pressure ($600\text{ Pa}$), and unshielded cosmic radiation are strictly quarantined as physical limits and never scored in parameter similarity formulas.

---

## ⚡ Quick Start

Ensure **Node.js (v18+)** is installed.

```bash
# 1. Install dependencies
npm install

# 2. Run local development server
npm run dev

# 3. Build production bundle
npm run build

# 4. Preview production build
npm run preview
```

---

## 🧪 Testing & Data Validation Suite

```bash
# Run unit tests for scoring engine (7 tests)
npm test

# Run the automated data integrity & question gap validator (1,074 checks)
npm run validate
```

---

## 🎮 Game Modes & Levels

### Level 1: Primary Analogs
- 5 foundational questions covering the 5 Martian zones (*Jezero Crater*, *Bagnold Dunes*, *Eberswalde Crater*, *Terra Sirenum*, *Ares Vallis*).
- 3 Earth candidates shown side-by-side with full parameter comparisons.
- Clear geological differentiation: correct analog leads runner-up by a gap $\ge 15$ points.

### Level 2: Advanced Analogs
- Close terrestrial distractors testing deep geological understanding.
- Tight competitive scoring: correct analog leads runner-up by a narrow gap ($0 < \text{gap} \le 10$ points).

### Level 3: Mission Weighting Sandbox
- 6 interactive sliders with real-time mathematical weight renormalization ($\sum w_i = 100\%$).
- Evaluates all 15 terrestrial sites live in real time, displaying the dynamic Top 5 ranked analogs.
- Mission brief verification: deployment succeeds if the analog scores $\ge 70$ under the alien's expected mission priorities.
- **🌟 New Analog Discovered**: Deploying a non-famous field analog (`famous: false`) that satisfies the threshold unlocks a special scientific discovery banner.

---

## 🪐 3D Surface Exploration & Mobile Features

- **Vast 220x220m Martian Terrain**: Multi-layered procedural ferric oxide sand and basalt bump maps, with 65+ scattered 3D boulders casting dynamic shadows across the red regolith.
- **Night Sky with Sparkling Stars & Martian Moons**: Over 4,000 cosmic stars rotate across the upper celestial sphere, accompanied by Mars's natural moons **Phobos** and **Deimos**.
- **Ultra-Detailed Artemis Spacesuit Astronaut**: NASA Artemis EVA spacesuit featuring a reflective gold bubble visor, dual helmet floodlights, chest telemetry pack, oxygen PLSS backpack, and articulated legs.
- **Reverse Walking Mechanics**: Moving backward with `S`, down arrow, or pulling the joystick backward causes the astronaut to walk backwards naturally with inverted leg cycles **without flipping or turning around**.
- **Realistic Exploration Lander & 3D Health Bar**: Full-scale multi-stage NASA lander at $(0,0)$ with 4 heavy-duty hydraulic struts, heat shields, twin rocket engine bells, solar radiator wings, and billowing breach smoke. Displays a floating 3D Health Bar that visually restores and cleanses the hull as you solve analogs.
- **Diamond Collection & Reset Protocol**:
  - Collect sparkling cyan diamonds scattered across the Martian terrain before gaining access to research sites.
  - Requirement per level:
    - **Easy (Level 1)**: 5 Diamonds
    - **Moderate (Level 2)**: 10 Diamonds
    - **Hard (Level 3)**: 15 Diamonds
  - **Zero Reset on Correct Answer**: Once an analog question is answered correctly, diamonds held are consumed (reset to 0) and all terrain diamonds instantly respawn, requiring the player to explore and gather diamonds for the next site across all three levels.
- **Right-Side Mission Targets Dock**:
  - The clunky cards below the game have been replaced by a sleek, interactive telemetry dock along the right side of the screen.
  - **Color-Coded Status**:
    - 🟢 **Completed**: Glowing green with checkmark `✓`.
    - 🔴 **Failed**: Alert red with cross `✕` (ready for retry).
    - ⚪ **Unattempted**: Neutral dark glass with NO color code.
  - Click any site in the dock to instantly target and examine its telemetry.
- **Mobile Touch Joystick & Controls**:
  - Virtual on-screen touch joystick in the bottom-left corner for seamless mobile and tablet gameplay.
  - On-screen `🚀 ENTER SITE` action button in the bottom-right for full mobile playability without a physical keyboard.
  - Desktop controls: `W/A/S/D` or `Arrow Keys` to walk and turn, `SPACE` or `ENTER` to enter site.
- **5 Glowing Beacons**: Positioned across the terrain. Stepping near a beacon triggers an interactive HUD prompt (`SPACE` or `ENTER`) that opens the **same evaluation pop-up flow**. Beacons turn green once their ship part is secured.
- **3-Slide Narrative Cutscene**: Still-slide intro showing orbital approach, crash landing, and alien encounter. Replayable anytime via `🎬 Replay Intro Story`.
- **2D Safe-Mode Toggle**: Toggle between `[🎮 3D Surface View]` and `[🗺️ 2D Map View]` anytime. Automatically activates if WebGL is unavailable or `"enable_3d": false` in `config.json`.

---

## 📂 Data Architecture (`/data/*.json`)

| File | Purpose |
|---|---|
| `/data/config.json` | Parameter weights, min/max ranges, win thresholds, gap limits, ship part definitions, cutscene text |
| `/data/mars_zones.json` | 5 Martian target zones with 6 parameters, measured/modeled tags, limits, and sources |
| `/data/earth_sites.json` | 15 Terrestrial analogs with difficulty (1-3), famous flag, country, 6 parameters, limits, and sources |
| `/data/questions.json` | 10 multiple-choice questions (5 for Level 1, 5 for Level 2) with verified mathematical score gaps |
| `/data/missions.json` | 5 Level 3 engineering briefs with expected priority weight distributions |

---

## 📝 Step-by-Step Data Replacement Guide

Follow these steps to replace placeholder demo data with real research or official NASA mission data:

### Step 1: Replace Mars Zone Data (`/data/mars_zones.json`)
1. Open [data/mars_zones.json](file:///data/mars_zones.json).
2. For each zone entry:
   - Update `params[key].value` with your verified scientific value.
   - Set `params[key].source_type` to `"measured"` (e.g. for rover instrument observations) or `"modeled"` (e.g. for general circulation climate models).
   - Set `params[key].source` to the specific mission citation (e.g., `"NASA Mars 2020 MEDA Atmospheric Station Sol 420"`).
   - When all values in an entry are replaced with real data, change `"demo": true` to `"demo": false`. The UI will automatically hide the `DEMO DATA` badge for that site!
3. Ensure values remain within the valid ranges defined in `config.json`:
   - `temp_mean_c`: $-100^\circ\text{C} \dots +50^\circ\text{C}$
   - `temp_swing_c`: $0^\circ\text{C} \dots 100^\circ\text{C}$
   - `humidity_pct`: $0\% \dots 100\%$
   - `slope_deg`: $0^\circ \dots 30^\circ$
   - `relief_m`: $0\text{ m} \dots 2000\text{ m}$
   - `wind_ms`: $0\text{ m/s} \dots 30\text{ m/s}$

### Step 2: Replace Earth Analog Data (`/data/earth_sites.json`)
1. Open [data/earth_sites.json](file:///data/earth_sites.json).
2. For any site:
   - Update parameter values, source types, and source citations (e.g. NOAA, USGS, meteorological services).
   - Set `"famous": true` for widely published planetary analog sites, or `"famous": false` for lesser-known field analogs.
   - Set `"difficulty"` to `1`, `2`, or `3`.
   - Change `"demo": true` to `"demo": false` when replacing placeholder values.

### Step 3: Calibrate Question Options (`/data/questions.json`)
If you change parameter values, the computed similarity scores will shift. To verify that questions satisfy hackathon design rules:
1. Run `npm run validate`.
2. The validator will check every question:
   - For **Level 1**: The correct option must score highest with a gap to the runner-up $\ge 15$ (`level1_min_gap`).
   - For **Level 2**: The correct option must score highest with a gap to the runner-up $> 0$ and $\le 10$ (`level2_max_gap`).
3. If a question fails, adjust the option IDs in `questions.json` or fine-tune site parameters until `npm run validate` outputs `0 FAILED`.

### Step 4: Update Image Assets
1. Place image files in `/public/assets/mars/` or `/public/assets/earth/`.
2. Ensure the filename matches the `"image"` field in the corresponding JSON entry (e.g. `"assets/mars/jezero.jpg"`).

---

## 📜 Scientific Citations & Attributions

- **Perseverance Rover MEDA (Mars Environmental Dynamics Analyzer)**: In-situ diurnal temperature, pressure, relative humidity, and surface wind vectors at Jezero Crater.
- **Curiosity Rover REMS (Rover Environmental Monitoring Station)**: Aeolian dune slip-face wind speeds and boundary layer measurements at Bagnold Dunes (Gale Crater).
- **MGS MOLA (Mars Orbiter Laser Altimeter)**: High-resolution topographic relief and digital terrain slope models.
- **Mars Climate Database (MCD v6)**: Global circulation atmospheric modeling for Eberswalde Crater and Terra Sirenum.
- **Mars Pathfinder IMP**: Outflow channel boulder deposition and meteorological monitoring at Ares Vallis.
- **Terrestrial Datasets**: NOAA National Centers for Environmental Information, USGS 3DEP 10m Elevation, NASA SRTM 30m Global Elevation, Copernicus Sentinel-2, Australian Bureau of Meteorology, Roshydromet, and ESO planetary analog surveys.

---

## 👥 Credits

**Team ZeroGravity**  
Built for the NASA International Space Apps Challenge.
