import * as THREE from 'three';

// ============================================================================
// Multi-Track JCJC 3D Parametric Spline System
// 3 Distinct Circuits:
//   1. jcjc     — Classic Figure-8 Overpass (balanced & iconic)
//   2. horizon  — Golden-Hour Coastal Highway (wide sweepers & sunset vista!)
//   3. hairpin  — Extreme Hairpin Gauntlet (tight chicanes & combo heaven!)
// Single source of truth for track mesh, physics curvature, AI, & minimap.
// ============================================================================

export const TRACK_WIDTH = 4.8;
export const LANE_OFFSET = 1.08;
export const SAMPLE_COUNT = 1200;

export const TRACK_DEFS = {
  jcjc: {
    id: 'jcjc',
    name: 'JCJC 立体杯',
    tag: '均衡 · 立交跳台',
    theme: 'night',
    points: [
      [  0, 0.0,   0], [  0, 0.0,  28], [  0, 0.0,  52], [ 16, 0.8,  70],
      [ 42, 2.4,  68], [ 58, 3.8,  48], [ 52, 5.2,  22], [ 26, 5.8,   6],
      [  0, 6.2,   0], [-28, 5.4,  -6], [-52, 3.2, -22], [-58, 1.4, -48],
      [-42, 0.4, -70], [-16, 0.0, -72], [ -2, 2.1, -56], [  0, 0.2, -32],
    ],
    // lane: -1 left, +1 right, 0 both
    boostPads: [
      { uStart: 0.04, uEnd: 0.075, lane: -1 },
      { uStart: 0.34, uEnd: 0.375, lane:  1 },
      { uStart: 0.56, uEnd: 0.595, lane: -1 },
      { uStart: 0.77, uEnd: 0.805, lane:  1 },
    ],
    jumpZones: [{ uStart: 0.875, uEnd: 0.905 }],
  },
  horizon: {
    id: 'horizon',
    name: '夕阳海岸线',
    tag: '高速 · 黄昏公路',
    theme: 'horizon',
    points: [
      [  0, 0.0,   0], [  0, 0.0,  40], [ 10, 0.4,  78], [ 42, 1.0,  96],
      [ 80, 1.4,  88], [104, 1.0,  56], [106, 0.4,  16], [ 94, 0.0, -26],
      [ 74, 0.2, -62], [ 46, 1.2, -88], [ 14, 2.2, -92], [-18, 1.6, -72],
      [-24, 0.6, -40], [-10, 0.1, -18],
    ],
    boostPads: [
      { uStart: 0.05, uEnd: 0.085, lane:  1 },
      { uStart: 0.24, uEnd: 0.275, lane: -1 },
      { uStart: 0.46, uEnd: 0.495, lane:  1 },
      { uStart: 0.68, uEnd: 0.715, lane: -1 },
      { uStart: 0.86, uEnd: 0.895, lane:  0 },
    ],
    jumpZones: [{ uStart: 0.60, uEnd: 0.625 }],
  },
  hairpin: {
    id: 'hairpin',
    name: '鬼哭发卡弯',
    tag: '极限 · 火星连击',
    theme: 'night',
    points: [
      [  0, 0.0,   0], [  0, 0.0,  36], [ 18, 0.4,  64], [ 48, 1.2,  58],
      [ 64, 2.2,  28], [ 42, 3.0,  -2], [ 58, 4.0, -34], [ 46, 4.6, -68],
      [ 12, 3.8, -84], [-22, 2.4, -74], [-54, 1.4, -78], [-70, 0.8, -48],
      [-50, 0.4, -22], [-20, 0.2, -46], [ -4, 0.1, -34],
    ],
    boostPads: [
      { uStart: 0.03, uEnd: 0.06,  lane:  1 },
      { uStart: 0.28, uEnd: 0.31,  lane: -1 },
      { uStart: 0.52, uEnd: 0.55,  lane:  1 },
      { uStart: 0.82, uEnd: 0.85,  lane: -1 },
    ],
    jumpZones: [{ uStart: 0.65, uEnd: 0.675 }],
  },
};

