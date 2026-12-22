import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createTrackData, buildTrackMesh, LANE_OFFSET } from './track.js';
import {
  TOTAL_LAPS,
  FIXED_DT,
  SPEED_TO_KMH,
  createRacerState,
  stepRacer,
  computeAIInput,
  getFinishRank,
} from './physics.js';
import {
  applySonicRivalTint,
  createWheelSpinGroup,
  createTornadoVortex,
  createSparkEmitter,
  createSpeedlines,
  createRaceAudio,
} from './fx.js';

// ============================================================================
// Constants & Storage
// ============================================================================

const GAME_GLB = './assets/magnum_saber_game.glb';
const BEST_KEY = 'magnum_saber_best_time_v1';
const urlParams = new URLSearchParams(window.location.search);
const challengeTarget = Number(urlParams.get('target') || 0);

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
const btnAudio = document.getElementById('btn-audio');
const btnTornadoTouch = document.getElementById('btn-tornado');

// ============================================================================
// Three.js Renderer (Direct ACES Filmic — ZERO EffectComposer overhead!)
// ============================================================================

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x061022);
scene.fog = new THREE.Fog(0x061022, 42, 165);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.2, 260);

// Clean bright racing-arena lighting (prevents muddy shadows on high-speed white body)
const hemi = new THREE.HemisphereLight(0xb5d6ff, 0x2a4578, 1.05);
scene.add(hemi);
const keyLight = new THREE.DirectionalLight(0xfff6e5, 2.25);
keyLight.position.set(35, 55, 28);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x3ad9ff, 1.35);
rimLight.position.set(-40, 24, -45);
scene.add(rimLight);

// Ground plane beneath the elevated JCJC track arena
const floorMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(320, 320),
  new THREE.MeshBasicMaterial({ color: 0x050d1c })
);
floorMesh.rotation.x = -Math.PI / 2;
floorMesh.position.y = -1.1;
scene.add(floorMesh);

// Subtle grid floor lines for exhilarating speed reference under the overpass
const gridHelper = new THREE.GridHelper(280, 56, 0x163875, 0x0d2148);
gridHelper.position.y = -1.05;
scene.add(gridHelper);

// Build track geometry from single CatmullRomCurve3 source of truth
const track = createTrackData();
const trackMesh = buildTrackMesh(track);
scene.add(trackMesh);

// Distant arena LED pillars framing the stadium
const pylonMat = new THREE.MeshBasicMaterial({ color: 0x24e4ff, transparent: true, opacity: 0.48 });
for (let i = 0; i < 16; i++) {
  const a = (i / 16) * Math.PI * 2;
  const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, 26, 0.9), pylonMat);
  p.position.set(Math.cos(a) * 98, 12, Math.sin(a) * 98);
  scene.add(p);
}

// ============================================================================
// Car Rigs (Player: Magnum Saber #01 | Rival: Hue-Shifted Sonic Saber #02)
// Shared GPU geometry + texture = 0 EXTRA VRAM for the second car!
// ============================================================================

const playerGroup = new THREE.Group();
const rivalGroup = new THREE.Group();
scene.add(playerGroup, rivalGroup);

let playerWheels = null;
let rivalWheels = null;
const playerVortex = createTornadoVortex();
playerGroup.add(playerVortex.group);
const playerSparks = createSparkEmitter(72);
playerGroup.add(playerSparks.points);
const rivalSparks = createSparkEmitter(40);
rivalGroup.add(rivalSparks.points);

const speedlines = createSpeedlines(speedCanvas);
const audio = createRaceAudio();

let loadedReady = false;
const CAR_SCALE_LEN = 3.2;

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

gltfLoader.load(
  GAME_GLB,
  (gltf) => {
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

    // Clone rival mesh reusing EXACT same BufferGeometry & WebP textures (0 extra VRAM!)
    const rivalClone = baseScene.clone(true);
    rivalClone.traverse((c) => {
      if (c.isMesh && c.material) {
        c.material = applySonicRivalTint(c.material);
      }
    });
    rivalGroup.add(rivalClone);
    rivalWheels = createWheelSpinGroup(scale, center.x, scaledBox.min.y, center.z, true);
    rivalGroup.add(rivalWheels.group);

    // Place cars cleanly at start line
    syncCarTransform(playerGroup, playerState);
    syncCarTransform(rivalGroup, rivalState);

    loadedReady = true;
    loaderFill.style.width = '100%';
    setTimeout(() => loaderEl.classList.add('is-done'), 180);
  },
  (evt) => {
    if (evt.total > 0) {
      const pct = Math.min(92, Math.round((evt.loaded / evt.total) * 85) + 8);
      loaderFill.style.width = `${pct}%`;
      loaderText.textContent = `加载游戏模型 ${(evt.loaded / 1024 / 1024).toFixed(1)} / ${(evt.total / 1024 / 1024).toFixed(1)} MB`;
    }
  },
  (err) => {
    console.error(err);
    loaderText.textContent = '模型加载失败，请刷新重试。';
  }
);

