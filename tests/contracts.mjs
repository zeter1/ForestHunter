import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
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

{
  const actor={state:ai.BS.ATTACK,attackRange:2.55,attackCooldown:.01};
  const context={canAttack:true,distance:2.3};
  for(const [x,z,yaw,expected] of [[0,2,0,true],[2,0,Math.PI/2,true],[1.6,.05,0,false],[1.6,-.75,0,false]]){
    const facing=ai.boarStrikeFacesPlayer(x,z,yaw);
    const strike=ai.stepBoarState(actor,{...context,facing},.02);
    assert.equal(strike.attack,expected);
    assert.equal(strike.state,expected?ai.BS.ATTACK:ai.BS.CHASE);
    if(!expected)assert.equal(strike.action,'miss');
  }
  const alert={foraging:true,canAttack:true,distance:35};
  const idle={state:ai.BS.IDLE,alertRadius:115,idleT:2};
  assert.equal(ai.stepBoarState(idle,{...alert,aware:false},.1).state,ai.BS.IDLE);
  const heard=ai.stepBoarState(idle,{...alert,aware:true},.1);
  assert.equal(heard.state,ai.BS.ALERT);
  assert.equal(ai.stepBoarState(heard,alert,.3).action,'alert');
  assert.equal(ai.stepBoarState(heard,alert,.45).state,ai.BS.CHASE);
}


// RF05.b: execute the actual runtime function with instrumented world dependencies.
// The real browser suite separately verifies real colliders, support and scheduling.
{
 const source=readFileSync(new URL('../src/game/runtime.js',import.meta.url),'utf8');
 const start=source.indexOf('function findSafeSpawn('),end=source.indexOf('function firstObstacleHit(',start);
 assert.ok(start>=0&&end>start);
 const body=source.slice(start,end);
 const cases=[];
 function run({name,center={x:0,z:0},min=10,max=20,attempts=2,draws=[0,0,0,0],blocked=()=>false,shop=false,occupied=false}){
  let calls=0,scratch,sets=[],events=[];
  class Vector3{
   constructor(){assert.equal(scratch,undefined);scratch=this;}
   set(x,y,z){Object.assign(this,{x,y,z});sets.push([x,y,z]);return this;}
  }
  const math=Object.create(Math);math.random=()=>{assert.ok(calls<draws.length,name+' excess RNG');events.push('rng');return draws[calls++];};
  const context={Math:math,THREE:{Vector3},CFG:{worldSize:400},visitSpawnCandidates:ai.visitSpawnCandidates,
   horizontalDistanceSq:(a,b)=>{events.push(a===center?'ring':'occupied-distance');return (a.x-b.x)**2+(a.z-b.z)**2;},
   isBlocked:(p,extra)=>{assert.equal(p,scratch);assert.equal(extra,.8);events.push('blocked');return blocked(sets.length);},
   shops:{some(fn){events.push('shop');return fn(shop?{x:scratch.x,z:scratch.z}:{x:1e6,z:1e6});}},
   boars:{some(fn){events.push('boars');assert.equal(fn({dead:true,get mesh(){throw Error('dead actor read');}}),false);assert.equal(fn({removed:true,get mesh(){throw Error('removed actor read');}}),false);return fn({mesh:{position:{x:scratch.x+(occupied?0:6),z:scratch.z}}});}}
  };
  const result=runInNewContext(body+'\nfindSafeSpawn',context)(center,min,max,attempts);
  assert.ok(result===null||result===scratch);
  const report={name,calls,sets,events,result:result?[result.x,result.y,result.z]:null};cases.push(report);return report;
 }
 const full=(n)=>Array.from({length:96},(_,i)=>{const a=i%32*Math.PI/16,d=[10,15,20][Math.floor(i/32)];return [Math.cos(a)*d,0,Math.sin(a)*d];}).slice(0,n);
 const first=run({name:'first',draws:[.25,.5]});
 assert.equal(first.calls,2);assert.deepEqual(first.sets,[[Math.cos(Math.PI/2)*15,0,15]]);assert.deepEqual(first.result,first.sets[0]);
 assert.deepEqual(first.events,['rng','rng','ring','blocked','shop','boars','occupied-distance']);
 const second=run({name:'second',draws:[0,0,.5,1],blocked:n=>n===1});
 assert.equal(second.calls,4);assert.deepEqual(second.sets,[[10,0,0],[-20,0,Math.sin(Math.PI)*20]]);assert.deepEqual(second.result,second.sets[1]);
 assert.deepEqual(second.events.slice(0,4),['rng','rng','ring','blocked']);
 const fallback=run({name:'fallback-first',blocked:n=>n<=2});
 assert.equal(fallback.calls,4);assert.deepEqual(fallback.sets,[[10,0,0],[10,0,0],[10,0,0]]);assert.deepEqual(fallback.result,[10,0,0]);
 const late=run({name:'fallback-late',blocked:n=>n<98});
 assert.equal(late.calls,4);assert.deepEqual(late.sets,[[10,0,0],[10,0,0],...full(96)]);assert.deepEqual(late.result,late.sets[97]);
 const no=run({name:'no-site',blocked:()=>true});
 assert.equal(no.calls,4);assert.equal(no.result,null);assert.deepEqual(no.sets,late.sets);assert.ok(!no.events.includes('shop'));
 const boundary=run({name:'clamp',center:{x:193,z:0},draws:[0,0,.5,0]});
 assert.equal(boundary.calls,4);assert.deepEqual(boundary.sets,[[194,0,0],[183,0,Math.sin(Math.PI)*10]]);assert.deepEqual(boundary.events.slice(0,3),['rng','rng','ring']);assert.deepEqual(boundary.result,boundary.sets[1]);
 const shop=run({name:'shop',attempts:0,draws:[],shop:true});
 assert.equal(shop.calls,0);assert.equal(shop.result,null);assert.ok(!shop.events.includes('boars'));assert.deepEqual(shop.sets,full(96));
 const occupied=run({name:'occupied',attempts:0,draws:[],occupied:true});
 assert.equal(occupied.calls,0);assert.equal(occupied.result,null);assert.deepEqual(occupied.sets,full(96));
 assert.equal(occupied.events.filter(e=>e==='occupied-distance').length,96);
 console.log('RF05.b traversal contracts PASS '+JSON.stringify(cases.map(c=>({name:c.name,calls:c.calls,candidates:c.sets.length,result:c.result}))));
 if(process.env.FOREST_SPAWN_TRACE)writeFileSync(process.env.FOREST_SPAWN_TRACE,JSON.stringify(cases,null,2));
}


// RF05.c: characterize the actual constructor up to scene/visual dependencies.
// Stubs expose ordering; the actor/support browser suites cover real objects.
{
 require('../src/ai/config.js');
 const {BOAR_VARIANTS,DIFFICULTIES}=globalThis.ForestHunter.ai;
 const configBefore=JSON.stringify({BOAR_VARIANTS,DIFFICULTIES});
 const source=readFileSync(new URL('../src/game/runtime.js',import.meta.url),'utf8');
 const start=source.indexOf('class Boar{'),end=source.indexOf('  syncGroundSupport(){',start);
 assert.ok(start>=0&&end>start);
 const body=source.slice(start,end)+`buildMesh(boss){return build(this,boss);} syncGroundSupport(){support(this);}}\nBoar`;
 const cases=[];
 const keys=['normal','runner','armored','rabid','boss'];
 const select={normal:.8,runner:.4,armored:.2,rabid:.1};
 for(const difficulty of Object.keys(DIFFICULTIES))for(const lm of [1,1.48,4])for(const key of [...keys,'unknown'])for(const implicit of key==='boss'||key==='unknown'?[false]:[false,true]){
  const isBoss=key==='boss',level=5,variantKey=implicit?null:key,diff=DIFFICULTIES[difficulty],variant=isBoss?null:BOAR_VARIANTS[key];
  const draws=[...(implicit?[select[key]]:[]),.12,.34,.56,...(isBoss?[]:[.78]),.91];
  let calls=0;const events=[],proxy={isMesh:true,userData:{}},visual={isMesh:true,userData:{visualOnly:true}},registered=[];
  const math=Object.create(Math);math.random=()=>{events.push('rng');assert.ok(calls<draws.length);return draws[calls++];};
  const pos={x:7,y:0,z:13},mesh={position:{copy(p){assert.equal(p,pos);events.push('copy');}},rotation:{},userData:{},
   traverse(fn){events.push('traverse');fn(proxy);fn(visual);},scale:{set(...args){events.push(['scale',...args]);},setScalar(v){events.push(['scaleScalar',v]);}}};
  const context={Math:math,THREE:{Vector3:class{constructor(){events.push('vector');}}},BS:ai.BS,BOAR_VARIANTS,chooseVariant:ai.chooseVariant,rollBoarStats:ai.rollBoarStats,
   P:{level,radar:true},SETTINGS:{diff},_boarMeshes:registered,scene:{add(m){assert.equal(m,mesh);events.push('scene');}},
   build(b,boss){assert.equal(boss,isBoss);events.push(['build',b.state]);assert.equal(math.random(),.91);return mesh;},
   support(b){events.push(['support',b.state]);},addRadarDot(b){events.push(['radar',b.state]);}};
  const Boar=runInNewContext(body,context),b=new Boar(pos,lm,isBoss,variantKey);
  const v=variant||{hp:1,speed:1,dmg:1,scale:1};
  const stats={variantKey:b.variantKey,idleT:b.idleT,chargeCooldown:b.chargeCooldown,queueHoldDist:b.queueHoldDist,hearRadius:b.hearRadius,maxHp:b.maxHp,hp:b.hp,speed:b.speed,damage:b.damage,attackRange:b.attackRange,alertRadius:b.alertRadius,state:b.state};
  const maxHp=isBoss?Math.round(2400*lm*diff.enemyHp):Math.round(330*lm*v.hp*diff.enemyHp);
  assert.deepEqual(stats,{variantKey:key,idleT:1+.12*2,chargeCooldown:2.8+.34*3,queueHoldDist:3.2+.56*.9,hearRadius:isBoss?115:78,maxHp,hp:maxHp,speed:isBoss?Math.min(6.8*lm*diff.enemySpeed,10.8):Math.min((3.6+.78*1)*lm*v.speed*diff.enemySpeed,10.5),damage:isBoss?Math.round(30*lm*diff.enemyDmg):Math.round(13*lm*v.dmg*diff.enemyDmg),attackRange:isBoss?3.5:2.55*v.scale,alertRadius:isBoss?145:115,state:isBoss?ai.BS.CHASE:ai.BS.IDLE});
  const expected=[...(implicit?['rng']:[]),'rng','rng','vector','rng',...(isBoss?[]:['rng']),['build',ai.BS.IDLE],'rng','copy','traverse','scene',...(isBoss?[['scale',2.1,2.1,2.1]]:variant&&variant.scale!==1?[['scaleScalar',variant.scale]]:[]),['support',stats.state],['radar',stats.state]];
  assert.deepEqual(events,expected);assert.equal(calls,draws.length);assert.equal(b.variant,variant);assert.equal(b.mesh,mesh);assert.equal(mesh.userData.boar,b);assert.equal(mesh.rotation.order,'YXZ');assert.deepEqual(registered,[proxy]);assert.equal(proxy.userData.boar,b);assert.equal(visual.userData.boar,undefined);
  assert.ok(!b.dead&&!b.dying&&!b.removed);assert.equal(b.attackCooldown,0);assert.equal(b.chargeT,0);
  cases.push({key,difficulty,lm,implicit,calls,stats,events});
 }
 assert.equal(JSON.stringify({BOAR_VARIANTS,DIFFICULTIES}),configBefore);
 console.log('RF05.c constructor contracts PASS '+cases.length+' cases');
 if(process.env.FOREST_BOAR_INIT_TRACE)writeFileSync(process.env.FOREST_BOAR_INIT_TRACE,JSON.stringify(cases,null,2));
}


