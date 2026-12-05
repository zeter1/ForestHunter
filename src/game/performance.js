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
  return {createFrameMeter,stepAdaptiveWindow,sceneRenderMode};
});
