# Endless Climb

Climb El Capitan, Es Pontas in Mallorca, Fontainebleau and Fitz Roy on walls that never end. You choose the hold; the climber works out the hands, feet and balance.

No engine, no libraries, no asset files, no build step. WebGL2/GLSL for the picture, Web Audio for the sound, plain ES modules for the rest. Part of the Endless series.

## Run it

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080> in a browser with WebGL2.

## Crags

| Crag | Style | When you fall |
| --- | --- | --- |
| El Capitan, Yosemite | Granite cracks and corners | A whipper onto the last clipped draw |
| Es Pontas, Mallorca | Deep-water solo on limestone | Into the sea, then back to your last ledge |
| Fontainebleau | Sandstone slopers and mantles | Onto the crash pads |
| Fitz Roy, Patagonia | Alpine cracks and the longest dynos | Rope catch |

## Controls

| Input | Action |
| --- | --- |
| Click or tap a ringed hold | Climb to it (right click: right hand, Shift click: left hand) |
| Press and hold a dyno target, or pull back on the climber and release | Dyno |
| W A S D / arrows | Lean and move the target |
| Q / E, Enter | Grab the target with left / right / best hand |
| Space | Hold to coil, release in the green for a perfect dyno |
| J | Gaston: lock a sidepull and stop the barn door |
| K | Lêche / Layback: walk up a crack |
| L | Heel hook, or mantle when you hold a ledge |
| C | Chalk up and shake out |
| Z / X / F | Step left, right or lower foot up |
| R P N H M | Restart, pause, sound, hide HUD, menu |

Touch screens get large Dyno, Gaston, Lêche, Heel / Mantle and Chalk buttons. Buttons light up when the move is on.

Crimps, slopers and sidepulls fill the forearm pump; jugs and chalk empty it. Full pump means a fall. Mixing moves builds the combo.

## URL options

| Option | Effect |
| --- | --- |
| `?route=mallorca` | `el-capitan`, `mallorca`, `fontainebleau`, `patagonia` |
| `?demo` | Autopilot; add `&cycle` to tour every crag |
| `?play` | Skip the title |
| `?seed=42` | A different wall |
| `?quality=0.5` | Lower rendering quality |

## Code

- `src/routes.js`, `src/wall.js`: crags, rock shape, endless holds and their meshes
- `src/climber.js`: reach, moves, pump, dynos, falls, scoring
- `src/body.js`: IK pose, climber, rope and quickdraws
- `src/input.js`, `src/autopilot.js`: player and demo, both using the same commands
- `src/renderer.js`, `src/shaders/`: WebGL2 renderer
- `src/audio.js`: synthesised sound
- `window.__EC`: debug hook for tests
