// Wordfall — boot and the one loop: input is read every frame, the board advances
// in fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens: title,
// play, paused and game over. On the title screen the falls keep raining behind
// the rules, so the game is alive before the first click.
//
// ?seed=N fixes the rain. ?shot=start|play|combo|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.

import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createBoard, EVENT_SCORE, EVENT_INVALID, EVENT_FLOOD, EVENT_OVER,
  EVENT_LEVEL, EVENT_FLOW,
} from './board.js';
import {
  ACTION_ENTER, ACTION_SPACE, ACTION_PAUSE, ACTION_HINT, ACTION_SHUFFLE,
  ACTION_MUTE, ACTION_UNDO, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const board = createBoard(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();
// Debug handle for automated testing only (?debug=1): lets a test read the board
// and drive the real input path. Never used by the game itself.
if (params.get('debug')) window.__wordfall = { board };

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

function runShot(name) {
  const scene = stageShot(name, board);
  board.state.dripIntervalValue = board.dripInterval();
  let painted = 0;
  function paint() {
    renderer.draw(board.state, scene.screen, scene.best, {
      dt: 0.016,
      hover: null,
      cursor: null,
      preview: board.previewScore(),
      muted: false,
      message: null,
      isNewBest: scene.screen === SCREEN_OVER,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.clientToField);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let isNewBest = false;
  let accumulator = 0;
  let last = performance.now();
  let message = null;
  let lastDrips = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each scored word.
  function announce(text) {
    status.textContent = text;
  }

  function say(text, bad) {
    message = { text, bad: !!bad, age: 0, life: 2.2 };
  }

  function startGame() {
    board.reset();
    lastDrips = 0;
    isNewBest = false;
    message = null;
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.start();
    announce('Playing. Spell words from the falling letters. 3 lives.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    isNewBest = board.state.score > best && board.state.score > 0;
    if (board.state.score > best) {
      best = board.state.score;
      saveBest(best);
    }
    audio.over();
    announce(`Game over. Final score ${board.state.score}. Best ${best}. ${board.state.wordsFound.length} words found.`);
  }

  /** What the board's event flags mean for sound, particles and messages. */
  function handleEvents(events) {
    if (!events) return;
    if (events & EVENT_SCORE) {
      const event = board.state.lastEvent;
      audio.score(event.word.length);
      const cleared = board.state.lastCleared;
      if (cleared.length > 0) {
        let cx = 0;
        let cy = 0;
        for (const cell of cleared) {
          const centre = renderer.cellCenter(cell.col, cell.row);
          cx += centre.x;
          cy += centre.y;
          renderer.burstAt(centre.x, centre.y, '#2dd4bf', 7, 150);
        }
        renderer.floater(`+${event.points}  ${event.word}`, cx / cleared.length, cy / cleared.length - 30, '#f2c94c', 30);
      }
      if (events & EVENT_FLOW) {
        audio.flow();
        say(`FLOW BONUS +25 — ${board.state.combo} words in a row!`);
      }
      announce(`Scored ${event.word} for ${event.points} points. Score ${board.state.score}.`);
    }
    if (events & EVENT_INVALID) {
      const event = board.state.lastEvent;
      audio.invalid();
      if (event.type === 'short') say('Pick at least 3 letters first.', true);
      else say(`"${event.word}" is not a word — try again.`, true);
    }
    if (events & EVENT_FLOOD) {
      audio.flood();
      renderer.shake(14, 0.5);
      say(`A column flooded! ${board.state.lives} ${board.state.lives === 1 ? 'life' : 'lives'} left.`, true);
    }
    if (events & EVENT_LEVEL) {
      audio.level();
      say(`LEVEL ${board.state.level} — the rain falls faster!`);
    }
    if (events & EVENT_OVER) endGame();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      say(muted ? 'Sound off.' : 'Sound on.');
    }
    for (const letter of input.takeTyped()) {
      if (screen === SCREEN_PLAY && board.typeLetter(letter)) {
        audio.select(board.state.selection.length);
      }
    }
    for (const click of input.takeClicks()) {
      if (click.kind === 'button') {
        if (click.name === 'submit' && screen === SCREEN_PLAY) handleEvents(board.submit());
        else if (click.name === 'hint' && screen === SCREEN_PLAY) {
          const found = board.useHint();
          if (found) {
            audio.hint();
            say(`Hint: ${found.word} — ${board.state.hintsLeft} left.`);
          }
        } else if (click.name === 'shuffle' && screen === SCREEN_PLAY) {
          if (board.useShuffle()) {
            audio.shuffle();
            say('Shuffled!');
          }
        } else if (click.name === 'pause' && screen === SCREEN_PLAY) {
          screen = SCREEN_PAUSED;
          announce('Paused.');
        } else if (click.name === 'mute') {
          const muted = audio.toggleMute();
          say(muted ? 'Sound off.' : 'Sound on.');
        }
        continue;
      }
      if (click.kind === 'cell' && screen === SCREEN_PLAY) {
        if (board.select(click.col, click.row)) audio.select(board.state.selection.length);
        continue;
      }
      // A click on empty canvas: start on the title / over screens, resume when paused.
      if (click.kind === 'canvas') {
        if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
        else if (screen === SCREEN_PAUSED) {
          screen = SCREEN_PLAY;
          announce('Playing.');
        }
      }
    }
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      if (actions & (ACTION_ENTER | ACTION_SPACE)) startGame();
      return;
    }
    if (screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_ENTER | ACTION_SPACE)) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
      return;
    }
    // SCREEN_PLAY
    if (actions & ACTION_PAUSE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & ACTION_ENTER) {
      handleEvents(board.submit());
    } else if (actions & ACTION_SPACE) {
      const cursor = input.cursor();
      if (board.select(cursor.col, cursor.row)) audio.select(board.state.selection.length);
    } else if (actions & ACTION_UNDO) {
      if (board.state.selection.length > 0) {
        board.state.selection = board.state.selection.slice(0, -1);
      }
    } else if (actions & ACTION_HINT) {
      const found = board.useHint();
      if (found) {
        audio.hint();
        say(`Hint: ${found.word} — ${board.state.hintsLeft} left.`);
      }
    } else if (actions & ACTION_SHUFFLE) {
      if (board.useShuffle()) {
        audio.shuffle();
        say('Shuffled!');
      }
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // Attract mode: the falls rain behind the rules panel.
      board.step(STEP);
      return;
    }
    const events = board.step(STEP);
    if (board.state.drips !== lastDrips) {
      lastDrips = board.state.drips;
      audio.drip();
    }
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (message) {
      message.age += dt;
      message.life -= dt;
      if (message.life <= 0) message = null;
    }
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      accumulator += dt;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    board.state.dripIntervalValue = board.dripInterval();
    renderer.draw(board.state, screen, best, {
      dt,
      hover: input.hover(),
      cursor: input.cursor(),
      preview: board.previewScore(),
      muted: audio.isMuted(),
      message,
      isNewBest,
    });
  }

  // Leaving the tab pauses a running game rather than letting letters fall unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  window.addEventListener('blur', () => {
    if (screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  board.reset();
  announce('Wordfall. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
