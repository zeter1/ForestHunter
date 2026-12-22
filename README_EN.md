<p align="center">
  <img src="docs/readme/forest-hunter-banner.svg" alt="Forest Hunter — Ultimate Hunt" width="100%">
</p>

<h1 align="center">Forest Hunter — Ultimate Hunt</h1>
<p align="center"><strong>Hunt. Survive. Evolve.</strong></p>
<p align="center"><a href="README.md">Русский</a> · <strong>English</strong></p>

<p align="center">
  <a href="https://dkoles.com/Games/ForestHunter/index.html"><img alt="Play online" src="https://img.shields.io/badge/PLAY_ONLINE-c5a15b?style=for-the-badge"></a>
  <a href="https://github.com/zeter1/ForestHunter/archive/refs/heads/main.zip"><img alt="Download ZIP" src="https://img.shields.io/badge/DOWNLOAD_ZIP-344b36?style=for-the-badge"></a>
  <a href="https://dkoles.com/"><img alt="Developer website" src="https://img.shields.io/badge/DKOLES.COM-26352b?style=for-the-badge"></a>
</p>

<p align="center">
  <a href="https://github.com/zeter1/ForestHunter/actions/workflows/validate.yml"><img alt="Validation" src="https://github.com/zeter1/ForestHunter/actions/workflows/validate.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/zeter1/ForestHunter/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/zeter1/ForestHunter?style=flat&amp;color=c5a15b"></a>
  <a href="https://github.com/zeter1/ForestHunter/network/members"><img alt="Forks" src="https://img.shields.io/github/forks/zeter1/ForestHunter?style=flat&amp;color=607c53"></a>
  <a href="https://github.com/zeter1/ForestHunter/commits/main"><img alt="Last commit" src="https://img.shields.io/github/last-commit/zeter1/ForestHunter/main?color=607c53"></a>
</p>

<p align="center"><strong>JavaScript · Three.js r128 · WebGL · Web Audio · PC · RU / EN</strong></p>

**Source code:** 2026.12.18-improved / R107 ([build metadata](index.html)). The online game may run a different deployed build.

