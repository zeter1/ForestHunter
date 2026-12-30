import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const difficulty=process.env.FOREST_NATURAL_DIFFICULTY||'normal';
const duration=Number(process.env.FOREST_NATURAL_SECONDS||180);
assert.ok(['easy','normal','hard'].includes(difficulty),'unknown natural difficulty');
assert.ok(Number.isInteger(duration)&&duration>=30&&duration<=900,'FOREST_NATURAL_SECONDS must be an integer 30..900');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const url=process.env.FOREST_URL||'http://127.0.0.1:8765/';
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const context=await browser.newContext({viewport:{width:1000,height:650}});
const page=await context.newPage(),errors=[];
await installSafePointerLock(context,true);
observePage(page,errors);
const result={browser:browser.version(),difficulty,duration,mode:'unmodified game runtime; simulated browser Pointer Lock and relative mouse input; visible HUD',observations:[],coverage:{}};
console.log('Natural diagnostic:',JSON.stringify({difficulty,duration,pointerLock:'simulated; no desktop cursor capture'}));
const snap=()=>page.evaluate(()=>{const t=s=>document.querySelector(s)?.textContent.trim();return {hp:t('#hp-text'),ammo:Number(t('#cur-ammo')),reserve:Number(t('#tot-ammo')),weapon:t('#wname'),kills:Number(t('#kcount span')),score:Number(t('#score span')),level:Number(t('#lvl span')),slots:document.querySelectorAll('.slot:not(.locked)').length,contract:t('#contract'),locked:!!document.pointerLockElement,boss:getComputedStyle(document.querySelector('#boss-wrap')).display!=='none',bossHp:document.querySelector('#boss-hp-fill').style.width,message:t('#msg'),messageVisible:Number(document.querySelector('#msg').style.opacity)>0,contractTitle:t('#contract strong'),slotTypes:[...document.querySelectorAll('.slot:not(.locked)')].map(e=>e.dataset.type),activeSlot:[...document.querySelectorAll('.slot')].findIndex(e=>e.classList.contains('active'))};});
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
  const green=(x,y)=>{const i=(y*w+x)*4,r=rgba[i],g=rgba[i+1],b=rgba[i+2];return (g>145&&g>r*1.65&&g>b*2&&r<145)||(r>185&&g>90&&g<r*.8&&b<70)||(r>190&&g<75&&b<75);};
  const dark=(x,y)=>{const i=(y*w+x)*4,r=rgba[i],g=rgba[i+1],b=rgba[i+2];return r<90&&r>g+8&&g<45&&b<45;};
  let best=null;
  for(let y=145;y<h-120;y++){
   for(let x=10;x<w-10;x++){
    if(!green(x,y))continue;
    const start=x;while(x<w-10&&green(x,y))x++;
    const len=x-start;if(len<3||len>150)continue;
    const cx=Math.round(start+len/2);
    let top=y,bottom=y;
    while(top>145&&green(cx,top-1)&&y-top<32)top--;
    while(bottom<h-121&&green(cx,bottom+1)&&bottom-y<32)bottom++;
    const thick=bottom-top+1;if(thick>Math.max(3,len*.22)&&len>15)continue;
    // The colored fill shrinks with HP. Recover the visible dark-red tail
    // before calculating the world sprite center and head offset.
    let right=x;const limit=Math.min(w-10,start+Math.max(len+2,thick*12));
    while(right<limit&&dark(right,y))right++;
    const width=right-start;if(width<6||width>150||thick>Math.max(3,width*.22))continue;
    const center=(start+right)/2;
    const score=width-Math.abs(center-w/2)*.025;
    if(!best||score>best.score)best={x:center,y:Math.min(h-100,(top+bottom)/2+width*.66),score,width,fill:len};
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
 await start();const initial=await note('start');assert.equal(initial.level,1);assert.equal(initial.kills,0);assert.equal(initial.slots,2);
 await shot('01-start');
 await page.mouse.down({button:'right'});await page.mouse.down();await page.mouse.up();await page.mouse.up({button:'right'});
 await page.waitForFunction(n=>Number(document.querySelector('#cur-ammo').textContent)<n,initial.ammo);
 const fired=await note('shot');result.coverage.shot=true;
 await page.keyboard.press('KeyR');await page.waitForFunction(n=>Number(document.querySelector('#cur-ammo').textContent)>n,fired.ammo,{timeout:15000});
 result.coverage.reload=true;await note('reloaded');
 // The unmodified map has two discoverable tactical weapons near the spawn.
 // Walk diagonally backwards/right using normal input, not a position hook.
 const side=difficulty==='easy'?'KeyA':'KeyD';
 await page.keyboard.down('KeyS');await page.keyboard.down(side);
 try{await page.waitForFunction(()=>document.querySelectorAll('.slot:not(.locked)').length>2,null,{timeout:3000});}catch{}
 finally{await page.keyboard.up(side);await page.keyboard.up('KeyS');}
 const moved=await note('after-walk');await shot('02-walk');
 result.coverage.pickup=moved.slots>initial.slots;
 if(result.coverage.pickup){result.coverage.movement=true;await page.keyboard.press('Digit3');const equipped=await note('equipped');assert.notEqual(equipped.weapon,initial.weapon);result.coverage.switch=true;
  await page.mouse.down();await page.mouse.up();await wait(300);const deployed=await note('deployed');result.coverage.deploy=deployed.ammo<equipped.ammo;
  // On easy difficulty the nearby mine is a legitimate starting weapon.
  // Leave the first mine behind while moving away and wait for its reload.
  if(difficulty==='easy'&&equipped.weapon==='Мина «Крот»'){
   await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyS');await wait(650);await page.keyboard.up('KeyS');await page.keyboard.up('ShiftLeft');
  }else await page.keyboard.press('Digit2');
 }
 await page.keyboard.press('Space');await shot('03-jump-input');
 await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyW');await wait(600);await page.keyboard.up('KeyW');await page.keyboard.up('ShiftLeft');
 await shot('04-run-input');
 // Let real AI approach, fire through the crosshair, choose any actual offered perk.
 const deadline=Date.now()+duration*1000;let last=await snap(),turnAt=0,stuckDeploy=0,nextTacticalAt=0,pitchEstimate=0;
 const turn=async(dx,dy)=>{
  const x=Math.round(dx),y=Math.round(dy);
  await page.evaluate(({x,y})=>document.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,movementX:x,movementY:y})),{x,y});
  pitchEstimate=Math.max(-1.4,Math.min(1.4,pitchEstimate-y*.002));
 };
 const retreat=async(ms,sprint=false)=>{
  if(sprint)await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyS');
  try{await wait(ms);}finally{await page.keyboard.up('KeyS');if(sprint)await page.keyboard.up('ShiftLeft');}
 };
 const aim=async(target,horizontalOnly=false)=>{
  const f=325/Math.tan(75*Math.PI/360);
  await turn(Math.atan((target.x-500)/f)/.002,horizontalOnly?pitchEstimate/.002:Math.atan((target.y-325)/f)/.002);
 };
 const tacticalIndex=state=>state.slotTypes.findIndex(name=>name==='mine'||name==='trap');
 result.strategy='visible health-bar center including dark HP tail, targeted trap/mine deployment, retreat and follow-up shots; no runtime hooks';
 result.combatActions=[];
 const switchAvailable=async state=>{
   const n=state.slotTypes.length;if(n<2)return false;
   const best=state.slotTypes.findIndex((name,i)=>i!==state.activeSlot&&/^(rifle|sniper|shotgun|smg|crossbow|bazooka)$/.test(name));
   await page.keyboard.press('Digit'+(((best>=0?best:(state.activeSlot+1)%n)+1)%10));return true;
 };
 while(Date.now()<deadline&&!await page.locator('#death-screen').isVisible()){
   if(await page.locator('#upgrade-screen').isVisible()){
     await page.locator('#uopts button:not(:disabled)').first().waitFor({timeout:10000});
     await shot('natural-upgrade-'+last.level);
     const cards=page.locator('#uopts button:not(:disabled)');
     const names=await cards.allTextContents();
     const choice=names.findIndex(n=>/Регенерация|Макс\. HP|Вампиризм|Бронежилет|Убойность/i.test(n));
     await cards.nth(choice>=0?choice:0).click();result.coverage.upgrade=true;
   }else if(await page.locator('#pause-screen').isVisible()){await page.locator('#resume-btn').click();}
   else if(await page.evaluate(()=>!!document.pointerLockElement)){
     // Aim from the game's on-screen damage-direction indicator. This only reads
     // visible HUD data and sends normal pointer-lock mouse input.
     const direction=await page.locator('#damage-arrow').evaluate(el=>({visible:el.classList.contains('show'),angle:Number(el.style.transform.match(/rotate\((-?[\d.]+)deg\)/)?.[1])}));
     const tactical=['mine','trap'].includes(last.slotTypes[last.activeSlot]);
     if(tactical){
       if(direction.visible&&Number.isFinite(direction.angle)&&Date.now()-turnAt>1000){
         await turn(direction.angle*Math.PI/180/.002,0);turnAt=Date.now();
       }
       if(last.ammo===0&&last.reserve>0)await page.keyboard.press('KeyR');
       else if(last.ammo===0||stuckDeploy>=3){await switchAvailable(last);stuckDeploy=0;}
       else{
         await page.mouse.down();await page.mouse.up();await wait(100);
         const deployed=await snap();stuckDeploy=deployed.ammo===last.ammo?stuckDeploy+1:0;
         await page.keyboard.down('ShiftLeft');await page.keyboard.down('KeyS');await wait(500);await page.keyboard.up('KeyS');await page.keyboard.up('ShiftLeft');
       }
     }else{
       if(last.ammo===0){if(last.reserve>0)await page.keyboard.press('KeyR');else await switchAvailable(last);}
       else{
         const target=await visibleTarget();
         if(target){
           const slot=tacticalIndex(last);
           if(slot>=0&&target.width>=20&&Date.now()>=nextTacticalAt){
             // Place an actual acquired deployable between player and target,
             // retreat through normal controls, and return to firearm.
             await aim(target,true);await page.keyboard.press('Digit'+((slot+1)%10));
             let equipped=await snap();
             if(equipped.ammo===0&&equipped.reserve>0){
               await page.keyboard.press('KeyR');await retreat(650,true);
               try{await page.waitForFunction(()=>Number(document.querySelector('#cur-ammo').textContent)>0,null,{timeout:2200});}catch{}
               equipped=await snap();
             }
             const acquired=await visibleTarget();
             if(acquired&&equipped.ammo>0&&!await page.locator('#death-screen').isVisible()){
               await aim(acquired,true);await page.mouse.down();await page.mouse.up();await wait(100);
               const deployed=await snap(),success=deployed.ammo<equipped.ammo;
               if(success)result.coverage.deploy=true;
               result.combatActions.push({type:'tactical',weapon:equipped.weapon,target:acquired,success,ammoBefore:equipped.ammo,ammoAfter:deployed.ammo});
             }
             await page.keyboard.press('Digit2');await retreat(650,true);nextTacticalAt=Date.now()+2600;
           }else{
             await aim(target);await wait(35);
             await page.mouse.down({button:'right'});await page.mouse.down();await page.mouse.up();await page.mouse.up({button:'right'});
             result.combatActions.push({type:'shot',target,weapon:last.weapon,ammo:last.ammo});
             if(target.width>28)await retreat(220,target.width>48);
           }
         }else if(direction.visible&&Number.isFinite(direction.angle)&&Date.now()-turnAt>500){
           await turn(direction.angle*Math.PI/180/.002,pitchEstimate/.002);turnAt=Date.now();
         }else if(Date.now()-turnAt>700){await turn(390,pitchEstimate/.002);turnAt=Date.now();}
       }
     }
   }
   await wait(150);const next=await snap();
   if(next.hp!==last.hp||next.kills!==last.kills||next.level!==last.level||next.boss!==last.boss){await note('combat-change');if(!result.coverage.damage)await shot('first-combat-change');}
   if(next.messageVisible&&/АЛЬФА-ВЕПРЬ ПОВЕРЖЕН|ALPHA BOAR DEFEATED/i.test(next.message)&&result.coverage.bossSeen&&!next.boss){
     if(!result.coverage.bossDefeated){await note('boss-defeated-message');await shot('boss-defeated');}
     result.coverage.bossDefeated=true;
   }
   if(/КОНТРАКТ ВЫПОЛНЕН|CONTRACT COMPLETE/i.test(next.contractTitle))result.coverage.contractCompleted=true;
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
   const restart=await note('restart');assert.equal(restart.kills,0);assert.equal(restart.level,1);assert.equal(restart.slots,2);assert.equal(restart.score,0);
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
