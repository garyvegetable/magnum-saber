import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createTrackData, buildTrackMesh, TRACK_DEFS, LANE_OFFSET } from './track.js';
import { buildLivingWorlds } from './world.js';
import {
  TOTAL_LAPS,
  FIXED_DT,
  SPEED_TO_KMH,
  TUNING_SETUPS,
  resolveSetupStats,
  createRacerState,
  stepRacer,
  computeAIInput,
  getFinishRank,
} from './physics.js';
import {
  applySonicRivalTint,
  createContactShadowMesh,
  createCarAestheticKit,
  createWheelSpinGroup,
  createTornadoVortex,
  createSparkEmitter,
  create3DSpeedStreaks,
  createTireTrailSystem,
  createLandingShockwave,
  createSpeedlines,
  createRaceAudio,
} from './fx.js';

// ============================================================================
// Constants, URL Challenge Params, Local Leaderboards & Real Ghost Replay
// ============================================================================

const GAME_GLB = './assets/magnum_saber_game.glb';
const GLB_CACHE_NAME = 'magnum-saber-game-glb-v1';
const LB_PREFIX = 'magnum_saber_lb_v3_';
const GHOST_PREFIX = 'magnum_saber_ghost_v3_';
const GHOST_SAMPLE_DT = 0.1;
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isTouchDevice = window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 780;
const TORNADO_DURATION = 3.2;

const urlParams = new URLSearchParams(window.location.search);
const initTrackParam = TRACK_DEFS[urlParams.get('track')] ? urlParams.get('track') : 'jcjc';
const challengeTarget = Number(urlParams.get('target') || 0);
const challengeGhostParam = urlParams.get('g') || '';

let selectedTrackId = initTrackParam;
let selectedSetupId = 'atomic';
let selectedParts = { ...TUNING_SETUPS.atomic.parts };
let activeGhost = null;
let activeRecording = [];
let recordAcc = 0;
let lastRunGhost = null;

// 10s highlight replay circular buffer (final 600 fixed ticks)
const REPLAY_MAX = 600;
let replayBuf = [];
let replayIdx = 0;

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
function encodeGhostForURL(rec, finishTime) {
  const step = 2;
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
    const flag = s[3] ? 128 : 0;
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
      samples.push([d, ((b2 & 127) / 63.5) - 1, 0, (b2 & 128) !== 0 ? 1 : 0]);
    }
    return { dt: 0.2, totalTime, source: 'url', samples };
  } catch { return null; }
}
const urlGhost = decodeGhostFromURL(challengeGhostParam);

function getLeaderboard(trackId) {
  try { return JSON.parse(localStorage.getItem(LB_PREFIX + trackId) || '[]'); } catch { return []; }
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
    if (parsed && Array.isArray(parsed.samples) && parsed.samples.length > 2) return { ...parsed, source: 'pb' };
  } catch {}
  return null;
}
function maybeSavePBGhost(trackId, finishTime, samples) {
  if (!samples || samples.length < 5) return;
  const existing = loadPBGhost(trackId);
  if (!existing || finishTime < existing.totalTime) {
    try {
      const rounded = samples.map(([d, l, h, t]) => [
        Math.round(d * 100) / 100, Math.round(l * 100) / 100, Math.round(h * 100) / 100, t ? 1 : 0,
      ]);
      localStorage.setItem(GHOST_PREFIX + trackId, JSON.stringify({
        dt: GHOST_SAMPLE_DT, totalTime: Math.round(finishTime * 100) / 100, samples: rounded,
      }));
    } catch {}
  }
}
function sampleGhostAt(ghost, t) {
  const { samples, dt } = ghost;
  const f = Math.max(0, Math.min(samples.length - 1, t / dt));
  const i0 = Math.floor(f), i1 = Math.min(samples.length - 1, i0 + 1), a = f - i0;
  const A = samples[i0], B = samples[i1];
  return {
    totalDist: A[0] + (B[0] - A[0]) * a,
    lane: A[1] + (B[1] - A[1]) * a,
    airHeight: A[2] + (B[2] - A[2]) * a,
    tornado: A[3] > 0 || B[3] > 0,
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
const replayBadgeEl = document.getElementById('replay-badge');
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
const btnCam = document.getElementById('btn-cam');
const btnTier = document.getElementById('btn-tier');
const btnAudio = document.getElementById('btn-audio');
const btnMusic = document.getElementById('btn-music');
const btnTornadoTouch = document.getElementById('btn-tornado');
const btnGarageToggle = document.getElementById('btn-garage-toggle');
const garagePanel = document.getElementById('garage-panel');

// ============================================================================
// Renderer: AgX Tone Mapping + Half-Res Selective Bloom + Low/Med/Ultra Tiers
// ============================================================================

const TIERS = ['low', 'med', 'ultra'];
const TIER_LABELS = { low: '画质: 低', med: '画质: 中', ultra: '画质: 高' };
let qualityTier = (isTouchDevice || REDUCED_MOTION) ? 'med' : 'ultra';

const TIER_MAX_DPR = { low: 1.15, med: 1.5, ultra: 1.75 };
let currentDpr = Math.min(window.devicePixelRatio || 1, TIER_MAX_DPR[qualityTier]);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(currentDpr);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping || THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050d1e);
scene.fog = new THREE.Fog(0x050d1e, 50, 225);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.2, 420);

const hemi = new THREE.HemisphereLight(0xbcdbff, 0x284578, 1.15);
scene.add(hemi);
const keyLight = new THREE.DirectionalLight(0xfff6e5, 2.5);
keyLight.position.set(38, 60, 32);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x3ad9ff, 1.65);
rimLight.position.set(-40, 24, -45);
scene.add(rimLight);

