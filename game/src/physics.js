// A tiny rigid-body engine written for this game: circles and boxes, gravity,
// SAT box collisions, friction, springs that can snap, and sleep so tall stacks
// settle instead of jittering. Fixed 1/60 s steps, no external code.
import {
  AIR_DRAG, ANGULAR_DRAG, GRAVITY, GROUND_Y, PARTS, SLEEP_FRAMES, SLEEP_SPEED,
  SOLVER_ITERATIONS, WORLD_HEIGHT, WORLD_WIDTH,
} from './config.js';

let nextId = 1;

/** Effective inverse mass: frozen, static and sleeping bodies do not move in a solve. */
function invMassOf(body) {
  return body.static || body.frozen || body.sleeping ? 0 : body.invMass;
}

function invInertiaOf(body) {
  return body.static || body.frozen || body.sleeping ? 0 : body.invInertia;
}

export function createBody(kind, x, y, angle = 0) {
  const spec = PARTS[kind];
  const body = {
    id: nextId += 1,
    kind,
    shape: spec.shape,
    x, y,
    angle,
    vx: 0, vy: 0, av: 0,
    w: spec.width ?? 0,
    h: spec.height ?? 0,
    r: spec.radius ?? 0,
    restitution: spec.restitution,
    friction: spec.friction,
    frozen: false,
    static: false,
    sleeping: false,
    sleepTimer: 0,
    dead: false,
    flash: 0,
  };
  const area = spec.shape === 'circle' ? Math.PI * spec.radius * spec.radius : spec.width * spec.height;
  body.mass = Math.max(1, area * spec.density * 0.004);
  body.invMass = 1 / body.mass;
  body.invInertia = spec.shape === 'circle'
    ? 2 / (body.mass * spec.radius * spec.radius)
    : 12 / (body.mass * (spec.width * spec.width + spec.height * spec.height));
  return body;
}

export function createStaticBody(kind, x, y, angle = 0) {
  const body = createBody(kind, x, y, angle);
  body.static = true;
  return body;
}

/** The four corners of a box body, clockwise from top-left in world space. */
export function boxCorners(body) {
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  const hw = body.w / 2;
  const hh = body.h / 2;
  const local = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return local.map(([lx, ly]) => ({
    x: body.x + lx * cos - ly * sin,
    y: body.y + lx * sin + ly * cos,
  }));
}

/** Rotate a local offset by a body's angle into world space. */
export function localToWorld(body, lx, ly) {
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  return { x: body.x + lx * cos - ly * sin, y: body.y + lx * sin + ly * cos };
}

function velocityAt(body, px, py) {
  const rx = px - body.x;
  const ry = py - body.y;
  return { x: body.vx - body.av * ry, y: body.vy + body.av * rx };
}

function applyImpulseAt(body, px, py, jx, jy) {
  const im = invMassOf(body);
  if (im === 0) return;
  body.vx += jx * im;
  body.vy += jy * im;
  const rx = px - body.x;
  const ry = py - body.y;
  body.av += (rx * jy - ry * jx) * invInertiaOf(body);
}

export function wakeBody(body) {
  if (body.sleeping) {
    body.sleeping = false;
    body.sleepTimer = 0;
  }
}

function speedOf(body) {
  return Math.hypot(body.vx, body.vy);
}

/**
 * One contact between two bodies (b may be null for the floor/walls, whose normal
 * points back into the world). `jn` accumulates the normal impulse for friction.
 */
function makeContact(a, b, px, py, nx, ny, pen) {
  return { a, b, px, py, nx, ny, pen, jn: 0 };
}

function collideCircleCircle(a, b, contacts) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const min = a.r + b.r;
  if (distSq >= min * min || distSq === 0) return;
  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  contacts.push(makeContact(a, b, a.x + nx * a.r, a.y + ny * a.r, nx, ny, min - dist));
}