[About](#about) · [Features](#features) · [Gallery](#gallery) · [Controls](#controls) · [Run locally](#run-locally) · [Development](#development) · [Contacts](#contacts)

---

## About

**Forest Hunter — Ultimate Hunt** is a single-player browser-based 3D first-person shooter combining hunting, survival elements, tactical combat and character progression.

Explore the forest, track dangerous opponents, complete contracts, collect trophies and purchase supplies. Choose weapons and upgrades that suit your playstyle, use cover and traps, and prepare to face the Alpha Boar.

Play directly in a desktop browser without installing a separate game client.

| Arsenal | Progression | Difficulty | Graphics | Trading |
| :---: | :---: | :---: | :---: | :---: |
| **9** slots | **18** upgrades | **3** modes | **4** presets | **3** shops |

### Gameplay loop

**Prepare → Hunt → Trophies & contracts → Trade → Upgrade → Hunt again**

Every run is a chance to change tactics, develop your character and improve your score. The ultimate goal is to defeat the Alpha Boar.

## Features

### 🌲 Forest world
- 3D terrain with forest paths, clearings, trees, bushes and undergrowth.
- Volumetric vegetation, ground materials, moss, rocks, needles and forest litter.
- Dynamic weather effects, wind, lighting, fog and animated grass.
- Buildings with interiors, doors, items and shopkeepers; GPS navigation to trading locations.

### 🎯 Combat system
- Nine slots: pistol, Bizon SMG, shotgun, AKM, sniper rifle, crossbow, rocket launcher, trap and mine.
- Aiming, reloading, distinct weapon characteristics, ammunition and critical hits.
- Traps, explosions, interactive objects, loot and medkits.
- Combat HUD showing character status, equipment and contracts, with a compact combat mode.

### 🐗 Enemies and boss
- Normal, fast, armored and enraged boars.
- AI with patrol, detection, pursuit, pathfinding, charges and attacks.
- Enemy models and animations, hit reactions and environmental interactions.
- A dedicated boss encounter with the Alpha Boar.

### 🏪 Trading and supplies
- Three trading locations specializing in weapons, ammunition and equipment.
- Purchase weapons, ammunition and medkits; shopping cart, search and transaction history.
- Sell eligible equipment and hunting trophies.
- Stock limits, periodic restocking, discounts and reputation.

### 📈 Progression
- Experience, levels and a choice of randomly offered upgrades.
- 18 upgrades across three rarities, including armor, regeneration, critical damage and radar.
- Contracts, kill streaks, rewards and records.
- Easy, normal and hard difficulty with different enemy parameters.

### 🎮 Interface and audio
- Main menu, pause, settings, hunt history and results screen.
- Russian and English localization; switch languages without resetting the current hunt.
- Mouse, key binding, volume, automatic reload and reduced-motion settings.
- Weapon, ambient and combat sounds powered by Web Audio API.

### ⚙️ Graphics and performance
- Low, Medium, High and Ultra quality presets.
- InstancedMesh, spatial indexing, sector-based vegetation culling and effect pools.
- Levels of detail, adaptive workload management and frame diagnostics.
- Performance depends on browser, GPU, scene and settings; no guaranteed FPS.

## Gallery

<p align="center">
  <a href="docs/screenshots/camp-bizon.jpg"><img src="docs/screenshots/camp-bizon.jpg" alt="Defending the camp with the Bizon SMG" width="100%"></a><br><b>Defending the camp with the Bizon SMG</b>
</p>

<p align="center">
  <a href="docs/screenshots/coast-akm.jpg"><img src="docs/screenshots/coast-akm.jpg" alt="A sunset hunt on the coast with the AKM" width="100%"></a><br><b>A sunset hunt on the coast with the AKM</b>
</p>

<p align="center">
  <a href="docs/screenshots/lookout-crossbow.jpg"><img src="docs/screenshots/lookout-crossbow.jpg" alt="Hunting with the Raven X1 crossbow by the lookout" width="100%"></a><br><b>Hunting with the Raven X1 crossbow by the lookout</b>
</p>

<p align="center">
  <a href="docs/screenshots/alpha-grom.jpg"><img src="docs/screenshots/alpha-grom.jpg" alt="Grom-7 vs. the Alpha Boar" width="100%"></a><br><b>Grom-7 vs. the Alpha Boar</b>
</p>

<p align="center">
  <a href="docs/screenshots/forest-arsenal.jpg"><img src="docs/screenshots/forest-arsenal.jpg" alt="Inside the Forest Arsenal" width="100%"></a><br><b>Inside the Forest Arsenal</b>
</p>

<p align="center">
  <a href="docs/screenshots/taiga-shop.jpg"><img src="docs/screenshots/taiga-shop.jpg" alt="Choosing the Taiga SVD at the shop" width="100%"></a><br><b>Choosing the Taiga SVD at the shop</b>
</p>

<p align="center">
  <a href="docs/screenshots/menu-forest.jpg"><img src="docs/screenshots/menu-forest.jpg" alt="Main menu" width="100%"></a><br><b>Main menu</b>
</p>

## Controls

| Action | Keys |
| --- | --- |
| Move | WASD / arrow keys |
| Run / jump | Shift / Space |
| Fire / aim | Left / right mouse button |
| Select equipment | 1–9 / mouse wheel |
| Reload | R / Russian-layout К |
| GPS | F3 |
| Pause | Esc |
| Resume | Esc / Enter / menu button |

Core movement keys can be remapped in settings. Interaction prompts are shown in-game.

## Run locally

**[Play online at dkoles.com](https://dkoles.com/Games/ForestHunter/index.html)** — the easiest way to try the game.

### Local copy

```bash
git clone https://github.com/zeter1/ForestHunter.git
cd ForestHunter
python -m http.server 8000 --bind 127.0.0.1
```

Open [http://localhost:8000](http://localhost:8000). Alternatively, download the [ZIP archive](https://github.com/zeter1/ForestHunter/archive/refs/heads/main.zip) and extract the entire folder.

### Requirements

A modern desktop browser with JavaScript and WebGL, a keyboard and mouse. Python is only needed for the local server shown above; Node.js and npm are for development and tests. Three.js r128 is bundled in the source, with CDN fallback. Start with low graphics quality on slower GPUs. Touch gameplay is not claimed.

## Development

Forest Hunter is an independent browser-based 3D development project covering models, world design, simulation, interface, optimization and quality assurance.

| Subsystem | Technologies and approach |
| --- | --- |
| Rendering | Three.js / WebGL, instancing, LOD, post-processing |
| Gameplay | JavaScript, separated simulation and runtime |
| AI | State machines, pathfinding, attack coordination |
| Models | Blender, custom and local game assets |
| Interface | HTML, CSS, SVG, RU/EN localization |
| Audio | Web Audio API |
| QA | Node.js, Playwright / Chromium, GitHub Actions |

### Architecture

```text
index.html       — entry point
src/core/        — storage and deterministic randomness
src/game/        — world, simulation, economy and runtime
src/ai/          — enemy behavior
src/weapons/     — weapons and combat rules
src/assets/      — visual assets
src/audio/       — audio system
src/ui/          — HUD, menus and localization
tests/           — contract and browser tests
scripts/         — build and validation tools
docs/            — documentation
```

### Testing and CI

Contract tests, reproducible gameplay scenarios and browser regression suites cover individual subsystems. The automatic validation status is shown at the top of the page.

```bash
node scripts/validate-structure.mjs
npm ci --ignore-scripts --no-audit --no-fund
npx --no-install playwright install chromium
npm run test:browser
```

Automated scenarios do not replace a complete manual hunt, physical GPU testing, audible audio checks or native Pointer Lock verification. See the [QA guide](docs/QA.md) for detailed commands and limitations.

### Project documentation

| Document | Purpose |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | Subsystem boundaries and ownership |
| [Code map](docs/CODE_MAP.md) | Find code owners and tests |
| [QA guide](docs/QA.md) | Test commands and diagnostics |
| [Performance](docs/PERFORMANCE_DIAGNOSTICS.md) | Frame analysis tools |
| [Roadmap](docs/ROADMAP.md) | Development plan |
| [Deployment](docs/UCOZ.md) | Build and website deployment |
| [Changelog](CHANGELOG.md) | Full change history |
| [Security](SECURITY.md) | Responsible vulnerability disclosure |

Some technical documents are currently in Russian. Developers and AI agents should start with [AGENTS.md](AGENTS.md) and `node scripts/code-map.mjs <symbol>`.

## Feedback

Found a bug? [Create an issue](https://github.com/zeter1/ForestHunter/issues/new?template=bug_report.yml) with your browser, GPU, graphics settings and exact reproduction steps. If you like the project, consider starring it on GitHub.

## Contacts

**Dmitry Kolesnichenko (ZeTer)** — developer of Forest Hunter.

**[dkoles.com](https://dkoles.com/)** · [GitHub](https://github.com/zeter1) · [Telegram](https://t.me/zeter1) · [LinkedIn](https://www.linkedin.com/in/zeter/)

<details>
<summary>All contacts and social networks</summary>

- [zeter11@gmail.com](mailto:zeter11@gmail.com)
- [https://t.me/zeter1](https://t.me/zeter1)
- [https://www.linkedin.com/in/zeter/](https://www.linkedin.com/in/zeter/)
- [https://www.facebook.com/zeter1](https://www.facebook.com/zeter1)
- [https://vk.ru/zeter1](https://vk.ru/zeter1)
- [https://www.instagram.com/zeter1992/](https://www.instagram.com/zeter1992/)
- [https://tenchat.ru/zeter](https://tenchat.ru/zeter)
- [https://x.com/zeter1](https://x.com/zeter1)
- [https://www.threads.com/@zeter1992](https://www.threads.com/@zeter1992)
- [https://ok.ru/zeter1](https://ok.ru/zeter1)
- [https://t.me/zeterchat](https://t.me/zeterchat)
- [https://dkoles.com/](https://dkoles.com/)

</details>

---

<p align="center"><strong>FOREST HUNTER — ULTIMATE HUNT</strong><br>Hunt. Survive. Evolve.</p>
