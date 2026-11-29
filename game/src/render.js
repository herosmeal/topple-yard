// Everything the player sees: sky, hills, ground, the gold target line, each
// material drawn with its own texture, ropes, particles, and the screen overlays.
import {
  GROUND_Y, PX_PER_METRE, TARGET_LINE_Y, WORLD_HEIGHT, WORLD_WIDTH,
} from './config.js';
import { boxCorners } from './physics.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';

const CLOUDS = [
  { x: 140, y: 90, s: 1.0, speed: 6 },
  { x: 520, y: 150, s: 0.7, speed: 9 },
  { x: 880, y: 70, s: 1.2, speed: 5 },
  { x: 1150, y: 180, s: 0.8, speed: 8 },
];

/** Deterministic speckles for a body, from its id: stable across frames. */
function speckle(randomSeed, count, range) {
  let seed = randomSeed * 2654435761 >>> 0;
  const out = [];
  for (let i = 0; i < count; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const a = seed / 4294967296;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const b = seed / 4294967296;
    out.push([(a - 0.5) * range, (b - 0.5) * range]);
  }
  return out;
}

function drawStarPath(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? r : r * 0.45;
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function woodFill(ctx, body) {
  const gradient = ctx.createLinearGradient(0, -body.h / 2, 0, body.h / 2);
  gradient.addColorStop(0, '#c08a4a');
  gradient.addColorStop(0.5, '#a96f33');
  gradient.addColorStop(1, '#8a5a28');
  ctx.fillStyle = gradient;
  ctx.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
  ctx.strokeStyle = 'rgba(90,55,20,0.55)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-body.w / 2, -body.h / 2, body.w, body.h);
  // Grain lines along the length.
  ctx.strokeStyle = 'rgba(120,75,30,0.5)';
  ctx.lineWidth = 1;
  const lines = Math.max(1, Math.floor(body.h / 7));
  for (let i = 1; i <= lines; i += 1) {
    const y = -body.h / 2 + (body.h * i) / (lines + 1);
    ctx.beginPath();
    ctx.moveTo(-body.w / 2 + 4, y);
    ctx.bezierCurveTo(-body.w / 6, y + 2, body.w / 6, y - 2, body.w / 2 - 4, y);
    ctx.stroke();
  }
}

function steelFill(ctx, body) {
  const gradient = ctx.createLinearGradient(0, -body.h / 2, 0, body.h / 2);
  gradient.addColorStop(0, '#c7d2dd');
  gradient.addColorStop(0.5, '#8b9aa8');
  gradient.addColorStop(1, '#5d6b78');
  ctx.fillStyle = gradient;
  ctx.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
  ctx.strokeStyle = '#46525e';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-body.w / 2, -body.h / 2, body.w, body.h);
  // Rivets along both edges.
  ctx.fillStyle = '#3d4750';
  const count = Math.max(2, Math.floor(body.w / 36));
  for (let i = 0; i < count; i += 1) {
    const x = -body.w / 2 + 14 + (i * (body.w - 28)) / Math.max(1, count - 1);
    ctx.beginPath();
    ctx.arc(x, -body.h / 2 + 4, 2.2, 0, Math.PI * 2);
    ctx.arc(x, body.h / 2 - 4, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function stoneFill(ctx, body) {
  const gradient = ctx.createLinearGradient(0, -body.h / 2, 0, body.h / 2);
  gradient.addColorStop(0, '#9aa5b1');
  gradient.addColorStop(1, '#6b7683');
  ctx.fillStyle = gradient;
  ctx.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
  ctx.strokeStyle = '#4d5763';
  ctx.lineWidth = 2;
  ctx.strokeRect(-body.w / 2, -body.h / 2, body.w, body.h);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  for (const [sx, sy] of speckle(body.id, 9, 1)) {
    ctx.beginPath();
    ctx.arc(sx * body.w * 0.8, sy * body.h * 0.8, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(70,80,92,0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-body.w / 2 + 6, 0);
  ctx.lineTo(body.w / 2 - 6, 0);
  ctx.stroke();
}

function drawBody(ctx, body) {
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  if (body.shape === 'circle') {
    if (body.kind === 'star') {
      ctx.save();
      ctx.shadowColor = '#ffd23c';
      ctx.shadowBlur = 18;
      drawStarPath(ctx, 0, 0, body.r + 6);
      ctx.fillStyle = '#ffd23c';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#c8930a';
      ctx.lineWidth = 2;
      ctx.stroke();
      drawStarPath(ctx, 0, 0, (body.r + 6) * 0.5);
      ctx.fillStyle = '#fff3b0';
      ctx.fill();
      ctx.restore();
    } else if (body.kind === 'marble') {
      const gradient = ctx.createRadialGradient(-body.r * 0.35, -body.r * 0.4, 2, 0, 0, body.r);
      gradient.addColorStop(0, '#e8eef4');
      gradient.addColorStop(0.55, '#8b9aa8');
      gradient.addColorStop(1, '#4d5a66');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(0, 0, body.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3d4750';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      const gradient = ctx.createRadialGradient(-body.r * 0.35, -body.r * 0.4, 2, 0, 0, body.r);
      gradient.addColorStop(0, '#ff8a5c');
      gradient.addColorStop(0.55, '#e8442e');
      gradient.addColorStop(1, '#a11f14');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(0, 0, body.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7c160c';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Seam so spin is visible.
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-body.r * 0.7, 0);
      ctx.lineTo(body.r * 0.7, 0);
      ctx.stroke();
    }
  } else if (body.kind === 'plank' || body.kind === 'crate') {
    woodFill(ctx, body);
    if (body.kind === 'crate') {
      ctx.strokeStyle = 'rgba(90,55,20,0.7)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-body.w / 2, -body.h / 2);
      ctx.lineTo(body.w / 2, body.h / 2);
      ctx.moveTo(body.w / 2, -body.h / 2);
      ctx.lineTo(-body.w / 2, body.h / 2);
      ctx.stroke();
    }
  } else if (body.kind === 'beam') {
    steelFill(ctx, body);
  } else if (body.kind === 'pedestal') {
    stoneFill(ctx, body);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(-body.w / 2 + 4, -body.h / 2 + 3, body.w - 8, 4);
  } else {
    stoneFill(ctx, body);
  }
  if (body.flash > 0) {
    ctx.globalAlpha = body.flash * 0.55;
    ctx.fillStyle = '#ffffff';
    if (body.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, body.r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
    }
    ctx.globalAlpha = 1;
  }
  if (body.frozen) {
    ctx.fillStyle = 'rgba(140,210,255,0.45)';
    if (body.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, body.r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(-body.w / 2, -body.h / 2, body.w, body.h);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-6, -6);
    ctx.lineTo(6, 6);
    ctx.moveTo(6, -6);
    ctx.lineTo(-6, 6);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRope(ctx, spring) {
  const a = { x: spring.a.x, y: spring.a.y };
  const b = { x: spring.b.x, y: spring.b.y };
  // Anchor points in world space.
  const pa = rotatePoint(spring.a, spring.ax, spring.ay);
  const pb = rotatePoint(spring.b, spring.bx, spring.by);
  const mx = (pa.x + pb.x) / 2;
  const my = (pa.y + pb.y) / 2 + Math.hypot(pb.x - pa.x, pb.y - pa.y) * 0.06;
  ctx.strokeStyle = '#7a5a2e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pa.x, pa.y);
  ctx.quadraticCurveTo(mx, my, pb.x, pb.y);
  ctx.stroke();
  ctx.fillStyle = '#5d421f';
  ctx.beginPath();
  ctx.arc(pa.x, pa.y, 3.5, 0, Math.PI * 2);
  ctx.arc(pb.x, pb.y, 3.5, 0, Math.PI * 2);
  ctx.fill();
  void a;
  void b;
}

function rotatePoint(body, lx, ly) {
  const cos = Math.cos(body.angle);
  const sin = Math.sin(body.angle);
  return { x: body.x + lx * cos - ly * sin, y: body.y + lx * sin + ly * cos };
}

function drawBackground(ctx, world) {
  const sky = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
  sky.addColorStop(0, '#7ec8e3');
  sky.addColorStop(0.55, '#bfe3ee');
  sky.addColorStop(0.8, '#ffe9b8');
  sky.addColorStop(1, '#ffd9a0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  // Sun with a soft glow.
  ctx.save();
  ctx.shadowColor = '#ffdf6b';
  ctx.shadowBlur = 40;
  ctx.fillStyle = '#ffdf6b';
  ctx.beginPath();
  ctx.arc(1120, 105, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Drifting clouds.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const cloud of CLOUDS) {
    const span = WORLD_WIDTH + 320;
    const cx = ((cloud.x + world.time * cloud.speed + 160) % span) - 160;
    const cy = cloud.y;
    const s = cloud.s;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 52 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 34 * s, cy + 6 * s, 34 * s, 15 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 36 * s, cy + 7 * s, 36 * s, 15 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Far hills, two layers.
  ctx.fillStyle = '#8fb996';
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  for (let x = 0; x <= WORLD_WIDTH; x += 40) {
    ctx.lineTo(x, GROUND_Y - 70 - Math.sin(x / 260) * 34 - Math.sin(x / 90) * 12);
  }
  ctx.lineTo(WORLD_WIDTH, GROUND_Y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#6da377';
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  for (let x = 0; x <= WORLD_WIDTH; x += 40) {
    ctx.lineTo(x, GROUND_Y - 34 - Math.sin(x / 190 + 2) * 22);
  }
  ctx.lineTo(WORLD_WIDTH, GROUND_Y);
  ctx.closePath();
  ctx.fill();
  // Ground: dirt with a grassy top.
  const dirt = ctx.createLinearGradient(0, GROUND_Y, 0, WORLD_HEIGHT);
  dirt.addColorStop(0, '#9c6b3f');
  dirt.addColorStop(1, '#6e4525');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, GROUND_Y, WORLD_WIDTH, WORLD_HEIGHT - GROUND_Y);
  ctx.fillStyle = '#5da24a';
  ctx.fillRect(0, GROUND_Y, WORLD_WIDTH, 12);
  ctx.fillStyle = '#4c8a3d';
  for (let x = 8; x < WORLD_WIDTH; x += 26) {
    ctx.beginPath();
    ctx.moveTo(x, GROUND_Y + 12);
    ctx.lineTo(x + 5, GROUND_Y + 2);
    ctx.lineTo(x + 10, GROUND_Y + 12);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (const [sx, sy] of speckle(7, 40, 1)) {
    ctx.beginPath();
    ctx.arc(WORLD_WIDTH / 2 + sx * WORLD_WIDTH * 0.96, GROUND_Y + 24 + sy * 28, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTargetLine(ctx, world) {
  const reached = world.lineReached;
  ctx.save();
  ctx.setLineDash([14, 10]);
  ctx.strokeStyle = reached ? '#37c978' : '#e8a91c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, TARGET_LINE_Y);
  ctx.lineTo(WORLD_WIDTH, TARGET_LINE_Y);
  ctx.stroke();
  ctx.setLineDash([]);
  // Label tab on the left.
  ctx.fillStyle = reached ? '#37c978' : '#e8a91c';
  ctx.beginPath();
  ctx.roundRect(12, TARGET_LINE_Y - 34, 168, 28, 6);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(reached ? '✓ TARGET REACHED' : 'TARGET  ·  12 m', 22, TARGET_LINE_Y - 19);
  // Flag on the right end.
  ctx.strokeStyle = '#8a6d1c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(WORLD_WIDTH - 46, TARGET_LINE_Y);
  ctx.lineTo(WORLD_WIDTH - 46, TARGET_LINE_Y - 34);
  ctx.stroke();
  ctx.fillStyle = reached ? '#37c978' : '#e8a91c';
  ctx.beginPath();
  ctx.moveTo(WORLD_WIDTH - 46, TARGET_LINE_Y - 34);
  ctx.lineTo(WORLD_WIDTH - 14, TARGET_LINE_Y - 26);
  ctx.lineTo(WORLD_WIDTH - 46, TARGET_LINE_Y - 18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHeightRuler(ctx, world) {
  const metres = Math.floor(world.bestHeightPx / PX_PER_METRE);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let m = 0; m <= 12; m += 1) {
    const y = GROUND_Y - m * PX_PER_METRE;
    ctx.beginPath();
    ctx.moveTo(26, y);
    ctx.lineTo(m % 3 === 0 ? 46 : 36, y);
    ctx.stroke();
    if (m % 3 === 0) ctx.fillText(`${m} m`, 52, y);
  }
  // Marker at the best height so far.
  const my = GROUND_Y - world.bestHeightPx;
  ctx.fillStyle = '#e8442e';
  ctx.beginPath();
  ctx.moveTo(26, my);
  ctx.lineTo(40, my - 6);
  ctx.lineTo(40, my + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillText(`${(world.bestHeightPx / PX_PER_METRE).toFixed(1)} m  ·  best ${metres} m`, 52, my);
  ctx.restore();
}

function drawParticles(ctx, world) {
  for (const p of world.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;
  for (const ring of world.rings) {
    ctx.globalAlpha = Math.max(0, ring.life);
    ctx.strokeStyle = '#ff9a3c';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const flash of world.flashes) {
    ctx.globalAlpha = Math.max(0, flash.life) * 0.35;
    ctx.fillStyle = '#fff2c8';
    ctx.beginPath();
    ctx.arc(flash.x, flash.y, 90, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawGhost(ctx, world, ui) {
  const pointer = ui.pointer;
  if (!pointer || !pointer.inside) return;
  const { x, y } = pointer;
  ctx.save();
  ctx.globalAlpha = 0.45;
  if (ui.tool === 'ball') {
    ctx.fillStyle = '#e8442e';
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, Math.PI * 2);
    ctx.fill();
  } else if (ui.tool === 'crate' || ui.tool === 'stone' || ui.tool === 'plank' || ui.tool === 'beam') {
    const sizes = { crate: [56, 56], stone: [64, 44], plank: [168, 15], beam: [224, 13] };
    const [w, h] = sizes[ui.tool];
    ctx.translate(x, y);
    ctx.rotate(0.06);
    ctx.fillStyle = ui.tool === 'beam' ? '#8b9aa8' : ui.tool === 'stone' ? '#6b7683' : '#a96f33';
    ctx.fillRect(-w / 2, -h / 2, w, h);
  } else if (ui.tool === 'bomb') {
    ctx.strokeStyle = '#e8442e';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(x, y, 190, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#e8442e';
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fill();
  } else if (ui.tool === 'wind') {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x - 70, y + i * 22);
      ctx.lineTo(x + 70, y + i * 22);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 70, y + i * 22);
      ctx.lineTo(x + 52, y + i * 22 - 8);
      ctx.moveTo(x + 70, y + i * 22);
      ctx.lineTo(x + 52, y + i * 22 + 8);
      ctx.stroke();
    }
  }
  ctx.restore();
  // Rope being aimed, and the grab line.
  if (ui.tool === 'link' && world.linkFrom) {
    ctx.strokeStyle = '#7a5a2e';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(world.linkFrom.x, world.linkFrom.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (world.grabbed && world.grabPoint) {
    ctx.strokeStyle = 'rgba(40,40,40,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(world.grabbed.x, world.grabbed.y);
    ctx.lineTo(world.grabPoint.x, world.grabPoint.y);
    ctx.stroke();
    ctx.fillStyle = 'rgba(40,40,40,0.65)';
    ctx.beginPath();
    ctx.arc(world.grabPoint.x, world.grabPoint.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMessage(ctx, world) {
  if (!world.message || world.time > world.messageUntil) return;
  const remaining = world.messageUntil - world.time;
  const alpha = Math.min(1, remaining / 0.6);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = '#fff';
  ctx.fillText(world.message, WORLD_WIDTH / 2, 300);
  ctx.restore();
}

function drawTitle(ctx, world, ui) {
  ctx.save();
  ctx.fillStyle = 'rgba(20,32,52,0.55)';
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#ffd23c';
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.fillText('TOPPLE YARD', WORLD_WIDTH / 2, 210);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('Build it up. Knock it down. Reach the line.', WORLD_WIDTH / 2, 285);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = '#e8f4ff';
  ctx.fillText('Stack crates, planks and beams · tie them with ropes · then bomb, shake or blow them apart', WORLD_WIDTH / 2, 335);
  ctx.fillText('Goals: build a tower to the gold line (12 m) and knock the star off its pedestal.', WORLD_WIDTH / 2, 368);
  const blink = Math.floor(world.time * 2) % 2 === 0;
  if (blink) {
    ctx.fillStyle = '#ffd23c';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('Click or press Space to play', WORLD_WIDTH / 2, 440);
  }
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('1–5 spawn parts · 6 link · 7 grab · 8 erase · 9 wind · 0 bomb · F freeze · Q quake · R reset', WORLD_WIDTH / 2, 500);
  if (ui.best > 0) {
    ctx.fillStyle = '#ffd23c';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(`Best score: ${ui.best}`, WORLD_WIDTH / 2, 545);
  }
  ctx.restore();
}

function drawPaused(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(20,32,52,0.5)';
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 52px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PAUSED', WORLD_WIDTH / 2, WORLD_HEIGHT / 2 - 10);
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText('Press Space or P to keep playing', WORLD_WIDTH / 2, WORLD_HEIGHT / 2 + 40);
  ctx.restore();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    scale = Math.min(canvas.width / WORLD_WIDTH, canvas.height / WORLD_HEIGHT);
    offsetX = (canvas.width - WORLD_WIDTH * scale) / 2;
    offsetY = (canvas.height - WORLD_HEIGHT * scale) / 2;
  }

  resize();
  window.addEventListener('resize', resize);

  function toWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * (canvas.width / rect.width);
    const py = (clientY - rect.top) * (canvas.height / rect.height);
    return {
      x: (px - offsetX) / scale,
      y: (py - offsetY) / scale,
      inside: px >= offsetX && px <= offsetX + WORLD_WIDTH * scale && py >= offsetY && py <= offsetY + WORLD_HEIGHT * scale,
    };
  }

  function draw(world, screen, ui) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#1c2733';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const shakeX = world.shake > 0 ? (Math.sin(world.time * 61) * world.shake * 0.5) : 0;
    const shakeY = world.shake > 0 ? (Math.cos(world.time * 53) * world.shake * 0.4) : 0;
    ctx.setTransform(scale, 0, 0, scale, offsetX + shakeX * scale, offsetY + shakeY * scale);
    drawBackground(ctx, world);
    drawTargetLine(ctx, world);
    drawHeightRuler(ctx, world);
    for (const spring of world.springs) {
      if (!spring.broken) drawRope(ctx, spring);
    }
    const sorted = [...world.bodies].sort((a, b) => (a.static ? -1 : 0) - (b.static ? -1 : 0));
    for (const body of sorted) {
      if (!body.dead) drawBody(ctx, body);
    }
    drawParticles(ctx, world);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawGhost(ctx, world, ui);
    drawMessage(ctx, world);
    if (screen === SCREEN_TITLE) drawTitle(ctx, world, ui);
    if (screen === SCREEN_PAUSED) drawPaused(ctx);
    // Debug aid: show a body's corners when the world asks for it.
    void boxCorners;
  }

  return { draw, resize, toWorld };
}