function collideCircleBox(circle, box, contacts) {
  // Normal convention (as the solver expects): from A (the circle) toward B (the box).
  const cos = Math.cos(-box.angle);
  const sin = Math.sin(-box.angle);
  const dx = circle.x - box.x;
  const dy = circle.y - box.y;
  const lx = dx * cos - dy * sin;
  const ly = dx * sin + dy * cos;
  const hw = box.w / 2;
  const hh = box.h / 2;
  const cx = Math.max(-hw, Math.min(hw, lx));
  const cy = Math.max(-hh, Math.min(hh, ly));
  const toWorld = (nx, ny) => ({
    x: nx * Math.cos(box.angle) - ny * Math.sin(box.angle),
    y: nx * Math.sin(box.angle) + ny * Math.cos(box.angle),
  });
  if (lx === cx && ly === cy) {
    // Centre inside the box: exit along the shallowest axis.
    const ox = hw - Math.abs(lx);
    const oy = hh - Math.abs(ly);
    let lnx;
    let lny;
    let pen;
    let px;
    let py;
    if (ox < oy) {
      lnx = lx >= 0 ? -1 : 1;
      lny = 0;
      pen = ox + circle.r;
      px = box.x - lnx * hw;
      py = circle.y;
    } else {
      lnx = 0;
      lny = ly >= 0 ? -1 : 1;
      pen = oy + circle.r;
      px = circle.x;
      py = box.y - lny * hh;
    }
    const n = toWorld(lnx, lny);
    contacts.push(makeContact(circle, box, px, py, n.x, n.y, pen));
    return;
  }
  // Closest point on the box to the circle centre; normal from circle toward it.
  const ddx = cx - lx;
  const ddy = cy - ly;
  const distSq = ddx * ddx + ddy * ddy;
  if (distSq >= circle.r * circle.r) return;
  const dist = Math.sqrt(distSq);
  const n = toWorld(ddx / dist, ddy / dist);
  const wx = box.x + cx * Math.cos(box.angle) - cy * Math.sin(box.angle);
  const wy = box.y + cx * Math.sin(box.angle) + cy * Math.cos(box.angle);
  contacts.push(makeContact(circle, box, wx, wy, n.x, n.y, circle.r - dist));
}

function projectBox(corners, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const corner of corners) {
    const dot = corner.x * ax + corner.y * ay;
    if (dot < min) min = dot;
    if (dot > max) max = dot;
  }
  return { min, max };
}

/** Deepest vertex of a box along a direction (for the contact point). */
function supportPoint(corners, dx, dy) {
  let best = corners[0];
  let bestDot = -Infinity;
  for (const corner of corners) {
    const dot = corner.x * dx + corner.y * dy;
    if (dot > bestDot) {
      bestDot = dot;
      best = corner;
    }
  }
  return best;
}

function collideBoxBox(a, b, contacts) {
  const cornersA = boxCorners(a);
  const cornersB = boxCorners(b);
  // The four face axes, each tagged with the box that owns it.
  const axes = [
    { x: Math.cos(a.angle), y: Math.sin(a.angle), owner: a },
    { x: -Math.sin(a.angle), y: Math.cos(a.angle), owner: a },
    { x: Math.cos(b.angle), y: Math.sin(b.angle), owner: b },
    { x: -Math.sin(b.angle), y: Math.cos(b.angle), owner: b },
  ];
  let bestOverlap = Infinity;
  let bestAxis = null;
  for (const axis of axes) {
    const pa = projectBox(cornersA, axis.x, axis.y);
    const pb = projectBox(cornersB, axis.x, axis.y);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return;
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      bestAxis = axis;
    }
  }
  // Face the axis from the reference box toward the incident box.
  const ref = bestAxis.owner;
  const inc = ref === a ? b : a;
  const dx = inc.x - ref.x;
  const dy = inc.y - ref.y;
  let nx = bestAxis.x;
  let ny = bestAxis.y;
  if (dx * nx + dy * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  // Reference face: the face of ref whose outward normal is the axis.
  const refCorners = ref === a ? cornersA : cornersB;
  const incCorners = ref === a ? cornersB : cornersA;
  const refFace = faceVertices(ref, nx, ny, refCorners);
  const incFace = faceVertices(inc, -nx, -ny, incCorners);
  // Clip the incident face against the reference face's side planes, keeping
  // the points behind the reference face: up to two contact points, which is
  // what keeps a box from rocking on another box.
  const tx = -ny;
  const ty = nx;
  const refHalf = (refFace[0].x - refFace[1].x) * tx + (refFace[0].y - refFace[1].y) * ty;
  const refHalfExtent = Math.abs(refHalf) / 2;
  const refCentre = { x: (refFace[0].x + refFace[1].x) / 2, y: (refFace[0].y + refFace[1].y) / 2 };
  let points = clipSegment(incFace, -tx, -ty, refCentre, refHalfExtent);
  points = clipSegment(points, tx, ty, refCentre, refHalfExtent);
  let kept = 0;
  for (const point of points) {
    const separation = (point.x - refCentre.x) * nx + (point.y - refCentre.y) * ny;
    if (separation > 0) continue;
    // Contact normal points from the reference box toward the incident box,
    // and contact.a is the reference box, so the solver's A-to-B rule holds.
    contacts.push(makeContact(ref, inc, point.x, point.y, nx, ny, -separation));
    kept += 1;
    if (kept >= 2) break;
  }
  // Fallback: the deepest single point, if clipping kept nothing.
  if (kept === 0) {
    const pointA = supportPoint(cornersA, nx, ny);
    const pointB = supportPoint(cornersB, -nx, -ny);
    const flip = ref === a ? 1 : -1;
    contacts.push(makeContact(a, b, (pointA.x + pointB.x) / 2, (pointA.y + pointB.y) / 2, nx * flip, ny * flip, bestOverlap));
  }
}

