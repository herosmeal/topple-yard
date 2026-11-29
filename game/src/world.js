// The world: bodies, ropes, particles, the two goals (reach the gold line,
// knock the star off its pedestal) and every verb the toolbar offers.
// Everything here steps through stepPhysics, so the simulation stays deterministic.
import {
  GROUND_Y, LINE_BONUS, MAX_BODIES, MAX_PARTICLES, PARTS, PX_PER_METRE,
  SPAWN_TOOL_IDS, STAR_BONUS, STEP, TARGET_LINE_Y, WORLD_HEIGHT, WORLD_WIDTH,
} from './config.js';
import { createBody, createStaticBody, localToWorld, stepPhysics, wakeBody } from './physics.js';

export const EVENT_LINE = 1;
export const EVENT_STAR = 2;
export const EVENT_SNAP = 4;

const PEDESTAL_X = 1085;
const PEDESTAL_TOP = 520;

/** A fresh world: ground, the star pedestal and the star, nothing else. */
export function createWorld(random) {
  const world = {
    random,
    bodies: [],
    springs: [],
    particles: [],
    rings: [],
    flashes: [],
    time: 0,
    shake: 0,
    score: 0,
    bestHeightPx: 0,
    lineReached: false,
    starDown: false,
    star: null,
    pedestal: null,
    message: '',
    messageUntil: 0,
    grabbed: null,
    grabPoint: null,
    linkFrom: null,
    wind: null,
    stats: { spawned: 0, exploded: 0, snapped: 0 },
  };
  resetWorld(world);
  return world;
}

export function resetWorld(world) {
  world.bodies = [];
  world.springs = [];
  world.particles = [];
  world.rings = [];
  world.flashes = [];
  world.time = 0;
  world.shake = 0;
  world.score = 0;
  world.bestHeightPx = 0;
  world.lineReached = false;
  world.starDown = false;
  world.grabbed = null;
  world.grabPoint = null;
  world.linkFrom = null;
  world.wind = null;
  world.stats = { spawned: 0, exploded: 0, snapped: 0 };
  world.message = '';
  world.messageUntil = 0;
  // The pedestal is a static stone block; the star is a small golden ball on top.
  const pedestal = createStaticBody('stone', PEDESTAL_X, PEDESTAL_TOP + 22, 0);
  pedestal.w = 110;
  pedestal.h = 44;
  pedestal.kind = 'pedestal';
  world.pedestal = pedestal;
  world.bodies.push(pedestal);
  const star = createBody('marble', PEDESTAL_X, PEDESTAL_TOP - 16, 0);
  star.kind = 'star';
  star.mass = 2;
  star.invMass = 0.5;
  star.restitution = 0.2;
  world.star = star;
  world.bodies.push(star);
  // A few starter parts so the yard never opens empty.
  spawnBody(world, 'crate', 210, GROUND_Y - 28, 0.08);
  spawnBody(world, 'plank', 300, GROUND_Y - 8, -0.05);
  spawnBody(world, 'ball', 390, GROUND_Y - 24, 0);
  world.stats.spawned = 0;
}

/** Drop a part into the world; returns the body or null when the yard is full. */
export function spawnBody(world, kind, x, y, angle) {
  const live = world.bodies.filter((b) => !b.dead).length;
  if (live >= MAX_BODIES) return null;
  const body = createBody(kind, x, y, angle ?? world.random.range(-0.12, 0.12));
  world.bodies.push(body);
  world.stats.spawned += 1;
  return body;
}

export function removeBody(world, body) {
  body.dead = true;
  world.springs = world.springs.filter((s) => s.a !== body && s.b !== body);
  if (world.grabbed === body) world.grabbed = null;
  if (world.linkFrom === body) world.linkFrom = null;
  puff(world, body.x, body.y, 10, '#cbb98a');
}

export function bodyAt(world, x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i -= 1) {
    const body = world.bodies[i];
    if (body.dead || body.static) continue;
    if (body.shape === 'circle') {
      if (Math.hypot(x - body.x, y - body.y) <= body.r + 4) return body;
    } else {
      const cos = Math.cos(-body.angle);
      const sin = Math.sin(-body.angle);
      const dx = x - body.x;
      const dy = y - body.y;
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;
      if (Math.abs(lx) <= body.w / 2 + 4 && Math.abs(ly) <= body.h / 2 + 4) return body;
    }
  }
  return null;
}

/** Tie two bodies with a rope between the points the player clicked. */
export function linkBodies(world, a, ax, ay, b, bx, by) {
  if (!a || !b || a === b) return null;
  const pa = localToWorld(a, ax - a.x, ay - a.y);
  const pb = localToWorld(b, bx - b.x, by - b.y);
  const rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
  const spring = {
    id: world.springs.length + 1,
    a, b,
    ax: ax - a.x, ay: ay - a.y,
    bx: bx - b.x, by: by - b.y,
    rest: Math.max(30, rest),
    broken: false,
  };
  world.springs.push(spring);
  wakeBody(a);
  wakeBody(b);
  return spring;
}