// RF05.d: actual registerKill, instrumented callbacks at the commit boundary.
// Real death, boss scheduling, contract XP and duplicate lethal hits are in lifecycle.
{
 const source=readFileSync(new URL('../src/game/runtime.js',import.meta.url),'utf8');
 const start=source.indexOf('function registerKill('),end=source.indexOf('function makeContract(',start);
 assert.ok(start>=0&&end>start);
 const body=source.slice(start,end)+'\n({registerKill,updateCombo})';
 const {BOAR_VARIANTS,DIFFICULTIES}=globalThis.ForestHunter.ai;
 const cases=[];
 const clone=o=>JSON.parse(JSON.stringify(o));
 function run({key='normal',combo=0,timer=1,difficulty='normal',actual=true,expire=false,contract=false,mutate=false,zero=false}={}){
  const events=[];
  class Boar{}
  const b=actual?new Boar():{};
  Object.assign(b,{variantKey:key,variant:zero?{score:0,xp:0,name:'zero'}:BOAR_VARIANTS[key],isBoss:key==='boss',dead:true,hp:0});
  const P={combo,comboTimer:timer,maxCombo:Math.max(combo,3),kills:2,score:300,cash:80,lootMult:1.5,trophies:{}};
  const SETTINGS={diff:DIFFICULTIES[difficulty]};
  const CFG={comboSeconds:6};
  const initial=clone(P);
  const event=(type,data)=>events.push({type,data:clone(data),state:clone(P)});
  const context={P,CFG,SETTINGS,Boar,killPoints:progression.killPoints,killStreakPoints:progression.killStreakPoints,
   killCash:(boar,mult)=>{event('cash',{same:boar===b,mult});return progression.killCash(boar,mult);},
   awardShopTrophy:(player,boar)=>{assert.equal(player,P);assert.equal(boar,b);event('trophy',{});return progression.awardShopTrophy(player,boar);},
   gameMessage:(key,args={},fallback)=>({key,args,fallback}),
   addFeed:(message,duration)=>event('feed',{message,duration}),
   updateContract:(type,payload)=>{
    event('contract:'+type,type==='kill'?{same:payload===b}:payload);
    if(type==='kill'&&contract){P.score+=200;P.cash+=100;P.xp=70;}
    // An intentional test callback verifies that streak reads the live combo
    // and difficulty AFTER both contract callbacks, not a precomputed plan.
    if(type==='combo'&&mutate){P.combo=10;SETTINGS.diff=DIFFICULTIES.hard;}
   }};
  const {registerKill,updateCombo}=runInNewContext(body,context);
  if(expire)updateCombo(timer);
  const effectiveCombo=expire||timer<=0?1:combo+1;
  const points=Math.round((b.isBoss?800:b.variant?b.variant.score:100)*(1+Math.min(9,effectiveCombo-1)*.12)*DIFFICULTIES[difficulty].scoreMult);
  const cash=Math.round((b.isBoss?800:b.variant?.score||100)*.75);
  assert.equal(registerKill(b),points);
  const finalCombo=mutate?10:effectiveCombo;
  const hasStreak=finalCombo>0&&finalCombo%5===0;
  const streak=hasStreak?Math.round(125*(finalCombo/5)*(mutate?DIFFICULTIES.hard:DIFFICULTIES[difficulty]).scoreMult):0;
  assert.equal(P.combo,finalCombo);assert.equal(P.comboTimer,6);assert.equal(P.maxCombo,Math.max(initial.maxCombo,effectiveCombo));
  assert.equal(P.kills,initial.kills+1);assert.equal(P.score,initial.score+points+(contract?200:0)+streak);
  assert.equal(P.cash,initial.cash+cash+(contract?100:0)+(hasStreak?50:0));
  const trophy=actual&&Object.hasOwn(progression.SHOP_TROPHIES,key);
  assert.equal(P.trophies[key]||0,trophy?1:0);assert.equal(Boolean(b.shopTrophyAwarded),trophy);
  if(trophy){assert.equal(progression.awardShopTrophy(P,b),false);assert.equal(P.trophies[key],1);}
  const afterFeed=hasStreak?'streakReward':key&&key!=='normal'&&key!=='boss'?'eliteDefeated':finalCombo>=3?'streakFeed':null;
  assert.deepEqual(events.map(e=>e.type),['cash',...(actual?['trophy']:[]),'feed','contract:kill','contract:combo',...(afterFeed?['feed']:[])]);
  const firstFeed=events.find(e=>e.type==='feed');
  assert.equal(firstFeed.data.message.key,'cashEarned');assert.equal(firstFeed.data.message.args.cash,cash);
  assert.equal(firstFeed.state.score,initial.score+points);assert.equal(firstFeed.state.cash,initial.cash+cash);
  const comboEvent=events.find(e=>e.type==='contract:combo');assert.equal(comboEvent.data,effectiveCombo);
  assert.equal(comboEvent.state.score,initial.score+points+(contract?200:0));
  if(afterFeed)assert.equal(events.at(-1).data.message.key,afterFeed);
  cases.push({key,combo,timer,difficulty,actual,expire,contract,mutate,zero,points,state:clone(P),events});
 }
 for(const difficulty of Object.keys(DIFFICULTIES))for(const key of ['normal','runner','armored','rabid','boss'])for(const combo of [0,2,4,9,10,14])run({key,combo,difficulty,contract:combo===4});
 run({combo:8,timer:1,expire:true});run({combo:8,timer:0});run({combo:2,actual:false,key:'runner'});
 run({combo:1,key:'boss',contract:true,mutate:true});run({combo:4,key:'normal',contract:true,mutate:true});
 run({key:'normal',combo:4,zero:true});run({key:'normal',actual:false,combo:0});
 console.log('RF05.d reward contracts PASS '+cases.length+' cases');
 if(process.env.FOREST_REWARD_TRACE)writeFileSync(process.env.FOREST_REWARD_TRACE,JSON.stringify(cases,null,2));
}

