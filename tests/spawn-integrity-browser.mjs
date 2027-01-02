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
const qaGround=scene.getObjectByName('forest-ground');
const qaRay=new THREE.Raycaster();
const qaColliders=()=>[..._treeColliders.map(c=>({x:c.x,z:c.z,r:1.6,kind:'tree'})),...structureBoxes.map(c=>({x:c.x,z:c.z,r:c.r,wall:c.wall,kind:'structure'}))];
// The field-site wall radius only indexes cells. Check every rotated slab,
// independently of the runtime's grid lookup and insideWall helper.
const qaClearance=(p,extra)=>qaColliders().reduce((best,c)=>{
 const dx=p.x-c.x,dz=p.z-c.z,w=c.wall;
 const gap=w?Math.max(Math.abs(dx*w.c-dz*w.s)-w.max.x,Math.abs(dz*w.c+dx*w.s)-w.max.z)-.36-extra
   :Math.hypot(dx,dz)-c.r-extra;
 return gap<best.gap?{gap,collider:c}:best;
},{gap:Infinity});
const qaPos=(x,z)=>new THREE.Vector3(x,0,z);
const qaGroundY=p=>{qaRay.set(new THREE.Vector3(p.x,10,p.z),new THREE.Vector3(0,-1,0));return qaRay.intersectObject(qaGround,false)[0].point.y;};
function qaClean(){
 for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
 boars=[];_boarMeshes=[];bossActive=false;bossBoar=null;bossSpawnPending=false;bossSpawnAt=0;
 document.getElementById('boss-wrap').style.display='none';
}
function qaCenter(p){playerObj.position.copy(p);playerObj.position.y=qaGroundY(p)+CFG.playerHeight;playerObj.updateMatrixWorld(true);}
function qaForce(n,fn){
 const saved=Math.random;let calls=0;Math.random=()=>calls++<n?0:saved();
 const start=performance.now();try{return {value:fn(),calls,ms:performance.now()-start};}finally{Math.random=saved;}
}
function qaSpawn(kind,center,forced){
 qaCenter(center);const before=boars.length;gamePaused=false;
 const run=qaForce(forced,()=>kind==='boss'?spawnBoss():kind==='initial'?spawnInitialBoars():spawnBoar());
 gamePaused=true;const created=boars.slice(before).map(b=>{const p=b.mesh.position;return {key:b.variantKey,p:p.toArray(),gap:qaClearance(p,b.isBoss?1.25:.8),distance:Math.hypot(p.x-center.x,p.z-center.z),supportError:p.y-qaGroundY(p)};});
 return {created,center:center.toArray(),calls:run.calls,ms:run.ms,pending:bossSpawnPending,active:bossActive,at:bossSpawnAt,now:runSeconds};
}
let qaTree=null,qaMargin=null;
window.__spawnQA={
 setup(){
  gamePaused=true;const initial=boars.map(b=>({key:b.variantKey,p:b.mesh.position.toArray(),gap:qaClearance(b.mesh.position,.8)}));
  qaClean();for(const w of P.weapons)w.model.visible=false;setQuality('medium',true);environment.weather().setTarget('clear',0);scene.updateMatrixWorld(true);
  for(const c of _treeColliders){
   // Keep the blocked 50 m boss candidate in the legal, distant encounter ring.
   if(c.x<225||c.x>325||Math.abs(c.z)>90)continue;
   const p=qaPos(c.x+2.6,c.z);
   if(qaClearance(p,.8).gap>.05&&qaClearance(p,1.25).gap<-.1){qaTree=c;qaMargin=p;break;}
  }
  if(!qaTree)throw Error('No actual isolated tree margin fixture');
  const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');
  return {initial,tree:{x:qaTree.x,z:qaTree.z,r:qaTree.r,h:qaTree.h},margin:qaMargin.toArray(),trees:_treeColliders.length,structures:structureBoxes.length,renderer:gl.getParameter(e?e.UNMASKED_RENDERER_WEBGL:gl.RENDERER),webgl:gl.getParameter(gl.VERSION)};
 },
 fallback(kind){
  qaClean();const dist=kind==='boss'?50:kind==='initial'?32:CFG.spawnRadiusMin,center=qaPos(qaTree.x-dist,qaTree.z);
  const r=qaSpawn(kind,center,kind==='boss'?64:kind==='initial'?144:48);
  const view=qaPos(qaTree.x,qaTree.z+8);qaCenter(view);playerObj.rotation.set(0,0,0);camera.rotation.set(-.12,0,0);scene.updateMatrixWorld(true);environment.renderFrame(camera);
  return {...r,center:center.toArray(),candidate:[qaTree.x,0,qaTree.z]};
 },
 sideView(){
  qaCenter(qaPos(qaTree.x+16,qaTree.z+4.5));playerObj.rotation.set(0,Math.PI/2,0);camera.rotation.set(-.08,0,0);scene.updateMatrixWorld(true);environment.renderFrame(camera);
 },
 contact(){
  qaClean();const cases=[];
  for(const extra of [.8,1.25])for(const offset of [-.0001,.0001]){
   const target=qaPos(qaTree.x+1.6+extra+offset,qaTree.z),center=qaPos(target.x-50,target.z);
   const r=qaForce(2,()=>findSafeSpawn(center,50,72,1,extra));const actual=r.value;
   cases.push({extra,offset,target:target.toArray(),actual:actual?.toArray(),targetGap:qaClearance(target,extra).gap,actualGap:actual?qaClearance(actual,extra).gap:null,accepted:actual?Math.hypot(actual.x-target.x,actual.z-target.z)<1e-8:false});
  }
  return cases;
 },
 startScheduler(){
  qaClean();qaCenter(qaPos(0,0));P.damageGrace=1e6;keys={};contract=null;
  spawnTimer=-1e9;structureBoxes.push({x:0,z:0,r:1000,h:5,qaBlock:true});
  scheduleBossSpawn(0);gamePaused=false;
 },
 schedulerState(){
  return {pending:bossSpawnPending,active:bossActive,at:bossSpawnAt,now:runSeconds,count:boars.filter(b=>b.isBoss&&!b.removed).length,bossUI:document.getElementById('boss-wrap').style.display};
 },
 releaseScheduler(){
  const blocked=structureBoxes.findIndex(s=>s.qaBlock);if(blocked<0)throw Error('Missing fixture blocker');structureBoxes.splice(blocked,1);
 },
 finishScheduler(){
  gamePaused=true;const state=this.schedulerState();const b=boars.find(b=>b.isBoss&&!b.removed);
  gamePaused=false;spawnBoss();gamePaused=true;
  return {...state,countAfterDuplicateCall:boars.filter(b=>b.isBoss&&!b.removed).length,gap:b?qaClearance(b.mesh.position,1.25).gap:null,supportError:b?b.mesh.position.y-qaGroundY(b.mesh.position):null};
 },
 margin(){
  qaClean();const c=qaPos(qaMargin.x-50,qaMargin.z);return {...qaSpawn('boss',c,64),candidate:qaMargin.toArray(),candidateGap:qaClearance(qaMargin,1.25)};
 },
 boundary(){
  qaClean();return qaSpawn('normal',qaPos(398,0),48);
 },
 occupied(){
  qaClean();const center=qaPos(0,0);let target=null;
  for(let z=-80;z<=80;z+=4){const p=qaPos(45,z);if(qaClearance(p,.8).gap>1){target=p;break;}}
  if(!target)throw Error('No free occupied fixture');
  const b=new Boar(target,1,false,'normal');boars.push(b);
  const c=qaPos(target.x-45,target.z);const r=qaSpawn('normal',c,48);
  return {...r,occupied:target.toArray(),separation:r.created.map(a=>Math.hypot(a.p[0]-target.x,a.p[2]-target.z))};
 },
 noSite(){
  qaClean();const wall={x:0,z:0,r:1000,h:5};structureBoxes.push(wall);
  let normal,boss;try{normal=qaSpawn('normal',qaPos(0,0),48);boss=qaSpawn('boss',qaPos(0,0),64);}finally{structureBoxes.pop();}
  const retryPending=bossSpawnPending;const retryAt=bossSpawnAt;
  // Same scheduler state transition as animate; actual spawnBoss production method.
  let retry=null;if(retryPending){runSeconds=retryAt;bossSpawnPending=false;bossSpawnAt=0;retry=qaSpawn('boss',qaPos(0,0),0);}
  return {normal,boss,retryPending,retry,finalBosses:boars.filter(b=>b.isBoss&&!b.removed).length};
 },
 sample(){
  qaClean();const saved=Math.random;let seed=987654321;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const failures=[],wallChecks=[];let total=0,nulls=0,worst=Infinity,maxMs=0;try{
  for(const [x,z] of [[0,0],[398,398],[-398,-398],[398,0],[0,-398],[50,-60]])for(const extra of [.8,1.25])for(let i=0;i<80;i++){
   const center=qaPos(x,z),min=extra===1.25?50:45,max=extra===1.25?72:110,t=performance.now();
   const p=findSafeSpawn(center,min,max,extra===1.25?32:24,extra);maxMs=Math.max(maxMs,performance.now()-t);total++;
   if(!p){nulls++;continue;}const gap=qaClearance(p,extra),distance=Math.hypot(p.x-x,p.z-z);worst=Math.min(worst,gap.gap);
   if(structureBoxes.some(c=>c.wall&&Math.hypot(p.x-c.x,p.z-c.z)<c.r+extra))
     wallChecks.push({x:p.x,z:p.z,gap:gap.gap});
   if(gap.gap<-1e-8||distance<min-1e-8||distance>max+1e-8||Math.abs(p.x)>394||Math.abs(p.z)>394)failures.push({x,z,extra,p:p.toArray(),distance,gap});
  }}finally{Math.random=saved;}
  return {total,nulls,worst,maxMs,failures,wallChecks};
 }
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook.replace('init();','init();\n'+actorRendererHook))});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);

 await reportActorRenderer(page,browser);
 const setup=await page.evaluate(()=>window.__spawnQA.setup());
 const results={setup,worldSeed};
 for(const kind of ['normal','boss','initial']){
  results[kind]=await page.evaluate(k=>window.__spawnQA.fallback(k),kind);
  await page.screenshot({path:join(out,'fallback-'+kind+'.png')});
  await page.evaluate(()=>window.__spawnQA.sideView());
  await page.screenshot({path:join(out,'side-'+kind+'.png')});
 }
 for(const k of ['margin','boundary','occupied','noSite','sample','contact'])results[k]=await page.evaluate(k=>window.__spawnQA[k](),k);
 await page.evaluate(()=>window.__spawnQA.startScheduler());
 await page.waitForFunction(()=>{const s=window.__spawnQA.schedulerState();return s.pending&&!s.active&&s.at>s.now+.5;},{},{timeout:20000});
 results.schedulerBlocked=await page.evaluate(()=>window.__spawnQA.schedulerState());
 await page.evaluate(()=>window.__spawnQA.releaseScheduler());
 await page.waitForFunction(()=>window.__spawnQA.schedulerState().active,{},{timeout:25000});
 results.schedulerRecovery=await page.evaluate(()=>window.__spawnQA.finishScheduler());
 results.errors=errors;results.browser=browser.version();
 writeFileSync(join(out,'spawn-integrity.json'),JSON.stringify(results,null,2));
 const violations=[];
 function check(ok,label){if(!ok)violations.push(label);}
 for(const [kind,min,max] of [['normal',45,185],['boss',50,72],['initial',32,185],['margin',50,72],['boundary',45,110],['occupied',45,185]]){
  const r=results[kind];check(r.created.length===(kind==='initial'?3:1),kind+' count');
  if(kind==='boss'||kind==='margin')for(const b of r.created)
   check(Math.hypot(b.p[0],b.p[2]+25)>=210,kind+' away from shop');
  if(kind==='initial'||kind==='normal'||kind==='occupied'){
   const near=Math.hypot(r.center[0],r.center[2]+25)<75;
   for(const b of r.created){
    const shopDistance=Math.hypot(b.p[0],b.p[2]+25);
    check(near?(shopDistance>=115&&b.distance>=90)||(shopDistance>=34&&shopDistance<75&&b.distance<=(kind==='initial'?54:80))
      :shopDistance>=85&&b.distance>=45&&b.distance<=110,kind+' forest distribution');
   }
  }
  for(const b of r.created)check(b.gap.gap>=-1e-8&&b.distance>=min-1e-8&&b.distance<=max+1e-8&&Math.abs(b.supportError)<=1e-5,kind+' placement '+JSON.stringify(b));
 }
 check(results.occupied.separation.every(s=>s>=6-1e-8),'occupied separation');
 check(results.noSite.normal.created.length===0,'no-site normal must not spawn');
 check(results.noSite.boss.created.length===0&&!results.noSite.boss.active&&results.noSite.retryPending&&results.noSite.boss.at>results.noSite.boss.now,'no-site boss must retry');
 check(results.noSite.retry?.created.length===1&&results.noSite.finalBosses===1,'boss recovery');
 check(results.sample.failures.length===0&&results.sample.nulls===0,'unforced sampled placements '+results.sample.failures.length);
 for(const c of results.contact)check(c.accepted===(c.offset>0)&&c.actualGap>=-1e-8,'contact '+JSON.stringify(c));
 check(results.schedulerBlocked.count===0&&results.schedulerBlocked.pending&&!results.schedulerBlocked.active,'actual RAF blocked boss');
 check(results.schedulerRecovery.count===1&&results.schedulerRecovery.countAfterDuplicateCall===1&&results.schedulerRecovery.active&&!results.schedulerRecovery.pending&&results.schedulerRecovery.bossUI==='none'&&results.schedulerRecovery.gap>=-1e-8&&Math.abs(results.schedulerRecovery.supportError)<=1e-5,'actual RAF retry and lifecycle '+JSON.stringify(results.schedulerRecovery));
 check(errors.length===0,'page errors');
 writeFileSync(join(out,'verdict.json'),JSON.stringify({violations},null,2));
 console.log(JSON.stringify({setup,normal:results.normal,boss:results.boss,initial:results.initial,margin:results.margin,boundary:results.boundary,occupied:results.occupied,noSite:results.noSite,sample:{...results.sample,failures:results.sample.failures.slice(0,3)},violations}));
 assert.deepEqual(violations,[]);
}catch(error){await captureBrowserFailure(browser,'spawn-integrity');throw error;}
finally{await browser.close();}
