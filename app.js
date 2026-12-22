import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ============================================================================
// Constants & State
// ============================================================================

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const MODEL_PATHS = {
  full: './assets/magnum_saber_full_webp.glb',
  hq:   './assets/magnum_saber_hq.glb',
  lite: './assets/magnum_saber_lite.glb',
};
const GLB_CACHE_NAME = 'magnum-saber-glb-v1';

const CAR_TARGET_LENGTH = 4.2; // World units; car front points +Z, tail points -Z

const CAMERA_PRESETS = {
  // Low heroic 3/4 front-right view: classic Mini 4WD box-art angle
  hero:    { pos: [4.25, 1.48, 4.35], target: [0.0, 0.44, 0.0],  fov: 36 },
  // Extreme anime worm's-eye facing the front bumper & rollers
  ground:  { pos: [1.65, 0.48, 4.65], target: [0.0, 0.36, 0.0],  fov: 40 },
  // Crisp side elevation showcasing wheel stance and rear wing rake
  profile: { pos: [6.20, 0.96, 0.05], target: [0.0, 0.46, 0.0],  fov: 30 },
  // Rear 3/4 wing & #1 decal view looking forward along the body
  wing:    { pos: [-3.85, 1.62, -4.15], target: [0.0, 0.46, 0.12], fov: 37 },
  // Overhead aerodynamic silhouette
  top:     { pos: [0.0, 6.75, 0.95],  target: [0.0, 0.0, 0.0],   fov: 34 },
  // Slow showcase orbit
  orbit:   { pos: [4.55, 1.62, 4.15], target: [0.0, 0.44, 0.0],  fov: 36 },
  // Dynamic Magnum Tornado tracking angle (low sweeping speed shot)
  tornado: { pos: [3.65, 1.12, 4.35], target: [0.0, 0.44, -0.25], fov: 44 },
};

const THEMES = {
  circuit: {
    bgTop: '#030816',
    bgMid: '#08183A',
    bgLow: '#0F2A5E',
    fogColor: 0x061022,
    fogNear: 15,
    fogFar: 46,
    exposure: 0.98,
    bloomStrength: 0.16,
    bloomThreshold: 1.45,
    keyColor: 0xfff8ee,
    keyIntensity: 2.15,
    keyPos: [5.5, 8.2, 5.2],
    fillColor: 0xc8e0ff,
    fillIntensity: 1.35,
    fillPos: [-6.0, 3.8, 3.2],
    rimColor: 0x5be8ff,
    rimIntensity: 1.9,
    rimPos: [-3.8, 3.4, -6.2],
    accentColor: 0xe6202c,
    accentIntensity: 0.95,
    accentPos: [4.8, 1.8, -5.0],
    hemiSky: 0xd0e4ff,
    hemiGround: 0x3c5b92,
    hemiIntensity: 0.95,
    envIntensity: 0.96,
    floorColor: 0x0a1428,
    floorRoughness: 0.72,
    floorMetalness: 0.14,
    floorEnv: 0.25,
    speedLineColor: 'rgba(98, 224, 255, ',
  },
  horizon: {
    bgTop: '#1D3F73',
    bgMid: '#8F9BB8',
    bgLow: '#F7C28D',
    fogColor: 0xcaa38d,
    fogNear: 28,
    fogFar: 92,
    exposure: 1.0,
    bloomStrength: 0.12,
    bloomThreshold: 1.4,
    keyColor: 0xffd59e,
    keyIntensity: 2.65,
    keyPos: [-12.0, 4.4, -10.5],
    fillColor: 0x99bce8,
    fillIntensity: 1.25,
    fillPos: [8.0, 5.8, 6.5],
    rimColor: 0xffe4bd,
    rimIntensity: 1.4,
    rimPos: [-5.5, 2.5, -7.8],
    accentColor: 0xffaa66,
    accentIntensity: 0.35,
    accentPos: [4.0, 1.5, 4.0],
    hemiSky: 0xa1c0e6,
    hemiGround: 0x3b3531,
    hemiIntensity: 0.84,
    envIntensity: 1.08,
    floorColor: 0x2f2d2b,
    floorRoughness: 0.88,
    floorMetalness: 0.03,
    floorEnv: 0.22,
    speedLineColor: 'rgba(255, 224, 178, ',
  },
  studio: {
    bgTop: '#CFD8E6',
    bgMid: '#E3E9F2',
    bgLow: '#F3F6FA',
    fogColor: 0xe3e9f2,
    fogNear: 20,
    fogFar: 56,
    exposure: 0.92,
    bloomStrength: 0.04,
    bloomThreshold: 2.2,
    keyColor: 0xffffff,
    keyIntensity: 1.85,
    keyPos: [5.2, 9.2, 5.6],
    fillColor: 0xcce0ff,
    fillIntensity: 0.78,
    fillPos: [-6.0, 4.0, 3.0],
    rimColor: 0xffffff,
    rimIntensity: 1.15,
    rimPos: [-2.8, 4.6, -6.2],
    accentColor: 0x0e56d8,
    accentIntensity: 0.45,
    accentPos: [5.0, 2.0, -4.5],
    hemiSky: 0xffffff,
    hemiGround: 0x9aa6b8,
    hemiIntensity: 0.68,
    envIntensity: 0.72,
    floorColor: 0xd0d8e4,
    floorRoughness: 0.68,
    floorMetalness: 0.06,
    floorEnv: 0.22,
    speedLineColor: 'rgba(14, 86, 216, ',
  },
  manga: {
    bgTop: '#E5D8C0',
    bgMid: '#F2E9D7',
    bgLow: '#FAF5EA',
    fogColor: 0xeee4d0,
    fogNear: 20,
    fogFar: 54,
    exposure: 0.96,
    bloomStrength: 0.05,
    bloomThreshold: 2.1,
    keyColor: 0xfff8ea,
    keyIntensity: 2.05,
    keyPos: [6.2, 8.4, 5.0],
    fillColor: 0xaec8ff,
    fillIntensity: 0.68,
    fillPos: [-6.2, 3.2, 1.5],
    rimColor: 0xffd12b,
    rimIntensity: 1.35,
    rimPos: [-3.5, 4.0, -5.8],
    accentColor: 0xe6202c,
    accentIntensity: 0.95,
    accentPos: [4.6, 1.8, -5.0],
    hemiSky: 0xfff5dc,
    hemiGround: 0x3b4150,
    hemiIntensity: 0.56,
    envIntensity: 0.64,
    floorColor: 0xd9ceba,
    floorRoughness: 0.78,
    floorMetalness: 0.04,
    floorEnv: 0.16,
    speedLineColor: 'rgba(13, 17, 26, ',
  },
};

const state = {
  theme: 'circuit',
  mode: 'showcase', // showcase | cruise | tornado
  camPreset: 'hero',
  mangaOn: true,
  soundOn: false,
  quality: 'hq',
  autoOrbit: false,
  directorOn: false,
  directorTime: 0,
  launchActive: false,
  launchTime: 0,
  pointerX: 0,
  pointerY: 0,
  speed: 0,
  targetSpeed: 0,
  trackOffset: 0,
  tornadoCharge: 0, // smooth 0..1 intensity
  carLoaded: false,
  carBBox: null,
  camTween: null,
  wheelAnchors: [],
  rearZ: -1.8,
  frontZ: 2.1,
};

// ============================================================================
// DOM References
// ============================================================================

const glCanvas = document.getElementById('gl-canvas');
const speedCanvas = document.getElementById('speedline-canvas');
const speedCtx = speedCanvas.getContext('2d');
const impactFlash = document.getElementById('impact-flash');
const cutinBanner = document.getElementById('cutin-banner');
const cutinText = document.getElementById('cutin-text');
const loaderEl = document.getElementById('loader');
const loaderFill = document.getElementById('loader-fill');
const loaderText = document.getElementById('loader-text');
const speedNumEl = document.getElementById('speed-num');
const speedLabelEl = document.getElementById('speed-label');
const specDrawer = document.getElementById('spec-drawer');
const specGeomEl = document.getElementById('spec-geom');
const specQualityEl = document.getElementById('spec-quality');
const specFpsEl = document.getElementById('spec-fps');
const toastEl = document.getElementById('toast');

// ============================================================================
// Core Three.js Renderer, Scene, Camera, Post-Processing
// ============================================================================

const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: false,
});
const MAX_DPR = Math.min(window.devicePixelRatio || 1, 2);
let currentDpr = MAX_DPR;
let dprCooldown = 0;

renderer.setPixelRatio(currentDpr);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = THEMES.circuit.exposure;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// Static shadow map baking: eliminates re-rasterizing ~2M shadow triangles EVERY frame!
renderer.shadowMap.autoUpdate = false;
let shadowDirty = true;
let lastShadowYaw = 0;
function getAspectScaledPreset(presetName) {
  const p = CAMERA_PRESETS[presetName];
  if (!p) return null;
  const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
  // Automatically pull back on tall portrait mobile screens so nose & wing never crop
  const distMult = aspect < 1.05 ? Math.min(2.65, 1.38 / Math.max(aspect, 0.44)) : 1.0;
  const target = new THREE.Vector3(...p.target);
  const pos = new THREE.Vector3(...p.pos).sub(target).multiplyScalar(distMult).add(target);
  return { pos, target, fov: p.fov };
}

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(THEMES.circuit.fogColor, THEMES.circuit.fogNear, THEMES.circuit.fogFar);

const initCam = getAspectScaledPreset('hero');
const camera = new THREE.PerspectiveCamera(
  initCam.fov,
  window.innerWidth / window.innerHeight,
  0.08,
  120
);
camera.position.copy(initCam.pos);

const controls = new OrbitControls(camera, glCanvas);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.enablePan = false;
controls.minDistance = 2.0;
controls.maxDistance = 16.0;
controls.minPolarAngle = 0.08;
controls.maxPolarAngle = Math.PI * 0.488; // Never clip beneath track floor
controls.target.copy(initCam.target);
controls.update();

// Cancel camera tween / auto-orbit / director / launch immediately when user drags
controls.addEventListener('start', () => {
  state.camTween = null;
  state.launchActive = false;
  if (state.autoOrbit || state.directorOn) {
    state.autoOrbit = false;
    state.directorOn = false;
    syncCamButtons('hero');
  }
});

// Post-processing pipeline (bloom runs at 0.5x res: 4x fewer pixels, identical soft glow!)
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.max(1, Math.floor(window.innerWidth * 0.5)), Math.max(1, Math.floor(window.innerHeight * 0.5))),
  THEMES.circuit.bloomStrength,
  0.45,
  THEMES.circuit.bloomThreshold
);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

// ============================================================================
// Procedural Studio Softbox Environment Maps (PMREM)
// ============================================================================

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

function buildStudioEnv(mode) {
  const envScene = new THREE.Scene();

  if (mode === 'circuit') {
    // Rich steel-blue showroom base (prevents pitch-black bruises on concave white body panels)
    envScene.background = new THREE.Color(0x23385e);
    const addStrip = (w, h, color, pos, lookAt = [0, 0, 0]) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
      );
      m.position.set(...pos);
      m.lookAt(...lookAt);
      envScene.add(m);
    };
    // Overhead softbox ceiling + clean side wrap-around diffusers (Porsche/Tamiya studio style)
    addStrip(18, 4.5, 0xffffff, [0, 9.5, 0], [0, 0, 0]);
    addStrip(18, 3.2, 0xdcf0ff, [0, 6.8, 7.2], [0, 0, 0]);
    addStrip(16, 4.0, 0xebf4ff, [9.5, 2.8, 2.0], [0, 0.5, 0]);
    addStrip(16, 4.0, 0xd8ebff, [-9.5, 2.8, 2.0], [0, 0.5, 0]);
    addStrip(14, 1.6, 0xffe4a8, [5.8, 5.8, -3.5], [0, 0, 0]);
    addStrip(14, 2.0, 0x4de0ff, [-6.5, 3.0, -4.5], [0, 0, 0]);
    addStrip(18, 18, 0x1a2c4f, [0, -6.0, 0], [0, 0, 0]);
  } else if (mode === 'horizon') {
    // Photorealistic Forza Horizon golden-hour sky + warm sun + cool zenith + grey tarmac bounce
    envScene.background = new THREE.Color(0x6e85a6);
    const addPanel = (w, h, color, pos) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
      );
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    };
    addPanel(28, 12, 0x4a76b5, [0, 12, 0]);       // clear azure sky zenith
    addPanel(28, 10, 0x9abbe3, [12, 5, 6]);       // cool sky-blue fill right flank
    addPanel(28, 8,  0xffc98c, [-12, 4, -8]);     // warm golden sunset band left-rear
    addPanel(6,  6,  0xfff2cf, [-11, 4.2, -9]);   // crisp sun specular streak
    addPanel(28, 6,  0xe8a982, [0, 2.5, -14]);    // warm horizon peach glow
    addPanel(28, 28, 0x3a3b3e, [0, -6, 0]);       // neutral dark asphalt ground bounce
  } else if (mode === 'studio') {
    envScene.background = new THREE.Color(0xeef2f7);
    const addBox = (w, h, color, pos) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
      );
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    };
    addBox(14, 8, 0xffffff, [0, 9, 0]);
    addBox(12, 4, 0xffffff, [8, 5, 4]);
    addBox(12, 4, 0xd8e8ff, [-8, 4, 3]);
    addBox(10, 2, 0x0f172a, [0, 1.5, -10]); // dark card for crisp edge contrast
  } else {
    envScene.background = new THREE.Color(0xf6efe1);
    const addCard = (w, h, color, pos) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
      );
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    };
    addCard(16, 4, 0xffffff, [2, 9, 2]);
    addCard(12, 3, 0xffd12b, [-8, 4, -4]);
    addCard(12, 3, 0xe6202c, [8, 3, -5]);
    addCard(12, 2.5, 0x0d111a, [-9, 2, 5]);
  }

  return pmrem.fromScene(envScene, 0.03).texture;
}