export function explodeAt(world, x, y, radius = 190, power = 900) {
  world.stats.exploded += 1;
  world.rings.push({ x, y, r: 12, max: radius, life: 1 });
  world.flashes.push({ x, y, life: 1 });
  world.shake = Math.max(world.shake, 14);
  burst(world, x, y, 26, ['#ff9a3c', '#ff5a3c', '#ffd23c', '#8a8a8a']);
  for (const body of world.bodies) {
    if (body.dead || body.static || body.frozen) continue;
    const dx = body.x - x;
    const dy = body.y - y;
    const dist = Math.hypot(dx, dy);
    if (dist > radius + (body.shape === 'circle' ? body.r : 40)) continue;
    const falloff = 1 - dist / (radius + 60);
    const force = power * falloff;
    const nx = dist === 0 ? 0 : dx / dist;
    const ny = dist === 0 ? -1 : dy / dist;
    wakeBody(body);
    body.vx += nx * force * body.invMass * 12;
    body.vy += (ny * force - 260 * falloff) * body.invMass * 12;
    body.av += world.random.range(-3, 3) * falloff;
    body.flash = 1;
  }
}

export function quake(world) {
  world.shake = Math.max(world.shake, 18);
  for (const body of world.bodies) {
    if (body.dead || body.static || body.frozen) continue;
    wakeBody(body);
    body.vx += world.random.range(-260, 260);
    body.vy += world.random.range(-90, 10);
    body.av += world.random.range(-2.5, 2.5);
  }
  for (let i = 0; i < 40; i += 1) {
    puff(world, world.random.range(60, WORLD_WIDTH - 60), GROUND_Y - 4, 1, '#b9a06a');
  }
}

/** A gust centred on (x, y) blowing toward `direction` (-1 left, 1 right). */
export function blowWind(world, x, y, direction) {
  world.wind = { x, y, direction, until: world.time + 0.12 };
  for (const body of world.bodies) {
    if (body.dead || body.static || body.frozen) continue;
    const dist = Math.hypot(body.x - x, body.y - y);
    if (dist > 300) continue;
    const falloff = 1 - dist / 300;
    wakeBody(body);
    body.vx += direction * 620 * falloff * STEP;
    body.vy -= 40 * falloff * STEP;
  }
  for (let i = 0; i < 2; i += 1) {
    world.particles.push({
      x: x + world.random.range(-30, 30),
      y: y + world.random.range(-24, 24),
      vx: direction * world.random.range(180, 420),
      vy: world.random.range(-30, 30),
      life: 0.5,
      maxLife: 0.5,
      size: world.random.range(2, 4),
      color: 'rgba(255,255,255,0.55)',
      gravity: 0,
    });
  }
}

export function toggleFreeze(world, body) {
  if (!body || body.static) return false;
  body.frozen = !body.frozen;
  if (!body.frozen) {
    body.sleeping = false;
    body.sleepTimer = 0;
  } else {
    body.vx = 0;
    body.vy = 0;
    body.av = 0;
  }
  return body.frozen;
}

export function freezeAll(world, frozen) {
  for (const body of world.bodies) {
    if (body.dead || body.static) continue;
    body.frozen = frozen;
    if (frozen) {
      body.vx = 0;
      body.vy = 0;
      body.av = 0;
    } else {
      body.sleeping = false;
      body.sleepTimer = 0;
    }
  }
}

export function puff(world, x, y, count, color) {
  for (let i = 0; i < count; i += 1) {
    if (world.particles.length >= MAX_PARTICLES) return;
    world.particles.push({
      x: x + world.random.range(-8, 8),
      y: y + world.random.range(-8, 8),
      vx: world.random.range(-70, 70),
      vy: world.random.range(-110, -10),
      life: world.random.range(0.35, 0.7),
      maxLife: 0.7,
      size: world.random.range(2, 5),
      color,
      gravity: 300,
    });
  }
}

function burst(world, x, y, count, colors) {
  for (let i = 0; i < count; i += 1) {
    if (world.particles.length >= MAX_PARTICLES) return;
    const angle = world.random.range(0, Math.PI * 2);
    const speed = world.random.range(90, 420);
    world.particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 120,
      life: world.random.range(0.4, 0.9),
      maxLife: 0.9,
      size: world.random.range(2, 6),
      color: colors[Math.floor(world.random.range(0, colors.length))],
      gravity: 500,
    });
  }
}

