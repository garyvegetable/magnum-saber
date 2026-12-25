import * as THREE from 'three';

// ============================================================================
// High-Craft Game VFX & Multi-Bus Procedural Web Audio DSP Engine
// - Hue-shifted Sonic Saber rival material (ZERO extra VRAM)
// - Grounded radial contact shadow
// - Diegetic car kit: twin afterburner exhausts, headlight beams, spoiler energy LED
// - 3D world-space velocity streak particles
// - 3D tire skid / scorch trail ribbon
// - Landing shockwave ring + dust burst (golden burst on Perfect Landing!)
// - Single-hue dynamic Magnum Tornado vortex
// - Multi-bus Web Audio DSP: 3-harmonic motor + gearbox whine + roller grind +
//   tire screech + wind rush + Doppler rival pass-by + toggleable synthwave stem!
// ============================================================================

export function makeGlowSpriteTexture(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,0.6)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, inner); g.addColorStop(0.35, mid); g.addColorStop(1.0, outer);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

let sharedShadowTex = null;
export function createContactShadowMesh(width = 2.05, length = 3.55, opacity = 0.56) {
  if (!sharedShadowTex) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 256);
    ctx.save(); ctx.scale(1, 2);
    const g = ctx.createRadialGradient(64, 64, 14, 64, 64, 60);
    g.addColorStop(0.0, 'rgba(2, 6, 14, 0.90)');
    g.addColorStop(0.55, 'rgba(2, 6, 14, 0.48)');
    g.addColorStop(1.0, 'rgba(2, 6, 14, 0.0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    ctx.restore();
    sharedShadowTex = new THREE.CanvasTexture(c);
  }
  const geo = new THREE.PlaneGeometry(width, length);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map: sharedShadowTex, transparent: true, opacity, depthWrite: false,
  }));
  mesh.renderOrder = 1;
  return mesh;
}

