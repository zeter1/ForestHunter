import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
let sourceHash,servedMode;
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
  const response=await route.fetch(),raw=process.env.FOREST_MOVEMENT_BASELINE_RUNTIME?readFileSync(process.env.FOREST_MOVEMENT_BASELINE_RUNTIME):await response.body();
  sourceHash=createHash('sha256').update(raw).digest('hex');servedMode=process.env.FOREST_MOVEMENT_BASELINE_RUNTIME?'verified-backup':'production';
  const source=raw.toString('utf8').replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=String.raw`init();
const qp=(x,z)=>new THREE.Vector3(x,0,z);
const qc=()=>[..._treeColliders.map(c=>({x:c.x,z:c.z,r:1.6,kind:'tree'})),...structureBoxes.map(({x,z,r})=>({x,z,r,kind:'structure'}))];
const extra=b=>b.isBoss?1.25:.55+Math.max(0,(b.variant?.scale||1)-1);
function gap(a,b,e,cs=qc()){
 const dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz;
 return cs.reduce((g,c)=>{const t=l?Math.max(0,Math.min(1,((c.x-a.x)*dx+(c.z-a.z)*dz)/l)):0;return Math.min(g,Math.hypot(a.x+t*dx-c.x,a.z+t*dz-c.z)-c.r-e);},Infinity);
}
function removeAll(){for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}boars=[];_boarMeshes=[];}
function make(v,p,lm=4){const b=new Boar(p,lm,v==='boss',v);boars.push(b);return b;}
function set(b,p){b.mesh.position.copy(p);b.syncGroundSupport();}
function choose(v,kind,step){
 const e=v==='boss'?1.25:.55+Math.max(0,(BOAR_VARIANTS[v]?.scale||1)-1);
 return qc().find(c=>{if(c.kind!==kind||Math.abs(c.x)>140||Math.abs(c.z)>140)return false;
 const a=qp(c.x-step/2,c.z+c.r+e-.04),b=qp(c.x+step/2,a.z);
 const others=qc().filter(x=>x.x!==c.x||x.z!==c.z);
 return gap(a,a,e)>.0001&&gap(b,b,e)>.0001&&gap(a,b,e,others)>.1&&gap(qp(c.x,c.z+c.r+e+.05),qp(c.x,c.z+c.r+e+1),e,others)>.1;
 });
}
function measure(name,b,action,expectMove=true){
 const a=b.mesh.position.clone(),e=extra(b),start=performance.now();action();const ms=performance.now()-start;
 const q=b.mesh.position.clone(),d=Math.hypot(q.x-a.x,q.z-a.z),g=gap(a,q,e),initial=gap(a,a,e);
 return {name,variant:b.variantKey,from:a.toArray(),to:q.toArray(),gap:g,initial,final:gap(q,q,e),d,ms,expectMove,supportError:q.y-environment.groundHeight(q.x,q.z),ok:g>=Math.min(0,initial)-1e-8&&Math.abs(q.x)<=198+1e-8&&Math.abs(q.z)<=198+1e-8&&(!expectMove||d>1e-5)&&Math.abs(q.y-environment.groundHeight(q.x,q.z))<1e-5};
}
window.__moveQA={
 setup(){gamePaused=true;removeAll();setQuality('medium',true);environment.weather().setTarget('clear',0);const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');return {renderer:gl.getParameter(e?e.UNMASKED_RENDERER_WEBGL:gl.RENDERER),webgl:gl.getParameter(gl.VERSION),colliders:qc().length};},
 cases(){const out=[];for(const difficulty of ['easy','normal','hard']){
 SETTINGS.diff=DIFFICULTIES[difficulty];
 for(const v of ['normal','runner','armored','rabid','boss']){
 removeAll();const b=make(v,qp(0,0));const step=chargeSpeed(b.speed,b.variantKey)*.1,e=extra(b);
 for(const kind of ['tree','structure']){
 const c=choose(v,kind,step);if(!c)throw Error('missing isolated '+kind+' '+v);
 const a=qp(c.x-step/2,c.z+c.r+e-.04);
 set(b,a);const pp=qp(a.x+20,a.z);pp.y=environment.groundHeight(pp.x,pp.z)+CFG.playerHeight;
 b.state=BS.CHARGE;b.chargeT=.4;b.chargeDir.set(1,0,0);b.chargeCooldown=4;
 out.push({...measure('charge-'+kind,b,()=>b.update(.1,pp)),difficulty,step,collider:c});
 const start=qp(c.x,c.z+c.r+e+.05);set(b,start);
 const other=make(v,qp(start.x,start.z+.15));out.push({...measure('separation-'+kind,b,()=>{separateBoars(b);b.syncGroundSupport();},false),difficulty,collider:c});other.removed=true;
 set(b,start);const pairDist=(v==='boss'?5.2:1.7*(b.variant?.scale||1))-.1/.35;
 const near=make(v,qp(start.x,start.z+pairDist));
 out.push({...measure('small-separation-'+kind,b,()=>{separateBoars(b);b.syncGroundSupport();},false),difficulty,collider:c});near.removed=true;
 set(b,qp(c.x-step/2,c.z+c.r+e+.04));out.push({...measure('clear-tangent-'+kind,b,()=>{moveBoarSafely(b,qp(1,0),step);b.syncGroundSupport();}),difficulty,step});
 }
 let edge;for(let z=-170;z<=170;z+=2){const a=qp(197.9,z);if(gap(a,qp(201,z),e)>.1){edge=a;break;}}
 if(!edge)throw Error('no clear edge');
 set(b,edge);out.push({...measure('world-edge',b,()=>{moveBoarSafely(b,qp(1,0),step);b.syncGroundSupport();}),difficulty});
 let free;for(let x=-80;x<80;x+=3){const a=qp(x,0);if(gap(qp(x-5,0),qp(x+5,0),e)>1){free=a;break;}}
 if(!free)throw Error('no free pair site');
 set(b,free);const other=make(v,free.clone());const r=measure('coincident-separation',b,()=>{separateBoars(b);b.syncGroundSupport();});out.push({...r,difficulty});other.removed=true;
 }}
 return out;},
 sample(){
  removeAll();const cs=qc(),angles=[0,.45,-.45,.9,-.9,Math.PI/2,-Math.PI/2];
  let seed=246813579;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const failures=[];let checked=0,redirected=0,blocked=0,free=0,maxError=0,minGap=Infinity;
  for(const difficulty of ['easy','normal','hard']){
   SETTINGS.diff=DIFFICULTIES[difficulty];
   for(const v of ['normal','runner','armored','rabid','boss'])for(const lm of [1,4]){
    removeAll();const b=make(v,qp(0,0),lm),e=extra(b);
    for(let i=0;i<80;i++){
     const c=cs[Math.floor(rng()*cs.length)],theta=rng()*Math.PI*2,r=c.r+e+.001+rng()*3;
     const a=qp(c.x+Math.cos(theta)*r,c.z+Math.sin(theta)*r);
     if(Math.abs(a.x)>198||Math.abs(a.z)>198||gap(a,a,e,cs)<1e-7)continue;
     const phi=rng()*Math.PI*2,dir=qp(Math.cos(phi),Math.sin(phi)),dt=[.016,.05,.1][i%3];
     const distance=(i%2?chargeSpeed(b.speed,b.variantKey):b.speed)*dt;
     let expect=a.clone(),chosen=-1;
     for(let j=0;j<angles.length;j++){
      const c=Math.cos(angles[j]),s=Math.sin(angles[j]);
      const end=qp(a.x+(dir.x*c-dir.z*s)*distance,a.z+(dir.x*s+dir.z*c)*distance);
      if(Math.abs(end.x)<=198&&Math.abs(end.z)<=198&&gap(a,end,e,cs)>=-1e-10){expect=end;chosen=j;break;}
     }
     set(b,a);const moved=moveBoarSafely(b,dir,distance);b.syncGroundSupport();
     const q=b.mesh.position,err=Math.hypot(q.x-expect.x,q.z-expect.z),g=gap(a,q,e,cs);
     checked++;maxError=Math.max(maxError,err);minGap=Math.min(minGap,g);
     if(chosen===0)free++;else if(chosen<0)blocked++;else redirected++;
     if(err>1e-8||g<-1e-8||moved!==(chosen>=0)||Math.abs(q.x)>198+1e-8||Math.abs(q.z)>198+1e-8)failures.push({v,lm,difficulty,dt,chosen,moved,err,g,a:a.toArray(),actual:q.toArray(),expect:expect.toArray()});
    }
   }
  }
  return {checked,free,redirected,blocked,maxError,minGap,failures};
 },
 dynamic(){
  removeAll();SETTINGS.diff=DIFFICULTIES.normal;
  const results=[],cs=qc(),variants=['normal','runner','armored','rabid','boss'];
  for(const v of variants){
   removeAll();const b=make(v,qp(0,0),1),e=extra(b),c=choose(v,'tree',v==='runner'?2.4:2.8);
   const p=qp(c.x,c.z+c.r+e+.04);
   const overlap=qp(c.x,c.z+c.r+e-.02);set(b,overlap);
   results.push(measure('overlap-recovery',b,()=>{moveBoarSafely(b,qp(0,1),.3);b.syncGroundSupport();}));
   set(b,p);const peer=make(v,qp(p.x+1e-8,p.z),1);results.push(measure('near-coincident',b,()=>{separateBoars(b);b.syncGroundSupport();}));peer.removed=true;
   // Actual patrol/chase methods, with no active peers or attack damage.
   let start,far;
   for(let x=-70;x<=70&&!start;x+=5)for(let z=-70;z<=70&&!start;z+=5){
    const a=qp(x,z),f=qp(x>0?x-150:x+150,z);
    if(Math.abs(f.x)<=198&&gap(a,qp(x,z+3),e,cs)>.3){start=a;far=f;}
   }
   if(!start)throw Error('no patrol site');
   far.y=environment.groundHeight(far.x,far.z)+CFG.playerHeight;
   set(b,start);b.state=BS.PATROL;b.idleT=5;b.patrolTarget=qp(start.x,start.z+10);
   results.push(measure('actual-patrol',b,()=>b.update(.05,far)));
   set(b,start);const pp=qp(start.x,start.z+20);pp.y=environment.groundHeight(pp.x,pp.z)+CFG.playerHeight;
   b.state=BS.CHASE;b.chargeCooldown=5;results.push(measure('actual-chase',b,()=>b.update(.05,pp)));
   const a1=make('normal',qp(start.x+40,start.z)),a2=make('normal',qp(start.x+45,start.z));a1.state=a2.state=BS.ATTACK;
   set(b,start);b.state=BS.CHASE;b.chargeCooldown=5;results.push(measure('actual-queue',b,()=>b.update(.05,pp)));
  }
  removeAll();const max=CFG.maxBoars+2,center=qp(0,0);let found=false;
  for(let x=-80;x<80&&!found;x+=4)for(let z=-80;z<80&&!found;z+=4){const p=qp(x,z);if(gap(p,p,1.25,cs)>5){center.copy(p);found=true;}}
  if(!found)throw Error('no crowd site');
  for(let i=0;i<max+1;i++){const v=i===max?'boss':variants[i%4],p=qp(center.x+(i%3)*.03,center.z+Math.floor(i/3)*.03);const b=make(v,p,4);b.state=BS.CHASE;b.chargeCooldown=10;}
  const pp=qp(center.x,center.z+30);pp.y=environment.groundHeight(pp.x,pp.z)+CFG.playerHeight;
  let minGap=Infinity,maxSupport=0,violations=0,observations=0;
  for(let t=0;t<20;t++)for(let i=boars.length-1;i>=0;i--){
   const b=boars[i];b.update(.05,pp);const p=b.mesh.position,g=gap(p,p,extra(b),cs),h=Math.abs(p.y-environment.groundHeight(p.x,p.z));
   minGap=Math.min(minGap,g);maxSupport=Math.max(maxSupport,h);observations++;
   if(!Number.isFinite(g)||g<-1e-8||Math.abs(p.x)>198||Math.abs(p.z)>198||h>1e-5)violations++;
  }
  return {results,crowd:{actors:max+1,observations,violations,minGap,maxSupport}};
 },
 cost(){
  removeAll();const cs=qc();let center;
  for(let x=-80;x<80&&!center;x+=4)for(let z=-80;z<80&&!center;z+=4){const p=qp(x,z);if(gap(p,p,1.25,cs)>6)center=p;}
  if(!center)throw Error('no cost site');
  const variants=['normal','runner','armored','rabid','boss'],n=CFG.maxBoars+3;
  const starts=[],dirs=[];for(let i=0;i<n;i++){starts.push(qp(center.x+(i%4)*.3,center.z+Math.floor(i/4)*.3));dirs.push(qp(Math.cos(i),Math.sin(i)));make(i===n-1?'boss':variants[i%4],starts[i],4);}
  function batch(){for(let k=0;k<200;k++){for(let i=0;i<n;i++)boars[i].mesh.position.copy(starts[i]);for(let i=n-1;i>=0;i--){moveBoarSafely(boars[i],dirs[i],.5);separateBoars(boars[i]);}}}
  for(let i=0;i<4;i++)batch();
  const values=[];for(let i=0;i<15;i++){const t=performance.now();batch();values.push((performance.now()-t)/200);}
  values.sort((a,b)=>a-b);return {actors:n,iterationsPerBatch:200,values,p50:values[7],p95:values[14],unit:'ms per batch-normalized actor-group tick; no render/support/AI'};
 },
 visual(){removeAll();const b=make('boss',qp(0,0)),e=extra(b),c=choose('boss','tree',2.8);const a=qp(c.x-1.4,c.z+c.r+e-.04);set(b,a);moveBoarSafely(b,qp(1,0),2.8);b.syncGroundSupport();playerObj.position.set(c.x-7,environment.groundHeight(c.x-7,c.z+7)+2.4,c.z+7);playerObj.rotation.set(0,0,0);camera.rotation.set(0,0,0);scene.updateMatrixWorld(true);camera.lookAt(c.x,1,c.z+1);camera.position.set(0,0,0);environment.updateEnvironmentVisuals(0);scene.updateMatrixWorld(true);environment.renderFrame(camera);return {collider:c,from:a.toArray(),to:b.mesh.position.toArray(),gap:gap(a,b.mesh.position,e)};}
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);


 const setup=await page.evaluate(()=>window.__moveQA.setup());
 const cases=await page.evaluate(()=>window.__moveQA.cases());
 const sample=await page.evaluate(()=>window.__moveQA.sample());
 const dynamic=await page.evaluate(()=>window.__moveQA.dynamic());
 const cost=await page.evaluate(()=>window.__moveQA.cost());
 const visual=await page.evaluate(()=>window.__moveQA.visual());
 await page.screenshot({path:join(out,'boss-tree.png')});
 const violations=[...cases,...dynamic.results].filter(x=>!x.ok);
 const result={worldSeed,sourceHash,servedMode,setup,cases,sample,dynamic,cost,visual,violations,errors,browser:browser.version()};
 writeFileSync(join(out,'boar-movement-integrity.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({worldSeed,setup,count:cases.length,violations:violations.map(x=>({name:x.name,variant:x.variant,difficulty:x.difficulty,gap:x.gap,d:x.d,to:x.to})),visual,errors}));
 console.log(JSON.stringify({sourceHash,servedMode,sample:{...sample,failures:sample.failures.length},dynamic:{checks:dynamic.results.length,crowd:dynamic.crowd},cost}));
 assert.equal(errors.length,0);assert.equal(violations.length,0);assert.ok(sample.checked>1000&&sample.redirected>20&&sample.free>100);assert.equal(sample.failures.length,0);assert.equal(dynamic.crowd.violations,0);
}catch(error){await captureBrowserFailure(browser,'boar-movement-integrity');throw error;}
finally{await browser.close();}
