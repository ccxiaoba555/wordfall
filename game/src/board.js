// Wordfall's board: the waterfall grid, the drip, selection, scoring and the word
// solver. Pure logic — no canvas, no audio — so Node tests can drive it exactly.
// Letters stack from the bottom of each column; a drip lands on top of a column's
// stack, and a drip into a full column floods it: a life lost, the top letters
// swept away. Words are picked from touching letters (8 directions, each tile
// once), then the letters above crash down to fill the gaps.

import {
  GRID, LIVES, MIN_WORD, MAX_WORD, LETTER_VALUE, LETTER_BAG, WILD_CHANCE,
  DRIP, DOUBLE_DRIP, LENGTH_MULT, COMBO, FLOW_BONUS, SCORE_PER_LEVEL,
  HINTS_PER_GAME, SHUFFLES_PER_LEVEL, DANGER_HEIGHT, FLOOD_RELIEF, LEVEL_RELIEF,
} from './config.js';
import { TRIE, wordWithWilds } from './words.js';

export const EVENT_SCORE = 1;
export const EVENT_INVALID = 2;
export const EVENT_FLOOD = 4;
export const EVENT_OVER = 8;
export const EVENT_LEVEL = 16;
export const EVENT_NOWORD = 32;
export const EVENT_FLOW = 64;
export const EVENT_HINT = 128;
export const EVENT_SHUFFLE = 256;

const DIRS = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
];

/** Total weight of the letter bag, for the weighted draw. */
const BAG_TOTAL = LETTER_BAG.reduce((sum, [, w]) => sum + w, 0);

