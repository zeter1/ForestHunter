import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {observePage,captureBrowserFailure,installSafePointerLock,nativePointerLock} from './browser-diagnostics.mjs';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const hardwareQA=process.env.FOREST_PROGRESSION_HARDWARE==='1';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl',...(hardwareQA?['--use-angle=d3d11','--disable-software-rasterizer']:['--enable-unsafe-swiftshader']),'--ignore-gpu-blocklist']});
const url=process.env.FOREST_URL||'http://127.0.0.1:8765/';
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const mode=process.argv[2]||'all';
console.log('Pointer Lock:',nativePointerLock?'native CI':'simulated; no desktop cursor capture');
console.log('Chromium:',browser.version());
async function scenario(name,run){
 const context=await browser.newContext({viewport:{width:1000,height:650}}),page=await context.newPage();
 const errors=[];
 await installSafePointerLock(context);
 if(process.env.FOREST_WORLD_SEED){const seed=Number(process.env.FOREST_WORLD_SEED)>>>0;console.log(name+' seed',seed);await context.addInitScript(initial=>{let seed=initial;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};},seed);}
 observePage(page,errors);
 try{
  // Controlled inputs, real production reward, XP, upgrade and pointer-lock handlers.
  // Hooks exist only in the intercepted response, not in production source.
  await page.route('**/src/game/runtime.js',async route=>{
   const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
   assert.ok(source.includes(marker));
   const hook=String.raw`
init();
window.__progressQA={
 rendererProof:()=>{const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');return {unmasked:!!e,renderer:e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};},
 setup:()=>{
  for(const b of boars){b.removed=true;scene.remove(b.mesh);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;
  for(let i=pickups.length-1;i>=0;i--)removePickupAt(i);
  setQuality('low');P.hp=50;
  lastContractId='';
  const random=Math.random;
  try{Math.random=()=>.3;startNewContract();}finally{Math.random=random;}
 },
 event:()=>updateContract('headshot'),
 xp:n=>grantXP(n,false),
 snapshot:()=>({serial:contract.serial,id:contract.id,progress:contract.progress,target:contract.target,completed:contract.completed,rewardScore:contract.rewardScore,rewardXp:contract.rewardXp,score:P.score,cash:P.cash,xp:P.xp,level:P.level,hp:P.hp,maxHp:P.maxHp,reserve:P.weapons[P.curWeapon].totalAmmo,baseMag:P.weapons[P.curWeapon].baseMag,contracts:runContracts,queue:upgradeQueue,owned:ownedUpgrades.length,paused:gamePaused,locked:!!document.pointerLockElement,upgrade:isUpgradeOpen(),armed:upgradeChoiceArmed,token:upgradeCountdownToken,time:runSeconds,shots:P.shotCount})
};
}`;
   await route.fulfill({response,body:source.replace(marker,hook)});
  });
  await page.goto(url);await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
  await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();
  await page.waitForFunction(()=>!!document.pointerLockElement);
  if(hardwareQA){const proof=await page.evaluate(()=>window.__progressQA.rendererProof());console.log(name+' WebGL renderer',JSON.stringify(proof));assert.ok(proof.unmasked&&/ANGLE.*D3D11|ANGLE.*Direct3D11/i.test(proof.renderer)&&!/swiftshader|software|basic render|llvmpipe/i.test(proof.renderer),JSON.stringify(proof));}
  await page.evaluate(()=>window.__progressQA.setup());
  const snap=()=>page.evaluate(()=>window.__progressQA.snapshot());
  await run(page,snap);
  assert.deepEqual(errors,[]);
  console.log(name+' PASS');
 }catch(e){await captureBrowserFailure(browser,name);throw e;}finally{await context.close();}
}
try{
 if(mode==='all'||mode==='contract')await scenario('contract-pause',async(page,snap)=>{
  const initial=await snap();assert.equal(initial.id,'headshots');assert.equal(initial.progress,0);
  const completed=await page.evaluate(()=>{
   const q=window.__progressQA;
   const n=q.snapshot().target;
   for(let i=0;i<n;i++)q.event();
   // Duplicate progress events must not pay the same contract twice.
   q.event();q.event();
   document.exitPointerLock();
   return q.snapshot();
  });
  assert.equal(completed.completed,true);assert.equal(completed.progress,initial.target);
  assert.equal(completed.score-initial.score,initial.rewardScore);
  assert.equal(completed.level,2);assert.equal(completed.xp,initial.rewardXp-100);
  assert.equal(completed.hp,initial.hp);
  assert.equal(completed.reserve,initial.reserve);
  assert.equal(completed.cash-initial.cash,Math.round(initial.rewardScore/2));
  assert.equal(completed.contracts-initial.contracts,1);
  await page.locator('#pause-screen').waitFor({state:'visible'});
  await page.waitForTimeout(2600);
  const paused=await snap();console.log('Paused contract',JSON.stringify(paused));
  assert.equal(paused.serial,initial.serial,'completed contract must remain during pause');
  assert.equal(paused.queue,1);assert.equal(paused.owned,0);
  await page.locator('#resume-btn').click();
  await page.locator('#upgrade-screen').waitFor({state:'visible'});
  await page.locator('#uopts button:not(:disabled)').first().waitFor();
  const choosing=await snap();assert.equal(choosing.serial,initial.serial);
  await page.locator('#uopts button').first().click();
  await page.waitForFunction(()=>!!document.pointerLockElement&&!window.__progressQA.snapshot().paused);
  await page.waitForFunction(serial=>window.__progressQA.snapshot().serial>serial,initial.serial,{timeout:20000});
  const resumed=await snap();assert.notEqual(resumed.id,initial.id);assert.equal(resumed.contracts,1);
  assert.equal(resumed.score,completed.score);assert.equal(resumed.owned,1);assert.equal(resumed.queue,0);
  assert.ok(resumed.time-completed.time>=2.1,'next contract uses active simulation time');
  await page.screenshot({path:join(out,'contract-resumed.png')});
  console.log('Contract reward and next contract',JSON.stringify(resumed));
 });
 if(mode==='all'||mode==='queue')await scenario('multi-upgrade',async(page,snap)=>{
  await page.evaluate(()=>window.__progressQA.xp(320));
  await page.locator('#upgrade-screen').waitFor({state:'visible'});
  await page.locator('#uopts button:not(:disabled)').first().waitFor();
  const first=await snap();assert.equal(first.level,3);assert.equal(first.queue,1);assert.equal(first.owned,0);
  // Inspect the exact transition after the first real button handler, before any delayed callback.
  const next=await page.evaluate(()=>{
   document.querySelector('#uopts button:not(:disabled)').click();
   return window.__progressQA.snapshot();
  });
  console.log('Between upgrades',JSON.stringify(next));
  assert.equal(next.owned,1);assert.equal(next.queue,0);assert.equal(next.upgrade,true,'next upgrade must own the screen without an unguarded gap');
  assert.equal(next.armed,false);assert.equal(next.paused,true);assert.equal(next.locked,false);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Digit1');
  assert.equal((await snap()).owned,1,'early keyboard input must not consume second upgrade');
  await page.locator('#uopts button:not(:disabled)').first().waitFor();
  await page.screenshot({path:join(out,'second-upgrade.png')});
  await page.locator('#uopts button').first().click();
  await page.waitForFunction(()=>!!document.pointerLockElement&&!window.__progressQA.snapshot().paused);
  const done=await snap();assert.equal(done.owned,2);assert.equal(done.queue,0);assert.equal(done.upgrade,false);
  assert.equal(done.shots,first.shots);
  console.log('Multi-level selection and resume',JSON.stringify(done));
 });
}finally{await browser.close();}