export function applySonicRivalTint(mat) {
  const cloned = mat.clone();
  cloned.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      #include <map_fragment>
      float isBlue = smoothstep(0.05, 0.25, diffuseColor.b - max(diffuseColor.r, diffuseColor.g) * 0.65);
      float isGreen = smoothstep(0.08, 0.28, diffuseColor.g - max(diffuseColor.r, diffuseColor.b) * 0.70);
      vec3 sonicRed = vec3(min(1.0, diffuseColor.b * 1.45 + 0.18), diffuseColor.g * 0.28 + 0.04, diffuseColor.r * 0.2);
      vec3 sonicGold = vec3(1.0, min(1.0, diffuseColor.g * 1.15), 0.06);
      diffuseColor.rgb = mix(diffuseColor.rgb, sonicRed, isBlue);
      diffuseColor.rgb = mix(diffuseColor.rgb, sonicGold, isGreen);
      `
    );
  };
  cloned.customProgramCacheKey = () => 'sonic-rival-tint-v1';
  return cloned;
}

// Diegetic car FX mounted right on Magnum Saber (rear exhaust cones, wing LED, headlight beams)
export function createCarAestheticKit(isRival = false) {
  const group = new THREE.Group();

  // Rear wing diegetic energy LED strip (shows charge directly on the spoiler!)
  const wingLedMat = new THREE.MeshBasicMaterial({ color: 0x24e4ff });
  const wingLed = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.055, 0.07), wingLedMat);
  wingLed.position.set(0, 0.76, -1.52);
  group.add(wingLed);

  // Twin rear afterburner exhaust cones
  const exGeo = new THREE.ConeGeometry(0.11, 0.95, 10);
  exGeo.rotateX(-Math.PI / 2);
  exGeo.translate(0, 0, -0.48);
  const exMat = new THREE.MeshBasicMaterial({
    color: isRival ? 0xff4d3b : 0x24e4ff,
    transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const exL = new THREE.Mesh(exGeo, exMat);
  exL.position.set(-0.28, 0.26, -1.56);
  const exR = exL.clone();
  exR.position.x = 0.28;
  group.add(exL, exR);

  // Twin headlight volumetric cones (visible on night / vertical loop circuits!)
  const beamGeo = new THREE.ConeGeometry(1.35, 9.5, 12, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  beamGeo.translate(0, 0, 4.75);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xe6f4ff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const beamL = new THREE.Mesh(beamGeo, beamMat);
  beamL.position.set(-0.42, 0.36, 1.38);
  const beamR = beamL.clone();
  beamR.position.x = 0.42;
  group.add(beamL, beamR);

  // Taillight glow pips
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2b38 });
  const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.05), tailMat);
  tailL.position.set(-0.48, 0.40, -1.54);
  const tailR = tailL.clone(); tailR.position.x = 0.48;
  group.add(tailL, tailR);

  return {
    group,
    update(t, energyNorm, boostNorm, isNight, inTornado, isBraking, hideBeams = false) {
      // Diegetic spoiler energy bar: pulses crisp gold when READY!
      if (inTornado) {
        wingLedMat.color.setHex(0x88f4ff);
        wingLed.scale.x = 1.0;
      } else if (energyNorm >= 1.0) {
        const pulse = Math.sin(t * 14) > 0;
        wingLedMat.color.setHex(pulse ? 0xffd12b : 0xffffff);
        wingLed.scale.x = 1.0;
      } else {
        wingLedMat.color.setHex(isRival ? 0xff5544 : 0x24e4ff);
        wingLed.scale.x = Math.max(0.08, energyNorm);
      }

      // Twin exhaust cones scale with boost/tornado
      const exOp = inTornado ? 0.92 : (boostNorm * 0.72);
      exMat.opacity = exOp;
      exMat.color.setHex(inTornado ? 0x62f0ff : (isRival ? 0xff623b : 0x28d6ff));
      const exLen = 0.55 + boostNorm * 1.1 + (inTornado ? 1.45 + Math.sin(t * 36) * 0.25 : 0);
      exL.scale.set(1, 1, exLen);
      exR.scale.set(1, 1, exLen);

      // Headlights softly glow in night arena (disabled in bumper cam so no white haze!)
      beamMat.opacity = (isNight && !hideBeams) ? (inTornado ? 0.08 : 0.05) : 0.0;
      // Brake light flare
      tailMat.color.setHex(isBraking ? 0xff7070 : 0xd91826);
    },
  };
}

const WHEEL_ORIG = [
  { x: -0.2422, y: 0.0845, z:  0.3468, side: -1 },
  { x:  0.2414, y: 0.0845, z:  0.3467, side:  1 },
  { x: -0.2423, y: 0.0845, z: -0.2791, side: -1 },
  { x:  0.2414, y: 0.0845, z: -0.2793, side:  1 },
];
const WHEEL_R_ORIG = 0.0842;

export function createWheelSpinGroup(scale, offX, offY, offZ, isRival = false) {
  const group = new THREE.Group();
  const baseColor = isRival ? new THREE.Vector3(0.85, 0.65, 0.04) : new THREE.Vector3(0.09, 0.72, 0.03);
  const hotColor  = isRival ? new THREE.Vector3(1.00, 0.90, 0.25) : new THREE.Vector3(0.32, 0.95, 0.12);

  const discs = WHEEL_ORIG.map((w) => {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uAngle: { value: 0 }, uBlur: { value: 0 }, uOpacity: { value: 0 },
        uBase: { value: baseColor }, uHot: { value: hotColor },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uAngle, uBlur, uOpacity;
        uniform vec3 uBase, uHot;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float a = atan(p.y, p.x) - uAngle;
          float sp = pow(cos(a * 10.0) * 0.5 + 0.5, mix(4.2, 1.5, uBlur));
          float tire = smoothstep(0.70, 0.74, r) * smoothstep(1.0, 0.94, r);
          float rim = smoothstep(0.11, 0.15, r) * smoothstep(0.73, 0.69, r);
          vec3 col = mix(vec3(0.02, 0.025, 0.03), mix(uBase, uHot, sp), rim * mix(0.28, 1.0, sp));
          col = mix(col, vec3(0.02, 0.024, 0.03), tire);
          float alpha = max(rim * mix(0.6, 0.92, sp), tire * 0.9) * uOpacity;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const m = new THREE.Mesh(new THREE.CircleGeometry(WHEEL_R_ORIG * scale, 32), mat);
    m.rotation.y = w.side > 0 ? Math.PI / 2 : -Math.PI / 2;
    m.position.set(w.x * scale - offX, w.y * scale - offY, w.z * scale - offZ);
    m.userData.side = w.side;
    group.add(m);
    return m;
  });

  return {
    group,
    update(angle, speedNorm) {
      const op = THREE.MathUtils.smoothstep(speedNorm, 0.08, 0.35);
      group.visible = op > 0.01;
      if (!group.visible) return;
      for (const d of discs) {
        d.material.uniforms.uAngle.value = angle * d.userData.side;
        d.material.uniforms.uBlur.value = speedNorm;
        d.material.uniforms.uOpacity.value = op;
      }
    },
  };
}

// Single-hue dynamic Tornado Vortex with ignition peak & dark fade tail
export function createTornadoVortex() {
  const group = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uTime, uIntensity;
      varying vec2 vUv;
      void main() {
        float flow = fract(vUv.x * 2.0 - uTime * 3.8);
        float pulse = smoothstep(0.0, 0.18, flow) * smoothstep(1.0, 0.42, flow);
        float endFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.58, vUv.x);
        vec3 col = mix(vec3(0.16, 0.84, 1.0), vec3(0.62, 0.78, 0.90), smoothstep(0.15, 0.92, vUv.x));
        gl_FragColor = vec4(col * mix(0.85, 1.9, uIntensity), pulse * endFade * uIntensity * 0.72);
      }
    `,
  });
  const ribbons = [];
  for (let i = 0; i < 5; i++) {
    const pts = [];
    const ph = (i / 5) * Math.PI * 2;
    for (let s = 0; s <= 40; s++) {
      const t = s / 40;
      const z = 1.9 - t * 6.0;
      const r = 0.95 + t * 1.15;
      const a = ph + t * Math.PI * 2.1;
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.max(0.15, 0.45 + Math.sin(a) * r * 0.45), z));
    }
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 44, 0.028, 6, false), mat);
    group.add(mesh); ribbons.push(mesh);
  }
  group.visible = false;

  return {
    group,
    update(t, phase) {
      if (phase <= 0.01) { group.visible = false; return; }
      group.visible = true;
      const attack = THREE.MathUtils.smoothstep(1 - phase, 0.0, 0.08);
      const peakFlare = Math.exp(-Math.pow(((1 - phase) - 0.06) / 0.09, 2)) * 0.35;
      const decay = THREE.MathUtils.smoothstep(phase, 0.0, 0.22);
      const env = Math.min(1.0, (0.72 * attack + peakFlare) * decay);
      mat.uniforms.uTime.value = t;
      mat.uniforms.uIntensity.value = env;
      group.scale.setScalar(0.92 + peakFlare * 0.35);
      ribbons.forEach((r, idx) => { r.rotation.z = t * (6.0 + idx * 0.2); });
    },
  };
}