const envTextures = {
  circuit: buildStudioEnv('circuit'),
  horizon: buildStudioEnv('horizon'),
  studio: buildStudioEnv('studio'),
  manga: buildStudioEnv('manga'),
};
scene.environment = envTextures.circuit;

// ============================================================================
// Lighting Rig
// ============================================================================

const hemiLight = new THREE.HemisphereLight(
  THEMES.circuit.hemiSky,
  THEMES.circuit.hemiGround,
  THEMES.circuit.hemiIntensity
);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(THEMES.circuit.keyColor, THEMES.circuit.keyIntensity);
keyLight.position.set(...THEMES.circuit.keyPos);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 1.0;
keyLight.shadow.camera.far = 24.0;
keyLight.shadow.camera.left = -4.2;
keyLight.shadow.camera.right = 4.2;
keyLight.shadow.camera.top = 4.2;
keyLight.shadow.camera.bottom = -4.2;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.normalBias = 0.025;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(THEMES.circuit.fillColor, THEMES.circuit.fillIntensity);
fillLight.position.set(...THEMES.circuit.fillPos);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(THEMES.circuit.rimColor, THEMES.circuit.rimIntensity);
rimLight.position.set(...THEMES.circuit.rimPos);
scene.add(rimLight);

const accentLight = new THREE.PointLight(THEMES.circuit.accentColor, THEMES.circuit.accentIntensity, 16, 1.5);
accentLight.position.set(...THEMES.circuit.accentPos);
scene.add(accentLight);

// Dramatic cyan boost light ignited during Magnum Tornado
const tornadoLight = new THREE.PointLight(0x24e4ff, 0, 12, 1.6);
tornadoLight.position.set(0, 0.9, 1.2);
scene.add(tornadoLight);

// ============================================================================
// Sky Dome Gradient Shader
// ============================================================================

const skyUniforms = {
  uTop: { value: new THREE.Color(THEMES.circuit.bgTop) },
  uMid: { value: new THREE.Color(THEMES.circuit.bgMid) },
  uLow: { value: new THREE.Color(THEMES.circuit.bgLow) },
  uIsHorizon: { value: 0.0 },
  uSunDir: { value: new THREE.Vector3(-0.68, 0.16, -0.71).normalize() },
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(58, 40, 28),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uLow;
      uniform float uIsHorizon;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, -0.25, 1.0);
        vec3 col = mix(uLow, uMid, smoothstep(-0.08, 0.24, h));
        col = mix(col, uTop, smoothstep(0.18, 0.82, h));
        if (uIsHorizon > 0.5) {
          // Rayleigh/Mie golden-hour sun halo & crisp solar disc
          float sunAmt = max(0.0, dot(dir, uSunDir));
          col += vec3(1.0, 0.72, 0.38) * pow(sunAmt, 7.0) * 0.45;
          col += vec3(1.0, 0.90, 0.68) * pow(sunAmt, 64.0) * 0.85;
          col += vec3(1.0, 0.97, 0.90) * smoothstep(0.9985, 0.9996, sunAmt) * 1.45;
          // Soft high-altitude sunset cirrus clouds
          if (dir.y > 0.03) {
            vec2 uv = dir.xz / (dir.y + 0.16) * 1.15;
            float c = noise(uv * 1.6) * 0.6 + noise(uv * 3.8 + 4.2) * 0.4;
            float cloudMask = smoothstep(0.54, 0.82, c) * smoothstep(0.03, 0.22, dir.y) * smoothstep(0.75, 0.18, dir.y);
            vec3 cloudCol = mix(vec3(0.98, 0.86, 0.74), vec3(1.0, 0.74, 0.48), pow(sunAmt, 3.0));
            col = mix(col, cloudCol, cloudMask * 0.52);
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
scene.add(skyDome);

// ============================================================================
// Sculpted Mini 4WD JCJC-Inspired Racing Track & Rolling Asphalt
// ============================================================================

function makeTrackTexture(themeName) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');

  if (themeName === 'circuit') {
    ctx.fillStyle = '#09152B';
    ctx.fillRect(0, 0, 1024, 1024);

    // Fine carbon/asphalt micro-grid
    ctx.strokeStyle = 'rgba(72, 148, 255, 0.08)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 1024; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 1024); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(1024, i); ctx.stroke();
    }

    // Center speed lane & cobalt shoulders
    ctx.fillStyle = 'rgba(14, 86, 216, 0.14)';
    ctx.fillRect(260, 0, 504, 1024);

    // Outer racing edge strips (Tamiya blue / crimson / white rhythm)
    ctx.fillStyle = '#2B84FF';
    ctx.fillRect(218, 0, 18, 1024);
    ctx.fillRect(788, 0, 18, 1024);

    for (let y = 0; y < 1024; y += 128) {
      ctx.fillStyle = (y / 128) % 2 === 0 ? '#E6202C' : '#F6F8FC';
      ctx.fillRect(190, y, 22, 128);
      ctx.fillRect(812, y, 22, 128);
    }

    // Forward chevron arrows along track center
    ctx.strokeStyle = 'rgba(36, 228, 255, 0.34)';
    ctx.lineWidth = 10;
    for (let y = 64; y < 1024; y += 256) {
      ctx.beginPath();
      ctx.moveTo(392, y + 66);
      ctx.lineTo(512, y - 10);
      ctx.lineTo(632, y + 66);
      ctx.stroke();
    }

    // Dashed centerline
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    for (let y = 0; y < 1024; y += 128) {
      ctx.fillRect(506, y + 18, 12, 64);
    }
  } else if (themeName === 'horizon') {
    // High-contrast photorealistic weathered highway asphalt with aggregate grain & tar seams
    ctx.fillStyle = '#25282D';
    ctx.fillRect(0, 0, 1024, 1024);

    // Multi-scale mineral aggregate grain
    let seed = 42;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < 42000; i++) {
      const gx = rand() * 1024;
      const gy = rand() * 1024;
      const v = 22 + Math.floor(rand() * 48);
      const sz = rand() > 0.86 ? 3 : 2;
      ctx.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
      ctx.fillRect(gx, gy, sz, sz);
    }
    // Weathered dry gravel / dirt shoulders
    const shL = ctx.createLinearGradient(0, 0, 175, 0);
    shL.addColorStop(0, '#5A4D3E'); shL.addColorStop(0.75, '#463C31'); shL.addColorStop(1, '#25282D');
    ctx.fillStyle = shL; ctx.fillRect(0, 0, 175, 1024);
    const shR = ctx.createLinearGradient(1024, 0, 849, 0);
    shR.addColorStop(0, '#5A4D3E'); shR.addColorStop(0.75, '#463C31'); shR.addColorStop(1, '#25282D');
    ctx.fillStyle = shR; ctx.fillRect(849, 0, 175, 1024);
    for (let i = 0; i < 5000; i++) {
      const sx = rand() > 0.5 ? rand() * 165 : 859 + rand() * 165;
      const sy = rand() * 1024;
      const b = 55 + Math.floor(rand() * 55);
      ctx.fillStyle = `rgba(${b + 16},${b + 4},${b - 10},0.42)`;
      ctx.fillRect(sx, sy, 3, 3);
    }

    // Polished rubber wear tracks along wheel paths
    ctx.fillStyle = 'rgba(12, 14, 18, 0.34)';
    ctx.fillRect(320, 0, 112, 1024);
    ctx.fillRect(592, 0, 112, 1024);

    // Subtle weathered white shoulder lines
    ctx.fillStyle = 'rgba(222, 220, 212, 0.72)';
    ctx.fillRect(184, 0, 14, 1024);
    ctx.fillRect(826, 0, 14, 1024);

    // Faded warm-amber dashed highway centerline
    ctx.fillStyle = 'rgba(218, 168, 66, 0.75)';
    for (let y = 0; y < 1024; y += 256) {
      ctx.fillRect(505, y + 36, 14, 120);
    }
    // Fine tar cracks / joints
    ctx.fillStyle = 'rgba(10, 12, 16, 0.55)';
    ctx.fillRect(178, 510, 668, 3);
    ctx.fillRect(178, 12, 668, 2);
  } else if (themeName === 'studio') {
    ctx.fillStyle = '#E4E9F1';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.strokeStyle = 'rgba(13, 17, 26, 0.06)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 1024; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 1024); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(1024, i); ctx.stroke();
    }
    ctx.fillStyle = '#0E56D8';
    ctx.fillRect(216, 0, 16, 1024);
    ctx.fillRect(792, 0, 16, 1024);
    for (let y = 0; y < 1024; y += 128) {
      ctx.fillStyle = (y / 128) % 2 === 0 ? '#E6202C' : '#FFFFFF';
      ctx.fillRect(190, y, 20, 128);
      ctx.fillRect(814, y, 20, 128);
    }
    ctx.fillStyle = 'rgba(14, 86, 216, 0.22)';
    for (let y = 0; y < 1024; y += 128) {
      ctx.fillRect(506, y + 20, 12, 58);
    }
  } else {
    // Authentic comic halftone ink track
    ctx.fillStyle = '#EFE7D8';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.fillStyle = 'rgba(13, 17, 26, 0.09)';
    for (let y = 0; y < 1024; y += 20) {
      for (let x = 0; x < 1024; x += 20) {
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#0D111A';
    ctx.fillRect(214, 0, 14, 1024);
    ctx.fillRect(796, 0, 14, 1024);
    for (let y = 0; y < 1024; y += 128) {
      ctx.fillStyle = (y / 128) % 2 === 0 ? '#E6202C' : '#0E56D8';
      ctx.fillRect(184, y, 26, 128);
      ctx.fillRect(814, y, 26, 128);
    }
    ctx.strokeStyle = 'rgba(13, 17, 26, 0.45)';
    ctx.lineWidth = 10;
    for (let y = 64; y < 1024; y += 256) {
      ctx.beginPath();
      ctx.moveTo(392, y + 66);
      ctx.lineTo(512, y - 10);
      ctx.lineTo(632, y + 66);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5.5);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

const trackTextures = {
  circuit: makeTrackTexture('circuit'),
  horizon: makeTrackTexture('horizon'),
  studio: makeTrackTexture('studio'),
  manga: makeTrackTexture('manga'),
};

const trackMat = new THREE.MeshStandardMaterial({
  map: trackTextures.circuit,
  roughness: THEMES.circuit.floorRoughness,
  metalness: THEMES.circuit.floorMetalness,
  envMapIntensity: THEMES.circuit.floorEnv,
});
const trackFloor = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 56), trackMat);
trackFloor.rotation.x = -Math.PI / 2;
trackFloor.position.y = -0.002;
trackFloor.receiveShadow = true;
scene.add(trackFloor);

// Outer matte ground skirt so camera never sees a floating edge
const apronMat = new THREE.MeshStandardMaterial({
  color: THEMES.circuit.floorColor,
  roughness: 0.85,
  metalness: 0.08,
  envMapIntensity: 0.25,
});
const apron = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), apronMat);
apron.rotation.x = -Math.PI / 2;
apron.position.y = -0.012;
apron.receiveShadow = true;
scene.add(apron);

