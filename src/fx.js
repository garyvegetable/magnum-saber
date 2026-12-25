import * as THREE from 'three';

// ============================================================================
// Shared Game VFX & Audio Module
// - Hue-shifted Sonic Saber rival material (ZERO extra GPU VRAM!)
// - Grounded radial contact shadow (eliminates floating cars)
// - 4-wheel high-RPM motion-blur spin discs
// - Guide-roller corner sparks & single-hue dynamic Magnum Tornado vortex
// - Reduced-motion-aware dirty-checked radial speedlines canvas
// - Web Audio motor & ctx.currentTime-scheduled SFX (zero setTimeout jitter!)
// ============================================================================

export function makeGlowSpriteTexture(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,255,255,0.6)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, inner);
  g.addColorStop(0.35, mid);
  g.addColorStop(1.0, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

let sharedShadowTex = null;
export function createContactShadowMesh(width = 2.05, length = 3.55, opacity = 0.56) {
  if (!sharedShadowTex) {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 256);
    ctx.save();
    ctx.scale(1, 2);
    const g = ctx.createRadialGradient(64, 64, 14, 64, 64, 60);
    g.addColorStop(0.0, 'rgba(2, 6, 14, 0.88)');
    g.addColorStop(0.55, 'rgba(2, 6, 14, 0.48)');
    g.addColorStop(1.0, 'rgba(2, 6, 14, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    ctx.restore();
    sharedShadowTex = new THREE.CanvasTexture(c);
  }
  const geo = new THREE.PlaneGeometry(width, length);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: sharedShadowTex,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;
  return mesh;
}

// Re-colors Magnum Saber's cobalt-blue/crimson livery into Sonic Saber Crimson/Gold
// directly inside the fragment shader — ZERO duplicate textures, 0 extra VRAM!
export function applySonicRivalTint(mat) {
  const cloned = mat.clone();
  cloned.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      #include <map_fragment>
      // Detect blue arrow panels -> shift to blazing Sonic crimson-gold
      float isBlue = smoothstep(0.05, 0.25, diffuseColor.b - max(diffuseColor.r, diffuseColor.g) * 0.65);
      // Detect lime green rims -> shift to bright racing yellow-gold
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
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uAngle: { value: 0 },
        uBlur: { value: 0 },
        uOpacity: { value: 0 },
        uBase: { value: baseColor },
        uHot: { value: hotColor },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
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

// Single dominant hue (electric cobalt-cyan) + desaturated pale ice tail,
// shaped with dynamic anticipation -> peak -> transparent fade envelope (Riot VFX rules).
export function createTornadoVortex() {
  const group = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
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
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform float uTime, uIntensity;
      varying vec2 vUv;
      void main() {
        float flow = fract(vUv.x * 2.0 - uTime * 3.8);
        float pulse = smoothstep(0.0, 0.18, flow) * smoothstep(1.0, 0.42, flow);
        float endFade = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.58, vUv.x);
        // Dominant electric cyan core tapering to low-saturation pale sky-ice tail (no competing gold!)
        vec3 core = vec3(0.16, 0.84, 1.0);
        vec3 tail = vec3(0.58, 0.72, 0.86);
        vec3 col = mix(core, tail, smoothstep(0.15, 0.92, vUv.x));
        float alpha = pulse * endFade * uIntensity * 0.68;
        gl_FragColor = vec4(col * mix(0.65, 1.35, uIntensity), alpha);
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
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 44, 0.025, 6, false), mat);
    group.add(mesh);
    ribbons.push(mesh);
  }
  group.visible = false;

  return {
    group,
    // phase: remaining/total in [0..1] (1 = ignition peak, 0 = ended)
    update(t, phase) {
      if (phase <= 0.01) {
        group.visible = false;
        return;
      }
      group.visible = true;
      // Sharp ignition peak (first ~12%), steady flow, crisp dark fade-out (last ~20%)
      const attack = THREE.MathUtils.smoothstep(1 - phase, 0.0, 0.08);
      const peakFlare = Math.exp(-Math.pow(((1 - phase) - 0.06) / 0.09, 2)) * 0.35;
      const decay = THREE.MathUtils.smoothstep(phase, 0.0, 0.22);
      const env = Math.min(1.0, (0.72 * attack + peakFlare) * decay);
      mat.uniforms.uTime.value = t;
      mat.uniforms.uIntensity.value = env;
      const scalePop = 0.92 + peakFlare * 0.35;
      group.scale.setScalar(scalePop);
      ribbons.forEach((r, idx) => { r.rotation.z = t * (6.0 + idx * 0.2); });
    },
  };
}

