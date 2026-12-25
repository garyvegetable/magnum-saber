import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createTrackData, buildTrackMesh, TRACK_DEFS, LANE_OFFSET } from './track.js';
import {
  TOTAL_LAPS,
  FIXED_DT,
  SPEED_TO_KMH,
  TUNING_SETUPS,
  createRacerState,
  stepRacer,
  computeAIInput,
  getFinishRank,
} from './physics.js';
import {
  applySonicRivalTint,
  createContactShadowMesh,
  createWheelSpinGroup,
  createTornadoVortex,
  createSparkEmitter,
  createSpeedlines,
  createRaceAudio,
  makeGlowSpriteTexture,
} from './fx.js';

// ============================================================================
// Constants, URL Challenge Params, Local Leaderboards & Real Ghost Replay
// ============================================================================

const GAME_GLB = './assets/magnum_saber_game.glb';
const GLB_CACHE_NAME = 'magnum-saber-game-glb-v1';
const LB_PREFIX = 'magnum_saber_lb_v3_';
const GHOST_PREFIX = 'magnum_saber_ghost_v3_';
const GHOST_SAMPLE_DT = 0.1; // 10 Hz PB replay
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const TORNADO_DURATION = 3.2;

const urlParams = new URLSearchParams(window.location.search);
const initTrackParam = TRACK_DEFS[urlParams.get('track')] ? urlParams.get('track') : 'jcjc';
const challengeTarget = Number(urlParams.get('target') || 0);
const challengeGhostParam = urlParams.get('g') || '';

let selectedTrackId = initTrackParam;
let selectedSetupId = 'atomic';
let activeGhost = null; // { dt, totalTime, source: 'url'|'pb', samples: [{d,l,h,t}] }
let activeRecording = [];
let recordAcc = 0;
let lastRunGhost = null;

function b64UrlEncode(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64UrlDecode(str) {
  const norm = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  const bin = atob(norm + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Compact 5Hz delta/quantized encoder: 4B header + 3B/frame (~450-650 base64url chars)
function encodeGhostForURL(rec, finishTime) {
  const step = 2; // 10Hz -> 5Hz
  const picked = [];
  for (let i = 0; i < rec.length; i += step) picked.push(rec[i]);
  if (rec.length > 0 && (rec.length - 1) % step !== 0) picked.push(rec[rec.length - 1]);
  const n = Math.min(picked.length, 450);
  const buf = new Uint8Array(4 + n * 3);
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, n, true);
  dv.setUint16(2, Math.min(65535, Math.round(finishTime * 100)), true);
  let prevD = 0;
  for (let i = 0; i < n; i++) {
    const s = picked[i];
    const ddCm = Math.max(0, Math.min(65535, Math.round((s[0] - prevD) * 100)));
    prevD += ddCm / 100;
    const laneByte = Math.max(0, Math.min(127, Math.round((s[1] + 1) * 63.5)));
    const flag = (s[3] ? 128 : 0);
    const off = 4 + i * 3;
    dv.setUint16(off, ddCm, true);
    buf[off + 2] = laneByte | flag;
  }
  return b64UrlEncode(buf);
}

function decodeGhostFromURL(param) {
  if (!param) return null;
  try {
    const buf = b64UrlDecode(param);
    if (buf.length < 7) return null;
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const n = dv.getUint16(0, true);
    const totalTime = dv.getUint16(2, true) / 100;
    if (n < 2 || buf.length < 4 + n * 3) return null;
    const samples = [];
    let d = 0;
    for (let i = 0; i < n; i++) {
      const off = 4 + i * 3;
      d += dv.getUint16(off, true) / 100;
      const b2 = buf[off + 2];
      const lane = ((b2 & 127) / 63.5) - 1;
      const tornado = (b2 & 128) !== 0;
      samples.push([d, lane, 0, tornado ? 1 : 0]);
    }
    return { dt: 0.2, totalTime, source: 'url', samples };
  } catch {
    return null;
  }
}

const urlGhost = decodeGhostFromURL(challengeGhostParam);

function getLeaderboard(trackId) {
  try {
    return JSON.parse(localStorage.getItem(LB_PREFIX + trackId) || '[]');
  } catch {
    return [];
  }
}

function recordLeaderboard(trackId, entry) {
  const list = getLeaderboard(trackId);
  list.push(entry);
  list.sort((a, b) => a.time - b.time);
  const top5 = list.slice(0, 5);
  try { localStorage.setItem(LB_PREFIX + trackId, JSON.stringify(top5)); } catch {}
  return top5;
}

function loadPBGhost(trackId) {
  try {
    const parsed = JSON.parse(localStorage.getItem(GHOST_PREFIX + trackId) || 'null');
    if (parsed && Array.isArray(parsed.samples) && parsed.samples.length > 2) {
      return { ...parsed, source: 'pb' };
    }
  } catch {}
  return null;
}

function maybeSavePBGhost(trackId, finishTime, samples) {
  if (!samples || samples.length < 5) return;
  const existing = loadPBGhost(trackId);
  if (!existing || finishTime < existing.totalTime) {
    try {
      const rounded = samples.map(([d, l, h, t]) => [
        Math.round(d * 100) / 100,
        Math.round(l * 100) / 100,
        Math.round(h * 100) / 100,
        t ? 1 : 0,
      ]);
      localStorage.setItem(GHOST_PREFIX + trackId, JSON.stringify({
        dt: GHOST_SAMPLE_DT,
        totalTime: Math.round(finishTime * 100) / 100,
        samples: rounded,
      }));
    } catch {}
  }
}

function sampleGhostAt(ghost, t) {
  const { samples, dt } = ghost;
  const f = Math.max(0, Math.min(samples.length - 1, t / dt));
  const i0 = Math.floor(f);
  const i1 = Math.min(samples.length - 1, i0 + 1);
  const alpha = f - i0;
  const a = samples[i0];
  const b = samples[i1];
  return {
    totalDist: a[0] + (b[0] - a[0]) * alpha,
    lane: a[1] + (b[1] - a[1]) * alpha,
    airHeight: a[2] + (b[2] - a[2]) * alpha,
    tornado: a[3] > 0 || b[3] > 0,
  };
}

// ============================================================================
// DOM
// ============================================================================

const canvas = document.getElementById('game-canvas');
const speedCanvas = document.getElementById('speedline-canvas');
const minimapCanvas = document.getElementById('minimap');
const miniCtx = minimapCanvas.getContext('2d');
const impactFlash = document.getElementById('impact-flash');
const cutinEl = document.getElementById('cutin');
const cutinText = document.getElementById('cutin-text');
const countdownEl = document.getElementById('countdown');
const turnWarnEl = document.getElementById('turn-warn');
const calloutPopEl = document.getElementById('callout-pop');
const comboPillEl = document.getElementById('combo-pill');
const titleOverlay = document.getElementById('title-overlay');
const finishOverlay = document.getElementById('finish-overlay');
const raceHud = document.getElementById('race-hud');
const touchPad = document.getElementById('touch-pad');
const loaderEl = document.getElementById('loader');
const loaderText = document.getElementById('loader-text');
const loaderFill = document.getElementById('loader-fill');
const toastEl = document.getElementById('toast');

const posEl = document.getElementById('pos-num');
const lapEl = document.getElementById('lap-num');
const timeEl = document.getElementById('race-time');
const speedEl = document.getElementById('speed-num');
const battPctEl = document.getElementById('batt-pct');
const battFillEl = document.getElementById('batt-fill');
const riskLabelEl = document.getElementById('risk-label');
const riskFillEl = document.getElementById('risk-fill');
const energyPctEl = document.getElementById('energy-pct');
const energyFillEl = document.getElementById('energy-fill');
const tornadoMeterEl = document.getElementById('tornado-meter');
const btnRestartTop = document.getElementById('btn-restart-top');
const btnMenuTop = document.getElementById('btn-menu-top');
const btnAudio = document.getElementById('btn-audio');
const btnTornadoTouch = document.getElementById('btn-tornado');

// ============================================================================
// Three.js Renderer (Direct ACES Filmic + Adaptive DPR!)
// ============================================================================

const MAX_DPR = Math.min(window.devicePixelRatio || 1, 1.75);
let currentDpr = MAX_DPR;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(currentDpr);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x061022);
scene.fog = new THREE.Fog(0x061022, 42, 168);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.2, 340);

