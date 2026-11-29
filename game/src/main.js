// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps, and the renderer paints what is there. The game moves between
// three screens: title, play and paused.
//
// ?seed=N fixes the spawn pattern. ?shot=start|build|collapse|goal (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP, TOOLS } from './config.js';
import { createRandom } from './random.js';
import {
  blowWind, bodyAt, createWorld, explodeAt, freezeAll, heightMetres,
  linkBodies, liveBodyCount, quake, removeBody, resetWorld, spawnBody, stepWorld,
} from './world.js';
import {
  ACTION_CLEAR, ACTION_CONFIRM, ACTION_FREEZE_ALL, ACTION_PAUSE, ACTION_QUAKE,
  ACTION_RESET, createInput,
} from './input.js';
import { createRenderer, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
// Debug handle for headless play-tests (read-only inspection of the live world).
window.__world = world;
const renderer = createRenderer(canvas);
let frozenAll = false;

// Any uncaught error marks the page so a headless play-test can see it.
window.__errors = [];
window.addEventListener('error', (event) => {
  window.__errors.push(String(event.message || event.error));
});
window.addEventListener('unhandledrejection', (event) => {
  window.__errors.push(String(event.reason));
});

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function updateHudFromWorld() {
  const hudScore = document.getElementById('hud-score');
  const hudHeight = document.getElementById('hud-height');
  const hudParts = document.getElementById('hud-parts');
  const hudStar = document.getElementById('hud-star');
  const hudLine = document.getElementById('hud-line');
  if (!hudScore) return;
  hudScore.textContent = String(world.score);
  hudHeight.textContent = `${heightMetres(world).toFixed(1)} m`;
  hudParts.textContent = String(liveBodyCount(world));
  hudStar.textContent = world.starDown ? '★ Down! +500' : '★ On pedestal';
  hudStar.classList.toggle('done', world.starDown);
  hudLine.textContent = world.lineReached ? '✓ Line reached! +300' : 'Target: 12 m';
  hudLine.classList.toggle('done', world.lineReached);
}

/**
 * Build the toolbar buttons from the TOOLS table, plus Freeze / Quake /
 * Reset. The handlers are the game's own in live play; the shot stager
 * passes inert ones so the staged screenshots show the same toolbar.
 */
function buildToolbar(handlers) {
  const toolbar = document.getElementById('toolbar');
  function markTool(toolId) {
    for (const button of toolbar.querySelectorAll('button[data-tool]')) {
      button.classList.toggle('active', button.dataset.tool === toolId);
      button.setAttribute('aria-pressed', button.dataset.tool === toolId ? 'true' : 'false');
    }
  }
  for (const tool of TOOLS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.tool = tool.id;
    button.title = `${tool.label} — ${tool.hint}`;
    button.setAttribute('aria-label', `${tool.label}: ${tool.hint}`);
    button.innerHTML = `<span class="key">${tool.key}</span><span class="name">${tool.label}</span>`;
    button.addEventListener('click', () => handlers.onTool(tool.id));
    toolbar.appendChild(button);
  }
  const freezeButton = document.createElement('button');
  freezeButton.type = 'button';
  freezeButton.id = 'freeze-btn';
  freezeButton.title = 'Freeze everything in place (F), click again to thaw';
  freezeButton.innerHTML = '<span class="key">F</span><span class="name">Freeze</span>';
  freezeButton.addEventListener('click', () => handlers.onFreeze(freezeButton));
  toolbar.appendChild(freezeButton);

  const quakeButton = document.createElement('button');
  quakeButton.type = 'button';
  quakeButton.title = 'Earthquake: shake the whole yard (Q)';
  quakeButton.innerHTML = '<span class="key">Q</span><span class="name">Quake</span>';
  quakeButton.addEventListener('click', () => handlers.onQuake());
  toolbar.appendChild(quakeButton);

  const resetButton = document.createElement('button');
  resetButton.type = 'button';
  resetButton.title = 'Clear the yard and start over (R)';
  resetButton.innerHTML = '<span class="key">R</span><span class="name">Reset</span>';
  resetButton.addEventListener('click', () => handlers.onReset());
  toolbar.appendChild(resetButton);
  return { markTool, freezeButton };
}

function runShot(name) {
  const scene = stageShot(name, world);
  const ui = { ...scene.ui, best: 0 };
  updateHudFromWorld();
  // The same toolbar as live play, with the shot's tool marked active.
  const { markTool } = buildToolbar({
    onTool: (toolId) => markTool(toolId),
    onFreeze: () => {},
    onQuake: () => {},
    onReset: () => {},
  });
  markTool(scene.ui.tool);
  function paintOnce() {
    renderer.draw(world, scene.screen, ui);
  }
  let painted = 0;
  function paint() {
    paintOnce();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  // Resizing the canvas clears it, so repaint the staged scene after any resize.
  window.addEventListener('resize', () => {
    renderer.resize();
    paintOnce();
  });
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  const hudScore = document.getElementById('hud-score');
  const hudHeight = document.getElementById('hud-height');
  const hudParts = document.getElementById('hud-parts');
  const hudStar = document.getElementById('hud-star');
  const hudLine = document.getElementById('hud-line');
  // Set once the toolbar is built below.
  let toolbarApi = null;

  function announce(message) {
    status.textContent = message;
  }

  function refreshHud() {
    hudScore.textContent = String(world.score);
    hudHeight.textContent = `${heightMetres(world).toFixed(1)} m`;
    hudParts.textContent = String(liveBodyCount(world));
    hudStar.textContent = world.starDown ? '★ Down! +500' : '★ On pedestal';
    hudStar.classList.toggle('done', world.starDown);
    hudLine.textContent = world.lineReached ? '✓ Line reached! +300' : 'Target: 12 m';
    hudLine.classList.toggle('done', world.lineReached);
  }

  function markToolButtons(toolId) {
    // onToolChange only fires on input, after setup, so the toolbar exists.
    if (toolbarApi) toolbarApi.markTool(toolId);
  }

  const controller = {
    world,
    onToolChange(toolId) {
      markToolButtons(toolId);
      world.linkFrom = null;
      announce(`${TOOLS.find((t) => t.id === toolId)?.label ?? toolId} tool.`);
    },
    onSpawn(kind, x, y) {
      const body = spawnBody(world, kind, x, y);
      if (body) announce(`${kind} placed.`);
    },
    onGrabStart(x, y) {
      const body = bodyAt(world, x, y);
      if (body) {
        world.grabbed = body;
        world.grabPoint = { x, y };
      }
    },
    onPointerMove(point) {
      if (world.grabbed) world.grabPoint = { x: point.x, y: point.y };
    },
    onPointerUp() {
      world.grabbed = null;
      world.grabPoint = null;
    },
    onPointerDown() {
      if (screen === SCREEN_TITLE) {
        startGame();
        return true;
      }
      return false;
    },
    onErase(body) {
      removeBody(world, body);
    },
    onLinkClick(body, x, y) {
      if (!world.linkFrom) {
        world.linkFrom = body;
        announce('Link: now click a second part.');
      } else {
        linkBodies(world, world.linkFrom, world.linkFrom.x, world.linkFrom.y, body, x, y);
        world.linkFrom = null;
        announce('Rope tied. It snaps if overstretched.');
      }
    },
    onBomb(x, y) {
      explodeAt(world, x, y);
    },
    onWind(x, y, direction) {
      blowWind(world, x, y, direction);
    },
    onEscape() {
      world.linkFrom = null;
      world.grabbed = null;
    },
  };

  const input = createInput(canvas, renderer, controller);

  // Build the toolbar from the same TOOLS table the keyboard uses.
  toolbarApi = buildToolbar({
    onTool: (toolId) => input.setTool(toolId),
    onFreeze: () => toggleFreezeAll(),
    onQuake: () => quake(world),
    onReset: () => resetGame(),
  });
  const freezeButton = toolbarApi.freezeButton;

  function toggleFreezeAll() {
    frozenAll = !frozenAll;
    freezeAll(world, frozenAll);
    freezeButton.classList.toggle('active', frozenAll);
    announce(frozenAll ? 'Everything frozen.' : 'Thawed.');
  }

  function resetGame() {
    resetWorld(world);
    frozenAll = false;
    freezeButton.classList.remove('active');
    announce('Yard cleared. Build something new.');
  }

  function clearLooseParts() {
    for (const body of [...world.bodies]) {
      if (!body.static && body.kind !== 'star') removeBody(world, body);
    }
    announce('Loose parts cleared.');
  }

  function startGame() {
    resetWorld(world);
    screen = SCREEN_PLAY;
    announce('Playing. Build a tower to the gold line, or knock the star down.');
  }

  function endToTitle() {
    if (world.score > best) {
      best = world.score;
      saveBest(best);
    }
    screen = SCREEN_TITLE;
    announce(`Back to the title screen. Score ${world.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) startGame();
    else if (actions & ACTION_CONFIRM && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (actions & ACTION_QUAKE && screen === SCREEN_PLAY) quake(world);
    if (actions & ACTION_RESET && screen === SCREEN_PLAY) resetGame();
    if (actions & ACTION_FREEZE_ALL && screen === SCREEN_PLAY) toggleFreezeAll();
    if (actions & ACTION_CLEAR && screen === SCREEN_PLAY) clearLooseParts();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE) {
      while (accumulator >= STEP) {
        stepWorld(world, STEP);
        accumulator -= STEP;
      }
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        stepWorld(world, STEP);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    refreshHud();
    renderer.draw(world, screen, {
      tool: input.tool,
      pointer: input.pointer,
      best,
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  // Clicking the title's play hint is handled by onPointerDown; Esc returns there.
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && screen === SCREEN_PLAY) endToTitle();
  });

  markToolButtons(input.tool);
  refreshHud();
  announce('Topple Yard. Click or press Space to play.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