// RF04: frame scheduling is independent of raycasts, damage and scene effects.
{
 const target={dead:false},prop={exploded:false};
 const live={result:{first:{type:'boar'},liveHit:{boar:target}},corpse:null};
 const barrel={result:{first:{type:'prop'},propHit:{prop}},corpse:null};
 assert.ok(!combat.isStalePelletContact(live)&&!combat.isStalePelletContact(barrel));
 for(const state of ['dead','dying','removed']){
  target[state]=true;
  assert.ok(combat.isStalePelletContact(live));
  assert.ok(!combat.isStalePelletContact({...live,corpse:{distance:1}}));
  target[state]=false;
 }
 prop.exploded=true;assert.ok(combat.isStalePelletContact(barrel));
 assert.ok(!combat.isStalePelletContact({result:{first:{type:'none'}},corpse:null}));
 const queue=[{id:'a',time:1},{id:'b',time:1},{id:'c',time:3},{id:'d',time:4}];
 const seen=[],counts=new Map();let stopped=false;
 combat.processPelletContacts(queue,{
  sweep:(...args)=>{
   assert.equal(args.length,1);const [p]=args;
   const n=(counts.get(p.id)||0)+1;counts.set(p.id,n);
   return {p,time:p.id==='b'&&n>1?3:p.time,stale:p.id==='b'&&n<3};
  },
  isStale:e=>e.stale,
  apply:e=>{seen.push(e.p.id);queue.splice(queue.indexOf(e.p),1);if(e.p.id==='b')stopped=true;},
  shouldStop:()=>stopped
 });
 assert.deepEqual(seen,['a','b']);
 assert.deepEqual([...counts],[['a',1],['b',3],['c',1],['d',1]]);
 assert.deepEqual(queue.map(p=>p.id),['c','d']);
 const noCalls=()=>{throw Error('Empty frame must not invoke callbacks');};
 combat.processPelletContacts([],{sweep:noCalls,isStale:noCalls,apply:noCalls,shouldStop:noCalls});
 const expected=new Error('contact failure');
 assert.throws(()=>combat.processPelletContacts([{time:0}],{sweep:p=>({p,time:p.time}),isStale:()=>false,apply:()=>{throw expected;},shouldStop:noCalls}),e=>e===expected);
 console.log('RF04 pellet contact order contracts PASS');
}

// RF04.c: cue boundaries are strict on the prior progress and inclusive on arrival.
for(const [type,thresholds] of [
 ['pistol',[[21,'sobolRelease'],[76,'sobolSeat'],[89,'sobolClose']]],
 ['bazooka',[[18,'gromOpen'],[79,'gromSeat']]],
 ['smg',[[19,'smgRelease'],[78,'smgSeat'],[89,'smgClose']]],
 ['rifle',[[21,'rifleRelease'],[76,'rifleSeat'],[88,'rifleClose']]],
 ['sniper',[[21,'rifleRelease'],[76,'rifleSeat'],[88,'rifleClose']]],
 ['shotgun',[[24,'egerRelease'],[79,'egerSeat']]]
]){
 assert.deepEqual(combat.reloadCueNames(type,0,100,true),thresholds.map(([,name])=>name));
 assert.deepEqual(combat.reloadCueNames(type,0,100,false),thresholds.filter(([,name])=>!name.endsWith('Close')).map(([,name])=>name));
 for(const [at,name] of thresholds){
  assert.deepEqual(combat.reloadCueNames(type,at-.01,at,true),[name]);
  assert.deepEqual(combat.reloadCueNames(type,at,at,true),[]);
  assert.deepEqual(combat.reloadCueNames(type,at-.02,at-.01,true),[]);
 }
 assert.deepEqual(combat.reloadCueNames(type,100,0,true),[]);
}
assert.deepEqual(combat.reloadCueNames('crossbow',0,100,true),[]);
console.log('RF04 reload cue threshold contracts PASS');

const weapon=combat.createWeapon({type:'rifle',mag:30,ammo:90,rof:600,reload:2,dmg:20,spread:.1});
assert.equal(weapon.curAmmo,30);assert.equal(weapon.totalAmmo,90);
assert.equal(combat.weaponFireGate(weapon,{aiming:true,shootOnce:true,now:2000}),'ready');
const slowWeapon=combat.createWeapon({type:'sniper',mag:5,ammo:30,rof:.75,reload:3.2,dmg:280});
slowWeapon.lastShot=2000;
assert.equal(combat.weaponFireGate(slowWeapon,{aiming:true,shootOnce:true,now:3000}),'blocked');
assert.equal(combat.weaponFireGate(slowWeapon,{aiming:true,shootOnce:true,now:3334}),'ready');
assert.equal(combat.weaponFireGate(slowWeapon,{aiming:true,shootOnce:false,now:4000}),'blocked');
// The selector is geometry-agnostic: runtime must use the matching original hit record.
assert.deepEqual(combat.selectHitCandidate({boarDistance:10,range:130}),{type:'boar',distance:10});
assert.deepEqual(combat.selectHitCandidate({obstacleDistance:4,obstacleKind:'tree',boarDistance:10}),{type:'obstacle',distance:4});
assert.deepEqual(combat.selectHitCandidate({propDistance:5,boarDistance:10}),{type:'prop',distance:5});
assert.deepEqual(combat.selectHitCandidate({boarDistance:150,range:130}),{type:'none',distance:130});

weapon.curAmmo=0;assert.equal(combat.weaponFireGate(weapon,{aiming:true,shootOnce:true,now:2000}),'empty');
assert.equal(combat.weaponFireGate(weapon,{aiming:true,shootOnce:true,now:2000,unlimitedAmmo:true}),'ready');
assert.equal(combat.weaponFireGate(weapon,{aiming:true,shootOnce:false,now:2000,unlimitedAmmo:true}),'blocked');
assert.equal(combat.weaponFireGate({...weapon,lastShot:1999},{aiming:true,shootOnce:true,now:2000,unlimitedAmmo:true}),'blocked');
weapon.curAmmo=10;
const shot=combat.computeShotDamage({baseDamage:20,dmgMult:1.5,berserker:true,hp:40,maxHp:100,deadlyShot:true,shotCount:5,critChance:.5,critRoll:.2});
assert.equal(shot.damage,252);assert.equal(shot.deadly,true);assert.equal(shot.critical,true);
assert.ok(Math.abs(combat.shotSpread(.1,true)-.022)<1e-12);
assert.equal(combat.beginReloadState(weapon,.5),true);
weapon.reloadLeft=weapon.reloadDuration/2;assert.equal(combat.reloadProgress(weapon),50);
weapon.curAmmo=10;weapon.totalAmmo=15;weapon.magazine=30;assert.equal(combat.finishReloadState(weapon),15);assert.equal(weapon.curAmmo,25);assert.equal(weapon.totalAmmo,0);
assert.equal(combat.deployableLimit('trap',{maxMines:4}),Infinity);
assert.equal(combat.deployableTriggerRadius('mine'),1.65);
{
 const everlasting={type:'trap',age:1,paid:false,armTime:.4};
 assert.equal(combat.advanceDeployableState(everlasting,120,105,true).armed,true);
 assert.equal(combat.advanceDeployableState(everlasting,120,105,false).expired,true);
 assert.equal(combat.advanceDeployableState({...everlasting,paid:true},120,105,true).expired,true);
 for(const unlimited of [true,false]){
   const m={type:'mine',age:0,armTime:1.05,paid:false};
   assert.equal(combat.advanceDeployableState(m,.4,105,unlimited).armed,false);
   const live=combat.advanceDeployableState(m,3600,105,unlimited);
   assert.ok(live.armed&&!live.expired);
   assert.equal(combat.advanceDeployableState({...m,age:live.age,triggered:true},.1,105,!unlimited).armed,false);
 }
 const f={index:1,x:.7,z:0,px:-.7,pz:0,lift:0,prevLift:0};
 assert.equal(combat.sledContact([f],0,0,1).index,1);
 assert.equal(combat.sledContact([f],0,.62,1),null);
 assert.equal(combat.sledContact([{...f,lift:.2,prevLift:.2}],0,0,1),null);
 const w={curAmmo:0,totalAmmo:0};
 combat.returnSled(w,false);assert.equal(w.curAmmo,0);
 combat.returnSled(w,true);assert.equal(w.curAmmo,1);
 combat.returnSled(w,true);assert.equal(w.totalAmmo,1);
 w.curAmmo=0;w.reloading=true;combat.returnSled(w,true);
 assert.equal(w.totalAmmo,2);assert.equal(w.curAmmo,0);
}
assert.equal(combat.blastFalloff(100,5,10),50);
assert.equal(combat.blastFalloff(100,11,10),0);

