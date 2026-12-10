**Язык / Language:** [Русский](README.md) · **English**

# Forest Hunter — Ultimate Hunt

Forest Hunter is a browser-based 3D FPS built with Three.js/WebGL. Hunt boars, buy weapons and supplies in the shop, complete contracts, improve your character and fight the Alpha Boar boss.

Russian and English are available in the menus and gameplay interface, including contracts, weapons, rewards, combat notifications and hunt results. The language can be changed while paused without resetting hunt progress.

Current game version: **2026.12.10-improved**, revision 51.

## Get started

**[Play online](https://dkoles.com/Games/ForestHunter/index.html)** in a desktop browser.

For a local copy, follow the steps below.

Download https://github.com/zeter1/ForestHunter/archive/refs/heads/main.zip and extract the whole folder. Open `index.html` in a desktop browser. For predictable development behavior, run this command from the project folder:

```sh
python -m http.server 8000
```

Open http://localhost:8000. The game needs JavaScript, WebGL, a keyboard and mouse, and internet access for the initial Three.js download. Python is only needed for the optional server. Reduce graphics quality on slower computers.

## Screenshots

[![Forest Hunter main menu](docs/screenshots/01-main-menu.jpg)](docs/screenshots/01-main-menu.jpg)

[![Fight with the Alpha Boar](docs/screenshots/06-alpha-boar.jpg)](docs/screenshots/06-alpha-boar.jpg)

## Controls

| Action | Input |
|---|---|
| Move | `WASD` / arrow keys |
| Run / jump | `Shift` / `Space` |
| Fire / aim | Left / right mouse button |
| Select weapon | `1–9` / mouse wheel |
| Reload | `R` / Russian-layout `К` |
| Pause | `Esc` |
| Resume hunt | `Esc`, `Enter`, or the pause menu button |

## Features and development

The game includes three difficulty levels, character progression, contracts, weapons, supplies and graphics settings. See the [architecture](docs/ARCHITECTURE.md), [verification notes](README.md#проверка-и-ci) and [change history](CHANGELOG.md). These detailed documents are currently in Russian.

Browser regression QA (combat, menu, progression and lifecycle) uses locked Playwright 1.65.2 and matching Chromium. From the project root, with Node.js 24.13.0 and Python 3: `npm ci --ignore-scripts --no-audit --no-fund`, `npx --no-install playwright install chromium`, then `npm run test:browser`. The runner starts and stops a loopback HTTP server and writes logs, screenshots and a summary under `qa-output/browser/`. CI is configured to upload the QA artifact even if a test fails. The lifecycle suite uses controlled browser fixtures for contracts, the boss, death and persistence. Local browser QA simulates Pointer Lock instead of capturing the desktop cursor; GitHub Actions retains native Pointer Lock checks in combat/menu/progression/lifecycle. Optional `npm run test:browser -- --natural` uses an unmodified game runtime, keyboard input, synthetic relative mouse motion and visible HUD/screenshots; configure `FOREST_NATURAL_SECONDS` (30–900, default 180) and `FOREST_NATURAL_DIFFICULTY` (easy/normal/hard, default normal). Incomplete coverage exits nonzero and is not a mandatory CI gate. Optional `npm run test:browser -- --audio` checks actual Web Audio oscillator start and running context with muted output. Automated checks do not cover every interactive gameplay scenario or physical GPU performance. A fully offline setup requires a local copy of Three.js.

## Support and security

Open https://github.com/zeter1/ForestHunter/issues for problems. Include browser/version, graphics settings, exact steps, expected and actual results, and a short console excerpt without secrets. Use [SECURITY.md](SECURITY.md) for vulnerability disclosure.

## Developer contacts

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
- [https://t.me/zeterchat](https://t.me/zeterchat) — Telegram group: about me, projects and chat
