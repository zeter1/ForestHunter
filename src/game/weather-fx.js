// Forest weather rendering. All noise and buffers are local to the visual system.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.game;
  const noise=`
    float weatherHash(vec2 q){
      vec3 p=fract(vec3(q.xyx)*vec3(.1031,.1030,.0973));
      p+=dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    float weatherNoise(vec2 p){
      vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(weatherHash(i),weatherHash(i+vec2(1,0)),f.x),
                 mix(weatherHash(i+vec2(0,1)),weatherHash(i+1.),f.x),f.y);
    }
  `;
  // Two cloud decks, an illuminated edge and a darker base. The moving
  // coordinate is shared with the diffuse shade on the forest floor.
  ns.skyRadiance=`
    uniform vec3 top,horizon,bottom,sunDir;
    uniform float cloudCover,cloudDetail,cloudDrift,night,twilight,flash,boltAngle,rainbow;
    ${noise}
    float deck(vec2 p){
      mat2 m=mat2(1.67,1.24,-1.24,1.67);
      float a=.458*weatherNoise(p);
      p=m*p+4.4;a+=.247*weatherNoise(p);
      p=m*p+8.7;a+=.139*weatherNoise(p);
      p=m*p;a+=.077*weatherNoise(p);
      p=m*p;a+=.046*weatherNoise(p);
      if(cloudDetail>.5){p=m*p;a+=.022*weatherNoise(p)+.011*weatherNoise(m*p);}
      else a+=.0165;
      return a;
    }
    vec3 skyRadiance(vec3 n){
      float h=max(n.y,0.),d=dot(n,sunDir),sun=max(d,0.);
      float day=1.-night;
      vec3 col=mix(bottom,horizon,smoothstep(-.25,0.,n.y));
      col=mix(col,top,smoothstep(.0,.65,h));
      col+=twilight*vec3(.90,.20,.045)*exp(-h*7.)*(.09+.92*pow(sun,4.));
      col+=vec3(.55,.38,.21)*day*pow(sun,9.)*.33;
      if(night>.01&&h>.015){
        vec2 st=n.xz/(h+.62)*358.;
        float star=smoothstep(.992,1.,weatherHash(floor(st)))*(1.-smoothstep(.0,.32,length(fract(st)-.5)));
        col+=vec3(.92,.97,1.)*night*star*smoothstep(.01,.27,h);
      }
      float disc=smoothstep(.99979,.99990,sun);
      vec3 solar=mix(vec3(1.,.79,.48),vec3(.55,.75,1.),night);
      col+=solar*(disc*4.5+pow(sun,58.)*.26+pow(sun,680.)*.70)*smoothstep(.01,.13,h);
      float line=smoothstep(.006,.24,h);
      if(h>.003){
        vec2 flow=vec2(.029,.011)*cloudDrift;
        vec2 p=n.xz/(h+.42)*4.41-flow;
        float veil=weatherNoise(p*vec2(.82,3.8)-flow*.53)*.67+weatherNoise(p*vec2(1.4,8.4))*.33;
        col=mix(col,vec3(.70,.77,.88)*(.08+.92*day),.30*line*smoothstep(.56,.85,veil)*(1.-cloudCover));
        vec2 curl=vec2(weatherNoise(p*2.65),weatherNoise(p*2.2+12.1))-.5;
        float a=deck(p+.25*curl);
        float crest=weatherNoise(p*5.7+curl*.5+flow*.27);
        a+=.082*(crest-.5);
        float cut=.64-.441*cloudCover;
        float mass=smoothstep(cut-.048,cut+.107,a);
        float wrap=smoothstep(.0,.30,a-cut);
        float rim=(1.-wrap)*(.078+.89*pow(sun,6.));
        vec3 base=mix(vec3(.33,.45,.60),vec3(.026,.043,.07),cloudCover);
        vec3 lit=mix(vec3(1.04,1.06,1.11),vec3(.246,.309,.39),cloudCover);
        float shade=clamp(.19+.44*h+1.12*(a-.48)+.22*(veil-.45)+.29*(crest-.4),0.,1.);
        if(cloudDetail>.5)shade=clamp(shade+.44*(a-weatherNoise(p+.09*sunDir.xz)),0.,1.);
        vec3 bank=mix(base,lit,shade)+rim*vec3(1.,.91,.73)*(1.-cloudCover*.88);
        bank=mix(bank,bank*vec3(1.63,.65,.49)+vec3(.5,.12,.028)*rim,twilight*.91);
        bank*=mix(vec3(1.),vec3(.057,.092,.183),night);
        col=mix(col,bank,mass*line);
        if(flash>.001){
          vec2 dir=vec2(cos(boltAngle),sin(boltAngle));
          float face=smoothstep(.60,.94,dot(normalize(n.xz+vec2(.0001)),dir));
          float offset=dot(n.xz,vec2(-dir.y,dir.x));
          float path=(weatherNoise(vec2(h*23.,boltAngle))-.5)*.084+(weatherNoise(vec2(h*137.,4.))-.5)*.021;
          float width=abs(offset-path);
          float fork=abs(offset-path+(.245-h)*.46+.014*sin(76.*(h-.245)));
          float bolt=1.-smoothstep(.00045,.0034,width);
          bolt+=.47*(1.-smoothstep(.0002,.0023,fork))*smoothstep(.045,.15,h)*step(h,.245);
          float channel=(bolt*5.+.42*exp(-width*85.))*(1.-smoothstep(.33,.44,h));
          col+=flash*vec3(.58,.73,1.)*(.043+.108*mass+face*(.25*exp(-abs(offset)*10.)+channel));
        }
        if(rainbow>.001){
          float arc=(dot(n,-sunDir)-.743)*62.;
          vec3 colors=max(vec3(0.),1.-abs(arc-vec3(-.6,.0,.63)));
          col+=colors*rainbow*line*.17;
        }
      }
      return col;
    }`;
  ns.weatherSky=ns.skyRadiance+`
    varying vec3 vPos;
    void main(){
      gl_FragColor=vec4(skyRadiance(normalize(vPos)),1.);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }`;

  // Per-vertex rejection leaves the exterior visible through open doors.
  const shelter=`
    uniform vec4 shopOrigin,shopMain,shopAwning,shopEntrance;
    uniform float entranceBack;
    uniform vec4 fieldRoof[2],fieldExtent[2];
    float exposed(vec3 p){
      vec3 local=p-shopOrigin.xyz;
      float x=abs(local.x),z=local.z;
      if(z>shopOrigin.w&&x<shopMain.x){
        float depth=shopMain.y-shopOrigin.w;
        float slope=abs(2.*(z-shopOrigin.w)/depth-1.);
        if(z<shopMain.y&&local.y<mix(shopMain.w,shopMain.z,slope))return 0.;
        if(x<shopAwning.x&&z<shopAwning.y){
          float t=clamp((z-shopMain.y)/(shopAwning.y-shopMain.y),0.,1.);
          if(local.y<mix(shopAwning.w,shopAwning.z+.07,t))return 0.;
        }
        if(x<shopEntrance.x&&z>entranceBack&&z<shopEntrance.y&&local.y<mix(shopEntrance.w,shopEntrance.z,x/shopEntrance.x))return 0.;
      }
      for(int i=0;i<2;i++){
        vec4 r=fieldRoof[i],e=fieldExtent[i];
        vec2 d=p.xz-r.xy;
        vec2 q=abs(vec2(dot(d,vec2(r.z,-r.w)),dot(d,r.wz)));
        if(q.x<e.x&&q.y<e.y&&p.y<e.z+e.w*(1.-q.x/e.x))return 0.;
      }
      return 1.;
    }`;
  function createWeatherEffects({THREE:T,scene,sky,groundHeight,shop,random,clock,wind,drift}){
    const u=sky.material.uniforms;
    const uniforms={
      weatherTime:clock,weatherWind:wind,weatherDrift:drift,weatherFlow:{value:new T.Vector2()},
      wxSun:u.sunDir,wxCover:u.cloudCover,wxNight:u.night,wxFlash:u.flash,wxFog:{value:new T.Color()},
      wxWater:{value:0},wxRain:{value:0},wxCoverSnow:{value:0},wxSnow:{value:0},
      wxHaze:{value:0},wxTint:{value:new T.Vector3(1,1,1)},wxFall:{value:0},
      wxDetail:{value:0},wxReflect:{value:1},wxBreeze:{value:new T.Vector2(1,.38)},
      shopOrigin:{value:new T.Vector4()},shopMain:{value:new T.Vector4()},
      shopAwning:{value:new T.Vector4()},shopEntrance:{value:new T.Vector4()},entranceBack:{value:0},
      fieldRoof:{value:[new T.Vector4(),new T.Vector4()]},fieldExtent:{value:[new T.Vector4(),new T.Vector4()]}
    };
    const shelters=scene.children.filter(g=>g.userData.rainRoof&&g.userData.field);
    const station=shop();
    const shopRoof=station?.roof.group.userData.rainRoof;
    if(shopRoof){
      const {back,main,awning,entrance}=shopRoof;
      uniforms.shopOrigin.value.set(station.x,station.base,station.z,back);
      const section=r=>new T.Vector4(r.half,r.front,r.lip,r.peak);
      uniforms.shopMain.value=section(main);
      uniforms.shopAwning.value=section(awning);
      uniforms.shopEntrance.value=section(entrance);
      uniforms.entranceBack.value=entrance.back;
    }
    const roofs=[null,null];
    let canvas=0;
    function shelterAt(p){
      canvas=0;
      if(shopRoof)uniforms.shopMain.value.x=shop()?shopRoof.main.half:0;
      let closest=null,next=null,first=24*24,second=first;
      for(const g of shelters){
        if(!g.parent||!g.visible)continue;
        const q=g.position,r=(p.x-q.x)**2+(p.z-q.z)**2;
        if(r<64&&(g.userData.field==='tent'||g.userData.field==='hide'))
          canvas=Math.max(canvas,1-Math.sqrt(r)/8);
        if(r>=second)continue;
        if(r<first){next=closest;second=first;closest=g;first=r;}
        else{next=g;second=r;}
      }
      for(let i=0;i<2;i++){
        const g=i?next:closest,e=uniforms.fieldExtent.value[i];
        roofs[i]=g?.userData.field;
        if(!g){e.set(1,0,-1e3,0);continue;}
        const [w,d,y,rise]=g.userData.rainRoof;
        uniforms.fieldRoof.value[i].set(g.position.x,g.position.z,Math.cos(g.rotation.y),Math.sin(g.rotation.y));
        e.set(w,d,g.position.y+y,rise);
      }
    }
    function covered(x,z){return Boolean(roofAt(x,z));}
    function roofAt(x,z){
      if(uniforms.shopMain.value.x>0){
        const {back,main,awning,entrance}=shopRoof;
        const dx=Math.abs(x-station.x),dz=z-station.z;
        if(dz>back&&dx<main.half&&dz<(dx<entrance.half?entrance.front:dx<awning.half?awning.front:main.front))return 'shop';
      }
      for(let i=0;i<2;i++){
        const r=uniforms.fieldRoof.value[i],e=uniforms.fieldExtent.value[i],dx=x-r.x,dz=z-r.y;
        if(roofs[i]&&Math.abs(dx*r.z-dz*r.w)<e.x&&Math.abs(dx*r.w+dz*r.z)<e.y)
          return roofs[i]==='tent'||roofs[i]==='hide'?'canvas':'wood';
      }
      return false;
    }

    // Retain the original material callbacks (woodland soil, grass LOD, wet bark).
    const decorated=new WeakSet();
    function dress(m,kind){
      if(!m||decorated.has(m))return;
      decorated.add(m);
      const floor=kind==='ground',green=kind==='green',needles=kind==='needles';
      const original=m.onBeforeCompile,key=m.customProgramCacheKey.bind(m);
      m.customProgramCacheKey=()=>key()+'|climate-'+kind;
      m.onBeforeCompile=function(shader,renderer){
        original.call(this,shader,renderer);
        Object.assign(shader.uniforms,uniforms);
        const varying='varying vec3 wxPos; varying float wxUp;\n';
        shader.vertexShader=(kind==='field'?'attribute float snowExposure;\n':'')+varying+shader.vertexShader.replace('#include <project_vertex>',`
          #include <project_vertex>
          vec4 wxWorld=vec4(transformed,1.);
          vec3 wxNormal=normal;
          #ifdef USE_INSTANCING
            wxWorld=instanceMatrix*wxWorld;
            wxNormal=mat3(instanceMatrix)*wxNormal;
          #endif
          wxPos=(modelMatrix*wxWorld).xyz;
          wxUp=normalize(mat3(modelMatrix)*wxNormal).y;
          ${kind==='field'?'wxUp=abs(wxUp)*snowExposure;':''}
        `);
        shader.fragmentShader=varying+`
          uniform float wxCoverSnow,wxCover,weatherDrift,wxHaze;
          uniform vec3 wxTint;
          ${floor?'uniform float wxWater,wxRain,wxDetail,wxReflect,weatherTime,wxNight; uniform vec3 wxFog,wxSun;':''}
          ${noise}
        `+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
          #include <color_fragment>
          vec2 wxXZ=wxPos.xz;
          float wxPatch=0.,wxGrain=0.;
          if(wxCoverSnow>.001${floor?'||wxWater>.24':''}){
            wxPatch=weatherNoise(wxXZ*.54);
            wxGrain=weatherNoise(wxXZ*4.2+wxPos.y*1.7);
          }
          ${floor||green?'diffuseColor.rgb*=wxTint;':''}
          float wxPowder=0.;
          if(wxCoverSnow>.001){
            float dusting=${floor?'1.':green?'.31+.45*wxPatch':needles?'smoothstep(-.40,.44,wxUp+.53*(wxPatch-.5))':'smoothstep(.12,.83,wxUp)'};
            wxPowder=smoothstep(.035,.87,wxCoverSnow*dusting+(wxPatch-.5)*.35+(wxGrain-.5)*.26);
            vec3 crystals=vec3(.69,.80,.94)*(.74+.20*wxPatch+.14*wxGrain);
            diffuseColor.rgb=mix(diffuseColor.rgb,crystals,wxPowder);
          }
          if(wxCover>.01&&wxCover<.96){
            float cloud=weatherNoise(wxXZ*.022-vec2(.029,.011)*weatherDrift);
            float shade=smoothstep(.54-wxCover*.31,.81-wxCover*.31,cloud);
            diffuseColor.rgb*=1.-shade*.33*sin(wxCover*3.14159);
          }
          ${floor?`
            float wxPool=0.,wxRipple=0.;
            if(wxWater>.24&&wxDetail>.0){
              float low=clamp(.43-.51*wxPos.y,.0,1.);
              float basin=.53*wxPatch+.25*weatherNoise(wxXZ*.17)+.18*low+.04*wxGrain;
              wxPool=smoothstep(.862-wxWater*.241,.902-wxWater*.241,basin)*(1.-wxPowder);
              if(wxPool>.001&&wxRain>.015){
                vec2 grid=wxXZ*1.9;
                float age=fract(weatherTime*1.53+weatherHash(floor(grid)));
                float ring=length(fract(grid)-.5)-age*.49;
                wxRipple=(1.-smoothstep(.0,.037,abs(ring)))*(1.-age)*wxRain;
              }
              diffuseColor.rgb*=1.-.55*wxPool;
            }`:''}
        `);
        if(floor)shader.fragmentShader=shader.fragmentShader.replace('#include <tonemapping_fragment>',`
          if(wxPool>.001){
            float fresnel=pow(1.-clamp(normalize(cameraPosition-wxPos).y,0.,1.),3.);
            vec3 reflected=wxFog*(.28+.17*wxPatch+.06*wxGrain);
            if(wxReflect>.5){
              vec3 viewR=normalize(wxPos-cameraPosition);
              vec3 skyR=vec3(viewR.x,-viewR.y,viewR.z);
              float rippleOffset=wxRipple*.06+(wxGrain-.5)*.043;
              float cloudR=weatherNoise(4.41*skyR.xz/(skyR.y+.42)-vec2(.029,.011)*weatherDrift+rippleOffset);
              reflected*=.69+.66*cloudR;
              reflected+=vec3(1.,.80,.51)*pow(max(0.,dot(skyR,wxSun)),85.)*(1.-wxCover)*(1.-wxNight);
              ${shader.uniforms.land?`
                if(wxDetail>1.){
                  vec2 treeUV=(wxXZ+skyR.xz*(9./max(.22,skyR.y))+rippleOffset*65.)/${ns.CFG.worldSize.toFixed(1)}+.5;
                  float trees=texture2D(land,treeUV).r;
                  reflected*=1.-smoothstep(.02,.74,trees)*.8;
                }`:''}
            }
            outgoingLight=mix(outgoingLight,reflected,wxPool*wxReflect*(.36+.57*fresnel));
            gl_FragColor.rgb=outgoingLight+vec3(.21,.26,.31)*wxRipple*wxPool*(1.-.8*wxNight);
          }
          #include <tonemapping_fragment>
        `);
        shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
          #include <fog_fragment>
          #ifdef USE_FOG
            if(wxHaze>.001){
              float valley=1.-smoothstep(-.35,2.7,wxPos.y);
              float pocket=weatherNoise(wxXZ*.084-vec2(.019,.007)*weatherDrift);
              float bank=wxHaze*valley*smoothstep(6.,31.,fogDepth)*(.14+.57*pocket);
              gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,bank);
            }
          #endif
        `);
      };
    }
    for(const obj of scene.children){
      if(obj.name==='forest-boulders'||obj.name==='forest-rocks'||obj.userData.terrainDetail) dress(obj.material,'solid');
      if(obj.userData.field)obj.traverse(o=>{
        if(o.material?.userData.field)dress(o.material,'field');
      });
    }
    // The roof uses the same base wood and metal as the interior. Only
    // the outdoor copies receive snow. Their existing texture maps stay shared.
    const roofMaterials=new Map();
    function outdoorCopy(material){
      if(!roofMaterials.has(material)){
        const copy=material.clone();dress(copy,'roof');roofMaterials.set(material,copy);
      }
      return roofMaterials.get(material);
    }
    station?.roof.group.traverse(o=>{
      if(o.isMesh)o.material=Array.isArray(o.material)?o.material.map(outdoorCopy):outdoorCopy(o.material);
    });

    const maxDrops=1800;
    const dropsGeo=new T.BufferGeometry(),positions=new Float32Array(maxDrops*6);
    const tips=new Float32Array(maxDrops*2);
    for(let i=0;i<maxDrops;i++){
      const x=(random()-.5)*36,z=(random()-.5)*36,y=random()*18;
      for(let j=0;j<2;j++){const k=i*2+j;positions.set([x,y,z],k*3);tips[k]=j;}
    }
    dropsGeo.setAttribute('position',new T.BufferAttribute(positions,3));
    dropsGeo.setAttribute('tip',new T.BufferAttribute(tips,1));
    dropsGeo.setDrawRange(0,0);
    const common=`
      uniform float weatherTime,weatherWind,wxRain,wxSnow,wxHaze,wxNight,wxFlash,wxFall;
      uniform vec2 weatherFlow,wxBreeze;
    `;
    const rainMaterial=new T.ShaderMaterial({
      uniforms,transparent:true,depthWrite:false,depthTest:true,
      vertexShader:common+shelter+`
        attribute float tip;
        varying float fade;
        void main(){
          float size=fract(position.x*.731+position.z*.24);
          vec3 p=position;
          p.y=mod(p.y-weatherTime*(14.+size*7.),18.)-2.5;
          p.xz=mod(p.xz+18.+weatherFlow*3.-modelMatrix[3].xz,36.)-18.;
          float lengthScale=(.14+.26*size)*(.52+.55*wxRain);
          vec3 streak=lengthScale*vec3(-wxBreeze.x*weatherWind*.48,1.,-wxBreeze.y*weatherWind*.48);
          vec3 start=p+modelMatrix[3].xyz;
          p+=tip*streak;
          vec4 mv=modelViewMatrix*vec4(p,1.);
          float d=length(mv.xyz);
          fade=exposed(start)*exposed(start+streak)*smoothstep(.85,2.7,d)*(1.-smoothstep(10.,21.,d))
            *smoothstep(-2.5,-1.7,p.y)*(.24+.40*size)*(1.-.73*tip);
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader:common+`varying float fade;
        void main(){
          gl_FragColor=vec4(vec3(.71,.82,.89)*(1.-wxNight*.50+wxFlash*.44),fade*min(1.,wxRain*2.6));
        }`
    });
    function add(mesh,name){
      mesh.name='forest-weather-'+name;mesh.visible=false;mesh.frustumCulled=false;
      mesh.raycast=()=>{};scene.add(mesh);return mesh;
    }
    const rain=add(new T.LineSegments(dropsGeo,rainMaterial),'rain');
    // Shared quad shape. Snow, mist and ground events each cost one batch
    // while active, with no Points cloud or per-particle Three objects.
    function quads(name,capacity,vertex,fragment,live=false){
      const g=new T.InstancedBufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
      g.setIndex([0,1,2,0,2,3]);
      const data=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
      if(!live)for(let i=0;i<capacity;i++)data.setXYZW(i,random(),random(),random(),random());
      else data.setUsage(T.DynamicDrawUsage);
      g.setAttribute('wxSeed',data);g.instanceCount=0;
      const m=new T.ShaderMaterial({
        uniforms,depthTest:true,depthWrite:false,transparent:true,side:T.DoubleSide,
        vertexShader:common+shelter+'attribute vec4 wxSeed; varying vec2 coord; varying float opacity;\n'+vertex,
        fragmentShader:common+'varying vec2 coord; varying float opacity; uniform vec3 wxFog;\n'+fragment
      });
      return add(new T.Mesh(g,m),name);
    }
    function draw(mesh,n){
      mesh.geometry.instanceCount=n;mesh.visible=n>0;
    }
    const flakes=quads('snow',4600,`
      void main(){
        float id=wxSeed.w;
        vec3 p=(wxSeed.xyz-.5)*vec3(28.,15.,28.);
        vec2 swirl=vec2(sin(weatherTime*1.6+id*110.),cos(weatherTime*1.13+id*70.));
        p.xz=mod(p.xz+14.+weatherFlow*3.1+swirl*(.27+.29*id)-cameraPosition.xz,28.)-14.+cameraPosition.xz;
        p.y=mod(p.y-weatherTime*(1.15+id*1.47),15.)-1.6;
        vec4 mv=viewMatrix*vec4(p,1.);
        float d=length(mv.xyz);
        float angle=id*47.+weatherTime*(.27+id);
        float c=cos(angle),s=sin(angle);
        coord=mat2(c,s,-s,c)*position.xy;
        float radius=.016+.061*id*id;
        mv.xy+=vec2(position.x,position.y*(.78+.22*s))*radius;
        opacity=exposed(p)*smoothstep(.46,1.9,d)*(1.-smoothstep(9.,14.,d))*(.50+.46*id)*min(1.,wxSnow*3.);
        gl_Position=projectionMatrix*mv;
      }`,`
      void main(){
        float r=length(coord);
        float flake=.72+.14*cos(6.*atan(coord.y,coord.x+.0001));
        float a=(1.-smoothstep(.27,flake,r))*.99;
        gl_FragColor=vec4(vec3(.87,.94,1.)*(1.-wxNight*.36),a*opacity);
      }`);
    const mist=quads('mist',48,`
      varying float layer;
      void main(){
        vec2 q=mod((wxSeed.xz-.5)*92.+46.+weatherFlow*.81-cameraPosition.xz,92.)-46.;
        vec3 p=vec3(q.x+cameraPosition.x,.1+wxSeed.y*.92,q.y+cameraPosition.z);
        vec4 v=viewMatrix*vec4(p,1.);
        float d=length(q);
        coord=position.xy;layer=wxSeed.w*11.;
        v.xy+=position.xy*vec2(6.+wxSeed.w*9.,.67+wxSeed.y*1.42);
        opacity=smoothstep(8.,18.,d)*(1.-smoothstep(34.,46.,d))*wxHaze*.34;
        gl_Position=projectionMatrix*v;
      }`,noise+`
      varying float layer;
      void main(){
        float fade=1.-smoothstep(.13,1.,dot(coord,coord));
        float wisps=weatherNoise(coord*vec2(4.,2.)+layer+weatherFlow.x*.09);
        gl_FragColor=vec4(wxFog*(.92+.19*wisps),fade*opacity*(.18+wisps));
      }`);
    // One finite ring for individual impacts, boot and hoof impressions, breath
    // and drifting autumn foliage. Positions stay fixed in world coordinates.
    const limit=256,events=quads('contacts',limit,`
      attribute vec4 wxEvent;
      varying float kind,age;
      void main(){
        kind=wxEvent.x;
        age=clamp((weatherTime-wxSeed.w)/max(.001,wxEvent.y),0.,1.);
        vec3 p=wxSeed.xyz;
        float angle=wxEvent.z,scale=wxEvent.w;
        if(kind>5.5&&kind<6.5)angle+=age*6.8+sin(age*8.)*.61;
        float c=cos(angle),s=sin(angle);
        coord=position.xy;
        opacity=1.-smoothstep(.55,1.,age);
        vec4 mv;
        if(kind<2.5){
          vec2 shape=kind<.5?vec2(.045+age*.12):vec2(.49,1.);
          p.xz+=mat2(c,-s,s,c)*(coord*scale*shape);
          mv=viewMatrix*vec4(p,1.);
          opacity*=kind<.5?wxRain:wxCoverSnow;
        }else{
          if(kind<3.5){
            p.y+=age*(1.-age)*.69;
            p.xz+=vec2(c,s)*age*.23;
            opacity*=wxRain;
          }else if(kind<4.5){
            p.xz+=vec2(c,s)*age*.67+wxBreeze*age*weatherWind*.26;
            p.y+=age*(1.-age)*1.8-age*.29;
            opacity*=wxCoverSnow;
          }else if(kind<5.5){
            p.xz+=(vec2(c,s)+wxBreeze*weatherWind)*age*.43;
            p.y+=age*.32;
            scale*=.32+age;
            opacity*=wxCoverSnow*.27*sin(age*3.14159);
          }else if(kind<6.5){
            // A gust lifts loose leaves from the litter and lets them settle.
            float lift=sin(3.14159*age);
            p.xz+=wxBreeze*age*min(2.6,.45+weatherWind*2.7)+vec2(sin(angle),cos(age*6.))*.19*lift;
            p.y+=lift*(.29+.17*sin(angle*.6)+min(.38,weatherWind*.48));
            float dist=length(p-cameraPosition);
            opacity*=wxFall*smoothstep(0.,.16,age)*smoothstep(1.7,3.8,dist)*(1.-smoothstep(7.,10.,dist));
            opacity*=exposed(p);
            scale*=.59+.19*sin(angle*1.9);
          }else{
            // A bead hangs briefly, falls under gravity and turns into an impact ring.
            float t=weatherTime-wxSeed.w-.11,fallTime=sqrt(scale/4.905);
            float f=clamp(t/fallTime,0.,1.);
            p.y-=f*f*scale;
            opacity=wxRain*smoothstep(-.11,0.,t);
            if(t>=fallTime){
              age=clamp((t-fallTime)/.23,0.,1.);
              kind=0.;
              p.xz+=coord*(.025+age*.115);
              opacity*=1.-age;
              gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
              return;
            }
            scale=.014+.005*sin(angle);
            scale*=.78+.22*f;
          }
          mv=viewMatrix*vec4(p,1.);
          vec2 corner=kind>5.5&&kind<6.5?mat2(c,s,-s,c)*vec2(coord.x*(.62+.38*cos(angle*2.)),coord.y):coord;
          mv.xy+=corner*vec2(scale,scale*(kind>6.5?1.2+age*2.7:1.));
        }
        if(age>=1.)opacity=0.;
        gl_Position=projectionMatrix*mv;
      }`,`
      uniform float wxCoverSnow;
      varying float kind,age;
      void main(){
        vec2 v=coord;
        float r=length(v),a=1.-smoothstep(.31,1.,r);
        vec3 color=vec3(.82,.92,1.)*(1.-wxNight*.56);
        if(kind<.5)a=(1.-smoothstep(.01,.12,abs(r-.78)))*.54*(1.-age);
        else if(kind<2.5){
          if(kind>1.5)v.x=abs(v.x)*2.-.78;
          a=(1.-smoothstep(.71,1.,length(v)))*.66;
          color=vec3(.13,.21,.31)+vec3(.07)*step(.15,sin(v.y*15.));
        }else if(kind>5.5&&kind<6.5){
          color=mix(vec3(.29,.103,.023),vec3(.82,.49,.11),.5+.5*v.y)*(1.-wxNight*.63);
          float blade=max(0.,1.-abs(v.y+.09))*(.58+.1*cos(v.y*17.));
          a=1.-smoothstep(blade,blade+.10,abs(v.x+v.y*v.y*.19));
          color*=.72+.28*step(0.,v.x+v.y*v.y*.19);
          color+=.085*(1.-smoothstep(.0,.053,abs(v.x+v.y*v.y*.19)));
        }
        gl_FragColor=vec4(color,a*opacity);
      }`,true);
    events.material.vertexShader='uniform float wxCoverSnow;\n'+events.material.vertexShader;
    const xyz=events.geometry.attributes.wxSeed;
    const attr=new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage);
    events.geometry.setAttribute('wxEvent',attr);
    let cursor=0,lastEvent=-1,occupied=0,dirty=false;
    function emit(kind,x,y,z,life,angle,size){
      xyz.setXYZW(cursor,x,y,z,clock.value);attr.setXYZW(cursor,kind,life,angle,size);
      cursor=(cursor+1)%limit;occupied=Math.min(occupied+1,limit);
      dirty=true;lastEvent=Math.max(lastEvent,clock.value+life);
    }
    function powder(p,amount=9){
      if(uniforms.wxCoverSnow.value<.25||!detail||reduced||covered(p.x,p.z))return;
      for(let k=0;k<amount;k++)emit(4,p.x,p.y,p.z,.33+random()*.44,random()*6.28,.05+random()*.11);
    }
    const strides=new WeakMap();
    function stride(p,isPlayer){
      let step=strides.get(p);
      if(!step){strides.set(p,{x:p.x,z:p.z,side:1});return;}
      const dx=p.x-step.x,dz=p.z-step.z,d2=dx*dx+dz*dz;
      if(d2<(isPlayer?.42:.56))return;
      step.x=p.x;step.z=p.z;step.side*=-1;
      if(d2>6||covered(p.x,p.z))return;
      const angle=Math.atan2(dx,dz),offset=step.side*(isPlayer?.105:.16);
      const x=p.x+Math.cos(angle)*offset,z=p.z-Math.sin(angle)*offset,h=groundHeight(x,z);
      if((isPlayer&&p.y-h>1.9)||(!isPlayer&&Math.abs(p.y-h)>.75))return;
      emit(isPlayer?1:2,x,h+.018,z,isPlayer?8:3,angle,isPlayer?.155:.103);
      if(!reduced)emit(4,x,h+.08,z,.4,angle+Math.PI,.083);
    }
    let detail=0,reduced=false,drip=0,nextBreath=0,roofDrops=0;
    function dripEdges(p,dt,rainAmount){
      const nearShop=uniforms.shopMain.value.x>0&&Math.abs(p.x-station.x)<16&&Math.abs(p.z-station.z)<16;
      const extent=uniforms.fieldExtent.value,roofs=uniforms.fieldRoof.value;
      if(!nearShop&&extent[0].z<-900)return;
      roofDrops+=dt*rainAmount*(nearShop?20:9)*detail;
      for(let j=Math.min(10,Math.floor(roofDrops));j>0;j--){
        const side=random()<.5?-1:1,along=random()*2-1;
        let x,y,z;
        if(nearShop){
          // Only the lowest exposed gutter sheds water to the ground.
          // The entrance ridge projects beyond both window awnings.
          const {main,awning,entrance,back}=shopRoof;
          const span=main.half-.04;
          let dx=along*span,edge=back,lip=main.lip;
          if(side>0){
            dx=(along<0?-1:1)*(entrance.half+Math.abs(along)*(span-entrance.half));
            const r=Math.abs(dx)<awning.half?awning:main;
            edge=r.front;lip=r.lip;
          }
          x=station.x+dx;z=station.z+edge+side*.002;y=station.base+lip;
        }else{
          const i=extent[1].z>-900&&random()<.33?1:0,r=roofs[i],e=extent[i];
          const u=side*(e.x+.025),v=along*e.y;
          x=r.x+u*r.z+v*r.w;z=r.y-u*r.w+v*r.z;y=e.z;
        }
        if((x-p.x)**2+(z-p.z)**2>13**2||covered(x,z))continue;
        const h=y-groundHeight(x,z)-.014;
        if(h>.12)emit(7,x,y,z,.34+Math.sqrt(h/4.905),random()*6.28,h);
      }
      roofDrops%=1;
    }
    function update({dt,p,actors,yaw,rank,motion,rainAmount,snow,haze,cover,water,tint,fall,reflection,windX,windZ}){
      detail=rank;reduced=motion;
      shelterAt(p);
      uniforms.wxBreeze.value.set(windX,windZ);
      uniforms.weatherFlow.value.x+=dt*wind.value*windX;
      uniforms.weatherFlow.value.y+=dt*wind.value*windZ;
      uniforms.wxDetail.value=detail;uniforms.wxWater.value=water;
      uniforms.wxRain.value=rainAmount;uniforms.wxSnow.value=snow;uniforms.wxHaze.value=haze;
      uniforms.wxCoverSnow.value=cover;uniforms.wxTint.value.copy(tint);uniforms.wxFall.value=fall;
      uniforms.wxReflect.value=reflection&&detail>0?1:0;
      uniforms.wxFog.value.copy(scene.fog.color);
      rain.position.copy(p);
      if(p.y<ns.SEA_LEVEL&&Math.max(Math.abs(p.x),Math.abs(p.z))>ns.CFG.worldSize/2){
        rain.visible=false;draw(flakes,0);draw(mist,0);draw(events,0);
        return;
      }
      const count=Math.round([750,1570,2960,4600][detail]*snow*(motion?.35:1));
      draw(flakes,count);
      draw(mist,haze>.01?[0,18,32,48][detail]:0);
      if(dt>0&&detail>0){
        if(!reduced){
          if(rainAmount>.01)dripEdges(p,dt,rainAmount);
          const frequency=rainAmount*[0,36,68,95][detail]+fall*2.3;
          drip+=frequency*dt;
          for(let j=Math.min(12,Math.floor(drip));j>0;j--){
            const x=p.x+(random()-.5)*15,z=p.z+(random()-.5)*15;
            if(covered(x,z))continue;
            const y=groundHeight(x,z)+.009;
            if(y<ns.SEA_LEVEL&&Math.max(Math.abs(x),Math.abs(z))>ns.CFG.worldSize/2)continue;
            if(fall>0&&random()*frequency<fall*2.3){
              emit(6,x,y+.04,z,1.9+random()*.85,random()*6.28,.066+random()*.024);
            }else{
              emit(0,x,y,z,.42,0,.8);
              emit(3,x,y,z,.24,random()*6.28,.034);
            }
          }
          drip%=1;
        }
        if(cover>.21){
          stride(p,true);
          const breath=!reduced&&clock.value>=nextBreath;
          if(breath){
            nextBreath=clock.value+2.7+random();
            if(!covered(p.x,p.z))emit(5,p.x-Math.sin(yaw)*.55,p.y-.19,p.z-Math.cos(yaw)*.55,.93,-yaw-1.57,.14);
          }
          if(actors)for(const b of actors){
            if(!b.mesh||b.dead||b.removed)continue;
            const q=b.mesh.position;
            if((p.x-q.x)**2+(p.z-q.z)**2>400)continue;
            stride(q,false);
            if(breath&&!covered(q.x,q.z)){
              const a=b.mesh.rotation.y;
              emit(5,q.x+Math.sin(a),q.y+.67,q.z+Math.cos(a),1.1,1.57-a,.22);
            }
          }
        }
      }
      if(dirty){xyz.needsUpdate=attr.needsUpdate=true;dirty=false;}
      draw(events,detail&&clock.value<lastEvent?occupied:0);
    }
    return {rain,maxDrops,update,dress,powder,covered,roofAt,canvas:()=>canvas,snapshot:()=>({
      snowCount:flakes.geometry.instanceCount,mistCount:mist.geometry.instanceCount,
      contacts:events.geometry.instanceCount,flow:uniforms.weatherFlow.value.toArray(),
      reflections:!!uniforms.wxReflect.value
    })};
  }
  ns.createWeatherEffects=createWeatherEffects;
})();