const hemi = new THREE.HemisphereLight(0xb5d6ff, 0x2a4578, 1.05);
scene.add(hemi);
const keyLight = new THREE.DirectionalLight(0xfff6e5, 2.25);
keyLight.position.set(35, 55, 28);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x3ad9ff, 1.35);
rimLight.position.set(-40, 24, -45);
scene.add(rimLight);

// Night arena elements
const nightEnv = new THREE.Group();
const nightFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(360, 360),
  new THREE.MeshBasicMaterial({ color: 0x050d1c })
);
nightFloor.rotation.x = -Math.PI / 2;
nightFloor.position.y = -1.1;
nightEnv.add(nightFloor);
const gridHelper = new THREE.GridHelper(320, 64, 0x163875, 0x0d2148);
gridHelper.position.y = -1.05;
nightEnv.add(gridHelper);
const pylonMat = new THREE.MeshBasicMaterial({ color: 0x24e4ff, transparent: true, opacity: 0.42 });
for (let i = 0; i < 16; i++) {
  const a = (i / 16) * Math.PI * 2;
  const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, 26, 0.9), pylonMat);
  p.position.set(Math.cos(a) * 118, 12, Math.sin(a) * 118);
  nightEnv.add(p);
}
scene.add(nightEnv);

// Golden-Hour Forza Horizon sunset environment (panorama ridges + textured terrain + sunlit dust)
function makeHorizonPanoramaTex() {
  const W = 2048, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const drawRange = (baseY, amp, colorTop, colorBot, phase, hazeAlpha) => {
    const grad = ctx.createLinearGradient(0, baseY - amp * 1.4, 0, H);
    grad.addColorStop(0.0, colorTop);
    grad.addColorStop(0.55, colorBot);
    grad.addColorStop(1.0, `rgba(218, 168, 134, ${hazeAlpha})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) {
      const a = (x / W) * Math.PI * 2;
      const n =
        Math.sin(a * 3 + phase) * 0.42 +
        Math.sin(a * 7 + phase * 1.7) * 0.24 +
        Math.sin(a * 13 + phase * 0.9) * 0.14 +
        Math.sin(a * 23 + phase * 2.1) * 0.08 +
        Math.sin(a * 41 + phase * 1.3) * 0.04;
      ctx.lineTo(x, baseY - (n * 0.5 + 0.5) * amp);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  };
  drawRange(340, 195, 'rgba(138, 126, 152, 0.58)', 'rgba(202, 160, 140, 0.72)', 0.4, 0.92);
  drawRange(370, 165, 'rgba(98, 96, 122, 0.78)',  'rgba(148, 124, 120, 0.88)', 2.1, 0.96);
  drawRange(412, 122, 'rgba(66, 70, 82, 0.92)',   'rgba(88, 76, 68, 0.98)',    3.9, 1.0);
  drawRange(448, 78,  'rgba(48, 48, 44, 1.0)',    'rgba(58, 50, 42, 1.0)',     5.2, 1.0);
  const mist = ctx.createLinearGradient(0, 395, 0, H);
  mist.addColorStop(0.0, 'rgba(255, 212, 168, 0.0)');
  mist.addColorStop(0.6, 'rgba(242, 188, 146, 0.36)');
  mist.addColorStop(1.0, 'rgba(110, 92, 74, 0.88)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, 395, W, H - 395);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function makeScrublandTex() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4B4136';
  ctx.fillRect(0, 0, 512, 512);
  let s = 1337;
  const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < 12000; i++) {
    const tone = 42 + Math.floor(r() * 48);
    ctx.fillStyle = `rgb(${tone + 18},${tone + 6},${tone - 6})`;
    const sz = r() > 0.82 ? 4 : 2;
    ctx.fillRect(r() * 512, r() * 512, sz, sz);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  return tex;
}

const horizonEnv = new THREE.Group();
horizonEnv.visible = false;
const hFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(420, 420),
  new THREE.MeshBasicMaterial({ map: makeScrublandTex(), color: 0xd9cbbd })
);
hFloor.rotation.x = -Math.PI / 2;
hFloor.position.y = -1.1;
horizonEnv.add(hFloor);

const panoCyl = new THREE.Mesh(
  new THREE.CylinderGeometry(168, 168, 62, 96, 1, true),
  new THREE.MeshBasicMaterial({
    map: makeHorizonPanoramaTex(),
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  })
);
panoCyl.position.y = 22;
horizonEnv.add(panoCyl);

const skySphere = new THREE.Mesh(
  new THREE.SphereGeometry(235, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -0.1, 1.0);
        vec3 col = mix(vec3(0.97, 0.74, 0.52), vec3(0.56, 0.62, 0.76), smoothstep(0.0, 0.28, h));
        col = mix(col, vec3(0.11, 0.25, 0.46), smoothstep(0.22, 0.85, h));
        float sun = max(0.0, dot(vDir, normalize(vec3(-0.68, 0.16, -0.71))));
        col += vec3(1.0, 0.78, 0.42) * pow(sun, 8.0) * 0.45;
        col += vec3(1.0, 0.94, 0.76) * smoothstep(0.996, 0.9992, sun) * 1.1;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
horizonEnv.add(skySphere);

const H_DUST_COUNT = 80;
const hDustPos = new Float32Array(H_DUST_COUNT * 3);
for (let i = 0; i < H_DUST_COUNT; i++) {
  hDustPos[i * 3 + 0] = (Math.random() - 0.5) * 180;
  hDustPos[i * 3 + 1] = 1.0 + Math.random() * 14.0;
  hDustPos[i * 3 + 2] = (Math.random() - 0.5) * 180;
}
const hDustGeo = new THREE.BufferGeometry();
hDustGeo.setAttribute('position', new THREE.BufferAttribute(hDustPos, 3));
const horizonDust = new THREE.Points(hDustGeo, new THREE.PointsMaterial({
  size: 0.42,
  map: makeGlowSpriteTexture('rgba(255,232,190,0.9)', 'rgba(255,198,128,0.45)', 'rgba(255,160,80,0)'),
  transparent: true,
  opacity: 0.35,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
}));
horizonEnv.add(horizonDust);
scene.add(horizonEnv);

function applyTrackAtmosphere(theme) {
  const isH = theme === 'horizon';
  nightEnv.visible = !isH;
  horizonEnv.visible = isH;
  if (isH) {
    scene.background.setHex(0xd4a07e);
    scene.fog.color.setHex(0xc99c80);
    scene.fog.near = 68; scene.fog.far = 260;
    hemi.color.setHex(0xa8c7eb); hemi.groundColor.setHex(0x4b4036); hemi.intensity = 1.0;
    keyLight.color.setHex(0xffd7a0); keyLight.intensity = 2.6; keyLight.position.set(-60, 22, -55);
    rimLight.color.setHex(0x9ac4f0); rimLight.intensity = 1.1;
  } else {
    scene.background.setHex(0x061022);
    scene.fog.color.setHex(0x061022);
    scene.fog.near = 42; scene.fog.far = 178;
    hemi.color.setHex(0xb5d6ff); hemi.groundColor.setHex(0x2a4578); hemi.intensity = 1.05;
    keyLight.color.setHex(0xfff6e5); keyLight.intensity = 2.25; keyLight.position.set(35, 55, 28);
    rimLight.color.setHex(0x3ad9ff); rimLight.intensity = 1.35;
  }
}

// Dynamic Track Container
let track = null;
let trackMesh = null;

function switchTrack(trackId) {
  selectedTrackId = TRACK_DEFS[trackId] ? trackId : 'jcjc';
  if (trackMesh) {
    scene.remove(trackMesh);
    trackMesh.traverse((c) => {
      if (c.isMesh) {
        c.geometry?.dispose();
        const ms = Array.isArray(c.material) ? c.material : [c.material];
        ms.forEach((m) => { m?.map?.dispose?.(); m?.dispose?.(); });
      }
    });
  }
  track = createTrackData(selectedTrackId);
  trackMesh = buildTrackMesh(track);
  scene.add(trackMesh);
  applyTrackAtmosphere(track.theme);
  activeGhost = (urlGhost && selectedTrackId === initTrackParam) ? urlGhost : loadPBGhost(selectedTrackId);
  playerState = createRacerState(-1, 0, selectedSetupId);
  rivalState = createRacerState(1, 0, 'atomic');
  syncCarTransform(playerGroup, playerState, playerShadow);
  syncCarTransform(rivalGroup, rivalState, rivalShadow);
  ghostGroup.visible = false;
  ghostShadow.visible = false;
  updateBestBanner();
  document.querySelectorAll('[data-track]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.track === selectedTrackId);
  });
}

// ============================================================================
// Car Rigs + Contact Shadows (shared GPU geometry/textures!)
// ============================================================================

const playerGroup = new THREE.Group();
const rivalGroup = new THREE.Group();
const ghostGroup = new THREE.Group();
const playerShadow = createContactShadowMesh(2.0, 3.55, 0.56);
const rivalShadow = createContactShadowMesh(2.0, 3.55, 0.52);
const ghostShadow = createContactShadowMesh(1.9, 3.35, 0.25);
ghostGroup.visible = false;
ghostShadow.visible = false;
scene.add(playerGroup, rivalGroup, ghostGroup, playerShadow, rivalShadow, ghostShadow);

let playerWheels = null;
let rivalWheels = null;
const playerVortex = createTornadoVortex();
playerGroup.add(playerVortex.group);
const playerSparks = createSparkEmitter(72);
playerGroup.add(playerSparks.points);
const rivalSparks = createSparkEmitter(40);
rivalGroup.add(rivalSparks.points);

const speedlines = createSpeedlines(speedCanvas, REDUCED_MOTION);
const audio = createRaceAudio();

let loadedReady = false;
const CAR_SCALE_LEN = 3.2;

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

// Versioned Browser Cache API for instant repeat visits (no effect on first cold load!)
async function fetchGLBWithCache(url, onProgress) {
  let cache = null;
  try {
    if ('caches' in window && window.isSecureContext) {
      cache = await caches.open(GLB_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) {
        onProgress(1, 1, true);
        return await cached.arrayBuffer();
      }
    }
  } catch {}
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get('Content-Length') || 0);
  const reader = res.body?.getReader?.();
  if (!reader) {
    const ab = await res.arrayBuffer();
    try { if (cache) await cache.put(url, new Response(ab.slice(0), { headers: { 'Content-Type': 'model/gltf-binary' } })); } catch {}
    return ab;
  }
  const chunks = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress(loaded, total || loaded, false);
  }
  const merged = new Uint8Array(loaded);
  let off = 0;
  for (const ch of chunks) { merged.set(ch, off); off += ch.byteLength; }
  const ab = merged.buffer;
  try { if (cache) await cache.put(url, new Response(ab.slice(0), { headers: { 'Content-Type': 'model/gltf-binary' } })); } catch {}
  return ab;
}

function mountGameGLTF(gltf) {
  const baseScene = gltf.scene;
  const rawBox = new THREE.Box3().setFromObject(baseScene);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const scale = CAR_SCALE_LEN / Math.max(rawSize.x, rawSize.z, 0.001);
  baseScene.scale.setScalar(scale);
  baseScene.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(baseScene);
  const center = scaledBox.getCenter(new THREE.Vector3());
  baseScene.position.set(-center.x, -scaledBox.min.y, -center.z);

  baseScene.traverse((c) => {
    if (c.isMesh && c.material) {
      c.material.normalScale?.set(0.25, 0.25);
      c.material.metalness = Math.min(c.material.metalness ?? 0.3, 0.45);
      c.material.roughness = Math.max(0.45, (c.material.roughness ?? 0.6) * 0.85);
    }
  });
  playerGroup.add(baseScene);
  playerWheels = createWheelSpinGroup(scale, center.x, scaledBox.min.y, center.z, false);
  playerGroup.add(playerWheels.group);

  // Clone rival sharing exact GPU geometry & textures (0 extra VRAM!)
  const rivalClone = baseScene.clone(true);
  rivalClone.traverse((c) => {
    if (c.isMesh && c.material) c.material = applySonicRivalTint(c.material);
  });
  rivalGroup.add(rivalClone);
  rivalWheels = createWheelSpinGroup(scale, center.x, scaledBox.min.y, center.z, true);
  rivalGroup.add(rivalWheels.group);

  // Translucent golden holographic Ghost Car for real PB / URL replay
  const ghostClone = baseScene.clone(true);
  const ghostMat = new THREE.MeshBasicMaterial({
    color: 0xffd12b,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  ghostClone.traverse((c) => { if (c.isMesh) c.material = ghostMat; });
  ghostGroup.add(ghostClone);

  switchTrack(selectedTrackId);
  loadedReady = true;
  loaderFill.style.width = '100%';
  setTimeout(() => loaderEl.classList.add('is-done'), 160);
}

fetchGLBWithCache(GAME_GLB, (loaded, total, fromCache) => {
  if (fromCache) {
    loaderFill.style.width = '92%';
    loaderText.textContent = '命中本地缓存，秒开赛车...';
  } else {
    loaderFill.style.width = `${Math.min(92, Math.round((loaded / Math.max(1, total)) * 85) + 8)}%`;
    loaderText.textContent = `加载游戏模型 ${(loaded / 1024 / 1024).toFixed(1)} / ${(Math.max(loaded, total) / 1024 / 1024).toFixed(1)} MB`;
  }
})
  .then((ab) => gltfLoader.parse(ab, './assets/', mountGameGLTF, (err) => {
    console.error(err);
    loaderText.textContent = '模型解析失败，请刷新重试。';
  }))
  .catch((err) => {
    console.error(err);
    loaderText.textContent = '模型加载失败，请刷新重试。';
  });

// ============================================================================
// Race State & Controls
// ============================================================================

let phase = 'title';
let raceTime = 0;
let countdownTimer = 0;
let lastCountInt = 4;
let physicsAcc = 0;
let hitStop = 0;
let wheelAngleP = 0;
let wheelAngleR = 0;
let screenShake = 0;

let playerState = createRacerState(-1, 0, selectedSetupId);
let rivalState = createRacerState(1, 0, 'atomic');

const input = { throttle: false, brake: false, tornado: false, laneDir: 0 };
let touchGas = false, touchBrake = false, touchTornado = false;

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') input.throttle = true;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') input.brake = true;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') input.laneDir = -1;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') input.laneDir = 1;
  if (e.code === 'Space') { e.preventDefault(); input.tornado = true; }
  if (e.code === 'KeyR' && (phase === 'racing' || phase === 'finished')) startCountdown();
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') input.throttle = false;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') input.brake = false;
  if (e.code === 'Space') input.tornado = false;
});

function bindTouchHold(el, setter) {
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); setter(true); });
  el.addEventListener('pointerup', () => setter(false));
  el.addEventListener('pointerleave', () => setter(false));
  el.addEventListener('pointercancel', () => setter(false));
}
bindTouchHold(document.getElementById('btn-gas'), (v) => { touchGas = v; });
bindTouchHold(document.getElementById('btn-brake'), (v) => { touchBrake = v; });
document.getElementById('btn-lane-l').addEventListener('pointerdown', (e) => { e.preventDefault(); input.laneDir = -1; });
document.getElementById('btn-lane-r').addEventListener('pointerdown', (e) => { e.preventDefault(); input.laneDir = 1; });
btnTornadoTouch.addEventListener('pointerdown', (e) => { e.preventDefault(); touchTornado = true; });

const isTouchDevice = window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 780;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { toastEl.hidden = true; }, 2200);
}

function triggerCallout(text) {
  calloutPopEl.textContent = text;
  calloutPopEl.hidden = false;
  calloutPopEl.classList.remove('is-pop');
  void calloutPopEl.offsetWidth;
  calloutPopEl.classList.add('is-pop');
}

function triggerCutin(text) {
  if (REDUCED_MOTION) { triggerCallout(text); return; }
  cutinText.textContent = text;
  cutinEl.classList.remove('is-playing');
  void cutinEl.offsetWidth;
  cutinEl.classList.add('is-playing');
  impactFlash.classList.remove('is-go');
  void impactFlash.offsetWidth;
  impactFlash.classList.add('is-go');
}

function updateBestBanner() {
  const lb = getLeaderboard(selectedTrackId);
  const parts = [];
  if (lb.length > 0) parts.push(`赛道纪录：${lb[0].time.toFixed(2)}s (${lb[0].rank})`);
  if (activeGhost && activeGhost.source === 'url') parts.push(`好友影子回放：${activeGhost.totalTime.toFixed(2)}s`);
  else if (activeGhost && activeGhost.source === 'pb') parts.push(`PB 影子已就绪`);
  else if (challengeTarget > 0) parts.push(`挑战目标时间：${challengeTarget.toFixed(2)}s`);
  document.getElementById('best-banner').textContent = parts.join('  ·  ');
}

document.querySelectorAll('[data-track]').forEach((btn) => {
  btn.addEventListener('click', () => switchTrack(btn.dataset.track));
});
document.querySelectorAll('[data-setup]').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedSetupId = btn.dataset.setup;
    document.querySelectorAll('[data-setup]').forEach((b) => b.classList.toggle('is-active', b.dataset.setup === selectedSetupId));
  });
});

function backToMenu() {
  phase = 'title';
  titleOverlay.hidden = false;
  finishOverlay.hidden = true;
  raceHud.hidden = true;
  touchPad.hidden = true;
  countdownEl.hidden = true;
  btnRestartTop.hidden = true;
  btnMenuTop.hidden = true;
  ghostGroup.visible = false;
  ghostShadow.visible = false;
  updateBestBanner();
}

const COUNTDOWN_BEAT = 0.7; // 3 even crisp beats = 2.1s (faster time-to-play!)
function startCountdown() {
  playerState = createRacerState(-1, 0, selectedSetupId);
  rivalState = createRacerState(1, 0, 'atomic');
  activeGhost = (urlGhost && selectedTrackId === initTrackParam) ? urlGhost : loadPBGhost(selectedTrackId);
  activeRecording = [[0, -1, 0, 0]];
  recordAcc = 0;
  raceTime = 0;
  physicsAcc = 0;
  hitStop = 0;
  countdownTimer = COUNTDOWN_BEAT * 3;
  lastCountInt = 4;
  phase = 'countdown';
  titleOverlay.hidden = true;
  finishOverlay.hidden = true;
  raceHud.hidden = false;
  btnRestartTop.hidden = false;
  btnMenuTop.hidden = false;
  ghostGroup.visible = Boolean(activeGhost);
  ghostShadow.visible = Boolean(activeGhost);
  if (isTouchDevice) touchPad.hidden = false;
  countdownEl.hidden = false;
  turnWarnEl.hidden = true;
  comboPillEl.hidden = true;
  calloutPopEl.hidden = true;
  syncCarTransform(playerGroup, playerState, playerShadow);
  syncCarTransform(rivalGroup, rivalState, rivalShadow);
  if (activeGhost) {
    const gs = sampleGhostAt(activeGhost, 0);
    syncCarTransform(ghostGroup, { s: gs.totalDist, lane: gs.lane, airHeight: gs.airHeight, airVy: 0, courseOutTimer: 0, scraping: false }, ghostShadow);
  }
}

function finishRace() {
  phase = 'finished';
  touchPad.hidden = true;
  turnWarnEl.hidden = true;
  calloutPopEl.hidden = true;
  calloutPopEl.classList.remove('is-pop');
  comboPillEl.hidden = true;
  lastRunGhost = { samples: activeRecording.slice(), time: playerState.finishTime };
  maybeSavePBGhost(track.id, playerState.finishTime, activeRecording);

  const won = playerState.totalDist >= rivalState.totalDist;
  const rank = getFinishRank(playerState.finishTime, won, playerState.courseOuts, playerState.maxCombo, track.id);
  const setupName = TUNING_SETUPS[selectedSetupId]?.name || '原子均衡';
  const beatGhost = activeGhost && playerState.finishTime < activeGhost.totalTime;

  document.getElementById('finish-rank').textContent = rank;
  document.getElementById('finish-title').textContent =
    beatGhost
      ? (activeGhost.source === 'url' ? '破纪录！超越好友影子！' : '刷新个人 PB 影子！')
      : (won ? '冠军！冲线！' : '惜败 · 再战！');
  document.getElementById('fin-track-name').textContent = `${track.name} · ${setupName}`;
  document.getElementById('fin-time').textContent = `${playerState.finishTime.toFixed(2)}s`;
  document.getElementById('fin-lap').textContent = Number.isFinite(playerState.bestLap) ? `${playerState.bestLap.toFixed(2)}s` : '--';
  document.getElementById('fin-combo').textContent = `${Math.round(playerState.maxSpeedReached * SPEED_TO_KMH)} km/h / ×${playerState.maxCombo}`;
  document.getElementById('fin-outs').textContent = `${playerState.courseOuts} / ${playerState.tornadosUsed}`;

  const entryId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const entry = { id: entryId, time: playerState.finishTime, rank, setup: setupName, ts: Date.now() };
  const top5 = recordLeaderboard(track.id, entry);
  const lbEl = document.getElementById('lb-list');
  lbEl.innerHTML = top5.map((row, idx) => {
    const isNew = row.id ? row.id === entryId : false;
    return `<li class="${isNew ? 'is-new' : ''}"><span>#${idx + 1} · ${row.rank}级 · ${row.setup}</span><span>${row.time.toFixed(2)}s</span></li>`;
  }).join('');

  audio.playFinish();
  finishOverlay.hidden = false;
  updateBestBanner();
}