export function createBoard(random) {
  const state = {
    cells: [], // cells[col][row], row 0 at the top; null or { letter, wild }
    selection: [], // [{ col, row }] in the order picked
    hintPath: [], // cells the hint is lighting up, [] when none
    hintTimer: 0,
    score: 0,
    level: 1,
    lives: LIVES,
    combo: 0,
    comboTimer: 0,
    wordsFound: [],
    longestWord: '',
    maxCombo: 0,
    validCount: 0,
    invalidCount: 0,
    lettersCleared: 0,
    drips: 0,
    hintsLeft: HINTS_PER_GAME,
    shufflesLeft: SHUFFLES_PER_LEVEL,
    dripTimer: DRIP.start,
    lastDrip: null, // { col, row } of the newest letter, for the drop-in animation
    lastDripAt: 0, // board time when the newest letter landed
    lastCleared: [], // tiles the last scored word cleared, for the burst
    time: 0, // board clock in seconds (drives the drop-in animation)
    lastEvent: null, // { type, word, points, col } — what just happened, for sound + floaters
    over: false,
  };

  function freshCells() {
    const cells = [];
    for (let col = 0; col < GRID.cols; col += 1) cells.push(new Array(GRID.rows).fill(null));
    return cells;
  }

  function drawLetter() {
    if (random() < WILD_CHANCE) return { letter: '*', wild: true };
    let roll = random() * BAG_TOTAL;
    for (const [letter, weight] of LETTER_BAG) {
      roll -= weight;
      if (roll <= 0) return { letter, wild: false };
    }
    return { letter: 'E', wild: false };
  }

  function columnHeight(col) {
    let height = 0;
    for (let row = 0; row < GRID.rows; row += 1) if (state.cells[col][row]) height += 1;
    return height;
  }

  function topRow(col) {
    return GRID.rows - columnHeight(col);
  }

  /** Seconds between drips at the current level. */
  function dripInterval() {
    return Math.max(DRIP.min, DRIP.start * Math.pow(DRIP.scale, state.level - 1));
  }

  /** Drop one letter into a column; returns false when the column is full. */
  function dripInto(col) {
    const height = columnHeight(col);
    if (height >= GRID.rows) return false;
    const row = GRID.rows - height - 1;
    state.cells[col][row] = drawLetter();
    state.lastDrip = { col, row };
    state.lastDripAt = state.time;
    state.drips += 1;
    return true;
  }

  function flood(col) {
    state.lives -= 1;
    state.combo = 0;
    state.comboTimer = 0;
    // Sweep the top letters off the flooded column so the game can recover.
    for (let row = 0; row < FLOOD_RELIEF; row += 1) state.cells[col][row] = null;
    collapse(col);
    state.lastEvent = { type: 'flood', col };
    if (state.lives <= 0) {
      state.over = true;
      return EVENT_FLOOD | EVENT_OVER;
    }
    return EVENT_FLOOD;
  }

  /** One drip: a letter falls into a random column (two at higher levels). */
  function drip() {
    const count = state.level >= DOUBLE_DRIP.fromLevel && state.drips % DOUBLE_DRIP.every === DOUBLE_DRIP.every - 1 ? 2 : 1;
    let events = 0;
    for (let n = 0; n < count; n += 1) {
      const col = Math.floor(random() * GRID.cols);
      if (!dripInto(col)) events |= flood(col);
      if (state.over) break;
    }
    return events;
  }

  /** Pull every letter in a column down to fill gaps left by cleared tiles. */
  function collapse(col) {
    const kept = [];
    for (let row = GRID.rows - 1; row >= 0; row -= 1) {
      if (state.cells[col][row]) kept.push(state.cells[col][row]);
    }
    for (let row = 0; row < GRID.rows; row += 1) state.cells[col][row] = null;
    kept.forEach((tile, i) => {
      state.cells[col][GRID.rows - 1 - i] = tile;
    });
  }

  function collapseAll() {
    for (let col = 0; col < GRID.cols; col += 1) collapse(col);
  }

  /** The letters under the current selection, in pick order. */
  function selectedLetters() {
    return state.selection.map(({ col, row }) => state.cells[col][row].letter);
  }

  /** The word the current selection spells (wilds resolved), or null. */
  function selectionWord() {
    if (state.selection.length < MIN_WORD) return null;
    return wordWithWilds(selectedLetters());
  }

  function cellAt(col, row) {
    if (col < 0 || col >= GRID.cols || row < 0 || row >= GRID.rows) return null;
    return state.cells[col][row];
  }

  function isAdjacent(a, b) {
    return Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row)) === 1;
  }

  function selectionHas(col, row) {
    return state.selection.findIndex((p) => p.col === col && p.row === row);
  }

  /** Score for a word of these letters at the current combo (combo already raised). */
  function scoreWord(letters, combo) {
    let base = 0;
    for (const letter of letters) base += letter === '*' ? 4 : (LETTER_VALUE[letter] ?? 1);
    const lengthMult = LENGTH_MULT[Math.min(letters.length, MAX_WORD)] ?? 1;
    return Math.round(base * lengthMult * Math.min(combo, COMBO.max));
  }

  function checkLevelUp() {
    const level = 1 + Math.floor(state.score / SCORE_PER_LEVEL);
    if (level <= state.level) return 0;
    state.level = level;
    state.shufflesLeft = SHUFFLES_PER_LEVEL;
    // Relief: sweep letters off the tops of the two fullest columns.
    const heights = [];
    for (let col = 0; col < GRID.cols; col += 1) heights.push([columnHeight(col), col]);
    heights.sort((a, b) => b[0] - a[0]);
    for (const [, col] of heights.slice(0, 2)) {
      for (let row = 0; row < LEVEL_RELIEF; row += 1) state.cells[col][row] = null;
      collapse(col);
    }
    state.lastEvent = { type: 'level', level };
    return EVENT_LEVEL;
  }

  /**
   * The solver: walk the trie over the board (8 directions, no tile twice) and
   * return the longest word found, with its path — or null when no word exists.
   * `firstOnly` stops at the first word of MIN_WORD or longer (the no-moves check).
   */
  function findWord(firstOnly) {
    let best = null;
    const used = new Set();
    const path = [];
    const key = (col, row) => row * GRID.cols + col;

    // A trie node that ends a word: keep it when it is the longest so far.
    // Returns true only when firstOnly wants the search to stop right here.
    function consider(node, depth) {
      if (node.word && depth >= MIN_WORD) {
        if (!best || node.word.length > best.word.length) {
          best = { word: node.word, path: path.slice() };
        }
        if (firstOnly) return true;
      }
      return false;
    }

    function visit(col, row, node, depth) {
      const tile = cellAt(col, row);
      if (!tile || used.has(key(col, row)) || depth >= MAX_WORD) return false;
      used.add(key(col, row));
      path.push({ col, row });
      let stop = false;
      if (tile.wild) {
        // A wild can stand for any letter: try every trie branch from here.
        for (const [, child] of node.next) {
          if (consider(child, depth + 1)) { stop = true; break; }
          if (walkFrom(col, row, child, depth + 1)) { stop = true; break; }
        }
      } else {
        const child = node.next.get(tile.letter);
        if (child) {
          if (consider(child, depth + 1)) stop = true;
          else if (walkFrom(col, row, child, depth + 1)) stop = true;
        }
      }
      used.delete(key(col, row));
      path.pop();
      return stop;
    }

    function walkFrom(col, row, node, depth) {
      for (const [dc, dr] of DIRS) {
        if (visit(col + dc, row + dr, node, depth)) return true;
      }
      return false;
    }

    // Scan from every tile, row by row, so the result is deterministic.
    for (let row = 0; row < GRID.rows; row += 1) {
      for (let col = 0; col < GRID.cols; col += 1) {
        if (!cellAt(col, row)) continue;
        if (visit(col, row, TRIE, 0) && firstOnly) return best;
      }
    }
    return best;
  }

  /** Shuffle the letters among the occupied cells (keeps the same letters). */
  function shuffleLetters() {
    const tiles = [];
    const spots = [];
    for (let col = 0; col < GRID.cols; col += 1) {
      for (let row = 0; row < GRID.rows; row += 1) {
        if (state.cells[col][row]) {
          tiles.push(state.cells[col][row]);
          spots.push({ col, row });
        }
      }
    }
    for (let i = tiles.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    spots.forEach((spot, i) => {
      state.cells[spot.col][spot.row] = tiles[i];
    });
    collapseAll();
  }

  /** After any board change, make sure a word still exists; reshuffle if not. */
  function ensureWord() {
    const total = state.cells.flat().filter(Boolean).length;
    if (total < MIN_WORD) return 0;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if (findWord(true)) return 0;
      shuffleLetters();
    }
    return 0;
  }

  function reset() {
    state.cells = freshCells();
    state.selection = [];
    state.hintPath = [];
    state.hintTimer = 0;
    state.score = 0;
    state.level = 1;
    state.lives = LIVES;
    state.combo = 0;
    state.comboTimer = 0;
    state.wordsFound = [];
    state.longestWord = '';
    state.maxCombo = 0;
    state.validCount = 0;
    state.invalidCount = 0;
    state.lettersCleared = 0;
    state.drips = 0;
    state.hintsLeft = HINTS_PER_GAME;
    state.shufflesLeft = SHUFFLES_PER_LEVEL;
    state.dripTimer = DRIP.start;
    state.lastDrip = null;
    state.lastDripAt = 0;
    state.time = 0;
    state.lastEvent = null;
    state.over = false;
    // Seed the falls: a few letters already stacked so the first word is near.
    for (let n = 0; n < 16; n += 1) {
      const col = Math.floor(random() * GRID.cols);
      if (columnHeight(col) < 4) dripInto(col);
    }
    ensureWord();
  }

  /** Advance the drip clock and the combo + hint timers by dt seconds. */
  function step(dt) {
    if (state.over) return 0;
    state.time += dt;
    let events = 0;
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.comboTimer = 0;
        state.combo = 0;
      }
    }
    if (state.hintTimer > 0) {
      state.hintTimer -= dt;
      if (state.hintTimer <= 0) {
        state.hintTimer = 0;
        state.hintPath = [];
      }
    }
    state.dripTimer -= dt;
    while (state.dripTimer <= 0 && !state.over) {
      state.dripTimer += dripInterval();
      events |= drip();
    }
    return events;
  }

  /** Click/tap a tile: start, extend, undo, or restart the selection. */
  function select(col, row) {
    if (state.over || !cellAt(col, row)) return false;
    const at = selectionHas(col, row);
    if (at >= 0) {
      // Clicking a picked tile truncates the word back to it (last tile = undo one).
      state.selection = state.selection.slice(0, at);
      return true;
    }
    if (state.selection.length === 0) {
      state.selection = [{ col, row }];
      return true;
    }
    const tail = state.selection[state.selection.length - 1];
    if (isAdjacent(tail, { col, row })) {
      state.selection.push({ col, row });
      return true;
    }
    // A far click starts a fresh word at that tile.
    state.selection = [{ col, row }];
    return true;
  }

  /** Type a letter: extend the word with that letter if it touches the tail. */
  function typeLetter(letter) {
    if (state.over) return false;
    const match = (col, row) => {
      const tile = cellAt(col, row);
      return tile && (tile.letter === letter || tile.wild) && selectionHas(col, row) < 0;
    };
    if (state.selection.length === 0) {
      for (let row = GRID.rows - 1; row >= 0; row -= 1) {
        for (let col = 0; col < GRID.cols; col += 1) {
          if (match(col, row)) {
            state.selection = [{ col, row }];
            return true;
          }
        }
      }
      return false;
    }
    const tail = state.selection[state.selection.length - 1];
    for (const [dc, dr] of DIRS) {
      if (match(tail.col + dc, tail.row + dr)) {
        state.selection.push({ col: tail.col + dc, row: tail.row + dr });
        return true;
      }
    }
    return false;
  }

  function clearSelection() {
    state.selection = [];
  }

  /** Submit the selected word: score it, clear its tiles, or buzz on a miss. */
  function submit() {
    if (state.over) return 0;
    if (state.selection.length < MIN_WORD) {
      state.lastEvent = { type: 'short', need: MIN_WORD };
      return EVENT_INVALID;
    }
    const letters = selectedLetters();
    const word = wordWithWilds(letters);
    if (!word) {
      state.invalidCount += 1;
      state.combo = 0;
      state.comboTimer = 0;
      state.lastEvent = { type: 'invalid', word: letters.join('') };
      return EVENT_INVALID;
    }
    state.combo += 1;
    state.comboTimer = COMBO.windowSeconds;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    let points = scoreWord(letters, state.combo);
    let events = EVENT_SCORE;
    if (state.combo % FLOW_BONUS.every === 0) {
      points += FLOW_BONUS.points;
      events |= EVENT_FLOW;
    }
    state.score += points;
    state.validCount += 1;
    state.wordsFound.push(word);
    if (word.length > state.longestWord.length) state.longestWord = word;
    state.lettersCleared += state.selection.length;
    const cleared = state.selection.slice();
    state.selection = [];
    state.lastCleared = cleared;
    const cols = new Set(cleared.map((p) => p.col));
    for (const { col, row } of cleared) state.cells[col][row] = null;
    for (const col of cols) collapse(col);
    state.lastEvent = { type: 'score', word, points, combo: state.combo };
    events |= checkLevelUp();
    ensureWord();
    return events;
  }

  /** What the current selection would score if submitted now, or null. */
  function previewScore() {
    const word = selectionWord();
    if (!word) return null;
    let points = scoreWord(selectedLetters(), state.combo + 1);
    if ((state.combo + 1) % FLOW_BONUS.every === 0) points += FLOW_BONUS.points;
    return { word, points };
  }

  /** Hint: light up the longest word on the board (3 per game). */
  function useHint() {
    if (state.over || state.hintsLeft <= 0) return null;
    const found = findWord(false);
    if (!found) return null;
    state.hintsLeft -= 1;
    state.hintPath = found.path;
    state.hintTimer = 2.5;
    state.lastEvent = { type: 'hint', word: found.word };
    return found;
  }

  /** Shuffle the letters among the occupied cells (1 per level). */
  function useShuffle() {
    if (state.over || state.shufflesLeft <= 0) return false;
    state.shufflesLeft -= 1;
    state.selection = [];
    shuffleLetters();
    state.lastEvent = { type: 'shuffle' };
    ensureWord();
    return true;
  }

  return {
    state,
    reset,
    step,
    select,
    typeLetter,
    clearSelection,
    submit,
    useHint,
    useShuffle,
    previewScore,
    findWord,
    selectionWord,
    columnHeight,
    topRow,
    dripInterval,
    cellAt,
  };
}
