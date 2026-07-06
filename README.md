# Blade & Blaster

A tiny two-player co-op retro game built with [Phaser 3](https://phaser.io),
across two very different worlds:

- **Level 1 — Space Shooter:** clear 5 waves, grab power-ups, and down the giant boss.
- **Level 2 — Forest Brawler:** a side-scroller where a sword Knight and a fire Wizard
  fight through the woods, one screen at a time, up to a werewolf boss.

**▶️ [Play it here](https://yonigottesman.github.io/itamar-eyal/)**

![screenshot](docs/screenshot.jpg)

Pick a level on the title screen — click a button or press `1` / `2`.

## Controls

**Level 1 — Space Shooter**

| | Move | Shoot |
|---|---|---|
| 🔴 Player 1 | `D` `F` `G` `R` | `A` |
| 🟡 Player 2 | Arrow keys | `Enter` |

**Level 2 — Forest Brawler**

| | Move | Jump | Attack |
|---|---|---|---|
| ⚔️ Knight | `A` `D` | `W` | `F` (sword) |
| 🔮 Wizard | `←` `→` | `↑` | `Enter` (fire) |

## Traits

Gems drop from above — fly into one to grab it. Weapon power-ups last 10 seconds.

- 🔴 **Full Life** — refill your hearts
- 🟢 **Rapid Fire**
- 🟡 **3-Way Shot**
- 🟣 **5-Way Shot**
- 🔵 **Piercer** — a shot that spears through every enemy

## Run locally

Serve the folder with any static server, e.g.:

```sh
python3 -m http.server 8000
```

then open <http://localhost:8000>.

## Credits

Pixel art by **ansimuz** — [Gothicvania Patreon Collection](https://ansimuz.itch.io/gothicvania-patreon-collection).