// Sculpted JCJC-style side guardrails (wider so car has clean side clearance)
const railMat = new THREE.MeshStandardMaterial({
  color: 0x0e56d8,
  roughness: 0.42,
  metalness: 0.35,
});
const railGlowMat = new THREE.MeshBasicMaterial({ color: 0x24e4ff });
const railsGroup = new THREE.Group();
[-3.85, 3.85].forEach((xSide) => {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.30, 52), railMat);
  wall.position.set(xSide, 0.15, 0);
  wall.receiveShadow = true;
  railsGroup.add(wall);

  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 52), railGlowMat);
  strip.position.set(xSide + (xSide > 0 ? -0.08 : 0.08), 0.27, 0);
  railsGroup.add(strip);
});
scene.add(railsGroup);

// Sleek wide overhead light-gantry arches (pushed wide so car silhouette stays pure)
const gantryGroup = new THREE.Group();
const gantryBars = [];
const gantryMat = new THREE.MeshStandardMaterial({ color: 0x162442, roughness: 0.55, metalness: 0.5 });
const gantryGlowMat = new THREE.MeshBasicMaterial({ color: 0x2b84ff });
for (let i = 0; i < 6; i++) {
  const arch = new THREE.Group();
  const z = -22 + i * 9.0;
  const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.6, 0.16), gantryMat);
  leftP.position.set(-7.2, 2.3, 0);
  const rightP = leftP.clone();
  rightP.position.x = 7.2;
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(14.54, 0.14, 0.22), gantryMat);
  topBar.position.set(0, 4.6, 0);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.05, 0.10), gantryGlowMat);
  glow.position.set(0, 4.50, 0);
  arch.add(leftP, rightP, topBar, glow);
  arch.position.z = z;
  gantryGroup.add(arch);
  gantryBars.push(arch);
}
scene.add(gantryGroup);

// Crisp grounded soft contact-shadow oval under the car (prevents "floating" look)
function makeContactShadow() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(256, 256, 40, 256, 256, 240);
  g.addColorStop(0.0, 'rgba(0, 0, 0, 0.62)');
  g.addColorStop(0.55, 'rgba(0, 0, 0, 0.30)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 5.2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.78 })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0.002, 0.12);
  return m;
}
const contactShadow = makeContactShadow();
scene.add(contactShadow);

// Precision turntable technical ring around the car (thin, crisp, race-bay aesthetic)
function makeTurntableTexture(accentHex) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');
  const cx = 512, cy = 512;
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, cy, 468, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 0.55;
  ctx.beginPath(); ctx.arc(cx, cy, 444, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 0.85;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const major = i % 6 === 0;
    const r0 = major ? 448 : 458;
    const r1 = 468;
    ctx.lineWidth = major ? 3.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}
const haloRingTextures = {
  circuit: makeTurntableTexture('#24E4FF'),
  studio: makeTurntableTexture('#0E56D8'),
  manga: makeTurntableTexture('#0D111A'),
};
const haloRing = new THREE.Mesh(
  new THREE.PlaneGeometry(5.6, 5.6),
  new THREE.MeshBasicMaterial({
    map: haloRingTextures.circuit,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  })
);
haloRing.rotation.x = -Math.PI / 2;
haloRing.position.set(0, 0.005, 0.02);
scene.add(haloRing);

// Expanding subtle sonar pulse ring on the showcase turntable
const pulseRing = new THREE.Mesh(
  new THREE.RingGeometry(0.95, 1.0, 96),
  new THREE.MeshBasicMaterial({
    color: 0x24e4ff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
);
pulseRing.rotation.x = -Math.PI / 2;
pulseRing.position.set(0, 0.006, 0.02);
scene.add(pulseRing);

// Atmospheric Stadium Arena horizon pylons & glowing rim backdrop (zero roof clutter)
const arenaGroup = new THREE.Group();
const pylonMat = new THREE.MeshBasicMaterial({
  color: 0x24e4ff,
  transparent: true,
  opacity: 0.55,
});
const pylonHousingMat = new THREE.MeshBasicMaterial({ color: 0x0b1630 });
for (let i = 0; i < 10; i++) {
  const z = -34 + i * 7.2;
  [-8.6, 8.6].forEach((x) => {
    const p = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 5.8, 0.24), pylonHousingMat);
    body.position.y = 2.9;
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 4.6, 0.08), pylonMat);
    strip.position.set(x > 0 ? -0.14 : 0.14, 3.0, 0);
    p.add(body, strip);
    p.position.set(x, 0, z);
    arenaGroup.add(p);
  });
}

// Huge soft atmospheric horizon glow disc behind the car (pops snow-white silhouette!)
function makeArenaBackdropTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(256, 290, 20, 256, 290, 250);
  g.addColorStop(0.0, 'rgba(36, 178, 255, 0.42)');
  g.addColorStop(0.45, 'rgba(14, 86, 216, 0.18)');
  g.addColorStop(1.0, 'rgba(4, 10, 24, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  return new THREE.CanvasTexture(c);
}
const arenaHalo = new THREE.Mesh(
  new THREE.PlaneGeometry(24, 12),
  new THREE.MeshBasicMaterial({
    map: makeArenaBackdropTex(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.72,
  })
);
arenaHalo.position.set(0, 2.6, -15.5);
arenaGroup.add(arenaHalo);
scene.add(arenaGroup);

// ============================================================================
// Photorealistic Forza Horizon Vista: HDR-Painted Panorama + Guardrails + Grit
// ============================================================================

const horizonGroup = new THREE.Group();
horizonGroup.visible = false;

// 2048×512 seamless panoramic mountain & golden-hour valley horizon band
// (eliminates jagged low-poly triangle silhouettes completely!)
function makeHorizonPanoramaTex() {
  const W = 2048, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // Periodic multi-octave ridge generator (seamless wrap at 0 == 2*PI!)
  const drawRange = (baseY, amp, colorTop, colorBot, phase, hazeAlpha) => {
    const grad = ctx.createLinearGradient(0, baseY - amp * 1.4, 0, H);
    grad.addColorStop(0.0, colorTop);
    grad.addColorStop(0.55, colorBot);
    grad.addColorStop(1.0, `rgba(218, 168, 134, ${hazeAlpha})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 2) {
      const a = (x / W) * Math.PI * 2;
      const n =
        Math.sin(a * 3 + phase) * 0.42 +
        Math.sin(a * 7 + phase * 1.7) * 0.24 +
        Math.sin(a * 13 + phase * 0.9) * 0.14 +
        Math.sin(a * 23 + phase * 2.1) * 0.08 +
        Math.sin(a * 41 + phase * 1.3) * 0.045 +
        Math.sin(a * 71 + phase * 3.1) * 0.025;
      const y = baseY - (n * 0.5 + 0.5) * amp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  };

  // 4 soft atmospheric perspective mountain ranges (distant warm rose → near olive-slate)
  drawRange(340, 195, 'rgba(138, 126, 152, 0.58)', 'rgba(202, 160, 140, 0.72)', 0.4, 0.92);
  drawRange(370, 165, 'rgba(98, 96, 122, 0.78)',  'rgba(148, 124, 120, 0.88)', 2.1, 0.96);
  drawRange(412, 122, 'rgba(66, 70, 82, 0.92)',   'rgba(88, 76, 68, 0.98)',    3.9, 1.0);
  drawRange(448, 78,  'rgba(48, 48, 44, 1.0)',    'rgba(58, 50, 42, 1.0)',     5.2, 1.0);

  // Soft sunlit coastal mist hugging the valley floor
  const mist = ctx.createLinearGradient(0, 395, 0, H);
  mist.addColorStop(0.0, 'rgba(255, 212, 168, 0.0)');
  mist.addColorStop(0.6, 'rgba(242, 188, 146, 0.36)');
  mist.addColorStop(1.0, 'rgba(110, 92, 74, 0.88)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, 395, W, H - 395);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

const panoCyl = new THREE.Mesh(
  new THREE.CylinderGeometry(52, 52, 22, 96, 1, true),
  new THREE.MeshBasicMaterial({
    map: makeHorizonPanoramaTex(),
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  })
);
panoCyl.position.y = 8.4;
horizonGroup.add(panoCyl);

// Realistic low-slung galvanized steel guardrails pushed wide so profile view stays unobstructed!
const railSteelMat = new THREE.MeshStandardMaterial({ color: 0x9aa2ab, roughness: 0.45, metalness: 0.72 });
const postSteelMat = new THREE.MeshStandardMaterial({ color: 0x52575e, roughness: 0.72, metalness: 0.48 });
[-5.85, 5.85].forEach((x) => {
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.22, 60), railSteelMat);
  beam.position.set(x, 0.42, 0);
  beam.receiveShadow = true;
  horizonGroup.add(beam);

  for (let z = -28; z <= 28; z += 4.0) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.48, 0.11), postSteelMat);
    post.position.set(x + (x > 0 ? 0.08 : -0.08), 0.24, z);
    horizonGroup.add(post);
  }
});

// Textured dry scrubland / desert soil roadside terrain (no flat brown sheet!)
function makeTerrainTex() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4B4136';
  ctx.fillRect(0, 0, 512, 512);
  let s = 1337;
  const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < 16000; i++) {
    const x = r() * 512, y = r() * 512;
    const tone = 42 + Math.floor(r() * 48);
    ctx.fillStyle = `rgb(${tone + 18},${tone + 6},${tone - 6})`;
    ctx.fillRect(x, y, r() > 0.8 ? 4 : 2, r() > 0.8 ? 4 : 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 16);
  return tex;
}
const shoulderTerrainMat = new THREE.MeshStandardMaterial({ map: makeTerrainTex(), roughness: 0.96, metalness: 0.0 });
[-29, 29].forEach((x) => {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(49, 108), shoulderTerrainMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(x, -0.008, 0);
  horizonGroup.add(ground);
});

// Subtle sunlit golden dust motes floating lazily in the afternoon air
const DUST_COUNT = 55;
const dustPos = new Float32Array(DUST_COUNT * 3);
for (let i = 0; i < DUST_COUNT; i++) {
  dustPos[i * 3 + 0] = (Math.random() - 0.5) * 14;
  dustPos[i * 3 + 1] = 0.25 + Math.random() * 2.5;
  dustPos[i * 3 + 2] = (Math.random() - 0.5) * 16;
}
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dustMat = new THREE.PointsMaterial({
  size: 0.048,
  map: makeSparkSprite(),
  color: 0xffd7a0,
  transparent: true,
  opacity: 0.28,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const goldenDust = new THREE.Points(dustGeo, dustMat);
horizonGroup.add(goldenDust);
scene.add(horizonGroup);

// ============================================================================
// Surgical Car Light Kit (measured directly to Magnum Saber geometry!)
//   Headlights: x = ±0.52, y = 0.42, z = +1.76
//   Taillights: x = ±0.64, y = 0.47, z = -1.96
//   Wingtips:   x = ±0.89, y = 0.99, z = -2.02
// ============================================================================

const carRoot = new THREE.Group();
scene.add(carRoot);

const carLightKit = new THREE.Group();
carRoot.add(carLightKit);

function makeRadialGlowTex(inner, mid, outer) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0.0, inner);
  g.addColorStop(0.35, mid);
  g.addColorStop(1.0, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const headGlowTex = makeRadialGlowTex('rgba(255,250,210,0.95)', 'rgba(255,220,120,0.42)', 'rgba(255,200,80,0)');
const tailGlowTex = makeRadialGlowTex('rgba(255,80,80,0.95)', 'rgba(230,28,44,0.48)', 'rgba(230,28,44,0)');

// Soft ground throw pool ahead of the nose (+Z)
const headPoolMat = new THREE.MeshBasicMaterial({
  map: makeRadialGlowTex('rgba(255,244,195,0.48)', 'rgba(130,210,255,0.16)', 'rgba(20,60,120,0)'),
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  opacity: 0.72,
});
const headPool = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 5.2), headPoolMat);
headPool.rotation.x = -Math.PI / 2;
headPool.position.set(0, 0.008, 3.85);
carLightKit.add(headPool);

// Subtle underbody cobalt neon glow hugging the track floor
const underglowMat = new THREE.MeshBasicMaterial({
  map: makeRadialGlowTex('rgba(43,180,255,0.52)', 'rgba(14,86,216,0.22)', 'rgba(14,86,216,0)'),
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  opacity: 0.72,
});
const underglow = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 4.9), underglowMat);
underglow.rotation.x = -Math.PI / 2;
underglow.position.set(0, 0.007, 0.02);
carLightKit.add(underglow);

// Volumetric headlight flares + subtle angled beams
const headlightMat = new THREE.SpriteMaterial({
  map: headGlowTex,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  opacity: 0.85,
});
const beamMat = new THREE.MeshBasicMaterial({
  map: makeRadialGlowTex('rgba(255,244,205,0.34)', 'rgba(200,235,255,0.10)', 'rgba(100,180,255,0)'),
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  opacity: 0.52,
});
[-0.64, 0.64].forEach((x) => {
  const sp = new THREE.Sprite(headlightMat);
  sp.position.set(x, 0.44, 1.72);
  sp.scale.set(0.58, 0.28, 1);
  carLightKit.add(sp);

  const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 3.2), beamMat);
  beam.rotation.x = -Math.PI / 2 + 0.06;
  beam.position.set(x, 0.22, 3.55);
  carLightKit.add(beam);
});

// Rear crimson taillight LED flares + sleek horizontal speed streaks
const taillightMat = new THREE.SpriteMaterial({
  map: tailGlowTex,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  opacity: 0.85,
});
const tailStreakMat = new THREE.MeshBasicMaterial({
  color: 0xff2238,
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  opacity: 0.0,
});
[-0.68, 0.68].forEach((x) => {
  const sp = new THREE.Sprite(taillightMat);
  sp.position.set(x, 0.54, -1.96);
  sp.scale.set(0.56, 0.22, 1);
  carLightKit.add(sp);

  const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.055, 2.8), tailStreakMat);
  streak.rotation.x = Math.PI / 2;
  streak.position.set(x, 0.54, -3.36);
  carLightKit.add(streak);
});

// Aerodynamic wingtip vortex ribbons peeling off both rear wing endplates!
const wingtipMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  uniforms: {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform float uIntensity;
    varying vec2 vUv;
    void main() {
      float taper = 1.0 - vUv.x;
      float wave = 0.72 + 0.28 * sin(vUv.x * 14.0 - uTime * 24.0);
      float edge = sin(vUv.y * 3.14159265);
      vec3 col = mix(vec3(0.18, 0.88, 1.0), vec3(1.0, 0.92, 0.55), taper * 0.4);
      gl_FragColor = vec4(col * 1.35, taper * edge * wave * uIntensity);
    }
  `,
});
const wingtipRibbons = new THREE.Group();
[-0.89, 0.89].forEach((x) => {
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    pts.push(new THREE.Vector3(
      x + Math.sin(t * 9.0) * 0.06 * (x > 0 ? 1 : -1),
      0.99 - t * 0.14 + Math.cos(t * 8.0) * 0.04,
      -2.02 - t * 4.4
    ));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.024, 6, false), wingtipMat);
  wingtipRibbons.add(tube);
});
carRoot.add(wingtipRibbons);

