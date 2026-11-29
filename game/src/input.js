// Mouse and keyboard: every tool the toolbar offers, plus the shortcuts.
// Input never touches the world directly; it calls the controller main.js hands it.
import { SPAWN_TOOL_IDS, TOOLS } from './config.js';
import { bodyAt, isSpawnTool } from './world.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_QUAKE = 4;
export const ACTION_RESET = 8;
export const ACTION_FREEZE_ALL = 16;
export const ACTION_CLEAR = 32;

export function createInput(canvas, renderer, controller) {
  const state = {
    tool: 'plank',
    pointer: { x: 0, y: 0, inside: false, down: false },
    actions: 0,
    mouseDownAt: null,
    lastPoint: null,
    windDirection: 1,
  };

  function setTool(id) {
    if (!TOOLS.some((t) => t.id === id)) return;
    state.tool = id;
    controller.onToolChange(id);
  }

  function pointerFromEvent(event) {
    return renderer.toWorld(event.clientX, event.clientY);
  }

  function useToolAt(point, down) {
    const tool = state.tool;
    if (tool === 'bomb' && down) {
      controller.onBomb(point.x, point.y);
      return;
    }
    if (tool === 'wind') {
      // A gust blows the way the mouse is moving; hold still and it blows right.
      controller.onWind(point.x, point.y, state.windDirection);
      return;
    }
    if (!down) return;
    if (isSpawnTool(tool)) {
      controller.onSpawn(tool, point.x, point.y);
    } else if (tool === 'grab') {
      controller.onGrabStart(point.x, point.y);
    } else if (tool === 'erase') {
      const body = bodyAt(controller.world, point.x, point.y);
      if (body) controller.onErase(body);
    } else if (tool === 'link') {
      const body = bodyAt(controller.world, point.x, point.y);
      if (body) controller.onLinkClick(body, point.x, point.y);
    }
  }

  canvas.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const point = pointerFromEvent(event);
    state.pointer = { ...point, down: true };
    state.mouseDownAt = point;
    if (controller.onPointerDown(point)) return;
    useToolAt(point, true);
  });

  canvas.addEventListener('pointermove', (event) => {
    const point = pointerFromEvent(event);
    state.pointer = { ...point, down: state.pointer.down };
    if (state.lastPoint && Math.abs(point.x - state.lastPoint.x) > 3) {
      state.windDirection = point.x > state.lastPoint.x ? 1 : -1;
    }
    state.lastPoint = point;
    if (state.pointer.down && state.tool === 'wind') useToolAt(point, false);
    if (state.pointer.down) controller.onPointerMove(point);
  });

  function endPointer(event) {
    const point = pointerFromEvent(event);
    state.pointer = { ...point, down: false };
    controller.onPointerUp(point);
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const tool = TOOLS.find((t) => t.key === event.key);
    if (tool) {
      setTool(tool.id);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      state.actions |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (event.key === 'p' || event.key === 'P') {
      state.actions |= ACTION_PAUSE;
    } else if (event.key === 'q' || event.key === 'Q') {
      state.actions |= ACTION_QUAKE;
    } else if (event.key === 'r' || event.key === 'R') {
      state.actions |= ACTION_RESET;
    } else if (event.key === 'f' || event.key === 'F') {
      state.actions |= ACTION_FREEZE_ALL;
    } else if (event.key === 'c' || event.key === 'C') {
      state.actions |= ACTION_CLEAR;
    } else if (event.key === 'Escape') {
      controller.onEscape();
    }
  });

  // The HTML toolbar buttons call this; keep the canvas state in sync.
  function takeActions() {
    const actions = state.actions;
    state.actions = 0;
    return actions;
  }

  return {
    get tool() {
      return state.tool;
    },
    get pointer() {
      return state.pointer;
    },
    setTool,
    takeActions,
    spawnToolIds: SPAWN_TOOL_IDS,
  };
}