// One-click 1200×630 viral challenge poster PNG (awaits fonts + composites speedlines!)
async function exportResultPoster() {
  try { await document.fonts.ready; } catch {}
  renderer.render(scene, camera);
  const W = 1200, H = 630;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const sw = canvas.width, sh = canvas.height;
  const scale = Math.max(W / sw, H / sh);
  const dx = (W - sw * scale) / 2, dy = (H - sh * scale) / 2;
  ctx.drawImage(canvas, dx, dy, sw * scale, sh * scale);
  ctx.drawImage(speedCanvas, dx, dy, sw * scale, sh * scale);

  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, 'rgba(6, 14, 34, 0.90)');
  grad.addColorStop(0.58, 'rgba(6, 14, 34, 0.56)');
  grad.addColorStop(1, 'rgba(6, 14, 34, 0.12)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = '#FFD12B'; ctx.lineWidth = 8;
  ctx.strokeRect(16, 16, W - 32, H - 32);

  const rank = document.getElementById('finish-rank').textContent;
  const hostLabel = `${window.location.host}${window.location.pathname}`;
  ctx.save();
  ctx.translate(68, 92);
  ctx.transform(1, 0, -0.15, 1, 0, 0);
  ctx.fillStyle = '#FFD12B'; ctx.font = '900 28px "Noto Sans SC", sans-serif';
  ctx.fillText(`#01 冲锋战神 · ${track.name}`, 0, 0);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '900 120px "Dela Gothic One", sans-serif';
  ctx.lineWidth = 10; ctx.strokeStyle = '#E6202C';
  ctx.strokeText(rank, 0, 128); ctx.fillText(rank, 0, 128);
  ctx.fillStyle = '#24E4FF'; ctx.font = '900 54px "Dela Gothic One", sans-serif';
  ctx.fillText(`${playerState.finishTime.toFixed(2)}s`, 150, 114);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '900 26px "Noto Sans SC", sans-serif';
  ctx.fillText(`极速 ${Math.round(playerState.maxSpeedReached * SPEED_TO_KMH)} km/h  ·  火星连击 ×${playerState.maxCombo}  ·  脱轨 ${playerState.courseOuts}`, 0, 198);
  ctx.fillStyle = '#FFD12B'; ctx.font = '900 32px "Noto Sans SC", sans-serif';
  ctx.fillText(`敢来破我的 ${playerState.finishTime.toFixed(2)}s 纪录吗？`, 0, 272);
  ctx.fillStyle = 'rgba(255,255,255,0.72)'; ctx.font = '700 20px "Noto Sans SC", sans-serif';
  ctx.fillText(hostLabel, 0, 326);
  ctx.restore();

  c.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `magnum-race-${track.id}-${playerState.finishTime.toFixed(2)}s.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('已导出 1200×630 战绩海报 PNG，快发给朋友挑战！');
  }, 'image/png');
}

document.getElementById('btn-start').addEventListener('click', () => startCountdown());
document.getElementById('btn-replay').addEventListener('click', () => startCountdown());
btnRestartTop.addEventListener('click', () => startCountdown());
btnMenuTop.addEventListener('click', () => backToMenu());
document.getElementById('btn-poster-card').addEventListener('click', () => exportResultPoster());
btnAudio.addEventListener('click', () => {
  const next = !audio.isEnabled();
  audio.setEnabled(next);
  btnAudio.classList.toggle('is-active', next);
  btnAudio.setAttribute('aria-pressed', String(next));
});
document.getElementById('btn-share').addEventListener('click', async () => {
  let gParam = '';
  if (lastRunGhost && lastRunGhost.samples.length > 4) {
    gParam = `&g=${encodeGhostForURL(lastRunGhost.samples, lastRunGhost.time)}`;
  }
  const url = `${window.location.origin}${window.location.pathname}?track=${track.id}&target=${playerState.finishTime.toFixed(2)}${gParam}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast(gParam ? '已复制带真实影子轨迹的挑战链接！' : '已复制挑战链接，发给朋友拼圈速！');
  } catch {
    showToast(url);
  }
});

