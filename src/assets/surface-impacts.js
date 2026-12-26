/* Visual contact on the winning receiver, independent of damage and hit ordering. */
(() => {
  const assets=globalThis.ForestHunter.assets;
  // The atlas guide in the source pack follows these row-major slots.
  const surfaces={
    ground:{mark:0,size:[.30,.26],pieces:[12,13,14],dust:20,puff:.48,push:1.55,life:.42},
    mud:{mark:6,size:[.27,.23],pieces:[12,13],dust:21,puff:.30,push:1.15,life:.33},
    bark:{mark:1,size:[.22,.25],pieces:[15,16,17],dust:22,puff:.32,push:2.05,life:.34},
    wood:{mark:2,size:[.23,.20],pieces:[16,17],dust:23,puff:.35,push:2.25,life:.33},
    stone:{mark:3,size:[.23,.21],pieces:[18,19],dust:24,puff:.36,push:2.45,life:.30},
    metal:{mark:4,size:[.16,.16],pieces:[26,27],dust:25,puff:.19,push:3.60,life:.14},
    glass:{mark:5,size:[.33,.33],pieces:[29,30],push:2.30,life:.25},
    fabric:{mark:2,size:[.076,.105],pieces:[15,16],push:1.04,life:.48}
  };
  const names={rust:'metal',bark:'bark',wood:'wood',stone:'stone',metal:'metal',glass:'glass',fabric:'fabric'};
  const faceMaterial=hit=>Array.isArray(hit.object.material)?
    hit.object.material[hit.face.materialIndex]:hit.object.material;

  assets.createSurfaceImpacts=(T,scene,groundHeight,renderer)=>{
    const atlas=new T.Texture();
    atlas.encoding=T.sRGBEncoding;
    atlas.anisotropy=4;
    const reportAtlasError=()=>console.warn('Forest Hunter: surface impact atlas failed to load');
    const loadAtlas=url=>new T.ImageLoader().load(url,image=>{
      atlas.image=image;
      atlas.needsUpdate=true;
      // Upload once when decoded, outside the first impact frame.
      renderer?.initTexture(atlas);
    },undefined,reportAtlasError);
    // WebGL cannot upload an image from an opaque file:// origin. A local
    // classic script provides the same PNG bytes as an origin-clean data URL.
    if(location.protocol==='file:'){
      const script=document.createElement('script');
      script.src='src/assets/surface-impact-atlas-local.js';
      script.addEventListener('load',()=>{
        const source=assets.surfaceImpactLocalAtlas;
        if(source)loadAtlas(source);
        else reportAtlasError();
      },{once:true});
      script.addEventListener('error',reportAtlasError,{once:true});
      document.head.appendChild(script);
    }else loadAtlas('src/assets/surface-impact-atlas.png');
    const markLimit=48, particleLimit=112;
    const marks=[], burns=[], particles=[];
    let nextBurn=0,burnTexture=null;
    function scorchMap(){
      if(burnTexture)return burnTexture;
      const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
      const c=canvas.getContext('2d'),img=c.createImageData(256,256);
      for(let y=0;y<256;y++)for(let x=0;x<256;x++){
        const u=(x-128)/128,v=(y-128)/128,t=Math.atan2(v,u);
        const grit=random(),r=Math.hypot(u,v)*(1.14+.09*Math.sin(t*7)+.07*Math.sin(t*21)+.05*Math.cos(t*37));
        const rim=Math.exp(-((r-.62)**2)*151),shade=grit*(10+25*r)+rim*(34+24*Math.sin(t));
        const a=Math.min(1,Math.max(0,1.24-1.36*r+grit*.28));
        const i=(y*256+x)*4;
        img.data[i]=13+shade;img.data[i+1]=8+shade*.67;img.data[i+2]=5+shade*.39;
        img.data[i+3]=r<.97?255*a:0;
      }
      c.putImageData(img,0,0);
      burnTexture=new T.CanvasTexture(canvas);burnTexture.encoding=T.sRGBEncoding;
      return burnTexture;
    }
    const raycaster=new T.Raycaster(), proxy=new T.Mesh();
    const view=new T.Quaternion(), rotation=new T.Quaternion(), inverseView=new T.Quaternion(), normalMatrix=new T.Matrix3(), inverse=new T.Matrix4();
    const surfaceMatrix=new T.Matrix4();
    const hitNormal=new T.Vector3(), tangent=new T.Vector3(), vertical=new T.Vector3();
    const right=new T.Vector3(), up=new T.Vector3(), offset=new T.Vector3();
    const axis=new T.Vector3(0,0,1);
    let nextMark=0, turn=0, randomState=0x9e3779b9;
    function random(){
      randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;
      return randomState/4294967296;
    }
    function slotUV(slot,u,v){
      return [(slot%8+u)/8,1-(Math.floor(slot/8)+1-v)/4];
    }
    const cards=Array.from({length:32},(_,slot)=>{
      const geo=new T.PlaneGeometry(1,1), uv=geo.attributes.uv;
      for(let i=0;i<uv.count;i++)uv.setXY(i,...slotUV(slot,uv.getX(i),uv.getY(i)));
      return geo;
    });

    function find(ray,receiver,distance,range,slack=receiver?.slack){
      if(!receiver)return null;
      const {mesh,transform,parts,group,kind}=receiver;
      const root=mesh||group||parts?.[0]?.parent;
      root?.updateWorldMatrix(true,Boolean(group||parts));
      raycaster.ray.copy(ray);
      // Envelopes can be wider than a visual wall or trunk. Refine only the
      // already selected obstacle, within the original shot's range.
      raycaster.near=Math.max(0,distance-(slack??.7));
      raycaster.far=Math.min(range,distance+(slack??1.8));
      if(transform){
        proxy.geometry=mesh.geometry;proxy.material=mesh.material;
        proxy.matrixWorld.multiplyMatrices(mesh.matrixWorld,transform);
        const hit=raycaster.intersectObject(proxy,false)[0];
        return hit?{hit,matrix:proxy.matrixWorld,kind}:null;
      }
      const hit=(parts?raycaster.intersectObjects(parts.filter(part=>part.visible),false):
        raycaster.intersectObject(mesh||group,Boolean(group)))[0];
      if(!hit)return null;
      if(hit.instanceId!==undefined){
        hit.object.getMatrixAt(hit.instanceId,surfaceMatrix);
        surfaceMatrix.premultiply(hit.object.matrixWorld);
      }else surfaceMatrix.copy(hit.object.matrixWorld);
      return {hit,matrix:surfaceMatrix,kind:parts&&hit.object!==mesh?undefined:kind};
    }

    function clip(poly,key,side,bound){
      const result=[];
      if(!poly.length)return result;
      let a=poly[poly.length-1], da=side*a[key]-bound;
      for(const b of poly){
        const db=side*b[key]-bound;
        if((da<0)!==(db<0)){
          const t=da/(da-db),point=a.clone().lerp(b,t);
          if(a.wind)point.wind=a.wind.clone().lerp(b.wind,t);
          result.push(point);
        }
        if(db<=0)result.push(b);
        a=b;da=db;
      }
      return result;
    }

    function project(hit,matrix,width,height,depth,slot,follow){
      const {position}=hit.object.geometry.attributes, index=hit.object.geometry.index;
      const doubleSided=faceMaterial(hit)?.side===T.DoubleSide;
      const groups=Array.isArray(hit.object.material)?hit.object.geometry.groups
        .filter(group=>group.materialIndex===hit.face.materialIndex):[];
      const positions=[], uvs=[];
      const flutter=slot===-2&&hit.object.flutterShader&&hit.object.geometry.attributes.flutter;
      const weights=flutter?[]:null;
      const p=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
      if(flutter)for(const v of p)v.wind=new T.Vector2();
      const ab=new T.Vector3(), ac=new T.Vector3();
      if(follow)inverse.copy(matrix).invert();
      const bounds=[width*.5,height*.5,depth];
      for(let i=0,end=index?.count??position.count;i<end;i+=3){
        if(groups.length&&!groups.some(group=>i>=group.start&&i<group.start+group.count))continue;
        for(let j=0;j<3;j++){
          const id=index?index.getX(i+j):i+j;
          if(flutter)p[j].wind.fromBufferAttribute(flutter,id);
          offset.fromBufferAttribute(position,id).applyMatrix4(matrix).sub(hit.point);
          p[j].set(offset.dot(right),offset.dot(up),offset.dot(hitNormal));
        }
        if(['x','y','z'].some((key,k)=>p.every(v=>v[key]>bounds[k])||p.every(v=>v[key]<-bounds[k])))continue;
        // Project across adjoining faces, but avoid the reverse face of thin receivers.
        ab.subVectors(p[1],p[0]);ac.subVectors(p[2],p[0]);
        if(ab.cross(ac).normalize().z<.32&&!doubleSided)continue;
        let poly=p;
        for(const [k,key] of ['x','y','z'].entries()){
          poly=clip(clip(poly,key,1,bounds[k]),key,-1,bounds[k]);
        }
        for(let j=1;j+1<poly.length;j++){
          for(const v of [poly[0],poly[j],poly[j+1]]){
            offset.copy(hit.point).addScaledVector(right,v.x).addScaledVector(up,v.y)
              // Polygon offset alone keeps a two-sided tear visible from inside too.
              .addScaledVector(hitNormal,flutter?v.z:v.z+.0015);
            if(flutter)weights.push(v.wind.x,v.wind.y);
            if(follow)offset.applyMatrix4(inverse);
            positions.push(offset.x,offset.y,offset.z);
            if(slot<0)uvs.push(v.x/width+.5,v.y/height+.5);
            else uvs.push(...slotUV(slot,v.x/width+.5,v.y/height+.5));
          }
        }
      }
      if(!positions.length)return null;
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
      if(flutter)geo.setAttribute('flutter',new T.Float32BufferAttribute(weights,2));
      return geo;
    }

    function hideMark(mark){
      mark.mesh.visible=false;
      mark.owner=null;mark.follow=null;
    }
    const burnMaterial=new T.MeshBasicMaterial({
      map:scorchMap(),transparent:true,alphaTest:.034,depthWrite:false,side:T.DoubleSide,
      polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2
    });
    const chipMaterial=new T.MeshBasicMaterial({map:atlas,transparent:true,depthWrite:false,side:T.DoubleSide});
    let tear;
    function tearMap(){
      if(tear)return tear;
      const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
      const g=canvas.getContext('2d');
      g.translate(64,64);g.rotate(-.43);
      for(let j=0;j<2;j++){
        g.beginPath();
        for(let i=0;i<48;i++){
          const a=i/48*Math.PI*2,r=(j?.55:1)*(i%3?21:37+13*Math.sin(i*3.1));
          g.lineTo(Math.cos(a)*r*.69,Math.sin(a)*r);
        }
        g.closePath();g.fillStyle=j?'#0c0907':'#b2a581';g.fill();
      }
      tear=new T.CanvasTexture(canvas);tear.encoding=T.sRGBEncoding;return tear;
    }
    function stamp(geo,owner,follow,kind,blast,flutterShader){
      if(!geo)return;
      const list=blast?burns:marks,index=blast?nextBurn++%12:nextMark++%markLimit;
      let mark=list[index];
      if(!mark){
        const material=burnMaterial.clone();
        if(!blast)material.map=atlas;
        const mesh=new T.Mesh(geo,material);
        mesh.name=blast?'grom-scorch':'surface-impact-mark';mesh.raycast=()=>{};mesh.matrixAutoUpdate=false;
        mesh.renderOrder=3;scene.add(mesh);mark=list[index]={mesh};
      }else{
        mark.mesh.geometry.dispose();mark.mesh.geometry=geo;
      }
      // Reusing the bounded pool must also restore a rigid material and its timer.
      const material=mark.mesh.material;
      const shader=geo.attributes.flutter?flutterShader:burnMaterial.onBeforeCompile;
      if(material.onBeforeCompile!==shader){
        material.onBeforeCompile=shader;
        material.needsUpdate=true;
      }
      mark.life=blast?180:kind==='fabric'?Infinity:55;
      mark.owner=owner;mark.follow=follow;mark.age=0;
      mark.mesh.userData.surface=kind;
      if(!blast)mark.mesh.material.map=kind==='fabric'?tearMap():atlas;
      mark.mesh.material.color.setHex(0xffffff);
      mark.mesh.material.opacity=.93;
      mark.mesh.matrix.copy(follow?follow.matrixWorld:new T.Matrix4());
      mark.mesh.matrixWorldNeedsUpdate=true;mark.mesh.visible=true;
    }

    // Folded blades and forked needle clusters catch the light as they tumble.
    const fragments=new Map();
    function shard(kind){
      if(fragments.has(kind))return fragments.get(kind);
      const points=[],colors=[];
      function strip(x,y,dx,dy,w,tone){
        const d=Math.hypot(dx,dy),nx=-dy*w/d,ny=dx*w/d;
        for(const [along,width,z,gain] of [[0,-1,0,.54],[0,1,0,1],[.48,1,.05,1.14],
          [0,-1,0,.54],[.48,1,.05,1.14],[.56,-1,.026,.64],[.56,-1,.026,.64],[.48,1,.05,1.14],[1,0,-.045,.84]]){
          points.push(x+along*dx+width*nx,y+along*dy+width*ny,z);
          colors.push(tone*gain,tone*gain,tone*gain);
        }
      }
      if(kind==='branch'){
        strip(-.5,0,1,0,.024,.72);
        for(let i=0;i<6;i++)strip(-.4+i*.115,0,.28+(i%3)*.07,(i%2?.24:-.24),.029,1);
      }else if(kind==='fabric'){
        strip(-.5,-.05,.96,.1,.047,1);
        strip(.04,0,.37,.14,.026,.97);
      }else{
        strip(-.5,0,1,.1,.059,1);
        strip(-.44,0,.69,-.21,.04,.81);
      }
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));fragments.set(kind,geo);
      return geo;
    }
    function particle(slot,point,dx,dy,dz,size,life,mode,materialKind){
      let p=particles.find(item=>item.age>=item.life);
      if(!p){
        if(particles.length>=particleLimit)return;
        const mesh=new T.Mesh(cards[slot],chipMaterial.clone());
        mesh.name='surface-impact-particle';mesh.raycast=()=>{};mesh.renderOrder=4;scene.add(mesh);
        p={mesh,card:mesh.material,velocity:new T.Vector3()};particles.push(p);
      }
      p.age=0;p.life=life;p.size=size;p.mode=mode;p.spin=(random()-.5)*8;p.angle=(random()-.5)*2;
      p.mesh.geometry=cards[slot];p.mesh.position.copy(point).addScaledVector(hitNormal,.023);
      p.mesh.scale.setScalar(size);p.mesh.material=p.card;p.mesh.material.opacity=mode==='dust'?.65:1;
      p.mesh.userData.fragment=materialKind;
      p.wet=materialKind==='mud';
      p.fiber=materialKind==='grass'||materialKind==='branch'||materialKind==='fabric';
      if(p.fiber){
        p.mesh.geometry=shard(materialKind);
        p.mesh.material=p.strip??=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true,transparent:true,depthWrite:false});
        p.strip.opacity=1;p.baseRotation=p.angle*3.1;p.spin*=2.6;
      }
      p.sliver=materialKind==='bark'||materialKind==='wood';
      p.mesh.material.color.setHex(p.wet?0x764522:p.sliver?0xffdda7:materialKind==='glass'?0xc6ecff:0xffffff);
      if(p.fiber){
        const tint=random();
        p.mesh.material.color.setHex(materialKind==='fabric'?0xe7d2ab:
          materialKind==='grass'?(tint<.22?0xdfbc63:tint<.64?0xb1c943:0x557123):
          (tint<.42?0x2a4922:0x84a532));
      }
      if(materialKind==='stone')p.mesh.material.color.setHex(0xc0beba);
      p.mesh.visible=true;p.velocity.set(dx,dy,dz);
    }

    // Throw the cut tips along the shot. Thin, light ends flutter, the heavier
    // bits of twig follow a shorter arc. Reserve pool space for the actual strike.
    function foliage(kind,point,direction,reduced,wind){
      const branch=kind==='branch';
      let free=particleLimit-24;
      for(const p of particles)if(p.mesh.visible)free--;
      const count=Math.min(free,reduced?5:branch?18:16);
      hitNormal.copy(direction);
      for(let i=0;i<count;i++){
        const wood=branch&&i%4===2&&atlas.image;
        const tip=i%2===0,angle=i*2.39996+random()*.62;
        const scatter=(.95+random()*2.13)*(wood?.84:1);
        offset.copy(direction).multiplyScalar(i%3===0?-1.5:.65+random()*1.65);
        offset.x+=Math.cos(angle)*scatter+wind*.18;
        offset.z+=Math.sin(angle)*scatter+wind*.08;
        offset.y+=branch?random()*2.65-.67:1.9+random()*2.46;
        const size=wood?.047+random()*.042:tip?.116+random()*.088:.042+random()*.064;
        particle(wood?16:15+i%3,point,offset.x,offset.y,offset.z,size,
          (branch?.53:.37)+random()*.35,'chip',wood?'bark':kind);
      }
    }

    function emit(contact,direction,camera,{reduced=false,wet=false,owner=null,followMesh=!!owner,compact=false,sobol=false,pellet=false,blast=false,exit=false}={}){
      if(!contact?.hit.face||(!blast&&!atlas.image))return;
      const {hit}=contact, matrix=contact.matrix||hit.object.matrixWorld;
      let kind=contact.kind||names[hit.object.userData.surfaceImpact||faceMaterial(hit)?.userData?.forestSurface];
      if(!kind)kind=owner?'metal':'wood';
      if(kind==='ground'&&wet)kind='mud';
      const profile=surfaces[kind];
      if(!profile)return;
      hitNormal.copy(hit.face.normal).applyMatrix3(normalMatrix.getNormalMatrix(matrix)).normalize();
      if(hitNormal.dot(direction)>0)hitNormal.negate();
      const incidence=-hitNormal.dot(direction);
      tangent.copy(direction).addScaledVector(hitNormal,incidence).normalize();
      up.set(Math.abs(hitNormal.y)>.94?1:0,Math.abs(hitNormal.y)>.94?0:1,0);
      right.crossVectors(up,hitNormal).normalize();up.crossVectors(hitNormal,right);
      const graze=incidence<.45;
      if(graze&&kind!=='bark'&&kind!=='wood'&&kind!=='glass'){
        right.copy(tangent);up.crossVectors(hitNormal,right);
      }
      if(exit)hitNormal.negate();
      const variant=kind==='fabric'?-2:kind==='mud'?6:profile.mark+(kind!=='fabric'&&(graze||++turn%3===0)?6:0);
      const follow=followMesh?hit.object:null;
      const scale=(.90+random()*.23)*(pellet?.46:compact?.68:1)*(exit?1.46:1);
      const earth=kind==='ground'||kind==='mud';
      if(blast){
        const diameter=earth?3.7:kind==='bark'?.78:1.55;
        stamp(project(hit,matrix,diameter,diameter*.92,earth?.72:.19,-1,follow),owner,follow,kind,true);
      }else{
        stamp(project(hit,matrix,profile.size[0]*scale*(graze&&kind!=='bark'?1.3:1),
          profile.size[1]*scale,kind==='glass'||kind==='fabric'?.014:kind==='wood'?.018:.05,variant,follow),owner,follow,kind,false,hit.object.flutterShader);
      }
      if(!atlas.image)return;
      const detailed=!pellet&&!reduced;
      if(profile.dust!==undefined&&!reduced&&!(sobol&&kind==='mud')){
        offset.copy(hitNormal).multiplyScalar(kind==='ground'?.19:.33).addScaledVector(tangent,.42);
        const nearby=compact&&particles.find(p=>p.mode==='dust'&&p.mesh.visible&&p.age<.22&&
          p.mesh.geometry===cards[profile.dust]&&p.mesh.position.distanceToSquared(hit.point)<.12);
        if(nearby){
          nearby.size=Math.min(profile.puff*1.23,nearby.size*1.14);
          nearby.age*=.55;
        }else particle(profile.dust,hit.point,offset.x,offset.y+.12,offset.z,
          profile.puff*(blast?3:pellet?.51:compact?.76:1),profile.life+.20,'dust');
      }
      const amount=blast?(reduced?5:21):pellet?(reduced?1:3):reduced?2:detailed?(earth?8:6):compact?4:kind==='metal'?5:kind==='glass'?4:kind==='fabric'?3:7;
      for(let i=0;i<amount;i++){
        const slot=profile.pieces[i%profile.pieces.length];
        offset.copy(hitNormal).multiplyScalar(.22+random()*.64)
          .addScaledVector(tangent,.16+(graze?.68:.33)*random())
          .addScaledVector(right,(random()-.5)*.95).addScaledVector(up,(random()-.34)*.63);
        offset.multiplyScalar(profile.push*(blast?2.45:1)*(.55+random()*.55));
        if(kind==='mud')offset.y+=.86+.25*(i%3);
        if(earth&&!wet)offset.y+=.4+.22*(i%3);
        if(exit)offset.addScaledVector(direction,1.33+random()*1.73);
        if(kind==='metal')offset.addScaledVector(tangent,1.5+random()*2.2);
        if(detailed&&(kind==='stone'||kind==='bark'))offset.y+=.28*(i%3);
        const size=(kind==='metal'?.29:kind==='glass'?.075:.10)*(.62+random()*.73)*
          (sobol?(kind==='mud'?.51:i%3===0?.97:.66):1);
        particle(slot,hit.point,offset.x,offset.y,offset.z,size*(blast?2.3:pellet?.6:1),profile.life*(blast?2.4:1)*(.67+random()*.45),
          kind==='metal'?'spark':'chip',kind);
      }
      if(!reduced&&(kind==='metal'||kind==='glass')){
        particle(kind==='metal'?28:31,hit.point,0,0,0,(kind==='metal'?.46:.24)*(pellet?.45:1),.085,'flash');
      }
      if(!pellet&&!compact)update(0,camera); // Moving shots share the FX tick.
      return kind;
    }

    function update(dt,camera){
      if(particles.length){camera.getWorldQuaternion(view);inverseView.copy(view).invert();}
      for(const p of particles){
        if(!p.mesh.visible)continue;
        p.age+=dt;
        const t=p.age/p.life;
        if(t>=1){p.mesh.visible=false;continue;}
        if(p.mode==='chip'){
          if(p.fiber){p.velocity.multiplyScalar(Math.exp(-dt*2.20));p.velocity.x+=Math.sin(t*9+p.angle)*dt*.7;}
          p.velocity.y-=(p.fiber?7.4:9.81)*dt;
        }
        p.mesh.position.addScaledVector(p.velocity,dt);
        if(p.mode==='chip'&&p.age>.04&&p.mesh.position.y<groundHeight(p.mesh.position.x,p.mesh.position.z)){
          p.age=p.life;p.mesh.visible=false;continue;
        }
        // Keep the longest element of a spark aligned with its screen-space motion.
        if(p.mode==='spark'){
          offset.copy(p.velocity).applyQuaternion(inverseView);
          p.angle=Math.atan2(offset.y,offset.x)-.27;
        }else p.angle+=p.spin*dt*(p.mode==='chip'?1:.10);
        if(p.fiber)p.mesh.rotation.set(p.baseRotation+.95*Math.sin(10*t+p.angle),p.baseRotation+.63*Math.cos(8*t),p.angle);
        else p.mesh.quaternion.copy(view).multiply(rotation.setFromAxisAngle(axis,p.angle));
        p.mesh.material.opacity=(p.mode==='dust'?.65:1)*(1-t)**(p.mode==='chip'?.75:1.6);
        p.mesh.scale.setScalar(p.size*(p.mode==='dust'?.48+1.5*t:1-.32*t));
        if(p.sliver){p.mesh.scale.x*=1.33;p.mesh.scale.y*=.63;}
        if(p.wet)p.mesh.scale.y*=1+.63*Math.abs(1-2*t);
      }
      for(const list of [marks,burns])for(const mark of list){
        if(!mark.mesh.visible)continue;
        mark.age+=dt;
        if(mark.age>=mark.life){hideMark(mark);continue;}
        if(mark.follow){
          mark.follow.updateWorldMatrix(true,false);
          mark.mesh.matrix.copy(mark.follow.matrixWorld);mark.mesh.matrixWorldNeedsUpdate=true;
        }
        mark.mesh.material.opacity=.93*Math.min(1,(mark.life-mark.age)/5);
      }
    }
    return {
      find,emit,foliage,update,ready:()=>Boolean(atlas.image),
      prepare:warm=>warm.add(new T.Mesh(cards[0],burnMaterial),new T.Mesh(cards[1],chipMaterial)),
      forget:owner=>{for(const list of [marks,burns])for(const mark of list)if(mark.owner===owner)hideMark(mark);}
    };
  };
})();
