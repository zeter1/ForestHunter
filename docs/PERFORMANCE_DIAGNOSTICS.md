# R99 performance and input diagnostics

Run the candidate locally or serve its static files. Add `?perf=1` to the game URL. Reproduce the lag, then open developer tools and evaluate:

```js
JSON.stringify(window.forestPerformanceSnapshot(), null, 2)
```

Record graphics preset, browser version, resolution and whether lag happens during camera motion, attacks or startup. The opt-in snapshot keeps at most 2048 frames locally, includes WebGL renderer, FPS, frame percentiles, long-frame counts, rejected mouse events, CPU timing by phase and low-FPS statistics when enough samples exist. No network telemetry. CPU render submission time is not GPU execution time. Cold samples are not a steady-state benchmark.

## Reproduction and evidence

- Node: `node --test --test-concurrency=1 tests/contracts.mjs tests/scenarios.mjs tests/menu-contracts.mjs tests/performance-input-contracts.mjs tests/code-map-contracts.mjs`.
- Browser: `node scripts/run-browser-qa.mjs --suite performance-input` (see runner options); native hardware and Opera were separately tested using the installed executable.
- Local reports: `qa-output/perf-input-r99/`: crown-red/run-FPKaZL, crown-green/run-VPkdZp, performance-hardware/run-J9xk0r, vegetation-hardware/run-hGZ4Ep, combat-hardware/run-qddyDx, opera-hardware/run-qw4kOy.
- Low total triangles 12,420,839 → 3,775,559; Medium 13,216,435 → 7,658,755. High/Ultra unchanged in matched checks. Both warmed capped stationary runs ~60 FPS.
- 72 movement cases on Chromium and Opera, simulated pointer lock. Real mouse behavior and RTX 5070 Ti reporter hardware are unverified. Cold Opera max frame ~2.045 s (nine-frame sample); remaining shader/render timing investigation required.
- Single-event mouse rejection (>1.2 rad or >120 ms stale) is heuristic and may reject extreme legitimate flicks. Knockback, physics timestep, full GPU/CPU profiling, additional presets and full regression are not accepted yet.
