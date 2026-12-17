# R99–R100 — Performance and input stability

Priority: P0. Status: IN PROGRESS / local R100 candidate.

## R100 checkpoint

- [x] Local r128 preparation, actual program reuse, cancellation and repeated quality checks.
- [x] Swept horizontal motion, bounded airborne steps, pause, repeated hit, direct damage and injected gaps.
- [x] Deployable broad phase, opt-in JSON export, automatic package caching and update recovery.
- [ ] Cold combat stalls, exact RGB and rocket parity, moving blockers and longer CPU/GPU measurements.
- [ ] Native input and a weak device. No publication.

Current status and evidence in [ROADMAP](../../docs/ROADMAP.md) and [PERFORMANCE_DIAGNOSTICS](../../docs/PERFORMANCE_DIAGNOSTICS.md).

## R99 baseline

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

## PERF-07.b checkpoint — exact attribution / synchronous candidate rejected

- [x] Decode exact r128 numPointLights position and complete before-frame inventory; 24/26 Medium, 25/25 High, 25/25 combined, 25/27 + 24/24 max.
- [x] Isolated hardware Opera exact-one prewarm pilot and exact key coverage; both diagnostic runs PASS, 223/226 links.
- [x] Reject synchronous candidate: shots 2895.7 -> 60.4 ms and 3760.8 -> 94.4 ms, preparation 2756.4/4352.4 ms; combined/max stalls remain.
- [ ] Deferred readiness/alternative candidate with no early blocking queries or premature draw, negative controls and bounded cost; matched repeated A/B and strict visual/FX/rocket/resource/warm gates.
- [ ] Native input and reporter confirmation.

Evidence: qa-output/perf-r100/perf07b-attribution/; detailed limitations in docs/PERFORMANCE_DIAGNOSTICS.md. No game revision change; PERF-07 IN_PROGRESS, 6/12.

## PERF-07.b readiness source audit

- [x] Pin r128 source and verify CDN min build equals tag min build; locate immediate log/LINK_STATUS and uniform/attribute inspection.
- [ ] Execute three-exact-key deferred readiness pilot: tool denied generator command before execution; no bypass, no browser run. See diagnostics for design and next gate.

No production candidate accepted. PERF-07 IN_PROGRESS, 6/12.

## Independent PERF-08 baseline
- [x] Hardware Opera geometric baseline: run-ytylRs, runner exit 0; 14 direct cases, 1154 sweeps, no errors or violations.
- [ ] Separate temporal RED and safe smooth displacement; preserve existing collision oracle and damage/impulse semantics.
Deferred readiness remains blocked before execution; no bypass or permission change. No game change, PERF-07 IN_PROGRESS, PERF-08 TODO, 6/12.


## PERF-08 narrow temporal RED
- [x] Opt-in temporal fixture, hardware Opera run-88OAJX expected RED, three cases and three synthetic negative controls.
- [ ] Expand independent temporal coverage, implement candidate, GREEN and complete specialist regressions.
PERF-08 IN_PROGRESS; PERF-07 IN_PROGRESS, 6/12. See diagnostics for limitations. No game change.
