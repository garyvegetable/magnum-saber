import * as THREE from 'three';
import { makeGlowSpriteTexture } from './fx.js';

// ============================================================================
// Living World Environments (Zero R3F / Zero Heavy Geospatial Deps!)
//   1. Sunset Coastal World (Horizon 2.0):
//      - Single-pass Rayleigh/Mie sky dome + moving FBM cirrus/cumulus clouds
//      - Animated shimmering GLSL Fresnel sunset ocean w/ sun specular path
//      - Layered atmospheric mountain ridge panorama
//      - Instanced coastal cliffs, palm trees, grandstands & golden dust motes
//   2. Night Stadium Arena (JCJC / Hairpin / Sky Loop 360°):
//      - Wet-sheen dark stadium floor + subtle grid
//      - Stadium floodlight towers with soft additive light-beam cones
//      - Grandstand crowd glow silhouettes + suspended neon ring + floating embers
// ============================================================================

function makePanoramaTex() {
  const W = 2048, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  const drawRange = (baseY, amp, top, bot, phase, hazeAlpha) => {
    const g = ctx.createLinearGradient(0, baseY - amp * 1.4, 0, H);
    g.addColorStop(0.0, top);
    g.addColorStop(0.55, bot);
    g.addColorStop(1.0, `rgba(216, 168, 134, ${hazeAlpha})`);
    ctx.fillStyle = g;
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
  drawRange(325, 195, 'rgba(138, 126, 158, 0.52)', 'rgba(202, 160, 140, 0.68)', 0.4, 0.88);
  drawRange(365, 165, 'rgba(98, 96, 126, 0.72)',  'rgba(148, 124, 120, 0.84)', 2.1, 0.94);
  drawRange(408, 118, 'rgba(68, 66, 78, 0.88)',   'rgba(86, 72, 66, 0.96)',    3.9, 1.0);
  drawRange(446, 74,  'rgba(48, 44, 42, 1.0)',    'rgba(58, 48, 40, 1.0)',     5.2, 1.0);
  // Seamless atmospheric mist melting mountain bases directly into sunset ocean horizon
  const mist = ctx.createLinearGradient(0, 390, 0, H);
  mist.addColorStop(0.0, 'rgba(216, 164, 132, 0.0)');
  mist.addColorStop(0.65, 'rgba(214, 164, 132, 0.55)');
  mist.addColorStop(1.0, 'rgba(214, 164, 132, 1.0)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, 390, W, H - 390);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function makeIslandTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#5D4C3B'; ctx.fillRect(0, 0, 512, 512);
  let s = 404; const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < 14000; i++) {
    const t = 48 + Math.floor(r() * 48);
    ctx.fillStyle = `rgb(${t + 22},${t + 10},${t - 6})`;
    ctx.fillRect(r() * 512, r() * 512, r() > 0.78 ? 4 : 2, r() > 0.78 ? 4 : 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(6, 6);
  return tex;
}

function makeLightBeamTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, 'rgba(130, 232, 255, 0.34)');
  g.addColorStop(0.35, 'rgba(36, 198, 255, 0.10)');
  g.addColorStop(1.0, 'rgba(14, 86, 216, 0.0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 256);
  return new THREE.CanvasTexture(c);
}

function makeCrowdTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0F1629';
  ctx.fillRect(0, 0, 256, 64);
  let s = 91;
  const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const palette = ['#FFD12B', '#24E4FF', '#FF4D5A', '#FFFFFF', '#4F8CFF'];
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = r() > 0.72 ? palette[Math.floor(r() * palette.length)] : 'rgba(180,200,235,0.28)';
    const x = r() * 256, y = 8 + r() * 52;
    ctx.fillRect(x, y, r() > 0.8 ? 3 : 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function buildLivingWorlds(scene) {
  const sunDir = new THREE.Vector3(-0.68, 0.16, -0.71).normalize();

  // ---- 1. Sunset Coastal World (Horizon 2.0) ----
  const horizonEnv = new THREE.Group();
  horizonEnv.visible = false;

  // Single-pass procedural sunset sky + moving layered clouds (zero R3F deps!)
  const skyUniforms = { uTime: { value: 0 }, uSunDir: { value: sunDir } };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(280, 40, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        varying vec3 vDir;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
        float noise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1,0)), u.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), u.x), u.y);
        }
        float fbm(vec2 p){
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.05; a *= 0.5; }
          return v;
        }
        void main() {
          float h = clamp(vDir.y, -0.1, 1.0);
          vec3 col = mix(vec3(0.99, 0.72, 0.46), vec3(0.55, 0.62, 0.78), smoothstep(0.0, 0.28, h));
          col = mix(col, vec3(0.09, 0.21, 0.44), smoothstep(0.20, 0.85, h));
          float sunDot = max(0.0, dot(vDir, uSunDir));
          col += vec3(1.0, 0.72, 0.34) * pow(sunDot, 7.0) * 0.55;
          col += vec3(1.0, 0.96, 0.82) * smoothstep(0.9965, 0.9993, sunDot) * 1.45;
          // Moving stylized golden-lit cumulus/cirrus cloud deck
          if (vDir.y > 0.03) {
            vec2 cuv = vDir.xz / (vDir.y + 0.16) * 1.15 + vec2(uTime * 0.014, uTime * 0.005);
            float cl = fbm(cuv);
            float mask = smoothstep(0.46, 0.76, cl) * smoothstep(0.03, 0.18, vDir.y) * smoothstep(0.92, 0.45, vDir.y);
            vec3 cloudCol = mix(vec3(0.66, 0.58, 0.68), vec3(1.0, 0.82, 0.56), pow(sunDot, 2.0) * 0.85 + 0.15);
            col = mix(col, cloudCol, mask * 0.72);
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  horizonEnv.add(skyDome);

  // Shimmering animated sunset ocean with Fresnel reflection + blazing sun path!
  const oceanUniforms = { uTime: { value: 0 }, uSunDir: { value: sunDir } };
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 600, 1, 1),
    new THREE.ShaderMaterial({
      uniforms: oceanUniforms,
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        varying vec3 vWorld;
        void main() {
          vec3 V = normalize(cameraPosition - vWorld);
          vec2 uv = vWorld.xz * 0.12;
          float w1 = sin(uv.x * 1.9 + uTime * 1.4 + sin(uv.y * 1.3) * 1.2);
          float w2 = cos(uv.y * 2.7 - uTime * 1.8 + uv.x * 0.8);
          float w3 = sin((uv.x + uv.y) * 4.2 + uTime * 2.5);
          vec3 N = normalize(vec3((w1 + w3 * 0.4) * 0.08, 1.0, (w2 + w3 * 0.35) * 0.08));
          float fres = pow(1.0 - max(0.0, dot(N, V)), 3.2);
          vec3 deep = vec3(0.06, 0.16, 0.28);
          vec3 skyRef = vec3(0.76, 0.56, 0.48);
          vec3 col = mix(deep, skyRef, clamp(fres * 1.15 + 0.12, 0.0, 1.0));
          vec3 H = normalize(uSunDir + V);
          float spec = pow(max(0.0, dot(N, H)), 140.0);
          float shimmer = pow(max(0.0, dot(N, H)), 18.0) * 0.25;
          col += vec3(1.0, 0.82, 0.46) * (spec * 1.8 + shimmer);
          float distFade = smoothstep(70.0, 265.0, length(vWorld.xz - cameraPosition.xz));
          col = mix(col, vec3(0.84, 0.64, 0.52), distFade);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -2.0;
  horizonEnv.add(ocean);

  // Coastal peninsula desert island inside the loop (textured sand/scrub!)
  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(84, 110, 2.2, 48),
    new THREE.MeshStandardMaterial({ map: makeIslandTex(), roughness: 0.96, metalness: 0.0 })
  );
  island.position.set(42, -2.05, 4);
  horizonEnv.add(island);

  // Layered distant coastal mountain silhouette cylinder (seated flush on ocean horizon!)
  const panoCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(265, 265, 86, 96, 1, true),
    new THREE.MeshBasicMaterial({
      map: makePanoramaTex(),
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
    })
  );
  panoCyl.position.y = 40;
  horizonEnv.add(panoCyl);

  // Instanced coastal palm trees with curved multi-frond crowns (zero flat umbrella cones!)
  const palmSpots = [];
  let pSeed = 2026;
  const pr = () => { pSeed = (pSeed * 16807) % 2147483647; return (pSeed - 1) / 2147483646; };
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + pr() * 0.14;
    const rad = 24 + pr() * 40;
    const x = 42 + Math.cos(a) * rad;
    const z = 4 + Math.sin(a) * rad;
    palmSpots.push({ x, z, h: 7.5 + pr() * 5.5, rot: pr() * Math.PI * 2 });
  }
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.36, 1.0, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.94 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmSpots.length);

  // Curved arched palm blade geometry
  const bladeGeo = new THREE.PlaneGeometry(0.95, 3.8, 1, 5);
  const bPos = bladeGeo.attributes.position;
  for (let vi = 0; vi < bPos.count; vi++) {
    const ty = (bPos.getY(vi) + 1.9) / 3.8; // 0 at stem -> 1 at tip
    bPos.setZ(vi, -Math.pow(ty, 1.8) * 1.45);
    bPos.setX(vi, bPos.getX(vi) * Math.sin(Math.min(1, ty) * Math.PI));
  }
  bladeGeo.rotateX(Math.PI / 2);
  bladeGeo.translate(0, 0, 1.85);
  bladeGeo.computeVertexNormals();
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x2c4b2a, roughness: 0.88, side: THREE.DoubleSide });
  const FRONDS_PER_PALM = 6;
  const fronds = new THREE.InstancedMesh(bladeGeo, frondMat, palmSpots.length * FRONDS_PER_PALM);
  const dummy = new THREE.Object3D();
  let fIdx = 0;
  palmSpots.forEach((p, i) => {
    dummy.position.set(p.x, -1.0 + p.h * 0.5, p.z);
    dummy.scale.set(1, p.h, 1);
    dummy.rotation.set(0.05 * Math.sin(p.rot), p.rot, 0.04 * Math.cos(p.rot));
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    const topX = p.x + Math.cos(p.rot) * 0.12;
    const topZ = p.z + Math.sin(p.rot) * 0.12;
    for (let f = 0; f < FRONDS_PER_PALM; f++) {
      dummy.position.set(topX, -1.0 + p.h, topZ);
      dummy.scale.set(1, 1, 0.88 + (f % 2) * 0.2);
      dummy.rotation.set(-0.22 - (f % 2) * 0.14, p.rot + (f / FRONDS_PER_PALM) * Math.PI * 2, 0);
      dummy.updateMatrix();
      fronds.setMatrixAt(fIdx++, dummy.matrix);
    }
  });
  horizonEnv.add(trunks, fronds);

  // Coastal festival grandstand bleachers set wider & framed cleanly
  const crowdMat = new THREE.MeshBasicMaterial({ map: makeCrowdTexture() });
  const standL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 5.2, 34), crowdMat);
  standL.position.set(-14.5, 1.8, 12);
  standL.rotation.z = -0.2;
  const standR = standL.clone();
  standR.position.x = 14.5;
  standR.rotation.z = 0.2;
  horizonEnv.add(standL, standR);

  // Golden sunlit dust motes
  const H_DUST_COUNT = 100;
  const hDustPos = new Float32Array(H_DUST_COUNT * 3);
  for (let i = 0; i < H_DUST_COUNT; i++) {
    hDustPos[i * 3 + 0] = (Math.random() - 0.5) * 200;
    hDustPos[i * 3 + 1] = 1.0 + Math.random() * 18.0;
    hDustPos[i * 3 + 2] = (Math.random() - 0.5) * 200;
  }
  const hDustGeo = new THREE.BufferGeometry();
  hDustGeo.setAttribute('position', new THREE.BufferAttribute(hDustPos, 3));
  const horizonDust = new THREE.Points(hDustGeo, new THREE.PointsMaterial({
    size: 0.45,
    map: makeGlowSpriteTexture('rgba(255,232,190,0.9)', 'rgba(255,198,128,0.45)', 'rgba(255,160,80,0)'),
    transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  horizonEnv.add(horizonDust);
  scene.add(horizonEnv);

  // ---- 2. Night Stadium Arena (JCJC / Hairpin / Sky Loop 360°) ----
  const nightEnv = new THREE.Group();
  const nightFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420),
    new THREE.MeshStandardMaterial({ color: 0x050c1b, roughness: 0.48, metalness: 0.35 })
  );
  nightFloor.rotation.x = -Math.PI / 2;
  nightFloor.position.y = -1.1;
  nightEnv.add(nightFloor);

  const gridHelper = new THREE.GridHelper(360, 72, 0x1a428a, 0x0d2148);
  gridHelper.position.y = -1.04;
  nightEnv.add(gridHelper);

  // Instanced stadium floodlight towers + glowing light heads + soft gradient beam cones!
  const TOWER_N = 14;
  const towerGeo = new THREE.BoxGeometry(1.1, 36, 1.1);
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x122244, roughness: 0.5, metalness: 0.65 });
  const headGeo = new THREE.BoxGeometry(4.8, 1.3, 0.8);
  const headMat = new THREE.MeshBasicMaterial({ color: 0x7ae2ff });
  const coneGeo = new THREE.ConeGeometry(18, 44, 16, 1, true);
  const coneMat = new THREE.MeshBasicMaterial({
    map: makeLightBeamTex(),
    transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const instTowers = new THREE.InstancedMesh(towerGeo, towerMat, TOWER_N);
  const instHeads = new THREE.InstancedMesh(headGeo, headMat, TOWER_N);
  const instCones = new THREE.InstancedMesh(coneGeo, coneMat, TOWER_N);
  for (let i = 0; i < TOWER_N; i++) {
    const a = (i / TOWER_N) * Math.PI * 2;
    const tx = Math.cos(a) * 124, tz = Math.sin(a) * 124;
    dummy.position.set(tx, 16.5, tz);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, -a + Math.PI / 2, 0);
    dummy.updateMatrix();
    instTowers.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 34.5, tz);
    dummy.lookAt(0, 4, 0);
    dummy.updateMatrix();
    instHeads.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx * 0.86, 17, tz * 0.86);
    dummy.rotation.set(0.32 * Math.sin(a), 0, -0.32 * Math.cos(a));
    dummy.updateMatrix();
    instCones.setMatrixAt(i, dummy.matrix);
  }
  nightEnv.add(instTowers, instHeads, instCones);

  // Night glowing start-straight grandstands (placed wide outside spiral loop x=0..14!)
  const nStandL = new THREE.Mesh(new THREE.BoxGeometry(3.0, 5.8, 38), crowdMat);
  nStandL.position.set(-24.0, 2.0, 8);
  nStandL.rotation.z = -0.2;
  const nStandR = nStandL.clone();
  nStandR.position.x = 32.0;
  nStandR.rotation.z = 0.2;
  nightEnv.add(nStandL, nStandR);

  // Overhead luminous stadium halo ring
  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(118, 0.75, 8, 96),
    new THREE.MeshBasicMaterial({ color: 0x24e4ff, transparent: true, opacity: 0.45 })
  );
  haloRing.rotation.x = Math.PI / 2;
  haloRing.position.y = 42;
  nightEnv.add(haloRing);

  // Floating stadium light embers
  const E_COUNT = 120;
  const ePos = new Float32Array(E_COUNT * 3);
  for (let i = 0; i < E_COUNT; i++) {
    ePos[i * 3 + 0] = (Math.random() - 0.5) * 200;
    ePos[i * 3 + 1] = 2 + Math.random() * 44;
    ePos[i * 3 + 2] = (Math.random() - 0.5) * 200;
  }
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
  const nightEmbers = new THREE.Points(eGeo, new THREE.PointsMaterial({
    size: 0.55,
    map: makeGlowSpriteTexture('rgba(160,238,255,0.95)', 'rgba(36,192,255,0.45)', 'rgba(14,86,216,0)'),
    transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  nightEnv.add(nightEmbers);
  scene.add(nightEnv);

  // ---- Build Baked PMREM Environment Maps (clearcoat car paint gleams!) ----
  function buildEnvMap(renderer, isHorizon) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const eScene = new THREE.Scene();
    eScene.background = new THREE.Color(isHorizon ? 0x62586c : 0x0a1633);
    const addPanel = (w, h, col, pos, look = [0, 0, 0]) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })
      );
      m.position.set(...pos);
      m.lookAt(...look);
      eScene.add(m);
    };
    if (isHorizon) {
      addPanel(40, 12, 0xffd599, [-24, 9, -22]);
      addPanel(32, 10, 0x9ac0f5, [22, 14, 18]);
      addPanel(50, 50, 0xffae73, [0, 22, 0]);
      addPanel(50, 50, 0x5c4b3b, [0, -10, 0]);
    } else {
      addPanel(32, 5, 0x26b8e8, [0, 16, 18]);
      addPanel(28, 5, 0xc8d8ee, [0, 18, -14]);
      addPanel(24, 5, 0x2c68cc, [-22, 10, 0]);
      addPanel(24, 5, 0xaa3044, [22, 10, 0]);
      addPanel(50, 50, 0x06122c, [0, -8, 0]);
    }
    const envTex = pmrem.fromScene(eScene, 0.03).texture;
    pmrem.dispose();
    return envTex;
  }

  let envMaps = null;

  return {
    initEnvMaps(renderer) {
      envMaps = {
        horizon: buildEnvMap(renderer, true),
        night: buildEnvMap(renderer, false),
      };
    },
    applyTheme(theme, sceneObj, hemi, keyLight, rimLight) {
      const isH = theme === 'horizon';
      nightEnv.visible = !isH;
      horizonEnv.visible = isH;
      if (envMaps) sceneObj.environment = isH ? envMaps.horizon : envMaps.night;
      if (isH) {
        sceneObj.background.setHex(0xd4a07e);
        sceneObj.fog.color.setHex(0xc99c80);
        sceneObj.fog.near = 75; sceneObj.fog.far = 290;
        hemi.color.setHex(0xb8d4f5); hemi.groundColor.setHex(0x524436); hemi.intensity = 1.05;
        keyLight.color.setHex(0xffd7a0); keyLight.intensity = 2.8; keyLight.position.set(-68, 22, -62);
        rimLight.color.setHex(0x9ac4f0); rimLight.intensity = 1.25;
      } else {
        sceneObj.background.setHex(0x050d1e);
        sceneObj.fog.color.setHex(0x050d1e);
        sceneObj.fog.near = 50; sceneObj.fog.far = 225;
        hemi.color.setHex(0xbcdbff); hemi.groundColor.setHex(0x284578); hemi.intensity = 1.15;
        keyLight.color.setHex(0xfff6e5); keyLight.intensity = 2.5; keyLight.position.set(38, 60, 32);
        rimLight.color.setHex(0x3ad9ff); rimLight.intensity = 1.65;
      }
    },
    update(t, isHorizon, reducedMotion) {
      skyUniforms.uTime.value = reducedMotion ? 0 : t;
      oceanUniforms.uTime.value = reducedMotion ? 0 : t;
      if (!reducedMotion) {
        if (isHorizon) horizonDust.rotation.y = t * 0.008;
        else nightEmbers.rotation.y = -t * 0.006;
      }
    },
  };
}