// ============================================================================
// Signature VFX: 「冲锋龙卷风 · MAGNUM TORNADO」 Vortex, Trails & Sparks
// ============================================================================

const vfxGroup = new THREE.Group();
scene.add(vfxGroup);

// Sleek aerodynamic ribbon strands swirling cleanly OUTSIDE the car silhouette
const vortexMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  uniforms: {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
    uColorA: { value: new THREE.Color(0x18d5ff) },
    uColorB: { value: new THREE.Color(0xffd12b) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform float uIntensity;
    uniform vec3 uColorA;
    uniform vec3 uColorB;
    varying vec2 vUv;
    void main() {
      float flow = fract(vUv.x * 2.0 - uTime * 2.8);
      float pulse = smoothstep(0.0, 0.22, flow) * smoothstep(1.0, 0.55, flow);
      float edgeFade = pow(sin(vUv.y * 3.14159265), 1.4);
      float endFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
      vec3 col = mix(uColorA, uColorB, smoothstep(0.45, 0.92, vUv.x));
      float alpha = pulse * edgeFade * endFade * uIntensity * 0.58;
      gl_FragColor = vec4(col * 1.15, alpha);
    }
  `,
});

const vortexRibbons = [];
const NUM_RIBBONS = 6;
for (let i = 0; i < NUM_RIBBONS; i++) {
  const pts = [];
  const phase = (i / NUM_RIBBONS) * Math.PI * 2;
  const segments = 72;
  for (let s = 0; s <= segments; s++) {
    const t = s / segments;
    const z = 2.85 - t * 8.4;
    const r = 1.32 + Math.pow(t, 0.85) * 1.15;
    // Sleek 1.85-turn aerodynamic cyclone spiral (swept, never springy)
    const angle = phase + t * Math.PI * 1.85;
    const x = Math.cos(angle) * r;
    const y = Math.max(0.14, 0.56 + Math.sin(angle) * r * 0.44);
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tubeGeo = new THREE.TubeGeometry(curve, 72, 0.018 + (i % 2) * 0.009, 8, false);
  const mesh = new THREE.Mesh(tubeGeo, vortexMaterial);
  vfxGroup.add(mesh);
  vortexRibbons.push(mesh);
}

// Shockwave Mach ring triggered on Magnum Tornado ignition (subtle cyan-gold edge)
const shockwaveRing = new THREE.Mesh(
  new THREE.RingGeometry(0.88, 1.0, 72),
  new THREE.MeshBasicMaterial({
    color: 0x24e4ff,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
);
shockwaveRing.position.set(0, 0.55, 2.2);
vfxGroup.add(shockwaveRing);
let shockwaveProgress = 1;

// Rear jetstream / afterburner streak planes behind the car tail (-Z)
const streamMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  uniforms: {
    uTime: { value: 0 },
    uIntensity: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform float uIntensity;
    varying vec2 vUv;
    void main() {
      float taper = 1.0 - vUv.y;
      float core = exp(-pow((vUv.x - 0.5) * 4.4, 2.0));
      float flicker = 0.8 + 0.2 * sin(uTime * 42.0 + vUv.y * 16.0);
      vec3 c = mix(vec3(0.08, 0.65, 1.0), vec3(1.0, 0.92, 0.45), core * taper);
      gl_FragColor = vec4(c * 1.8, core * taper * flicker * uIntensity);
    }
  `,
});

const streamGroup = new THREE.Group();
[-0.68, 0.68].forEach((x) => {
  const s = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 3.6), streamMat);
  s.rotation.x = Math.PI / 2;
  s.position.set(x, 0.22, -3.55);
  streamGroup.add(s);
});
vfxGroup.add(streamGroup);

