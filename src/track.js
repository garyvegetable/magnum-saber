import * as THREE from 'three';

// ============================================================================
// Zero-Singularity Bishop Frame (Parallel Transport) 3D Track System
// Supports vertical 360° loops, steep banked bowls, sculpted jump ramps,
// high-contrast apex danger curbs, & procedural PBR asphalt/rubber maps.
//
// 4 Circuits:
//   1. jcjc     — Classic Figure-8 Overpass (night stadium)
//   2. horizon  — Golden-Hour Coastal Highway 2.0 (sunset ocean, palms, bowl)
//   3. hairpin  — Extreme Hairpin Gauntlet (tight apexes & spark combo heaven)
//   4. spiral   — Sky Loop 360° (TRUE vertical loop with zero gimbal flip!)
// ============================================================================

export const TRACK_WIDTH = 5.0;
export const LANE_OFFSET = 1.12;
export const SAMPLE_COUNT = 1400;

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
    boostPads: [
      { uStart: 0.04, uEnd: 0.075, lane: -1 },
      { uStart: 0.34, uEnd: 0.375, lane:  1 },
      { uStart: 0.56, uEnd: 0.595, lane: -1 },
      { uStart: 0.77, uEnd: 0.805, lane:  1 },
    ],
    jumpZones: [{ uStart: 0.87, uEnd: 0.90 }],
    manualBanks: [],
  },
  horizon: {
    id: 'horizon',
    name: '夕阳海岸线',
    tag: '高速 · 海岸大碗弯',
    theme: 'horizon',
    points: [
      [  0, 0.0,   0], [  0, 0.0,  40], [ 10, 0.5,  78], [ 42, 1.4,  98],
      [ 80, 2.6,  88], [106, 2.2,  56], [108, 1.2,  16], [ 96, 0.2, -26],
      [ 74, 0.4, -62], [ 46, 2.2, -88], [ 14, 4.4, -92], [-18, 2.6, -72],
      [-24, 0.8, -40], [-10, 0.1, -18],
    ],
    boostPads: [
      { uStart: 0.05, uEnd: 0.085, lane:  1 },
      { uStart: 0.24, uEnd: 0.275, lane: -1 },
      { uStart: 0.46, uEnd: 0.495, lane:  1 },
      { uStart: 0.68, uEnd: 0.715, lane: -1 },
      { uStart: 0.86, uEnd: 0.895, lane:  0 },
    ],
    jumpZones: [{ uStart: 0.58, uEnd: 0.61 }],
    manualBanks: [{ uStart: 0.20, uEnd: 0.42, rad: 0.52 }], // sweeping banked coastal bowl!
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
    jumpZones: [{ uStart: 0.64, uEnd: 0.67 }],
    manualBanks: [],
  },
  spiral: {
    id: 'spiral',
    name: '苍穹大回环',
    tag: '绝技 · 360°倒悬',
    theme: 'night',
    // True vertical corkscrew loop (radius 18m, lateral helix shift 14m -> zero self-collision!)
    // Built procedurally inside createTrackData so curvature stays mathematically glassy smooth.
    isLoopCircuit: true,
    points: [],
    boostPads: [
      { uStart: 0.04, uEnd: 0.08, lane:  0 }, // entry accelerator before the 360 loop!
      { uStart: 0.40, uEnd: 0.435, lane:  1 },
      { uStart: 0.62, uEnd: 0.655, lane: -1 },
      { uStart: 0.84, uEnd: 0.875, lane:  0 },
    ],
    jumpZones: [{ uStart: 0.51, uEnd: 0.54 }],
    manualBanks: [{ uStart: 0.72, uEnd: 0.82, rad: -0.45 }],
  },
};

