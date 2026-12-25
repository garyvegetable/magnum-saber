// ============================================================================
// Pure Deterministic Mini 4WD Physics (1/60s Fixed Timestep)
// Features:
//   - 4 Real Mini 4WD Parts (Motor / Gear / Guide Rollers / Mass Damper)
//   - 3 One-Click Balanced Presets (Plasma / Atomic / Torque)
//   - Continuous Lane Swap for boost pads, slipstream, & high-bank lines
//   - Sweet-Spot Rail-Scrape Spark Combo + Magnum Tornado (risk-dampened)
//   - Mid-Air Nose Tuck -> Perfect Landing (+18% energy & surge!) vs Bounce
//   - Vertical 360° Loop inverted centripetal grip check
// ============================================================================

export const TOTAL_LAPS = 3;
export const FIXED_DT = 1 / 60;
export const SPEED_TO_KMH = 4.2;

export const PART_CATALOG = {
  motor: {
    plasma: { id: 'plasma', name: '等离子马达', speedMult: 1.09, accelMult: 1.04, battDrain: 1.56, pitch: 1.14 },
    atomic: { id: 'atomic', name: '原子均衡',   speedMult: 1.02, accelMult: 1.05, battDrain: 1.32, pitch: 1.00 },
    torque: { id: 'torque', name: '扭力马达',   speedMult: 0.94, accelMult: 1.16, battDrain: 1.16, pitch: 0.88 },
  },
  gear: {
    '3.5': { id: '3.5', name: '3.5:1 超速', speedMult: 1.05, accelMult: 0.95, whine: 1.18 },
    '4.0': { id: '4.0', name: '4.0:1 均衡', speedMult: 1.01, accelMult: 1.01, whine: 1.00 },
    '4.2': { id: '4.2', name: '4.2:1 冲刺', speedMult: 0.96, accelMult: 1.10, whine: 0.88 },
  },
  roller: {
    al13:     { id: 'al13',     name: '13mm 铝导轮', gripMult: 0.96, chargeMult: 1.06 },
    steel9:   { id: 'steel9',   name: '9mm 钢导轮',  gripMult: 1.06, chargeMult: 1.04 },
    rubber19: { id: 'rubber19', name: '19mm 胶圈',   gripMult: 1.28, chargeMult: 1.18 },
  },
  damper: {
    light: { id: 'light', name: '轻量化',   bounceFactor: 0.42, tuckWindow: 0.35, jumpMult: 1.08 },
    heavy: { id: 'heavy', name: '重型阻尼', bounceFactor: 0.14, tuckWindow: 0.85, jumpMult: 0.94 },
  },
};

export const TUNING_SETUPS = {
  plasma: {
    id: 'plasma',
    name: '等离子极速',
    tag: '极速 · 海岸霸主',
    parts: { motor: 'plasma', gear: '3.5', roller: 'al13', damper: 'light' },
  },
  atomic: {
    id: 'atomic',
    name: '原子均衡',
    tag: '全能 · 立体/回环',
    parts: { motor: 'atomic', gear: '4.0', roller: 'steel9', damper: 'heavy' },
  },
  torque: {
    id: 'torque',
    name: '扭力弯道王',
    tag: '抓地 · 发卡王',
    parts: { motor: 'torque', gear: '4.2', roller: 'rubber19', damper: 'heavy' },
  },
};

export function resolveSetupStats(setupOrParts) {
  let parts = TUNING_SETUPS.atomic.parts;
  if (typeof setupOrParts === 'string') {
    parts = (TUNING_SETUPS[setupOrParts] || TUNING_SETUPS.atomic).parts;
  } else if (setupOrParts && typeof setupOrParts === 'object') {
    parts = { ...TUNING_SETUPS.atomic.parts, ...setupOrParts };
  }
  const m = PART_CATALOG.motor[parts.motor] || PART_CATALOG.motor.atomic;
  const g = PART_CATALOG.gear[parts.gear] || PART_CATALOG.gear['4.0'];
  const r = PART_CATALOG.roller[parts.roller] || PART_CATALOG.roller.steel9;
  const d = PART_CATALOG.damper[parts.damper] || PART_CATALOG.damper.heavy;
  return {
    parts,
    speedMult: m.speedMult * g.speedMult,
    accelMult: m.accelMult * g.accelMult,
    gripMult: r.gripMult,
    chargeMult: r.chargeMult,
    battDrain: m.battDrain,
    bounceFactor: d.bounceFactor,
    tuckWindow: d.tuckWindow,
    jumpMult: d.jumpMult,
    motorPitch: m.pitch,
    gearWhine: g.whine,
  };
}

