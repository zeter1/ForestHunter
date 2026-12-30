(()=> {
  'use strict';
  const assets=globalThis.ForestHunter.assets;
  const cache=new Map();
  // One small dynamic batch for the herd. The ellipse and four contact spots
  // follow the ground independently of the shadow-map / graphics preset.
  assets.boarShadows=(T,scene,height)=>{
    const limit=20,stride=9,rows=6,capacity=limit*(stride*rows+16);
    const geo=new T.BufferGeometry(),indices=[];
    const position=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
    const shadow=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
    geo.setAttribute('position',position);geo.setAttribute('shade',shadow);
    const quad=(i,n)=>indices.push(i,i+n,i+1,i+1,i+n,i+n+1);
    let offset=0;
    for(let i=0;i<limit;i++){
      for(let y=0;y<rows-1;y++)for(let x=0;x<stride-1;x++)quad(offset+y*stride+x,stride);
      offset+=stride*rows;
      for(let k=0;k<4;k++){quad(offset,2);offset+=4;}
    }
    geo.setIndex(indices);
    const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
      vertexShader:'attribute vec3 shade;varying vec3 v;void main(){v=shade;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'varying vec3 v;void main(){float a=max(0.,1.-dot(v.xy,v.xy));gl_FragColor=vec4(.023,.014,.009,v.z*a*a);}'});
    const mesh=new T.Mesh(geo,mat);mesh.name='boar-contact-shadows';mesh.frustumCulled=false;
    mesh.visible=false;mesh.raycast=()=>{};scene.add(mesh);
    return (actors,eye)=>{
      let n=0;
      for(let j=actors.length-1;j>=0&&n<capacity;j--){
        const b=actors[j],root=b.mesh,p=root.position;
        if(!root.visible||b.removed||!b.visual)continue;
        const dist=(p.x-eye.x)**2+(p.z-eye.z)**2;
        if(dist>1600)continue;
        const fade=1-T.MathUtils.smoothstep(dist,576,1600);
        const scale=root.scale.x,yaw=root.rotation.y,c=Math.cos(yaw)*scale,d=Math.sin(yaw)*scale;
        const down=b.visual.pose.death;
        const vertex=(x,z,u,v,a)=>{
          const wx=p.x+c*x+d*z,wz=p.z-d*x+c*z;
          position.setXYZ(n,wx,height(wx,wz)+.015,wz);
          shadow.setXYZ(n++,u,v,a*fade);
        };
        for(let i=0;i<rows;i++)for(let k=0;k<stride;k++){
          const u=k*2/(stride-1)-1,v=i*2/(rows-1)-1;
          vertex(v*(.78+down*.25)-(b.deathPose?.side||0)*down*.48,.18+u*1.52,u,v,.53+down*.19);
        }
        for(const foot of b.visual.feet){
          const a=Math.max(0,.71-foot.lift*4)*(1-down);
          for(let v=-1;v<=1;v+=2)for(let u=-1;u<=1;u+=2)vertex(foot.x+v*.144,foot.z+.017+u*.195,u,v,a);
        }
      }
      mesh.visible=n>0;
      if(n){
        geo.setDrawRange(0,indices.length*n/capacity);position.needsUpdate=shadow.needsUpdate=true;
      }
    };
  };
  const cutCapacity=5;
  const hitCapacity=32; // Four full volleys per boar before the oldest marks rotate out.
  function geometry(THREE,key,lod,flex=false){
    const id=key+'/'+lod+(flex?'/rest':'');
    if(cache.has(id))return cache.get(id);
    const raw=assets.boar.variants[key][lod],g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(raw.position,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(raw.color,3));
    g.setAttribute('furMask',new THREE.Float32BufferAttribute(raw.fur,1));
    g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(raw.skinIndex,4));
    g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(raw.skinWeight,4));
    if(flex){
      // Split only the trunk's weight. The baked rig has two spare slots.
      // Keep every original bind position, including coat and wound coordinates.
      const {position,skinWeight,skinIndex}=g.attributes;
      for(let i=0;i<position.count;i++){
        const z=position.getZ(i),w=THREE.MathUtils.smoothstep(Math.abs(z),0,.46);
        const j=assets.boar.bones.length+(z<0?1:0);
        const u=skinIndex.getX(i)===0?skinWeight.getX(i)*w:0;
        const v=skinIndex.getY(i)===0?skinWeight.getY(i)*w:0;
        skinWeight.setXYZ(i,skinWeight.getX(i)-u,skinWeight.getY(i)-v,u+v);
        skinIndex.setZ(i,j);
      }
    }
    if(raw.closedEye){
      const delta=new Float32Array(raw.position.length);
      for(const [i,x,y,z] of raw.closedEye){delta[i*3]=x;delta[i*3+1]=y;delta[i*3+2]=z;}
      const attr=new THREE.BufferAttribute(delta,3);attr.name='EyesClosed';
      g.morphAttributes.position=[attr];g.morphTargetsRelative=true;
    }
    g.setIndex(raw.index);g.computeVertexNormals();g.computeBoundingSphere();
    g.boundingSphere.radius+=.35;
    g.userData.forestSharedBoar=true;cache.set(id,g);
    return g;
  }
  function createHitMarks(THREE){
    return {
      hits:{value:Array.from({length:hitCapacity},()=>new THREE.Vector4(0,0,0,0))},
      flow:{value:Array.from({length:hitCapacity},()=>new THREE.Vector4(1,0,0,1))},
      down:{value:Array.from({length:hitCapacity},()=>new THREE.Vector3())},
      count:{value:0},
      cuts:{value:Array.from({length:cutCapacity},()=>new THREE.Vector4())},
      cutAxis:{value:Array.from({length:cutCapacity},()=>new THREE.Vector4())},
      cutPlane:{value:Array.from({length:cutCapacity},()=>new THREE.Vector4())},
      cutCount:{value:0}
    };
  }
  // Shared between all skins and detached pieces. Embedded for file:// play.
  const coat={value:null},tufts={value:null},coatReady={value:0};
  function loadCoat(THREE,renderer){
    if(coat.value||!assets.boar?.coat)return;
    const loader=new THREE.TextureLoader();
    let pending=2;
    for(const [uniform,url] of [[coat,assets.boar.coat],[tufts,assets.boar.tufts]]){
      const texture=loader.load(url,map=>{
        renderer?.initTexture(map);
        if(--pending===0)coatReady.value=1;
      },
        undefined,()=>console.warn('Forest Hunter: missing boar coat'));
      texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
      texture.anisotropy=4;uniform.value=texture;
    }
  }
  assets.prepareBoarCoat=loadCoat;
  assets.createBoarCoatMaterial=(THREE,detail,marks=createHitMarks(THREE))=>{
    const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.89,metalness:0});
    loadCoat(THREE);
    mat.userData.coat=coatReady;
    // Evaluate the fur in rest space, before skinning.
    mat.onBeforeCompile=shader=>{
      shader.uniforms.uBristles=coat;shader.uniforms.uTufts=tufts;shader.uniforms.uCoatReady=coatReady;
      shader.uniforms.uBoarDetail=detail;shader.uniforms.uBoarWet=assets.surfaceWetUniform;
      shader.uniforms.uBoarHits=marks.hits;
      shader.uniforms.uBoarHitFlow=marks.flow;
      shader.uniforms.uBoarHitDown=marks.down;
      shader.uniforms.uBoarHitCount=marks.count;
      shader.uniforms.uBoarCutCount=marks.cutCount;
      shader.uniforms.uBoarCuts=marks.cuts;
      shader.uniforms.uBoarCutAxis=marks.cutAxis;
      shader.uniforms.uBoarCutPlane=marks.cutPlane;
      shader.vertexShader=shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float furMask;\n#ifdef BOAR_PIECE\nattribute vec3 boarRest;\n#endif\nvarying vec3 vBoarLocal,vBindNormal; varying float vBoarFur;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef BOAR_PIECE\nvBoarLocal=boarRest;\n#else\nvBoarLocal=position;\n#endif\nvBindNormal=normal;vBoarFur=furMask;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vBoarLocal,vBindNormal;
varying float vBoarFur;
uniform float uBoarDetail,uBoarWet,uCoatReady;
uniform sampler2D uBristles,uTufts;
uniform vec4 uBoarHits[${hitCapacity}];
uniform vec4 uBoarHitFlow[${hitCapacity}];
uniform vec3 uBoarHitDown[${hitCapacity}];
uniform int uBoarHitCount;
uniform int uBoarCutCount;
uniform vec4 uBoarCuts[${cutCapacity}];
uniform vec4 uBoarCutAxis[${cutCapacity}];
uniform vec4 uBoarCutPlane[${cutCapacity}];
float boarHash(vec3 p){
  p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float boarNoise(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(boarHash(i),boarHash(i+vec3(1,0,0)),f.x),
                 mix(boarHash(i+vec3(0,1,0)),boarHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(boarHash(i+vec3(0,0,1)),boarHash(i+vec3(1,0,1)),f.x),
                 mix(boarHash(i+vec3(0,1,1)),boarHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
vec4 boarHitSurface(vec4 hit,vec4 flow,vec3 gravity,float pixelSize){
  vec3 localDelta=vBoarLocal-hit.xyz;
  float stainRadius=.056+6.*hit.w;
  vec3 delta=localDelta/stainRadius;
  float radius=length(delta);
  if(radius>1.82)return vec4(0.);
  float shape=boarNoise(vBoarLocal*51.)-.5;
  float fibers=boarNoise(vec3(vBoarLocal.x*136.,vBoarLocal.y*83.+vBoarLocal.z*33.,vBoarLocal.z*37.));
  float noise=shape*.72+(fibers-.5)*.51;
  float depthMask=1.-smoothstep(.25,.68,abs(dot(delta,flow.xyz)));
  float stain=(1.-smoothstep(.18,1.,radius+noise))*(.44+.56*fibers)*depthMask;
  float opening=hit.w*(1.+noise*.20);
  float distanceToCenter=length(localDelta);
  // Filter subpixel edges by covered area, without giving the hole a minimum size.
  float aa=max(pixelSize,.06*hit.w);
  float ratio=min(1.,hit.w/max(aa,.0001));
  float coverage=ratio*ratio;
  float hollow=(1.-smoothstep(opening-aa,opening+aa,distanceToCenter))*coverage;
  float rim=(1.-smoothstep(.14*hit.w,.44*hit.w+aa,abs(distanceToCenter-opening*1.18)))
    *(1.-hollow)*coverage;

  // Wet clumps grow downslope. Near a horizontal face they spread around the hit.
  vec3 slope=gravity-flow.xyz*dot(gravity,flow.xyz);
  float grade=length(slope);
  vec3 down=slope/max(grade,.001);
  float along=dot(delta,down);
  float side=dot(delta,cross(flow.xyz,down));
  float wetFront=.26+1.31*flow.w*(2.-flow.w)*grade;
  float bend=.18*sin(3.6*along+shape)+.17*noise;
  float width=mix(.38,.12,smoothstep(.24,1.57,along));
  float stream=(1.-smoothstep(width*.24,width,abs(side-bend)))
    *smoothstep(-.02,.16,along)*(1.-smoothstep(wetFront-.24,wetFront,along+noise*.26))
    *depthMask*smoothstep(.08,.38,grade)*(.31+.69*fibers);
  float wet=stream+(1.-smoothstep(.08,.58,radius+noise*.65))*flow.w*.48*depthMask;
  return vec4(stain,rim,hollow,wet);
}
// Rest-space contact frame: the fur, seam and wet trail bend with the same skin.
vec4 boarCutSurface(vec4 cut,vec4 axis,vec4 plane,float pixelSize){
  vec3 d=vBoarLocal-cut.xyz;
  float u=dot(d,axis.xyz)/cut.w;
  float depth=abs(dot(d,plane.xyz));
  if(abs(u)>1.3||depth>.12||dot(d,d)>.17)return vec4(0.);
  float v=dot(d,cross(plane.xyz,axis.xyz)),age=axis.w;
  float visible=(1.-smoothstep(.049,.12,depth))*smoothstep(-.06,.5,dot(vBindNormal,plane.xyz));
  float grain=boarNoise(vBoarLocal*107.);
  float across=abs(v-.005*sin(4.2*u)-.007*(grain-.5));
  float taper=1.-smoothstep(.18,1.,abs(u));
  float lip=plane.w*taper*(.80+.35*grain);
  float aa=max(.00065,pixelSize);
  float reach=mix(-.43,1.10,smoothstep(0.,.09,age));
  float edge=(1.-smoothstep(reach-.09,reach,u))*visible;
  float seam=edge*(1.-smoothstep(.82,1.,abs(u)));
  float center=(1.-smoothstep(lip*.4-aa,lip*.6+aa,across))*seam;
  float ridge=(1.-smoothstep(lip*.84-aa,lip*1.25+aa,across))*seam;
  float stain=(1.-smoothstep(.008,.04+.025*age,across+.025*abs(u)+.034*(grain-.48)))
    *(1.-smoothstep(.8,1.24,abs(u)))*(.4+.6*grain)*edge;
  vec3 slope=vec3(0.,-1.,0.)+plane.xyz*plane.y;
  float along=dot(d,slope),grade=length(slope);
  vec3 lateral=cross(plane.xyz,slope)/max(.001,grade);
  float flow=dot(d,lateral)+.006*sin(45.*along)+.009*(grain-.5);
  float front=.012+(.17+.14*plane.w/.022)*age*(2.-age)*grade;
  float strand=min(abs(flow),abs(flow-.066*dot(axis.xyz,lateral))+.004);
  float trail=(1.-smoothstep(.001,.012+aa,strand))*smoothstep(.0,.027,along)
    *(1.-smoothstep(front-.028,front,along))*visible*smoothstep(.18,.56,grade)*(.42+.58*grain);
  return vec4(stain,ridge,center,trail);
}
vec3 boarWoundNormal(vec3 base,float height,float facing){
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
  vec3 acrossX=cross(dy,base),acrossY=cross(base,dx);
  float area=dot(dx,acrossX)*facing;
  vec3 gradient=dFdx(height)*acrossX+dFdy(height)*acrossY;
  return normalize(max(abs(area),1e-10)*base-sign(area)*gradient);
}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
float coatRelief=0.;
if(uBoarDetail>0.5 && uCoatReady>.5 && vBoarFur>.01){
  vec3 p=vBoarLocal;
  vec3 axis=abs(vBindNormal);
  float mask=smoothstep(.72,1.19,p.z);
  float lower=1.-smoothstep(.30,.64,p.y);
  vec2 flank=vec2(-p.z+.12*p.x,p.y-.49*p.z+.11*p.x);
  float curl=(boarNoise(p*6.)-.5)*.045+(boarNoise(p*18.)-.5)*.012;
  flank.y+=curl;
  vec2 top=vec2(-p.z,p.x+.06*p.y+curl);
  vec2 front=vec2(-p.y+.25*p.z,p.x+curl);
  vec2 leg=vec2(-p.y+.18*p.z,p.z+.59*p.x+curl);
  vec3 fine=texture2D(uBristles,flank*1.45).rgb;
  vec3 sides=texture2D(uBristles,vec2(flank.x,flank.y+.2*p.z)*2.28).rgb;
  vec3 back=texture2D(uBristles,top*1.63).rgb;
  vec3 face=texture2D(uBristles,front*2.88).rgb;
  vec3 boots=texture2D(uBristles,leg*2.48).rgb;
  vec3 strands=mix(fine,sides,.28);
  strands=mix(strands,back,smoothstep(.45,.90,axis.y));
  strands=mix(strands,face,max(smoothstep(.28,.91,axis.z),mask*.57));
  strands=mix(strands,boots,lower);
  // Wide locks follow the arc of the rib cage, the crest and the jaw.
  float snout=smoothstep(.80,1.31,p.z);
  float twist=.22*sin(4.3*p.z+1.6*p.y)+.11*sin(p.y*8.)+.7*snout;
  vec2 flankFlow=vec2(p.z-.23*abs(p.x)+curl,p.y+.1*p.z+twist*.39+curl*1.6);
  vec2 ridgeFlow=vec2(p.z-.4*p.x,p.x-.31*p.z+.32*p.y+curl);
  vec2 limbFlow=vec2(p.y+.35*p.z,p.z-.6*p.y+.71*p.x+curl);
  flankFlow*=vec2(1.05,1.15);
  vec3 layer=texture2D(uTufts,flankFlow*1.57+vec2(.077,.25)).rgb;
  vec3 upper=texture2D(uTufts,ridgeFlow*1.29).rgb;
  vec3 limbs=texture2D(uTufts,limbFlow*2.35).rgb;
  layer=mix(layer,upper,smoothstep(.46,.93,axis.y)*.86);
  layer=mix(layer,limbs,lower*.88);
  layer=mix(layer,face,smoothstep(.72,1.08,p.z)*(1.-smoothstep(.055,.218,abs(p.x)))*.85);
  float strandsGray=dot(strands,vec3(.39,.46,.15));
  float locks=dot(layer,vec3(.43,.45,.12));
  float value=mix(locks,strandsGray,.13+.27*snout+.17*lower);
  float rough=boarNoise(p*10.0);
  float density=clamp(.30+value*value*6.3+value*.65,.31,2.40);
  // Occlusion at the sockets, ear roots, forelock, shoulder and haunch.
  vec2 yz=p.yz;
  float socket=length((yz-vec2(.887,1.078))*vec2(12.,8.));
  float brow=1.-smoothstep(.19,1.32,socket);
  float ear=1.-smoothstep(.04,.22,length(yz-vec2(1.018,.883)));
  float maskSide=smoothstep(.095,.20,abs(p.x));
  float shoulder=abs(p.z-.636+.24*(p.y-.62)+curl);
  float haunch=abs(p.z+.23-.52*(p.y-.63)+curl);
  float muscle=(1.-smoothstep(.016,.142,min(shoulder,haunch)))*smoothstep(.28,.65,p.y)*(1.-smoothstep(.68,1.05,p.y));
  float ao=1.-maskSide*(.59*brow+.47*ear+.41*muscle);
  vec3 warmTip=vec3(.061,.047,.031)*smoothstep(.39,.68,value);
  float ridge=smoothstep(.96,1.31,p.y)*(1.-smoothstep(.61,.86,p.z));
  float glint=smoothstep(.74,1.32,p.y)*smoothstep(.42,.93,p.z);
  vec3 coatTint=diffuseColor.rgb*density*(.73+.54*rough)+warmTip;
  coatTint+=vec3(.023,.018,.012)*ridge+vec3(.015,.013,.008)*glint;
  coatTint*=1.-.32*ridge*smoothstep(.072,.245,diffuseColor.r);
  coatTint+=vec3(.014,.011,.008)*lower*strandsGray*3.;
  diffuseColor.rgb=mix(diffuseColor.rgb,coatTint*ao,vBoarFur);
  coatRelief=(value-.26)*.0027*vBoarFur;
}else if(uCoatReady>.5 && vBoarFur>.01){
  vec3 layer=texture2D(uTufts,vec2(vBoarLocal.z+.19*vBoarLocal.x,vBoarLocal.y+.28*vBoarLocal.x)*1.62).rgb;
  float brightness=dot(layer,vec3(.45,.44,.11));
  diffuseColor.rgb*=clamp(.41+5.9*brightness*brightness,.4,1.9);
}else if(uBoarDetail>.5 && vBoarLocal.z>1.445){
  float pores=boarNoise(vBoarLocal*277.);
  float ridge=sin(425.*vBoarLocal.z+pores+.44*sin(91.*vBoarLocal.x));
  diffuseColor.rgb*=.72+.48*pores+.09*ridge;
  coatRelief=.00029*pores+.00016*ridge;
}
diffuseColor.rgb*=1.-uBoarWet*(.08+.10*vBoarFur);
bool boarHasWound=uBoarHitCount>0||uBoarCutCount>0;
vec4 wound=vec4(0.),slash=vec4(0.);
if(boarHasWound){
  float pixelSize=.5*max(length(dFdx(vBoarLocal)),length(dFdy(vBoarLocal)));
  for(int i=0;i<${hitCapacity};i++){
    if(i>=uBoarHitCount)break;
    wound=max(wound,boarHitSurface(uBoarHits[i],uBoarHitFlow[i],uBoarHitDown[i],pixelSize));
  }
  for(int i=0;i<${cutCapacity};i++){
    if(i>=uBoarCutCount)break;
    slash=max(slash,boarCutSurface(uBoarCuts[i],uBoarCutAxis[i],uBoarCutPlane[i],pixelSize));
  }
}
vec3 wetFur=diffuseColor.rgb*vec3(.55,.22,.24)+vec3(.024,.0016,.0026);
diffuseColor.rgb=mix(diffuseColor.rgb,wetFur,clamp(.89*wound.x+.39*wound.w,0.,.89));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.058,.008,.010),.51*wound.y);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.0025,.0006,.0009),.98*wound.z);
vec3 stainedFur=diffuseColor.rgb*vec3(.43,.079,.062)+vec3(.069,.0008,.0015);
diffuseColor.rgb=mix(diffuseColor.rgb,stainedFur,clamp(slash.x*1.27+slash.w,0.,.98));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.211,.004,.008),.91*slash.y);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.026,.0007,.0011),.98*slash.z);
`)
        .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
roughnessFactor=mix(mix(.66,.93,vBoarFur)-uBoarWet*.17,.57,max(wound.w,max(wound.x,wound.y*.8)));
if(vBoarFur<.01&&vBoarLocal.z>1.445)roughnessFactor=.375;
roughnessFactor=mix(roughnessFactor,.85,wound.z);
roughnessFactor=mix(roughnessFactor,.31,max(slash.y,max(slash.x*.74,slash.w)));`)
        .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
