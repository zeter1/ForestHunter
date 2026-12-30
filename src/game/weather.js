(function(root,factory){
  'use strict';
  const api=factory(root.ForestHunter?.core?.createSeededRng||require('../core/seeded-rng.js').createSeededRng);
  if(typeof module==='object'&&module.exports)module.exports=api;
  Object.assign((root.ForestHunter??=Object.create(null)).game??=Object.create(null),api);
})(globalThis,function(stream){
  'use strict';
  // Visual state only. The weather schedule never consumes gameplay randomness.
  const keys=['cloud','rain','fog','wind','sun','hemi','ambient','fill','wet','snow','storm','haze'];
  const WEATHER=Object.freeze({
    clear:    [0,0,.0105,.12,1.12,.72,.26,.20,0,0,0,0],
    cloudy:   [.49,0,.012,.32,.82,.78,.28,.24,0,0,0,.06],
    overcast: [.94,0,.017,.48,.36,.83,.31,.25,0,0,0,.13],
    drizzle:  [.97,.34,.020,.52,.25,.78,.30,.23,.55,0,0,.29],
    rain:     [1,1,.026,.85,.13,.69,.27,.20,1,0,0,.43],
    fog:      [.64,0,.031,.18,.38,.83,.32,.24,.25,0,0,1],
    storm:    [1,1.32,.029,1.28,.09,.43,.20,.14,1,0,1,.56],
    snow:     [.78,0,.021,.34,.47,.86,.27,.23,0,.57,0,.23],
    blizzard: [1,0,.032,1.48,.21,.76,.32,.24,0,1,0,.87]
  });
  const palette={
    clear:[0x1b62b2,0xa1bfd4,0xffdb9e],cloudy:[0x305b92,0x9eb7c6,0xffe6bf],
    overcast:[0x485c71,0x919fa8,0xc3cdd5],drizzle:[0x3d536c,0x87979e,0xb7c9d6],
    rain:[0x233349,0x748897,0xa9bdcf],fog:[0x537a93,0xafbdc0,0xffe5bc],
    storm:[0x171f37,0x465564,0xabc4eb],snow:[0x5379a0,0xb2c6d9,0xe8edff],
    blizzard:[0x557896,0xa4b9cb,0xd3e5ff]
  };
  const hours={dawn:6.25,morning:8,day:12,evening:16.5,sunset:17.85,dusk:18.85,night:0};
  const seasons=['spring','summer','autumn','winter'];
  const warm={clear:['cloudy','cloudy','fog'],cloudy:['overcast','drizzle','clear','overcast'],
    overcast:['drizzle','rain','cloudy'],drizzle:['rain','fog','cloudy','rain'],
    rain:['storm','drizzle','storm','cloudy'],storm:['rain','drizzle'],fog:['clear','cloudy','drizzle']};
  const cold={clear:['cloudy','fog'],cloudy:['overcast','snow','clear','snow'],
    overcast:['snow','fog'],snow:['blizzard','cloudy','blizzard'],blizzard:['snow','overcast'],fog:['clear','snow']};
  function createWeatherFront(seed){
    const roll=stream(seed);
    return function schedule(state,season,pace){
      const routes=season==='winter'?cold:warm;
      const choices=routes[state]||routes.clear;
      const next=choices[Math.floor(roll()*choices.length)];
      const rate=pace==='fast'?.6:pace==='slow'?1.5:1;
      const duration=30+roll()*29;
      // The scheduled stay starts after the preceding transition.
      return {next,stay:(42+roll()*74)*rate,duration:Math.min(90,Math.max(30,duration*rate))};
    };
  }
  function createWeatherSystem({THREE,scene,sky,sun,hemi,ambient,fill,groundHeight,shop,seed=Date.now()}){
    const {graphicsProfile,createWeatherEffects}=globalThis.ForestHunter.game;
    const schedule=createWeatherFront(seed),strikes=stream(seed^0x2871931a),random=stream(0x8b7f4a19);
    const smooth=THREE.MathUtils.smoothstep;
    let elapsed=0,held=0,target='clear',manual=false,transition=1,duration=0,lastWet=-1;
    let current=WEATHER.clear.slice(),from=current.slice(),quality='medium',level=0,wetness=0,ground=null,groundColor=null,groundRoughness=1;
    let season='summer',seasonChoice='',pace='normal',choice='auto',dayMode='day',hour=12,dayGoal=12;
    let snowCover=0,weatherQuality='auto',reflections=true,flashes=true,front=schedule(target,season,pace);
    const pickSeason=stream(seed^0x55cc057);
    const randomSeason=seasons[Math.floor(pickSeason()*4)];
    const colors=Object.fromEntries(Object.entries(palette).map(([k,v])=>[k,v.map(c=>new THREE.Color(c))]));
    let colorFrom=colors.clear.map(c=>c.clone()),colorNow=colors.clear.map(c=>c.clone());
    const time={value:0},wind={value:.12},advection={value:0};
    const u=sky.material.uniforms;
    const tint=new THREE.Vector3(1,1,1),tints={
      summer:new THREE.Vector3(1,1,1),spring:new THREE.Vector3(.97,1.34,.80),
      autumn:new THREE.Vector3(1.76,.81,.39),winter:new THREE.Vector3(.67,.80,.85)
    };
    const duskSky=new THREE.Color(.125,.163,.34),duskHorizon=new THREE.Color(.95,.44,.215);
    const moonSky=new THREE.Color(.003,.009,.031),moonHorizon=new THREE.Color(.043,.079,.151);
    const amber=new THREE.Color(1,.41,.13),moonlight=new THREE.Color(.34,.55,1);
    const hemiDay=hemi.color.clone(),hemiNight=new THREE.Color(.29,.49,.93);
    const fx=globalThis.ForestHunter.assets.withVisualRandom(()=>createWeatherEffects({
      THREE,scene,sky,groundHeight,shop,random,clock:time,wind,drift:advection
    }));
    const drops=fx.rain;
    function setGround(material){
      ground=material;groundColor=material.color.clone();groundRoughness=material.roughness;
      fx.dress(material,'ground');
    }
    const wave={value:new THREE.Vector3(0,0,10)};
    // Store recent cuts in rest coordinates. Leaves sway with the wind, so a cut
    // must not slide across the surface or shove the entire plant sideways.
    const cuts={};
    for(const kind of ['grass','branch'])cuts[kind]={
      next:0,count:{value:0},centers:{value:Array.from({length:6},()=>new THREE.Vector3())}
    };
    function cutFoliage(kind,point){
      const c=cuts[kind];
      c.centers.value[c.next].copy(point);
      c.next=(c.next+1)%c.centers.value.length;
      c.count.value=Math.min(c.count.value+1,c.centers.value.length);
    }
    function clipped(kind,p){
      const c=cuts[kind];
      for(let i=0;i<c.count.value;i++){
        const a=c.centers.value[i],dy=p.y-a.y;
        if(kind==='branch'?p.distanceToSquared(a)<.009:
          dy>-.027&&dy<.24&&(p.x-a.x)**2+(p.z-a.z)**2<.0064)return true;
      }
      return false;
    }
    function bindCuts(shader,kind){
      const c=cuts[kind];
      shader.uniforms.cutCenters=c.centers;
      shader.uniforms.cutCount=c.count;
      shader.vertexShader='varying vec3 restLeaf;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          restLeaf=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        #else
          restLeaf=(modelMatrix*vec4(position,1.)).xyz;
        #endif
      `);
      shader.fragmentShader='varying vec3 restLeaf;uniform vec3 cutCenters[6];uniform int cutCount;\n'+
        shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          for(int i=0;i<6;i++){
            if(i>=cutCount)break;
            vec3 cut=restLeaf-cutCenters[i];
            ${kind==='branch'?`
              if(dot(cut,cut)<.009)discard;
            `:`
              if(dot(cut.xz,cut.xz)<.0064 && cut.y<.24 && cut.y>-.027){
                float torn=fract(dot(floor(restLeaf.xz*130.),vec2(.73,.37)));
                if(cut.y>-.027+.031*torn)discard;
              }
            `}
          }
        `);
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
      fx.dress(material,canopy?'needles':'green');
      const previous=material.onBeforeCompile,cache=material.customProgramCacheKey.bind(material);
      const priorKey=cache();
      material.onBeforeCompile=function(shader,renderer){
        previous.call(this,shader,renderer);
        if(meadow){
          shader.uniforms.walkers=feet;
          shader.vertexShader='uniform vec2 walkers[9];\n'+shader.vertexShader;
        }
        shader.uniforms.wxBreeze=u.breeze;shader.uniforms.weatherTime=time;shader.uniforms.weatherWind=wind;shader.uniforms.blastWave=wave;
        shader.vertexShader='uniform vec2 wxBreeze;uniform vec3 blastWave;uniform float weatherTime, weatherWind;\n'+shader.vertexShader;
        shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\n#ifdef USE_INSTANCING\n'+
          'vec2 rootPos=(modelMatrix*instanceMatrix[3]).xz;'+
          (canopy?`
            float sway=(sin(weatherTime*1.12+dot(rootPos,vec2(.072,.11)))+.27*cos(weatherTime*2.7+rootPos.y))*.074*weatherWind;
            vec3 tip=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
            vec2 along=vec2(dot(instanceMatrix[0].xz,wxBreeze),dot(instanceMatrix[2].xz,wxBreeze));
            transformed.xz+=along*sway*smoothstep(2.,11.,tip.y);
          `:'float phase=dot(rootPos,vec2(.17,.23));'+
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
          'vec2 breeze=vec2(dot(instanceMatrix[0].xz,wxBreeze),dot(instanceMatrix[2].xz,wxBreeze));'+
          'transformed.xz+=breeze*bend*(.21+.17*sin(weatherTime*2.1+phase));'+
          'transformed.z+=cos(weatherTime*1.7+phase)*bend*.085;')+
          'if(blastWave.z<1.6){vec2 away=rootPos-blastWave.xy;float r=length(away);'+
          'float age=blastWave.z-r*.075;float s=clamp(age,0.,.85);'+
          'float pulse=sin(s*12.)*exp(-s*4.)*(1.-smoothstep(1.,8.,r))*(1.-smoothstep(.64,.85,s));'+
          // A rotated log already flexes against the terrain. A local XZ
          // impulse on that mesh would push the settled boughs underground.
          (canopy?'if(dot(modelMatrix[1].xz,modelMatrix[1].xz)<.00001)transformed.xz+=away/max(.1,r)*pulse*.32;':
          'float amp=max(0.,position.y)*pulse;transformed.y-=abs(amp)*.74;'+
          'transformed.xz+=vec2(dot(instanceMatrix[0].xz,away),dot(instanceMatrix[2].xz,away))/max(.1,r)*amp;')+
          '}\n#endif');
        if(meadow||canopy)bindCuts(shader,meadow?'grass':'branch');
      };
      material.customProgramCacheKey=()=>priorKey+(canopy?'|weather-canopy-v4':meadow?'|weather-blades-v3':'|weather-wind-v3');
    }
    function setTarget(name,seconds=12,override=true){
      if(!Object.hasOwn(WEATHER,name)||!Number.isFinite(seconds)||seconds<0)throw new RangeError('Invalid weather target');
      manual=override;target=name;from=current.slice();colorFrom=colorNow.map(c=>c.clone());
      transition=0;duration=seconds;held=0;
      if(!manual)front=schedule(name,season,pace);
    }
    function configure(prefs,immediate=false){
      const selected=prefs.weatherSeason||'random';
      const fixed=prefs.weatherType||'auto';
      const speed=prefs.weatherPace||'normal';
      const winter=fixed==='snow'||fixed==='blizzard';
      const rainfall=['rain','storm','drizzle'].includes(fixed);
      let nextSeason=selected==='random'?randomSeason:selected;
      if(winter)nextSeason='winter';
      if(rainfall&&nextSeason==='winter')nextSeason='summer';
      const changed=season!==nextSeason;
      if(seasonChoice!==selected||choice!==fixed||speed!==pace||changed||immediate){
        const retarget=changed||fixed!==choice||immediate;
        choice=fixed;seasonChoice=selected;season=nextSeason;pace=speed;
        if(retarget){
          const name=fixed==='auto'?(season==='winter'?'snow':season==='autumn'?'cloudy':season==='spring'?'fog':'clear'):fixed;
          if(fixed==='auto'&&!changed&&!immediate){
            manual=false;held=0;front=schedule(target,season,pace);
          }else setTarget(name,immediate?0:4,fixed!=='auto');
        }else if(!manual){front=schedule(target,season,pace);held=0;}
        if(immediate){
          snowCover=season==='winter'?.83:0;wetness=WEATHER[target][8]*.72;
          tint.copy(tints[season]);
        }
      }
      dayMode=prefs.weatherTime||'auto';
      if(dayMode!=='auto'){
        dayGoal=hours[dayMode]??12;
        if(immediate)hour=dayGoal;
      }
      weatherQuality=prefs.weatherQuality||'auto';reflections=prefs.weatherReflections!==false;
      flashes=prefs.weatherLightning!==false;
    }
    function budget(q,l){quality=q;level=Math.max(0,Math.min(2,l||0));}
    let nextStrike=0,afterglow=0,thunderAt=Infinity,night=0,flash=0,thunderId=0;
    const sound={rain:0,wind:0,night:0,snow:0,wet:0,thunder:0,indoor:false};
    function lighting(dt,reduced){
      if(dayMode==='auto')hour=(hour+dt/45)%24;
      else{
        const delta=(dayGoal-hour+36)%24-12;
        hour=(hour+Math.sign(delta)*Math.min(Math.abs(delta),dt*2)+24)%24;
      }
      const noon=Math.cos((hour-12)*Math.PI/12);
      night=1-smooth(noon,-.36,.017);
      const dusk=(1-smooth(Math.abs(noon),.04,.59))*(1-night*.75);
      const azimuth=Math.atan2(60,90)+(hour-12)*Math.PI/12;
      const altitude=.09+.4467*Math.abs(noon);
      u.sunDir.value.set(Math.cos(azimuth),altitude,Math.sin(azimuth)).normalize();
      u.night.value=night;u.twilight.value=dusk;
      if(current[10]>.52){
        if(!nextStrike)nextStrike=elapsed+2.7+strikes()*2;
        if(elapsed>=nextStrike){
          afterglow=elapsed+.42;u.boltAngle.value=strikes()*6.283;
          thunderAt=elapsed+.95+strikes()*3.2;
          nextStrike=elapsed+8+strikes()*15;
        }
      }else nextStrike=0;
      if(elapsed>=thunderAt){thunderId++;thunderAt=Infinity;}
      flash=reduced||!flashes||current[10]<.1?0:Math.pow(Math.max(0,(afterglow-elapsed)/.42),2)*.80;
      u.flash.value=flash;
      u.rainbow.value=smooth(wetness,.25,.68)*(1-smooth(current[0],.18,.68))*(1-night)*(1-Math.min(1,current[1]*3));
      const warmth=dusk*(1-current[0]*.78);
      u.top.value.copy(colorNow[0]).lerp(duskSky,dusk*.8).lerp(moonSky,night);
      scene.fog.color.copy(colorNow[1]).lerp(duskHorizon,warmth*.80).lerp(moonHorizon,night);
      scene.fog.color.addScalar(flash*.36);
      scene.fog.density=current[2];
      sun.color.copy(colorNow[2]).lerp(amber,warmth).lerp(moonlight,night);
      sun.intensity=current[4]*(1-night*.72)*(1-dusk*.23)+flash*.45;
      hemi.color.copy(hemiDay).lerp(hemiNight,night);
      hemi.intensity=current[5]*(1-.65*night)+flash*1.14;
      ambient.intensity=current[6]*(1-.65*night)+flash*.32;
      fill.intensity=current[7]*(1-.51*night);
    }
    function update(dt,position,reducedMotion=false,actors,yaw=0){
      dt=Number.isFinite(dt)?Math.max(0,dt):0;
      elapsed+=dt;
      const selected=weatherQuality==='auto'?quality:weatherQuality;
      const profile=graphicsProfile(selected,level);
      const rank=Math.max(0,profile.rank-level);
      wave.value.z=reducedMotion||quality==='low'||level>=2?10:Math.min(10,wave.value.z+dt);
      let step=dt;
      if(!manual){
        held+=dt;
        if(held>=front.stay+duration){
          step=held-front.stay-duration;
          setTarget(front.next,front.duration,false);
          held=step;
        }
      }
      if(transition<1){
        transition=duration===0?1:Math.min(1,transition+step/duration);
        const t=transition*transition*(3-2*transition),goal=WEATHER[target];
        for(let i=0;i<keys.length;i++)current[i]=from[i]+(goal[i]-from[i])*t;
        for(let i=0;i<3;i++)colorNow[i].copy(colorFrom[i]).lerp(colors[target][i],t);
      }
      const rain=current[1],breeze=current[3],wet=season==='winter'?0:current[8],snow=current[9];
      time.value=elapsed;
      const gust=1+.22*Math.sin(elapsed*.67)+.13*Math.sin(elapsed*1.71+.28);
      const angle=.36+.36*Math.sin(elapsed*.103)+.19*Math.sin(elapsed*.32);
      wind.value=breeze*gust*(reducedMotion?.22:1);
      u.breeze.value.set(Math.cos(angle),Math.sin(angle));
      advection.value+=dt*wind.value;u.cloudDrift.value=advection.value;
      u.cloudDetail.value=rank>=2&&level===0?1:0;u.cloudCover.value=current[0];
      if(Math.abs(wet-wetness)<.0001)wetness=wet;
      else wetness+=(wet-wetness)*(1-Math.exp(-dt/(wet>wetness?5:18)));
      const snowGoal=season==='winter'?.81+.19*snow:snow;
      snowCover+=(snowGoal-snowCover)*(1-Math.exp(-dt/(snowCover<.64||!snowGoal?2:23)));
      tint.lerp(tints[season],1-Math.exp(-dt/1.5));
      lighting(dt,reducedMotion);
      if(ground){
        const w=wetness*(rank===0?.35:1);
        if(w!==lastWet){
          ground.color.copy(groundColor).multiplyScalar(1-.24*w);
          ground.roughness=groundRoughness+(0.48-groundRoughness)*w;lastWet=w;
        }
      }
      const count=Math.round(Math.min(fx.maxDrops,profile.rain*[1,.65,.38][level]*rain*(reducedMotion?.35:1)));
      drops.visible=count>0;
      if(drops.geometry.drawRange.count!==count*2)drops.geometry.setDrawRange(0,count*2);
      fx.update({dt,p:position,actors,yaw,rank,motion:reducedMotion,rainAmount:rain,snow,cover:snowCover,water:wetness,tint,
        haze:Math.max(current[11],wetness*.29),fall:season==='autumn'?1:0,reflection:reflections,windX:u.breeze.value.x,windZ:u.breeze.value.y});
      sound.rain=rain;sound.wind=breeze*gust;sound.night=night;sound.snow=snowCover;sound.wet=wetness;sound.thunder=thunderId;
      sound.snowfall=snow;
      sound.roof=fx.roofAt(position.x,position.z);
      sound.indoor=Boolean(sound.roof);sound.canvas=fx.canvas();sound.season=season;
      sound.forecast=(!manual&&front.next==='storm'&&duration+front.stay-held<6)||
        (target==='storm'&&transition<.35);
      sound.drips=season==='winter'?0:rain>.12?1:Math.max(0,(sound.drips||0)-dt/22);
    }
    function snapshot(){
      return {target,elapsed,transition,manual,...Object.fromEntries(keys.map((k,i)=>[k,current[i]])),
        ...fx.snapshot(),next:manual?null:front.next,untilChange:manual?null:duration+front.stay-held,
        season,seasonChoice,dayMode,pace,hour,night,flash,thunderId,snowCover,weatherQuality,indoor:sound.indoor,
        wetness,quality,level,dropCount:drops.geometry.drawRange.count/2,
        advection:advection.value,rainVisible:drops.visible,rainPosition:drops.position.toArray(),windUniform:wind.value,
        groundRoughness:ground?.roughness,groundColor:ground?.color.getHex()};
    }
    return {ripple,cutFoliage,clipped,bendGrass,windSpeed:()=>wind.value,configure,setTarget,update,budget,setGround,windMaterial,snapshot,
      get winter(){return season==='winter';},
      sound,powder:fx.powder,wetnessAmount:()=>wetness,rainAmount:()=>Math.min(1,current[1])};
  }
  return {createWeatherSystem,createWeatherFront};
});