// Color-escalating corner spark emitter (amber -> white -> gold combo!)
export function createSparkEmitter(count = 72) {
  const pos = new Float32Array(count * 3);
  const life = new Float32Array(count);
  const vel = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.24,
    map: makeGlowSpriteTexture('rgba(255,248,214,1)', 'rgba(255,180,50,0.85)', 'rgba(255,86,12,0)'),
    color: 0xffd27a,
    transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  let active = false;

  return {
    points,
    update(dt, emit, side = 1, combo = 0, originX = 0.72, originY = 0.22, originZ = 0.0) {
      if (emit) active = true;
      mat.opacity = emit ? 0.92 : Math.max(0, mat.opacity - dt * 4.2);
      mat.color.setHex(combo >= 4 ? 0xffe44d : (combo >= 2 ? 0xffffff : 0xffaa44));
      if (mat.opacity <= 0.02) { active = false; return; }
      const pAttr = geo.attributes.position;
      for (let i = 0; i < count; i++) {
        life[i] += dt * (2.5 + (i % 5) * 0.35);
        if (life[i] >= 1.0 && emit) {
          life[i] = 0;
          pos[i * 3 + 0] = originX * side + (Math.random() - 0.5) * 0.14;
          pos[i * 3 + 1] = originY + Math.random() * 0.12;
          pos[i * 3 + 2] = originZ + (Math.random() - 0.5) * 1.1;
          vel[i * 3 + 0] = -side * (0.6 + Math.random() * 1.3);
          vel[i * 3 + 1] = 0.8 + Math.random() * 1.9;
          vel[i * 3 + 2] = -(4.0 + Math.random() * 4.8);
        } else {
          pos[i * 3 + 0] += vel[i * 3 + 0] * dt;
          pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
          pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          vel[i * 3 + 1] -= 4.8 * dt;
        }
      }
      if (active) pAttr.needsUpdate = true;
    },
  };
}

