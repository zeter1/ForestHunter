// The shore is an extension of the forest. Shore and forest share all edge vertices.
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  Object.assign((root.ForestHunter??={}).game??={},api);
})(globalThis,function(){
  'use strict';
  const SEA_LEVEL=-1.52;
  const ICE_LEVEL=SEA_LEVEL+.09;
  const clamp=x=>Math.min(1,Math.max(0,x));
  const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
  // The same irregular dune edge guides both the sand coverage and the last tussocks.
  function sandDistance(x,z,half){
    const r=Math.max(Math.abs(x),Math.abs(z))-half;
    const width=3.65+1.38*Math.sin(.165*x+.213*z)+1.02*Math.sin(.423*x-.341*z)
      +.64*Math.cos(.89*x+.72*z)+.41*Math.sin(1.34*x-1.27*z);
    return r-width;
  }

  function createShore(size,edgeHeight){
    // One 50 m strip per side. 49 subdivisions align each 100 m with
    // the seven forest cells there and keep the seabed resolution constant.
    const half=size/2,tile=50,tiles=size/tile+2,cells=49,step=tile/cells,n=tiles*cells,outer=half+tile;
    const heights=new Float32Array((n+1)*(n+1));
    function shore(x,z){
      const ax=Math.abs(x),az=Math.abs(z),r=Math.max(ax,az)-half;
      if(r<=0)return edgeHeight(x,z);
      const round=Math.max(0,1-Math.abs(ax-az)/20);
      const bay=3.45*Math.sin(.066*x+.04*z)+2.35*Math.cos(.039*x-.121*z)
        +1.25*Math.sin(.214*x+.16*z)+.46*Math.cos(.36*x-.32*z);
      const width=Math.max(6,14+bay-5*round*round);
      const offshore=r-width;
      if(offshore>=0){
        const depth=offshore*(.124+.144*smooth(offshore/12));
        return SEA_LEVEL-Math.min(8.5,depth);
      }
      const edge=edgeHeight(Math.max(-half,Math.min(half,x)),Math.max(-half,Math.min(half,z)));
      // Round off the shoulder of the dune instead of folding at the old map edge.
      const shoulder=t=>t-1.42*(1-Math.exp(-t/1.42));
      const a=shoulder(r)/shoulder(width);
      const dune=.15*Math.sin(.58*x+.18*z)*Math.cos(.49*z-.1*x);
      return SEA_LEVEL+(1-a)*((edge-SEA_LEVEL)*(1-.26*a)+dune*a*3);
    }
    for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
      if(i>cells&&i<n-cells&&j>cells&&j<n-cells)continue;
      heights[j*(n+1)+i]=shore((i-n/2)*step,(j-n/2)*step);
    }
    // Same diagonal as PlaneGeometry, including the two seams of each corner.
    function height(x,z){
      const u=clamp((x+outer)/(2*outer))*n,v=clamp((z+outer)/(2*outer))*n;
      const i=Math.min(n-1,Math.floor(u)),j=Math.min(n-1,Math.floor(v));
      const k=j*(n+1)+i,fx=u-i,fz=v-j;
      const a=heights[k],b=heights[k+n+1],c=heights[k+n+2],d=heights[k+1];
      return fx+fz<=1?a+(d-a)*fx+(b-a)*fz:c+(b-c)*(1-fx)+(d-c)*(1-fz);
    }
    function surface(x,z,winter){
      const y=height(x,z);
      return winter?Math.max(y,ICE_LEVEL):y;
    }
    return {tile,tiles,cells,n,heights,height,surface,outer};
  }

  // A periodic height field packed as two slopes, foam filaments and noise.
  // Hardware mipmaps filter the ripples down to the horizon.
  function seaTexture(T){
    const n=256,mask=n-1,values=new Float32Array(n*n),data=new Uint8Array(n*n*4);
    let s=817232;
    const random=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);
    for(let scale=32;scale>=1;scale/=2){
      const count=n/scale;
      const field=Float32Array.from({length:count*count},()=>random()-.5);
      const sample=(x,y)=>field[(x%count)+(y%count)*count];
      for(let y=0,k=0;y<n;y++)for(let x=0;x<n;x++,k++){
        const i=Math.floor(x/scale),j=Math.floor(y/scale),u=smooth(x/scale-i),v=smooth(y/scale-j);
        const a=sample(i,j)*(1-u)+sample(i+1,j)*u,b=sample(i,j+1)*(1-u)+sample(i+1,j+1)*u;
        values[k]+=(a*(1-v)+b*v)*Math.pow(scale/32,.87);
      }
    }
    const at=(x,y)=>values[(x&mask)+n*(y&mask)];
    // Periodic cells in alpha give the receding foam connected lace and holes.
    const cells=32,centers=Float32Array.from({length:cells*cells*2},random);
    function bubbles(x,y){
      let first=10,second=10;
      for(let j=Math.floor(y)-1;j<=Math.floor(y)+1;j++)for(let i=Math.floor(x)-1;i<=Math.floor(x)+1;i++){
        const k=2*((i&31)+(j&31)*cells);
        const dx=i+centers[k]-x,dy=j+centers[k+1]-y,d=dx*dx+dy*dy;
        if(d<first){second=first;first=d;}
        else if(d<second)second=d;
      }
      return 1-smooth((Math.sqrt(second)-Math.sqrt(first))*3.8);
    }
    for(let y=0,k=0;y<n;y++)for(let x=0;x<n;x++,k+=4){
      data[k]=255*clamp(.5+(at(x+1,y)-at(x-1,y))*3.1);
      data[k+1]=255*clamp(.5+(at(x,y+1)-at(x,y-1))*3.1);
      data[k+2]=255*clamp(.5+at(x,y)*.84);
      data[k+3]=255*bubbles(x/8+at(x,y)*.53,y/8+at(y,x)*.53);
    }
    const t=new T.DataTexture(data,n,n,T.RGBAFormat);
    t.wrapS=t.wrapT=T.RepeatWrapping;t.generateMipmaps=true;
    t.anisotropy=4;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.needsUpdate=true;
    return t;
  }

  const common=`
    uniform sampler2D waves;
    uniform float level,clockSea,wind,haze,halfSize,snow,seaDetail;
    varying vec3 vWorld;
    varying float vDepth;
    const mat2 turn=mat2(.8,.6,-.6,.8);
    vec3 oceanLight(){
      return mix(mix(vec3(1.,.98,.93),vec3(.92,.56,.35),twilight*.76),vec3(.061,.108,.19),night)
        *(1.-.53*cloudCover)+vec3(flash*.69);
    }
    vec3 submerged(vec3 col,float d,float depth){
      vec3 blue=mix(vec3(.016,.253,.29),vec3(.002,.047,.094),smoothstep(.0,7.,depth));
      vec3 direction=normalize(vWorld-cameraPosition);
      vec3 water=mix(col*vec3(.35,.91,.98),blue*oceanLight(),1.-exp(-.113*d));
      // Light shafts are anchored to the refracted direction of the sun.
      vec3 sunIn=normalize(vec3(sunDir.x*.75,.87,sunDir.z*.75));
      vec2 proj=direction.xz-sunIn.xz*direction.y/sunIn.y;
      float shade=texture2D(waves,proj*.41+.012*clockSea).b;
      float ray=texture2D(waves,proj*1.52-.022*clockSea).b;
      float caustic=smoothstep(.35,.91,shade*.7+ray*.5);
      float transmission=(1.-cloudCover*.78)*max(0.,dot(direction,sunIn))*(1.-night);
      return water+vec3(.12,.42,.46)*transmission*(.13+.42*caustic)*(1.-exp(-d*.52));
    }
    vec3 reflectedSky(vec3 ray){
      ray.y=abs(ray.y);
      if(seaDetail>.5)return skyRadiance(ray);
      return mix(horizon,top,smoothstep(.0,.68,ray.y));
    }
    // Wave travel is shore-relative. Foam and the wet sand share the same run-up.
    float breaker(vec2 p,float depth){
      return 4.74*depth+clockSea*1.74+.45*sin(.47*p.x-.32*p.y)+.23*sin(.86*p.y+.24*p.x);
    }
    float washHeight(vec2 p,float depth){
      float a=breaker(p,depth);
      return .108*sin(a)+.045*sin(.47*a+clockSea*.08);
    }
  `;
  const beachVertex=`
    uniform float level;
    varying vec3 vWorld;
    varying float vDepth;
    varying float vSand;
    void main(){
      vWorld=position;
      vDepth=level-position.y;
      vSand=uv.x;
      vec4 mvPosition=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*mvPosition;
    }`;
  const beachFragment=common+`
    uniform sampler2D gravel,pebbleShade;
    varying float vSand;
    uniform bool frozen;
    void main(){
      vec2 p=vWorld.xz;
      float d=distance(cameraPosition,vWorld);
      vec2 uv=vec2(p.x+halfSize,halfSize-p.y);
      vec3 stone=texture2D(gravel,uv*.55).rgb;
      vec4 grain=texture2D(waves,p*.19);
      float patches=texture2D(waves,turn*p*.042).b;
      float detail=texture2D(waves,p*1.35).b;
      float edge=max(abs(p.x),abs(p.y))-halfSize;
      float scatter=3.25*(patches-.5)+2.05*(grain.b-.5)+1.15*(detail-.5)+1.4*(stone.g-.53);
      float blend=smoothstep(-1.85,1.82,vSand+scatter);
      blend=max(blend,smoothstep(5.1,7.85,edge));
      blend=max(blend,smoothstep(-.86,-.35,vDepth))*smoothstep(.07,1.28,edge);
      if(vDepth>0.)blend=1.;
      float lastWave=washHeight(p,vDepth-.14);
      float wet=frozen?0.:1.-smoothstep(.055,.34,-vDepth+.078*(grain.b-.5)-lastWave*.49);
      float ripple=sin(p.x*8.+p.y*6.+4.*grain.b+2.*sin(p.y*2.2));
      vec3 sand=mix(vec3(.54,.437,.308),vec3(.228,.181,.126),wet);
      float grit=texture2D(waves,p*5.4).r;
      sand*=.26+.93*stone.r+.24*patches+.20*grain.b+.38*(detail-.5)+.35*(grit-.25)+.048*ripple;
      sand=mix(sand,stone*stone*.55,smoothstep(.58,.98,patches+.31*(grain.b-.5))*.58);
      sand*=1.-.25*smoothstep(.72,.86,detail+.46*(grain.b-.5));
      float frost=smoothstep(.08,.81,snow+.35*(patches-.5)+.18*(detail-.5))*(1.-wet);
      if(frozen)frost=max(frost,smoothstep(-.74,-.08,vDepth+.21*(grain.b-.5)));
      sand=mix(sand,vec3(.74,.82,.87)*(.91+.20*grain.b),frost);
      vec3 col=sand*oceanLight();
      vec3 N=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
      col*=.70+.44*max(0.,dot(N,sunDir));
      if(wet>.01){
        vec3 view=normalize(cameraPosition-vWorld);
        vec3 specN=normalize(vec3((grain.r-.5)*.068,1.,(grain.g-.5)*.068));
        vec3 sky=reflectedSky(reflect(-view,specN));
        float glare=pow(1.-clamp(dot(specN,view),0.,1.),3.);
        col=mix(col,sky,wet*wet*(.067+.59*glare));
      }
      // One channel per side, both projections contribute at a corner.
      vec2 s=.5+p/(halfSize*2.+16.);
      vec2 r=(abs(p)-halfSize+2.)/26.;
      vec4 xBank=texture2D(pebbleShade,vec2(s.y,r.x));
      vec4 zBank=texture2D(pebbleShade,vec2(s.x,r.y));
      col*=1.-.72*max(p.x>0.?xBank.r:xBank.b,p.y>0.?zBank.g:zBank.a);
      if(!frozen&&vDepth>-.16){
        vec2 drift=vec2(.033,.014)*clockSea;
        vec4 a=texture2D(waves,p*.142+drift),b=texture2D(waves,turn*p*.23-drift*.6);
        float light=pow(1.-abs(a.b-b.b),14.);
        col*=mix(vec3(1.),vec3(.48,.89,.97)*(.76+light*.71*(1.-cloudCover*.68)),smoothstep(-.16,.19,vDepth));
        col=mix(col,vec3(.005,.08,.102)*oceanLight(),smoothstep(0.,7.,vDepth));
      }
      bool below=cameraPosition.y<level&&max(abs(cameraPosition.x),abs(cameraPosition.z))>halfSize;
      if(below)col=submerged(col,d,level-cameraPosition.y);
      gl_FragColor=vec4(col,blend);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
      if(!below){
        float eyeDepth=gl_FragCoord.z/gl_FragCoord.w;
        gl_FragColor.rgb=mix(gl_FragColor.rgb,horizon,1.-exp(-pow(eyeDepth*haze,2.)));
      }
    }`;

  const seaVertex=`
    uniform float level,clockSea,wind;
    varying vec3 vWorld;
    varying float vDepth;
    varying vec2 vSlope;
    varying float vBreaker;
    void main(){
      vec2 p=position.xz;
      float depth=level-position.y;
      float t=clockSea;
      vec3 a=vec3(dot(p,vec2(.44,.19))-t*1.95,
                  dot(p,vec2(-.21,.66))-t*2.36,
                  dot(p,vec2(.85,-.37))+t*2.79);
      float openWater=smoothstep(.05,3.7,depth);
      vec3 amp=vec3(.216,.119,.078)*(.82+.72*wind)*openWater;
      vec3 g=amp*cos(a);
      vSlope=vec2(dot(g,vec3(.44,-.21,.85)),dot(g,vec3(.19,.66,-.37)));
      // Deep-water gravity swell. Second harmonic sharpens crests without
      // moving vertices sideways through the beach or adjoining tiles.
      vec2 k=vec2(.17,.21);
      float phase=dot(k,p)-1.63*t;
      float swell=(.21+.34*wind)*openWater;
      float longWave=swell*(sin(phase)-.19*cos(2.*phase));
      vSlope+=swell*k*(cos(phase)+.38*sin(2.*phase));
      // Successive breakers follow the local bottom contour toward land.
      float roll=depth*4.74+t*1.74+.45*sin(.47*p.x-.32*p.y)+.23*sin(.86*p.y+.24*p.x);
      float shoal=1.-smoothstep(.4,2.1,depth);
      vBreaker=shoal*(.5+.5*sin(roll));
      float h=longWave+dot(sin(a),amp)+shoal*(.108*sin(roll)+.045*sin(.47*roll+t*.08));
      float d=length(cameraPosition.xz-p);
      float farFade=1.-smoothstep(103.,190.,d);
      // Avoid exposing the underside of a passing crest through the near clip plane.
      h*=mix(smoothstep(.05,.46,abs(cameraPosition.y-level)),1.,smoothstep(.9,3.6,d));
      vSlope*=farFade;
      vWorld=vec3(position.x,level+h*farFade,position.z);
      vDepth=depth+h*farFade;
      gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
    }`;

  const seaFragment=common+`
    varying vec2 vSlope;
    varying float vBreaker;
    uniform vec3 stepRing;
    void main(){
      vec2 p=vWorld.xz;
      vec3 toEye=cameraPosition-vWorld;
      float dist=length(toEye);
      vec3 V=toEye/dist;
      float t=clockSea;
      vec4 a=texture2D(waves,p*.038+vec2(-.012,.003)*t);
      vec4 b=texture2D(waves,turn*p*vec2(.084,.152)+vec2(.019,-.016)*t+.019*a.rg);
      vec4 c=texture2D(waves,p*vec2(.31,.52)+vec2(-.04,.028)*t+.014*b.gr);
      vec2 micro=(a.rg-.5)*.42+turn*(b.rg-.5)*.31+(c.rg-.5)*.21;
      vec2 ripples=vec2(dot(p,vec2(2.48,1.4))+4.35*t,dot(p,vec2(-1.9,3.7))-5.1*t);
      micro+=.078*cos(ripples+3.1*a.b+1.6*b.b);
      float calm=1.-smoothstep(28.,144.,dist);
      float bedDepth=vDepth+level-vWorld.y;
      // Normal of the advancing breaker from the actual bathymetry.
      float roll=breaker(p,bedDepth);
      vec2 grad=vec2(dFdx(bedDepth),dFdy(bedDepth));
      vec2 dx=dFdx(p),dy=dFdy(p);
      float det=dx.x*dy.y-dx.y*dy.x;
      vec2 beachSlope=abs(det)>.0000001?vec2(grad.x*dy.y-grad.y*dx.y,grad.y*dx.x-grad.x*dy.x)/det:vec2(0.);
      micro+=clamp(beachSlope,vec2(-.26),vec2(.26))*.54*cos(roll)*(1.-smoothstep(.4,2.,bedDepth));
      vec2 slope=vSlope+micro*(.77+.47*wind)*(.75+.25*calm);
      float age=t-stepRing.z;
      vec2 delta=p-stepRing.xy;
      float ring=length(delta)-age*1.32;
      float wake=exp(-19.*abs(ring))*(1.-smoothstep(0.,1.16,age));
      slope+=wake*delta/max(.02,length(delta))*.27;
      vec3 N=normalize(vec3(-slope.x,1.,-slope.y));
      float facing=clamp(dot(N,V),0.,1.);
      vec3 skyRay=reflect(-V,N);
      float fresnel=.035+.69*pow(1.-facing,4.3);
      float deep=smoothstep(.18,5.5,vDepth+.59*(a.b-.5));
      float surf=smoothstep(.47,1.,vBreaker+.35*(b.b-.5));
      vec3 light=oceanLight();
      vec3 body=mix(vec3(.016,.414,.362),vec3(.002,.063,.133),deep);
      body=mix(body,vec3(.025,.105,.15),cloudCover*cloudCover*.61);
      body*=light*(.51+.65*a.b+.24*b.b+.28*surf);
      float height=vWorld.y-level;
      float backlit=pow(max(0.,dot(-V.xz,sunDir.xz)),3.);
      body+=vec3(.003,.166,.134)*smoothstep(.06,.45,height)*light*(.48+backlit)*(1.-.72*cloudCover);
      body*=.88+.20*smoothstep(-.23,.32,height);
      vec3 sky=reflectedSky(skyRay);
      float solar=clamp(dot(skyRay,sunDir),0.,1.);
      vec3 sunColor=mix(vec3(1.,.87,.56),vec3(1.,.32,.066),twilight);
      sunColor=mix(sunColor,vec3(.25,.36,.53),night);
      sky+=sunColor*twilight*pow(solar,4.)*.83;
      vec3 col=mix(body,sky*(.45+.19*a.b),fresnel);
      float spec=pow(solar,410.)*8.+pow(solar,52.)*.46+pow(solar,12.)*.066;
      col+=sunColor*spec*(1.-cloudCover*.94)*(.61+fresnel);
      vec2 trailUV=turn*p*.62+vec2(.02,-.04)*t+micro*.039+.023*a.gb;
      vec4 froth=texture2D(waves,trailUV);
      float cells=froth.a*.54+c.a*.31+b.a*.15;
      float frothNoise=.44*b.b+.36*c.b+.20*froth.b;
      float wash=1.-smoothstep(.018,.32,vDepth+.16*(a.b-.5));
      float line=exp(-19.*abs(vDepth-.05+.064*(c.b-.5)));
      float lace=smoothstep(.31,.77,frothNoise+.24*(cells-.3)+.11*surf);
      float foam=(wash+.65*surf)*lace*.89+wake*.58+line*.33;
      float crest=smoothstep(.28,.62,height/(.94+wind));
      float caps=smoothstep(.36,.79,a.b*.43+b.b*.24+length(slope)*.43);
      foam+=crest*caps*(.20+wind*.81)*lace;
      foam=clamp(foam*(.60+.49*cells+.36*frothNoise),0.,1.);
      foam*=1.-smoothstep(36.,106.,dist);
      col=mix(col,vec3(.80,.91,.93)*light,clamp(foam,0.,1.));
      float alpha=mix(.20,.99,smoothstep(0.,1.41,vDepth));
      alpha=mix(alpha,1.,clamp(foam+fresnel*.87,0.,1.));
      alpha*=smoothstep(0.,.042,vDepth);
      if(cameraPosition.y<level&&max(abs(cameraPosition.x),abs(cameraPosition.z))>halfSize){
        float windowLight=smoothstep(.60,.77,abs(dot(V,N)));
        col=mix(vec3(.004,.109,.123)*light,sky*(.52+.43*b.b),windowLight);
        col+=light*foam*.28;
        col=submerged(col,dist,level-cameraPosition.y);alpha=1.;
      }else{
        float mist=1.-exp(-pow(dist*max(.0034,haze-.009),1.52));
        float inland=halfSize-max(abs(cameraPosition.x),abs(cameraPosition.z));
        col=mix(col,horizon,mix(mist*.76,1.,smoothstep(74.,181.,inland)));
      }
      gl_FragColor=vec4(col,alpha);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }`;

  // A seamless fracture map. Red stores branching fissures, green the bubbles
  // trapped further down. Positions and refraction are fixed in the world.
  function frostMap(T){
    const c=document.createElement('canvas'),n=1024;
    c.width=c.height=n;
    const g=c.getContext('2d');
    g.fillStyle='black';g.fillRect(0,0,n,n);g.globalCompositeOperation='lighter';
    let seed=76289;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    function vein(x,z,angle,length,width,order){
      const count=Math.ceil(length/12),step=length/count,base=angle;
      const path=new Path2D();path.moveTo(x,z);
      const branches=[];
      for(let i=0;i<count;i++){
        angle+=(random()-.5)*.49+(base-angle)*.18;
        x+=Math.cos(angle)*step;z+=Math.sin(angle)*step;
        path.lineTo(x,z);
        if(order&&random()<.105)branches.push([x,z,angle+(random()<.5?1:-1)*(.42+random()*.81),
          length*(.07+.24*random()),width*.63,order-1]);
      }
      for(let u=-n;u<=n;u+=n)for(let v=-n;v<=n;v+=n){
        g.setTransform(1,0,0,1,u,v);
        g.lineWidth=width*5;g.strokeStyle='rgb(16,0,0)';g.stroke(path);
        g.lineWidth=width;g.strokeStyle='rgb(198,0,0)';g.stroke(path);
      }
      for(const b of branches)vein(...b);
    }
    for(let i=0;i<13;i++)vein(random()*n,random()*n,random()*6.28,330+random()*580,.74+random()*1.7,2);
    g.resetTransform();
    for(let i=0;i<280;i++){
      const x=random()*n,y=random()*n;
      for(let j=0;j<14;j++){
        const a=random()*6.28,d=random()*random()*15,r=.48+random()**3*2.35;
        const u=(x+d*Math.cos(a)+n)%n,v=(y+d*Math.sin(a)+n)%n;
        g.beginPath();g.ellipse(u,v,r,r*.75,a,0,6.284);
        g.fillStyle='rgb(0,82,0)';g.fill();
        g.strokeStyle='rgb(0,126,0)';g.lineWidth=.65;g.stroke();
      }
    }
    const texture=new T.CanvasTexture(c);
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.anisotropy=4;
    return texture;
  }

  const iceFragment=common+`
    uniform sampler2D frost;
    void main(){
      vec2 p=vWorld.xz;
      vec3 toEye=cameraPosition-vWorld;
      float d=length(toEye);
      vec3 V=toEye/d;
      vec4 a=texture2D(waves,p*.041);
      vec4 b=texture2D(waves,turn*p*.14+.035*a.gr);
      vec4 c=texture2D(waves,p*.66+.018*b.ba);
      vec4 grain=texture2D(waves,p*2.6);
      vec2 flow=vec2(dot(p,vec2(.55,.835)),dot(p,vec2(-.835,.55)));
      float swept=texture2D(waves,flow*vec2(.022,.24)+.028*a.rg).b;
      float field=.45*a.b+.26*b.b+.22*swept+.11*c.b+.064*(grain.r-.5);
      float powder=smoothstep(.555,.74,field+.1*(snow-.8));
      float crust=smoothstep(.40,.74,field);
      vec2 offset=(b.rg-.5)*.023+(c.rg-.5)*.006;
      vec2 uv=p/15.+offset*.13;
      vec2 beneath=uv-V.xz*.006;
      vec2 marks=texture2D(frost,uv).rg;
      vec2 deep=texture2D(frost,beneath).rg;
      float fissure=texture2D(frost,turn*p/34.+.18*offset).r;
      float crack=max(marks.r,.88*fissure);
      float white=clamp(.65*crack+.33*deep.r+.51*deep.g+.26*marks.g,0.,1.);
      vec2 slope=.053*(a.rg-.5)+.043*(b.gr-.5)+.044*(c.rg-.5);
      vec3 N=normalize(vec3(slope.x,1.,slope.y));
      vec3 R=reflect(-V,N);
      vec3 light=oceanLight();
      vec3 sky=reflectedSky(R);
      float grazing=pow(1.-clamp(dot(N,V),0.,1.),4.);
      float through=smoothstep(.23,.78,a.b*.65+.39*b.b);
      vec3 slab=mix(vec3(.021,.116,.17),vec3(.118,.315,.40),through);
      slab*=.77+.39*b.b+.11*c.b;
      slab=mix(slab,vec3(.64,.87,.94),white);
      slab=mix(slab,vec3(.5,.72,.81),.41*crust);
      vec3 col=mix(slab*light,sky,.15+.68*grazing);
      vec3 snowLight=mix(light,horizon,.27);
      float dust=.75+.2*swept+.19*c.b+.21*(grain.b-.5);
      col=mix(col,vec3(.78,.89,.98)*snowLight*dust,powder*.94);
      float sun=clamp(dot(R,sunDir),0.,1.);
      vec3 tint=mix(vec3(1.,.91,.73),vec3(1.,.48,.24),twilight);
      col+=tint*(pow(sun,550.)*2.1+.26*pow(sun,43.))*(1.-cloudCover*.96)*(1.-powder*.85)*(1.-night);
      col=mix(col,horizon,1.-exp(-pow(d*haze*.73,1.72)));
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }`;

  function createIce(T,half,u,radiance){
    // Eight triangles with an open centre. The visible sheet itself receives ray hits.
    const positions=[],indices=[];
    for(const r of [half,1100]){
      for(const [x,z] of [[-r,r],[r,r],[r,-r],[-r,-r]])positions.push(x,ICE_LEVEL,z);
    }
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      indices.push(i,i+4,j,j,i+4,j+4);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setIndex(indices);
    const m=new T.ShaderMaterial({uniforms:u,vertexShader:beachVertex,fragmentShader:radiance+iceFragment});
    const ice=new T.Mesh(g,m);ice.name='frozen-sea';ice.visible=false;
    return ice;
  }

  function dressBeach(T,scene,half,height,texture){
    // Scattered pebble banks, low enough to walk over.
    const rock=new T.IcosahedronGeometry(1,1);
    const pos=rock.attributes.position,colors=[];
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),z=pos.getZ(i),y=pos.getY(i);
      pos.setY(i,y*(.84+.13*Math.cos(x*7+z*4))+.19*x);
      const shade=.34+.66*smooth(y+.18);
      colors.push(shade,shade,shade);
    }
    rock.setAttribute('color',new T.Float32BufferAttribute(colors,3));rock.computeVertexNormals();
    const stone=new T.MeshStandardMaterial({map:texture,vertexColors:true,roughness:.92});
    // Bake soft contact shadows once into four strips of a single 1 MiB texture.
    const w=2048,h=128,shade=new Uint8Array(w*h*4);
    const sx=w/(half*2+16),sy=h/26;
    function imprint(side,x,z,r){
      const u=w*.5+(side%2?x:z)*sx-.5,v=(Math.abs(side%2?z:x)-half+2)*sy-.5;
      const reach=1.86*r+.06;
      for(let y=Math.max(1,Math.ceil(v-reach*sy));y<=Math.min(h-2,v+reach*sy);y++){
        for(let x=Math.ceil(u-reach*sx);x<=u+reach*sx;x++){
          const d=((x-u)/sx)**2+((y-v)/sy)**2,k=4*(y*w+x)+side;
          const alpha=1-smooth(d/(reach*reach));
          shade[k]=Math.max(shade[k],Math.round(255*alpha*alpha*Math.min(1,r*6)));
        }
      }
    }
    // Keep batches local so the forest never submits every pebble on the island.
    const group=new T.Group(),bins=Array.from({length:32},(_,i)=>{
      const u=((i%8)+.5)*half/4-half,v=(half+11)*(i<16?1:-1);
      return {x:i%16<8?v:u,z:i%16<8?u:v,matrices:[],tints:[]};
    });
    const dummy=new T.Object3D(),color=new T.Color();
    const rand=Math.random;
    for(let i=0,k=0;i<400;i++){
      const u=(rand()-.5)*half*2,v=(half+2+rand()*19)*(i%4<2?1:-1);
      const x=i%2?u:v,z=i%2?v:u;
      const bin=bins[(i%4)*8+Math.floor((u+half)*4/half)];
      for(let j=0;j<15;j++,k++){
        const px=x+(rand()-.5)*5,pz=z+(rand()-.5)*3;
        const r=.035+.39*Math.pow(rand(),4);
        imprint(i%4,px,pz,r);
        dummy.position.set(px-bin.x,height(px,pz)-r*.07,pz-bin.z);
        dummy.rotation.y=rand()*6.28;
        dummy.scale.set(r,r*(.35+.32*rand()),r*(.52+.44*rand()));
        dummy.updateMatrix();bin.matrices.push(...dummy.matrix.elements);
        color.set([0x776a55,0x697176,0x62584f,0x9d8b72][k%4]).convertSRGBToLinear();
        color.multiplyScalar(.47+.84*rand());
        bin.tints.push(color.r,color.g,color.b);
      }
    }
    const binRadius=Math.hypot(half/8+3,16);
    rock.boundingSphere=new T.Sphere(new T.Vector3(),binRadius);
    for(const {x,z,matrices,tints} of bins){
      if(!matrices.length)continue;
      const mesh=new T.InstancedMesh(rock,stone,matrices.length/16);
      mesh.position.set(x,0,z);mesh.frustumCulled=true;
      mesh.instanceMatrix.array.set(matrices);
      mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(tints),3);
      group.add(mesh);
    }
    group.name='shore-pebbles';scene.add(group);
    const atlas=new T.DataTexture(shade,w,h,T.RGBAFormat);
    atlas.magFilter=T.LinearFilter;atlas.minFilter=T.LinearMipmapLinearFilter;
    atlas.generateMipmaps=true;atlas.needsUpdate=true;
    function update(p,haze){
      const range=binRadius+Math.min(127,2.4/haze);
      for(const mesh of group.children)mesh.visible=mesh.position.distanceToSquared(p)<range*range;
    }
    return {atlas,update};
  }

  function createBubbles(T,u){
    // A small volume of suspended specks and rising bubbles. Positions cycle
    // in world space so turning the camera never drags them across the view.
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(Float32Array.from({length:3*540},Math.random),3));
    const m=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,
      vertexShader:`
        uniform float clockSea,level,night;
        varying float opacity,size;
        void main(){
          float t=clockSea;
          size=position.x;
          float bubble=step(.85,size);
          vec3 center=cameraPosition+vec3(6.,4.,6.);
          vec3 pos=position*vec3(31.,87.,79.);
          pos.y+=t*(.048+bubble*.66+.078*size);
          pos.xz+=.085*vec2(sin(t+pos.y),cos(t*1.41+position.z*60.));
          vec3 world=center-mod(center-pos,vec3(12.,8.,12.));
          float d=distance(world,cameraPosition);
          opacity=(.64-.32*night)*smoothstep(.0,.48,level-world.y)
            *smoothstep(.18,.68,d)*(1.-smoothstep(2.,5.9,d));
          gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
          gl_PointSize=clamp((2.3+24.*bubble*position.y)/max(.18,gl_Position.w),1.,25.);
        }`,
      fragmentShader:`
        varying float opacity,size;
        void main(){
          vec2 uv=gl_PointCoord*2.-1.;
          float r=length(uv);
          float glint=1.-smoothstep(.0,.33,length(uv+vec2(.31,.49)));
          float alpha=size>.85?.58*smoothstep(.57,.93,r)+glint:.48;
          gl_FragColor=vec4(.71,.95,1.,alpha*(1.-smoothstep(.78,1.,r))*opacity);
        }`});
    const bubbles=new T.Points(g,m);bubbles.name='sea-bubbles';bubbles.frustumCulled=false;
    bubbles.visible=false;bubbles.renderOrder=1;return bubbles;
  }

  function createSpray(T,u){
    // Reuse a fixed number of short ballistic sprays even during automatic fire.
    const count=8,drops=36,origins=new T.BufferAttribute(new Float32Array(count*drops*4),4);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(Float32Array.from({length:3*count*drops},Math.random),3));
    g.setAttribute('origin',origins);
    for(let i=0;i<origins.count;i++)origins.setZ(i,-2);
    const m=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,
      vertexShader:`
        uniform float clockSea,level,night;
        attribute vec4 origin;
        varying float alpha;
        void main(){
          float t=clockSea-origin.z;
          float angle=position.x*6.283185;
          float speed=origin.w*(1.9+position.y*2.7);
          vec2 horizontal=vec2(cos(angle),sin(angle))*(.36+1.35*position.z);
          vec3 point=vec3(origin.x,level+.026,origin.y);
          point.xz+=horizontal*t;
          point.y+=t*(speed-4.9*t);
          gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
          gl_PointSize=clamp((8.+19.*position.z)/max(.2,gl_Position.w),1.,12.);
          alpha=(1.-night*.75)*(1.-smoothstep(.0,speed/4.9,t));
        }`,
      fragmentShader:`
        varying float alpha;
        void main(){
          float d=distance(gl_PointCoord,vec2(.5));
          gl_FragColor=vec4(.86,.97,1.,alpha*(1.-smoothstep(.05,.5,d)));
        }`});
    const mesh=new T.Points(g,m);mesh.name='sea-spray';mesh.frustumCulled=false;
    mesh.visible=false;mesh.renderOrder=1;
    let slot=0,end=-1;
    function emit(p,size){
      const now=u.clockSea.value;
      for(let i=slot*drops;i<(slot+1)*drops;i++)origins.setXYZW(i,p.x,p.z,now,size);
      origins.needsUpdate=true;
      slot=(slot+1)%count;end=Math.max(end,now+size);
      mesh.visible=true;
    }
    function update(reduced){mesh.visible=!reduced&&u.clockSea.value<end;}
    return {mesh,emit,update};
  }

  // Extend the actual forest material under the first metres of sand. Identical
  // positions and depth transforms let sand blend without lifting either layer.
  // The supporting mesh stays the only collision surface.
  function forestEdge(T,shore,ground,half){
    const src=ground.geometry.attributes,p=shore.attributes.position,idx=shore.index.array;
    const xyz=[],uv=[],normals=[],tints=[],indices=[],remap=new Map();
    const cells=Math.round(Math.sqrt(src.position.count))-1;
    const sample=(attr,a,b,f,k)=>attr.array[a*3+k]*(1-f)+attr.array[b*3+k]*f;
    function add(i){
      if(remap.has(i))return remap.get(i);
      const x=p.getX(i),z=p.getZ(i),k=xyz.length/3;
      const u=.5+x/(2*half),v=.5+z/(2*half);
      const col=clamp(u)*cells,row=clamp(v)*cells;
      const a=Math.floor(col)+(cells+1)*Math.floor(row);
      const b=Math.ceil(col)+(cells+1)*Math.ceil(row);
      const f=col%1+row%1; // At least one coordinate lies on the perimeter.
      xyz.push(x,p.getY(i),z);uv.push(u,1-v);tints.push([a,b,f]);
      const n=src.normal;
      normals.push(sample(n,a,b,f,0),sample(n,a,b,f,2),-sample(n,a,b,f,1));
      remap.set(i,k);return k;
    }
    const outside=i=>Math.max(Math.abs(p.getX(i)),Math.abs(p.getZ(i)))>=half+8;
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i],b=idx[i+1],c=idx[i+2];
      if(outside(a)&&outside(b)&&outside(c))continue;
      indices.push(add(a),add(b),add(c));
    }
    const g=new T.BufferGeometry(),color=new T.BufferAttribute(new Float32Array(xyz.length),3);
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    g.setAttribute('color',color);g.setIndex(indices);
    const mesh=new T.Mesh(g,ground.material);
    mesh.receiveShadow=true;mesh.raycast=()=>{};
    mesh.userData.syncTint=()=>{
      for(let i=0;i<tints.length;i++){
        const [a,b,f]=tints[i];
        for(let j=0;j<3;j++)color.array[i*3+j]=sample(src.color,a,b,f,j);
      }
      color.needsUpdate=true;
    };
    mesh.userData.syncTint();
    return mesh;
  }

  function createCoast(T,scene,size,edgeHeight,sky,ground){
    const half=size/2,shore=createShore(size,edgeHeight);
    const {tile,tiles,cells,n,heights,height,outer}=shore;
    const map=i=>{
      const image=globalThis.ForestHunter.assets.soilScans[i],texture=new T.Texture(image);
      texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=8;
      if(image.complete&&image.naturalWidth)texture.needsUpdate=true;
      else image.addEventListener('load',()=>{texture.needsUpdate=true;},{once:true});
      return texture;
    };
    const radiance=globalThis.ForestHunter.game.skyRadiance;
    const u={...sky.material.uniforms,seaDetail:{value:1},frozen:{value:false},frost:{value:null},
      clockSea:{value:0},snow:{value:0},wind:{value:.3},haze:{value:scene.fog.density},
      level:{value:SEA_LEVEL},halfSize:{value:half},stepRing:{value:new T.Vector3(0,0,-10)},
      waves:{value:seaTexture(T)},gravel:{value:map(6)}};
    const beach=new T.ShaderMaterial({uniforms:u,vertexShader:beachVertex,fragmentShader:radiance+beachFragment,transparent:true,
      extensions:{derivatives:true}});
    const water=new T.ShaderMaterial({uniforms:u,vertexShader:seaVertex,fragmentShader:radiance+seaFragment,
      extensions:{derivatives:true},
      side:T.DoubleSide,transparent:true,depthWrite:true});
    const bed=new T.Group(),sea=new T.Group(),dunes=new T.Group();
    dunes.name='shore-dunes';
    bed.name='shore-bed';sea.name='open-sea';
    for(let z=0;z<tiles;z++)for(let x=0;x<tiles;x++){
      if(x>0&&x<tiles-1&&z>0&&z<tiles-1)continue;
      const g=new T.PlaneGeometry(tile,tile,cells,cells),p=g.attributes.position;
      for(let j=0,k=0;j<=cells;j++)for(let i=0;i<=cells;i++,k++){
        const cx=x*cells+i,cz=z*cells+j;
        const px=(cx-n/2)*tile/cells,pz=(cz-n/2)*tile/cells;
        p.setXYZ(k,px,heights[cz*(n+1)+cx],pz);
        g.attributes.uv.setX(k,sandDistance(px,pz,half));
      }
      g.deleteAttribute('normal');
      g.computeBoundingBox();g.boundingBox.max.y=Math.max(g.boundingBox.max.y,SEA_LEVEL+2);
      g.boundingSphere=g.boundingBox.getBoundingSphere(new T.Sphere());
      const land=new T.Mesh(g,beach),wave=new T.Mesh(g,water);
      land.renderOrder=-5;
      dunes.add(forestEdge(T,g,ground,half));
      bed.add(land);sea.add(wave);
    }
    // A continuous skirt to the far clip plane. Heights at the inner edge
    // are identical to the last row of the detailed mesh.
    const vertices=[],indices=[];
    const radii=[outer];
    for(let r=outer+1.5;r<outer+65;r+=r<outer+30?1.5:3)radii.push(r);
    radii.push(outer+76,outer+90,outer+114,outer+150,outer+210,1100);
    for(let side=0;side<4;side++){
      const point=(x,z)=>side===0?[x,z]:side===1?[z,-x]:side===2?[-x,-z]:[-z,x];
      for(let j=0;j<radii.length;j++)for(let i=0;i<=n;i++){
        const r=radii[j],[x,z]=point(r*(2*i-n)/n,r),k=vertices.length/3;
        vertices.push(x,j===0?height(x,z):SEA_LEVEL-8.5,z);
        if(i<n&&j<radii.length-1)indices.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2);
      }
    }
    const rim=new T.BufferGeometry();
    rim.setAttribute('position',new T.Float32BufferAttribute(vertices,3));rim.setIndex(indices);
    const horizonWater=new T.Mesh(rim,water);
    horizonWater.renderOrder=-1;sea.add(horizonWater);
    // Continue the submerged bottom under the same horizon.
    const endOfWater=new T.BoxGeometry(2*outer+380,36,2*outer+380).scale(-1,1,1);
    const deepBed=new T.Mesh(endOfWater,beach);
    deepBed.visible=false;
    deepBed.name='offshore-bed';deepBed.renderOrder=-6;
    scene.add(deepBed,bed,sea,dunes);
    const bubbles=createBubbles(T,u),spray=createSpray(T,u);
    const ice=createIce(T,half,u,radiance);
    scene.add(bubbles,spray.mesh,ice);
    const pebbles=dressBeach(T,scene,half,(x,z)=>Math.max(Math.abs(x),Math.abs(z))>half?height(x,z):edgeHeight(x,z),u.gravel.value);
    u.pebbleShade={value:pebbles.atlas};
    function update(dt,p,reduced,sound,winter){
      if(winter&&!u.frost.value)u.frost.value=globalThis.ForestHunter.assets.withVisualRandom(()=>frostMap(T));
      u.frozen.value=winter;
      u.haze.value=scene.fog.density;u.snow.value=sound.snow;
      u.wind.value=Math.min(1.3,sound.wind);
      u.clockSea.value+=dt*(reduced?.16:1);
      const r=Math.max(Math.abs(p.x),Math.abs(p.z))-half;
      sound.surf=winter?0:smooth((r+26)/38);
      sound.ice=winter?smooth((r+26)/38):0;
      sound.underwater=!winter&&r>0&&p.y<SEA_LEVEL;
      spray.update(reduced||winter);
      bubbles.visible=sound.underwater&&!reduced;
      deepBed.visible=sound.underwater;
      dunes.visible=bed.visible=r> -183;
      sea.visible=bed.visible&&!winter;
      ice.visible=bed.visible&&winter;
      pebbles.update(p,u.haze.value);
      sound.swell=.5+.5*Math.sin(1.74*u.clockSea.value);
    }
    function splash(p,size=.42){
      u.stepRing.value.set(p.x,p.z,u.clockSea.value);
      spray.emit(p,size);
    }
    function budget(profile,level){u.seaDetail.value=Number(profile.rank>0&&level<2);}
    function syncTint(){for(const mesh of dunes.children)mesh.userData.syncTint();}
    return {bed,ice,surface:shore.surface,update,splash,budget,syncTint};
  }
  return {createCoast,createShore,sandDistance,SEA_LEVEL,ICE_LEVEL};
});
