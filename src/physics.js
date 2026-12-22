// ============================================================================
// Pure Deterministic Mini 4WD Rail-Racing Physics (1/60s Fixed Timestep)
// Zero DOM / Three.js coupling so we can unit-test it directly in Node.js!
// ============================================================================

export const TOTAL_LAPS = 3;
export const FIXED_DT = 1 / 60;

// Speed units are world units/sec; displayed km/h = speed * 4.2 for anime punch
export const SPEED_TO_KMH = 4.2;

export function createRacerState(lane = -1, startS = 0) {
  return {
    lane,              // -1 = left lane (Magnum), +1 = right lane (Sonic rival)
    s: startS,         // arc-length progress along closed loop
    lap: 1,
    totalDist: startS, // monotonic distance for 1st/2nd race position
    speed: 0,
    battery: 100,      // 0..100; subtle management (never drops to dead zero)
    energy: 42,        // 0..100 Magnum Tornado gauge (starts half-ish for fast fun!)
    risk: 0,           // 0..1 corner danger gauge; >1.0 triggers Course Out!
    scraping: false,   // true when hitting sweet-spot rail sparks & fast charge
    scrapeSide: 0,     // -1 or +1 side rail sparking
    tornadoTimer: 0,   // >0 while Magnum Tornado overdrive is active
    courseOutTimer: 0, // >0 while spinning out & resetting
    courseOutSpin: 0,
    airHeight: 0,      // vertical hop on jump ramp or tornado leap
    airVy: 0,
    onBoostPad: false,
    finished: false,
    finishTime: 0,
    lapStartTime: 0,
    bestLap: Infinity,
    courseOuts: 0,
    tornadosUsed: 0,
  };
}