// High-speed airflow / spark particle streaks
const SPARK_COUNT = 260;
const sparkPositions = new Float32Array(SPARK_COUNT * 3);
const sparkColors = new Float32Array(SPARK_COUNT * 3);
const sparkSpeeds = new Float32Array(SPARK_COUNT);
const cCyan = new THREE.Color(0x24e4ff);
const cGold = new THREE.Color(0xffd12b);
const cWhite = new THREE.Color(0xffffff);
for (let i = 0; i < SPARK_COUNT; i++) {
  sparkPositions[i * 3 + 0] = (Math.random() - 0.5) * 5.6;
  sparkPositions[i * 3 + 1] = 0.08 + Math.random() * 1.9;
  sparkPositions[i * 3 + 2] = -6.0 + Math.random() * 14.0;
  sparkSpeeds[i] = 0.7 + Math.random() * 1.1;
  const pick = i % 5 === 0 ? cGold : (i % 3 === 0 ? cWhite : cCyan);
  sparkColors[i * 3 + 0] = pick.r;
  sparkColors[i * 3 + 1] = pick.g;
  sparkColors[i * 3 + 2] = pick.b;
}
function makeSparkSprite() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.32, 'rgba(255, 255, 255, 0.85)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkColors, 3));
const sparkMat = new THREE.PointsMaterial({
  size: 0.14,
  map: makeSparkSprite(),
  alphaTest: 0.01,
  vertexColors: true,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const sparks = new THREE.Points(sparkGeo, sparkMat);
vfxGroup.add(sparks);

// ============================================================================
// Car Root & GLB Loader (with Meshopt + auto-grounding + crisp material tuning)
// ============================================================================

let currentModel = null;

// ============================================================================
// High-RPM 4-Wheel Spin & Radial Motion-Blur System (Forza / Let's & Go style)
// Coordinates measured directly from the Magnum Saber GLB (original space):
//   Front axle: z = +0.3467, y = 0.0845, outerX = ±0.2415
//   Rear  axle: z = -0.2793, y = 0.0845, outerX = ±0.2415
//   Tire outer radius = 0.0840, lime-green 10-spoke rim radius = 0.0645
// Stationary mode (opacity = 0) reveals 100% pure untouched original 3D wheels.
// ============================================================================

const MAGNUM_WHEELS_ORIG = [
  { name: 'FL', x: -0.2422, y: 0.0845, z:  0.3468, side: -1 },
  { name: 'FR', x:  0.2414, y: 0.0845, z:  0.3467, side:  1 },
  { name: 'RL', x: -0.2423, y: 0.0845, z: -0.2791, side: -1 },
  { name: 'RR', x:  0.2414, y: 0.0845, z: -0.2793, side:  1 },
];
const WHEEL_TIRE_R_ORIG = 0.0842;

const wheelSpinGroup = new THREE.Group();
wheelSpinGroup.visible = false;
carRoot.add(wheelSpinGroup);

const wheelSpinUniforms = {
  uAngle: { value: 0 },
  uSpeedNorm: { value: 0 },
  uTornado: { value: 0 },
  uOpacity: { value: 0 },
};

const wheelSpinMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  uniforms: wheelSpinUniforms,
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uAngle;
    uniform float uSpeedNorm;
    uniform float uTornado;
    uniform float uOpacity;
    varying vec2 vUv;

    #define PI 3.14159265359

    // Helper: directional angular distance for crisp spoke motion-blur trails
    float spokeWave(float a, float freq, float blurAmt) {
      float s = cos(a * freq) * 0.5 + 0.5;
      float sharp = pow(s, mix(4.8, 1.55, blurAmt));
      // Keep deep dark gaps between spinning spokes so wheel stays sharp & 3D
      return mix(sharp, 0.24 + 0.76 * sharp, blurAmt * 0.65);
    }

    void main() {
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p);
      if (r > 1.0) discard;

      float ang = atan(p.y, p.x);
      float spinA = ang - uAngle;
      float blur = clamp(uSpeedNorm * 0.85, 0.0, 1.0);

      vec3 col = vec3(0.0);
      float alpha = 0.0;

      // Dark rubber tire sidewall matching the real Magnum Saber slicks
      float tireMask = smoothstep(0.71, 0.75, r) * smoothstep(1.0, 0.945, r);
      vec3 tireCol = vec3(0.018, 0.022, 0.030);
      float letterRing = smoothstep(0.81, 0.835, r) * smoothstep(0.89, 0.865, r);
      float letterDash = spokeWave(spinA, 3.0, blur) * 0.5 + spokeWave(spinA + 0.35, 14.0, blur) * 0.5;
      float letterAlpha = letterRing * smoothstep(0.45, 0.88, letterDash) * 0.34;
      tireCol = mix(tireCol, vec3(0.68, 0.56, 0.22), letterAlpha);
      // Subtle top rim highlight matching studio lighting
      tireCol += vec3(0.05, 0.065, 0.09) * smoothstep(0.25, 0.95, p.y) * 0.5;

      // Rich saturated neon lime-green 10-spoke rim (matched to original GLB wheel!)
      float rimZone = smoothstep(0.10, 0.145, r) * smoothstep(0.74, 0.70, r);
      float outerLip = smoothstep(0.645, 0.685, r) * smoothstep(0.74, 0.70, r);
      float sp = spokeWave(spinA, 10.0, blur);
      float spShadow = spokeWave(spinA + 0.09, 10.0, blur) * 0.22;
      float spokeMask = max(sp * (1.0 - smoothstep(0.62, 0.67, r) * 0.18), outerLip * 0.95);

      // Deep realistic racing lime green (zero milky whiteout!)
      vec3 limeDark = vec3(0.03, 0.32, 0.012);
      vec3 limeMid  = vec3(0.09, 0.62, 0.025);
      vec3 limePeak = vec3(0.26, 0.86, 0.06);
      vec3 rimFill = mix(limeDark, mix(limeMid, limePeak, smoothstep(0.35, 0.95, sp)), clamp(spokeMask, 0.0, 1.0));
      vec3 rimCol = mix(vec3(0.012, 0.018, 0.022), rimFill, clamp(spokeMask + spShadow, 0.0, 1.0));
      // Subtle directional top sheen instead of flat sticker glow
      float rimSheen = exp(-pow(abs(sin(ang - 0.8)) * 2.8, 2.0)) * 0.10 * rimZone;
      rimCol += vec3(0.65, 1.0, 0.55) * rimSheen;

      // Dark center-lock nut matching real wheel hub
      float hubMask = smoothstep(0.135, 0.095, r);
      vec3 hubCol = mix(vec3(0.04, 0.045, 0.055), vec3(0.36, 0.38, 0.42), smoothstep(0.05, 0.015, r));

      // Sleek Magnum Tornado cyan & gold kinetic rim arcs (thin outer accent)
      float arcZone = smoothstep(0.65, 0.70, r) * smoothstep(0.80, 0.74, r);
      float arcWave = pow(max(0.0, cos(spinA * 2.0)), 6.0) * 0.8 + pow(max(0.0, cos(spinA * 3.0 + 1.2)), 8.0) * 0.5;
      vec3 arcCol = mix(vec3(0.08, 0.85, 1.0), vec3(1.0, 0.80, 0.14), sin(spinA * 2.0) * 0.5 + 0.5);
      float arcAmt = arcZone * arcWave * uTornado * 0.85;

      // Blend cleanly over the real 3D wheel
      float rimA = rimZone * mix(0.68, 0.92, clamp(spokeMask, 0.0, 1.0));
      col = mix(rimCol, tireCol, tireMask);
      alpha = max(rimA, tireMask * 0.92);
      col = mix(col, hubCol, hubMask);
      alpha = max(alpha, hubMask * 0.94);

      col += arcCol * arcAmt * 1.15;
      alpha = max(alpha, arcAmt * 0.72);

      gl_FragColor = vec4(col, alpha * uOpacity);
    }
  `,
});

const wheelMeshes = MAGNUM_WHEELS_ORIG.map((w) => {
  const mat = wheelSpinMat.clone();
  mat.uniforms = {
    uAngle: { value: 0 },
    uSpeedNorm: wheelSpinUniforms.uSpeedNorm,
    uTornado: wheelSpinUniforms.uTornado,
    uOpacity: wheelSpinUniforms.uOpacity,
  };
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 48), mat);
  disc.rotation.y = w.side > 0 ? Math.PI / 2 : -Math.PI / 2;
  disc.userData = { orig: w, side: w.side };
  wheelSpinGroup.add(disc);
  return disc;
});

// Rear tire contact-patch friction sparks (only visible during cruise/tornado)
const TIRE_SPARK_COUNT = 90;
const tsPos = new Float32Array(TIRE_SPARK_COUNT * 3);
const tsCol = new Float32Array(TIRE_SPARK_COUNT * 3);
const tsLife = new Float32Array(TIRE_SPARK_COUNT);
const tsVelZ = new Float32Array(TIRE_SPARK_COUNT);
const tsSide = new Float32Array(TIRE_SPARK_COUNT);
const cSparkGold = new THREE.Color(0xffd12b);
const cSparkLime = new THREE.Color(0x5eff3d);
const cSparkCyan = new THREE.Color(0x24e4ff);
for (let i = 0; i < TIRE_SPARK_COUNT; i++) {
  const side = i % 2 === 0 ? 1 : -1;
  tsSide[i] = side;
  tsLife[i] = Math.random();
  tsVelZ[i] = 3.2 + Math.random() * 5.2;
  tsPos[i * 3 + 0] = side * 0.88;
  tsPos[i * 3 + 1] = 0.04;
  tsPos[i * 3 + 2] = -1.2;
  const pick = i % 4 === 0 ? cSparkLime : (i % 3 === 0 ? cSparkCyan : cSparkGold);
  tsCol[i * 3 + 0] = pick.r;
  tsCol[i * 3 + 1] = pick.g;
  tsCol[i * 3 + 2] = pick.b;
}
const tireSparkGeo = new THREE.BufferGeometry();
tireSparkGeo.setAttribute('position', new THREE.BufferAttribute(tsPos, 3));
tireSparkGeo.setAttribute('color', new THREE.BufferAttribute(tsCol, 3));
const tireSparkMat = new THREE.PointsMaterial({
  size: 0.11,
  map: makeSparkSprite(),
  vertexColors: true,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const tireSparks = new THREE.Points(tireSparkGeo, tireSparkMat);
scene.add(tireSparks);

let wheelAngle = 0;
let rearTireWorldX = 0.9;
let rearTireWorldZ = -1.25;
let isBuiltinMagnum = false;

function positionWheelSpinDiscs(rawBox, scale, offsetX, offsetY, offsetZ) {
  wheelMeshes.forEach((disc) => {
    const w = disc.userData.orig;
    disc.position.set(
      w.x * scale - offsetX,
      w.y * scale - offsetY,
      w.z * scale - offsetZ
    );
    disc.scale.setScalar(WHEEL_TIRE_R_ORIG * scale);
  });
  rearTireWorldX = Math.abs(MAGNUM_WHEELS_ORIG[3].x * scale - offsetX);
  rearTireWorldZ = MAGNUM_WHEELS_ORIG[3].z * scale - offsetZ;
}

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

function disposeObject(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.geometry?.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (!m) return;
        ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'].forEach((k) => {
          m[k]?.dispose?.();
        });
        m.dispose?.();
      });
    }
  });
}

function tuneCarMaterial(mesh) {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  mats.forEach((mat) => {
    if (!mat) return;
    if (mat.map) mat.map.anisotropy = maxAniso;
    if (mat.normalMap) {
      mat.normalMap.anisotropy = maxAniso;
      // Soften normal scale so minor scan ripples never read as grime on white paint
      mat.normalScale?.set(0.32, 0.32);
    }
    if (mat.roughnessMap) mat.roughnessMap.anisotropy = maxAniso;
    // Slight glossy boost so pearl-white body & decals gleam under softboxes
    mat.envMapIntensity = THEMES[state.theme].envIntensity;
    if (typeof mat.metalness === 'number') {
      mat.metalness = Math.min(mat.metalness, 0.52);
    }
    if (typeof mat.roughness === 'number') {
      mat.roughness = Math.max(0.45, mat.roughness * 0.85);
    }
    mat.needsUpdate = true;
  });
}

function mountLoadedGLTF(gltf, label, isBuiltin = false) {
  if (currentModel) {
    carRoot.remove(currentModel);
    disposeObject(currentModel);
    currentModel = null;
  }

  const root = gltf.scene;
  const rawBox = new THREE.Box3().setFromObject(root);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const maxHoriz = Math.max(rawSize.x, rawSize.z, 0.001);
  const scale = CAR_TARGET_LENGTH / maxHoriz;
  root.scale.setScalar(scale);

  // Align longest axis with Z if a user uploads an X-oriented car
  if (rawSize.x > rawSize.z * 1.15) {
    root.rotation.y = Math.PI / 2;
  }

  root.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(root);
  const center = scaledBox.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= scaledBox.min.y; // Flush seat tires on y = 0.000!

  isBuiltinMagnum = isBuiltin;
  if (isBuiltin) {
    positionWheelSpinDiscs(rawBox, scale, center.x, scaledBox.min.y, center.z);
  }
  wheelSpinGroup.visible = false;

  let triCount = 0;
  let vertCount = 0;
  root.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      // Avoid blotchy self-shadow acne on concave white door panels from 2K shadow map
      child.receiveShadow = false;
      tuneCarMaterial(child);
      const geo = child.geometry;
      if (geo.index) {
        triCount += geo.index.count / 3;
      } else if (geo.attributes.position) {
        triCount += geo.attributes.position.count / 3;
      }
      if (geo.attributes.position) {
        vertCount += geo.attributes.position.count;
      }
    }
  });

  carRoot.add(root);
  currentModel = root;
  state.carLoaded = true;
  shadowDirty = true;
  lastShadowYaw = carRoot.rotation.y;
  // Measure bounding box on the actual car mesh `root`, NOT `carRoot` (which holds beams & wingtip ribbons!)
  root.updateMatrixWorld(true);
  state.carBBox = new THREE.Box3().setFromObject(root);
  state.frontZ = state.carBBox.max.z;
  state.rearZ = state.carBBox.min.z;

  // Update contact shadow & vortex anchors from real measured box
  const carSize = state.carBBox.getSize(new THREE.Vector3());
  contactShadow.scale.set(carSize.x / 2.2, carSize.z / 4.4, 1);
  contactShadow.position.z = (state.frontZ + state.rearZ) * 0.5;
  streamGroup.position.z = state.rearZ + 1.9;

  specGeomEl.textContent = `${(triCount / 10000).toFixed(1)} 万面 / ${(vertCount / 10000).toFixed(1)} 万点`;
  if (label) specQualityEl.textContent = label;

  loaderFill.style.width = '100%';
  loaderText.textContent = '进场完成！';
  setTimeout(() => {
    loaderEl.classList.add('is-done');
    if (!REDUCED_MOTION && !state.launchActive && !window.__SKIP_LAUNCH__) {
      triggerCutin("冲锋战神 · LET'S & GO!");
      state.launchActive = true;
      state.launchTime = 0;
    }
  }, 220);
}

function triggerCutin(text) {
  if (!cutinBanner || REDUCED_MOTION) return;
  cutinText.textContent = text;
  cutinBanner.classList.remove('is-playing');
  void cutinBanner.offsetWidth;
  cutinBanner.classList.add('is-playing');
}

// One-click 1600×900 Japanese Manga Cover Poster Exporter
function exportPosterPNG() {
  if (bloomPass.strength <= 0.06 && state.tornadoCharge < 0.02) {
    renderer.render(scene, camera);
  } else {
    composer.render();
  }
  const src = glCanvas;
  const W = 1600;
  const H = 900;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Center-crop / cover live WebGL frame
  const sw = src.width;
  const sh = src.height;
  const scale = Math.max(W / sw, H / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);

  // Subtle corner Ben-Day halftone vignette
  ctx.save();
  ctx.fillStyle = state.theme === 'circuit' ? 'rgba(43, 132, 255, 0.22)' : 'rgba(13, 17, 26, 0.18)';
  for (let y = 0; y < H; y += 16) {
    for (let x = 0; x < W; x += 16) {
      const dist = Math.hypot((x - W * 0.5) / (W * 0.55), (y - H * 0.5) / (H * 0.55));
      if (dist > 0.72) {
        ctx.beginPath();
        ctx.arc(x, y, Math.min(3.5, (dist - 0.65) * 6), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();

  // Sharp comic panel border
  ctx.strokeStyle = state.theme === 'circuit' ? '#FFD12B' : '#0D111A';
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, W - 40, H - 40);

  // Top-left #1 emblem + title
  ctx.save();
  ctx.translate(58, 52);
  ctx.transform(1, 0, -0.18, 1, 0, 0);
  ctx.fillStyle = '#E6202C';
  ctx.fillRect(6, 6, 74, 74);
  ctx.fillStyle = '#FFD12B';
  ctx.strokeStyle = '#0D111A';
  ctx.lineWidth = 5;
  ctx.fillRect(0, 0, 74, 74);
  ctx.strokeRect(0, 0, 74, 74);
  ctx.fillStyle = '#0D111A';
  ctx.font = '900 48px "Dela Gothic One", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('1', 37, 54);
  ctx.textAlign = 'left';
  ctx.font = '900 56px "Dela Gothic One", "PingFang SC", sans-serif';
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#0D111A';
  ctx.strokeText('冲锋战神', 98, 52);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('冲锋战神', 98, 52);
  ctx.font = '900 22px "Noto Sans SC", sans-serif';
  ctx.fillStyle = '#2B84FF';
  ctx.fillText("MAGNUM SABER · LET'S & GO!!", 100, 82);
  ctx.restore();

  // Bottom-right manga SFX stamp
  ctx.save();
  ctx.translate(W - 64, H - 56);
  ctx.rotate(-0.08);
  ctx.transform(1, 0, -0.22, 1, 0, 0);
  ctx.textAlign = 'right';
  ctx.font = '900 66px "Dela Gothic One", "Hiragino Kaku Gothic ProN", sans-serif';
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#0E56D8';
  ctx.strokeText(state.mode === 'tornado' ? 'マグナムトルネード!' : 'ゴオオオッ!', 8, 8);
  ctx.strokeStyle = '#0D111A';
  ctx.lineWidth = 14;
  ctx.strokeText(state.mode === 'tornado' ? 'マグナムトルネード!' : 'ゴオオオッ!', 0, 0);
  ctx.fillStyle = state.mode === 'tornado' ? '#FFD12B' : '#FFFFFF';
  ctx.fillText(state.mode === 'tornado' ? 'マグナムトルネード!' : 'ゴオオオッ!', 0, 0);
  ctx.restore();

  c.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `magnum-saber-${state.theme}-${state.mode}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('已导出 1600×900 漫画海报 PNG', 2200);
  }, 'image/png');
}

