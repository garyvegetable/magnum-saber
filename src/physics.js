// ============================================================================
// Pure Deterministic Mini 4WD Rail-Racing Physics (1/60s Fixed Timestep)
// Features:
//   - 3 Tuning Setups (Plasma / Atomic / Torque)
//   - Smooth Lane Swap (-1 left / +1 right) for boost pads & slipstream
//   - Sweet-Spot Rail-Scrape Combo Chain + Magnum Tornado gauge burst
//   - Slipstream drafting behind rival car (+surge speed & energy)
//   - Corner Look-Ahead Warning (0.9s before hairpins)
//   - Jump ramp airtime + Tornado airborne overdrive immunity
// ============================================================================

export const TOTAL_LAPS = 3;
export const FIXED_DT = 1 / 60;
export const SPEED_TO_KMH = 4.2;

export const TUNING_SETUPS = {
  plasma: {
    id: 'plasma',
    name: '等离子马达',
    tag: '极速+12% · 海岸霸主',
    speedMult: 1.12,
    accelMult: 1.08,
    gripMult: 0.95,
    chargeMult: 0.98,
    battDrain: 1.55,
  },
  atomic: {
    id: 'atomic',
    name: '原子均衡',
    tag: '全能 · 立体杯王',
    speedMult: 1.04,
    accelMult: 1.06,
    gripMult: 1.06,
    chargeMult: 1.08,
    battDrain: 1.32,
  },
  torque: {
    id: 'torque',
    name: '扭力弯道王',
    tag: '抓地+34% · 发卡王',
    speedMult: 0.91,
    accelMult: 1.18,
    gripMult: 1.34,
    chargeMult: 1.24,
    battDrain: 1.18,
  },
};

export function createRacerState(lane = -1, startS = 0, setupId = 'atomic') {
  return {
    lane,              // smooth visual lane position in [-1, +1]
    targetLane: lane,  // desired lane (-1 or +1)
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
    aheadWarning: null, // null | 'left' | 'right'
    tornadoTimer: 0,
    courseOutTimer: 0,
    courseOutSpin: 0,
    airHeight: 0,
    airVy: 0,
    onBoostPad: false,
    finished: false,
    finishTime: 0,
    lapStartTime: 0,
    bestLap: Infinity,
    courseOuts: 0,
    tornadosUsed: 0,
    setupId,
  };
}

