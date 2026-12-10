import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const bench=process.env.FOREST_POST_BENCH==='1',hardware=process.env.FOREST_POST_HARDWARE==='1';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:hardware?['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-software-rasterizer']:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const targeted=process.env.FOREST_POST_TARGETED==='1';
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:targeted?2:1});
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const errors=[],shaderErrors=[];observePage(page,errors);
page.on('console',m=>{if(m.type()==='error'&&/WebGLProgram|Shader Error|THREE.WebGL/i.test(m.text()))shaderErrors.push(m.text());});
await installSafePointerLock(page.context(),true);
await page.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
const report={budgets:[],weather:[],views:[],errors,shaderErrors};
try{
 const marker='init();\n}';
 const hook=String.raw`
init();
const post=environment.postProcessing(),vol=environment.volumetric(),weather=environment.weather(),sky=scene.getObjectByName('forest-sky');
const originalUpdate=environment.updateEnvironmentVisuals.bind(environment);
const originalFrame=environment.renderFrame.bind(environment),originalView=updateViewMotion;
let frames=0,enemy,submitSamples=null;
environment.renderFrame=(...args)=>{frames++;if(!submitSamples)return originalFrame(...args);const t=performance.now();try{return originalFrame(...args);}finally{submitSamples.push(performance.now()-t);}};
const snapshot=()=>({...vol.snapshot(),frames,memory:{...renderer.info.memory},programs:renderer.info.programs.length,
 hp:P.hp,ammo:P.weapons[P.curWeapon].curAmmo,score:P.score,trees:_treeColliders.length,props:_propMeshes.length,
 fov:camera.fov,aiming:P.aiming});
function read(){
 const gl=renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
 const pixels=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return pixels;
}
function difference(a,b){
 let changed=0,delta=0,max=0;
 for(let i=0;i<a.length;i+=4){const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);if(d>0)changed++;delta+=d;max=Math.max(max,d);}
 return {changed,mean:delta/(a.length*.75),max};
}
window.__postQA={
 setup:()=>{
  for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  updateAdaptivePerformance=()=>{};updateViewMotion=()=>{};updatePlayer=()=>{};
  environment.updateCampfires=()=>{};environment.updateEnvironmentVisuals=()=>originalUpdate(0);
  for(const p of pickups)p.update=()=>{};
  playerObj.position.set(0,CFG.playerHeight,0);playerObj.rotation.set(0,0,0);
  camera.position.set(0,0,0);camera.rotation.set(0,0,0);originalUpdate(0);
 },
 budget:(q,l=0)=>{setQuality(q,false);PERF.adaptiveLevel=l;applyAdaptiveVisualBudget();originalUpdate(0);},
 view:(x,z,yaw=0,pitch=-.12)=>{
  playerObj.position.set(x,CFG.playerHeight,z);originalUpdate(0);
  const d=sky.material.uniforms.sunDir.value.clone().applyAxisAngle(new THREE.Vector3(0,1,0),yaw);
  d.y+=pitch;d.normalize();camera.lookAt(playerObj.position.clone().addScaledVector(d,100));
 },
 target:name=>{weather.setTarget(name,0);originalUpdate(0);},
 enable:on=>post.setEnabled(on),
 frame:()=>{environment.renderFrame(camera);return snapshot();},
 snapshot,
 compare:()=>{
  post.setEnabled(false);environment.renderFrame(camera);const before=read();
  post.setEnabled(true);environment.renderFrame(camera);return difference(before,read());
 },
 rng:()=>{const old=Math.random;let calls=0;Math.random=()=>{calls++;return old();};try{environment.renderFrame(camera);}finally{Math.random=old;}return calls;},
 enemy:on=>{
  if(!on){if(enemy){scene.remove(enemy.mesh);disposeObject3D(enemy.mesh,true);enemy=null;}return;}
  const d=sky.material.uniforms.sunDir.value;
  enemy=new Boar(new THREE.Vector3(playerObj.position.x+d.x*12+d.z*4,0,playerObj.position.z+d.z*12-d.x*4),1,false,'normal');
 },
 aim:on=>{
  if(on&&!P.weapons.some(w=>w.type==='sniper'))addWeapon('sniper');
  switchWeapon(P.weapons.findIndex(w=>w.type===(on?'sniper':'pistol')));
  setAimState(on);for(let i=0;i<14;i++)originalView(.05);return snapshot();
  },
 detail:name=>{
  const t=_treeColliders.reduce((a,b)=>a.x*a.x+a.z*a.z<b.x*b.x+b.z*b.z?a:b);
  const target=new THREE.Vector3(t.x,.25,t.z);
  if(name==='rock'){const m=scene.getObjectByName('forest-boulders'),a=new THREE.Matrix4();m.getMatrixAt(0,a);target.setFromMatrixPosition(a);target.y+=.45;}
  for(const w of P.weapons)if(w.model)w.model.visible=false;
  playerObj.position.set(target.x+1.6,1.3,target.z+3.7);originalUpdate(0);camera.lookAt(target);
  if(name==='understory'){
   target.set(t.x+2.5,.7,t.z+2.0);
   playerObj.position.set(t.x+3,CFG.playerHeight,t.z+11);originalUpdate(0);camera.lookAt(target);
   enemy=new Boar(new THREE.Vector3(target.x,0,target.z),1,false,'normal');enemy.mesh.rotation.y=Math.PI*.5;
  }
 },
 gpu:()=>{const gl=renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');return {renderer:gl.getParameter(e?e.UNMASKED_RENDERER_WEBGL:gl.RENDERER),vendor:gl.getParameter(e?e.UNMASKED_VENDOR_WEBGL:gl.VENDOR),webgl:gl.getParameter(gl.VERSION)};},
 bench:ms=>new Promise(resolve=>{
  const times=[];let initial,start,last;
  const pct=(a,p)=>{const s=[...a].sort((a,b)=>a-b);return s.length?s[Math.floor((s.length-1)*p)]:null;};
  const tick=t=>{if(start===undefined){start=t;last=t;initial=frames;submitSamples=[];requestAnimationFrame(tick);return;}
   times.push(t-last);last=t;const elapsed=t-start;if(elapsed<ms){requestAnimationFrame(tick);return;}
   const submits=submitSamples;submitSamples=null;const s=snapshot();
   resolve({fps:1000*(frames-initial)/elapsed,frames:frames-initial,elapsed,frameP50:pct(times,.5),frameP95:pct(times,.95),submitP50:pct(submits,.5),submitP95:pct(submits,.95),passes:s.passes,calls:s.calls,triangles:s.triangles,memory:s.memory,programs:s.programs,post:s.post,sceneCalls:s.sceneCalls,sceneTriangles:s.sceneTriangles});
  };requestAnimationFrame(tick);
 }),
 disposeProbe:()=>{
  environment.renderFrame(camera);
  const mem=()=>({...renderer.info.memory,programs:renderer.info.programs.length});
  const before=mem(),old=Math.random;let calls=0,temp,restored=false;
  const tracker=()=>{calls++;return old();};
  Math.random=tracker;
  try{temp=ForestHunter.game.createVolumetricLighting({THREE,renderer});restored=Math.random===tracker;}finally{Math.random=old;}
  temp.budget('high',0);temp.render(scene,camera,sky.material.uniforms.sunDir.value,sunLight,0,0);
  const during=mem();temp.dispose();environment.renderFrame(camera);
  return {before,during,after:mem(),calls,restored};
 },
 campfire:()=>{
  const cf=scene.getObjectByName('forest-prop-campfire');
  playerObj.position.set(cf.position.x,CFG.playerHeight,cf.position.z-4);originalUpdate(0);
  camera.lookAt(cf.position.clone().add(new THREE.Vector3(0,.55,0)));
 },
 canopy:()=>{
  const t=_treeColliders.reduce((best,c)=>((c.x-32)**2+(c.z-21)**2)<((best.x-32)**2+(best.z-21)**2)?c:best);
  const d=sky.material.uniforms.sunDir.value;
  playerObj.position.set(t.x-d.x*7.5+d.z*1.4,CFG.playerHeight,t.z-d.z*7.5-d.x*1.4);originalUpdate(0);
  camera.lookAt(playerObj.position.clone().addScaledVector(d,100).add(new THREE.Vector3(0,-25,0)));
 },
 fx:()=>{FX.update=()=>{};camera.updateMatrixWorld(true);
  FX.flash(new THREE.Vector3(0,-.12,-.88).applyMatrix4(camera.matrixWorld));
  FX.explosion(playerObj.position.clone().addScaledVector(sky.material.uniforms.sunDir.value,5));},
 pause:()=>setPaused(true),
 reduced:on=>{menu.prefs.reduced=on;originalUpdate(0);},
 synthetic:()=>{
  const s=new THREE.Scene(),c=new THREE.PerspectiveCamera(70,camera.aspect,.1,800);
  s.background=new THREE.Color(0x555555);
  const make=(x,y,z,w,h,color)=>{
   const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color,toneMapped:false}));
   m.position.set(x,y,z);s.add(m);return m;
  };
  make(0,0,-5,9,6,0x999999);const edge=make(-.9,0,-4.55,1.8,2,0x111111);
  make(1.1,.4,-4.55,.65,.65,0xffffff);
  const close=make(0,-.55,-1.05,.65,.25,0x666666);
  const sun=new THREE.DirectionalLight(0xffffff,0);
  const dir=new THREE.Vector3(0,0,1),amount=post.uniforms.postAmount.value;
  const render=()=>{vol.render(s,c,dir,sun,0,0);return read();};
  vol.setEnabled(false);post.setEnabled(true);amount.set(.000001,0,0,0);const before=render();
  const result={};
  for(const [name,index,value] of [['edgeAA',1,.24],['contactAO',2,.2],['bloom',3,.1]]){
   amount.set(.000001,0,0,0);amount.setComponent(index,value);
   const after=render();result[name]=difference(before,after);
  }
  // With only a near plane filling the viewport, depth effects
  // must not alter foreground pixels. Edge AA also resolves near silhouettes.
  close.scale.set(15,15,1);amount.set(.000001,0,0,0);const near=render();
  amount.set(.000001,0,.2,.1);result.nearProtection=difference(near,render());
  for(const m of s.children){m.geometry?.dispose();m.material?.dispose();}
  post.setEnabled(true);vol.setEnabled(true);
  return result;
 }
};
}`;
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n');assert.ok(source.includes(marker));
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 const call=(method,...args)=>page.evaluate(([method,args])=>window.__postQA[method](...args),[method,args]);
 const shot=async name=>{await call('frame');await page.screenshot({path:join(out,name+'.png')});};
 const pair=async name=>{
  await call('enable',false);await shot(name+'-before');const before=await call('frame');
  await call('enable',true);await shot(name+'-after');const after=await call('frame');
  for(const k of ['hp','ammo','score','trees','props','aiming','fov'])assert.equal(after[k],before[k],k);
  assert.equal(after.sceneCalls,before.sceneCalls);assert.equal(after.sceneTriangles,before.sceneTriangles);
  return {name,before,after};
 };
 await call('setup');await call('target','clear');await call('view',0,0,0,-.42);
 if(bench){
  report.gpu=await call('gpu');console.log('Verified WebGL backend',JSON.stringify(report.gpu));
  if(hardware)assert.ok(!/swiftshader|software|basic render/i.test(report.gpu.renderer),'hardware backend required');
  report.performance=[];
  for(const q of ['low','medium','high']){
   await call('budget',q,0);await call('enable',true);await page.waitForTimeout(1000);
   for(const on of [false,true,true,false]){
    await call('enable',on);await page.waitForTimeout(500);const s=await call('bench',1800);report.performance.push({quality:q,enabled:on,...s});console.log('AB',q,on,JSON.stringify(s));
   }
  }
  await call('enable',true);await shot('hardware-high');console.log('Post processing A/B benchmark PASS');
 }else if(process.env.FOREST_POST_EDGE_ONLY){
  report.gpu=await call('gpu');
  if(hardware)assert.ok(!/swiftshader|software|basic render/i.test(report.gpu.renderer));
  await call('budget','high',0);report.synthetic=await call('synthetic');
  for(const k of ['edgeAA','contactAO','bloom'])assert.ok(report.synthetic[k].changed>0,k+' must change real framebuffer pixels');
  assert.equal(report.synthetic.nearProtection.changed,0);
  console.log('MSAA color/depth resolve and post effect pixel regression PASS',JSON.stringify(report.synthetic));
 }else if(targeted){
  await call('budget','high',0);const first=await call('frame');
  assert.deepEqual(first.colorSize,[1728,972]);assert.equal(first.post.texel[0],1/1728);
  await page.setViewportSize({width:1000,height:600});await page.waitForTimeout(300);
  const resized=await call('frame');assert.deepEqual(resized.colorSize,[1350,810]);
  await page.setViewportSize({width:1280,height:720});await page.waitForTimeout(300);
  const restored=await call('frame');assert.deepEqual(restored.colorSize,[1728,972]);
  report.dpr={first,resized,restored};
  for(const name of ['root','rock','understory']){
   await call('detail',name);report.views.push(await pair(name));if(name==='understory')await call('enemy',false);
  }
  report.disposal=await call('disposeProbe');
  assert.equal(report.disposal.calls,0);assert.equal(report.disposal.restored,true);
  assert.ok(report.disposal.during.textures>report.disposal.before.textures);
  assert.deepEqual(report.disposal.after,report.disposal.before);
  console.log('Targeted DPR=2, closeups and explicit GPU disposal PASS',JSON.stringify(report.disposal));
 }else{
 for(const q of ['low','medium','high'])for(const level of [0,1,2]){
  await call('budget',q,level);const state=await pair(q+'-'+level);report.budgets.push(state);
  assert.equal(state.after.post.active,q!=='low'&&level!==2);
  assert.equal(state.after.post.contactAO>0,q==='high'&&level===0);
  assert.equal(state.after.post.bloom>0,q==='high'&&level===0);
  if(q==='low'||level===2)assert.equal(state.after.passes,1);
 }
 await call('budget','high',0);report.synthetic=await call('synthetic');
 for(const k of ['edgeAA','contactAO','bloom'])assert.ok(report.synthetic[k].changed>0,k+' must change real framebuffer pixels');
 assert.equal(report.synthetic.nearProtection.changed,0,'depth effects alter protected foreground');
 console.log('Synthetic effect pixel delta',JSON.stringify(report.synthetic));
 for(const state of ['clear','cloudy','overcast','drizzle','rain','fog']){
  await call('target',state);const v=await pair(state);report.weather.push(v);assert.equal(v.after.post.active,true);assert.ok(v.after.passes<=3);
 }
 await call('target','clear');
 for(const [x,z,yaw,pitch,name] of [[32,21,.25,-.2,'forest'],[0,0,Math.PI,-.4,'away'],[12,-9,0,-.7,'ground']]){
  await call('view',x,z,yaw,pitch);report.views.push(await pair(name));
 }
 await call('view',0,0,0,-.42);await call('enemy',true);report.views.push(await pair('enemy'));await call('enemy',false);
 const scoped=await call('aim',true);assert.equal(scoped.fov,14);assert.equal(scoped.aiming,true);
 report.views.push(await pair('aim'));
 const ready=await call('aim',false);assert.equal(ready.fov,75);assert.equal(ready.aiming,false);
 await call('reduced',true);report.views.push(await pair('reduced'));await call('reduced',false);
 report.pixelDelta=await call('compare');assert.ok(report.pixelDelta.changed>100,'post processing must alter real forest pixels');
 report.rng=await call('rng');assert.equal(report.rng,0);
 // A new frustum can lazily upload geometry already present in the world.
 // Warm both locations, then compare repeated visits to the same location.
 const cold=await call('frame');await call('view',25,24,.4,-.4);const firstVisit=await call('frame');
 await call('view',0,0,0,-.42);const start=await call('frame');
 await call('view',25,24,.4,-.4);const moved=await call('frame');
 await call('view',0,0,0,-.42);const returned=await call('frame');
 report.resources={cold,firstVisit,start,moved,returned};
 for(const k of ['geometries','textures']){assert.equal(moved.memory[k],firstVisit.memory[k],k);assert.equal(returned.memory[k],start.memory[k],k);}
 assert.equal(returned.programs,start.programs);
 await page.setViewportSize({width:1024,height:640});await page.waitForTimeout(300);
 const resized=await call('frame');assert.deepEqual(resized.colorSize,[1024,640]);assert.equal(resized.post.texel[0],1/1024);
 await page.setViewportSize({width:1280,height:720});await page.waitForTimeout(300);
 const restored=await call('frame');assert.deepEqual(restored.colorSize,[1280,720]);assert.equal(restored.memory.textures,returned.memory.textures);
 Object.assign(report.resources,{resized,restored});await shot('resized-restored');
 await call('canopy');report.views.push(await pair('canopy'));
 await call('campfire');report.views.push(await pair('campfire'));
 await call('view',0,0,0,-.42);await call('fx');report.views.push(await pair('fx'));
 await call('pause');await page.waitForTimeout(400);const paused=await call('snapshot');await page.waitForTimeout(700);const later=await call('snapshot');
 report.pausedRenderDelta=later.frames-paused.frames;assert.equal(report.pausedRenderDelta,0);
 await page.screenshot({path:join(out,'paused.png')});
 assert.deepEqual(shaderErrors,[]);assert.deepEqual(errors,[]);
 console.log('Post processing checks PASS: presets, weather, actual framebuffer effects, protected foreground, gameplay invariants, resize, resource reuse and pause.');
 }
 assert.deepEqual(shaderErrors,[]);assert.deepEqual(errors,[]);
}catch(e){report.failure=String(e);await captureBrowserFailure(browser,'post-processing-visual');throw e;}
finally{writeFileSync(join(out,'post-processing-report.json'),JSON.stringify(report,null,2));await browser.close();}