function showToast(msg, ms = 3600) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { toastEl.hidden = true; }, ms);
}

async function fetchGLBArrayBufferWithCache(url, onProgress) {
  let cache = null;
  try {
    if ('caches' in window && window.isSecureContext) {
      cache = await caches.open(GLB_CACHE_NAME);
      const hit = await cache.match(url);
      if (hit) {
        onProgress(1, 1, true);
        return await hit.arrayBuffer();
      }
    }
  } catch { /* ignore storage errors */ }

  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const total = Number(resp.headers.get('Content-Length') || 0);
  if (!resp.body || !total) {
    const ab = await resp.arrayBuffer();
    if (cache) cache.put(url, new Response(ab.slice(0), { headers: { 'Content-Type': 'model/gltf-binary' } })).catch(() => {});
    return ab;
  }

  const reader = resp.body.getReader();
  const chunks = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress(loaded, total, false);
  }
  const merged = new Uint8Array(loaded);
  let pos = 0;
  for (const ch of chunks) {
    merged.set(ch, pos);
    pos += ch.byteLength;
  }
  const ab = merged.buffer;
  if (cache) cache.put(url, new Response(ab.slice(0), { headers: { 'Content-Type': 'model/gltf-binary' } })).catch(() => {});
  return ab;
}

function loadModelURL(url, label) {
  loaderEl.classList.remove('is-done');
  loaderFill.style.width = '8%';
  loaderText.textContent = `载入 ${label}...`;

  fetchGLBArrayBufferWithCache(url, (loaded, total, fromCache) => {
    if (fromCache) {
      loaderFill.style.width = '90%';
      loaderText.textContent = '命中本地缓存，极速进场...';
      return;
    }
    const pct = Math.min(92, Math.round((loaded / total) * 84) + 8);
    loaderFill.style.width = `${pct}%`;
    const loadedMB = (loaded / 1024 / 1024).toFixed(1);
    const totalMB = (total / 1024 / 1024).toFixed(1);
    loaderText.textContent = `正在加载模型 ${loadedMB} / ${totalMB} MB`;
  })
    .then((ab) => {
      loaderText.textContent = '正在解析几何网格...';
      gltfLoader.parse(
        ab,
        './assets/',
        (gltf) => mountLoadedGLTF(gltf, label, true),
        (err) => {
          console.error('GLB parse failed:', err);
          loaderText.textContent = '模型解析失败，请刷新重试。';
          showToast('模型解析失败，请刷新页面重试', 5000);
        }
      );
    })
    .catch((err) => {
      console.error('GLB load failed:', err);
      loaderText.textContent = '模型加载失败，请通过本地服务或线上链接访问并刷新重试。';
      showToast('模型加载失败，请刷新页面重试', 5000);
    });
}

// ============================================================================
// Web Audio Mini 4WD Motor Synthesizer (OFF by default, opt-in only)
// ============================================================================

let audioCtx = null;
let motorOscA = null;
let motorOscB = null;
let motorGain = null;
let windGain = null;
let motorFilter = null;

function ensureAudio() {
  if (audioCtx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audioCtx = new AC();

  motorOscA = audioCtx.createOscillator();
  motorOscB = audioCtx.createOscillator();
  motorOscA.type = 'sawtooth';
  motorOscB.type = 'triangle';
  motorOscA.frequency.value = 180;
  motorOscB.frequency.value = 362;

  motorFilter = audioCtx.createBiquadFilter();
  motorFilter.type = 'bandpass';
  motorFilter.frequency.value = 620;
  motorFilter.Q.value = 2.6;

  motorGain = audioCtx.createGain();
  motorGain.gain.value = 0;

  motorOscA.connect(motorFilter);
  motorOscB.connect(motorFilter);
  motorFilter.connect(motorGain);
  motorGain.connect(audioCtx.destination);
  motorOscA.start();
  motorOscB.start();

  // Filtered noise bed for high-speed wind / Tornado roar
  const bufSize = audioCtx.sampleRate * 1.5;
  const buf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
  const noise = audioCtx.createBufferSource();
  noise.buffer = buf;
  noise.loop = true;
  const windFilter = audioCtx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 950;
  windFilter.Q.value = 0.8;
  windGain = audioCtx.createGain();
  windGain.gain.value = 0;
  noise.connect(windFilter);
  windFilter.connect(windGain);
  windGain.connect(audioCtx.destination);
  noise.start();
}

function updateAudio(speedNorm) {
  if (!state.soundOn || !audioCtx || !motorGain) return;
  const now = audioCtx.currentTime;
  const baseFreq = 165 + speedNorm * 690;
  motorOscA.frequency.setTargetAtTime(baseFreq, now, 0.09);
  motorOscB.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.09);
  motorFilter.frequency.setTargetAtTime(420 + speedNorm * 1400, now, 0.1);
  motorGain.gain.setTargetAtTime(0.02 + speedNorm * 0.055, now, 0.08);
  windGain.gain.setTargetAtTime(Math.max(0, speedNorm - 0.15) * 0.06, now, 0.1);
}

// ============================================================================
// Manga Radial Speedlines (集中线) 2D Overlay Canvas
// ============================================================================

const SPEEDLINES = Array.from({ length: 84 }, (_, i) => ({
  angle: (i / 84) * Math.PI * 2 + (Math.random() - 0.5) * 0.04,
  baseInner: 0.34 + Math.random() * 0.18,
  thickness: 0.7 + Math.random() * 2.4,
  phase: Math.random() * Math.PI * 2,
  speed: 0.8 + Math.random() * 1.6,
}));

let lastSpeedlineKey = '';
function resizeSpeedCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  speedCanvas.width = Math.floor(window.innerWidth * dpr);
  speedCanvas.height = Math.floor(window.innerHeight * dpr);
  speedCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  lastSpeedlineKey = '';
}
resizeSpeedCanvas();

function drawSpeedlines(t, speedNorm) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const isMangaTheme = state.theme === 'manga';
  // Dirty check: 0.0 ms CPU when speedlines are hidden or completely static at rest!
  if (!state.mangaOn) {
    if (lastSpeedlineKey !== 'off') {
      speedCtx.clearRect(0, 0, w, h);
      lastSpeedlineKey = 'off';
    }
    return;
  }
  const intensity = Math.max(isMangaTheme ? 0.28 : 0.06, speedNorm * 0.92);
  if (intensity < 0.04) {
    if (lastSpeedlineKey !== 'empty') {
      speedCtx.clearRect(0, 0, w, h);
      lastSpeedlineKey = 'empty';
    }
    return;
  }
  if (speedNorm < 0.01) {
    const staticKey = `${state.theme}-${w}x${h}`;
    if (lastSpeedlineKey === staticKey) return;
    lastSpeedlineKey = staticKey;
  } else {
    lastSpeedlineKey = 'anim';
  }
  speedCtx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.52;
  const maxR = Math.hypot(cx, cy) * 1.06;
  const colPrefix = THEMES[state.theme].speedLineColor;

  for (let i = 0; i < SPEEDLINES.length; i++) {
    const line = SPEEDLINES[i];
    const pulse = REDUCED_MOTION ? 0.5 : (Math.sin(t * 9.0 * line.speed + line.phase) * 0.5 + 0.5);
    const keepChance = isMangaTheme ? 0.55 + speedNorm * 0.45 : speedNorm;
    if (pulse > keepChance + 0.12) continue;

    // Wide elliptical cutout so speedlines frame the car like real manga panels without covering decals
    const cosA = Math.cos(line.angle);
    const sinA = Math.sin(line.angle);
    const safeRx = w < 600 ? w * 0.48 : Math.min(540, w * 0.39);
    const safeRy = w < 600 ? h * 0.25 : Math.min(285, h * 0.31);
    const ellipseR = (safeRx * safeRy) / Math.hypot(safeRy * cosA, safeRx * sinA);
    const r0 = ellipseR + (line.baseInner - 0.32) * maxR * (0.85 - speedNorm * 0.35);
    if (r0 >= maxR) continue;
    const a = line.angle;
    const halfSpread = (0.0018 + line.thickness * 0.0022) * (0.65 + speedNorm * 0.55);

    speedCtx.fillStyle = `${colPrefix}${(intensity * (0.34 + pulse * 0.58)).toFixed(3)})`;
    speedCtx.beginPath();
    speedCtx.moveTo(cx + cosA * r0, cy + sinA * r0);
    speedCtx.lineTo(cx + Math.cos(a - halfSpread) * maxR, cy + Math.sin(a - halfSpread) * maxR);
    speedCtx.lineTo(cx + Math.cos(a + halfSpread) * maxR, cy + Math.sin(a + halfSpread) * maxR);
    speedCtx.closePath();
    speedCtx.fill();
  }
}

// ============================================================================
// Theme, Mode & Camera Controllers
// ============================================================================

function applyTheme(themeName) {
  const cfg = THEMES[themeName];
  if (!cfg) return;
  state.theme = themeName;
  document.documentElement.setAttribute('data-theme', themeName);

  scene.environment = envTextures[themeName];
  scene.fog.color.setHex(cfg.fogColor);
  scene.fog.near = cfg.fogNear;
  scene.fog.far = cfg.fogFar;
  renderer.toneMappingExposure = cfg.exposure;
  bloomPass.strength = cfg.bloomStrength;
  bloomPass.threshold = cfg.bloomThreshold;

  skyUniforms.uTop.value.set(cfg.bgTop);
  skyUniforms.uMid.value.set(cfg.bgMid);
  skyUniforms.uLow.value.set(cfg.bgLow);
  skyUniforms.uIsHorizon.value = themeName === 'horizon' ? 1.0 : 0.0;

  keyLight.color.setHex(cfg.keyColor);
  keyLight.intensity = cfg.keyIntensity;
  keyLight.position.set(...cfg.keyPos);

  fillLight.color.setHex(cfg.fillColor);
  fillLight.intensity = cfg.fillIntensity;
  fillLight.position.set(...cfg.fillPos);

  rimLight.color.setHex(cfg.rimColor);
  rimLight.intensity = cfg.rimIntensity;
  rimLight.position.set(...cfg.rimPos);

  accentLight.color.setHex(cfg.accentColor);
  accentLight.intensity = cfg.accentIntensity;
  accentLight.position.set(...cfg.accentPos);

  hemiLight.color.setHex(cfg.hemiSky);
  hemiLight.groundColor.setHex(cfg.hemiGround);
  hemiLight.intensity = cfg.hemiIntensity;
  shadowDirty = true;

  trackMat.map = trackTextures[themeName];
  trackMat.roughness = cfg.floorRoughness;
  trackMat.metalness = cfg.floorMetalness;
  trackMat.envMapIntensity = cfg.floorEnv;
  trackMat.needsUpdate = true;

  apronMat.color.setHex(cfg.floorColor);
  apronMat.needsUpdate = true;

  haloRing.material.map = haloRingTextures[themeName];
  haloRing.material.needsUpdate = true;

  if (themeName === 'circuit') {
    railsGroup.visible = true;
    gantryGroup.visible = true;
    haloRing.visible = true;
    pulseRing.visible = true;
    horizonGroup.visible = false;
    railMat.color.setHex(0x0e56d8);
    railGlowMat.color.setHex(0x24e4ff);
    gantryMat.color.setHex(0x162442);
    gantryGlowMat.color.setHex(0x2b84ff);
    arenaGroup.visible = true;
    pylonMat.color.setHex(0x24e4ff);
    pulseRing.material.color.setHex(0x24e4ff);
  } else if (themeName === 'horizon') {
    // Pure photorealistic Forza Horizon outdoor scene: zero arcade rings/pylons/gantries!
    railsGroup.visible = false;
    gantryGroup.visible = false;
    haloRing.visible = false;
    pulseRing.visible = false;
    arenaGroup.visible = false;
    horizonGroup.visible = true;
    if (state.mangaOn) toggleManga(false);
  } else if (themeName === 'studio') {
    railsGroup.visible = true;
    gantryGroup.visible = true;
    haloRing.visible = true;
    pulseRing.visible = true;
    horizonGroup.visible = false;
    railMat.color.setHex(0xb8c3d4);
    railGlowMat.color.setHex(0x0e56d8);
    gantryMat.color.setHex(0xc5cfde);
    gantryGlowMat.color.setHex(0x0e56d8);
    arenaGroup.visible = false;
    pulseRing.material.color.setHex(0x0e56d8);
  } else {
    railsGroup.visible = true;
    gantryGroup.visible = true;
    haloRing.visible = true;
    pulseRing.visible = true;
    horizonGroup.visible = false;
    railMat.color.setHex(0x0d111a);
    railGlowMat.color.setHex(0xe6202c);
    gantryMat.color.setHex(0x0d111a);
    gantryGlowMat.color.setHex(0xffd12b);
    arenaGroup.visible = false;
    pulseRing.material.color.setHex(0xe6202c);
  }

  if (currentModel) {
    currentModel.traverse((c) => {
      if (c.isMesh) {
        const mats = Array.isArray(c.material) ? c.material : [c.material];
        mats.forEach((m) => { if (m) m.envMapIntensity = cfg.envIntensity; });
      }
    });
  }

  document.querySelectorAll('[data-theme-btn]').forEach((btn) => {
    const active = btn.dataset.themeBtn === themeName;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });
}