// 3D world-space velocity streak lines flying around the player camera!
export function create3DSpeedStreaks(count = 90) {
  const pos = new Float32Array(count * 2 * 3);
  const meta = Array.from({ length: count }, () => ({
    x: (Math.random() - 0.5) * 18,
    y: 0.4 + Math.random() * 5.2,
    z: -10 + Math.random() * 34,
    len: 1.6 + Math.random() * 2.8,
  }));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0xbfeaff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;

  return {
    mesh: lines,
    update(dt, speedNorm, inTornado, carGroup, reducedMotion) {
      const targetOp = reducedMotion ? 0 : (inTornado ? 0.58 : Math.max(0, (speedNorm - 0.48) * 0.65));
      mat.opacity += (targetOp - mat.opacity) * Math.min(1, dt * 6);
      mat.color.setHex(inTornado ? 0x6ef2ff : 0xd8f3ff);
      lines.visible = mat.opacity > 0.02;
      if (!lines.visible) return;
      lines.position.copy(carGroup.position);
      lines.quaternion.copy(carGroup.quaternion);
      const attr = geo.attributes.position;
      const spd = (24 + speedNorm * 45 + (inTornado ? 28 : 0)) * dt;
      for (let i = 0; i < count; i++) {
        const m = meta[i];
        m.z -= spd;
        if (m.z < -12) {
          m.z = 16 + Math.random() * 14;
          const r = 2.8 + Math.random() * 8.0;
          const a = Math.random() * Math.PI * 2;
          m.x = Math.cos(a) * r;
          m.y = Math.max(0.25, 1.4 + Math.sin(a) * r * 0.45);
        }
        const i6 = i * 6;
        pos[i6] = m.x; pos[i6 + 1] = m.y; pos[i6 + 2] = m.z;
        pos[i6 + 3] = m.x; pos[i6 + 4] = m.y; pos[i6 + 5] = m.z + m.len * (inTornado ? 1.6 : 1.0);
      }
      attr.needsUpdate = true;
    },
  };
}

// 3D Tire Skid / Scorch Mark Ribbon (pooled circular buffer of flat deck quads!)
export function createTireTrailSystem(maxMarks = 180) {
  const geo = new THREE.PlaneGeometry(0.24, 1.35);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x0a0d14, transparent: true, opacity: 0.46, depthWrite: false, side: THREE.DoubleSide,
  });
  const inst = new THREE.InstancedMesh(geo, mat, maxMarks);
  inst.count = maxMarks;
  inst.frustumCulled = false;
  const zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < maxMarks; i++) inst.setMatrixAt(i, zeroM);
  let cursor = 0;
  let acc = 0;
  const m = new THREE.Matrix4();
  const bm = new THREE.Matrix4();
  const p = new THREE.Vector3();

  return {
    mesh: inst,
    clear() {
      for (let i = 0; i < maxMarks; i++) inst.setMatrixAt(i, zeroM);
      inst.instanceMatrix.needsUpdate = true;
      cursor = 0;
    },
    emit(dt, sample, lane, offsetZ, emitActive, isElectric = false) {
      if (!emitActive) { acc = 0; return; }
      acc += dt;
      if (acc < 0.025) return;
      acc = 0;
      mat.color.setHex(isElectric ? 0x1fd8ff : 0x0b0e14);
      mat.opacity = isElectric ? 0.34 : 0.48;
      bm.makeBasis(sample.right, sample.normal, sample.tangent);
      for (const wSide of [-0.52, 0.52]) {
        p.copy(sample.pos)
          .addScaledVector(sample.right, lane + wSide)
          .addScaledVector(sample.tangent, offsetZ)
          .addScaledVector(sample.normal, 0.028);
        m.makeTranslation(p.x, p.y, p.z).multiply(bm);
        inst.setMatrixAt(cursor, m);
        cursor = (cursor + 1) % maxMarks;
      }
      inst.instanceMatrix.needsUpdate = true;
    },
  };
}

