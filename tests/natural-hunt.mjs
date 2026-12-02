import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const url=process.env.FOREST_URL||'http://127.0.0.1:8765/';
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const context=await browser.newContext({viewport:{width:1000,height:650}});
const page=await context.newPage(),errors=[];
observePage(page,errors);
const difficulty=process.env.FOREST_NATURAL_DIFFICULTY||'normal';
assert.ok(['easy','normal','hard'].includes(difficulty),'unknown natural difficulty');
const result={browser:browser.version(),difficulty,mode:'unmodified-runtime, keyboard/mouse and visible HUD only',observations:[],coverage:{}};
const snap=()=>page.evaluate(()=>{const t=s=>document.querySelector(s)?.textContent.trim();return {hp:t('#hp-text'),ammo:Number(t('#cur-ammo')),reserve:Number(t('#tot-ammo')),weapon:t('#wname'),kills:Number(t('#kcount span')),score:Number(t('#score span')),level:Number(t('#lvl span')),slots:document.querySelectorAll('.slot:not(.locked)').length,contract:t('#contract'),locked:!!document.pointerLockElement,boss:getComputedStyle(document.querySelector('#boss-wrap')).display!=='none',bossHp:document.querySelector('#boss-hp-fill').style.width};});
const note=async name=>{const state=await snap();result.observations.push({name,state});console.log(name,JSON.stringify(state));return state;};
const shot=async name=>page.screenshot({path:join(out,name+'.png')});
const wait=ms=>page.waitForTimeout(ms);
// Locate a visible health bar from screenshot pixels only; no scene or runtime
// introspection. This is a best-effort visual heuristic, not a CI assertion.
async function visibleTarget(){
 const png=await page.screenshot({timeout:5000});
 return page.evaluate(async data=>{
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
  const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
  const {width:w,height:h}=bitmap;
  const canvas=new OffscreenCanvas(w,h),ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(bitmap,0,0);bitmap.close();
  const rgba=ctx.getImageData(0,0,w,h).data;
  const green=(x,y)=>{const i=(y*w+x)*4,r=rgba[i],g=rgba[i+1],b=rgba[i+2];return g>145&&g>r*1.65&&g>b*2&&r<145;};
  let best=null;
  for(let y=145;y<h-120;y++){
   for(let x=10;x<w-10;x++){
    if(!green(x,y))continue;
    const start=x;while(x<w-10&&green(x,y))x++;
    const len=x-start;if(len<6||len>150)continue;
    const cx=Math.round(start+len/2);
    let top=y,bottom=y;
    while(top>145&&green(cx,top-1)&&y-top<32)top--;
    while(bottom<h-121&&green(cx,bottom+1)&&bottom-y<32)bottom++;
    const thick=bottom-top+1;if(thick>Math.max(3,len*.22))continue;
    const score=len-Math.abs(cx-w/2)*.025;
    if(!best||score>best.score)best={x:cx,y:Math.min(h-100,(top+bottom)/2+len*.55),score,width:len};
   }
  }
  return best;
 },png.toString('base64'));
}
async function start(){await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');await page.locator('#hunt-btn').click();await page.locator('input[name="hunt-difficulty"][value="'+difficulty+'"]').check();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);}
try{
 await page.goto(url);await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#start-screen [data-action="settings"]').click();
 await page.getByLabel('Качество графики').selectOption('low');
 await page.keyboard.press('Escape');
 await start();const initial=await note('start');assert.equal(initial.level,1);assert.equal(initial.kills,0);assert.equal(initial.slots,1);
 await shot('01-start');
 await page.mouse.down();await page.mouse.up();
 await page.waitForFunction(n=>Number(document.querySelector('#cur-ammo').textContent)<n,initial.ammo);
 const fired=await note('shot');result.coverage.shot=true;
 await page.keyboard.press('KeyR');await page.waitForFunction(n=>Number(document.querySelector('#cur-ammo').textContent)>n,fired.ammo,{timeout:15000});
 result.coverage.reload=true;await note('reloaded');
 // The unmodified map has two discoverable tactical weapons near the spawn.
 // Walk diagonally backwards/right using normal input, not a position hook.
 const side=difficulty==='easy'?'KeyA':'KeyD';
 await page.keyboard.down('KeyS');await page.keyboard.down(side);
 try{await page.waitForFunction(()=>document.querySelectorAll('.slot:not(.locked)').length>1,null,{timeout:3000});}catch{}
 finally{await page.keyboard.up(side);await page.keyboard.up('KeyS');}
 const moved=await note('after-walk');await shot('02-walk');
 result.coverage.pickup=moved.slots>initial.slots;
 if(result.coverage.pickup){result.coverage.movement=true;await page.keyboard.press('Digit2');const equipped=await note('equipped');assert.notEqual(equipped.weapon,initial.weapon);result.coverage.switch=true;
  await page.mouse.down();await page.mouse.up();await wait(300);const deployed=await note('deployed');result.coverage.deploy=deployed.ammo<equipped.ammo;
  // On easy difficulty the nearby mine is a legitimate starting weapon.
  // Leave the first mine behind while moving away and wait for its reload.
  if(difficulty==='easy'&&equipped.weapon==='Мина'){
   await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyS');await wait(650);await page.keyboard.up('KeyS');await page.keyboard.up('ShiftLeft');
  }else await page.keyboard.press('Digit1');
 }
 await page.keyboard.press('Space');await shot('03-jump-input');
 await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyW');await wait(600);await page.keyboard.up('KeyW');await page.keyboard.up('ShiftLeft');
 await shot('04-run-input');
 // Let real AI approach, fire through the crosshair, choose any actual offered perk.
 const deadline=Date.now()+120000;let last=await snap(),mouseX=500,mouseY=325,turnAt=0,stuckDeploy=0;
 const turn=async(dx,dy)=>{mouseX+=Math.round(dx);mouseY+=Math.round(dy);await page.mouse.move(mouseX,mouseY);};
 await page.mouse.move(mouseX,mouseY);
 while(Date.now()<deadline&&!await page.locator('#death-screen').isVisible()){
   if(await page.locator('#upgrade-screen').isVisible()){
     await page.locator('#uopts button:not(:disabled)').first().waitFor({timeout:10000});
     await shot('natural-upgrade-'+last.level);
     await page.locator('#uopts button:not(:disabled)').first().click();result.coverage.upgrade=true;
   }else if(await page.locator('#pause-screen').isVisible()){await page.locator('#resume-btn').click();}
   else if(await page.evaluate(()=>!!document.pointerLockElement)){
     // Aim from the game's on-screen damage-direction indicator. This only reads
     // visible HUD data and sends normal pointer-lock mouse input.
     const direction=await page.locator('#damage-arrow').evaluate(el=>({visible:el.classList.contains('show'),angle:Number(el.style.transform.match(/rotate\((-?[\d.]+)deg\)/)?.[1])}));
     const tactical=last.weapon==='Мина'||last.weapon==='Капкан';
     if(tactical){
       if(direction.visible&&Number.isFinite(direction.angle)&&Date.now()-turnAt>1000){
         await turn(direction.angle*Math.PI/180/.002,0);turnAt=Date.now();
       }
       if(last.ammo===0&&last.reserve>0)await page.keyboard.press('KeyR');
       else if(last.ammo===0||stuckDeploy>=3){await page.keyboard.press(last.slots>=3?'Digit3':'Digit1');stuckDeploy=0;}
       else{
         await page.mouse.down();await page.mouse.up();await wait(100);
         const deployed=await snap();stuckDeploy=deployed.ammo===last.ammo?stuckDeploy+1:0;
         await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyS');await wait(500);await page.keyboard.up('KeyS');await page.keyboard.up('ShiftLeft');
       }
     }else{
       if(last.ammo===0){await page.keyboard.press(last.reserve>0?'KeyR':'Digit1');}
       else{
         const target=await visibleTarget();
         if(target){
           const f=325/Math.tan(75*Math.PI/360);
           await turn(Math.atan((target.x-500)/f)/.002,Math.atan((target.y-325)/f)/.002);
           await page.mouse.down();await page.mouse.up();
           // Retreat from an approaching enemy using normal movement.
           if(target.width>28){await page.keyboard.down('KeyS');await wait(200);await page.keyboard.up('KeyS');}
         }else if(direction.visible&&Number.isFinite(direction.angle)&&Date.now()-turnAt>700){
           await turn(direction.angle*Math.PI/180/.002,0);turnAt=Date.now();
         }else if(Date.now()-turnAt>1000){await turn(390,0);turnAt=Date.now();}
       }
     }
   }
   await wait(600);const next=await snap();
   if(next.hp!==last.hp||next.kills!==last.kills||next.level!==last.level||next.boss!==last.boss){await note('combat-change');if(!result.coverage.damage)await shot('first-combat-change');}
   if(last.boss&&!next.boss&&next.kills>last.kills)result.coverage.bossDefeated=true;
   if(next.boss)result.coverage.bossSeen=true;
   if(next.kills>0)result.coverage.kill=true;
   if(next.level>1)result.coverage.level=true;
   if(next.hp!==initial.hp&&Number(next.hp.match(/\d+/)?.[0])<Number(initial.hp.match(/\d+/)?.[0]))result.coverage.damage=true;
   last=next;
 }
 if(await page.locator('#death-screen').isVisible()){
   result.coverage.death=true;await shot('05-results');
   const final=await page.evaluate(()=>{const n=id=>Number(document.getElementById(id).textContent);return {score:n('final-score'),kills:n('final-kills'),level:n('final-level'),headshots:n('final-headshots'),maxCombo:n('final-combo'),contracts:n('final-contracts'),time:document.getElementById('final-time').textContent,history:JSON.parse(localStorage.getItem('forestHunterHistoryV2')),records:JSON.parse(localStorage.getItem('forestHunterDifficultyRecordsV2'))};});
   result.final=final;result.coverage.contractCompleted=final.contracts>0;console.log('Natural results',JSON.stringify(final));
   assert.equal(final.history.length,1);for(const field of ['score','kills','level','headshots','maxCombo','contracts'])assert.equal(final.history[0][field],final[field]);
   assert.equal(final.records[final.history[0].difficulty].score,final.score);
   result.coverage.persistence=true;
   await page.locator('#new-hunt-btn').click();await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
   await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
   const restart=await note('restart');assert.equal(restart.kills,0);assert.equal(restart.level,1);assert.equal(restart.slots,1);assert.equal(restart.score,0);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('forestHunterHistoryV2')).length),1);
   result.coverage.restart=true;await shot('06-restart');
 }
 if(!result.coverage.death){result.lastState=await note('time-limit');await shot('time-limit');}
 assert.deepEqual(errors,[]);
 console.log('Natural coverage',JSON.stringify(result.coverage));
 // Report gaps explicitly: random, lengthy natural hunt is not a mandatory CI suite.
 const required=['shot','reload','movement','pickup','switch','damage','kill','level','upgrade','contractCompleted','bossSeen','bossDefeated','death','persistence','restart'];
 result.missing=required.filter(k=>!result.coverage[k]);
 if(result.missing.length){console.error('Natural hunt incomplete:',result.missing.join(', '));process.exitCode=1;}
}catch(e){result.error=String(e);await captureBrowserFailure(browser,'natural');throw e;}
finally{writeFileSync(join(out,'natural-result.json'),JSON.stringify(result,null,2));await browser.close();}