// Half-res selective Bloom pipeline (only active on Ultra tier!)
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.max(1, Math.floor(window.innerWidth * 0.5)), Math.max(1, Math.floor(window.innerHeight * 0.5))),
  0.10, 0.26, 1.52
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

function applyQualityTier(tier) {
  qualityTier = TIERS.includes(tier) ? tier : 'ultra';
  btnTier.textContent = TIER_LABELS[qualityTier];
  currentDpr = Math.min(window.devicePixelRatio || 1, TIER_MAX_DPR[qualityTier]);
  renderer.setPixelRatio(currentDpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.resolution.set(Math.max(1, Math.floor(window.innerWidth * 0.5)), Math.max(1, Math.floor(window.innerHeight * 0.5)));
}
btnTier.textContent = TIER_LABELS[qualityTier];
btnTier.addEventListener('click', () => {
  const next = TIERS[(TIERS.indexOf(qualityTier) + 1) % TIERS.length];
  applyQualityTier(next);
  showToast(`已切换为${TIER_LABELS[next].replace('画质: ', '')}画质`);
});

// Living Sunset & Night Stadium Worlds + Baked PMREM env maps!
const worlds = buildLivingWorlds(scene);
worlds.initEnvMaps(renderer);

// Camera Modes (C key cycles)
const CAM_MODES = ['chase', 'bumper', 'side'];
const CAM_LABELS = { chase: '视角: 追尾', bumper: '视角: 贴地', side: '视角: 侧影' };
let camMode = 'chase';
function cycleCamera() {
  camMode = CAM_MODES[(CAM_MODES.indexOf(camMode) + 1) % CAM_MODES.length];
  btnCam.textContent = CAM_LABELS[camMode];
  showToast(CAM_LABELS[camMode]);
}
btnCam.addEventListener('click', cycleCamera);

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
        ms.forEach((m) => {
          m?.map?.dispose?.(); m?.roughnessMap?.dispose?.(); m?.bumpMap?.dispose?.(); m?.dispose?.();
        });
      }
    });
  }
  track = createTrackData(selectedTrackId);
  trackMesh = buildTrackMesh(track);
  scene.add(trackMesh);
  worlds.applyTheme(track.theme, scene, hemi, keyLight, rimLight);
  tireTrails.clear();
  activeGhost = (urlGhost && selectedTrackId === initTrackParam) ? urlGhost : loadPBGhost(selectedTrackId);
  playerState = createRacerState(-1, 0, selectedParts);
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
// Car Rigs + Diegetic Kits + Contact Shadows + 3D World FX
// ============================================================================

const playerGroup = new THREE.Group();
const rivalGroup = new THREE.Group();
const ghostGroup = new THREE.Group();
const playerShadow = createContactShadowMesh(2.05, 3.6, 0.58);
const rivalShadow = createContactShadowMesh(2.05, 3.6, 0.52);
const ghostShadow = createContactShadowMesh(1.9, 3.35, 0.25);
ghostGroup.visible = false;
ghostShadow.visible = false;
scene.add(playerGroup, rivalGroup, ghostGroup, playerShadow, rivalShadow, ghostShadow);

const playerKit = createCarAestheticKit(false);
const rivalKit = createCarAestheticKit(true);
playerGroup.add(playerKit.group);
rivalGroup.add(rivalKit.group);

let playerWheels = null;
let rivalWheels = null;
let playerCarModel = null;
const playerVortex = createTornadoVortex();
playerGroup.add(playerVortex.group);
const playerSparks = createSparkEmitter(76);
playerGroup.add(playerSparks.points);
const rivalSparks = createSparkEmitter(40);
rivalGroup.add(rivalSparks.points);

const speedStreaks = create3DSpeedStreaks(90);
scene.add(speedStreaks.mesh);
const tireTrails = createTireTrailSystem(180);
scene.add(tireTrails.mesh);
const shockwave = createLandingShockwave();
scene.add(shockwave.mesh);

const speedlines = createSpeedlines(speedCanvas, REDUCED_MOTION);
const audio = createRaceAudio();

let loadedReady = false;
const CAR_SCALE_LEN = 3.2;

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

async function fetchGLBWithCache(url, onProgress) {
  let cache = null;
  try {
    if ('caches' in window && window.isSecureContext) {
      cache = await caches.open(GLB_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) { onProgress(1, 1, true); return await cached.arrayBuffer(); }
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
  const chunks = []; let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); loaded += value.byteLength;
    onProgress(loaded, total || loaded, false);
  }
  const merged = new Uint8Array(loaded); let off = 0;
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
      c.material.normalScale?.set(0.28, 0.28);
      c.material.envMapIntensity = 0.85;
      c.material.metalness = Math.min(c.material.metalness ?? 0.3, 0.48);
      c.material.roughness = Math.max(0.32, (c.material.roughness ?? 0.55) * 0.78);
    }
  });
  playerCarModel = baseScene;
  playerGroup.add(baseScene);
  playerWheels = createWheelSpinGroup(scale, center.x, scaledBox.min.y, center.z, false);
  playerGroup.add(playerWheels.group);

  const rivalClone = baseScene.clone(true);
  rivalClone.traverse((c) => { if (c.isMesh && c.material) c.material = applySonicRivalTint(c.material); });
  rivalGroup.add(rivalClone);
  rivalWheels = createWheelSpinGroup(scale, center.x, scaledBox.min.y, center.z, true);
  rivalGroup.add(rivalWheels.group);

  const ghostClone = baseScene.clone(true);
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xffd12b, transparent: true, opacity: 0.32, depthWrite: false });
  ghostClone.traverse((c) => { if (c.isMesh) c.material = ghostMat; });
  ghostGroup.add(ghostClone);

  switchTrack(selectedTrackId);
  loadedReady = true;
  loaderFill.style.width = '100%';
  setTimeout(() => loaderEl.classList.add('is-done'), 160);
}