if(uBoarDetail>.5)normal=boarWoundNormal(normal,coatRelief,faceDirection);
if(boarHasWound){
  normal=boarWoundNormal(normal,.0008*wound.y-.0022*wound.z+.0017*slash.y-.0048*slash.z,faceDirection);
}`);
    };
    return mat;
  };
  assets.attachBoarVisual=(THREE,root,head,legs,key)=>{
    if(!assets.boar?.variants?.[key])return null;
    // The old animated raycast geometry stays intact; it is not rendered.
    root.traverse(o=>{if(o.isMesh)o.visible=false;});
    const detail={value:1};
    const marks=createHitMarks(THREE);
    let nextHit=0,nextCut=0;
    const mat=assets.createBoarCoatMaterial(THREE,detail,marks);
    function markBulletHit(local,radius,normal,down,separate=false){
      let slot=separate?-1:marks.hits.value.findIndex((mark,i)=>i<marks.count.value&&
        (mark.x-local.x)**2+(mark.y-local.y)**2+(mark.z-local.z)**2<.028**2&&
        normal.dot(marks.flow.value[i])>.6);
      if(slot<0){
        slot=nextHit;
        nextHit=(nextHit+1)%hitCapacity;
        marks.count.value=Math.min(hitCapacity,marks.count.value+1);
      }
      marks.hits.value[slot].set(local.x,local.y,local.z,radius);
      marks.flow.value[slot].set(normal.x,normal.y,normal.z,0);
      marks.down.value[slot].copy(down);
    }
    function markSwordCut(local,normal,axis,heavy){
      const slot=nextCut;
      nextCut=(nextCut+1)%cutCapacity;
      marks.cutCount.value=Math.min(cutCapacity,marks.cutCount.value+1);
      const scale=THREE.MathUtils.clamp(root.scale.x,.8,1.4);
      marks.cuts.value[slot].set(local.x,local.y,local.z,(heavy?.247:.197)/scale);
      marks.cutAxis.value[slot].set(axis.x,axis.y,axis.z,0);
      marks.cutPlane.value[slot].set(normal.x,normal.y,normal.z,(heavy?.021:.015)/scale);
    }
    function markedSide(){
      let vote=0;
      for(let i=0;i<marks.count.value;i++){
        const x=marks.flow.value[i].x;
        if(Math.abs(x)>.42)vote+=x;
      }
      for(let i=0;i<marks.cutCount.value;i++){
        const x=marks.cutPlane.value[i].x;
        if(Math.abs(x)>.42)vote+=x;
      }
      return Math.abs(vote)>.25?Math.sign(vote):0;
    }
    function updateHitMarks(dt){
      for(let i=0;i<marks.cutCount.value;i++){
        const axis=marks.cutAxis.value[i];
        if(axis.w<1)axis.w=Math.min(1,axis.w+dt/.95);
      }
      for(let i=0;i<marks.count.value;i++){
        const flow=marks.flow.value[i];
        if(flow.w<1)flow.w=Math.min(1,flow.w+dt/.62);
      }
    }
    if('skinning' in mat)mat.skinning=true;
    mat.morphTargets=true;
    // This owner controls LOD selection, not the mutable native attribute bytes.
    let selectedGeometry=geometry(THREE,key,'near');
    const mesh=new THREE.SkinnedMesh(selectedGeometry,mat);
    Object.defineProperty(mesh,'geometry',{
      enumerable:true,configurable:false,get:()=>selectedGeometry
    });
    mesh.userData.visualOnly=true;mesh.castShadow=true;
    const defs=assets.boar.bones,bones=[];
    for(const [name,parent,xyz] of defs){
      const b=new THREE.Bone();b.name=name+'_'+bones.length;
      b.position.fromArray(xyz);
      if(parent<0)mesh.add(b);else{
        b.position.sub(new THREE.Vector3().fromArray(defs[parent][2]));
        bones[parent].add(b);
      }
      bones.push(b);
    }
    root.add(mesh);mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones),new THREE.Matrix4());
    const pose={phase:0,time:0,gait:0,stride:0,gallop:0,attack:0,recoil:0,hit:false,death:0,lod:'near',
      heading:root.rotation.y,turn:0,frequency:0,stance:.62,stepLength:0};
    const lerp=(a,b,t)=>a+(b-a)*t,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
    const tau=Math.PI*2,walkOffsets=[0,.5,.75,.25];
    // The local hoof contact point matches the baked mesh. Solve a two-link
    // sagittal chain in the body's frame with local terrain correction near the camera.
    const chains=Array.from({length:4},(_,i)=>{
      const up=2+i*2,lo=up+1,hip=defs[up][2],knee=defs[lo][2];
      const footZ=hip[2]+.079,footY=.035;
      const a1=Math.atan2(knee[2]-hip[2],hip[1]-knee[1]);
      const a2=Math.atan2(footZ-knee[2],knee[1]-footY);
      return {up,lo,hip,footZ,footY,a1,a2,
        l1:Math.hypot(knee[2]-hip[2],hip[1]-knee[1]),
        l2:Math.hypot(footZ-knee[2],knee[1]-footY)};
    });
    const target=new THREE.Vector3(),invBody=new THREE.Quaternion();
    const bound=new THREE.Vector3(),gallopOffset=[.14,0,.61,.48];
    let terrain=null,closeEnough=false,sideKick=0,limp=-1,flinchTime=0,blinkFrom=0;
    function setTerrain(fn){terrain=fn;}
    function flinch(point,force=1){
      if(flinchTime>.17)return;
      sideKick=(point.x>=0?1:-1)*Math.min(force,1.3);
      limp=point.y<.53?(point.z>0?0:2)+(point.x<0?1:0):-1;
      flinchTime=.32;
    }
    // Sample the procedural gait before skinning. The mesh LOD never decides contact.
    const feet=chains.map(({hip,footZ},index)=>({index,x:hip[0],z:footZ,lift:0}));
    function solveLeg(chain,step,lift,death,i,deathSide,held){
      const {hip,footZ,footY,a1,a2,l1,l2,up,lo}=chain;
      target.set(hip[0]+(held?.reach||0),footY+lift,footZ+step);
      if(terrain&&closeEnough&&death===0&&!held){
        bound.copy(target).multiplyScalar(root.scale.x).applyQuaternion(root.quaternion).add(root.position);
        const delta=(terrain(bound.x,bound.z)-bound.y)/root.scale.x+footY+lift;
        target.y+=clamp(delta,-.052,.052);
      }
      target.sub(bones[0].position).applyQuaternion(invBody);
      const height=hip[1]-target.y,lean=held?Math.atan2(target.x-hip[0],height):0;
      const y=held?Math.hypot(height,target.x-hip[0]):height;
      // Slide the shoulder blade over the ribs during extension. Truncating
      // the stride at the knee would instead pull a planted hoof forward.
      const z=target.z-hip[2],span=Math.hypot(y,z),maxReach=l1+l2-.001;
      const extension=held||!span?0:Math.min(.115,Math.max(0,span-maxReach))*(1-death)/span;
      bones[up].position.set(hip[0],hip[1]-y*extension,hip[2]+z*extension);
      const reach=clamp(span,Math.abs(l1-l2)+.001,maxReach);
      const heading=Math.atan2(z,y);
      const bend=i<2?-1:1;
      const kneeAngle=bend*Math.acos(clamp((reach*reach-l1*l1-l2*l2)/(2*l1*l2),-1,1));
      const hipAngle=heading-bend*Math.acos(clamp((l1*l1+reach*reach-l2*l2)/(2*l1*reach),-1,1));
      // Keep the full leg silhouette outside the belly. A near-vertical
      // gravity pose (-1.08 rad) folded the raised legs into the torso.
      // Modest flank-specific roll drops the upper hooves while retaining
      // outward reach; stagger the two pairs longitudinally so all four read.
      const raised=deathSide!==0&&hip[0]*deathSide>0;
      const fore=i<2;
      bones[up].rotation.x=lerp(a1-hipAngle,raised?(fore?.12:-.12):(fore?-.32:.32),death);
      bones[lo].rotation.x=lerp(a2-a1-kneeAngle,raised?(fore?-.22:.20):(fore?.18:-.16),death);
      bones[up].rotation.z=death*deathSide*(raised?-.30:.09);
      bones[lo].rotation.z=death*deathSide*(raised?-.12:.06);
      if(held){
        const upward=bones[up].rotation;
        upward.set(upward.x,0,lean,'ZXY');
      }else if(bones[up].rotation.order!=='XYZ')bones[up].rotation.order='XYZ';
      const foot=feet[i];
      foot.z=footZ+step;foot.lift=lift;
    }
    // Opaque epoch covers only writes through this visual owner. It does not
    // certify native matrices, raw typed arrays, renderer uploads or world state.
    let revision=0,writing=false,healthy=true,epoch=null;
    function beginWrite(){
      if(writing)throw new Error('Reentrant boar visual write');
      writing=true;epoch=null;revision++;
    }
    function endWrite(ok){if(!ok)healthy=false;writing=false;}
    function captureOwnerEpoch(){
      if(writing||!healthy)return null;
      if(!epoch)epoch=Object.freeze({revision,lod:pose.lod});
      return epoch;
    }
    function isOwnerEpochCurrent(token){
      return healthy&&!writing&&token!==null&&token===epoch;
    }
    // A piled body can bend at the waist. Living and single fallen boars keep
    // the original skeleton. The two hinges share the body's bind origin.
    let joints=null,visibleBones=Object.freeze(bones.slice());
    function enableRestJoints(){
      if(joints)return joints;
      beginWrite();let ok=false;
      try{
        const old=mesh.skeleton,front=new THREE.Bone(),rear=new THREE.Bone();
        front.name='chest';rear.name='pelvis';bones[0].add(front,rear);
        front.add(bones[1],bones[2],bones[4]);
        rear.add(bones[6],bones[8],bones[10]);
        visibleBones=Object.freeze([...bones,front,rear]);
        const rootBind=old.boneInverses[0];
        mesh.bind(new THREE.Skeleton(visibleBones,[...old.boneInverses,rootBind.clone(),rootBind.clone()]),mesh.bindMatrix);
        if(old.dispose)old.dispose();else old.boneTexture?.dispose();
        selectedGeometry=geometry(THREE,key,pose.lod,true);
        joints={front,rear};ok=true;return joints;
      }finally{endWrite(ok);}
    }
    function selectLod(distance,quality,adaptive){
      const threshold=globalThis.ForestHunter.game.graphicsProfile(quality,adaptive).boar*(1-.18*adaptive)*(key==='boss'?1.45:1);
      const next=pose.lod==='near'?(distance>threshold+4?'far':'near'):(distance<threshold-4?'near':'far');
      if(next!==pose.lod){selectedGeometry=geometry(THREE,key,next,!!joints);pose.lod=next;}
      detail.value=next==='near'&&quality!=='low'&&adaptive<2?1:0;
      return pose.lod;
    }
    function setLod(distance,quality,adaptive){
      beginWrite();let ok=false;
      try{const lod=selectLod(distance,quality,adaptive);ok=true;return lod;}
      finally{endWrite(ok);}
    }
    function update(dt,speed,action,attack,hit,dying,distance,quality,adaptive,reduced=false,deathSide=0,hold=null){
      beginWrite();let ok=false;
      try{updateOwned(dt,speed,action,attack,hit,dying,distance,quality,adaptive,reduced,deathSide,hold);ok=true;}
      finally{endWrite(ok);}
    }
    let pulseTime=0,pulseStrength=0;
    function krotReaction(strength){pulseTime=.48;pulseStrength=strength;}
    function updateOwned(dt,speed,action,attack,hit,dying,distance,quality,adaptive,reduced,deathSide,hold){
      selectLod(distance,quality,adaptive);
      if(!Number.isFinite(dt)||dt<=0)return;
      pose.time+=dt;
      updateHitMarks(dt);
      const smooth=1-Math.exp(-dt*12);
      if(attack)pose.attack=.26;
      if(hit&&!pose.hit)pose.recoil=.18;
      pose.hit=hit;
      pose.attack=Math.max(0,pose.attack-dt);
      pose.recoil=Math.max(0,pose.recoil-dt);
      const blinkPhase=(pose.time+.38*root.id)%4.73;
      if(dying&&pose.death===0)blinkFrom=mesh.morphTargetInfluences?.[0]||0;
      pose.death=dying?Math.min(1,pose.death+dt*2.7):0;
      const blink=reduced?0:Math.max(0,1-Math.abs(blinkPhase-2.67)/.103);
      if(mesh.morphTargetInfluences)mesh.morphTargetInfluences[0]=dying?
        lerp(blinkFrom,1,pose.death*pose.death*(3-2*pose.death)):blink;
      closeEnough=distance<24;
      const localSpeed=Math.max(0,speed)/Math.max(.5,root.scale.y);
      const walking=localSpeed>.025&&!dying;
      pose.gait=lerp(pose.gait,walking?Math.min(1,.53+localSpeed*.45):0,smooth);
      pose.stride=lerp(pose.stride,dying?0:clamp((localSpeed-1.42)/2.75,0,1),smooth);
      pose.gallop=lerp(pose.gallop,action==='chargeMove'?clamp((localSpeed-5)/2,0,1):0,1-Math.exp(-dt*22));
      // Ground speed = stride length * cycles per second / stance fraction.
      // Shorten the planted part at speed, keeping the leg within reach.
      const gallop=pose.gallop;
      const cadence=lerp(Math.min(5.3,.96+localSpeed*.645),Math.min(6.3,2.38+localSpeed*.159),gallop);
      const maxStep=.47+.015*pose.stride+.028*gallop;
      pose.frequency=walking?cadence:0;
      pose.stance=walking?Math.min(lerp(.64,.455,pose.stride),maxStep*cadence/localSpeed):.64;
      pose.stepLength=walking?localSpeed*pose.stance/cadence:0;
      pose.phase=(pose.phase+dt*pose.frequency*tau)%tau;
      const delta=root.rotation.y-pose.heading;
      pose.heading=root.rotation.y;
      pose.turn=lerp(pose.turn,clamp(Math.atan2(Math.sin(delta),Math.cos(delta))/Math.max(dt,.008)*.13,-1,1),smooth);
      const t=pose.time,p=pose.phase,g=pose.gait,run=pose.stride,d=pose.death,secondary=reduced?.25:1;
      const brake=action==='brake';
      const windup=action==='windup'||action==='swat';
      const rush=action==='chargeWindup'||action==='chargeMove';
      const forage=action==='forage'||action==='patrol';
      const anticipation=windup||action==='chargeWindup';
      const lunge=pose.attack>0?Math.cos((1-pose.attack/.26)*Math.PI*.5):0;
      const recoil=Math.sin(pose.recoil/.18*Math.PI);
      flinchTime=Math.max(0,flinchTime-dt);
      const shock=sideKick*Math.sin(Math.PI*(1-flinchTime/.32))*secondary*(1-d);
      const breath=Math.sin(t*(key==='rabid'?4.7:2.6)+root.id)*secondary*(1-d);
      const rooting=forage?(.5-.5*Math.cos(t*2.15))**2*(action==='patrol'?.46:1):0;
      const body=bones[0];
      const air=Math.cos(p+.12)*gallop;
      const shake=action==='forage'&&assets.surfaceWetUniform.value>.35?
        Math.sin(t*35)*Math.max(0,Math.sin(t*1.41+root.id))**24*secondary:0;
      body.scale.set(1+.012*breath,1+.006*breath,1);
      body.position.y=(.005*breath-g*(.042+.020*run)+.018*g*Math.cos(p*2)*(1-gallop)
        +.038*air-(anticipation?.046:0)-.034*Math.abs(shock)-.051*Math.sin(d*Math.PI))*(1-d);
      body.rotation.set((.035*g*Math.sin(p*2)*(1-gallop)+.051*gallop*Math.sin(p)+(brake?.064:0)+.036*lunge-.033*recoil+.051*rooting)*(1-d),
        -.044*pose.turn*g*(1-d)+.048*shock,(.027*g*Math.sin(p)-.069*pose.turn*g+.049*shake)*(1-d)+.079*shock);
      const elapsed=hold?hold.time/(hold.boss?1.32:1):0;
      const jolt=hold&&!reduced?Math.sin(Math.PI*Math.min(1,elapsed/.38)):0;
      const tug=hold&&!reduced?Math.max(0,Math.sin(elapsed*2.35-1))**8:0;
      if(hold){
        body.position.y-=.036*jolt+.018*tug;
        body.rotation.x+=.105*jolt-.045*tug;
        body.rotation.z+=hold.side*(.044*jolt+.017*tug);
      }
      invBody.copy(body.quaternion).invert();
      const lowerHead=brake?-.12:hold ? .23-.5*jolt+.13*tug : rush ? .205 : windup ? .245 : action==='chase'?.095:action==='alert'?-.095:0;
      const sweep=key==='boss'?.27*lunge-(windup?.17:0):.034*lunge;
      const headPitch=lowerHead+.54*rooting+(action==='patrol'?.052:0)+(key==='boss'?.084-.045*lunge-.025*recoil:-.18*lunge-.11*recoil)+.027*breath-.043*g*Math.sin(p*2)+gallop*.067*Math.cos(p);
      bones[1].rotation.x=lerp(bones[1].rotation.x,headPitch*(1-d)+d*.18,smooth);
      bones[1].rotation.y=lerp(bones[1].rotation.y,((hold?hold.side*(.19+.13*Math.sin(elapsed*1.72)*secondary):
        g<.1?.055*Math.sin(t*.8)*secondary:0)+.10*pose.turn+.15*shock+.13*rooting*Math.sin(t*4)+sweep+.22*shake)*(1-d),smooth);
      // Keep the large boar's sweeping muzzle clear of the camera.
      bones[1].scale.z=key==='boss'?.922:1;
      bones[1].position.z=defs[1][2][2]+((key==='boss'?.044:.117)*lunge-.042*recoil-(anticipation?.042:0))*(1-d);
      // During stance the contact moves backwards at approximately ground speed;
      // swing uses a smooth cubic advance and a zero-height touchdown/liftoff.
      for(let i=0;i<4;i++){
        const diagonal=(i===1||i===2)?.5:0;
        const walkOffset=walkOffsets[i];
        const offset=lerp(lerp(walkOffset,diagonal,run),gallopOffset[i],gallop);
        const cycle=(p/tau+offset)%1;
        const half=pose.stepLength*.5*(1+pose.turn*(i%2?-.065:.065));
        let step,lift=0;
        if(cycle<pose.stance){step=half*(1-2*cycle/pose.stance);}
        else{
          const u=(cycle-pose.stance)/(1-pose.stance);
          step=half*(2*u*u*(3-2*u)-1);
          const arc=Math.sin(u*Math.PI);
          step+=gallop*.138*arc*Math.sin((u-.5)*Math.PI);
          lift=arc*arc*(.059+.052*run+.048*gallop)*g;
        }
        step+=g*(i<2?.055:-.208);
        if(i===limp)lift+=Math.abs(shock)*.065;
        const fixed=hold?.index===i;
        if(hold){step=fixed?hold.step:0;lift=fixed?hold.lift:0;}
        solveLeg(chains[i],step,lift,d,i,deathSide,fixed?hold:null);
      }
      if(pulseTime>0){
        pulseTime=dying||hold||reduced?0:Math.max(0,pulseTime-dt);
        const t=1-pulseTime/.48;
        const air=Math.max(0,4*t/.78*(1-t/.78)),landing=t>.78?Math.sin((t-.78)/.22*Math.PI):0;
        body.position.y+=pulseStrength*(.34*air-.044*landing);
        body.rotation.x+=pulseStrength*(.23*air*(t-.46)-.085*landing);
        body.rotation.z+=pulseStrength*.083*air;
        for(const foot of feet)foot.lift+=pulseStrength*.34*air;
      }
      if(bones[10]){
        bones[10].rotation.set((.07*Math.sin(p+t)*g+.035*Math.sin(t*2))*secondary*(1-d),(.15*Math.sin(t*2.2+p*.25)+.12*pose.turn)*secondary*(1-d),.05*Math.sin(t*2.6)*secondary*(1-d));
        for(let i=11;i<13;i++){
          const side=i===11?-1:1;
          const twitch=Math.max(0,Math.sin(t*2.8+side))**23;
          bones[i].rotation.set((.055*Math.sin(t*3.1+side)+.07*g*Math.sin(p+side)+.16*recoil
            -(rush||windup?.32:0)+.18*twitch)*secondary*(1-d)+d*.12,
            side*(.055*Math.sin(t*1.7+side)+.045*pose.turn)*secondary*(1-d),
            side*(.05*g*Math.cos(p)+.10*lunge+.22*shake)*secondary*(1-d));
        }
      }
    }
    // Preserve enumerable diagnostic reads without publishing writable pose fields.
    const poseView={};
    for(const name of Object.keys(pose))Object.defineProperty(poseView,name,{
      enumerable:true,get:()=>pose[name]
    });
    return Object.freeze({body:mesh,mesh,feet,material:mat,get bones(){return visibleBones;},enableRestJoints,markBulletHit,markSwordCut,markedSide,updateHitMarks,
      krotReaction,flinch,setTerrain,pose:Object.freeze(poseView),setLod,update,captureOwnerEpoch,isOwnerEpochCurrent});
  };
  const attach=assets.attachBoarVisual;
  assets.attachBoarVisual=(...args)=>assets.withVisualRandom(()=>attach(...args));
})();
