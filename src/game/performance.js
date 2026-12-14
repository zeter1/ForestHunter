(function attachPerformance(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.game??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function createPerformanceModule(){
  'use strict';
  // Wall time only; the simulation still uses its separately bounded dt.
  function createFrameMeter(windowSeconds=4){
    let elapsed=0,frames=0;
    const reset=()=>{elapsed=0;frames=0;};
    function observe(seconds){
      if(!Number.isFinite(seconds)||seconds<=0)return null;
      elapsed+=seconds;frames++;
      if(elapsed+1e-9<windowSeconds)return null;
      const sample={fps:frames/elapsed,meanMs:elapsed*1000/frames,elapsed,frames};
      reset();return sample;
    }
    return {observe,reset};
  }
  function stepAdaptiveWindow(state,fps){
    const level=Math.max(0,Math.min(2,state.level||0));
    if(!Number.isFinite(fps)||fps<=0)return {level,slow:0,fast:0};
    const slow=fps<34&&level<2?(state.slow||0)+1:0;
    const fast=fps>56&&level>0?(state.fast||0)+1:0;
    // Severe slowdowns react in one window; normal changes and recovery
    // require sustained evidence, not a single transient.
    if(slow>=2||(slow&&fps<20))return {level:level+1,slow:0,fast:0};
    if(fast>=3)return {level:level-1,slow:0,fast:0};
    return {level,slow,fast};
  }
  function sceneRenderMode({started,paused,over,cinematic,preview}){
    if(!started)return preview?'preview':'hidden';
    return cinematic||(!paused&&!over)?'live':'static';
  }
  // Selected preset is persisted independently of the adaptive budget.
  const GRAPHICS_PROFILES=Object.freeze(Object.fromEntries(Object.entries({
    low:    {rank:0,anisotropy:4,ratio:.72, dprMin:.72,dprMax:.72,shadow:0,crowns:0,roots:0,grass:180,grassRadius:11,grassNear:0,ferns:18,shrubs:35,dust:155,terrain:[45,20,6],boar:16,rain:450,scatterSamples:0,scatterScale:0,post:[0,0,0,0]},
    medium: {rank:1,anisotropy:4,ratio:1, dprMin:1,dprMax:1,shadow:0,crowns:20,roots:16,grass:700,grassRadius:20,grassNear:8,ferns:55,shrubs:58,dust:155,terrain:[105,45,16],boar:32,rain:1000,scatterSamples:10,scatterScale:.25,post:[.75,.35,0,0]},
    high:   {rank:2,anisotropy:4,ratio:null,dprMin:0,dprMax:1.35,shadow:1024,crowns:34,roots:24,grass:1250,grassRadius:27,grassNear:11,ferns:85,shrubs:78,dust:280,terrain:[200,85,32],boar:48,rain:1800,scatterSamples:16,scatterScale:.35,post:[1,.35,.20,.10]},
    ultra:  {rank:3,foldedGroundCover:true,anisotropy:8,ratio:null,dprMin:1.15,dprMax:1.5,shadow:2048,crowns:46,roots:30,grass:1600,grassRadius:30,grassNear:15,ferns:110,shrubs:90,dust:280,terrain:[240,100,44],boar:62,rain:1800,scatterSamples:24,scatterScale:.45,post:[1,.35,.20,.10]}
  }).map(([key,p])=>[key,Object.freeze({...p,terrain:Object.freeze(p.terrain),post:Object.freeze(p.post)})])));
  const isGraphicsQuality=q=>typeof q==='string'&&Object.prototype.hasOwnProperty.call(GRAPHICS_PROFILES,q);
  const normalizeGraphicsQuality=q=>isGraphicsQuality(q)?q:'medium';
  function graphicsProfile(q,level=0){
    q=normalizeGraphicsQuality(q);
    return GRAPHICS_PROFILES[q==='ultra'&&level>0?'high':q];
  }
  function graphicsPixelRatio(q,level,dpr,width,height,maxBuffer){
    const profile=graphicsProfile(q,level);
    const requested=(profile.ratio??Math.max(profile.dprMin,Math.min(dpr||1,profile.dprMax)))*[1,.86,.72][level];
    return Math.min(requested,maxBuffer/Math.max(1,width,height));
  }
  // Renderer-side viewport policy; the caller owns the scratch Vector2.
  function applyRendererViewport(renderer,viewSize,quality,level,devicePixelRatio,width,height,cap){
    const ratio=graphicsPixelRatio(quality,level,devicePixelRatio,width,height,cap);
    if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
    renderer.getSize(viewSize);
    if(viewSize.x!==width||viewSize.y!==height)renderer.setSize(width,height,false);
  }
  // Resize the existing r128 shadow target in place; do not allocate another target.
  function applySunShadowBudget(renderer,sunLight,shadows,shadowSize,cap){
    if(sunLight){
      sunLight.castShadow=shadows;
      const shadow=sunLight.shadow,size=Math.min(shadows?shadowSize:1024,cap);
      if(shadow.mapSize.x!==size){
        if(shadow.map)shadow.map.setSize(size,size);
        shadow.mapSize.set(size,size);
      }
      if(shadows)renderer.shadowMap.needsUpdate=true;
    }
  }
  return {createFrameMeter,stepAdaptiveWindow,sceneRenderMode,GRAPHICS_PROFILES,isGraphicsQuality,normalizeGraphicsQuality,graphicsProfile,graphicsPixelRatio,applyRendererViewport,applySunShadowBudget};
});