// ============================================================================
// Race State & Input Handling
// ============================================================================

let phase = 'title'; // title | countdown | racing | finished
let raceTime = 0;
let countdownTimer = 0;
let lastCountInt = 4;
let physicsAcc = 0;
let wheelAngleP = 0;
let wheelAngleR = 0;
let screenShake = 0;

let playerState = createRacerState(-1, 0);
let rivalState = createRacerState(1, 0);

const input = { throttle: false, brake: false, tornado: false };
let touchGas = false;
let touchBrake = false;
let touchTornado = false;

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') input.throttle = true;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') input.brake = true;
  if (e.code === 'Space') {
    e.preventDefault();
    input.tornado = true;
  }
  if (e.code === 'KeyR' && (phase === 'racing' || phase === 'finished')) startCountdown();
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') input.throttle = false;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') input.brake = false;
  if (e.code === 'Space') input.tornado = false;
});

function bindTouchHold(el, setter) {
  const down = (e) => { e.preventDefault(); setter(true); };
  const up = (e) => { e.preventDefault(); setter(false); };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointerleave', up);
  el.addEventListener('pointercancel', up);
}
bindTouchHold(document.getElementById('btn-gas'), (v) => { touchGas = v; });
bindTouchHold(document.getElementById('btn-brake'), (v) => { touchBrake = v; });
document.getElementById('btn-tornado').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  touchTornado = true;
});

const isTouchDevice = window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 780;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { toastEl.hidden = true; }, 2200);
}

function triggerCutin(text) {
  cutinText.textContent = text;
  cutinEl.classList.remove('is-playing');
  void cutinEl.offsetWidth;
  cutinEl.classList.add('is-playing');
  impactFlash.classList.remove('is-go');
  void impactFlash.offsetWidth;
  impactFlash.classList.add('is-go');
}

function updateBestBanner() {
  const best = Number(localStorage.getItem(BEST_KEY) || 0);
  const parts = [];
  if (best > 0) parts.push(`本地最佳：${best.toFixed(2)}s`);
  if (challengeTarget > 0) parts.push(`好友挑战目标：${challengeTarget.toFixed(2)}s`);
  document.getElementById('best-banner').textContent = parts.join('  ·  ');
}
updateBestBanner();

function startCountdown() {
  playerState = createRacerState(-1, 0);
  rivalState = createRacerState(1, 0);
  raceTime = 0;
  physicsAcc = 0;
  countdownTimer = 2.6;
  lastCountInt = 4;
  phase = 'countdown';
  titleOverlay.hidden = true;
  finishOverlay.hidden = true;
  raceHud.hidden = false;
  btnRestartTop.hidden = false;
  if (isTouchDevice) touchPad.hidden = false;
  countdownEl.hidden = false;
  syncCarTransform(playerGroup, playerState);
  syncCarTransform(rivalGroup, rivalState);
}

function finishRace() {
  phase = 'finished';
  touchPad.hidden = true;
  const won = playerState.totalDist >= rivalState.totalDist;
  const rank = getFinishRank(playerState.finishTime, won, playerState.courseOuts);
  document.getElementById('finish-rank').textContent = rank;
  document.getElementById('finish-title').textContent = won ? '冠军！冲线！' : '惜败 · 再战！';
  document.getElementById('fin-time').textContent = `${playerState.finishTime.toFixed(2)}s`;
  document.getElementById('fin-lap').textContent = Number.isFinite(playerState.bestLap) ? `${playerState.bestLap.toFixed(2)}s` : '--';
  document.getElementById('fin-outs').textContent = `${playerState.courseOuts} 次`;
  document.getElementById('fin-tornados').textContent = `${playerState.tornadosUsed} 次`;

  const prevBest = Number(localStorage.getItem(BEST_KEY) || Infinity);
  if (playerState.finishTime < prevBest) {
    localStorage.setItem(BEST_KEY, String(playerState.finishTime));
    showToast('刷新本地最快纪录！');
  }
  audio.playFinish();
  finishOverlay.hidden = false;
  updateBestBanner();
}

