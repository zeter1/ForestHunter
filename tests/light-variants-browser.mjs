import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {syncPeakLightSlots} from './peak-light-policy.mjs';
import {observePage,installSafePointerLock,captureBrowserFailure} from './browser-diagnostics.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const env=process.env,hardware=env.FOREST_GPU_HARDWARE==='1';
const qualities=(env.FOREST_LIGHT_QUALITIES||'medium,high').split(',');
assert.ok(qualities.length&&qualities.every(q=>['low','medium','high','ultra'].includes(q)));
const candidateOnly=env.FOREST_LIGHT_CANDIDATE_ONLY==='1',peakTail=env.FOREST_LIGHT_PEAK_TAIL==='1',modes=peakTail?['baseline','min-one-light','peak-hold']:candidateOnly?['baseline','min-one-light']:['baseline','stable-flash','min-one-light'];
const weathers=(env.FOREST_LIGHT_WEATHERS||'clear').split(','),levels=(env.FOREST_LIGHT_LEVELS||'0').split(',').map(Number);
assert.ok(weathers.length&&weathers.every(w=>['clear','cloudy','overcast','drizzle','rain','fog'].includes(w)));assert.ok(levels.length&&levels.every(l=>[0,1,2].includes(l)));
const seed=Number(env.FOREST_GPU_SEED||123456789),out=env.QA_OUTPUT||'qa-output';
mkdirSync(out,{recursive:true});
const args=hardware?['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-software-rasterizer']:['--enable-webgl','--enable-unsafe-swiftshader','--use-angle=swiftshader','--ignore-gpu-blocklist'];
const report={schema:3,hardware,qualities,candidateOnly,peakTail,modes,weathers,levels,seed,args,errors:[],shaderErrors:[],cases:[],
 method:'Paused, fixed production scene and actual FX pool calls; exhaustive active muzzle/explosion light count combinations. Same scene state for selected baseline/candidate modes, with repeat baseline. Default retains all three modes and strict exact RGB assertions; candidate-only is a separate strict gate. Weather and adaptive levels are controlled fixtures. Direct production render then canvas PNG readback outside performance measurements. No timing or natural combat claim; light visibility only is varied. Optional peak-tail mode uses the shared peak policy, actual production FX calls for a full burst, then a fixed .1s tail or .2s idle update; compares exact RGB and FX invariants.'};
