# R99 — Performance and input stability

Priority: P0. Status: IN PROGRESS / candidate.

- [x] RED/GREEN mouse and movement protection; 72 browser cases in Chromium and Opera.
- [x] Faster adaptive quality sampling and opt-in diagnostics.
- [x] Stable Low/Medium crown budgets; preserve all tree transforms and High/Ultra geometry.
- [x] Node, structure and targeted physical GPU performance/vegetation/combat tests.
- [ ] Native input and reporter hardware reproduction.
- [ ] Matched cold/warm CPU and GPU profiles; investigate stalls.
- [ ] Smooth knockback, bounded timestep, AI/render improvements with collision and gameplay regression.
- [ ] Full regression before merge/deployment.

Evidence: docs/PERFORMANCE_DIAGNOSTICS.md; local qa-output/perf-input-r99/.

## PERF-07.a checkpoint

Cold stalls reproduced on hardware Opera. Negative no-logs control, program-count attribution, isolated R97 cold comparison and bounded matched-fingerprint Medium GPU pilot complete. GPU/Ultra adaptive fixture-only RED/GREEN complete (bounded GPU + QUICK Ultra PASS; four negative controls). Production lag fix and repeated representative A/B pending. Canonical 12-package map: [docs/ROADMAP.md](../../docs/ROADMAP.md), PERF section; detailed evidence: [docs/PERFORMANCE_DIAGNOSTICS.md](../../docs/PERFORMANCE_DIAGNOSTICS.md). 6/12 accepted.
