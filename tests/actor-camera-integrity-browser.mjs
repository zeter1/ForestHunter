import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {observePage,captureBrowserFailure,installSafePointerLock,actorQAArgs,actorRendererHook,reportActorRenderer} from './browser-diagnostics.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:actorQAArgs(['--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader'])});
const page=await browser.newPage({viewport:{width:1000,height:650},deviceScaleFactor:1});
const errors=[];observePage(page,errors);await installSafePointerLock(page.context(),true);
const seed=Number(process.env.FOREST_WORLD_SEED||123456789)>>>0;
await page.addInitScript(seed=>{Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};},seed);
let sourceHash;
try {
 await page.route('**/src/game/runtime.js',async route=>{
 const response=await route.fetch(),raw=process.env.FOREST_CAMERA_BASELINE_RUNTIME?readFileSync(process.env.FOREST_CAMERA_BASELINE_RUNTIME):await response.body();
 sourceHash=createHash('sha256').update(raw).digest('hex');
 const marker='init();\n}',source=raw.toString('utf8').replace(/\r\n/g,'\n');assert.ok(source.includes(marker));
 const hook=`init();
const qp=(x,z)=>new THREE.Vector3(x,0,z);
function clearActors(){for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}boars=[];_boarMeshes=[];}
function freeSite(){for(let x=-80;x<80;x+=4)for(let z=-80;z<80;z+=4){const p=qp(x,z);if(!isBlocked(p,11)&&_treeColliders.every(c=>Math.hypot(c.x-x,c.z-z)>12))return p;}throw Error('no free site');}
function setPlayer(p,angle){playerObj.position.copy(p);playerObj.position.y=environment.groundHeight(p.x,p.z)+CFG.playerHeight;P.knockback=null;playerObj.rotation.set(0,angle,0);camera.position.set(0,0,0);camera.rotation.set(0,0,0);P.onGround=true;P.vel.y=0;P.hp=P.maxHp=10000;P.armor=0;P.damageGrace=0;keys={};scene.updateMatrixWorld(true);}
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

function inspectLoft(b,feet=false){
 const m=b.visual.mesh,g=m.geometry,positions=g.attributes.position,index=g.index;
 b.mesh.updateMatrixWorld(true);playerObj.updateMatrixWorld(true);m.skeleton.update();
 // The first continuous, capped torso-neck-muzzle loft is authored as
 // 15 rings of 32 (near) or 15 (far) vertices in build-boar-assets.py.
 const count=b.visual.pose.lod==='near'?480:225,vs=[],faces=[],edges=new Map();
 const v=new THREE.Vector3(),bind=new THREE.Vector3(),inv=new THREE.Matrix4().copy(b.mesh.matrixWorld).invert();
 const yaw=b.mesh.rotation.y,c=Math.cos(yaw),s=Math.sin(yaw),scale=b.mesh.scale.x,p=b.mesh.position;
 const bounds={minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity,maxY:-Infinity};
 let outsideCandidate=0,maxCandidate=0;
 for(let i=0;i<count;i++){
  bind.fromBufferAttribute(positions,i);v.copy(bind);m.boneTransform(i,v);v.applyMatrix4(m.matrixWorld);
  if(![v.x,v.y,v.z].every(Number.isFinite))throw Error('nonfinite loft vertex');
  vs.push(v.clone());
  if(bind.z<=1.17){
   const dx=v.x-p.x,dz=v.z-p.z,x=(dx*c-dz*s)/scale,z=(dx*s+dz*c)/scale;
   bounds.minX=Math.min(bounds.minX,x);bounds.maxX=Math.max(bounds.maxX,x);
   bounds.minZ=Math.min(bounds.minZ,z);bounds.maxZ=Math.max(bounds.maxZ,z);bounds.maxY=Math.max(bounds.maxY,(v.y-p.y)/scale);
   const r=Math.min((x/.67)**2+((z+.05)/.99)**2,(x/.47)**2+((z-.87)/.49)**2);
   if(r>1)outsideCandidate++;maxCandidate=Math.max(maxCandidate,r);
  }
 }
 for(let i=0;i<index.count;i+=3){
  const a=index.getX(i),d=index.getX(i+1),e=index.getX(i+2);
  if(Math.max(a,d,e)>=count){if(Math.min(a,d,e)<count)throw Error('loft is not isolated');continue;}
  faces.push([a,d,e]);
  for(const [x,y] of [[a,d],[d,e],[e,a]]){const k=Math.min(x,y)+':'+Math.max(x,y);edges.set(k,(edges.get(k)||0)+1);}
 }
 if(!faces.length||[...edges.values()].some(n=>n!==2))throw Error('loft not closed');
 const eye=camera.getWorldPosition(new THREE.Vector3()),probes=[eye,...(feet?[.25,.5,.75,1]:[.25,.5,.75]).map(f=>playerObj.position.clone().add(new THREE.Vector3(0,-CFG.playerHeight*f,0)))];
 const hit=new THREE.Vector3(),near=new THREE.Vector3(),tri=new THREE.Triangle();
 const directions=[[.783,.311,.539],[-.263,.927,.267],[.327,-.417,.848]].map(a=>new THREE.Vector3(...a).normalize());
 const results=probes.map((probe,i)=>{
  const votes=directions.map(dir=>{
   const ray=new THREE.Ray(probe,dir),ts=[];
   for(const [a,d,e] of faces)if(ray.intersectTriangle(vs[a],vs[d],vs[e],false,hit)){const t=hit.distanceTo(probe);if(t>1e-7)ts.push(t);}
   ts.sort((a,b)=>a-b);return ts.filter((t,j)=>j===0||t-ts[j-1]>1e-6).length%2===1;
  });
  let min=Infinity;
  for(const [a,d,e] of faces){tri.set(vs[a],vs[d],vs[e]);tri.closestPointToPoint(probe,near);min=Math.min(min,near.distanceTo(probe));}
  const local=probe.clone().applyMatrix4(inv),inside=votes.filter(Boolean).length>=2;
  // Deep torso/neck penetration, not harmless terminal muzzle contact:
  // a closed-loft interior point at least 1 cm from its surface, behind
  // the authored 1.17 neck-to-muzzle section. Full muzzle hits are reported.
  return {probe:i,local:local.toArray(),votes,inside,distance:min,deep:inside&&local.z<=1.17&&min>.01};
 });
 // Independent horizontal ray at the actual eye height, from outside the
 // sampled full loft. Measure the posed surface at the eye, not the
 // maximum longitudinal extent of vertices at unrelated heights.
 const radial=eye.clone().sub(p);radial.y=0;const eyeRadius=radial.length();
 let front=null,eyeClearance=null;
 if(eyeRadius>1e-8){
  radial.multiplyScalar(1/eyeRadius);
  const from=new THREE.Vector3(p.x+radial.x*6,eye.y,p.z+radial.z*6);
  const ray=new THREE.Ray(from,radial.clone().negate());let nearest=Infinity;
  for(const [a,d,e] of faces)if(ray.intersectTriangle(vs[a],vs[d],vs[e],false,hit))nearest=Math.min(nearest,hit.distanceTo(from));
  if(nearest<Infinity){front=6-nearest;eyeClearance=eyeRadius-front;}
 }
 const dy=relativeHeight(playerObj.position)-relativeHeight(p),attackReach=Math.sqrt(Math.max(0,b.attackRange*b.attackRange-dy*dy));
 return {count,faces:faces.length,probes:results,bounds,outsideCandidate,maxCandidate,pose:{...b.visual.pose},scale,rotation:b.mesh.rotation.toArray(),root:b.mesh.position.toArray(),eye:eye.toArray(),player:playerObj.position.toArray(),eyeSection:{front,eyeRadius,eyeClearance,attackReach,conflict:front===null?null:front-attackReach}};
}

function envelopeSample(b){
 const m=b.visual.mesh,g=m.geometry,attr=g.attributes.position,index=g.index;
 b.mesh.updateMatrixWorld(true);m.skeleton.update();
 const inv=new THREE.Matrix4().copy(b.mesh.matrixWorld).invert(),p=b.mesh.position,c=Math.cos(b.mesh.rotation.y),s=Math.sin(b.mesh.rotation.y),scale=b.mesh.scale.x;
 const count=b.visual.pose.lod==='near'?480:225,vs=[],local=[],v=new THREE.Vector3(),tmp=new THREE.Vector3(),supports=Array(16).fill(-Infinity);
 let top=-Infinity,fullFront=-Infinity;
 function add(w){const dx=(w.x-p.x)/scale,dz=(w.z-p.z)/scale,x=dx*c-dz*s,z=dx*s+dz*c;top=Math.max(top,(w.y-p.y)/scale);
  for(let i=0;i<16;i++){const a=i*Math.PI/8;supports[i]=Math.max(supports[i],x*Math.sin(a)+z*Math.cos(a));}}
 for(let i=0;i<count;i++){v.fromBufferAttribute(attr,i);m.boneTransform(i,v);v.applyMatrix4(m.matrixWorld);vs.push(v.clone());local.push(tmp.copy(v).applyMatrix4(inv).z);
  const x=v.x-p.x,z=v.z-p.z;fullFront=Math.max(fullFront,(x*s+z*c)/scale);if(local[i]<=1.17)add(v);}
 for(let i=0;i<index.count;i+=3){const q=[index.getX(i),index.getX(i+1),index.getX(i+2)];if(q.some(j=>j>=count))continue;
  for(let k=0;k<3;k++){const a=q[k],d=q[(k+1)%3];if((local[a]<=1.17)===(local[d]<=1.17))continue;add(tmp.copy(vs[a]).lerp(vs[d],(1.17-local[a])/(local[d]-local[a])));}
 }
 return {supports,top,fullFront,lod:b.visual.pose.lod,rotation:b.mesh.rotation.toArray(),scale,pose:{...b.visual.pose}};
}
function measureEnvelope(){
 clearActors();const sites=[],all=[];
 for(let x=-184;x<=184;x+=8)for(let z=-184;z<=184;z+=8){
  const p=qp(x,z);if(isBlocked(p,4))continue;
  const dx=(environment.groundHeight(x+1,z)-environment.groundHeight(x-1,z))*.5,dz=(environment.groundHeight(x,z+1)-environment.groundHeight(x,z-1))*.5;
  all.push({x,z,slope:Math.hypot(dx,dz)});
 }
 all.sort((a,b)=>b.slope-a.slope);for(const q of all){if(sites.every(p=>Math.hypot(q.x-p.x,q.z-p.z)>16))sites.push(q);if(sites.length===3)break;}
 sites.push(all.at(-1));const p=freeSite();sites.push({x:p.x,z:p.z,slope:null});
 const poses=[[.05,0,'stun',false,false],[.1,10,'chase',false,false],[.1,10,'chargeWindup',false,false],[.1,10,'chargeMove',false,false],[.08,0,'attack',true,false],[.05,0,'none',false,false],[.05,0,'none',false,true],[.016,6,'chase',false,false]];
 const results=[];
 for(const v of ['boss','normal','runner','armored','rabid'])for(const site of sites)for(let yaw=0;yaw<4;yaw++){
  clearActors();const b=new Boar(qp(site.x,site.z),1,v==='boss',v);boars.push(b);
  for(let i=0;i<poses.length;i++){const [dt,speed,action,attack,hit]=poses[i];b.mesh.rotation.y=yaw*Math.PI/2+(i===7?.65:0);
   if(b.isBoss)b.mesh.scale.setScalar(2.1*(1+(i%2?.04:-.04)));b.syncGroundSupport();
   b.visual.update(dt,speed,action,attack,hit,false,i%2?250:0,'medium',0,i%3===0);
   results.push({v,site,action,dt,speed,attack,hit,...envelopeSample(b)});
  }
 }
 clearActors();return {sites,results};
}


function deepCount(q){return q.probes.filter(p=>p.deep).length;}
function chaseCase(v,difficulty,dt,outside=false){
 clearActors();SETTINGS.diff=DIFFICULTIES[difficulty];const p=freeSite(),dir=qp(1,0);setPlayer(p,Math.PI/2);
 const b=new Boar(p.clone(),4,v==='boss',v);boars.push(b);
 const range=Math.sqrt(b.attackRange*b.attackRange-CFG.playerHeight*CFG.playerHeight),start=outside?4.5:range+.05;
 b.mesh.position.copy(p).addScaledVector(dir,-start);b.mesh.rotation.y=Math.PI/2;b.syncGroundSupport();b.state=BS.CHASE;b.chargeCooldown=10;
 const initial=outside?inspectLoft(b):null;const hp=P.hp,samples=[];let entered=false;
 for(let i=0;i<Math.ceil(1.2/dt)&&P.hp===hp;i++){
  const prev=b.mesh.position.clone();b.update(dt,playerObj.position);entered||=b.state===BS.ATTACK;
  const geometry=inspectLoft(b);samples.push({frame:i,state:b.state,attackCooldown:b.attackCooldown,delta:b.mesh.position.clone().sub(prev).toArray(),distance:Math.hypot(playerObj.position.x-b.mesh.position.x,playerObj.position.z-b.mesh.position.z),...geometry,...(outside?{near:nearPlane(b)}:{})});
 }
 for(let tick=0;tick<24;tick++)advanceKnockback(1/60);const damage=hp-P.hp,push=playerObj.position.x-p.x;
 return {v,difficulty,dt,start,range,entered,damage,expectedDamage:b.damage,push,expectedPush:b.isBoss?7:5,velocity:P.vel.y,expectedVelocity:b.isBoss?15:10.5,samples,initial,
  ok:entered&&Math.abs(damage-b.damage)<1e-7&&Math.abs(push-(b.isBoss?7:5))<1e-7&&P.vel.y===(b.isBoss?15:10.5)};
}
function reciprocalCases(){
 const results=[];
 for(const v of ['boss','normal','runner','armored','rabid']){
  clearActors();SETTINGS.diff=DIFFICULTIES.normal;const p=freeSite(),out=qp(1,0);
  const b=new Boar(p.clone(),1,v==='boss',v);boars.push(b);b.mesh.rotation.y=Math.PI/2;b.stunTimer=10;b.syncGroundSupport();
  const start=p.clone().addScaledVector(out,-4.5);setPlayer(start,-Math.PI/2);b.update(.05,playerObj.position);
  const from=playerObj.position.clone(),source=from.clone().addScaledVector(out,-1);
  playerKnockback(source,9,12.5);for(let tick=0;tick<24;tick++)advanceKnockback(1/60);const to=playerObj.position.clone(),dist=Math.hypot(to.x-from.x,to.z-from.z),path=[];
  for(let i=0,n=Math.max(1,Math.ceil(dist/.15));i<=n;i++){
   playerObj.position.copy(from).lerp(to,i/n);playerObj.position.y=environment.groundHeight(playerObj.position.x,playerObj.position.z)+CFG.playerHeight;
   const q=inspectLoft(b);path.push({t:i/n,point:playerObj.position.toArray(),deep:deepCount(q),eye:q.probes[0]});
  }
  playerObj.position.copy(to);results.push({kind:'knockback-through-actor',v,from:from.toArray(),to:to.toArray(),dist,velocity:P.vel.y,path,deep:path.reduce((n,q)=>n+q.deep,0),ok:P.vel.y===12.5&&dist>0});
  clearActors();setPlayer(p,Math.PI/2);
  const a=new Boar(p.clone(),1,v==='boss',v);boars.push(a);const scale=a.isBoss?2.1*1.04:a.variant.scale;
  a.mesh.position.copy(p).addScaledVector(out,-1.5*scale);a.mesh.rotation.y=Math.PI/2;a.syncGroundSupport();a.state=BS.IDLE;a.idleT=5;
  const other=new Boar(a.mesh.position.clone().addScaledVector(out,-.1),1,v==='boss',v);boars.push(other);other.syncGroundSupport();
  const before=inspectLoft(a);a.update(.1,playerObj.position);const after=inspectLoft(a);
  results.push({kind:'separation-toward-player',v,before,after,deep:deepCount(after),ok:deepCount(before)===0});
  clearActors();setPlayer(p,Math.PI/2);const t=new Boar(p.clone(),1,v==='boss',v);boars.push(t);
  const side={boss:1.65,normal:.70,runner:.55,armored:.95,rabid:.72}[v];
  t.mesh.position.copy(p).addScaledVector(out,-side);t.mesh.rotation.y=0;t.syncGroundSupport();
  t.state=BS.CHARGE;t.chargeT=.9;t.chargeCooldown=4;t.chargeDir.copy(out);
  const pre=inspectLoft(t);t.update(.05,playerObj.position);const post=inspectLoft(t);
  setPlayer(p.clone().addScaledVector(out,4),Math.PI/2);t.update(.05,playerObj.position);
  results.push({kind:'turn-in-place-and-release',v,pre,post,releaseYaw:t.mesh.rotation.y,deep:deepCount(post),ok:deepCount(pre)===0&&Math.abs(t.mesh.rotation.y-Math.PI/2)<1e-7});
 }
 return results;
}
function worldWalk(){
 clearActors();const r=TREE_MOVEMENT_RADIUS,step=CFG.runSpeed*.1,half=step*.5,zOff=r-.02;
 const cs=[..._treeColliders.map(c=>({x:c.x,z:c.z,r})),...structureBoxes];
 let c,a;
 for(const t of _treeColliders){
  if(Math.abs(t.x)>140||Math.abs(t.z)>140)continue;
  const p=qp(t.x-half,t.z+zOff),q=qp(t.x+half,t.z+zOff);
  if(isBlocked(p)||isBlocked(q))continue;
  if(cs.some(k=>(k.x!==t.x||k.z!==t.z)&&Math.hypot(Math.max(0,Math.abs(k.x-t.x)-half),k.z-p.z)<k.r+.05))continue;
  c=t;a=p;break;
 }
 if(!c)throw Error('missing isolated tree chord');
 setPlayer(a,-Math.PI/2);P.aiming=false;P.spdBonus=0;P.adrenaline=false;
 gamePaused=false;keys={ArrowUp:true,ShiftLeft:true};updatePlayer(.1);gamePaused=true;keys={};
 const q=playerObj.position.clone(),actual=q.x-a.x,expected=half-Math.sqrt(r*r-zOff*zOff)-1e-4;
 const minGap=Math.hypot(Math.max(0,Math.min(Math.abs(a.x-c.x),Math.abs(q.x-c.x))*(q.x<c.x?1:0)),zOff)-r;
 return {kind:'world-tree-chord',from:a.toArray(),to:q.toArray(),collider:{x:c.x,z:c.z,r},actual,expected,minGap,ok:Math.abs(actual-expected)<1e-6&&minGap>=-1e-8};
}
function lifecycleCases(){
 const out=[];
 for(const kind of ['high-jump','dying']){
  clearActors();const p=freeSite(),b=new Boar(p.clone(),1,true);boars.push(b);b.mesh.rotation.y=Math.PI/2;b.syncGroundSupport();b.stunTimer=10;
  setPlayer(p.clone().add(qp(-3.2,0)),-Math.PI/2);P.aiming=false;P.spdBonus=0;P.adrenaline=false;
  if(kind==='high-jump'){playerObj.position.y+=4;P.onGround=false;}else b.dying=true;
  const before=playerObj.position.clone();gamePaused=false;keys={ArrowUp:true,ShiftLeft:true};updatePlayer(.1);gamePaused=true;keys={};
  const displacement=playerObj.position.x-before.x;out.push({kind,displacement,expected:CFG.runSpeed*.1,ok:Math.abs(displacement-CFG.runSpeed*.1)<1e-7});
 }
 return out;
}
function coreRaf(){
 clearActors();SETTINGS.diff=DIFFICULTIES.normal;const p=freeSite();setPlayer(p,Math.PI/2);P.aiming=false;P.spdBonus=0;P.adrenaline=false;
 const b=new Boar(p.clone().add(qp(-3.2,0)),1,true);boars.push(b);b.mesh.rotation.y=Math.PI/2;b.stunTimer=10;b.syncGroundSupport();
 const frame=_frameN,time=runSeconds,delta=clock.getDelta;spawnTimer=0;P.regen=0;keys={ArrowUp:true,ShiftLeft:true};gamePaused=false;clock.getDelta=()=>.1;
 return new Promise(resolve=>requestAnimationFrame(()=>{
  gamePaused=true;clock.getDelta=delta;keys={};const q=inspectLoft(b),near=nearPlane(b);
  updateHUD();environment.updateEnvironmentVisuals(0);scene.updateMatrixWorld(true);environment.renderFrame(camera);
  resolve({frames:_frameN-frame,dt:runSeconds-time,distance:Math.hypot(playerObj.position.x-b.mesh.position.x,playerObj.position.z-b.mesh.position.z),geometry:q,near,deep:deepCount(q),ok:_frameN-frame===1&&Math.abs(runSeconds-time-.1)<1e-8});
 }));
}
function contactCost(){
 clearActors();const p=freeSite();setPlayer(p,Math.PI/2);P.aiming=false;P.spdBonus=0;P.adrenaline=false;P.regen=0;
 const starts=[],dirs=[],variants=['normal','runner','armored','rabid','boss'];
 for(let i=0;i<11;i++){const q=p.clone().add(qp((i%4-1.5)*2.1,(Math.floor(i/4)-1)*2.3));const v=variants[i%5],b=new Boar(q,1,v==='boss',v);boars.push(b);starts.push(b.mesh.position.clone());dirs.push(qp(Math.sin(i+.4),Math.cos(i+.4)));}
 const playerStarts=[p.clone().add(qp(4,0)),p.clone().add(qp(1.5,.4))];for(const q of playerStarts)q.y=environment.groundHeight(q.x,q.z)+CFG.playerHeight;
 function playerBatch(){gamePaused=false;keys={ArrowUp:true};for(let k=0;k<2000;k++){playerObj.position.copy(playerStarts[k%2]);P.onGround=true;P.vel.y=0;P.stepTimer=0;updatePlayer(.05);}gamePaused=true;keys={};}
 function groupBatch(){for(let k=0;k<250;k++){for(let i=0;i<11;i++){boars[i].mesh.position.copy(starts[i]);boars[i].mesh.rotation.y=0;}for(let i=10;i>=0;i--){moveBoarSafely(boars[i],dirs[i],.5,null,playerObj.position);separateBoars(boars[i],playerObj.position);}}}
 function bench(fn,n){for(let i=0;i<3;i++)fn();const samples=[];for(let i=0;i<21;i++){const t=performance.now();fn();samples.push((performance.now()-t)/n);}const s=[...samples].sort((a,b)=>a-b);return {samples,p50:s[10],p95:s[19],p99:s[20]};}
 const player=bench(playerBatch,2000);playerObj.position.copy(playerStarts[1]);
 return {actors:11,player,group:bench(groupBatch,250),unit:'ms per updatePlayer or 11-actor move/separation batch; reset included; no rendering, full AI or support for group'};
}


function kernelCases(){
 if(typeof BOAR_CONTACT_SHAPES==='undefined')return {skipped:true,reason:'B0 has no actor contact kernel'};
 clearActors();const p=freeSite(),samples=[],failures=[];
 let seed=2178371;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const cross=(a,b)=>a[0]*b[1]-a[1]*b[0],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],add=(a,b,t)=>[a[0]+b[0]*t,a[1]+b[1]*t];
 for(const v of ['boss','normal','runner','armored','rabid']){
  clearActors();const b=new Boar(p.clone(),1,v==='boss',v);boars.push(b);const scale=b.isBoss?2.1*1.04:b.variant.scale;
  const shape=BOAR_CONTACT_SHAPES[v],ns=Array.from({length:16},(_,i)=>[Math.sin(i*Math.PI/8),Math.cos(i*Math.PI/8),shape.s[Math.min(i,16-i)]]);
  const poly=[];
  for(let i=0;i<16;i++)for(let j=i+1;j<16;j++){
   const a=ns[i],d=ns[j],det=cross(a,d);if(Math.abs(det)<1e-9)continue;
   const q=[(a[2]*d[1]-d[2]*a[1])/det,(a[0]*d[2]-d[0]*a[2])/det];
   if(ns.every(n=>q[0]*n[0]+q[1]*n[1]<=n[2]+1e-8)&&poly.every(r=>Math.hypot(q[0]-r[0],q[1]-r[1])>1e-8))poly.push(q);
  }
  poly.sort((a,b)=>Math.atan2(a[1],a[0])-Math.atan2(b[1],b[0]));
  const radius=Math.max(...poly.map(q=>Math.hypot(...q)))*scale,reach=Math.sqrt(b.attackRange*b.attackRange-CFG.playerHeight*CFG.playerHeight);
  if(radius>=reach)failures.push({v,kind:'attack-reach',radius,reach});
  function signed(q){
   let inside=false,near=Infinity;
   for(let i=0;i<poly.length;i++){
    const a=poly[i],d=poly[(i+1)%poly.length],e=sub(d,a),f=sub(q,a),len=e[0]*e[0]+e[1]*e[1];
    const t=Math.max(0,Math.min(1,(f[0]*e[0]+f[1]*e[1])/len));
    near=Math.min(near,Math.hypot(f[0]-t*e[0],f[1]-t*e[1]));
    if((a[1]>q[1])!==(d[1]>q[1])&&q[0]<(d[0]-a[0])*(q[1]-a[1])/(d[1]-a[1])+a[0])inside=!inside;
   }
   return near<1e-10?0:(inside?-near:near);
  }
  function oracle(a,d){
   const delta=sub(d,a),len=Math.hypot(...delta),initial=signed(a);
   if(len===0)return 1;
   if(initial<-1e-9)return signed(add(a,delta,1e-5))<initial-1e-10?0:1;
   const ts=[0,1];
   for(let i=0;i<poly.length;i++){
    const u=poly[i],edge=sub(poly[(i+1)%poly.length],u),w=sub(u,a),den=cross(delta,edge);
    if(Math.abs(den)<1e-12)continue;
    const t=cross(w,edge)/den,k=cross(w,delta)/den;
    if(t>0&&t<1&&k>=-1e-9&&k<=1+1e-9)ts.push(t);
   }
   ts.sort((a,b)=>a-b);
   for(let i=1;i<ts.length;i++)if(ts[i]-ts[i-1]>1e-10&&signed(add(a,delta,(ts[i]+ts[i-1])*.5))<-1e-9)return Math.max(0,ts[i-1]-1e-4/(len*scale));
   return 1;
  }
  function run(a,d,kind){
   const yaw=rng()*Math.PI*2,c=Math.cos(yaw),s=Math.sin(yaw);
   b.mesh.rotation.y=yaw;b.syncGroundSupport();
   const w=q=>qp(p.x+(q[0]*c+q[1]*s)*scale,p.z+(-q[0]*s+q[1]*c)*scale);
   const from=w(a),to=w(d);from.y=b.mesh.position.y+CFG.playerHeight;
   const actual=boarContactFraction(b,from,to.x-from.x,to.z-from.z,yaw),expected=oracle(a,d);
   const row={v,kind,a,d,yaw,initial:signed(a),actual,expected,radius,reach};
   samples.push(row);if(Math.abs(actual-expected)>2e-7)failures.push(row);
  }
  for(let i=0;i<700;i++){const a=[rng()*4-2,rng()*4-2],d=[rng()*4-2,rng()*4-2];run(a,d,'random');}
  for(let i=0;i<poly.length;i++){
   const a=poly[i],d=poly[(i+1)%poly.length],e=sub(d,a),mid=add(a,e,.5),n=[e[1],-e[0]],l=Math.hypot(...n);n[0]/=l;n[1]/=l;
   run(add(a,e,-.2),add(d,e,.2),'tangent');
   run(add(mid,n,.0002),add(mid,n,.4),'retreat');
   run(add(mid,n,-.0002),add(mid,n,-.4),'initial-overlap-deepen');
   run(add(mid,n,-.0002),add(mid,n,.4),'initial-overlap-recover');
  }
 }
 clearActors();return {count:samples.length,failures,samples};
}

function poseReachCases(){
 clearActors();const sites=[freeSite()];let steep=null,flat=null;
 for(let x=-160;x<=160;x+=8)for(let z=-160;z<=160;z+=8){
  const q=qp(x,z);if(isBlocked(q,8))continue;
  const dx=(environment.groundHeight(x+.5,z)-environment.groundHeight(x-.5,z)),dz=(environment.groundHeight(x,z+.5)-environment.groundHeight(x,z-.5));
  const grade=Math.hypot(dx,dz);
  if(!steep||grade>steep.grade)steep={q,grade};if(!flat||grade<flat.grade)flat={q,grade};
 }
 if(steep)sites.push(steep.q);if(flat)sites.push(flat.q);
 const results=[];
 for(const site of sites)for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2])for(const scale of [2.016,2.184])for(const lod of ['near','far']){
  clearActors();const b=new Boar(site.clone(),1,true);boars.push(b);b.mesh.rotation.y=yaw;b.mesh.scale.setScalar(scale);b.syncGroundSupport();
  const reach=Math.sqrt(b.attackRange*b.attackRange-CFG.playerHeight*CFG.playerHeight),dir=qp(Math.sin(yaw),Math.cos(yaw));
  setPlayer(site.clone().addScaledVector(dir,reach),yaw);
  for(const [dt,speed,action,attack,hit] of [[.05,0,'stun',false,false],[.1,10,'chase',false,false],[.08,0,'attack',true,false],[.05,0,'none',false,false],[.05,0,'none',false,true]]){
   b.visual.update(dt,speed,action,attack,hit,false,lod==='near'?0:250,'medium',0,false);
   const geometry=inspectLoft(b),near=nearPlane(b);
   results.push({site:site.toArray(),yaw,scale,lod,dt,speed,action,attack,hit,geometry,near});
  }
 }
 clearActors();return results;
}
function landingCases(){
 const results=[];
 for(const v of ['boss','normal']){
  clearActors();const site=freeSite(),b=new Boar(site.clone(),1,v==='boss',v);boars.push(b);b.mesh.rotation.y=Math.PI/2;b.stunTimer=10;b.syncGroundSupport();
  setPlayer(site,Math.PI/2);playerObj.position.y+=b.isBoss?3.7:1.75;P.onGround=false;P.vel.y=-1;
  const initial=inspectLoft(b),samples=[];
  for(let i=0;i<20&&!P.onGround;i++){
   gamePaused=false;keys={};updatePlayer(.1);updateViewMotion(.1);gamePaused=true;b.update(.1,playerObj.position);
   samples.push({frame:i,onGround:P.onGround,velocity:P.vel.y,...inspectLoft(b),near:nearPlane(b)});
  }
  results.push({v,initial,samples,landed:P.onGround});
 }
 clearActors();return results;
}
// Independent closed-loft triangle/ray observations, including feet. Every
// updatePlayer and actor update is measured separately; old probes unchanged.
function verticalCase(v,dt,lod,mode,captureFrame=-1){
 clearActors();const site=freeSite(),yaw=Math.PI/2,b=new Boar(site.clone(),1,v==='boss',v);boars.push(b);
 b.mesh.rotation.y=yaw;b.syncGroundSupport();const scale=b.mesh.scale.x;
 const start=site.clone();
 if(mode==='side')start.z+=.18*scale;
 if(mode==='rear')start.x-=.40*scale;
 if(mode==='front')start.x+=.85*scale;
 if(mode==='moving')start.z+=.22*scale;
 setPlayer(start,yaw);camera.rotation.x=-.65;P.aiming=false;P.spdBonus=0;P.adrenaline=false;P.regen=0;viewBobTime=viewBobX=viewBobY=0;
 playerObj.position.y=b.mesh.position.y+CFG.playerHeight+(b.isBoss?3.7:Math.max(1.75,2*scale));
 P.onGround=false;P.vel.y=-1;jumpQueued=false;
 b.stunTimer=mode==='moving'?0:10;b.state=BS.CHASE;b.chargeCooldown=10;
 const obs=()=>{
  b.visual.setLod(lod==='near'?0:250,'medium',0);const g=inspectLoft(b,true);
  return {player:g.player,root:g.root,lod:g.pose.lod,probes:g.probes,
   core:g.probes.filter(p=>p.deep).length,inside:g.probes.filter(p=>p.inside&&p.distance>.01).length,
   ground:environment.groundHeight(playerObj.position.x,playerObj.position.z)+CFG.playerHeight,
   onGround:P.onGround,velocity:P.vel.y,hp:P.hp,blocked:isBlocked(playerObj.position)};
 };
 const initial=obs(),samples=[];let landed=false,damaged=false,rendered=false;
 for(let i=0;i<Math.ceil(3/dt);i++){
  const before=playerObj.position.clone(),vy=P.vel.y;
  if(i===2)jumpQueued=true;
  gamePaused=false;keys={};updatePlayer(dt);updateViewMotion(dt);gamePaused=true;
  const after=obs(),worldSweep=solidSweepFraction(before.x,before.z,after.player[0]-before.x,after.player[2]-before.z);
  b.update(dt,playerObj.position);
  const post=obs();
  const step=Math.hypot(after.player[0]-before.x,after.player[2]-before.z);
  const valid=after.player[1]<=before.y+1e-8&&step<=Math.max(0,-vy*dt)+1e-8&&
   worldSweep>=1-1e-8&&!after.blocked&&!post.blocked&&(!after.onGround||Math.abs(after.player[1]-after.ground)<1e-7)&&
   (after.onGround||after.velocity<=0);
  samples.push({frame:i,vy,before:before.toArray(),after,post,step,worldSweep,valid});
  if(i===captureFrame){environment.updateEnvironmentVisuals(0);scene.updateMatrixWorld(true);environment.renderFrame(camera);rendered=true;}
  if(P.hp<initial.hp){damaged=true;break;}
  if(P.onGround){landed=true;break;}
 }
 keys={};jumpQueued=false;
 const all=samples.flatMap(s=>[s.after,s.post]),deep=all.reduce((n,s)=>n+s.core,0),inside=all.reduce((n,s)=>n+s.inside,0);
 return {v,dt,lod,mode,initial,samples,landed,damaged,rendered,deep,inside,
  valid:initial.inside===0&&samples.every(s=>s.valid)&&deep===0&&inside===0&&(landed||damaged)};
}
function constrainedBoss(){
 clearActors();const r=TREE_MOVEMENT_RADIUS,extra=BOSS_SOLID_EXTRA;let fixture=null;
 for(const t of _treeColliders){
  if(Math.abs(t.x)>140||Math.abs(t.z)>140)continue;
  for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const out=qp(dx,dz),p=qp(t.x,t.z).addScaledVector(out,-r-.35),q=p.clone().addScaledVector(out,-4.5);
   if(isBlocked(p)||isBlocked(q,extra)||isBlocked(p.clone().addScaledVector(out,-3),extra))continue;
   if(solidSweepFraction(q.x,q.z,out.x*1.5,out.z*1.5,extra)!==1)continue;
   fixture={t,out,p,q};break;
  }
  if(fixture)break;
 }
 if(!fixture)throw Error('missing constrained tree fixture');
 const {t,out,p,q}=fixture,yaw=Math.atan2(out.x,out.z);
 setPlayer(p,yaw);SETTINGS.diff=DIFFICULTIES.normal;
 const b=new Boar(q,1,true);boars.push(b);b.mesh.rotation.y=yaw;b.syncGroundSupport();b.state=BS.CHASE;b.chargeCooldown=10;
 const initial=inspectLoft(b),samples=[],hp=P.hp;
 for(let i=0;i<30&&P.hp===hp;i++){
  gamePaused=false;keys={ArrowDown:true};updatePlayer(.05);updateViewMotion(.05);gamePaused=true;b.update(.05,playerObj.position);
  samples.push({frame:i,gap:Math.hypot(playerObj.position.x-t.x,playerObj.position.z-t.z)-r,hp:P.hp,state:b.state,...inspectLoft(b),near:nearPlane(b)});
 }
 keys={};const damage=hp-P.hp;return {tree:{x:t.x,z:t.z,r},radius:r,initial,samples,damage,expectedDamage:b.damage};
}
let activeCase=null;
window.__cameraQA={
 measureEnvelope,chaseCase,reciprocalCases,worldWalk,lifecycleCases,coreRaf,contactCost,kernelCases,poseReachCases,landingCases,constrainedBoss,verticalCase,
 setup(){
  gamePaused=true;clearActors();setQuality('medium',true);environment.weather().setTarget('clear',0);
  const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');
  return {renderer:gl.getParameter(e?e.UNMASKED_RENDERER_WEBGL:gl.RENDERER),webgl:gl.getParameter(gl.VERSION),extensions:gl.getSupportedExtensions(),near:camera.near,fov:camera.fov,aspect:camera.aspect,quality:SETTINGS.quality,site:freeSite().toArray()};
 },
 approach(v,angle,dt,run,outside=false){
  clearActors();const p=freeSite(),yaw=Math.PI/2,theta=yaw+angle,out=qp(Math.sin(theta),Math.cos(theta));
  const known=v==='boss'&&angle===0,dist=known&&!outside?3.2:4.5,center=known&&!outside?p.clone().addScaledVector(out,-dist):p;
  const start=center.clone().addScaledVector(out,dist);
  setPlayer(start,theta);viewBobTime=viewBobX=viewBobY=0;P.aiming=false;P.spdBonus=0;P.adrenaline=false;
  const b=new Boar(center.clone(),1,v==='boss',v);boars.push(b);b.mesh.rotation.y=yaw;b.stunTimer=10;b.syncGroundSupport();
  const initial=outside?inspectLoft(b):null;const speed=run?CFG.runSpeed:CFG.walkSpeed,frames=Math.ceil(dist/(speed*dt)),samples=[];
  for(let i=0;i<frames;i++){
   const before=playerObj.position.clone();gamePaused=false;keys={ArrowUp:true,ShiftLeft:run};updatePlayer(dt);updateViewMotion(dt);gamePaused=true;b.update(dt,playerObj.position);
   const after=playerObj.position,step=Math.hypot(after.x-before.x,after.z-before.z);
   samples.push({frame:i,step,signed:(after.x-center.x)*out.x+(after.z-center.z)*out.z,...inspectLoft(b),...(outside?{near:nearPlane(b)}:{})});
  }
  keys={};activeCase={b,out,dt,speed,run};
  let near=null;if(known){near=nearPlane(b);environment.updateEnvironmentVisuals(0);scene.updateMatrixWorld(true);environment.renderFrame(camera);}
  return {v,angle,dt,run,dist,speed,frames,samples,near,initial,freeFirst:(known&&!outside)||Math.abs(samples[0].step-speed*dt)<1e-7};
 },
 retreat(){
  const {b,out,dt,speed,run}=activeCase,before=playerObj.position.clone();
  gamePaused=false;keys={ArrowDown:true,ShiftLeft:run};updatePlayer(dt);updateViewMotion(dt);gamePaused=true;keys={};b.update(dt,playerObj.position);
  const step=(playerObj.position.x-before.x)*out.x+(playerObj.position.z-before.z)*out.z;
  return {step,expected:speed*dt,ok:Math.abs(step-speed*dt)<1e-7};
 }
};
}
`;

 await route.fulfill({response,body:source.replace(marker,hook.replace('init();','init();'+String.fromCharCode(10)+actorRendererHook))});
 });
 await page.goto(process.env.FOREST_URL);await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 if(process.env.FOREST_ACTOR_HARDWARE==='1')await reportActorRenderer(page,browser);
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 const setup=await page.evaluate(()=>window.__cameraQA.setup()),cases=[];
 if(process.env.FOREST_CAMERA_VERTICAL_ONLY==='1'){
   const cases=[];
   for(const v of ['boss','normal','runner','armored','rabid'])for(const dt of [.016,.05,.1])for(const lod of ['near','far'])for(const mode of ['center','side','rear','front','moving']){
    const capture=v==='boss'&&dt===.1&&lod==='near'&&mode==='center'?3:-1;
    const c=await page.evaluate(([v,dt,lod,mode,capture])=>window.__cameraQA.verticalCase(v,dt,lod,mode,capture),[v,dt,lod,mode,capture]);cases.push(c);
    if(c.rendered)await page.screenshot({path:join(out,'vertical-boss-frame3.png')});
   }
   const testHash=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
   const failures=cases.filter(c=>!c.valid);
   const report={sourceHash,testHash,seed,setup,checks:cases.length,failures:failures.length,
    deep:cases.reduce((n,c)=>n+c.deep,0),inside:cases.reduce((n,c)=>n+c.inside,0),cases,errors};
   writeFileSync(join(out,'actor-vertical-contact.json'),JSON.stringify(report));
   console.log(JSON.stringify({sourceHash,testHash,seed,checks:report.checks,failures:report.failures,deep:report.deep,inside:report.inside,errors,
    failed:failures.map(c=>({v:c.v,dt:c.dt,lod:c.lod,mode:c.mode,initial:c.initial.inside,deep:c.deep,inside:c.inside,landed:c.landed,damaged:c.damaged,invalid:c.samples.filter(s=>!s.valid).length}))}));
   assert.equal(errors.length,0);assert.equal(failures.length,0,'Vertical closed-loft gate');
  }else if(process.env.FOREST_CAMERA_ENVELOPE==='1'){
  const envelope=await page.evaluate(()=>window.__cameraQA.measureEnvelope());
  const testHash=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
  writeFileSync(join(out,'actor-envelope.json'),JSON.stringify({sourceHash,testHash,seed,setup,...envelope,errors},null,2));
  console.log(JSON.stringify({sourceHash,testHash,seed,samples:envelope.results.length,sites:envelope.sites,errors}));
  assert.equal(errors.length,0);
 }else{

 for(const v of ['boss','normal','runner','armored','rabid'])for(const [angle,dt,run] of [[0,.05,false],[Math.PI/2,.016,false],[Math.PI,.05,false],[Math.PI/4,.1,true]]){
  const c=await page.evaluate(([v,a,dt,r])=>window.__cameraQA.approach(v,a,dt,r),[v,angle,dt,run]);
  if(v==='boss'&&angle===0)await page.screenshot({path:join(out,'boss-front.png')});
  c.retreat=await page.evaluate(()=>window.__cameraQA.retreat());cases.push(c);
 }
 const chase=[];
 for(const v of ['boss','normal','runner','armored','rabid'])for(const difficulty of ['easy','normal','hard'])for(const dt of [.016,.1])chase.push(await page.evaluate(([v,d,dt])=>window.__cameraQA.chaseCase(v,d,dt),[v,difficulty,dt]));
 const reciprocal=await page.evaluate(()=>window.__cameraQA.reciprocalCases()),world=await page.evaluate(()=>window.__cameraQA.worldWalk()),lifecycle=await page.evaluate(()=>window.__cameraQA.lifecycleCases());
 const raf=await page.evaluate(()=>window.__cameraQA.coreRaf());await page.screenshot({path:join(out,'core-raf.png')});
 const cost=await page.evaluate(()=>window.__cameraQA.contactCost());
 const kernel=await page.evaluate(()=>window.__cameraQA.kernelCases());
 const chaseDeep=chase.reduce((n,c)=>n+c.samples.reduce((a,s)=>a+s.probes.filter(p=>p.deep).length,0),0);
 const reciprocalDeep=reciprocal.reduce((n,c)=>n+c.deep,0);
 const residualMuzzleEye=cases.flatMap(c=>c.samples.filter(s=>s.probes[0].inside&&!s.probes[0].deep&&s.probes[0].distance>.01).map(s=>({v:c.v,angle:c.angle,frame:s.frame,signed:s.signed,eye:s.probes[0]})));
 // Do not weaken the original approach criterion. The full gate now
 // includes the actual eye in chase, reciprocal paths, the real RAF step,
 // new outside-start, constrained and vertical observations.
 const isEye=q=>q&&q.inside&&q.distance>.01;
 const chaseEye=chase.flatMap(c=>c.samples.filter(s=>isEye(s.probes[0])).map(s=>({v:c.v,difficulty:c.difficulty,dt:c.dt,frame:s.frame,eye:s.probes[0]})));
 const reciprocalEye=reciprocal.flatMap(c=>[...(c.path||[]).map(s=>s.eye),c.after?.probes[0],c.post?.probes[0]].filter(isEye).map(eye=>({v:c.v,kind:c.kind,eye})));
 const rafEye=isEye(raf.geometry.probes[0])?1:0;
 let extended=null;
 if(process.env.FOREST_CAMERA_CORE_ONLY!=='1'){
  const outsideApproach=[];
  for(const [dt,run] of [[.05,false],[.1,true]]){
   const c=await page.evaluate(([dt,run])=>window.__cameraQA.approach('boss',0,dt,run,true),[dt,run]);c.retreat=await page.evaluate(()=>window.__cameraQA.retreat());outsideApproach.push(c);
   await page.screenshot({path:join(out,'outside-boss-'+dt+'.png')});
  }
  const outsideChase=[];
  for(const dt of [.016,.1])outsideChase.push(await page.evaluate(dt=>window.__cameraQA.chaseCase('boss','normal',dt,true),dt));
  const poseReach=await page.evaluate(()=>window.__cameraQA.poseReachCases());
  const landing=await page.evaluate(()=>window.__cameraQA.landingCases());
  const constrained=await page.evaluate(()=>window.__cameraQA.constrainedBoss());
  const invalidStarts=[...outsideApproach,...outsideChase,...landing,constrained].filter(c=>c.initial.probes.some(p=>p.inside&&p.distance>.01)).length;
  const eyeViolations=[...outsideApproach,...outsideChase,...landing,constrained].flatMap(c=>c.samples.filter(s=>isEye(s.probes[0])));
  const coreViolations=[...outsideApproach,...outsideChase,...landing,constrained].reduce((n,c)=>n+c.samples.reduce((a,s)=>a+s.probes.filter(p=>p.deep).length,0),0);
  const nearCuts=[...outsideApproach,...outsideChase,...landing,constrained].reduce((n,c)=>n+c.samples.filter(s=>s.near?.screenCuts>0).length,0);
  const poseConflicts=poseReach.filter(q=>q.geometry.eyeSection.conflict!==null&&q.geometry.eyeSection.conflict>.01);
  const poseEyeViolations=poseReach.filter(q=>isEye(q.geometry.probes[0]));
  const extendedPass=invalidStarts===0&&eyeViolations.length===0&&coreViolations===0&&poseEyeViolations.length===0&&outsideApproach.every(c=>c.freeFirst&&c.retreat.ok)&&outsideChase.every(c=>c.ok)&&landing.every(c=>c.landed)&&constrained.damage===constrained.expectedDamage&&constrained.samples.every(s=>s.gap>=-1e-8);
  extended={outsideApproach,outsideChase,poseReach,landing,constrained,invalidStarts,eyeViolations:eyeViolations.length,coreViolations,nearCuts,poseConflicts:poseConflicts.length,poseEyeViolations:poseEyeViolations.length,extendedPass};
 }
 const fullCameraPass=residualMuzzleEye.length===0&&chaseEye.length===0&&reciprocalEye.length===0&&rafEye===0&&(extended===null||extended.extendedPass);
 const violations=cases.flatMap(c=>c.samples.flatMap(s=>s.probes.filter(p=>p.deep).map(p=>({v:c.v,angle:c.angle,frame:s.frame,signed:s.signed,...p}))));
 const movementFailures=cases.filter(c=>!c.freeFirst||!c.retreat.ok).map(c=>({v:c.v,angle:c.angle,freeFirst:c.freeFirst,retreat:c.retreat}));
 const testHash=createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex');
 const result={scope:'horizontal alive-actor core contact; terminal muzzle eye gate separate',sourceHash,testHash,seed,setup,cases,violations,movementFailures,chase,chaseDeep,reciprocal,reciprocalDeep,world,lifecycle,raf,cost,kernel,residualMuzzleEye,chaseEye,reciprocalEye,rafEye,extended,fullCameraPass,errors};
 writeFileSync(join(out,'actor-camera-integrity.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({sourceHash,testHash,seed,setup,violations:violations.length,movementFailures,examples:violations.slice(0,4),cases:cases.map(c=>({v:c.v,angle:c.angle,frames:c.frames,final:c.samples.at(-1).signed,deep:c.samples.reduce((n,s)=>n+s.probes.filter(p=>p.deep).length,0),eye:c.samples.filter(s=>s.probes[0].inside).length,bounds:c.samples.reduce((a,s)=>({minX:Math.min(a.minX,s.bounds.minX),maxX:Math.max(a.maxX,s.bounds.maxX),minZ:Math.min(a.minZ,s.bounds.minZ),maxZ:Math.max(a.maxZ,s.bounds.maxZ),maxY:Math.max(a.maxY,s.bounds.maxY)}),{minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity,maxY:-Infinity}),maxCandidate:Math.max(...c.samples.map(s=>s.maxCandidate))})),errors}));
 console.log(JSON.stringify({coreSummary:{approachDeep:violations.length,chaseDeep,reciprocalDeep,rafDeep:raf.deep,chaseCases:chase.length,chaseFailures:chase.filter(c=>!c.ok).map(c=>({v:c.v,difficulty:c.difficulty,dt:c.dt,damage:c.damage,push:c.push,entered:c.entered})),reciprocalCases:reciprocal.length,reciprocalFailures:reciprocal.filter(c=>!c.ok).map(c=>({v:c.v,kind:c.kind})),world,lifecycle,raf:{frames:raf.frames,dt:raf.dt,distance:raf.distance,deep:raf.deep,ok:raf.ok},cost,kernel:{skipped:kernel.skipped,count:kernel.count,failures:kernel.failures?.slice(0,5),failureCount:kernel.failures?.length},residualMuzzleEye:residualMuzzleEye.length,fullCameraPass}}));
 assert.equal(errors.length,0);assert.equal(movementFailures.length,0);assert.equal(violations.length,0);
 assert.equal(chaseDeep,0);assert.equal(reciprocalDeep,0);assert.equal(raf.deep,0);
 assert.ok(chase.every(c=>c.ok));assert.ok(reciprocal.every(c=>c.ok));assert.ok(world.ok);assert.ok(lifecycle.every(c=>c.ok));assert.ok(raf.ok);if(!kernel.skipped)assert.equal(kernel.failures.length,0);
 if(extended)console.log(JSON.stringify({fullGate:{chaseEye:chaseEye.length,reciprocalEye:reciprocalEye.length,rafEye,extended:{invalidStarts:extended.invalidStarts,eyeViolations:extended.eyeViolations,coreViolations:extended.coreViolations,nearCuts:extended.nearCuts,poseConflicts:extended.poseConflicts,poseEyeViolations:extended.poseEyeViolations,extendedPass:extended.extendedPass},fullCameraPass}}));
 if(process.env.FOREST_CAMERA_CORE_ONLY!=='1')assert.ok(fullCameraPass,'Full animated eye/core contact penetration remains');
 }
}catch(e){await captureBrowserFailure(browser,'actor-camera-integrity');throw e;}finally{await browser.close();}