// ============================================================================
// Transform Sync, Contact Shadow, Minimap & Main Fixed-Timestep Loop
// ============================================================================

const basisMat = new THREE.Matrix4();
const tmpPos = new THREE.Vector3();
const camDesiredPos = new THREE.Vector3();
const camDesiredLook = new THREE.Vector3();

function syncCarTransform(group, racer, shadowMesh = null) {
  const s = track.sampleAtS(racer.s);
  tmpPos.copy(s.pos)
    .addScaledVector(s.right, racer.lane * LANE_OFFSET)
    .addScaledVector(s.normal, 0.03 + racer.airHeight);
  group.position.copy(tmpPos);
  basisMat.makeBasis(s.right, s.normal, s.tangent);
  group.quaternion.setFromRotationMatrix(basisMat);

  if (shadowMesh) {
    shadowMesh.position.copy(s.pos)
      .addScaledVector(s.right, racer.lane * LANE_OFFSET)
      .addScaledVector(s.normal, 0.025);
    shadowMesh.quaternion.setFromRotationMatrix(basisMat);
    const lift = Math.max(0, racer.airHeight || 0);
    const sc = Math.max(0.55, 1.0 - lift * 0.08);
    shadowMesh.scale.set(sc, 1, sc);
    shadowMesh.material.opacity = (shadowMesh === ghostShadow ? 0.25 : 0.56) * Math.max(0.18, 1.0 - lift * 0.16);
  }

  if (racer.courseOutTimer > 0) {
    group.rotateY(racer.courseOutSpin);
    group.rotateZ(Math.sin(racer.courseOutSpin * 0.7) * 0.45);
  } else if (racer.scraping) {
    group.rotateZ(racer.scrapeSide * 0.14 * (0.5 + racer.risk));
  }
  if (racer.airHeight > 0.05) group.rotateX(-0.08 - racer.airVy * 0.015);
}