function goToCamera(presetName, duration = 0.72) {
  if (presetName === 'director') {
    state.camPreset = 'director';
    state.autoOrbit = false;
    state.directorOn = true;
    state.directorTime = 0;
    state.camTween = null;
    state.launchActive = false;
    syncCamButtons('director');
    return;
  }
  const p = getAspectScaledPreset(presetName);
  if (!p) return;
  state.camPreset = presetName;
  state.autoOrbit = presetName === 'orbit';
  state.directorOn = false;
  state.launchActive = false;
  syncCamButtons(presetName);

  if (REDUCED_MOTION) {
    camera.position.copy(p.pos);
    controls.target.copy(p.target);
    camera.fov = p.fov;
    camera.updateProjectionMatrix();
    controls.update();
    return;
  }

  state.camTween = {
    elapsed: 0,
    duration,
    fromPos: camera.position.clone(),
    toPos: p.pos.clone(),
    fromTarget: controls.target.clone(),
    toTarget: p.target.clone(),
    fromFov: camera.fov,
    toFov: p.fov,
  };
}

function syncCamButtons(activeName) {
  document.querySelectorAll('[data-cam-btn]').forEach((btn) => {
    const active = btn.dataset.camBtn === activeName;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });
}

function applyMode(modeName) {
  const prev = state.mode;
  state.mode = modeName;
  document.documentElement.setAttribute('data-mode', modeName);

  if (modeName === 'showcase') {
    state.targetSpeed = 0;
    speedLabelEl.textContent = '静止展台';
    if (prev === 'tornado') goToCamera('hero', 0.85);
  } else if (modeName === 'cruise') {
    state.targetSpeed = 68;
    speedLabelEl.textContent = '高速巡航';
    if (prev === 'tornado') goToCamera('hero', 0.7);
  } else {
    state.targetSpeed = 148;
    speedLabelEl.textContent = '冲锋龙卷风';
    shockwaveProgress = 0;
    shockwaveRing.position.set(0, 0.55, state.frontZ + 0.15);
    impactFlash.classList.remove('is-firing');
    void impactFlash.offsetWidth;
    if (!REDUCED_MOTION) impactFlash.classList.add('is-firing');
    triggerCutin('行けっ！マグナムトルネード！');
    goToCamera('tornado', 0.65);
  }

  document.querySelectorAll('[data-mode-btn]').forEach((btn) => {
    const active = btn.dataset.modeBtn === modeName;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', String(active));
  });
}

function toggleManga(forceVal) {
  state.mangaOn = typeof forceVal === 'boolean' ? forceVal : !state.mangaOn;
  document.documentElement.setAttribute('data-manga', state.mangaOn ? 'on' : 'off');
  const btn = document.getElementById('btn-manga');
  btn.classList.toggle('is-active', state.mangaOn);
  btn.setAttribute('aria-pressed', String(state.mangaOn));
}

function toggleSound() {
  state.soundOn = !state.soundOn;
  if (state.soundOn) {
    ensureAudio();
    if (audioCtx?.state === 'suspended') audioCtx.resume();
  } else if (audioCtx && motorGain) {
    const now = audioCtx.currentTime;
    motorGain.gain.setTargetAtTime(0, now, 0.05);
    windGain.gain.setTargetAtTime(0, now, 0.05);
  }
  const btn = document.getElementById('btn-sound');
  btn.classList.toggle('is-active', state.soundOn);
  btn.setAttribute('aria-pressed', String(state.soundOn));
}

// ============================================================================
// UI Events & Keyboard Shortcuts
// ============================================================================

document.querySelectorAll('[data-theme-btn]').forEach((btn) => {
  btn.addEventListener('click', () => applyTheme(btn.dataset.themeBtn));
});
document.querySelectorAll('[data-mode-btn]').forEach((btn) => {
  btn.addEventListener('click', () => applyMode(btn.dataset.modeBtn));
});
document.querySelectorAll('[data-cam-btn]').forEach((btn) => {
  btn.addEventListener('click', () => goToCamera(btn.dataset.camBtn));
});
document.querySelectorAll('[data-quality-btn]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const q = btn.dataset.qualityBtn;
    if (q === state.quality) return;
    state.quality = q;
    document.querySelectorAll('[data-quality-btn]').forEach((b) => {
      const active = b.dataset.qualityBtn === q;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-checked', String(active));
    });
    const labels = {
      hq:   '超清 129 万面 · 4K WebP',
      full: '原模 198 万面 · 4K WebP',
      lite: '减面 49 万面 · 4K 贴图',
    };
    loadModelURL(MODEL_PATHS[q], labels[q] || q);
  });
});

document.getElementById('btn-manga').addEventListener('click', () => toggleManga());
document.getElementById('btn-sound').addEventListener('click', () => toggleSound());
document.getElementById('btn-poster').addEventListener('click', () => exportPosterPNG());

window.addEventListener('pointermove', (e) => {
  state.pointerX = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
  state.pointerY = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
}, { passive: true });

const btnSpecs = document.getElementById('btn-specs');
btnSpecs.addEventListener('click', () => {
  const open = specDrawer.hidden;
  specDrawer.hidden = !open;
  btnSpecs.classList.toggle('is-active', open);
  btnSpecs.setAttribute('aria-expanded', String(open));
});
document.getElementById('btn-spec-close').addEventListener('click', () => {
  specDrawer.hidden = true;
  btnSpecs.classList.remove('is-active');
  btnSpecs.setAttribute('aria-expanded', 'false');
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Space') {
    e.preventDefault();
    applyMode(state.mode === 'tornado' ? 'showcase' : 'tornado');
  } else if (e.key === '1') goToCamera('hero');
  else if (e.key === '2') goToCamera('ground');
  else if (e.key === '3') goToCamera('profile');
  else if (e.key === '4') goToCamera('wing');
  else if (e.key === '5') goToCamera('top');
  else if (e.key.toLowerCase() === 'r') goToCamera('hero');
  else if (e.key.toLowerCase() === 'c') goToCamera(state.autoOrbit ? 'hero' : 'orbit');
  else if (e.key.toLowerCase() === 'm') toggleManga();
  else if (e.key.toLowerCase() === 'l') {
    const order = ['circuit', 'horizon', 'studio', 'manga'];
    applyTheme(order[(order.indexOf(state.theme) + 1) % order.length]);
  }
});

function applyDpr(nextDpr) {
  const clamped = Math.max(1, Math.min(MAX_DPR, nextDpr));
  if (Math.abs(clamped - currentDpr) < 0.05) return;
  currentDpr = clamped;
  renderer.setPixelRatio(currentDpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.resolution.set(Math.max(1, Math.floor(window.innerWidth * 0.5)), Math.max(1, Math.floor(window.innerHeight * 0.5)));
}

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
  resizeSpeedCanvas();
});

// ============================================================================
// Animation Loop (uses performance.now() instead of deprecated THREE.Clock)
// ============================================================================

let lastNow = performance.now();
let elapsed = 0;
let fpsAcc = 0;
let fpsFrames = 0;
let fpsTimer = 0;

