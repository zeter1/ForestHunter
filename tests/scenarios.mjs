import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);

const {createSeededRng}=require('../src/core/seeded-rng.js');
const ai=require('../src/ai/boar-brain.js');
const combat=require('../src/weapons/combat-rules.js');
const fixture=JSON.parse(readFileSync(new URL('./fixtures/forest-replay.json',import.meta.url),'utf8'));

const close=(actual,expected,tolerance=1e-6,message='')=>{
  assert.ok(Math.abs(actual-expected)<=tolerance,`${message} expected ${expected}, got ${actual}`);
};

{
  const spec=fixture.boar;
  const rng=createSeededRng(spec.seed);
  let state={...spec.state};
  const actions={chase:0,chargeWindup:0,chargeMove:0,attack:0,capture:0,expired:0};
  for(let frame=0;frame<spec.frames;frame++){
    const phase=spec.phases.find(item=>frame<item.untilFrame)||spec.phases.at(-1);
    const decision=ai.stepBoarState(state,{
      distance:phase.distance,canAttack:phase.canAttack,
      hasPatrolTarget:false,patrolDistance:Infinity
    },spec.dt,rng);
    if(actions[decision.action]!==undefined)actions[decision.action]++;
    if(decision.attack)actions.attack++;
    if(decision.captureChargeDirection)actions.capture++;
    if(decision.chargeExpired)actions.expired++;
    state={
      state:decision.state,idleT:decision.idleT,alertTimer:decision.alertTimer,
      chargeCooldown:decision.chargeCooldown,chargeT:decision.chargeT,attackCooldown:decision.attackCooldown,
      isBoss:decision.isBoss,attackRange:decision.attackRange,alertRadius:decision.alertRadius
    };
  }
  assert.equal(state.state,spec.expected.state);
  close(state.chargeCooldown,spec.expected.chargeCooldown,1e-9,'charge cooldown');
  close(state.chargeT,spec.expected.chargeT,1e-9,'charge timer');
  close(state.attackCooldown,spec.expected.attackCooldown,1e-9,'attack cooldown');
  assert.deepEqual(actions,spec.expected.actions);
}

{
  const spec=fixture.shots;
  const rng=createSeededRng(spec.seed);
  let criticals=0,deadly=0,totalDamage=0;
  for(let shotCount=1;shotCount<=spec.count;shotCount++){
    const result=combat.rollShotDamage({...spec.options,shotCount},rng);
    if(result.critical)criticals++;
    if(result.deadly)deadly++;
    totalDamage+=result.damage;
  }
  assert.equal(criticals,spec.expected.criticals);
  assert.equal(deadly,spec.expected.deadly);
  close(totalDamage,spec.expected.totalDamage,1e-9,'seeded damage total');
}

{
  const spec=fixture.reload;
  const weapon={...spec.weapon};
  assert.equal(combat.beginReloadState(weapon,spec.reloadMult),true);
  let frames=0;
  while(weapon.reloading&&frames<100){
    combat.stepReloadFrame(weapon,spec.dt);
    frames++;
  }
  assert.equal(frames,spec.expected.frames);
  assert.equal(weapon.curAmmo,spec.expected.curAmmo);
  assert.equal(weapon.totalAmmo,spec.expected.totalAmmo);
}

for(const sample of fixture.hitSelection){
  assert.equal(combat.selectHitCandidate(sample.input).type,sample.expected);
}

{
  const mine={type:'mine',age:0.9,armTime:1.05,triggered:false};
  const state=combat.advanceDeployableState(mine,0.2,180);
  assert.equal(state.armed,true);
  const target=combat.selectDeployableTarget([
    {index:3,distanceSq:4},
    {index:5,distanceSq:1.44},
    {index:7,distanceSq:2.2}
  ],state.radius);
  assert.equal(target.targetIndex,5);
}