function drawMinimap() {
  const W = minimapCanvas.width, H = minimapCanvas.height;
  miniCtx.clearRect(0, 0, W, H);
  const { minX, maxX, minZ, maxZ } = track.bounds;
  const pad = 18;
  const scale = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
  const mapX = (x) => (x - minX) * scale + pad + ((W - pad * 2) - (maxX - minX) * scale) * 0.5;
  const mapY = (z) => (z - minZ) * scale + pad + ((H - pad * 2) - (maxZ - minZ) * scale) * 0.5;

  miniCtx.strokeStyle = track.theme === 'horizon' ? 'rgba(255, 209, 43, 0.85)' : 'rgba(43, 132, 255, 0.85)';
  miniCtx.lineWidth = 4;
  miniCtx.beginPath();
  for (let i = 0; i < track.samples.length; i += 10) {
    const p = track.samples[i].pos;
    if (i === 0) miniCtx.moveTo(mapX(p.x), mapY(p.z));
    else miniCtx.lineTo(mapX(p.x), mapY(p.z));
  }
  miniCtx.closePath();
  miniCtx.stroke();

  if (activeGhost && ghostGroup.visible) {
    const gs = track.sampleAtS(sampleGhostAt(activeGhost, raceTime).totalDist).pos;
    miniCtx.fillStyle = 'rgba(255, 209, 43, 0.65)';
    miniCtx.beginPath(); miniCtx.arc(mapX(gs.x), mapY(gs.z), 4, 0, Math.PI * 2); miniCtx.fill();
  } else if (challengeTarget > 0) {
    const psPace = track.sampleAtS((raceTime / Math.max(1, challengeTarget)) * track.length * TOTAL_LAPS).pos;
    miniCtx.strokeStyle = 'rgba(255, 209, 43, 0.85)'; miniCtx.lineWidth = 1.5;
    miniCtx.beginPath(); miniCtx.arc(mapX(psPace.x), mapY(psPace.z), 4, 0, Math.PI * 2); miniCtx.stroke();
  }
  const rs = track.sampleAtS(rivalState.s).pos;
  miniCtx.fillStyle = '#E6202C';
  miniCtx.beginPath(); miniCtx.arc(mapX(rs.x), mapY(rs.z), 4.5, 0, Math.PI * 2); miniCtx.fill();
  const ps = track.sampleAtS(playerState.s).pos;
  miniCtx.fillStyle = '#FFD12B';
  miniCtx.strokeStyle = '#0D111A'; miniCtx.lineWidth = 1.5;
  miniCtx.beginPath(); miniCtx.arc(mapX(ps.x), mapY(ps.z), 5.5, 0, Math.PI * 2); miniCtx.fill(); miniCtx.stroke();
}

