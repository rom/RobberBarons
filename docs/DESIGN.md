# Design and architecture

Robber Barons is a browser game served by a small Go program. The Go
side serves the files, keeps the Top 10 and locks itself down; the game
itself runs entirely in the browser.

```
            ┌──────────────────────── browser ────────────────────────┐
            │  index.html + css + ES modules (no build step)          │
            │                                                          │
 keyboard ─▶│  input.js ─┐                                            │
 gamepad  ─▶│            ├─▶ main.js (loop, modes) ─▶ world.js (rules) │
 touch    ─▶│  demo.js ──┘        │        │             │             │
            │                     │        │             ▼             │
            │             ui.js (menus, HUD)│     render2d.js (Canvas) │
            │             i18n.js + lang/*  │     render3d.js (three.js)│
            │                               ▼                           │
            │                          audio.js (Web Audio)             │
            └───────────────┬──────────────────────────────────────────┘
                            │ fetch: /api/config, /api/scores
            ┌───────────────▼──────────────────────────────────────────┐
            │  robberbarons (Go, stdlib only)                           │
            │  config ▸ server (static, API, TLS, rate limit) ▸ scores │
            │  sandbox: Landlock, seccomp, no_new_privs, caps dropped  │
            └──────────────────────────────────────────────────────────┘
```

## Server (Go)

| Package | Job |
|---------|-----|
| `cmd/robberbarons` | flags, config loading, logging, signals, graceful shutdown |
| `internal/config` | defaults → JSON file → `ROBBERBARONS_*` environment → flags; validation |
| `internal/server` | HTTP(S) server, embedded or on-disk static files with ETags, security headers and CSP, `/healthz`, `/api/config`, `/api/scores`, per-IP rate limiting, trusted proxies, HTTP→HTTPS redirect, ACME webroot, certificate hot reload |
| `internal/scores` | Top 10 per difficulty in one JSON file, written atomically (temp file + rename + fsync); name and gang cleaning; plausibility checks |
| `internal/game` | the game's constants shared with the client (difficulties, languages, views, max level) |
| `internal/sandbox` | Linux hardening applied after the sockets are open: `PR_SET_NO_NEW_PRIVS`, all capabilities dropped, Landlock (read-write data dir only, read-only TLS and system files, no outgoing TCP), a seccomp-bpf filter that refuses dangerous system calls |

The binary has no dependencies outside the Go standard library and embeds
the whole `web/` directory (`web/embed.go`), so one file is a complete
install. `-web-dir` serves the files from disk instead, for development.

Details: [API.md](API.md), [SECURITY.md](SECURITY.md),
[INSTALL.md](INSTALL.md).

## Client (JavaScript)

Plain ES modules, loaded by the browser as they are; no bundler, no
framework and no third-party code except three.js for the 3D view
(vendored in `web/vendor/`, loaded only when the 3D view is chosen). The
CSP allows scripts from the game's own origin only, so there are no
inline scripts, no `eval` and no CDN.

| Module | Job |
|--------|-----|
| `main.js` | boot, server config, the fixed-step main loop (60 Hz), modes (menu, play, pause, cut-scene, demo), level start/end, progression, scores |
| `world.js` | the simulation: player, gang AI, enemy AI, animals, civilians, herds, bosses, bullets, dynamite, pickups, arenas and waves, objectives, the high-noon duel. Renderer-independent; emits events (`shot`, `boom`, `cash`, `win`…) |
| `levels.js` | the 40 levels: mission, town, time of day, enemy pool, boss |
| `data.js` | difficulties, leaders, gang members, enemy types, rivals, bosses |
| `render2d.js` | Canvas 2D renderer: parallax sky and mountains, painted towns, interiors, depth-sorted actors, effects, speech bubbles, duel overlay |
| `render3d.js` | three.js renderer of the same world: toon-shaded rigs posed by the same animation code, painted facades as textures, shadows, fog, point lights at night |
| `art/` | the procedural art: `chars.js` (people), `animals.js`, `pose.js` (all animations), `props.js`, `scenery.js` (sky, mountains, buildings, interiors), `palette.js` (times of day) |
| `cutscene.js` | film sequences (intro, one per boss, ending) scripted as actor paths, camera moves and subtitles, played with the game renderer |
| `demo.js` | the autopilot that plays demo mode by producing ordinary input |
| `audio.js` | Web Audio: every sound effect is synthesised; the music composer writes a western tune per level from a seed and a style |
| `ui.js` | menus, Top 10, settings, help, results, HUD, banners, subtitles; built with DOM calls and `textContent` only |
| `input.js` | keyboard (rebindable), gamepad, touch joystick and buttons |
| `settings.js` | settings and progress in `localStorage` |
| `i18n.js`, `lang/en.js`, `lang/sv.js` | translations |

### Art

There are no image files for the game itself: every character, animal,
building and prop is drawn by code, so it is sharp at any resolution
from a phone to a 4K television. A character is described by a *look*
(hat, coat, vest, facial hair, colours…) and drawn from a *pose* (angles
for hips, knees, shoulders, elbows, lean, head) that `pose.js` computes
for each animation and time: idle, walk, run, jump, roll, shoot, fan the
hammer, quick-draw, duel stance, punch, swing, throw, lasso, ride, hurt,
knock-out, cower, victory dance, play the piano, talk. The 3D renderer
builds a rig per character from the same look and drives its joints with
the same pose, so both views animate identically.

Backgrounds are painted once per level into off-screen canvases (sky,
far mountains or mesas, middle distance, buildings, interiors) and cached.

### World model

The level is a long strip. `x` runs along it, `z` (0–200) is the depth of
the walking band and `y` is height. The 2D view maps `z` to the screen's
vertical axis with a slight scale for depth; the 3D view uses the same
numbers as real coordinates.

A level is made of *arenas*. When the player reaches one the camera locks
and waves of enemies arrive; when all are down the camera unlocks and a
GO! arrow appears. The objective (rob the till, blow the vault, stop the
stagecoach, rustle the herd, beat the rival…) is placed along the way;
once it is done the player rides off to the right. Rival and boss arenas
open with a high-noon duel.

### Progression

Winning a level adds +1 strength (more damage), +8 stamina (more health)
and experience (more for bosses, which also give +2 strength, +12 stamina
and an extra life). Progress, the unlocked levels and a running game are
kept per difficulty in `localStorage`. The score is the loot plus kills,
quick-draws and a clear bonus, multiplied by the difficulty. At the end
of a run (game over or level 40) the player can post it to the Top 10.

### Arcade launcher

The game detects being framed. A *Back to arcade* button then appears in
the title and pause menus; it posts `{source: 'arcade-bridge', type:
'exit'}` to the launcher. The launcher's own exit (hold Esc, Select +
Start) works as well. When the launcher hides the game (boss mode) the
page becomes hidden: the game pauses and the audio is suspended. The
launcher's language is read from `?arcade-lang`, `localStorage`
(`robberbarons.settings.v1` → `lang`) and `navigator.language`.

## Files

```
cmd/robberbarons/       main program
internal/               config, server, scores, sandbox, game constants
web/                    the client (embedded into the binary)
  js/ art/ lang/        game code, procedural art, translations
  css/ img/ vendor/     styles, flags, three.js
configs/                example configuration, arcade catalog entry
scripts/                certificates (self-signed, Let's Encrypt), install
deploy/                 systemd units, SELinux policy, AppArmor profile, Docker
docs/                   this documentation and screenshots
```