{
  const spec=fixture.projectileFrame;
  const queue=spec.projectiles.map(p=>({...p})),invalid=new Set(),resweeps=[],effects=[];
  let stopped=false;
  const step=()=>combat.processPelletContacts(queue,{
    sweep:p=>{
      const stale=!p.corpse&&p.target&&invalid.has(p.target);
      if(stale){resweeps.push(p.id);return {p,time:p.replacement,target:null};}
      return {p,time:p.time,target:p.target,corpse:p.corpse};
    },
    isStale:e=>!e.corpse&&invalid.has(e.target),
    apply:e=>{
      effects.push(e.p.id);queue.splice(queue.indexOf(e.p),1);
      if(e.target&&!e.corpse)invalid.add(e.target);
      if(e.p.id==='stop')stopped=true;
    },
    shouldStop:()=>stopped
  });
  step();
  assert.deepEqual(effects,spec.expected.firstFrame);
  assert.deepEqual(queue.map(p=>p.id),spec.expected.remaining);
  assert.deepEqual(resweeps,spec.expected.resweeps);
  stopped=false;effects.length=0;step();
  assert.deepEqual(effects,spec.expected.secondFrame);
  assert.equal(queue.length,0);
}


{
  // RF05.b: seeded traversal retains first success and does not draw for fallback.
  const seeded=createSeededRng(123456789),draws=[],visited=[];
  const rng=()=>{const v=seeded();draws.push(v);return v;};
  assert.equal(ai.visitSpawnCandidates(10,20,3,rng,(angle,dist)=>{
    visited.push([angle,dist]);return visited.length===38;
  }),true);
  assert.equal(draws.length,6);
  assert.deepEqual(visited.slice(0,3),[0,2,4].map(i=>[draws[i]*Math.PI*2,10+draws[i+1]*10]));
  assert.deepEqual(visited.slice(3),Array.from({length:35},(_,i)=>[i%32*Math.PI/16,i<32?10:15]));
  assert.equal(ai.visitSpawnCandidates(10,20,0,()=>{throw Error('fallback RNG');},()=>false),false);
}


{
  // RF05.c: boss omits speed draw; regular actors consume it after hold distance.
  const seeded=createSeededRng(123456789),control=createSeededRng(123456789);
  const diff={enemyHp:1.28,enemySpeed:1.08,enemyDmg:1.22};
  const v={hp:.68,speed:1.48,dmg:.82,scale:.88};
  const boss=ai.rollBoarStats(true,null,4,diff,seeded);
  assert.equal(boss.queueHoldDist,3.2+control()*.9);assert.equal(boss.speed,10.8);
  const normal=ai.rollBoarStats(false,v,1.48,diff,seeded);
  assert.equal(normal.queueHoldDist,3.2+control()*.9);
  assert.equal(normal.speed,Math.min((3.6+control()*1)*1.48*v.speed*diff.enemySpeed,10.5));
  assert.equal(seeded(),control());
}


{
  // RF05.d: score/cash/XP have distinct fallback semantics; streak follows commit.
  const normal={isBoss:false,variant:{score:100,xp:80}},elite={isBoss:false,variant:{score:195,xp:125}},boss={isBoss:true};
  const rewards=require('../src/game/progression.js');
  assert.deepEqual([1,3,5,10,11,15].map(c=>rewards.killPoints(normal,c,1)),[100,124,148,208,208,208]);
  assert.equal(rewards.killPoints(elite,5,1.25),Math.round(195*1.48*1.25));
  assert.equal(rewards.killPoints(boss,10,1),1664);
  assert.equal(rewards.killStreakPoints(10,1.25),313);
  assert.deepEqual([normal,elite,boss,{}, {variant:{xp:0}}].map(rewards.killXpReward),[80,125,500,80,0]);
  assert.equal(rewards.killPoints({variant:{score:0}},1,1),0);
  assert.equal(rewards.killCash({variant:{score:0}},1),100);
}

console.log('Forest Hunter deterministic replay scenarios passed.');