function animate() {
  requestAnimationFrame(animate);
  if (document.hidden) return;
  const now = performance.now();
  const rawDt = (now - lastNow) / 1000;
  const dt = Math.min(rawDt, 0.05);
  lastNow = now;
  elapsed += dt;

  // Adaptive DPR controller: drops smoothly only on overloaded GPUs/software WebGL
  if (!window.__LOCK_DPR__ && state.carLoaded) {
    dprCooldown = Math.max(0, dprCooldown - dt);
    if (dprCooldown <= 0) {
      if (rawDt > 0.055 && currentDpr > 1.0) {
        applyDpr(currentDpr > 1.5 ? 1.5 : (currentDpr > 1.25 ? 1.25 : 1.0));
        dprCooldown = 1.5;
      } else if (rawDt < 0.014 && currentDpr < MAX_DPR) {
        applyDpr(currentDpr + 0.25);
        dprCooldown = 2.0;
      }
    }
  }

  // Smooth speed & tornado charge ramp
  state.speed += (state.targetSpeed - state.speed) * Math.min(1, dt * 4.2);
  const speedNorm = THREE.MathUtils.clamp(state.speed / 148, 0, 1);
  const tornadoTarget = state.mode === 'tornado' ? 1 : 0;
  state.tornadoCharge += (tornadoTarget - state.tornadoCharge) * Math.min(1, dt * 5.0);

  // Update speedometer readout
  speedNumEl.textContent = String(Math.round(state.speed));

  // Track texture & overhead light gantry high-speed scroll
  if (state.speed > 0.2 && !REDUCED_MOTION) {
    state.trackOffset += dt * (state.speed * 0.068);
    trackTextures[state.theme].offset.y = -state.trackOffset;

    gantryBars.forEach((arch) => {
      arch.position.z -= dt * (state.speed * 0.22);
      if (arch.position.z < -26) arch.position.z += 54;
    });
  }

  // Subtle chassis attitude & suspension micro-vibration when boosting
  if (currentModel && !REDUCED_MOTION) {
    const hoverBuzz = speedNorm > 0.15 ? Math.sin(elapsed * 55) * 0.004 * speedNorm : 0;
    const squatPitch = -state.tornadoCharge * 0.018;
    const rollWiggle = state.tornadoCharge * Math.sin(elapsed * 7.5) * 0.012;
    carRoot.position.y = Math.max(0, hoverBuzz);
    carRoot.rotation.x = squatPitch;
    carRoot.rotation.z = rollWiggle;
  } else {
    carRoot.position.y = 0;
    carRoot.rotation.set(0, 0, 0);
  }

  // Tornado vortex & glow FX
  vortexMaterial.uniforms.uTime.value = elapsed;
  vortexMaterial.uniforms.uIntensity.value = state.tornadoCharge;
  vfxGroup.rotation.z = 0;
  vortexRibbons.forEach((r, idx) => {
    r.visible = state.tornadoCharge > 0.01;
    if (r.visible) {
      r.rotation.z = elapsed * (5.2 + idx * 0.18) * (REDUCED_MOTION ? 0.15 : 1);
    }
  });

  streamMat.uniforms.uTime.value = elapsed;
  streamMat.uniforms.uIntensity.value = Math.max(speedNorm * 0.55, state.tornadoCharge * 0.95);
  streamGroup.visible = speedNorm > 0.06;

  // Shockwave expansion (subtle Mach pulse)
  if (shockwaveProgress < 1) {
    shockwaveProgress = Math.min(1, shockwaveProgress + dt * 2.2);
    const s = 0.7 + shockwaveProgress * 4.2;
    shockwaveRing.scale.setScalar(s);
    shockwaveRing.position.z = state.frontZ - shockwaveProgress * 3.8;
    shockwaveRing.material.opacity = (1 - shockwaveProgress) * 0.52;
  } else {
    shockwaveRing.material.opacity = 0;
  }

  // High-RPM 4-wheel spin & radial motion-blur shader update
  const wheelFade = isBuiltinMagnum ? THREE.MathUtils.smoothstep(speedNorm, 0.02, 0.22) : 0;
  wheelSpinGroup.visible = wheelFade > 0.01;
  if (wheelSpinGroup.visible) {
    // True forward rolling angular velocity: faster in Tornado overdrive
    const rpmRadPerSec = 10.5 + speedNorm * 46.0;
    if (!REDUCED_MOTION) wheelAngle += dt * rpmRadPerSec;
    wheelSpinUniforms.uSpeedNorm.value = speedNorm;
    wheelSpinUniforms.uTornado.value = state.tornadoCharge;
    wheelSpinUniforms.uOpacity.value = wheelFade;
    wheelMeshes.forEach((disc) => {
      // Right-side wheels (+X) rotate CCW in quad UV space to roll toward +Z; left-side mirrors
      disc.material.uniforms.uAngle.value = wheelAngle * disc.userData.side;
    });
  }

  // Dynamic tornado lighting, car light kit & wingtip vortices
  const isNight = state.theme === 'circuit';
  const isHorizon = state.theme === 'horizon';

  // Rear tire contact-patch friction sparks streaming backwards (toned realistic on Horizon)
  tireSparkMat.opacity = isBuiltinMagnum ? Math.max(0, (speedNorm - 0.14) * (isHorizon ? 0.32 + state.tornadoCharge * 0.58 : 0.95)) : 0;
  if (tireSparkMat.opacity > 0.01 && !REDUCED_MOTION) {
    const pArr = tireSparkGeo.attributes.position;
    for (let i = 0; i < TIRE_SPARK_COUNT; i++) {
      tsLife[i] += dt * (1.8 + speedNorm * 2.2);
      if (tsLife[i] >= 1.0) {
        tsLife[i] = 0;
        pArr.setX(i, tsSide[i] * (rearTireWorldX + (Math.random() - 0.5) * 0.14));
        pArr.setY(i, 0.035 + Math.random() * 0.06);
        pArr.setZ(i, rearTireWorldZ - 0.12 - Math.random() * 0.15);
      } else {
        pArr.setZ(i, pArr.getZ(i) - dt * tsVelZ[i] * (0.7 + speedNorm * 1.4));
        pArr.setY(i, pArr.getY(i) + dt * (0.45 - tsLife[i] * 0.55));
        pArr.setX(i, pArr.getX(i) + tsSide[i] * dt * 0.25);
      }
    }
    pArr.needsUpdate = true;
  }

  // Keep Horizon photorealistic during cruise (no cyan arcade bokeh orbs unless tornado overdrive!)
  sparkMat.opacity = isHorizon ? Math.max(0, state.tornadoCharge * 0.72) : Math.max(0, (speedNorm - 0.12) * 0.92);
  if (sparkMat.opacity > 0.01 && !REDUCED_MOTION) {
    const posAttr = sparkGeo.attributes.position;
    for (let i = 0; i < SPARK_COUNT; i++) {
      let z = posAttr.getZ(i) - dt * (12 + state.speed * 0.24) * sparkSpeeds[i];
      if (z < -7.5) {
        z = 7.5;
        posAttr.setX(i, (Math.random() - 0.5) * 5.6);
        posAttr.setY(i, 0.08 + Math.random() * 1.9);
      }
      posAttr.setZ(i, z);
    }
    posAttr.needsUpdate = true;
  }

  headPoolMat.opacity = isNight ? 0.58 + speedNorm * 0.25 : 0;
  headlightMat.opacity = isNight ? 0.78 + speedNorm * 0.22 : (isHorizon ? 0.35 + speedNorm * 0.25 : 0.22);
  beamMat.opacity = isNight ? 0.36 + speedNorm * 0.34 : 0;
  underglowMat.opacity = isNight ? 0.55 + state.tornadoCharge * 0.38 : 0;
  taillightMat.opacity = isNight ? 0.72 + speedNorm * 0.28 : (isHorizon ? 0.45 + speedNorm * 0.35 : 0.22);
  tailStreakMat.opacity = Math.max(0, (speedNorm - 0.12) * 0.85) * (isNight ? 1.0 : (isHorizon ? 0.3 : 0.45));
  if (isHorizon && !REDUCED_MOTION) {
    goldenDust.position.z = ((goldenDust.position.z - dt * (0.35 + state.speed * 0.18) + 8) % 16) - 8;
  }
  wingtipMat.uniforms.uTime.value = elapsed;
  wingtipMat.uniforms.uIntensity.value = Math.max(0, (speedNorm - 0.15) * 0.68 + state.tornadoCharge * 0.35);
  wingtipRibbons.visible = speedNorm > 0.12;

  // Gentle expanding turntable sonar pulse in showcase mode
  const pulseT = (elapsed * 0.42) % 1;
  pulseRing.scale.setScalar(1.8 + pulseT * 2.1);
  pulseRing.material.opacity = (1 - pulseT) * (1 - speedNorm * 0.9) * (isNight ? 0.30 : 0.16);

  tornadoLight.intensity = state.tornadoCharge * (0.85 + Math.sin(elapsed * 22) * 0.18);
  bloomPass.strength = THEMES[state.theme].bloomStrength + state.tornadoCharge * 0.14;
  haloRing.material.opacity = (1 - speedNorm * 0.8) * (state.theme === 'manga' ? 0.65 : 0.48);
  haloRing.rotation.z = elapsed * 0.14;

  // Cinema launch sweep (1.65s tail-to-nose hero reveal on first load)
  if (state.launchActive && !REDUCED_MOTION) {
    state.launchTime += dt;
    const u = Math.min(1, state.launchTime / 1.65);
    const e = 1 - Math.pow(1 - u, 3);
    const targetHero = getAspectScaledPreset('hero');
    const a = THREE.MathUtils.lerp(-1.45, Math.atan2(targetHero.pos.x, targetHero.pos.z), e);
    const r = THREE.MathUtils.lerp(targetHero.pos.length() * 1.18, targetHero.pos.length(), e);
    const y = THREE.MathUtils.lerp(0.68, targetHero.pos.y, e);
    camera.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    controls.target.copy(targetHero.target);
    camera.fov = THREE.MathUtils.lerp(44, targetHero.fov, e);
    camera.updateProjectionMatrix();
    if (u >= 1) state.launchActive = false;
  } else if (state.directorOn && !REDUCED_MOTION) {
    // Seamless 15-second multi-shot Director Cut choreography
    state.directorTime += dt;
    const loopT = state.directorTime % 15.0;
    let pA, pB, localU;
    if (loopT < 3.6) {
      localU = loopT / 3.6;
      pA = { pos: [1.55, 0.56, 4.10], t: [0, 0.34, 0.85], f: 38 };
      pB = { pos: [3.20, 0.62, 2.35], t: [0, 0.36, 0.65], f: 34 };
    } else if (loopT < 7.2) {
      localU = (loopT - 3.6) / 3.6;
      pA = { pos: [5.40, 0.72, 1.35], t: [0, 0.42, 0.15], f: 30 };
      pB = { pos: [5.40, 0.88, -1.65], t: [0, 0.44, -0.15], f: 30 };
    } else if (loopT < 11.2) {
      localU = (loopT - 7.2) / 4.0;
      pA = { pos: [3.10, 1.25, -4.15], t: [0, 0.48, -0.35], f: 36 };
      pB = { pos: [-3.40, 1.55, -3.95], t: [0, 0.48, 0.10], f: 38 };
    } else {
      localU = (loopT - 11.2) / 3.8;
      pA = { pos: [-3.80, 1.65, 3.60], t: [0, 0.44, 0.0], f: 36 };
      pB = { pos: [4.25, 1.48, 4.35], t: [0, 0.44, 0.0], f: 36 };
    }
    const e = localU * localU * (3 - 2 * localU);
    camera.position.set(
      THREE.MathUtils.lerp(pA.pos[0], pB.pos[0], e),
      THREE.MathUtils.lerp(pA.pos[1], pB.pos[1], e),
      THREE.MathUtils.lerp(pA.pos[2], pB.pos[2], e)
    );
    controls.target.set(
      THREE.MathUtils.lerp(pA.t[0], pB.t[0], e),
      THREE.MathUtils.lerp(pA.t[1], pB.t[1], e),
      THREE.MathUtils.lerp(pA.t[2], pB.t[2], e)
    );
    camera.fov = THREE.MathUtils.lerp(pA.f, pB.f, e);
    camera.updateProjectionMatrix();
  } else if (state.camTween) {
    // Camera tween interpolation (cubic ease-out)
    const tw = state.camTween;
    tw.elapsed += dt;
    const u = Math.min(1, tw.elapsed / tw.duration);
    const e = 1 - Math.pow(1 - u, 3);
    camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
    controls.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
    camera.fov = THREE.MathUtils.lerp(tw.fromFov, tw.toFov, e);
    camera.updateProjectionMatrix();
    if (u >= 1) state.camTween = null;
  } else if (state.autoOrbit && !REDUCED_MOTION) {
    const r = 5.45;
    const a = elapsed * 0.34;
    camera.position.x = Math.sin(a) * r;
    camera.position.z = Math.cos(a) * r;
    camera.position.y = 1.55 + Math.sin(a * 0.5) * 0.22;
  }

  // Gentle non-drifting cursor parallax on the car/turntable in static showcase mode
  controls.update();
  if (!state.camTween && !state.autoOrbit && !state.directorOn && !state.launchActive && !REDUCED_MOTION && state.mode === 'showcase') {
    const targetYaw = state.pointerX * 0.045;
    carRoot.rotation.y += (targetYaw - carRoot.rotation.y) * Math.min(1, dt * 4.0);
  } else if (carRoot.rotation.y !== 0) {
    carRoot.rotation.y *= Math.max(0, 1 - dt * 6.0);
  }
  if (state.tornadoCharge > 0.25 && !REDUCED_MOTION) {
    const amp = 0.014 * state.tornadoCharge;
    camera.position.x += (Math.random() - 0.5) * amp;
    camera.position.y += (Math.random() - 0.5) * amp;
  }

  // Bake static shadow map ONLY when model/theme/car-yaw meaningfully changes
  if (shadowDirty || Math.abs(carRoot.rotation.y - lastShadowYaw) > 0.025) {
    renderer.shadowMap.needsUpdate = true;
    shadowDirty = false;
    lastShadowYaw = carRoot.rotation.y;
  }

  // Fast-path direct render skips EffectComposer + 10-pass Bloom when bloom is negligible!
  if (bloomPass.strength <= 0.06 && state.tornadoCharge < 0.02) {
    renderer.render(scene, camera);
  } else {
    composer.render();
  }
  drawSpeedlines(elapsed, speedNorm);
  updateAudio(speedNorm);

  // Rolling FPS monitor in spec drawer
  fpsAcc += 1 / Math.max(dt, 0.001);
  fpsFrames += 1;
  fpsTimer += dt;
  if (fpsTimer >= 0.6) {
    specFpsEl.textContent = `${Math.round(fpsAcc / fpsFrames)} fps`;
    fpsAcc = 0; fpsFrames = 0; fpsTimer = 0;
  }
}

// Expose safe read-only debug hook for headless screenshot verification
window.__SHOWCASE__ = {
  setTheme: applyTheme,
  setMode: applyMode,
  setCamera: (preset) => goToCamera(preset, 0.01),
  setCameraInstant: (preset) => {
    const p = getAspectScaledPreset(preset);
    if (!p) return;
    state.camTween = null;
    state.autoOrbit = false;
    camera.position.copy(p.pos);
    controls.target.copy(p.target);
    camera.fov = p.fov;
    camera.updateProjectionMatrix();
    controls.update();
    syncCamButtons(preset);
  },
  setManga: toggleManga,
  setSpeedInstant: (val) => { state.speed = val; state.targetSpeed = val; },
  advanceWheelAngle: (rad) => { wheelAngle += rad; },
  setTornadoCharge: (val) => { state.tornadoCharge = val; },
  setQuality: (q) => {
    if (MODEL_PATHS[q]) {
      state.quality = q;
      const labels = {
        full: '原模 198 万面 · 4K WebP',
        hq:   '超清 129 万面 · 4K WebP',
        lite: '减面 49 万面 · 4K 贴图',
      };
      loadModelURL(MODEL_PATHS[q], labels[q]);
    }
  },
  getPerfInfo: () => ({
    dpr: currentDpr,
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    shadowAutoUpdate: renderer.shadowMap.autoUpdate,
    useDirectRender: bloomPass.strength <= 0.06 && state.tornadoCharge < 0.02,
  }),
  isLoaded: () => state.carLoaded,
  getStats: () => ({
    theme: state.theme,
    mode: state.mode,
    speed: state.speed,
    carLoaded: state.carLoaded,
    quality: state.quality,
    frontZ: state.frontZ,
    rearZ: state.rearZ,
  }),
};

// Boot with pixel-identical ultra-tight-error HQ WebP GLB (129万面 / 12.3MB) + Cache API!
loadModelURL(MODEL_PATHS.hq, '超清 129 万面 · 4K WebP');
animate();