function buildSpiralPoints() {
  const pts = [];
  // Straight launch runway (0,0,0 -> 0,0,36)
  pts.push([0, 0, 0], [0, 0, 18], [0, 0, 36]);
  // True 360° vertical loop spiraling gently +X (zero overlap!)
  const R = 17.5;
  const loopSegs = 20;
  for (let i = 1; i <= loopSegs; i++) {
    const a = (i / loopSegs) * Math.PI * 2;
    const x = (i / loopSegs) * 14.0;
    const y = R * (1 - Math.cos(a));
    const z = 36 + R * Math.sin(a);
    pts.push([x, y, z]);
  }
  // High-speed exit straightaway + sweeping return viaduct back to (0,0,0)
  pts.push(
    [14, 0.2, 62], [14, 1.4, 88], [32, 3.0, 106], [62, 3.8, 100],
    [82, 2.8, 74], [82, 1.6, 34], [74, 0.8, -8], [56, 0.4, -44],
    [28, 0.2, -62], [4, 0.0, -48], [0, 0.0, -24]
  );
  return pts;
}

export function createTrackData(trackId = 'jcjc') {
  const def = TRACK_DEFS[trackId] || TRACK_DEFS.jcjc;
  const rawPts = def.isLoopCircuit ? buildSpiralPoints() : def.points;
  const pts = rawPts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  const length = curve.getLength();

  // Sample positions & unit tangents
  const posArr = new Array(SAMPLE_COUNT);
  const tanArr = new Array(SAMPLE_COUNT);
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const u = i / SAMPLE_COUNT;
    posArr[i] = curve.getPointAt(u);
    tanArr[i] = curve.getTangentAt(u).normalize();
  }

  // Sculpt physical raised jump ramps directly onto the spline positions
  // (so cars visibly launch off real lip ramps instead of flat magic decals!)
  for (const jz of def.jumpZones) {
    const span = jz.uEnd - jz.uStart;
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const u = i / SAMPLE_COUNT;
      if (u >= jz.uStart && u <= jz.uEnd) {
        const k = (u - jz.uStart) / span; // 0..1 smooth crest
        const bump = Math.sin(k * Math.PI) * 1.15;
        posArr[i].y += bump;
      }
    }
  }
  // Recompute smooth tangents after sculpting ramp lips
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const pPrev = posArr[(i - 2 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const pNext = posArr[(i + 2) % SAMPLE_COUNT];
    tanArr[i].subVectors(pNext, pPrev).normalize();
  }

  // --------------------------------------------------------------------------
  // ZERO-SINGULARITY BISHOP (PARALLEL TRANSPORT) FRAME + CLOSED-LOOP TWIST FIX
  // Never uses cross(worldUp, tangent) — handles 90° vertical & 180° inverted!
  // --------------------------------------------------------------------------
  const normals = new Array(SAMPLE_COUNT);
  const rights = new Array(SAMPLE_COUNT);

  // Start frame at u=0 (flat start straight pointing +Z, worldUp = +Y)
  const initT = tanArr[0];
  let n0 = new THREE.Vector3(0, 1, 0);
  n0.addScaledVector(initT, -n0.dot(initT)).normalize();
  let r0 = new THREE.Vector3().crossVectors(n0, initT).normalize(); // det([r, n, t]) = +1!
  normals[0] = n0.clone();
  rights[0] = r0.clone();

  const qStep = new THREE.Quaternion();
  for (let i = 1; i < SAMPLE_COUNT; i++) {
    qStep.setFromUnitVectors(tanArr[i - 1], tanArr[i]);
    const ni = normals[i - 1].clone().applyQuaternion(qStep);
    // Re-orthonormalize strictly against tangent
    ni.addScaledVector(tanArr[i], -ni.dot(tanArr[i])).normalize();
    const ri = new THREE.Vector3().crossVectors(ni, tanArr[i]).normalize();
    normals[i] = ni;
    rights[i] = ri;
  }

  // Compute loop closure twist error & distribute evenly along full circuit
  qStep.setFromUnitVectors(tanArr[SAMPLE_COUNT - 1], tanArr[0]);
  const endNClosed = normals[SAMPLE_COUNT - 1].clone().applyQuaternion(qStep);
  endNClosed.addScaledVector(tanArr[0], -endNClosed.dot(tanArr[0])).normalize();
  const cosTwist = THREE.MathUtils.clamp(endNClosed.dot(normals[0]), -1, 1);
  const sinTwist = new THREE.Vector3().crossVectors(endNClosed, normals[0]).dot(tanArr[0]);
  const totalTwist = Math.atan2(sinTwist, cosTwist);

  const qTwist = new THREE.Quaternion();
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const corr = totalTwist * (i / SAMPLE_COUNT);
    qTwist.setFromAxisAngle(tanArr[i], corr);
    normals[i].applyQuaternion(qTwist).normalize();
    rights[i].crossVectors(normals[i], tanArr[i]).normalize();
  }

  // Build samples with lateral signed curvature in the Bishop frame
  // (works cleanly on BOTH flat bends and vertical inverted loops!)
  const samples = new Array(SAMPLE_COUNT);
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    samples[i] = {
      u: i / SAMPLE_COUNT,
      s: (i / SAMPLE_COUNT) * length,
      pos: posArr[i],
      tangent: tanArr[i],
      right: rights[i],
      normal: normals[i],
      curvature: 0,
      pitchRate: 0,
      bank: 0,
      isInverted: normals[i].y < 0.0,
    };
  }

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const prev = samples[(i - 6 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const next = samples[(i + 6) % SAMPLE_COUNT];
    const ds = (12 / SAMPLE_COUNT) * length;
    const dT = new THREE.Vector3().subVectors(next.tangent, prev.tangent);
    // Project turning rate onto local RIGHT axis (lateral yaw) & local NORMAL axis (vertical loop G!)
    const kLat = dT.dot(samples[i].right) / ds;
    const kVert = dT.dot(samples[i].normal) / ds;
    samples[i].curvature = kLat;
    samples[i].pitchRate = kVert;

    // Gentle auto-banking + explicit manual banked bowl zones (zero bank twist during vertical loops!)
    const uprightness = Math.max(0, samples[i].normal.y);
    let b = THREE.MathUtils.clamp(-kLat * 5.8 * uprightness, -0.38, 0.38);
    if (def.manualBanks) {
      for (const mb of def.manualBanks) {
        if (samples[i].u >= mb.uStart && samples[i].u <= mb.uEnd) {
          const t = (samples[i].u - mb.uStart) / (mb.uEnd - mb.uStart);
          b += Math.sin(t * Math.PI) * mb.rad;
        }
      }
    }
    samples[i].bank = THREE.MathUtils.clamp(b, -0.72, 0.72);
  }

  // Smooth curvature & banking, then rotate Bishop right/normal cleanly by bank around tangent
  const smoothBank = new Float32Array(SAMPLE_COUNT);
  const smoothCurv = new Float32Array(SAMPLE_COUNT);
  const smoothPitch = new Float32Array(SAMPLE_COUNT);
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    let sb = 0, sk = 0, sp = 0;
    for (let o = -6; o <= 6; o++) {
      const s = samples[(i + o + SAMPLE_COUNT) % SAMPLE_COUNT];
      sb += s.bank; sk += s.curvature; sp += s.pitchRate;
    }
    smoothBank[i] = sb / 13;
    smoothCurv[i] = sk / 13;
    smoothPitch[i] = sp / 13;
  }

  const qBank = new THREE.Quaternion();
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    samples[i].bank = smoothBank[i];
    samples[i].curvature = smoothCurv[i];
    samples[i].pitchRate = smoothPitch[i];
    if (Math.abs(samples[i].bank) > 1e-4) {
      qBank.setFromAxisAngle(samples[i].tangent, samples[i].bank);
      samples[i].right.applyQuaternion(qBank).normalize();
      samples[i].normal.applyQuaternion(qBank).normalize();
    }
  }

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = -Infinity;
  for (const s of samples) {
    if (s.pos.x < minX) minX = s.pos.x;
    if (s.pos.x > maxX) maxX = s.pos.x;
    if (s.pos.z < minZ) minZ = s.pos.z;
    if (s.pos.z > maxZ) maxZ = s.pos.z;
    if (s.pos.y > maxY) maxY = s.pos.y;
  }

  function sampleAtS(dist) {
    const wrapped = ((dist % length) + length) % length;
    const f = (wrapped / length) * SAMPLE_COUNT;
    const i0 = Math.floor(f) % SAMPLE_COUNT;
    const i1 = (i0 + 1) % SAMPLE_COUNT;
    const t = f - Math.floor(f);
    const a = samples[i0];
    const b = samples[i1];
    const tangent = new THREE.Vector3().lerpVectors(a.tangent, b.tangent, t).normalize();
    const normal = new THREE.Vector3().lerpVectors(a.normal, b.normal, t).normalize();
    const right = new THREE.Vector3().crossVectors(normal, tangent).normalize();
    return {
      u: wrapped / length,
      pos: new THREE.Vector3().lerpVectors(a.pos, b.pos, t),
      tangent,
      right,
      normal,
      curvature: THREE.MathUtils.lerp(a.curvature, b.curvature, t),
      pitchRate: THREE.MathUtils.lerp(a.pitchRate, b.pitchRate, t),
      bank: THREE.MathUtils.lerp(a.bank, b.bank, t),
      isInverted: normal.y < 0,
    };
  }

  // Strict lateral-overlap check matching visual chevron pad bounds (no lane=0 wildcard!)
  function isBoostAtU(u, lane = 0) {
    const padHalf = TRACK_WIDTH * 0.19;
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

  function isJumpLipAtU(u) {
    for (const z of def.jumpZones) {
      const lipStart = z.uStart + (z.uEnd - z.uStart) * 0.42;
      if (u >= lipStart && u <= z.uEnd) return true;
    }
    return false;
  }

  return {
    id: def.id,
    name: def.name,
    tag: def.tag,
    theme: def.theme,
    isLoopCircuit: Boolean(def.isLoopCircuit),
    curve,
    length,
    samples,
    boostPads: def.boostPads,
    jumpZones: def.jumpZones,
    sampleAtS,
    isBoostAtU,
    isJumpAtU,
    isJumpLipAtU,
    bounds: { minX, maxX, minZ, maxZ, maxY },
  };
}

