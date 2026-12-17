import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1000,height:650},deviceScaleFactor:1});
const errors=[];observePage(page,errors);await installSafePointerLock(page.context(),true);
const seed=Number(process.env.FOREST_WORLD_SEED||123456789)>>>0;
await page.addInitScript(seed=>{Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};},seed);
let sourceHash;
try {
 await page.route('**/src/game/runtime.js',async route=>{
 const response=await route.fetch(),raw=process.env.FOREST_CHARGE_BASELINE_RUNTIME?readFileSync(process.env.FOREST_CHARGE_BASELINE_RUNTIME):await response.body();
 sourceHash=createHash('sha256').update(raw).digest('hex');
 const marker='init();\n}',source=raw.toString('utf8').replace(/\r\n/g,'\n');assert.ok(source.includes(marker));
 const hook=`init();
const qp=(x,z)=>new THREE.Vector3(x,0,z);
function clearActors(){for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}boars=[];_boarMeshes=[];}
function freeSite(){for(let x=-80;x<80;x+=4)for(let z=-80;z<80;z+=4){const p=qp(x,z);if(!isBlocked(p,11)&&_treeColliders.every(c=>Math.hypot(c.x-x,c.z-z)>12))return p;}throw Error('no free site');}
function setPlayer(p,angle){playerObj.position.copy(p);playerObj.position.y=environment.groundHeight(p.x,p.z)+CFG.playerHeight;P.knockback=null;playerObj.rotation.set(0,angle,0);camera.position.set(0,0,0);camera.rotation.set(0,0,0);P.onGround=true;P.vel.y=0;P.hp=P.maxHp=10000;P.armor=0;P.damageGrace=0;keys={};scene.updateMatrixWorld(true);}
function run(v,difficulty,dt,angle,kind,lm){
 clearActors();SETTINGS.diff=DIFFICULTIES[difficulty];const p=freeSite(),dir=qp(Math.cos(angle),Math.sin(angle));
 setPlayer(p,0);const b=new Boar(p.clone(),lm,v==='boss',v);boars.push(b);
 const range=Math.sqrt(b.attackRange*b.attackRange-CFG.playerHeight*CFG.playerHeight),step=chargeSpeed(b.speed,b.variantKey)*dt;
 const start=kind==='inside'?Math.min(range*.7,step*.6):kind==='cross'?range+step*.45:range+step+.3;
 b.mesh.position.copy(p).addScaledVector(dir,-start);b.mesh.rotation.y=Math.atan2(dir.x,dir.z);b.syncGroundSupport();
 b.state=BS.CHARGE;b.chargeT=.4;b.chargeDir.copy(dir);b.chargeCooldown=4;
 const hp=P.hp;b.update(dt,playerObj.position);
 for(let tick=0;tick<24;tick++)advanceKnockback(1/60);const displacement=playerObj.position.clone().sub(p);const signed=(b.mesh.position.x-p.x)*dir.x+(b.mesh.position.z-p.z)*dir.z;
 const push=displacement.x*dir.x+displacement.z*dir.z,damage=hp-P.hp,expected=kind!=='miss';
 return {v,difficulty,dt,angle,kind,lm,start,range,step,signed,push,damage,expectedDamage:b.damage*2.1,velocity:P.vel.y,ok:expected?(signed<0&&push>0&&Math.abs(damage-b.damage*2.1)<1e-8&&P.vel.y===(b.isBoss?17:12.5)&&Math.abs(signed+(kind==='cross'?range:start))<1e-8):(damage===0&&Math.abs(push)<1e-8&&Math.abs(signed+start-step)<1e-8)};
}
function nearPlane(b){
 scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);const m=b.visual.mesh;m.skeleton.update();
 const pos=m.geometry.attributes.position,idx=m.geometry.index,verts=[],v=new THREE.Vector3();
 for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i);m.boneTransform(i,v);v.applyMatrix4(m.matrixWorld).applyMatrix4(camera.matrixWorldInverse);verts.push(v.clone());}
 const h=camera.near*Math.tan(camera.fov*Math.PI/360),w=h*camera.aspect,near=-camera.near;
 let cuts=0,screenCuts=0;
 for(let i=0;i<idx.count;i+=3){const a=[verts[idx.getX(i)],verts[idx.getX(i+1)],verts[idx.getX(i+2)]],cross=[];
 for(let j=0;j<3;j++){const u=a[j],v=a[(j+1)%3];if((u.z<near)===(v.z<near))continue;cross.push(u.clone().lerp(v,(near-u.z)/(v.z-u.z)));}
 if(cross.length!==2)continue;cuts++;
 const a0=cross[0],a1=cross[1],dx=a1.x-a0.x,dy=a1.y-a0.y;let lo=0,hi=1;
 for(const [p,q] of [[-dx,a0.x+w],[dx,w-a0.x],[-dy,a0.y+h],[dy,h-a0.y]]){if(p===0){if(q<0){lo=1;hi=0;}}else if(p<0)lo=Math.max(lo,q/p);else hi=Math.min(hi,q/p);}
 if(lo<=hi)screenCuts++;
 }
 // A closest hit seen from its back side is evidence of an exit surface,
 // not a general inside/outside proof for this composite, open geometry.
 const exits=[],hit=new THREE.Vector3(),normal=new THREE.Vector3(),edge=new THREE.Vector3();
 for(const d of [qp(1,0),qp(-1,0),qp(0,1),qp(0,-1),new THREE.Vector3(0,1,0),new THREE.Vector3(0,-1,0)]){
  const ray=new THREE.Ray(new THREE.Vector3(),d);let best=Infinity,exit=null;
  for(let i=0;i<idx.count;i+=3){const a=verts[idx.getX(i)],b=verts[idx.getX(i+1)],c=verts[idx.getX(i+2)];
   if(ray.intersectTriangle(a,b,c,false,hit)&&hit.length()<best){best=hit.length();exit=normal.subVectors(b,a).cross(edge.subVectors(c,a)).dot(d)>0;}
  }exits.push({direction:d.toArray(),distance:Number.isFinite(best)?best:null,exit});
 }
 return {cuts,screenCuts,vertices:pos.count,triangles:idx.count/3,exits,camera:camera.getWorldPosition(new THREE.Vector3()).toArray()};
}
function obstacleCases(){
 const results=[];
 for(const v of ['normal','runner','armored','rabid','boss'])for(const difficulty of ['easy','normal','hard'])for(const kind of ['tree','structure']){
  clearActors();SETTINGS.diff=DIFFICULTIES[difficulty];const b=new Boar(qp(0,0),4,v==='boss',v);boars.push(b);
  const range=Math.sqrt(b.attackRange*b.attackRange-CFG.playerHeight*CFG.playerHeight),step=chargeSpeed(b.speed,b.variantKey)*.1;
  const start=range+step*.45,extra=boarSolidExtra(b),cs=kind==='tree'?_treeColliders.map(c=>({...c,r:TREE_MOVEMENT_RADIUS})):structureBoxes;
  let p,c;
  for(const a of cs){if(Math.abs(a.x)>140||Math.abs(a.z)>140)continue;const candidate=qp(a.x-a.r-.15,a.z),from=candidate.clone().add(qp(-start,0));
   if(!isBlocked(candidate)&&!isBlocked(from,extra)&&solidSweepFraction(from.x,from.z,step*.45,0,extra)===1&&solidSweepFraction(candidate.x,candidate.z,.149,0)===1){p=candidate;c=a;break;}}
  if(!p)throw Error('no obstacle fixture '+v+' '+kind);
  setPlayer(p,0);b.mesh.position.copy(p).add(qp(-start,0));b.mesh.rotation.y=Math.PI/2;b.syncGroundSupport();b.state=BS.CHARGE;b.chargeT=.4;b.chargeDir.set(1,0,0);b.chargeCooldown=4;
  const hp=P.hp;b.update(.1,playerObj.position);for(let tick=0;tick<24;tick++)advanceKnockback(1/60);const push=playerObj.position.x-p.x,signed=b.mesh.position.x-p.x,damage=hp-P.hp;
  const gap=Math.hypot(playerObj.position.x-c.x,playerObj.position.z-c.z)-c.r;
  results.push({v,difficulty,kind,push,signed,range,damage,gap,velocity:P.vel.y,ok:Math.abs(signed+range)<1e-8&&push>.14&&push<=.150001&&gap>=-1e-8&&Math.abs(damage-b.damage*2.1)<1e-8&&P.vel.y===(b.isBoss?17:12.5)});
 }return results;
}
function jumpCases(){const results=[];for(const v of ['normal','runner','armored','rabid','boss']){
 clearActors();const p=freeSite();setPlayer(p,0);P.onGround=false;playerObj.position.y+=4;const b=new Boar(p.clone().add(qp(-.5,0)),4,v==='boss',v);boars.push(b);b.state=BS.CHARGE;b.chargeT=.4;b.chargeDir.set(1,0,0);b.chargeCooldown=4;const hp=P.hp;b.update(.1,playerObj.position);results.push({v,damage:hp-P.hp,ok:hp===P.hp&&b.mesh.position.x>p.x&&P.vel.y===0});}return results;}
function rafCase(){
 clearActors();SETTINGS.diff=DIFFICULTIES.normal;const p=freeSite();setPlayer(p,Math.PI/2);const b=new Boar(p.clone(),4,false,'normal');boars.push(b);
 const range=Math.sqrt(b.attackRange*b.attackRange-CFG.playerHeight*CFG.playerHeight),step=chargeSpeed(b.speed,b.variantKey)*.1,start=range+step*.45;
 b.mesh.position.copy(p).add(qp(-start,0));b.mesh.rotation.y=Math.PI/2;b.syncGroundSupport();b.state=BS.CHARGE;b.chargeT=.4;b.chargeDir.set(1,0,0);b.chargeCooldown=4;
 const hp=P.hp,frame=_frameN,time=runSeconds,delta=clock.getDelta;spawnTimer=0;P.regen=0;P.damageGrace=0;keys={};gamePaused=false;
 // The actual production RAF runs one controlled, valid maximum simulation
 // step. No direct update/attack calls; not a natural-hunt acceptance test.
 clock.getDelta=()=>.1;
 return new Promise(resolve=>requestAnimationFrame(()=>{
  gamePaused=true;for(let tick=0;tick<24;tick++)advanceKnockback(1/60);clock.getDelta=delta;const signed=b.mesh.position.x-p.x,push=playerObj.position.x-p.x,damage=hp-P.hp;
  updateHUD();environment.updateEnvironmentVisuals(0);scene.updateMatrixWorld(true);environment.renderFrame(camera);
  resolve({frames:_frameN-frame,dt:runSeconds-time,start,range,signed,push,damage,velocity:P.vel.y,ok:_frameN-frame===1&&Math.abs(runSeconds-time-.1)<1e-8&&Math.abs(signed+range)<1e-8&&push>0&&Math.abs(damage-b.damage*2.1)<1e-8&&P.vel.y===12.5});
 }));
}
function cost(){
 clearActors();const p=freeSite();const b=new Boar(p.clone(),4,false,'runner');boars.push(b);const dir=qp(1,0),range=1.5;
 const run=()=>{for(let i=0;i<2000;i++){b.mesh.position.copy(p);const contact={x:p.x+(i%2?2:8),z:p.z,radius:range,hit:false};moveBoarSafely(b,dir,2,contact);}};
 for(let i=0;i<3;i++)run();const samples=[];for(let i=0;i<15;i++){const t=performance.now();run();samples.push((performance.now()-t)/2000);}samples.sort((a,b)=>a-b);
 return {samples,p50:samples[7],p95:samples[14],unit:'ms per isolated movement call, includes reset and contact allocation; no AI/render/support'};
}
window.__chargeQA={obstacleCases,jumpCases,rafCase,cost,
 setup(){gamePaused=true;clearActors();setQuality('medium',true);environment.weather().setTarget('clear',0);return {site:freeSite().toArray(),near:camera.near};},
 cases(){const a=[];for(const difficulty of ['easy','normal','hard'])for(const v of ['normal','runner','armored','rabid','boss'])for(const lm of [1,4])for(const dt of [.016,.05,.1])for(const angle of [0,Math.PI/2])for(const kind of ['inside','cross','miss'])a.push(run(v,difficulty,dt,angle,kind,lm));return a;},
 visual(){clearActors();const p=freeSite();setPlayer(p,Math.PI/2);const b=new Boar(p.clone().add(qp(-3.2,0)),1,true);boars.push(b);b.mesh.rotation.y=Math.PI/2;b.stunTimer=10;b.syncGroundSupport();
 const samples=[];for(let i=0;i<8;i++){gamePaused=false;keys={ArrowUp:true};updatePlayer(.05);updateViewMotion(.05);gamePaused=true;b.update(.05,playerObj.position);samples.push({frame:i,distance:Math.hypot(playerObj.position.x-b.mesh.position.x,playerObj.position.z-b.mesh.position.z),...nearPlane(b)});if(samples.at(-1).screenCuts>0||samples.at(-1).exits.filter(x=>x.exit===true).length>=5)break;}
 keys={};environment.updateEnvironmentVisuals(0);scene.updateMatrixWorld(true);environment.renderFrame(camera);return samples;}
};
}`;
 await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL);await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 const setup=await page.evaluate(()=>window.__chargeQA.setup());
 const cases=await page.evaluate(()=>window.__chargeQA.cases());
 const obstacles=await page.evaluate(()=>window.__chargeQA.obstacleCases());
 const jumps=await page.evaluate(()=>window.__chargeQA.jumpCases());
 const visual=await page.evaluate(()=>window.__chargeQA.visual());await page.screenshot({path:join(out,'boss-player-near-plane.png')});
 const cost=await page.evaluate(()=>window.__chargeQA.cost());
 const raf=await page.evaluate(()=>window.__chargeQA.rafCase());await page.screenshot({path:join(out,'charge-raf-player-view.png')});
 const violations=[...cases,...obstacles,...jumps,raf].filter(x=>!x.ok);const result={sourceHash,seed,setup,cases,obstacles,jumps,visual,raf,cost,violations,errors};
 writeFileSync(join(out,'actor-charge-integrity.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({sourceHash,seed,setup,count:cases.length,obstacles:obstacles.length,jumps:jumps.length,violations:violations.length,byKind:Object.fromEntries(['inside','cross','miss'].map(k=>[k,violations.filter(x=>x.kind===k).length])),examples:violations.slice(0,3),obstacleFailures:obstacles.filter(x=>!x.ok),jumpFailures:jumps.filter(x=>!x.ok),raf,cost,visual,errors}));
 assert.equal(errors.length,0);assert.equal(violations.length,0);
}catch(e){await captureBrowserFailure(browser,'actor-charge-integrity');throw e;}finally{await browser.close();}