function updateHUD() {
  const leading = playerState.totalDist >= rivalState.totalDist;
  posEl.textContent = leading ? '1st' : '2nd';
  posEl.style.color = leading ? '#FFD12B' : '#FF5A5F';
  lapEl.textContent = String(Math.min(TOTAL_LAPS, playerState.lap));
  timeEl.textContent = `${raceTime.toFixed(2)}s`;
  speedEl.textContent = String(Math.round(playerState.speed * SPEED_TO_KMH));
  battPctEl.textContent = `${Math.round(playerState.battery)}%`;
  battFillEl.style.width = `${playerState.battery}%`;
  riskFillEl.style.width = `${Math.min(100, Math.round(playerState.risk * 100))}%`;
  riskLabelEl.textContent = playerState.courseOutTimer > 0 ? '脱轨！' : (playerState.risk > 0.65 ? '危险！松手' : (playerState.scraping ? '擦轨蓄能！' : (playerState.slipstreaming ? '尾流加速！' : '安全')));
  riskLabelEl.style.color = playerState.risk > 0.65 || playerState.courseOutTimer > 0 ? '#FF4D4F' : (playerState.scraping || playerState.slipstreaming ? '#FFD12B' : '#24E4FF');

  if (playerState.aheadWarning && !playerState.tornadoTimer && phase === 'racing') {
    turnWarnEl.hidden = false;
    turnWarnEl.textContent = playerState.aheadWarning === 'left' ? '◀ 左急弯注意控速' : '▶ 右急弯注意控速';
  } else {
    turnWarnEl.hidden = true;
  }

  if (playerState.combo >= 1) {
    comboPillEl.hidden = false;
    comboPillEl.textContent = `SPARK ×${playerState.combo}`;
  } else {
    comboPillEl.hidden = true;
  }

  const energy = Math.round(playerState.energy);
  energyPctEl.textContent = energy >= 100 ? 'READY!' : `${energy}%`;
  energyFillEl.style.width = `${energy}%`;
  const ready = energy >= 100;
  tornadoMeterEl.classList.toggle('is-ready', ready);
  btnTornadoTouch.classList.toggle('is-ready', ready);
}

