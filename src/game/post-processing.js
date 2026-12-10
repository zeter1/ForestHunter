(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  Object.assign((root.ForestHunter??=Object.create(null)).game??=Object.create(null),api);
})(globalThis,function(){
  'use strict';
  // Composite works on the already ACES-mapped, display-encoded r128 color
  // target. No second tone mapping or output transfer function.
  const postCommon=`
    uniform vec2 postTexel;
    uniform vec4 postAmount;
    float postLuma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
    vec3 postSample(vec2 uv){return texture2D(sceneColor,clamp(uv,postTexel*.5,1.0-postTexel*.5)).rgb;}
  `;
  const postMaskFragment=postCommon+`
    float postContact(vec2 uv,float d,vec2 offset){
      float n=distanceAt(clamp(uv+offset,0.0,1.0));
      float delta=d-n;
      // Only local, shallow depth discontinuities; reject foreground/background
      // silhouettes and distant sky. This is contact AO, not a full SSAO solver.
      return smoothstep(.025,.16,delta)*(1.0-smoothstep(.35,1.25,delta));
    }
    float postHighlight(vec3 c){
      float l=postLuma(c),peak=max(c.r,max(c.g,c.b));
      // LDR highlight extraction, not emissive-object tagging or HDR bloom.
      return l*smoothstep(.78,.97,peak)*smoothstep(.59,.87,l);
    }
    vec3 postMask(vec2 uv){
      float d=distanceAt(uv),ao=0.0,glow=0.0;
      if(postAmount.z>0.0&&d>1.7&&d<45.0){
        vec2 radius=postTexel*clamp(32.0/max(d,1.0),2.0,9.0);
        ao=(postContact(uv,d,vec2(radius.x,0.0))+postContact(uv,d,vec2(-radius.x,0.0))
          +postContact(uv,d,vec2(0.0,radius.y))+postContact(uv,d,vec2(0.0,-radius.y)))*.25;
      }
      if(postAmount.w>0.0){
        vec2 r=postTexel*5.0;
        glow=(postHighlight(postSample(uv+vec2(r.x,r.y)))+postHighlight(postSample(uv-vec2(r.x,r.y)))
          +postHighlight(postSample(uv+vec2(r.x,-r.y)))+postHighlight(postSample(uv+vec2(-r.x,r.y))))*.25;
      }
      // Pack AO, highlight and quantized distance alongside the existing shaft.
      return vec3(ao,glow,min(d/45.0,1.0));
    }`;
  const postFragment=postCommon+`
    vec3 applyPost(vec3 base,vec2 uv,float d,vec4 mask){
      float protect=smoothstep(1.7,3.8,d);
      vec3 c=base;
      if(postAmount.y>0.0){
        // Directional FXAA-style resolve in display color, including near shop
        // geometry. Diagonal taps detect both horizontal and vertical edges.
        float m=postLuma(base);
        float nw=postLuma(postSample(uv+postTexel*vec2(-1.0,1.0)));
        float ne=postLuma(postSample(uv+postTexel*vec2(1.0,1.0)));
        float sw=postLuma(postSample(uv+postTexel*vec2(-1.0,-1.0)));
        float se=postLuma(postSample(uv+postTexel*vec2(1.0,-1.0)));
        float lo=min(m,min(min(nw,ne),min(sw,se)));
        float hi=max(m,max(max(nw,ne),max(sw,se)));
        if(hi-lo>max(.035,hi*.12)){
          vec2 dir=vec2(-(nw+ne-sw-se),nw+sw-ne-se);
          float reduce=max((nw+ne+sw+se)*.03125,.0078125);
          dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+reduce),vec2(-4.0),vec2(4.0))*postTexel;
          vec3 a=.5*(postSample(uv-dir/6.0)+postSample(uv+dir/6.0));
          vec3 b=.5*a+.25*(postSample(uv-dir*.5)+postSample(uv+dir*.5));
          float lb=postLuma(b);
          c=mix(c,(lb<lo||lb>hi)?a:b,postAmount.y);
        }
      }
      if(postAmount.z>0.0&&d>1.7&&d<45.0){
        float confidence=1.0-smoothstep(.25,1.3,abs(mask.a*45.0-d));
        c*=1.0-mask.g*postAmount.z*protect*confidence*(1.0-smoothstep(22.0,45.0,d));
      }
      if(postAmount.w>0.0&&protect>0.0)
        c+=vec3(1.0,.97,.91)*mask.b*postAmount.w*protect*(1.0-c);
      float l=postLuma(c);
      vec3 graded=mix(vec3(l),c,.96);
      // Mild midtone contrast, endpoints remain fixed.
      graded+=(graded-.5)*graded*(1.0-graded)*.16;
      graded*=vec3(1.012,1.0,.993);
      return clamp(mix(c,graded,postAmount.x),0.0,1.0);
    }`;
  function createPostProcessing(THREE){
    let enabled=true,quality='medium',level=0;
    const amounts=new THREE.Vector4(),texel=new THREE.Vector2(1,1);
    const uniforms={postTexel:{value:texel},postAmount:{value:amounts}};
    function update(){
      // Low/adaptive2 retain the existing ACES and DOM vignette without
      // allocating a frame target or adding a fullscreen pass.
      if(!enabled||quality==='low'||level===2)amounts.set(0,0,0,0);
      else if(level===1)amounts.set(.55,.45,0,0);
      else amounts.set(...globalThis.ForestHunter.game.graphicsProfile(quality,level).post);
    }
    function budget(q,l){quality=q;level=Math.max(0,Math.min(2,l||0));update();}
    update();
    return {uniforms,budget,active:()=>amounts.x>0,needsMask:()=>amounts.z>0||amounts.w>0,setSize:(w,h)=>texel.set(1/Math.max(1,w),1/Math.max(1,h)),
      setEnabled:v=>{enabled=Boolean(v);update();},
      snapshot:()=>({enabled,quality,level,active:amounts.x>0,grade:amounts.x,edgeAA:amounts.y,contactAO:amounts.z,bloom:amounts.w,texel:texel.toArray()})};
  }
  return {createPostProcessing,postFragment,postMaskFragment};
});
