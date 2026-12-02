// The screenshot scenes behind ?shot=start|play|combo|end. Each one plays the real
// rules forward from a fresh board for a fixed stretch, steered by the solver:
// it finds the longest word on the board and spells it, the way a good player
// would — so every frame is what a real game looks like, and the same seed
// always gives the same frame. The play scenes first let the falls fill the
// board, so the shot shows a board worth playing on with a word half-spelled.

import { STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 8;
const THINK_SECONDS = 2;

/** How many letters are on the board right now. */
function letterCount(board) {
  let count = 0;
  for (const col of board.state.cells) for (const tile of col) if (tile) count += 1;
  return count;
}

/** Spell one word: find the longest word, pick its tiles in order, submit it. */
function playOneWord(board) {
  const found = board.findWord(false);
  if (!found) return false;
  for (const cell of found.path) board.select(cell.col, cell.row);
  board.submit();
  return true;
}

/** Play like a person: think for a couple of seconds, spell a word, repeat. */
function playUntil(board, targetScore, maxSeconds) {
  const thinkSteps = Math.round(THINK_SECONDS / STEP);
  const maxSteps = Math.round(maxSeconds / STEP);
  for (let step = 0; step < maxSteps; step += 1) {
    board.step(STEP);
    if (board.state.over) return;
    if (board.state.score >= targetScore) return;
    if (step % thinkSteps === 0) playOneWord(board);
  }
}

/** Let the rain fill the board (no spelling) until it holds at least this many letters. */
function fillBoard(board, minLetters, maxSeconds) {
  const maxSteps = Math.round(maxSeconds / STEP);
  for (let step = 0; step < maxSteps; step += 1) {
    if (letterCount(board) >= minLetters) return;
    board.step(STEP);
    if (board.state.over) return;
  }
}

/**
 * Leave a word half-spelled on the board: wait until one of at least this
 * length exists, pick its tiles, and stop before submitting — the shot shows
 * the selection stream, the word box and the points preview.
 */
function selectAWord(board, minLength, maxSeconds) {
  const maxSteps = Math.round(maxSeconds / STEP);
  for (let step = 0; step < maxSteps; step += 1) {
    const found = board.findWord(false);
    if (found && found.word.length >= minLength) {
      for (const cell of found.path) board.select(cell.col, cell.row);
      return found.word;
    }
    board.step(STEP);
    if (board.state.over) return null;
  }
  return null;
}

/**
 * Set `board` to the named scene (start, play, combo or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, board) {
  board.reset();
  if (name !== 'play' && name !== 'combo' && name !== 'end') {
    // Title: let the falls rain for a while behind the rules panel.
    for (let i = 0; i < Math.round(START_SECONDS / STEP); i += 1) board.step(STEP);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    fillBoard(board, 30, 120);
    playUntil(board, 40, 120);
    selectAWord(board, 4, 60);
    return { screen: SCREEN_PLAY, best: board.state.score };
  }
  if (name === 'combo') {
    // Fill the falls, then spell three quick words: the third lands a ×3 combo.
    // The next word stays selected right away, while the combo is still hot,
    // so the shot shows the combo meter, the word box and a full board at once.
    fillBoard(board, 30, 120);
    for (let tries = 0; tries < 6 && board.state.combo < 3; tries += 1) {
      playOneWord(board);
      board.step(STEP);
    }
    selectAWord(board, 3, 5);
    return { screen: SCREEN_PLAY, best: board.state.score };
  }
  // End: play a solid game, then stop spelling and let the falls flood the board.
  playUntil(board, 120, 240);
  const maxSteps = Math.round(900 / STEP);
  for (let step = 0; step < maxSteps; step += 1) {
    board.step(STEP);
    if (board.state.over) break;
  }
  return { screen: SCREEN_OVER, best: board.state.score };
}