assert.equal(geometry.rayCircleDistanceXZ({origin:{x:0,y:1,z:0},direction:{x:1,y:0,z:0}},{x:5,z:0},1,20,3),4);
assert.equal(geometry.rayCircleDistanceXZ({origin:{x:0,y:4,z:0},direction:{x:1,y:0,z:0}},{x:5,z:0},1,20,3),null);
for(const baseY of [-1.25,7.18]){
  const cast=y=>geometry.rayCircleDistanceXZ({origin:{x:0,y:baseY+y,z:0},direction:{x:1,y:0,z:0}},{x:5,z:0,baseY},1,20,baseY+8);
  assert.equal(cast(.45),4);assert.equal(cast(1.72),4);
  assert.equal(cast(-.1),null);assert.equal(cast(8.1),null);
}


 // RF06.b: actual runtime geometry before extraction; explicit numeric owners afterwards.
 {
  const source=readFileSync(new URL('../src/game/runtime.js',import.meta.url),'utf8').replaceAll(String.fromCharCode(13,10),String.fromCharCode(10));
  const between=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i,a);return source.slice(i,j);};
  const solids=source.includes('function solidCircleStop(')?
    between('function solidCircleStop(','const _shopRayHit=')+between('function insideWall(','// Shared horizontal movement contract.'):'';
  const actor=between('const BOAR_CONTACT_NORMALS=','function playerActorSweepFraction(');
  const api=runInNewContext(solids+actor+';({solidCircleStop,insideWall,shopWallStop,boarContactGap,boarContactFraction})',{...geometry,CFG:{playerHeight:1.72}});
  const box={min:{x:-1,z:-1},max:{x:1,z:1}};
  const circle=(x,z,dx,dz,r=1,stop=1)=>api.solidCircleStop(x,z,dx,dz,dx*dx+dz*dz,1e-4/(Math.hypot(dx,dz)||1),0,0,r,stop);
  const wall=(x,z,dx,dz,pad=0,stop=1)=>api.shopWallStop(x,z,dx,dz,box,pad,1e-4/(Math.hypot(dx,dz)||1),stop);
  assert.ok(Math.abs(circle(-3,0,6,0)-(2/6-1e-4/6))<1e-14);
  assert.equal(circle(-3,1,6,0),1);
  assert.equal(circle(-.5,0,1,0),0);
  assert.equal(circle(-.5,0,-1,0),1);
  assert.equal(circle(-3,0,6,0,1,.1),.1);
  assert.equal(api.insideWall(-1,0,box,0),false);
  assert.equal(api.insideWall(-1,0,box,.25),true);
  assert.ok(Math.abs(wall(-3,0,6,0,.25)-(1.75/6-1e-4/6))<1e-14);
  assert.equal(wall(-3,1,6,0),1);
  assert.equal(wall(-.9,0,1,0),0);
  assert.equal(wall(-.9,0,-1,0),1);
  assert.equal(wall(0,0,1,0),1);
  assert.equal(wall(-3,0,6,0,0,.1),.1);
  let seed=34129783;
  const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const signed=n=>(rng()*2-1)*n,trace=[];
  for(const [x,z,dx,dz] of [[-3,1,6,0],[-3,1-1e-12,6,0],[-3,1+1e-12,6,0],[-1,0,1,0],[-1,0,-1,0],[-.9,0,-1,0],[0,0,0,0],[-3,0,100,0],[-3,1,6,1e-13],[-3,1,6,-1e-13]])trace.push([circle(x,z,dx,dz),wall(x,z,dx,dz)]);
  for(let i=0;i<2048;i++){
   const x=signed(5),z=signed(5),dx=signed(12),dz=signed(12),pad=rng()*.8,stop=rng();
   trace.push([circle(x,z,dx,dz,.1+rng()*3,stop),wall(x,z,dx,dz,pad,stop),api.insideWall(x,z,box,pad)]);
  }
  for(const [variantKey,scale] of [['normal',1],['runner',.85],['armored',1.25],['rabid',1.1],['boss',2.1],['unknown',1]]){
   const b={variantKey,isBoss:variantKey==='boss',variant:{scale},mesh:{position:{x:2,y:.4,z:-3},rotation:{y:0}}};
   for(let i=0;i<256;i++){
    const p={x:2+signed(5),y:1.72+.4+signed(3),z:-3+signed(5)},dx=signed(7),dz=signed(7),yaw=signed(Math.PI);
    trace.push([api.boarContactGap(b,p,yaw),api.boarContactFraction(b,p,dx,dz,yaw)]);
   }
   for(const flag of ['dead','dying','removed']){b[flag]=true;assert.equal(api.boarContactGap(b,{x:2,y:1.72,z:-3},0),Infinity);assert.equal(api.boarContactFraction(b,{x:2,y:1.72,z:-3},2,0,0),1);b[flag]=false;}
   assert.equal(api.boarContactFraction(b,null,2,0,0),1);
   assert.equal(api.boarContactFraction(b,{x:2,y:1.72,z:-3},0,0,0),1);
   assert.equal(api.boarContactFraction(b,{x:2,y:20,z:-3},2,0,0),1);
  }
  assert.equal(trace.length,3594);
  console.log('RF06.b geometry characterization PASS '+trace.length);
  if(process.env.FOREST_GEOMETRY_TRACE)writeFileSync(process.env.FOREST_GEOMETRY_TRACE,JSON.stringify(trace,(_,v)=>typeof v==='number'&&!Number.isFinite(v)?String(v):v));
 }

{
  const source=readFileSync(new URL('../src/game/runtime.js',import.meta.url),'utf8').replace(/\r\n/g,'\n');
  const between=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i);return source.slice(i,j);};
  const ruleApi=source.includes('playerMoveSpeed(P,CFG,isRun)')?require('../src/game/player-rules.js'):{};
  const speedCode=between("  const isRun=actionActive('run');","  const dir=playerHorizontalBasis(");
  const lockCode=between("  document.addEventListener('pointerlockchange',()=>{","  document.addEventListener('pointerlockerror'");
  const trace={speed:[],lock:[]};
  for(const aiming of [false,true])for(const run of [false,true])for(const adrenaline of [false,true])for(const spdBonus of [0,1.3,5])for(const maxHp of [100,120])for(const ratio of [.29,.3,.31]){
    const P={aiming,spdBonus,adrenaline,hp:maxHp*ratio,maxHp},CFG={walkSpeed:6.5,runSpeed:12};const old=JSON.stringify(P),calls=[];
    const result=runInNewContext(speedCode+';({isRun,spd})',{P,CFG,actionActive:n=>{calls.push(n);return run;},...ruleApi});
    const expected=(aiming?(CFG.walkSpeed+spdBonus)*.33:(run?CFG.runSpeed+spdBonus:CFG.walkSpeed+spdBonus))*(adrenaline&&P.hp<P.maxHp*.3?1.5:1);
    assert.equal(result.spd,expected);assert.equal(result.isRun,run);assert.deepEqual(calls,['run']);assert.equal(JSON.stringify(P),old);
    trace.speed.push({P,run,spd:result.spd,calls});
  }
  for(let mask=0;mask<256;mask++){
    const [locked,shopOpen,lockPending,gameStarted,gamePaused,gameOver,upgradeOpen,unlockedResume]=Array.from({length:8},(_,i)=>!!(mask&(1<<i)));
    const calls=[],renderer={domElement:{}},ctx={renderer,shopOpen,lockPending,gameStarted,gamePaused,gameOver,unlockedResume,nativeUnlockAt:0,...ruleApi};let handler;
    ctx.document={pointerLockElement:locked?renderer.domElement:null,addEventListener:(n,fn)=>{assert.equal(n,'pointerlockchange');handler=fn;},exitPointerLock:()=>calls.push('exit')};
    ctx.updateCursorState=()=>calls.push('cursor');ctx.resumeAfterLock=()=>calls.push('resume');ctx.isUpgradeOpen=()=>{calls.push('upgrade');return upgradeOpen;};ctx.performance={now:()=>{calls.push('time');return 87;}};ctx.setPaused=(a,b)=>{assert.equal(a,true);assert.equal(b,false);calls.push('pause');};
    runInNewContext(lockCode,ctx);assert.equal(typeof handler,'function');handler();
    const expected=['cursor'];if(locked){if(shopOpen)expected.push('exit');else if(lockPending)expected.push('resume');else if(gamePaused||gameOver)expected.push('exit');else {expected.push('upgrade');if(upgradeOpen)expected.push('exit');else if(unlockedResume)expected.push('resume');}}else if(!lockPending&&gameStarted&&!gameOver&&!gamePaused){expected.push('upgrade');if(!upgradeOpen&&!unlockedResume)expected.push('time','pause');}
    assert.deepEqual(calls,expected);assert.equal(ctx.nativeUnlockAt,expected.includes('pause')?87:0);trace.lock.push({mask,calls,nativeUnlockAt:ctx.nativeUnlockAt});
  }
  if(process.env.FOREST_INPUT_TRACE)writeFileSync(process.env.FOREST_INPUT_TRACE,JSON.stringify(trace));
  console.log('RF06 player rules characterization PASS',trace.speed.length,trace.lock.length);
}

const xp=progression.advanceXpState({level:1,xp:0,xpToNext:100},700);
assert.equal(xp.gained,3);assert.equal(xp.bossesEarned,0);assert.equal(xp.upgradeQueueDelta,3);
{
  const variants=globalThis.ForestHunter.ai.BOAR_VARIANTS;
  const rewards=['normal','runner','armored','rabid'].map(key=>progression.killXpReward({variant:variants[key]}));
  assert.deepEqual(rewards,[80,95,125,145].map(xp=>Math.round(xp*.35)));
  assert.equal(progression.killXpReward({isBoss:true}),500);
  let state={level:1,xp:0,xpToNext:100};
  const bosses=[];
  for(let level=2;level<=31;level++){
    state=progression.advanceXpState(state,state.xpToNext-1);
    assert.equal(state.bossesEarned,0);
    state=progression.advanceXpState(state,1);
    assert.equal(state.level,level);
    for(let i=0;i<state.bossesEarned;i++)bosses.push(level);
  }
  assert.deepEqual(bosses,[10,20,30]);
  const jump=progression.advanceXpState({level:9,xp:980,xpToNext:990},15960);
  assert.deepEqual([jump.level,jump.xp,jump.upgradeQueueDelta,jump.bossesEarned],[20,0,11,2]);
}
{
  const rules=require('../src/game/mastery.js'),hunt=rules.create();
  const hunter={curWeapon:0,weapons:[{type:'smg'}],hp:100,maxHp:100};
  assert.deepEqual(rules.levelOptions(hunt,hunter,{}),['burst','wrap','lure']);
  assert.ok(rules.learn(hunt,'lure',2));
  assert.ok(!rules.levelOptions(hunt,hunter,{}).includes('lure'));
  assert.ok(!rules.active('herd',hunter,{}));
}