/** The two corners of the face whose outward normal best matches (nx, ny). */
function faceVertices(body, nx, ny, corners) {
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  const axes = [
    { x: cos, y: sin, verts: [1, 2] },
    { x: -cos, y: -sin, verts: [3, 0] },
    { x: -sin, y: cos, verts: [2, 3] },
    { x: sin, y: -cos, verts: [0, 1] },
  ];
  let best = axes[0];
  let bestDot = -Infinity;
  for (const axis of axes) {
    const dot = axis.x * nx + axis.y * ny;
    if (dot > bestDot) {
      bestDot = dot;
      best = axis;
    }
  }
  return best.verts.map((i) => corners[i]);
}

/**
 * Clip a two-point segment to one side of a plane through `centre` with
 * normal (nx, ny): keep points with dot(p - centre, n) <= extent.
 */
function clipSegment(points, nx, ny, centre, extent) {
  if (points.length < 2) return points;
  const dist = (p) => (p.x - centre.x) * nx + (p.y - centre.y) * ny - extent;
  const [p0, p1] = points;
  const d0 = dist(p0);
  const d1 = dist(p1);
  const out = [];
  if (d0 <= 0) out.push(p0);
  if ((d0 <= 0) !== (d1 <= 0)) {
    const t = d0 / (d0 - d1);
    out.push({ x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t });
  }
  if (d1 <= 0) out.push(p1);
  return out;
}

/** Floor and side walls as contacts against a null (immovable) body.
 *  Normals point from the body toward the wall, as the solver expects. */
function collideBounds(body, contacts) {
  if (body.shape === 'circle') {
    if (body.y + body.r > GROUND_Y) {
      contacts.push(makeContact(body, null, body.x, GROUND_Y, 0, 1, body.y + body.r - GROUND_Y));
    }
    if (body.x - body.r < 0) {
      contacts.push(makeContact(body, null, 0, body.y, -1, 0, body.r - body.x));
    }
    if (body.x + body.r > WORLD_WIDTH) {
      contacts.push(makeContact(body, null, WORLD_WIDTH, body.y, 1, 0, body.x + body.r - WORLD_WIDTH));
    }
    if (body.y - body.r < 0) {
      contacts.push(makeContact(body, null, body.x, 0, 0, -1, body.r - body.y));
    }
    return;
  }
  for (const corner of boxCorners(body)) {
    if (corner.y > GROUND_Y) {
      contacts.push(makeContact(body, null, corner.x, GROUND_Y, 0, 1, corner.y - GROUND_Y));
    }
    if (corner.x < 0) {
      contacts.push(makeContact(body, null, 0, corner.y, -1, 0, -corner.x));
    }
    if (corner.x > WORLD_WIDTH) {
      contacts.push(makeContact(body, null, WORLD_WIDTH, corner.y, 1, 0, corner.x - WORLD_WIDTH));
    }
    if (corner.y < 0) {
      contacts.push(makeContact(body, null, corner.x, 0, 0, -1, -corner.y));
    }
  }
}