fetchGLBWithCache(GAME_GLB, (loaded, total, fromCache) => {
  if (fromCache) {
    loaderFill.style.width = '92%'; loaderText.textContent = '命中本地缓存，秒开赛车...';
  } else {
    loaderFill.style.width = `${Math.min(92, Math.round((loaded / Math.max(1, total)) * 85) + 8)}%`;
    loaderText.textContent = `加载游戏模型 ${(loaded / 1024 / 1024).toFixed(1)} / ${(Math.max(loaded, total) / 1024 / 1024).toFixed(1)} MB`;
  }
})
  .then((ab) => gltfLoader.parse(ab, './assets/', mountGameGLTF, (err) => { console.error(err); loaderText.textContent = '模型解析失败，请刷新重试。'; }))
  .catch((err) => { console.error(err); loaderText.textContent = '模型加载失败，请刷新重试。'; });

// ============================================================================
// Controls, Garage Parts & UI Bindings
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

let playerState = createRacerState(-1, 0, selectedParts);
let rivalState = createRacerState(1, 0, 'atomic');

const input = { throttle: false, brake: false, tornado: false, laneDir: 0 };
let touchGas = false, touchBrake = false, touchTornado = false;

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') input.throttle = true;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') input.brake = true;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') input.laneDir = -1;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') input.laneDir = 1;
  if (e.code === 'Space') { e.preventDefault(); input.tornado = true; }
  if (e.code === 'KeyC' && phase === 'racing') cycleCamera();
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

function showToast(msg) {
  toastEl.textContent = msg; toastEl.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { toastEl.hidden = true; }, 2200);
}
function triggerCallout(text) {
  calloutPopEl.textContent = text; calloutPopEl.hidden = false;
  calloutPopEl.classList.remove('is-pop'); void calloutPopEl.offsetWidth;
  calloutPopEl.classList.add('is-pop');
}
function triggerCutin(text) {
  if (REDUCED_MOTION) { triggerCallout(text); return; }
  cutinText.textContent = text;
  cutinEl.classList.remove('is-playing'); void cutinEl.offsetWidth; cutinEl.classList.add('is-playing');
  impactFlash.classList.remove('is-go'); void impactFlash.offsetWidth; impactFlash.classList.add('is-go');
}
function updateBestBanner() {
  const lb = getLeaderboard(selectedTrackId);
  const parts = [];
  if (lb.length > 0) parts.push(`赛道纪录：${lb[0].time.toFixed(2)}s (${lb[0].rank})`);
  if (activeGhost?.source === 'url') parts.push(`好友影子回放：${activeGhost.totalTime.toFixed(2)}s`);
  else if (activeGhost?.source === 'pb') parts.push('PB 影子已就绪');
  else if (challengeTarget > 0) parts.push(`挑战目标时间：${challengeTarget.toFixed(2)}s`);
  document.getElementById('best-banner').textContent = parts.join('  ·  ');
}

function syncGarageButtons() {
  document.querySelectorAll('.part-opts').forEach((grp) => {
    const pKey = grp.dataset.part;
    grp.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.val === selectedParts[pKey]);
    });
  });
}

document.querySelectorAll('[data-track]').forEach((btn) => {
  btn.addEventListener('click', () => switchTrack(btn.dataset.track));
});
document.querySelectorAll('[data-setup]').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedSetupId = btn.dataset.setup;
    selectedParts = { ...TUNING_SETUPS[selectedSetupId].parts };
    document.querySelectorAll('[data-setup]').forEach((b) => b.classList.toggle('is-active', b.dataset.setup === selectedSetupId));
    syncGarageButtons();
  });
});
btnGarageToggle.addEventListener('click', () => {
  const open = garagePanel.hidden;
  garagePanel.hidden = !open;
  btnGarageToggle.setAttribute('aria-expanded', String(open));
  btnGarageToggle.textContent = open ? '收起改装件 ▴' : '展开四驱改装件 ▾';
});
document.querySelectorAll('.part-opts button').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.parentElement.dataset.part;
    selectedParts[key] = btn.dataset.val;
    selectedSetupId = 'custom';
    document.querySelectorAll('[data-setup]').forEach((b) => b.classList.remove('is-active'));
    syncGarageButtons();
  });
});

function backToMenu() {
  phase = 'title';
  titleOverlay.hidden = false; finishOverlay.hidden = true; raceHud.hidden = true;
  touchPad.hidden = true; countdownEl.hidden = true; replayBadgeEl.hidden = true;
  btnRestartTop.hidden = true; btnMenuTop.hidden = true; btnCam.hidden = true;
  ghostGroup.visible = false; ghostShadow.visible = false;
  updateBestBanner();
}

const COUNTDOWN_BEAT = 0.7;
function startCountdown() {
  playerState = createRacerState(-1, 0, selectedParts);
  rivalState = createRacerState(1, 0, 'atomic');
  activeGhost = (urlGhost && selectedTrackId === initTrackParam) ? urlGhost : loadPBGhost(selectedTrackId);
  activeRecording = [[0, -1, 0, 0]];
  replayBuf = [];
  replayIdx = 0;
  recordAcc = 0; raceTime = 0; physicsAcc = 0; hitStop = 0;
  countdownTimer = COUNTDOWN_BEAT * 3; lastCountInt = 4;
  tireTrails.clear();
  phase = 'countdown';
  titleOverlay.hidden = true; finishOverlay.hidden = true; raceHud.hidden = false;
  replayBadgeEl.hidden = true;
  btnRestartTop.hidden = false; btnMenuTop.hidden = false; btnCam.hidden = false;
  ghostGroup.visible = Boolean(activeGhost); ghostShadow.visible = Boolean(activeGhost);
  if (isTouchDevice) touchPad.hidden = false;
  countdownEl.hidden = false; turnWarnEl.hidden = true; comboPillEl.hidden = true; calloutPopEl.hidden = true;
  syncCarTransform(playerGroup, playerState, playerShadow);
  syncCarTransform(rivalGroup, rivalState, rivalShadow);
  if (activeGhost) {
    const gs = sampleGhostAt(activeGhost, 0);
    syncCarTransform(ghostGroup, { s: gs.totalDist, lane: gs.lane, airHeight: gs.airHeight, airVy: 0, courseOutTimer: 0, scraping: false }, ghostShadow);
  }
}