export function stepRacer(racer, input, track, raceTime, dt = FIXED_DT, rival = null) {
  const setup = TUNING_SETUPS[racer.setupId] || TUNING_SETUPS.atomic;
  const sample = track.sampleAtS(racer.s);
  const absK = Math.abs(sample.curvature);
  const events = {
    courseOut: false,
    tornadoStart: false,
    lapComplete: false,
    finished: false,
    boostHit: false,
    jumpLaunch: false,
    comboUp: 0,
    slipstreamEnter: false,
  };

  // Look-ahead corner warning (0.9s before tight curve)
  const lookDist = Math.max(14, racer.speed * 0.72);
  const aheadSample = track.sampleAtS(racer.s + lookDist);
  racer.aheadWarning = Math.abs(aheadSample.curvature) > 0.032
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
    if (racer.courseOutTimer === 0) {
      racer.courseOutSpin = 0;
      racer.airHeight = 0;
      racer.speed = 11.5;
      racer.battery = Math.max(25, racer.battery - 4);
    }
    return events;
  }

  // Trigger Magnum Tornado (dampens risk rather than instant full wipe!)
  if (input.tornado && racer.energy >= 100 && racer.tornadoTimer <= 0 && !racer.finished) {
    racer.energy = 0;
    racer.tornadoTimer = 3.2;
    racer.risk *= 0.45;
    racer.tornadosUsed += 1;
    racer.airVy = Math.max(racer.airVy, absK < 0.045 ? 6.4 : 2.6);
    events.tornadoStart = true;
  }

  const inTornado = racer.tornadoTimer > 0;
  if (inTornado) racer.tornadoTimer = Math.max(0, racer.tornadoTimer - dt);

  // Slipstream drafting check (trailing 3..19 units behind rival in similar lane)
  let wasSlip = racer.slipstreaming;
  racer.slipstreaming = false;
  if (rival && !inTornado && !rival.courseOutTimer) {
    const distBehind = rival.totalDist - racer.totalDist;
    const laneGap = Math.abs(rival.lane - racer.lane);
    if (distBehind > 3.0 && distBehind < 19.0 && laneGap < 0.85 && racer.speed > 18) {
      racer.slipstreaming = true;
      racer.energy = Math.min(100, racer.energy + dt * 9.5 * setup.chargeMult);
      if (!wasSlip) events.slipstreamEnter = true;
    }
  }

  // Continuous lateral-overlap boost pad check (eliminates center-seam wildcard!)
  const onBoost = track.isBoostAtU(sample.u, racer.lane);
  if (onBoost && !racer.onBoostPad) {
    events.boostHit = true;
    racer.energy = Math.min(100, racer.energy + 10 * setup.chargeMult);
    racer.speed = Math.min(54, racer.speed + 4.5);
  }
  racer.onBoostPad = onBoost;

  const battFactor = 0.84 + 0.16 * (racer.battery / 100);
  const slipBonus = racer.slipstreaming ? 1.14 : 1.0;
  const maxStraightSpeed = inTornado
    ? 51.0 * Math.max(1.0, setup.speedMult * 0.99)
    : (onBoost ? 46.5 * setup.speedMult : 38.5 * setup.speedMult * battFactor * slipBonus);
  const accel = inTornado ? 49.0 : (onBoost ? 39.0 : 22.0 * setup.accelMult);

  if (inTornado) {
    racer.speed += (maxStraightSpeed - racer.speed) * Math.min(1, dt * 6.5);
  } else if (input.throttle) {
    racer.speed += accel * dt;
    racer.battery = Math.max(15, racer.battery - dt * setup.battDrain);
  } else {
    racer.speed = Math.max(6.0, racer.speed - (input.brake ? 36.0 : 22.0) * dt);
    racer.battery = Math.min(100, racer.battery + dt * 0.65);
  }

  const hardCap = inTornado ? 56.0 : (onBoost ? 50.0 : maxStraightSpeed + 1.5);
  if (racer.speed > hardCap) {
    racer.speed += (hardCap - racer.speed) * Math.min(1, dt * 4.5);
  }
  if (racer.speed > racer.maxSpeedReached) racer.maxSpeedReached = racer.speed;

  // Centrifugal corner risk with tuning grip multiplier + spark combo counter
  const lateralLoad = racer.speed * racer.speed * absK;
  const SAFE_LOAD = 36.0 * setup.gripMult;
  const LIMIT_LOAD = 70.0 * setup.gripMult;

  if (racer.airHeight <= 0.15 && lateralLoad > SAFE_LOAD) {
    const ratio = (lateralLoad - SAFE_LOAD) / (LIMIT_LOAD - SAFE_LOAD);
    if (!inTornado) {
      racer.scraping = true;
      racer.scrapeSide = sample.curvature >= 0 ? -1 : 1;
      racer.energy = Math.min(100, racer.energy + dt * (12.0 + ratio * 16.5) * setup.chargeMult);

      // Spark Combo escalates while riding the sweet spot!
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
      // Tornado softens corner risk (0.45x on extreme hairpins) instead of total invincibility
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
      racer.energy = Math.min(100, racer.energy + dt * 3.8 * setup.chargeMult);
    }
    if (racer.comboTimer > 0 && !racer.scraping) {
      racer.comboTimer = Math.max(0, racer.comboTimer - dt * 0.9);
      if (racer.comboTimer === 0) racer.combo = 0;
    }
  }

  // Jump launch
  if (track.isJumpAtU(sample.u) && racer.airHeight <= 0.05 && racer.speed > 20) {
    racer.airVy = Math.min(11.0, racer.speed * 0.24 + (inTornado ? 2.6 : 0));
    events.jumpLaunch = true;
  }

  if (racer.airHeight > 0 || racer.airVy > 0) {
    racer.airHeight += racer.airVy * dt;
    racer.airVy -= (inTornado ? 14.5 : 22.0) * dt;
    if (racer.airHeight <= 0) {
      racer.airHeight = 0;
      racer.airVy = 0;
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
  const setup = TUNING_SETUPS[ai.setupId] || TUNING_SETUPS.atomic;
  const curveCap = Math.sqrt((52.0 * setup.gripMult) / Math.max(0.008, absK));
  const baseCap = gap > 18 ? 40.2 : (gap < -26 ? 33.0 : 36.6);
  const targetMax = Math.min(baseCap, curveCap);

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
    brake: ai.speed > targetMax + 2.5,
    tornado: ai.energy >= 100 && absK < 0.025 && !ai.finished && gap > -4,
    laneDir,
  };
}

export const RANK_THRESHOLDS = {
  jcjc:    { sTime: 30.5, bTime: 39.0 },
  horizon: { sTime: 33.5, bTime: 44.0 },
  hairpin: { sTime: 38.5, bTime: 48.0 },
};

export function getFinishRank(timeSec, won, courseOuts, maxCombo = 0, trackId = 'jcjc') {
  const th = RANK_THRESHOLDS[trackId] || RANK_THRESHOLDS.jcjc;
  if (won && courseOuts === 0 && timeSec <= th.sTime) return 'S';
  if (won && courseOuts <= 1) return 'A';
  if (won || timeSec <= th.bTime) return 'B';
  return 'C';
}
