import {existsSync,readFileSync} from 'node:fs';

const fail=message=>{console.error('VALIDATION ERROR:',message);process.exitCode=1;};
if(!existsSync('src/styles/hud.css')||!readFileSync('index.html','utf8').includes('href="src/styles/hud.css"'))fail('HUD stylesheet missing');
for(const type of ['sword','sword-alpha','pistol','smg','shotgun','rifle','sniper','crossbow','bazooka','trap','mine']){
  if(!existsSync('src/assets/hud-icons/'+type+'.png'))fail('Missing HUD icon: '+type);
}
const required=[
  'scripts/build-guard.py','art-source/guard-portraits.webp','art-source/guard-fabric.webp','src/assets/guard-post.webp','tests/guard-contracts.mjs','tests/shop-guards.cjs','tests/guard-alpha.cjs',
  'src/game/mastery.js','src/game/hunt-field.js','src/ui/mastery.js','src/ui/field-guide.js','tests/workshop.mjs','tests/mastery.mjs','tests/mastery-browser.mjs',
  'src/game/stashes.js','src/game/stash-field.js','src/assets/stash-visual.js','tests/stashes.mjs','tests/stashes-browser.cjs',
  'scripts/build-stash-kit.py','art-source/stash-materials.png','src/assets/stash-kit.js',
  'scripts/build-shore-boat.py','art-source/boat-planks.png','src/assets/shore-boat.js','tests/expanded-world.cjs',
  'scripts/build-understory.py','art-source/understory.blend','tests/woodland-contracts.mjs',
  'src/game/offline-worker.js','tests/offline-browser.mjs','tests/forest-shader-browser.mjs',
  'src/assets/boar-hit-effects.js','src/assets/surface-impacts.js','src/assets/surface-impact-atlas.png','src/assets/surface-impact-atlas-local.js',
  'scripts/update-surface-impact-atlas.mjs',
  'src/vendor/three-r128.js','src/core/storage.js','src/core/seeded-rng.js',
  'src/game/config.js','src/game/player-rules.js','src/game/progression.js','src/game/workshop.js','src/game/performance.js','src/assets/forest-boulder.js','src/assets/forest-boar.js','src/assets/surface-materials.js','src/assets/boar-mesh.js','src/assets/boar-visual.js','src/assets/view-sleeve.js','src/assets/eger.js','src/assets/bizon.js','src/assets/sobol.js','src/assets/akm.js','src/assets/taiga.js','src/assets/taiga-optic.js','src/assets/grom-effects.js','src/assets/grom.js','src/assets/sled.js','src/assets/krot.js','src/assets/krot-effects.js','src/assets/weapon-texture-patterns.js','src/assets/sekach-finish.js','src/assets/sekach.js','src/assets/weapon-visual.js','src/assets/muzzle-volume.js','src/assets/arsenal.js','src/assets/shop-visual.js','src/assets/shopkeeper-visual.js','src/assets/guard-mesh.js','src/assets/guard-visual.js','src/assets/navigator-visual.js','src/assets/understory.js','src/assets/conifer-shoot.js','src/assets/forest-soil.js','src/assets/woodland.js','src/assets/terrain-detail.js','src/game/weather-fx.js','src/game/weather.js','src/game/post-processing.js','src/game/volumetric.js','src/game/environment.js','src/game/hunt-contracts.js','src/game/tree-spatial-index.js','src/game/runtime-cache.js','src/game/runtime.js','tests/weather-visual-browser.mjs','tests/volumetric-visual-browser.mjs','tests/vegetation-visual-browser.mjs','tests/materials-visual-browser.mjs','tests/post-processing-visual-browser.mjs','tests/model-animation-visual-browser.mjs','tests/ultra-graphics-browser.mjs','tests/gpu-performance-browser.mjs','tests/cold-start-browser.mjs','tests/light-variants-browser.mjs',
  'src/ai/config.js','src/ai/boar-brain.js','src/ai/shop-guards.js','src/game/shop-defense.js',
  'src/weapons/config.js','src/weapons/geometry.js','src/weapons/combat-rules.js',
  'src/audio/audio-system.js','src/audio/field-sounds.js','src/audio/sekach-sounds.js','src/audio/forest-music.js','src/audio/shop-voice.js',
  'src/ui/dom-cache.js','src/ui/game-locale.js','src/ui/hud-model.js','src/ui/menu-icons.js','src/ui/workshop.js','src/ui/shop-art.js','src/ui/shop-catalog.js','src/ui/menu-locale.js','src/ui/menu-controller.js',
  'src/styles/menu.css','src/styles/shop.css','src/assets/forest.svg','src/assets/forest-mark.svg','tests/menu-browser.mjs','tests/menu-contracts.mjs','tests/localization-browser.mjs','tests/performance-browser.mjs',
  'src/game/coast.js','tests/coast-contracts.mjs','tests/coast-browser.cjs','tests/field-browser.mjs','tests/hunt-regressions.cjs','tests/hip-fire.cjs','tests/sword.cjs',
  'tests/weather-contracts.mjs','tests/contracts.mjs','tests/scenarios.mjs','tests/fixtures/forest-replay.json',
  'docs/ARCHITECTURE.md','docs/CODE_MAP.md','scripts/code-map.mjs','CHANGELOG.md'
];
for(const file of required)if(!existsSync(file))fail('missing '+file);