document.getElementById('btn-start').addEventListener('click', () => startCountdown());
document.getElementById('btn-replay').addEventListener('click', () => startCountdown());
btnRestartTop.addEventListener('click', () => startCountdown());
btnAudio.addEventListener('click', () => {
  const next = !audio.isEnabled();
  audio.setEnabled(next);
  btnAudio.classList.toggle('is-active', next);
  btnAudio.setAttribute('aria-pressed', String(next));
});
document.getElementById('btn-share').addEventListener('click', async () => {
  const url = `${window.location.origin}${window.location.pathname}?target=${playerState.finishTime.toFixed(2)}`;
  try {
    await navigator.clipboard.writeText(url);
    showToast('已复制挑战链接，发给朋友拼圈速！');
  } catch {
    showToast(url);
  }
});

// ============================================================================
// Transform Sync, Minimap & Camera Director
// ============================================================================

const basisMat = new THREE.Matrix4();
const tmpPos = new THREE.Vector3();
const camDesiredPos = new THREE.Vector3();
const camDesiredLook = new THREE.Vector3();

function syncCarTransform(group, racer) {
  const s = track.sampleAtS(racer.s);
  tmpPos.copy(s.pos)
    .addScaledVector(s.right, racer.lane * LANE_OFFSET)
    .addScaledVector(s.normal, 0.03 + racer.airHeight);
  group.position.copy(tmpPos);

  basisMat.makeBasis(s.right, s.normal, s.tangent);
  group.quaternion.setFromRotationMatrix(basisMat);

  if (racer.courseOutTimer > 0) {
    group.rotateY(racer.courseOutSpin);
    group.rotateZ(Math.sin(racer.courseOutSpin * 0.7) * 0.45);
  } else if (racer.scraping) {
    // Dramatic Mini 4WD outer-wheel lean when pushing corners to the limit!
    group.rotateZ(racer.scrapeSide * 0.14 * (0.5 + racer.risk));
  }
  if (racer.airHeight > 0.05) {
    group.rotateX(-0.08 - racer.airVy * 0.015);
  }
}

function drawMinimap() {
  const W = minimapCanvas.width;
  const H = minimapCanvas.height;
  miniCtx.clearRect(0, 0, W, H);
  const { minX, maxX, minZ, maxZ } = track.bounds;
  const pad = 18;
  const scale = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
  const mapX = (x) => (x - minX) * scale + pad + ((W - pad * 2) - (maxX - minX) * scale) * 0.5;
  const mapY = (z) => (z - minZ) * scale + pad + ((H - pad * 2) - (maxZ - minZ) * scale) * 0.5;

  miniCtx.strokeStyle = 'rgba(43, 132, 255, 0.85)';
  miniCtx.lineWidth = 4;
  miniCtx.beginPath();
  for (let i = 0; i < track.samples.length; i += 10) {
    const p = track.samples[i].pos;
    if (i === 0) miniCtx.moveTo(mapX(p.x), mapY(p.z));
    else miniCtx.lineTo(mapX(p.x), mapY(p.z));
  }
  miniCtx.closePath();
  miniCtx.stroke();

  // Rival dot (red-gold)
  const rs = track.sampleAtS(rivalState.s).pos;
  miniCtx.fillStyle = '#E6202C';
  miniCtx.beginPath(); miniCtx.arc(mapX(rs.x), mapY(rs.z), 4.5, 0, Math.PI * 2); miniCtx.fill();

  // Player dot (gold-white)
  const ps = track.sampleAtS(playerState.s).pos;
  miniCtx.fillStyle = '#FFD12B';
  miniCtx.strokeStyle = '#0D111A';
  miniCtx.lineWidth = 1.5;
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
  riskLabelEl.textContent = playerState.courseOutTimer > 0 ? '脱轨！' : (playerState.risk > 0.65 ? '危险！松手' : (playerState.scraping ? '擦轨蓄能！' : '安全'));
  riskLabelEl.style.color = playerState.risk > 0.65 || playerState.courseOutTimer > 0 ? '#FF4D4F' : (playerState.scraping ? '#FFD12B' : '#24E4FF');

  const energy = Math.round(playerState.energy);
  energyPctEl.textContent = energy >= 100 ? 'READY!' : `${energy}%`;
  energyFillEl.style.width = `${energy}%`;
  const ready = energy >= 100;
  tornadoMeterEl.classList.toggle('is-ready', ready);
  btnTornadoTouch.classList.toggle('is-ready', ready);
}

// ============================================================================
// Main Loop (Fixed 1/60s Physics + Smooth Chase Camera)
// ============================================================================

let lastTime = performance.now();
let elapsed = 0;

