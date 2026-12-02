// Wordfall's input: keyboard and pointer, kept screen-agnostic — the loop decides
// what each press means on each screen. Held arrows move the tile cursor; letters
// type straight into the word; clicks and drags pick tiles; button clicks are
// reported by name so the loop can act on them.

import { FIELD, BOARD, GRID } from './config.js';
import { BUTTONS } from './render.js';

export const ACTION_ENTER = 1;
export const ACTION_SPACE = 2;
export const ACTION_PAUSE = 4;
export const ACTION_HINT = 8;
export const ACTION_SHUFFLE = 16;
export const ACTION_MUTE = 32;
export const ACTION_UNDO = 64;

const PAUSE_KEYS = new Set(['KeyP', 'Escape']);

export function createInput(canvas, toField) {
  let actions = 0;
  let typed = [];
  let clicks = [];
  let cursor = { col: 3, row: 7 };
  let hover = null;
  let dragging = false;

  function logicalPoint(event) {
    return toField(event.clientX, event.clientY);
  }

  function cellAtPoint(x, y) {
    for (let col = 0; col < GRID.cols; col += 1) {
      for (let row = 0; row < GRID.rows; row += 1) {
        const cx = BOARD.x + col * (BOARD.cell + BOARD.gap);
        const cy = BOARD.y + row * (BOARD.cell + BOARD.gap);
        if (x >= cx && x < cx + BOARD.cell && y >= cy && y < cy + BOARD.cell) return { col, row };
      }
    }
    return null;
  }

  function buttonAtPoint(x, y) {
    for (const [name, rect] of Object.entries(BUTTONS)) {
      if (x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h) return name;
    }
    return null;
  }

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Enter') {
      if (!event.repeat) actions |= ACTION_ENTER;
    } else if (event.code === 'Space') {
      if (!event.repeat) actions |= ACTION_SPACE;
    } else if (PAUSE_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (event.code === 'KeyH') {
      if (!event.repeat) actions |= ACTION_HINT;
    } else if (event.code === 'KeyS') {
      if (!event.repeat) actions |= ACTION_SHUFFLE;
    } else if (event.code === 'KeyM') {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (event.code === 'Backspace') {
      if (!event.repeat) actions |= ACTION_UNDO;
    } else if (event.code === 'ArrowLeft') {
      if (!event.repeat) cursor.col = Math.max(0, cursor.col - 1);
    } else if (event.code === 'ArrowRight') {
      if (!event.repeat) cursor.col = Math.min(GRID.cols - 1, cursor.col + 1);
    } else if (event.code === 'ArrowUp') {
      if (!event.repeat) cursor.row = Math.max(0, cursor.row - 1);
    } else if (event.code === 'ArrowDown') {
      if (!event.repeat) cursor.row = Math.min(GRID.rows - 1, cursor.row + 1);
    } else if (/^Key[A-Z]$/.test(event.code)) {
      if (!event.repeat) typed.push(event.code.slice(3));
    } else {
      return;
    }
    event.preventDefault();
  });

  // A key released while the tab is hidden never sends keyup: nothing held here
  // needs a keyup, so there is nothing to let go of.
  window.addEventListener('blur', () => {
    dragging = false;
  });

  canvas.addEventListener('pointerdown', (event) => {
    const point = logicalPoint(event);
    const button = buttonAtPoint(point.x, point.y);
    if (button) {
      clicks.push({ kind: 'button', name: button });
      return;
    }
    const cell = cellAtPoint(point.x, point.y);
    if (cell) {
      dragging = true;
      cursor = { ...cell };
      clicks.push({ kind: 'cell', ...cell });
    } else {
      clicks.push({ kind: 'canvas' });
    }
  });

  // Dragging across touching tiles extends the word — the touch-screen way to play.
  canvas.addEventListener('pointermove', (event) => {
    const point = logicalPoint(event);
    hover = cellAtPoint(point.x, point.y);
    if (!dragging || !hover) return;
    const tail = clicks.length > 0 ? clicks[clicks.length - 1] : null;
    if (tail && tail.kind === 'cell' && (tail.col !== hover.col || tail.row !== hover.row)) {
      cursor = { ...hover };
      clicks.push({ kind: 'cell', ...hover });
    }
  });

  canvas.addEventListener('pointerup', () => {
    dragging = false;
  });
  canvas.addEventListener('pointerleave', () => {
    hover = null;
    dragging = false;
  });

  return {
    cursor() {
      return { ...cursor };
    },
    hover() {
      return hover ? { ...hover } : null;
    },
    /** One-shot key presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Letters typed since the last call, in order. */
    takeTyped() {
      const taken = typed;
      typed = [];
      return taken;
    },
    /** Pointer clicks/drags since the last call, in order. */
    takeClicks() {
      const taken = clicks;
      clicks = [];
      return taken;
    },
  };
}