const playerHud=hud.buildPlayerHud({hp:50,maxHp:100,armor:.18,xp:25,xpToNext:100});
assert.equal(playerHud.hpPct,50);assert.equal(playerHud.xpPct,25);assert.equal(playerHud.armorLabel,'🛡 БРОНЯ −18%');
assert.equal(combat.deployableLimit('mine',{maxMines:4}),Infinity);
const deployHud=hud.buildDeployableHud(18,2,{maxMines:4});
assert.equal(deployHud.visible,true);assert.equal(deployHud.text,'🪤 18   💣 2');
assert.equal(hud.buildDeployableHud(0,100,{}).text,'🪤 0   💣 100');
assert.equal(hud.buildWeaponHud({type:'mine',dmg:680,deployable:true},1,100,{},{}).stats,'Установлено 100');
assert.equal(hud.buildWeaponHud({type:'mine',dmg:680,deployable:true},1,100,{},{},'en').stats,'Placed 100');
assert.equal(hud.countAliveBoars([{dead:false,removed:false},{dead:true,removed:false},{dead:false,removed:true}]),1);
// R88: shop guide state contract. Compare visibility/reset/timer with R87 semantics.
{
  const a={visiting:true},b={visiting:true},other={visiting:true};
  let oldSite=null,oldRemaining=0,oldReads=0,newReads=0;
  const guide=hud.createShopGuideState(6);
  const oldEnter=site=>{oldSite=site;oldRemaining=6;};
  const oldAdvance=(site,elapsed)=>{if(oldSite===site)oldRemaining=Math.max(0,oldRemaining-elapsed);};
  function enter(site){oldEnter(site);guide.enter(site);}
  function advance(site,elapsed){oldAdvance(site,elapsed);guide.advance(site,elapsed);}
  function check(shops,started,paused,over,inside){
    oldReads=0;newReads=0;
    if(oldSite&&(!shops.includes(oldSite)||!oldSite.visiting||over)){oldSite=null;oldRemaining=0;}
    const expected=!!(started&&!paused&&!over&&oldSite&&oldRemaining>1e-9&&(()=>{oldReads++;return inside;})()===oldSite);
    const actual=guide.isVisible(shops,started,paused,over,()=>{newReads++;return inside;});
    assert.equal(actual,expected);
    assert.equal(guide.remaining,oldRemaining);
    assert.equal(newReads,oldReads);
  }
  check([a,b],false,false,false,a);
  enter(a);
  for(const started of [false,true])for(const paused of [false,true])for(const inside of [a,b,null]){
    check([a,b],started,paused,false,inside);
  }
  advance(other,1);check([a,b],true,false,false,a);
  advance(a,5.99);check([a,b],true,false,false,a);
  check([a,b],true,true,false,a);
  check([a,b],true,false,false,a);
  advance(a,.01);check([a,b],true,false,false,a);
  advance(a,2);check([a,b],true,false,false,a);
  enter(a);a.visiting=false;check([a,b],true,false,false,a);
  a.visiting=true;enter(a);check([b],true,false,false,a);
  enter(b);check([a,b],true,false,true,b);
  enter(b);advance(b,6-5e-10);check([a,b],true,false,false,b);
  enter(a);enter(b);advance(a,3);check([a,b],true,false,false,b);
  assert.equal(guide.remaining,6);
}

// RF03.c3: navigator model uses entrance offset, selected ID, first-wins ties and camp override.
const navPos={x:0,z:0},navShops=[{id:1,x:0,z:-14.4},{id:2,x:0,z:5.6},{id:3,x:100,z:0}];
const navSnapshot=JSON.stringify([navPos,navShops]);
assert.equal(hud.selectNavigatorShop(navShops,0,navPos),navShops[0]);
assert.equal(hud.selectNavigatorShop(navShops,999,navPos),navShops[0]);
assert.equal(hud.selectNavigatorShop(navShops,3,navPos),navShops[2]);
assert.equal(hud.selectNavigatorShop(navShops.slice(1),1,navPos),navShops[1]);
assert.equal(hud.selectNavigatorShop([],0,navPos),null);
for(const [yaw,bearing,heading,statusKey] of [[0,0,'000','navAhead'],[Math.PI/2,90,'270','navRight'],[-Math.PI/2,-90,'090','navLeft'],[Math.PI,-180,'180','navBack']]){
 const m=hud.buildNavigatorModel(navPos,yaw,navShops[0],null,-1);
 assert.equal(m.target,1);assert.equal(m.distance,10);assert.equal(m.bearing,bearing);assert.equal(m.headingText,heading);assert.equal(m.statusKey,statusKey);
}
for(const [degrees,status] of [[14,'navAhead'],[16,'navRight'],[150,'navRight'],[151,'navBack'],[-16,'navLeft']]){
 assert.equal(hud.buildNavigatorModel(navPos,degrees*Math.PI/180,navShops[0],null,-1).statusKey,status);
}
assert.equal(hud.buildNavigatorModel(navPos,Math.PI/180*.2,navShops[0],null,-1).headingText,'000');
assert.equal(hud.buildNavigatorModel(navPos,0,{id:1,x:0,z:-8.4},null,-1).statusKey,'navArrived');
const campNav=hud.buildNavigatorModel(navPos,0,null,{x:3,z:0},1);
assert.equal(campNav.target,'camp-2');assert.equal(campNav.distance,3);assert.equal(campNav.statusKey,'navCampArrived');
assert.equal(JSON.stringify([navPos,navShops]),navSnapshot);
console.log('RF03 navigator model contracts PASS');

