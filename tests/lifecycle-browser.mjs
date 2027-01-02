import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock,nativePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const hardwareQA=process.env.FOREST_LIFECYCLE_HARDWARE==='1';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist',...(hardwareQA?['--use-angle=d3d11','--disable-software-rasterizer']:[])]});
const url=process.env.FOREST_URL||'http://127.0.0.1:8765/';
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
console.log('Pointer Lock:',nativePointerLock?'native CI':'simulated; no desktop cursor capture');
console.log('Chromium:',browser.version(),'controlled lifecycle fixture, not natural hunt');
const mode=process.argv[2]||process.env.FOREST_LIFECYCLE_MODE||'all';
assert.ok(['all','contracts','boss','death','contract-boss'].includes(mode),'unknown lifecycle mode');
const marker='init();\n}';
const timingQA=process.env.FOREST_LIFECYCLE_TIMING==='1';
const seed=Number(process.env.FOREST_WORLD_SEED||123456789)>>>0;
if(timingQA)console.log('RF02 timing diagnostics; world seed:',seed);
const hook=String.raw`
init();
window.__lifeQA={
 rendererInfo:()=>{
  const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
  return {unmasked:!!ext,vendor:ext?gl.getParameter(ext.UNMASKED_VENDOR_WEBGL):gl.getParameter(gl.VENDOR),renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};
 },
 timing:()=>({wallMs:performance.now(),nextAt:contract?.nextAt,frameN:_frameN,started:gameStarted,lockPending,unlockedResume,quality:SETTINGS.quality,frames:window.__lifeTiming}),
 setup:()=>{
  for(const b of boars){b.removed=true;scene.remove(b.mesh);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;nextShopTrailAt=Infinity;
  for(let i=pickups.length-1;i>=0;i--)removePickupAt(i);
  setQuality('low');P.hp=50;
 },
 contract:id=>{
  lastContractId='';
  const random=Math.random;
  try{Math.random=()=>({kills:0,headshots:.3,elite:.55,combo:.8}[id]);startNewContract();}
  finally{Math.random=random;}
 },
 event:(type,kind)=>updateContract(type,kind==='normal'?{variantKey:'normal',isBoss:false}:kind==='elite'?{variantKey:'runner',isBoss:false}:kind==='boss'?{variantKey:'boss',isBoss:true}:kind),
 kill:kind=>registerKill({variantKey:kind,variant:BOAR_VARIANTS[kind],isBoss:kind==='boss'}),
 killEntity:kind=>{
  const b=new Boar(new THREE.Vector3(10,0,10),1,false,kind);
  boars.push(b);b.takeDmg(b.hp,null);b.takeDmg(999999,null);
 },
 comboExpire:()=>updateCombo(CFG.comboSeconds),
 xp:(n,allow=true)=>grantXP(n,allow),
 spawn:()=>scheduleBossSpawn(),
 findBoss:()=>{
  const {x,z}=bossBoar.mesh.position;
  playerObj.position.set(x,playerFloorHeight(x,z+30),z+30);
 },
 closeBoss:()=>{
  // Controlled geometry only: the production state machine still executes the attack.
  playerObj.position.copy(bossBoar.mesh.position);playerObj.position.y+=CFG.playerHeight;
  bossBoar.state=BS.ATTACK;bossBoar.attackCooldown=0;
 },
 heal:()=>{P.hp=P.maxHp;},
 hitBoss:amount=>bossBoar?.takeDmg(amount,null),
 killBossTwice:()=>{const b=bossBoar;b.takeDmg(b.hp,null);b.takeDmg(999999,null);},
 death:()=>{P.damageGrace=0;playerTakeDmg(P.hp+1,playerObj.position.clone());},
 lethalFrame:(secondChance=false)=>{
  P.hp=1;P.damageGrace=0;P.lastStand=secondChance;
  const pos=playerObj.position.clone();pos.y=0;
  if(!secondChance)spawnPickup(pos,'health');
  const attacker=new Boar(pos,1,false,'normal');
  attacker.state=BS.ATTACK;attacker.attackCooldown=0;boars.push(attacker);
 },
 snapshot:()=>({id:contract.id,target:contract.target,progress:contract.progress,serial:contract.serial,completed:contract.completed,rewardScore:contract.rewardScore,rewardXp:contract.rewardXp,score:P.score,cash:P.cash,xp:P.xp,level:P.level,bossesDue,hp:P.hp,maxHp:P.maxHp,kills:P.kills,combo:P.combo,maxCombo:P.maxCombo,reserve:P.weapons[P.curWeapon].totalAmmo,baseMag:P.weapons[P.curWeapon].baseMag,contracts:runContracts,queue:upgradeQueue,owned:ownedUpgrades.length,paused:gamePaused,locked:!!document.pointerLockElement,over:gameOver,lastStandUsed:P.lastStandUsed,upgrade:isUpgradeOpen(),time:runSeconds,bossActive,bossSpawnPending,bossHp:bossBoar?.hp,bossMaxHp:bossBoar?.maxHp,bossCount:boars.filter(b=>b.isBoss&&!b.dead&&!b.removed).length,bossEntities:boars.filter(b=>b.isBoss).length,pickups:pickups.length,weaponPickups:pickups.filter(p=>p.type==='weapon').length})
};
}`;
async function scenario(name,run){
 const context=await browser.newContext({viewport:{width:1000,height:650}}),page=await context.newPage(),errors=[];
 await installSafePointerLock(context);
 if(timingQA)await context.addInitScript(seed=>{
  Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  window.__lifeTiming={activeFrames:0,cappedFrames:0,rawSeconds:0,simSeconds:0,maxRawDt:0};
 },seed);
 observePage(page,errors);
 try{
  await page.route('**/src/game/runtime.js',async route=>{
   const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n');
   assert.ok(source.includes(marker));
   let body=source.replace(marker,hook);
   if(timingQA){
    const tick='const active=gameStarted&&!gamePaused&&!gameOver;';
    assert.ok(body.includes(tick),'timing anchor missing');
    body=body.replace(tick,tick+'if(active){const t=window.__lifeTiming;t.activeFrames++;t.rawSeconds+=rawDt;t.simSeconds+=dt;t.maxRawDt=Math.max(t.maxRawDt,rawDt);if(rawDt>0.1)t.cappedFrames++;}');
   }
   await route.fulfill({response,body});
  });
  await page.goto(url);await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
  if(hardwareQA){
   const info=await page.evaluate(()=>window.__lifeQA.rendererInfo());
   console.log('RF02 hardware renderer',name,JSON.stringify(info));
   assert.ok(info.unmasked&&/Direct3D11|D3D11/i.test(info.renderer)&&/NVIDIA|AMD|Intel|ATI/i.test(info.renderer)&&!/SwiftShader|llvmpipe|software|basic render|WARP/i.test(info.renderer),'hardware D3D11 renderer required');
  }
  await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
  await page.evaluate(()=>window.__lifeQA.setup());
  const snap=()=>page.evaluate(()=>window.__lifeQA.snapshot());
  await run(page,snap);assert.deepEqual(errors,[]);console.log(name+' PASS');
 }catch(e){await captureBrowserFailure(browser,name);throw e;}finally{await context.close();}
}
async function chooseAll(page){
 for(let i=0;i<12;i++){
  await page.waitForFunction(()=>{const s=window.__lifeQA.snapshot();return (!s.queue&&!s.upgrade&&s.locked&&!s.paused)||!!document.querySelector('#uopts button:not(:disabled)');},null,{timeout:15000});
  const state=await page.evaluate(()=>window.__lifeQA.snapshot());
  if(!state.queue&&!state.upgrade&&state.locked&&!state.paused)return;
  await page.locator('#uopts button:not(:disabled)').first().click();
  await page.waitForTimeout(100);
 }
 throw Error('upgrade queue did not drain');
}
try{
 if(mode==='all'||mode==='contracts')for(const id of ['kills','elite','combo']){
  await scenario('contract-'+id,async(page,snap)=>{
   await page.evaluate(id=>window.__lifeQA.contract(id),id);
   const before=await snap();assert.equal(before.id,id);
   const mid=await page.evaluate(id=>{
    const q=window.__lifeQA;
    q.event('headshot');
    if(id==='elite')q.event('kill','normal');
    if(id==='combo')q.event('kill','normal');
    return q.snapshot();
   },id);assert.equal(mid.progress,0);
   const partial=await page.evaluate(id=>{
    const q=window.__lifeQA;
    if(id==='combo'){q.event('combo',2);q.event('combo',1);}
    else q.event('kill',id==='elite'?'elite':'normal');
    return q.snapshot();
   },id);assert.equal(partial.progress,id==='combo'?2:1);assert.equal(partial.completed,false);
   const complete=await page.evaluate(id=>{
    const q=window.__lifeQA;
    if(id==='combo')q.event('combo',q.snapshot().target);
    else for(let i=0;i<q.snapshot().target;i++)q.event('kill',id==='elite'?'boss':'normal');
    q.event('combo',999);q.event('kill','elite');
    document.exitPointerLock();return q.snapshot();
   },id);
   assert.equal(complete.progress,before.target);assert.equal(complete.completed,true);
   assert.equal(complete.score-before.score,before.rewardScore);
   assert.equal(complete.hp,before.hp);
   assert.equal(complete.reserve,before.reserve);
   assert.equal(complete.cash-before.cash,Math.round(before.rewardScore/2));
   assert.equal(complete.contracts-before.contracts,1);
   assert.equal(complete.xp+100*(complete.level-1)-before.xp,before.rewardXp);
   await page.locator('#pause-screen').waitFor({state:'visible'});
   await page.waitForTimeout(2400);assert.equal((await snap()).serial,before.serial);
   const timing=async label=>{if(timingQA)console.log('RF02',id,label,JSON.stringify(await page.evaluate(()=>({state:window.__lifeQA.snapshot(),timing:window.__lifeQA.timing()}))));};
   await timing('before-resume');
   await page.locator('#resume-btn').click();await chooseAll(page);
   await timing('after-resume');
   try{
    await page.waitForFunction(serial=>window.__lifeQA.snapshot().serial>serial,before.serial,{timeout:15000});
   }catch(error){try{await timing('timeout');}catch(diagnosticError){console.error('RF02 timing unavailable',diagnosticError.message);}throw error;}
   await timing('next-contract');
   const after=await snap();assert.notEqual(after.id,id);assert.equal(after.contracts,1);assert.equal(after.score,complete.score);
   console.log(id,JSON.stringify({before,complete,after}));
  });
 }
 if(mode==='all'||mode==='contracts')await scenario('combo-streak',async(page,snap)=>{
   await page.evaluate(()=>window.__lifeQA.contract('headshots'));
   const state=await page.evaluate(()=>{const q=window.__lifeQA;for(let i=0;i<5;i++)q.kill('normal');return q.snapshot();});
   assert.equal(state.cash,300);assert.equal(state.kills,5);assert.equal(state.combo,5);assert.equal(state.maxCombo,5);
   assert.equal(state.score,Math.round(100)+112+124+136+148+125);
   const expired=await page.evaluate(()=>{const q=window.__lifeQA;q.comboExpire();q.kill('normal');return q.snapshot();});
   assert.equal(expired.combo,1);assert.equal(expired.maxCombo,5);assert.equal(expired.score,state.score+100);
 });
 if(mode==='all'||mode==='contracts')await scenario('elite-combat-integration',async(page,snap)=>{
   await page.evaluate(()=>window.__lifeQA.contract('elite'));
   const first=await page.evaluate(()=>{const q=window.__lifeQA;q.killEntity('normal');return q.snapshot();});
   assert.equal(first.kills,1);assert.equal(first.progress,0);assert.equal(first.score,100);assert.equal(first.xp,28);
   const second=await page.evaluate(()=>{const q=window.__lifeQA;q.killEntity('runner');return q.snapshot();});
   assert.equal(second.kills,2);assert.equal(second.xp,61);assert.equal(second.progress,1);assert.equal(second.contracts,0);
   const third=await page.evaluate(()=>{const q=window.__lifeQA;q.killEntity('armored');return q.snapshot();});
   assert.equal(third.kills,3);assert.equal(third.completed,true);assert.equal(third.progress,third.target);
   assert.equal(third.score,100+Math.round(135*1.12)+Math.round(195*1.24)+third.rewardScore);
   assert.equal(third.contracts,1);
   console.log('Real Boar.takeDmg -> die -> registerKill -> elite reward',JSON.stringify(third));
 });
 if(mode==='all'||mode==='boss'||mode==='contract-boss')await scenario('contract-level-boss',async(page,snap)=>{
   await page.evaluate(()=>window.__lifeQA.contract('headshots'));
   await page.evaluate(()=>window.__lifeQA.xp(4930));
   await chooseAll(page);
   const before=await snap();assert.equal(before.level,9);assert.equal(before.bossSpawnPending,false);assert.equal(before.xp,980);
   const completed=await page.evaluate(()=>{
     const q=window.__lifeQA,n=q.snapshot().target;
     for(let i=0;i<n+2;i++)q.event('headshot');
     return q.snapshot();
   });
   assert.equal(completed.level,10);assert.equal(completed.contracts,1);
   assert.equal(completed.score-before.score,before.rewardScore);
   assert.equal(completed.bossSpawnPending,true,'contract XP must trigger the level 10 boss threshold');
   assert.equal(completed.bossesDue,1);assert.equal(completed.bossCount,0);
   await page.locator('#upgrade-screen').waitFor({state:'visible'});
   await page.waitForTimeout(2800);assert.equal((await snap()).bossCount,0);
   await chooseAll(page);
   await page.waitForFunction(()=>window.__lifeQA.snapshot().bossCount===1,null,{timeout:15000});
   const appeared=await snap();assert.equal(appeared.bossActive,true);assert.equal(appeared.bossSpawnPending,false);
   assert.ok(appeared.time-completed.time>=2.4);
   await page.evaluate(()=>window.__lifeQA.spawn());
   assert.equal((await snap()).bossCount,1);assert.equal((await snap()).bossSpawnPending,false);
   // Reach 20 during the first fight. The second Alpha must wait for the first to die.
   const [waiting,afterKill]=await page.evaluate(()=>{
     const q=window.__lifeQA;
     q.xp(15850); // 100 XP carried over from the contract.
     const waiting=q.snapshot();q.killBossTwice();
     return [waiting,q.snapshot()];
   });
   assert.equal(waiting.level,20);assert.equal(waiting.bossCount,1);
   assert.equal(waiting.bossSpawnPending,false);assert.equal(waiting.bossesDue,1);
   assert.equal(afterKill.bossCount,0);assert.equal(afterKill.bossSpawnPending,true);
   assert.equal(afterKill.bossesDue,1);
   console.log('Contract XP boss threshold',JSON.stringify({before,completed,appeared}));
 });
 if(mode==='all'||mode==='boss')await scenario('boss-lifecycle',async(page,snap)=>{
   await page.evaluate(()=>window.__lifeQA.contract('headshots'));
   // 9 level gains via the real XP transition, then the actual scheduled spawn.
   const scheduled=await page.evaluate(()=>{const q=window.__lifeQA;q.xp(4940);return q.snapshot();});
   await page.locator('#upgrade-screen').waitFor({state:'visible'});
   const queued=await snap();assert.equal(queued.level,10);assert.equal(queued.bossSpawnPending,true);
   await page.waitForTimeout(3000);assert.equal((await snap()).bossCount,0,'boss cannot spawn during upgrade');
   await chooseAll(page);
   await page.waitForFunction(()=>window.__lifeQA.snapshot().bossCount===1,null,{timeout:15000});
   const appeared=await snap();console.log('Boss active delay',appeared.time-scheduled.time);
   assert.ok(appeared.time-scheduled.time>=2.4,'boss delay must use active hunt time, not paused wall time');
   assert.equal(appeared.bossActive,true);assert.equal(appeared.bossHp,appeared.bossMaxHp);assert.equal(appeared.bossSpawnPending,false);
   assert.equal(await page.locator('#boss-wrap').isVisible(),false);
   await page.evaluate(()=>window.__lifeQA.findBoss());
   await page.locator('#boss-wrap').waitFor({state:'visible'});
   assert.equal(await page.locator('#boss-hp-fill').evaluate(el=>el.style.width),'100%');
   await page.evaluate(()=>window.__lifeQA.spawn());assert.equal((await snap()).bossSpawnPending,false);
   await page.evaluate(()=>{window.__lifeQA.heal();window.__lifeQA.hitBoss(100);});const hit=await snap();assert.equal(hit.bossHp,appeared.bossHp-100);
   const fill=await page.locator('#boss-hp-fill').evaluate(el=>parseFloat(el.style.width));
   assert.ok(Math.abs(fill-100*hit.bossHp/hit.bossMaxHp)<.01);
   await page.screenshot({path:join(out,'boss-damaged.png')});
   await page.evaluate(()=>window.__lifeQA.closeBoss());
   await page.waitForFunction(hp=>window.__lifeQA.snapshot().hp<hp,hit.hp,{timeout:8000});
   const attacked=await snap();assert.ok(attacked.hp>0);
   const killed=await page.evaluate(()=>{const q=window.__lifeQA;q.killBossTwice();return q.snapshot();});
   assert.equal(killed.bossActive,false);assert.equal(killed.bossCount,0);assert.equal(killed.kills,attacked.kills+1);assert.equal(killed.score,attacked.score+800);
   assert.equal(killed.pickups-attacked.pickups,0);assert.equal(killed.weaponPickups-attacked.weaponPickups,0);
   assert.equal(await page.locator('#boss-wrap').isVisible(),false);
   assert.equal(killed.xp-attacked.xp,500);
    assert.equal(killed.bossEntities,1,'dead boss remains in the world while its body is visible');
   await chooseAll(page);
   // From level 10 with 500 XP, the next milestone costs 15,450 more XP.
   await page.evaluate(()=>window.__lifeQA.xp(15450));
   await page.locator('#upgrade-screen').waitFor({state:'visible'});
   await chooseAll(page);
   await page.waitForFunction(()=>window.__lifeQA.snapshot().bossCount===1,null,{timeout:15000});
    const repeated=await snap();assert.equal(repeated.level,20);assert.equal(repeated.bossesDue,0);assert.equal(repeated.bossEntities,2,'a living boss can spawn while the previous body is still visible');assert.equal(repeated.bossActive,true);assert.equal(repeated.bossSpawnPending,false);
   console.log('Boss lifecycle',JSON.stringify({appeared,hit,attacked,killed,repeated}));
 });
 if(mode==='all'||mode==='boss')await scenario('boss-cancel-on-death',async(page,snap)=>{
   const before=await page.evaluate(()=>{const q=window.__lifeQA;q.spawn();q.spawn();return q.snapshot();});
   assert.equal(before.bossSpawnPending,true);assert.equal(before.bossCount,0);
   await page.evaluate(()=>window.__lifeQA.death());
   await page.locator('#death-screen').waitFor({state:'visible',timeout:20000});
   await page.waitForTimeout(2800);
   const ended=await snap();assert.equal(ended.over,true);assert.equal(ended.bossSpawnPending,false);assert.equal(ended.bossCount,0);
 });
 if(mode==='all'||mode==='death')await scenario('lethal-frame',async(page,snap)=>{
   await page.evaluate(()=>window.__lifeQA.lethalFrame());
   await page.waitForFunction(()=>window.__lifeQA.snapshot().over);
   const ended=await snap();console.log('Lethal frame',JSON.stringify(ended));
   assert.equal(ended.hp,0,'health pickup must not revive a completed hunt in the lethal frame');
   assert.equal(ended.pickups,1,'no pickup consumed after death');
   await page.locator('#death-screen').waitFor({state:'visible',timeout:20000});
 });
 if(mode==='all'||mode==='death')await scenario('second-chance-control',async(page,snap)=>{
   await page.evaluate(()=>window.__lifeQA.lethalFrame(true));
   await page.waitForFunction(()=>window.__lifeQA.snapshot().hp>=40,null,{timeout:5000});
   const survived=await snap();assert.equal(survived.over,false);assert.equal(survived.hp,40);assert.equal(survived.lastStandUsed,true);assert.equal(survived.pickups,0);
   await page.evaluate(()=>window.__lifeQA.death());
   await page.locator('#death-screen').waitFor({state:'visible',timeout:20000});
   assert.equal((await snap()).hp,0);
 });
 if(mode==='all'||mode==='death')await scenario('death-and-restart',async(page,snap)=>{
   await page.evaluate(()=>window.__lifeQA.contract('headshots'));
   const original=await page.evaluate(()=>{const q=window.__lifeQA;q.kill('normal');q.death();q.death();return q.snapshot();});
   assert.equal(original.over,true);assert.equal(original.hp,0);
   await page.locator('#death-screen').waitFor({state:'visible',timeout:20000});
   const saved=await page.evaluate(()=>({history:JSON.parse(localStorage.getItem('forestHunterHistoryV2')),records:JSON.parse(localStorage.getItem('forestHunterDifficultyRecordsV2')),best:JSON.parse(localStorage.getItem('forestHunterBest'))}));
   assert.equal(saved.history.length,1);assert.equal(saved.history[0].score,original.score);assert.equal(saved.best.score,original.score);assert.equal(saved.records.normal.score,original.score);
   assert.equal(Number(await page.locator('#final-score').textContent()),original.score);
   await page.screenshot({path:join(out,'lifecycle-results.png')});
   await page.locator('#new-hunt-btn').click();
   await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
   await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
   const next=await snap();assert.equal(next.hp,100);assert.equal(next.level,1);assert.equal(next.kills,0);assert.equal(next.score,0);assert.equal(next.bossActive,false);assert.equal(next.bossSpawnPending,false);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestHunterHistoryV2')).length),1);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestHunterBest')).score),original.score);
   // Complete a lower-scoring second hunt; existing best records must survive.
   await page.evaluate(()=>window.__lifeQA.death());
   await page.locator('#death-screen').waitFor({state:'visible',timeout:20000});
   const second=await page.evaluate(()=>({history:JSON.parse(localStorage.getItem('forestHunterHistoryV2')),records:JSON.parse(localStorage.getItem('forestHunterDifficultyRecordsV2')),best:JSON.parse(localStorage.getItem('forestHunterBest'))}));
   assert.equal(second.history.length,2);assert.equal(second.history[0].score,0);assert.equal(second.history[1].score,original.score);
   assert.equal(second.best.score,original.score);assert.equal(second.records.normal.score,original.score);
 });
 if(mode==='all'||mode==='death')await scenario('history-limit',async(page,snap)=>{
   // Isolated fixture: seed the existing versioned format, never the owner's data.
   await page.evaluate(()=>{
     const previous=Array.from({length:10},(_,i)=>({score:1000-i,kills:10-i,level:2,headshots:0,maxCombo:1,seconds:10,contracts:0,difficulty:'hard',date:new Date(1000*(20-i)).toISOString()}));
     localStorage.setItem('forestHunterHistoryV2',JSON.stringify(previous));
     localStorage.setItem('forestHunterDifficultyRecordsV2',JSON.stringify({hard:previous[0]}));
     localStorage.setItem('forestHunterBest',JSON.stringify({score:1000,kills:10,level:2}));
     window.__lifeQA.kill('normal');window.__lifeQA.death();
   });
   await page.locator('#death-screen').waitFor({state:'visible',timeout:20000});
   await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
   const saved=await page.evaluate(()=>({history:JSON.parse(localStorage.getItem('forestHunterHistoryV2')),records:JSON.parse(localStorage.getItem('forestHunterDifficultyRecordsV2')),best:JSON.parse(localStorage.getItem('forestHunterBest'))}));
   assert.equal(saved.history.length,10);assert.equal(saved.history[0].score,100);assert.equal(saved.history[9].score,992);
   assert.equal(saved.records.hard.score,1000);assert.equal(saved.records.normal.score,100);assert.equal(saved.best.score,1000);
 });
}finally{await browser.close();}
