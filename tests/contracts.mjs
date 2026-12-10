import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);

const ai=require('../src/ai/boar-brain.js');
const combat=require('../src/weapons/combat-rules.js');
const geometry=require('../src/weapons/geometry.js');
const progression=require('../src/game/progression.js');
const hud=require('../src/ui/hud-model.js');

assert.equal(ai.chooseVariant(1,.1),'normal');
assert.equal(ai.chooseVariant(2,.4),'runner');
assert.equal(ai.chooseVariant(3,.2),'armored');
assert.equal(ai.chooseVariant(5,.1),'rabid');
assert.equal(ai.boarCap(1,{startBoars:2,maxBoars:8},0),2);
assert.equal(ai.boarCap(30,{startBoars:2,maxBoars:8},4),10);
assert.equal(ai.canJoinAttack([{state:ai.BS.ATTACK,dead:false,dying:false,removed:false}],{},1,0),false);
assert.deepEqual(ai.queueMovementDecision(10,2.5,3.2,8),{direction:1,speed:4.16});
assert.deepEqual(ai.queueMovementDecision(3,2.5,3.2,8),{direction:-1,speed:2.8});
assert.equal(ai.chargeSpeed(10,'runner'),24);
assert.equal(ai.chargeSpeed(5,'normal'),16);

const weapon=combat.createWeapon({type:'rifle',mag:30,ammo:90,rof:600,reload:2,dmg:20,spread:.1});
assert.equal(weapon.curAmmo,30);assert.equal(weapon.totalAmmo,90);
assert.equal(combat.weaponFireGate(weapon,{shootOnce:true,now:2000}),'ready');
const slowWeapon=combat.createWeapon({type:'sniper',mag:5,ammo:30,rof:.75,reload:3.2,dmg:280});
slowWeapon.lastShot=2000;
assert.equal(combat.weaponFireGate(slowWeapon,{shootOnce:true,now:3000}),'blocked');
assert.equal(combat.weaponFireGate(slowWeapon,{shootOnce:true,now:3334}),'ready');
assert.equal(combat.weaponFireGate(slowWeapon,{shootOnce:false,now:4000}),'blocked');
// The selector is geometry-agnostic: runtime must use the matching original hit record.
assert.deepEqual(combat.selectHitCandidate({boarDistance:10,range:130}),{type:'boar',distance:10});
assert.deepEqual(combat.selectHitCandidate({obstacleDistance:4,obstacleKind:'tree',boarDistance:10}),{type:'obstacle',distance:4});
assert.deepEqual(combat.selectHitCandidate({propDistance:5,boarDistance:10}),{type:'prop',distance:5});
assert.deepEqual(combat.selectHitCandidate({boarDistance:150,range:130}),{type:'none',distance:130});

weapon.curAmmo=0;assert.equal(combat.weaponFireGate(weapon,{shootOnce:true,now:2000}),'empty');
assert.equal(combat.weaponFireGate(weapon,{shootOnce:true,now:2000,unlimitedAmmo:true}),'ready');
assert.equal(combat.weaponFireGate(weapon,{shootOnce:false,now:2000,unlimitedAmmo:true}),'blocked');
assert.equal(combat.weaponFireGate({...weapon,lastShot:1999},{shootOnce:true,now:2000,unlimitedAmmo:true}),'blocked');
weapon.curAmmo=10;
const shot=combat.computeShotDamage({baseDamage:20,dmgMult:1.5,berserker:true,hp:40,maxHp:100,deadlyShot:true,shotCount:5,critChance:.5,critRoll:.2});
assert.equal(shot.damage,252);assert.equal(shot.deadly,true);assert.equal(shot.critical,true);
assert.ok(Math.abs(combat.shotSpread(.1,true)-.022)<1e-12);
assert.equal(combat.beginReloadState(weapon,.5),true);
weapon.reloadLeft=weapon.reloadDuration/2;assert.equal(combat.reloadProgress(weapon),50);
weapon.curAmmo=10;weapon.totalAmmo=15;weapon.magazine=30;assert.equal(combat.finishReloadState(weapon),15);assert.equal(weapon.curAmmo,25);assert.equal(weapon.totalAmmo,0);
assert.equal(combat.deployableLimit('trap',{maxTraps:3,maxMines:4}),3);
assert.equal(combat.deployableTriggerRadius('mine'),1.65);
assert.equal(combat.blastFalloff(100,5,10),50);
assert.equal(combat.blastFalloff(100,11,10),0);