// Adaptive DPR tracking (lowers gently on sustained >28ms frames)
let frameMsSum = 0;
let frameMsCount = 0;
function tickAdaptiveDpr(rawMs) {
  if (window.__LOCK_DPR__ || !loadedReady || phase !== 'racing') return;
  frameMsSum += rawMs;
  frameMsCount++;
  if (frameMsCount < 30) return;
  const avg = frameMsSum / frameMsCount;
  frameMsSum = 0; frameMsCount = 0;
  let next = currentDpr;
  if (avg > 28 && currentDpr > 1.0) next = Math.max(1.0, currentDpr - 0.25);
  else if (avg < 14 && currentDpr < MAX_DPR) next = Math.min(MAX_DPR, currentDpr + 0.25);
  if (next !== currentDpr) {
    currentDpr = next;
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

let lastTime = performance.now();
let elapsed = 0;

function animate() {
  requestAnimationFrame(animate);
  if (document.hidden || !track) return;
  const now = performance.now();
  const rawMs = now - lastTime;
  const dt = Math.min(rawMs / 1000, 0.05);
  lastTime = now;
  elapsed += dt;
  tickAdaptiveDpr(rawMs);

  if (horizonEnv.visible && !REDUCED_MOTION) {
    horizonDust.rotation.y = elapsed * 0.008;
  }

  if (hitStop > 0) {
    hitStop = Math.max(0, hitStop - dt);
    renderer.render(scene, camera);
    return;
  }

  if (phase === 'title') {
    const a = elapsed * (REDUCED_MOTION ? 0.06 : 0.22);
    camera.position.set(Math.sin(a) * 18.5, 9.2 + Math.sin(a * 0.5) * 1.1, Math.cos(a) * 18.5 + 4);
    camera.lookAt(0, 1.2, 4);
    speedlines.draw(elapsed, 0, false);
    audio.updateMotor(0, false, false);
  } else if (phase === 'countdown') {
    countdownTimer -= dt;
    const cInt = Math.ceil(countdownTimer / COUNTDOWN_BEAT);
    if (cInt !== lastCountInt && cInt >= 0) {
      lastCountInt = cInt;
      if (cInt >= 1) {
        countdownEl.textContent = String(cInt);
        audio.playCountdown(false);
      } else {
        countdownEl.textContent = 'GO!';
        audio.playCountdown(true);
        if (input.throttle || touchGas) {
          playerState.speed = 18;
          playerState.energy = Math.min(100, playerState.energy + 22);
          triggerCallout('PERFECT START! +22%');
          audio.playBoost();
        }
        phase = 'racing';
        setTimeout(() => { countdownEl.hidden = true; }, 440);
      }
    }
    const s = track.sampleAtS(playerState.s);
    camDesiredPos.copy(s.pos).addScaledVector(s.tangent, -8.2).addScaledVector(s.normal, 3.2).addScaledVector(s.right, -1.6);
    camDesiredLook.copy(s.pos).addScaledVector(s.tangent, 4.5).addScaledVector(s.normal, 0.6);
    camera.position.lerp(camDesiredPos, Math.min(1, dt * 6));
    camera.lookAt(camDesiredLook);
    updateHUD();
    drawMinimap();
  } else if (phase === 'racing') {
    physicsAcc += dt;
    while (physicsAcc >= FIXED_DT) {
      physicsAcc -= FIXED_DT;
      raceTime += FIXED_DT;

      const pInput = {
        throttle: input.throttle || touchGas,
        brake: input.brake || touchBrake,
        tornado: input.tornado || touchTornado,
        laneDir: input.laneDir,
      };
      input.laneDir = 0;
      touchTornado = false;

      const pe = stepRacer(playerState, pInput, track, raceTime, FIXED_DT, rivalState);
      if (pe.tornadoStart) {
        triggerCutin('行けっ！マグナムトルネード！');
        audio.playTornado();
        screenShake = REDUCED_MOTION ? 0.1 : 0.52;
        if (!REDUCED_MOTION) hitStop = 0.055;
      }
      if (pe.boostHit) { audio.playBoost(); triggerCallout('BOOST +10%!'); }
      if (pe.jumpLaunch) triggerCallout('AIRBORNE!');
      if (pe.slipstreamEnter) triggerCallout('SLIPSTREAM!');
      if (pe.comboUp >= 2) triggerCallout(`SPARK COMBO ×${pe.comboUp}!`);
      if (pe.courseOut) {
        triggerCutin('ガシャーン！脱轨飞车！');
        audio.playCrash();
        screenShake = REDUCED_MOTION ? 0.15 : 0.72;
      }
      if (pe.lapComplete && !pe.finished) {
        audio.playLap();
        triggerCallout(playerState.lap === TOTAL_LAPS ? 'FINAL LAP!!' : `LAP ${playerState.lap}`);
      }

      // Record 10Hz real ghost trajectory sample
      recordAcc += FIXED_DT;
      if (recordAcc >= GHOST_SAMPLE_DT) {
        recordAcc -= GHOST_SAMPLE_DT;
        activeRecording.push([playerState.totalDist, playerState.lane, playerState.airHeight, playerState.tornadoTimer > 0 ? 1 : 0]);
      }

      if (pe.finished) {
        activeRecording.push([playerState.totalDist, playerState.lane, playerState.airHeight, playerState.tornadoTimer > 0 ? 1 : 0]);
        finishRace();
        break;
      }

      stepRacer(rivalState, computeAIInput(rivalState, playerState, track), track, raceTime, FIXED_DT, playerState);
    }

    syncCarTransform(playerGroup, playerState, playerShadow);
    syncCarTransform(rivalGroup, rivalState, rivalShadow);

    // Real recorded PB / URL ghost car replay (<1% lap error!)
    if (ghostGroup.visible && activeGhost) {
      const gs = sampleGhostAt(activeGhost, raceTime);
      syncCarTransform(ghostGroup, { s: gs.totalDist, lane: gs.lane, airHeight: gs.airHeight, airVy: 0, courseOutTimer: 0, scraping: false }, ghostShadow);
    }

    const speedNorm = Math.min(1, playerState.speed / 48);
    wheelAngleP += dt * (playerState.speed * 1.45);
    wheelAngleR += dt * (rivalState.speed * 1.45);
    playerWheels?.update(wheelAngleP, speedNorm);
    rivalWheels?.update(wheelAngleR, Math.min(1, rivalState.speed / 48));

    const inTornado = playerState.tornadoTimer > 0;
    playerVortex.update(elapsed, inTornado ? (playerState.tornadoTimer / TORNADO_DURATION) : 0.0);
    playerSparks.update(dt, playerState.scraping || inTornado, playerState.scrapeSide || 1);
    rivalSparks.update(dt, rivalState.scraping, rivalState.scrapeSide || 1);

    const s = track.sampleAtS(playerState.s);
    const camBack = inTornado ? 9.8 : (7.8 + speedNorm * 1.4);
    const camUp = inTornado ? 2.45 : (2.9 + speedNorm * 0.25);
    camDesiredPos.copy(s.pos)
      .addScaledVector(s.right, playerState.lane * LANE_OFFSET * 0.65)
      .addScaledVector(s.tangent, -camBack)
      .addScaledVector(s.normal, camUp + playerState.airHeight * 0.55);
    camDesiredLook.copy(s.pos)
      .addScaledVector(s.right, playerState.lane * LANE_OFFSET * 0.4)
      .addScaledVector(s.tangent, 6.2)
      .addScaledVector(s.normal, 0.75 + playerState.airHeight * 0.35);

    camera.position.lerp(camDesiredPos, Math.min(1, dt * 7.5));
    if (screenShake > 0) {
      screenShake = Math.max(0, screenShake - dt * 2.2);
      camera.position.x += (Math.random() - 0.5) * screenShake * 0.5;
      camera.position.y += (Math.random() - 0.5) * screenShake * 0.4;
    }
    camera.lookAt(camDesiredLook);
    const targetFov = inTornado ? 72 : (56 + speedNorm * 10);
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 5.0);
    camera.updateProjectionMatrix();

    speedlines.draw(elapsed, inTornado ? 0.88 : (playerState.slipstreaming ? 0.50 : Math.max(0, (speedNorm - 0.54) * 0.82)), inTornado);
    audio.updateMotor(speedNorm, inTornado, true);
    updateHUD();
    drawMinimap();
  } else if (phase === 'finished') {
    // Freeze physics & AI cleanly behind the podium (gentle camera orbit only!)
    const s = track.sampleAtS(playerState.s);
    const a = elapsed * 0.18;
    camera.position.set(
      s.pos.x + Math.cos(a) * 9.5,
      s.pos.y + 3.4,
      s.pos.z + Math.sin(a) * 9.5
    );
    camera.lookAt(s.pos.x, s.pos.y + 0.6, s.pos.z);
    playerVortex.update(elapsed, 0);
    playerSparks.update(dt, false, 1);
    rivalSparks.update(dt, false, 1);
    speedlines.draw(elapsed, 0, false);
    audio.updateMotor(0, false, false);
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  speedlines.resize();
});

window.__GAME__ = {
  isLoaded: () => loadedReady,
  switchTrack,
  encodeGhostForURL,
  decodeGhostFromURL,
  startNow: () => {
    startCountdown();
    countdownTimer = 0.01;
    lastCountInt = 1;
    phase = 'racing';
    countdownEl.hidden = true;
  },
  setInput: (obj) => Object.assign(input, obj),
  setState: (patch) => Object.assign(playerState, patch),
  forceFinish: () => {
    playerState.finished = true;
    playerState.finishTime = 29.85;
    playerState.bestLap = 9.48;
    playerState.maxSpeedReached = 50.2;
    playerState.maxCombo = 5;
    playerState.tornadosUsed = 2;
    finishRace();
  },
  getPerfInfo: () => ({
    dpr: currentDpr,
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
  }),
  getState: () => ({ phase, track: selectedTrackId, setup: selectedSetupId, speed: playerState.speed, combo: playerState.combo }),
};

animate();