function solveContactVelocity(contact, onHardHit) {
  const { a, b, px, py, nx, ny } = contact;
  const va = velocityAt(a, px, py);
  const vb = b ? velocityAt(b, px, py) : { x: 0, y: 0 };
  const rvx = vb.x - va.x;
  const rvy = vb.y - va.y;
  const vn = rvx * nx + rvy * ny;
  const raX = px - a.x;
  const raY = py - a.y;
  const rbX = b ? px - b.x : 0;
  const rbY = b ? py - b.y : 0;
  const ima = invMassOf(a);
  const imb = b ? invMassOf(b) : 0;
  const iia = invInertiaOf(a);
  const iib = b ? invInertiaOf(b) : 0;
  const rnA = raX * ny - raY * nx;
  const rnB = b ? rbX * ny - rbY * nx : 0;
  const massSum = ima + imb + rnA * rnA * iia + rnB * rnB * iib;
  if (massSum === 0) return;
  const restitution = b ? Math.min(a.restitution, b.restitution) : a.restitution;
  if (vn < 0) {
    // Restitution only for a real impact: a resting contact must not bounce,
    // or a stack keeps micro-bouncing and never settles.
    const e = vn < -80 ? restitution : 0;
    const j = (-vn * (1 + e)) / massSum;
    const jx = j * nx;
    const jy = j * ny;
    applyImpulseAt(a, px, py, -jx, -jy);
    if (b) applyImpulseAt(b, px, py, jx, jy);
    contact.jn += j;
    if (onHardHit && j > 6) onHardHit(contact, j);
  }
  // Friction: tangent impulse clamped by the normal impulse already applied.
  const tx = -ny;
  const ty = nx;
  const va2 = velocityAt(a, px, py);
  const vb2 = b ? velocityAt(b, px, py) : { x: 0, y: 0 };
  const vt = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
  const rtA = raX * ty - raY * tx;
  const rtB = b ? rbX * ty - rbY * tx : 0;
  const massT = ima + imb + rtA * rtA * iia + rtB * rtB * iib;
  if (massT > 0) {
    const mu = b ? Math.sqrt(a.friction * b.friction) : a.friction;
    let jt = -vt / massT;
    const maxFriction = mu * contact.jn;
    jt = Math.max(-maxFriction, Math.min(maxFriction, jt));
    applyImpulseAt(a, px, py, -jt * tx, -jt * ty);
    if (b) applyImpulseAt(b, px, py, jt * tx, jt * ty);
  }
}

/**
 * Positional correction, applied once per step (not once per solver pass):
 * a body in several contacts at once would otherwise be pushed out several
 * times over and start bouncing, which is what toppled tall stacks.
 */
function solveContactPosition(contact) {
  const { a, b, nx, ny } = contact;
  const ima = invMassOf(a);
  const imb = b ? invMassOf(b) : 0;
  const slop = 0.5;
  const percent = 0.2;
  const correction = Math.max(contact.pen - slop, 0) * percent / (ima + imb || 1);
  if (correction <= 0) return;
  a.x -= nx * correction * ima;
  a.y -= ny * correction * ima;
  if (b) {
    b.x += nx * correction * imb;
    b.y += ny * correction * imb;
  }
}

/** A rope between two bodies: pulls their anchor points to the rest length, snaps when overstretched. */
export function solveSpring(spring, onSnap) {
  if (spring.broken) return;
  const { a, b } = spring;
  const pa = localToWorld(a, spring.ax, spring.ay);
  const pb = localToWorld(b, spring.bx, spring.by);
  const dx = pb.x - pa.x;
  const dy = pb.y - pa.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return;
  if (dist > spring.rest * 1.7) {
    spring.broken = true;
    if (onSnap) onSnap((pa.x + pb.x) / 2, (pa.y + pb.y) / 2);
    return;
  }
  const ima = invMassOf(a);
  const imb = invMassOf(b);
  const sum = ima + imb;
  if (sum === 0) return;
  const diff = (dist - spring.rest) / dist;
  const correction = diff * 0.5;
  a.x += dx * correction * (ima / sum);
  a.y += dy * correction * (ima / sum);
  b.x -= dx * correction * (imb / sum);
  b.y -= dy * correction * (imb / sum);
  wakeBody(a);
  wakeBody(b);
}

