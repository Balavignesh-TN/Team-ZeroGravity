import { calculateScore } from './scoring.js';
import { MarsScene3D, isWebGLAvailable } from './scene3d.js';
import { sound } from './audio.js';

// Application State
const state = {
  config: null,
  marsZones: [],
  earthSitesMap: new Map(),
  questions: [],
  missions: [],
  currentLevel: 1, // 1 | 2 | 3
  viewMode: '3d',  // '3d' | '2d'
  is3DFallback: false,

  // Map level -> Set of earned zone IDs
  earnedParts: {
    1: new Set(),
    2: new Set(),
    3: new Set()
  },

  // Map level -> Set of failed zone IDs (for red status indicator)
  failedZones: {
    1: new Set(),
    2: new Set(),
    3: new Set()
  },

  activeModal: null, // null | 'cutscene' | 'zone' | 'options' | 'reveal' | 'level3_studio' | 'level3_reveal' | 'win' | 'credits'
  currentZone: null,
  currentQuestion: null,
  currentMission: null,
  chosenOptionId: null,
  revealData: null,

  // Level 3 custom weights state
  userSliders: {
    temp_mean_c: 20,
    temp_swing_c: 15,
    humidity_pct: 20,
    slope_deg: 20,
    relief_m: 10,
    wind_ms: 15
  },

  // Comic story intro cutscene state
  currentSlideIndex: 0,
  currentComicIndex: 0,
  comicCaptions: [],
  hasSeenCutscene: false,

  // Diamond collection inventory
  diamondsCollected: 0,

  // 3D Scene instance
  scene3d: null,
  nearZoneId: null
};

// DOM references
const appEl = document.getElementById('app');
const modalContainerEl = document.getElementById('modal-container');

/**
 * Updates loading progress UI with PUBG-style percentage counter & telemetry text
 */
function updateLoadingStatus(percent, text) {
  const bar = document.getElementById('loading-bar-fill');
  const msg = document.getElementById('loading-status-msg');
  const pct = document.getElementById('loading-percent-display');
  if (bar) bar.style.width = `${percent}%`;
  if (msg) msg.textContent = text;
  if (pct) pct.textContent = `${percent}%`;
}

/**
 * Hides the loading screen with an Instagram Reel snap-zoom warp transition & audio flare
 */
function hideLoadingScreen() {
  const loader = document.getElementById('loading-screen');
  if (loader) {
    try {
      sound.playWhooshWarp();
    } catch {
      // Audio context might be restricted before interaction
    }
    loader.classList.add('instagram-transition-active');
    setTimeout(() => {
      loader.style.display = 'none';
      loader.classList.remove('instagram-transition-active');
    }, 750);
  }
}

/**
 * Loads all datasets and configuration from /data/*.json
 * (Rule 1: NEVER hardcode data values)
 */
async function loadGameData() {
  try {
    updateLoadingStatus(25, 'DOWNLOADING PLANETARY TELEMETRY (/data/*.json)...');

    const [configRes, marsRes, earthRes, questionsRes, missionsRes, captionsRes] = await Promise.all([
      fetch('./data/config.json'),
      fetch('./data/mars_zones.json'),
      fetch('./data/earth_sites.json'),
      fetch('./data/questions.json'),
      fetch('./data/missions.json'),
      fetch('./data/comic_captions.json').catch(() => null)
    ]);

    updateLoadingStatus(60, 'CALIBRATING MARS ZONES & TERRESTRIAL ANALOGS...');

    state.config = await configRes.json();
    state.marsZones = await marsRes.json();
    const earthList = await earthRes.json();
    for (const site of earthList) {
      state.earthSitesMap.set(site.id, site);
    }
    state.questions = await questionsRes.json();
    state.missions = await missionsRes.json();

    if (captionsRes && captionsRes.ok) {
      state.comicCaptions = await captionsRes.json();
    } else {
      state.comicCaptions = state.config.intro_cutscene || [];
    }

    // Rotate random survival tip from config
    const tipEl = document.getElementById('pubg-tip-text');
    if (tipEl && state.config.pubg_tips?.length > 0) {
      const randomTip = state.config.pubg_tips[Math.floor(Math.random() * state.config.pubg_tips.length)];
      tipEl.innerHTML = randomTip;
    }

    updateLoadingStatus(85, 'INITIALIZING THREE.JS REGOLITH SHADER CACHE...');

    // Initialize default slider values from config weights
    if (state.config.weights) {
      for (const [key, val] of Object.entries(state.config.weights)) {
        state.userSliders[key] = Math.round(val * 100);
      }
    }

    // Check 3D config and WebGL support
    if (!state.config.enable_3d || !isWebGLAvailable()) {
      state.viewMode = '2d';
      state.is3DFallback = true;
    }

    updateLoadingStatus(100, 'TELEMETRY ONLINE • PREPARING MARTIAN DEPLOYMENT...');
    setTimeout(() => {
      hideLoadingScreen();

      // Launch Comic Story Intro right after the title screen
      const hasPanels = state.comicCaptions?.length > 0 || state.config.intro_cutscene?.length > 0;
      if (!state.hasSeenCutscene && hasPanels) {
        showComicIntro(0);
      } else {
        renderApp();
      }
    }, 450);

  } catch (err) {
    updateLoadingStatus(100, `INITIALIZATION ERROR: ${err.message}`);
    appEl.innerHTML = `
      <div style="padding: 2rem; background: #200; border: 1px solid #f00; border-radius: 8px; color: #ff8888;">
        <h2>Error Loading Game Data</h2>
        <p>${err.message}</p>
        <p>Please ensure Vite server is running with access to /data/*.json</p>
      </div>
    `;
  }
}

/**
 * Gets question for a given zone and level (for Level 1 & 2)
 */
function getQuestionForZone(zoneId, level = state.currentLevel) {
  return state.questions.find(q => q.zone_id === zoneId && q.level === level) || null;
}

/**
 * Gets mission for a given zone (for Level 3)
 */
function getMissionForZone(zoneId) {
  return state.missions.find(m => m.zone_id === zoneId) || null;
}

/**
 * Formats parameter value with unit
 */
function formatParamValue(paramKey, val) {
  const meta = state.config.param_metadata?.[paramKey];
  const unit = meta?.unit ? ` ${meta.unit}` : '';
  return `${val}${unit}`;
}

/**
 * Formats parameter label
 */
function getParamLabel(paramKey) {
  return state.config.param_metadata?.[paramKey]?.label || paramKey;
}

/**
 * Gets kid-friendly icon for parameter
 */
function getParamIcon(paramKey) {
  return state.config.param_metadata?.[paramKey]?.icon || '📊';
}

/**
 * Gets simple name for parameter (kid-friendly)
 */
function getParamSimpleName(paramKey) {
  return state.config.param_metadata?.[paramKey]?.simple_name || getParamLabel(paramKey);
}

/**
 * Calculates normalized percentage position in parameter min-max range
 */
function getParamPercent(paramKey, val) {
  const r = state.config?.ranges?.[paramKey] || { min: 0, max: 100 };
  const pct = ((val - r.min) / (r.max - r.min)) * 100;
  return Math.max(5, Math.min(95, pct));
}

/**
 * Gets kid-friendly qualitative visual descriptor for parameter
 */
function getParamQuickTag(paramKey, val) {
  switch (paramKey) {
    case 'temp_mean_c':
      if (val < -40) return 'Freezing Cold ❄️';
      if (val < 0) return 'Chilly Cold 🥶';
      if (val < 25) return 'Mild Weather ⛅';
      return 'Scorching Hot 🔥';
    case 'temp_swing_c':
      if (val > 50) return 'Wild Day/Night Swing 📈';
      return 'Steady Daily Temp ⚖️';
    case 'humidity_pct':
      if (val < 15) return 'Super Dry Desert 🏜️';
      if (val < 50) return 'Dry Air 🌾';
      return 'Damp & Humid 💧';
    case 'slope_deg':
      if (val < 8) return 'Flat Plains 🟢';
      if (val < 18) return 'Rolling Dunes 🟡';
      return 'Steep Cliffs 🔴';
    case 'relief_m':
      if (val < 300) return 'Low Hills 🏞️';
      if (val < 1000) return 'Medium Ridges ⛰️';
      return 'Giant Mountains 🏔️';
    case 'wind_ms':
      if (val < 8) return 'Gentle Breeze 🍃';
      if (val < 18) return 'Brisk Winds 💨';
      return 'Strong Gales 🌪️';
    default:
      return '';
  }
}

/**
 * Calculates normalized weights from current user sliders
 */
function getNormalizedUserWeights() {
  const raw = state.userSliders;
  const keys = Object.keys(raw);
  let sum = 0;
  for (const k of keys) {
    sum += Number(raw[k]) || 0;
  }
  const norm = {};
  for (const k of keys) {
    norm[k] = sum > 0 ? (Number(raw[k]) || 0) / sum : (1 / keys.length);
  }
  return norm;
}

/**
 * Gets required diamonds to enter each site at current level
 * (Rule 1: Loaded from config.diamonds.required_per_site)
 */
function getRequiredDiamondsForCurrentLevel() {
  const reqMap = state.config?.diamonds?.required_per_site || { '1': 5, '2': 10, '3': 15 };
  return reqMap[String(state.currentLevel)] || 5;
}

/**
 * Handles picking up a diamond on the Martian terrain
 */
function handleDiamondPickup(diamondId) {
  state.diamondsCollected++;
  sound.playDiamondPickup();
  showDiamondPickupToast();
  updateDiamondHUD();
}

/**
 * Floating notification when a diamond is gathered
 */
function showDiamondPickupToast() {
  const existing = document.querySelector('.diamond-pickup-toast');
  if (existing) existing.remove();

  const req = getRequiredDiamondsForCurrentLevel();
  const toast = document.createElement('div');
  toast.className = 'diamond-pickup-toast';
  toast.innerHTML = `💎 +1 Diamond Gathered! (${state.diamondsCollected}/${req})`;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 1400);
}

/**
 * Updates dynamic diamond badges on HUD and header
 */
function updateDiamondHUD() {
  const req = getRequiredDiamondsForCurrentLevel();
  const isReady = state.diamondsCollected >= req;

  // 3D HUD Badge
  const hudBadge = document.getElementById('diamond-hud-badge');
  if (hudBadge) {
    hudBadge.className = `diamond-counter-badge ${isReady ? 'ready' : 'needed'}`;
    hudBadge.innerHTML = `
      <span>💎 Diamonds:</span>
      <span>${state.diamondsCollected} / ${req}</span>
      <span style="font-size: 0.72rem; opacity: 0.85;">(${isReady ? 'Site Access Ready ✓' : 'Collect More'})</span>
    `;
  }

  // Header Badge
  const headerBadge = document.getElementById('header-diamond-badge');
  if (headerBadge) {
    headerBadge.className = `diamond-counter-badge ${isReady ? 'ready' : 'needed'}`;
    headerBadge.innerHTML = `💎 ${state.diamondsCollected} / ${req} Needed`;
  }
}

/**
 * Updates the right-side Analog Sites Dock (Green=Completed, Red=Failed, Neutral=Unattempted)
 */
function updateSiteDockVisuals() {
  const dock = document.getElementById('sites-dock-panel');
  if (!dock) return;

  const currentEarned = state.earnedParts[state.currentLevel];
  const currentFailed = state.failedZones[state.currentLevel];

  dock.querySelectorAll('.site-dock-item').forEach(btn => {
    const zoneId = btn.dataset.zoneId;
    const isEarned = currentEarned.has(zoneId);
    const isFailed = currentFailed.has(zoneId);

    btn.classList.remove('completed', 'failed', 'unattempted');
    const labelEl = btn.querySelector('.dock-status-label');
    const indicatorEl = btn.querySelector('.dock-status-indicator');

    if (isEarned) {
      btn.classList.add('completed');
      if (labelEl) labelEl.textContent = 'Completed ✓';
      if (indicatorEl) {
        indicatorEl.className = 'dock-status-indicator completed';
        indicatorEl.innerHTML = '<span>✓</span>';
      }
    } else if (isFailed) {
      btn.classList.add('failed');
      if (labelEl) labelEl.textContent = 'Failed ✕ (Retry)';
      if (indicatorEl) {
        indicatorEl.className = 'dock-status-indicator failed';
        indicatorEl.innerHTML = '<span>✕</span>';
      }
    } else {
      btn.classList.add('unattempted');
      if (labelEl) labelEl.textContent = 'Unattempted';
      if (indicatorEl) {
        indicatorEl.className = 'dock-status-indicator unattempted';
        indicatorEl.innerHTML = '<span>○</span>';
      }
    }
  });
}

/**
 * Alert modal when player lacks required diamonds to enter a site
 */
function openDiamondLockModal(zoneId, required, current) {
  state.activeModal = 'diamond_lock';
  if (state.scene3d) state.scene3d.setPaused(true);

  const zone = state.marsZones.find(z => z.id === zoneId);
  const diff = required - current;

  modalContainerEl.innerHTML = `
    <div class="modal-overlay" id="lock-modal-overlay">
      <div class="modal-content" style="max-width: 580px; text-align: center;">
        <button class="close-modal-btn" id="close-modal-x" title="Close">✕</button>

        <div style="font-size: 3rem; margin-bottom: 0.5rem;">🔒💎</div>
        <h2 style="font-size: 1.6rem; color: #ff5252; margin-bottom: 0.5rem;">Martian Site Entry Restricted</h2>
        <div class="brand-badge" style="margin: 0 auto 1rem auto;">Level ${state.currentLevel} Energy Calibration Protocol</div>

        <div class="diamond-lock-banner">
          <div class="diamond-lock-icon">⚠️</div>
          <div class="diamond-lock-text" style="text-align: left;">
            <h3>Diamond Crystal Authorization Required</h3>
            <p>
              To penetrate the ion barrier and access <strong>${zone?.name || 'this Martian zone'}</strong> at Level ${state.currentLevel}, 
              you must calibrate your scanner with at least <strong>${required} glowing diamonds</strong>.
            </p>
          </div>
        </div>

        <div style="background: rgba(16, 24, 38, 0.85); border: 1px solid var(--border-color); border-radius: 8px; padding: 1rem; margin-bottom: 1.5rem; display: flex; justify-content: space-around; align-items: center;">
          <div>
            <div style="font-size: 0.8rem; color: var(--text-muted);">Current Inventory</div>
            <div style="font-size: 1.5rem; font-weight: 800; font-family: var(--font-mono); color: var(--cyan-bright);">${current} 💎</div>
          </div>
          <div style="font-size: 1.5rem; color: var(--text-dim);">➔</div>
          <div>
            <div style="font-size: 0.8rem; color: var(--text-muted);">Required for Level ${state.currentLevel}</div>
            <div style="font-size: 1.5rem; font-weight: 800; font-family: var(--font-mono); color: #ffb703;">${required} 💎</div>
          </div>
          <div style="font-size: 1.5rem; color: var(--text-dim);">➔</div>
          <div>
            <div style="font-size: 0.8rem; color: var(--text-muted);">Needed to Collect</div>
            <div style="font-size: 1.5rem; font-weight: 800; font-family: var(--font-mono); color: #ff5252;">${diff} More</div>
          </div>
        </div>

        <p style="font-size: 0.88rem; color: var(--text-muted); margin-bottom: 1.5rem;">
          🎮 <strong>Tip:</strong> Walk your astronaut across the red sands using <strong>W/A/S/D</strong>, arrow keys, or the <strong>on-screen joystick</strong>. Glowing cyan diamonds are scattered around the craters!
        </p>

        <button class="primary-action-btn" id="resume-diamond-hunt-btn" style="width: 100%;">
          Search for Diamonds on Mars Surface ➔
        </button>
      </div>
    </div>
  `;

  document.getElementById('close-modal-x').addEventListener('click', closeModal);
  document.getElementById('resume-diamond-hunt-btn').addEventListener('click', closeModal);
  document.getElementById('lock-modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'lock-modal-overlay') closeModal();
  });
}

