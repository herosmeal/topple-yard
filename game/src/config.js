// Shared constants for Topple Yard: one place for every number the world, the
// renderer and the screenshot scenes agree on, so a tweak here moves the whole game.
export const STEP = 1 / 60;
export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
export const GROUND_Y = 660;
export const GRAVITY = 1400;
export const AIR_DRAG = 0.99;
export const ANGULAR_DRAG = 0.98;
// The gold line the player builds toward: 480 px above the ground, twelve metres.
export const TARGET_LINE_Y = 180;
export const PX_PER_METRE = 40;
export const MAX_BODIES = 140;
export const MAX_PARTICLES = 420;
// Solver passes per fixed step: more passes, steadier stacks.
export const SOLVER_ITERATIONS = 12;
export const SLEEP_SPEED = 9;
export const SLEEP_FRAMES = 28;
export const BEST_KEY = 'topple-yard-best';
export const STAR_BONUS = 500;
export const LINE_BONUS = 300;

// Spawn catalogue: what each toolbar tool drops into the world.
export const PARTS = {
  ball: { shape: 'circle', radius: 24, density: 0.8, restitution: 0.72, friction: 0.55, kind: 'ball' },
  marble: { shape: 'circle', radius: 14, density: 2.6, restitution: 0.35, friction: 0.4, kind: 'marble' },
  crate: { shape: 'box', width: 56, height: 56, density: 1.0, restitution: 0.08, friction: 0.7, kind: 'crate' },
  stone: { shape: 'box', width: 64, height: 44, density: 2.2, restitution: 0.05, friction: 0.85, kind: 'stone' },
  plank: { shape: 'box', width: 168, height: 15, density: 1.0, restitution: 0.1, friction: 0.75, kind: 'plank' },
  beam: { shape: 'box', width: 224, height: 13, density: 2.8, restitution: 0.12, friction: 0.5, kind: 'beam' },
};

// Toolbar tools in the order they appear, with their keyboard shortcut.
export const TOOLS = [
  { id: 'ball', key: '1', label: 'Ball', hint: 'Bouncy rubber ball' },
  { id: 'crate', key: '2', label: 'Crate', hint: 'Light wooden crate' },
  { id: 'plank', key: '3', label: 'Plank', hint: 'Long wooden plank' },
  { id: 'beam', key: '4', label: 'Beam', hint: 'Heavy steel beam' },
  { id: 'stone', key: '5', label: 'Stone', hint: 'Heavy stone block' },
  { id: 'link', key: '6', label: 'Link', hint: 'Tie two parts with a rope' },
  { id: 'grab', key: '7', label: 'Grab', hint: 'Drag parts around' },
  { id: 'erase', key: '8', label: 'Erase', hint: 'Remove a part' },
  { id: 'wind', key: '9', label: 'Wind', hint: 'Hold to blow a gust' },
  { id: 'bomb', key: '0', label: 'Bomb', hint: 'Click to detonate' },
];

export const SPAWN_TOOL_IDS = ['ball', 'crate', 'plank', 'beam', 'stone'];
