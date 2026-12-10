import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1000,height:650},deviceScaleFactor:1});
const errors=[];observePage(page,errors);
await installSafePointerLock(page.context(),true);
const worldSeed=Number(process.env.FOREST_WORLD_SEED||123456789)>>>0;
await page.addInitScript(seed=>{Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};},worldSeed);
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=String.raw`init();
const qaGround=scene.getObjectByName('forest-ground'),qaRay=new THREE.Raycaster();
const qaColliders=()=>[..._treeColliders.map(c=>({x:c.x,z:c.z,r:1.6,kind:'tree'})),...structureBoxes.map(c=>({...c,kind:'structure'}))];
const qaPos=(x,z)=>new THREE.Vector3(x,0,z);
const qaY=p=>{qaRay.set(new THREE.Vector3(p.x,10,p.z),new THREE.Vector3(0,-1,0));return qaRay.intersectObject(qaGround,false)[0]?.point.y;};
function qaSegment(a,b,c){
 const dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz;
 const t=l?Math.max(0,Math.min(1,((c.x-a.x)*dx+(c.z-a.z)*dz)/l)):0;
 return Math.hypot(a.x+t*dx-c.x,a.z+t*dz-c.z)-c.r;
}
function qaGap(a,b,exclude=null){
 return qaColliders().filter(c=>!exclude||c.x!==exclude.x||c.z!==exclude.z).reduce((min,c)=>Math.min(min,qaSegment(a,b,c)),Infinity);
}
function qaSet(p){
 playerObj.position.copy(p);playerObj.position.y=qaY(p)+CFG.playerHeight;P.onGround=true;P.vel.y=0;keys={};playerObj.updateMatrixWorld(true);
}
function qaPick(kind){
 return qaColliders().find(c=>c.kind===kind&&Math.abs(c.x)<100&&Math.abs(c.z)<100&&c.r<3.8&&qaGap(qaPos(c.x-8,c.z),qaPos(c.x+12,c.z),c)>.1&&qaGap(qaPos(c.x-5,c.z+c.r+.05),qaPos(c.x+5,c.z+c.r+.05),c)>.1);
}
function qaRun(name,start,dir,power,expected,c=null){
 qaSet(start);const before=playerObj.position.clone(),intended=before.clone().addScaledVector(dir,power);
 const t=performance.now();playerKnockback(before.clone().addScaledVector(dir,-2),power,17);const ms=performance.now()-t;
 const actual=playerObj.position.clone();
 return {name,collider:c,before:before.toArray(),intended:intended.toArray(),actual:actual.toArray(),expected,initialGap:qaGap(before,before),intendedGap:qaGap(before,intended),actualGap:qaGap(before,actual),finalGap:qaGap(actual,actual),distance:Math.hypot(actual.x-before.x,actual.z-before.z),ms,velocity:P.vel.y,airborne:!P.onGround,supportError:actual.y-(qaY(actual)+CFG.playerHeight)};
}
let qaTree=null,qaStructure=null;
window.__knockQA={
 setup(){
  gamePaused=true;for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}boars=[];_boarMeshes=[];
  setQuality('medium',true);environment.weather().setTarget('clear',0);scene.updateMatrixWorld(true);
  qaTree=qaPick('tree');qaStructure=qaPick('structure');if(!qaTree||!qaStructure)throw Error('Missing isolated actual solid');
  const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');
  return {tree:qaTree,structure:qaStructure,renderer:gl.getParameter(e?e.UNMASKED_RENDERER_WEBGL:gl.RENDERER),webgl:gl.getParameter(gl.VERSION)};
 },
 cases(){
  const out=[],right=qaPos(1,0),left=qaPos(-1,0);
  for(const c of [qaTree,qaStructure]){
   const start=qaPos(c.x-4.5,c.z);
   out.push(qaRun(c.kind+'-cross',start,right,9,4.5-c.r,c));
   out.push(qaRun(c.kind+'-endpoint-inside',start,right,4.5,4.5-c.r,c));
   out.push(qaRun(c.kind+'-grazing',qaPos(c.x-4.5,c.z+c.r+.05),right,9,9,c));
   out.push(qaRun(c.kind+'-contact-inward',qaPos(c.x-c.r-.0002,c.z),right,5,.0002,c));
   out.push(qaRun(c.kind+'-recovery-outward',qaPos(c.x-c.r+.05,c.z),left,2,2,c));
   out.push(qaRun(c.kind+'-recovery-inward',qaPos(c.x-c.r+.05,c.z),right,9,0,c));
  }
  out.push(qaRun('world-edge',qaPos(197,0),right,9,1));
  out.push(qaRun('free',qaPos(0,0),right,3.5,3.5));
  return out;
 },
 sweepSample(){
  const colliders=qaColliders(),lim=CFG.worldSize/2-2;
  const clear=(a,b)=>colliders.reduce((min,c)=>Math.min(min,qaSegment(a,b,c)),Infinity);
  let seed=246813579;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  let checked=0,blocked=0,free=0,maxError=0,minGap=Infinity,maxMs=0,sumMs=0;const failures=[];
  for(let i=0;i<1200;i++){
   const c=colliders[Math.floor(rng()*colliders.length)],angle=rng()*Math.PI*2,r=c.r+.01+rng()*6;
   const a=qaPos(c.x+Math.cos(angle)*r,c.z+Math.sin(angle)*r);
   if(Math.abs(a.x)>lim||Math.abs(a.z)>lim||clear(a,a)<1e-6)continue;
   const theta=rng()*Math.PI*2,power=.01+rng()*8.99,d=qaPos(Math.cos(theta)*power,Math.sin(theta)*power),b=a.clone().add(d);
   // Independent oracle: monotonic predicate on entire segment prefix,
   // closest-point distance against the full registered collider set.
   const safe=t=>{const p=a.clone().addScaledVector(d,t);return Math.abs(p.x)<=lim&&Math.abs(p.z)<=lim&&clear(a,p)>=-1e-10;};
   let lo=0,hi=1;if(safe(1)){lo=1;free++;}else{blocked++;for(let j=0;j<40;j++){const mid=(lo+hi)/2;if(safe(mid))lo=mid;else hi=mid;}}
   const t=performance.now();clipPlayerKnockback(a,b);const elapsed=performance.now()-t;maxMs=Math.max(maxMs,elapsed);sumMs+=elapsed;
   const error=Math.abs(a.distanceTo(b)-lo*power),gap=clear(a,b);maxError=Math.max(maxError,error);minGap=Math.min(minGap,gap);checked++;
   if(error>.001||gap<-1e-8||Math.abs(b.x)>lim+1e-8||Math.abs(b.z)>lim+1e-8)failures.push({a:a.toArray(),b:b.toArray(),d:d.toArray(),error,gap,expected:lo*power});
  }
  return {checked,blocked,free,maxError,minGap,maxMs,meanMs:sumMs/checked,failures};
 },
 charge(){
  const c=qaTree,p=qaPos(c.x-3,c.z);qaSet(p);P.hp=P.maxHp;P.damageGrace=0;
  const enemy=new Boar(qaPos(c.x-6,c.z),1,true);boars.push(enemy);
  enemy.state=BS.CHARGE;enemy.chargeT=.3;enemy.chargeDir.set(1,0,0);
  const initialBossGap=qaGap(enemy.mesh.position,enemy.mesh.position)-1.25,before=playerObj.position.clone(),hp=P.hp;
  enemy.update(.1,playerObj.position);
  const actual=playerObj.position.clone(),result={before:before.toArray(),actual:actual.toArray(),initialBossGap,initialPlayerGap:qaGap(before,before),actualGap:qaGap(before,actual),finalGap:qaGap(actual,actual),damage:hp-P.hp,velocity:P.vel.y,airborne:!P.onGround,supportError:actual.y-qaY(actual)-CFG.playerHeight,enemy:enemy.mesh.position.toArray()};
  playerObj.rotation.set(0,-Math.PI/2,0);camera.rotation.set(-.05,0,0);scene.updateMatrixWorld(true);environment.renderFrame(camera);
  return result;
 }
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);


 const setup=await page.evaluate(()=>window.__knockQA.setup());
 const cases=await page.evaluate(()=>window.__knockQA.cases());
 const sample=await page.evaluate(()=>window.__knockQA.sweepSample());
 const charge=await page.evaluate(()=>window.__knockQA.charge());
 await page.screenshot({path:join(out,'charge-player-view.png')});
 const violations=[];for(const c of cases){
  if(Math.abs(c.distance-c.expected)>.001||c.actualGap<Math.min(0,c.initialGap)-1e-8||c.velocity!==17||!c.airborne||!Number.isFinite(c.supportError)||Math.abs(c.supportError)>1e-5)violations.push(c.name);
 }
 if(!(charge.initialBossGap>=0&&charge.initialPlayerGap>=0&&charge.actualGap>=-1e-8&&charge.damage>0&&charge.velocity===17&&charge.airborne&&Math.abs(charge.supportError)<=1e-5))violations.push('actual boss charge');
 if(sample.failures.length||sample.checked<500||sample.blocked<20||sample.free<100)violations.push('sweep oracle sample');
 if(errors.length)violations.push('page errors');
 const result={worldSeed,setup,cases,sample,charge,violations,errors,browser:browser.version()};
 writeFileSync(join(out,'knockback-integrity.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify(result));
 assert.deepEqual(violations,[]);
}catch(error){await captureBrowserFailure(browser,'knockback-integrity');throw error;}
finally{await browser.close();}