function finishRace() {
  phase = 'finished';
  touchPad.hidden = true; turnWarnEl.hidden = true;
  calloutPopEl.hidden = true; calloutPopEl.classList.remove('is-pop'); comboPillEl.hidden = true;
  replayBadgeEl.hidden = replayBuf.length < 30;
  replayIdx = 0;
  lastRunGhost = { samples: activeRecording.slice(), time: playerState.finishTime };
  maybeSavePBGhost(track.id, playerState.finishTime, activeRecording);

  const won = playerState.totalDist >= rivalState.totalDist;
  const rank = getFinishRank(playerState.finishTime, won, playerState.courseOuts, playerState.maxCombo, track.id);
  const setupName = selectedSetupId === 'custom'
    ? `改装(${selectedParts.motor}/${selectedParts.gear})`
    : (TUNING_SETUPS[selectedSetupId]?.name || '原子均衡');
  const beatGhost = activeGhost && playerState.finishTime < activeGhost.totalTime;

  document.getElementById('finish-rank').textContent = rank;
  document.getElementById('finish-title').textContent =
    beatGhost ? (activeGhost.source === 'url' ? '破纪录！超越好友影子！' : '刷新个人 PB 影子！') : (won ? '冠军！冲线！' : '惜败 · 再战！');
  document.getElementById('fin-track-name').textContent = `${track.name} · ${setupName}`;
  document.getElementById('fin-time').textContent = `${playerState.finishTime.toFixed(2)}s`;
  document.getElementById('fin-lap').textContent = Number.isFinite(playerState.bestLap) ? `${playerState.bestLap.toFixed(2)}s` : '--';
  document.getElementById('fin-combo').textContent = `${Math.round(playerState.maxSpeedReached * SPEED_TO_KMH)} km/h / ×${playerState.maxCombo}`;
  document.getElementById('fin-outs').textContent = `${playerState.courseOuts} / ${playerState.perfectLandings}`;

  const entryId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const top5 = recordLeaderboard(track.id, { id: entryId, time: playerState.finishTime, rank, setup: setupName, ts: Date.now() });
  document.getElementById('lb-list').innerHTML = top5.map((row, idx) =>
    `<li class="${row.id === entryId ? 'is-new' : ''}"><span>#${idx + 1} · ${row.rank}级 · ${row.setup}</span><span>${row.time.toFixed(2)}s</span></li>`
  ).join('');

  audio.playFinish();
  finishOverlay.hidden = false;
  updateBestBanner();
}

function renderFrame() {
  if (qualityTier === 'ultra') composer.render();
  else renderer.render(scene, camera);
}

