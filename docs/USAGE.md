# Playing Robber Barons

You are a cowboy crime lord with a very itchy trigger finger and a gang
of lovable villains. Rob saloons, general stores, undertakers, banks,
train stations, trains and stagecoaches across the territory, raid the
gold miners, rustle horses and cattle, and fight sheriff posses, a lost
18th-century regiment, bears, wolves and rival gangs for the title of
**Robber Baron**.

The same text is in the game under **Help** (F1 or H), in English and
Swedish.

## Starting

Open the game in a browser (see [INSTALL.md](INSTALL.md) for running the
server). The title screen offers:

- **Continue** — resume the run you left, at the level you reached.
- **New game** — choose a difficulty, a crime lord and (on a new run) the
  starting level, and name your gang.
- **Level select** — the same screen; replay any level you unlocked.
- **Top 10**, **Settings**, **Help**, **Watch demo**.
- **Back to arcade** — only when the game runs inside the arcade launcher.

The flags in the top-right corner switch the language at any time; the
choice is remembered. Settings → General has the same choice.

## Controls

| Action | Keyboard | Gamepad | Touch |
|--------|----------|---------|-------|
| Move | Arrows / WASD | left stick / D-pad | joystick |
| Shoot (hold: fan the hammer) | J / X | X, RT | 🔫 |
| Jump | Space | A | ⤒ |
| Dodge roll | K / Left Shift | B, LT | ↻ |
| Dynamite | L / C | LB | 🧨 |
| Action: rob, lasso, stick up, punch | E / Z | Y | 🤠 |
| Rally the gang | Q | RB | 📣 |
| Reload | R | right stick click | — |
| 2D / 3D view | V | Back / Select | 2D/3D |
| Pause | P / Esc | Start | ❚❚ |
| Help | F1 / H | — | — |

Every keyboard key can be changed in **Settings → Controls** (two keys per
action). Menus work with the arrow keys and Enter, or the gamepad's D-pad,
A (OK) and B (back).

Up and down walk deeper into the scene or closer to the camera: bullets
fly along the depth they were fired at, so stepping up or down dodges
them too.

## Rules

- Each level is a job. Fight through its areas, do the job, then ride off
  to the right. The objective is shown at the top of the screen.
- When the screen stops scrolling, an area is locked: beat every wave to
  move on. A GO! arrow appears when it is clear.
- The revolver holds six shots. A shot fired right after you start moving
  is a **quick-draw** and does double damage. Holding shoot fans the
  hammer: fast and inaccurate.
- Dynamite blows open vaults and express cars — and everybody near it.
- Townsfolk cannot be hurt. Stick them up with Action for their pocket
  money.
- Beans heal, crates may hold dynamite, coins and money bags are score.
- Your gang fights by your side. A gang member who goes down gets back up
  after a while. **Rally** (Q) heals them a little and makes them braver.
- **High-noon duel**: rivals and bosses start with a duel. Wait for
  DRAW!, then shoot. Shoot too early and you lose the advantage; shoot
  fast enough and you get a free shot.
- Lose all your health with no lives left and the run is over. Post your
  score to the Top 10 and try again.

## Levels, bosses and growth

There are 40 levels in 13 towns and their surroundings, at dawn, day,
sunset and night. Every tenth level is a boss:

| Level | Boss |
|-------|------|
| 10 | Sheriff Buford "Big Belly" Bixby |
| 20 | Colonel Fitzwilliam Fussbottom III and his very lost regiment |
| 30 | Grizzelda the Picnic Queen, a giant bear in a bonnet |
| 40 | Baron Von Moneybags on the Iron Horse — the megaboss |

Every level you win adds **strength** (+1, damage), **stamina** (+8,
health) and **XP**. Bosses give more and an extra life. Slim Jim rides
with you from the start, Dynamite Dolores joins at level 6 and Mumbling
Pete at level 16.

## Difficulty

| Difficulty | Lives | In short |
|------------|-------|----------|
| Super easy | 6 | for toddlers and tourists |
| Easy | 4 | the sheriff had a big lunch |
| Normal | 3 | a fair fight |
| Hard | 3 | better aim, more enemies |
| Super hard | 2 | everyone draws faster than you |
| Insane | 1 | good luck |

Harder levels mean more and tougher enemies, better aim, faster duels and
a bigger score multiplier. Progress and the Top 10 are kept separately
per difficulty.

## Views

**V** switches between the hand-painted 2D side view and the 3D view at
any time (also in Settings). The 3D view needs WebGL; on devices without
it the game stays in 2D. **Graphics quality** (Low to Ultra) sets the
rendering resolution: Ultra renders at full 4K on a 4K television, Low
helps older phones.

## Settings

- **General**: language, default difficulty, view, graphics quality,
  touch controls (automatic, always, never), screen shake, cut-scenes,
  subtitles, frame rate counter, reduced motion, erase progress.
- **Sound**: master, music and effects volume.
- **Controls**: rebind every key; reset to defaults.
- **Look**: six colour themes (Desert dust, Saloon mahogany, Wanted
  poster, Midnight ride, Neon rodeo, High contrast), accent colour and HUD
  size.

Settings and progress are kept in the browser (`localStorage`).

## Demo mode

Leave the title screen alone (60 seconds by default, see
`-demo-idle-seconds`) and the gang plays random levels by itself. Press
any key, click or tap to take over. **Watch demo** starts it at once, and
`?demo` in the address starts the game in demo mode.

## Cut-scenes

A short film opens a new game, each boss has an introduction and the
megaboss has an ending. Enter, Space, Esc or the Skip button skip them;
Settings can turn them off.

## Address options

| Parameter | Effect |
|-----------|--------|
| `?lang=sv` | start in Swedish (`en`, `sv`) |
| `?view=3d` | start in the 3D view |
| `?demo` | start in demo mode |
| `?level=12` | jump straight into an unlocked level (for testing) |

## Arcade launcher

Inside the [arcade launcher](https://github.com/rom/arcadelauncher) the
game takes the launcher's language, works with its gamepad mapping and
adds **Back to arcade** to the title and pause menus. Holding Esc also
returns to the launcher. Scores posted from the game appear in the
launcher's high-score list. Setup: [INSTALL.md](INSTALL.md#arcade-launcher).
