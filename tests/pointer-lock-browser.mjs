import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {observePage,captureBrowserFailure,installSafePointerLock,actorQAArgs,actorRendererHook,reportActorRenderer} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:actorQAArgs(['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])});
const errors=[];
try{
 const ctx=await browser.newContext({viewport:{width:1280,height:720}});
 await installSafePointerLock(ctx,true);
 const page=await ctx.newPage();observePage(page,errors);
 if(process.env.FOREST_ACTOR_HARDWARE==='1'){
  const seed=Number(process.env.FOREST_WORLD_SEED||123456789)>>>0;
  await page.addInitScript(seed=>{Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};},seed);
  await page.route('**/src/game/runtime.js',async route=>{
   const response=await route.fetch(),lf=String.fromCharCode(10),source=(await response.text()).replaceAll(String.fromCharCode(13,10),lf),marker='init();'+lf+'}';
   assert.ok(source.includes(marker));await route.fulfill({response,body:source.replace(marker,'init();'+lf+actorRendererHook+lf+'}')});
  });
 }
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready',null,{timeout:30000});
 if(process.env.FOREST_ACTOR_HARDWARE==='1')await reportActorRenderer(page,browser);
 await page.evaluate(()=>{
  const original=Element.prototype.requestPointerLock;
  const qa=window.__lockQA={requests:0,mode:'normal',rejects:[]};
  Element.prototype.requestPointerLock=function(){
   qa.requests++;
   if(qa.mode==='deny')return Promise.reject(new Error('QA denial'));
   if(qa.mode==='pending')return new Promise((resolve,reject)=>qa.rejects.push(reject));
   return original.call(this);
  };
 });
 const snap=()=>page.evaluate(()=>({requests:window.__lockQA.requests,locked:!!document.pointerLockElement,status:document.querySelector('#menu-status').textContent,toast:document.querySelector('#menu-toast').hidden?'':document.querySelector('#menu-toast').textContent}));
 const pause=page.locator('#pause-screen'),resume=page.locator('#resume-btn');
 const active=()=>page.waitForFunction(()=>!!document.pointerLockElement&&getComputedStyle(document.querySelector('#pause-screen')).display==='none');
 const clean=async count=>{await pause.waitFor({state:'visible'});const s=await snap();assert.equal(s.requests,count);assert.equal(s.locked,false);assert.equal(s.status,'');assert.doesNotMatch(s.toast,/\u043c\u044b\u0448\u0438/);};
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'\u0412\u044b\u0439\u0442\u0438 \u043d\u0430 \u043e\u0445\u043e\u0442\u0443'}).click();await active();
 // Keydown-first path, including a held key: only the next press resumes.
 await page.keyboard.down('Escape');await clean(1);
 await page.keyboard.down('Escape');await page.keyboard.up('Escape');await clean(1);
 await page.keyboard.press('Escape');await active();assert.equal((await snap()).requests,2);
 // Browser-first event order, with the original Escape arriving in the same task.
 await page.evaluate(async()=>{document.exitPointerLock();await Promise.resolve();document.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',key:'Escape',bubbles:true,cancelable:true}));document.dispatchEvent(new KeyboardEvent('keyup',{code:'Escape',key:'Escape',bubbles:true}));});
 await clean(2);
 await page.keyboard.press('Escape');await active();assert.equal((await snap()).requests,3);
 await page.keyboard.press('Escape');await clean(3);
 await resume.focus();await page.keyboard.press('Enter');await active();assert.equal((await snap()).requests,4);
 await page.keyboard.press('Escape');await clean(4);
 // Chrome may deny Escape as an activation: resume with a visible cursor,
 // then let the first intentional click capture it without firing.
 await page.evaluate(()=>window.__lockQA.mode='deny');
 await page.keyboard.press('Escape');await pause.waitFor({state:'hidden'});
 let state=await snap();assert.equal(state.requests,5);assert.equal(state.locked,false);assert.equal(state.status,'');assert.ok(state.toast.includes('курсора'));
 const ammo=await page.locator('#cur-ammo').textContent();
 await page.evaluate(()=>window.__lockQA.mode='normal');await page.mouse.click(640,360);await active();
 assert.equal((await snap()).requests,6);assert.equal(await page.locator('#cur-ammo').textContent(),ammo);
 await page.keyboard.press('Escape');await clean(6);
 // Cancel pending requests and ignore an obsolete rejection.
 await page.evaluate(()=>window.__lockQA.mode='pending');await resume.click();
 await page.keyboard.press('Escape');await clean(7);
 await resume.click();
 await page.evaluate(()=>{window.__lockQA.rejects[0](new Error('stale'));document.dispatchEvent(new Event('pointerlockchange'));});
 await page.waitForTimeout(100);assert.equal((await snap()).status,'');assert.equal((await snap()).requests,8);
 await page.keyboard.press('Escape');await clean(8);
 // A genuine denial on the explicit resume button retains the error.
 await page.evaluate(()=>window.__lockQA.mode='deny');await resume.click();
 await page.waitForFunction(()=>document.querySelector('#menu-status').textContent.length>0);
 assert.equal((await snap()).locked,false);assert.equal((await snap()).requests,9);
 await page.evaluate(()=>window.__lockQA.mode='normal');await resume.click();await active();
 assert.equal((await snap()).status,'');assert.equal((await snap()).requests,10);
 await page.keyboard.press('Escape');await clean(10);
 assert.deepEqual(errors,[]);
 console.log('Pointer lock PASS: Escape pause/resume, held key, both event orders, Enter, Escape denial fallback, click capture without shot, cancellation, stale rejection, explicit denial and retry.');
 await ctx.close();
}catch(e){await captureBrowserFailure(browser,'pointer-lock');throw e;}finally{await browser.close();}

