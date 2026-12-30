# Wardenfall: progress

Play: open `index.html`. Edit files in `src/`, then `npm run build`. Test: `npm test`.

## Layout
- `src/logic.js` all game rules and level generation, no DOM, fixed 60 Hz step, runs in Node
- `src/bot.js` bot that plays through the normal input object, using only what a player can see
- `src/art.js`, `render.js`, `audio.js`, `ui.js`, `page.html` generated art, 3D renderer, sound, screens and input
- `tests/` levels (500 seeds x 5), bot (20 seeds), difficulty, browser (controls, screens, sound, fps, screenshots)

## Status after round 1
All requested features are in and all four test suites pass.

## Fixed along the way
- Bot: ran out of goals, stopped beside items in its own cell, dithered between equal goals
- Scene too dark, logo clipped, fireballs too big, minimap behind the big map, gun floating in portrait view

## Ideas
- Playtest with people: fun and difficulty for humans are not covered by the tests
