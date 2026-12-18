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
    fabric:{mark:2,size:[.13,.12],pieces:[14],dust:23,puff:.20,push:.85,life:.22}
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
        if((da<0)!==(db<0))result.push(a.clone().lerp(b,da/(da-db)));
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
      const p=[new T.Vector3(),new T.Vector3(),new T.Vector3()];
      const ab=new T.Vector3(), ac=new T.Vector3();
      if(follow)inverse.copy(matrix).invert();
      const bounds=[width*.5,height*.5,depth];
      for(let i=0,end=index?.count??position.count;i<end;i+=3){
        if(groups.length&&!groups.some(group=>i>=group.start&&i<group.start+group.count))continue;
        for(let j=0;j<3;j++){
          offset.fromBufferAttribute(position,index?index.getX(i+j):i+j).applyMatrix4(matrix).sub(hit.point);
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
              .addScaledVector(hitNormal,v.z+.0015);
            if(follow)offset.applyMatrix4(inverse);
            positions.push(offset.x,offset.y,offset.z);
            if(slot===-1)uvs.push(v.x/width+.5,v.y/height+.5);
            else uvs.push(...slotUV(slot,v.x/width+.5,v.y/height+.5));
          }
        }
      }
      if(!positions.length)return null;
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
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
    function stamp(geo,owner,follow,kind,blast){
      if(!geo)return;
      const list=blast?burns:marks,index=blast?nextBurn++%12:nextMark++%markLimit;
      let mark=list[index];
      if(!mark){
        const material=burnMaterial.clone();
        if(!blast)material.map=atlas;
        const mesh=new T.Mesh(geo,material);
        mesh.name=blast?'grom-scorch':'surface-impact-mark';mesh.raycast=()=>{};mesh.matrixAutoUpdate=false;
        mesh.renderOrder=3;scene.add(mesh);mark=list[index]={mesh,life:blast?180:55};
      }else{
        mark.mesh.geometry.dispose();mark.mesh.geometry=geo;
      }
      mark.owner=owner;mark.follow=follow;mark.age=0;
      mark.mesh.userData.surface=kind;
      mark.mesh.material.color.setHex(kind==='fabric'?0xb1a697:0xffffff);
      mark.mesh.material.opacity=.93;
      mark.mesh.matrix.copy(follow?follow.matrixWorld:new T.Matrix4());
      mark.mesh.matrixWorldNeedsUpdate=true;mark.mesh.visible=true;
    }

    function particle(slot,point,dx,dy,dz,size,life,mode,materialKind){
      let p=particles.find(item=>item.age>=item.life);
      if(!p){
        if(particles.length>=particleLimit)return;
        const mesh=new T.Mesh(cards[slot],chipMaterial.clone());
        mesh.name='surface-impact-particle';mesh.raycast=()=>{};mesh.renderOrder=4;scene.add(mesh);
        p={mesh,velocity:new T.Vector3()};particles.push(p);
      }
      p.age=0;p.life=life;p.size=size;p.mode=mode;p.spin=(random()-.5)*8;p.angle=(random()-.5)*2;
      p.mesh.geometry=cards[slot];p.mesh.position.copy(point).addScaledVector(hitNormal,.023);
      p.mesh.scale.setScalar(size);p.mesh.material.opacity=mode==='dust'?.65:1;
      p.wet=materialKind==='mud';
      p.sliver=materialKind==='bark'||materialKind==='wood';
      p.mesh.material.color.setHex(p.wet?0x764522:p.sliver?0xffdda7:materialKind==='glass'?0xc6ecff:0xffffff);
      p.mesh.visible=true;p.velocity.set(dx,dy,dz);
    }

    function emit(contact,direction,camera,{reduced=false,wet=false,owner=null,followMesh=!!owner,compact=false,sobol=false,pellet=false,blast=false}={}){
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
      const variant=kind==='mud'?6:profile.mark+(kind!=='fabric'&&(graze||++turn%3===0)?6:0);
      const follow=followMesh?hit.object:null;
      const scale=(.90+random()*.23)*(pellet?.46:compact?.68:1);
      const earth=kind==='ground'||kind==='mud';
      if(blast){
        const diameter=earth?3.7:kind==='bark'?.78:1.55;
        stamp(project(hit,matrix,diameter,diameter*.92,earth?.72:.19,-1,follow),owner,follow,kind,true);
      }else{
        stamp(project(hit,matrix,profile.size[0]*scale*(graze&&kind!=='bark'?1.3:1),
          profile.size[1]*scale,kind==='glass'?.014:.05,variant,follow),owner,follow,kind,false);
      }
      if(!atlas.image)return;
      const detailed=sobol&&!reduced;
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
        if(sobol&&kind==='mud')offset.y+=.86+.25*(i%3);
        if(detailed&&(kind==='stone'||kind==='bark'))offset.y+=.28*(i%3);
        const size=(kind==='metal'?.29:kind==='glass'?.075:.10)*(.62+random()*.73)*
          (sobol?(kind==='mud'?.51:i%3===0?.97:.66):1);
        particle(slot,hit.point,offset.x,offset.y,offset.z,size*(blast?2.3:pellet?.6:1),profile.life*(blast?2.4:1)*(.67+random()*.45),
          kind==='metal'?'spark':'chip',sobol?kind:null);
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
        if(p.mode==='chip')p.velocity.y-=8.5*dt;
        p.mesh.position.addScaledVector(p.velocity,dt);
        if(p.mode==='chip'&&p.age>.04&&p.mesh.position.y<groundHeight(p.mesh.position.x,p.mesh.position.z)){
          p.age=p.life;p.mesh.visible=false;continue;
        }
        // Keep the longest element of a spark aligned with its screen-space motion.
        if(p.mode==='spark'){
          offset.copy(p.velocity).applyQuaternion(inverseView);
          p.angle=Math.atan2(offset.y,offset.x)-.27;
        }else p.angle+=p.spin*dt*(p.mode==='chip'?1:.10);
        p.mesh.quaternion.copy(view).multiply(rotation.setFromAxisAngle(axis,p.angle));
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
      find,emit,update,ready:()=>Boolean(atlas.image),
      prepare:warm=>warm.add(new T.Mesh(cards[0],burnMaterial),new T.Mesh(cards[1],chipMaterial)),
      forget:owner=>{for(const list of [marks,burns])for(const mark of list)if(mark.owner===owner)hideMark(mark);}
    };
  };
})();
