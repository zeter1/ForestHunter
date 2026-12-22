import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock,actorQAArgs,actorRendererHook,reportActorRenderer} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:actorQAArgs(['--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader'])});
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
const qaColliders=()=>[..._treeColliders.map(c=>({x:c.x,z:c.z,r:1.6,kind:'tree'})),...structureBoxes.filter(c=>!c.wall).map(c=>({x:c.x,z:c.z,r:c.r,kind:'structure'}))];
const qaPos=(x,z)=>new THREE.Vector3(x,0,z);
const qaY=p=>{
 qaRay.set(new THREE.Vector3(p.x,10,p.z),new THREE.Vector3(0,-1,0));
 const surfaces=[qaGround,scene.getObjectByName('shore-bed')];
 if(environment.weather().winter)surfaces.push(scene.getObjectByName('frozen-sea'));
 return qaRay.intersectObjects(surfaces,true)[0]?.point.y;
};
function qaSegment(a,b,c){
 const dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz;
 const t=l?Math.max(0,Math.min(1,((c.x-a.x)*dx+(c.z-a.z)*dz)/l)):0;
 return Math.hypot(a.x+t*dx-c.x,a.z+t*dz-c.z)-c.r;
}
function qaGap(a,b,exclude=null){
 return qaColliders().filter(c=>!exclude||c.x!==exclude.x||c.z!==exclude.z).reduce((min,c)=>Math.min(min,qaSegment(a,b,c)),Infinity);
}
// Independent open-rectangle prefix oracle: split at boundary crossings,
// test each interval midpoint, rather than reuse the production slab solver.
function qaRectangles(){
 const box=(b,id,pad,place=null)=>({id,minX:b.min.x-pad,maxX:b.max.x+pad,minZ:b.min.z-pad,maxZ:b.max.z+pad,place});
 return [...shopWalls.flatMap((w,i)=>w.walk?[box(w.box,"wall-"+i,.25)]:[]),
  ...shops.flatMap((s,i)=>s.door.broken?[]:[1,-1].map(side=>box(_doorLocalBox,"door-"+i+"-"+side,.25,
    {x:s.x-side*SHOP_DOOR_WIDTH,z:s.z+arsenalPlan.front,c:Math.cos(s.door.angle),s:Math.sin(s.door.angle),side}))),
  ...structureBoxes.flatMap((w,i)=>w.wall?[box(w.wall,"site-"+i,.36,{x:w.x,z:w.z,c:w.wall.c,s:w.wall.s,side:1})]:[])];
}
function qaRectLocal(p,r){
 if(!r.place)return [p.x,p.z];
 const {x,z,c,s,side}=r.place,ox=(p.x-x)*side,oz=p.z-z;
 return [c*ox-s*oz,s*ox+c*oz];
}
function qaRectCross(a,b,r){
 const [x,z]=qaRectLocal(a,r),[bx,bz]=qaRectLocal(b,r),dx=bx-x,dz=bz-z;
 const inside=(x,z)=>x>r.minX&&x<r.maxX&&z>r.minZ&&z<r.maxZ;
 if(inside(x,z)||inside(bx,bz))return true;
 const ts=[0,1];
 for(const [v,d,edge] of [[x,dx,r.minX],[x,dx,r.maxX],[z,dz,r.minZ],[z,dz,r.maxZ]]){
  if(d!==0){const t=(edge-v)/d;if(t>0&&t<1)ts.push(t);}
 }
 ts.sort((a,b)=>a-b);
 for(let i=1;i<ts.length;i++){const t=(ts[i]+ts[i-1])*.5;if(inside(x+dx*t,z+dz*t))return true;}
 return false;
}
function qaSet(p){
 playerObj.position.copy(p);playerObj.position.y=qaY(p)+CFG.playerHeight;P.onGround=true;P.vel.y=0;keys={};playerObj.updateMatrixWorld(true);
}
function qaPick(kind){
 const walls=qaRectangles();
 return qaColliders().find(c=>c.kind===kind&&Math.abs(c.x)<100&&Math.abs(c.z)<100&&c.r<3.8&&
   [c.z,c.z+c.r+.05].every(z=>!walls.some(w=>qaRectCross(qaPos(c.x-8,z),qaPos(c.x+12,z),w)))&&
   qaGap(qaPos(c.x-8,c.z),qaPos(c.x+12,c.z),c)>.1&&qaGap(qaPos(c.x-5,c.z+c.r+.05),qaPos(c.x+5,c.z+c.r+.05),c)>.1);
}
function qaHorizontal(){
 for(let tick=0;tick<24;tick++){
  const prev=playerObj.position.clone();advanceKnockback(1/60);
  const p=playerObj.position;
  if(qaGap(prev,p)<Math.min(0,qaGap(prev,prev))-1e-8)throw Error('intermediate penetration');
  const floor=playerFloorHeight(p.x,p.z);
  if(Math.abs(floor-qaY(p)-CFG.playerHeight)>1e-5)throw Error('intermediate support');
 }
}
function qaRun(name,start,dir,power,expected,c=null){
 qaSet(start);const before=playerObj.position.clone(),intended=before.clone().addScaledVector(dir,power);
 const t=performance.now();playerKnockback(before.clone().addScaledVector(dir,-2),power,17);const ms=performance.now()-t;
 qaHorizontal();const actual=playerObj.position.clone();
 return {name,collider:c,before:before.toArray(),intended:intended.toArray(),actual:actual.toArray(),expected,initialGap:qaGap(before,before),intendedGap:qaGap(before,intended),actualGap:qaGap(before,actual),finalGap:qaGap(actual,actual),distance:Math.hypot(actual.x-before.x,actual.z-before.z),ms,velocity:P.vel.y,airborne:!P.onGround,supportError:playerFloorHeight(actual.x,actual.z)-(qaY(actual)+CFG.playerHeight)};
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
  out.push(qaRun('shore',qaPos(197,0),right,9,9));
  out.push(qaRun('world-edge',qaPos(239,0),right,9,1));
  out.push(qaRun('free',qaPos(0,0),right,3.5,3.5));
  return out;
 },
 sweepSample(){
  const colliders=qaColliders(),rectangles=qaRectangles(),lim=CFG.worldSize/2+40;
  // Sample the original centres, including the broad-phase radii of rotated site walls.
  const origins=[...colliders.filter(c=>c.kind==='tree'),...structureBoxes];
  const box={minX:-1,maxX:1,minZ:-1,maxZ:1};
  if(!qaRectCross(qaPos(-2,0),qaPos(2,0),box)||qaRectCross(qaPos(-2,1),qaPos(2,1),box)||qaRectCross(qaPos(-2,2),qaPos(2,2),box)||!qaRectCross(qaPos(0,0),qaPos(0,0),box))throw Error("rectangle oracle self-check");
  const clear=(a,b)=>colliders.reduce((min,c)=>Math.min(min,qaSegment(a,b,c)),Infinity);
  let seed=246813579;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  let checked=0,blocked=0,free=0,maxError=0,minGap=Infinity,maxMs=0,sumMs=0;const failures=[],rectStops=[],skippedWallStarts=[];
  for(let i=0;i<1200;i++){
   const c=origins[Math.floor(rng()*origins.length)],angle=rng()*Math.PI*2,r=c.r+.01+rng()*6;
   const a=qaPos(c.x+Math.cos(angle)*r,c.z+Math.sin(angle)*r);
   if(Math.abs(a.x)>lim||Math.abs(a.z)>lim||clear(a,a)<1e-6)continue;
   const theta=rng()*Math.PI*2,power=.01+rng()*8.99,d=qaPos(Math.cos(theta)*power,Math.sin(theta)*power),b=a.clone().add(d);
   const startRects=rectangles.filter(r=>qaRectCross(a,a,r));
   if(startRects.length){skippedWallStarts.push({a:a.toArray(),rects:startRects.map(r=>r.id)});continue;}
   // Independent oracle: monotonic predicate on entire segment prefix,
   // closest-point distance against the full registered collider set.
   const circleSafe=t=>{const p=a.clone().addScaledVector(d,t);return Math.abs(p.x)<=lim&&Math.abs(p.z)<=lim&&clear(a,p)>=-1e-10;};
   const safe=t=>circleSafe(t)&&!rectangles.some(r=>qaRectCross(a,a.clone().addScaledVector(d,t),r));
   const prefix=fn=>{let lo=0,hi=1;if(fn(1))return 1;for(let j=0;j<40;j++){const mid=(lo+hi)/2;if(fn(mid))lo=mid;else hi=mid;}return lo;};
   const circleLo=prefix(circleSafe),lo=prefix(safe);if(lo===1)free++;else blocked++;
   const t=performance.now();clipPlayerKnockback(a,b);const elapsed=performance.now()-t;maxMs=Math.max(maxMs,elapsed);sumMs+=elapsed;
   const error=Math.abs(a.distanceTo(b)-lo*power),gap=clear(a,b);maxError=Math.max(maxError,error);minGap=Math.min(minGap,gap);checked++;
   const rectPenetration=rectangles.some(r=>qaRectCross(a,b,r));
   if((circleLo-lo)*power>.001)rectStops.push({a:a.toArray(),b:b.toArray(),d:d.toArray(),circleExpected:circleLo*power,expected:lo*power,actual:a.distanceTo(b),error,rects:rectangles.filter(r=>qaRectCross(a,a.clone().addScaledVector(d,circleLo),r)).map(r=>r.id)});
   if(error>.001||gap<-1e-8||rectPenetration||Math.abs(b.x)>lim+1e-8||Math.abs(b.z)>lim+1e-8)failures.push({a:a.toArray(),b:b.toArray(),d:d.toArray(),error,gap,expected:lo*power,rectPenetration});
  }
  return {checked,blocked,free,maxError,minGap,maxMs,meanMs:sumMs/checked,rectangleCount:rectangles.length,rectStops,skippedWallStarts,failures};
 },
 charge(){
  const c=qaTree,p=qaPos(c.x-3,c.z);qaSet(p);P.hp=P.maxHp;P.damageGrace=0;
  const enemy=new Boar(qaPos(c.x-6,c.z),1,true);boars.push(enemy);
  enemy.state=BS.CHARGE;enemy.chargeT=.3;enemy.chargeDir.set(1,0,0);
  const initialBossGap=qaGap(enemy.mesh.position,enemy.mesh.position)-1.25,before=playerObj.position.clone(),hp=P.hp;
  enemy.update(.1,playerObj.position);
  qaHorizontal();const actual=playerObj.position.clone(),result={before:before.toArray(),actual:actual.toArray(),initialBossGap,initialPlayerGap:qaGap(before,before),actualGap:qaGap(before,actual),finalGap:qaGap(actual,actual),damage:hp-P.hp,velocity:P.vel.y,airborne:!P.onGround,supportError:playerFloorHeight(actual.x,actual.z)-qaY(actual)-CFG.playerHeight,enemy:enemy.mesh.position.toArray()};
  playerObj.rotation.set(0,-Math.PI/2,0);camera.rotation.set(-.05,0,0);scene.updateMatrixWorld(true);environment.renderFrame(camera);
  return result;
 }
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook.replace('init();','init();'+String.fromCharCode(10)+actorRendererHook))});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 if(process.env.FOREST_ACTOR_HARDWARE==='1')await reportActorRenderer(page,browser);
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
