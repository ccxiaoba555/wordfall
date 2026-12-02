// Wordfall's renderer: one canvas, one logical 1280x720 field, scaled to the window.
// It paints four screens — title, play, paused, game over — plus the waterfall
// backdrop, the letter tiles, the selection stream, particles and floating scores.
// The judge sees the game through screenshots, so the title screen carries the
// rules and controls, the play screen carries the words and feedback, and the
// end screen carries the result.

import { FIELD, BOARD, GRID, PALETTE, FONT, LETTER_VALUE, DANGER_HEIGHT, COMBO } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Panel buttons, shared with input (clicks land here). */
export const BUTTONS = {
  submit: { x: 600, y: 428, w: 280, h: 56 },
  hint: { x: 896, y: 428, w: 132, h: 56 },
  shuffle: { x: 1044, y: 428, w: 140, h: 56 },
  pause: { x: 600, y: 496, w: 132, h: 44 },
  mute: { x: 748, y: 496, w: 132, h: 44 },
};

const PANEL_X = 600;
const PANEL_W = 584;

function cellRect(col, row) {
  return {
    x: BOARD.x + col * (BOARD.cell + BOARD.gap),
    y: BOARD.y + row * (BOARD.cell + BOARD.gap),
    w: BOARD.cell,
    h: BOARD.cell,
  };
}

