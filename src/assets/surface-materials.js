// Original tileable surface library, Three r128. Render-only, shared and bounded.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.assets??={};
  const cache=new Map(),bindings=new Map(),outdoor=new Map();
  let quality='medium',level=0,wetness=0,uuidSeed=0x9e3779b9,anisotropy=4;
  const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  function hash(x,y,s){let h=Math.imul(x,374761393)^Math.imul(y,668265263)^s;h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;}
  function noise(x,y,nx,ny,s){
    const u=x*nx,v=y*ny,i=Math.floor(u),j=Math.floor(v),f=u-i,g=v-j;
    const a=f*f*(3-2*f),b=g*g*(3-2*g);
    const at=(i,j)=>hash((i%nx+nx)%nx,(j%ny+ny)%ny,s);
    return mix(mix(at(i,j),at(i+1,j),a),mix(at(i,j+1),at(i+1,j+1),a),b);
  }
  function scoped(fn){
    const prior=Math.random;
    Math.random=()=>{uuidSeed=(Math.imul(uuidSeed,1664525)+1013904223)>>>0;return uuidSeed/4294967296;};
    try{return fn();}finally{Math.random=prior;}
  }
  ns.withVisualRandom=scoped;
  function make(T,size,pixels,color,repeat){
    const c=document.createElement('canvas');c.width=c.height=size;
    const ctx=c.getContext('2d'),im=ctx.createImageData(size,size);im.data.set(pixels);ctx.putImageData(im,0,0);
    const tex=scoped(()=>new T.CanvasTexture(c));
    tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.encoding=color?T.sRGBEncoding:T.LinearEncoding;
    tex.anisotropy=anisotropy;tex.repeat.set(...repeat);tex.forestSharedSurface=true;return tex;
  }
  function tiles(T,kind){
    if(cache.has(kind))return cache.get(kind);
    const size=kind==='bark'||kind==='stone'?256:128;
    const height=new Float32Array(size*size),albedo=new Uint8ClampedArray(size*size*4),rough=new Uint8ClampedArray(albedo.length);
    const repeats={bark:[2,2],stone:[2,2],wood:[2,3],fabric:[3,3],metal:[2,2],polymer:[3,3],rust:[2,2]};
    for(let j=0;j<size;j++)for(let i=0;i<size;i++){
      const x=i/size,y=j/size,k=j*size+i,o=k*4;
      const a=noise(x,y,5,5,11),b=noise(x,y,24,24,23),c=noise(x,y,64,64,41),f=hash(i,j,7);
      let h=.5,r=.88,col=[200,200,200];
      if(kind==='bark'){
        const warp=(noise(x,y,7,5,111)-.5)*.11;
        const ridge=noise(x+warp,y,28,5,29),plates=noise(x+warp,y,14,9,47);
        const fissure=1-clamp(Math.abs(ridge-.42)*12);
        h=.35+.33*ridge+.19*plates+.09*c-.27*fissure;
        const l=.65+.27*plates+.16*b-.38*fissure+.07*f;
        col=[136*l,120*l,101*l];r=.87+.1*fissure+.08*b;
      }else if(kind==='stone'){
        const strata=noise(x+y*.18,y,9,27,83),crack=1-clamp(Math.abs(noise(x,y,8,7,89)-.5)*32);
        const l=.68+.27*a+.17*strata+.12*c-.18*crack+.09*f;
        col=[213*l,213*l,205*l];h=.34+.22*strata+.18*b+.12*c-.19*crack;r=.82+.17*b+.03*crack;
      }else if(kind==='wood'){
        const grain=noise(x+(a-.5)*.08,y,34,4,91),split=1-clamp(Math.abs(grain-.37)*23);
        const l=.74+.25*grain+.11*b-.17*split;
        col=[224*l,213*l,192*l];h=.40+.23*grain-.13*split+.08*c;r=.73+.22*grain;
      }else if(kind==='fabric'){
        const weave=(Math.sin(x*Math.PI*64)*Math.sin(y*Math.PI*64)+1)*.5;
        const l=.80+.12*a+.09*weave+.06*f;col=[225*l,225*l,219*l];h=.44+.16*weave+.06*c;r=.87+.1*b;
      }else if(kind==='metal'){
        const brush=noise(x,y,5,64,199),scratch=1-clamp(Math.abs(noise(x,y,4,31,97)-.42)*45);
        const l=.84+.12*a+.05*brush+.12*scratch;
        col=[230*l,234*l,235*l];h=.48+.08*brush-.035*scratch;r=.72+.23*b-.26*scratch;
      }else if(kind==='rust'){
        const corrosion=clamp((a*.55+b*.45-.48)*3);
        col=[mix(225,167,corrosion),mix(224,124,corrosion),mix(218,87,corrosion)];h=.42+.17*b+.12*corrosion;r=.79+.2*corrosion;
      }else{
        const l=.85+.10*a+.07*c+.05*f;col=[228*l,229*l,225*l];h=.43+.11*c+.08*f;r=.83+.15*b;
      }
      height[k]=h;albedo.set([...col,255],o);rough.set([255,Math.round(clamp(r)*255),0,255],o);
    }
    const normal=new Uint8ClampedArray(albedo.length),at=(x,y)=>height[((y+size)%size)*size+(x+size)%size];
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const dx=(at(x-1,y)-at(x+1,y))*1.6,dy=(at(x,y+1)-at(x,y-1))*1.6,l=Math.hypot(dx,dy,1);
      normal.set([128+127*dx/l,128+127*dy/l,128+127/l,255],(y*size+x)*4);
    }
    const repeat=repeats[kind]||[1,1],entry={map:make(T,size,albedo,true,repeat),normal:null,rough:null};
    // Data maps are allocated once, lazily when a Standard material actually needs them.
    entry.data=(wantNormal,wantRough)=>{
      if(wantNormal&&!entry.normal)entry.normal=make(T,size,normal,false,repeat);
      if(wantRough&&!entry.rough)entry.rough=make(T,size,rough,false,repeat);
    };
    // Swap image data in the shared textures, preserving material ownership,
    // UUIDs, quality toggles and the procedural fallbacks during local decode.
    if(ns.forestScans&&(kind==='stone'||kind==='bark')){
      const index=kind==='stone'?0:2;
      function useScan(texture,img){
        const assign=()=>{texture.image=img;texture.needsUpdate=true;};
        if(img.complete&&img.naturalWidth)assign();else img.addEventListener('load',assign,{once:true});
      }
      useScan(entry.map,ns.forestScans[index]);
      const load=entry.data;
      entry.data=(n,r)=>{
        const missing=!entry.normal;
        load(n,r);
        if(missing&&entry.normal)useScan(entry.normal,ns.forestScans[index+1]);
      };
    }
    cache.set(kind,entry);return entry;
  }
  function apply(m,rec){
    const high=globalThis.ForestHunter.game.graphicsProfile(quality,level).rank>=2&&level===0;
    const normal=high&&rec.normalScale>0&&['bark','stone','wood','fabric'].includes(rec.kind);
    const rough=high&&rec.normalScale>0&&['bark','metal'].includes(rec.kind);
    const map=(quality==='low'||level===2)&&rec.kind!=='bark'&&rec.kind!=='stone'?rec.baseMap:rec.maps.map;
    if(m.map!==map){m.map=map;m.needsUpdate=true;}
    if(!m.isMeshStandardMaterial)return;
    if(normal||rough)rec.maps.data(normal,rough);
    const n=normal?rec.maps.normal:null,r=rough?rec.maps.rough:null;
    if(m.normalMap!==n||m.roughnessMap!==r){m.normalMap=n;m.roughnessMap=r;m.needsUpdate=true;}
    if(normal)m.normalScale.set(rec.normalScale,rec.normalScale);
  }
  ns.bindWetSurface=(m,wet)=>{
    if(!outdoor.has(m)){
      outdoor.set(m,{color:m.color.clone(),roughness:m.roughness,wet});
      m.addEventListener('dispose',()=>outdoor.delete(m));
    }
  };
  ns.bindSurface=(T,m,kind,{normalScale=.35,wet=0,detail=true}={})=>{
    const maps=tiles(T,kind),baseMap=m.map;m.userData.forestSurface=kind;
    const rec={maps,kind,baseMap,normalScale:m.isMeshStandardMaterial&&detail?normalScale:0};
    bindings.set(m,rec);apply(m,rec);
    m.addEventListener('dispose',()=>bindings.delete(m));
    if(wet>0)ns.bindWetSurface(m,wet);
    return m;
  };
  ns.surfaceBudget=(q,l,maxAnisotropy=4)=>{
    const next=Math.min(maxAnisotropy,globalThis.ForestHunter.game.graphicsProfile(q,l).anisotropy);
    if(next!==anisotropy){
      anisotropy=next;
      for(const entry of cache.values())for(const tex of [entry.map,entry.normal,entry.rough]){
        if(tex){tex.anisotropy=next;tex.needsUpdate=true;}
      }
    }
    if(q===quality&&l===level)return;
    quality=q;level=l;for(const [m,rec] of bindings)apply(m,rec);
  };
  ns.surfaceWetUniform={value:0};
  ns.surfaceWetness=w=>{
    const next=clamp(w);if(next===wetness||(Math.abs(next-wetness)<.002&&next!==0))return;wetness=next;ns.surfaceWetUniform.value=next;
    for(const [m,rec] of outdoor){
      const f=wetness*rec.wet;m.color.copy(rec.color).multiplyScalar(1-.19*f);
      if(m.isMeshStandardMaterial)m.roughness=mix(rec.roughness,.60,f);
    }
  };
  ns.surfaceStats=()=>({quality,level,wetness,anisotropy,tiles:[...cache.entries()].map(([kind,t])=>({kind,size:t.map.image.width,normal:!!t.normal,rough:!!t.rough})),boundMaterials:bindings.size,outdoor:outdoor.size});
})();
