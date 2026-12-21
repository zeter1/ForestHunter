import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {observePage,captureBrowserFailure,installSafePointerLock} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const baseline=process.env.FOREST_VEGETATION_BASELINE==='1';
const hardware=process.env.FOREST_VEGETATION_HARDWARE==='1';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:hardware?['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-software-rasterizer']:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
const out=process.env.QA_OUTPUT||'qa-output';mkdirSync(out,{recursive:true});
const errors=[];observePage(page,errors);
await installSafePointerLock(page.context(),true);
await page.addInitScript(()=>{let seed=123456789;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};});
try{
 await page.route('**/src/game/environment.js',async route=>{
  const response=await route.fetch(),source=await response.text();
  const marker='      upgradeVegetation();';
  if(!source.includes(marker)){await route.fulfill({response,body:source});return;}
  const hook='      const savedRandom=Math.random,seedBefore=visualSeed;let initCalls=0;\n'+
    '      const countedRandom=()=>{initCalls++;return savedRandom();};Math.random=countedRandom;\n'+
    '      try{upgradeVegetation();}finally{const restored=Math.random===countedRandom;Math.random=savedRandom;globalThis.__vegInitProbe={calls:initCalls,restored,visualSeedUnchanged:visualSeed===seedBefore};}';
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.ok(source.includes(marker));
  const hook=`init();
let renderCount=0,enemy=null;
const renderOriginal=environment.renderFrame.bind(environment);
environment.renderFrame=(...args)=>{renderCount++;return renderOriginal(...args);};
window.__vegQA={
 backend:()=>{const gl=renderer.getContext();const ext=gl.getExtension('WEBGL_debug_renderer_info');return gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER);},
 setup:()=>{
  for(const b of boars){b.removed=true;scene.remove(b.mesh);disposeObject3D(b.mesh,true);}
  boars=[];_boarMeshes=[];spawnTimer=-1e9;contract=null;P.damageGrace=1e6;
  updateAdaptivePerformance=()=>{};updateViewMotion=()=>{};updatePlayer=()=>{};
  for(const w of P.weapons)w.model.visible=false;
  return _treeColliders.slice().sort((a,b)=>a.x*a.x+a.z*a.z-b.x*b.x-b.z*b.z).slice(0,6);
 },
 at:(x,z,yaw,pitch,h=CFG.playerHeight)=>{
  playerObj.position.set(x,environment.groundHeight(x,z)+h,z);playerObj.rotation.set(0,yaw,0);
  camera.position.set(0,0,0);camera.rotation.set(pitch,0,0);
  environment.updateEnvironmentVisuals(0);scene.updateMatrixWorld(true);
  environment.renderFrame(camera);
 },
 quality:(q,l=0)=>{setQuality(q,true);PERF.adaptiveLevel=l;applyAdaptiveVisualBudget();},
 weather:(name)=>{environment.weather().setTarget(name,0);environment.updateEnvironmentVisuals(0);},
 snapshot:()=>({colliders:_treeColliders.map(c=>[c.x,c.z,c.r,c.h]),props:_propMeshes.length,structures:structureBoxes.length,
  initProbe:globalThis.__vegInitProbe,renderCount,budget:environment.vegetationSnapshot?.(),memory:{...renderer.info.memory},stats:environment.volumetric().snapshot(),weather:environment.weather().snapshot()}),
 randomCheck:()=>{let calls=0;const old=Math.random;Math.random=()=>{calls++;return old();};try{playerObj.position.x+=4;environment.updateEnvironmentVisuals(0);}finally{Math.random=old;}return calls;},
 reduced:(v)=>{menu.prefs.reduced=v;environment.updateEnvironmentVisuals(0);},
 // Optional GPU readback, restricted to QA. Compare the same seed, device,
 // viewport and route between revisions. This metric also includes parallax.
 grassMotion:(moving)=>{
  environment.weather().configure({weatherSeason:'summer',weatherTime:'day',weatherType:'clear'},true);
  const gl=renderer.getContext(),width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;
  const w=Math.floor(.8*width),x=Math.floor((width-w)/2),bottom=Math.floor(height*.038);
  const y=height-Math.floor(height/2)-bottom,h=bottom-Math.floor(height*.022);
  const pixels=new Uint8Array(4*w*h),frames=80;
  const history=Array.from({length:3},()=>new Uint8Array(w*h));
  let sum=0,spikes=0;
  for(let i=0;i<frames;i++){
   window.__vegQA.at(0,moving ? .085*i : 0,Math.PI,0);
   gl.readPixels(x,y,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   const a=history[i%3],b=history[(i+2)%3],c=history[(i+1)%3];
   for(let j=0;j<a.length;j++){
    a[j]=(54*pixels[j*4]+183*pixels[j*4+1]+19*pixels[j*4+2]+128)>>8;
    if(i<2)continue;
    const delta=Math.abs(b[j]-(a[j]+c[j])*.5);
    sum+=delta;
    if(delta>12)spikes++;
   }
  }
  const n=(frames-2)*w*h;
  return {frames,width,height,mean:sum/n,spikePercent:100*spikes/n,glError:gl.getError()};
 },
 grassCheck:()=>{
  const tiles=scene.children.filter(m=>/^(forest-grass-tile-|forest-ferns-tile-|forest-shrubs-|forest-roots$|forest-trunks-|forest-crown-near-)/.test(m.name));
  const matrix=new THREE.Matrix4();
  const read=()=>tiles.map(m=>{
   const samples=[0,Math.floor(m.count/2),m.count-1].map(i=>{m.getMatrixAt(i,matrix);return matrix.toArray();});
   return [m.name,m.count,m.visible,m.geometry.uuid,m.instanceMatrix.version,m.instanceColor?.version,...samples];
  });
  const first=JSON.stringify(read()),geometries=new Set();
  for(let i=0;i<=160;i++){
   const x=-20+i*.5,z=-51+x*.21;
   playerObj.position.set(x,environment.groundHeight(x,z)+CFG.playerHeight,z);
   environment.updateEnvironmentVisuals(0);
   if(JSON.stringify(read())!==first)return {stable:false,step:i};
   for(const m of tiles)geometries.add(m.geometry.uuid);
  }
  const grass=tiles.filter(m=>m.name.startsWith('forest-grass-tile-')),ferns=tiles.filter(m=>m.name.startsWith('forest-ferns-tile-'));
  return {stable:true,tiles:grass.length,count:grass.reduce((n,m)=>n+m.count,0),fernTiles:ferns.length,fernCount:ferns.reduce((n,m)=>n+m.count,0),lods:new Set(grass.map(m=>m.geometry.uuid)).size,signature:first};
 },
 pressCheck:()=>{
  const result=[];
  for(const name of ['forest-grass-tile-','forest-ferns-tile-','woodland-bilberry-','woodland-mossRock-']){
   const mesh=scene.children.find(m=>m.name.startsWith(name)&&m.instanceMatrix.count>1);
   const i=mesh.instanceMatrix.count-1,matrix=new THREE.Matrix4();
   mesh.getMatrixAt(i,matrix);
   const before=matrix.elements.slice(),solid=name==='woodland-mossRock-';
   const undo=environment.pressGrass(mesh.position.x+before[12],mesh.position.z+before[14]);
   try{
    window.__vegQA.quality('ultra',0);
    mesh.getMatrixAt(i,matrix);
    const e=matrix.elements;
    if(mesh.count<=i||!(solid?e[13]<before[13]-1:e[5]<before[5]*.1))throw Error('Exposed cover '+name);
   }finally{
    undo();
    window.__vegQA.quality('low',0);
   }
   mesh.getMatrixAt(i,matrix);
   if(!before.every((n,k)=>matrix.elements[k]===n))throw Error('Failed to restore '+name);
   result.push(name);
  }
  return result;
 },
 treeVolume:()=>{
  const meshes=scene.children.filter(m=>m.name.startsWith('forest-crown-near-'));
  const trees=meshes.reduce((n,m)=>n+m.count,0),geos=new Map(),positions=[],radii=new Map();
  let maxRadius=0;
  for(const m of meshes){
   const g=m.geometry,info=g.userData;
   if(!info.forestVolume||!m.frustumCulled||m.material.map||m.material.alphaTest||!m.material.depthWrite||!g.attributes.color||!g.attributes.normal)throw Error('Non-volumetric crown '+m.name);
   const tips=m.children[0],image=tips?.material.map?.image;
   if(!tips?.isInstancedMesh||tips.instanceMatrix!==m.instanceMatrix||tips.instanceColor!==m.instanceColor||
      !image?.complete||!image.naturalWidth||!tips.material.depthWrite||tips.material.transparent||
      !tips.material.alphaTest||!tips.geometry.attributes.uv||!g.attributes.uv2||!m.material.aoMap)throw Error('Missing needle detail '+m.name);
   const tipsBands=tips.geometry.userData.bands;
   if(tipsBands.length!==info.bands.length||!info.bands.every((b,i)=>b.y===tipsBands[i].y&&
     (!i||b.y>=info.bands[i-1].y&&b.start>info.bands[i-1].start)))throw Error('Bad branch order '+m.name);
   // Keep the entire shop approach clear, including the transparent tips.
   const reach=Math.max(...[...m.userData.crownProfiles,tips.geometry].map(layer=>{
     const p=layer.attributes.position;
     if(!radii.has(p)){
       let r=0;
       for(let j=0;j<p.count;j++)r=Math.max(r,Math.hypot(p.getX(j),p.getZ(j)));
       radii.set(p,r);
     }
     return radii.get(p);
   }));
   geos.set(g.attributes.position,info);
   const mat=new THREE.Matrix4();
   for(let i=0;i<m.count;i++){
    m.getMatrixAt(i,mat);
    const scale=new THREE.Vector3().setFromMatrixScale(mat);
    maxRadius=Math.max(maxRadius,reach*scale.x,reach*scale.z);
    positions.push([m.position.x+mat.elements[12],m.position.z+mat.elements[14]]);
   }
  }
  const maxPositionError=Math.max(...positions.map(([x,z])=>Math.min(..._treeColliders.map(c=>Math.hypot(x-c.x,z-c.z)))));
  return {trees,maxRadius,colliders:_treeColliders.length,tiles:meshes.length,geometries:[...geos.values()],maxPositionError};
 },
 coverSignature:()=>scene.children.filter(m=>/^(forest-grass-tile-|forest-ferns-tile-|forest-shrubs-|forest-roots$|forest-trunks-|forest-crown-near-)/.test(m.name)).map(m=>[m.name,m.count,m.visible,m.geometry.uuid,m.instanceMatrix.version,m.instanceColor?.version]),
 movementCheck:()=>{
  const meshes=scene.children.filter(m=>/^forest-(trunks-|ferns$|shrubs-|roots$)|^terrain-detail-/.test(m.name));
  const matrix=new THREE.Matrix4(),abrupt=[];
  let previous=null;
  for(let i=0;i<=160;i++){
   const x=i*.25, z=-51+x*.21;
   playerObj.position.set(x,environment.groundHeight(x,z)+CFG.playerHeight,z);
   environment.updateEnvironmentVisuals(0);
   const current=new Map();
   let trees=0;
   for(const mesh of meshes){
    if(!mesh.visible)continue;
    const name=mesh.name.startsWith('forest-grass-')?'grass':mesh.name;
    if(name.startsWith('forest-trunks-'))trees+=mesh.count;
    for(let j=0;j<mesh.count;j++){
     mesh.getMatrixAt(j,matrix);
     const e=matrix.elements;
     current.set(name+':'+e[12]+','+e[14],Math.hypot(e[4],e[5],e[6]));
    }
   }
   if(trees!==_treeColliders.length)return {step:i,trees,expectedTrees:_treeColliders.length};
   if(previous){
    for(const [key,scale] of current)if(scale>.2&&!previous.has(key))abrupt.push(key);
    for(const [key,scale] of previous)if(scale>.2&&!current.has(key))abrupt.push(key);
   }
   previous=current;
  }
  return {abrupt};
 },
 groundCheck:()=>{
  scene.updateMatrixWorld(true);
  const ground=scene.getObjectByName('forest-ground'),mat=new THREE.Matrix4(),ray=new THREE.Raycaster();
  let checks=0,maxError=0,maxColliderError=0;
  for(const m of scene.children.filter(o=>/^forest-(grass-|ferns|roots|trunks-)/.test(o.name))){
   const trunk=m.name.startsWith('forest-trunks-');
   if(trunk)m.geometry.computeBoundingBox();
   for(let i=0;i<m.count;i+=Math.max(1,Math.floor(m.count/12))){
    m.getMatrixAt(i,mat);mat.premultiply(m.matrixWorld);const e=mat.elements;
    ray.set(new THREE.Vector3(e[12],10,e[14]),new THREE.Vector3(0,-1,0));
    const hit=ray.intersectObject(ground,false)[0];if(!hit)throw Error('Missing ground ray');
    const base=trunk?e[13]+m.geometry.boundingBox.min.y*Math.hypot(e[4],e[5],e[6]):e[13];
    maxError=Math.max(maxError,Math.abs(base-hit.point.y));checks++;
    if(trunk)maxColliderError=Math.max(maxColliderError,Math.min(..._treeColliders.map(c=>Math.hypot(c.x-e[12],c.z-e[14]))));
   }
  }
  return {checks,maxError,maxColliderError};
 },
 enemy:(x,z)=>{
  if(enemy){scene.remove(enemy.mesh);disposeObject3D(enemy.mesh,true);}
  enemy=new Boar(new THREE.Vector3(x,0,z),1,false,'normal');
  enemy.mesh.rotation.y=Math.PI;scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  return new THREE.Vector3(x,environment.groundHeight(x,z)+.7,z).project(camera).toArray();
 },
 pause:()=>setPaused(true)
};
}`;
  await route.fulfill({response,body:source.replace(marker,hook)});
 });
 await page.goto(process.env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.getByRole('button',{name:'Выйти на охоту'}).click();await page.waitForFunction(()=>!!document.pointerLockElement);
 const call=(method,...args)=>page.evaluate(([method,args])=>window.__vegQA[method](...args),[method,args]);
 const trees=await call('setup'),t=trees[0],initial=await call('snapshot'),report={baseline,trees:trees.map(({x,z,r,h})=>({x,z,r,h})),initial,views:[]};
 report.renderer=await call('backend');if(hardware){assert.match(report.renderer,/D3D11|Direct3D11/i);assert.ok(!/swiftshader|software|basic render/i.test(report.renderer));}console.log('Backend',report.renderer);
 const shot=async(name,q,l,x,z,yaw,pitch,h)=>{await call('quality',q,l);await call('at',x,z,yaw,pitch,h);await page.screenshot({path:join(out,name+'.png')});const s=await call('snapshot');assert.deepEqual(s.colliders,initial.colliders);assert.equal(s.props,initial.props);report.views.push({name,q,l,budget:s.budget,memory:s.memory,stats:s.stats});return s;};
 if(!baseline){
  report.treeVolume=await call('treeVolume');
  assert.equal(report.treeVolume.trees,report.treeVolume.colliders);
  assert.ok(report.treeVolume.maxRadius<=5.5,'Crown enters the shop approach');
  assert.deepEqual(report.treeVolume.geometries.map(g=>g.kind).sort(),['pine','pine','spruce','young']);
  assert.ok(report.treeVolume.tiles>3&&report.treeVolume.geometries.every(g=>g.needles>1000&&g.shoots>=600&&g.woodSegments>100&&g.triangles>6000)&&report.treeVolume.maxPositionError<.001,JSON.stringify(report.treeVolume));
  console.log('Tree volume PASS',JSON.stringify(report.treeVolume));
  if(process.env.FOREST_GRASS_QUICK==='1'){
   await call('quality','medium',0);
   await call('at',t.x,t.z+8,0,.24);await page.screenshot({path:join(out,'preview-close.png')});
   await call('at',0,-71,0,-.12);await page.screenshot({path:join(out,'preview-forest.png')});
  }
  report.grassChecks=[];
  for(const [q,l] of [['low',0],['medium',0],['high',0],['high',2],['ultra',0],['ultra',2]]){
   await call('quality',q,l);
   const result=await call('grassCheck');
   const {signature,...summary}=result;
   assert.ok(result.stable&&result.tiles>100&&result.count>10000&&result.fernTiles>50&&result.fernCount>1000&&result.lods===1,JSON.stringify({q,l,...summary}));
   report.grassChecks.push({q,l,...summary});
  }
  assert.equal(report.grassChecks[2].count,report.grassChecks[3].count);
  assert.equal(report.grassChecks[4].count,report.grassChecks[5].count);
  await call('quality','low',0);
  report.restored=await call('pressCheck');
  assert.equal(report.restored.length,4);
  for(const q of ['low','medium','high','ultra']){
   await call('quality',q,0);const signature=await call('coverSignature');
   for(const l of [1,2,1,0]){await call('quality',q,l);assert.deepEqual(await call('coverSignature'),signature,q+' adaptive vegetation');}
  }
  await call('quality','medium',0);
  console.log('Grass persistence PASS',JSON.stringify(report.grassChecks));
  if(process.env.FOREST_GRASS_MOTION==='1'){
   const still=await call('grassMotion',false),walk=await call('grassMotion',true);
   assert.equal(still.glError,0);assert.equal(walk.glError,0);
   assert.equal(still.spikePercent,0,'Unexpected changes with fixed clock and camera');
   assert.ok(walk.mean>still.mean&&walk.mean<255,'Missing or invalid motion signal');
   report.grassMotion={still,walk};
   writeFileSync(join(out,'grass-motion.json'),JSON.stringify(report.grassMotion,null,2));
   console.log('Grass motion',JSON.stringify(report.grassMotion));
  }
 }
 if(process.env.FOREST_GRASS_QUICK==='1'){
  await call('at',0,-51,0,-.12);await page.screenshot({path:join(out,'cover-start.png')});
  await call('at',0,-71,0,-.12);await page.screenshot({path:join(out,'cover-approach.png')});
  await call('at',t.x,t.z+8,0,.24);await page.screenshot({path:join(out,'tree-close.png')});
  await call('at',t.x+7,t.z,Math.PI/2,.24);await page.screenshot({path:join(out,'tree-side.png')});
  writeFileSync(join(out,'tree-volume.json'),JSON.stringify(report.treeVolume,null,2));
  assert.deepEqual(errors,[]);
  writeFileSync(join(out,'grass-report.json'),JSON.stringify(report.grassChecks,null,2));
 }else{
 for(const [q,l] of [['low',0],['medium',0],['high',0],['high',1],['high',2]])await shot(q+'-'+l,q,l,t.x,t.z+8,0,.2);
 await shot('trunk-root','high',0,t.x,t.z+3,0,-.28,1.3);
 await shot('grass-close','high',0,t.x+3,t.z+4,0,-.4,.65);
 await shot('mid-distance','high',0,t.x,t.z+32,0,.08);
 await shot('far-distance','high',0,t.x,t.z+65,0,.04);
 for(const w of ['clear','cloudy','overcast','drizzle','rain','fog']){
  await call('weather',w);
  await shot('weather-'+w,'medium',0,t.x,t.z+9,0,.12);
 }
 await call('weather','rain');
 const wind=(await call('snapshot')).weather.windUniform;
 await call('reduced',true);assert.ok((await call('snapshot')).weather.windUniform<wind);
 await call('reduced',false);
 assert.equal(await call('randomCheck'),0);
 if(!baseline){
  assert.ok(initial.budget,'vegetation diagnostic missing');
  assert.deepEqual(initial.initProbe,{calls:0,restored:true,visualSeedUnchanged:true});
  for(const v of report.views){
   assert.ok(v.budget.grassTiles>100&&v.budget.grassNear+v.budget.grassFar<=v.budget.grassCapacity);
   assert.deepEqual(v.budget.geometryIds,initial.budget.geometryIds);
   for(const t of v.budget.trees)assert.equal(t.trunks,t.near+t.far);
  }
  const low=report.views[0].budget,high=report.views[2].budget;
  assert.equal(low.grassNear,0);assert.equal(low.roots,0);
  assert.ok(high.grassFar>0&&high.roots>0&&high.ferns>0&&high.fernTiles>0);
  assert.ok(high.grassNear+high.grassFar>low.grassFar);
  for(const [q,l] of [['medium',0],['high',2]]){
   await call('quality',q,l);
   assert.deepEqual(await call('movementCheck'),{abrupt:[]},q+' movement / adaptive '+l);
  }
  await call('quality','high',0);await call('at',t.x,t.z+8,0,.2);
  const a=await call('snapshot');
  for(let i=0;i<6;i++)await call('at',t.x+i*4,t.z+8,0,.2);
  await call('at',t.x,t.z+8,0,.2);const b=await call('snapshot');
  assert.deepEqual(b.budget.geometryIds,a.budget.geometryIds);
  assert.ok(b.memory.geometries<=a.memory.geometries+2,'geometry resources grew');
  assert.ok(b.memory.textures<=a.memory.textures+1,'texture resources grew');
  report.resourceCheck={before:a.memory,after:b.memory};
  report.groundCheck=await call('groundCheck');
  assert.ok(report.groundCheck.checks>20&&report.groundCheck.maxError<.06&&report.groundCheck.maxColliderError<.001);
  await call('weather','clear');await call('at',t.x+3,t.z+12,0,-.08);
  report.enemyProjection=await call('enemy',t.x+3,t.z+4);
  assert.ok(Math.abs(report.enemyProjection[0])<.9&&Math.abs(report.enemyProjection[1])<.9);
  await call('at',t.x+3,t.z+12,0,-.08);
  await page.screenshot({path:join(out,'enemy-understory.png')});
  await call('pause');await page.waitForTimeout(300);
  const paused=await call('snapshot');await page.waitForTimeout(500);
  report.pausedRenders=(await call('snapshot')).renderCount-paused.renderCount;assert.equal(report.pausedRenders,0);
 }
 assert.deepEqual(errors,[]);
 writeFileSync(join(out,'vegetation-report.json'),JSON.stringify(report,null,2));
 console.log('Vegetation visual checks PASS',baseline?'baseline':'updated');
 }
}catch(e){await captureBrowserFailure(browser,'vegetation-visual');throw e;}finally{await browser.close();}