function collectContacts(bodies) {
  const contacts = [];
  for (let i = 0; i < bodies.length; i += 1) {
    const a = bodies[i];
    if (a.dead) continue;
    for (let j = i + 1; j < bodies.length; j += 1) {
      const b = bodies[j];
      if (b.dead) continue;
      if (a.static && b.static) continue;
      if (a.sleeping && b.sleeping) continue;
      // Cheap broad phase: bounding circles.
      const reachA = a.shape === 'circle' ? a.r : Math.hypot(a.w, a.h) / 2;
      const reachB = b.shape === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (dx * dx + dy * dy > (reachA + reachB) * (reachA + reachB)) continue;
      if (a.shape === 'circle' && b.shape === 'circle') collideCircleCircle(a, b, contacts);
      else if (a.shape === 'circle') collideCircleBox(a, b, contacts);
      else if (b.shape === 'circle') collideCircleBox(b, a, contacts);
      else collideBoxBox(a, b, contacts);
    }
  }
  for (const body of bodies) {
    if (!body.dead && !body.static) collideBounds(body, contacts);
  }
  return contacts;
}

function integrate(body, dt) {
  if (body.static || body.frozen || body.sleeping || body.dead) return;
  body.vy += GRAVITY * dt;
  body.vx *= AIR_DRAG;
  body.vy *= AIR_DRAG;
  body.av *= ANGULAR_DRAG;
  body.x += body.vx * dt;
  body.y += body.vy * dt;
  body.angle += body.av * dt;
}

/**
 * Sleep pass, run after the solver: a body whose post-solve speed is low for
 * enough frames falls asleep. (Checked here, not in integrate, because gravity
 * re-accelerates a resting body before the solver cancels it each step.)
 */
function updateSleep(bodies) {
  for (const body of bodies) {
    if (body.static || body.frozen || body.dead) continue;
    if (body.sleeping) continue;
    const speed = Math.hypot(body.vx, body.vy);
    if (speed < SLEEP_SPEED && Math.abs(body.av) < 0.06) {
      body.sleepTimer += 1;
      if (body.sleepTimer > SLEEP_FRAMES) {
        body.sleeping = true;
        body.vx = 0;
        body.vy = 0;
        body.av = 0;
      }
    } else {
      body.sleepTimer = 0;
      // Calm damping: a body that is nearly at rest sheds its residual sway
      // fast, so a tall stack stops rocking instead of amplifying it.
      if (speed < 30 && Math.abs(body.av) < 0.2) {
        body.vx *= 0.85;
        body.vy *= 0.85;
        body.av *= 0.85;
      }
    }
  }
}

/**
 * Advance the world one fixed step. `hooks.onHardHit(contact, impulse)` reports
 * impacts for dust and sound-free thuds; `hooks.onSnap(x, y)` reports a rope snapping.
 */
export function stepPhysics(bodies, springs, dt, hooks = {}) {
  for (const body of bodies) integrate(body, dt);
  const contacts = collectContacts(bodies);
  for (let iteration = 0; iteration < SOLVER_ITERATIONS; iteration += 1) {
    for (const contact of contacts) {
      // A fast awake body landing on a sleeper wakes it.
      if (contact.a.sleeping && contact.b && !contact.b.sleeping && speedOf(contact.b) > 40) wakeBody(contact.a);
      if (contact.b && contact.b.sleeping && !contact.a.sleeping && speedOf(contact.a) > 40) wakeBody(contact.b);
      solveContactVelocity(contact, hooks.onHardHit);
    }
    for (const spring of springs) solveSpring(spring, hooks.onSnap);
  }
  for (const contact of contacts) solveContactPosition(contact);
  updateSleep(bodies);
  for (const body of bodies) {
    if (body.flash > 0) body.flash = Math.max(0, body.flash - dt * 3);
  }
}