export function createRacerState(lane = -1, startS = 0, setupId = 'atomic') {
  const parts = typeof setupId === 'string'
    ? { ...(TUNING_SETUPS[setupId] || TUNING_SETUPS.atomic).parts }
    : { ...TUNING_SETUPS.atomic.parts, ...setupId };
  return {
    lane,
    targetLane: lane,
    s: startS,
    lap: 1,
    totalDist: startS,
    speed: 0,
    maxSpeedReached: 0,
    battery: 100,
    energy: 42,
    risk: 0,
    scraping: false,
    scrapeSide: 0,
    combo: 0,
    comboTimer: 0,
    maxCombo: 0,
    slipstreaming: false,
    aheadWarning: null,
    tornadoTimer: 0,
    courseOutTimer: 0,
    courseOutSpin: 0,
    airHeight: 0,
    airVy: 0,
    airTuckTimer: 0,
    perfectLandings: 0,
    landingSquash: 0,
    onBoostPad: false,
    isInverted: false,
    lateralLoadNorm: 0,
    finished: false,
    finishTime: 0,
    lapStartTime: 0,
    bestLap: Infinity,
    courseOuts: 0,
    tornadosUsed: 0,
    setupId: typeof setupId === 'string' ? setupId : 'custom',
    parts,
  };
}

