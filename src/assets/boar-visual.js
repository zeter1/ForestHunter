(()=> {
  'use strict';
  const assets=globalThis.ForestHunter.assets;
  const cache=new Map();
  function geometry(THREE,key,lod){
    const id=key+'/'+lod;
    if(cache.has(id))return cache.get(id);
    const raw=assets.boar.variants[key][lod],g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(raw.position,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(raw.color,3));
    g.setAttribute('furMask',new THREE.Float32BufferAttribute(raw.fur,1));
    g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(raw.skinIndex,4));
    g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(raw.skinWeight,4));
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
  assets.createBoarCoatMaterial=(THREE,detail)=>{
    const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.89,metalness:0});
    // Object-space fibers: stable under animation and no texture/network dependency.
    mat.onBeforeCompile=shader=>{
      shader.uniforms.uBoarDetail=detail;shader.uniforms.uBoarWet=assets.surfaceWetUniform;
      shader.vertexShader=shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float furMask; varying vec3 vBoarLocal; varying float vBoarFur;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBoarLocal=position;vBoarFur=furMask;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vBoarLocal;
varying float vBoarFur;
uniform float uBoarDetail,uBoarWet;
float boarHash(vec3 p){
  p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float boarNoise(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(boarHash(i),boarHash(i+vec3(1,0,0)),f.x),
                 mix(boarHash(i+vec3(0,1,0)),boarHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(boarHash(i+vec3(0,0,1)),boarHash(i+vec3(1,0,1)),f.x),
                 mix(boarHash(i+vec3(0,1,1)),boarHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
if(uBoarDetail>0.5){
vec3 fiberCoord=vec3(vBoarLocal.x*150.,(vBoarLocal.y+vBoarLocal.z*.21)*145.,vBoarLocal.z*26.);
float detail=boarNoise(fiberCoord);
float broad=boarNoise(vBoarLocal*11.);
float fade=1.-smoothstep(.5,2.4,length(fwidth(fiberCoord)));
diffuseColor.rgb*=mix(1.,(.73+.49*broad)*mix(1.,.70+.60*detail,fade),vBoarFur);
}
diffuseColor.rgb*=1.-uBoarWet*(.08+.10*vBoarFur);
`)
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.66,.93,vBoarFur)-uBoarWet*.17;');
    };
    return mat;
  };
  assets.attachBoarVisual=(THREE,root,head,legs,key)=>{
    if(!assets.boar?.variants?.[key])return null;
    // The old animated raycast geometry stays intact; it is not rendered.
    root.traverse(o=>{if(o.isMesh)o.visible=false;});
    const detail={value:1};
    const mat=assets.createBoarCoatMaterial(THREE,detail);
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
    const pose={phase:0,time:0,gait:0,stride:0,attack:0,recoil:0,hit:false,death:0,lod:'near',
      heading:root.rotation.y,turn:0,frequency:0,stance:.62,stepLength:0};
    const lerp=(a,b,t)=>a+(b-a)*t,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
    const tau=Math.PI*2,walkOffsets=[0,.5,.75,.25];
    // The local hoof contact point matches the baked mesh. Solve a two-link
    // sagittal chain in the body's frame; no physics/terrain queries or allocations.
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
    function solveLeg(chain,step,lift,death,i,deathSide){
      const {hip,footZ,footY,a1,a2,l1,l2,up,lo}=chain;
      target.set(hip[0],footY+lift,footZ+step).sub(bones[0].position).applyQuaternion(invBody);
      const y=hip[1]-target.y;
      let z=target.z-hip[2];
      const maxReach=l1+l2-.001;
      // An unreachable planted hoof used to be pulled upward along the IK ray.
      // Keep the intended support height and shorten only the sagittal stride
      // when the chain can reach that height. Swing and death retain their pose.
      if(lift===0&&death===0&&Math.abs(y)<maxReach&&y*y+z*z>maxReach*maxReach){
        z=Math.sign(z)*Math.sqrt(Math.max(0,maxReach*maxReach-y*y));
      }
      const reach=clamp(Math.hypot(y,z),Math.abs(l1-l2)+.001,maxReach);
      const heading=Math.atan2(z,y);
      const kneeAngle=Math.acos(clamp((reach*reach-l1*l1-l2*l2)/(2*l1*l2),-1,1));
      const hipAngle=heading-Math.acos(clamp((l1*l1+reach*reach-l2*l2)/(2*l1*reach),-1,1));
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
    function selectLod(distance,quality,adaptive){
      const threshold=globalThis.ForestHunter.game.graphicsProfile(quality,adaptive).boar*(1-.18*adaptive)*(key==='boss'?1.45:1);
      const next=pose.lod==='near'?(distance>threshold+4?'far':'near'):(distance<threshold-4?'near':'far');
      if(next!==pose.lod){selectedGeometry=geometry(THREE,key,next);pose.lod=next;}
      detail.value=next==='near'&&quality!=='low'&&adaptive<2?1:0;
      return pose.lod;
    }
    function setLod(distance,quality,adaptive){
      beginWrite();let ok=false;
      try{const lod=selectLod(distance,quality,adaptive);ok=true;return lod;}
      finally{endWrite(ok);}
    }
    function update(dt,speed,action,attack,hit,dying,distance,quality,adaptive,reduced=false,deathSide=0){
      beginWrite();let ok=false;
      try{updateOwned(dt,speed,action,attack,hit,dying,distance,quality,adaptive,reduced,deathSide);ok=true;}
      finally{endWrite(ok);}
    }
    function updateOwned(dt,speed,action,attack,hit,dying,distance,quality,adaptive,reduced,deathSide){
      selectLod(distance,quality,adaptive);
      if(!Number.isFinite(dt)||dt<=0)return;
      pose.time+=dt;
      const smooth=1-Math.exp(-dt*12);
      if(attack)pose.attack=.26;
      if(hit&&!pose.hit)pose.recoil=.18;
      pose.hit=hit;
      pose.attack=Math.max(0,pose.attack-dt);
      pose.recoil=Math.max(0,pose.recoil-dt);
      pose.death=dying?Math.min(1,pose.death+dt*2.7):0;
      if(mesh.morphTargetInfluences)mesh.morphTargetInfluences[0]=pose.death*pose.death*(3-2*pose.death);
      const localSpeed=Math.max(0,speed)/Math.max(.5,root.scale.y);
      pose.gait=lerp(pose.gait,dying?0:Math.min(1,localSpeed/1.35),smooth);
      pose.stride=lerp(pose.stride,dying?0:Math.min(1,localSpeed/4.5),smooth);
      const targetFrequency=localSpeed>.025?Math.min(4.6,.85+localSpeed*1.12):0;
      pose.frequency=lerp(pose.frequency,targetFrequency,smooth);
      pose.stance=lerp(.66,.49,pose.stride);
      pose.stepLength=lerp(pose.stepLength,targetFrequency?Math.min(.46,localSpeed/targetFrequency*pose.stance):0,smooth);
      pose.phase=(pose.phase+dt*pose.frequency*tau)%tau;
      const delta=root.rotation.y-pose.heading;
      pose.heading=root.rotation.y;
      pose.turn=lerp(pose.turn,clamp(Math.atan2(Math.sin(delta),Math.cos(delta))/Math.max(dt,.008)*.13,-1,1),smooth);
      const t=pose.time,p=pose.phase,g=pose.gait,run=pose.stride,d=pose.death,secondary=reduced?.25:1;
      const lunge=Math.sin(pose.attack/.26*Math.PI);
      const recoil=Math.sin(pose.recoil/.18*Math.PI);
      const body=bones[0];
      // A small compression of the body leaves reach for planted hooves.
      body.position.y=(.005*Math.sin(t*2.2)*secondary-g*(.037+.018*run)+.010*g*Math.cos(p*2))*(1-d);
      body.rotation.set((.022*g*Math.sin(p*2)+.036*lunge-.026*recoil)*(1-d),
        -.035*pose.turn*g*(1-d),(.017*g*Math.sin(p)-.032*pose.turn*g)*(1-d));
      invBody.copy(body.quaternion).invert();
      const lowerHead=action==='chargeWindup'||action==='chargeMove'?.20:action==='chase'?.08:0;
      bones[1].rotation.x=lerp(bones[1].rotation.x,(lowerHead+.12*lunge-.10*recoil+.021*Math.sin(t*2.5)*secondary-.025*g*Math.sin(p*2))*(1-d)+d*.18,smooth);
      bones[1].rotation.y=lerp(bones[1].rotation.y,((g<.1?.055*Math.sin(t*.8)*secondary:0)+.10*pose.turn)*(1-d),smooth);
      bones[1].position.z=defs[1][2][2]+.12*lunge-.035*recoil;
      // During stance the contact moves backwards at approximately ground speed;
      // swing uses a smooth cubic advance and a zero-height touchdown/liftoff.
      for(let i=0;i<4;i++){
        const diagonal=(i===1||i===2)?.5:0;
        const walkOffset=walkOffsets[i];
        const cycle=(p/tau+lerp(walkOffset,diagonal,run))%1;
        const half=pose.stepLength*.5*g;
        let step,lift=0;
        if(cycle<pose.stance){step=half*(1-2*cycle/pose.stance);}
        else{
          const u=(cycle-pose.stance)/(1-pose.stance);
          step=half*(2*u*u*(3-2*u)-1);
          lift=Math.sin(u*Math.PI)**2*(.065+.075*run)*g;
        }
        solveLeg(chains[i],step,lift,d,i,deathSide);
      }
      if(bones[10]){
        bones[10].rotation.set((.07*Math.sin(p+t)*g+.035*Math.sin(t*2))*secondary*(1-d),(.15*Math.sin(t*2.2+p*.25)+.12*pose.turn)*secondary*(1-d),.05*Math.sin(t*2.6)*secondary*(1-d));
        for(let i=11;i<13;i++){
          const side=i===11?-1:1;
          bones[i].rotation.set((.055*Math.sin(t*3.1+side)+.07*g*Math.sin(p+side)+.16*recoil)*secondary*(1-d)+d*.12,
            side*(.055*Math.sin(t*1.7+side)+.045*pose.turn)*secondary*(1-d),
            side*(.05*g*Math.cos(p)+.10*lunge)*secondary*(1-d));
        }
      }
    }
    // Preserve enumerable diagnostic reads without publishing writable pose fields.
    const poseView={};
    for(const name of Object.keys(pose))Object.defineProperty(poseView,name,{
      enumerable:true,get:()=>pose[name]
    });
    return Object.freeze({body:mesh,mesh,material:mat,bones:Object.freeze(bones.slice()),
      pose:Object.freeze(poseView),setLod,update,captureOwnerEpoch,isOwnerEpochCurrent});
  };
  const attach=assets.attachBoarVisual;
  assets.attachBoarVisual=(...args)=>assets.withVisualRandom(()=>attach(...args));
})();