// Expanding Landing Shockwave Ring (dust -> golden burst on Perfect Landing!)
export function createLandingShockwave() {
  const geo = new THREE.RingGeometry(0.6, 1.35, 32);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffd12b, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  let life = 0;
  let isPerfect = false;

  return {
    mesh,
    trigger(sample, lane, perfect) {
      isPerfect = perfect;
      life = 1.0;
      mat.color.setHex(perfect ? 0xffd12b : 0xd9cbb5);
      mesh.position.copy(sample.pos).addScaledVector(sample.right, lane).addScaledVector(sample.normal, 0.08);
      mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(sample.right, sample.normal, sample.tangent));
      mesh.scale.setScalar(0.5);
      mesh.visible = true;
    },
    update(dt) {
      if (life <= 0) return;
      life = Math.max(0, life - dt * (isPerfect ? 2.1 : 2.8));
      const p = 1 - life;
      mesh.scale.setScalar(0.6 + p * (isPerfect ? 4.2 : 2.6));
      mat.opacity = life * (isPerfect ? 0.9 : 0.45);
      if (life <= 0) mesh.visible = false;
    },
  };
}

// Reduced-motion-aware radial speedlines (subordinate framing layer)
export function createSpeedlines(canvas, reducedMotion = false) {
  const ctx = canvas.getContext('2d');
  const lines = Array.from({ length: 64 }, (_, i) => ({
    a: (i / 64) * Math.PI * 2 + (Math.random() - 0.5) * 0.05,
    thick: 0.7 + Math.random() * 1.8,
    phase: Math.random() * Math.PI * 2,
  }));
  let lastKey = '';

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lastKey = '';
  }
  resize();

  return {
    resize,
    draw(t, intensity, isTornado) {
      const w = window.innerWidth, h = window.innerHeight;
      const eff = reducedMotion ? Math.min(0.20, intensity * 0.30) : intensity;
      if (eff < 0.04) {
        if (lastKey !== 'empty') { ctx.clearRect(0, 0, w, h); lastKey = 'empty'; }
        return;
      }
      lastKey = 'anim';
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5, cy = h * 0.5;
      const maxR = Math.hypot(cx, cy) * 1.08;
      const colorPrefix = isTornado ? 'rgba(92, 228, 255, ' : 'rgba(130, 214, 248, ';
      for (const l of lines) {
        const pulse = reducedMotion ? 0.5 : Math.sin(t * 14 + l.phase) * 0.5 + 0.5;
        if (pulse > eff + 0.25) continue;
        const r0 = maxR * (0.58 - eff * 0.14 - pulse * 0.04);
        const spread = 0.0016 + l.thick * 0.0019;
        const alpha = eff * (0.14 + pulse * (isTornado ? 0.34 : 0.22));
        ctx.fillStyle = `${colorPrefix}${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(l.a) * r0, cy + Math.sin(l.a) * r0);
        ctx.lineTo(cx + Math.cos(l.a - spread) * maxR, cy + Math.sin(l.a - spread) * maxR);
        ctx.lineTo(cx + Math.cos(l.a + spread) * maxR, cy + Math.sin(l.a + spread) * maxR);
        ctx.closePath();
        ctx.fill();
      }
    },
  };
}

// Multi-Bus Procedural Web Audio DSP Engine (pure original synthesis, zero GPL!)
export function createRaceAudio() {
  let ctx = null;
  let sfxGain = null, masterGain = null;
  let motorA = null, motorB = null, motorWhine = null, motorFilter = null, motorGain = null;
  let windFilter = null, windGain = null;
  let scrapeFilter = null, scrapeGain = null;
  let screechFilter = null, screechGain = null;
  let enabled = false;
  let musicEnabled = false;
  let lastBeat = -1;
  let lastPassDist = 999;

  function makeNoiseBuffer(ac) {
    const len = ac.sampleRate * 2;
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function makeSoftClipCurve(amount = 14) {
    const n = 256;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    masterGain = ctx.createGain(); masterGain.gain.value = 0.85; masterGain.connect(ctx.destination);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 1; sfxGain.connect(masterGain);

    // 1. Electric Mini 4WD Motor Harmonic Bank + Gearbox Whine + Waveshaper Grit
    motorA = ctx.createOscillator(); motorA.type = 'sawtooth';
    motorB = ctx.createOscillator(); motorB.type = 'triangle';
    motorWhine = ctx.createOscillator(); motorWhine.type = 'sine';
    const shaper = ctx.createWaveShaper(); shaper.curve = makeSoftClipCurve(10);
    motorFilter = ctx.createBiquadFilter(); motorFilter.type = 'bandpass'; motorFilter.Q.value = 2.1;
    const whineGain = ctx.createGain(); whineGain.gain.value = 0.25;
    motorGain = ctx.createGain(); motorGain.gain.value = 0;
    motorA.connect(shaper); motorB.connect(shaper);
    shaper.connect(motorFilter); motorFilter.connect(motorGain);
    motorWhine.connect(whineGain); whineGain.connect(motorGain);
    motorGain.connect(masterGain);
    motorA.start(); motorB.start(); motorWhine.start();

    // 2. Looping white noise driving Wind Rush, Metallic Roller Grind, & Tire Screech
    const noiseBuf = makeNoiseBuffer(ctx);
    const startNoise = () => {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true; src.start(); return src;
    };
    windFilter = ctx.createBiquadFilter(); windFilter.type = 'lowpass'; windFilter.frequency.value = 320;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    startNoise().connect(windFilter); windFilter.connect(windGain); windGain.connect(masterGain);

    scrapeFilter = ctx.createBiquadFilter(); scrapeFilter.type = 'bandpass'; scrapeFilter.frequency.value = 2100; scrapeFilter.Q.value = 5.4;
    scrapeGain = ctx.createGain(); scrapeGain.gain.value = 0;
    startNoise().connect(scrapeFilter); scrapeFilter.connect(scrapeGain); scrapeGain.connect(masterGain);

    screechFilter = ctx.createBiquadFilter(); screechFilter.type = 'bandpass'; screechFilter.frequency.value = 1120; screechFilter.Q.value = 4.2;
    screechGain = ctx.createGain(); screechGain.gain.value = 0;
    startNoise().connect(screechFilter); screechFilter.connect(screechGain); screechGain.connect(masterGain);
    return true;
  }

  function scheduleTone(freq, dur = 0.12, vol = 0.08, type = 'triangle', offsetSec = 0, freqEnd = null) {
    if (!enabled || !ensure()) return;
    if (ctx.state === 'suspended') ctx.resume();
    const startAt = ctx.currentTime + offsetSec;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, startAt);
    if (freqEnd !== null) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startAt + dur);
    g.gain.setValueAtTime(vol, startAt);
    g.gain.exponentialRampToValueAtTime(0.001, startAt + dur);
    o.connect(g); g.connect(sfxGain);
    o.start(startAt); o.stop(startAt + dur + 0.01);
  }

  function tickMusic(raceTime, lap, inTornado) {
    if (!enabled || !musicEnabled || !ctx) return;
    const bpm = inTornado ? 156 : (lap >= 3 ? 148 : 138);
    const stepDur = 60 / bpm / 2; // 8th notes
    const idx = Math.floor(raceTime / stepDur);
    if (idx === lastBeat) return;
    lastBeat = idx;
    const bassNotes = [55, 55, 65.4, 55, 73.4, 73.4, 82.4, 65.4];
    scheduleTone(bassNotes[idx % 8], stepDur * 0.85, 0.045, 'sawtooth', 0);
    if (idx % 2 === 0) scheduleTone(110, 0.09, 0.055, 'sine', 0, 38); // punchy kick
    if (lap >= 2 || inTornado) {
      const arp = [440, 523.25, 659.25, 523.25, 587.33, 659.25, 783.99, 659.25];
      scheduleTone(arp[idx % 8] * (inTornado ? 1.25 : 1), stepDur * 0.6, 0.022, 'square', 0);
    }
  }

  return {
    setEnabled(val) {
      enabled = val;
      if (val && ensure() && ctx.state === 'suspended') ctx.resume();
      if (ctx) {
        const now = ctx.currentTime;
        if (!val) {
          motorGain.gain.setTargetAtTime(0, now, 0.04);
          windGain.gain.setTargetAtTime(0, now, 0.04);
          scrapeGain.gain.setTargetAtTime(0, now, 0.04);
          screechGain.gain.setTargetAtTime(0, now, 0.04);
        }
        sfxGain.gain.setTargetAtTime(val ? 1 : 0, now, 0.02);
      }
    },
    setMusicEnabled(val) { musicEnabled = val; lastBeat = -1; },
    isEnabled: () => enabled,
    isMusicEnabled: () => musicEnabled,
    updateContinuous(opts) {
      if (!enabled || !ctx || !motorGain) return;
      const now = ctx.currentTime;
      if (!opts.active) {
        motorGain.gain.setTargetAtTime(0, now, 0.08);
        windGain.gain.setTargetAtTime(0, now, 0.08);
        scrapeGain.gain.setTargetAtTime(0, now, 0.08);
        screechGain.gain.setTargetAtTime(0, now, 0.08);
        return;
      }
      const sn = opts.speedNorm;
      const f = (145 + sn * 660 + (opts.inTornado ? 210 : 0)) * (opts.motorPitch || 1);
      motorA.frequency.setTargetAtTime(f, now, 0.06);
      motorB.frequency.setTargetAtTime(f * 1.98, now, 0.06);
      motorWhine.frequency.setTargetAtTime(f * 4.2 * (opts.gearWhine || 1), now, 0.06);
      motorFilter.frequency.setTargetAtTime(420 + sn * 1950, now, 0.07);
      motorGain.gain.setTargetAtTime(0.022 + sn * 0.048, now, 0.07);

      // Wind rush intensifies dramatically on jumps & tornado
      windFilter.frequency.setTargetAtTime(260 + sn * 1800 + (opts.airborne ? 1100 : 0) + (opts.inTornado ? 750 : 0), now, 0.08);
      windGain.gain.setTargetAtTime(sn * 0.045 + (opts.airborne ? 0.035 : 0) + (opts.inTornado ? 0.04 : 0), now, 0.08);

      // Metallic guide-roller grind strictly while scraping
      scrapeFilter.frequency.setTargetAtTime(1650 + sn * 950, now, 0.05);
      scrapeGain.gain.setTargetAtTime(opts.scraping ? 0.055 : 0, now, 0.04);

      // Filtered tire screech scaled by lateral load
      const scLevel = (!opts.airborne && opts.latLoadNorm > 0.65) ? Math.min(1, (opts.latLoadNorm - 0.65) * 2.2) : 0;
      screechFilter.frequency.setTargetAtTime(980 + scLevel * 620, now, 0.05);
      screechGain.gain.setTargetAtTime(scLevel * 0.042, now, 0.05);

      // Doppler rival pass-by whoosh when crossing rival distance!
      const d = opts.rivalRelDist;
      if (Math.sign(d) !== Math.sign(lastPassDist) && Math.abs(d) < 5 && Math.abs(lastPassDist) < 12) {
        scheduleTone(520, 0.24, 0.06, 'sawtooth', 0, 180);
      }
      lastPassDist = d;

      tickMusic(opts.raceTime, opts.lap, opts.inTornado);
    },
    playCountdown(isGo) { scheduleTone(isGo ? 880 : 440, isGo ? 0.30 : 0.14, 0.09, 'square', 0); },
    playBoost() { scheduleTone(560, 0.18, 0.08, 'sawtooth', 0, 960); },
    playTornado() {
      scheduleTone(240, 0.38, 0.12, 'sawtooth', 0, 1080);
      scheduleTone(120, 0.45, 0.11, 'sine', 0.04, 42);
    },
    playLanding(perfect) {
      if (perfect) {
        scheduleTone(660, 0.16, 0.09, 'triangle', 0);
        scheduleTone(990, 0.24, 0.09, 'triangle', 0.06);
      } else {
        scheduleTone(135, 0.18, 0.10, 'sine', 0, 48);
      }
    },
    playCrash() { scheduleTone(150, 0.36, 0.14, 'sawtooth', 0, 42); },
    playLap() {
      scheduleTone(660, 0.14, 0.08, 'triangle', 0);
      scheduleTone(880, 0.20, 0.08, 'triangle', 0.09);
    },
    playFinish() {
      [523, 659, 784, 1046].forEach((f, i) => scheduleTone(f, 0.26, 0.09, 'triangle', i * 0.11));
    },
  };
}