export function stepRacer(racer, input, track, raceTime, dt = FIXED_DT, rival = null) {
  const stats = resolveSetupStats(racer.parts || racer.setupId);
  const sample = track.sampleAtS(racer.s);
  const absK = Math.abs(sample.curvature);
  racer.isInverted = Boolean(sample.isInverted);
  racer.landingSquash = Math.max(0, racer.landingSquash - dt * 4.5);

  const events = {
    courseOut: false,
    tornadoStart: false,
    lapComplete: false,
    finished: false,
    boostHit: false,
    jumpLaunch: false,
    landing: false,
    perfectLanding: false,
    comboUp: 0,
    slipstreamEnter: false,
  };

  // Look-ahead corner warning (0.72s before tight curve)
  const lookDist = Math.max(14, racer.speed * 0.72);
  const aheadSample = track.sampleAtS(racer.s + lookDist);
  racer.aheadWarning = Math.abs(aheadSample.curvature) > 0.036
    ? (aheadSample.curvature > 0 ? 'left' : 'right')
    : null;

  // Smooth lane swap animation
  if (input.laneDir === -1) racer.targetLane = -1;
  else if (input.laneDir === 1) racer.targetLane = 1;
  racer.lane += (racer.targetLane - racer.lane) * Math.min(1, dt * 11.5);

  // Course Out spin-out & recovery
  if (racer.courseOutTimer > 0) {
    racer.courseOutTimer = Math.max(0, racer.courseOutTimer - dt);
    racer.courseOutSpin += dt * 11.0;
    racer.speed = Math.max(0, racer.speed - dt * 28.0);
    racer.airHeight = Math.max(0, Math.sin((racer.courseOutTimer / 1.25) * Math.PI) * 2.2);
    racer.risk = 0;
    racer.scraping = false;
    racer.combo = 0;
    racer.comboTimer = 0;
    racer.slipstreaming = false;
    racer.lateralLoadNorm = 0;
    if (racer.courseOutTimer === 0) {
      racer.courseOutSpin = 0;
      racer.airHeight = 0;
      racer.speed = 13.0;
      racer.battery = Math.max(25, racer.battery - 4);
    }
    return events;
  }

  // Trigger Magnum Tornado (only grounded or just launched; dampens risk instead of instant full wipe)
  if (input.tornado && racer.energy >= 100 && racer.tornadoTimer <= 0 && !racer.finished && racer.airHeight <= 0.6) {
    racer.energy = 0;
    racer.tornadoTimer = 3.2;
    racer.risk *= 0.45;
    racer.tornadosUsed += 1;
    racer.airVy = Math.max(racer.airVy, absK < 0.045 ? 5.6 : 2.2);
    events.tornadoStart = true;
  }

  const inTornado = racer.tornadoTimer > 0;
  if (inTornado) racer.tornadoTimer = Math.max(0, racer.tornadoTimer - dt);

  // Slipstream drafting check
  const wasSlip = racer.slipstreaming;
  racer.slipstreaming = false;
  if (rival && !inTornado && !rival.courseOutTimer) {
    const distBehind = rival.totalDist - racer.totalDist;
    const laneGap = Math.abs(rival.lane - racer.lane);
    if (distBehind > 3.0 && distBehind < 20.0 && laneGap < 0.85 && racer.speed > 18) {
      racer.slipstreaming = true;
      racer.energy = Math.min(100, racer.energy + dt * 9.5 * stats.chargeMult);
      if (!wasSlip) events.slipstreamEnter = true;
    }
  }

  // Continuous lateral-overlap boost pad check (no center-seam wildcard!)
  const onBoost = track.isBoostAtU(sample.u, racer.lane);
  if (onBoost && !racer.onBoostPad) {
    events.boostHit = true;
    racer.energy = Math.min(100, racer.energy + 10 * stats.chargeMult);
    racer.speed = Math.min(55, racer.speed + 4.5);
  }
  racer.onBoostPad = onBoost;

  const battFactor = 0.84 + 0.16 * (racer.battery / 100);
  const slipBonus = racer.slipstreaming ? 1.14 : 1.0;
  const maxStraightSpeed = inTornado
    ? 52.0 * Math.max(1.0, stats.speedMult * 0.99)
    : (onBoost ? 47.0 * stats.speedMult : 38.5 * stats.speedMult * battFactor * slipBonus);
  const accel = inTornado ? 50.0 : (onBoost ? 40.0 : 22.0 * stats.accelMult);

  if (inTornado) {
    racer.speed += (maxStraightSpeed - racer.speed) * Math.min(1, dt * 6.5);
  } else if (input.throttle) {
    racer.speed += accel * dt;
    racer.battery = Math.max(15, racer.battery - dt * stats.battDrain);
  } else {
    racer.speed = Math.max(6.0, racer.speed - (input.brake ? 36.0 : 22.0) * dt);
    racer.battery = Math.min(100, racer.battery + dt * 0.65);
  }

  const hardCap = inTornado ? 57.0 : (onBoost ? 51.0 : maxStraightSpeed + 1.5);
  if (racer.speed > hardCap) {
    racer.speed += (hardCap - racer.speed) * Math.min(1, dt * 4.5);
  }
  if (racer.speed > racer.maxSpeedReached) racer.maxSpeedReached = racer.speed;

  // Vertical Loop stall risk: must carry momentum upside-down!
  if (racer.isInverted && racer.speed < 12.0 && !inTornado && !racer.finished) {
    racer.risk = Math.min(1.05, racer.risk + dt * 0.7);
  }

  // Centrifugal corner risk (uses Bishop Frame lateral curvature!)
  const lateralLoad = racer.speed * racer.speed * absK;
  const SAFE_LOAD = 36.0 * stats.gripMult;
  const LIMIT_LOAD = 70.0 * stats.gripMult;
  racer.lateralLoadNorm = Math.min(1.5, lateralLoad / LIMIT_LOAD);

  if (racer.airHeight <= 0.15 && lateralLoad > SAFE_LOAD) {
    const ratio = (lateralLoad - SAFE_LOAD) / (LIMIT_LOAD - SAFE_LOAD);
    if (!inTornado) {
      racer.scraping = true;
      racer.scrapeSide = sample.curvature >= 0 ? -1 : 1;
      racer.energy = Math.min(100, racer.energy + dt * (12.0 + ratio * 16.5) * stats.chargeMult);

      racer.comboTimer += dt;
      if (racer.comboTimer >= 0.65) {
        racer.comboTimer = 0;
        racer.combo += 1;
        if (racer.combo > racer.maxCombo) racer.maxCombo = racer.combo;
        events.comboUp = racer.combo;
      }

      if (ratio > 0.56) {
        racer.risk = Math.min(1.05, racer.risk + dt * (0.58 + (ratio - 0.56) * 1.55));
      } else {
        racer.risk = Math.max(0, racer.risk - dt * 0.45);
      }
    } else {
      racer.scraping = false;
      if (ratio > 0.92) {
        racer.risk = Math.min(1.05, racer.risk + dt * (0.24 + (ratio - 0.92) * 0.55));
      } else {
        racer.risk = Math.max(0, racer.risk - dt * 0.65);
      }
    }

    if (racer.risk >= 1.0 && !racer.finished) {
      racer.courseOutTimer = 1.25;
      racer.courseOuts += 1;
      racer.energy = Math.max(0, racer.energy - 12);
      racer.combo = 0;
      racer.comboTimer = 0;
      events.courseOut = true;
      return events;
    }
  } else {
    racer.scraping = false;
    racer.risk = Math.max(0, racer.risk - dt * 1.15);
    if (!inTornado && input.throttle) {
      racer.energy = Math.min(100, racer.energy + dt * 3.8 * stats.chargeMult);
    }
    if (racer.comboTimer > 0 && !racer.scraping) {
      racer.comboTimer = Math.max(0, racer.comboTimer - dt * 0.9);
      if (racer.comboTimer === 0) racer.combo = 0;
    }
  }

  // Sculpted Jump Ramp launch + Mid-Air Nose Tuck + Mass Damper Landing Bounce!
  const onLip = track.isJumpLipAtU ? track.isJumpLipAtU(sample.u) : track.isJumpAtU(sample.u);
  if (onLip && racer.airHeight <= 0.05 && racer.airVy <= 0.5 && racer.speed > 18 && !racer.isInverted) {
    racer.airVy = Math.min(10.5, racer.speed * 0.21 * stats.jumpMult + (inTornado ? 1.8 : 0));
    racer.airTuckTimer = 0;
    events.jumpLaunch = true;
  }

  if (racer.airHeight > 0 || racer.airVy > 0) {
    const tucking = Boolean(input.brake || input.airTuck);
    if (tucking) {
      racer.airTuckTimer = stats.tuckWindow;
      racer.airVy -= 10.0 * dt; // pull nose down for fast crisp landing!
    } else {
      racer.airTuckTimer = Math.max(0, racer.airTuckTimer - dt);
    }

    const prevVy = racer.airVy;
    racer.airHeight += racer.airVy * dt;
    racer.airVy -= (inTornado ? 15.0 : 22.5) * dt;

    if (racer.airHeight <= 0) {
      racer.airHeight = 0;
      const impactVy = Math.abs(prevVy);
      if (impactVy > 2.8) {
        events.landing = true;
        racer.landingSquash = Math.min(1.0, impactVy / 10.0);
        if (racer.airTuckTimer > 0) {
          // PERFECT LANDING! Mass damper widens timing window & eliminates bounce!
          events.perfectLanding = true;
          racer.perfectLandings += 1;
          racer.airVy = 0;
          racer.energy = Math.min(100, racer.energy + 18 * stats.chargeMult);
          racer.speed = Math.min(54, racer.speed + 5.2);
          racer.airTuckTimer = 0;
        } else {
          // Un-tucked hard slam -> mass damper absorbs bounce!
          const bounceVy = impactVy * stats.bounceFactor;
          racer.airVy = bounceVy > 1.4 ? bounceVy : 0;
          racer.speed = Math.max(12, racer.speed * (1 - stats.bounceFactor * 0.16));
        }
      } else {
        racer.airVy = 0;
      }
    }
  }

  const ds = racer.speed * dt;
  const prevS = racer.s;
  racer.s += ds;
  racer.totalDist += ds;

  if (racer.s >= track.length) {
    racer.s -= track.length;
    if (!racer.finished && prevS < track.length) {
      const lapTime = raceTime - racer.lapStartTime;
      if (lapTime > 4.0) racer.bestLap = Math.min(racer.bestLap, lapTime);
      racer.lapStartTime = raceTime;
      events.lapComplete = true;
      if (racer.lap >= TOTAL_LAPS) {
        racer.finished = true;
        racer.finishTime = raceTime;
        events.finished = true;
      } else {
        racer.lap += 1;
      }
    }
  }

  return events;
}

