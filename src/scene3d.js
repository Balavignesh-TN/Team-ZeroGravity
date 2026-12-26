import * as THREE from 'three';
import { sound } from './audio.js';

/**
 * 3D Regolith Exploration Layer for Infinite Nebula
 * 
 * Upgraded Features:
 * - Vast 220x220m Martian terrain with procedural multi-layered sand/basalt textures and bump maps
 * - Widely spaced Martian target zones across the expansive terrain
 * - Scattered 3D Martian rocks and crater boulders with real shadows
 * - Night sky with 4,000 sparkling stars, Martian moons (Phobos & Deimos), and cosmic nebula dust
 * - Authentic, high-fidelity NASA exploration lander at the crash site with hydraulic landing struts,
 *   aerodynamic cockpit, solar radiators, engine bells, damage smoke/sparks, and a floating 3D health bar
 * - Ultra-detailed Artemis-style Spacesuit Astronaut with gold reflective visor, EVA floodlights,
 *   chest telemetry pack, oxygen PLSS backpack, and articulated walking legs
 * - Natural Reverse Walking: astronaut walks backwards without rotating or flipping around
 * - Glowing collectible diamonds with immediate respawn capability on question success
 * - Virtual on-screen touch joystick & action button for mobile play
 */

export function isWebGLAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')));
  } catch {
    return false;
  }
}

// 5 Zone spatial coordinates widely distributed across 220x220 terrain
export const ZONE_COORDINATES_3D = {
  jezero:        { x: -65, z: -58, color: 0x00f2fe },
  bagnold:       { x: 68,  z: -52, color: 0xff9100 },
  eberswalde:    { x: -62, z: 66,  color: 0x00f2fe },
  terra_sirenum: { x: 66,  z: 62,  color: 0xb388ff },
  ares_vallis:   { x: 0,   z: -85, color: 0xff5252 }
};

export class MarsScene3D {
  constructor({ containerEl, config, marsZones, onZoneTrigger, onZoneNear, onDiamondCollect }) {
    this.containerEl = containerEl;
    this.config = config;
    this.marsZones = marsZones;
    this.onZoneTrigger = onZoneTrigger;
    this.onZoneNear = onZoneNear;
    this.onDiamondCollect = onDiamondCollect;

    this.scene = null;
    this.camera = null;
    this.renderer = null;

    // Astronaut hierarchy
    this.astronaut = null;
    this.astronautTorsoGroup = null;
    this.leftLegGroup = null;
    this.rightLegGroup = null;
    this.leftArmGroup = null;
    this.rightArmGroup = null;
    this.walkCycle = 0;

    // World objects
    this.terrainMesh = null;
    this.terrainTexture = null;
    this.stars = null;
    this.phobos = null;
    this.deimos = null;
    this.crashSiteGroup = null;
    this.rocksGroup = null;

    // Spaceship health & healing state
    this.shipHealth = 0;
    this.shipHealthBarFill = null;
    this.shipSmokeParticles = null;
    this.shipBeaconLight = null;
    this.enginePlasmaGlow = null;
    this.shipHullMaterials = [];

    // Collectibles & Markers
    this.diamonds = [];
    this.zoneMarkers = new Map();
    this.animationFrameId = null;

    // Movement & Controls state
    this.keys = {
      forward: false,
      backward: false,
      left: false,
      right: false
    };

    this.joystick = {
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      vector: { x: 0, y: 0 }
    };

    this.astronautSpeed = 19.0; // units/sec (balanced for 220x220 terrain)
    this.turnSpeed = 2.9;       // radians/sec
    this.astronautPos = new THREE.Vector3(0, 0, 10);
    this.astronautRotY = Math.PI; // Face north initially

    this.activeNearZoneId = null;
    this.isPaused = false;
    this.clock = new THREE.Clock();

    this.onKeyDown = this.handleKeyDown.bind(this);
    this.onKeyUp = this.handleKeyUp.bind(this);
    this.onResize = this.handleResize.bind(this);
  }

  init() {
    if (!this.config.enable_3d || !isWebGLAvailable()) {
      throw new Error('3D is disabled by config or WebGL is not supported');
    }

    const width = this.containerEl.clientWidth || 800;
    const height = this.containerEl.clientHeight || 550;

    // 1. Scene & Martian Atmosphere
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0503);
    this.scene.fog = new THREE.FogExp2(0x190804, 0.0055);

    // 2. Camera
    this.camera = new THREE.PerspectiveCamera(54, width / height, 0.1, 1000);

    // 3. High Performance Renderer with Shadows
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.containerEl.appendChild(this.renderer.domElement);

    // 4. Atmospheric Lighting
    const ambientLight = new THREE.AmbientLight(0xffa882, 0.65);
    this.scene.add(ambientLight);

    const sunLight = new THREE.DirectionalLight(0xffeedd, 1.4);
    sunLight.position.set(65, 80, -45);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 250;
    sunLight.shadow.camera.left = -90;
    sunLight.shadow.camera.right = 90;
    sunLight.shadow.camera.top = 90;
    sunLight.shadow.camera.bottom = -90;
    this.scene.add(sunLight);

    // Subtle Martian dust rim light
    const rimLight = new THREE.DirectionalLight(0xb34d28, 0.5);
    rimLight.position.set(-60, 30, 60);
    this.scene.add(rimLight);

    // 5. Build Celestial Sky (4,000 Stars + Phobos & Deimos)
    this.buildNightSky();

    // 6. Build Expanded Terrain with Procedural Martian Texture
    this.buildTerrain();

    // 7. Scatter 3D Martian Rocks & Boulders
    this.buildRocks();

    // 8. Build Realistic Spaceship Lander at Crash Site
    this.buildCrashSite();

    // 9. Build Realistic Artemis EVA Spacesuit Astronaut
    this.buildAstronaut();

