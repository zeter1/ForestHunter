// Forest Hunter. Render the moving forest onto the actual rear glass of
// the Blender mesh. The outer camera continues to see the housing and hands.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.assets;
  const rad=Math.PI/360;
  ns.taigaGlass=T=>{
    const material=new T.ShaderMaterial({
      uniforms:{image:{value:null},open:{value:0},pulse:{value:0},drift:{value:new T.Vector2()}},
      extensions:{derivatives:true},
      vertexShader:`
        varying vec2 disc;
        varying vec3 eye;
        void main(){
          disc=(position.xy-vec2(0.,.177))/.053;
          vec4 v=modelViewMatrix*vec4(position,1.);
          eye=normalize(-v.xyz);
          gl_Position=projectionMatrix*v;
        }`,
      fragmentShader:`
        varying vec2 disc;
        varying vec3 eye;
        float pine(vec2 p,float n){
          float t=floor(p.x*n);
          float h=.022+.21*fract(sin(t*42.1)*327.13);
          float w=abs(fract(p.x*n)-.5);
          float crown=h*(1.-1.4*w+.15*fract(7.*p.y/h));
          return 1.-smoothstep(crown-.04,crown+.04,p.y);
        }
        uniform sampler2D image;
        uniform float open,pulse;
        uniform vec2 drift;
        float band(float x,float centre,float width,float aa){
          return 1.-smoothstep(width-aa,width+aa,abs(x-centre));
        }
        void main(){
          vec2 uv=disc;
          float d=length(uv);
          vec2 p=uv*(1.+.27*d*d)+eye.xy*.72;
          p.y+=.10-.09*cos(p.x*3.);
          vec3 sky=mix(vec3(.19,.32,.36),vec3(.011,.04,.074),smoothstep(.0,.94,p.y));
          sky=mix(sky,vec3(.025,.056,.055),pine(p+vec2(.4,.1),15.)*.7);
          sky=mix(sky,vec3(.007,.015,.013),pine(p,7.)*.9);
          sky+=vec3(.055,.105,.094)*smoothstep(.14,1.,-p.y);
          float arc=length((uv-vec2(-.49,.47))*vec2(.85,1.27));
          sky+=vec3(.46,.51,.5)*exp(-9.*arc)+.55*exp(-65.*arc);
          sky+=vec3(.026,.052,.098)*exp(-60.*abs(d-.86));
          vec3 reflection=sky*.56*(1.-.94*smoothstep(.48,1.,d));
          float r=d;
          p=disc;
          float aa=clamp(fwidth(r),.0008,.02);
          float theta=atan(p.y,p.x);
          vec2 edge=p+drift+vec2(.006,-.025)*pulse;
          float e=length(edge);
          float light=.48+.31*sin(theta+.57)+.21*cos(3.*theta+.98);
          // A slight radial distortion and separation of the colour channels
          // only near the outside. The image centre stays fixed.
          vec2 coord=.5+.5*p*(1.-.029*r*r);
          vec3 scene=texture2D(image,coord).rgb;
          scene.r=texture2D(image,coord+.0012*p*r*r).r;
          scene.b=texture2D(image,coord-.0012*p*r*r).b;
          // Coating catches sky on the rim. The pupil drifts independently
          // of the etched centre, which always stays on the camera axis.
          vec3 tint=vec3(.018,.056,.052);
          float shade=.04+.19*smoothstep(.58,.93,e)+.7*smoothstep(.86,1.02,e);
          shade+=.18*smoothstep(.87,.99,r);
          tint+=vec3(.072,.16,.18)*light*exp(-36.*abs(r-.943));
          tint+=vec3(.10,.065,.016)*(1.-light)*exp(-32.*abs(e-.98));
          tint+=vec3(.9,.36,.078)*pulse*smoothstep(.12,1.,r)*max(0.,-p.y);
          shade+=.15*pulse;
          vec3 col=mix(scene,tint,min(.98,shade))*(1.-.95*smoothstep(.943,1.,r));
          col+=.016*light*band(r,.966,.002,aa);
          // Fine interrupted cross, three tapered posts and a tiny amber point.
          vec2 q=abs(p);
          float pixel=max(.0009,fwidth(p.y)*.62);
          float line=max(band(p.x,0.,max(.0016,pixel*.7),pixel),band(p.y,0.,max(.0016,pixel*.7),pixel));
          float thick=max(band(p.y,0.,.010,pixel)*smoothstep(.36,.405,q.x),
                          band(p.x,0.,.010,pixel)*smoothstep(.36,.405,-p.y));
          float hash=max(band(mod(q.x+.046,.092),.046,.0021,pixel)*step(q.y,.014)*step(q.x,.36),
                         band(mod(q.y+.046,.092),.046,.0021,pixel)*step(q.x,.014)*step(q.y,.36));
          float ink=max(max(thick,line),hash)*smoothstep(.018,.022,r)*(1.-smoothstep(.974,.999,r));
          float dotGlow=1.-smoothstep(.006,.010+pixel,r);
          float ret=max(ink,dotGlow)*smoothstep(.42,.91,open);
          col=mix(col,mix(vec3(.001),vec3(.56,.115,.014),dotGlow),ret);
          float coating=.065+.19*smoothstep(.72,.99,r);
          col+=coating*reflection*(1.-ret);
          gl_FragColor=vec4(mix(reflection,col,open),1.);
          #include <tonemapping_fragment>
          #include <encodings_fragment>
        }`
    });
    material.name="taigaGlass";return material;
  };
  ns.taigaOptic=(T,root,rig)=>{
    const smooth=T.MathUtils.smoothstep;
    const pane=rig.getObjectByName('scopeReticle');
    pane.material=pane.material.clone();
    pane.material.userData.forestSharedWeapon=false;
    const uniforms=pane.material.uniforms;
    // At full lift the lens spans 2x at the original 14-degree view.
    // Zoom changes the lens camera only. Store the setting with this view.
    const eye=new T.PerspectiveCamera(14,1,.1,800);
    let magnification=2,scroll=0;
    root.adjustOptic=(delta,mode)=>{
      // Accept mouse detents as well as many small high-resolution pad events.
      const amount=Math.abs(delta);
      const unit=mode===2?1:mode===1?Math.min(amount,3):
        amount>=50&&amount<=125?amount:80;
      if(delta*scroll<0)scroll=0;
      scroll+=delta/unit;
      const steps=Math.trunc(scroll);
      if(!steps)return;
      scroll-=steps;
      magnification=T.MathUtils.clamp(magnification-.5*steps,1,8);
    };
    root.opticPower=()=>magnification;
    root.liveOpticPower=()=>eye.zoom*2;
    let target=null;
    pane.material.addEventListener('dispose',()=>{target?.dispose();target=null;});
    root.renderOptic=(renderer,scene,camera,quality,adaptive,selectCrowns)=>{
      if(!uniforms.open.value)return;
      const size=adaptive>=2||quality==='low'?256:quality==='medium'?384:quality==='high'?512:768;
      if(!target){
        target=new T.WebGLRenderTarget(size,size,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,stencilBuffer:false});
        target.isForestOptic=true;
        uniforms.image.value=target.texture;
      }else if(target.width!==size)target.setSize(size,size);
      camera.getWorldPosition(eye.position);camera.getWorldQuaternion(eye.quaternion);
      const previous=renderer.getRenderTarget(),visible=root.visible;
      const shadows=renderer.shadowMap.autoUpdate,mapping=renderer.toneMapping;
      try{
        root.visible=false;
        renderer.shadowMap.autoUpdate=false;
        if(!renderer.forestOptics)renderer.toneMapping=T.NoToneMapping;
        renderer.setRenderTarget(target);
        selectCrowns?.(eye);
        renderer.render(scene,eye);
      }finally{
        renderer.setRenderTarget(previous);renderer.toneMapping=mapping;
        renderer.shadowMap.autoUpdate=shadows;root.visible=visible;
      }
    };
    let phase=0;
    function projection(camera,t){
      if(!camera?.isPerspectiveCamera)return;
      // Preserve the logical FOV used by input. Interpolate the actual
      // projection on both entry and exit, including a reversed transition.
      const current=75-10*smooth(t,0,.96);
      const zoom=Math.tan(camera.fov*rad)/Math.tan(current*rad);
      if(camera.zoom!==zoom){camera.zoom=zoom;camera.updateProjectionMatrix();}
    }
    root.syncOptic=()=>{scroll=0;projection(root.parent,phase);};
    root.resetOptic=()=>{
      phase=0;uniforms.open.value=0;
      root.userData.pose.aim=0;
    };
    return (raised,dt,reduced,kick,breath)=>{
      phase=reduced?raised:T.MathUtils.clamp(phase+(raised?dt/.32:-dt/.235),0,1);
      const next=magnification*.5;
      if(eye.zoom!==next){
        eye.zoom=reduced||Math.abs(eye.zoom-next)<.001?next:T.MathUtils.lerp(eye.zoom,next,1-Math.exp(-dt*17));
        eye.updateProjectionMatrix();
      }
      projection(root.parent,phase);
      const opening=smooth(phase,.42,.94);
      uniforms.open.value=opening;
      uniforms.pulse.value=reduced?0:kick;
      uniforms.drift.value.set(reduced?0:.009*Math.cos(breath),reduced?0:.014*Math.sin(breath));
      return smooth(phase,0,.96);
    };
  };
})();
