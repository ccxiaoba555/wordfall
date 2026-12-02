// Wordfall — every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below
// depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The waterfall grid: 7 columns, 9 rows. Letters rain in from the top and stack. */
export const GRID = { cols: 7, rows: 9 };

/** Board geometry inside the 1280x720 field (the board sits left, the panel right). */
export const BOARD = { x: 96, y: 96, cell: 62, gap: 6 };

export const LIVES = 3;

/** A word must be at least this long to score. */
export const MIN_WORD = 3;

/** Longest word the dictionary holds; the solver never walks a longer path. */
export const MAX_WORD = 8;

/** Letter values, Scrabble-flavoured: common letters are cheap, rare ones pay. */
export const LETTER_VALUE = {
  A: 1, E: 1, I: 1, O: 1, U: 1, L: 1, N: 1, S: 1, T: 1, R: 1,
  D: 2, G: 2,
  B: 3, C: 3, M: 3, P: 3,
  F: 4, H: 4, V: 4, W: 4, Y: 4,
  J: 5, K: 5, Q: 5, X: 5, Z: 5,
};

/** How often each letter rains down (weights out of 100; vowels boosted so words stay possible). */
export const LETTER_BAG = [
  ['E', 12], ['A', 9], ['I', 9], ['O', 8], ['N', 6], ['R', 6], ['T', 6], ['L', 4],
  ['S', 4], ['U', 4], ['D', 4], ['G', 3], ['B', 2], ['C', 2], ['M', 2], ['P', 2],
  ['F', 2], ['H', 2], ['V', 2], ['W', 2], ['Y', 2], ['K', 1], ['J', 1], ['X', 1],
  ['Q', 1], ['Z', 1],
];

/** Chance (0..1) that a falling letter is a golden wild ★, good for any letter. */
export const WILD_CHANCE = 0.06;

/** The drip: seconds between falling letters. Shrinks as the level rises. */
export const DRIP = { start: 1.6, scale: 0.92, min: 0.55 };

/** From this level, every Nth drip drops two letters at once instead of one. */
export const DOUBLE_DRIP = { fromLevel: 3, every: 6 };

/** Score for a word: length multiplier by word length. */
export const LENGTH_MULT = { 3: 1, 4: 1.5, 5: 2, 6: 2.5, 7: 3, 8: 4 };

/** Combo: consecutive valid words inside the window raise the multiplier, capped here. */
export const COMBO = { windowSeconds: 12, max: 5 };

/** Every Nth consecutive valid word pays this flat FLOW bonus. */
export const FLOW_BONUS = { every: 5, points: 25 };

/** Score needed per level (level = 1 + floor(score / SCORE_PER_LEVEL)). */
export const SCORE_PER_LEVEL = 200;

/** Hints per game (H key or the HINT button): the solver highlights the longest word. */
export const HINTS_PER_GAME = 3;

/** Shuffles per level (S key or the SHUFFLE button); refilled on every level-up. */
export const SHUFFLES_PER_LEVEL = 1;

/** A column this tall or taller pulses red: the flood is coming. */
export const DANGER_HEIGHT = 7;

/** How many letters a flood clears from the top of the overflowing column. */
export const FLOOD_RELIEF = 3;

/** How many letters a level-up clears from the top of each of the two fullest columns. */
export const LEVEL_RELIEF = 2;

export const PALETTE = {
  backdropTop: '#0b2536',
  backdropBottom: '#071423',
  water: '#123a52',
  board: '#0e2a3d',
  boardEdge: '#1d4b66',
  tile: '#f4ead5',
  tileEdge: '#c9b48a',
  tileLetter: '#20303c',
  wildTile: '#f2c94c',
  wildEdge: '#b98a1d',
  selected: '#2dd4bf',
  selectedEdge: '#0d9488',
  hint: '#f59e0b',
  danger: '#ef4444',
  text: '#eef6f8',
  muted: '#9fc3d4',
  accent: '#2dd4bf',
  gold: '#f2c94c',
  panel: '#0d2436',
  panelEdge: '#1d4b66',
  good: '#4ade80',
  bad: '#f87171',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'wordfall.best';
