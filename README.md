# Robber Barons

*The fastest crooks in the West (allegedly).*

You are a cowboy crime lord, quick to draw your pistols, with a gang of
lovable villains at your back. Rob trains and train stations, stick up the
diligence, crack banks in town after town, raid the gold miners, empty the
tills of saloons, general stores and undertakers, rustle horses and cattle,
and fight sheriff posses, a very lost 18th-century regiment, bears, wolves
and rival gangs for the one and only title of **Robber Baron**.

![Title screen](docs/images/title.jpg)

A quirky, decidedly non-realistic western brawler for the browser, served
by a single, hardened Go binary. It runs on its own or as a game in the
[arcade launcher](https://github.com/rom/arcadelauncher).

## Features

- **40 levels** in 13 towns and the country around them, at dawn, day,
  sunset and night: saloons, general stores, undertakers, banks, train
  stations, trains, stagecoaches, gold mines, the fort, the wilderness and
  the open range.
- **A boss every 10 levels** and a **megaboss** at level 40, each with a
  film-style introduction and a high-noon duel.
- **XP, stamina and strength** grow with every level you win; new gang
  members join along the way.
- **Six difficulties**: Super easy, Easy, Normal, Hard, Super hard, Insane.
- **2D and 3D**: a hand-painted side view and a three.js 3D view of the same
  game, switchable at any time with **V**.
- **Detailed, animated characters**: everything is drawn by code (no
  sprites), so it is crisp from a phone to a 4K television. Idle, walk, run,
  jump, roll, quick-draw, fan the hammer, punch, lasso, ride, cower, victory
  dance and more.
- **Music and sound**: every level has its own synthesised western tune;
  every gunshot, ka-ching and bear roar is generated with Web Audio.
- **English and Swedish**, switched with the flags on any screen or in
  Settings.
- **Demo mode** (attract mode) and **built-in help** with the rules,
  controls, jobs, foes, bosses, difficulties and variants.
- **Top 10** per difficulty, kept by the server.
- **Settings**: rebind every key, gamepad support, touch controls, six colour
  themes, accent colour, HUD size, graphics quality, volumes, screen shake,
  cut-scenes and subtitles.
- **Responsive**: phones (portrait and landscape), tablets, desktops and 4K
  TVs.
- **Go server**: one static binary with the client embedded, configuration
  by file, environment or flags, any port, TLS with self-signed or Let's
  Encrypt certificates.
- **Linux hardening**: Landlock, seccomp, no-new-privileges, dropped
  capabilities, a hardened systemd unit, an SELinux policy and an AppArmor
  profile.

## Screenshots

| | |
|---|---|
| ![Saloon stick-up](docs/images/saloon.jpg) | ![Ambush in town at sunset](docs/images/town.jpg) |
| Saloon stick-up | Posse in town at sunset |
| ![Great train robbery](docs/images/train.jpg) | ![Bank heist](docs/images/bank.jpg) |
| Great train robbery | Bank heist |
| ![Stick up the diligence](docs/images/stagecoach.jpg) | ![Station safe](docs/images/station.jpg) |
| Stick up the diligence | Station safe |
| ![Gold rush](docs/images/mine.jpg) | ![Redcoats at dawn](docs/images/cavalry.jpg) |
| Gold rush | Redcoats in the mountains |
| ![Wolves at night](docs/images/wild.jpg) | ![Rustling](docs/images/rustle.jpg) |
| Wolves at night | Rustlers' round-up |
| ![Undertaker](docs/images/undertaker.jpg) | ![High-noon duel](docs/images/duel.jpg) |
| Grave business | High-noon duel |

### Bosses

| | |
|---|---|
| ![Sheriff Buford](docs/images/boss-sheriff.jpg) | ![Colonel Fussbottom](docs/images/boss-colonel.jpg) |
| Level 10: Sheriff Buford "Big Belly" Bixby | Level 20: Colonel Fitzwilliam Fussbottom III |
| ![Grizzelda](docs/images/boss-grizzelda.jpg) | ![Baron Von Moneybags](docs/images/boss-baron.jpg) |
| Level 30: Grizzelda the Picnic Queen | Level 40: Baron Von Moneybags on the Iron Horse |

### 3D view

| | |
|---|---|
| ![3D town](docs/images/3d-town.jpg) | ![3D train](docs/images/3d-train.jpg) |
| ![3D saloon](docs/images/3d-saloon.jpg) | ![3D megaboss](docs/images/3d-boss.jpg) |

### Cut-scenes, menus and devices

| | |
|---|---|
| ![Intro](docs/images/intro.jpg) | ![Colonel's introduction](docs/images/cut-colonel.jpg) |
| ![New game](docs/images/newgame.jpg) | ![Level won](docs/images/result.jpg) |
| ![Top 10](docs/images/top10.jpg) | ![Settings](docs/images/settings.jpg) |
| ![Help in Swedish](docs/images/help.jpg) | ![Title in Swedish](docs/images/title-sv.jpg) |

| Phone (landscape, touch controls) | Phone (portrait) |
|---|---|
| ![Phone](docs/images/phone.jpg) | <img src="docs/images/phone-title.jpg" alt="Phone portrait" width="260"> |

4K television, Ultra quality: [docs/images/tv4k.jpg](docs/images/tv4k.jpg)

## Quick start

Requirements: Go 1.24 or newer and `make`.

```bash
make build
```

```bash
bin/robberbarons
```

Open <http://localhost:8095/>. Another port:

```bash
bin/robberbarons -port 9000
```

With a configuration file (see [configs/](configs/)):

```bash
bin/robberbarons -config configs/robberbarons.example.json
```

HTTPS with a self-signed certificate for testing:

```bash
make certs-selfsigned
```

```bash
bin/robberbarons -tls-cert tls/fullchain.pem -tls-key tls/privkey.pem -port 8443
```

Let's Encrypt, systemd, Docker, reverse proxies and the arcade launcher are
covered in [docs/INSTALL.md](docs/INSTALL.md).

## How to play

| Action | Keyboard | Gamepad |
|--------|----------|---------|
| Move | Arrows / WASD | stick / D-pad |
| Shoot (hold: fan the hammer) | J / X | X, RT |
| Jump | Space | A |
| Dodge roll | K / Shift | B, LT |
| Dynamite | L / C | LB |
| Rob, lasso, stick up, punch | E / Z | Y |
| Rally the gang | Q | RB |
| Reload | R | right stick |
| 2D / 3D | V | Back |
| Pause | P / Esc | Start |
| Help | F1 / H | |

Fight through each level's areas, do the job (crack the till, blow the
vault, stop the stagecoach, rustle the herd…) and ride off to the right.
Full rules: [docs/USAGE.md](docs/USAGE.md), or **Help** in the game.

## Documentation

- [docs/USAGE.md](docs/USAGE.md) — playing, controls, rules, settings, demo
  mode, address options
- [docs/INSTALL.md](docs/INSTALL.md) — building, running, configuration,
  HTTPS, systemd, Docker, arcade launcher
- [docs/DESIGN.md](docs/DESIGN.md) — design and architecture
- [docs/SECURITY.md](docs/SECURITY.md) — hardening: sandbox, systemd,
  SELinux, AppArmor, HTTP headers
- [docs/API.md](docs/API.md) — the HTTP API
- [configs/README.md](configs/README.md) — every configuration key

## Repository layout

```
cmd/robberbarons/   the server program
internal/           config, server, scores, sandbox, shared game constants
web/                the browser client (embedded into the binary)
configs/            example configuration, arcade launcher catalog entry
scripts/            certificates (self-signed, Let's Encrypt), install, uninstall
deploy/             systemd, SELinux, AppArmor, Docker
docs/               documentation and screenshots
```

## Credits

Game code, art, music and sound are generated by this repository's own
code. The 3D view uses [three.js](https://threejs.org/) (MIT licence,
`web/vendor/three.LICENSE`). Every character, town and event is
fictional — any resemblance to real robber barons is purely coincidental.