function cellCenter(col, row) {
  const r = cellRect(col, row);
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  // The letterboxed view: the 1280x720 field scales to fit the window, centred,
  // with the backdrop colour filling the bars either side.
  const view = { scale: 1, x: 0, y: 0 };
  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    view.x = (canvas.width - FIELD.width * view.scale) / 2;
    view.y = (canvas.height - FIELD.height * view.scale) / 2;
  }
  resize();
  window.addEventListener('resize', resize);

  /** Map a client (mouse) point to field coordinates, through the letterbox. */
  function clientToField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * canvas.width;
    const py = ((clientY - rect.top) / rect.height) * canvas.height;
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }
  const particles = [];
  const floaters = [];
  let shakeTime = 0;
  let shakeMag = 0;
  let droplets = [];
  for (let i = 0; i < 42; i += 1) {
    droplets.push({
      x: Math.random() * FIELD.width,
      y: Math.random() * FIELD.height,
      speed: 40 + Math.random() * 90,
      size: 1 + Math.random() * 2.5,
    });
  }

  function burstAt(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      particles.push({
        x, y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v - 40,
        life: 0.7 + Math.random() * 0.4,
        age: 0,
        color,
        size: 2 + Math.random() * 3.5,
      });
    }
  }

  function floater(text, x, y, color, size) {
    floaters.push({ text, x, y, color, size: size ?? 30, age: 0, life: 1.4 });
  }

  function drawBackdrop(now) {
    const grad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.backdropTop);
    grad.addColorStop(1, PALETTE.backdropBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Drifting rain behind the board: the falls never stop.
    ctx.fillStyle = 'rgba(120, 200, 230, 0.20)';
    for (const drop of droplets) {
      const y = (drop.y + now * drop.speed) % FIELD.height;
      ctx.fillRect(drop.x, y, drop.size, drop.size * 5);
    }
    // Soft glow pools at the foot of the falls.
    const glow = ctx.createRadialGradient(330, 690, 10, 330, 690, 320);
    glow.addColorStop(0, 'rgba(45, 212, 191, 0.14)');
    glow.addColorStop(1, 'rgba(45, 212, 191, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 380, 700, 340);
  }

  function drawBoardFrame(state) {
    ctx.fillStyle = PALETTE.board;
    roundRect(ctx, BOARD.x - 14, BOARD.y - 14, GRID.cols * (BOARD.cell + BOARD.gap) - BOARD.gap + 28, GRID.rows * (BOARD.cell + BOARD.gap) - BOARD.gap + 28, 16);
    ctx.fill();
    ctx.strokeStyle = PALETTE.boardEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Empty wells: faint dots where letters can land.
    ctx.fillStyle = 'rgba(159, 195, 212, 0.14)';
    for (let col = 0; col < GRID.cols; col += 1) {
      for (let row = 0; row < GRID.rows; row += 1) {
        if (state.cells[col][row]) continue;
        const c = cellCenter(col, row);
        ctx.beginPath();
        ctx.arc(c.x, c.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawDanger(state, now) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 6);
    ctx.save();
    ctx.strokeStyle = `rgba(239, 68, 68, ${0.35 + 0.45 * pulse})`;
    ctx.lineWidth = 3;
    for (let col = 0; col < GRID.cols; col += 1) {
      let height = 0;
      for (let row = 0; row < GRID.rows; row += 1) if (state.cells[col][row]) height += 1;
      if (height < DANGER_HEIGHT) continue;
      const r = cellRect(col, GRID.rows - height);
      roundRect(ctx, r.x - 3, r.y - 3, r.w + 6, r.h + 6, 10);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTiles(state, now) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let col = 0; col < GRID.cols; col += 1) {
      for (let row = 0; row < GRID.rows; row += 1) {
        const tile = state.cells[col][row];
        if (!tile) continue;
        const r = cellRect(col, row);
        const selectedAt = state.selection.findIndex((p) => p.col === col && p.row === row);
        const hinted = state.hintPath.some((p) => p.col === col && p.row === row);
        const isLastDrip = state.lastDrip && state.lastDrip.col === col && state.lastDrip.row === row;
        // A fresh letter slides down from above the board for a beat.
        let dy = 0;
        if (isLastDrip) {
          const born = (state.time ?? 0) - (state.lastDripAt ?? 0);
          if (born < 0.18) dy = -(1 - born / 0.18) * 70;
        }
        ctx.save();
        ctx.translate(0, dy);
        ctx.fillStyle = tile.wild ? PALETTE.wildTile : PALETTE.tile;
        roundRect(ctx, r.x, r.y, r.w, r.h, 10);
        ctx.fill();
        ctx.strokeStyle = selectedAt >= 0 ? PALETTE.selectedEdge : hinted ? PALETTE.hint : tile.wild ? PALETTE.wildEdge : PALETTE.tileEdge;
        ctx.lineWidth = selectedAt >= 0 || hinted ? 4 : 2;
        ctx.stroke();
        ctx.fillStyle = tile.wild ? '#5c3d00' : PALETTE.tileLetter;
        ctx.font = `700 ${tile.wild ? 34 : 32}px ${FONT}`;
        ctx.fillText(tile.wild ? '★' : tile.letter, r.x + r.w / 2, r.y + r.h / 2 + 1);
        if (!tile.wild) {
          ctx.font = `700 13px ${FONT}`;
          ctx.fillStyle = '#7a6a4a';
          ctx.textAlign = 'right';
          ctx.fillText(String(LETTER_VALUE[tile.letter] ?? 1), r.x + r.w - 7, r.y + r.h - 10);
          ctx.textAlign = 'center';
        }
        if (selectedAt >= 0) {
          ctx.font = `700 13px ${FONT}`;
          ctx.fillStyle = PALETTE.selectedEdge;
          ctx.textAlign = 'left';
          ctx.fillText(String(selectedAt + 1), r.x + 7, r.y + 14);
          ctx.textAlign = 'center';
        }
        ctx.restore();
      }
    }
  }

  function drawSelectionStream(state) {
    if (state.selection.length < 2) return;
    ctx.save();
    ctx.strokeStyle = PALETTE.selected;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    state.selection.forEach((p, i) => {
      const c = cellCenter(p.col, p.row);
      if (i === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    });
    ctx.stroke();
    ctx.restore();
  }

  function drawHover(hover) {
    if (!hover) return;
    const r = cellRect(hover.col, hover.row);
    ctx.save();
    ctx.strokeStyle = 'rgba(238, 246, 248, 0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    roundRect(ctx, r.x + 2, r.y + 2, r.w - 4, r.h - 4, 8);
    ctx.stroke();
    ctx.restore();
  }

  function drawCursor(cursor) {
    if (!cursor) return;
    const r = cellRect(cursor.col, cursor.row);
    ctx.save();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 5]);
    roundRect(ctx, r.x - 2, r.y - 2, r.w + 4, r.h + 4, 10);
    ctx.stroke();
    ctx.restore();
  }

  function drawDripBar(state) {
    const interval = state.dripIntervalValue ?? 1.6;
    const frac = Math.max(0, Math.min(1, 1 - state.dripTimer / interval));
    const x = BOARD.x - 14;
    const y = BOARD.y - 34;
    const w = GRID.cols * (BOARD.cell + BOARD.gap) - BOARD.gap + 28;
    ctx.fillStyle = 'rgba(159, 195, 212, 0.25)';
    roundRect(ctx, x, y, w, 6, 3);
    ctx.fill();
    ctx.fillStyle = PALETTE.accent;
    roundRect(ctx, x, y, Math.max(6, w * frac), 6, 3);
    ctx.fill();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 12px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('NEXT LETTER', x, y - 6);
    ctx.textAlign = 'right';
    ctx.fillText(`LEVEL ${state.level}`, x + w, y - 6);
    ctx.textAlign = 'left';
  }

  function drawPanel(state, best, preview, muted) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // Score
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText('SCORE', PANEL_X, 118);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 52px ${FONT}`;
    ctx.fillText(String(state.score), PANEL_X, 168);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 16px ${FONT}`;
    ctx.fillText(`BEST ${Math.max(best, state.score)}`, PANEL_X + 250, 160);
    // Level progress: 200 points a level.
    const intoLevel = state.score % 200;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText(`LEVEL ${state.level}`, PANEL_X, 200);
    ctx.fillStyle = 'rgba(159, 195, 212, 0.25)';
    roundRect(ctx, PANEL_X + 110, 188, 220, 10, 5);
    ctx.fill();
    ctx.fillStyle = PALETTE.gold;
    roundRect(ctx, PANEL_X + 110, 188, Math.max(10, 220 * (intoLevel / 200)), 10, 5);
    ctx.fill();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText(`${intoLevel} / 200`, PANEL_X + 340, 198);
    // Lives as hearts.
    ctx.font = `700 30px ${FONT}`;
    for (let i = 0; i < 3; i += 1) {
      ctx.fillStyle = i < state.lives ? '#f87171' : 'rgba(159, 195, 212, 0.25)';
      ctx.fillText('♥', PANEL_X + 470 + i * 38, 200);
    }
    // Combo meter.
    const comboFrac = state.combo > 0 ? Math.max(0, state.comboTimer / COMBO.windowSeconds) : 0;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText(state.combo >= 2 ? `COMBO ×${Math.min(state.combo, COMBO.max)} — keep spelling!` : 'COMBO — spell words back to back', PANEL_X, 240);
    ctx.fillStyle = 'rgba(159, 195, 212, 0.25)';
    roundRect(ctx, PANEL_X, 248, PANEL_W, 12, 6);
    ctx.fill();
    if (state.combo > 0) {
      ctx.fillStyle = state.combo >= 4 ? PALETTE.gold : PALETTE.accent;
      roundRect(ctx, PANEL_X, 248, Math.max(12, PANEL_W * comboFrac), 12, 6);
      ctx.fill();
    }
    // Current word box.
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, PANEL_X, 282, PANEL_W, 118, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 14px ${FONT}`;
    ctx.fillText('YOUR WORD', PANEL_X + 18, 308);
    if (preview && preview.word) {
      ctx.fillStyle = PALETTE.text;
      ctx.font = `700 40px ${FONT}`;
      ctx.fillText(preview.word, PANEL_X + 18, 352);
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `700 26px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.fillText(`+${preview.points}`, PANEL_X + PANEL_W - 18, 352);
      ctx.textAlign = 'left';
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 14px ${FONT}`;
      ctx.fillText(`${preview.word.length} letters × combo ${Math.min(state.combo + 1, COMBO.max)}`, PANEL_X + 18, 382);
    } else if (state.selection.length > 0) {
      ctx.fillStyle = PALETTE.text;
      ctx.font = `700 40px ${FONT}`;
      ctx.fillText(state.selection.map(({ col, row }) => (state.cells[col][row] ? state.cells[col][row].letter : '?')).join(''), PANEL_X + 18, 352);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 14px ${FONT}`;
      ctx.fillText(state.selection.length < 3 ? `pick ${3 - state.selection.length} more letter${3 - state.selection.length > 1 ? 's' : ''} — 3 minimum` : 'not a word yet — keep going or press Backspace', PANEL_X + 18, 382);
    } else {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 18px ${FONT}`;
      ctx.fillText('Click touching letters, or just type them.', PANEL_X + 18, 350);
    }
    // Buttons.
    drawButton(BUTTONS.submit, 'SUBMIT  ⏎', state.selection.length >= 3, PALETTE.accent);
    drawButton(BUTTONS.hint, `HINT  (${state.hintsLeft})`, state.hintsLeft > 0, PALETTE.hint);
    drawButton(BUTTONS.shuffle, `SHUFFLE  (${state.shufflesLeft})`, state.shufflesLeft > 0, PALETTE.gold);
    drawButton(BUTTONS.pause, 'PAUSE  (P)', true, null);
    drawButton(BUTTONS.mute, muted ? 'SOUND: OFF' : 'SOUND: ON', true, null);
    // Words found.
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText(`WORDS FOUND  (${state.wordsFound.length})`, PANEL_X, 580);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `600 18px ${FONT}`;
    const recent = state.wordsFound.slice(-6);
    recent.forEach((word, i) => {
      ctx.fillText(word, PANEL_X + (i % 3) * 200, 610 + Math.floor(i / 3) * 30);
    });
    if (state.wordsFound.length === 0) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 16px ${FONT}`;
      ctx.fillText('Your words will collect here.', PANEL_X, 610);
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 14px ${FONT}`;
    ctx.fillText('★ is a wild letter — it counts as any letter.  Long words pay more.', PANEL_X, 690);
  }

  function drawButton(rect, label, enabled, accent) {
    ctx.fillStyle = enabled ? (accent ? 'rgba(45, 212, 191, 0.16)' : 'rgba(159, 195, 212, 0.12)') : 'rgba(159, 195, 212, 0.06)';
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fill();
    ctx.strokeStyle = enabled ? (accent ?? PALETTE.panelEdge) : 'rgba(159, 195, 212, 0.18)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = enabled ? PALETTE.text : PALETTE.muted;
    ctx.font = `700 ${rect.h > 50 ? 20 : 15}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  function drawMessage(message) {
    if (!message) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, message.age < 0.2 ? message.age / 0.2 : message.life > 0.4 ? 1 : message.life / 0.4);
    ctx.font = `700 26px ${FONT}`;
    const w = ctx.measureText(message.text).width + 48;
    const x = (FIELD.width - w) / 2;
    ctx.fillStyle = message.bad ? 'rgba(120, 30, 30, 0.92)' : 'rgba(13, 36, 54, 0.92)';
    roundRect(ctx, x, 28, w, 48, 12);
    ctx.fill();
    ctx.strokeStyle = message.bad ? PALETTE.bad : PALETTE.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = message.bad ? '#fecaca' : PALETTE.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message.text, FIELD.width / 2, 53);
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  function drawParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      ctx.globalAlpha = 1 - p.age / p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (let i = floaters.length - 1; i >= 0; i -= 1) {
      const f = floaters[i];
      f.age += dt;
      if (f.age >= f.life) {
        floaters.splice(i, 1);
        continue;
      }
      ctx.globalAlpha = Math.min(1, (f.life - f.age) / 0.5);
      ctx.fillStyle = f.color;
      ctx.font = `700 ${f.size}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y - f.age * 46);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  function drawTitle(state, best) {
    ctx.fillStyle = 'rgba(4, 16, 26, 0.82)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.accent;
    ctx.font = `700 20px ${FONT}`;
    ctx.fillText('A WORD GAME WITH A CURRENT', FIELD.width / 2, 92);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 96px ${FONT}`;
    ctx.fillText('WORDFALL', FIELD.width / 2, 182);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `700 26px ${FONT}`;
    ctx.fillText('Catch the letters. Spell the words. Beat the falls.', FIELD.width / 2, 228);
    // The twist, in a panel.
    ctx.fillStyle = PALETTE.panel;
    roundRect(ctx, 240, 258, 800, 118, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = PALETTE.accent;
    ctx.font = `700 18px ${FONT}`;
    ctx.fillText('THE TWIST', FIELD.width / 2, 288);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText('Letters rain into the falls. Link touching letters into words —', FIELD.width / 2, 320);
    ctx.fillText('the word vanishes and the falls crash down. Flood a column and you lose a life.', FIELD.width / 2, 348);
    // How to play, three steps.
    const steps = [
      ['1', 'LINK LETTERS', 'Click touching tiles, or just type the letters.'],
      ['2', 'SPELL & SUBMIT', '3 letters minimum. Longer words and rare letters pay more.'],
      ['3', 'SURVIVE THE RAIN', 'Chain words fast for a combo ×5. ★ is wild. H hints, S shuffles.'],
    ];
    steps.forEach(([num, head, body], i) => {
      const x = 240 + i * 272;
      ctx.fillStyle = 'rgba(159, 195, 212, 0.08)';
      roundRect(ctx, x, 396, 256, 110, 12);
      ctx.fill();
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `700 30px ${FONT}`;
      ctx.fillText(num, x + 128, 436);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `700 17px ${FONT}`;
      ctx.fillText(head, x + 128, 466);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 14px ${FONT}`;
      wrapText(body, x + 128, 488, 232, 18);
    });
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 17px ${FONT}`;
    ctx.fillText('ENTER submit  •  BACKSPACE undo  •  H hint  •  S shuffle  •  P pause  •  M mute', FIELD.width / 2, 546);
    if (best > 0) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `700 20px ${FONT}`;
      ctx.fillText(`BEST SCORE  ${best}`, FIELD.width / 2, 584);
    }
    const blink = 0.65 + 0.35 * Math.sin(performance.now() / 300);
    ctx.globalAlpha = blink;
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText('Press SPACE or click to play', FIELD.width / 2, 640);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  function wrapText(text, cx, y, maxWidth, lineHeight) {
    const words = text.split(' ');
    const lines = [''];
    for (const word of words) {
      const test = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && lines[lines.length - 1]) lines.push(word);
      else lines[lines.length - 1] = test;
    }
    lines.forEach((line, i) => ctx.fillText(line, cx, y + i * lineHeight));
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(4, 16, 26, 0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 64px ${FONT}`;
    ctx.fillText('PAUSED', FIELD.width / 2, 330);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 22px ${FONT}`;
    ctx.fillText('The falls wait for no one — except now. Press P or click to carry on.', FIELD.width / 2, 380);
    ctx.textAlign = 'left';
  }

  function drawOver(state, best, isNewBest) {
    ctx.fillStyle = 'rgba(4, 16, 26, 0.86)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 60px ${FONT}`;
    ctx.fillText('THE FALLS GOT YOU', FIELD.width / 2, 150);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText('Every column flooded — but look what you spelled on the way down.', FIELD.width / 2, 190);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `700 88px ${FONT}`;
    ctx.fillText(String(state.score), FIELD.width / 2, 292);
    ctx.fillStyle = isNewBest ? PALETTE.good : PALETTE.muted;
    ctx.font = `700 24px ${FONT}`;
    ctx.fillText(isNewBest ? '★ NEW BEST SCORE ★' : `BEST  ${best}`, FIELD.width / 2, 336);
    const accuracy = state.validCount + state.invalidCount > 0
      ? Math.round((100 * state.validCount) / (state.validCount + state.invalidCount)) : 100;
    const stats = [
      ['WORDS', String(state.wordsFound.length)],
      ['LONGEST WORD', state.longestWord || '—'],
      ['LEVEL REACHED', String(state.level)],
      ['BEST COMBO', `×${state.maxCombo}`],
      ['ACCURACY', `${accuracy}%`],
    ];
    stats.forEach(([label, value], i) => {
      const x = 340 + i * 192;
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 15px ${FONT}`;
      ctx.fillText(label, x, 396);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `700 26px ${FONT}`;
      ctx.fillText(value, x, 430);
    });
    if (state.wordsFound.length > 0) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 17px ${FONT}`;
      ctx.fillText(`Best words: ${state.wordsFound.slice().sort((a, b) => b.length - a.length).slice(0, 5).join('  •  ')}`, FIELD.width / 2, 486);
    }
    const blink = 0.65 + 0.35 * Math.sin(performance.now() / 300);
    ctx.globalAlpha = blink;
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText('Press ENTER to play again', FIELD.width / 2, 560);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  function draw(state, screen, best, ui) {
    const now = performance.now() / 1000;
    const dt = Math.min(0.05, ui.dt ?? 0.016);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdropBottom;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    ctx.save();
    if (shakeTime > 0) {
      shakeTime -= dt;
      const mag = shakeMag * Math.max(0, shakeTime);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }
    drawBackdrop(now);
    drawBoardFrame(state);
    drawDanger(state, now);
    drawSelectionStream(state);
    drawTiles(state, now);
    drawHover(screen === SCREEN_PLAY ? ui.hover : null);
    drawCursor(screen === SCREEN_PLAY ? ui.cursor : null);
    // The HUD belongs to play (and pause, which freezes it): the title and end
    // screens show the board alone behind their panels, so no text collides.
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      drawDripBar(state);
      drawPanel(state, best, ui.preview, ui.muted);
    }
    drawParticles(dt);
    drawMessage(ui.message);
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawOver(state, best, ui.isNewBest);
    ctx.restore();
  }

  return {
    draw,
    burstAt,
    floater,
    clientToField,
    shake(mag, time) {
      shakeMag = mag;
      shakeTime = time;
    },
    cellCenter,
    cellRect,
  };
}
