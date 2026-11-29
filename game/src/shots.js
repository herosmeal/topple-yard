// The screenshot scenes behind ?shot=start|build|collapse|goal. Each one plays the
// real rules forward from a fresh seeded world, steered by a small autopilot that
// stacks parts the way a player would, so every frame is what a real game looks
// like and the same seed always gives the same frame.
import { GROUND_Y, STEP, TARGET_LINE_Y } from './config.js';
import { removeBody, resetWorld, spawnBody, explodeAt, quake, stepWorld } from './world.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const TOWER_X = 430;

/**
 * One layer of the autopilot tower: two crates as legs with a plank across
 * them, a table shape with a wide stance. All parts spawn at angle zero so
 * the stack starts true; each layer settles before the next is placed.
 */
function addTowerLayer(world, topY) {
  spawnBody(world, 'crate', TOWER_X - 34, topY - 28, 0);
  spawnBody(world, 'crate', TOWER_X + 34, topY - 28, 0);
  stepSettle(world, 24);
  spawnBody(world, 'plank', TOWER_X, topY - 56 - 8, 0);
  stepSettle(world, 30);
  return topY - 71;
}

function stepSettle(world, frames) {
  for (let i = 0; i < frames; i += 1) stepWorld(world, STEP);
}

/** A wide, extra-stable tower: three crates per layer under one plank. The
 *  7-layer goal tower leans too far on two legs, so the goal shot uses this. */
function addWideTowerLayer(world, topY) {
  spawnBody(world, 'crate', TOWER_X - 62, topY - 28, 0);
  spawnBody(world, 'crate', TOWER_X, topY - 28, 0);
  spawnBody(world, 'crate', TOWER_X + 62, topY - 28, 0);
  stepSettle(world, 24);
  spawnBody(world, 'plank', TOWER_X, topY - 56 - 8, 0);
  stepSettle(world, 30);
  return topY - 71;
}

function buildWideTower(world, layers) {
  let topY = GROUND_Y;
  for (let layer = 0; layer < layers; layer += 1) {
    topY = addWideTowerLayer(world, topY);
  }
  stepSettle(world, 10);
  return topY;
}

/** Stack `layers` of table layers at TOWER_X; returns the tower's top y. */
function buildTower(world, layers) {
  let topY = GROUND_Y;
  for (let layer = 0; layer < layers; layer += 1) {
    topY = addTowerLayer(world, topY);
  }
  // Only a short settle: a tall loose stack starts to sway if left standing,
  // so the shot is taken while it is still true.
  stepSettle(world, 10);
  return topY;
}

function baseUi(tool, pointer) {
  return { tool, best: 0, pointer: pointer ?? { x: -100, y: -100, inside: false } };
}

/**
 * Set `world` to the named scene and return the screen to draw and the UI
 * (selected tool, ghost pointer) the shot should show.
 */
export function stageShot(name, world) {
  resetWorld(world);
  if (name !== 'start') {
    // Clear the starter parts for the built scenes: the ball at x=390 would
    // overlap the tower's legs. The title shot keeps them in the yard.
    for (const body of [...world.bodies]) {
      if (!body.static && body.kind !== 'star') removeBody(world, body);
    }
    stepSettle(world, 10);
  }
  if (name === 'build') {
    buildTower(world, 5);
    // A ball and a beam lying nearby, as if the player just set them down.
    spawnBody(world, 'ball', 700, GROUND_Y - 24, 0);
    spawnBody(world, 'beam', 950, GROUND_Y - 7, 0.04);
    stepSettle(world, 10);
    return {
      screen: SCREEN_PLAY,
      ui: baseUi('plank', { x: TOWER_X, y: GROUND_Y - 5 * 71 - 22, inside: true }),
    };
  }
  if (name === 'collapse') {
    buildTower(world, 6);
    spawnBody(world, 'ball', 640, 240, 0);
    stepSettle(world, 20);
    explodeAt(world, TOWER_X + 30, GROUND_Y - 90, 200, 950);
    quake(world);
    stepSettle(world, 42);
    return { screen: SCREEN_PLAY, ui: baseUi('bomb', { x: TOWER_X + 30, y: GROUND_Y - 90, inside: true }) };
  }
  if (name === 'goal') {
    // Knock the star off first: the tower is built last, so it is still
    // standing straight when the shot is taken. A gentler throw keeps the
    // star on the ground in frame instead of rolling to the far edge.
    const ball = spawnBody(world, 'ball', 900, 350, 0);
    if (ball) {
      ball.vx = 460;
      ball.vy = 60;
    }
    for (let i = 0; i < 150; i += 1) {
      stepWorld(world, STEP);
      if (world.starDown) break;
    }
    stepSettle(world, 20);
    const topY = buildWideTower(world, 7);
    // A beam laid across the top caps the tower over the gold line.
    spawnBody(world, 'beam', TOWER_X, topY - 7, 0.02);
    stepSettle(world, 30);
    return { screen: SCREEN_PLAY, ui: baseUi('grab') };
  }
  // start: the title screen over the starter parts settling in.
  stepSettle(world, 150);
  return { screen: SCREEN_TITLE, ui: baseUi('plank') };
}