assert.equal(geometry.rayCircleDistanceXZ({origin:{x:0,y:1,z:0},direction:{x:1,y:0,z:0}},{x:5,z:0},1,20,3),4);
assert.equal(geometry.rayCircleDistanceXZ({origin:{x:0,y:4,z:0},direction:{x:1,y:0,z:0}},{x:5,z:0},1,20,3),null);

const xp=progression.advanceXpState({level:1,xp:0,xpToNext:100,levelStreak:0},700,{canTriggerBoss:true,bossActive:false,bossSpawnPending:false});
assert.equal(xp.gained,3);assert.equal(xp.shouldScheduleBoss,true);assert.equal(xp.upgradeQueueDelta,3);
const threshold={level:3,xp:320,xpToNext:330,levelStreak:2};
const eligible=progression.advanceXpState(threshold,110,{canTriggerBoss:true});
assert.equal(eligible.level,4);assert.equal(eligible.levelStreak,0);assert.equal(eligible.shouldScheduleBoss,true);
for(const guard of ['bossActive','bossSpawnPending']){
  const blocked=progression.advanceXpState(threshold,110,{canTriggerBoss:true,[guard]:true});
  assert.equal(blocked.level,4);assert.equal(blocked.levelStreak,3);assert.equal(blocked.shouldScheduleBoss,false);
}
assert.equal(progression.advanceXpState(threshold,5,{canTriggerBoss:true}).shouldScheduleBoss,false);
assert.equal(progression.advanceXpState(threshold,110,{canTriggerBoss:false}).shouldScheduleBoss,false);
assert.equal(progression.upgradeCardCount(3),3);assert.equal(progression.upgradeCardCount(4),4);assert.equal(progression.upgradeCardCount(7),5);
assert.equal(progression.canOfferUpgrade({id:'radar'},{radar:true}),false);
assert.equal(progression.canOfferUpgrade({id:'radar'},{radar:false}),true);

const playerHud=hud.buildPlayerHud({hp:50,maxHp:100,armor:.18,xp:25,xpToNext:100});
assert.equal(playerHud.hpPct,50);assert.equal(playerHud.xpPct,25);assert.equal(playerHud.armorLabel,'🛡 БРОНЯ −18%');
const deployHud=hud.buildDeployableHud(1,2,{maxTraps:3,maxMines:4});
assert.equal(deployHud.visible,true);assert.equal(deployHud.text,'🪤 1/3   💣 2/4');
assert.equal(hud.countAliveBoars([{dead:false,removed:false},{dead:true,removed:false},{dead:false,removed:true}]),1);