const locale=require('../src/ui/game-locale.js');
assert.equal(hud.buildPlayerHud({hp:50,maxHp:100,armor:.18},'en').hpLabel,'HEALTH 50 / 100');
assert.equal(hud.buildPlayerHud({hp:50,maxHp:100,armor:.18},'en').armorLabel,'🛡 ARMOR −18%');
assert.equal(hud.buildPlayerHud({hp:50,maxHp:100},'unknown').hpLabel,'ЗДОРОВЬЕ 50 / 100');
for(const [action,pellets,damage,expected,canRepel] of [
  [null,8,28,'28 × 8',true],['buck',10,28,'Buckshot · Damage 28 × 10',true],
  ['slug',8,210,'Bear slug · Damage 210',false],['flame',8,140,'Dragon breath · Damage 140',false]
]){
  const w={type:'shotgun',action,pellets,dmg:28};
  const view=hud.buildWeaponHud(w,1,0,{},{},'en');
  assert.equal(view.damage,damage);
  assert.ok(view.stats.endsWith(expected),view.stats);
  assert.equal(require('../src/game/mastery.js').active('stop',{weapons:[w]},{}),canRepel);
}
assert.equal(hud.buildWeaponHud({type:'trap',dmg:320,deployable:true},1,17,{maxMines:4},{},'en',5).stats,'Placed 17 · Occupied 5');
assert.equal(locale.render(locale.message('weaponCollected',{weapon:locale.message('weapon.smg')}),'en'),'✅ Collected: Bizon SMG!');
assert.equal(locale.render(locale.message('weaponCollected',{weapon:locale.message('weapon.smg')}),'ru'),'✅ Подобрано: ПП «Бизон»!');
assert.equal(locale.format('unknown',{},'en','fallback'),'fallback');
for(const [id,title] of [['kills','SWEEP'],['headshots','SHARPSHOOTER'],['elite','DANGEROUS PREY'],['combo','UNRELENTING']]){
  const contract={id,progress:2,target:6,rewardScore:385,rewardCash:193};
  const en=hud.buildContractHud(contract,'en');
  assert.ok(en.includes(title)&&en.includes('2 / 6')&&en.includes('385 points'));
  assert.ok(en.includes('$193'));
  assert.equal((en.match(/class="done"/g)||[]).length,2);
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
// RF07 renderer budget: call order and reuse of the existing shadow target.
{
  const calls=[],viewSize={x:0,y:0};
  let ratio=1,w=800,h=600;
  const renderer={
    getPixelRatio(){calls.push('getPixelRatio');return ratio;},
    setPixelRatio(n){calls.push(['setPixelRatio',n]);ratio=n;},
    getSize(out){assert.equal(out,viewSize);calls.push('getSize');out.x=w;out.y=h;},
    setSize(x,y,css){calls.push(['setSize',x,y,css]);w=x;h=y;},
    shadowMap:{needsUpdate:false}
  };
  perf.applyRendererViewport(renderer,viewSize,'ultra',0,2,1920,1080,1024);
  assert.deepEqual(calls,['getPixelRatio',['setPixelRatio',1024/1920],'getSize',['setSize',1920,1080,false]]);
  calls.length=0;
  perf.applyRendererViewport(renderer,viewSize,'ultra',0,2,1920,1080,1024);
  assert.deepEqual(calls,['getPixelRatio','getSize']);
  calls.length=0;
  const target={setSize:(x,y)=>calls.push(['target',x,y])};
  const sun={castShadow:false,shadow:{map:target,mapSize:{x:1024,set(x,y){calls.push(['mapSize',x,y]);this.x=x;this.y=y;}}}};
  perf.applySunShadowBudget(renderer,sun,true,2048,4096);
  assert.deepEqual(calls,[['target',2048,2048],['mapSize',2048,2048]]);
  assert.equal(sun.shadow.map,target);assert.equal(sun.castShadow,true);assert.equal(renderer.shadowMap.needsUpdate,true);
  calls.length=0;renderer.shadowMap.needsUpdate=false;
  perf.applySunShadowBudget(renderer,sun,false,2048,4096);
  assert.deepEqual(calls,[['target',1024,1024],['mapSize',1024,1024]]);
  assert.equal(sun.castShadow,false);assert.equal(renderer.shadowMap.needsUpdate,false);
  calls.length=0;
  perf.applySunShadowBudget(renderer,sun,false,2048,4096);
  perf.applySunShadowBudget(renderer,null,true,2048,4096);
  assert.deepEqual(calls,[]);assert.equal(renderer.shadowMap.needsUpdate,false);
  sun.shadow.map=null;
  perf.applySunShadowBudget(renderer,sun,true,2048,512);
  assert.deepEqual(calls,[['mapSize',512,512]]);
  assert.equal(sun.shadow.map,null);assert.equal(renderer.shadowMap.needsUpdate,true);
}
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
// Stock is independent by site, affordability and healing cap enforced.
const stockA=progression.createShopStock(1),stockB=progression.createShopStock(2),stockC=progression.createShopStock(3);
const customer={cash:100,hp:50,maxHp:100,weapons:[{type:'pistol',baseMag:12}]};
assert.equal(progression.stockOffer(customer,stockA,'ammo','pistol',2).available,true);
assert.equal(progression.stockOffer(customer,stockA,'ammo','pistol',3).available,false);
assert.equal(progression.stockOffer(customer,stockA,'ammo','pistol',-1).available,false);
assert.equal(progression.stockOffer(customer,stockA,'weapon','pistol'),null);
assert.equal(progression.stockOffer(customer,stockA,'health','medkit',2).available,false);
assert.equal(progression.stockOffer(customer,stockA,'ammo','pistol').amount,24);
stockA.stock['ammo:pistol']=0;
assert.equal(progression.stockOffer(customer,stockA,'ammo','pistol').available,false);
assert.equal(progression.stockOffer(customer,stockB,'ammo','pistol').available,true);
assert.ok(stockC.stock['health:medkit']>stockA.stock['health:medkit']);
assert.equal(progression.restockShop(stockA,179),false);assert.equal(stockA.stock['ammo:pistol'],0);
assert.equal(progression.restockShop(stockA,180),true);assert.equal(stockA.stock['ammo:pistol'],12);
assert.equal(progression.restockShop(stockA,181),false);
// Economy contracts: catalogue prices, valid quantities, finite balances,
 // independent shelf capacities, actual inventory, trophies and reputation.
const customerE={cash:10000,hp:50,maxHp:100,shopReputation:0,trophies:Object.create(null),weapons:[{type:'pistol',baseMag:12,totalAmmo:120}]};
const shopsE=[1,2,3].map(progression.createShopStock);
const rocketBuyer={...customerE,weapons:[{type:'bazooka',baseMag:1,totalAmmo:10}]};
const rocketPack=progression.stockOffer(rocketBuyer,shopsE[0],'ammo','bazooka');
assert.equal(rocketPack.amount,2);assert.equal(rocketPack.price,600);
assert.equal(progression.stockOffer(rocketBuyer,shopsE[1],'ammo','bazooka').price,540);
assert.equal(progression.shopSaleOffer(rocketBuyer,'ammo','bazooka').price,90);
assert.equal(progression.stockOffer(customerE,shopsE[0],'weapon','smg').price,270);
assert.equal(progression.stockOffer(customerE,shopsE[1],'weapon','smg').price,300);
assert.equal(progression.stockOffer(customerE,shopsE[1],'ammo','pistol').price,31);
assert.equal(progression.stockOffer(customerE,shopsE[2],'health','medkit').price,54);
assert.equal(progression.stockOffer(customerE,shopsE[2],'ammo','trap').price,49);
assert.equal(progression.stockOffer(customerE,shopsE[2],'weapon','mine').price,225);
for(const qty of [0,-1,1.5,NaN,Infinity,'1',Number.MAX_SAFE_INTEGER+1]){
 assert.equal(progression.stockOffer(customerE,shopsE[0],'ammo','pistol',qty).available,false);
 assert.equal(progression.shopSaleOffer(customerE,'ammo','pistol',qty).available,false);
}
assert.equal(progression.shopSaleOffer(customerE,'weapon','pistol'),null);
assert.equal(progression.shopSaleOffer(customerE,'weapon','smg').available,false);
assert.equal(progression.shopSaleOffer(customerE,'ammo','pistol').max,5);
assert.equal(progression.shopSaleOffer(customerE,'ammo','pistol',6).available,false);
assert.equal(progression.shopSaleOffer(customerE,'ammo','pistol',1,{equipmentBlocked:true}).available,false);
customerE.weapons[0].reloading=true;assert.equal(progression.shopSaleOffer(customerE,'ammo','pistol').available,false);customerE.weapons[0].reloading=false;
customerE.weapons.push({type:'smg',baseMag:30,totalAmmo:180,assistanceOnly:true});
assert.equal(progression.shopSaleOffer(customerE,'weapon','smg').available,false);
assert.equal(progression.shopSaleOffer(customerE,'ammo','smg').available,false);
customerE.weapons.push({type:'trap',baseMag:1,totalAmmo:7});
for(const kind of ['weapon','ammo'])assert.equal(progression.shopSaleOffer(customerE,kind,'trap',1,{activeDeployables:true}).available,false);
shopsE[0].stock['ammo:pistol']=10;
assert.equal(progression.returnShopStock(shopsE[0],'ammo','pistol',5),true);
assert.equal(shopsE[0].stock['ammo:pistol'],12);assert.equal(shopsE[1].stock['ammo:pistol'],18);
assert.equal(progression.returnShopStock(shopsE[0],'ammo','pistol',-1),false);
assert.equal(progression.restockShop(shopsE[0],Infinity),false);
assert.equal(progression.awardShopTrophy(customerE,{dead:false,hp:0,variantKey:'normal'}),false);
assert.equal(progression.awardShopTrophy(customerE,{dead:true,hp:1,variantKey:'normal'}),false);
for(const type of Object.keys(progression.SHOP_TROPHIES)){
 const boar={dead:true,hp:0,variantKey:type,isBoss:type==='boss'};
 assert.equal(progression.awardShopTrophy(customerE,boar),true);
 assert.equal(progression.awardShopTrophy(customerE,boar),false);
 assert.equal(customerE.trophies[type],1);
 assert.equal(progression.shopSaleOffer(customerE,'trophy',type).price,progression.SHOP_TROPHIES[type]);
 assert.equal(progression.shopSaleOffer(customerE,'trophy',type,2).available,false);
}
assert.equal(progression.addShopReputation(customerE,-1),false);
assert.equal(progression.addShopReputation(customerE,5),true);
assert.equal(progression.shopReputationDiscount(customerE),1);
assert.equal(progression.addShopReputation(customerE,1000),true);
assert.equal(customerE.shopReputation,25);assert.equal(progression.shopReputationDiscount(customerE),5);
assert.equal(progression.stockOffer(customerE,shopsE[0],'weapon','smg').price,256);
require('../src/weapons/config.js');
const bow=combat.createWeapon(globalThis.ForestHunter.weapons.WDEFS.crossbow);
const shotgun=combat.createWeapon(globalThis.ForestHunter.weapons.WDEFS.shotgun);
const rifle=combat.createWeapon(globalThis.ForestHunter.weapons.WDEFS.rifle);
for(const unlimitedAmmo of [false,true]){
 const click={shootOnce:true,now:5000,unlimitedAmmo};
 const grom=combat.createWeapon(globalThis.ForestHunter.weapons.WDEFS.bazooka);
 assert.equal(combat.weaponFireGate(grom,click),'aimRequired');
 const aimed={...click,aiming:true};
 const pistol=combat.createWeapon(globalThis.ForestHunter.weapons.WDEFS.pistol);
 assert.equal(combat.weaponFireGate(pistol,click),'ready');
 assert.equal(combat.weaponFireGate(pistol,{...click,shootOnce:false}),'blocked');
 assert.equal(combat.weaponFireGate(pistol,aimed),'ready');
 assert.equal(combat.weaponFireGate({...pistol,curAmmo:0},click),unlimitedAmmo?'ready':'empty');
 assert.equal(combat.weaponFireGate({...pistol,curAmmo:0},aimed),unlimitedAmmo?'ready':'empty');
 assert.equal(combat.weaponFireGate(pistol,{...aimed,shootOnce:false}),'blocked');
 assert.equal(combat.weaponFireGate(grom,aimed),'ready');
 assert.equal(combat.weaponFireGate(grom,{...aimed,shootOnce:false}),'blocked');
 assert.equal(combat.weaponFireGate({...grom,curAmmo:0},click),'aimRequired');
 assert.equal(combat.weaponFireGate({...grom,curAmmo:0},aimed),unlimitedAmmo?'ready':'empty');
 for(const state of [{reloading:true},{lastShot:4100},{visualReloadLeft:.4}])
  assert.equal(combat.weaponFireGate({...grom,...state},aimed),'blocked');
 for(const w of [pistol,rifle]){
  assert.equal(combat.weaponFireGate({...w,reloading:true},click),'blocked');
  assert.equal(combat.weaponFireGate({...w,lastShot:4999},click),'blocked');
  assert.ok(combat.shotSpread(w.spread,true)<combat.shotSpread(w.spread,false));
 }
 assert.equal(combat.weaponFireGate(rifle,click),'ready');
 assert.equal(combat.weaponFireGate({...rifle,curAmmo:0},click),unlimitedAmmo?'ready':'empty');
 assert.equal(combat.weaponFireGate(rifle,{...click,shootOnce:false}),'ready');
 assert.equal(combat.weaponFireGate(rifle,{...click,aiming:true}),'ready');
 assert.equal(combat.weaponFireGate(rifle,{...click,shootOnce:false,aiming:true}),'ready');
 assert.equal(combat.weaponFireGate({...rifle,reloading:true},{...click,aiming:true}),'blocked');
 for(const curAmmo of [0,5]){
  const scoped={...slowWeapon,curAmmo};
  assert.equal(combat.weaponFireGate(scoped,click),'aimRequired');
  assert.equal(combat.weaponFireGate(scoped,{...click,aiming:true}),curAmmo||unlimitedAmmo?'ready':'empty');
  assert.equal(combat.weaponFireGate(scoped,{...click,aiming:true,shootOnce:false}),'blocked');
  assert.equal(combat.weaponFireGate({...scoped,reloading:true},{...click,aiming:true}),'blocked');
 }
 assert.equal(combat.weaponFireGate(shotgun,click),'ready');
 assert.equal(combat.weaponFireGate(shotgun,{...click,shootOnce:false}),'blocked');
 assert.equal(combat.weaponFireGate({...shotgun,reloading:true},click),'blocked');
 assert.equal(combat.weaponFireGate({...shotgun,lastShot:4999},click),'blocked');
 assert.equal(combat.weaponFireGate({...shotgun,curAmmo:0},click),unlimitedAmmo?'ready':'empty');
 assert.equal(combat.weaponFireGate(shotgun,{...click,aiming:true}),'ready');
 assert.equal(combat.weaponFireGate(shotgun,{...click,aiming:true,shootOnce:false}),'blocked');
 assert.equal(combat.weaponFireGate({...shotgun,reloading:true},{...click,aiming:true}),'blocked');
 assert.equal(combat.weaponFireGate({...shotgun,lastShot:4999},{...click,aiming:true}),'blocked');
 assert.equal(combat.weaponFireGate(bow,click),'aimRequired');
 assert.equal(combat.weaponFireGate(bow,{...click,aiming:true}),'ready');
 assert.equal(combat.weaponFireGate(bow,{...click,shootOnce:false,aiming:true}),'blocked');
 assert.equal(combat.weaponFireGate({...bow,reloading:true},{...click,aiming:true}),'blocked');
 assert.equal(combat.weaponFireGate({...bow,visualReloadLeft:1.75},{...click,aiming:true}),'blocked');
}
const liquidation=[];
for(const [type,def] of Object.entries(globalThis.ForestHunter.weapons.WDEFS)){
 if(type==='pistol'||def.melee)continue;
 const player={...customerE,weapons:[combat.createWeapon(def)]};
 const buyer={...player,weapons:[]};
 const buy=Math.min(...shopsE.map(s=>progression.stockOffer(buyer,s,'weapon',type).price));
 const gun=progression.shopSaleOffer(player,'weapon',type).price;
 const ammo=progression.shopSaleOffer(player,'ammo',type).price;
 const maxPacks=Math.floor((def.ammo+def.mag)/(def.mag*2));
 const loss=buy-gun-ammo*maxPacks;
 assert.ok(loss>0,type+' positive arbitrage');liquidation.push({type,buy,gun,ammo,maxPacks,loss});
}
customerE.weapons[0].totalAmmo=Number.MAX_SAFE_INTEGER;
assert.equal(progression.stockOffer(customerE,shopsE[0],'ammo','pistol').available,false);
customerE.cash=Number.MAX_SAFE_INTEGER;
assert.equal(progression.shopSaleOffer(customerE,'trophy','boss').available,false);
// Atomic cart plan must never mutate caller state, including failure paths.
const cartPlayer={cash:1000,hp:50,maxHp:100,shopReputation:0,weapons:[{type:'pistol',baseMag:12,totalAmmo:24}]};
const cartShop=progression.createShopStock(1),cartEntries=[{kind:'ammo',type:'pistol',quantity:2,price:35},{kind:'health',type:'medkit',quantity:1,price:60}];
const cartSnapshot=JSON.stringify([cartPlayer,cartShop]);
const cartPlan=progression.shopPurchasePlan(cartPlayer,cartShop,cartEntries,1);
assert.equal(cartPlan.ok,true);assert.equal(cartPlan.total,130);assert.equal(cartPlan.cash,870);assert.equal(cartPlan.hp,80);assert.equal(cartPlan.stock['ammo:pistol'],10);assert.equal(cartPlan.lines[0].amount,48);
assert.equal(JSON.stringify([cartPlayer,cartShop]),cartSnapshot);
for(const entries of [[],[cartEntries[0],cartEntries[0]],[{...cartEntries[0],quantity:0}],[{...cartEntries[0],quantity:1.5}],[{...cartEntries[0],quantity:13}],[{...cartEntries[0],price:34}],[{kind:'ammo',type:'smg',quantity:1,price:70}],[{kind:'health',type:'medkit',quantity:3,price:60}],[{kind:'weapon',type:'smg',quantity:1,price:270},{kind:'ammo',type:'smg',quantity:1,price:70}]])assert.equal(progression.shopPurchasePlan(cartPlayer,cartShop,entries,1).ok,false);
assert.equal(progression.shopPurchasePlan({...cartPlayer,cash:100},cartShop,cartEntries,1).ok,false);
assert.equal(progression.shopPurchasePlan(cartPlayer,cartShop,cartEntries,2).ok,false);
assert.equal(progression.shopPurchasePlan({...cartPlayer,weapons:[{type:'pistol',baseMag:12,totalAmmo:Number.MAX_SAFE_INTEGER-1}]},cartShop,cartEntries,1).ok,false);
assert.equal(JSON.stringify([cartPlayer,cartShop]),cartSnapshot);
// RF03: characterize the quote preview and cart addition without committing.
const rf03Player={cash:1000,hp:50,maxHp:100,shopReputation:0,weapons:[{type:'pistol',baseMag:12,totalAmmo:24}]};
const rf03Stock=progression.createShopStock(1);
const rf03Entries=[{kind:'ammo',type:'pistol',quantity:2,price:35},{kind:'health',type:'medkit',quantity:1,price:60}];
const rf03Snapshot=JSON.stringify([rf03Player,rf03Stock,rf03Entries]);
for(const seconds of [0,179,180,360]){
  const expectedStock={...rf03Stock,stock:{...rf03Stock.stock}};
  progression.restockShop(expectedStock,seconds);
  assert.deepEqual(progression.shopPurchaseQuote(rf03Player,rf03Stock,rf03Entries,1,seconds),
    {...progression.shopPurchasePlan(rf03Player,expectedStock,rf03Entries,1),nextRestock:expectedStock.nextRestock});
}
assert.equal(JSON.stringify([rf03Player,rf03Stock,rf03Entries]),rf03Snapshot);
const rf03Old={kind:'ammo',type:'pistol',quantity:1,price:35};
const rf03Cart=new Map([['ammo:pistol',rf03Old]]);
const rf03CartSnapshot=JSON.stringify([...rf03Cart]);
assert.deepEqual(progression.shopCartAddition(rf03Player,rf03Stock,rf03Cart,'ammo','pistol',1,35),
  {key:'ammo:pistol',line:{...rf03Old,quantity:2}});
for(const [qty,price] of [[0,35],[-1,35],[0.5,35],[Number.MAX_SAFE_INTEGER+1,35],[1,34],[10000,35]]){
  assert.equal(progression.shopCartAddition(rf03Player,rf03Stock,rf03Cart,'ammo','pistol',qty,price),null);
}
assert.equal(progression.shopCartAddition({...rf03Player,cash:0},rf03Stock,rf03Cart,'ammo','pistol',1,35),null);
assert.equal(progression.shopCartAddition(rf03Player,rf03Stock,new Map([['ammo:pistol',{...rf03Old,price:34}]]),'ammo','pistol',1,35),null);
assert.equal(JSON.stringify([...rf03Cart]),rf03CartSnapshot);
assert.equal(JSON.stringify([rf03Player,rf03Stock,rf03Entries]),rf03Snapshot);
console.log('RF03 quote and cart addition pure contracts PASS');
// RF03.c1: private cart Map/version; no economy or DOM effects.
const ownedCart=progression.createShopCart(),otherCart=progression.createShopCart();
assert.equal(ownedCart.version,0);assert.equal(ownedCart.size,0);
ownedCart.clear();assert.equal(ownedCart.version,1);
assert.equal(ownedCart.add(rf03Player,rf03Stock,'ammo','pistol',0,35),false);
assert.equal(ownedCart.version,1);
assert.equal(ownedCart.add(rf03Player,rf03Stock,'ammo','pistol',1,35),true);
const capturedLine=ownedCart.get('ammo:pistol');
assert.equal(ownedCart.add(rf03Player,rf03Stock,'ammo','pistol',1,35),true);
assert.equal(ownedCart.version,3);assert.notEqual(ownedCart.get('ammo:pistol'),capturedLine);
ownedCart.adjust(capturedLine,1);assert.equal(ownedCart.version,4);
assert.deepEqual([...ownedCart.values()],[rf03Entries[0]]);
ownedCart.adjust(ownedCart.get('ammo:pistol'),-1);assert.equal(ownedCart.version,5);
assert.deepEqual([...ownedCart.values()],[rf03Old]);
ownedCart.reprice({...rf03Player,shopReputation:5},rf03Stock);assert.equal(ownedCart.version,6);
assert.equal(ownedCart.get('ammo:pistol').price,34);
assert.equal(ownedCart.add(rf03Player,rf03Stock,'ammo','pistol',1,35),false);assert.equal(ownedCart.version,6);
ownedCart.remove('ammo:pistol');assert.equal(ownedCart.size,0);assert.equal(ownedCart.version,7);
ownedCart.remove('ammo:pistol');assert.equal(ownedCart.version,8);
assert.equal(otherCart.version,0);assert.equal(otherCart.size,0);
assert.equal(JSON.stringify([rf03Player,rf03Stock,rf03Entries]),rf03Snapshot);
console.log('RF03 cart owner contracts PASS');
console.log('Shop cart pure contract PASS');
console.log('Shop economy contract PASS',JSON.stringify(liquidation));
console.log('Forest Hunter gameplay contract tests passed (including RU/EN HUD, messages and performance policy).');

// Extracted hunt contracts and tree spatial index (no browser required).
const hunt=require('../src/game/hunt-contracts.js');
{
  const headshots=hunt.createHuntContract(1,'',1,()=>.32);
  assert.equal(headshots.rewardCash,235);
  assert.ok(hud.buildContractHud(headshots,'ru').includes('235 $'));
  assert.equal(hud.isCombatHud(0,-Infinity),false);
  assert.equal(hud.isCombatHud(0,0),true);
  assert.equal(hud.isCombatHud(6.99,3),true);
  assert.equal(hud.isCombatHud(7,3),false);
  const magazine={magazine:12,curAmmo:3,totalAmmo:20};
  assert.equal(hud.needsReloadHint(magazine,false),true);
  assert.equal(hud.needsReloadHint(magazine,true),false);
  for(const delta of [{curAmmo:4},{reloading:true},{deployable:true},{totalAmmo:0}]){
    assert.equal(hud.needsReloadHint({...magazine,...delta},false),false);
  }
}
const spatial=require('../src/game/tree-spatial-index.js');
const picks=[0,.25,.5,.75].map(n=>hunt.createHuntContract(10,'',1,()=>n));
assert.deepEqual(picks.map(c=>c.id),['kills','headshots','elite','combo']);
assert.deepEqual(picks.map(c=>c.target),[11,7,4,6]);
assert.equal(hunt.createHuntContract(10,'kills',2,()=>0).id,'headshots');
assert.equal(hunt.createHuntContract(10,'kills',2,()=>0).serial,2);
const [kills,heads,elite,combo]=picks;
assert.equal(hunt.advanceHuntContract(kills,'headshot'),false);
for(let i=0;i<10;i++)assert.equal(hunt.advanceHuntContract(kills,'kill',{}),false);
assert.equal(hunt.advanceHuntContract(kills,'kill',{}),true);
assert.equal(kills.progress,11);kills.completed=true;
assert.equal(hunt.advanceHuntContract(kills,'kill',{}),false);
assert.equal(hunt.advanceHuntContract(heads,'headshot'),false);assert.equal(heads.progress,1);
assert.equal(hunt.advanceHuntContract(elite,'kill',{variantKey:'normal'}),false);assert.equal(elite.progress,0);
assert.equal(hunt.advanceHuntContract(elite,'kill',{isBoss:true,variantKey:'normal'}),false);assert.equal(elite.progress,1);
assert.equal(hunt.advanceHuntContract(combo,'combo',20),true);assert.equal(combo.progress,6);
assert.equal(hunt.advanceHuntContract(null,'kill'),false);
const grid=spatial.createTreeSpatialIndex();
assert.equal(spatial.TREE_CELL_SIZE,10);assert.equal(spatial.TREE_MOVEMENT_RADIUS,1.6);
grid.add(-1,-10);grid.add(-2,-9);grid.add(10,0);grid.add(10,0);
assert.deepEqual(grid.get(-1,-1),[-1,-10,-2,-9]);
assert.deepEqual(grid.get(1,0),[10,0,10,0]);
assert.equal(grid.remove(10,0),true);assert.deepEqual(grid.get(1,0),[10,0]);
assert.equal(grid.remove(10,0),true);assert.equal(grid.get(1,0),undefined);
assert.equal(grid.remove(10,0),false);assert.deepEqual(grid.get(-1,-1),[-1,-10,-2,-9]);
console.log('Hunt contracts and tree spatial index PASS');

// RF07.b: exact R89 render-only ground-cover geometry inputs; no RNG or resource ownership.
{
 const scope={ForestHunter:{assets:{}},Math:Object.assign(Object.create(Math),{random(){throw Error("unexpected ground-cover RNG");}})};
 runInNewContext(readFileSync(new URL("../src/assets/terrain-detail.js",import.meta.url),"utf8"),scope);
 assert.equal(typeof scope.ForestHunter.assets.createGroundCoverGeometry,"function");
 let captured;
 const factory=scope.ForestHunter.assets.createGroundCoverGeometry((...args)=>{assert.equal(captured,undefined);captured=args;return args;});
 const cases=[["shrubGeometry",[]],["fernGeometry",[]],["curvedGrass",[true]],["curvedGrass",[false]],["curvedGrass",[false,2]],["foldedGrass",[]],["foldedGrass",[4,2]],["foldedFern",[]],["foldedFern",[4,4,4]]];
 for(const detailed of [true,false])for(let n=1;n<=12;n++)cases.push(["curvedGrass",[detailed,n]]);
 for(let n=1;n<=9;n++)for(let s=1;s<=6;s++)cases.push(["foldedGrass",[n,s]]);
 for(let n=1;n<=8;n++)for(const s of [1,2,4,8])for(const l of [1,4,7])cases.push(["foldedFern",[n,s,l]]);
 const records=cases.map(([name,args])=>{captured=undefined;const result=factory[name](...args);assert.equal(result,captured);assert.equal(captured.length,4);return captured;});
 assert.equal(require("node:crypto").createHash("sha256").update(JSON.stringify(records.map(r=>r.map((a,i)=>a===null?null:Array.from(a,i===1?x=>x:Math.fround))))).digest("hex"),"0b5b343fa90893fd6fb47313a544f5f6cb20ba8e5679b4909d9711ee5db4a3c0");
 console.log("RF07 ground-cover geometry characterization PASS",records.length);
}

// RF07.c: exact R90 pixel buffers, canvas draw trace, cache reuse and texture options.
{
 const characterize=function characterize(source,patternSource,runInNewContext,createHash,assert){
 const traces=[],buffers=[],textures=new Map(),assets={};let canvasId=0;
 const trace=(...a)=>traces.push(a);
 const math=Object.create(Math);math.random=()=>{throw Error('unexpected texture gameplay RNG')};
 const document={createElement(type){
   assert.equal(type,'canvas');const id=++canvasId;
   trace('canvas',id);
   const context=new Proxy({
     createImageData(w,h){trace('createImageData',id,w,h);return {data:new Uint8ClampedArray(w*h*4)};},
     putImageData(im,x,y){const buf=Buffer.from(im.data);buffers.push(buf);trace('putImageData',id,x,y,buf.length,createHash('sha256').update(buf).digest('hex'));},
     fillRect(...a){trace('fillRect',id,...a);},beginPath(){trace('beginPath',id);},moveTo(...a){trace('moveTo',id,...a);},
     lineTo(...a){trace('lineTo',id,...a);},stroke(){trace('stroke',id);}
   },{set(target,k,v){trace('context',id,k,v);target[k]=v;return true;}});
   return {id,width:0,height:0,getContext(kind){trace('getContext',id,kind);return context;}};
 }};
 class CanvasTexture{constructor(canvas){this.image=canvas;this.repeat={set:(...a)=>trace('repeat',canvas.id,...a)};trace('texture',canvas.id,canvas.width,canvas.height);}}
 const T={CanvasTexture,RepeatWrapping:1000,sRGBEncoding:3001};
 const sandbox={ForestHunter:{assets},document,Math:math,textures,T};
 if(patternSource)runInNewContext(patternSource,sandbox);
 const block=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert(i>=0&&j>i,a);return source.slice(i,j);};
 const code='const {fillWeaponSurfacePixels,fillWalnutPixels,weaponPatternHash,fillTaigaPixels}=ForestHunter.assets;\n'+
 block('  function surface(T,kind){','  function palette(T){')+
 block('  function walnut(T,check,figured=false){','  function egerFinish(T,p){')+
 block('  function taigaMap(T,kind){','  function taigaGloves(')+'\n({surface,walnut,taigaMap})';
 const api=runInNewContext(code,sandbox);
 const cases=[['surface',['fabric']],['surface',['wood']],['surface',['viewWood']],['surface',['other']],
 ['walnut',[false]],['walnut',[true]],['walnut',[false,true]],['walnut',[true,true]],
 ...['grain','graphite','nubuck','hide','patina','other'].map(k=>['taigaMap',[k]])];
 for(const [name,args] of cases){
   const t=api[name](T,...args),before=traces.length;
   assert.equal(api[name](T,...args),t);assert.equal(traces.length,before);
   trace('result',name,args,t.image.id,t.image.width,t.image.height,t.encoding,t.anisotropy??null,t.wrapS??null,t.wrapT??null,t.forestSharedSurface);
 }
 assert.equal(textures.size,13);assert.equal(buffers.length,13);
 return {traces,buffers,cases:cases.length,uniqueTextures:textures.size,digest:createHash('sha256').update(JSON.stringify(traces)).digest('hex')};
};
 const pattern=readFileSync(new URL("../src/assets/weapon-texture-patterns.js",import.meta.url),"utf8");
 const source=readFileSync(new URL("../src/assets/weapon-visual.js",import.meta.url),"utf8");
 const observed=characterize(source,pattern,runInNewContext,require("node:crypto").createHash,assert);
 assert.equal(observed.digest,"3ac18f990accd87e391ec631d49ff168438a14cd0279cc5d175b476e483df624");
 console.log("RF07.c weapon texture characterization PASS",observed.cases,observed.uniqueTextures,observed.digest);
}