// Procedural PBR Track Texture Set: albedo + roughnessMap + bumpMap (with rubberized racing line!)
function makeTrackPBRTextures(theme) {
  const size = 512;
  const colC = document.createElement('canvas'); colC.width = colC.height = size;
  const rghC = document.createElement('canvas'); rghC.width = rghC.height = size;
  const bmpC = document.createElement('canvas'); bmpC.width = bmpC.height = size;
  const c = colC.getContext('2d');
  const rc = rghC.getContext('2d');
  const bc = bmpC.getContext('2d');

  let seed = theme === 'horizon' ? 7 : 42;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  if (theme === 'horizon') {
    c.fillStyle = '#2B2D33'; c.fillRect(0, 0, size, size);
    rc.fillStyle = '#CFCFCF'; rc.fillRect(0, 0, size, size); // matte asphalt ~0.81
    bc.fillStyle = '#808080'; bc.fillRect(0, 0, size, size);

    // Fine aggregate micro-grain across albedo + bump + roughness
    for (let i = 0; i < 16000; i++) {
      const x = rand() * size, y = rand() * size;
      const v = 26 + Math.floor(rand() * 38);
      c.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
      c.fillRect(x, y, 2, 2);
      const b = 95 + Math.floor(rand() * 68);
      bc.fillStyle = `rgb(${b},${b},${b})`;
      bc.fillRect(x, y, 2, 2);
    }

    // Subtle darkened glossy rubberized racing line along both lanes!
    [138, 374].forEach((cx) => {
      const rg = c.createLinearGradient(cx - 56, 0, cx + 56, 0);
      rg.addColorStop(0, 'rgba(10,11,14,0)');
      rg.addColorStop(0.5, 'rgba(10,11,14,0.34)');
      rg.addColorStop(1, 'rgba(10,11,14,0)');
      c.fillStyle = rg; c.fillRect(cx - 56, 0, 112, size);

      const rr = rc.createLinearGradient(cx - 56, 0, cx + 56, 0);
      rr.addColorStop(0, 'rgba(207,207,207,0)');
      rr.addColorStop(0.5, 'rgba(110,110,110,0.85)'); // slicker rubber catches sunset sheen!
      rr.addColorStop(1, 'rgba(207,207,207,0)');
      rc.fillStyle = rr; rc.fillRect(cx - 56, 0, 112, size);
    });

    // Edge rumble curbs + crisp white shoulder lines + golden dashed center
    for (let y = 0; y < size; y += 64) {
      c.fillStyle = (y / 64) % 2 === 0 ? '#D43832' : '#ECEAE4';
      c.fillRect(0, y, 20, 64);
      c.fillRect(size - 20, y, 20, 64);
    }
    c.fillStyle = 'rgba(242, 240, 234, 0.88)';
    c.fillRect(26, 0, 10, size);
    c.fillRect(size - 36, 0, 10, size);
    c.fillStyle = 'rgba(242, 188, 72, 0.92)';
    for (let y = 0; y < size; y += 64) c.fillRect(252, y + 10, 8, 36);
  } else {
    c.fillStyle = '#0D1E42'; c.fillRect(0, 0, size, size);
    rc.fillStyle = '#8C8C8C'; rc.fillRect(0, 0, size, size); // semi-gloss polycarbonate circuit deck
    bc.fillStyle = '#808080'; bc.fillRect(0, 0, size, size);

    c.strokeStyle = 'rgba(78, 178, 255, 0.16)'; c.lineWidth = 2;
    for (let i = 0; i <= size; i += 64) {
      c.beginPath(); c.moveTo(i, 0); c.lineTo(i, size); c.stroke();
      c.beginPath(); c.moveTo(0, i); c.lineTo(size, i); c.stroke();
      bc.strokeStyle = '#606060'; bc.lineWidth = 2;
      bc.beginPath(); bc.moveTo(0, i); bc.lineTo(size, i); bc.stroke();
    }
    // Dual blue racing channels with glossy wear track
    c.fillStyle = 'rgba(18, 92, 224, 0.30)';
    c.fillRect(58, 0, 182, size);
    c.fillRect(272, 0, 182, size);
    [149, 363].forEach((cx) => {
      const rr = rc.createLinearGradient(cx - 50, 0, cx + 50, 0);
      rr.addColorStop(0, 'rgba(140,140,140,0)');
      rr.addColorStop(0.5, 'rgba(65,65,65,0.85)');
      rr.addColorStop(1, 'rgba(140,140,140,0)');
      rc.fillStyle = rr; rc.fillRect(cx - 50, 0, 100, size);
    });

    c.fillStyle = 'rgba(255, 255, 255, 0.78)';
    for (let y = 0; y < size; y += 64) c.fillRect(252, y + 10, 8, 36);
    for (let y = 0; y < size; y += 64) {
      c.fillStyle = (y / 64) % 2 === 0 ? '#E6202C' : '#F4F7FC';
      c.fillRect(0, y, 22, 64);
      c.fillRect(size - 22, y, 22, 64);
    }
    c.fillStyle = '#24E4FF';
    c.fillRect(22, 0, 8, size);
    c.fillRect(size - 30, 0, 8, size);
  }

  const wrap = (cv, isSRGB) => {
    const tex = new THREE.CanvasTexture(cv);
    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  };
  return { map: wrap(colC, true), roughnessMap: wrap(rghC, false), bumpMap: wrap(bmpC, false) };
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
  const railH = isHorizon ? 0.44 : 0.56;
  const segs = 560;
  const step = SAMPLE_COUNT / segs;

  const deckVerts = [], deckUVs = [], deckIdx = [];
  const wallVerts = [], wallIdx = [];
  const underVerts = [], underIdx = [];
  const pTmp = new THREE.Vector3();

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

    const pLB = pL.clone().addScaledVector(s.normal, -0.40);
    const pRB = pR.clone().addScaledVector(s.normal, -0.40);
    underVerts.push(pLB.x, pLB.y, pLB.z, pRB.x, pRB.y, pRB.z);

    if (i < segs) {
      const d = i * 2;
      deckIdx.push(d, d + 2, d + 1, d + 1, d + 2, d + 3);
      const w = i * 4;
      wallIdx.push(w, w + 1, w + 4, w + 1, w + 5, w + 4, w + 2, w + 6, w + 3, w + 3, w + 6, w + 7);
      underIdx.push(d, d + 1, d + 2, d + 1, d + 3, d + 2);
    }
  }

  const pbr = makeTrackPBRTextures(theme);
  const deckGeo = new THREE.BufferGeometry();
  deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckVerts, 3));
  deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUVs, 2));
  deckGeo.setIndex(deckIdx);
  deckGeo.computeVertexNormals();
  group.add(new THREE.Mesh(deckGeo, new THREE.MeshStandardMaterial({
    map: pbr.map,
    roughnessMap: pbr.roughnessMap,
    bumpMap: pbr.bumpMap,
    bumpScale: isHorizon ? 0.04 : 0.015,
    roughness: 1.0,
    metalness: isHorizon ? 0.14 : 0.24,
    envMapIntensity: isHorizon ? 0.35 : 0.22,
    side: THREE.DoubleSide,
  })));

  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallVerts, 3));
  wallGeo.setIndex(wallIdx);
  wallGeo.computeVertexNormals();
  group.add(new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({
    color: isHorizon ? 0xb4bcc6 : 0x0e56d8,
    emissive: isHorizon ? 0x000000 : 0x0c3da4,
    emissiveIntensity: isHorizon ? 0 : 0.72,
    roughness: isHorizon ? 0.32 : 0.38,
    metalness: isHorizon ? 0.78 : 0.42,
    side: THREE.DoubleSide,
  })));

  // High-contrast red/white apex warning strips ONLY on genuinely lethal outer walls
  const DANGER_K = 0.052;
  const dangerVerts = [], dangerUVs = [], dangerIdx = [];
  let dQuad = 0;
  for (let i = 0; i < segs; i++) {
    const sA = samples[Math.floor(i * step) % SAMPLE_COUNT];
    const sB = samples[Math.floor((i + 1) * step) % SAMPLE_COUNT];
    if (Math.abs(sA.curvature) < DANGER_K) continue;
    const outerSign = sA.curvature > 0 ? -1 : 1;
    const pA0 = sA.pos.clone().addScaledVector(sA.right, outerSign * (halfW - 0.035)).addScaledVector(sA.normal, 0.06);
    const pA1 = pA0.clone().addScaledVector(sA.normal, railH - 0.04);
    const pB0 = sB.pos.clone().addScaledVector(sB.right, outerSign * (halfW - 0.035)).addScaledVector(sB.normal, 0.06);
    const pB1 = pB0.clone().addScaledVector(sB.normal, railH - 0.04);
    dangerVerts.push(pA0.x, pA0.y, pA0.z, pA1.x, pA1.y, pA1.z, pB0.x, pB0.y, pB0.z, pB1.x, pB1.y, pB1.z);
    const u0 = i / 6, u1 = (i + 1) / 6;
    dangerUVs.push(u0, 0, u0, 1, u1, 0, u1, 1);
    const b = dQuad * 4;
    dangerIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    dQuad++;
  }
  if (dQuad > 0) {
    const dc = document.createElement('canvas'); dc.width = 128; dc.height = 64;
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
  group.add(new THREE.Mesh(underGeo, new THREE.MeshStandardMaterial({
    color: isHorizon ? 0x47423e : 0x0a1732,
    roughness: 0.72,
    metalness: 0.28,
    side: THREE.DoubleSide,
  })));

  // Instanced elevated support pillars (skips inverted vertical loop crown!)
  const pillarPositions = [];
  for (let i = 0; i < segs; i += 20) {
    const s = samples[Math.floor(i * step) % SAMPLE_COUNT];
    if (s.normal.y > 0.7 && s.pos.y > 0.9) pillarPositions.push(s);
  }
  if (pillarPositions.length > 0) {
    const pGeo = new THREE.BoxGeometry(0.62, 1.0, 0.62);
    const pMat = new THREE.MeshStandardMaterial({ color: isHorizon ? 0x625d57 : 0x16294f, roughness: 0.72, metalness: 0.35 });
    const inst = new THREE.InstancedMesh(pGeo, pMat, pillarPositions.length);
    const dummy = new THREE.Object3D();
    pillarPositions.forEach((s, idx) => {
      const h = s.pos.y + 1.8;
      dummy.position.set(s.pos.x, s.pos.y - h * 0.5 - 0.4, s.pos.z);
      dummy.scale.set(1, h, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    });
    group.add(inst);
  }

  // Instanced Glowing Overhead Loop/Circuit Light Arches (dramatic speed reference!)
  const archNodes = [];
  for (let i = 0; i < segs; i += 26) {
    const s = samples[Math.floor(i * step) % SAMPLE_COUNT];
    if (track.isLoopCircuit || i % 52 === 0) archNodes.push(s);
  }
  if (archNodes.length > 0) {
    const archGeo = new THREE.TorusGeometry(halfW + 0.35, 0.08, 8, 24, Math.PI);
    const archMat = new THREE.MeshBasicMaterial({
      color: isHorizon ? 0xffe0a8 : 0x24e4ff,
      transparent: true,
      opacity: isHorizon ? 0.52 : 0.78,
    });
    const instArch = new THREE.InstancedMesh(archGeo, archMat, archNodes.length);
    const m = new THREE.Matrix4();
    const bm = new THREE.Matrix4();
    archNodes.forEach((s, idx) => {
      bm.makeBasis(s.right, s.normal, s.tangent);
      m.makeTranslation(s.pos.x, s.pos.y, s.pos.z).multiply(bm);
      instArch.setMatrixAt(idx, m);
    });
    group.add(instArch);
  }

  // Roadside Distance Marker Posts along edges (visceral parallax speed cues!)
  const bollardNodes = [];
  for (let i = 0; i < segs; i += 14) bollardNodes.push(samples[Math.floor(i * step) % SAMPLE_COUNT]);
  if (bollardNodes.length > 0) {
    const bGeo = new THREE.BoxGeometry(0.11, 0.75, 0.11);
    const bMat = new THREE.MeshBasicMaterial({ color: isHorizon ? 0xffc857 : 0x39e5ff });
    const instB = new THREE.InstancedMesh(bGeo, bMat, bollardNodes.length * 2);
    const m = new THREE.Matrix4();
    const bm = new THREE.Matrix4();
    let k = 0;
    for (const s of bollardNodes) {
      bm.makeBasis(s.right, s.normal, s.tangent);
      for (const side of [-1, 1]) {
        pTmp.copy(s.pos).addScaledVector(s.right, side * (halfW + 0.16)).addScaledVector(s.normal, 0.52);
        m.makeTranslation(pTmp.x, pTmp.y, pTmp.z).multiply(bm);
        instB.setMatrixAt(k++, m);
      }
    }
    group.add(instB);
  }

  // Lane-specific glowing >>> boost chevron arrows (PURE det=+1 basis!)
  const boostMat = new THREE.MeshBasicMaterial({
    map: makeChevronTex(isHorizon ? '#FFD12B' : '#24E4FF'),
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.96,
  });
  const padBaseMat = new THREE.Matrix4();
  for (const z of track.boostPads) {
    const width = z.lane === 0 ? TRACK_WIDTH * 0.74 : TRACK_WIDTH * 0.38;
    const xOff = z.lane === 0 ? 0 : z.lane * LANE_OFFSET;
    const padGeo = new THREE.PlaneGeometry(width, 1.3);
    padGeo.rotateX(Math.PI / 2);
    for (let k = 0; k < 5; k++) {
      const u = THREE.MathUtils.lerp(z.uStart, z.uEnd, k / 4);
      const s = track.sampleAtS(u * length);
      const pad = new THREE.Mesh(padGeo, boostMat);
      pad.quaternion.setFromRotationMatrix(padBaseMat.makeBasis(s.right, s.normal, s.tangent));
      pad.position.copy(s.pos).addScaledVector(s.right, xOff).addScaledVector(s.normal, 0.065);
      group.add(pad);
    }
  }

  // Sculpted Jump Ramp warning chevrons
  const jumpMat = new THREE.MeshBasicMaterial({
    map: makeChevronTex('#FF9F1C'),
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const jumpGeo = new THREE.PlaneGeometry(TRACK_WIDTH * 0.82, 1.15);
  jumpGeo.rotateX(Math.PI / 2);
  for (const z of track.jumpZones) {
    for (let k = 0; k < 5; k++) {
      const u = THREE.MathUtils.lerp(z.uStart, z.uEnd, k / 4);
      const s = track.sampleAtS(u * length);
      const pad = new THREE.Mesh(jumpGeo, jumpMat);
      pad.quaternion.setFromRotationMatrix(padBaseMat.makeBasis(s.right, s.normal, s.tangent));
      pad.position.copy(s.pos).addScaledVector(s.normal, 0.07);
      group.add(pad);
    }
  }

  // Checkered Start / Finish Arch
  const s0 = track.sampleAtS(0);
  const arch = new THREE.Group();
  arch.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(s0.right, s0.normal, s0.tangent));
  arch.position.copy(s0.pos);

  const legMat = new THREE.MeshStandardMaterial({ color: isHorizon ? 0x3b3f47 : 0x162442, metalness: 0.72, roughness: 0.30 });
  const lLeg = new THREE.Mesh(new THREE.BoxGeometry(0.46, 4.6, 0.46), legMat);
  lLeg.position.set(-halfW - 0.38, 2.3, 0);
  const rLeg = lLeg.clone();
  rLeg.position.x = halfW + 0.38;

  const chkCanvas = document.createElement('canvas'); chkCanvas.width = 512; chkCanvas.height = 96;
  const cx = chkCanvas.getContext('2d');
  for (let y = 0; y < 3; y++) {
    for (let x = 0; x < 16; x++) {
      cx.fillStyle = (x + y) % 2 === 0 ? '#FFFFFF' : '#0D111A';
      cx.fillRect(x * 32, y * 32, 32, 32);
    }
  }
  const chkTex = new THREE.CanvasTexture(chkCanvas); chkTex.colorSpace = THREE.SRGBColorSpace;
  const header = new THREE.Mesh(new THREE.BoxGeometry(TRACK_WIDTH + 1.3, 0.95, 0.50), new THREE.MeshBasicMaterial({ map: chkTex }));
  header.position.set(0, 4.35, 0);
  const finishStrip = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_WIDTH - 0.1, 1.4), new THREE.MeshBasicMaterial({ map: chkTex, side: THREE.DoubleSide }));
  finishStrip.rotation.x = -Math.PI / 2;
  finishStrip.position.set(0, 0.04, 0);
  const ledTop = new THREE.Mesh(new THREE.BoxGeometry(TRACK_WIDTH + 1.3, 0.16, 0.58), new THREE.MeshBasicMaterial({ color: 0xffd12b }));
  ledTop.position.set(0, 4.88, 0);
  arch.add(lLeg, rLeg, header, finishStrip, ledTop);
  group.add(arch);

  return group;
}