export function createSparkEmitter(count = 70) {
  const pos = new Float32Array(count * 3);
  const life = new Float32Array(count);
  const vel = new Float32Array(count * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.22,
    map: makeGlowSpriteTexture('rgba(255,244,196,1)', 'rgba(255,176,48,0.82)', 'rgba(255,86,12,0)'),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  let active = false;

  return {
    points,
    update(dt, emit, side = 1, originX = 0.72, originY = 0.22, originZ = 0.0) {
      if (emit) active = true;
      mat.opacity = emit ? 0.88 : Math.max(0, mat.opacity - dt * 4.2);
      if (mat.opacity <= 0.02) {
        active = false;
        return;
      }
      const pAttr = geo.attributes.position;
      for (let i = 0; i < count; i++) {
        life[i] += dt * (2.5 + (i % 5) * 0.35);
        if (life[i] >= 1.0 && emit) {
          life[i] = 0;
          pos[i * 3 + 0] = originX * side + (Math.random() - 0.5) * 0.14;
          pos[i * 3 + 1] = originY + Math.random() * 0.12;
          pos[i * 3 + 2] = originZ + (Math.random() - 0.5) * 1.1;
          vel[i * 3 + 0] = -side * (0.6 + Math.random() * 1.2);
          vel[i * 3 + 1] = 0.8 + Math.random() * 1.8;
          vel[i * 3 + 2] = -(3.8 + Math.random() * 4.5);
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
      const w = window.innerWidth;
      const h = window.innerHeight;
      const eff = reducedMotion ? Math.min(0.22, intensity * 0.35) : intensity;
      if (eff < 0.04) {
        if (lastKey !== 'empty') {
          ctx.clearRect(0, 0, w, h);
          lastKey = 'empty';
        }
        return;
      }
      lastKey = 'anim';
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5;
      const cy = h * 0.5;
      const maxR = Math.hypot(cx, cy) * 1.08;
      // Kept subordinate to HUD/turn-warn/callout (single dominant cyan-ice cue)
      const colorPrefix = isTornado ? 'rgba(92, 228, 255, ' : 'rgba(130, 214, 248, ';
      for (const l of lines) {
        const pulse = reducedMotion ? 0.5 : Math.sin(t * 14 + l.phase) * 0.5 + 0.5;
        if (pulse > eff + 0.25) continue;
        const r0 = maxR * (0.56 - eff * 0.14 - pulse * 0.04);
        const spread = 0.0018 + l.thick * 0.0020;
        const alpha = eff * (0.18 + pulse * (isTornado ? 0.42 : 0.26));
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

export function createRaceAudio() {
  let ctx = null;
  let motorA = null, motorB = null, motorGain = null, motorFilter = null;
  let sfxGain = null;
  let enabled = false;

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    sfxGain = ctx.createGain();
    sfxGain.gain.value = 1;
    sfxGain.connect(ctx.destination);

    motorA = ctx.createOscillator();
    motorB = ctx.createOscillator();
    motorA.type = 'sawtooth';
    motorB.type = 'triangle';
    motorFilter = ctx.createBiquadFilter();
    motorFilter.type = 'bandpass';
    motorFilter.Q.value = 2.4;
    motorGain = ctx.createGain();
    motorGain.gain.value = 0;
    motorA.connect(motorFilter);
    motorB.connect(motorFilter);
    motorFilter.connect(motorGain);
    motorGain.connect(ctx.destination);
    motorA.start();
    motorB.start();
    return true;
  }

  // Exact Web Audio timeline scheduling — zero setTimeout drift or post-mute leaks!
  function scheduleTone(freq, dur = 0.12, vol = 0.08, type = 'triangle', offsetSec = 0) {
    if (!enabled || !ensure()) return;
    if (ctx.state === 'suspended') ctx.resume();
    const startAt = ctx.currentTime + offsetSec;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, startAt);
    g.gain.setValueAtTime(vol, startAt);
    g.gain.exponentialRampToValueAtTime(0.001, startAt + dur);
    o.connect(g);
    g.connect(sfxGain);
    o.start(startAt);
    o.stop(startAt + dur + 0.01);
  }

  return {
    setEnabled(val) {
      enabled = val;
      if (val && ensure() && ctx.state === 'suspended') ctx.resume();
      if (ctx) {
        const now = ctx.currentTime;
        if (motorGain) motorGain.gain.setTargetAtTime(val ? motorGain.gain.value : 0, now, 0.05);
        if (sfxGain) sfxGain.gain.setTargetAtTime(val ? 1 : 0, now, 0.02);
      }
    },
    isEnabled: () => enabled,
    updateMotor(speedNorm, inTornado, active) {
      if (!enabled || !ctx || !motorGain) return;
      const now = ctx.currentTime;
      if (!active) {
        motorGain.gain.setTargetAtTime(0, now, 0.08);
        return;
      }
      const f = 155 + speedNorm * 680 + (inTornado ? 190 : 0);
      motorA.frequency.setTargetAtTime(f, now, 0.07);
      motorB.frequency.setTargetAtTime(f * 2.02, now, 0.07);
      motorFilter.frequency.setTargetAtTime(420 + speedNorm * 1600, now, 0.08);
      motorGain.gain.setTargetAtTime(0.018 + speedNorm * 0.045, now, 0.07);
    },
    playCountdown(isGo) { scheduleTone(isGo ? 880 : 440, isGo ? 0.28 : 0.14, 0.09, 'square', 0); },
    playBoost() {
      scheduleTone(580, 0.18, 0.08, 'sawtooth', 0);
      scheduleTone(870, 0.22, 0.08, 'sawtooth', 0.06);
    },
    playTornado() {
      scheduleTone(320, 0.35, 0.11, 'sawtooth', 0);
      scheduleTone(960, 0.42, 0.10, 'triangle', 0.09);
    },
    playCrash() { scheduleTone(140, 0.35, 0.14, 'sawtooth', 0); },
    playLap() {
      scheduleTone(660, 0.14, 0.08, 'triangle', 0);
      scheduleTone(880, 0.18, 0.08, 'triangle', 0.09);
    },
    playFinish() {
      [523, 659, 784, 1046].forEach((f, i) => scheduleTone(f, 0.26, 0.09, 'triangle', i * 0.11));
    },
  };
}