export function confetti(world, x, y) {
  const colors = ['#ffd23c', '#ff5a7a', '#4ecdc4', '#7ab8ff', '#a78bfa'];
  for (let i = 0; i < 60; i += 1) {
    if (world.particles.length >= MAX_PARTICLES) return;
    world.particles.push({
      x: x + world.random.range(-40, 40),
      y: y + world.random.range(-20, 20),
      vx: world.random.range(-160, 160),
      vy: world.random.range(-320, -60),
      life: world.random.range(0.9, 1.6),
      maxLife: 1.6,
      size: world.random.range(3, 6),
      color: colors[Math.floor(world.random.range(0, colors.length))],
      gravity: 420,
    });
  }
}

function showMessage(world, text, seconds = 2.5) {
  world.message = text;
  world.messageUntil = world.time + seconds;
}

/** Highest point any live part reaches above the ground, in pixels. */
function topOf(body) {
  if (body.shape === 'circle') return body.y - body.r;
  let top = Infinity;
  const hw = body.w / 2;
  const hh = body.h / 2;
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  for (const [lx, ly] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
    top = Math.min(top, body.y + lx * sin + ly * cos);
  }
  return top;
}

function checkGoals(world) {
  let events = 0;
  let highest = 0;
  for (const body of world.bodies) {
    if (body.dead || body.static || body.kind === 'star') continue;
    highest = Math.max(highest, GROUND_Y - topOf(body));
  }
  world.bestHeightPx = Math.max(world.bestHeightPx, highest);
  if (!world.lineReached && world.bestHeightPx >= GROUND_Y - TARGET_LINE_Y) {
    world.lineReached = true;
    events |= EVENT_LINE;
    showMessage(world, 'LINE REACHED!  +300', 3);
    confetti(world, WORLD_WIDTH / 2, TARGET_LINE_Y + 40);
  }
  const star = world.star;
  if (!world.starDown && star && !star.dead) {
    const offPedestal = Math.abs(star.x - PEDESTAL_X) > 62 || star.y > PEDESTAL_TOP + 26;
    if (offPedestal && star.y > PEDESTAL_TOP - 10) {
      world.starDown = true;
      events |= EVENT_STAR;
      showMessage(world, 'STAR KNOCKED OFF!  +500', 3);
      confetti(world, star.x, star.y - 30);
    }
  }
  return events;
}

/** One fixed step of the whole world: physics, particles, goals, grab spring. */
export function stepWorld(world, dt = STEP) {
  world.time += dt;
  world.shake = Math.max(0, world.shake - dt * 26);
  if (world.wind && world.time > world.wind.until) world.wind = null;
  // The grab is a spring from the mouse to the grabbed body.
  if (world.grabbed && world.grabPoint) {
    const body = world.grabbed;
    if (body.dead) {
      world.grabbed = null;
    } else {
      wakeBody(body);
      const kx = (world.grabPoint.x - body.x) * 22;
      const ky = (world.grabPoint.y - body.y) * 22;
      body.vx += kx * dt * 8;
      body.vy += ky * dt * 8;
      body.vx *= 0.86;
      body.vy *= 0.86;
      body.av *= 0.9;
    }
  }
  stepPhysics(world.bodies, world.springs, dt, {
    onHardHit(contact, impulse) {
      if (impulse > 26 && contact.py > GROUND_Y - 4) {
        puff(world, contact.px, GROUND_Y - 2, 2, '#c9b183');
      }
      const target = contact.a.sleeping ? contact.b : contact.a;
      if (target && impulse > 30) target.flash = Math.min(1, impulse / 60);
    },
    onSnap(x, y) {
      world.stats.snapped += 1;
      puff(world, x, y, 8, '#8a6d3b');
    },
  });
  world.springs = world.springs.filter((s) => !s.broken);
  world.bodies = world.bodies.filter((b) => !b.dead);
  // Particles.
  for (const p of world.particles) {
    p.life -= dt;
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.y > GROUND_Y) {
      p.y = GROUND_Y;
      p.vy *= -0.3;
      p.vx *= 0.7;
    }
  }
  world.particles = world.particles.filter((p) => p.life > 0);
  for (const ring of world.rings) {
    ring.life -= dt * 2.2;
    ring.r += dt * 420;
  }
  world.rings = world.rings.filter((r) => r.life > 0);
  for (const flash of world.flashes) flash.life -= dt * 3;
  world.flashes = world.flashes.filter((f) => f.life > 0);
  const events = checkGoals(world);
  // Height points: ten points per metre of best height, plus the goal bonuses.
  world.score = Math.floor((world.bestHeightPx / PX_PER_METRE) * 10)
    + (world.lineReached ? LINE_BONUS : 0)
    + (world.starDown ? STAR_BONUS : 0);
  return events;
}

export function heightMetres(world) {
  return world.bestHeightPx / PX_PER_METRE;
}

export function liveBodyCount(world) {
  return world.bodies.filter((b) => !b.dead && !b.static).length;
}

export function isSpawnTool(toolId) {
  return SPAWN_TOOL_IDS.includes(toolId);
}

export function partName(kind) {
  return PARTS[kind] ? kind : kind;
}