const save=()=>writeFileSync(join(out,'light-variants-report.json'),JSON.stringify(report,null,2));
function installLightQA(modes,syncPeak){
 const all=[...FX.flashPool,...FX.explosionLightPool];
 const active=()=>({flash:FX.flashPool.filter(f=>f.active).length,explosion:FX.explosionLightPool.filter(f=>f.active).length});
 const lightState=()=>all.map(f=>({active:f.active,visible:f.light.visible,position:f.light.position.toArray(),intensity:f.light.intensity,life:f.life}));
 const visible=()=>all.filter(f=>f.light.visible).length;
 function setMode(mode){
  for(const f of all)f.light.visible=f.active;
  const first=FX.flashPool[0];
  if(!first.active&&first.light.intensity!==0)throw Error('Idle reserved light intensity must be zero');
  if(mode==='stable-flash'||(mode==='min-one-light'&&!all.some(f=>f.active)))first.light.visible=true;
  if(mode==='peak-hold')syncPeak.call(FX);
 }
 function snapshot(){
  return {active:active(),visible:visible(),lights:lightState(),muzzle:FX.muzzleMeshPool.filter(f=>f.active).length,particles:FX.pool.filter(f=>f.active).length,shells:FX.shellPool.filter(f=>f.active).length,tracers:FX.tracerPool.filter(f=>f.active).length,programs:renderer.info.programs.length,quality:SETTINGS.quality,adaptive:PERF.adaptiveLevel,weather:environment.weather().snapshot().target,buffer:[renderer.domElement.width,renderer.domElement.height]};
 }
 function capture(mode){
  setMode(mode);environment.renderFrame(camera);
  return {state:snapshot(),png:renderer.domElement.toDataURL('image/png')};
 }
 const origin=new THREE.Vector3(0,CFG.playerHeight,0),dir=new THREE.Vector3(),side=new THREE.Vector3();
 const fixture=[];
 function point(distance,lateral,y){const p=origin.clone().addScaledVector(dir,distance).addScaledVector(side,lateral);p.y=y;return p;}
 window.__lightQA={
  setup(){
   if(!gamePaused)throw Error('Pause required for fixed visual fixture');
   const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
   const sky=scene.getObjectByName('forest-sky');
   dir.copy(sky.material.uniforms.sunDir.value);dir.y=0;dir.normalize();side.set(-dir.z,0,dir.x);
   playerObj.position.copy(origin);playerObj.rotation.set(0,0,0);camera.position.set(0,0,0);
   camera.lookAt(point(14,0,1.3));
   for(const [i,type] of ['normal','runner','armored','rabid','boss'].entries()){
    const b=new Boar(point(7+i*.65,(i-2)*1.8,0),1,type==='boss',type==='boss'?null:type);
    boars.push(b);fixture.push(b);
   }
   environment.weather().setTarget('clear',0);environment.updateEnvironmentVisuals(0);
   return {renderer:gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER),three:THREE.REVISION,shaderCheck:renderer.debug.checkShaderErrors,flashSlots:FX.flashPool.length,explosionSlots:FX.explosionLightPool.length,fixtures:fixture.map(b=>b.variantKey)};
  },
  quality(q,level,weather){
   PERF.adaptiveLevel=level;setQuality(q,false);environment.weather().setTarget(weather,0);environment.updateEnvironmentVisuals(0);
   for(const b of fixture)b.visual?.setLod(b.mesh.position.distanceTo(playerObj.position),q,level);
   return snapshot();
  },
  matrix(f,e,reverse,peakTail){
   if(!gamePaused)throw Error('Fixture is no longer paused');
   setMode('baseline');FX.update(2);
   if(all.some(x=>x.active||x.light.visible||x.light.intensity!==0))throw Error('FX reset failed');
   if(peakTail){
    FX._lightPeak=1;
    for(let i=0;i<FX.flashPool.length;i++)FX.flash(point(1.7+i*.85,(i-1.5)*.8,1.15));
    for(let i=0;i<FX.explosionLightPool.length;i++)FX.explosion(point(4+i*1.6,(i-1)*1.8,.65));
    syncPeak.call(FX);FX.update(e?.1:.2);
   }else{
    for(let i=0;i<f;i++)FX.flash(point(1.7+i*.85,(i-1.5)*.8,1.15));
    for(let i=0;i<e;i++)FX.explosion(point(4+i*1.6,(i-1)*1.8,.65));
   }
   if(f){FX.shell(point(.8,.3,1.2),'pistol',true);FX.tracer(point(1,0,1.25),point(14,.5,1.1),'pistol');}
   const initial=snapshot(),captures={};
   if(initial.active.flash!==f||initial.active.explosion!==e)throw Error('Production pool count mismatch');
   for(const mode of reverse?[...modes].reverse():modes)captures[mode]=capture(mode);
   captures.repeat=capture('baseline');setMode('baseline');
   return {initial,captures};
  }
 };
}
const browser=await chromium.launch({executablePath:env.CHROME_PATH||undefined,headless:true,args});
try{
 const ctx=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1});
 await installSafePointerLock(ctx,true);
 await ctx.addInitScript(s=>{Math.random=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};},seed);
 const page=await ctx.newPage();observePage(page,report.errors);
 page.on('console',m=>{if(m.type()==='error'&&/WebGL|GLSL|Shader Error/i.test(m.text()))report.shaderErrors.push(m.text());});
 await page.route('**/src/game/runtime.js',async route=>{
  const response=await route.fetch(),source=(await response.text()).replace(/\r\n/g,'\n'),marker='init();\n}';
  assert.equal(source.split(marker).length,2,'runtime QA marker');
  await route.fulfill({response,body:source.replace(marker,'init();\n('+installLightQA.toString()+')('+JSON.stringify(modes)+','+syncPeakLightSlots.toString()+');\n}')});
 });
 await page.goto(env.FOREST_URL||'http://127.0.0.1:8765/');
 await page.waitForFunction(()=>document.documentElement.dataset.forestBoot==='ready');
 await page.locator('#hunt-btn').click();await page.locator('[data-action="choose-start"]').click();
 await page.waitForFunction(()=>!!document.pointerLockElement);
 await page.evaluate(()=>document.exitPointerLock());await page.locator('#pause-screen').waitFor({state:'visible'});
 const call=(method,...args)=>page.evaluate(([method,args])=>window.__lightQA[method](...args),[method,args]);
 report.backend=await call('setup');
 assert.equal(report.backend.three,'128');assert.equal(report.backend.shaderCheck,true);
 assert.match(report.backend.renderer,hardware?/NVIDIA|AMD|Intel|Radeon|GeForce/i:/SwiftShader/i);
 if(hardware)assert.doesNotMatch(report.backend.renderer,/swiftshader|software|llvmpipe|basic render/i);
 assert.ok(report.backend.flashSlots>0&&report.backend.explosionSlots>0);
 console.log('Backend',JSON.stringify(report.backend));save();
 const compare=async captures=>page.evaluate(async caps=>{
  async function pixels(url){const img=await createImageBitmap(await(await fetch(url)).blob()),c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0);const a=g.getImageData(0,0,c.width,c.height).data;img.close();return {w:c.width,h:c.height,a};}
  const a=await pixels(caps.baseline),out={};
  for(const [mode,url] of Object.entries(caps)){if(mode==='baseline')continue;const b=await pixels(url);if(a.w!==b.w||a.h!==b.h)throw Error('Canvas dimensions changed');let sum=0,max=0,changed=0;for(let i=0;i<a.a.length;i+=4){let diff=false;for(let j=0;j<3;j++){const d=Math.abs(a.a[i+j]-b.a[i+j]);sum+=d;max=Math.max(max,d);diff ||= d!==0;}changed+=Number(diff);}out[mode]={width:a.w,height:a.h,changedPixels:changed,meanAbsRGB:sum/(a.w*a.h*3),maxAbsRGB:max};}return out;
 },Object.fromEntries(Object.entries(captures).map(([k,v])=>[k,v.png])));
 for(const q of qualities)for(const weather of weathers)for(const level of levels){
  await call('quality',q,level,weather);
  for(const [f,e] of peakTail?[[0,0],[0,report.backend.explosionSlots]]:Array.from({length:report.backend.flashSlots+1},(_,f)=>Array.from({length:report.backend.explosionSlots+1},(_,e)=>[f,e])).flat()){
   const {initial,captures}=await call('matrix',f,e,(f+e)%2===1,peakTail),states=Object.fromEntries(Object.entries(captures).map(([k,v])=>[k,v.state]));
   const differences=await compare(captures);
   const item={q,weather,level,f,e,initial,states,differences};report.cases.push(item);
   // Preserve the evidence for idle, individual and overlapping effects,
   // saturated pools, and every mismatch. Other cases retain numeric evidence.
   if(peakTail||(f<=1&&e<=1)||(f===report.backend.flashSlots&&e===report.backend.explosionSlots)||Object.values(differences).some(v=>v.changedPixels)){
    for(const [mode,v] of Object.entries(captures))writeFileSync(join(out,q+(weather==='clear'&&level===0?'':'-'+weather+'-l'+level)+'-f'+f+'-e'+e+'-'+mode+'.png'),Buffer.from(v.png.split(',')[1],'base64'));
   }
   save();
   const expected={baseline:f+e,'stable-flash':f+e+Number(f===0),'min-one-light':Math.max(1,f+e),'peak-hold':e?report.backend.flashSlots+report.backend.explosionSlots:1,repeat:f+e};
   for(const [mode,state] of Object.entries(states)){
    assert.equal(state.visible,expected[mode],mode+' light count');
    assert.equal(state.quality,q);assert.equal(state.adaptive,level);assert.equal(state.weather,weather);
    assert.deepEqual(state.active,{flash:f,explosion:e});
    assert.deepEqual(state.lights.map(({visible,...x})=>x),initial.lights.map(({visible,...x})=>x),'light properties changed');
    for(const field of ['muzzle','particles','shells','tracers'])assert.equal(state[field],initial[field],'FX state changed: '+field);
   }
   console.log(JSON.stringify({q,weather,level,f,e,visible:Object.fromEntries(Object.entries(states).map(([k,v])=>[k,v.visible])),differences,programs:states.repeat.programs}));
  }
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.shaderErrors,[]);
 assert.equal(report.cases.length,qualities.length*weathers.length*levels.length*(peakTail?2:(report.backend.flashSlots+1)*(report.backend.explosionSlots+1)));
 const mismatches=report.cases.flatMap(c=>Object.entries(c.differences).filter(([,v])=>v.changedPixels!==0).map(([mode,v])=>({q:c.q,weather:c.weather,level:c.level,f:c.f,e:c.e,mode,...v})));
 report.mismatches=mismatches;assert.deepEqual(mismatches,[],'Exact RGB comparison failed');
 console.log('Light variants visual diagnostic PASS (not performance or production acceptance)');
}catch(error){report.error=String(error);await captureBrowserFailure(browser,'light-variants');throw error;}
finally{save();await browser.close();}
