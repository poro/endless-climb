# Endless Climb

Climb El Capitan, Es Pontas in Mallorca, Fontainebleau and Fitz Roy on walls that never end. Read the holds, keep a steady rhythm, mind your feet, and time your jumps.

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

## How to climb

Steady beats frantic. One move every third to half a second flows; hammering makes a hand skid. One slip costs pump and combo, two slips within about two seconds are a fall.

| Colour | Hold | What it wants |
| --- | --- | --- |
| Green | Jug | Rest here, chalk up |
| Amber | Crimp, sloper, pinch | Move on, they pump you more the longer you hang |
| Blue | Sidepull | Lean the way the arrow points (Gaston) or the barn door swings open |
| Cyan | Crack | Pull in an even beat (Lêche / Layback); in rhythm it rests your arms |
| Violet | Undercling, roof | Step up or heel hook before you reach past |
| Gold | Dyno | Coil, let go in the green, catch when the ring closes |

Hands climb, legs stretch. After two to four moves a foothold lights up: **step up** to get your reach back. Ledges and roofs need a step up too.

The wall forks every few metres. The amber or gold line is shorter, more tiring and pays a Direct line bonus; the other has rests, sidepulls or a crack.

## Controls

| Phone | Desktop | Action |
| --- | --- | --- |
| Tap a hold | Click (right click: right hand, Shift click: left hand) | Climb to it |
| Step up, tap a foothold, or swipe up at the feet | F, Z, X, or click a foothold | Step up; mantles a ledge, hooks a heel under a roof |
| Drag | A / D, or drag | Lean, lock a sidepull |
| Drag up on a crack, or tap in rhythm | K, or click in rhythm | Layback up a crack |
| Hold Dyno and let go, or pull back on the climber | Hold Space and let go | Jump |
| Tap anywhere | Space or click | Catch the dyno |
| Chalk | C | Rest and shake out |
| | W A S D or arrows, then Q / E / Enter | Aim, then grab with left / right / best hand |
| | J, L | Lock a sidepull, heel hook or mantle |
| | R P N H M | Restart, pause, sound, hide HUD, menu |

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
- `src/climber.js`: reach, footwork, slips, balance, rhythm, dynos, pump, falls, scoring; every feel number is in `TUNE`
- `src/body.js`: IK pose, climber, rope and quickdraws
- `src/input.js`, `src/autopilot.js`: player and demo, both using the same commands
- `src/renderer.js`, `src/shaders/`: WebGL2 renderer
- `src/audio.js`: synthesised sound
- `window.__EC`: debug hook for tests (slips, stretch, barn door, dyno phase, footholds, forks and more)