export function createTrackData(trackId = 'jcjc') {
  const def = TRACK_DEFS[trackId] || TRACK_DEFS.jcjc;
  const pts = def.points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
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

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const prev = samples[(i - 6 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const next = samples[(i + 6) % SAMPLE_COUNT];
    const ds = (12 / SAMPLE_COUNT) * length;
    const dTx = next.tangent.x - prev.tangent.x;
    const dTz = next.tangent.z - prev.tangent.z;
    const k = (dTx * samples[i].right.x + dTz * samples[i].right.z) / ds;
    samples[i].curvature = k;
    samples[i].bank = THREE.MathUtils.clamp(-k * 5.2, -0.34, 0.34);
  }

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
    const cosB = Math.cos(samples[i].bank);
    const sinB = Math.sin(samples[i].bank);
    const r0 = samples[i].right.clone();
    const n0 = samples[i].normal.clone();
    samples[i].right.copy(r0).multiplyScalar(cosB).addScaledVector(n0, sinB).normalize();
    samples[i].normal.copy(n0).multiplyScalar(cosB).addScaledVector(r0, -sinB).normalize();
  }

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

  // Strict lateral-overlap check matching visual chevron pad bounds (no lane=0 wildcard!)
  function isBoostAtU(u, lane = 0) {
    const padHalf = TRACK_WIDTH * 0.19; // matches visual single-lane width 0.38 * TRACK_WIDTH
    for (const z of def.boostPads) {
      if (u >= z.uStart && u <= z.uEnd) {
        if (z.lane === 0) return true;
        return Math.abs((lane - z.lane) * LANE_OFFSET) <= padHalf;
      }
    }
    return false;
  }

  function isJumpAtU(u) {
    for (const z of def.jumpZones) {
      if (u >= z.uStart && u <= z.uEnd) return true;
    }
    return false;
  }

  return {
    id: def.id,
    name: def.name,
    tag: def.tag,
    theme: def.theme,
    curve,
    length,
    samples,
    boostPads: def.boostPads,
    jumpZones: def.jumpZones,
    sampleAtS,
    isBoostAtU,
    isJumpAtU,
    bounds: { minX, maxX, minZ, maxZ },
  };
}