async function exportResultPoster() {
  try { await document.fonts.ready; } catch {}
  renderFrame();
  const W = 1200, H = 630;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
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
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#FFD12B'; ctx.lineWidth = 8; ctx.strokeRect(16, 16, W - 32, H - 32);

  const rank = document.getElementById('finish-rank').textContent;
  ctx.save(); ctx.translate(68, 92); ctx.transform(1, 0, -0.15, 1, 0, 0);
  ctx.fillStyle = '#FFD12B'; ctx.font = '900 28px "Noto Sans SC", sans-serif';
  ctx.fillText(`#01 冲锋战神 · ${track.name}`, 0, 0);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '900 120px "Dela Gothic One", sans-serif';
  ctx.lineWidth = 10; ctx.strokeStyle = '#E6202C';
  ctx.strokeText(rank, 0, 128); ctx.fillText(rank, 0, 128);
  ctx.fillStyle = '#24E4FF'; ctx.font = '900 54px "Dela Gothic One", sans-serif';
  ctx.fillText(`${playerState.finishTime.toFixed(2)}s`, 150, 114);
  ctx.fillStyle = '#FFFFFF'; ctx.font = '900 26px "Noto Sans SC", sans-serif';
  ctx.fillText(`极速 ${Math.round(playerState.maxSpeedReached * SPEED_TO_KMH)} km/h  ·  火星连击 ×${playerState.maxCombo}  ·  完美落地 ${playerState.perfectLandings}`, 0, 198);
  ctx.fillStyle = '#FFD12B'; ctx.font = '900 32px "Noto Sans SC", sans-serif';
  ctx.fillText(`敢来破我的 ${playerState.finishTime.toFixed(2)}s 纪录吗？`, 0, 272);
  ctx.fillStyle = 'rgba(255,255,255,0.72)'; ctx.font = '700 20px "Noto Sans SC", sans-serif';
  ctx.fillText(`${window.location.host}${window.location.pathname}`, 0, 326);
  ctx.restore();

  c.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url;
    a.download = `magnum-race-${track.id}-${playerState.finishTime.toFixed(2)}s.png`;
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('已导出 1200×630 战绩海报 PNG！');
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
btnMusic.addEventListener('click', () => {
  const next = !audio.isMusicEnabled();
  if (next && !audio.isEnabled()) {
    audio.setEnabled(true); btnAudio.classList.add('is-active'); btnAudio.setAttribute('aria-pressed', 'true');
  }
  audio.setMusicEnabled(next);
  btnMusic.classList.toggle('is-active', next);
  btnMusic.setAttribute('aria-pressed', String(next));
});
document.getElementById('btn-share').addEventListener('click', async () => {
  const gParam = (lastRunGhost && lastRunGhost.samples.length > 4)
    ? `&g=${encodeGhostForURL(lastRunGhost.samples, lastRunGhost.time)}` : '';
  const url = `${window.location.origin}${window.location.pathname}?track=${track.id}&target=${playerState.finishTime.toFixed(2)}${gParam}`;
  try { await navigator.clipboard.writeText(url); showToast(gParam ? '已复制带真实影子轨迹的挑战链接！' : '已复制挑战链接！'); }
  catch { showToast(url); }
});

// ============================================================================
// Transform Sync (Bishop Frame + Squash/Stretch + Grounded Shadows)
// ============================================================================

const basisMat = new THREE.Matrix4();
const tmpPos = new THREE.Vector3();
const camDesiredPos = new THREE.Vector3();
const camDesiredLook = new THREE.Vector3();

function syncCarTransform(group, racer, shadowMesh = null, isPlayer = false) {
  const s = track.sampleAtS(racer.s);
  tmpPos.copy(s.pos)
    .addScaledVector(s.right, racer.lane * LANE_OFFSET)
    .addScaledVector(s.normal, 0.03 + racer.airHeight);
  group.position.copy(tmpPos);
  basisMat.makeBasis(s.right, s.normal, s.tangent);
  group.quaternion.setFromRotationMatrix(basisMat);

  if (isPlayer && playerCarModel) {
    const sq = racer.landingSquash || 0;
    const baseS = playerCarModel.userData.baseScale || playerCarModel.scale.y;
    playerCarModel.userData.baseScale = baseS;
    playerCarModel.scale.set(baseS * (1 + sq * 0.09), baseS * (1 - sq * 0.14), baseS * (1 + sq * 0.05));
  }

  if (shadowMesh) {
    shadowMesh.position.copy(s.pos)
      .addScaledVector(s.right, racer.lane * LANE_OFFSET)
      .addScaledVector(s.normal, 0.025);
    shadowMesh.quaternion.setFromRotationMatrix(basisMat);
    const lift = Math.max(0, racer.airHeight || 0);
    const sc = Math.max(0.55, 1.0 - lift * 0.08);
    shadowMesh.scale.set(sc, 1, sc);
    shadowMesh.material.opacity = (shadowMesh === ghostShadow ? 0.25 : 0.58) * Math.max(0.18, 1.0 - lift * 0.16);
  }

  if (racer.courseOutTimer > 0) {
    group.rotateY(racer.courseOutSpin);
    group.rotateZ(Math.sin(racer.courseOutSpin * 0.7) * 0.45);
  } else if (racer.scraping) {
    group.rotateZ(racer.scrapeSide * 0.14 * (0.5 + racer.risk));
  }
  if (racer.airHeight > 0.05) {
    const pitch = racer.airTuckTimer > 0 ? 0.18 : (-0.08 - racer.airVy * 0.015);
    group.rotateX(pitch);
  }
}

function drawMinimap() {
  const W = minimapCanvas.width, H = minimapCanvas.height;
  miniCtx.clearRect(0, 0, W, H);
  const { minX, maxX, minZ, maxZ } = track.bounds;
  const pad = 18;
  const scale = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
  const mapX = (x) => (x - minX) * scale + pad + ((W - pad * 2) - (maxX - minX) * scale) * 0.5;
  const mapY = (z) => (z - minZ) * scale + pad + ((H - pad * 2) - (maxZ - minZ) * scale) * 0.5;

  miniCtx.strokeStyle = track.theme === 'horizon' ? 'rgba(255, 209, 43, 0.85)' : (track.isLoopCircuit ? 'rgba(170, 128, 255, 0.92)' : 'rgba(43, 132, 255, 0.85)');
  miniCtx.lineWidth = 4; miniCtx.beginPath();
  for (let i = 0; i < track.samples.length; i += 10) {
    const p = track.samples[i].pos;
    if (i === 0) miniCtx.moveTo(mapX(p.x), mapY(p.z));
    else miniCtx.lineTo(mapX(p.x), mapY(p.z));
  }
  miniCtx.closePath(); miniCtx.stroke();

  if (activeGhost && ghostGroup.visible) {
    const gs = track.sampleAtS(sampleGhostAt(activeGhost, raceTime).totalDist).pos;
    miniCtx.fillStyle = 'rgba(255, 209, 43, 0.65)';
    miniCtx.beginPath(); miniCtx.arc(mapX(gs.x), mapY(gs.z), 4, 0, Math.PI * 2); miniCtx.fill();
  }
  const rs = track.sampleAtS(rivalState.s).pos;
  miniCtx.fillStyle = '#E6202C';
  miniCtx.beginPath(); miniCtx.arc(mapX(rs.x), mapY(rs.z), 4.5, 0, Math.PI * 2); miniCtx.fill();
  const ps = track.sampleAtS(playerState.s).pos;
  miniCtx.fillStyle = '#FFD12B'; miniCtx.strokeStyle = '#0D111A'; miniCtx.lineWidth = 1.5;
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
  riskLabelEl.textContent = playerState.courseOutTimer > 0 ? '脱轨！'
    : (playerState.isInverted ? '倒悬冲刺！'
    : (playerState.airHeight > 0.25 ? '空中按S压车头！'
    : (playerState.risk > 0.65 ? '危险！松手'
    : (playerState.scraping ? '擦轨蓄能！'
    : (playerState.slipstreaming ? '尾流加速！' : '安全')))));
  riskLabelEl.style.color = playerState.risk > 0.65 || playerState.courseOutTimer > 0 ? '#FF4D4F'
    : (playerState.isInverted ? '#B58CFF'
    : (playerState.scraping || playerState.slipstreaming || playerState.airHeight > 0.25 ? '#FFD12B' : '#24E4FF'));

  if (playerState.aheadWarning && !playerState.tornadoTimer && !playerState.isInverted && phase === 'racing') {
    turnWarnEl.hidden = false;
    turnWarnEl.textContent = playerState.aheadWarning === 'left' ? '◀ 左急弯注意控速' : '▶ 右急弯注意控速';
  } else {
    turnWarnEl.hidden = true;
  }
  if (playerState.combo >= 1) {
    comboPillEl.hidden = false;
    comboPillEl.textContent = `SPARK ×${playerState.combo}`;
  } else comboPillEl.hidden = true;

  const energy = Math.round(playerState.energy);
  energyPctEl.textContent = energy >= 100 ? 'READY!' : `${energy}%`;
  energyFillEl.style.width = `${energy}%`;
  const ready = energy >= 100;
  tornadoMeterEl.classList.toggle('is-ready', ready);
  btnTornadoTouch.classList.toggle('is-ready', ready);
}

// ============================================================================
// Main Loop (Bishop-frame Up-aligned Camera + 3 Camera Modes + 10s Highlight Replay!)
// ============================================================================

let frameMsSum = 0, frameMsCount = 0;
function tickAdaptiveDpr(rawMs) {
  if (window.__LOCK_DPR__ || !loadedReady || phase !== 'racing') return;
  frameMsSum += rawMs; frameMsCount++;
  if (frameMsCount < 30) return;
  const avg = frameMsSum / frameMsCount; frameMsSum = 0; frameMsCount = 0;
  const maxD = TIER_MAX_DPR[qualityTier];
  let next = currentDpr;
  if (avg > 30 && currentDpr > 1.0) next = Math.max(1.0, currentDpr - 0.25);
  else if (avg < 14 && currentDpr < maxD) next = Math.min(maxD, currentDpr + 0.25);
  if (next !== currentDpr) {
    currentDpr = next;
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  }
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const desiredUp = new THREE.Vector3(0, 1, 0);
function applyRaceCamera(s, racer, dt, speedNorm, inTornado) {
  // On 360° vertical loop use full Bishop normal; on flat/banked tracks soften horizon roll!
  if (track.isLoopCircuit || s.normal.y < 0.3) {
    desiredUp.copy(s.normal);
  } else {
    desiredUp.lerpVectors(WORLD_UP, s.normal, 0.35).normalize();
  }
  camera.up.lerp(desiredUp, Math.min(1, dt * 6.5)).normalize();
  if (camMode === 'bumper') {
    camDesiredPos.copy(s.pos)
      .addScaledVector(s.right, racer.lane * LANE_OFFSET)
      .addScaledVector(s.tangent, 1.85)
      .addScaledVector(s.normal, 0.92 + racer.airHeight * 0.9);
    camDesiredLook.copy(s.pos)
      .addScaledVector(s.right, racer.lane * LANE_OFFSET * 0.85)
      .addScaledVector(s.tangent, 16.0)
      .addScaledVector(s.normal, 0.55 + racer.airHeight * 0.5);
  } else if (camMode === 'side') {
    camDesiredPos.copy(s.pos)
      .addScaledVector(s.right, -8.5 + racer.lane * LANE_OFFSET * 0.5)
      .addScaledVector(s.tangent, -1.6)
      .addScaledVector(s.normal, 2.2 + racer.airHeight * 0.5);
    camDesiredLook.copy(s.pos)
      .addScaledVector(s.right, racer.lane * LANE_OFFSET)
      .addScaledVector(s.tangent, 2.2)
      .addScaledVector(s.normal, 0.65 + racer.airHeight * 0.3);
  } else {
    const camBack = inTornado ? 10.2 : (8.0 + speedNorm * 1.4);
    const camUp = inTornado ? 2.55 : (3.0 + speedNorm * 0.28);
    camDesiredPos.copy(s.pos)
      .addScaledVector(s.right, racer.lane * LANE_OFFSET * 0.65)
      .addScaledVector(s.tangent, -camBack)
      .addScaledVector(s.normal, camUp + racer.airHeight * 0.55);
    camDesiredLook.copy(s.pos)
      .addScaledVector(s.right, racer.lane * LANE_OFFSET * 0.4)
      .addScaledVector(s.tangent, 6.8)
      .addScaledVector(s.normal, 0.78 + racer.airHeight * 0.35);
  }
  camera.position.lerp(camDesiredPos, Math.min(1, dt * (camMode === 'bumper' ? 18 : 8.5)));
  if (screenShake > 0) {
    screenShake = Math.max(0, screenShake - dt * 2.2);
    camera.position.addScaledVector(s.right, (Math.random() - 0.5) * screenShake * 0.45);
    camera.position.addScaledVector(s.normal, (Math.random() - 0.5) * screenShake * 0.35);
  }
  camera.lookAt(camDesiredLook);
  const targetFov = inTornado ? 74 : (camMode === 'bumper' ? 68 : (56 + speedNorm * 11));
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 5.0);
  camera.updateProjectionMatrix();
}

let lastTime = performance.now();
let elapsed = 0;

function animate() {
  requestAnimationFrame(animate);
  if (document.hidden || !track) return;
  const now = performance.now();
  const rawMs = now - lastTime;
  const dt = Math.min(rawMs / 1000, 0.05);
  lastTime = now; elapsed += dt;
  tickAdaptiveDpr(rawMs);

  const isHorizon = track.theme === 'horizon';
  worlds.update(elapsed, isHorizon, REDUCED_MOTION);
  shockwave.update(dt);

  if (hitStop > 0) { hitStop = Math.max(0, hitStop - dt); renderFrame(); return; }

  if (phase === 'title') {
    camera.up.set(0, 1, 0);
    const a = elapsed * (REDUCED_MOTION ? 0.05 : 0.18);
    if (track.isLoopCircuit) {
      camera.position.set(Math.sin(a) * 58 + 8, 22 + Math.sin(a * 0.5) * 4, Math.cos(a) * 58 + 34);
      camera.lookAt(6, 16, 36);
    } else {
      camera.position.set(Math.sin(a) * 24, 11 + Math.sin(a * 0.5) * 1.4, Math.cos(a) * 24 + 6);
      camera.lookAt(0, 1.4, 6);
    }
    speedStreaks.update(dt, 0, false, playerGroup, true);
    speedlines.draw(elapsed, 0, false);
    audio.updateContinuous({ active: false });
  } else if (phase === 'countdown') {
    countdownTimer -= dt;
    const cInt = Math.ceil(countdownTimer / COUNTDOWN_BEAT);
    if (cInt !== lastCountInt && cInt >= 0) {
      lastCountInt = cInt;
      if (cInt >= 1) {
        countdownEl.textContent = String(cInt); audio.playCountdown(false);
      } else {
        countdownEl.textContent = 'GO!'; audio.playCountdown(true);
        if (input.throttle || touchGas) {
          playerState.speed = 18; playerState.energy = Math.min(100, playerState.energy + 22);
          triggerCallout('PERFECT START! +22%'); audio.playBoost();
        }
        phase = 'racing'; setTimeout(() => { countdownEl.hidden = true; }, 440);
      }
    }
    const s = track.sampleAtS(playerState.s);
    camera.up.copy(s.normal);
    camDesiredPos.copy(s.pos).addScaledVector(s.tangent, -8.2).addScaledVector(s.normal, 3.2).addScaledVector(s.right, -1.6);
    camDesiredLook.copy(s.pos).addScaledVector(s.tangent, 4.5).addScaledVector(s.normal, 0.6);
    camera.position.lerp(camDesiredPos, Math.min(1, dt * 6));
    camera.lookAt(camDesiredLook);
    playerKit.update(elapsed, playerState.energy / 100, 0, !isHorizon, false, false);
    rivalKit.update(elapsed, rivalState.energy / 100, 0, !isHorizon, false, false);
    updateHUD(); drawMinimap();
  } else if (phase === 'racing') {
    physicsAcc += dt;
    while (physicsAcc >= FIXED_DT) {
      physicsAcc -= FIXED_DT;
      raceTime += FIXED_DT;
      const pInput = {
        throttle: input.throttle || touchGas, brake: input.brake || touchBrake,
        tornado: input.tornado || touchTornado, laneDir: input.laneDir,
      };
      input.laneDir = 0; touchTornado = false;

      const pe = stepRacer(playerState, pInput, track, raceTime, FIXED_DT, rivalState);
      if (pe.tornadoStart) {
        triggerCutin('行けっ！マグナムトルネード！'); audio.playTornado();
        screenShake = REDUCED_MOTION ? 0.1 : 0.55; if (!REDUCED_MOTION) hitStop = 0.055;
      }
      if (pe.boostHit) { audio.playBoost(); triggerCallout('BOOST +10%!'); }
      if (pe.jumpLaunch) triggerCallout('AIRBORNE! 按S压车头');
      if (pe.landing) {
        const ls = track.sampleAtS(playerState.s);
        shockwave.trigger(ls, playerState.lane * LANE_OFFSET, pe.perfectLanding);
        audio.playLanding(pe.perfectLanding);
        if (pe.perfectLanding) {
          triggerCallout('PERFECT LANDING! +18%');
          screenShake = REDUCED_MOTION ? 0.06 : 0.25;
        }
      }
      if (pe.slipstreamEnter) triggerCallout('SLIPSTREAM!');
      if (pe.comboUp >= 2) triggerCallout(`SPARK COMBO ×${pe.comboUp}!`);
      if (pe.courseOut) { triggerCutin('ガシャーン！脱轨飞车！'); audio.playCrash(); screenShake = REDUCED_MOTION ? 0.15 : 0.72; }
      if (pe.lapComplete && !pe.finished) { audio.playLap(); triggerCallout(playerState.lap === TOTAL_LAPS ? 'FINAL LAP!!' : `LAP ${playerState.lap}`); }

      recordAcc += FIXED_DT;
      if (recordAcc >= GHOST_SAMPLE_DT) {
        recordAcc -= GHOST_SAMPLE_DT;
        activeRecording.push([playerState.totalDist, playerState.lane, playerState.airHeight, playerState.tornadoTimer > 0 ? 1 : 0]);
      }

      // Buffer final 10s highlight replay frames
      replayBuf.push([
        playerState.s, playerState.lane, playerState.airHeight, playerState.tornadoTimer > 0 ? 1 : 0,
        rivalState.s, rivalState.lane, rivalState.airHeight,
      ]);
      if (replayBuf.length > REPLAY_MAX) replayBuf.shift();

      if (pe.finished) {
        activeRecording.push([playerState.totalDist, playerState.lane, playerState.airHeight, playerState.tornadoTimer > 0 ? 1 : 0]);
        finishRace(); break;
      }
      stepRacer(rivalState, computeAIInput(rivalState, playerState, track), track, raceTime, FIXED_DT, playerState);
    }

    syncCarTransform(playerGroup, playerState, playerShadow, true);
    syncCarTransform(rivalGroup, rivalState, rivalShadow, false);
    if (ghostGroup.visible && activeGhost) {
      const gs = sampleGhostAt(activeGhost, raceTime);
      syncCarTransform(ghostGroup, { s: gs.totalDist, lane: gs.lane, airHeight: gs.airHeight, airVy: 0, courseOutTimer: 0, scraping: false }, ghostShadow);
    }

    const speedNorm = Math.min(1, playerState.speed / 48);
    const inTornado = playerState.tornadoTimer > 0;
    wheelAngleP += dt * (playerState.speed * 1.45);
    wheelAngleR += dt * (rivalState.speed * 1.45);
    playerWheels?.update(wheelAngleP, speedNorm);
    rivalWheels?.update(wheelAngleR, Math.min(1, rivalState.speed / 48));

    playerKit.update(elapsed, playerState.energy / 100, playerState.onBoostPad ? 1 : Math.max(0, (speedNorm - 0.5) * 1.4), !isHorizon, inTornado, input.brake || touchBrake, camMode === 'bumper');
    rivalKit.update(elapsed, rivalState.energy / 100, Math.max(0, (rivalState.speed / 48 - 0.55) * 1.3), !isHorizon, rivalState.tornadoTimer > 0, false);

    playerVortex.update(elapsed, inTornado ? (playerState.tornadoTimer / TORNADO_DURATION) : 0.0);
    playerSparks.update(dt, playerState.scraping || inTornado, playerState.scrapeSide || 1, playerState.combo);
    rivalSparks.update(dt, rivalState.scraping, rivalState.scrapeSide || 1, rivalState.combo);

    const s = track.sampleAtS(playerState.s);
    tireTrails.emit(dt, s, playerState.lane * LANE_OFFSET, -1.0, (playerState.scraping || inTornado || playerState.landingSquash > 0.25) && playerState.airHeight <= 0.1, inTornado);
    speedStreaks.update(dt, speedNorm, inTornado, playerGroup, qualityTier === 'low' || REDUCED_MOTION);

    applyRaceCamera(s, playerState, dt, speedNorm, inTornado);
    speedlines.draw(elapsed, inTornado ? 0.85 : (playerState.slipstreaming ? 0.45 : Math.max(0, (speedNorm - 0.56) * 0.72)), inTornado);

    const stats = resolveSetupStats(playerState.parts);
    audio.updateContinuous({
      active: true, speedNorm, inTornado,
      motorPitch: stats.motorPitch, gearWhine: stats.gearWhine,
      scraping: playerState.scraping, latLoadNorm: playerState.lateralLoadNorm,
      airborne: playerState.airHeight > 0.15,
      rivalRelDist: rivalState.totalDist - playerState.totalDist,
      raceTime, lap: playerState.lap,
    });
    updateHUD(); drawMinimap();
  } else if (phase === 'finished') {
    // 10s Auto Highlight Replay looping behind the podium card!
    if (replayBuf.length >= 30) {
      replayIdx = (replayIdx + 1) % replayBuf.length;
      const f = replayBuf[replayIdx];
      syncCarTransform(playerGroup, { s: f[0], lane: f[1], airHeight: f[2], airVy: 0, courseOutTimer: 0, scraping: false, landingSquash: 0 }, playerShadow, true);
      syncCarTransform(rivalGroup, { s: f[4], lane: f[5], airHeight: f[6], airVy: 0, courseOutTimer: 0, scraping: false }, rivalShadow, false);
      const s = track.sampleAtS(f[0]);
      camera.up.lerp(s.normal, Math.min(1, dt * 4)).normalize();
      const a = elapsed * 0.26;
      camera.position.copy(s.pos).addScaledVector(s.right, Math.sin(a) * 11.5).addScaledVector(s.tangent, Math.cos(a) * 9.5).addScaledVector(s.normal, 3.6);
      camera.lookAt(playerGroup.position);
      playerVortex.update(elapsed, f[3] ? 0.75 : 0);
    } else {
      const s = track.sampleAtS(playerState.s);
      camera.up.copy(s.normal);
      const a = elapsed * 0.18;
      camera.position.copy(s.pos).addScaledVector(s.right, Math.cos(a) * 9.5).addScaledVector(s.tangent, Math.sin(a) * 9.5).addScaledVector(s.normal, 3.4);
      camera.lookAt(s.pos);
    }
    speedStreaks.update(dt, 0, false, playerGroup, true);
    playerSparks.update(dt, false, 1, 0);
    rivalSparks.update(dt, false, 1, 0);
    speedlines.draw(elapsed, 0, false);
    audio.updateContinuous({ active: false });
  }

  renderFrame();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.resolution.set(Math.max(1, Math.floor(window.innerWidth * 0.5)), Math.max(1, Math.floor(window.innerHeight * 0.5)));
  speedlines.resize();
});

window.__GAME__ = {
  isLoaded: () => loadedReady,
  switchTrack,
  setQualityTier: applyQualityTier,
  setCamMode: (m) => { if (CAM_MODES.includes(m)) { camMode = m; btnCam.textContent = CAM_LABELS[m]; } },
  encodeGhostForURL,
  decodeGhostFromURL,
  startNow: () => {
    startCountdown();
    countdownTimer = 0.01; lastCountInt = 1; phase = 'racing'; countdownEl.hidden = true;
  },
  setInput: (obj) => Object.assign(input, obj),
  setState: (patch) => Object.assign(playerState, patch),
  forceFinish: () => {
    playerState.finished = true; playerState.finishTime = 29.85; playerState.bestLap = 9.48;
    playerState.maxSpeedReached = 50.2; playerState.maxCombo = 5; playerState.perfectLandings = 3;
    finishRace();
  },
  getPerfInfo: () => ({
    tier: qualityTier, dpr: currentDpr,
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    isInverted: playerState.isInverted,
  }),
  getState: () => ({ phase, track: selectedTrackId, setup: selectedSetupId, camMode, tier: qualityTier, speed: playerState.speed, isInverted: playerState.isInverted }),
};

animate();
