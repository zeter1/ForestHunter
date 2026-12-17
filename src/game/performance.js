(function attachPerformance(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.game??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function createPerformanceModule(){
  'use strict';
  const ADAPTIVE_WINDOW_SECONDS=2,ADAPTIVE_RECOVERY_WINDOWS=6;
  // Pointer Lock delivers relative motion. Reject stale or implausible single
  // events without multiplying by frame time or smoothing valid fast flicks.
  function mouseLookDelta(x,y,sensitivity,ageMs,out={}){
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(sensitivity)||sensitivity<=0||
       !Number.isFinite(ageMs)||ageMs>120)return null;
    const yaw=-x*sensitivity,pitch=-y*sensitivity;
    if(Math.abs(yaw)>1.2||Math.abs(pitch)>1.2)return null;
    out.yaw=yaw===0?0:yaw;out.pitch=pitch===0?0:pitch;return out;
  }
  // Heading is independent of pitch, including the vertical look limits.
  function playerHorizontalBasis(yaw,out={}){
    out.x=-Math.sin(yaw);out.z=-Math.cos(yaw);return out;
  }
  // Opt-in bounded frame history. CPU timings are submission/JS timings,
  // not GPU execution times. No sampling allocations and no network traffic.
  function createFrameDiagnostics(capacity=2048){
    const labels=['frame','player','environment','boars','other','render'];
    const data=labels.map(()=>new Float64Array(capacity));
    let count=0,cursor=0,rejectedMouse=0;
    function record(frame,player,environment,boars,other,render){
      if(!Number.isFinite(frame)||frame<=0)return;
      data[0][cursor]=frame;data[1][cursor]=player;data[2][cursor]=environment;
      data[3][cursor]=boars;data[4][cursor]=other;data[5][cursor]=render;
      cursor=(cursor+1)%capacity;count=Math.min(count+1,capacity);
    }
    const percentile=(a,p)=>a.length?a[Math.max(0,Math.ceil(a.length*p)-1)]:null;
    function snapshot(){
      const sorted=i=>Array.from(data[i].subarray(0,count)).sort((a,b)=>a-b);
      const frame=sorted(0);
      const mean=a=>a.length?a.reduce((sum,v)=>sum+v,0)/a.length:null;
      const tailFps=p=>{const n=Math.ceil(count*p);return count>=1/p?1000/mean(frame.slice(-n)):null;};
      const cpu={};
      for(let i=1;i<labels.length;i++){const a=sorted(i);cpu[labels[i]]={meanMs:mean(a),p95Ms:percentile(a,.95),maxMs:a.length?a[a.length-1]:null};}
      return {frames:count,fps:count?1000/mean(frame):null,p50Ms:percentile(frame,.5),p95Ms:percentile(frame,.95),
        p99Ms:percentile(frame,.99),maxMs:frame.length?frame[frame.length-1]:null,
        onePercentLowFps:tailFps(.01),pointOnePercentLowFps:tailFps(.001),
        slowFrames50ms:frame.filter(v=>v>=50).length,slowFrames100ms:frame.filter(v=>v>=100).length,
        rejectedMouse,cpu};
    }
    return {record,snapshot,rejectMouse:()=>{rejectedMouse++;},reset:()=>{cursor=0;count=0;rejectedMouse=0;}};
  }
  function createInputHistory(capacity=512){
    const frames=Array.from({length:capacity},()=>({}));
    let cursor=0,count=0,worst=null,dx=0,dy=0,age=0,accepted=0,rejected=0;
    function mouse(x,y,ms,valid){
      if(Number.isFinite(ms))age=Math.max(age,ms);
      if(valid){dx+=x;dy+=y;accepted++;}else rejected++;
    }
    function record(kind,time,interval,player,camera,move,locked,focus,hidden,impulse,level,programs,renderMs){
      const f=frames[cursor];
      f.kind=kind;f.time=time;f.interval=interval;f.x=player.position.x;f.y=player.position.y;f.z=player.position.z;
      f.yaw=player.rotation.y;f.pitch=camera.rotation.x;f.move=move;f.locked=locked;f.focus=focus;f.hidden=hidden;
      f.knockback=impulse;f.level=level;f.programs=programs;f.renderMs=renderMs;
      f.dx=dx;f.dy=dy;f.maxAge=age;f.accepted=accepted;f.rejected=rejected;
      cursor=(cursor+1)%capacity;count=Math.min(capacity,count+1);
      if(interval>=100&&(!worst||interval>worst.current.interval)){
        const before=count>1?frames[(cursor+capacity-2)%capacity]:null;
        worst={previous:before?{...before}:null,current:{...f}};
      }
      dx=dy=age=accepted=rejected=0;
    }
    function snapshot(){
      const recent=Array.from({length:count},(_,i)=>({...frames[(cursor-count+i+capacity)%capacity]}));
      return {recent,worst,moveBits:['forward','back','left','right','run','fire','aim']};
    }
    return {record,mouse,snapshot};
  }
  function createFrameMeter(windowSeconds=4){
    let elapsed=0,frames=0,longest=0;
    let previousOutlier=false;
    const reset=()=>{elapsed=0;frames=0;longest=0;previousOutlier=false;};
    function observe(seconds){
      if(!Number.isFinite(seconds)||seconds<=0)return null;
      elapsed+=seconds;frames++;longest=Math.max(longest,seconds);
      if(elapsed+1e-9<windowSeconds)return null;
      // A single stall is poor evidence of a sustained GPU bottleneck.
      // Keep raw FPS for the HUD. Only discount an isolated outlier for
      // downshifts, never for recovery. Repeated stalls stay actionable.
      const rest=elapsed-longest;
      const isolated=longest>=.25&&(frames===1||longest>4*rest/(frames-1));
      const fps=frames/elapsed;
      const sample={fps,meanMs:elapsed*1000/frames,elapsed,frames,
        adaptiveFps:isolated&&!previousOutlier?(frames===1?56:Math.min(56,(frames-1)/rest)):fps};
      reset();previousOutlier=isolated;return sample;
    }
    return {observe,reset};
  }
  function stepAdaptiveWindow(state,fps,recoveryWindows=3){
    const level=Math.max(0,Math.min(2,state.level||0));
    if(!Number.isFinite(fps)||fps<=0)return {level,slow:0,fast:0};
    const slow=fps<34&&level<2?(state.slow||0)+1:0;
    const fast=fps>56&&level>0?(state.fast||0)+1:0;
    // Severe slowdowns react in one window; normal changes and recovery
    // require sustained evidence, not a single transient.
    if(slow>=2||(slow&&fps<20-1e-8))return {level:level+1,slow:0,fast:0};
    if(fast>=recoveryWindows)return {level:level-1,slow:0,fast:0};
    return {level,slow,fast};
  }
  // One bit per actor, in original array order. Oversize encounters and
  // small fields retain the direct loop. Index every cell within contact range.
  function createDeployableGrid(worldSize,cellSize,radius){
    const half=worldSize/2,side=Math.floor(worldSize/cellSize)+1;
    const cells=new Uint32Array(side*side);
    const cell=x=>Math.max(0,Math.min(side-1,Math.floor((x+half)/cellSize)));
    function build(actors){
      if(actors.length>32)return false;
      cells.fill(0);
      for(let i=0;i<actors.length;i++){
        const {x,z}=actors[i].mesh.position;
        const x0=cell(x-radius),x1=cell(x+radius),z0=cell(z-radius),z1=cell(z+radius);
        for(let row=z0;row<=z1;row++)for(let col=x0;col<=x1;col++)cells[row*side+col]|=1<<i;
      }
      return true;
    }
    return {build,near:(x,z)=>cells[cell(z)*side+cell(x)]};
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
  return {ADAPTIVE_WINDOW_SECONDS,ADAPTIVE_RECOVERY_WINDOWS,mouseLookDelta,playerHorizontalBasis,createFrameDiagnostics,createInputHistory,createDeployableGrid,createFrameMeter,stepAdaptiveWindow,sceneRenderMode,GRAPHICS_PROFILES,isGraphicsQuality,normalizeGraphicsQuality,graphicsProfile,graphicsPixelRatio,applyRendererViewport,applySunShadowBudget};
});