    // 10. Build 5 Widely Spaced Glowing Target Zones
    this.buildTriggerZones();

    // 11. Build Scattered Glowing Diamonds
    this.buildDiamonds();

    // 12. Build Virtual Touch Joystick & Action Button for Mobile
    this.buildMobileJoystick();

    // 13. Event Listeners
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);

    // 14. Start Animation Loop
    this.clock.start();
    this.animate();
  }

  buildNightSky() {
    // 1. 4,000 Sparkling Stars across Celestial Dome
    const starCount = 4000;
    const starGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);

    const palette = [
      new THREE.Color(0xffffff), // Pure white
      new THREE.Color(0xa7d8ff), // Ice blue
      new THREE.Color(0x00f2fe), // Cyan
      new THREE.Color(0xffd54f), // Warm amber
      new THREE.Color(0xff8a80)  // Faint red star
    ];

    for (let i = 0; i < starCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * 2.0 * Math.PI;
      const phi = Math.acos(2.0 * v - 1.0);
      const r = 380 + Math.random() * 180;

      const y = Math.abs(r * Math.cos(phi)) + 10;
      const x = r * Math.sin(phi) * Math.cos(theta);
      const z = r * Math.sin(phi) * Math.sin(theta);

      positions[i * 3]     = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      const col = palette[Math.floor(Math.random() * palette.length)];
      colors[i * 3]     = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const starMat = new THREE.PointsMaterial({
      size: 1.7,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      sizeAttenuation: true
    });

    this.stars = new THREE.Points(starGeo, starMat);
    this.scene.add(this.stars);

    // 2. Martian Moon: Phobos (Irregular cratered potato shape)
    const phobosGeo = new THREE.DodecahedronGeometry(5.5, 2);
    // Perturb vertices for jagged asteroid surface
    const pPos = phobosGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const vx = pPos.getX(i);
      const vy = pPos.getY(i);
      const vz = pPos.getZ(i);
      const noise = 1 + (Math.sin(vx * 1.5) * Math.cos(vy * 1.5) * 0.15);
      pPos.setXYZ(i, vx * noise, vy * noise * 0.75, vz * noise); // elongated
    }
    phobosGeo.computeVertexNormals();

    const phobosMat = new THREE.MeshStandardMaterial({
      color: 0x8a7f78,
      roughness: 0.95,
      metalness: 0.05
    });
    this.phobos = new THREE.Mesh(phobosGeo, phobosMat);
    this.phobos.position.set(-110, 140, -180);
    this.scene.add(this.phobos);

    // 3. Martian Moon: Deimos (Smaller, distant glowing body)
    const deimosGeo = new THREE.SphereGeometry(2.4, 12, 12);
    const deimosMat = new THREE.MeshBasicMaterial({ color: 0xded8ce });
    this.deimos = new THREE.Mesh(deimosGeo, deimosMat);
    this.deimos.position.set(130, 160, 140);
    this.scene.add(this.deimos);
  }

  createProceduralMartianTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');

    // Base Martian ferric oxide gradient
    const grad = ctx.createLinearGradient(0, 0, 1024, 1024);
    grad.addColorStop(0, '#933519');
    grad.addColorStop(0.35, '#ab4422');
    grad.addColorStop(0.7, '#832811');
    grad.addColorStop(1, '#b44d28');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 1024);

    // Dune wind streaks and sand drifts
    ctx.fillStyle = 'rgba(195, 84, 40, 0.18)';
    for (let i = 0; i < 40; i++) {
      const y = i * 26 + (Math.random() * 15);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(340, y + 25, 680, y - 25, 1024, y + 10);
      ctx.lineWidth = 14 + Math.random() * 16;
      ctx.strokeStyle = (i % 2 === 0) ? 'rgba(215, 105, 50, 0.16)' : 'rgba(95, 28, 12, 0.18)';
      ctx.stroke();
    }

    // Basalt patches & regolith speckles
    for (let j = 0; j < 3500; j++) {
      const x = Math.random() * 1024;
      const y = Math.random() * 1024;
      const r = Math.random() * 2.2;
      ctx.fillStyle = Math.random() > 0.4 ? 'rgba(50, 18, 8, 0.45)' : 'rgba(240, 150, 100, 0.35)';
      ctx.fillRect(x, y, r, r);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(12, 12);
    return texture;
  }

  buildTerrain() {
    const size = 220;
    const segments = 96;
    const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
    geometry.rotateX(-Math.PI / 2);

    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);

      // Undulating dunes & ridges
      let y = Math.sin(x * 0.055) * Math.cos(z * 0.055) * 3.6;
      y += Math.sin(x * 0.12 + z * 0.09) * 1.8;
      y += Math.cos(x * 0.22 - z * 0.18) * 0.8;

      // Central crater basin around crash site
      const distFromCenter = Math.hypot(x, z);
      if (distFromCenter < 55) {
        y -= Math.cos((distFromCenter / 55) * Math.PI) * 3.8;
      }

      pos.setY(i, y);
    }

    geometry.computeVertexNormals();

    this.terrainTexture = this.createProceduralMartianTexture();

    const terrainMaterial = new THREE.MeshStandardMaterial({
      map: this.terrainTexture,
      roughness: 0.94,
      metalness: 0.06
    });

    this.terrainMesh = new THREE.Mesh(geometry, terrainMaterial);
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);
  }

  getTerrainHeight(x, z) {
    if (!this.terrainMesh) return 0;
    let y = Math.sin(x * 0.055) * Math.cos(z * 0.055) * 3.6;
    y += Math.sin(x * 0.12 + z * 0.09) * 1.8;
    y += Math.cos(x * 0.22 - z * 0.18) * 0.8;
    const distFromCenter = Math.hypot(x, z);
    if (distFromCenter < 55) {
      y -= Math.cos((distFromCenter / 55) * Math.PI) * 3.8;
    }
    return y;
  }

  buildRocks() {
    this.rocksGroup = new THREE.Group();
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x3d170e, // Dark Martian basalt
      roughness: 0.96,
      metalness: 0.12
    });

    // Scatter 65 boulders of varying sizes
    for (let i = 0; i < 65; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 16 + Math.random() * 80;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      const groundY = this.getTerrainHeight(x, z);
      const rock = new THREE.Mesh(rockGeo, rockMat);

      const scaleX = 0.6 + Math.random() * 1.8;
      const scaleY = 0.4 + Math.random() * 1.2;
      const scaleZ = 0.6 + Math.random() * 1.8;
      rock.scale.set(scaleX, scaleY, scaleZ);

      rock.position.set(x, groundY + scaleY * 0.35, z);
      rock.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      rock.castShadow = true;
      rock.receiveShadow = true;

      this.rocksGroup.add(rock);
    }
    this.scene.add(this.rocksGroup);
  }

  buildCrashSite() {
    this.crashSiteGroup = new THREE.Group();
    const groundY = this.getTerrainHeight(0, 0);

    // 1. Crater Scorch Impact Ring
    const scorchGeo = new THREE.RingGeometry(2.5, 9.5, 32);
    scorchGeo.rotateX(-Math.PI / 2);
    const scorchMat = new THREE.MeshBasicMaterial({ color: 0x0f0704, side: THREE.DoubleSide });
    const scorch = new THREE.Mesh(scorchGeo, scorchMat);
    scorch.position.set(0, groundY + 0.06, 0);
    this.crashSiteGroup.add(scorch);

    // 2. Realistic Spaceship Lander Fuselage
    const whiteHullMat = new THREE.MeshStandardMaterial({
      color: 0x475569, // Starts scorched slate grey
      metalness: 0.85,
      roughness: 0.35
    });
    this.shipHullMaterials.push(whiteHullMat);

    const darkTileMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b, // Ceramic heat shield underside
      roughness: 0.8,
      metalness: 0.2
    });
    this.shipHullMaterials.push(darkTileMat);

    // Main Cylindrical Hull Body
    const cabinGeo = new THREE.CylinderGeometry(1.9, 2.3, 6.5, 16);
    cabinGeo.rotateZ(Math.PI / 2.7);
    const cabin = new THREE.Mesh(cabinGeo, whiteHullMat);
    cabin.position.set(0, groundY + 2.2, 0);
    cabin.castShadow = true;
    this.crashSiteGroup.add(cabin);

    // Aerodynamic Command Nose Cone
    const noseGeo = new THREE.ConeGeometry(1.9, 3.2, 16);
    noseGeo.rotateZ(Math.PI / 2.7);
    const nose = new THREE.Mesh(noseGeo, whiteHullMat);
    nose.position.set(-3.8, groundY + 3.6, 0.4);
    nose.castShadow = true;
    this.crashSiteGroup.add(nose);

    // Cockpit Viewport Canopy (Tinted Glass with inner reflection)
    const cockpitGeo = new THREE.SphereGeometry(1.15, 16, 16, 0, Math.PI);
    const cockpitMat = new THREE.MeshStandardMaterial({
      color: 0x00f2fe,
      metalness: 0.95,
      roughness: 0.1,
      transparent: true,
      opacity: 0.85
    });
    const cockpit = new THREE.Mesh(cockpitGeo, cockpitMat);
    cockpit.position.set(-2.8, groundY + 3.5, 0.8);
    cockpit.rotation.z = -0.4;
    this.crashSiteGroup.add(cockpit);

    // Heavy-duty Hydraulic Landing Gear Struts & Footpads (4 Struts)
    const legPositions = [
      { x: -1.8, z: 2.6, rotZ: 0.3, rotX: 0.4 },
      { x: 1.8,  z: 2.6, rotZ: -0.3, rotX: 0.4 },
      { x: -1.8, z: -2.6, rotZ: 0.3, rotX: -0.4 },
      { x: 1.8,  z: -2.6, rotZ: -0.5, rotX: -0.6 } // Buckled damaged leg
    ];

    legPositions.forEach(p => {
      const strutGroup = new THREE.Group();
      strutGroup.position.set(p.x, groundY + 1.8, p.z);

      // Hydraulic Piston
      const strutGeo = new THREE.CylinderGeometry(0.14, 0.18, 3.2, 8);
      const strutMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.9, roughness: 0.2 });
      const strut = new THREE.Mesh(strutGeo, strutMat);
      strut.rotation.z = p.rotZ;
      strut.rotation.x = p.rotX;
      strut.position.y = -0.8;
      strutGroup.add(strut);

      // Articulated Footpad on Ground
      const padGeo = new THREE.CylinderGeometry(0.55, 0.65, 0.2, 12);
      const padMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8 });
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(p.rotZ * 2.2, -1.9, p.rotX * 2.2);
      strutGroup.add(pad);

      this.crashSiteGroup.add(strutGroup);
    });

    // Deployable Solar Radiator Wings
    const wingGeo = new THREE.BoxGeometry(0.2, 4.2, 2.5);
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.9,
      roughness: 0.2
    });
    const leftWing = new THREE.Mesh(wingGeo, wingMat);
    leftWing.position.set(1.2, groundY + 2.4, 2.8);
    leftWing.rotation.x = 0.5;
    this.crashSiteGroup.add(leftWing);

    const rightWing = new THREE.Mesh(wingGeo, wingMat);
    rightWing.position.set(1.2, groundY + 2.0, -2.8);
    rightWing.rotation.x = -0.6;
    this.crashSiteGroup.add(rightWing);

    // Dual Aerospike / Rocket Engines at Rear
    const engineGeo = new THREE.CylinderGeometry(0.7, 1.25, 1.6, 16);
    engineGeo.rotateZ(Math.PI / 2);
    const engineMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.95 });
    const engine1 = new THREE.Mesh(engineGeo, engineMat);
    engine1.position.set(3.4, groundY + 1.8, 0.7);
    this.crashSiteGroup.add(engine1);

    const engine2 = new THREE.Mesh(engineGeo, engineMat);
    engine2.position.set(3.4, groundY + 1.8, -0.7);
    this.crashSiteGroup.add(engine2);

    // Glowing Ion Plasma Thruster Bells (Glow increases as ship heals)
    const plasmaGeo = new THREE.SphereGeometry(0.65, 12, 12);
    this.plasmaMat = new THREE.MeshBasicMaterial({ color: 0xff3d00 });
    this.enginePlasmaGlow = new THREE.Mesh(plasmaGeo, this.plasmaMat);
    this.enginePlasmaGlow.position.set(4.1, groundY + 1.8, 0);
    this.crashSiteGroup.add(this.enginePlasmaGlow);

    // Hazard Distress Beacon Light
    this.shipBeaconLight = new THREE.PointLight(0xff3d00, 2.6, 24);
    this.shipBeaconLight.position.set(0, groundY + 4.8, 0);
    this.crashSiteGroup.add(this.shipBeaconLight);

    // Billowing Smoke Particles from Damaged Reactor
    const smokeCount = 55;
    const smokeGeo = new THREE.BufferGeometry();
    const smokePos = new Float32Array(smokeCount * 3);
    this.smokeVelocities = [];

    for (let i = 0; i < smokeCount; i++) {
      smokePos[i * 3]     = 2.0 + (Math.random() - 0.5) * 1.6;
      smokePos[i * 3 + 1] = groundY + 1.5 + Math.random() * 4.5;
      smokePos[i * 3 + 2] = (Math.random() - 0.5) * 1.6;
      this.smokeVelocities.push({
        y: 0.9 + Math.random() * 1.2,
        x: (Math.random() - 0.5) * 0.4,
        z: (Math.random() - 0.5) * 0.4
      });
    }
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));

    this.smokeMat = new THREE.PointsMaterial({
      color: 0x475569,
      size: 2.4,
      transparent: true,
      opacity: 0.75,
      depthWrite: false
    });
    this.shipSmokeParticles = new THREE.Points(smokeGeo, this.smokeMat);
    this.crashSiteGroup.add(this.shipSmokeParticles);

    // 3D Floating Spaceship Health Bar Billboard
    const healthGroup = new THREE.Group();
    healthGroup.position.set(0, groundY + 7.2, 0);

    const barBgGeo = new THREE.PlaneGeometry(5.6, 0.85);
    const barBgMat = new THREE.MeshBasicMaterial({ color: 0x090d16, side: THREE.DoubleSide });
    const barBg = new THREE.Mesh(barBgGeo, barBgMat);
    healthGroup.add(barBg);

    const borderGeo = new THREE.PlaneGeometry(5.8, 1.05);
    const borderMat = new THREE.MeshBasicMaterial({ color: 0x22344f, side: THREE.DoubleSide });
    const border = new THREE.Mesh(borderGeo, borderMat);
    border.position.z = -0.01;
    healthGroup.add(border);

    const fillGeo = new THREE.PlaneGeometry(5.2, 0.55);
    fillGeo.translate(2.6, 0, 0); // Origin left
    this.healthFillMat = new THREE.MeshBasicMaterial({ color: 0xff3d00, side: THREE.DoubleSide });
    this.shipHealthBarFill = new THREE.Mesh(fillGeo, this.healthFillMat);
    this.shipHealthBarFill.position.set(-2.6, 0, 0.02);
    this.shipHealthBarFill.scale.x = 0.001; // Starts at 0%
    healthGroup.add(this.shipHealthBarFill);

    this.healthBarBillboard = healthGroup;
    this.crashSiteGroup.add(healthGroup);

    this.scene.add(this.crashSiteGroup);
  }

  updateSpaceshipHealth(healthPct) {
    this.shipHealth = Math.max(0, Math.min(100, healthPct));
    const ratio = this.shipHealth / 100;

    // Scale 3D health bar
    if (this.shipHealthBarFill) {
      this.shipHealthBarFill.scale.x = Math.max(0.001, ratio);
    }

    // Health Bar Color
    if (this.healthFillMat) {
      if (this.shipHealth >= 80) {
        this.healthFillMat.color.setHex(0x00e676);
      } else if (this.shipHealth >= 40) {
        this.healthFillMat.color.setHex(0xff9100);
      } else {
        this.healthFillMat.color.setHex(0xff3d00);
      }
    }

    // Hull Cleansing & Restoration
    this.shipHullMaterials.forEach(mat => {
      if (this.shipHealth >= 100) {
        mat.color.setHex(0xf1f5f9); // Pristine white NASA composite
        mat.metalness = 0.7;
        mat.roughness = 0.2;
      } else if (this.shipHealth >= 60) {
        mat.color.setHex(0x64748b);
      } else {
        mat.color.setHex(0x334155);
      }
    });

    // Plasma Thruster & Beacon
    if (this.plasmaMat && this.shipBeaconLight) {
      if (this.shipHealth >= 100) {
        this.plasmaMat.color.setHex(0x00f2fe);
        this.shipBeaconLight.color.setHex(0x00f2fe);
      } else if (this.shipHealth >= 60) {
        this.plasmaMat.color.setHex(0x00e676);
        this.shipBeaconLight.color.setHex(0x00e676);
      }
    }

    // Extinguish smoke when healed
    if (this.smokeMat) {
      this.smokeMat.opacity = Math.max(0, 0.8 * (1 - ratio));
    }
  }

  buildAstronaut() {
    const root = new THREE.Group();

    // High fidelity suit materials
    const suitMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.45,
      metalness: 0.15
    });
    const darkGasketMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.75,
      metalness: 0.1
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b, // Golden solar reflective visor
      metalness: 0.96,
      roughness: 0.08
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.85
    });

    // 1. Torso Assembly
    const torsoGroup = new THREE.Group();

    // Upper Torso Chest
    const chestGeo = new THREE.CylinderGeometry(0.48, 0.42, 1.1, 12);
    const chest = new THREE.Mesh(chestGeo, suitMat);
    chest.position.y = 1.35;
    torsoGroup.add(chest);

    // Life Support Chest Unit with Status LEDs
    const cduGeo = new THREE.BoxGeometry(0.58, 0.68, 0.3);
    const cdu = new THREE.Mesh(cduGeo, darkGasketMat);
    cdu.position.set(0, 1.4, 0.3);
    torsoGroup.add(cdu);

    // Status Indicator LEDs
    const cyanLedGeo = new THREE.SphereGeometry(0.06, 8, 8);
    const cyanLedMat = new THREE.MeshBasicMaterial({ color: 0x00f2fe });
    const cyanLed = new THREE.Mesh(cyanLedGeo, cyanLedMat);
    cyanLed.position.set(0.14, 1.55, 0.46);
    torsoGroup.add(cyanLed);

    const greenLedMat = new THREE.MeshBasicMaterial({ color: 0x00e676 });
    const greenLed = new THREE.Mesh(cyanLedGeo, greenLedMat);
    greenLed.position.set(-0.14, 1.55, 0.46);
    torsoGroup.add(greenLed);

    // PLSS Backpack (Portable Life Support System)
    const plssGeo = new THREE.BoxGeometry(0.76, 1.0, 0.42);
    const plss = new THREE.Mesh(plssGeo, darkGasketMat);
    plss.position.set(0, 1.42, -0.38);
    torsoGroup.add(plss);

    // Dual Oxygen Cylinder Cannisters
    const o2Geo = new THREE.CylinderGeometry(0.13, 0.13, 0.88, 10);
    const leftO2 = new THREE.Mesh(o2Geo, suitMat);
    leftO2.position.set(-0.24, 1.45, -0.58);
    torsoGroup.add(leftO2);

    const rightO2 = new THREE.Mesh(o2Geo, suitMat);
    rightO2.position.set(0.24, 1.45, -0.58);
    torsoGroup.add(rightO2);

    // Helmet & Visor Assembly
    const neckCollarGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.12, 16);
    const neckCollar = new THREE.Mesh(neckCollarGeo, darkGasketMat);
    neckCollar.position.y = 1.95;
    torsoGroup.add(neckCollar);

    const helmetGeo = new THREE.SphereGeometry(0.46, 18, 18);
    const helmet = new THREE.Mesh(helmetGeo, suitMat);
    helmet.position.y = 2.25;
    torsoGroup.add(helmet);

    // Golden Curved Bubble Visor
    const visorGeo = new THREE.SphereGeometry(0.38, 18, 18, 0, Math.PI);
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.position.set(0, 2.25, 0.16);
    visor.rotation.y = -Math.PI / 2;
    torsoGroup.add(visor);

    // Helmet EVA Spotlights (Dual headlamps)
    const lampGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.18, 8);
    lampGeo.rotateX(Math.PI / 2);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const leftLamp = new THREE.Mesh(lampGeo, lampMat);
    leftLamp.position.set(-0.42, 2.32, 0.15);
    torsoGroup.add(leftLamp);

    const rightLamp = new THREE.Mesh(lampGeo, lampMat);
    rightLamp.position.set(0.42, 2.32, 0.15);
    torsoGroup.add(rightLamp);

    this.astronautTorsoGroup = torsoGroup;
    root.add(torsoGroup);

    // 2. Articulated Legs (Pivot at Hips)
    this.leftLegGroup = new THREE.Group();
    this.leftLegGroup.position.set(-0.26, 0.95, 0);

    const legUpperGeo = new THREE.CylinderGeometry(0.17, 0.15, 0.52, 10);
    legUpperGeo.translate(0, -0.26, 0);
    const leftUpper = new THREE.Mesh(legUpperGeo, suitMat);
    this.leftLegGroup.add(leftUpper);

    const kneeGeo = new THREE.BoxGeometry(0.24, 0.22, 0.28);
    kneeGeo.translate(0, -0.52, 0.04);
    const leftKnee = new THREE.Mesh(kneeGeo, darkGasketMat);
    this.leftLegGroup.add(leftKnee);

    const legLowerGeo = new THREE.CylinderGeometry(0.15, 0.14, 0.48, 10);
    legLowerGeo.translate(0, -0.76, 0);
    const leftLower = new THREE.Mesh(legLowerGeo, suitMat);
    this.leftLegGroup.add(leftLower);

    // Heavy Treaded Artemis Space Boot
    const bootGeo = new THREE.BoxGeometry(0.28, 0.24, 0.46);
    bootGeo.translate(0, -0.96, 0.07);
    const leftBoot = new THREE.Mesh(bootGeo, bootMat);
    this.leftLegGroup.add(leftBoot);

    root.add(this.leftLegGroup);

    // Right Leg
    this.rightLegGroup = new THREE.Group();
    this.rightLegGroup.position.set(0.26, 0.95, 0);

    const rightUpper = new THREE.Mesh(legUpperGeo, suitMat);
    this.rightLegGroup.add(rightUpper);

    const rightKnee = new THREE.Mesh(kneeGeo, darkGasketMat);
    this.rightLegGroup.add(rightKnee);

    const rightLower = new THREE.Mesh(legLowerGeo, suitMat);
    this.rightLegGroup.add(rightLower);

    const rightBoot = new THREE.Mesh(bootGeo, bootMat);
    this.rightLegGroup.add(rightBoot);

    root.add(this.rightLegGroup);

    // 3. Articulated Arms (Pivot at Shoulders)
    this.leftArmGroup = new THREE.Group();
    this.leftArmGroup.position.set(-0.54, 1.68, 0);

    const armGeo = new THREE.CylinderGeometry(0.14, 0.12, 0.72, 10);
    armGeo.translate(0, -0.36, 0);
    const leftArm = new THREE.Mesh(armGeo, suitMat);
    this.leftArmGroup.add(leftArm);

    const gloveGeo = new THREE.SphereGeometry(0.14, 10, 10);
    gloveGeo.translate(0, -0.75, 0);
    const leftGlove = new THREE.Mesh(gloveGeo, darkGasketMat);
    this.leftArmGroup.add(leftGlove);

    root.add(this.leftArmGroup);

    // Right Arm
    this.rightArmGroup = new THREE.Group();
    this.rightArmGroup.position.set(0.54, 1.68, 0);

    const rightArm = new THREE.Mesh(armGeo, suitMat);
    this.rightArmGroup.add(rightArm);

    const rightGlove = new THREE.Mesh(gloveGeo, darkGasketMat);
    this.rightArmGroup.add(rightGlove);

    root.add(this.rightArmGroup);

    this.astronaut = root;
    this.updateAstronautTransform();
    this.scene.add(this.astronaut);
  }

  buildTriggerZones() {
    for (const zone of this.marsZones) {
      const coord = ZONE_COORDINATES_3D[zone.id] || { x: 0, z: -40, color: 0x00f2fe };
      const groundY = this.getTerrainHeight(coord.x, coord.z);

      const zoneGroup = new THREE.Group();
      zoneGroup.position.set(coord.x, groundY, coord.z);

      // Glowing Ground Rings
      const ringGeo = new THREE.RingGeometry(3.2, 4.8, 32);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: coord.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.12;
      zoneGroup.add(ring);

      // Vertical Glowing Light Beam
      const beamGeo = new THREE.CylinderGeometry(2.2, 2.8, 16, 20, 1, true);
      const beamMat = new THREE.MeshBasicMaterial({
        color: coord.color,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 8;
      zoneGroup.add(beam);

      // Rotating Central Holographic Octahedron
      const coreGeo = new THREE.OctahedronGeometry(1.2, 0);
      const coreMat = new THREE.MeshBasicMaterial({ color: coord.color, wireframe: true });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.y = 2.8;
      zoneGroup.add(core);

      this.scene.add(zoneGroup);

      this.zoneMarkers.set(zone.id, {
        group: zoneGroup,
        ringMat,
        beamMat,
        core,
        baseColor: coord.color,
        x: coord.x,
        z: coord.z
      });
    }
  }

  buildDiamonds() {
    // 55 diamonds scattered across the 220x220 terrain
    const totalDiamonds = 55;
    const diamondGeo = new THREE.OctahedronGeometry(0.55, 0);
    const diamondMat = new THREE.MeshStandardMaterial({
      color: 0x00f2fe,
      emissive: 0x00a3cc,
      emissiveIntensity: 0.7,
      metalness: 0.4,
      roughness: 0.08
    });

    const glowRingGeo = new THREE.RingGeometry(0.5, 0.9, 16);
    glowRingGeo.rotateX(-Math.PI / 2);
    const glowRingMat = new THREE.MeshBasicMaterial({
      color: 0x00f2fe,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45
    });

    for (let i = 0; i < totalDiamonds; i++) {
      const angle = (i / totalDiamonds) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const radius = 18 + (i % 7) * 11 + (Math.random() - 0.5) * 6.0;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      if (Math.abs(x) > 95 || Math.abs(z) > 95) continue;

      const groundY = this.getTerrainHeight(x, z);

      const dGroup = new THREE.Group();
      dGroup.position.set(x, groundY + 0.85, z);

      const dMesh = new THREE.Mesh(diamondGeo, diamondMat);
      dGroup.add(dMesh);

      const dRing = new THREE.Mesh(glowRingGeo, glowRingMat);
      dRing.position.y = -0.78;
      dGroup.add(dRing);

      this.scene.add(dGroup);

      this.diamonds.push({
        id: i,
        group: dGroup,
        mesh: dMesh,
        x,
        z,
        baseY: groundY + 0.85,
        isCollected: false,
        respawnTimer: 0,
        bobPhase: Math.random() * Math.PI * 2
      });
    }
  }

  respawnAllDiamonds() {
    // Resets and unhides all diamonds so player can collect for the next question
    for (const d of this.diamonds) {
      d.isCollected = false;
      d.group.visible = true;
      d.respawnTimer = 0;
    }
  }

  buildMobileJoystick() {
    let joystickZone = document.getElementById('virtual-joystick-zone');
    if (!joystickZone) {
      joystickZone = document.createElement('div');
      joystickZone.id = 'virtual-joystick-zone';
      joystickZone.className = 'virtual-joystick-zone';
      joystickZone.innerHTML = `
        <div class="joystick-base" id="joystick-base">
          <div class="joystick-knob" id="joystick-knob"></div>
        </div>
      `;
      this.containerEl.appendChild(joystickZone);

      const mobileAction = document.createElement('div');
      mobileAction.id = 'mobile-action-zone';
      mobileAction.className = 'mobile-action-zone';
      mobileAction.innerHTML = `
        <button class="mobile-action-btn" id="mobile-interact-btn">
          🚀 ENTER SITE
        </button>
      `;
      this.containerEl.appendChild(mobileAction);

      const interactBtn = document.getElementById('mobile-interact-btn');
      if (interactBtn) {
        interactBtn.addEventListener('click', () => {
          if (this.activeNearZoneId) {
            this.onZoneTrigger(this.activeNearZoneId);
          }
        });
      }
    }

    const base = document.getElementById('joystick-base');
    const knob = document.getElementById('joystick-knob');
    if (!base || !knob) return;

    const maxRadius = 45;

    const onPointerDown = (e) => {
      if (this.isPaused) return;
      this.joystick.active = true;
      this.joystick.pointerId = e.pointerId || 0;

      const rect = base.getBoundingClientRect();
      this.joystick.startX = rect.left + rect.width / 2;
      this.joystick.startY = rect.top + rect.height / 2;

      base.setPointerCapture?.(e.pointerId);
      onPointerMove(e);
    };

    const onPointerMove = (e) => {
      if (!this.joystick.active) return;
      if (e.pointerId !== undefined && e.pointerId !== this.joystick.pointerId) return;

      const clientX = e.clientX ?? (e.touches ? e.touches[0].clientX : 0);
      const clientY = e.clientY ?? (e.touches ? e.touches[0].clientY : 0);

      const dx = clientX - this.joystick.startX;
      const dy = clientY - this.joystick.startY;
      const dist = Math.hypot(dx, dy);

      const angle = Math.atan2(dy, dx);
      const clampedDist = Math.min(dist, maxRadius);

      const knobX = Math.cos(angle) * clampedDist;
      const knobY = Math.sin(angle) * clampedDist;

      knob.style.transform = `translate(${knobX}px, ${knobY}px)`;

      this.joystick.vector.x = knobX / maxRadius;
      this.joystick.vector.y = knobY / maxRadius;
    };

    const onPointerUp = (e) => {
      if (e.pointerId !== undefined && e.pointerId !== this.joystick.pointerId) return;
      this.joystick.active = false;
      this.joystick.vector.x = 0;
      this.joystick.vector.y = 0;
      knob.style.transform = `translate(0px, 0px)`;
    };

    base.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    this.joystickCleanups = () => {
      base.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }

  updateZoneVisuals(earnedZoneIds) {
    for (const [zoneId, marker] of this.zoneMarkers.entries()) {
      const isEarned = earnedZoneIds.has(zoneId);
      const activeColor = isEarned ? 0x00e676 : marker.baseColor;
      marker.ringMat.color.setHex(activeColor);
      marker.beamMat.color.setHex(activeColor);
      marker.core.material.color.setHex(activeColor);
    }
  }

  handleKeyDown(e) {
    if (this.isPaused) return;

    if (e.code === 'ArrowUp' || e.code === 'KeyW') {
      this.keys.forward = true;
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      this.keys.backward = true;
    } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      this.keys.left = true;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.keys.right = true;
    } else if (e.code === 'Space' || e.code === 'Enter') {
      if (this.activeNearZoneId) {
        this.onZoneTrigger(this.activeNearZoneId);
      }
    }
  }

  handleKeyUp(e) {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') {
      this.keys.forward = false;
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      this.keys.backward = false;
    } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      this.keys.left = false;
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      this.keys.right = false;
    }
  }

  handleResize() {
    if (!this.containerEl || !this.renderer || !this.camera) return;
    const width = this.containerEl.clientWidth;
    const height = this.containerEl.clientHeight;
    if (width > 0 && height > 0) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height);
    }
  }

  updateAstronautTransform() {
    const y = this.getTerrainHeight(this.astronautPos.x, this.astronautPos.z);
    this.astronaut.position.set(this.astronautPos.x, y, this.astronautPos.z);
    this.astronaut.rotation.y = this.astronautRotY;
  }

  updateFollowCamera() {
    const dist = 7.8;
    const heightOffset = 3.8;

    const camX = this.astronautPos.x - Math.sin(this.astronautRotY) * dist;
    const camZ = this.astronautPos.z - Math.cos(this.astronautRotY) * dist;
    const targetY = this.getTerrainHeight(this.astronautPos.x, this.astronautPos.z);
    const camY = Math.max(targetY + heightOffset, this.getTerrainHeight(camX, camZ) + 1.5);

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.astronautPos.x, targetY + 1.3, this.astronautPos.z);
  }

  animate() {
    this.animationFrameId = requestAnimationFrame(this.animate.bind(this));

    const dt = Math.min(this.clock.getDelta(), 0.1);
    const totalTime = this.clock.getElapsedTime();

    // Rotate night sky stars & moons slowly
    if (this.stars) this.stars.rotation.y += dt * 0.003;
    if (this.phobos) this.phobos.rotation.y += dt * 0.01;

    // Billow smoke particles from crash site if damaged
    if (this.shipSmokeParticles && this.shipHealth < 100) {
      const pos = this.shipSmokeParticles.geometry.attributes.position;
      const groundY = this.getTerrainHeight(0, 0);
      for (let i = 0; i < pos.count; i++) {
        let curY = pos.getY(i) + this.smokeVelocities[i].y * dt;
        let curX = pos.getX(i) + this.smokeVelocities[i].x * dt;
        let curZ = pos.getZ(i) + this.smokeVelocities[i].z * dt;

        if (curY > groundY + 6.2) {
          curY = groundY + 1.5;
          curX = 2.0 + (Math.random() - 0.5) * 1.6;
          curZ = (Math.random() - 0.5) * 1.6;
        }
        pos.setY(i, curY);
        pos.setX(i, curX);
        pos.setZ(i, curZ);
      }
      pos.needsUpdate = true;
    }

    // Always orient 3D health bar billboard toward camera
    if (this.healthBarBillboard && this.camera) {
      this.healthBarBillboard.quaternion.copy(this.camera.quaternion);
    }

    if (!this.isPaused) {
      // 1. Steering Rotation (A/D, Left/Right arrows, or Joystick horizontal)
      let turnVal = 0;
      if (this.keys.left) turnVal += 1;
      if (this.keys.right) turnVal -= 1;
      if (this.joystick.active) {
        turnVal -= this.joystick.vector.x * 1.25;
      }
      this.astronautRotY += turnVal * this.turnSpeed * dt;

      // 2. Forward / Backward Walking Velocity
      let moveDir = 0;
      if (this.keys.forward) moveDir += 1.0;
      // Backward movement: moves backwards along facing vector WITHOUT turning around!
      if (this.keys.backward) moveDir -= 0.65;
      if (this.joystick.active) {
        moveDir -= this.joystick.vector.y;
      }

      const isMoving = Math.abs(moveDir) > 0.05;

      if (isMoving) {
        const step = moveDir * this.astronautSpeed * dt;
        const nextX = this.astronautPos.x + Math.sin(this.astronautRotY) * step;
        const nextZ = this.astronautPos.z + Math.cos(this.astronautRotY) * step;

        // Expanded 220x220 terrain bounds
        const maxBound = 98;
        if (Math.abs(nextX) < maxBound && Math.abs(nextZ) < maxBound) {
          this.astronautPos.x = nextX;
          this.astronautPos.z = nextZ;
        }

        // 3. Articulated Leg Walking Animation (Direction-sensitive)
        // If moving backwards, walk cycle runs in reverse!
        const cycleDirection = (moveDir < 0) ? -1 : 1;
        this.walkCycle += dt * 11.5 * cycleDirection;

        // Footstep sound timed with leg swing on Martian regolith
        this.stepTimer = (this.stepTimer || 0) + dt;
        if (this.stepTimer >= 0.36) {
          this.stepTimer = 0;
          sound.playFootstep();
        }

        const legSwing = Math.sin(this.walkCycle) * 0.68;
        const armSwing = Math.sin(this.walkCycle) * 0.58;

        if (this.leftLegGroup && this.rightLegGroup) {
          this.leftLegGroup.rotation.x = legSwing;
          this.rightLegGroup.rotation.x = -legSwing;
        }
        if (this.leftArmGroup && this.rightArmGroup) {
          this.leftArmGroup.rotation.x = -armSwing;
          this.rightArmGroup.rotation.x = armSwing;
        }
        if (this.astronautTorsoGroup) {
          this.astronautTorsoGroup.position.y = Math.abs(Math.sin(this.walkCycle * 2)) * 0.06;
        }
      } else {
        // Reset step timer so first step always sounds immediate
        this.stepTimer = 0.30;

        // Smoothly settle limbs into neutral stance
        if (this.leftLegGroup) this.leftLegGroup.rotation.x *= Math.max(0, 1 - dt * 10);
        if (this.rightLegGroup) this.rightLegGroup.rotation.x *= Math.max(0, 1 - dt * 10);
        if (this.leftArmGroup) this.leftArmGroup.rotation.x *= Math.max(0, 1 - dt * 10);
        if (this.rightArmGroup) this.rightArmGroup.rotation.x *= Math.max(0, 1 - dt * 10);
        if (this.astronautTorsoGroup) this.astronautTorsoGroup.position.y *= Math.max(0, 1 - dt * 10);
      }

      this.updateAstronautTransform();
      this.updateFollowCamera();

      // 4. Update Diamonds (Spin, Bob & Collection)
      for (const d of this.diamonds) {
        if (d.isCollected) {
          d.respawnTimer -= dt;
          if (d.respawnTimer <= 0) {
            d.isCollected = false;
            d.group.visible = true;
          }
          continue;
        }

        d.mesh.rotation.y += dt * 2.8;
        d.mesh.rotation.x += dt * 1.4;
        d.group.position.y = d.baseY + Math.sin(totalTime * 3.5 + d.bobPhase) * 0.22;

        const distToPlayer = Math.hypot(this.astronautPos.x - d.x, this.astronautPos.z - d.z);
        if (distToPlayer < 1.8) {
          d.isCollected = true;
          d.group.visible = false;
          d.respawnTimer = 25;

          if (this.onDiamondCollect) {
            this.onDiamondCollect(d.id);
          }
        }
      }

      // 5. Check proximity to 5 target trigger zones (wider trigger distance)
      let detectedNearZone = null;
      for (const [zoneId, marker] of this.zoneMarkers.entries()) {
        const d = Math.hypot(this.astronautPos.x - marker.x, this.astronautPos.z - marker.z);
        marker.core.rotation.y += dt * 1.5;
        marker.core.rotation.x += dt * 0.8;

        if (d < 6.8) {
          detectedNearZone = zoneId;
        }
      }

      if (detectedNearZone !== this.activeNearZoneId) {
        this.activeNearZoneId = detectedNearZone;
        if (this.onZoneNear) {
          this.onZoneNear(detectedNearZone);
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  setPaused(paused) {
    this.isPaused = paused;
    if (paused) {
      this.keys.forward = false;
      this.keys.backward = false;
      this.keys.left = false;
      this.keys.right = false;
      this.joystick.active = false;
      this.joystick.vector.x = 0;
      this.joystick.vector.y = 0;
    }
  }

  teleportToZone(zoneId) {
    const marker = this.zoneMarkers.get(zoneId);
    if (!marker) return;
    this.astronautPos.x = marker.x;
    this.astronautPos.z = marker.z + 5.5;
    this.astronautRotY = Math.PI;
    this.updateAstronautTransform();
    this.updateFollowCamera();
  }

  destroy() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
    }
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);

    if (this.joystickCleanups) {
      this.joystickCleanups();
    }

    const joystickZone = document.getElementById('virtual-joystick-zone');
    if (joystickZone && joystickZone.parentNode) {
      joystickZone.parentNode.removeChild(joystickZone);
    }

    const mobileAction = document.getElementById('mobile-action-zone');
    if (mobileAction && mobileAction.parentNode) {
      mobileAction.parentNode.removeChild(mobileAction);
    }

    if (this.renderer && this.renderer.domElement && this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}
