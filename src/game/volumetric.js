(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  Object.assign((root.ForestHunter??=Object.create(null)).game??=Object.create(null),api);
})(globalThis,function(){
  'use strict';
  // Screen-space approximation: radial integration of visible sky, not a 3D
  // participating-media solver. Existing depth buffer provides opaque occlusion.
  const quadVertex='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';
  const depthCode=`
    uniform sampler2D sceneDepth;
    uniform vec2 clipRange;
    float distanceAt(vec2 uv){
      float z=texture2D(sceneDepth,uv).r;
      return clipRange.x*clipRange.y/(clipRange.y-z*(clipRange.y-clipRange.x));
    }`;
  const scatterFragment=`
    varying vec2 vUv;
    uniform vec2 sunUV,aspect;
    uniform sampler2D sceneColor;
    uniform int samples;
    uniform vec2 skyDepth;
    ${depthCode}
    ${globalThis.ForestHunter.game.postMaskFragment}
    float skyVisibility(vec2 uv){
      vec2 edge=min(uv,1.0-uv);
      float valid=smoothstep(0.0,.018,min(edge.x,edge.y));
      return valid*smoothstep(skyDepth.x,skyDepth.y,texture2D(sceneDepth,clamp(uv,0.0,1.0)).r);
    }
    void main(){
      float shaft=0.0;
      if(samples>0){
      vec2 delta=(sunUV-vUv)*.96;
      float radius=length((vUv-sunUV)*aspect);
      float sum=0.0,weights=0.0;
      for(int i=0;i<24;i++){
        if(i>=samples)break;
        float t=(float(i)+.5)/float(samples);
        vec2 uv=vUv+delta*t;
        // The radial distance changes linearly along the sample path.
        float source=1.0-smoothstep(0.0,.95,radius*(1.0-.96*t));
        float w=.25+.75*t;
        sum+=skyVisibility(uv)*source*w;weights+=w;
      }
      shaft=pow(sum/max(weights,.001),1.35)*(1.0-smoothstep(.04,1.35,radius));
      }
      vec3 mask=vec3(0.0,0.0,1.0);
      if(postAmount.z>0.0||postAmount.w>0.0)mask=postMask(vUv);
      gl_FragColor=vec4(shaft,mask);
    }`;
  const compositeFragment=`
    varying vec2 vUv;
    uniform sampler2D sceneColor,scatter;
    uniform vec3 lightColor;
    uniform vec4 blastHeat;
    uniform float strength;
    ${depthCode}
    ${globalThis.ForestHunter.game.postFragment}
    void main(){
      vec4 base=texture2D(sceneColor,vUv);
      // Protect first-person equipment and nearby foreground. Distant opaque
      // objects receive only a bounded atmospheric veil, never a white overlay.
      float d=distanceAt(vUv);
      float foreground=smoothstep(2.2,10.0,d);
      if(blastHeat.w>0.0 && foreground>0.0){
        vec2 delta=(vUv-blastHeat.xy)/blastHeat.w;
        float falloff=(1.0-smoothstep(.15,1.0,length(delta)))*(1.0-blastHeat.z*1.25);
        vec2 bend=vec2(sin(delta.y*27.0-blastHeat.z*18.0),cos(delta.x*19.0+blastHeat.z*12.0));
        base.rgb=postSample(vUv+bend*.002*falloff*foreground);
      }
      // Less added energy on the already illuminated sky; retain contrast
      // in front of the forest and its fog instead of bleaching the horizon.
      float skyAttenuation=mix(1.0,.32,smoothstep(70.0,180.0,d));
      vec4 mask=vec4(0.0);
      if(strength>0.0||postAmount.z>0.0||postAmount.w>0.0)mask=texture2D(scatter,vUv);
      if(postAmount.x>0.0)base.rgb=applyPost(base.rgb,vUv,d,mask);
      float a=min(.19,mask.r*strength*foreground*skyAttenuation);
      gl_FragColor=vec4(base.rgb+lightColor*a*(1.0-.65*base.rgb),base.a);
    }`;
  function createVolumetricLighting({THREE,renderer}){
    const supported=renderer.capabilities.isWebGL2||renderer.extensions.has('WEBGL_depth_texture');
    const uv=new THREE.Vector2(),size=new THREE.Vector2(),origin=new THREE.Vector3(),forward=new THREE.Vector3(),point=new THREE.Vector3();
    const heat=new THREE.Vector4(0,0,0,0);
    const clipRange={value:new THREE.Vector2(.1,800)};
    const post=globalThis.ForestHunter.game.createPostProcessing(THREE);
    let enabled=true,quality='medium',level=0,passes=1,strength=0,samples=0,scale=0,calls=0,triangles=0,sceneCalls=0,sceneTriangles=0;
    let colorTarget,scatterTarget,scatterScene,compositeScene,quadCamera,geometry,scatterMaterial,compositeMaterial;
    // r128 UUID allocation uses Math.random; never perturb the gameplay stream.
    let seed=0x6a09e667;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    if(supported){
      const old=Math.random;
      try{
        Math.random=random;
        // r128 resolves color AND depth from this WebGL2 multisample target.
        // The default framebuffer MSAA does not cover the offscreen scene.
        const msaa=renderer.capabilities.isWebGL2&&THREE.WebGLMultisampleRenderTarget&&renderer.capabilities.maxSamples>=2;
        const Target=msaa?THREE.WebGLMultisampleRenderTarget:THREE.WebGLRenderTarget;
        colorTarget=new Target(1,1,{minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:true,stencilBuffer:false,encoding:renderer.outputEncoding});
        if(msaa){colorTarget.samples=Math.min(4,renderer.capabilities.maxSamples);colorTarget.ignoreDepthForMultisampleCopy=false;}
        colorTarget.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);
        scatterTarget=new THREE.WebGLRenderTarget(1,1,{minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false,stencilBuffer:false});
        geometry=new THREE.PlaneGeometry(2,2);
        quadCamera=new THREE.Camera();
        const common={depthTest:false,depthWrite:false,toneMapped:false,vertexShader:quadVertex};
        const derivatives=renderer.capabilities.isWebGL2||renderer.extensions.has('OES_standard_derivatives');
        scatterMaterial=new THREE.ShaderMaterial({...common,fragmentShader:scatterFragment,uniforms:{sceneDepth:{value:colorTarget.depthTexture},clipRange,sunUV:{value:uv},aspect:{value:new THREE.Vector2(1,1)},samples:{value:8},skyDepth:{value:new THREE.Vector2()},sceneColor:{value:colorTarget.texture},...post.uniforms}});
        compositeMaterial=new THREE.ShaderMaterial({...common,defines:derivatives?{FOREST_POST_DERIVATIVES:1}:{},extensions:{derivatives},fragmentShader:compositeFragment,uniforms:{sceneColor:{value:colorTarget.texture},sceneDepth:{value:colorTarget.depthTexture},scatter:{value:scatterTarget.texture},clipRange,blastHeat:{value:heat},lightColor:{value:new THREE.Color()},strength:{value:0},...post.uniforms}});
        scatterScene=new THREE.Scene();compositeScene=new THREE.Scene();
        for(const [scene,material] of [[scatterScene,scatterMaterial],[compositeScene,compositeMaterial]]){
          const mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;scene.add(mesh);
        }
      }finally{Math.random=old;}
    }
    const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
    function budget(q,l){quality=q;level=Math.max(0,Math.min(2,l||0));post.budget(q,level);}
    function render(scene,camera,sunDirection,sun,cloud,rain){
      passes=1;strength=0;samples=0;scale=0;
      const record=()=>{calls+=renderer.info.render.calls;triangles+=renderer.info.render.triangles;};
      calls=triangles=sceneCalls=sceneTriangles=0;
      const fallback=()=>{renderer.render(scene,camera);record();sceneCalls=calls;sceneTriangles=triangles;};
      if(!supported||quality==='low'||level===2||renderer.getRenderTarget())return fallback();
      if(enabled){
        camera.getWorldDirection(forward);camera.getWorldPosition(origin);
        const facing=forward.dot(sunDirection);
        if(facing>.12){
          point.copy(origin).addScaledVector(sunDirection,100).project(camera);
          uv.set(point.x*.5+.5,point.y*.5+.5);
          const edge=Math.max(Math.abs(point.x),Math.abs(point.y));
          const view=smooth(.12,.42,facing)*(1-smooth(1.0,1.65,edge));
          const fog=scene.fog?.density||.0105;
          const haze=.65+1.95*smooth(.006,.036,fog);
          const direct=Math.max(0,sun.intensity/1.12)*(1-.78*cloud)*(1-.92*rain);
          strength=.74*view*haze*direct;
          strength*=smooth(.035,.10,strength);
          if(strength<.002)strength=0;
        }
      }
      if(!strength&&!post.active())return fallback();
      renderer.getDrawingBufferSize(size);
      colorTarget.setSize(size.x,size.y);
      post.setSize(size.x,size.y);
      const maskNeeded=Boolean(strength)||post.needsMask();
      if(maskNeeded){
        const profile=globalThis.ForestHunter.game.graphicsProfile(quality,level);
        if(strength)samples=level===0?profile.scatterSamples:6;
        scale=level===0?profile.scatterScale:.18;
        scatterTarget.setSize(Math.max(1,Math.round(size.x*scale)),Math.max(1,Math.round(size.y*scale)));
      }
      clipRange.value.set(camera.near,camera.far);
      const depthAt=d=>(camera.far-camera.near*camera.far/d)/(camera.far-camera.near);
      scatterMaterial.uniforms.skyDepth.value.set(depthAt(65),depthAt(180));
      scatterMaterial.uniforms.aspect.value.set(size.x/size.y,1);
      scatterMaterial.uniforms.samples.value=samples;
      compositeMaterial.uniforms.lightColor.value.copy(sun.color);
      compositeMaterial.uniforms.strength.value=strength;
      const autoClear=renderer.autoClear;
      try{
        renderer.setRenderTarget(colorTarget);renderer.render(scene,camera);record();sceneCalls=calls;sceneTriangles=triangles;
        // Both fullscreen passes cover every pixel and have depth writes off.
        renderer.autoClear=false;
        if(maskNeeded){renderer.setRenderTarget(scatterTarget);renderer.render(scatterScene,quadCamera);record();}
        renderer.setRenderTarget(null);renderer.render(compositeScene,quadCamera);record();
        passes=maskNeeded?3:2;
      }finally{renderer.setRenderTarget(null);renderer.autoClear=autoClear;}
    }
    function dispose(){
      colorTarget?.dispose();colorTarget?.depthTexture.dispose();scatterTarget?.dispose();
      geometry?.dispose();scatterMaterial?.dispose();compositeMaterial?.dispose();enabled=false;post.setEnabled(false);
    }
    return {heat,budget,render,dispose,postProcessing:()=>post,setEnabled:value=>{enabled=Boolean(value);},snapshot:()=>({supported,enabled,quality,level,passes,strength,samples,scale,calls,triangles,sceneCalls,sceneTriangles,sunUV:uv.toArray(),post:post.snapshot(),colorSize:passes>1?[colorTarget.width,colorTarget.height]:null,sceneMSAA:passes>1?(colorTarget.samples||0):0,target:passes===3?[scatterTarget.width,scatterTarget.height]:null})};
  }
  return {createVolumetricLighting};
});
