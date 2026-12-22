import * as THREE from 'three';

// ============================================================================
// JCJC-Inspired 3D Closed Mini 4WD Track (Overpass + Banked Turns + Jump Ramp)
// Built on a smooth arc-length-sampled CatmullRomCurve3 so car alignment,
// curvature risk math, AI racing line, and minimap all share 1 source of truth.
// ============================================================================

export const TRACK_WIDTH = 4.6;
export const LANE_OFFSET = 1.05; // Two racing lanes: player vs Sonic rival
export const SAMPLE_COUNT = 1200;

export function createTrackData() {
  // Dramatic Figure-8-inspired circuit with overpass, high-speed sweepers,
  // tight hairpin (risk-reward!), jump ramp crest, and long start/finish straight.
  const pts = [
    new THREE.Vector3(  0,  0.0,   0),   // Start / finish straight
    new THREE.Vector3(  0,  0.0,  26),   // Straight acceleration zone
    new THREE.Vector3(  0,  0.0,  50),   // Entry to wide right banked sweeper
    new THREE.Vector3( 16,  0.8,  68),   // Climbing right turn
    new THREE.Vector3( 42,  2.4,  66),   // High banked ridge curve
    new THREE.Vector3( 58,  3.8,  46),   // Elevated apex
    new THREE.Vector3( 52,  5.2,  20),   // Overpass approach (boost pad!)
    new THREE.Vector3( 26,  5.8,   6),   // Bridge crossing over main straight
    new THREE.Vector3(  0,  6.2,   0),   // Overpass crown (looks down on start!)
    new THREE.Vector3(-28,  5.4,  -6),   // Descending sky sweep
    new THREE.Vector3(-52,  3.2, -22),   // Fast left kink
    new THREE.Vector3(-58,  1.4, -48),   // Tight lower hairpin (danger zone!)
    new THREE.Vector3(-42,  0.4, -70),   // Hairpin exit straight
    new THREE.Vector3(-16,  0.0, -72),   // Straightaway + jump ramp approach
    new THREE.Vector3( -2,  2.0, -56),   // Launch jump crest!
    new THREE.Vector3(  0,  0.2, -32),   // Landing chute into home straight
  ];

  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  const length = curve.getLength();
  const up = new THREE.Vector3(0, 1, 0);

  const samples = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const u = i / SAMPLE_COUNT;
    const pos = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(up, tangent).normalize();
    const normal = new THREE.Vector3().crossVectors(tangent, right).normalize();
    samples.push({ u, s: u * length, pos, tangent, right, normal, curvature: 0, bank: 0 });
  }

  // Compute signed horizontal curvature & smooth banking roll angle
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const prev = samples[(i - 6 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const next = samples[(i + 6) % SAMPLE_COUNT];
    const ds = (12 / SAMPLE_COUNT) * length;
    const dTx = next.tangent.x - prev.tangent.x;
    const dTz = next.tangent.z - prev.tangent.z;
    // Signed curvature: dot(dT/ds, right)
    const k = (dTx * samples[i].right.x + dTz * samples[i].right.z) / ds;
    samples[i].curvature = k;
    samples[i].bank = THREE.MathUtils.clamp(-k * 5.2, -0.34, 0.34);
  }

  // Light smoothing pass on curvature & bank so transitions feel silky
  const smoothBank = new Float32Array(SAMPLE_COUNT);
  const smoothCurv = new Float32Array(SAMPLE_COUNT);
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    let sb = 0, sk = 0;
    for (let o = -5; o <= 5; o++) {
      const s = samples[(i + o + SAMPLE_COUNT) % SAMPLE_COUNT];
      sb += s.bank;
      sk += s.curvature;
    }
    smoothBank[i] = sb / 11;
    smoothCurv[i] = sk / 11;
  }
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    samples[i].bank = smoothBank[i];
    samples[i].curvature = smoothCurv[i];
    // Update banked basis vectors
    const cosB = Math.cos(samples[i].bank);
    const sinB = Math.sin(samples[i].bank);
    const r0 = samples[i].right.clone();
    const n0 = samples[i].normal.clone();
    samples[i].right.copy(r0).multiplyScalar(cosB).addScaledVector(n0, sinB).normalize();
    samples[i].normal.copy(n0).multiplyScalar(cosB).addScaledVector(r0, -sinB).normalize();
  }

  // Feature zones (normalized track progress u ∈ [0, 1))
  const boostPads = [
    { uStart: 0.04, uEnd: 0.075 },
    { uStart: 0.35, uEnd: 0.385 },
    { uStart: 0.56, uEnd: 0.595 },
    { uStart: 0.77, uEnd: 0.805 },
  ];
  const jumpZones = [
    { uStart: 0.875, uEnd: 0.905 },
  ];

  // Bounds for crisp 2D minimap projection
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of samples) {
    if (s.pos.x < minX) minX = s.pos.x;
    if (s.pos.x > maxX) maxX = s.pos.x;
    if (s.pos.z < minZ) minZ = s.pos.z;
    if (s.pos.z > maxZ) maxZ = s.pos.z;
  }

  function sampleAtS(dist) {
    const wrapped = ((dist % length) + length) % length;
    const f = (wrapped / length) * SAMPLE_COUNT;
    const i0 = Math.floor(f) % SAMPLE_COUNT;
    const i1 = (i0 + 1) % SAMPLE_COUNT;
    const t = f - Math.floor(f);
    const a = samples[i0];
    const b = samples[i1];
    return {
      u: wrapped / length,
      pos: new THREE.Vector3().lerpVectors(a.pos, b.pos, t),
      tangent: new THREE.Vector3().lerpVectors(a.tangent, b.tangent, t).normalize(),
      right: new THREE.Vector3().lerpVectors(a.right, b.right, t).normalize(),
      normal: new THREE.Vector3().lerpVectors(a.normal, b.normal, t).normalize(),
      curvature: THREE.MathUtils.lerp(a.curvature, b.curvature, t),
      bank: THREE.MathUtils.lerp(a.bank, b.bank, t),
    };
  }

  function isInZone(u, zones) {
    for (const z of zones) {
      if (u >= z.uStart && u <= z.uEnd) return true;
    }
    return false;
  }

  return {
    curve,
    length,
    samples,
    boostPads,
    jumpZones,
    sampleAtS,
    isBoostAtU: (u) => isInZone(u, boostPads),
    isJumpAtU: (u) => isInZone(u, jumpZones),
    bounds: { minX, maxX, minZ, maxZ },
  };
}

function makeTrackDeckTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Deep JCJC midnight-cobalt racing deck
  ctx.fillStyle = '#0D1E3F';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle metallic grid
  ctx.strokeStyle = 'rgba(72, 168, 255, 0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
  }

  // Twin lane guide strips
  ctx.fillStyle = 'rgba(14, 86, 216, 0.28)';
  ctx.fillRect(60, 0, 178, 512);
  ctx.fillRect(274, 0, 178, 512);

  // Crisp center lane divider
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  for (let y = 0; y < 512; y += 64) {
    ctx.fillRect(252, y + 10, 8, 34);
  }

  // Outer red/white Tamiya racing shoulders
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? '#E6202C' : '#F4F7FC';
    ctx.fillRect(0, y, 24, 64);
    ctx.fillRect(488, y, 24, 64);
  }
  // Inner electric cyan trim
  ctx.fillStyle = '#24E4FF';
  ctx.fillRect(24, 0, 8, 512);
  ctx.fillRect(480, 0, 8, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function buildTrackMesh(track) {
  const group = new THREE.Group();
  const { samples, length } = track;
  const halfW = TRACK_WIDTH * 0.5;
  const railH = 0.52;
  const segs = 480;
  const step = SAMPLE_COUNT / segs;

  // 1. Extruded track deck strip
  const deckVerts = [];
  const deckUVs = [];
  const deckIdx = [];
  // 2. Left & right glowing guide walls
  const wallVerts = [];
  const wallIdx = [];
  // 3. Underside dark structural skirt
  const underVerts = [];
  const underIdx = [];

  for (let i = 0; i <= segs; i++) {
    const sIdx = Math.floor(i * step) % SAMPLE_COUNT;
    const s = samples[sIdx];
    const vCoord = (i / segs) * (length / 10.5);

    const pL = s.pos.clone().addScaledVector(s.right, -halfW);
    const pR = s.pos.clone().addScaledVector(s.right, halfW);
    deckVerts.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
    deckUVs.push(0, vCoord, 1, vCoord);

    const pLT = pL.clone().addScaledVector(s.normal, railH);
    const pRT = pR.clone().addScaledVector(s.normal, railH);
    wallVerts.push(
      pL.x, pL.y, pL.z, pLT.x, pLT.y, pLT.z,
      pR.x, pR.y, pR.z, pRT.x, pRT.y, pRT.z
    );

    const pLB = pL.clone().addScaledVector(s.normal, -0.35);
    const pRB = pR.clone().addScaledVector(s.normal, -0.35);
    underVerts.push(pLB.x, pLB.y, pLB.z, pRB.x, pRB.y, pRB.z);

    if (i < segs) {
      const d = i * 2;
      deckIdx.push(d, d + 2, d + 1, d + 1, d + 2, d + 3);

      const w = i * 4;
      // Left inner/outer wall (double-sided mat)
      wallIdx.push(w, w + 1, w + 4, w + 1, w + 5, w + 4);
      // Right wall
      wallIdx.push(w + 2, w + 6, w + 3, w + 3, w + 6, w + 7);

      // Structural underside slab
      underIdx.push(d, d + 1, d + 2, d + 1, d + 3, d + 2);
    }
  }

  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckVerts, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUVs, 2));
  deckGeo.setIndex(deckIdx);
  deckGeo.computeVertexNormals();
  const deckMat = new THREE.MeshStandardMaterial({
    map: makeTrackDeckTexture(),
    roughness: 0.45,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  group.add(deckMesh);

  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallVerts, 3));
  wallGeo.setIndex(wallIdx);
  wallGeo.computeVertexNormals();
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x0e56d8,
    emissive: 0x09358c,
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.4,
    side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(wallGeo, wallMat));

  const underGeo = new THREE.BufferGeometry();
  underGeo.setAttribute('position', new THREE.Float32BufferAttribute(underVerts, 3));
  underGeo.setIndex(underIdx);
  underGeo.computeVertexNormals();
  group.add(new THREE.Mesh(underGeo, new THREE.MeshBasicMaterial({ color: 0x091326, side: THREE.DoubleSide })));

  // 4. Elevated bridge support pillars under raised sections
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x162544, roughness: 0.7, metalness: 0.4 });
  for (let i = 0; i < segs; i += 24) {
    const s = samples[Math.floor(i * step) % SAMPLE_COUNT];
    if (s.pos.y > 0.9) {
      const h = s.pos.y + 1.2;
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.55, h, 0.55), pillarMat);
      pil.position.set(s.pos.x, s.pos.y - h * 0.5 - 0.35, s.pos.z);
      group.add(pil);
    }
  }

  // 5. Glowing boost pad chevrons (painted >>> arrow strips, zero blockiness!)
  const chevCanvas = document.createElement('canvas');
  chevCanvas.width = 256; chevCanvas.height = 128;
  const chCtx = chevCanvas.getContext('2d');
  chCtx.strokeStyle = '#24E4FF';
  chCtx.lineWidth = 22;
  chCtx.lineCap = 'round';
  chCtx.lineJoin = 'round';
  chCtx.beginPath();
  chCtx.moveTo(28, 108); chCtx.lineTo(128, 22); chCtx.lineTo(228, 108);
  chCtx.stroke();
  const boostTex = new THREE.CanvasTexture(chevCanvas);
  boostTex.colorSpace = THREE.SRGBColorSpace;
  const boostMat = new THREE.MeshBasicMaterial({
    map: boostTex,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.92,
  });
  for (const z of track.boostPads) {
    for (let k = 0; k < 5; k++) {
      const u = THREE.MathUtils.lerp(z.uStart, z.uEnd, k / 4);
      const s = track.sampleAtS(u * length);
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_WIDTH * 0.72, 1.35), boostMat);
      const m = new THREE.Matrix4().makeBasis(s.right, s.tangent, s.normal);
      pad.quaternion.setFromRotationMatrix(m);
      pad.position.copy(s.pos).addScaledVector(s.normal, 0.05);
      group.add(pad);
    }
  }

  // 6. Jump ramp caution chevron strips (gold!)
  const jCanvas = document.createElement('canvas');
  jCanvas.width = 256; jCanvas.height = 128;
  const jCtx = jCanvas.getContext('2d');
  jCtx.strokeStyle = '#FFD12B';
  jCtx.lineWidth = 22;
  jCtx.lineCap = 'round';
  jCtx.lineJoin = 'round';
  jCtx.beginPath();
  jCtx.moveTo(28, 108); jCtx.lineTo(128, 22); jCtx.lineTo(228, 108);
  jCtx.stroke();
  const jumpTex = new THREE.CanvasTexture(jCanvas);
  jumpTex.colorSpace = THREE.SRGBColorSpace;
  const jumpMat = new THREE.MeshBasicMaterial({
    map: jumpTex,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  for (const z of track.jumpZones) {
    for (let k = 0; k < 4; k++) {
      const u = THREE.MathUtils.lerp(z.uStart, z.uEnd, k / 3);
      const s = track.sampleAtS(u * length);
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_WIDTH * 0.78, 1.1), jumpMat);
      const m = new THREE.Matrix4().makeBasis(s.right, s.tangent, s.normal);
      pad.quaternion.setFromRotationMatrix(m);
      pad.position.copy(s.pos).addScaledVector(s.normal, 0.055);
      group.add(pad);
    }
  }

  // 7. Iconic Checkered Start / Finish Gantry Arch at s = 0
  const s0 = track.sampleAtS(0);
  const arch = new THREE.Group();
  const basis0 = new THREE.Matrix4().makeBasis(s0.right, s0.normal, s0.tangent);
  arch.quaternion.setFromRotationMatrix(basis0);
  arch.position.copy(s0.pos);

  const legMat = new THREE.MeshStandardMaterial({ color: 0x162442, metalness: 0.6, roughness: 0.35 });
  const lLeg = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.4, 0.42), legMat);
  lLeg.position.set(-halfW - 0.35, 2.2, 0);
  const rLeg = lLeg.clone();
  rLeg.position.x = halfW + 0.35;

  const chkCanvas = document.createElement('canvas');
  chkCanvas.width = 512; chkCanvas.height = 96;
  const cx = chkCanvas.getContext('2d');
  for (let y = 0; y < 3; y++) {
    for (let x = 0; x < 16; x++) {
      cx.fillStyle = (x + y) % 2 === 0 ? '#FFFFFF' : '#0D111A';
      cx.fillRect(x * 32, y * 32, 32, 32);
    }
  }
  const chkTex = new THREE.CanvasTexture(chkCanvas);
  chkTex.colorSpace = THREE.SRGBColorSpace;
  const header = new THREE.Mesh(
    new THREE.BoxGeometry(TRACK_WIDTH + 1.2, 0.9, 0.48),
    new THREE.MeshBasicMaterial({ map: chkTex })
  );
  header.position.set(0, 4.15, 0);

  const finishStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_WIDTH - 0.1, 1.35),
    new THREE.MeshBasicMaterial({ map: chkTex, side: THREE.DoubleSide })
  );
  finishStrip.rotation.x = -Math.PI / 2;
  finishStrip.position.set(0, 0.035, 0);

  const ledTop = new THREE.Mesh(
    new THREE.BoxGeometry(TRACK_WIDTH + 1.2, 0.14, 0.56),
    new THREE.MeshBasicMaterial({ color: 0xffd12b })
  );
  ledTop.position.set(0, 4.66, 0);
  arch.add(lLeg, rLeg, header, finishStrip, ledTop);
  group.add(arch);

  return group;
}