export function stepRacer(racer, input, track, raceTime, dt = FIXED_DT) {
  const sample = track.sampleAtS(racer.s);
  const absK = Math.abs(sample.curvature);
  const events = {
    courseOut: false,
    tornadoStart: false,
    lapComplete: false,
    finished: false,
    boostHit: false,
    jumpLaunch: false,
  };

  // Handle Course Out spin & auto-recovery back to track
  if (racer.courseOutTimer > 0) {
    racer.courseOutTimer = Math.max(0, racer.courseOutTimer - dt);
    racer.courseOutSpin += dt * 11.0;
    racer.speed = Math.max(0, racer.speed - dt * 28.0);
    racer.airHeight = Math.max(0, Math.sin((racer.courseOutTimer / 1.25) * Math.PI) * 2.2);
    racer.risk = 0;
    racer.scraping = false;
    if (racer.courseOutTimer === 0) {
      racer.courseOutSpin = 0;
      racer.airHeight = 0;
      racer.speed = 11.0;
      racer.battery = Math.max(25, racer.battery - 4);
    }
    return events;
  }

  // Trigger Magnum Tornado overdrive when gauge is full!
  if (input.tornado && racer.energy >= 100 && racer.tornadoTimer <= 0 && !racer.finished) {
    racer.energy = 0;
    racer.tornadoTimer = 3.2;
    racer.risk = 0;
    racer.tornadosUsed += 1;
    racer.airVy = Math.max(racer.airVy, 7.2);
    events.tornadoStart = true;
  }

  const inTornado = racer.tornadoTimer > 0;
  if (inTornado) {
    racer.tornadoTimer = Math.max(0, racer.tornadoTimer - dt);
  }

  const onBoost = track.isBoostAtU(sample.u);
  if (onBoost && !racer.onBoostPad) {
    events.boostHit = true;
    racer.energy = Math.min(100, racer.energy + 8);
  }
  racer.onBoostPad = onBoost;

  // Battery modifies peak speed gently (keeps strategy meaningful without stalling)
  const battFactor = 0.84 + 0.16 * (racer.battery / 100);
  const maxStraightSpeed = inTornado ? 50.0 : (onBoost ? 45.0 : 38.5 * battFactor);
  const accel = inTornado ? 48.0 : (onBoost ? 38.0 : 21.5);

  if (inTornado) {
    racer.speed += (maxStraightSpeed - racer.speed) * Math.min(1, dt * 6.5);
  } else if (input.throttle) {
    racer.speed += accel * dt;
    racer.battery = Math.max(15, racer.battery - dt * 1.45);
  } else {
    // Crisp braking when player releases throttle before hairpins
    racer.speed = Math.max(6.0, racer.speed - (input.brake ? 36.0 : 22.0) * dt);
    racer.battery = Math.min(100, racer.battery + dt * 0.55);
  }

  // Clamp speed
  const hardCap = inTornado ? 52.0 : (onBoost ? 47.0 : maxStraightSpeed + 1.5);
  if (racer.speed > hardCap) {
    racer.speed += (hardCap - racer.speed) * Math.min(1, dt * 4.5);
  }

  // Centrifugal corner risk: v^2 * |curvature| vs safe Mini 4WD guide-roller grip
  // Higher curvature (~0.045) + high speed (~38) pushes risk smoothly into sweet-spot sparks -> danger!
  const lateralLoad = racer.speed * racer.speed * absK;
  const SAFE_LOAD = 36.0;
  const LIMIT_LOAD = 64.0;

  if (!inTornado && racer.airHeight <= 0.15 && lateralLoad > SAFE_LOAD) {
    racer.scraping = true;
    racer.scrapeSide = sample.curvature >= 0 ? -1 : 1; // pushed outward
    const ratio = (lateralLoad - SAFE_LOAD) / (LIMIT_LOAD - SAFE_LOAD);
    // Sweet-spot rail scrape CHARGES Magnum Tornado gauge dramatically!
    racer.energy = Math.min(100, racer.energy + dt * (11.5 + ratio * 16.0));
    if (ratio > 0.68) {
      racer.risk = Math.min(1.05, racer.risk + dt * (0.42 + (ratio - 0.68) * 1.35));
    } else {
      racer.risk = Math.max(0, racer.risk - dt * 0.45);
    }
    if (racer.risk >= 1.0 && !racer.finished) {
      // COURSE OUT! Dramatic spin-out & quick reset
      racer.courseOutTimer = 1.25;
      racer.courseOuts += 1;
      racer.energy = Math.max(0, racer.energy - 12);
      events.courseOut = true;
      return events;
    }
  } else {
    racer.scraping = false;
    racer.risk = Math.max(0, racer.risk - dt * 1.15);
    // Gentle passive energy build on straightaways
    if (!inTornado && input.throttle) {
      racer.energy = Math.min(100, racer.energy + dt * 3.8);
    }
  }

  // Jump ramp launch physics
  const onJump = track.isJumpAtU(sample.u);
  if (onJump && racer.airHeight <= 0.05 && racer.speed > 20) {
    racer.airVy = Math.min(11.0, racer.speed * 0.24 + (inTornado ? 2.5 : 0));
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

  // Advance arc-length position & detect lap wrap
  const ds = racer.speed * dt;
  const prevS = racer.s;
  racer.s += ds;
  racer.totalDist += ds;

  if (racer.s >= track.length) {
    racer.s -= track.length;
    if (!racer.finished && prevS < track.length) {
      const lapTime = raceTime - racer.lapStartTime;
      if (lapTime > 4.0) {
        racer.bestLap = Math.min(racer.bestLap, lapTime);
      }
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

// Smart competitive AI for Sonic Saber (#02): eases off slightly on tight hairpins
// and uses gentle rubber-banding so finishes feel genuinely nail-biting!
export function computeAIInput(ai, player, track) {
  const ahead = track.sampleAtS(ai.s + 8.5);
  const absK = Math.abs(ahead.curvature);
  const gap = player.totalDist - ai.totalDist; // >0 means player leads
  const targetMax = absK > 0.032 ? 29.5 : (gap > 16 ? 39.2 : (gap < -22 ? 32.0 : 35.8));
  return {
    throttle: ai.speed < targetMax,
    brake: ai.speed > targetMax + 4.5,
    tornado: ai.energy >= 100 && absK < 0.02 && !ai.finished && gap > -4,
  };
}

export function getFinishRank(timeSec, won, courseOuts) {
  if (won && courseOuts === 0 && timeSec < 36) return 'S';
  if (won && courseOuts <= 1) return 'A';
  if (won || timeSec < 48) return 'B';
  return 'C';
}
