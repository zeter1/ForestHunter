import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const url=process.env.FOREST_URL||'http://127.0.0.1:8765/';
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const context=await browser.newContext({viewport:{width:1280,height:720}});
const page=await context.newPage(),errors=[];
observePage(page,errors);
// This localization fixture never invokes native Pointer Lock. Actual lock
// behavior is covered by the existing independent browser suites.
await context.addInitScript(()=>{
  let locked=null;
  Object.defineProperty(document,'pointerLockElement',{configurable:true,get:()=>locked});
  const change=()=>queueMicrotask(()=>document.dispatchEvent(new Event('pointerlockchange')));
  Element.prototype.requestPointerLock=function(){locked=this;change();return Promise.resolve();};
  document.exitPointerLock=()=>{locked=null;change();};
});
const marker='init();\n}';
const hook=String.raw`
init();
window.__localeQA={
 setup:()=>{
   for(const b of boars){b.removed=true;scene.remove(b.mesh);}
   boars=[];_boarMeshes=[];spawnTimer=-1e9;
   for(let i=pickups.length-1;i>=0;i--)removePickupAt(i);
   P.hp=50;P.armor=.18;DOM.armorText.style.display='block';setQuality('low');updateHUD();
 },
 healthBoundary:()=>{
   const {hp,maxHp}=P;
   try{
     P.maxHp=140;
     return [39.1,39.3].map(value=>{
       P.hp=value;updateHUD();
       return [DOM.hpValue.textContent,DOM.hpCaption.textContent,DOM.health.classList.contains('critical'),DOM.lowHpPulse.classList.contains('on')];
     });
   }finally{P.hp=hp;P.maxHp=maxHp;updateHUD();}
 },
 scoreWidths:()=>{
   const {score,cash}=P;
   try{
     P.score=1234567;P.cash=123456;updateHUD();
     const box=document.querySelector('.total');
     return [box.scrollWidth,box.clientWidth];
   }finally{P.score=score;P.cash=cash;updateHUD();}
 },
 contract:id=>{
   lastContractId='';
   const random=Math.random;
   try{Math.random=()=>({kills:0,headshots:.3,elite:.55,combo:.8}[id]);startNewContract();}
   finally{Math.random=random;}
 },
 complete:()=>{for(let i=0;i<contract.target;i++)updateContract('kill',{variantKey:'normal',isBoss:false});},
 pickup:()=>{applyPickup({type:'weapon',sub:'trap'});switchWeapon(P.weapons.length-1);},
 pause:()=>setPaused(true),
 message:()=>{showMsg(gameMessage('bossApproaches'),60000);addFeed(gameMessage('headshotFeed'),60000);},
 xp:()=>grantXP(100,false),
 boss:()=>spawnBoss(),
 death:()=>{const lethal=()=>{P.damageGrace=0;playerTakeDmg(Math.ceil((P.hp+1)/Math.max(.01,1-P.armor))+1,playerObj.position.clone());};lethal();if(!gameOver&&P.lastStandUsed)lethal();return {over:gameOver,cinematic:!!deathCinematic,hp:P.hp};},
 snapshot:()=>({score:P.score,kills:P.kills,level:P.level,hp:P.hp,ammo:P.weapons[P.curWeapon].curAmmo,contract:contract.id,progress:contract.progress,weapon:P.weapons[P.curWeapon].type,contracts:runContracts,paused:gamePaused})
};
}`;
const text=async selector=>(await page.locator(selector).textContent()).trim();
async function expectText(selector,pattern){await page.waitForFunction(({selector,source,flags})=>new RegExp(source,flags).test(document.querySelector(selector)?.textContent||''),{selector,source:pattern.source,flags:pattern.flags});}
async function setLanguage(value,root){
  await page.locator(root+' [data-action="settings"]').click();
  await page.locator('[data-language]').selectOption(value);
  await page.waitForFunction(v=>document.documentElement.lang===v,value);
  await page.keyboard.press('Escape');
}
const noCyrillic=async selector=>{
  // Starting indoors also shows the physical E key's Russian layout legend.
  const visible=(await page.locator(selector).innerText()).replace('У (Russian)','').replace('E / У.','');
  assert.doesNotMatch(visible,/[А-Яа-яЁё]/u,selector+' contains untranslated Russian text');
};
try{
  await page.route('**/src/game/runtime.js',async route=>{
    const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n');
    assert.ok(source.includes(marker));
    await route.fulfill({response,body:source.replace(marker,hook)});
  });
  await page.goto(url);await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
  await setLanguage('en','#start-screen');
  await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestHunterUi2')).language),'en');
  await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Begin hunt'}).click();
  await page.waitForFunction(()=>!!document.pointerLockElement);
  await page.evaluate(()=>window.__localeQA.setup());
  await expectText('#hp-text',/^HEALTH 50 \/ 100$/);
  await expectText('#armor-text',/ARMOR −18%/);
  assert.equal(await text('#wname'),'Sobol');
  assert.match(await text('#wstats'),/^Pistol · 9 mm · Damage 42$/);
  assert.equal(await page.locator('#wslots .slot.locked').count(),8);
  await page.waitForFunction(()=>document.querySelector('.slot.active img').naturalWidth===448);
  assert.equal(await text('#reload-label'),'RELOADING');
  assert.equal(await text('#score'),'Score: 0');
  assert.deepEqual(await page.evaluate(()=>window.__localeQA.healthBoundary()),[
    ['40','WOUNDED',true,true],['40','HEALTH',false,false]
  ]);
  // Both balances must fit inside the clipped frame, even late in a hunt.
  const scores=await page.evaluate(()=>window.__localeQA.scoreWidths());
  assert.ok(scores[0]<=scores[1]+1,'The HUD must show both balances in full');
  assert.equal(await text('#boss-name'),'☠ ALPHA BOAR ☠');
  for(const [id,title,description] of [['kills','SWEEP','Eliminate boars'],['headshots','SHARPSHOOTER','Land headshots'],['elite','DANGEROUS PREY','Eliminate special boars'],['combo','UNRELENTING','Achieve a kill streak']]){
    await page.evaluate(id=>window.__localeQA.contract(id),id);
    assert.equal(await text('#contract strong'),title);
    assert.ok((await text('#contract span')).includes(description));
    const prize=await page.locator('#contract .prize b').allTextContents();
    assert.match(prize[0],/^\d+ points$/);
    assert.equal(prize[1],'$'+Math.round(parseInt(prize[0],10)/2));
    assert.equal(await page.locator('#contract .segments i').count(),Number((await text('#contract .objective b')).split('/')[1]));
  }
  await page.evaluate(()=>{window.__localeQA.contract('kills');window.__localeQA.complete();});
  assert.equal(await text('#contract strong'),'CONTRACT COMPLETE');
  assert.match(await text('#msg'),/CONTRACT COMPLETE! \+\d+ points/);
  await page.evaluate(()=>window.__localeQA.pickup());
  assert.equal(await text('#wname'),'Track trap');
  await page.waitForFunction(()=>document.querySelector('.slot.active img').naturalWidth>0);
  assert.equal(await page.locator('.slot.active img').getAttribute('src'),'src/assets/hud-icons/trap.png');
  assert.match(await text('#wstats'),/Placed 0 · Occupied 0/);
  assert.match(await text('#msg'),/Collected: Track trap!/);
  await page.evaluate(()=>window.__localeQA.boss());
  await expectText('#msg',/Alpha boar is in the woods/);
  await noCyrillic('#hud');
  await page.screenshot({path:join(out,'01-hud-en.png')});
  await page.evaluate(()=>{window.__localeQA.message();window.__localeQA.pause();});
  const before=await page.evaluate(()=>window.__localeQA.snapshot());
  await setLanguage('ru','#pause-screen');
  assert.equal(await text('#wname'),'Капкан «След»');
  assert.match(await text('#hp-text'),/^ЗДОРОВЬЕ /);
  assert.match(await text('#msg'),/АЛЬФА-ВЕПРЬ ПРИБЛИЖАЕТСЯ/);
  assert.match(await text('#event-feed'),/Попадание в голову/);
  assert.deepEqual(await page.evaluate(()=>window.__localeQA.snapshot()),before);
  await page.locator('#resume-btn').click();await page.waitForFunction(()=>!!document.pointerLockElement);
  await page.screenshot({path:join(out,'02-hud-ru.png')});
  await page.evaluate(()=>window.__localeQA.pause());
  await setLanguage('en','#pause-screen');
  assert.equal(await text('#wname'),'Track trap');assert.match(await text('#msg'),/ALPHA BOAR APPROACHING/);
  await page.locator('#resume-btn').click();await page.waitForFunction(()=>!!document.pointerLockElement);
  await page.evaluate(()=>window.__localeQA.xp());
  await page.locator('#upgrade-screen').waitFor({state:'visible'});
  await page.locator('#uopts button:not(:disabled)').first().waitFor();
  await noCyrillic('#upgrade-screen');
  await page.screenshot({path:join(out,'03-upgrade-en.png')});
  await page.locator('#uopts button:not(:disabled)').first().click();
  await page.waitForFunction(()=>!!document.pointerLockElement);
  assert.doesNotMatch(await text('#msg'),/[А-Яа-яЁё]/u);
  const death=await page.evaluate(()=>window.__localeQA.death());assert.ok(death.over&&death.cinematic&&death.hp===0,'lethal localization fixture: '+JSON.stringify(death));
  await page.locator('#death-screen').waitFor({state:'visible',timeout:20000});
  await expectText('#final-record',/Best:/);
  await noCyrillic('#death-screen');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestHunterHistoryV2')).length),1);
  await page.screenshot({path:join(out,'04-results-en.png')});
  assert.deepEqual(errors,[]);
  console.log('RU/EN persistence, all four contracts, reward, pickup, boss, live language switch without game-state changes, upgrade and result PASS (simulated Pointer Lock; no native capture).');
}catch(error){await captureBrowserFailure(browser,'localization');throw error;}
finally{await context.close();await browser.close();}
