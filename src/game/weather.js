(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  Object.assign((root.ForestHunter??=Object.create(null)).game??=Object.create(null),api);
})(globalThis,function(){
  'use strict';
  // Visual-only weather; no simulation state, storage, or gameplay RNG.
  const WEATHER=Object.freeze({
    clear:    [0,0,.0105,.12,1.12,.72,.26,.20,0],
    cloudy:   [.55,0,.012,.32,.82,.78,.28,.24,0],
    overcast: [.94,0,.017,.48,.36,.83,.31,.25,0],
    drizzle:  [.97,.34,.020,.52,.25,.78,.30,.23,.55],
    rain:     [1,1,.026,.85,.13,.69,.27,.20,1],
    fog:      [.82,0,.047,.18,.30,.83,.32,.24,.25]
  });
  const sequence=[['clear',45],['cloudy',36],['overcast',28],['drizzle',40],['rain',45],['fog',38]];
  const keys=['cloud','rain','fog','wind','sun','hemi','ambient','fill','wet'];
  const palette={
    clear:[0x668da9,0xa0aaa4,0xffdfaa],
    cloudy:[0x71899b,0xa0aaa7,0xf5dfc2],
    overcast:[0x858f99,0x939fa1,0xc3cdd5],
    drizzle:[0x76828d,0x87979e,0xb7c9d6],
    rain:[0x626e7c,0x788b95,0xa9bdcf],
    fog:[0x9aadb1,0xb1bcb9,0xd1d9d4]
  };
  const maxDrops=1800;
  function createWeatherSystem({THREE,scene,sky,sun,hemi,ambient,fill}){
    let elapsed=0,held=0,index=0,target='clear',manual=false,transition=1,duration=12,dirty=true,lastWet=-1;
    let current=WEATHER.clear.slice(),from=current.slice(),quality='medium',level=0,wetness=0,ground=null,groundColor=null,groundRoughness=1;
    const colors=Object.fromEntries(Object.entries(palette).map(([k,v])=>[k,v.map(c=>new THREE.Color(c))]));
    let colorFrom=colors.clear.map(c=>c.clone()),colorNow=colors.clear.map(c=>c.clone());
    const time={value:0},wind={value:.12},advection={value:0};
    const u=sky.material.uniforms;
    const {graphicsProfile}=globalThis.ForestHunter.game;
    // r128 constructors allocate UUIDs with Math.random. Scope those synchronous
    // allocations to an independent stream, restoring the original in finally.
    let seed=0x8b7f4a19;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const originalRandom=Math.random;
    let drops;
    try{
      Math.random=random;
      const geometry=new THREE.BufferGeometry(),positions=new Float32Array(maxDrops*6);
      const phases=new Float32Array(maxDrops*2);
      for(let i=0;i<maxDrops;i++){
        const x=(random()-.5)*36,z=(random()-.5)*36,y=random()*18;
        for(let j=0;j<2;j++){const k=i*2+j;positions.set([x,y,z],k*3);phases[k]=j;}
      }
      geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
      geometry.setAttribute('tip',new THREE.BufferAttribute(phases,1));
      geometry.setDrawRange(0,0);
      const material=new THREE.ShaderMaterial({
        uniforms:{weatherTime:time,weatherWind:wind,weatherDrift:advection,amount:{value:0}},
        transparent:true,depthWrite:false,depthTest:true,
        vertexShader:
          'uniform float weatherTime,weatherWind,weatherDrift;attribute float tip;varying float fade;void main(){'+
          'vec3 p=position;float speed=15.0+fract(position.x*.731)*5.0;'+
          'p.y=mod(p.y-weatherTime*speed,18.0)-2.5;'+
          'p.x=mod(p.x+18.0+weatherDrift*3.0-modelMatrix[3].x,36.0)-18.0;'+
          'p.z=mod(p.z+18.0+weatherDrift*1.1-modelMatrix[3].z,36.0)-18.0;'+
          'p+=tip*vec3(-weatherWind*.12,.34,-weatherWind*.045);'+
          'vec4 mv=modelViewMatrix*vec4(p,1.0);float d=length(mv.xyz);'+
          'fade=smoothstep(1.0,3.0,d)*(1.0-smoothstep(10.0,21.0,d))*smoothstep(-2.5,-1.7,p.y);'+
          'gl_Position=projectionMatrix*mv;}',
        fragmentShader:'uniform float amount;varying float fade;void main(){gl_FragColor=vec4(.71,.82,.89,fade*amount*.68);}'
      });
      drops=new THREE.LineSegments(geometry,material);
    }finally{Math.random=originalRandom;}
    drops.name='forest-weather-rain';drops.visible=false;drops.frustumCulled=false;drops.raycast=()=>{};scene.add(drops);
    function setGround(material){ground=material;groundColor=material.color.clone();groundRoughness=material.roughness;}
    const wave={value:new THREE.Vector3(0,0,10)};
    const grassTouch={value:new THREE.Vector3(0,0,10)};
    function brush(point){
      if(grassTouch.value.z>.18)grassTouch.value.set(point.x,point.z,0);
    }
    function ripple(point){wave.value.set(point.x,point.z,0);}
    // Physical actor positions are read only. Pressure is visual and fades as
    // feet leave a tuft, independently of permanent trap/mine compression.
    const feet={value:Array.from({length:9},()=>new THREE.Vector2(1e4,1e4))};
    function bendGrass(player,actors,reduced){
      let n=0;
      if(!reduced){
        feet.value[n++].set(player.x,player.z);
        if(actors)for(const b of actors){
          if(b.removed||b.dead||!b.mesh)continue;
          const p=b.mesh.position;
          feet.value[n++].set(p.x,p.z);if(n===feet.value.length)break;
        }
      }
      while(n<feet.value.length)feet.value[n++].set(1e4,1e4);
    }
    function windMaterial(material,canopy=false,meadow=false){
      const previous=material.onBeforeCompile,cache=material.customProgramCacheKey.bind(material);
      material.onBeforeCompile=function(shader,renderer){
        previous.call(this,shader,renderer);
        if(meadow){
          shader.uniforms.walkers=feet;
          shader.vertexShader='uniform vec2 walkers[9];\n'+shader.vertexShader;
        }
        shader.uniforms.weatherTime=time;shader.uniforms.weatherWind=wind;shader.uniforms.blastWave=wave;shader.uniforms.grassTouch=grassTouch;
        shader.vertexShader='uniform vec3 blastWave,grassTouch;uniform float weatherTime, weatherWind;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n#ifdef USE_INSTANCING\n'+
          'vec2 rootPos=(modelMatrix*instanceMatrix[3]).xz;'+
          (canopy?'':'float phase=dot(rootPos,vec2(.17,.23));'+
          'if(grassTouch.z<.3){vec2 away=rootPos-grassTouch.xy;float r=length(away);'+
          'float sway=sin(grassTouch.z*21.)*(1.-smoothstep(.0,.30,grassTouch.z))*(1.-smoothstep(.1,.8,r));'+
          'transformed.xz+=vec2(dot(instanceMatrix[0].xz,away),dot(instanceMatrix[2].xz,away))*max(0.,position.y)*sway*.46/max(r,.1);}'+
          (meadow?`
            float strength=0.;
            vec2 push=vec2(0.);
            vec2 eyeDelta=rootPos-cameraPosition.xz;
            if(dot(eyeDelta,eyeDelta)<1296.){
              for(int i=0;i<9;i++){
                vec2 delta=rootPos-walkers[i];
                float weight=1.-smoothstep(.06,.68,dot(delta,delta));
                strength=max(strength,weight);
                push+=delta*weight;
              }
              strength*=1.-smoothstep(784.,1296.,dot(eyeDelta,eyeDelta));
              transformed.y*=1.-.72*strength;
              transformed.xz+=vec2(dot(instanceMatrix[0].xz,push),dot(instanceMatrix[2].xz,push))*position.y*strength*.62;
            }
            phase+=sin(dot(rootPos,vec2(.73,.38))-.83*weatherTime)*.58;
          `:'')+
          'float bend=position.y*position.y*weatherWind;'+
          'transformed.x+=sin(weatherTime*2.1+phase)*bend*.33;'+
          'transformed.z+=cos(weatherTime*1.7+phase)*bend*.19;')+
          'if(blastWave.z<1.6){vec2 away=rootPos-blastWave.xy;float r=length(away);'+
          'float age=blastWave.z-r*.075;float s=clamp(age,0.,.85);'+
          'float pulse=sin(s*12.)*exp(-s*4.)*(1.-smoothstep(1.,8.,r))*(1.-smoothstep(.64,.85,s));'+
          // A rotated log already flexes against the terrain. A local XZ
          // impulse on that mesh would push the settled boughs underground.
          (canopy?'if(dot(modelMatrix[1].xz,modelMatrix[1].xz)<.00001)transformed.xz+=away/max(.1,r)*pulse*.32;':
          'float amp=max(0.,position.y)*pulse;transformed.y-=abs(amp)*.74;'+
          'transformed.xz+=vec2(dot(instanceMatrix[0].xz,away),dot(instanceMatrix[2].xz,away))/max(.1,r)*amp;')+
          '}\n#endif');
      };
      const priorKey=cache();material.customProgramCacheKey=()=>priorKey+(canopy?'|weather-canopy-v3':'|weather-wind-v2');
    }
    function setTarget(name,seconds=12,override=true){
      if(!Object.hasOwn(WEATHER,name)||!Number.isFinite(seconds)||seconds<0)throw new RangeError('Invalid weather target');
      manual=override;target=name;from=current.slice();colorFrom=colorNow.map(c=>c.clone());
      transition=0;duration=seconds;dirty=true;
    }
    function budget(q,l){quality=q;level=Math.max(0,Math.min(2,l||0));}
    function update(dt,position,reducedMotion=false){
      dt=Number.isFinite(dt)?Math.max(0,dt):0;
      elapsed+=dt;held+=dt;
      grassTouch.value.z=reducedMotion||quality==='low'||level>=2?10:Math.min(10,grassTouch.value.z+dt);
      wave.value.z=reducedMotion||quality==='low'||level>=2?10:Math.min(10,wave.value.z+dt);
      if(!manual&&held>=sequence[index][1]){
        held-=sequence[index][1];index=(index+1)%sequence.length;
        setTarget(sequence[index][0],12,false);
      }
      const before=transition;
      transition=duration===0?1:Math.min(1,transition+dt/duration);
      // Once a transition settles, do not rewrite light and fog state every frame.
      if(dirty||before!==transition){
        const t=transition*transition*(3-2*transition),goal=WEATHER[target];
        for(let i=0;i<keys.length;i++)current[i]=from[i]+(goal[i]-from[i])*t;
        for(let i=0;i<3;i++)colorNow[i].copy(colorFrom[i]).lerp(colors[target][i],t);
        u.cloudCover.value=current[0];u.top.value.copy(colorNow[0]);
        scene.fog.color.copy(colorNow[1]);scene.fog.density=current[2];
        sun.color.copy(colorNow[2]);sun.intensity=current[4];
        hemi.intensity=current[5];ambient.intensity=current[6];fill.intensity=current[7];
        dirty=false;
      }
      const rain=current[1],breeze=current[3],wet=current[8];
      time.value=elapsed;wind.value=breeze*(reducedMotion?.22:1);
      // Integrate the displacement rather than multiplying age by changing wind.
      // Particle positions remain world-relative as the pool follows the player.
      advection.value+=dt*wind.value;u.cloudDrift.value=advection.value;
      u.cloudDetail.value=graphicsProfile(quality,level).rank>=2&&level===0?1:0;
      if(Math.abs(wet-wetness)<.0001)wetness=wet;
      else wetness+=(wet-wetness)*(1-Math.exp(-dt/(wet>wetness?5:18)));
      if(ground){
        const w=wetness*(quality==='low'||level===2?.35:1);
        if(w!==lastWet){
          ground.color.copy(groundColor).multiplyScalar(1-.24*w);
          ground.roughness=groundRoughness+(0.48-groundRoughness)*w;lastWet=w;
        }
      }
      const count=Math.round(Math.min(maxDrops,graphicsProfile(quality,level).rain)*[1,.65,.38][level]*rain*(reducedMotion?.35:1));
      drops.visible=count>0;
      if(drops.geometry.drawRange.count!==count*2)drops.geometry.setDrawRange(0,count*2);
      drops.material.uniforms.amount.value=Math.min(1,rain*2.6);
      drops.position.set(position.x,position.y,position.z);
    }
    function snapshot(){
      return {target,elapsed,transition,manual,...Object.fromEntries(keys.map((k,i)=>[k,current[i]])),
        wetness,quality,level,dropCount:drops.geometry.drawRange.count/2,
        advection:advection.value,rainVisible:drops.visible,rainPosition:drops.position.toArray(),windUniform:wind.value,
        groundRoughness:ground?.roughness,groundColor:ground?.color.getHex()};
    }
    return {ripple,brush,bendGrass,windSpeed:()=>wind.value,setTarget,update,budget,setGround,windMaterial,snapshot,wetnessAmount:()=>wetness,rainAmount:()=>current[1]};
  }
  return {createWeatherSystem};
});
