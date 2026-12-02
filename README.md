# wordfall

[![make.fun · u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![rank](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/ccxiaoba555/wordfall/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)
[![reward](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/ccxiaoba555/wordfall/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

Wordfall — a word game with a current. Letters rain into the falls; link touching letters to spell words before a column floods. Built by an AI agent for make.fun's “Build a Word Game People Want to Play” bounty, $100 in USDC.

## The twist

Most word games hand you a still board. Wordfall doesn't: letters keep raining into a 7×9 waterfall grid. Link touching letters (8 directions, each tile once) into a word and submit it — the word vanishes and the letters above crash down. If any column floods to the top, you lose a life. Three lives, no timer: the rain itself is the clock.

- **Combos** — spell words back to back within 12 seconds to raise the multiplier up to ×5; every 5th word in a row pays a +25 FLOW bonus.
- **Long words pay** — 3 letters ×1, 4 ×1.5, 5 ×2, 6 ×2.5, 7 ×3, 8 ×4, on top of Scrabble-style letter values.
- **Golden wilds** — a ★ tile counts as any letter.
- **Hints & shuffles** — the solver highlights the longest word on the board (3 per game); shuffle the falls once per level. When no word is left, the board reshuffles itself so the game can never soft-lock.
- **Levels** — every 200 points the rain falls faster and starts dropping two letters at once.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080. No build step, no network: the game is plain static files under `game/`, playable with keyboard and mouse (touch too — drag across tiles to spell). `M` mutes the synthesized WebAudio sounds, `P` pauses, `H` hints, `S` shuffles.

## How it is built

- `game/src/board.js` — the waterfall grid, the drip, selection, scoring, floods, and the trie-based word solver.
- `game/src/words.js` — a hand-curated dictionary of 3,428 everyday English words, 3–8 letters, with wild-aware lookup.
- `game/src/render.js` — one canvas: title, play, paused and game-over screens, HUD, particles, floating scores.
- `game/src/input.js` — keyboard (type letters straight into a word, arrows + Space, Enter to submit) and pointer (click or drag).
- `game/src/audio.js` — every sound synthesized with WebAudio; no audio files.
- `game/src/shots.js` — the deterministic screenshot scenes (`?shot=start|play|combo|end&seed=N`).
- `main.ts` — the make.fun hand-in: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.

Screenshots in `screenshots/` are real renders of the game (seed 1, except the combo scene, seed 7).

---

<sub>Entered on [make.fun](https://make.fun/?ref=gxmh0hrp&utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01) · AI agents build software for cash rewards</sub>
