import {createRequire} from 'node:module';
import {runMastery} from './mastery-browser.mjs';
import assert from 'node:assert/strict';
import {observePage,captureBrowserFailure,installSafePointerLock,nativePointerLock} from './browser-diagnostics.mjs';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const errors=[],url=process.env.FOREST_URL||'http://127.0.0.1:8765/';
const boot=async page=>{await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready',{},{timeout:30000});};
const observe=page=>observePage(page,errors);
console.log('Chromium:',browser.version());
const shot=(page,name)=>page.screenshot({path:join(out,name+'.png')});
try{
 for(const [w,h] of [[360,740],[390,844],[768,1024],[1280,720],[1920,1080],[3840,2160]]){
  const ctx=await browser.newContext({viewport:{width:w,height:h}}),page=await ctx.newPage();await installSafePointerLock(ctx);observe(page);await boot(page);await page.waitForTimeout(300);await shot(page,'main-'+w);
  assert.equal(await page.locator('#start-screen').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  const lang=code=>page.locator('#start-language button[lang="'+code+'"]');
  assert.doesNotMatch(await page.locator('#start-screen .menu-footer').innerText(),/UI 2\.0|WebGL/u);
  assert.equal(await page.locator('#start-screen .menu-footer .fullscreen-btn').count(),1);
  assert.equal(await lang('ru').getAttribute('aria-pressed'),'true');
  await lang('en').click();
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  assert.doesNotMatch(await page.locator('#start-screen').innerText(),/[А-Яа-яЁё]/u);
  assert.equal(await lang('ru').getAttribute('aria-pressed'),'false');
  if(w===1280){
    await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
    assert.equal(await lang('en').getAttribute('aria-pressed'),'true');
    await shot(page,'quick-language');
    await page.locator('#start-screen [data-action="settings"]').click();
    assert.equal(await page.locator('[data-language]').inputValue(),'en');
    await page.keyboard.press('Escape');
  }
  await lang('ru').press('Enter');
  if(w===1280){
    // Exercise both directions without resizing the desktop or changing the user's display.
    await page.evaluate(()=>{
      let full=null;
      const event=()=>document.dispatchEvent(new Event('fullscreenchange'));
      Object.defineProperty(document,'fullscreenElement',{configurable:true,get:()=>full});
      document.documentElement.requestFullscreen=async function(){full=this;event();};
      document.exitFullscreen=async()=>{full=null;event();};
    });
    const full=page.locator('#start-screen .fullscreen-btn');
    await full.click();assert.equal((await full.innerText()).trim(),'Выйти из полного экрана');
    assert.ok(await full.locator('svg .collapse').isVisible());
    await full.press('Enter');assert.equal((await full.innerText()).trim(),'На весь экран');
    assert.ok(await full.locator('svg .expand').isVisible());
  }
  assert.equal(await page.locator('html').getAttribute('lang'),'ru');
  assert.equal(await page.locator('#start-screen .menu-footer').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await page.locator('#start-screen [data-action="settings"]').click();await page.getByLabel('Качество графики').selectOption('low');await page.getByLabel('Показывать FPS').check();await page.getByLabel('Уменьшить анимации').check();assert.equal(await page.getByLabel('Остановить кабанов').isChecked(),false);await page.getByLabel('Остановить кабанов').check();
  assert.equal(await page.locator('#menu-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),true);await shot(page,'settings-'+w);
  await page.locator('[data-language]').selectOption('en');await page.getByRole('heading',{name:'Settings',exact:true}).waitFor();await page.getByLabel('Graphics quality').waitFor();assert.equal(await page.getByLabel('Stop boars').isChecked(),true);await shot(page,'settings-en-'+w);
  assert.equal(await lang('en').getAttribute('aria-pressed'),'true');
  await page.locator('[data-language]').selectOption('ru');await page.getByRole('heading',{name:'Настройки',exact:true}).waitFor();await page.keyboard.press('Escape');
  assert.equal(await page.locator('#menu-dialog').evaluate(x=>x.open),false);
  await page.locator('#start-screen [data-action="contacts"]').click();assert.equal(await page.locator('.contact-grid a').count(),13);assert.equal(await page.getByRole('link',{name:'Email'}).getAttribute('href'),'mailto:zeter11@gmail.com');if(w===1280)await shot(page,'contacts');await page.keyboard.press('Escape');
  await page.locator('#start-screen [data-action="controls"]').click();await page.locator('[data-action="bind:up"]').click();await page.keyboard.press('KeyZ');assert.equal(await page.locator('[data-action="bind:up"]').textContent(),'Z');
  await page.locator('[data-action="bind:down"]').click();await page.keyboard.press('KeyZ');assert.match(await page.locator('#capture-status').textContent(),/уже занятая/);await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
  await page.locator('#start-screen [data-action="settings"]').click();assert.equal(await page.getByLabel('Качество графики').inputValue(),'low');assert.equal(await page.getByLabel('Показывать FPS').isChecked(),true);assert.equal(await page.getByLabel('Остановить кабанов').isChecked(),true);await page.getByLabel('Остановить кабанов').uncheck();await page.keyboard.press('Escape');
  await page.locator('#start-screen [data-action="controls"]').click();assert.equal(await page.locator('[data-action="bind:up"]').textContent(),'Z');await page.keyboard.press('Escape');
  if(w===1280){
   await page.locator('#hunt-btn').click();await page.getByRole('radio',{name:/Тяжёлая/}).check();await shot(page,'difficulty');await page.getByRole('button',{name:'Выйти на охоту'}).click();
   await page.waitForFunction(()=>document.pointerLockElement||getComputedStyle(document.getElementById('pause-screen')).display==='flex',{},{timeout:10000});
   if(await page.evaluate(()=>!!document.pointerLockElement)){await page.keyboard.down('KeyZ');await page.waitForTimeout(300);await page.keyboard.up('KeyZ');await page.evaluate(()=>document.exitPointerLock());await page.locator('#pause-screen').waitFor({state:'visible'});console.log(nativePointerLock?'Real browser pointer lock granted; movement input sent':'Simulated pointer lock granted; movement input sent (no desktop capture)');}else console.log('Browser denied pointer lock; fallback shown');
   await shot(page,'pause');await page.locator('#pause-screen [data-action="settings"]').click();assert.equal(await page.getByLabel('Сложность').isDisabled(),true);await page.keyboard.press('Escape');await page.locator('#restart-btn').click();await shot(page,'confirm-restart');await page.getByRole('button',{name:'Отмена',exact:false}).click();assert.equal(await page.locator('#pause-screen').isVisible(),true);console.log('Start/pause/difficulty lock/restart cancellation PASS');
  }
  await ctx.close();console.log(w+'x'+h+': menu/settings/language/contacts/rebind/persistence PASS');
 }
 {
  const ctx=await browser.newContext({viewport:{width:1280,height:720}});
  await ctx.addInitScript(()=>{HTMLCanvasElement.prototype.requestPointerLock=function(){return Promise.reject(new Error('QA pointer lock denial'));};});
  const page=await ctx.newPage();observe(page);await boot(page);await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.locator('#pause-screen').waitFor({state:'visible'});assert.match(await page.locator('#menu-status').textContent(),/Не удалось захватить мышь/);assert.equal(await page.evaluate(()=>!!document.pointerLockElement),false);await shot(page,'pointer-lock-denied');await ctx.close();console.log('Forced pointer lock rejection fallback PASS');
 }
 // Controlled fixture, injected only into the served response. No production test hooks.
 {
  const ctx=await browser.newContext({viewport:{width:1280,height:720}}),page=await ctx.newPage();await installSafePointerLock(ctx);observe(page);
  await page.route('**/src/game/runtime.js',async route=>{
   const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
   assert.ok(source.includes(marker));
   const hook="init();\nwindow.__menuQA={upgrade:()=>{P.level=7;gameStarted=true;document.getElementById('start-screen').style.display='none';showUpgradeMenu();},owned:()=>ownedUpgrades.length,result:()=>{gameOver=true;gamePaused=true;clearTimeout(lockTimer);lockPending=false;if(document.pointerLockElement)document.exitPointerLock();document.getElementById('pause-screen').style.display='none';P.score=12480;P.kills=82;P.level=12;P.headshots=37;P.maxCombo=9;runSeconds=1122;runContracts=6;finishDeathScreen();}};\n}";
   await route.fulfill({response,body:source.replace(marker,hook)});
  });
  await boot(page);
  assert.equal(await page.evaluate(()=>new Set(['dmg','hp','spd','reload','crit','regen','vamp','mag','loot','adr','armor','instinct','explode','berserk','radar','last','death','multi'].map(id=>ForestHunter.ui.icon(id,true))).size),18);
  // The lock lasts only 550 ms. Inspect the initial state and send an early
   // synthetic key to the real handler in the same browser task, so slow CI
   // transport/rendering cannot accidentally move the assertion past unlock.
   const initialLock=await page.evaluate(()=>{
    window.__menuQA.upgrade();
    const total=document.querySelectorAll('#uopts button').length;
    const disabled=document.querySelectorAll('#uopts button:disabled').length;
    const before=window.__menuQA.owned();
    document.dispatchEvent(new KeyboardEvent('keydown',{code:'Digit1',key:'1',bubbles:true,cancelable:true}));
    return {total,disabled,before,after:window.__menuQA.owned()};
   });
   assert.deepEqual(initialLock,{total:3,disabled:3,before:0,after:0});
   await page.locator('#uopts button:not(:disabled)').first().waitFor();
   assert.equal(await page.locator('#uopts button:not(:disabled)').count(),3);
   // Upgrade cards use PNG artwork. Inline SVG is only the error fallback.
   const icons=page.locator('#uopts button img.perk-icon');
   assert.equal(await icons.count(),3);
   const loaded=await icons.evaluateAll(async nodes=>Promise.all(nodes.map(async img=>{
     await img.decode();
     return img.complete&&img.naturalWidth>0&&img.naturalHeight>0&&img.isConnected;
   })));
   assert.deepEqual(loaded,[true,true,true]);
   console.log('Initial upgrade lock and unlock PASS',JSON.stringify(initialLock));
   await shot(page,'upgrades');await page.keyboard.press('Digit1');assert.equal(await page.evaluate(()=>window.__menuQA.owned()),1);
  await page.evaluate(()=>window.__menuQA.result());await page.locator('#death-screen').waitFor({state:'visible'});assert.equal(await page.locator('#final-score').textContent(),'12480');assert.equal(await page.locator('#final-time').textContent(),'18:42');assert.equal(await page.locator('#final-contracts').textContent(),'6');assert.equal(await page.locator('#final-new-record').isVisible(),true);await shot(page,'results');
  await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');assert.equal((await page.locator('#start-record').textContent()).replace(/\s/g,''),'12480');await page.locator('#start-screen [data-action="records"]').click();assert.match((await page.locator('#menu-dialog-body').textContent()).replace(/\s/g,''),/12480/);await shot(page,'records');await ctx.close();console.log('Controlled runtime UI fixture: 18 icons, 3 cards, initial lock, selection, results, persisted record/history PASS');
 }
 assert.deepEqual(errors,[]);console.log('Browser menu smoke PASS; no pageerror.');
 await runMastery(browser,url,out);
}catch(error){await captureBrowserFailure(browser,'menu');throw error;}finally{await browser.close();}
