import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock,combatQAArgs,installCombatQASeed,combatRendererHook,reportCombatRenderer} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:combatQAArgs(['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])});
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const errors=[],shaderErrors=[];observePage(page,errors);page.on('console',m=>{if(m.type()==='error'&&/WebGLProgram|Shader Error|THREE.WebGL/i.test(m.text()))shaderErrors.push(m.text());});
await installSafePointerLock(page.context(),true);
await installCombatQASeed(page,123456789);
try{
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=String.raw`init();
let original=null,legacy=null;
const liveMotion=updateViewMotion;
const counts=o=>{let meshes=0,triangles=0;o.traverse(c=>{if(c.isMesh){meshes++;triangles+=(c.geometry.index?.count||c.geometry.attributes.position.count)/3;}});return {meshes,triangles};};
window.__viewQA={
 atlasReady:()=>FX.surfaceImpact.ready(),
 outfit:()=>{
  // Contact shading and finger morphs use material clones. Compare their actual
  // finishes, and require the very same sleeve and cuff buffers on both sides.
  const finishes=new Map(),sleeves=new Set();
  for(const {type,model} of [...P.weapons,{type:'gps',model:gpsVisual}]){
   const check=m=>{
    const key=m.name,finish=[m.color.getHex(),m.map?.uuid,m.bumpMap?.uuid,m.roughness,m.metalness].join('/');
    if(!key.startsWith('ranger-')||finishes.has(key)&&finishes.get(key)!==finish)throw Error(type+' outfit mismatch: '+key);
    finishes.set(key,finish);
   };
   for(const side of type==='gps'?['left']:type==='sword'?['right']:['left','right']){
    const hand=model.getObjectByName('hand-'+side),arm=model.getObjectByName('sleeve-'+side);
    if(type==='gps'&&(!hand.visible||!arm.visible))throw Error('Hidden GPS grip');
    const parts=new Set(),buffers=[];
    hand.traverse(o=>{if(o.isMesh){check(o.material);parts.add(o.material.name);}});
    if(!parts.has('ranger-glove')||!parts.has('ranger-pad'))throw Error(type+' incomplete '+side+' glove');
    arm.traverse(o=>{if(o.isMesh){check(o.material);buffers.push(o.geometry.uuid);}});
    sleeves.add(buffers.join('/'));
   }
   // The moving index finger is batched with the trigger, outside the palm.
   if(['pistol','smg','shotgun','rifle','sniper','bazooka'].includes(type)){
    const press=model.getObjectByName(type==='pistol'?'pistol-index-outer':'kickArt');
    if(!press.children.some(o=>o.material?.name==='ranger-glove'))throw Error(type+' missing gloved index finger');
   }
   model.traverse(o=>{if(o.isMesh&&o.material.name.startsWith('ranger-'))check(o.material);});
  }
  return {sleeves:sleeves.size,finishes:[...finishes.keys()].sort()};
 },
 setup:()=>{
  for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.set(0,0,0);camera.position.set(0,0,0);camera.rotation.set(-.04,0,0);
  setQuality('medium',true);updateAdaptivePerformance=()=>{};
  for(const type of Object.keys(WDEFS)){
   if(P.weapons.some(w=>w.type===type))continue;
   const w=mkWeapon(type);w.model=wmodel(type);w.model.visible=false;camera.add(w.model);P.weapons.push(w);
  }
 },
 select:type=>{
  if(legacy){camera.remove(legacy);legacy=null;}
  if(original)original.visible=false;
  const w=P.weapons.find(w=>w.type===type);
  switchWeapon(P.weapons.indexOf(w));original=w.model;original.visible=true;
  setAimState(false);original.position.set(.25,-.3,-.5);original.rotation.set(0,0,0);
  for(let i=0;i<60;i++)original.updateViewVisual({dt:.016,reloading:false,progress:0,aiming:false,reduced:false,zoom:w.zoom});
  const pickup=wmodel(type,false),clone=wmodel(type);
  const geos=o=>{const a=[];o.traverse(c=>{if(c.isMesh)a.push(c.geometry);});return a;};
  // The animated groups have independent transforms but share their static buffers.
  const cachedGeos=o=>{
   const rig=o.children[0];
   return rig.children.filter((part,i)=>i===0||/^(hand|sleeve)-/.test(part.name)||part.name==='pistol-press').flatMap(geos);
  };
  const all=cachedGeos(original),other=cachedGeos(clone);
  return {type,visual:counts(original),pickup:counts(pickup),legacy:counts(WEAPON_MODEL_CACHE[type]),shared:all.length===other.length&&all.every((g,i)=>g===other[i]),pickupHasHands:!!pickup.userData.viewmodel,firstPerson:!!original.userData.viewmodel,ammo:w.curAmmo};
 },
 toggle:old=>{
  if(legacy)camera.remove(legacy);
  legacy=null;original.visible=!old;
  if(old){legacy=WEAPON_MODEL_CACHE[P.weapons[P.curWeapon].type].clone(true);legacy.position.copy(original.position);camera.add(legacy);}
 },
 pose:mode=>{
  const w=P.weapons[P.curWeapon],model=w.model;
  const before={ammo:w.curAmmo,reloading:w.reloading,reloadLeft:w.reloadLeft};
  // Isolate purely cosmetic pose by freezing the per-frame update in the test.
  setAimState(mode==='aim');
  for(let i=0;i<40;i++)model.updateViewVisual({dt:.016,reloading:mode==='reload'||mode==='reduced',progress:.5,aiming:P.aiming,reduced:mode.startsWith('reduced'),zoom:w.zoom});
  const after={ammo:w.curAmmo,reloading:w.reloading,reloadLeft:w.reloadLeft};
  const rig=model.children[0];
  return {before,after,pose:{...model.userData.pose},rotation:rig.rotation.toArray().slice(0,3),scale:rig.scale.x,fov:camera.fov};
 },
 freeze:()=>{updateViewMotion=()=>{};},
 sobolContact:()=>{
  const model=original,rig=model.children[0];
  const finger=rig.getObjectByName('pistol-index-outer'),hook=rig.getObjectByName('triggerArt');
  // Sample the facing surfaces, not just the two pivots or overlapping bounding boxes.
  const sample=()=>{
   rig.updateWorldMatrix(true,true);
   const point=z=>rig.localToWorld(new THREE.Vector3(0,-.092,z));
   const surface=(object,z)=>{
    const origin=point(z),dir=point(0).sub(origin).normalize();
    const hit=new THREE.Raycaster(origin,dir).intersectObject(object,true)[0];
    if(!hit)throw Error('Missing Sobol contact surface '+object.name);
    return rig.worldToLocal(hit.point).z;
   };
   const pad=surface(finger,.25),edge=surface(hook,-.25);
   if(Math.abs(pad-edge)>.001)throw Error('Sobol glove contact lost: '+(pad-edge));
   return edge;
  };
  const rest=sample();
  model.kickViewVisual();
  const pressed=sample();
  let last=pressed,intermediate=false;
  for(let i=0;i<24;i++){
   model.updateViewVisual({dt:.01,progress:0,grounded:true,zoom:P.weapons[P.curWeapon].zoom});
   last=sample();
   if(last>rest+.001&&last<pressed-.001)intermediate=true;
  }
  return pressed>rest+.01&&intermediate&&Math.abs(last-rest)<1e-6;
 },
 gromCycle:()=>{
  const w=P.weapons[P.curWeapon],model=w.model,round=model.getObjectByName('rocketRound');
  const pose=(progress,reloading,loaded,reduced=false)=>{
   model.updateViewVisual({dt:1/60,reloading,progress,aiming:false,reduced,loaded,zoom:w.zoom});
   return {z:round.position.z,shown:round.visible};
  };
  const full=pose(0,false,true);
  model.kickViewVisual();
  const fired=!round.visible;
  const empty=pose(0,false,false);
  const frames=Array.from({length:101},(_,i)=>pose(i/100,true,false));
  const settled=pose(0,false,true),minimal=pose(.95,true,false,true);
  return {full,fired,empty,frames,settled,minimal};
 },
 egerSleeve:()=>{
  // The sleeve must clear the full width of the wooden tail even during transitions.
  const rig=P.weapons[P.curWeapon].model.children[0],arm=rig.getObjectByName('sleeve-right');
  arm.updateWorldMatrix(true,true);
  const inverse=rig.matrixWorld.clone().invert(),v=new THREE.Vector3();
  let minX=Infinity;
  arm.traverse(node=>{
   if(!node.isMesh)return;
   const matrix=inverse.clone().multiply(node.matrixWorld),pos=node.geometry.attributes.position;
   for(let i=0;i<pos.count;i++)minX=Math.min(minX,v.fromBufferAttribute(pos,i).applyMatrix4(matrix).x);
  });
  return Number.isFinite(minX)&&minX>.051;
 },
 sleeveInspection:()=>{
  const model=P.weapons[P.curWeapon].model,rig=model.children[0],finger=rig.getObjectByName('kickArt');
  const end=new THREE.Vector3(),rim=[],cuffs=[];
  for(const name of ['sleeve-left','sleeve-right']){
   rig.getObjectByName(name).traverse(mesh=>{
    if(!mesh.isMesh)return;
    if(mesh.material.name==='ranger-stitch')cuffs.push(mesh);
    const pos=mesh.geometry.attributes.position;
    for(let i=0;i<pos.count;i++)if(pos.getZ(i)>.3199)rim.push({mesh,pos,i});
   });
  }
  const step=()=>model.updateViewVisual({dt:1/60,reloading:false,progress:0,aiming:false,reduced:false,zoom:75});
  model.inspectView();
  let clear=rim.length>0&&cuffs.length===2,turned=false;
  for(let n=0;n<135;n++){
   step();camera.updateWorldMatrix(true,true);
   for(const cuff of cuffs){
    const scale=cuff.getWorldScale(end);
    if(Math.abs(scale.z-scale.x)>1e-6)clear=false;
   }
   turned ||= Math.abs(rig.rotation.y)>.68;
   for(const {mesh,pos,i} of rim){
    end.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    if(end.z>=-camera.near)continue;
    end.applyMatrix4(camera.projectionMatrix);
    if(Math.max(Math.abs(end.x),Math.abs(end.y))<1)clear=false;
   }
  }
  model.kickViewVisual();
  const travel=finger.position.z;
  step();
  const continuous=travel>0&&finger.position.z===travel;
  for(let n=0;n<30;n++)step();
  return clear&&turned&&continuous&&finger.position.z===0;
 },
 ocular:()=>{
  const rig=P.weapons[P.curWeapon].model.children[0];
  const lens=rig.getObjectByName('scopeReticle');
  camera.updateWorldMatrix(true,true);
  lens.geometry.computeBoundingBox();
  const centre=lens.geometry.boundingBox.getCenter(new THREE.Vector3());
  centre.z=lens.geometry.boundingBox.max.z;
  const p=lens.localToWorld(centre).project(camera);
  const u=lens.material.uniforms;
  return {centered:Math.hypot(p.x,p.y)<.001,open:u.open.value,live:Boolean(u.image.value?.isTexture),
   slots:getComputedStyle(document.getElementById('wslots')).visibility==='visible'};
 },
 aimInput:unlimited=>{
  const w=P.weapons[P.curWeapon];
  if(unlimited!==undefined){unlimitedArsenalActive=unlimited;w.lastShot=-1e9;
   if(w.type==='bazooka'){w.curAmmo=1;w.reloading=false;w.reloadLeft=w.visualReloadLeft=0;}
   updateHUD();}
  return {shots:P.shotCount,ammo:w.curAmmo,aiming:P.aiming,pending:shootOnce,held:shooting};
 },
 raven:()=>{
  const w=P.weapons[P.curWeapon];
  return {shots:P.shotCount,ammo:w.curAmmo,aiming:P.aiming,pending:shootOnce,
    visible:w.model.getObjectByName('ravenBolt').visible,loading:w.reloading};
 },
 ravenCycle:()=>{
  const w=P.weapons[P.curWeapon],snapshot=window.__viewQA.raven;
  const advance=n=>{for(let i=0;i<n;i++){liveMotion(.01);updateReloads(.01);}};
  advance(320);
  const normal=snapshot(),reserve=w.totalAmmo;
  unlimitedArsenalActive=true;setAimState(true);w.lastShot=-1e9;
  try{
   shootOnce=true;shoot();advance(8);
   const fired=snapshot();
   // Simulate a long pause with only eight active frames since the shot.
   w.lastShot=-1e9;shootOnce=true;shoot();
   const afterPause=snapshot();
   advance(220);
   return {normal,fired,afterPause,done:snapshot(),reserve,remaining:w.totalAmmo};
  }finally{unlimitedArsenalActive=false;setAimState(false);}
 },
 ravenFlight:()=>{
  const w=P.weapons[P.curWeapon];
  for(let i=0;i<16;i++)advanceArrows(.1);
  const pos=new THREE.Vector3(0,environment.groundHeight(0,-8),-8);
  const b=new Boar(pos,1,false,'normal');boars.push(b);
  b.mesh.rotation.y=Math.PI/2;b.syncGroundSupport();
  const origin=new THREE.Vector3(0,environment.groundHeight(0,0)+CFG.playerHeight,0);
  const direction=b.mesh.position.clone().add(new THREE.Vector3(0,.82,0)).sub(origin).normalize();
  const hp=b.hp;
  launchArrow(new THREE.Ray(origin,direction),w.model.getViewAnchor('muzzle',new THREE.Vector3()),1,false,130);
  const a=arrows.at(-1);
  advanceArrows(.03);
  const flying=!a.stuck&&b.hp===hp&&a.distance>0;
  for(let i=0;i<20;i++)advanceArrows(.01);
  const pinned=a.animal&&a.anchor?.isBone&&a.root===b.mesh&&b.hp<hp;
  const from=a.mesh.position.clone();
  b.mesh.position.x+=.66;b.mesh.rotation.y+=.45;b.syncGroundSupport();
  advanceArrows(.1);
  const follows=a.mesh.position.distanceTo(from)>.3;
  scene.remove(b.mesh);b.removed=true;advanceArrows(.01);
  _boarMeshes=_boarMeshes.filter(m=>m.userData.boar!==b);
  boars=boars.filter(o=>o!==b);disposeObject3D(b.mesh,true);
  return {flying,pinned,follows,removed:!a.mesh.parent&&!arrows.includes(a)};
 },
 movingContact:(type='shotgun')=>{
  const pos=new THREE.Vector3(0,environment.groundHeight(0,-8),-8);
  const target=new Boar(pos,1,false,'normal');
  boars.push(target);target.mesh.rotation.y=Math.PI/2;target.syncGroundSupport();
  const origin=new THREE.Vector3(0,environment.groundHeight(0,0)+CFG.playerHeight,0);
  const dir=target.mesh.position.clone().add(new THREE.Vector3(0,.82,0)).sub(origin).normalize();
  const launch=(direction=dir,id=1000)=>launchPellet(new THREE.Ray(origin,direction),origin,1,false,
    {id,headshot:false,offset:new THREE.Vector3()},type);
  const hp=target.hp,paused=gamePaused;
  try{
   launch();advancePellets(.005);
   const p=pellets.at(-1),moving=target.hp===hp&&p.distance>0;
   const before=p.distance;
   gamePaused=true;advancePellets(.1);gamePaused=paused;
   const frozen=target.hp===hp&&p.distance===before;
   advancePellets(.05);
   const struck=target.hp<hp&&!pellets.includes(p);
   if(type!=='shotgun'){
     const remaining=target.hp;
     launch();advancePellets(.005);target.mesh.position.x+=6;advancePellets(.05);
     const dodged=target.hp===remaining;
     advancePellets(1);
     return {moving,frozen,struck,dodged};
   }
   // Seven nearby hits from the same volley must not merge with the first.
   for(let i=1;i<8;i++)launch(dir.clone().setX(i*.001).normalize());
   advancePellets(.05);
   const shader={uniforms:{},vertexShader:'',fragmentShader:''};
   target.visual.material.onBeforeCompile(shader);
   const marks=()=>shader.uniforms.uBoarHitCount.value;
   const points=()=>shader.uniforms.uBoarHits.value.slice(0,marks()).map(v=>v.toArray().join(','));
   const first=points();
   const separate=marks()===8&&new Set(first).size===8;
   const repeat=(id,x)=>{
    const previous=points();
    for(let i=0;i<8;i++)launch(dir.clone().setX(x+i*.001).normalize(),id);
    advancePellets(.05);
    const current=points();
    return current.length===previous.length+8&&previous.every((p,i)=>p===current[i]);
   };
   const retained=repeat(1001,-.025);
   const remaining=target.hp;
   launch();advancePellets(.005);target.mesh.position.x+=6;advancePellets(.05);
   const dodged=target.hp===remaining;
   advancePellets(1);
   target.mesh.position.x-=6;
   target.dead=true;
   const corpseRetained=repeat(1002,.02);
   return {moving,frozen,struck,dodged,separate,retained,corpseRetained};
  }finally{
   gamePaused=paused;scene.remove(target.mesh);target.removed=true;
   _boarMeshes=_boarMeshes.filter(m=>m.userData.boar!==target);
   boars=boars.filter(b=>b!==target);disposeObject3D(target.mesh,true);
  }
 },
 pelletLethalOrder:()=>{
  const pos=new THREE.Vector3(0,environment.groundHeight(0,-8),-8);
  const target=new Boar(pos,1,false,'normal');boars.push(target);target.mesh.rotation.y=Math.PI/2;target.syncGroundSupport();target.hp=1;target.update=()=>{};
  const origin=new THREE.Vector3(0,environment.groundHeight(0,0)+CFG.playerHeight,0);
  const dir=target.mesh.position.clone().add(new THREE.Vector3(0,.82,0)).sub(origin).normalize();
  const oldSweep=sweepPellet,oldEmit=FX.bulletBlood.emit,oldThreshold=P.xpToNext,oldCombo=P.combo,oldTimer=P.comboTimer,oldExplosive=P.explosive;
  const hits=[],sweeps=[],ids=[12001,12002],oldPaused=gamePaused,oldOver=gameOver;
  try{
   if(pellets.length)throw Error('Unexpected live projectiles before lethal fixture');
   P.xpToNext=1e9;P.combo=P.comboTimer=0;P.explosive=false;gamePaused=gameOver=false;
   const snapshot=()=>({kills:P.kills,cash:P.cash,xp:P.xp,trophies:P.trophies.normal||0});
   const before=snapshot(),expectedCash=killCash(target,P.lootMult),expectedXp=target.variant.xp;
   sweepPellet=(p,dt)=>{
    const event=oldSweep(p,dt);
    if(ids.includes(p.volley.id))sweeps.push({id:p.volley.id,kind:event.corpse?'corpse':event.result.first.type,time:event.time});
    return event;
   };
   FX.bulletBlood.emit=function(b,hit,ray,type,id,light,corpse){
    if(b===target&&ids.includes(id))hits.push({id,corpse:!!corpse});
    return oldEmit.apply(this,arguments);
   };
   for(const [id,type] of [[ids[0],'shotgun'],[ids[1],'sniper']])
    launchPellet(new THREE.Ray(origin.clone(),dir.clone()),origin.clone(),1,false,{id,headshot:false,offset:new THREE.Vector3()},type);
   advancePellets(.1);
   const after=snapshot();
   return {hits,sweeps,dead:target.dead,removedPellets:!pellets.some(p=>ids.includes(p.volley.id)),kills:after.kills-before.kills,
    cash:after.cash-before.cash,expectedCash,xp:after.xp-before.xp,expectedXp,trophies:after.trophies-before.trophies};
  }finally{
   sweepPellet=oldSweep;FX.bulletBlood.emit=oldEmit;P.xpToNext=oldThreshold;P.combo=oldCombo;P.comboTimer=oldTimer;P.explosive=oldExplosive;gamePaused=oldPaused;gameOver=oldOver;
   for(let i=pellets.length-1;i>=0;i--)if(ids.includes(pellets[i].volley.id)){if(pellets[i].tracer)pellets[i].tracer.flying=false;pellets.splice(i,1);}
   scene.remove(target.mesh);target.removed=true;_boarMeshes=_boarMeshes.filter(m=>m.userData.boar!==target);boars=boars.filter(b=>b!==target);disposeObject3D(target.mesh,true);
  }
 },
 pelletFrameOrder:(stopKey='pause')=>{
  const saved={sweepPellet,syncShotTargets,resolveShot,emit:FX.bulletBlood.emit,update:FX.surfaceImpact.update,tracer:FX.tracer,random:Math.random,paused:gamePaused,over:gameOver,queue:pellets.slice()};
  const events=[],sweeps=[],tracers=[],all=[],target={dead:false},prop={exploded:false};
  const origin=new THREE.Vector3(),dir=new THREE.Vector3(0,0,-1);
  let rng=0,sync=0,surfaces=0;
  const launch=(id,type,time,kind,replacement)=>{
   const volley={id,headshot:false,offset:new THREE.Vector3(.2,0,0)};
   launchPellet(new THREE.Ray(origin.clone(),dir.clone()),origin.clone(),1,false,volley,type);
   const p=pellets.at(-1);Object.assign(p,{fixture:{id,time,kind,replacement,volley}});all.push(p);
   if(kind==='none')p.distance=PELLET_RANGE-time*p.speed;
  };
  try{
   pellets.length=0;gamePaused=gameOver=false;
   FX.tracer=()=>{
    const t={mesh:new THREE.Object3D(),dir:new THREE.Vector3(),start:new THREE.Vector3(),trail:3};
    tracers.push(t);return t;
   };
   launch('late','rifle',.03,'prop',.04);
   launch('first','shotgun',.01,'boar');
   launch('tie','sniper',.01,'boar',.04);
   launch('prop','smg',.02,'prop');
   launch('corpse','shotgun',.035,'corpse');
   launch('equal','sniper',.04,'obstacle');
   launch('miss','smg',.045,'none');
   launch('stop','rifle',.05,'obstacle');
   launch('tail','shotgun',.06,'obstacle');
   syncShotTargets=()=>{sync++;};
   sweepPellet=(p,dt)=>{
    const f=p.fixture;
    let kind=f.kind,time=f.time;
    if(f.replacement&&((kind==='boar'&&target.dead)||(kind==='prop'&&prop.exploded))){kind='obstacle';time=f.replacement;}
    sweeps.push([f.id,kind,time,dt]);
    const travel=time*p.speed;
    const corpse=kind==='corpse'?{boar:target,point:p.ray.at(travel,new THREE.Vector3()),distance:travel}:null;
    const result={first:{type:kind==='corpse'?'boar':kind,distance:travel},liveHit:{boar:target,hit:{}},propHit:{prop,hit:{}},obstacle:kind==='obstacle'?{}:null};
    return {p,result,corpse,travel,time};
   };
   resolveShot=(result,ray,damage,start,critical,opts)=>{
    const id=opts.volley.id;events.push(id);
    if(opts.volley!==all.find(p=>p.fixture.id===id).fixture.volley)throw Error('Volley identity lost');
    if(result.first.type==='boar')target.dead=true;
    if(result.first.type==='prop')prop.exploded=true;
    if(id==='stop'){if(stopKey==='over')gameOver=true;else gamePaused=true;}
   };
   FX.bulletBlood.emit=(b,hit,ray,type,id)=>{events.push(id);if(b!==target||!b.dead)throw Error('Corpse priority lost');};
   FX.surfaceImpact.update=()=>{surfaces++;};
   Math.random=()=>{rng++;return saved.random();};
   advancePellets(.1);
   const remaining=pellets.map(p=>p.fixture.id),stopped=gamePaused||gameOver;
   const before=events.slice(),beforeSweeps=sweeps.slice(),beforeSync=sync;
   advancePellets(.1);
   const frozen=events.length===before.length&&sweeps.length===beforeSweeps.length&&sync===beforeSync;
   const tailDistance=pellets[0]?.distance;
   gamePaused=gameOver=false;advancePellets(.1);
   return {before,events,sweeps,remaining,stopped,frozen,tailDistance,rng,sync,surfaces,empty:pellets.length===0,
    range:Math.abs(all.find(p=>p.fixture.id==='miss').distance-PELLET_RANGE)<1e-8,
    tracers:tracers.every(t=>!t.flying&&t.justHit),volley:all.every(p=>p.volley===p.fixture.volley)};
  }finally{
   Math.random=saved.random;sweepPellet=saved.sweepPellet;syncShotTargets=saved.syncShotTargets;resolveShot=saved.resolveShot;
   FX.bulletBlood.emit=saved.emit;FX.surfaceImpact.update=saved.update;FX.tracer=saved.tracer;
   gamePaused=saved.paused;gameOver=saved.over;pellets.splice(0,pellets.length,...saved.queue);
  }
 },
 magazineCycle:(type='shotgun')=>{
  const qa=window.__viewQA,count=type==='shotgun'?8:1;
  const reach=type==='pistol'?60:type==='sniper'?110:94,finish=type==='sniper'?225:200;
  qa.select(type);
  // Orient the test camera at the fixed panel after the previous mouse-input scenario.
  playerObj.rotation.set(0,0,0);camera.rotation.set(0,0,0);
  const w=P.weapons[P.curWeapon],old=snd,cues=[];
  // Earlier fixtures manually advance projectile contacts, not their cosmetic fade.
  // Drain only completed tracers using the real FX clock between scenarios.
  if(pellets.length||FX.tracerPool.some(t=>t.active&&t.flying))throw Error('Live projectile left by previous fixture');
  const poolBefore=FX.tracerPool.filter(t=>t.active).length;
  for(let i=0;i<8&&FX.tracerPool.some(t=>t.active);i++)FX.update(.1);
  const poolAfter=FX.tracerPool.filter(t=>t.active).length;
  console.warn('Magazine tracer fixture '+JSON.stringify({type,poolBefore,poolAfter,capacity:FX.tracerPool.length}));
  if(poolAfter)throw Error('Completed tracer pool did not settle');
  const advance=n=>{for(let i=0;i<n;i++){updateReloads(.01);liveMotion(.01);}};
  const fire=()=>{w.lastShot=-1e9;shootOnce=true;shoot();};
  const carrier=w.model.getObjectByName('reloadArt');
  const marks=()=>scene.children.filter(m=>m.visible&&m.name==='surface-impact-mark');
  const panel=new THREE.Mesh(new THREE.BoxGeometry(3,3,.1),new THREE.MeshBasicMaterial());
  panel.position.set(0,CFG.playerHeight,-5);panel.updateMatrixWorld(true);
  const wall={box:new THREE.Box3().setFromObject(panel),impact:{mesh:panel}};
  shopWalls.push(wall);
  try{
   snd=(type,level)=>{cues.push(type);old(type,level);};
   setAimState(true);w.curAmmo=1;w.totalAmmo=w.magazine+8;fire();
   const finger=w.model.getObjectByName('kickArt');
   const started=finger.position.z>0&&pellets.length===count&&pellets.every(p=>p.type===type&&p.tracer?.flying)&&w.reloading&&w.curAmmo===0;
   if(!started)console.warn('Magazine start diagnostic '+JSON.stringify({type,finger:finger.position.z,count:pellets.length,expected:count,projectiles:pellets.map(p=>({type:p.type,tracer:!!p.tracer,flying:!!p.tracer?.flying})),reloading:w.reloading,ammo:w.curAmmo}));
   const startMarks=marks().length;
   advancePellets(type==='sniper'?.003:.005);
   const moving=pellets.length===count&&pellets.every(p=>p.distance>0&&p.distance<2)&&marks().length===startMarks;
   switchWeapon(type==='pistol'?1:0);panel.userData.surfaceImpact='metal';advancePellets(.05);
   const stopped=!pellets.length&&marks().length===startMarks+count&&marks().slice(-count).every(m=>m.userData.surface==='metal');
   switchWeapon(P.weapons.indexOf(w));
   advance(reach);const down=carrier.position.y<-.08&&(type==='pistol'?Math.abs(finger.position.z-.044)<1e-6:finger.position.z===0);
   advance(finish);const normal=w.curAmmo===w.magazine&&w.totalAmmo===8&&!w.reloading&&carrier.position.length()<1e-6&&(type!=='pistol'||finger.position.z<1e-6);
   unlimitedArsenalActive=true;w.visualShots=w.magazine-1;fire();advance(reach);
   const infinite=w.visualReloadLeft>0&&carrier.position.y<-.08&&!w.reloading;
   advance(finish);
   const restored=!w.visualReloadLeft&&w.curAmmo===w.magazine&&w.totalAmmo===8;
   startReload(w);advance(reach);fire();
   const cancel=!w.visualReloadLeft&&carrier.position.length()<1e-6;
   advancePellets(.1);advance(20);
   return {started,moving,stopped,down,normal,infinite,restored,cancel,
    cues:cues.filter(c=>['sobolRelease','sobolSeat','sobolClose','smgRelease','smgSeat','smgClose','egerSeat','egerRelease','rocketReady','rifleRelease','rifleSeat','rifleClose'].includes(c))};
  }finally{
   snd=old;unlimitedArsenalActive=false;shopWalls.splice(shopWalls.indexOf(wall),1);
   panel.geometry.dispose();panel.material.dispose();setAimState(false);
  }
 },
 sobolPreference:()=>{
  window.__viewQA.select('pistol');
  const w=P.weapons[P.curWeapon],old=snd,initial=menu.prefs.sobolAutoReload;
  const fresh=w.model.getObjectByName('reloadArt'),used=w.model.getObjectByName('sobolOutgoing');
  const realAmmo=[w.curAmmo,w.totalAmmo],cues=[];
  const fire=()=>{
   const shots=P.shotCount,queued=pellets.length;
   w.lastShot=-1e9;shootOnce=true;shoot();
   if(P.shotCount!==shots+1||pellets.length<=queued)throw Error('Missing Sobol shot in preference scenario');
   advancePellets(.65);
  };
  const move=n=>{for(let i=0;i<n;i++){updateReloads(.01);liveMotion(.01);}};
  try{
   unlimitedArsenalActive=menu.prefs.unlimitedArsenal=true;
   setAimState(true);w.visualShots=w.magazine-1;fire();move(33);
   const pair=used.visible&&!fresh.visible&&used.position.y<0&&used.children[0].geometry===fresh.children[0].geometry;
   menu.prefs.sobolAutoReload=false;applyArsenalPreference();move(1);
   const cleared=!w.visualReloadLeft&&!w.visualShots&&!used.visible&&fresh.visible&&fresh.position.length()===0;
   snd=type=>cues.push(type);w.visualShots=w.magazine-1;fire();
   const noStart=!w.visualReloadLeft&&w.visualShots===w.magazine-1;
   move(35);
   const quiet=noStart&&!w.visualReloadLeft&&w.visualShots===w.magazine-1&&
     !cues.some(c=>['sobolRelease','sobolSeat','sobolClose'].includes(c));
   const manual=startReload(w);move(25);applyArsenalPreference();move(55);
   const hand=manual&&fresh.visible&&!used.visible&&fresh.position.y<0&&w.model.getObjectByName('hand-left').visible;
   move(60);
   return {pair,cleared,quiet,hand,unchanged:w.curAmmo===realAmmo[0]&&w.totalAmmo===realAmmo[1]&&!w.reloading};
  }finally{
   snd=old;menu.prefs.sobolAutoReload=initial;unlimitedArsenalActive=menu.prefs.unlimitedArsenal=false;
   w.visualShots=w.visualReloadLeft=0;setAimState(false);
  }
 },
 settled:()=>pellets.length===0,
 liveSetup:()=>{
  window.__viewQA.select('pistol');
  const w=P.weapons[P.curWeapon];w.curAmmo=3;w.lastShot=-1e9;
  updateViewMotion=liveMotion;setAimState(false);updateHUD();
  return {ammo:w.curAmmo,reserve:w.totalAmmo,mag:w.magSize||w.mag};
 },
 liveSnapshot:()=>{
  const w=P.weapons[P.curWeapon];return {ammo:w.curAmmo,reserve:w.totalAmmo,reloading:w.reloading,reloadLeft:w.reloadLeft,progress:reloadProgress(w),pose:{...w.model.userData.pose},rotation:w.model.children[0].rotation.z};
 },
 liveFire:()=>{
  const w=P.weapons[P.curWeapon];w.lastShot=-1e9;shootOnce=true;shoot();
  return window.__viewQA.liveSnapshot();
 },
 kick:()=>{
  const model=P.weapons[P.curWeapon].model;model.kickViewVisual();
  return model.userData.pose.kick;
 }
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook.replace('init();','init();\n'+combatRendererHook))});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 await reportCombatRenderer(page,browser);
 await page.evaluate(()=>{window.__viewQA.setup();window.__viewQA.freeze();});
 assert.deepEqual(await page.evaluate(()=>__viewQA.outfit()),{
  sleeves:1,finishes:['ranger-cloth','ranger-glove','ranger-pad','ranger-seam','ranger-stitch']
 });
 const results=[];
 for(const type of ['pistol','smg','shotgun','rifle','sniper','crossbow','bazooka','trap','mine']){
  const r=await page.evaluate(type=>window.__viewQA.select(type),type);
  assert.ok(r.firstPerson&&r.shared&&!r.pickupHasHands);
  assert.ok(r.visual.meshes>r.pickup.meshes&&r.visual.triangles>r.pickup.triangles);
  if(type==='pistol')assert.ok(await page.evaluate(()=>__viewQA.sobolContact()));
  if(type==='bazooka'){
   const {full,fired,empty,frames,settled,minimal}=await page.evaluate(()=>__viewQA.gromCycle());
   assert.ok(full.shown&&fired&&!empty.shown&&full.z-.205<-.836);
   assert.ok(frames.slice(0,20).every(p=>!p.shown)&&frames.slice(30).every(p=>p.shown));
   assert.ok(frames[55].z<full.z-.15&&frames[69].z>frames[55].z&&frames[69].z<full.z);
   assert.ok(frames.slice(56).every((p,i)=>p.z>=frames[i+55].z-1e-6&&p.z<=full.z+1e-6));
   assert.deepEqual(settled,full);assert.deepEqual(minimal,full);
   assert.ok(Math.abs(frames[100].z-full.z)<1e-6);
  }
  assert.ok(r.visual.triangles<30000);
  if(type==='shotgun')assert.ok(await page.evaluate(()=>window.__viewQA.egerSleeve()));
  if(type==='sniper'||type==='smg'||type==='rifle')assert.ok(await page.evaluate(()=>window.__viewQA.sleeveInspection()));
  await page.waitForTimeout(300);
  await page.evaluate(()=>window.__viewQA.toggle(true));await page.screenshot({path:join(out,type+'-before.png')});
  await page.evaluate(()=>window.__viewQA.toggle(false));await page.waitForTimeout(250);await page.screenshot({path:join(out,type+'-after.png')});
  const a=await page.evaluate(()=>window.__viewQA.pose('aim'));assert.deepEqual(a.before,a.after);
  if(type==='shotgun')assert.ok(await page.evaluate(()=>window.__viewQA.egerSleeve()));
  if(type==='trap'||type==='mine')assert.ok(Math.abs(a.scale-1)<1e-8&&a.pose.aim===0);
  else{
   assert.equal(a.fov,type==='sniper'?14:65);
   assert.ok(a.pose.aim>.99&&a.scale<1);
  }
  await page.waitForTimeout(200);await page.screenshot({path:join(out,type+'-aim.png')});
  if(type==='sniper'){
   const lens=await page.evaluate(()=>window.__viewQA.ocular());
   assert.ok(lens.centered&&lens.open===1&&lens.live&&!lens.slots);
  }
  const b=await page.evaluate(()=>window.__viewQA.pose('reload'));assert.deepEqual(b.before,b.after);assert.ok(b.pose.reload>.9&&Math.abs(b.rotation[2])>.15);
  if(type==='shotgun')assert.ok(await page.evaluate(()=>window.__viewQA.egerSleeve()));
  await page.waitForTimeout(200);await page.screenshot({path:join(out,type+'-reload.png')});
  const neutral=await page.evaluate(()=>window.__viewQA.pose('reduced-idle'));
  const c=await page.evaluate(()=>window.__viewQA.pose('reduced'));assert.deepEqual(c.before,c.after);
  assert.ok(c.pose.reload>.9&&c.rotation.every((v,i)=>Math.abs(v-neutral.rotation[i])<1e-5));
  assert.equal(await page.evaluate(()=>window.__viewQA.kick()),1);
  results.push({...r,aim:a,reload:b,reduced:c});
 }
 const ready=await page.evaluate(()=>{__viewQA.select('crossbow');return __viewQA.raven();});
 await page.mouse.down({button:'left'});
 await page.locator('#msg.aim-hint').filter({hasText:'правую кнопку мыши'}).waitFor();
 assert.equal(await page.locator('#msg').evaluate(m=>getComputedStyle(m).opacity),'1');
 assert.deepEqual(await page.evaluate(()=>__viewQA.raven()),ready);
 await page.mouse.down({button:'right'});
 assert.deepEqual(await page.evaluate(()=>__viewQA.raven()),{...ready,aiming:true});
 assert.equal(await page.locator('#msg').evaluate(m=>m.style.opacity),'0');
 await page.mouse.up({button:'left'});
 await page.mouse.click(640,360);
 await page.mouse.up({button:'right'});
 const shot=await page.evaluate(()=>__viewQA.raven());
 assert.equal(shot.shots,ready.shots+1);assert.equal(shot.ammo,0);assert.equal(shot.visible,false);
 const cycle=await page.evaluate(()=>__viewQA.ravenCycle());
 assert.ok(cycle.normal.visible&&cycle.normal.ammo===1&&!cycle.normal.loading);
 assert.ok(cycle.fired.shots===shot.shots+1&&!cycle.fired.visible);
 assert.deepEqual(cycle.afterPause,cycle.fired);
 assert.ok(cycle.done.visible&&cycle.done.shots===cycle.fired.shots&&cycle.remaining===cycle.reserve);
 assert.deepEqual(await page.evaluate(()=>__viewQA.ravenFlight()),{flying:true,pinned:true,follows:true,removed:true});
 await page.waitForFunction(()=>window.__viewQA.atlasReady());
 assert.deepEqual(await page.evaluate(()=>window.__viewQA.magazineCycle()),{
  started:true,moving:true,stopped:true,down:true,normal:true,infinite:true,restored:true,cancel:true,
  cues:['egerRelease','egerSeat','egerRelease','egerSeat','egerRelease']
 });
 assert.deepEqual(await page.evaluate(()=>window.__viewQA.movingContact()),{
  moving:true,frozen:true,struck:true,dodged:true,separate:true,retained:true,corpseRetained:true
 });
 assert.deepEqual(await page.evaluate(()=>__viewQA.magazineCycle('pistol')),{
  started:true,moving:true,stopped:true,down:true,normal:true,infinite:true,restored:true,cancel:true,
  cues:['sobolRelease','sobolSeat','sobolClose','sobolRelease','sobolSeat','sobolClose','sobolRelease']
 });
 assert.deepEqual(await page.evaluate(()=>__viewQA.movingContact('pistol')),{
  moving:true,frozen:true,struck:true,dodged:true
 });
 assert.deepEqual(await page.evaluate(()=>__viewQA.sobolPreference()),{
  pair:true,cleared:true,quiet:true,hand:true,unchanged:true
 });
 assert.deepEqual(await page.evaluate(()=>__viewQA.magazineCycle('smg')),{
  started:true,moving:true,stopped:true,down:true,normal:true,infinite:true,restored:true,cancel:true,
  cues:['smgRelease','smgSeat','smgClose','smgRelease','smgSeat','smgClose','smgRelease']
 });
 assert.deepEqual(await page.evaluate(()=>__viewQA.movingContact('smg')),{
  moving:true,frozen:true,struck:true,dodged:true
 });
 assert.deepEqual(await page.evaluate(()=>__viewQA.magazineCycle('rifle')),{
  started:true,moving:true,stopped:true,down:true,normal:true,infinite:true,restored:true,cancel:true,
  cues:['rifleRelease','rifleSeat','rifleClose','rifleRelease','rifleSeat','rifleClose','rifleRelease']
 });
 assert.deepEqual(await page.evaluate(()=>__viewQA.movingContact('rifle')),{
  moving:true,frozen:true,struck:true,dodged:true
 });
 assert.deepEqual(await page.evaluate(()=>__viewQA.magazineCycle('sniper')),{
  started:true,moving:true,stopped:true,down:true,normal:true,infinite:true,restored:true,cancel:true,
  cues:['rifleRelease','rifleSeat','rifleClose','rifleRelease','rifleSeat','rifleClose','rifleRelease']
 });
 assert.deepEqual(await page.evaluate(()=>__viewQA.movingContact('sniper')),{
  moving:true,frozen:true,struck:true,dodged:true
 });
 // Hip fire and aiming share the trigger. Switching aim must not cancel full auto.
 for(const type of ['pistol','rifle','shotgun'])for(const unlimited of [false,true]){
  await page.evaluate(t=>__viewQA.select(t),type);
  const state=()=>page.evaluate(()=>__viewQA.aimInput());
  const before=await page.evaluate(u=>__viewQA.aimInput(u),unlimited);
  await page.mouse.down({button:'left'});
  const first=await state();
  assert.ok(first.shots>before.shots&&!first.aiming&&first.held&&!first.pending);
  assert.equal(await page.locator('#msg.aim-hint').count(),0);
  if(type!=='rifle'){
   assert.equal(first.shots,before.shots+1);
   await page.mouse.up({button:'left'});
   await page.evaluate(u=>__viewQA.aimInput(u),unlimited);
   await page.mouse.down({button:'right'});
   await page.mouse.down({button:'left'});
   const aimed=await state();
   assert.ok(aimed.aiming&&aimed.shots===first.shots+1);
   await page.mouse.up({button:'right'});
  }else{
   const next=async n=>page.waitForFunction(k=>__viewQA.aimInput().shots>k,n);
   await next(first.shots);
   await page.mouse.down({button:'right'});
   const aimed=await state();assert.ok(aimed.aiming&&aimed.held);
   await next(aimed.shots);
   await page.mouse.up({button:'right'});
   const hip=await state();assert.ok(!hip.aiming&&hip.held);
   await next(hip.shots);
  }
  await page.mouse.up({button:'left'});
  const end=await state(),fired=end.shots-before.shots;
  assert.deepEqual(end,{...before,shots:end.shots,ammo:before.ammo-(unlimited?0:fired)});
 }
 for(const type of ['sniper','bazooka'])for(const unlimited of [false,true]){
  await page.evaluate(t=>__viewQA.select(t),type);
  const before=await page.evaluate(u=>__viewQA.aimInput(u),unlimited);
  await page.mouse.down({button:'left'});
  await page.locator('#msg.aim-hint').filter({hasText:'правую кнопку мыши'}).waitFor();
  assert.equal(await page.locator('#msg').evaluate(m=>m.style.opacity),'1');
  assert.deepEqual(await page.evaluate(()=>__viewQA.aimInput()),before);
  await page.mouse.down({button:'right'});
  assert.equal(await page.locator('#msg').evaluate(m=>m.style.opacity),'0');
  assert.deepEqual(await page.evaluate(()=>__viewQA.aimInput()),{...before,aiming:true});
  await page.mouse.up({button:'left'});
  await page.mouse.click(640,360);
  await page.mouse.up({button:'right'});
  const after={...before,shots:before.shots+1,ammo:before.ammo-(unlimited?0:1)};
  assert.deepEqual(await page.evaluate(()=>__viewQA.aimInput()),after);
  if(type==='sniper')assert.ok(await page.evaluate(()=>__viewQA.ocular().slots));
  await page.mouse.click(640,360);
  assert.deepEqual(await page.evaluate(()=>__viewQA.aimInput()),after);
 }
 await page.evaluate(()=>__viewQA.aimInput(false));
 const initial=await page.evaluate(()=>window.__viewQA.liveSetup());
 await page.keyboard.press('r');
 await page.waitForFunction(()=>{const s=window.__viewQA.liveSnapshot();return s.reloading&&s.progress>25&&s.pose.reload>.35;},{},{timeout:20000});
 const mid=await page.evaluate(()=>window.__viewQA.liveSnapshot());
 assert.equal(mid.ammo,initial.ammo);assert.ok(mid.pose.reload>.35);
 await page.screenshot({path:join(out,'pistol-live-reload.png')});
 await page.waitForFunction(()=>{const s=window.__viewQA.liveSnapshot();return !s.reloading&&s.ammo>3&&s.pose.reload<.05;},{},{timeout:25000});
 const done=await page.evaluate(()=>window.__viewQA.liveSnapshot());
 assert.equal(done.ammo+done.reserve,initial.ammo+initial.reserve);
 await page.mouse.down({button:'right'});
 const fired=await page.evaluate(()=>window.__viewQA.liveFire());
 await page.mouse.up({button:'right'});
 assert.equal(fired.ammo,done.ammo-1);assert.equal(fired.pose.kick,1);
 writeFileSync(join(out,'weapon-live.json'),JSON.stringify({initial,mid,done,fired},null,2));
 console.log('Actual reload input and visual kick PASS',JSON.stringify({initial,mid,done,fired}));
 assert.deepEqual(errors,[]);assert.deepEqual(shaderErrors,[]);
 writeFileSync(join(out,'weapon-visual.json'),JSON.stringify(results,null,2));
 console.log(JSON.stringify(results.map(x=>({type:x.type,visual:x.visual,pickup:x.pickup,legacy:x.legacy,shared:x.shared,fov:x.aim.fov}))));
 for(const stop of ['pause','over']){
  const order=await page.evaluate(stop=>__viewQA.pelletFrameOrder(stop),stop);
  console.log('Pellet frame order',stop,JSON.stringify(order));
  assert.deepEqual(order.before,['first','prop','corpse','late','tie','equal','stop']);
  assert.deepEqual(order.events,[...order.before,'tail']);
  assert.deepEqual(order.sweeps.map(s=>s.slice(0,2)),[
   ['late','prop'],['first','boar'],['tie','boar'],['prop','prop'],['corpse','corpse'],['equal','obstacle'],['miss','none'],['stop','obstacle'],['tail','obstacle'],
   ['tie','obstacle'],['late','obstacle'],['tail','obstacle']
  ]);
  assert.deepEqual(order.remaining,['tail']);
  assert.equal(order.tailDistance,0);
  assert.equal(order.rng,0);assert.equal(order.sync,2);assert.equal(order.surfaces,2);
  assert.ok(order.stopped&&order.frozen&&order.empty&&order.range&&order.tracers&&order.volley);
 }
 await page.waitForFunction(()=>__viewQA.settled());
 const lethal=await page.evaluate(()=>__viewQA.pelletLethalOrder());
 console.log('Real pellet lethal order',JSON.stringify(lethal));
 assert.deepEqual(lethal.hits,[{id:12002,corpse:false},{id:12001,corpse:true}]);
 assert.deepEqual(lethal.sweeps.map(s=>[s.id,s.kind]),[[12001,'boar'],[12002,'boar'],[12001,'corpse']]);
 assert.ok(lethal.sweeps[1].time<lethal.sweeps[0].time);
 assert.ok(lethal.dead&&lethal.removedPellets);
 assert.equal(lethal.kills,1);assert.equal(lethal.trophies,1);assert.equal(lethal.cash,lethal.expectedCash);assert.equal(lethal.xp,lethal.expectedXp);
 console.log('Weapon visual QA PASS');
}catch(error){await captureBrowserFailure(browser,'weapon-visual');throw error;}
finally{await browser.close();}
