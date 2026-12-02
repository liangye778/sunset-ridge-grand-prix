// The screenshot scenes behind ?shot=start|play|chase|finish. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by the same autopilot a good driver would use (look ahead along the
// centreline, brake for the hairpin, nitro on the straights), so the frame is
// what a short game really looks like and the same seed always gives the
// same frame.
import { STEP } from './config.js';
import { pointAt } from './track.js';
import { EVENT_FINISH } from './world.js';
import { SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 0;
const PLAY_SECONDS = 19;
const CHASE_SECONDS = 30;
const FINISH_LIMIT_SECONDS = 120;

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** Steer the player's car at a point ahead on the centreline, like the AI. */
export function autopilotDrive(world, car) {
  const track = world.state.track;
  const lookAhead = 95 + Math.abs(car.speed) * 0.55;
  const target = pointAt(track, car.along + lookAhead);
  const desired = Math.atan2(target.y - car.y, target.x - car.x);
  const steer = clamp(wrapAngle(desired - car.angle) / 0.9, -1, 1);
  const ahead = pointAt(track, car.along + 170);
  const bend = Math.abs(wrapAngle(ahead.angle - car.angle));
  return {
    throttle: !(bend > 0.85 && car.speed > 150),
    brake: bend > 1.05 && car.speed > 170,
    steer,
    nitro: bend < 0.25 && car.nitro > 45,
  };
}

function runRace(world, seconds, stopOnFinish) {
  const steps = Math.floor(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    const events = world.step(STEP, autopilotDrive(world, world.state.player));
    if (stopOnFinish && events & EVENT_FINISH) break;
    if (world.state.finished) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it and
 * the best total time to show. Unknown names stage the title scene.
 */
export function stageShot(name, world) {
  if (name === 'start') {
    world.reset();
    world.startCountdown();
    // Hold the countdown at "3" for the cover: the grid, the line, the HUD.
    world.state.countdown = 2.9;
    return { screen: SCREEN_COUNTDOWN, best: 0 };
  }
  if (name === 'play') {
    world.reset();
    world.startCountdown();
    world.state.countdown = 0;
    world.state.racing = true;
    runRace(world, PLAY_SECONDS, false);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'chase') {
    world.reset();
    world.startCountdown();
    world.state.countdown = 0;
    world.state.racing = true;
    runRace(world, CHASE_SECONDS, false);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'finish') {
    world.reset();
    world.startCountdown();
    world.state.countdown = 0;
    world.state.racing = true;
    runRace(world, FINISH_LIMIT_SECONDS, true);
    return { screen: SCREEN_OVER, best: world.state.player.finishTime };
  }
  world.reset();
  return { screen: SCREEN_TITLE, best: 0 };
}