function animate() {
  requestAnimationFrame(animate);
  if (document.hidden) return;
  const now = performance.now();
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  elapsed += dt;

  if (phase === 'title') {
    // High dramatic sweeping shot overlooking both cars & the glowing Figure-8 overpass!
    const a = elapsed * 0.22;
    camera.position.set(Math.sin(a) * 16.5, 8.8 + Math.sin(a * 0.5) * 1.2, Math.cos(a) * 16.5 + 4);
    camera.lookAt(0, 1.2, 4);
    speedlines.draw(elapsed, 0, false);
    audio.updateMotor(0, false, false);
  } else if (phase === 'countdown') {
    countdownTimer -= dt;
    const cInt = Math.ceil(countdownTimer);
    if (cInt !== lastCountInt && cInt >= 0) {
      lastCountInt = cInt;
      if (cInt >= 1) {
        countdownEl.textContent = String(cInt);
        audio.playCountdown(false);
      } else {
        countdownEl.textContent = 'GO!';
        audio.playCountdown(true);
        phase = 'racing';
        setTimeout(() => { countdownEl.hidden = true; }, 480);
      }
    }
    const s = track.sampleAtS(playerState.s);
    camDesiredPos.copy(s.pos).addScaledVector(s.tangent, -8.2).addScaledVector(s.normal, 3.2).addScaledVector(s.right, -1.6);
    camDesiredLook.copy(s.pos).addScaledVector(s.tangent, 4.5).addScaledVector(s.normal, 0.6);
    camera.position.lerp(camDesiredPos, Math.min(1, dt * 6));
    camera.lookAt(camDesiredLook);
    updateHUD();
    drawMinimap();
  } else if (phase === 'racing' || phase === 'finished') {
    physicsAcc += dt;
    while (physicsAcc >= FIXED_DT) {
      physicsAcc -= FIXED_DT;
      if (phase === 'racing') raceTime += FIXED_DT;

      const pInput = phase === 'racing'
        ? { throttle: input.throttle || touchGas, brake: input.brake || touchBrake, tornado: input.tornado || touchTornado }
        : { throttle: false, brake: true, tornado: false };
      touchTornado = false;

      const pe = stepRacer(playerState, pInput, track, raceTime, FIXED_DT);
      if (pe.tornadoStart) {
        triggerCutin('行けっ！マグナムトルネード！');
        audio.playTornado();
        screenShake = 0.55;
      }
      if (pe.boostHit) audio.playBoost();
      if (pe.courseOut) {
        triggerCutin('ガシャーン！脱轨飞车！');
        audio.playCrash();
        screenShake = 0.75;
      }
      if (pe.lapComplete && !pe.finished) {
        audio.playLap();
        showToast(playerState.lap === TOTAL_LAPS ? '最后一圈！冲刺！' : `第 ${playerState.lap} 圈`);
      }
      if (pe.finished && phase === 'racing') {
        finishRace();
      }

      const aiInput = computeAIInput(rivalState, playerState, track);
      stepRacer(rivalState, aiInput, track, raceTime, FIXED_DT);
    }

    syncCarTransform(playerGroup, playerState);
    syncCarTransform(rivalGroup, rivalState);

    const speedNorm = Math.min(1, playerState.speed / 46);
    wheelAngleP += dt * (playerState.speed * 1.45);
    wheelAngleR += dt * (rivalState.speed * 1.45);
    playerWheels?.update(wheelAngleP, speedNorm);
    rivalWheels?.update(wheelAngleR, Math.min(1, rivalState.speed / 46));

    const inTornado = playerState.tornadoTimer > 0;
    playerVortex.update(elapsed, inTornado ? 1.0 : 0.0);
    playerSparks.update(dt, playerState.scraping || inTornado, playerState.scrapeSide || 1);
    rivalSparks.update(dt, rivalState.scraping, rivalState.scrapeSide || 1);

    // Dynamic chase camera with FOV speed punch & corner tilt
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

    speedlines.draw(elapsed, inTornado ? 0.92 : Math.max(0, (speedNorm - 0.52) * 0.9), inTornado);
    audio.updateMotor(speedNorm, inTornado, phase === 'racing');
    updateHUD();
    drawMinimap();
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  speedlines.resize();
});

// Safe test/inspection hook for automated verification
window.__GAME__ = {
  isLoaded: () => loadedReady,
  startNow: () => {
    startCountdown();
    countdownTimer = 0.01;
    lastCountInt = 1;
    phase = 'racing';
    countdownEl.hidden = true;
  },
  setInput: (obj) => Object.assign(input, obj),
  setState: (patch) => Object.assign(playerState, patch),
  getState: () => ({
    phase,
    raceTime,
    player: { s: playerState.s, lap: playerState.lap, speed: playerState.speed, risk: playerState.risk, energy: playerState.energy, tornadoTimer: playerState.tornadoTimer, courseOuts: playerState.courseOuts },
    rival: { s: rivalState.s, lap: rivalState.lap, speed: rivalState.speed },
  }),
};

animate();