/**
 * Main application render
 */
function renderApp() {
  const { config, marsZones, currentLevel, viewMode, is3DFallback } = state;
  const currentEarned = state.earnedParts[currentLevel];
  const totalZones = marsZones.length;
  const progressPct = (currentEarned.size / totalZones) * 100;
  const shipHealthPct = Math.round((currentEarned.size / totalZones) * 100);
  const requiredDiamonds = getRequiredDiamondsForCurrentLevel();

  // Clean up any existing 3D scene before re-rendering DOM
  if (state.scene3d) {
    state.scene3d.destroy();
    state.scene3d = null;
  }

  appEl.innerHTML = `
    <header class="main-header">
      <div class="header-top-bar">
        <!-- Top Left: Logo + ONLY "Infinite Nebula" (no "Team ZeroGravity") -->
        <div class="header-brand-left">
          <img src="./Logo.jpeg" alt="Infinite Nebula Logo" class="brand-logo-img" />
          <h1 class="brand-game-title">Infinite Nebula</h1>
        </div>

        <!-- Top Right: "Our Analog Report" icon button + Controls -->
        <div class="header-actions-right">
          <button class="report-pill-btn" id="analog-report-nav-btn" title="View technical comparison report: Cauvery Delta vs. Jezero Crater">
            <span class="report-btn-icon">📊</span>
            <span class="report-btn-text">Our Analog Report</span>
            <span class="report-btn-arrow">↓</span>
          </button>
          <div class="diamond-counter-badge ${state.diamondsCollected >= requiredDiamonds ? 'ready' : 'needed'}" id="header-diamond-badge" title="Collect diamonds on Mars surface to access research sites">
            💎 ${state.diamondsCollected} / ${requiredDiamonds} Needed
          </div>
          <button class="sound-toggle-btn ${sound.isEnabled ? 'active' : ''}" id="sound-toggle-btn" title="Toggle Synthesized Audio">
            ${sound.isEnabled ? '🔊 Sound: ON' : '🔇 Sound: OFF'}
          </button>
          <button class="hud-toggle-btn" id="credits-btn">📜 Credits</button>
          <button class="hud-toggle-btn" id="replay-cutscene-btn">🎬 Intro Story</button>
          <button class="hud-toggle-btn ${viewMode === '3d' ? 'active' : ''}" id="toggle-view-btn" ${is3DFallback ? 'title="3D disabled by config or WebGL unavailable"' : ''}>
            ${viewMode === '3d' ? '🎮 3D Surface' : '🗺️ 2D Map'}
          </button>
        </div>
      </div>

      <div class="title-row">
        <div class="fun-mission-banner">
          <div class="fun-mission-tagline">
            👨‍🚀 <strong>Story:</strong> Crash-landed on Mars! Help Alien Zorg find Earth twins for 5 Mars sites to fix your spaceship!
          </div>
          <div class="fun-game-steps">
            <span class="step-pill">1️⃣ Gather 💎 Crystals</span>
            <span class="step-arrow">➔</span>
            <span class="step-pill">2️⃣ Find Earth Twin 🌍</span>
            <span class="step-arrow">➔</span>
            <span class="step-pill">3️⃣ Heal Your Rocket 🚀</span>
          </div>
        </div>
        <div class="level-selector-bar">
          <span style="font-size: 0.8rem; color: var(--text-dim); text-transform: uppercase; font-weight: 700;">Difficulty:</span>
          <button class="level-btn ${currentLevel === 1 ? 'active' : ''}" data-level="1">Level 1: Easy (5 💎)</button>
          <button class="level-btn ${currentLevel === 2 ? 'active' : ''}" data-level="2">Level 2: Medium (10 💎)</button>
          <button class="level-btn ${currentLevel === 3 ? 'active' : ''}" data-level="3">Level 3: Explorer (15 💎)</button>
        </div>
      </div>
    </header>

    <!-- Spaceship Parts Progress Section -->
    <section class="ship-progress-section">
      <div class="ship-progress-header">
        <div class="ship-progress-title">
          <span>🚀 Spaceship Reconstruction Telemetry (Level ${currentLevel})</span>
        </div>
        <div class="ship-progress-counter">
          Modules Secured: ${currentEarned.size} / ${totalZones}
        </div>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width: ${progressPct}%"></div>
      </div>

      <!-- Spaceship Hull Health Bar -->
      <div class="spaceship-health-container">
        <div class="spaceship-health-header">
          <span>🛠️ Spaceship Hull Integrity & System Healing:</span>
          <span style="font-family: var(--font-mono); color: ${shipHealthPct >= 80 ? 'var(--green-bright)' : (shipHealthPct >= 40 ? '#ffea00' : 'var(--red-alert)')}">
            ${shipHealthPct}% ${shipHealthPct === 100 ? '• FULLY RESTORED & READY FOR LAUNCH 🚀' : '• SYSTEMS DAMAGED'}
          </span>
        </div>
        <div class="spaceship-health-track">
          <div class="spaceship-health-fill ${shipHealthPct >= 80 ? 'high' : (shipHealthPct >= 40 ? 'medium' : '')}" style="width: ${shipHealthPct}%"></div>
        </div>
      </div>

      <div class="ship-slots-grid">
        ${marsZones.map(zone => {
          const part = config.ship_parts?.[zone.id] || { name: 'Spaceship Module', icon: '⚙️' };
          const isEarned = currentEarned.has(zone.id);
          return `
            <div class="ship-slot-card ${isEarned ? 'earned' : ''}">
              <div class="ship-slot-icon">${part.icon}</div>
              <div class="ship-slot-info">
                <span class="ship-slot-name">${part.name}</span>
                <span class="ship-slot-status">${isEarned ? 'INSTALLED ✓' : 'Awaiting Analog Analysis'}</span>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </section>

    <!-- Main Exploration Arena: Viewport + Right-Side Analog Sites Dock -->
    <div class="game-arena-wrapper">
      ${viewMode === '3d' ? `
        <!-- 3D Three.js Surface Exploration Viewport -->
        <div class="viewport3d-container" id="viewport3d-box">
          <div class="viewport3d-canvas" id="canvas3d-container"></div>

          <!-- Top HUD Overlay -->
          <div class="hud-top-bar">
            <div style="display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap;">
              <div class="hud-telemetry-badge">
                <span>🔴 MARS SURFACE EVA</span>
                <span>PRESSURE: 600 Pa</span>
                <span>GRAVITY: 3.71 m/s²</span>
              </div>
              <div class="diamond-counter-badge ${state.diamondsCollected >= requiredDiamonds ? 'ready' : 'needed'}" id="diamond-hud-badge">
                <span>💎 Diamonds:</span>
                <span>${state.diamondsCollected} / ${requiredDiamonds}</span>
                <span style="font-size: 0.72rem; opacity: 0.85;">(${state.diamondsCollected >= requiredDiamonds ? 'Site Entry Ready ✓' : 'Collect More'})</span>
              </div>
            </div>
            <div class="teleport-chips-bar">
              <span style="font-size: 0.75rem; color: var(--text-dim); margin-right: 0.25rem;">Quick Beacon:</span>
              ${marsZones.map(z => `
                <button class="teleport-chip" data-zone-id="${z.id}">${z.name}</button>
              `).join('')}
            </div>
          </div>

          <!-- Bottom HUD Overlay -->
          <div class="hud-bottom-bar">
            <div class="hud-controls-hint">
              🎮 Controls: <strong>W/A/S/D</strong> (S walks back), <strong>Arrow Keys</strong> or <strong>Touch Joystick</strong> • <strong>SPACE / ENTER / Button</strong> to Enter Site
            </div>
            <div id="proximity-prompt-container"></div>
          </div>
        </div>
      ` : `
        <div class="viewport2d-safe-container">
          <div class="safe-mode-banner">
            <h3>🗺️ 2D Mission Map Safe Mode</h3>
            <p>3D acceleration disabled or switched to flat telemetry. Select any Martian target site on the right-hand panel to examine planetary parameters and compare terrestrial analogs.</p>
          </div>
        </div>
      `}

      <!-- Right-Side Analog Sites Dock (Completed=Green, Failed=Red, Unattempted=Neutral) -->
      <aside class="sites-dock-panel" id="sites-dock-panel">
        <div class="dock-header">
          <div class="dock-title-row">
            <h4>ANALOG TARGET SITES</h4>
            <span class="dock-level-badge">LVL ${currentLevel}</span>
          </div>
          <div class="dock-subtitle">Click to target & inspect site</div>
        </div>

        <div class="dock-items-list">
          ${marsZones.map(zone => {
            const isEarned = currentEarned.has(zone.id);
            const isFailed = state.failedZones[currentLevel].has(zone.id);
            let statusClass = 'unattempted';
            let statusText = 'Unattempted';
            let statusGlyph = '○';

            if (isEarned) {
              statusClass = 'completed';
              statusText = 'Completed ✓';
              statusGlyph = '✓';
            } else if (isFailed) {
              statusClass = 'failed';
              statusText = 'Failed ✕ (Retry)';
              statusGlyph = '✕';
            }

            const part = config.ship_parts?.[zone.id];

            return `
              <button class="site-dock-item ${statusClass}" data-zone-id="${zone.id}" title="${zone.name}: ${statusText}">
                <div class="dock-item-main">
                  <span class="dock-icon">${part?.icon || '📍'}</span>
                  <div class="dock-item-details">
                    <div class="dock-site-name">${zone.name}</div>
                    <div class="dock-status-label">${statusText}</div>
                  </div>
                </div>
                <div class="dock-status-indicator ${statusClass}">
                  <span>${statusGlyph}</span>
                </div>
              </button>
            `;
          }).join('')}
        </div>

        <div class="dock-legend">
          <div class="legend-row"><span class="legend-dot completed"></span> Completed</div>
          <div class="legend-row"><span class="legend-dot failed"></span> Failed</div>
          <div class="legend-row"><span class="legend-dot unattempted"></span> Unattempted</div>
        </div>
      </aside>
    </div>

    <!-- Dedicated NASA Analog Technical Report Section -->
    <section class="analog-report-section" id="analog-report-section">
      <div class="report-header-banner">
        <div class="report-badge-row">
          <span class="report-category-badge">PLANETARY ANALOG & COMPARATIVE PLANETOLOGY TECHNICAL REPORT</span>
          <div class="report-header-actions">
            <a href="./Report.pdf" download="Cauvery_vs_Jezero_Analog_Report.pdf" class="report-download-btn" title="Download updated PDF document">
              📥 Download PDF Report
            </a>
            <button class="report-scroll-top-btn" id="report-back-to-game-btn" title="Return to interactive 3D Martian explorer">
              ⬆️ Return to Game
            </button>
          </div>
        </div>
        <h2 class="report-main-title">Domain-Scoped Empirical Evaluation of the Cauvery Delta (Earth) as a Terrestrial Analog for Jezero Crater (Mars)</h2>
        <p class="report-subtitle">
          Quantitative Stratigraphic Alignment, Boundary-Condition Divergences, and Mars 2020 Payload Calibration Framework
        </p>
        <div class="report-meta-badges" style="margin-top: 1rem; display: flex; gap: 0.65rem; flex-wrap: wrap;">
          <span class="report-category-badge" style="background: rgba(255, 145, 0, 0.12); color: #ff9100; border-color: rgba(255, 145, 0, 0.35);">
            🎯 Target: Jezero Crater Western Fan, Mars • 🌍 Site: Cauvery Alluvial-Deltaic Basin, Tamil Nadu, India
          </span>
          <span class="report-category-badge" style="background: rgba(0, 230, 118, 0.12); color: #00e676; border-color: rgba(0, 230, 118, 0.35);">
            🔬 Classification: Stratigraphic & Geomorphological Analog (~79% Index)
          </span>
        </div>
      </div>

      <!-- 1. Executive Summary & Scientific Scope -->
      <article class="report-card">
        <h3 class="report-section-heading"><span class="section-num">1.</span> Executive Summary & Scientific Scope</h3>
        
        <div class="report-callout-box" style="margin-top: 0; margin-bottom: 1.25rem;">
          <div class="callout-title">Key Analytical Finding</div>
          <p class="callout-body">
            Comparative analysis across six geomorphological and atmospheric parameters demonstrates that the <strong>Cauvery Delta is a high-fidelity stratigraphic and depositional analog (~79% morphological alignment)</strong> for ancient fluvio-lacustrine processes in Jezero Crater, while <strong>diverging sharply across modern atmospheric boundary conditions (5%–35% alignment)</strong>. Decoupling geomorphological mechanics from contemporary climate prevents false-positive analog classification and enables direct calibration support for NASA’s Mars 2020 instruments.
          </p>
        </div>

        <p class="report-prose">
          Planetary analog research requires strict physical scoping to ensure terrestrial field sites accurately represent extraterrestrial processes without conflating unrelated environmental regimes. Although the Cauvery Delta on Earth and Jezero Crater on Mars are separated by 225 million kilometers and approximately 3.5 billion years of planetary evolution, both systems record the deceleration of sediment-laden fluvial channels entering a standing body of water.
        </p>

        <p class="report-prose">
          This investigation synthesizes long-term climatological normals from the <strong>India Meteorological Department (IMD, 1981–2010)</strong>, physiographic records from <strong>Tamil Nadu Agricultural University (TNAU)</strong>, and surface telemetry from NASA’s Mars Environmental Dynamics Analyzer (<strong>NASA JPL MEDA</strong>). Rather than treating the Cauvery Delta as a holistic planetary testbed, this report establishes a <strong>Dual-Axis Analog Framework</strong> that isolates valid sedimentary and structural parallels from non-analogous modern atmospheric physics.
        </p>
      </article>

      <!-- 2. Six-Parameter Empirical Comparison -->
      <article class="report-card">
        <h3 class="report-section-heading"><span class="section-num">2.</span> Six-Parameter Empirical Comparison</h3>
        <p class="report-prose-sub">
          To quantify analog validity across geological and meteorological domains, six core physical parameters were benchmarked between the Cauvery Delta apex/plain and Jezero Crater.
        </p>

        <div class="report-table-wrapper">
          <table class="report-data-table">
            <thead>
              <tr>
                <th>Parameter</th>
                <th>Cauvery Delta (Earth)</th>
                <th>Jezero Crater (Mars)</th>
                <th style="text-align: center;">Empirical Alignment</th>
                <th>Analytical Verdict</th>
                <th>Primary Source</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Vertical Relief</strong><br><span class="table-param-key">(relief_m)</span></td>
                <td>88 m</td>
                <td>210 m</td>
                <td style="text-align: center; font-weight: 700; color: #00e676; font-family: var(--font-mono);">75%</td>
                <td><span class="report-verdict-tag green">Strong Analog</span> <span class="verdict-note">(Same-order fan scale)</span></td>
                <td>TNAU / SEPM (2025)</td>
              </tr>
              <tr>
                <td><strong>Delta Slope</strong><br><span class="table-param-key">(Foreset Midpoint)</span></td>
                <td>0.5° <span class="verdict-note">(&lt;1° plain)</span></td>
                <td>5.5° <span class="verdict-note">(0–2° bottomset; 2–9° foreset)</span></td>
                <td style="text-align: center; font-weight: 700; color: #00e676; font-family: var(--font-mono);">82%</td>
                <td><span class="report-verdict-tag green">Strong Analog</span> <span class="verdict-note">(Low-gradient alluvial profile)</span></td>
                <td>TNAU / Goudge et al.</td>
              </tr>
              <tr>
                <td><strong>Mean Wind Speed</strong><br><span class="table-param-key">(wind_ms)</span></td>
                <td>4.0 m/s</td>
                <td>3.2 m/s</td>
                <td style="text-align: center; font-weight: 700; color: #ffb300; font-family: var(--font-mono);">80% <span style="font-size: 0.72rem; opacity: 0.8;">(Velocity only)</span></td>
                <td><span class="report-verdict-tag amber">Misleading</span> <span class="verdict-note">(1% air density on Mars)</span></td>
                <td>MDPI (2023) / MEDA Winds</td>
              </tr>
              <tr>
                <td><strong>Relative Humidity</strong><br><span class="table-param-key">(Modern Regime)</span></td>
                <td>71.0% <span class="verdict-note">(Mean)</span></td>
                <td>29.0% <span class="verdict-note">(Night max; ~0% day)</span></td>
                <td style="text-align: center; font-weight: 700; color: #ff5252; font-family: var(--font-mono);">35%</td>
                <td><span class="report-verdict-tag red">Divergent</span> <span class="verdict-note">(Hyperarid Martian desiccation)</span></td>
                <td>IMD / MEDA Humidity</td>
              </tr>
              <tr>
                <td><strong>Diurnal Temp Swing</strong><br><span class="table-param-key">(Modern Climate)</span></td>
                <td>7.7 °C</td>
                <td>61.0 °C</td>
                <td style="text-align: center; font-weight: 700; color: #ff5252; font-family: var(--font-mono);">12%</td>
                <td><span class="report-verdict-tag red">Divergent</span> <span class="verdict-note">(Thin ~6 mbar CO2 atmosphere)</span></td>
                <td>IMD / NASA JPL MEDA</td>
              </tr>
              <tr>
                <td><strong>Mean Air Temp</strong><br><span class="table-param-key">(Modern Climate)</span></td>
                <td>+29.0 °C</td>
                <td>−52.5 °C <span class="verdict-note">(−22 °C to −83 °C)</span></td>
                <td style="text-align: center; font-weight: 700; color: #ff5252; font-family: var(--font-mono);">5%</td>
                <td><span class="report-verdict-tag red">Divergent</span> <span class="verdict-note">(81.5 °C thermal gap)</span></td>
                <td>IMD / NASA JPL MEDA</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="figure-caption" style="text-align: left; margin-top: 0.5rem; margin-bottom: 1.5rem;">
          Table 1: Quantitative comparison of geomorphological parameters (top two rows) versus modern atmospheric boundary conditions (bottom four rows) across the Cauvery Delta and Jezero Crater.
        </div>

        <!-- Figure 1 Visual Comparison Grid -->
        <div class="report-figure-card">
          <div class="figure-title">Figure 1: Cauvery Delta vs. Jezero Crater: 6-Parameter Empirical Comparison</div>
          <div class="figure-grid">
            <div class="metric-card">
              <div class="metric-header">Mean Air Temp (°C)<br><span class="metric-sub">(Modern Climate)</span></div>
              <div class="metric-bars">
                <div class="metric-item">
                  <span class="metric-label">Cauvery (Earth)</span>
                  <div class="metric-val pos">+29.0 °C</div>
                </div>
                <div class="metric-item">
                  <span class="metric-label">Jezero (Mars)</span>
                  <div class="metric-val neg">-52.5 °C</div>
                </div>
              </div>
            </div>

            <div class="metric-card">
              <div class="metric-header">Diurnal Swing (°C)<br><span class="metric-sub">(Modern Climate)</span></div>
              <div class="metric-bars">
                <div class="metric-item">
                  <span class="metric-label">Cauvery (Earth)</span>
                  <div class="metric-val calm">7.7 °C</div>
                </div>
                <div class="metric-item">
                  <span class="metric-label">Jezero (Mars)</span>
                  <div class="metric-val extreme">61.0 °C</div>
                </div>
              </div>
            </div>

            <div class="metric-card">
              <div class="metric-header">Rel. Humidity (%)<br><span class="metric-sub">(Night Max on Mars)</span></div>
              <div class="metric-bars">
                <div class="metric-item">
                  <span class="metric-label">Cauvery (Earth)</span>
                  <div class="metric-val high">71.0 %</div>
                </div>
                <div class="metric-item">
                  <span class="metric-label">Jezero (Mars)</span>
                  <div class="metric-val low">29.0 %</div>
                </div>
              </div>
            </div>

            <div class="metric-card">
              <div class="metric-header">Mean Wind (m/s)<br><span class="metric-sub">(1% Air Density on Mars)</span></div>
              <div class="metric-bars">
                <div class="metric-item">
                  <span class="metric-label">Cauvery (Earth)</span>
                  <div class="metric-val wind">4.0 m/s</div>
                </div>
                <div class="metric-item">
                  <span class="metric-label">Jezero (Mars)</span>
                  <div class="metric-val wind-mars">3.2 m/s</div>
                </div>
              </div>
            </div>

            <div class="metric-card">
              <div class="metric-header">Delta Slope (°)<br><span class="metric-sub">(Foreset Midpoint)</span></div>
              <div class="metric-bars">
                <div class="metric-item">
                  <span class="metric-label">Cauvery (Earth)</span>
                  <div class="metric-val geo">0.5 °</div>
                </div>
                <div class="metric-item">
                  <span class="metric-label">Jezero (Mars)</span>
                  <div class="metric-val geo-mars">5.5 °</div>
                </div>
              </div>
            </div>

            <div class="metric-card">
              <div class="metric-header">Vertical Relief (m)<br><span class="metric-sub">(Preserved Fan)</span></div>
              <div class="metric-bars">
                <div class="metric-item">
                  <span class="metric-label">Cauvery (Earth)</span>
                  <div class="metric-val relief">88 m</div>
                </div>
                <div class="metric-item">
                  <span class="metric-label">Jezero (Mars)</span>
                  <div class="metric-val relief-mars">210 m</div>
                </div>
              </div>
            </div>
          </div>
          <div class="figure-caption">Figure 1: Side-by-side comparison of modern climate (top row and wind) versus deltaic geomorphology (bottom middle and right).</div>
        </div>
      </article>

      <!-- 3. Geomorphological & Stratigraphic Alignment -->
      <article class="report-card">
        <h3 class="report-section-heading"><span class="section-num">3.</span> Geomorphological & Stratigraphic Alignment</h3>
        <p class="report-prose">
          Evaluating Jezero Crater’s ancient aqueous history requires terrestrial systems governed by comparable hydraulic energy gradients and sediment sorting mechanics (<strong>Goudge et al.; SEPM, 2025</strong>). Three primary geological processes validate the Cauvery Delta as a structural analog:
        </p>

        <ul class="report-features-list">
          <li>
            <div class="list-bullet">🌊</div>
            <div>
              <strong>Low-Gradient Alluvial Architecture:</strong> The Cauvery Delta plain slopes gently eastward at &lt;1° (~0.5° average) across 88 m of vertical relief (<strong>TNAU</strong>). This depositional geometry closely parallels Jezero Crater’s 0–2° bottomset lakebed strata, while Jezero’s steeper 2–9° (5.5° midpoint) foreset beds capture progradational delta-front advancement across a 210 m preserved fan (<strong>SEPM, 2025</strong>).
            </div>
          </li>
          <li>
            <div class="list-bullet">⚡</div>
            <div>
              <strong>Episodic Flood Pulsing & Facies Stacking:</strong> Seasonal monsoon discharge cycles in the Cauvery basin alternate with prolonged low-flow periods, depositing coarse channel sands and gravels directly atop fine-grained lacustrine clays. Perseverance rover observations along Jezero’s western fan reveal an analogous stratigraphic succession: high-energy boulder conglomerates capping fine-grained mudstones (<strong>SEPM, 2025</strong>).
            </div>
          </li>
          <li>
            <div class="list-bullet">🔬</div>
            <div>
              <strong>Biosignature Entombment Potential:</strong> Rapid sedimentation within low-permeability, clay-rich bottomset muds in the Cauvery system isolates organic matter from oxidative degradation. In Jezero Crater, fine-grained clay horizons formed under equivalent low-energy lacustrine settling represent primary astrobiological targets capable of shielding ancient Martian organic molecules from surface oxidation and ionizing radiation.
            </div>
          </li>
        </ul>
      </article>

      <!-- 4. Boundary Condition Divergences & Physical Constraints -->
      <article class="report-card">
        <h3 class="report-section-heading"><span class="section-num">4.</span> Boundary Condition Divergences & Physical Constraints</h3>
        <p class="report-prose">
          Treating the Cauvery Delta as an uncalibrated, all-purpose planetary analog introduces four fundamental physical errors under modern Martian and Lunar boundary conditions:
        </p>

        <div class="divergence-grid">
          <div class="divergence-card">
            <div class="divergence-header">
              <span class="divergence-icon">🌡️</span>
              <h4>Thermal Regime Discrepancy (81.5 °C Mean Gap)</h4>
            </div>
            <p>
              Jezero Crater’s tenuous ~6 mbar CO2 atmosphere provides negligible thermal buffering, driving a 61.0 °C diurnal temperature swing between a −22 °C daytime high and a −83 °C nighttime low around a −52.5 °C mean (<strong>NASA JPL MEDA</strong>). In contrast, the Cauvery Delta’s dense, moisture-rich tropical atmosphere constrains daily temperature variation to 7.7 °C around +29.0 °C (<strong>IMD, 1981–2010</strong>).
            </p>
          </div>

          <div class="divergence-card">
            <div class="divergence-header">
              <span class="divergence-icon">🏜️</span>
              <h4>Hyperarid Desiccation</h4>
            </div>
            <p>
              While the Cauvery Delta sustains a 71.0% mean relative humidity supporting dense vascular vegetation and active soil microbial ecosystems, Jezero Crater’s 29.0% relative humidity occurs strictly as a freezing nocturnal peak, plummeting near 0% during daytime hours (<strong>MEDA Humidity</strong>).
            </p>
          </div>

          <div class="divergence-card">
            <div class="divergence-header">
              <span class="divergence-icon">💨</span>
              <h4>Aerodynamic Force Scaling Illusion</h4>
            </div>
            <p>
              Although mean near-surface wind speeds appear superficially similar (4.0 m/s in Tiruchirappalli vs. 3.2 m/s in Jezero; <strong>MDPI, 2023; MEDA Winds</strong>), aerodynamic dynamic pressure scales linearly with fluid density (<em>q = ½ ρ v²</em>). Because Martian atmospheric density is ~1% that of Earth, a 3.2 m/s wind in Jezero exerts roughly <strong>60–100× less mechanical force</strong> than a 4.0 m/s breeze in coastal Tamil Nadu.
            </p>
          </div>

          <div class="divergence-card">
            <div class="divergence-header">
              <span class="divergence-icon">🌑</span>
              <h4>Zero Lunar Applicability</h4>
            </div>
            <p>
              Because the Moon lacks an atmosphere, sustained liquid water, and sedimentary basins, fluvio-deltaic analogs apply exclusively to ancient Mars (and hydrocarbon-bearing basins on Saturn’s moon Titan) and hold <strong>zero validity</strong> for Lunar surface operations.
            </p>
          </div>
        </div>

        <!-- Figure 2: Analog Validity Breakdown -->
        <div class="report-figure-card">
          <div class="figure-title">Figure 2: Analog Validity Breakdown: Geomorphology vs. Modern Climate</div>
          <div class="breakdown-chart">
            <div class="breakdown-row">
              <div class="breakdown-label">Low-Gradient Slope <span class="breakdown-detail">(0.5° plain vs. 0–2° bottomset)</span></div>
              <div class="breakdown-track">
                <div class="breakdown-bar strong" style="width: 82%;">82% (Strong Analog)</div>
              </div>
            </div>

            <div class="breakdown-row">
              <div class="breakdown-label">Wind Speed Magnitude <span class="breakdown-detail">(4.0 vs. 3.2 m/s, velocity only)</span></div>
              <div class="breakdown-track">
                <div class="breakdown-bar strong" style="width: 80%;">80% (Misleading Velocity)</div>
              </div>
            </div>

            <div class="breakdown-row">
              <div class="breakdown-label">Alluvial-Deltaic Relief <span class="breakdown-detail">(88 m vs. 210 m fan)</span></div>
              <div class="breakdown-track">
                <div class="breakdown-bar strong" style="width: 75%;">75% (Strong Analog)</div>
              </div>
            </div>

            <div class="breakdown-row">
              <div class="breakdown-label">Relative Humidity <span class="breakdown-detail">(71% vs. 29% night max / ~0% day)</span></div>
              <div class="breakdown-track">
                <div class="breakdown-bar divergent" style="width: 35%;">35% (Divergent)</div>
              </div>
            </div>

            <div class="breakdown-row">
              <div class="breakdown-label">Diurnal Temp Swing <span class="breakdown-detail">(7.7 °C vs. 61.0 °C)</span></div>
              <div class="breakdown-track">
                <div class="breakdown-bar divergent" style="width: 12%;">12% (Divergent)</div>
              </div>
            </div>

            <div class="breakdown-row">
              <div class="breakdown-label">Mean Air Temperature <span class="breakdown-detail">(+29.0 °C vs. −52.5 °C)</span></div>
              <div class="breakdown-track">
                <div class="breakdown-bar divergent" style="width: 5%;">5% (Divergent)</div>
              </div>
            </div>
          </div>
          <div class="figure-caption">
            Figure 2: Quantitative separation of valid geomorphological/stratigraphic alignment (teal) versus divergent modern climate parameters (terracotta).
          </div>
        </div>
      </article>

      <!-- 5. Operational Methodology & Mars 2020 Calibration Framework -->
      <article class="report-card">
        <h3 class="report-section-heading"><span class="section-num">5.</span> Operational Methodology & Mars 2020 Calibration Framework</h3>
        <p class="report-prose">
          To integrate terrestrial fieldwork in the Cauvery basin into active planetary exploration workflows, this study defines a three-part technical architecture:
        </p>

        <div class="report-table-wrapper">
          <table class="report-data-table blueprint-table">
            <thead>
              <tr>
                <th style="width: 25%;">Framework Component</th>
                <th style="width: 40%;">Technical Implementation</th>
                <th style="width: 35%;">Planetary Science & Mission Utility</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>1. Dual-Axis Analog Index</strong></td>
                <td>Decouples site scoring into two independent axes: <em>Geomorphological Alignment</em> (slope, vertical relief, facies architecture) and <em>Modern Climate Alignment</em> (temperature, diurnal swing, humidity, density-scaled wind pressure).</td>
                <td>Eliminates false-positive site selection by rigorously certifying the Cauvery Delta as a <strong>stratigraphic analog (~79% match)</strong> while disqualifying it as a hardware thermal or aerodynamic testbed.</td>
              </tr>
              <tr>
                <td><strong>2. Payload Calibration Mapping</strong></td>
                <td>Maps buried paleochannels, gravel-clay interfaces, and organic-bearing mudstones across the Cauvery plain as terrestrial dielectric and spectroscopic reference targets.</td>
                <td>Provides ground-truth radar reflection profiles for Perseverance’s <strong>RIMFAX</strong> subsurface radar and mineral-organic matrix baselines for <strong>SHERLOC</strong> and <strong>PIXL</strong> spectroscopy.</td>
              </tr>
              <tr>
                <td><strong>3. Reproducible Data Architecture</strong></td>
                <td>Structures all meteorological and morphological metrics into standardized CSV/JSON schemas with verbatim IMD and NASA JPL source pointers and explicit domain-validity tags.</td>
                <td>Ensures full empirical traceability, prevents unverified parameter extrapolation, and enables direct ingestion into comparative planetary analog repositories.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="figure-caption" style="text-align: left; margin-top: 0.5rem;">
          Table 2: Domain-scoped operational framework linking Cauvery Delta field observations to active Mars 2020 Perseverance science investigations.
        </div>
      </article>

      <!-- 6. Verified Data Sources & Telemetry References -->
      <article class="report-card">
        <h3 class="report-section-heading"><span class="section-num">6.</span> Verified Data Sources & Telemetry References</h3>
        <ol class="report-citations-list" style="padding-left: 1.5rem; display: flex; flex-direction: column; gap: 0.75rem;">
          <li><strong>India Meteorological Department (IMD):</strong> 1981–2010 Climatological Normals — <em>Nagapattinam Coastal Observatory</em> (Mean Air Temperature, Diurnal Range, and Relative Humidity baselines).</li>
          <li><strong>Tamil Nadu Agricultural University (TNAU):</strong> <em>Tiruchirappalli District Agriculture & Physiographic Plan</em> (Delta plain gradient and vertical relief measurements).</li>
          <li><strong>MDPI (2023):</strong> <em>Wind Speed Analysis at Tiruchirappalli Delta Apex</em> (Near-surface terrestrial wind velocity dataset).</li>
          <li><strong>NASA Jet Propulsion Laboratory (JPL):</strong> <em>First Weather Report from Jezero Crater (Mars 2020 MEDA Sols 43–44)</em> (Atmospheric pressure, diurnal thermal range, and surface temperature extremes).</li>
          <li><strong>Mars 2020 MEDA Team:</strong> <em>Daily and Seasonal Cycles of Relative Humidity at Jezero Crater</em> (Nocturnal peak vs. daytime hyperarid desiccation profiles).</li>
          <li><strong>Goudge et al.:</strong> <em>Sedimentological Evidence for a Deltaic Origin in Jezero Crater</em> (Bottomset and foreset depositional architecture).</li>
          <li><strong>SEPM (2025):</strong> <em>Sedimentology and Stratigraphy of the Jezero Western Fan</em> (Preserved fan relief, boulder conglomerate capping facies, and mudstone stratigraphy).</li>
          <li><strong>Mars 2020 MEDA Team:</strong> <em>Near-Surface Wind Characterization at Jezero Crater</em> (Martian surface wind velocity and atmospheric density constraints).</li>
        </ol>
      </article>

      <!-- Report Section Footer -->
      <div class="report-bottom-bar">
        <a href="./Report.pdf" download="Cauvery_vs_Jezero_Analog_Report.pdf" class="report-download-btn big">
          📥 Download Full PDF Technical Report (Report.pdf)
        </a>
        <button class="report-scroll-top-btn big" id="report-bottom-return-btn">
          ⬆️ Return to Top / Game Arena
        </button>
      </div>
    </section>
  `;

  attachMainEvents();

  // Mount 3D Scene if active
  if (viewMode === '3d') {
    init3DLayer();
  }
}

/**
 * Initializes Three.js 3D Surface View
 */
function init3DLayer() {
  const container = document.getElementById('canvas3d-container');
  if (!container) return;

  try {
    state.scene3d = new MarsScene3D({
      containerEl: container,
      config: state.config,
      marsZones: state.marsZones,
      onZoneTrigger: (zoneId) => {
        sound.playClick();
        handleZoneTrigger(zoneId);
      },
      onZoneNear: (zoneId) => {
        state.nearZoneId = zoneId;
        if (zoneId) sound.playBeacon();
        updateProximityHUD(zoneId);
      },
      onDiamondCollect: (diamondId) => {
        handleDiamondPickup(diamondId);
      }
    });

    state.scene3d.init();
    state.scene3d.updateZoneVisuals(state.earnedParts[state.currentLevel]);
    const earnedCount = state.earnedParts[state.currentLevel].size;
    const initialHealth = Math.round((earnedCount / state.marsZones.length) * 100);
    state.scene3d.updateSpaceshipHealth(initialHealth);
  } catch (err) {
    console.warn('3D initialization failed, falling back to 2D flat mode:', err);
    state.viewMode = '2d';
    state.is3DFallback = true;
    renderApp();
  }
}

/**
 * Updates interactive HUD prompt when approaching a glowing 3D beacon
 */
function updateProximityHUD(zoneId) {
  const container = document.getElementById('proximity-prompt-container');
  if (!container) return;

  if (!zoneId) {
    container.innerHTML = '';
    return;
  }

  const zone = state.marsZones.find(z => z.id === zoneId);
  const part = state.config.ship_parts?.[zoneId];
  const requiredDiamonds = getRequiredDiamondsForCurrentLevel();
  const isEarned = state.earnedParts[state.currentLevel].has(zoneId);
  const hasEnoughDiamonds = state.diamondsCollected >= requiredDiamonds;

  container.innerHTML = `
    <div class="proximity-prompt-box" id="enter-zone-prompt-btn" style="${!isEarned && !hasEnoughDiamonds ? 'background: linear-gradient(135deg, rgba(255, 145, 0, 0.95), rgba(255, 61, 0, 0.95));' : ''}">
      <span>📍 ENTER ${zone.name.toUpperCase()} (${part?.icon} ${part?.name})</span>
      <span style="font-size: 0.8rem; background: rgba(0,0,0,0.25); padding: 0.2rem 0.5rem; border-radius: 4px;">
        ${!isEarned && !hasEnoughDiamonds ? `🔒 LACK ${requiredDiamonds - state.diamondsCollected} 💎 (CLICK TO INSPECT)` : 'PRESS SPACE / CLICK HERE ➔'}
      </span>
    </div>
  `;

  const btn = document.getElementById('enter-zone-prompt-btn');
  if (btn) {
    btn.addEventListener('click', () => {
      sound.playClick();
      handleZoneTrigger(zoneId);
    });
  }
}

/**
 * Common entry point for entering a zone
 */
function handleZoneTrigger(zoneId) {
  const isAlreadyEarned = state.earnedParts[state.currentLevel].has(zoneId);
  const requiredDiamonds = getRequiredDiamondsForCurrentLevel();

  // Enforce diamond collection requirement for unearned sites
  if (!isAlreadyEarned && state.diamondsCollected < requiredDiamonds) {
    sound.playError();
    openDiamondLockModal(zoneId, requiredDiamonds, state.diamondsCollected);
    return;
  }

  if (state.scene3d) {
    state.scene3d.setPaused(true);
  }

  if (state.currentLevel === 3) {
    openLevel3Studio(zoneId);
  } else {
    openZoneModal(zoneId);
  }
}

/**
 * Event listeners for main hub
 */
function attachMainEvents() {
  // Sound toggle button
  const soundBtn = document.getElementById('sound-toggle-btn');
  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      const enabled = sound.toggle();
      soundBtn.textContent = enabled ? '🔊 Sound: ON' : '🔇 Sound: OFF';
      soundBtn.classList.toggle('active', enabled);
    });
  }

  // Credits button
  const creditsBtn = document.getElementById('credits-btn');
  if (creditsBtn) {
    creditsBtn.addEventListener('click', () => {
      sound.playClick();
      openCreditsModal();
    });
  }

  // Replay cutscene button
  const cutsceneBtn = document.getElementById('replay-cutscene-btn');
  if (cutsceneBtn) {
    cutsceneBtn.addEventListener('click', () => {
      sound.playClick();
      state.currentSlideIndex = 0;
      openCutsceneModal();
    });
  }

  // View mode toggle
  const toggleBtn = document.getElementById('toggle-view-btn');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      sound.playClick();
      if (state.is3DFallback && state.viewMode === '2d') {
        alert('3D mode is currently unavailable or disabled in configuration.');
        return;
      }
      state.viewMode = (state.viewMode === '3d') ? '2d' : '3d';
      renderApp();
    });
  }

  // Teleport chips
  document.querySelectorAll('.teleport-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      sound.playClick();
      const zoneId = chip.dataset.zoneId;
      if (state.scene3d) {
        state.scene3d.teleportToZone(zoneId);
      }
    });
  });

  // Level switcher
  appEl.querySelectorAll('.level-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sound.playClick();
      const level = parseInt(btn.dataset.level, 10);
      if (level !== state.currentLevel) {
        state.currentLevel = level;
        renderApp();
      }
    });
  });

  // Right-side Analog Target Site dock items
  appEl.querySelectorAll('.site-dock-item').forEach(btn => {
    btn.addEventListener('click', () => {
      sound.playClick();
      const zoneId = btn.dataset.zoneId;
      if (state.scene3d && state.viewMode === '3d') {
        state.scene3d.teleportToZone(zoneId);
      }
      handleZoneTrigger(zoneId);
    });
  });

  // Top-Right "Our Analog Report" navigation button
  const reportNavBtn = document.getElementById('analog-report-nav-btn');
  if (reportNavBtn) {
    reportNavBtn.addEventListener('click', () => {
      sound.playClick();
      const reportSection = document.getElementById('analog-report-section');
      if (reportSection) {
        reportSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }

  // Report Section "Return to Game" buttons
  const reportBackBtn = document.getElementById('report-back-to-game-btn');
  if (reportBackBtn) {
    reportBackBtn.addEventListener('click', () => {
      sound.playClick();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  const reportBottomReturnBtn = document.getElementById('report-bottom-return-btn');
  if (reportBottomReturnBtn) {
    reportBottomReturnBtn.addEventListener('click', () => {
      sound.playClick();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
}

/**
 * ========================================================
 * PHASE 5: SOURCE CREDITS & CITATIONS MODAL
 * ========================================================
 */
function openCreditsModal() {
  state.activeModal = 'credits';
  if (state.scene3d) state.scene3d.setPaused(true);

  const { marsZones, earthSitesMap } = state;
  const earthSites = Array.from(earthSitesMap.values());

  modalContainerEl.innerHTML = `
    <div class="modal-overlay" id="credits-modal-overlay">
      <div class="modal-content credits-modal-content">
        <button class="close-modal-btn" id="close-modal-x" title="Close">✕</button>

        <div class="credits-header-box">
          <div class="brand-badge" style="margin-bottom: 0.5rem;">NASA Hackathon • Data Compliance & Transparency</div>
          <h2>📜 Scientific Data Sources & Citations</h2>
          <p style="color: var(--text-muted); font-size: 0.95rem; margin-top: 0.35rem;">
            As judged by NASA hackathon criteria, all planetary telemetry and Earth analog parameters are visibly sourced and attributed.
          </p>
        </div>

        <!-- Mars Data Sources -->
        <div class="credits-section">
          <div class="credits-section-title">
            <span>🔴 Mars Planetary Datasets (5 Zones)</span>
          </div>
          <table class="credits-table">
            <thead>
              <tr>
                <th>Martian Zone</th>
                <th>Terrain / Description</th>
                <th>Environmental Sources & Instruments</th>
                <th>Image Credit</th>
              </tr>
            </thead>
            <tbody>
              ${marsZones.map(z => `
                <tr>
                  <td><strong>${z.name}</strong><br><span style="font-family: var(--font-mono); font-size: 0.72rem; color: var(--cyan-bright);">${z.coordinates.lat}° N, ${z.coordinates.lon}° E</span></td>
                  <td>${z.terrain}<br><span style="font-size: 0.75rem; color: var(--text-dim);">${z.description}</span></td>
                  <td>
                    ${Object.entries(z.params).map(([k, p]) => `
                      <span class="credits-source-pill">${getParamLabel(k)}: ${p.source} (${p.source_type})</span>
                    `).join('')}
                  </td>
                  <td style="font-family: var(--font-mono); font-size: 0.75rem;">${z.image_credit}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <!-- Earth Analog Data Sources -->
        <div class="credits-section">
          <div class="credits-section-title">
            <span>🌍 Terrestrial Analog Datasets (15 Sites)</span>
          </div>
          <table class="credits-table">
            <thead>
              <tr>
                <th>Earth Analog Site</th>
                <th>Country / Terrain</th>
                <th>Terrestrial Data Sources</th>
                <th>Attribution</th>
              </tr>
            </thead>
            <tbody>
              ${earthSites.map(s => `
                <tr>
                  <td><strong>${s.name}</strong><br><span style="font-size: 0.72rem; color: var(--cyan-bright);">${s.famous ? 'Famous Analog' : 'Field Analog'}</span></td>
                  <td>📍 ${s.country}<br><span style="font-size: 0.75rem; color: var(--text-dim);">${s.terrain}</span></td>
                  <td>
                    ${Object.entries(s.params).map(([k, p]) => `
                      <span class="credits-source-pill">${getParamLabel(k)}: ${p.source} (${p.source_type})</span>
                    `).join('')}
                  </td>
                  <td style="font-family: var(--font-mono); font-size: 0.75rem;">${s.image_credit}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <!-- Limits & Physical Constants -->
        <div class="credits-section">
          <div class="credits-section-title">
            <span>⚠️ Planetary Boundary Limits & Constants</span>
          </div>
          <div style="font-size: 0.85rem; color: #cbd5e1; line-height: 1.5; background: var(--bg-surface-elevated); padding: 1rem; border-radius: 8px;">
            <p><strong>Mars Surface Limits:</strong> Gravity $3.71\\ \\text{m/s}^2$ (MGS/MRO radio science); Atmospheric Pressure $600\\ \\text{Pa}$ (Viking, Curiosity, Perseverance MEDA averages); Unshielded Solar UV-C & Galactic Cosmic Ray flux $\\sim 250\\ \\text{mSv/year}$ (Curiosity RAD instrument).</p>
            <p style="margin-top: 0.5rem;"><strong>Terrestrial Sea Level Reference:</strong> Gravity $9.81\\ \\text{m/s}^2$; Standard Atmosphere $101,325\\ \\text{Pa}$; Full geomagnetic and ozone shielding.</p>
            <p style="margin-top: 0.5rem; font-style: italic; color: var(--text-dim);">Limits are isolated and never scored in parameter similarity algorithms.</p>
          </div>
        </div>

        <button class="primary-action-btn" id="close-credits-btn">
          Return to Mission Console ➔
        </button>
      </div>
    </div>
  `;

  document.getElementById('close-modal-x').addEventListener('click', closeModal);
  document.getElementById('close-credits-btn').addEventListener('click', closeModal);
  document.getElementById('credits-modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'credits-modal-overlay') closeModal();
  });
}

/**
 * ========================================================
 * CINEMATIC COMIC INTRO STORY SYSTEM (5 PANELS)
 * ========================================================
 */

function handleComicKeyDown(e) {
  if (state.activeModal !== 'comic_intro') return;
  if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight') {
    e.preventDefault();
    advanceComicPanel();
  } else if (e.code === 'Escape') {
    finishComicIntro();
  }
}

function showComicIntro(startIndex = 0) {
  state.activeModal = 'comic_intro';
  state.currentComicIndex = startIndex;
  if (state.scene3d) state.scene3d.setPaused(true);

  // Attach keyboard listeners for Spacebar / Enter / ArrowRight
  window.removeEventListener('keydown', handleComicKeyDown);
  window.addEventListener('keydown', handleComicKeyDown);

  renderComicPanel();
}

function renderComicPanel() {
  const panels = (state.comicCaptions && state.comicCaptions.length > 0)
    ? state.comicCaptions
    : (state.config.intro_cutscene || []);
  const total = panels.length;
  const index = state.currentComicIndex;

  if (index >= total) {
    finishComicIntro();
    return;
  }

  const current = panels[index] || {
    image: `./comic/panel_0${index + 1}.png`,
    fallback_image: `./comic/panel_0${index + 1}.png`,
    caption: `Panel ${index + 1}`
  };

  const isLast = (index === total - 1);

  modalContainerEl.innerHTML = `
    <div class="comic-intro-overlay" id="comic-intro-overlay">
      <!-- Top Bar: Progress Indicator & Always-Visible Skip Button -->
      <div class="comic-top-bar">
        <div class="comic-step-indicator">
          <span class="comic-badge">PANEL ${index + 1} / ${total}</span>
          <div class="comic-dots-bar">
            ${panels.map((_, i) => `
              <span class="comic-progress-dot ${i === index ? 'active' : (i < index ? 'completed' : '')}"></span>
            `).join('')}
          </div>
        </div>
        <button class="comic-skip-btn" id="comic-skip-btn" title="Skip directly to Mars Surface">
          Skip intro ⏩
        </button>
      </div>

      <!-- Main Visual Stage (Clickable Area) -->
      <div class="comic-stage" id="comic-stage-clickable" title="Click, Tap, or Press Spacebar to advance">
        <div class="comic-image-wrapper">
          <img
            class="comic-panel-image"
            id="comic-panel-img"
            src="${current.image}"
            alt="Comic Story Panel ${index + 1}"
          />
          <!-- Missing Picture Fallback (Requirement 4: Don't crash, show dark box) -->
          <div class="comic-dark-box" id="comic-dark-box" style="display: none;">
            <div class="comic-dark-box-icon">🌌</div>
            <div class="comic-dark-box-text">[Picture ${index + 1} Unavailable]</div>
          </div>
        </div>

        <!-- Caption Bar at the Bottom -->
        <div class="comic-caption-bar">
          <p class="comic-caption-text">${current.caption}</p>
          <div class="comic-prompt-hint">
            ${isLast 
              ? '<span>🚀 Click, Tap, or Press <strong>SPACEBAR</strong> to Enter Mars ➔</span>' 
              : '<span>👉 Click, Tap, or Press <strong>SPACEBAR</strong> to Continue ➔</span>'}
          </div>
        </div>
      </div>
    </div>
  `;

  // Graceful fallback for missing image (Requirement 4: don't crash, show dark box with caption)
  const imgEl = document.getElementById('comic-panel-img');
  const darkBoxEl = document.getElementById('comic-dark-box');
  if (imgEl) {
    imgEl.onerror = () => {
      // Try fallback alternative path if available and not yet attempted
      if (current.fallback_image && imgEl.src !== current.fallback_image && !imgEl.dataset.triedFallback) {
        imgEl.dataset.triedFallback = 'true';
        imgEl.src = current.fallback_image;
        return;
      }
      imgEl.style.display = 'none';
      if (darkBoxEl) darkBoxEl.style.display = 'flex';
    };
  }

  // Skip intro button handler (Always visible on all panels, stops propagation)
  const skipBtn = document.getElementById('comic-skip-btn');
  if (skipBtn) {
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sound.playClick();
      finishComicIntro();
    });
  }

  // Click or tap anywhere on the comic stage advances
  const stageEl = document.getElementById('comic-stage-clickable');
  if (stageEl) {
    stageEl.addEventListener('click', () => {
      advanceComicPanel();
    });
  }
}

function advanceComicPanel() {
  sound.playComicFlip();
  const panels = (state.comicCaptions && state.comicCaptions.length > 0)
    ? state.comicCaptions
    : (state.config.intro_cutscene || []);
  if (state.currentComicIndex < panels.length - 1) {
    state.currentComicIndex++;
    renderComicPanel();
  } else {
    finishComicIntro();
  }
}

function finishComicIntro() {
  sound.playClick();
  state.hasSeenCutscene = true;
  state.activeModal = null;
  modalContainerEl.innerHTML = '';
  window.removeEventListener('keydown', handleComicKeyDown);

  // Transition to next screen (game exploration arena)
  if (!document.getElementById('canvas3d-container') && !document.querySelector('.viewport2d-safe-container')) {
    renderApp();
  } else if (state.scene3d) {
    state.scene3d.setPaused(false);
  }
}

// Backward-compatible alias for header replay button
function openCutsceneModal() {
  showComicIntro(0);
}

/**
 * Step 1 (Levels 1 & 2): Mars Zone Pop-up Inspection
 */
function openZoneModal(zoneId) {
  const zone = state.marsZones.find(z => z.id === zoneId);
  if (!zone) return;

  state.currentZone = zone;
  state.currentQuestion = getQuestionForZone(zone.id, state.currentLevel);
  state.activeModal = 'zone';

  const { config } = state;
  const part = config.ship_parts?.[zone.id];

  modalContainerEl.innerHTML = `
    <div class="modal-overlay" id="zone-modal-overlay">
      <div class="modal-content">
        <button class="close-modal-btn" id="close-modal-x" title="Close">✕</button>

        <div class="zone-detail-header">
          <div class="brand-badge" style="margin-bottom: 0.5rem;">🔴 Mars Rover Scanner • Site Telemetry</div>
          <div class="zone-detail-title-row">
            <h2>${zone.name}</h2>
            <span class="zone-coordinates">Coordinates: ${zone.coordinates.lat}° N, ${zone.coordinates.lon}° E</span>
            ${zone.demo ? '<span class="badge badge-demo">DEMO DATA</span>' : ''}
          </div>
          <p class="zone-detail-desc">${zone.description}</p>
        </div>

        <div class="visual-terrain-box">
          <div>
            <div class="terrain-type-label">Geological Terrain Classification</div>
            <div class="terrain-type-value">${zone.terrain}</div>
          </div>
          <div style="text-align: right;">
            <div class="terrain-type-label">Image Attribution</div>
            <div class="image-credit-tag">${zone.image_credit}</div>
          </div>
        </div>

        <div class="params-section-title">
          <span>📊 6 Environmental Conditions (Loaded from /data/mars_zones.json)</span>
          <span style="font-size: 0.8rem; font-weight: normal; color: var(--text-muted);">Match these with Earth!</span>
        </div>

        <div class="params-grid">
          ${Object.entries(zone.params).map(([paramKey, pObj]) => {
            const isMeasured = pObj.source_type === 'measured';
            const icon = getParamIcon(paramKey);
            const simpleName = getParamSimpleName(paramKey);
            const quickTag = getParamQuickTag(paramKey, pObj.value);
            const pct = getParamPercent(paramKey, pObj.value);
            return `
              <div class="param-card fun-param-card">
                <div class="param-card-top">
                  <span class="param-label"><span class="param-icon">${icon}</span> ${simpleName}</span>
                  <div class="param-badges">
                    <span class="badge ${isMeasured ? 'badge-measured' : 'badge-modeled'}">${pObj.source_type}</span>
                    ${zone.demo ? '<span class="badge badge-demo">DEMO</span>' : ''}
                  </div>
                </div>

                <div class="param-quick-tag">${quickTag}</div>

                <div class="param-mini-gauge" title="${simpleName}: ${pct.toFixed(0)}% of scale">
                  <div class="param-mini-fill" style="width: ${pct}%;"></div>
                </div>

                <div class="param-value">${formatParamValue(paramKey, pObj.value)}</div>
                <div class="param-official-name">Official: ${getParamLabel(paramKey)}</div>
                <div class="param-source">Source: ${pObj.source}</div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="limits-panel">
          <div class="limits-panel-header">
            <span>⚠️ Limits of this Analog (Extreme Planetary Boundary Data)</span>
          </div>
          <div class="limits-grid">
            <div class="limit-item">
              <div class="limit-item-label">Surface Gravity (Unscored Limit)</div>
              <div class="limit-item-val">🏋️ ${zone.limits.gravity_ms2} m/s² (38% of Earth - High Jumps!)</div>
            </div>
            <div class="limit-item">
              <div class="limit-item-label">Atmospheric Pressure (Unscored Limit)</div>
              <div class="limit-item-val">🎈 ${zone.limits.pressure_pa} Pa (Near Vacuum - Space Suit Required)</div>
            </div>
          </div>
          <p class="limit-note"><strong>☀️ Cosmic Radiation & Atmosphere:</strong> ${zone.limits.radiation_note}</p>
          <p class="limits-footnote">Note: Surface gravity, barometric pressure, and cosmic radiation are extreme planetary limits and are NEVER scored in terrestrial analog comparisons.</p>
        </div>

        <button class="primary-action-btn" id="consult-alien-btn">
          <span>👉 Ask Alien Zorg & Pick the Earth Twin (${part?.icon} ${part?.name}) ➔</span>
        </button>
      </div>
    </div>
  `;

  document.getElementById('close-modal-x').addEventListener('click', closeModal);
  document.getElementById('zone-modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'zone-modal-overlay') closeModal();
  });
  document.getElementById('consult-alien-btn').addEventListener('click', () => {
    sound.playClick();
    openOptionsModal();
  });
}

/**
 * Step 2 (Levels 1 & 2): Alien Dialogue + 3 Earth Candidates Side-by-Side
 */
function openOptionsModal() {
  const { currentZone, currentQuestion, config, earthSitesMap } = state;
  if (!currentZone || !currentQuestion) return;

  state.activeModal = 'options';
  const part = config.ship_parts?.[currentZone.id];
  const optionSites = currentQuestion.options.map(optId => earthSitesMap.get(optId)).filter(Boolean);

  modalContainerEl.innerHTML = `
    <div class="modal-overlay" id="options-modal-overlay">
      <div class="modal-content">
        <button class="close-modal-btn" id="close-modal-x" title="Close">✕</button>

        <div class="alien-dialogue-box">
          <div class="alien-avatar">👽</div>
          <div class="alien-text-content">
            <div class="alien-name">${config.dialogue.alien_name} • ${config.dialogue.alien_title}</div>
            <p class="alien-speech">"Hello Earth Explorer! Look at these 3 Earth places. Which one is the closest twin to <strong>${currentZone.name}</strong>? Check the matching icons and sparkles below!"</p>
            <p style="margin-top: 0.35rem; font-size: 0.88rem; color: var(--cyan-bright); font-weight: 600;">
              Mission Target: Find the twin to earn the <strong>${part?.icon} ${part?.name}</strong> and heal your rocket!
            </p>
          </div>
        </div>

        <div class="options-title-row">
          <h3>Choose the Earth Twin for ${currentZone.name} (Level ${state.currentLevel})</h3>
          <p style="color: var(--text-muted); font-size: 0.9rem;">
            Compare the conditions side-by-side. Pick the site with the closest weather, ground, and wind!
          </p>
        </div>

        <div class="earth-options-grid">
          ${optionSites.map(site => {
            return `
              <div class="earth-card fun-earth-card">
                <div class="earth-card-header">
                  <div class="earth-card-title-row">
                    <h4>${site.name}</h4>
                    <span class="badge badge-difficulty">Diff ${site.difficulty}</span>
                  </div>
                  <div class="earth-country">📍 ${site.country} ${site.famous ? '• Famous Analog' : '• Field Site'}</div>
                  <div class="earth-terrain">${site.terrain}</div>
                  <p style="font-size: 0.85rem; color: var(--text-muted); margin-top: 0.25rem;">${site.description}</p>
                </div>

                <div class="earth-params-container">
                  ${Object.entries(site.params).map(([paramKey, pObj]) => {
                    const isMeasured = pObj.source_type === 'measured';
                    const icon = getParamIcon(paramKey);
                    const simpleName = getParamSimpleName(paramKey);
                    const quickTag = getParamQuickTag(paramKey, pObj.value);
                    const marsVal = currentZone.params[paramKey]?.value ?? 0;
                    const r = state.config.ranges?.[paramKey] || { min: 0, max: 100 };
                    const diff = Math.abs(marsVal - pObj.value);
                    const sim = Math.max(0, 1 - diff / (r.max - r.min));
                    const isClose = sim >= 0.70;

                    return `
                      <div class="earth-param-row ${isClose ? 'close-match-row' : ''}">
                        <div class="earth-param-header">
                          <span class="earth-param-label">
                            <span class="param-icon">${icon}</span> ${simpleName}
                          </span>
                          ${isClose ? '<span class="sparkle-tag">✨ Close Match!</span>' : ''}
                        </div>
                        <div class="earth-param-body">
                          <span class="param-quick-tag-sm">${quickTag}</span>
                          <span class="param-num-val">${formatParamValue(paramKey, pObj.value)}</span>
                        </div>
                        <div class="earth-param-meta">
                          <span class="param-source-sm">Source: ${pObj.source}</span>
                          <div style="display: flex; gap: 0.2rem;">
                            <span class="badge ${isMeasured ? 'badge-measured' : 'badge-modeled'}" style="font-size: 0.58rem; padding: 1px 4px;">${pObj.source_type}</span>
                            ${site.demo ? '<span class="badge badge-demo" style="font-size: 0.58rem; padding: 1px 4px;">DEMO</span>' : ''}
                          </div>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>

                <div style="font-size: 0.72rem; color: var(--text-dim); margin: 0.5rem 0;">Credit: ${site.image_credit}</div>

                <button class="fun-select-btn select-analog-btn" data-site-id="${site.id}">
                  👉 Pick ${site.name} as Twin! 🎯
                </button>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;

  document.getElementById('close-modal-x').addEventListener('click', closeModal);
  document.getElementById('options-modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'options-modal-overlay') closeModal();
  });

  modalContainerEl.querySelectorAll('.select-analog-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const siteId = btn.dataset.siteId;
      evaluateAnswer(siteId);
    });
  });
}

/**
 * Step 3 (Levels 1 & 2): Evaluates the user's answer
 */
function evaluateAnswer(chosenSiteId) {
  const { currentZone, currentQuestion, config, earthSitesMap } = state;
  const chosenSite = earthSitesMap.get(chosenSiteId);
  if (!currentZone || !currentQuestion || !chosenSite) return;

  const scoredOptions = currentQuestion.options.map(optId => {
    const site = earthSitesMap.get(optId);
    const scoreResult = calculateScore(currentZone, site, config.weights, config.ranges);
    return {
      site,
      scoreResult,
      score: scoreResult.score
    };
  }).sort((a, b) => b.score - a.score);

  const highestOption = scoredOptions[0];
  const isCorrect = (chosenSiteId === currentQuestion.correct);

  if (isCorrect) {
    sound.playRewardingAnswer();
    state.earnedParts[state.currentLevel].add(currentZone.id);
    state.failedZones[state.currentLevel].delete(currentZone.id);

    // USER REQUIREMENT: Diamonds reset to zero on correct answer; must search & collect again for next site
    state.diamondsCollected = 0;

    const totalZones = state.marsZones.length;
    const earnedCount = state.earnedParts[state.currentLevel].size;
    const healthPct = Math.round((earnedCount / totalZones) * 100);

    if (state.scene3d) {
      state.scene3d.respawnAllDiamonds();
      state.scene3d.updateZoneVisuals(state.earnedParts[state.currentLevel]);
      state.scene3d.updateSpaceshipHealth(healthPct);
    }
    updateDiamondHUD();
    updateSiteDockVisuals();
    setTimeout(() => {
      sound.playHealShip();
    }, 450);
  } else {
    sound.playError();
    state.failedZones[state.currentLevel].add(currentZone.id);
    updateSiteDockVisuals();
  }

  const chosenScored = scoredOptions.find(o => o.site.id === chosenSiteId);

  state.revealData = {
    isCorrect,
    chosenSite,
    highestOption,
    scoredOptions,
    chosenScored
  };

  openRevealModal();
}

/**
 * Step 4 (Levels 1 & 2): Reveal Modal
 */
function openRevealModal() {
  const { currentZone, config, revealData } = state;
  const { isCorrect, chosenSite, highestOption, scoredOptions, chosenScored } = revealData;
  const part = config.ship_parts?.[currentZone.id];
  state.activeModal = 'reveal';

  modalContainerEl.innerHTML = `
    <div class="modal-overlay" id="reveal-modal-overlay">
      <div class="modal-content">
        <button class="close-modal-btn" id="close-modal-x" title="Close">✕</button>

        <div class="reveal-status-banner ${isCorrect ? 'success' : 'failure'}">
          <div class="reveal-status-icon">${isCorrect ? '🎉' : '🤔'}</div>
          <div class="reveal-status-text">
            <h3>${isCorrect ? 'HOORAY! YOU FOUND THE EARTH TWIN!' : 'ALMOST! THAT EARTH SITE IS A BIT DIFFERENT'}</h3>
            <p>
              ${isCorrect 
                ? `${config.dialogue.correct} <strong>${part?.icon} ${part?.name}</strong> secured! Your spaceship is healing! 🛠️` 
                : `${config.dialogue.incorrect} Don't worry astronaut! Check which site matches Mars temperatures 🌡️ and dryness 💧 closest, and let's try again!`
              }
            </p>
          </div>
        </div>

        <h3 style="font-size: 1.15rem; margin-bottom: 0.75rem;">Terrestrial Candidates Comparative Scoring</h3>
        <div class="scores-summary-grid">
          ${scoredOptions.map(item => {
            const isHighest = (item.site.id === highestOption.site.id);
            const isUserPick = (item.site.id === chosenSite.id);
            return `
              <div class="score-summary-card ${isHighest ? 'highest' : ''} ${isUserPick ? 'selected-user' : ''}">
                <div class="score-card-top">
                  <span class="score-site-name">${item.site.name}</span>
                  <span class="score-badge-val">${item.score.toFixed(1)} / 100</span>
                </div>
                <div style="font-size: 0.8rem; color: var(--text-muted);">
                  ${item.site.country} • ${item.site.terrain}
                </div>
                <div style="display: flex; gap: 0.4rem; align-items: center; margin-top: auto; font-size: 0.75rem;">
                  ${isHighest ? '<span class="badge" style="background: rgba(0,230,118,0.2); color: var(--green-bright); border: 1px solid var(--green-bright);">HIGHEST MATCH</span>' : ''}
                  ${isUserPick ? '<span class="badge" style="background: rgba(0,242,254,0.2); color: var(--cyan-bright); border: 1px solid var(--cyan-bright);">YOUR CHOICE</span>' : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <h3 style="font-size: 1.15rem; margin-bottom: 0.75rem;">
          Parameter Telemetry Breakdown: ${chosenSite.name} vs ${currentZone.name}
        </h3>
        <div class="breakdown-table-container">
          <table class="breakdown-table">
            <thead>
              <tr>
                <th>Environmental Parameter</th>
                <th style="text-align: right;">Mars (${currentZone.name})</th>
                <th style="text-align: right;">Earth (${chosenSite.name})</th>
                <th style="text-align: right;">Absolute Difference</th>
                <th style="text-align: center;">Similarity ($sim_p$)</th>
                <th style="text-align: right;">Weight ($w_p$)</th>
                <th style="text-align: right;">Score Contribution</th>
              </tr>
            </thead>
            <tbody>
              ${Object.entries(chosenScored.scoreResult.breakdown).map(([key, data]) => {
                const simPct = (data.similarity * 100).toFixed(0);
                return `
                  <tr>
                    <td><strong>${getParamLabel(key)}</strong></td>
                    <td class="num">${formatParamValue(key, data.mars)}</td>
                    <td class="num">${formatParamValue(key, data.earth)}</td>
                    <td class="num">${formatParamValue(key, Number(data.diff.toFixed(1)))}</td>
                    <td class="num similarity-bar-cell">
                      <div style="display: flex; align-items: center; gap: 0.5rem; justify-content: flex-end;">
                        <span style="font-size: 0.75rem;">${simPct}%</span>
                        <div class="mini-sim-bar" style="width: 60px;">
                          <div class="mini-sim-fill" style="width: ${simPct}%;"></div>
                        </div>
                      </div>
                    </td>
                    <td class="num">${(data.weight * 100).toFixed(0)}%</td>
                    <td class="num" style="color: var(--cyan-bright); font-weight: 700;">+${data.contribution.toFixed(1)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div class="fails-analysis-box">
          <div class="fails-analysis-title">
            <span>🔬 Where This Terrestrial Analog Fails (Planetary Limits)</span>
          </div>
          <div class="fails-analysis-body">
            <p>Even the highest-scoring Earth analog diverges fundamentally from Mars due to non-negotiable planetary limits:</p>
            <ul style="margin-left: 1.5rem; margin-top: 0.4rem; display: flex; flex-direction: column; gap: 0.3rem;">
              <li><strong>Gravitational Scaling:</strong> Earth gravity is <strong>${chosenSite.limits.gravity_ms2} m/s²</strong> compared to Mars's <strong>${currentZone.limits.gravity_ms2} m/s²</strong> (38% of Earth). This alters atmospheric scale height, sediment settling, and fluid dynamics.</li>
              <li><strong>Atmospheric Pressure:</strong> Earth surface pressure is <strong>${(chosenSite.limits.pressure_pa / 1000).toFixed(1)} kPa</strong>, whereas Mars has a near-vacuum of <strong>${(currentZone.limits.pressure_pa / 1000).toFixed(2)} kPa</strong> (~0.6% Earth), preventing stable liquid surface water.</li>
              <li><strong>Radiation Exposure:</strong> ${chosenSite.limits.radiation_note} In contrast, ${currentZone.limits.radiation_note}</li>
            </ul>
          </div>
        </div>

        <div style="display: flex; gap: 1rem; flex-wrap: wrap;">
          ${isCorrect ? `
            <button class="primary-action-btn" id="finish-reveal-btn" style="flex: 1;">
              Install ${part?.icon} ${part?.name} & Heal Spaceship ➔
            </button>
          ` : `
            <button class="primary-action-btn" id="retry-question-btn" style="flex: 1; background: linear-gradient(135deg, #0072ff, var(--cyan-bright));">
              Try Another Earth Site ➔
            </button>
            <button class="level-btn" id="return-hub-btn" style="border: 1px solid var(--border-color); padding: 0.85rem 1.5rem;">
              Return to Surface Exploration
            </button>
          `}
        </div>
      </div>
    </div>
  `;

  document.getElementById('close-modal-x').addEventListener('click', closeModal);

  if (isCorrect) {
    document.getElementById('finish-reveal-btn').addEventListener('click', () => {
      sound.playClick();
      closeModal();
      renderApp();
      checkWinCondition();
    });
  } else {
    document.getElementById('retry-question-btn').addEventListener('click', () => {
      sound.playClick();
      openOptionsModal();
    });
    document.getElementById('return-hub-btn').addEventListener('click', () => {
      sound.playClick();
      closeModal();
      renderApp();
    });
  }
}

/**
 * ========================================================
 * PHASE 3: LEVEL 3 MISSION STUDIO
 * ========================================================
 */
function openLevel3Studio(zoneId) {
  const zone = state.marsZones.find(z => z.id === zoneId);
  const mission = getMissionForZone(zoneId);
  if (!zone || !mission) return;

  state.currentZone = zone;
  state.currentMission = mission;
  state.activeModal = 'level3_studio';

  const { config } = state;
  const part = config.ship_parts?.[zone.id];

  modalContainerEl.innerHTML = `
    <div class="modal-overlay" id="level3-studio-overlay">
      <div class="modal-content" style="max-width: 1150px;">
        <button class="close-modal-btn" id="close-modal-x" title="Close">✕</button>

        <div class="mission-brief-card">
          <div class="mission-brief-icon">🎯</div>
          <div class="mission-brief-content">
            <div class="brand-badge" style="margin-bottom: 0.35rem;">Level 3: Mission Specification Brief</div>
            <h3>${zone.name} • Target Module: ${part?.icon} ${part?.name}</h3>
            <p class="mission-brief-text">"${mission.brief}"</p>
            <div class="mission-threshold-tag">
              <span>Required Score: &ge; ${config.win_threshold} / 100</span>
              <span>• Evaluated against Mission Expected Weights</span>
            </div>
          </div>
        </div>

        <div class="level3-grid">
          <div class="sliders-column">
            <div class="column-header">
              <h4>🎛️ Parameter Priority Calibration</h4>
              <button class="reset-sliders-btn" id="reset-sliders-btn">Reset Equal (16.7%)</button>
            </div>
            <p style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.25rem;">
              Adjust sliders to prioritize environmental factors. Weights automatically renormalize to 100%.
            </p>
            <div id="sliders-container" style="display: flex; flex-direction: column; gap: 0.85rem;"></div>
          </div>

          <div class="ranking-column">
            <div class="column-header">
              <h4>🌍 Live Top 5 Earth Analogs</h4>
              <span style="font-size: 0.75rem; font-family: var(--font-mono); color: var(--cyan-bright);">Ranks all 15 sites live</span>
            </div>
            <p style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.25rem;">
              Based on your custom calibrated weights. Deploy a candidate to verify if it satisfies the mission requirements:
            </p>
            <div class="top5-list" id="top5-list-container"></div>
          </div>
        </div>

        <div style="font-size: 0.75rem; color: var(--text-dim); text-align: center;">
          Note: Final deployment success requires an analog score &ge; ${config.win_threshold} when evaluated against the alien's mission priorities.
        </div>
      </div>
    </div>
  `;

  document.getElementById('close-modal-x').addEventListener('click', closeModal);
  document.getElementById('level3-studio-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'level3-studio-overlay') closeModal();
  });

  document.getElementById('reset-sliders-btn').addEventListener('click', () => {
    sound.playClick();
    const keys = Object.keys(state.userSliders);
    for (const k of keys) {
      state.userSliders[k] = 50;
    }
    renderSliders();
    updateLiveRanking();
  });

  renderSliders();
  updateLiveRanking();
}

/**
 * Renders the 6 interactive sliders with normalized weight badges
 */
function renderSliders() {
  const container = document.getElementById('sliders-container');
  if (!container) return;

  const normWeights = getNormalizedUserWeights();
  const paramKeys = Object.keys(state.userSliders);

  container.innerHTML = paramKeys.map(key => {
    const rawVal = state.userSliders[key];
    const normPct = (normWeights[key] * 100).toFixed(1);
    const marsVal = state.currentZone?.params[key]?.value;
    const icon = getParamIcon(key);
    const simpleName = getParamSimpleName(key);
    return `
      <div class="slider-group">
        <div class="slider-group-header">
          <span class="slider-label"><span>${icon} ${simpleName}</span> <span style="font-size: 0.75rem; color: var(--text-dim);">(Mars: ${formatParamValue(key, marsVal)})</span></span>
          <span class="slider-weight-val" id="weight-label-${key}">Weight: ${normPct}%</span>
        </div>
        <input 
          type="range" 
          class="styled-slider" 
          id="slider-${key}" 
          min="1" 
          max="100" 
          value="${rawVal}" 
          data-key="${key}"
        />
      </div>
    `;
  }).join('');

  container.querySelectorAll('.styled-slider').forEach(slider => {
    slider.addEventListener('input', (e) => {
      const key = e.target.dataset.key;
      state.userSliders[key] = parseFloat(e.target.value);
      
      const updatedNorm = getNormalizedUserWeights();
      for (const k of Object.keys(updatedNorm)) {
        const lbl = document.getElementById(`weight-label-${k}`);
        if (lbl) lbl.textContent = `Weight: ${(updatedNorm[k] * 100).toFixed(1)}%`;
      }

      updateLiveRanking();
    });
  });
}

/**
 * Ranks all 15 Earth sites in real time and renders the Top 5
 */
function updateLiveRanking() {
  const container = document.getElementById('top5-list-container');
  if (!container || !state.currentZone) return;

  const normWeights = getNormalizedUserWeights();
  const allEarthSites = Array.from(state.earthSitesMap.values());

  const rankedAll = allEarthSites.map(site => {
    const res = calculateScore(state.currentZone, site, normWeights, state.config.ranges);
    return {
      site,
      scoreResult: res,
      score: res.score
    };
  }).sort((a, b) => b.score - a.score);

  const top5 = rankedAll.slice(0, 5);

  container.innerHTML = top5.map((item, idx) => {
    const rank = idx + 1;
    const { site, score } = item;
    return `
      <div class="ranked-site-card rank-${rank}">
        <div class="ranked-left">
          <div class="rank-badge">#${rank}</div>
          <div class="ranked-site-info">
            <div class="ranked-site-name">
              <span>${site.name}</span>
              ${!site.famous ? '<span class="badge" style="background: rgba(255, 183, 3, 0.15); color: #ffb703; border: 1px solid rgba(255,183,3,0.4); font-size: 0.65rem;">FIELD ANALOG</span>' : ''}
              <span class="badge badge-difficulty" style="font-size: 0.65rem;">Diff ${site.difficulty}</span>
            </div>
            <div class="ranked-site-sub">
              📍 ${site.country} • ${site.terrain}
            </div>
          </div>
        </div>
        <div class="ranked-right">
          <div class="ranked-score">${score.toFixed(1)}</div>
          <button class="pick-site-btn" data-site-id="${site.id}">
            Deploy Analog ➔
          </button>
        </div>
      </div>
    `;
  }).join('');

  container.querySelectorAll('.pick-site-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sound.playClick();
      const siteId = btn.dataset.siteId;
      evaluateLevel3Mission(siteId);
    });
  });
}

/**
 * Evaluates Level 3 site selection against mission expected weights
 */
function evaluateLevel3Mission(chosenSiteId) {
  const { currentZone, currentMission, config, earthSitesMap } = state;
  const chosenSite = earthSitesMap.get(chosenSiteId);
  if (!currentZone || !currentMission || !chosenSite) return;

  const missionResult = calculateScore(currentZone, chosenSite, currentMission.expected_weights, config.ranges);
  const winThreshold = config.win_threshold;
  const isSuccess = (missionResult.score >= winThreshold);

  if (isSuccess) {
    sound.playRewardingAnswer();
    state.earnedParts[3].add(currentZone.id);
    state.failedZones[3].delete(currentZone.id);

    // Reset diamonds on correct mission completion
    state.diamondsCollected = 0;

    const totalZones = state.marsZones.length;
    const earnedCount = state.earnedParts[3].size;
    const healthPct = Math.round((earnedCount / totalZones) * 100);

    if (state.scene3d) {
      state.scene3d.respawnAllDiamonds();
      state.scene3d.updateZoneVisuals(state.earnedParts[3]);
      state.scene3d.updateSpaceshipHealth(healthPct);
    }
    updateDiamondHUD();
    updateSiteDockVisuals();
    setTimeout(() => {
      sound.playHealShip();
    }, 450);
  } else {
    sound.playError();
    state.failedZones[3].add(currentZone.id);
    updateSiteDockVisuals();
  }

  const userNormWeights = getNormalizedUserWeights();
  const userResult = calculateScore(currentZone, chosenSite, userNormWeights, config.ranges);

  openLevel3RevealModal({
    isSuccess,
    chosenSite,
    missionResult,
    userResult,
    winThreshold
  });
}

/**
 * Level 3 Reveal Screen
 */
function openLevel3RevealModal(data) {
  const { currentZone, config } = state;
  const { isSuccess, chosenSite, missionResult, userResult, winThreshold } = data;
  const part = config.ship_parts?.[currentZone.id];
  state.activeModal = 'level3_reveal';

  const isNonFamousWinner = isSuccess && (chosenSite.famous === false);

  modalContainerEl.innerHTML = `
    <div class="modal-overlay" id="level3-reveal-overlay">
      <div class="modal-content">
        <button class="close-modal-btn" id="close-modal-x" title="Close">✕</button>

        ${isNonFamousWinner ? `
          <div class="new-analog-banner">
            <div class="new-analog-icon">🌟</div>
            <div class="new-analog-text">
              <h3>NEW ANALOG DISCOVERED: ${chosenSite.name}!</h3>
              <p>
                Exceptional scientific discovery! You successfully identified a lesser-known terrestrial analog 
                (<strong>famous: false</strong>) in ${chosenSite.country} that outperforms conventional textbook sites for this mission profile.
              </p>
            </div>
          </div>
        ` : ''}

        <div class="reveal-status-banner ${isSuccess ? 'success' : 'failure'}">
          <div class="reveal-status-icon">${isSuccess ? '🚀' : '⚠️'}</div>
          <div class="reveal-status-text">
            <h3>${isSuccess ? 'MISSION PROFILE SATISFIED!' : 'MISSION THRESHOLD NOT MET'}</h3>
            <p>
              ${isSuccess 
                ? `The selected analog scored <strong>${missionResult.score.toFixed(1)} / 100</strong> (Threshold: &ge; ${winThreshold}). ${part?.icon} <strong>${part?.name}</strong> successfully recovered!`
                : `The selected analog scored <strong>${missionResult.score.toFixed(1)} / 100</strong> under mission priority weights, which is below the required <strong>${winThreshold}</strong> threshold.`
              }
            </p>
          </div>
        </div>

        <div class="scores-summary-grid">
          <div class="score-summary-card ${isSuccess ? 'highest' : ''}">
            <div class="score-card-top">
              <span class="score-site-name">Mission Evaluation Score</span>
              <span class="score-badge-val">${missionResult.score.toFixed(1)}</span>
            </div>
            <div style="font-size: 0.8rem; color: var(--text-muted);">
              Scored using Mission Expected Weights (Required: &ge; ${winThreshold})
            </div>
            <div style="margin-top: auto; font-size: 0.75rem;">
              ${isSuccess ? '<span class="badge" style="background: rgba(0,230,118,0.2); color: var(--green-bright); border: 1px solid var(--green-bright);">THRESHOLD PASSED ✓</span>' : '<span class="badge" style="background: rgba(255,82,82,0.2); color: var(--red-alert); border: 1px solid var(--red-alert);">BELOW THRESHOLD</span>'}
            </div>
          </div>

          <div class="score-summary-card">
            <div class="score-card-top">
              <span class="score-site-name">Your Calibrated Score</span>
              <span class="score-badge-val" style="color: var(--cyan-bright);">${userResult.score.toFixed(1)}</span>
            </div>
            <div style="font-size: 0.8rem; color: var(--text-muted);">
              Scored using your live slider weights
            </div>
            <div style="margin-top: auto; font-size: 0.75rem;">
              <span class="badge" style="background: rgba(0,242,254,0.15); color: var(--cyan-bright); border: 1px solid var(--cyan-bright);">USER CALIBRATION</span>
            </div>
          </div>
        </div>

        <h3 style="font-size: 1.15rem; margin-bottom: 0.75rem;">
          Mission Weight Breakdown: ${chosenSite.name} vs ${currentZone.name}
        </h3>
        <div class="breakdown-table-container">
          <table class="breakdown-table">
            <thead>
              <tr>
                <th>Environmental Parameter</th>
                <th style="text-align: right;">Mars (${currentZone.name})</th>
                <th style="text-align: right;">Earth (${chosenSite.name})</th>
                <th style="text-align: right;">Absolute Difference</th>
                <th style="text-align: center;">Similarity</th>
                <th style="text-align: right;">Mission Weight</th>
                <th style="text-align: right;">Contribution</th>
              </tr>
            </thead>
            <tbody>
              ${Object.entries(missionResult.breakdown).map(([key, data]) => {
                const simPct = (data.similarity * 100).toFixed(0);
                return `
                  <tr>
                    <td><strong>${getParamLabel(key)}</strong></td>
                    <td class="num">${formatParamValue(key, data.mars)}</td>
                    <td class="num">${formatParamValue(key, data.earth)}</td>
                    <td class="num">${formatParamValue(key, Number(data.diff.toFixed(1)))}</td>
                    <td class="num similarity-bar-cell">
                      <div style="display: flex; align-items: center; gap: 0.5rem; justify-content: flex-end;">
                        <span style="font-size: 0.75rem;">${simPct}%</span>
                        <div class="mini-sim-bar" style="width: 60px;">
                          <div class="mini-sim-fill" style="width: ${simPct}%;"></div>
                        </div>
                      </div>
                    </td>
                    <td class="num">${(data.weight * 100).toFixed(0)}%</td>
                    <td class="num" style="color: var(--cyan-bright); font-weight: 700;">+${data.contribution.toFixed(1)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div class="fails-analysis-box">
          <div class="fails-analysis-title">
            <span>🔬 Where This Terrestrial Analog Fails (Planetary Limits)</span>
          </div>
          <div class="fails-analysis-body">
            <p>Remember that environmental analogs do not replicate extreme planetary boundary limits:</p>
            <ul style="margin-left: 1.5rem; margin-top: 0.4rem; display: flex; flex-direction: column; gap: 0.3rem;">
              <li><strong>Gravity:</strong> Earth ${chosenSite.limits.gravity_ms2} m/s² vs Mars ${currentZone.limits.gravity_ms2} m/s².</li>
              <li><strong>Pressure:</strong> Earth ${(chosenSite.limits.pressure_pa / 1000).toFixed(1)} kPa vs Mars ${(currentZone.limits.pressure_pa / 1000).toFixed(2)} kPa.</li>
              <li><strong>Radiation:</strong> ${chosenSite.limits.radiation_note}</li>
            </ul>
          </div>
        </div>

        <div style="display: flex; gap: 1rem; flex-wrap: wrap;">
          ${isSuccess ? `
            <button class="primary-action-btn" id="finish-level3-btn" style="flex: 1;">
              Install ${part?.name} & Continue Mission ➔
            </button>
          ` : `
            <button class="primary-action-btn" id="retry-level3-btn" style="flex: 1; background: linear-gradient(135deg, #0072ff, var(--cyan-bright));">
              Re-calibrate Sliders & Try Another Site ➔
            </button>
            <button class="level-btn" id="hub-level3-btn" style="border: 1px solid var(--border-color); padding: 0.85rem 1.5rem;">
              Return to Surface Exploration
            </button>
          `}
        </div>
      </div>
    </div>
  `;

  document.getElementById('close-modal-x').addEventListener('click', closeModal);

  if (isSuccess) {
    document.getElementById('finish-level3-btn').addEventListener('click', () => {
      sound.playClick();
      closeModal();
      renderApp();
      checkWinCondition();
    });
  } else {
    document.getElementById('retry-level3-btn').addEventListener('click', () => {
      sound.playClick();
      openLevel3Studio(currentZone.id);
    });
    document.getElementById('hub-level3-btn').addEventListener('click', () => {
      sound.playClick();
      closeModal();
      renderApp();
    });
  }
}

/**
 * Checks if all 5 spaceship parts have been acquired for the current level
 */
function checkWinCondition() {
  const currentEarned = state.earnedParts[state.currentLevel];
  if (currentEarned.size === state.marsZones.length) {
    openWinModal();
  }
}

/**
 * Win Screen when all 5 parts are earned
 */
function openWinModal() {
  state.activeModal = 'win';
  if (state.scene3d) state.scene3d.setPaused(true);
  sound.playSuccess();

  const { config, marsZones, currentLevel } = state;

  modalContainerEl.innerHTML = `
    <div class="modal-overlay" id="win-modal-overlay">
      <div class="modal-content win-modal-content">
        <div class="win-icon">🚀</div>
        <h2>${config.dialogue.win_title}</h2>
        <p class="win-msg">
          ${currentLevel === 3 
            ? 'Extraordinary achievement! You engineered custom weighting profiles and satisfied all 5 mission challenges. Every component is secured, calibrated, and the spaceship is ready for Earth return!'
            : (currentLevel === 1 
                ? 'Mission Complete! All 5 spaceship modules have been restored with Level 1 Earth analogs. The rocket hull is 100% repaired and cleared for Earth departure!'
                : config.dialogue.win_message)
          }
        </p>

        <div class="win-summary-list">
          <h4 style="margin-bottom: 0.75rem; color: var(--cyan-bright); font-size: 1rem;">
            Successfully Assembled Spaceship Modules (Level ${currentLevel}):
          </h4>
          ${marsZones.map(zone => {
            const part = config.ship_parts?.[zone.id];
            const mission = getMissionForZone(zone.id);
            const q = getQuestionForZone(zone.id, currentLevel);
            const winningSiteId = (currentLevel === 3) 
              ? (state.earnedParts[3].has(zone.id) ? 'Verified Mission Analog' : 'Pending')
              : state.earthSitesMap.get(q?.correct)?.name;
            return `
              <div class="win-summary-item">
                <div>
                  <strong>${part?.icon} ${part?.name}</strong>
                  <div style="font-size: 0.75rem; color: var(--text-muted);">${zone.name}</div>
                </div>
                <div style="text-align: right;">
                  <span style="color: var(--green-bright); font-weight: 700;">Installed ✓</span>
                  <div style="font-size: 0.75rem; color: var(--text-dim);">${currentLevel === 3 ? mission?.brief?.substring(0, 35) + '...' : winningSiteId}</div>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div style="display: flex; gap: 0.85rem; justify-content: center; flex-wrap: wrap; margin-top: 1.25rem;">
          <button class="primary-action-btn launch-to-earth-hero-btn" id="win-launch-earth-btn">
            🚀 Blast Off & Return to Earth! 🌍
          </button>

          ${currentLevel < 3 ? `
            <button class="secondary-action-btn" id="play-next-level-btn">
              Advance to Level ${currentLevel + 1} (${currentLevel === 1 ? 'Medium • 10💎' : 'Explorer • 15💎'}) ➔
            </button>
          ` : `
            <button class="secondary-action-btn" id="play-next-level-btn">
              Replay Mission Calibration ↺
            </button>
          `}

          <button class="level-btn" id="close-win-btn" style="border: 1px solid var(--border-color); padding: 0.85rem 1.5rem;">
            Stay on Mars Surface
          </button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('win-launch-earth-btn')?.addEventListener('click', () => {
    sound.playClick();
    startLaunchCinematic(currentLevel);
  });

  document.getElementById('close-win-btn')?.addEventListener('click', closeModal);
  document.getElementById('play-next-level-btn')?.addEventListener('click', () => {
    sound.playClick();
    if (state.currentLevel === 1) {
      state.currentLevel = 2;
    } else if (state.currentLevel === 2) {
      state.currentLevel = 3;
    } else {
      state.earnedParts[state.currentLevel].clear();
    }
    closeModal();
    renderApp();
  });
}

let cinematicTimer = null;

/**
 * Mars Departure & Return to Earth Cinematic Sequence
 */
function startLaunchCinematic(level) {
  state.activeModal = 'launch_cinematic';
  if (state.scene3d) state.scene3d.setPaused(true);
  sound.playRocketLaunch();

  let stage = 1;

  function renderStage(s) {
    stage = s;
    if (stage === 1) {
      // Stage 1: Mars Blast Off
      modalContainerEl.innerHTML = `
        <div class="modal-overlay cinematic-overlay">
          <div class="cinematic-container">
            <div class="cinematic-header">
              <span class="cinematic-stage-tag">🚀 STAGE 1/3: MARS SURFACE BLAST OFF</span>
              <button class="cinematic-skip-btn" id="cinematic-skip-btn">Skip to Earth ➔</button>
            </div>

            <div class="cinematic-stage-view stage-mars">
              <div class="mars-sky-stars"></div>
              <div class="mars-terrain-silhouette"></div>
              
              <!-- Rocket Blast Off Animation -->
              <div class="rocket-blast-wrapper blast-anim">
                <div class="rocket-ship-emoji">🚀</div>
                <div class="rocket-plume-glow"></div>
                <div class="rocket-exhaust-fire">🔥⚡🔥</div>
              </div>

              <!-- Alien Zorg Waving Goodbye -->
              <div class="zorg-farewell-box">
                <div class="zorg-avatar">👽👋</div>
                <div class="zorg-speech-bubble">
                  <strong>Alien Zorg:</strong> "Farewell, courageous Earthling! Your planetary analog data will help us build our new home. Have a safe journey across the stars!"
                </div>
              </div>
            </div>

            <div class="cinematic-telemetry-bar">
              <div class="telemetry-item">
                <span class="telemetry-label">PROPULSION:</span>
                <span class="telemetry-value active">100% MAXIMUM THRUST</span>
              </div>
              <div class="telemetry-item">
                <span class="telemetry-label">MARS ESCAPE VELOCITY:</span>
                <span class="telemetry-value">5.03 KM/S (ACHIEVED)</span>
              </div>
              <div class="telemetry-item">
                <span class="telemetry-label">DESTINATION:</span>
                <span class="telemetry-value" style="color: #00e5ff;">EARTH • 225M KM</span>
              </div>
            </div>

            <div class="cinematic-actions">
              <button class="primary-action-btn cinematic-next-btn" id="cinematic-stage1-next">
                Enter Interplanetary Warp ➔
              </button>
            </div>
          </div>
        </div>
      `;

      document.getElementById('cinematic-skip-btn')?.addEventListener('click', () => {
        if (cinematicTimer) clearTimeout(cinematicTimer);
        renderStage(3);
      });
      document.getElementById('cinematic-stage1-next')?.addEventListener('click', () => {
        if (cinematicTimer) clearTimeout(cinematicTimer);
        renderStage(2);
      });

      if (cinematicTimer) clearTimeout(cinematicTimer);
      cinematicTimer = setTimeout(() => {
        if (stage === 1) renderStage(2);
      }, 5500);

    } else if (stage === 2) {
      // Stage 2: Deep Space & Infinite Nebula Hyperdrive
      sound.playWhooshWarp();
      modalContainerEl.innerHTML = `
        <div class="modal-overlay cinematic-overlay">
          <div class="cinematic-container">
            <div class="cinematic-header">
              <span class="cinematic-stage-tag">🌌 STAGE 2/3: INFINITE NEBULA HYPERDRIVE</span>
              <button class="cinematic-skip-btn" id="cinematic-skip-btn">Skip to Earth ➔</button>
            </div>

            <div class="cinematic-stage-view stage-nebula">
              <div class="nebula-cosmic-glow"></div>
              <div class="hyperspace-warp-lines"></div>

              <!-- Rocket Soaring Through Nebula -->
              <div class="rocket-hyperdrive-wrapper hyper-anim">
                <div class="rocket-ship-emoji warp-tilt">🚀</div>
                <div class="ion-trail-beam"></div>
              </div>

              <!-- Astronaut Radio Transmission -->
              <div class="astronaut-radio-box">
                <div class="astronaut-avatar">👨‍🚀🎙️</div>
                <div class="astronaut-speech-bubble">
                  <strong>Astronaut:</strong> "Infinite Nebula Mission Control, Mars orbit successfully cleared! All 5 analog data sets secured. Setting course for Earth re-entry!"
                </div>
              </div>
            </div>

            <div class="cinematic-telemetry-bar">
              <div class="telemetry-item">
                <span class="telemetry-label">WARP FACTOR:</span>
                <span class="telemetry-value active">VELOCITY 45,000 KM/H</span>
              </div>
              <div class="telemetry-item">
                <span class="telemetry-label">COSMIC SECTOR:</span>
                <span class="telemetry-value">INFINITE NEBULA CORRIDOR</span>
              </div>
              <div class="telemetry-item">
                <span class="telemetry-label">EARTH RE-ENTRY:</span>
                <span class="telemetry-value" style="color: #00e676;">T-MINUS 10 SECONDS</span>
              </div>
            </div>

            <div class="cinematic-actions">
              <button class="primary-action-btn cinematic-next-btn" id="cinematic-stage2-next">
                Enter Earth Atmosphere ➔
              </button>
            </div>
          </div>
        </div>
      `;

      document.getElementById('cinematic-skip-btn')?.addEventListener('click', () => {
        if (cinematicTimer) clearTimeout(cinematicTimer);
        renderStage(3);
      });
      document.getElementById('cinematic-stage2-next')?.addEventListener('click', () => {
        if (cinematicTimer) clearTimeout(cinematicTimer);
        renderStage(3);
      });

      if (cinematicTimer) clearTimeout(cinematicTimer);
      cinematicTimer = setTimeout(() => {
        if (stage === 2) renderStage(3);
      }, 5500);

    } else if (stage === 3) {
      // Stage 3: Welcome Home to Earth!
      sound.playSuccess();
      modalContainerEl.innerHTML = `
        <div class="modal-overlay cinematic-overlay">
          <div class="cinematic-container arrival-container">
            <div class="arrival-earth-hero">
              <div class="earth-visual-globe">🌍</div>
              <div class="earth-atmosphere-glow"></div>
            </div>

            <div class="arrival-content-box">
              <div class="brand-badge" style="margin: 0 auto 0.75rem auto;">
                🏆 NASA SPACE APPS EXPEDITION • MISSION ACCOMPLISHED
              </div>
              <h2 class="arrival-main-title">WELCOME HOME TO EARTH!</h2>
              <p class="arrival-subtitle">
                You successfully repaired your spaceship, escaped the red sands of Mars, and safely delivered all 5 planetary analog datasets back to Earth!
              </p>

              <!-- Mission Debrief Metrics -->
              <div class="arrival-stats-grid">
                <div class="arrival-stat-card">
                  <div class="stat-icon">🎖️</div>
                  <div class="stat-label">Level Cleared</div>
                  <div class="stat-value">Level ${level} (${level === 1 ? 'Easy' : (level === 2 ? 'Medium' : 'Explorer')})</div>
                </div>
                <div class="arrival-stat-card">
                  <div class="stat-icon">💎</div>
                  <div class="stat-label">Diamonds Harvested</div>
                  <div class="stat-value">${level === 1 ? '25 💎' : (level === 2 ? '50 💎' : '75 💎')}</div>
                </div>
                <div class="arrival-stat-card">
                  <div class="stat-icon">🛠️</div>
                  <div class="stat-label">Ship Integrity</div>
                  <div class="stat-value" style="color: #00e676;">100% Operational</div>
                </div>
                <div class="arrival-stat-card">
                  <div class="stat-icon">🌐</div>
                  <div class="stat-label">Analogs Verified</div>
                  <div class="stat-value">5 / 5 Martian Sites</div>
                </div>
              </div>

              <!-- Action Buttons -->
              <div class="arrival-actions-row">
                <button class="primary-action-btn play-again-btn" id="arrival-play-again-btn">
                  🎮 Play Again (Choose Difficulty)
                </button>

                ${level < 3 ? `
                  <button class="secondary-action-btn next-level-btn" id="arrival-next-level-btn">
                    Advance to Level ${level + 1} (${level === 1 ? 'Medium • 10💎' : 'Explorer • 15💎'}) ➔
                  </button>
                ` : ''}

                <button class="report-pill-btn" id="arrival-read-report-btn">
                  📊 Read Our Analog Report ↓
                </button>

                <button class="level-btn" id="arrival-close-btn" style="border: 1px solid var(--border-color); padding: 0.75rem 1.25rem;">
                  Return to Mars Explorer
                </button>
              </div>
            </div>
          </div>
        </div>
      `;

      document.getElementById('arrival-play-again-btn')?.addEventListener('click', () => {
        sound.playClick();
        openDifficultyModal();
      });

      document.getElementById('arrival-next-level-btn')?.addEventListener('click', () => {
        sound.playClick();
        resetGameToStart(level + 1);
      });

      document.getElementById('arrival-read-report-btn')?.addEventListener('click', () => {
        sound.playClick();
        closeModal();
        const rep = document.getElementById('analog-report-section');
        if (rep) rep.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });

      document.getElementById('arrival-close-btn')?.addEventListener('click', closeModal);
    }
  }

  renderStage(1);
}

/**
 * Opens Difficulty Picker Dialog (Fresh Start)
 */
function openDifficultyModal() {
  state.activeModal = 'difficulty_select';
  if (state.scene3d) state.scene3d.setPaused(true);

  modalContainerEl.innerHTML = `
    <div class="modal-overlay" id="difficulty-modal-overlay">
      <div class="modal-content difficulty-modal-content">
        <button class="close-modal-btn" id="close-difficulty-x" title="Close">✕</button>
        <div style="font-size: 3rem; margin-bottom: 0.5rem;">🎮🚀</div>
        <h2 style="font-size: 1.8rem; color: #ffffff; margin-bottom: 0.5rem;">Choose Expedition Difficulty</h2>
        <p style="color: var(--text-muted); font-size: 0.95rem; margin-bottom: 1.5rem;">
          Select your mission level to start exploring Mars from the beginning:
        </p>

        <div class="difficulty-picker-list">
          <button class="diff-card-choice ${state.currentLevel === 1 ? 'active' : ''}" data-level="1">
            <div class="diff-choice-top">
              <span class="diff-choice-title">🟢 Level 1: Easy Expedition</span>
              <span class="diff-choice-diamonds">5 💎 Required / Site</span>
            </div>
            <p class="diff-choice-desc">
              Discover famous Earth twins (Death Valley, Namib Desert, Mississippi Delta). Simple, intuitive, and fun for all ages!
            </p>
          </button>

          <button class="diff-card-choice ${state.currentLevel === 2 ? 'active' : ''}" data-level="2">
            <div class="diff-choice-top">
              <span class="diff-choice-title">🟡 Level 2: Medium Expedition</span>
              <span class="diff-choice-diamonds">10 💎 Required / Site</span>
            </div>
            <p class="diff-choice-desc">
              Advanced field analogs (Lake Eyre, White Sands, Lena Delta, Rio Tinto). Closer numerical margins and deeper data analysis!
            </p>
          </button>

          <button class="diff-card-choice ${state.currentLevel === 3 ? 'active' : ''}" data-level="3">
            <div class="diff-choice-top">
              <span class="diff-choice-title">🟣 Level 3: Explorer / Scientist</span>
              <span class="diff-choice-diamonds">15 💎 Required / Site</span>
            </div>
            <p class="diff-choice-desc">
              Full scientific calibration studio! Adjust 6 environmental weight sliders to rank all 15 global Earth analogs live.
            </p>
          </button>
        </div>

        <button class="level-btn" id="keep-current-level-btn" style="width: 100%; border: 1px solid var(--border-color); padding: 0.75rem; margin-top: 1rem;">
          Continue Current Level (${state.currentLevel})
        </button>
      </div>
    </div>
  `;

  document.getElementById('close-difficulty-x')?.addEventListener('click', closeModal);
  document.getElementById('keep-current-level-btn')?.addEventListener('click', closeModal);

  modalContainerEl.querySelectorAll('.diff-card-choice').forEach(btn => {
    btn.addEventListener('click', () => {
      sound.playClick();
      const chosenLevel = parseInt(btn.dataset.level, 10);
      resetGameToStart(chosenLevel);
    });
  });
}

/**
 * Resets Game State to Start
 */
function resetGameToStart(selectedLevel = 1) {
  state.currentLevel = selectedLevel;
  state.diamondsCollected = 0;
  state.earnedParts = {
    1: new Set(),
    2: new Set(),
    3: new Set()
  };
  state.failedZones = {
    1: new Set(),
    2: new Set(),
    3: new Set()
  };
  closeModal();
  renderApp();
}

function closeModal() {
  if (cinematicTimer) {
    clearTimeout(cinematicTimer);
    cinematicTimer = null;
  }
  state.activeModal = null;
  modalContainerEl.innerHTML = '';
  if (state.scene3d) {
    state.scene3d.setPaused(false);
  }
  updateSiteDockVisuals();
}

// Start application
loadGameData();
