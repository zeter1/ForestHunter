# Graphics Overhaul 3.0 - isolated 3A preparation

Status: PROTOTYPE ONLY; production Stage 2M remains IN PROGRESS, 2N NOT STARTED; no official progress increment.

Direction: Atmospheric Forest Realism. The 3A candidate adds small mushroom clusters, low cut stumps and short fallen branches (not full-size collidable logs). Existing terrain-detail already owns litter, small twigs, pebbles and terrain materials, so those are not duplicated as separate features.

## Candidate boundaries

- Standalone CPU placement and Three r128 instancing; no script loaded by index.html.
- Placement must receive real heightAt and collision-clearance callbacks at integration. Current test callbacks are synthetic, not proof of actual game clearance.
- Independent world-cell hashes, clear starting area and world margins, bounded distance, no gameplay RNG consumption, no new physics, draw passes, lights or shadow casters.
- Low and adaptive 2 disabled. Medium/High/Ultra maxima 26/52/78 instances at adaptive 0; adaptive 1 half. Three reusable instanced batches, no new textures.
- Radius fade and 2-unit refresh threshold; pop-in, material appearance, actual terrain support and overlap with other visual props require live browser QA. Full logs and tree silhouettes require separate collider/LOD design.
- Tests: node tests/graphics-3a/test-forest-floor-prototype.mjs (uses existing local archived Three r128; no install). This is not a CI or browser acceptance gate.

## Roadmap after 2M/2N acceptance

The sole current master roadmap is [ROADMAP.md](ROADMAP.md#graphics-overhaul-30--atmospheric-forest-realism-master-development-roadmap). The initial scope table is superseded by its 3A-3N work packages and acceptance gates; the original is preserved in the pre-edit backup.

No completion claim before the current master roadmap gates. Before production integration: baseline both seeds, screenshot A/B, exact terrain support, no RNG/collider/loot changes, ray exclusion, all four presets and adaptive levels, resource lifecycle, browser regression, matched frame time. Do not weaken existing QA thresholds.

## First prototype verification

CPU test PASS on local Node v24.13.0 / Three r128: 720 cases (two seeds, 30 sites, four presets, three adaptive levels); 12,463 placement observations, 10,176 maximum observed detail triangles, three batches, zero gameplay Math.random calls. Structure validation PASS. No live browser, GPU, actual game terrain or performance acceptance.

Optional isolated visual preview: serve the project root (README local HTTP server instructions), then open /tests/graphics-3a/preview.html. Uses the same Three r128 CDN as the game; synthetic scene only. Switch details on/off, quality, adaptive level, seed and forest patch. Static rendering on interaction, no RAF loop. Browser execution not verified in this session.

This preparatory work adds new files only; existing source, Git index and master roadmap are not edited. A concurrent 2M integrity audit should include these new files in the next inventory, without mistaking them for accepted production changes.