function makeTrackDeckTexture(theme) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');

  if (theme === 'horizon') {
    ctx.fillStyle = '#2B2E34';
    ctx.fillRect(0, 0, 512, 512);
    let s = 7;
    const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    for (let i = 0; i < 8000; i++) {
      const v = 28 + Math.floor(r() * 34);
      ctx.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
      ctx.fillRect(r() * 512, r() * 512, 2, 2);
    }
    ctx.fillStyle = 'rgba(235, 232, 222, 0.72)';
    ctx.fillRect(20, 0, 12, 512);
    ctx.fillRect(480, 0, 12, 512);
    ctx.fillStyle = 'rgba(232, 178, 68, 0.8)';
    for (let y = 0; y < 512; y += 64) ctx.fillRect(252, y + 10, 8, 34);
  } else {
    ctx.fillStyle = '#0D1E3F';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(72, 168, 255, 0.14)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(14, 86, 216, 0.28)';
    ctx.fillRect(58, 0, 182, 512);
    ctx.fillRect(272, 0, 182, 512);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    for (let y = 0; y < 512; y += 64) ctx.fillRect(252, y + 10, 8, 34);
    for (let y = 0; y < 512; y += 64) {
      ctx.fillStyle = (y / 64) % 2 === 0 ? '#E6202C' : '#F4F7FC';
      ctx.fillRect(0, y, 22, 64);
      ctx.fillRect(490, y, 22, 64);
    }
    ctx.fillStyle = '#24E4FF';
    ctx.fillRect(22, 0, 7, 512);
    ctx.fillRect(483, 0, 7, 512);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeChevronTex(color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = color;
  ctx.lineWidth = 24;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(28, 108); ctx.lineTo(128, 22); ctx.lineTo(228, 108);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildTrackMesh(track) {
  const group = new THREE.Group();
  const { samples, length, theme } = track;
  const isHorizon = theme === 'horizon';
  const halfW = TRACK_WIDTH * 0.5;
  const railH = isHorizon ? 0.42 : 0.54;
  const segs = 480;
  const step = SAMPLE_COUNT / segs;

  const deckVerts = [], deckUVs = [], deckIdx = [];
  const wallVerts = [], wallIdx = [];
  const underVerts = [], underIdx = [];

  for (let i = 0; i <= segs; i++) {
    const s = samples[Math.floor(i * step) % SAMPLE_COUNT];
    const vCoord = (i / segs) * (length / 10.5);
    const pL = s.pos.clone().addScaledVector(s.right, -halfW);
    const pR = s.pos.clone().addScaledVector(s.right, halfW);
    deckVerts.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
    deckUVs.push(0, vCoord, 1, vCoord);

    const pLT = pL.clone().addScaledVector(s.normal, railH);
    const pRT = pR.clone().addScaledVector(s.normal, railH);
    wallVerts.push(pL.x, pL.y, pL.z, pLT.x, pLT.y, pLT.z, pR.x, pR.y, pR.z, pRT.x, pRT.y, pRT.z);

    const pLB = pL.clone().addScaledVector(s.normal, -0.35);
    const pRB = pR.clone().addScaledVector(s.normal, -0.35);
    underVerts.push(pLB.x, pLB.y, pLB.z, pRB.x, pRB.y, pRB.z);

    if (i < segs) {
      const d = i * 2;
      deckIdx.push(d, d + 2, d + 1, d + 1, d + 2, d + 3);
      const w = i * 4;
      wallIdx.push(w, w + 1, w + 4, w + 1, w + 5, w + 4, w + 2, w + 6, w + 3, w + 3, w + 6, w + 7);
      underIdx.push(d, d + 1, d + 2, d + 1, d + 3, d + 2);
    }
  }

  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckVerts, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUVs, 2));
  deckGeo.setIndex(deckIdx);
  deckGeo.computeVertexNormals();
  group.add(new THREE.Mesh(deckGeo, new THREE.MeshStandardMaterial({
    map: makeTrackDeckTexture(theme),
    roughness: isHorizon ? 0.78 : 0.45,
    metalness: isHorizon ? 0.08 : 0.25,
    side: THREE.DoubleSide,
  })));

  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallVerts, 3));
  wallGeo.setIndex(wallIdx);
  wallGeo.computeVertexNormals();
  group.add(new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({
    color: isHorizon ? 0x9ca4ad : 0x0e56d8,
    emissive: isHorizon ? 0x000000 : 0x09358c,
    emissiveIntensity: isHorizon ? 0 : 0.55,
    roughness: 0.42,
    metalness: isHorizon ? 0.65 : 0.35,
    side: THREE.DoubleSide,
  })));

  // High-contrast red/white apex warning strips ONLY on genuinely lethal outer walls
  // (where entry at 36 m/s exceeds 85% of atomic limit load 56 -> |k| > 0.0367 -> calibrated |k| > 0.052)
  const DANGER_K = 0.052;
  const dangerVerts = [], dangerUVs = [], dangerIdx = [];
  let dQuad = 0;
  for (let i = 0; i < segs; i++) {
    const sA = samples[Math.floor(i * step) % SAMPLE_COUNT];
    const sB = samples[Math.floor((i + 1) * step) % SAMPLE_COUNT];
    const absK = Math.abs(sA.curvature);
    if (absK < DANGER_K) continue;
    const outerSign = sA.curvature > 0 ? -1 : 1; // matches physics.js scrapeSide (positive curvature bends +right, pushing car to -right)
    const pA0 = sA.pos.clone().addScaledVector(sA.right, outerSign * (halfW - 0.035)).addScaledVector(sA.normal, 0.06);
    const pA1 = pA0.clone().addScaledVector(sA.normal, railH - 0.04);
    const pB0 = sB.pos.clone().addScaledVector(sB.right, outerSign * (halfW - 0.035)).addScaledVector(sB.normal, 0.06);
    const pB1 = pB0.clone().addScaledVector(sB.normal, railH - 0.04);
    dangerVerts.push(pA0.x, pA0.y, pA0.z, pA1.x, pA1.y, pA1.z, pB0.x, pB0.y, pB0.z, pB1.x, pB1.y, pB1.z);
    const u0 = (i / 6), u1 = ((i + 1) / 6);
    dangerUVs.push(u0, 0, u0, 1, u1, 0, u1, 1);
    const b = dQuad * 4;
    dangerIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    dQuad++;
  }
  if (dQuad > 0) {
    const dc = document.createElement('canvas');
    dc.width = 128; dc.height = 64;
    const dctx = dc.getContext('2d');
    dctx.fillStyle = '#E6202C'; dctx.fillRect(0, 0, 128, 64);
    dctx.fillStyle = '#F2F5FA';
    dctx.beginPath(); dctx.moveTo(0, 64); dctx.lineTo(36, 0); dctx.lineTo(84, 0); dctx.lineTo(48, 64); dctx.closePath(); dctx.fill();
    const dTex = new THREE.CanvasTexture(dc);
    dTex.colorSpace = THREE.SRGBColorSpace;
    dTex.wrapS = THREE.RepeatWrapping; dTex.wrapT = THREE.ClampToEdgeWrapping;
    const dangerGeo = new THREE.BufferGeometry();
    dangerGeo.setAttribute('position', new THREE.Float32BufferAttribute(dangerVerts, 3));
    dangerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(dangerUVs, 2));
    dangerGeo.setIndex(dangerIdx);
    dangerGeo.computeVertexNormals();
    group.add(new THREE.Mesh(dangerGeo, new THREE.MeshBasicMaterial({ map: dTex, side: THREE.DoubleSide })));
  }

  const underGeo = new THREE.BufferGeometry();
  underGeo.setAttribute('position', new THREE.Float32BufferAttribute(underVerts, 3));
  underGeo.setIndex(underIdx);
  underGeo.computeVertexNormals();
  group.add(new THREE.Mesh(underGeo, new THREE.MeshBasicMaterial({ color: isHorizon ? 0x3b3530 : 0x091326, side: THREE.DoubleSide })));

  // Elevated support pillars
  const pillarMat = new THREE.MeshStandardMaterial({ color: isHorizon ? 0x5c5855 : 0x162544, roughness: 0.75, metalness: 0.3 });
  for (let i = 0; i < segs; i += 24) {
    const s = samples[Math.floor(i * step) % SAMPLE_COUNT];
    if (s.pos.y > 0.85) {
      const h = s.pos.y + 1.4;
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.55, h, 0.55), pillarMat);
      pil.position.set(s.pos.x, s.pos.y - h * 0.5 - 0.35, s.pos.z);
      group.add(pil);
    }
  }

  // Lane-specific glowing >>> boost chevron arrows (rewards A/D lane swapping!)
  const boostMat = new THREE.MeshBasicMaterial({
    map: makeChevronTex(isHorizon ? '#FFD12B' : '#24E4FF'),
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.94,
  });
  const padBaseMat = new THREE.Matrix4();
  for (const z of track.boostPads) {
    const width = z.lane === 0 ? TRACK_WIDTH * 0.74 : TRACK_WIDTH * 0.38;
    const xOff = z.lane === 0 ? 0 : z.lane * LANE_OFFSET;
    const padGeo = new THREE.PlaneGeometry(width, 1.25);
    padGeo.rotateX(Math.PI / 2); // lays flat on XZ deck with apex pointing +Z (forward +tangent)
    for (let k = 0; k < 5; k++) {
      const u = THREE.MathUtils.lerp(z.uStart, z.uEnd, k / 4);
      const s = track.sampleAtS(u * length);
      const pad = new THREE.Mesh(padGeo, boostMat);
      pad.quaternion.setFromRotationMatrix(padBaseMat.makeBasis(s.right, s.normal, s.tangent));
      pad.position.copy(s.pos).addScaledVector(s.right, xOff).addScaledVector(s.normal, 0.06);
      group.add(pad);
    }
  }

  // Jump ramp golden chevron strips
  const jumpMat = new THREE.MeshBasicMaterial({
    map: makeChevronTex('#FF9F1C'),
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const jumpGeo = new THREE.PlaneGeometry(TRACK_WIDTH * 0.80, 1.1);
  jumpGeo.rotateX(Math.PI / 2);
  for (const z of track.jumpZones) {
    for (let k = 0; k < 4; k++) {
      const u = THREE.MathUtils.lerp(z.uStart, z.uEnd, k / 3);
      const s = track.sampleAtS(u * length);
      const pad = new THREE.Mesh(jumpGeo, jumpMat);
      pad.quaternion.setFromRotationMatrix(padBaseMat.makeBasis(s.right, s.normal, s.tangent));
      pad.position.copy(s.pos).addScaledVector(s.normal, 0.065);
      group.add(pad);
    }
  }

  // Checkered Start / Finish Arch
  const s0 = track.sampleAtS(0);
  const arch = new THREE.Group();
  arch.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(s0.right, s0.normal, s0.tangent));
  arch.position.copy(s0.pos);

  const legMat = new THREE.MeshStandardMaterial({ color: isHorizon ? 0x3b3f47 : 0x162442, metalness: 0.6, roughness: 0.35 });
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
  const header = new THREE.Mesh(new THREE.BoxGeometry(TRACK_WIDTH + 1.2, 0.9, 0.48), new THREE.MeshBasicMaterial({ map: chkTex }));
  header.position.set(0, 4.15, 0);
  const finishStrip = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_WIDTH - 0.1, 1.35), new THREE.MeshBasicMaterial({ map: chkTex, side: THREE.DoubleSide }));
  finishStrip.rotation.x = -Math.PI / 2;
  finishStrip.position.set(0, 0.035, 0);
  const ledTop = new THREE.Mesh(new THREE.BoxGeometry(TRACK_WIDTH + 1.2, 0.14, 0.56), new THREE.MeshBasicMaterial({ color: 0xffd12b }));
  ledTop.position.set(0, 4.66, 0);
  arch.add(lLeg, rLeg, header, finishStrip, ledTop);
  group.add(arch);

  return group;
}