const impactAtlas='src/assets/surface-impact-atlas.png';
const localImpactAtlas='src/assets/surface-impact-atlas-local.js';
if(existsSync(impactAtlas)&&existsSync(localImpactAtlas)){
  const localSource=readFileSync(localImpactAtlas,'utf8');
  const image=localSource.match(/'data:image\/png;base64,([A-Za-z0-9+/=]+)'/);
  if(!image||!readFileSync(impactAtlas).equals(Buffer.from(image[1],'base64'))){
    fail('surface impact atlas differs from its file:// copy; run node scripts/update-surface-impact-atlas.mjs');
  }
}

const html=readFileSync('index.html','utf8');
const ordered=[
  'src/vendor/three-r128.js','src/core/storage.js','src/core/seeded-rng.js',
  'src/game/config.js','src/game/player-rules.js','src/game/progression.js','src/game/workshop.js','src/game/stashes.js','src/game/mastery.js','src/game/hunt-field.js','src/game/performance.js','src/assets/forest-boulder.js','src/assets/forest-boar.js','src/assets/surface-materials.js','src/assets/boar-mesh.js','src/assets/boar-visual.js','src/assets/boar-hit-effects.js','src/assets/surface-impacts.js','src/assets/view-sleeve.js','src/assets/eger.js','src/assets/bizon.js','src/assets/sobol.js','src/assets/akm.js','src/assets/taiga.js','src/assets/taiga-optic.js','src/assets/grom-effects.js','src/assets/grom.js','src/assets/sled.js','src/assets/krot.js','src/assets/krot-effects.js','src/assets/weapon-texture-patterns.js','src/assets/sekach-finish.js','src/assets/sekach.js','src/assets/weapon-visual.js','src/assets/muzzle-volume.js','src/assets/arsenal.js','src/assets/shop-visual.js','src/assets/shopkeeper-visual.js','src/assets/guard-mesh.js','src/assets/guard-visual.js','src/assets/navigator-visual.js','src/assets/understory.js','src/assets/conifer-shoot.js','src/assets/forest-soil.js','src/assets/woodland.js','src/assets/terrain-detail.js','src/game/weather-fx.js','src/game/weather.js','src/game/post-processing.js','src/game/volumetric.js',
  'src/assets/field-timber.js','src/assets/shore-boat.js','src/assets/field-art.js','src/game/field-sites.js',
  'src/assets/stash-kit.js','src/assets/stash-visual.js','src/game/stash-field.js','src/game/coast.js','src/game/environment.js',
  'src/ai/config.js','src/ai/boar-brain.js','src/ai/shop-guards.js','src/game/shop-defense.js',
  'src/weapons/config.js','src/weapons/geometry.js','src/weapons/combat-rules.js',
  'src/audio/audio-system.js','src/audio/field-sounds.js','src/audio/sekach-sounds.js','src/audio/forest-music.js','src/audio/shop-voice.js',
  'src/ui/dom-cache.js','src/ui/game-locale.js','src/ui/hud-model.js','src/ui/menu-icons.js','src/ui/workshop.js','src/ui/shop-art.js','src/ui/shop-catalog.js','src/ui/mastery.js','src/ui/field-guide.js','src/ui/menu-locale.js','src/ui/menu-controller.js',
  'src/game/hunt-contracts.js','src/game/tree-spatial-index.js','src/game/runtime-cache.js','src/game/runtime.js'
];
let last=-1;
for(const file of ordered){
  const at=html.indexOf('src="'+file+'"');
  if(at<0)fail('index does not load '+file);
  if(at<=last)fail('script order is incorrect at '+file);
  last=at;
}

if(!html.includes('href="src/styles/shop.css"'))fail('Shop stylesheet missing');
const runtime=readFileSync('src/game/runtime.js','utf8');
for(const token of [
  'stepBoarState','rollShotDamage','stepReloadFrame','advanceDeployableState','selectDeployableTarget',
  'selectHitCandidate','createFrameMeter','stepAdaptiveWindow','sceneRenderMode','createEnvironmentSystem','environment.renderFrame','advanceXpState','buildPlayerHud',"dataset.forestBoot='ready'"
]){
  if(!runtime.includes(token))fail('runtime integration missing: '+token);
}
for(const legacy of [
  'switch(this.state){',
  'w.reloadLeft-=dt',
  "const candidates=[];",
  "const radius=d.type==='trap'?1.35:1.65"
]){
  if(runtime.includes(legacy))fail('legacy simulation logic returned to runtime: '+legacy);
}

const rng=readFileSync('src/core/seeded-rng.js','utf8');
if(!rng.includes('createSeededRng')||!rng.includes('Math.imul'))fail('deterministic RNG module incomplete');
const ai=readFileSync('src/ai/boar-brain.js','utf8');
if(!ai.includes('stepBoarState')||!ai.includes('canJoinAttack')||!ai.includes('queueMovementDecision'))fail('boar simulation module incomplete');
const combat=readFileSync('src/weapons/combat-rules.js','utf8');
for(const token of ['rollShotDamage','stepReloadFrame','advanceDeployableState','selectDeployableTarget','selectHitCandidate']){
  if(!combat.includes(token))fail('combat simulation module incomplete: '+token);
}
const replay=JSON.parse(readFileSync('tests/fixtures/forest-replay.json','utf8'));
if(replay.version!==1||!replay.boar||!replay.shots||!replay.reload)fail('replay fixture schema incomplete');

if(!process.exitCode)console.log('Forest Hunter deterministic simulation architecture validation passed.');
