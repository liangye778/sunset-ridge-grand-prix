// The game's rules and state, with no drawing and no browser in it: six cars
// on a closed circuit, lap and checkpoint counting, nitro, boost pads, oil,
// grass, collisions and the AI drivers. step() advances one fixed step and
// returns what happened as bit flags, so the caller can react without the
// world knowing about screens or sound.

import {
  BOOST_PADS, CAR, DRIVERS, NITRO, OIL_SLICKS, RUBBER_BAND, TOTAL_LAPS, TRACK,
} from './config.js';
import { buildTrack, gridSlot, isInsideLoop, nearestOnTrack, placeTrees, pointAt, trackFeatures } from './track.js';

export const EVENT_CHECKPOINT = 1;
export const EVENT_LAP = 2;
export const EVENT_FINISH = 4;
export const EVENT_BOOST = 8;
export const EVENT_HIT = 16;
export const EVENT_OIL = 32;
export const EVENT_GO = 64;

/** Speed in pixels per second shown as km/h on the speedometer. */
export function speedKmh(speed) {
  return Math.round(Math.abs(speed) * 0.62);
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function createWorld(random) {
  const track = buildTrack();
  const trees = placeTrees(track, random);
  const features = trackFeatures(track);
  const cars = DRIVERS.map((driver, index) => ({
    index,
    name: driver.name,
    color: driver.color,
    dark: driver.dark,
    topSpeed: driver.topSpeed,
    accelFactor: driver.accel,
    skill: driver.skill,
    player: driver.player,
    x: 0, y: 0, angle: 0, speed: 0,
    nitro: NITRO.max,
    lap: 1,
    progress: 0,
    along: 0,
    lateral: 0,
    checkpoints: 0,
    finished: false,
    finishTime: 0,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
    offTrack: false,
    slipping: false,
    boosting: false,
    spark: 0,
    position: index + 1,
    aiSteer: 0,
    aiNitroTimer: 2 + random() * 4,
    /** The AI's own lane across the road, so the pack spreads instead of
     *  piling onto the centreline and rear-ending the car ahead. */
    lineOffset: [-18, 14, -34, 26, -6][index - 1] ?? 0,
    touchTimer: 0,
  }));

  const state = {
    track, trees, features,
    cars,
    player: cars[0],
    raceTime: 0,
    countdown: 0,
    racing: false,
    finished: false,
    message: '',
    messageTimer: 0,
    standings: [],
    bestTotal: 0,
  };

  function placeOnGrid() {
    for (let i = 0; i < cars.length; i += 1) {
      const slot = gridSlot(track, i);
      const car = cars[i];
      car.x = slot.x;
      car.y = slot.y;
      car.angle = slot.angle;
      car.speed = 0;
      car.nitro = NITRO.max;
      car.lap = 1;
      // Progress is measured from the line: the grid sits behind it, so the
      // cars start a little negative and a lap is exactly one lap from the line.
      const near = nearestOnTrack(track, car.x, car.y);
      car.along = near.along;
      car.lateral = near.lateral;
      car.prevAlong = near.along;
      car.progress = near.along > track.length / 2 ? near.along - track.length : near.along;
      car.checkpoints = 0;
      car.finished = false;
      car.finishTime = 0;
      car.lapStart = 0;
      car.lastLap = 0;
      car.bestLap = 0;
      car.offTrack = false;
      car.slipping = false;
      car.boosting = false;
      car.spark = 0;
      car.position = i + 1;
      car.aiSteer = 0;
    }
    state.raceTime = 0;
    state.racing = false;
    state.finished = false;
    state.message = '';
    state.messageTimer = 0;
    updateStandings();
  }

  function reset() {
    placeOnGrid();
  }

  /** Rank by laps, then by distance along the lap; finished cars rank by
   *  finish time. Returns the player's position, 1-based. */
  function updateStandings() {
    const ordered = [...cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      if (a.lap !== b.lap) return b.lap - a.lap;
      return b.progress - a.progress;
    });
    for (let i = 0; i < ordered.length; i += 1) ordered[i].position = i + 1;
    state.standings = ordered;
    return cars[0].position;
  }

  function onBoostPad(car) {
    for (const pad of BOOST_PADS) {
      const padAlong = pad.along * track.length;
      let delta = Math.abs(car.along - padAlong);
      if (delta > track.length / 2) delta = track.length - delta;
      if (delta < pad.length && Math.abs(car.lateral) < TRACK.halfWidth) return true;
    }
    return false;
  }

  function onOil(car) {
    for (const slick of OIL_SLICKS) {
      const dx = car.x - slick.x;
      const dy = car.y - slick.y;
      if (dx * dx + dy * dy < slick.radius * slick.radius) return true;
    }
    return false;
  }

  /** One car's physics for one step. `drive` is { throttle, brake, steer,
   *  nitro } with steer in [-1, 1]. Returns true while the car is boosting. */
  function driveCar(car, dt, drive) {
    const near = nearestOnTrack(track, car.x, car.y);
    car.along = near.along;
    car.lateral = near.lateral;
    car.offTrack = Math.abs(near.lateral) > TRACK.halfWidth;
    const top = car.offTrack ? CAR.grassTopSpeed : car.topSpeed;

    let accel = 0;
    if (drive.throttle) accel += CAR.engineAccel * car.accelFactor;
    if (drive.brake) {
      accel -= car.speed > 5 ? CAR.brakeAccel : CAR.engineAccel * 0.6;
    }
    let boosting = false;
    if (drive.nitro && car.nitro > 0 && car.speed > 20) {
      accel += NITRO.accelBonus;
      car.nitro = Math.max(0, car.nitro - NITRO.drainPerSecond * dt);
      boosting = true;
    } else {
      car.nitro = Math.min(NITRO.max, car.nitro + NITRO.refillPerSecond * dt);
    }
    if (onBoostPad(car)) {
      accel += NITRO.accelBonus * 0.8;
      car.nitro = Math.min(NITRO.max, car.nitro + NITRO.padBonus * dt);
      boosting = true;
    }
    car.slipping = onOil(car);

    car.speed += accel * dt;
    const drag = car.offTrack ? CAR.grassDrag : CAR.drag;
    car.speed -= car.speed * drag * dt;
    const cap = boosting ? top + 55 : top;
    if (car.speed > cap) car.speed = cap;
    if (car.speed < -CAR.reverseMax) car.speed = -CAR.reverseMax;
    if (!drive.throttle && !drive.brake && Math.abs(car.speed) < 4) car.speed = 0;

    // Steering bites with speed, fades at a standstill, and washes out on oil.
    const steerAuthority = clamp(Math.abs(car.speed) / 170, 0, 1) * (car.speed < 0 ? -1 : 1);
    const wobble = car.slipping ? 0.45 : 1;
    car.angle += drive.steer * CAR.turnRate * steerAuthority * wobble * dt;

    car.x += Math.cos(car.angle) * car.speed * dt;
    car.y += Math.sin(car.angle) * car.speed * dt;

    // Soft wall, outside the circuit only: past the grass the car is pushed
    // back onto the circuit. Inside the loop (the infield) there is no wall,
    // just slow grass, so a car that cuts a corner can drive back out.
    const after = nearestOnTrack(track, car.x, car.y);
    if (Math.abs(after.lateral) > TRACK.halfWidth + 58 && !isInsideLoop(track, car.x, car.y)) {
      const over = Math.abs(after.lateral) - (TRACK.halfWidth + 58);
      const sign = after.lateral > 0 ? 1 : -1;
      // Push back toward the centreline, along the track normal (-sin, cos).
      car.x += Math.sin(after.angle) * sign * over;
      car.y -= Math.cos(after.angle) * sign * over;
      car.speed *= 0.55;
      car.spark = 0.35;
    }
    if (car.spark > 0) car.spark = Math.max(0, car.spark - dt);
    if (car.touchTimer > 0) car.touchTimer = Math.max(0, car.touchTimer - dt);
    car.boosting = boosting;
    return boosting;
  }

  /** The AI: look ahead along the centreline on its own lane, steer at it,
   *  brake for the hairpin, use nitro on the straights, and ease off the car
   *  ahead instead of driving through it. */
  function aiDrive(car, dt) {
    const lookAhead = 95 + Math.abs(car.speed) * 0.55;
    const target = pointAt(track, car.along + lookAhead);
    let targetX = target.x - Math.sin(target.angle) * car.lineOffset;
    let targetY = target.y + Math.cos(target.angle) * car.lineOffset;
    // A car ahead on my line: swing to the other side and lift off.
    let carAhead = null;
    for (const other of cars) {
      if (other === car) continue;
      let gap = other.progress - car.progress;
      if (gap > 0 && gap < 90 && Math.abs(other.lateral - car.lateral) < 34) {
        if (carAhead === null || other.progress < carAhead.progress) carAhead = other;
      }
    }
    if (carAhead !== null) {
      const side = car.lineOffset >= 0 ? -1 : 1;
      targetX = target.x - Math.sin(target.angle) * (car.lineOffset + side * 38);
      targetY = target.y + Math.cos(target.angle) * (car.lineOffset + side * 38);
    }
    const desired = Math.atan2(targetY - car.y, targetX - car.x);
    let steer = clamp(wrapAngle(desired - car.angle) / 0.9, -1, 1);
    // Ease off in the hairpin: brake when the road ahead bends hard.
    const ahead = pointAt(track, car.along + 170);
    const bend = Math.abs(wrapAngle(ahead.angle - car.angle));
    let throttle = bend > 0.85 && car.speed > 150 ? false : true;
    let brake = bend > 1.05 && car.speed > 170;
    if (carAhead !== null && carAhead.progress - car.progress < 55 && car.speed > carAhead.speed) {
      throttle = false;
      brake = car.speed > carAhead.speed + 40;
    }
    car.aiNitroTimer -= dt;
    let nitro = false;
    if (car.aiNitroTimer <= 0) {
      nitro = bend < 0.25 && car.nitro > 40;
      if (nitro) car.aiNitroTimer = 5 + random() * 5;
      else car.aiNitroTimer = 1.5;
    }
    // Gentle rubber-banding against the player.
    const gap = state.player.progress - car.progress + (state.player.lap - car.lap) * track.length;
    if (gap > RUBBER_BAND.range) car.topSpeed = DRIVERS[car.index].topSpeed * (1 + RUBBER_BAND.behindBonus);
    else if (gap < -RUBBER_BAND.range) car.topSpeed = DRIVERS[car.index].topSpeed * (1 - RUBBER_BAND.aheadPenalty);
    else car.topSpeed = DRIVERS[car.index].topSpeed;
    return { throttle, brake, steer, nitro };
  }

  function collideCars() {
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const min = CAR.radius * 2;
        if (dist === 0 || dist >= min) continue;
        const push = (min - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        // Speed is only taken off on first contact: without a cooldown the
        // pack grinds to a crawl while the cars are still touching.
        if (a.touchTimer <= 0 && b.touchTimer <= 0) {
          const avg = (a.speed + b.speed) / 2;
          a.speed = avg * 0.94;
          b.speed = avg * 0.94;
          a.touchTimer = 0.3;
          b.touchTimer = 0.3;
        }
        a.spark = Math.max(a.spark, 0.25);
        b.spark = Math.max(b.spark, 0.25);
      }
    }
  }

  /** Advance one car's lap bookkeeping. `dt` is the step; returns events. */
  function lapBookkeeping(car, dt) {
    let events = 0;
    if (car.finished) return events;
    const prevAlong = car.prevAlong ?? car.along;
    let delta = car.along - prevAlong;
    if (delta < -track.length / 2) delta += track.length;
    if (delta > track.length / 2) delta -= track.length;
    // A cut across the infield can jump the along value: clamp the gain.
    delta = clamp(delta, -60, 60);
    car.progress += delta;
    car.prevAlong = car.along;
    // Checkpoints, in order, by distance covered this lap.
    const lapStart = (car.lap - 1) * track.length;
    for (let c = car.checkpoints; c < TRACK.checkpoints.length; c += 1) {
      if (car.progress >= lapStart + TRACK.checkpoints[c] * track.length) {
        car.checkpoints = c + 1;
        car.nitro = Math.min(NITRO.max, car.nitro + NITRO.checkpointBonus);
        if (car.player) events |= EVENT_CHECKPOINT;
      } else break;
    }
    // Crossing the line with every checkpoint passed completes a lap.
    if (car.progress >= car.lap * track.length && car.checkpoints === TRACK.checkpoints.length) {
      const lapTime = state.raceTime - car.lapStart;
      car.lastLap = lapTime;
      if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lap += 1;
      car.checkpoints = 0;
      car.lapStart = state.raceTime;
      if (car.player) {
        events |= EVENT_LAP;
        state.message = car.lap > TOTAL_LAPS ? 'FINISH!' : car.lap === TOTAL_LAPS ? 'FINAL LAP!' : `LAP ${car.lap}`;
        state.messageTimer = 1.6;
      }
      if (car.lap > TOTAL_LAPS) {
        car.finished = true;
        car.finishTime = state.raceTime;
        if (car.player) events |= EVENT_FINISH;
      }
    }
    return events;
  }

  /**
   * One fixed step. `drive` is the player's input; the AI drives itself.
   * With `countdown` set the cars hold on the grid and the clock does not run.
   */
  function step(dt, drive) {
    let events = 0;
    if (state.messageTimer > 0) state.messageTimer = Math.max(0, state.messageTimer - dt);
    if (!state.racing) {
      if (state.countdown > 0) {
        state.countdown -= dt;
        if (state.countdown <= 0) {
          state.racing = true;
          state.countdown = 0;
          events |= EVENT_GO;
          state.message = 'GO!';
          state.messageTimer = 1.0;
        }
      }
      return events;
    }
    state.raceTime += dt;
    const playerWasBoosting = driveCar(cars[0], dt, drive);
    if (playerWasBoosting) events |= EVENT_BOOST;
    if (cars[0].slipping) events |= EVENT_OIL;
    for (let i = 1; i < cars.length; i += 1) {
      // Finished cars keep cruising, so they never park on the racing line.
      driveCar(cars[i], dt, aiDrive(cars[i], dt));
    }
    collideCars();
    // Re-measure along after collisions pushed cars around.
    for (const car of cars) {
      const near = nearestOnTrack(track, car.x, car.y);
      car.along = near.along;
      car.lateral = near.lateral;
    }
    let hit = false;
    for (const car of cars) {
      events |= lapBookkeeping(car, dt);
      if (car.spark > 0.2) hit = true;
    }
    if (hit) events |= EVENT_HIT;
    updateStandings();
    if (cars[0].finished && !state.finished) {
      state.finished = true;
      state.message = 'FINISH!';
      state.messageTimer = 2.5;
    }
    return events;
  }

  /** Start the 3-2-1 countdown; cars hold until GO. */
  function startCountdown() {
    placeOnGrid();
    state.countdown = 3.2;
    state.racing = false;
    state.finished = false;
    state.message = '3';
    state.messageTimer = 1.0;
  }

  /** Attract mode: the AI cars race on their own behind the title screen. */
  function attractStep(dt) {
    if (!state.racing) {
      state.racing = true;
      state.countdown = 0;
    }
    state.raceTime += dt;
    for (let i = 0; i < cars.length; i += 1) {
      if (!cars[i].finished) driveCar(cars[i], dt, aiDrive(cars[i], dt));
    }
    collideCars();
    for (const car of cars) {
      const near = nearestOnTrack(track, car.x, car.y);
      car.along = near.along;
      car.lateral = near.lateral;
      lapBookkeeping(car, dt);
    }
    updateStandings();
    if (cars.every((car) => car.finished)) placeOnGrid();
  }

  placeOnGrid();
  return { state, reset, step, startCountdown, attractStep, updateStandings };
}