export function computeAIInput(ai, player, track) {
  const aheadNear = track.sampleAtS(ai.s + Math.max(8.0, ai.speed * 0.30));
  const aheadFar = track.sampleAtS(ai.s + Math.max(14.0, ai.speed * 0.52));
  const absK = Math.max(Math.abs(aheadNear.curvature), Math.abs(aheadFar.curvature));
  const gap = player.totalDist - ai.totalDist;
  const stats = resolveSetupStats(ai.parts || ai.setupId);
  const curveCap = Math.sqrt((52.0 * stats.gripMult) / Math.max(0.008, absK));
  // Never brake inside vertical inverted loop!
  const loopFloor = (aheadNear.isInverted || aheadFar.isInverted) ? 26.0 : 0;
  const baseCap = Math.max(loopFloor, gap > 18 ? 40.5 : (gap < -26 ? 33.2 : 36.8));
  const targetMax = Math.min(baseCap, Math.max(loopFloor, curveCap));

  let laneDir = 0;
  const aheadU = aheadNear.u;
  for (const pad of track.boostPads) {
    if (aheadU >= pad.uStart - 0.04 && aheadU <= pad.uEnd && pad.lane !== 0) {
      laneDir = pad.lane;
      break;
    }
  }
  return {
    throttle: ai.speed < targetMax,
    brake: ai.speed > targetMax + 2.5 && ai.airHeight <= 0.1,
    airTuck: ai.airHeight > 0.35 && ai.airVy < -0.5,
    tornado: ai.energy >= 100 && absK < 0.025 && !ai.finished && gap > -4,
    laneDir,
  };
}

export const RANK_THRESHOLDS = {
  jcjc:    { sTime: 30.8, bTime: 39.5 },
  horizon: { sTime: 33.5, bTime: 44.0 },
  hairpin: { sTime: 39.5, bTime: 49.0 },
  spiral:  { sTime: 38.5, bTime: 48.0 },
};

export function getFinishRank(timeSec, won, courseOuts, maxCombo = 0, trackId = 'jcjc') {
  const th = RANK_THRESHOLDS[trackId] || RANK_THRESHOLDS.jcjc;
  if (won && courseOuts === 0 && timeSec <= th.sTime) return 'S';
  if (won && courseOuts <= 1) return 'A';
  if (won || timeSec <= th.bTime) return 'B';
  return 'C';
}