const locale=require('../src/ui/game-locale.js');
assert.equal(hud.buildPlayerHud({hp:50,maxHp:100,armor:.18},'en').hpLabel,'HEALTH 50 / 100');
assert.equal(hud.buildPlayerHud({hp:50,maxHp:100,armor:.18},'en').armorLabel,'🛡 ARMOR −18%');
assert.equal(hud.buildPlayerHud({hp:50,maxHp:100},'unknown').hpLabel,'ЗДОРОВЬЕ 50 / 100');
assert.equal(hud.buildWeaponHud({type:'trap',dmg:320,deployable:true},1,2,{maxTraps:3},{},'en').stats,'Damage: 320 | Placed: 2/3');
assert.equal(locale.render(locale.message('weaponCollected',{weapon:locale.message('weapon.smg')}),'en'),'✅ Collected: Bizon SMG!');
assert.equal(locale.render(locale.message('weaponCollected',{weapon:locale.message('weapon.smg')}),'ru'),'✅ Подобрано: ПП «Бизон»!');
assert.equal(locale.format('unknown',{},'en','fallback'),'fallback');
for(const [id,title] of [['kills','SWEEP'],['headshots','SHARPSHOOTER'],['elite','DANGEROUS PREY'],['combo','UNRELENTING']]){
  const contract={id,progress:2,target:6,rewardScore:385};
  const en=hud.buildContractHud(contract,'en');
  assert.ok(en.includes(title)&&en.includes('2 / 6')&&en.includes('385 points'));
  assert.doesNotMatch(en,/[А-Яа-яЁё]/u);
  assert.ok(hud.buildContractHud({...contract,completed:true},'en').includes('CONTRACT COMPLETE'));
}
for(const type of ['pistol','smg','shotgun','rifle','sniper','crossbow','bazooka','trap','mine']){
  assert.ok(locale.format('weapon.'+type,{},'en'));
  assert.ok(locale.format('ammo.'+type,{},'en'));
  assert.doesNotMatch(locale.format('weapon.'+type,{},'en'),/[А-Яа-яЁё]/u);
}
const perf=require('../src/game/performance.js');
assert.deepEqual(Object.keys(perf.GRAPHICS_PROFILES),['low','medium','high','ultra']);
assert.equal(perf.normalizeGraphicsQuality('__proto__'),'medium');
assert.equal(perf.normalizeGraphicsQuality('ultra'),'ultra');
assert.equal(perf.graphicsProfile('ultra',1),perf.GRAPHICS_PROFILES.high);
assert.equal(perf.graphicsProfile('ultra',2),perf.GRAPHICS_PROFILES.high);
assert.equal(perf.graphicsProfile('ultra',0).foldedGroundCover,true);
assert.equal(perf.graphicsPixelRatio('ultra',0,1,1280,720,4096),1.15);
assert.equal(perf.graphicsPixelRatio('ultra',0,2,1920,1080,4096),1.5);
assert.equal(perf.graphicsPixelRatio('ultra',0,2,1920,1080,1024),1024/1920);
assert.equal(perf.graphicsPixelRatio('high',0,2,1280,720,4096),1.35);
assert.ok(Object.isFrozen(perf.GRAPHICS_PROFILES.ultra.terrain));
const meter=perf.createFrameMeter(4);
let sample=null;for(let i=0;i<20;i++)sample=meter.observe(.2);
assert.ok(sample&&Math.abs(sample.fps-5)<1e-9,'wall-time FPS must include long frames');
assert.ok(Math.abs(sample.meanMs-200)<1e-9);
assert.equal(meter.observe(NaN),null);meter.observe(2);meter.reset();assert.equal(meter.observe(2),null);
let adaptive={level:0,slow:0,fast:0};
adaptive=perf.stepAdaptiveWindow(adaptive,30);assert.equal(adaptive.level,0);
adaptive=perf.stepAdaptiveWindow(adaptive,30);assert.equal(adaptive.level,1);
adaptive=perf.stepAdaptiveWindow(adaptive,5);assert.equal(adaptive.level,2);
for(let i=0;i<2;i++){adaptive=perf.stepAdaptiveWindow(adaptive,60);assert.equal(adaptive.level,2);}
adaptive=perf.stepAdaptiveWindow(adaptive,60);assert.equal(adaptive.level,1);
adaptive=perf.stepAdaptiveWindow(adaptive,45);assert.deepEqual(adaptive,{level:1,slow:0,fast:0});
assert.equal(perf.sceneRenderMode({started:false,preview:false}),'hidden');
assert.equal(perf.sceneRenderMode({started:false,preview:true}),'preview');
assert.equal(perf.sceneRenderMode({started:true,paused:false,over:false}),'live');
assert.equal(perf.sceneRenderMode({started:true,paused:true,over:false}),'static');
assert.equal(perf.sceneRenderMode({started:true,over:true,cinematic:true}),'live');
assert.equal(perf.sceneRenderMode({started:true,over:true,cinematic:false}),'static');
console.log('Forest Hunter gameplay contract tests passed (including RU/EN HUD, messages and performance policy).');
