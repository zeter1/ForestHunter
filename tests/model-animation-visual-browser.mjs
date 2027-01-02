import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const hardware=process.env.FOREST_MODEL_HARDWARE==='1';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:hardware?
 ['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-software-rasterizer']:
 ['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const errors=[],shaderErrors=[];observePage(page,errors);
page.on('console',m=>{if(m.type()==='error'&&/WebGLProgram|Shader Error|THREE.WebGL/i.test(m.text()))shaderErrors.push(m.text());});
await installSafePointerLock(page.context(),true);
await page.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
const report={boars:[],weapons:[],budgets:[],weather:[],errors,shaderErrors};
try{
 const marker='init();\n}';
 const hook=String.raw`init();
let enemy=null,renderCount=0;
const originalRender=environment.renderFrame.bind(environment),originalUpdate=environment.updateEnvironmentVisuals.bind(environment);
environment.renderFrame=(...args)=>{renderCount++;return originalRender(...args);};
const memory=()=>({...renderer.info.memory,programs:renderer.info.programs.length});
const snapshot=()=>({renderCount,memory:memory(),stats:environment.volumetric().snapshot(),paused:gamePaused});
function removeEnemy(){
 if(!enemy)return;
 enemy.removed=true;scene.remove(enemy.mesh);_boarMeshes=_boarMeshes.filter(m=>m.userData.boar!==enemy);
 boars=boars.filter(b=>b!==enemy);disposeObject3D(enemy.mesh,true);enemy=null;
}
const current=()=>P.weapons[P.curWeapon];
const counts=o=>{let meshes=0,triangles=0;o.traverse(c=>{if(c.isMesh){meshes++;triangles+=(c.geometry.index?.count||c.geometry.attributes.position.count)/3;}});return {meshes,triangles};};
const signature=b=>_boarMeshes.filter(m=>m.userData.boar===b).map(m=>[m.geometry.uuid,...m.position.toArray(),...m.quaternion.toArray(),...m.scale.toArray()]);
const combat=w=>({ammo:w.curAmmo,reserve:w.totalAmmo,reloading:w.reloading,reloadLeft:w.reloadLeft,shotCount:P.shotCount,aiming:P.aiming,fov:camera.fov});
const render=()=>{scene.updateMatrixWorld(true);environment.renderFrame(camera);return snapshot();};
function poseWeapon(mode,reduced=false){
 const w=current(),m=w.model;setAimState(mode==='aim');
 const before=combat(w);
 if(mode==='kick')m.kickViewVisual();
 if(mode==='equip')m.equipViewVisual();
 if(mode==='deploy')m.deployViewVisual();
 const frames=['kick','equip','deploy'].includes(mode)?3:60;
 for(let i=0;i<frames;i++)m.updateViewVisual({dt:.016,reloading:mode==='reload',progress:.5,aiming:P.aiming,
   reduced,zoom:w.zoom,moving:mode==='sprint',running:mode==='sprint'});
 const rig=m.children[0],part=rig.getObjectByName('reloadArt'),kick=rig.getObjectByName('kickArt');
 // Independent expected attachment in rig-local coordinates, not read from the implementation.
 const wristGap=(pivot,arm,side)=>new THREE.Vector3(...(w.type==='trap'?[side==='left'?-.025:.025,-.051,.083]:w.type==='mine'?[side==='left'?-.018:.018,-.021,.067]:[0,-.058,.019])).applyQuaternion(pivot.quaternion).add(pivot.position).distanceTo(arm.position);
 const pairs=['right','left'].map(side=>[rig.getObjectByName('hand-'+side),rig.getObjectByName('sleeve-'+side),side]);
 if(pairs.some(([pivot,arm])=>!pivot||!arm||pivot.parent!==rig||arm.parent!==rig))throw Error('Missing direct wrist attachment');
 const wristGaps=pairs.map(pair=>wristGap(...pair));
 const wristControls=pairs.map(([pivot,arm,side],i)=>{
   const saved=arm.position.clone();let displaced,other;
   try{arm.position.x+=.001;displaced=wristGap(pivot,arm,side);other=wristGap(...pairs[1-i]);}
   finally{arm.position.copy(saved);}
   return {side,displaced,other,restored:wristGap(pivot,arm,side)};
 });
 const legacyNonTrapGaps=(w.type==='trap'||w.type==='mine')?null:[new THREE.Vector3(0,-.058,.019).applyQuaternion(rig.children[1].quaternion).add(rig.children[1].position).distanceTo(rig.children[2].position),new THREE.Vector3(0,-.058,.019).applyQuaternion(rig.children[3].quaternion).add(rig.children[3].position).distanceTo(rig.children[4].position)];
 scene.updateMatrixWorld(true);
 return {before,after:combat(w),pose:{...m.userData.pose},rotation:rig.rotation.toArray().slice(0,3),position:rig.position.toArray(),scale:rig.scale.x,
   part:part?.position.toArray()||null,kick:kick?.position.toArray()||null,wristGaps,wristControls,legacyNonTrapGaps,
   muzzle:m.getViewAnchor('muzzle',new THREE.Vector3())?.toArray()||null};
}
window.__modelQA={
 setup:()=>{
  for(const b of [...boars]){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  shops[0].defense.dispose();nextShopTrailAt=Infinity;
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  updateAdaptivePerformance=()=>{};updateViewMotion=()=>{};updatePlayer=()=>{};
  environment.updateCampfires=()=>{};environment.updateEnvironmentVisuals=()=>originalUpdate(0);
  for(const p of pickups)p.update=()=>{};
  playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.set(0,0,0);
  camera.position.set(0,0,0);camera.rotation.set(-.10,0,0);
  setQuality('medium',true);environment.weather().setTarget('clear',0);originalUpdate(0);
  for(const w of P.weapons)w.model.visible=false;
  const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');
  return {renderer:gl.getParameter(e?e.UNMASKED_RENDERER_WEBGL:gl.RENDERER),webgl:gl.getParameter(gl.VERSION)};
 },
 frame:render,snapshot,
 boar:key=>{
  removeEnemy();for(const w of P.weapons)w.model.visible=false;
  playerObj.position.set(0,CFG.playerHeight,0);camera.rotation.set(key==='boss'?.015:-.15,0,0);camera.position.set(0,0,0);
  enemy=new Boar(new THREE.Vector3(0,0,key==='boss'?-7:-4.6),1,key==='boss',key==='boss'?null:key);
  enemy.mesh.rotation.y=.86;enemy.update=()=>{};boars.push(enemy);
  const v=enemy.visual,m=v.mesh,g=m.geometry,ids=g.getAttribute('skinIndex'),weights=g.getAttribute('skinWeight');
  const use=Array(v.bones.length).fill(0);let valid=true;
  for(let i=0;i<ids.count;i++){
   const w=[weights.getX(i),weights.getY(i),weights.getZ(i),weights.getW(i)],si=[ids.getX(i),ids.getY(i),ids.getZ(i),ids.getW(i)];
   valid=valid&&Math.abs(w.reduce((a,b)=>a+b,0)-1)<1e-5&&si.every(x=>x>=0&&x<use.length)&&w.every(x=>x>=0);
   w.forEach((x,j)=>{if(x>.001)use[si[j]]++;});
  }
  const near=g.index.count/3,skeleton=m.skeleton,ray=signature(enemy);
  v.setLod(160,'medium',0);const far=m.geometry.index.count/3;v.setLod(3,'high',0);
  return {key,near,far,valid,uses:use,bones:v.bones.map(b=>b.name),sameSkeleton:skeleton===m.skeleton,sameNear:g===m.geometry,
    ray,visualInRaycast:_boarMeshes.includes(m)};
 },
 contacts:localSpeed=>{
  const v=enemy.visual,scale=enemy.mesh.scale.y,dt=1/60,defs=ForestHunter.assets.boar.bones;
  const tick=()=>v.update(dt,localSpeed*scale,localSpeed>4?'chargeMove':'chase',false,false,false,5,'medium',0);
  for(let i=0;i<60;i++)tick();
  const previous=Array(4).fill(null),errors=[],slide=[],walk=[0,.5,.75,.25];
  for(let n=0;n<100;n++){
   tick();enemy.mesh.updateMatrixWorld(true);
   for(let i=0;i<4;i++){
    const up=2+2*i,lo=up+1,hip=defs[up][2],knee=defs[lo][2];
    const foot=new THREE.Vector3(0,.035-knee[1],hip[2]+.079-knee[2]);
    v.bones[lo].localToWorld(foot);enemy.mesh.worldToLocal(foot);
    const diag=(i===1||i===2)?.5:0,run=v.pose.stride,cycle=(v.pose.phase/(Math.PI*2)+walk[i]+(diag-walk[i])*run)%1;
    if(cycle< v.pose.stance-.05&&cycle>.05){
     errors.push(Math.abs(foot.y-.035));if(previous[i]!==null)slide.push(Math.abs((foot.z-previous[i])/dt+localSpeed));previous[i]=foot.z;
    }else previous[i]=null;
   }
  }
  const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
  return {localSpeed,contacts:errors.length,maxGroundError:Math.max(...errors),meanGroundError:mean(errors),meanStanceSpeedError:mean(slide),
    frequency:v.pose.frequency,stepLength:v.pose.stepLength,stance:v.pose.stance};
 },
 secondary:()=>{
  const v=enemy.visual;let full=0,reduced=0,ear=0;
  for(let i=0;i<180;i++){
   const rm=i>=90;v.update(.02,0,'idle',false,false,false,4,'medium',0,rm);
   const y=Math.abs(v.bones[10].rotation.y);if(rm)reduced=Math.max(reduced,y);else{full=Math.max(full,y);ear=Math.max(ear,Math.abs(v.bones[11].rotation.x));}
  }
  return {full,reduced,ear};
 },
 boarPose:mode=>{
  const v=enemy.visual;v.setLod(3,'medium',0);
  const speed={idle:0,walk:1.6,run:4,sprint:7}[mode]||0;
  if(mode==='far')v.setLod(160,'medium',0);
  else if(mode==='attack')v.update(.065,0,'attack',true,false,false,4,'medium',0);
  else if(mode==='hit')v.update(.045,0,'idle',false,true,false,4,'medium',0);
  else if(mode==='death'){
   enemy.dying=true;for(let i=0;i<30;i++)Boar.prototype.update.call(enemy,.025,playerObj.position);
  }else for(let i=0;i<30;i++)v.update(.02,speed,mode==='sprint'?'chargeMove':mode==='idle'?'idle':'chase',false,false,false,4,'medium',0);
  const state={...v.pose,headZ:v.bones[1].position.z,angles:v.bones.map(b=>b.rotation.toArray().slice(0,3)),ray:signature(enemy)};
  render();return state;
 },
 clearEnemy:removeEnemy,
 weapons:()=>{
  removeEnemy();camera.rotation.set(-.04,0,0);playerObj.position.set(0,CFG.playerHeight,0);
  for(const type of Object.keys(WDEFS)){
   if(P.weapons.some(w=>w.type===type))continue;
   const w=mkWeapon(type);w.model=wmodel(type);w.model.visible=false;camera.add(w.model);P.weapons.push(w);
  }
 },
 weapon:type=>{
  const w=P.weapons.find(w=>w.type===type),idx=P.weapons.indexOf(w);
  for(const o of P.weapons)o.model.visible=false;
  const switched=idx!==P.curWeapon;switchWeapon(idx);w.model.visible=true;
  const equip=w.model.userData.pose.equip;
  w.model.position.set(.25,-.3,-.5);w.model.rotation.set(0,0,0);camera.rotation.set(-.04,0,0);
  poseWeapon('idle');
  const pickup=wmodel(type,false),clone=wmodel(type),get=o=>{const a=[];o.traverse(c=>{if(c.isMesh)a.push(c.geometry);});return a;};
  // The animated pistol press parts are constructed per instance; the art and hand rigs share buffers.
  const cachedGeos=o=>{
   const rig=o.children[0];
   return rig.children.filter((part,i)=>i===0||/^(hand|sleeve)-/.test(part.name)).flatMap(get);
  };
  const vg=cachedGeos(w.model),cg=cachedGeos(clone),pg=get(pickup);
  return {type,switched,equip,view:counts(w.model),pickup:counts(pickup),shared:vg.length===cg.length&&vg.every((g,i)=>g===cg[i]),separate:pg.every(g=>!vg.includes(g)),
   pickupHands:!!pickup.userData.viewmodel,anchors:w.model.userData.visualAnchors};
 },
 weaponPose:poseWeapon,
 fire:()=>{
  const w=current(),m=w.model;camera.rotation.set(.16,0,0);poseWeapon(requiresAim(w)?'aim':'idle');w.reloading=false;w.reloadLeft=0;
  w.curAmmo=Math.max(1,Math.min(2,w.curAmmo));w.lastShot=-1e9;
  playerObj.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  const expectedRay=new THREE.Raycaster();expectedRay.setFromCamera(_screenCenter,camera);
  const expected=m.getViewAnchor('muzzle',new THREE.Vector3()),eject=m.getViewAnchor('eject',new THREE.Vector3());
  const rocketCount=rockets.length,arrowCount=arrows.length;
  const before=combat(w),observed={flash:null,eject:null,anchored:false,tracers:[]};
  const a=FX.flash,b=FX.shell,c=FX.tracer;
  FX.flash=function(p,...args){observed.flash=p.toArray();return a.call(this,p,...args);};
  FX.shell=function(p,t,anchored){observed.eject=p.toArray();observed.anchored=anchored;return b.call(this,p,t,anchored);};
  FX.tracer=function(p,...args){observed.tracers.push(p.toArray());return c.call(this,p,...args);};
  try{shootOnce=true;shoot();}finally{FX.flash=a;FX.shell=b;FX.tracer=c;}
  const gap=(a,b)=>a&&b?new THREE.Vector3().fromArray(a).distanceTo(b):null;
  return {before,after:combat(w),flashGap:gap(observed.flash,expected),ejectGap:gap(observed.eject,eject||expected),anchored:observed.anchored,
    tracerGaps:observed.tracers.map(p=>gap(p,expected)),
    arrowGap:arrows.length>arrowCount?arrows.at(-1).start.distanceTo(expected):null,
    rocketGap:rockets.length>rocketCount?gap(rockets.at(-1).position.toArray(),expected):null,
    rayOriginGap:_shootRay.ray.origin.distanceTo(expectedRay.ray.origin),
    rayDirectionGap:_shootRay.ray.direction.distanceTo(expectedRay.ray.direction),kick:m.userData.pose.kick};
 },
 deploy:()=>{
  const w=current(),m=w.model;camera.rotation.set(0,0,0);poseWeapon('idle');w.reloading=false;w.reloadLeft=0;w.curAmmo=1;w.lastShot=-1e9;
  // Find an unoccupied position without changing any collider.
  let found=false;for(let z=0;z<20&&!found;z+=3)for(let x=0;x<20&&!found;x+=3){
   const p=new THREE.Vector3(x,CFG.playerHeight,z-2.35);
   const target=new THREE.Vector3(x,.02,z-4.70);
   if(!isBlocked(target,.45)&&!deployables.some(d=>!d.removed&&d.mesh.position.distanceToSquared(target)<2.25)){playerObj.position.copy(p);found=true;}
  }
  if(!found)throw Error('No free deploy test position');
  const before=deployables.length,ammo=w.curAmmo;shootOnce=true;shoot();
  return {before,after:deployables.length,ammoBefore:ammo,ammoAfter:w.curAmmo,pose:m.userData.pose.deploy};
 },
 budget:(q,l)=>{
  setQuality(q,true);PERF.adaptiveLevel=l;applyAdaptiveVisualBudget();originalUpdate(0);
  if(enemy)enemy.visual.update(.02,2,'chase',false,false,false,25,q,l);
  const s=render();return {q,l,lod:enemy?.visual.pose.lod,passes:s.stats.passes,memory:s.memory};
 },
 weather:name=>{environment.weather().setTarget(name,0);originalUpdate(0);return {name,weather:environment.weather().snapshot(),...render()};},
 rng:()=>{
  const legacy=WEAPON_MODEL_CACHE.pistol,dummy=new THREE.Group(),old=Math.random;
  let calls=0,restored=false,clone,rig;
  const tracker=()=>{calls++;return old();};Math.random=tracker;
  try{
   clone=ForestHunter.assets.createWeaponVisual(THREE,legacy,'pistol',true);
   rig=ForestHunter.assets.attachBoarVisual(THREE,dummy,null,[],'normal');
   for(let i=0;i<60;i++){
    clone.updateViewVisual({dt:.02,reloading:true,progress:.4,aiming:false,reduced:false,zoom:45});
    rig.update(.02,3,'chase',false,false,false,5,'medium',0);
   }
   restored=Math.random===tracker;
  }finally{Math.random=old;}
  disposeObject3D(clone,true);disposeObject3D(dummy,true);
  return {calls,restored};
 },
 resources:()=>{
  let sharedDisposed=0, ownedDisposed=0, ownedExpected=0;
  const visit=()=>{
   for(const type of Object.keys(WDEFS)){
    const clone=wmodel(type),pickup=wmodel(type,false),watched=new Set();
    for(const root of [clone,pickup]){
     root.traverse(o=>{if(o.isMesh){o.frustumCulled=false;watched.add(o.geometry);watched.add(o.material);}});
     camera.add(root);root.position.set(.25,-.3,-.5);
    }
    const listener=event=>{
     if(event.target.userData.forestSharedWeapon)sharedDisposed++;
     else ownedDisposed++;
    };
    watched.forEach(o=>{
     if(!o.userData.forestSharedWeapon)ownedExpected++;
     o.addEventListener('dispose',listener);
    });
    render();for(const root of [clone,pickup]){camera.remove(root);disposeObject3D(root,true);}
    watched.forEach(o=>o.removeEventListener('dispose',listener));
   }
   return memory();
  };
  visit();const before=visit(),after=visit();
  return {before,after,sharedDisposed,ownedDisposed,ownedExpected};
 },
 pause:()=>setPaused(true)
};
}`;
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n');assert.ok(source.includes(marker));
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 const call=(method,...args)=>page.evaluate(([method,args])=>window.__modelQA[method](...args),[method,args]);
 const verifyWristControls=state=>{
  assert.equal(state.wristControls.length,2);
  if(state.legacyNonTrapGaps!==null)assert.deepEqual(state.wristGaps,state.legacyNonTrapGaps);
  for(const [i,c] of state.wristControls.entries()){
   assert.equal(c.side,['right','left'][i]);
   assert.ok(c.displaced>=1e-6&&Math.abs(c.displaced-.001)<1e-6);
   assert.ok(c.other<1e-6&&c.restored<1e-6);
   assert.equal(c.restored,state.wristGaps[i]);
  }
 };
 const shot=async name=>{await call('frame');await page.screenshot({path:join(out,name+'.png')});};
 report.gpu=await call('setup');console.log('WebGL',JSON.stringify(report.gpu));
 if(hardware)assert.ok(!/swiftshader|software|basic render/i.test(report.gpu.renderer));
 for(const key of ['normal','runner','armored','rabid','boss']){
  const info=await call('boar',key);
  assert.ok(info.valid&&info.uses.every(x=>x>0)&&info.bones.length===13&&info.sameSkeleton&&info.sameNear&&!info.visualInRaycast);
  assert.ok(info.near<12000&&info.far<info.near*.4);
  const contacts=[await call('contacts',2),await call('contacts',4.5)];
  for(const c of contacts){
   assert.ok(c.contacts>30&&c.maxGroundError<.085&&c.meanStanceSpeedError<1.0,'hoof contact/speed '+JSON.stringify(c));
  }
  const secondary=await call('secondary');assert.ok(secondary.full>.10&&secondary.reduced<.06&&secondary.ear>.02);
  const poses={};
  for(const mode of ['idle','walk','run','sprint','attack','hit','far','death']){
   const state=await call('boarPose',mode);assert.ok(state.angles.flat().every(Number.isFinite));
   if(mode!=='death')assert.deepEqual(state.ray,info.ray);
   poses[mode]=state;await shot('boar-'+key+'-'+mode);
  }
  assert.ok(poses.attack.attack>0&&poses.attack.headZ>.80&&poses.hit.recoil>0&&poses.death.death===1&&poses.far.lod==='far');
  report.boars.push({info,contacts,secondary,poses});console.log('2K boar',key,JSON.stringify({near:info.near,far:info.far,contacts,secondary}));
 }
 await call('clearEnemy');await call('weapons');
 for(const type of ['pistol','smg','shotgun','rifle','sniper','crossbow','bazooka','trap','mine']){
  const info=await call('weapon',type);
  assert.ok(info.shared&&info.separate&&!info.pickupHands&&info.view.triangles<30000&&info.pickup.triangles<2500&&info.pickup.triangles<info.view.triangles);
  if(info.switched)assert.equal(info.equip,1);
  const poses={};
  for(const mode of ['idle','aim','reload','sprint','kick','equip','deploy']){
   const state=await call('weaponPose',mode);assert.deepEqual(state.before,state.after);
   assert.ok(state.wristGaps.every(x=>x<1e-6));verifyWristControls(state);poses[mode]=state;
   if(['idle','aim','reload','sprint'].includes(mode))await shot('weapon-'+type+'-'+mode);
  }
   if(info.anchors.frontSight){
    assert.equal(poses.aim.after.fov,type==='sniper'?14:65);
    assert.ok(poses.aim.pose.aim>.99&&poses.aim.scale<1);
   }else assert.ok(Math.abs(poses.aim.scale-1)<1e-8&&poses.aim.pose.aim===0);
  assert.ok(poses.reload.pose.reload>.9&&Math.abs(poses.reload.rotation[2])>.15&&poses.sprint.pose.sprint>.9&&poses.kick.pose.kick>0&&poses.equip.pose.equip>0&&poses.deploy.pose.deploy>0);
  if(info.anchors.muzzle)assert.ok(poses.idle.muzzle.every(Number.isFinite));
  if(poses.reload.part)assert.ok(poses.reload.part[1]<-.08);
  const neutral=await call('weaponPose','idle',true);
  const reduced=await call('weaponPose','reload',true);
  assert.ok(reduced.pose.reload>.9&&reduced.rotation.every((v,i)=>Math.abs(v-neutral.rotation[i])<1e-6));
  assert.ok(reduced.wristGaps.every(x=>x<1e-6));verifyWristControls(neutral);verifyWristControls(reduced);
  const result=info.anchors.muzzle?await call('fire'):await call('deploy');
  if(info.anchors.muzzle){
   assert.equal(result.after.ammo,result.before.ammo-1);assert.equal(result.after.shotCount,result.before.shotCount+1);
   assert.ok(result.flashGap<1e-7&&result.ejectGap<1e-7);
   if(type==='bazooka')assert.ok(result.rocketGap!==null&&result.rocketGap<1e-7&&result.tracerGaps.length===0);
   else if(type==='crossbow')assert.ok(result.arrowGap!==null&&result.arrowGap<1e-7&&result.tracerGaps.length===0);
   else assert.ok(result.tracerGaps.length>0&&result.tracerGaps.every(x=>x<1e-7));
   assert.ok(result.rayOriginGap<1e-7&&result.rayDirectionGap<1e-7&&result.kick===1);
   assert.equal(result.anchored,!!info.anchors.eject);
  }else{assert.equal(result.after,result.before+1);assert.equal(result.ammoAfter,result.ammoBefore-1);assert.equal(result.pose,1);}
  report.weapons.push({info,poses,reduced,result});console.log('2K weapon',type,JSON.stringify({view:info.view,pickup:info.pickup,result}));
 }
 await call('boar','normal');await call('weapon','pistol');
 for(const q of ['low','medium','high'])for(const l of [0,1,2]){
  const b=await call('budget',q,l);report.budgets.push(b);assert.ok(['near','far'].includes(b.lod)&&b.passes>=1);
  if(l===0)await shot('budget-'+q);
 }
 await call('budget','high',0);
 for(const name of ['clear','cloudy','overcast','drizzle','rain','fog']){
  report.weather.push(await call('weather',name));await shot('weather-'+name);
 }
 report.rng=await call('rng');assert.deepEqual(report.rng,{calls:0,restored:true});
 report.resources=await call('resources');assert.equal(report.resources.sharedDisposed,0);
 assert.equal(report.resources.ownedDisposed,report.resources.ownedExpected);
 assert.deepEqual(report.resources.before,report.resources.after);
 await call('pause');await page.waitForTimeout(500);const paused=await call('snapshot');await page.waitForTimeout(1100);const after=await call('snapshot');
 report.pause={before:paused.renderCount,after:after.renderCount};assert.equal(after.renderCount,paused.renderCount);
 assert.deepEqual(errors,[]);assert.deepEqual(shaderErrors,[]);
 writeFileSync(join(out,'model-animation-report.json'),JSON.stringify(report,null,2));
 console.log('2K Model & Animation QA PASS',JSON.stringify({boars:report.boars.length,weapons:report.weapons.length,rng:report.rng,resources:report.resources,pause:report.pause}));
}catch(error){writeFileSync(join(out,'model-animation-partial.json'),JSON.stringify(report,null,2));await captureBrowserFailure(browser,'model-animation');throw error;}
finally{await browser.close();}
