(function attachForestEnvironment(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.game??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function createForestEnvironmentModule(){
  'use strict';

  function createEnvironmentSystem({
    THREE,scene,CFG,VISUAL_MAX,structureBoxes,
    registerTree,registerPropMesh,registerShootableProp,prepareShops=()=>{},shopFootprint=()=>false,
    getPlayer,getSunLight,getBoars,contactHeight,getReducedMotion=()=>false,weatherLights,renderer,getShop=()=>null
  }){
    // Reserve the fixed start shop, its porch and clear approach before
    // registering vegetation, so visual and collision placement agree.
    const site=globalThis.ForestHunter.assets.arsenal.layout;
    function reserved(x,z,extra=0){
      const u=Math.abs(x-site.x),v=z-site.z;
      return (u<site.half+3+extra&&v>site.back-3-extra&&v<9+extra)||
        (u<6+2.7+extra&&v>=0&&v<14.8+extra);
    }
    let skyDome=null,grassMesh=null,weather=null,groundMaterial=null;
    const sunOffset=new THREE.Vector3(90,58,60),sunDirection=sunOffset.clone().normalize();
    const volumetric=globalThis.ForestHunter.game.createVolumetricLighting({THREE,renderer});
    let contactShadows;
    function renderFrame(camera){
      if(contactShadows)contactShadows(getBoars(),getPlayer().position);
      cullWoodland(camera);
      volumetric.render(scene,camera,sunDirection,getSunLight(),skyDome.material.uniforms.cloudCover.value,weather?.rainAmount()||0);
    }
    const shadowRight=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),sunDirection).normalize();
    const shadowUp=new THREE.Vector3().crossVectors(sunDirection,shadowRight).normalize();
    const shadowCenter=new THREE.Vector3();
    const campfires=[];
    const fieldReserved=globalThis.ForestHunter.game.fieldReserved;
    let field;
    const viewSize=new THREE.Vector2();
    // Separate visual randomness keeps gameplay world generation unchanged.
    let visualSeed=0x5f3759df;
    const vr=()=>{visualSeed=(Math.imul(visualSeed,1664525)+1013904223)>>>0;return visualSeed/4294967296;};
    let groundTexture,barkTexture,needleTexture,fernMesh,coast;
    const canopyMeshes=[],forestBatches=[];
    const {graphicsProfile,applyRendererViewport,applySunShadowBudget}=globalThis.ForestHunter.game;
    const gl=renderer.getContext(),bufferLimit=Math.min(renderer.capabilities.maxTextureSize,
      gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    let forestQuality='medium',forestLevel=0,lastSceneryX=Infinity,lastSceneryZ=Infinity;
    let groundHeights=null,terrainDetail=null,groundMesh=null;
    const groundRaycaster=new THREE.Raycaster(),groundRayHits=[];
    const forestDummy=new THREE.Object3D();
    let groundCeiling=Infinity;
    // Preserve the original spacing and triangle diagonal, including under the shop.
    const cells=CFG.groundCells,stride=cells+1,step=CFG.worldSize/cells;
    // Refine only struck cells.
    // Each keeps the original diagonal, UVs and vertex tint at its borders.
    const cuts=new Map(),segments=64;
    function interpolate(a,b,c,d,fx,fz){
      return fx+fz<=1?a+(d-a)*fx+(b-a)*fz:c+(b-c)*(1-fx)+(d-c)*(1-fz);
    }
    function groundHeight(x,z){return terrainHeight(x,z,false);}
    function terrainHeight(x,z,original){
      const size=CFG.worldSize,u=Math.max(0,Math.min(cells-1e-7,(x+size/2)/step)),
        v=Math.max(0,Math.min(cells-1e-7,(z+size/2)/step));
      if(!groundHeights)return 0;
      if(coast&&Math.max(Math.abs(x),Math.abs(z))>size/2)return coast.surface(x,z,weather?.winter);
      const i=Math.floor(u),j=Math.floor(v),fx=u-i,fz=v-j,k=j*stride+i;
      const tile=!original&&cuts.size&&cuts.get(j*cells+i);
      if(tile){
        const x=fx*segments,z=fz*segments,col=Math.floor(x),row=Math.floor(z);
        const n=segments+1,p=row*n+col,h=tile.attributes.position;
        return interpolate(h.getZ(p),h.getZ(p+n),h.getZ(p+n+1),h.getZ(p+1),x-col,z-row);
      }
      return interpolate(groundHeights[k],groundHeights[k+stride],groundHeights[k+stride+1],groundHeights[k+1],fx,fz);
    }
    function projectGroundAttribute(tile,key,name){
      const k=Math.floor(key/cells)*stride+key%cells;
      const a=groundMesh.geometry.attributes[name],b=tile.attributes[name],s=a.itemSize;
      for(let row=0,p=0;row<=segments;row++)for(let col=0;col<=segments;col++,p++){
        const u=col/segments,v=row/segments;
        for(let q=0;q<s;q++){
          const g=a.array,m=k*s+q;
          b.array[p*s+q]=interpolate(g[m],g[m+s*stride],g[m+s*(stride+1)],g[m+s],u,v);
        }
      }
      b.needsUpdate=true;
    }
    function syncGroundTint(){
      // Wells can cut the ground before the first visual budget installs the
      // woodland tint. Keep every cut on the same palette as its neighbours.
      for(const [key,tile] of cuts)projectGroundAttribute(tile,key,'color');
      coast?.syncTint();
    }
    function subdivideGround(i,j){
      const key=j*cells+i;
      if(cuts.has(key))return cuts.get(key);
      const source=groundMesh.geometry;
      const tile=new THREE.PlaneGeometry(step,step,segments,segments);
      const tint=new THREE.BufferAttribute(new Float32Array(tile.attributes.position.count*3),3);
      tile.setAttribute('color',tint);
      for(const name of ['position','normal','color','uv'])projectGroundAttribute(tile,key,name);
      const mesh=new THREE.Mesh(tile,groundMesh.material);
      mesh.name='forest-ground-cut';mesh.receiveShadow=groundMesh.receiveShadow;
      groundMesh.add(mesh);mesh.updateWorldMatrix(true,false);
      // Remove only the two coarse faces. A ray can now reach the actual
      // bottom. One replacement per cell, shared by overlapping craters.
      source.index.array.fill(0,key*6,key*6+6);
      source.index.needsUpdate=true;
      cuts.set(key,tile);
      return tile;
    }
    // Only the triangles inside the masonry are removed. A destroyed well
    // restores its indices, preserving terrain deformation around the rim.
    function openShaft(x,z){
      const half=CFG.worldSize*.5;
      const cell=v=>Math.floor((v+half)/step),patches=[];
      for(let j=cell(z-.96);j<=cell(z+.96);j++)for(let i=cell(x-.96);i<=cell(x+.96);i++){
        const tile=subdivideGround(i,j),pos=tile.attributes.position;
        const index=tile.index,a=index.array,patch=[];
        for(let k=0;k<a.length;k+=3){
          const dx=(pos.getX(a[k])+pos.getX(a[k+1])+pos.getX(a[k+2]))/3-x;
          const dz=-(pos.getY(a[k])+pos.getY(a[k+1])+pos.getY(a[k+2]))/3-z;
          if(dx*dx+dz*dz>.783**2)continue;
          patch.push(k,a[k],a[k+1],a[k+2]);a.fill(0,k,k+3);
        }
        index.needsUpdate=true;patches.push({index,patch});
      }
      return ()=>{
        for(const {index,patch} of patches){
          for(let k=0;k<patch.length;k+=4)index.array.set(patch.slice(k+1,k+4),patch[k]);
          index.needsUpdate=true;
        }
      };
    }
    function crater(x,z,spread){
      const half=CFG.worldSize*.5,r=2.28*spread;
      const cell=t=>Math.max(0,Math.min(cells-1,Math.floor((t+half)/step)));
      const changed=[],roots=[];
      for(const batch of forestBatches)for(const tree of batch.records){
        if((tree.x-x)**2+(tree.z-z)**2<(r+.85)**2)roots.push(tree);
      }
      for(let j=cell(z-r);j<=cell(z+r);j++)for(let i=cell(x-r);i<=cell(x+r);i++){
        const tile=subdivideGround(i,j),pos=tile.attributes.position,k=j*stride+i;
        const x0=i*step-half,z0=j*step-half;
        const start=t=>Math.max(0,Math.floor((t-r)*segments/step));
        const end=t=>Math.min(segments,Math.ceil((t+r)*segments/step));
        const x1=start(x-x0),x2=end(x-x0),z1=start(z-z0),z2=end(z-z0);
        for(let b=z1;b<=z2;b++)for(let a=x1;a<=x2;a++){
          const p=b*(segments+1)+a,px=pos.getX(p),pz=-pos.getY(p);
          const d=Math.hypot(px-x,pz-z)/spread;
          if(d>=2.28)continue;
          const base=interpolate(groundHeights[k],groundHeights[k+stride],groundHeights[k+stride+1],groundHeights[k+1],a/segments,b/segments);
          const rough=wood.noise(px*2.7,pz*2.7,79)-.5;
          const bowl=1-wood.smooth(.05,1.52,d+.086*rough);
          const lip=wood.smooth(1.13,1.62,d)*(1-wood.smooth(1.62,2.28,d));
          let delta=(-.59+.074*rough)*bowl+(.136+.11*rough)*lip;
          // The shared edge vertices of the fixed beach must remain watertight.
          delta*=wood.smooth(0,1.25,half-Math.max(Math.abs(px),Math.abs(pz)));
          // Keep the earth directly under a trunk or anchored stump intact.
          for(const tree of roots)delta*=wood.smooth(.36,.85,Math.hypot(px-tree.x,pz-tree.z));
          // Dig from the current floor. Harder subsoil reduces the bite of
          // each successive hit. A neighbouring berm cannot refill a hole.
          const prior=pos.getZ(p),depth=Math.max(0,base-prior);
          if(delta<0)pos.setZ(p,base-depth+delta*Math.max(0,1-depth/2.1));
          else if(depth<.0001)pos.setZ(p,Math.max(prior,base+delta));
        }
        pos.needsUpdate=true;
        tile.computeBoundingBox();tile.computeBoundingSphere();
        changed.push({tile,x0,z0,x1,x2,z1,z2});
      }
      const h=step/segments;
      for(const {tile,x0,z0,x1,x2,z1,z2} of changed){
        const n=tile.attributes.normal;
        for(let b=z1;b<=z2;b++)for(let a=x1;a<=x2;a++){
          const px=x0+a*h,pz=z0+b*h;
          if((px-x)**2+(pz-z)**2>r*r)continue;
          // Neighbours can be in a different cell. Plane local Y is world -Z.
          const sx=groundHeight(px-h,pz)-groundHeight(px+h,pz);
          const sy=groundHeight(px,pz+h)-groundHeight(px,pz-h);
          const inv=1/Math.hypot(sx,sy,2*h);
          n.setXYZ(b*(segments+1)+a,sx*inv,sy*inv,2*h*inv);
        }
        n.needsUpdate=true;
      }
      for(const {timber:log} of timber){
        const {box,group,b,size}=log,pad=r+b.radius*size;
        if(log.stump||x<box.min.x-pad||x>box.max.x+pad||z<box.min.z-pad||z>box.max.z+pad)continue;
        const side=new THREE.Vector3(0,1,0).applyQuaternion(group.quaternion);
        if(Math.abs(side.y)>.48)continue;
        side.set(side.z,0,-side.x).normalize();
        seatTimber(log,side,1);
        group.updateWorldMatrix(true,true);
      }
    }
    // A short ray entirely above all corners in its XZ bounds cannot hit
    // either triangle. Leave coasts, refined tiles and edge cases to Three.
    function aboveGround(ray,distance){
      if(distance>40||!groundHeights)return false;
      const {origin:p,direction:d}=ray,half=CFG.worldSize*.5;
      const x=p.x+d.x*distance,z=p.z+d.z*distance;
      if(Math.max(Math.abs(x),Math.abs(z),Math.abs(p.x),Math.abs(p.z))>=half-.001)return false;
      const low=Math.min(p.y,p.y+d.y*distance)-.001;
      const i0=Math.floor((Math.min(x,p.x)+half-.001)/step),i1=Math.floor((Math.max(x,p.x)+half+.001)/step);
      const j0=Math.floor((Math.min(z,p.z)+half-.001)/step),j1=Math.floor((Math.max(z,p.z)+half+.001)/step);
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const k=j*stride+i;
        if(cuts.has(j*cells+i)||Math.max(groundHeights[k],groundHeights[k+1],
            groundHeights[k+stride],groundHeights[k+stride+1])>=low)return false;
      }
      return true;
    }
    // Exact nearest hit against the same triangles used by groundHeight.
    // Called on ballistic events only, not for actor support in the frame loop.
    function groundHitDistance(ray,maxDist,withContact=false){
      if(!groundMesh||maxDist<=0||aboveGround(ray,maxDist))return null;
      groundRaycaster.ray.copy(ray);
      groundRaycaster.near=0;groundRaycaster.far=maxDist;
      groundRayHits.length=0;
      groundRaycaster.intersectObject(groundMesh,true,groundRayHits);
      const {x,z}=ray.origin,far=Math.min(maxDist,groundRayHits[0]?.distance??Infinity);
      if(coast&&Math.max(Math.abs(x),Math.abs(z),Math.abs(x+ray.direction.x*far),Math.abs(z+ray.direction.z*far))>=CFG.worldSize/2){
        groundRaycaster.far=far;
        groundRaycaster.intersectObject(coast.bed,true,groundRayHits);
        if(weather?.winter)groundRaycaster.intersectObject(coast.ice,false,groundRayHits);
      }
      const hit=groundRayHits.find(h=>h.distance>0);
      groundRayHits.length=0;
      return withContact?hit??null:hit?hit.distance:null;
    }
    function solidCrown(radius,height){
      // Low-overdraw LOD: irregular, layered profile instead of flat cards.
      const pos=[],idx=[],colors=[],rings=[[-.5,.74],[-.34,1],[-.08,.56],[.10,.66],[.28,.30],[.5,.008]];
      const sides=5;
      for(let j=0;j<rings.length;j++){
        const [y,scale]=rings[j];
        for(let i=0;i<sides;i++){
          const a=i/sides*Math.PI*2+j*.24,r=radius*scale*(i%2?.87:1.04);
          pos.push(Math.cos(a)*r,y*height,Math.sin(a)*r);
          const shade=.62+.29*j/(rings.length-1)+.09*(i%2);
          colors.push(shade*.79,shade,shade*.82);
          if(j<rings.length-1){const k=j*sides+i,n=j*sides+(i+1)%sides;idx.push(k,k+sides,n,n,k+sides,n+sides);}
        }
      }
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(idx);g.computeVertexNormals();return g;
    }
    function registerForestBatch(trunks,crowns,radius,height,kind){
      const count=trunks.count,records=[];
      const solid=solidCrown(radius,height),solidMat=new THREE.MeshLambertMaterial({color:0x293f2d,vertexColors:true});
      const billboard=new THREE.PlaneGeometry(radius*2,height);
      const far=new THREE.InstancedMesh(solid,solidMat,count);
      for(let i=0;i<count;i++){
        const trunk=new THREE.Matrix4(),crown=new THREE.Matrix4();
        trunks.getMatrixAt(i,trunk);crowns.getMatrixAt(i,crown);
        const x=trunk.elements[12],z=trunk.elements[14],y=groundHeight(x,z);
        trunk.elements[13]+=y;crown.elements[13]+=y;
        trunks.setMatrixAt(i,trunk);
        // One immutable silhouette and palette per instance, shared by
        // standing and falling parts. Never draw from the gameplay RNG.
        const ix=Math.round(x*11),iz=Math.round(z*11);
        const width=.83+.24*cellHash(ix,iz,294),tone=.79+.35*cellHash(ix,iz,381);
        crown.scale(new THREE.Vector3(width,1,width*(.87+.22*cellHash(ix,iz,94))));
        const tint=new THREE.Color().setRGB(tone*(.86+.25*cellHash(ix,iz,74)),tone,tone*(.86+.34*cellHash(ix,iz,31)));
        const form=kind==='young'&&cellHash(ix,iz,537)<.26?'pine':kind;
        records.push({x,z,trunk,crown,tint,form});
      }
      // The records retain complete collision-consistent world positions.
      crowns.instanceColor=null;
      for(const mesh of [trunks,crowns,far]){mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.instanceMatrix.needsUpdate=true;canopyMeshes.push(mesh);}
      scene.add(trunks,crowns,far);forestBatches.push({kind,trunks,crowns,far,records,solid,solidMat,billboard,radius,height});
    }
    // Small rocks and camp props are visible but deliberately absent from movement collisions.
    // Cache their world bounds once. Never expose this list to movement or spawning.
    const scenery=[];
    function registerScenery(root){
      if(/^forest-prop-(crate|bench|barrel|campfire)$/.test(root.name)){
        scenery.push({root,box:new THREE.Box3().setFromObject(root)});
      }else if(root.name==='forest-rocks'||root.name==='forest-boulders'){
        const matrix=new THREE.Matrix4(),v=new THREE.Vector3(),pos=root.geometry.attributes.position;
        for(let index=0;index<root.count;index++){
          root.getMatrixAt(index,matrix);matrix.premultiply(root.matrixWorld);
          const box=new THREE.Box3();
          for(let j=0;j<pos.count;j++)box.expandByPoint(v.fromBufferAttribute(pos,j).applyMatrix4(matrix));
          scenery.push({root,index,box});
        }
      }
    }
    function overlapsScenery(point,radius,height){
      for(let i=scenery.length-1;i>=0;i--){
        const {root,box}=scenery[i];
        if(!root.parent){scenery.splice(i,1);continue;}
        if(!root.visible||box.max.y<point.y-.1||box.min.y>point.y+height+.1)continue;
        const dx=Math.max(box.min.x-point.x,0,point.x-box.max.x);
        const dz=Math.max(box.min.z-point.z,0,point.z-box.max.z);
        if(dx*dx+dz*dz<radius*radius)return true;
      }
      return false;
    }
    // Keep instance IDs stable for other colliders and every quality profile.
    const buried=new THREE.Matrix4().makeTranslation(0,-1000,0);
    function removeInstance(mesh,index){
      const hide=(batch,i)=>{batch.setMatrixAt(i,buried);batch.instanceMatrix.needsUpdate=true;};
      hide(mesh,index);
      const slot=scenery.findIndex(s=>s.root===mesh&&s.index===index);
      if(slot>=0)scenery.splice(slot,1);
      const record=forestBatches.find(b=>b.trunks===mesh)?.records[index];
      if(record){
        hide(record.tile,record.tileIndex);
        hide(rootMesh,record.rootIndex);
      }
    }
    // Each bough belongs to the height at which it joins the trunk. Reuse
    // vertex/index buffers for all trees, with a draw range per band interval.
    function crownSlice(batch,base,lo,hi){
      const offset=y=>base.userData.bands.find(b=>b.y>=y)?.start??base.index.count;
      const first=offset(lo),last=offset(hi);
      if(last<=first)return null;
      const cache=batch.slices??=new Map(),key=base.id+':'+first+':'+last;
      if(!cache.has(key)){
        const g=new THREE.BufferGeometry();
        for(const [name,attr] of Object.entries(base.attributes))g.setAttribute(name,attr);
        g.setIndex(base.index);g.setDrawRange(first,last-first);
        g.userData.forestVolume=!!base.userData.forestVolume;
        g.boundingSphere=base.boundingSphere;
        cache.set(key,g);
      }
      return cache.get(key);
    }
    // Interpolate the actual rings instead of scaling a full trunk down to
    // stump height. Both halves meet at the same radius and bark UV.
    function trunkSlice(source,lo,hi,cut,second){
      const {position,uv,color}=source.attributes;
      const stride=source.userData.ringStride;
      const levels=Array.from({length:position.count/stride},(_,i)=>position.getY(i*stride));
      const edge=cut===lo?lo+.32:hi-.32;
      const rings=[lo,...[...new Set([...levels,edge,...(second?[hi-.32]:[])])].filter(y=>y>lo&&y<hi).sort((a,b)=>a-b),hi];
      const p=[],indices=[],tex=[],tint=[];
      for(const [row,y] of rings.entries()){
        let next=1;while(next<levels.length-1&&y>levels[next])next++;
        const t=(y-levels[next-1])/(levels[next]-levels[next-1]);
        for(let i=0;i<stride;i++){
          const a=(next-1)*stride+i,b=a+stride;
          const sample=(attr,axis)=>THREE.MathUtils.lerp(attr[axis](a),attr[axis](b),t);
          p.push(sample(position,'getX'),y,sample(position,'getZ'));
          tex.push(sample(uv,'getX'),sample(uv,'getY'));
          const char=.09+.91*THREE.MathUtils.smoothstep(Math.min(Math.abs(y-cut),second?hi-y:Infinity),0,.32);
          tint.push(sample(color,'getX')*char,sample(color,'getY')*char,sample(color,'getZ')*char);
          const k=row*stride+i;
          if(row&&i)indices.push(k-stride-1,k-1,k-stride,k-stride,k-1,k);
        }
      }
      const top=(rings.length-1)*stride;
      for(let i=1;i<stride-2;i++)indices.push(0,i,i+1,top,top+i+1,top+i);
      return geometry(p,indices,tex,tint);
    }
    function treeSection(batch,record,base,lo,hi,size,anchor){
      const group=new THREE.Group();
      group.position.copy(anchor);
      function add(g,material,matrix){
        const part=new THREE.InstancedMesh(g,material,1);
        // Keep the batched material variant. Place the single instance via
        // matrixWorld so r128 can cull distant remnants by their real bounds.
        part.matrixAutoUpdate=false;
        const relative=part.matrix.copy(matrix);
        relative.elements[12]-=anchor.x;relative.elements[13]-=anchor.y;relative.elements[14]-=anchor.z;
        part.setMatrixAt(0,new THREE.Matrix4());part.frustumCulled=true;part.raycast=()=>{};
        group.add(part);return part;
      }
      const centre=record.trunk.elements[13]-base,canopy=record.crown.elements[13]-base;
      const body=trunkSlice(batch.detailTrunk,(lo-centre)/size,(Math.min(hi,2*centre)-centre)/size,((lo===0?hi:lo)-centre)/size,lo>0&&hi<2*centre);
      add(body,batch.trunks.material,record.trunk);
      const rank=Math.min(2,graphicsProfile(forestQuality,0).rank);
      for(const source of [record.profiles[rank],record.profiles[2].sprigs]){
        const segment=crownSlice(batch,source,(lo-canopy)/size,(hi-canopy)/size);
        if(!segment)continue;
        const part=add(segment,source===record.profiles[rank]?batch.crowns.material:batch.sprayMaterial,record.crown);
        part.setColorAt(0,record.tint);
      }
      scene.add(group);
      return group;
    }
    function clearSection(group){
      scene.remove(group);
      group.children[0].geometry.dispose();
      for(const part of group.children)if(part.isInstancedMesh){
        if(part.restShape){
          // Release the private position only. Attributes and indices owned
          // by the forest are still used by neighboring trees.
          const g=part.geometry;
          g.setIndex(null);
          for(const name of Object.keys(g.attributes))if(name!=='position')g.deleteAttribute(name);
          g.dispose();
        }
        part.dispose();
      }
    }
    // Only the moving pieces are integrated. Resting wood stays in this
    // hunt's rocket targets, separate from the movement grid.
    const timber=new Set(),falling=[];
    const logMatrix=new THREE.Matrix4(),logVertex=new THREE.Vector3();
    function registerTimber(group,b,r,base,size,lo,hi,flame,stump=false){
      const mesh=group.children[0];
      mesh.geometry.computeBoundingBox();
      const receiver={mesh,transform:new THREE.Matrix4(),kind:'bark'};
      const log=receiver.timber={group,b,r,base,size,lo,hi,stump,box:new THREE.Box3(),flames:flame?[flame]:[]};
      timber.add(receiver);
      updateTimberBounds(log);
      return receiver;
    }
    function updateTimberBounds(log){
      const group=log.group,body=group.children[0];
      group.updateMatrix();
      logMatrix.multiplyMatrices(group.matrix,body.matrix);
      log.box.copy(body.geometry.boundingBox).applyMatrix4(logMatrix);
    }
    function timberHit(ray,range,find){
      let nearest=null;
      for(const receiver of timber){
        if(!ray.intersectsBox(receiver.timber.box))continue;
        const contact=find(ray,receiver,0,range,range);
        if(contact&&contact.hit.distance<=range){
          range=contact.hit.distance;nearest={distance:range,receiver};
        }
      }
      return nearest;
    }

    // Only a flexing branch needs private positions. The draw interval,
    // UVs, indices, tint and rest pose still belong to the shared template.
    function bendBoughs(part,group,side,settling){
      const source=part.restShape||part.geometry;
      const pos=source.attributes.position,rest=pos.array,index=source.index.array;
      const {start,count}=source.drawRange;
      // The generator appends complete limbs in attachment order.
      const first=index[start]*3,end=start+count<index.length?index[start+count]*3:rest.length;
      const e=logMatrix.multiplyMatrices(group.matrix,part.matrix).elements;
      const invX=1/(e[0]**2+e[1]**2+e[2]**2),invY=1/(e[4]**2+e[5]**2+e[6]**2),invZ=1/(e[8]**2+e[9]**2+e[10]**2);
      let dst=part.restShape?part.geometry.attributes.position:null;
      let clearance=Infinity;
      const sx=side.x,sz=side.z;
      for(let j=first;j<end;j+=3){
        const x=rest[j],y=rest[j+1],z=rest[j+2];
        const wy=e[1]*x+e[5]*y+e[9]*z+e[13];
        if(dst){dst.array[j]=x;dst.array[j+1]=y;dst.array[j+2]=z;}
        if(wy>groundCeiling&&!settling)continue;
        const wx=e[0]*x+e[4]*y+e[8]*z+e[12],wz=e[2]*x+e[6]*y+e[10]*z+e[14];
        const gap=wy-groundHeight(wx,wz);
        if(gap>=.24){clearance=Math.min(clearance,gap);continue;}
        if(!dst){
          const g=new THREE.BufferGeometry();
          for(const [key,a] of Object.entries(source.attributes))g.setAttribute(key,a);
          dst=new THREE.BufferAttribute(rest.slice(0,end),3).setUsage(THREE.DynamicDrawUsage);
          g.setAttribute('position',dst);g.setIndex(source.index);g.setDrawRange(start,count);
          g.boundingSphere=source.boundingSphere.clone();g.boundingSphere.radius+=1;
          g.userData=source.userData;
          part.restShape=source;part.geometry=g;
        }
        // The underside folds out to either side of the trunk. Re-sample
        // the actual terrain after spreading, including across slope seams.
        const lateral=(wx-group.position.x)*sx+(wz-group.position.z)*sz;
        const spread=Math.max(0,-gap)*.53*THREE.MathUtils.clamp(lateral*1.6,-1,1);
        const dx=sx*spread,dz=sz*spread;
        const bentGap=.024+.216*.216/(.456-gap);
        clearance=Math.min(clearance,bentGap);
        const dy=groundHeight(wx+dx,wz+dz)+bentGap-wy;
        dst.array[j]=x+(dx*e[0]+dy*e[1]+dz*e[2])*invX;
        dst.array[j+1]=y+(dx*e[4]+dy*e[5]+dz*e[6])*invY;
        dst.array[j+2]=z+(dx*e[8]+dy*e[9]+dz*e[10])*invZ;
      }
      if(dst){
        dst.updateRange.offset=first;dst.updateRange.count=end-first;dst.needsUpdate=true;
      }
      return clearance;
    }
    function seatTimber(log,side,settle=0){
      const {group}=log,body=group.children[0],p=body.geometry.attributes.position;
      group.updateMatrix();
      logMatrix.multiplyMatrices(group.matrix,body.matrix);
      let lift=-Infinity;
      for(let i=0;i<p.count;i++){
        const v=logVertex.fromBufferAttribute(p,i).applyMatrix4(logMatrix);
        lift=Math.max(lift,groundHeight(v.x,v.z)+.012-v.y);
      }
      group.position.y+=Math.max(0,lift);
      updateTimberBounds(log);
      let gap=-lift;
      for(const part of group.children){
        if(part!==body&&part.isInstancedMesh)gap=Math.min(gap,bendBoughs(part,group,side,settle>0));
      }
      // When the supporting limb broke off, settle the unsupported half
      // onto the ground instead of retaining the height of the whole log.
      if(settle>0&&gap>.04){
        group.position.y-=settle*(gap-.04);
        updateTimberBounds(log);
      }
    }
    function fireOnWood(group,point,power){
      const mesh=new THREE.Object3D();
      // r128 worldToLocal uses the last rendered matrix. A new fragment
      // has not had a render pass yet when the explosion creates its fire.
      group.updateWorldMatrix(true,false);
      mesh.position.copy(point);group.worldToLocal(mesh.position);group.add(mesh);
      return {mesh,size:power,timber:true,life:20};
    }
    function strikeTimber(receiver,point,direction,blast){
      if(!timber.has(receiver))return false;
      const {group,b,r,base,size,lo,hi,stump,flames}=receiver.timber;
      const local=group.worldToLocal(point.clone());
      const cut=lo+local.y;
      const trunkTop=2*(r.trunk.elements[13]-base);
      blast.wreck(point,'wood');
      if(stump||Math.min(cut-lo,Math.min(hi,trunkTop)-cut)<.24){
        // A hit on an existing end throws chips without spawning zero-length logs.
        for(const flame of flames)group.remove(flame.mesh);
        blast.forgetPieces(flames);
        flames.length=0;flames.push(fireOnWood(group,point,1.52));blast.ignitePieces(flames);
        return true;
      }
      const along=new THREE.Vector3(0,1,0).applyQuaternion(group.quaternion);
      timber.delete(receiver);
      const oldFlames=flames.map(f=>({fire:f,position:f.mesh.getWorldPosition(new THREE.Vector3()),at:lo+f.mesh.position.y}));
      const fires=[];
      for(const sign of [-1,1]){
        const a=sign<0?lo:cut,c=sign<0?cut:hi;
        const anchor=new THREE.Vector3(r.x,base+a,r.z);
        const piece=treeSection(b,r,base,a,c,size,anchor);
        piece.name='tree-log';
        const start=group.position.clone().addScaledVector(along,a-lo);
        piece.position.copy(start);piece.quaternion.copy(group.quaternion);
        const fire=fireOnWood(piece,point,1.44);fires.push(fire);
        const next=registerTimber(piece,b,r,base,size,a,c,fire);
        for(const {fire:old,position,at} of oldFlames){
          if((at<cut?-1:1)!==sign)continue;
          if(position.distanceToSquared(point)<.25||next.timber.flames.length>=2){blast.forgetPieces([old]);continue;}
          old.mesh.position.copy(piece.worldToLocal(position));piece.add(old.mesh);
          next.timber.flames.push(old);
        }
        // A short impulse separates the two new end faces. Both halves
        // remain independently hittable while travelling and after settling.
        const away=along.clone();away.y=0;
        if(away.lengthSq()<.0001)away.set(1,0,0);
        away.normalize();
        const side=new THREE.Vector3(away.z,0,-away.x);
        const target=start.clone().addScaledVector(away,sign*.40).addScaledVector(side,sign*.21);
        target.x+=direction.x*.27;target.z+=direction.z*.27;
        const length=Math.min(c,trunkTop)-a;
        const floor=groundHeight(target.x,target.z);
        const endY=groundHeight(target.x+away.x*length,target.z+away.z*length);
        const covered=piece.children.some(o=>o.geometry?.userData.forestVolume);
        target.y=floor+(covered?.32:.08)*size;
        const tilt=THREE.MathUtils.clamp((endY-floor+(covered?.16:-.06))/length,-.27,.28);
        const finish=new THREE.Quaternion().setFromAxisAngle(side,Math.acos(tilt));
        // The impact can be rendered before the next simulation tick.
        seatTimber(next.timber,side);
        let age=0;
        falling.push(dt=>{
          if(!timber.has(next))return false;
          const t=Math.min(1,(age+=dt)/.54),ease=t*(2-t);
          piece.position.lerpVectors(start,target,ease);piece.position.y+=1.36*t*(1-t);
          piece.quaternion.copy(group.quaternion).slerp(finish,ease);
          seatTimber(next.timber,side,THREE.MathUtils.smoothstep(t,.5,1));
          return t<1;
        });
      }
      clearSection(group);blast.ignitePieces(fires);
      return true;
    }
    function fellTree(collider,point,direction,blast,isBlocked,onLanding){
      const receiver=collider.impact;
      const b=forestBatches.find(batch=>batch.trunks===receiver.mesh);
      const r=b.records[receiver.index],base=groundHeight(r.x,r.z);
      const size=new THREE.Vector3().setFromMatrixScale(r.trunk).y;
      const height=r.cut??(r.crown.elements[13]-base+b.height*.53*size);
      const cut=point.y-base,origin=new THREE.Vector3(r.x,point.y,r.z);
      // A repeated hit on the end grain rekindles it. It cannot detach
      // another length of wood from the same plane.
      if(r.stump&&height-cut<.045){
        blast.forgetPieces([r.flame]);
        r.flame.mesh.position.subVectors(point,r.stump.position);
        blast.ignitePieces([r.flame]);
        return true;
      }
      const standing=cut>1.35;
      if(r.stump){
        clearSection(r.stump);blast.forgetPieces([r.flame]);
      }else{
        receiver.mesh.setMatrixAt(receiver.index,buried);receiver.mesh.instanceMatrix.needsUpdate=true;
        r.tile.setMatrixAt(r.tileIndex,buried);r.tile.instanceMatrix.needsUpdate=true;
      }
      const lower=treeSection(b,r,base,0,cut,size,origin);
      const upper=treeSection(b,r,base,cut,height,size,origin);
      lower.name='tree-standing';upper.name='tree-falling';
      lower.userData.height=cut;
      r.stump=lower;r.cut=cut;collider.h=point.y;
      // Refine subsequent hits against only the remaining, capped section.
      receiver.section={mesh:lower.children[0],transform:new THREE.Matrix4(),kind:'bark'};
      const bark=lower.children[0].geometry.attributes.position,sides=b.detailTrunk.userData.ringStride-1;
      const centre=new THREE.Vector3(),probeVertex=new THREE.Vector3();
      for(let i=bark.count-sides-1;i<bark.count-1;i++)centre.add(probeVertex.fromBufferAttribute(bark,i));
      centre.multiplyScalar(1/sides).applyMatrix4(r.trunk);
      const radius=Math.max(.045,Math.hypot(point.x-centre.x,point.z-centre.z));
      r.flame=fireOnWood(lower,point,1.9+radius);
      const moving=fireOnWood(upper,point,1.45);
      if(!standing)registerTimber(lower,b,r,base,size,0,cut,r.flame,true);
      const wood=registerTimber(upper,b,r,base,size,cut,height,moving);
      blast.ignitePieces([r.flame,moving]);
      blast.snapTree(centre,radius,r);
      const length=height-cut;
      const away=new THREE.Vector3(direction.x,0,direction.z);
      if(away.lengthSq()<.001)away.set(1,0,0);
      away.normalize().applyAxisAngle(new THREE.Vector3(0,1,0),.33*Math.sin(r.x*9+r.z));
      // Bias the fall toward clear ground near the original direction.
      const candidate=new THREE.Vector3(),probe=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
      let turn=0,best=Infinity;
      for(const angle of [0,.45,-.45,.9,-.9,1.35,-1.35]){
        candidate.copy(away).applyAxisAngle(up,angle);
        let penalty=Math.abs(angle);
        for(let d=2;d<length+1;d+=1.5){
          probe.copy(origin).addScaledVector(candidate,d);
          if(isBlocked(probe,.4))penalty+=2;
        }
        if(penalty<best){best=penalty;turn=angle;}
        if(!best)break;
      }
      away.applyAxisAngle(up,turn);
      const axis=new THREE.Vector3(away.z,0,-away.x);
      const reach=Math.max(.15,length*.68);
      const slide=standing?Math.min(2.7,.76+cut*.26):.58;
      const groundAt=d=>groundHeight(r.x+d*away.x,r.z+d*away.z);
      const startY=groundAt(slide)+radius+.035;
      const cushion=upper.children.some(p=>p.geometry?.userData.forestVolume)?Math.min(length*.24,b.radius*size*.44):.08;
      const top=Math.max(groundAt(slide+reach)+cushion,groundAt(slide+length)+.08);
      const stop=Math.acos(THREE.MathUtils.clamp((top-startY)/reach,-.25,.46));
      const tip=new THREE.Vector3();
      const swing=.32+.32*Math.sqrt(length),drop=Math.sqrt(2*Math.max(0,origin.y-startY)/9.81);
      const time=Math.max(swing,swing*.5+drop);
      let age=0,landed=false;
      function tick(dt){
        if(!timber.has(wood))return false;
        age+=dt;
        const t=Math.min(1,age/time),bounce=Math.max(0,age-time);
        const angle=stop*(.18*t+.82*t*t)-(bounce<.75?.096*Math.abs(Math.sin(bounce*10))*Math.exp(-5*bounce):0);
        const slip=THREE.MathUtils.smoothstep(t,.22,1);
        const fall=Math.max(0,(Math.min(age,time)-swing*.5)/(time-swing*.5));
        const y=origin.y+(startY-origin.y)*fall*fall;
        upper.quaternion.setFromAxisAngle(axis,angle);
        upper.position.copy(origin).addScaledVector(away,slide*slip);
        upper.position.y=y;
        if(angle>.16)seatTimber(wood.timber,axis,THREE.MathUtils.smoothstep(t,.88,1));
        else updateTimberBounds(wood.timber);
        if(t===1&&!landed){
          landed=true;tip.copy(upper.position).addScaledVector(away,reach);
          tip.y=groundHeight(tip.x,tip.z)+.24;
          blast.shakeCrown(tip,Math.min(length,b.radius*size));
          if(onLanding){
            tip.set(0,length,0).applyQuaternion(upper.quaternion).add(upper.position);
            onLanding(upper.position,tip,radius);
          }
        }
        return bounce<.75;
      }
      falling.push(tick);tick(0);
      return standing;
    }
    function updateFallingTrees(dt){
      for(let i=falling.length-1;i>=0;i--)if(!falling[i](dt))falling.splice(i,1);
    }
    function updateForestLOD(x,z,force){
      // The manual preset owns the close model. All passes share transforms.
      if(!force)return;
      const rank=Math.min(2,graphicsProfile(forestQuality,0).rank);
      for(const batch of forestBatches)for(const tile of batch.crownTiles){
        const geometry=tile.userData.crownProfiles[rank];
        if(tile.geometry!==geometry)tile.geometry=geometry;
      }
      if(rootMesh)rootMesh.visible=forestQuality!=='low';
    }
    function updateScenery(force=false){
      const player=getPlayer();if(!player)return;
      const x=player.position.x,z=player.position.z;
      if(!force&&(x-lastSceneryX)**2+(z-lastSceneryZ)**2<.25**2)return;
      lastSceneryX=x;lastSceneryZ=z;
      updateForestLOD(x,z,force);
      field?.detail(x,z,forestQuality,forestLevel);
      if(force&&grassFar)applyGroundCoverQuality();
    }
    function texture(size,kind){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
      const ctx=canvas.getContext('2d'),image=ctx.createImageData(size,size),data=image.data;
      // Periodic noise tiles: organic mottling plus fine detail, no external assets.
      const fields=[8,32,128].map(n=>({n,a:Float32Array.from({length:n*n},vr)}));
      const sample=(field,x,y)=>{
        const n=field.n,u=x/size*n,v=y/size*n,ix=Math.floor(u),iy=Math.floor(v);
        let fx=u-ix,fy=v-iy;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
        const at=(a,b)=>field.a[(b%n)*n+(a%n)];
        return (at(ix,iy)*(1-fx)+at(ix+1,iy)*fx)*(1-fy)+(at(ix,iy+1)*(1-fx)+at(ix+1,iy+1)*fx)*fy;
      };
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const i=(y*size+x)*4;
        const a=sample(fields[0],x,y),b=sample(fields[1],x,y),c=sample(fields[2],x,y);
        const f=vr(),v=kind==='bark'?(.35+.4*b+.16*c+.09*f):(.30+.32*a+.20*b+.12*c+.06*f);
        const streak=kind==='bark'?.78+.22*Math.sin(x*.27+Math.sin(y*.025)*2):1;
        const base=kind==='bark'?[145,129,111]:[116,110,86];
        for(let k=0;k<3;k++)data[i+k]=Math.round(base[k]*v*streak+24);
        data[i+3]=255;
      }
      ctx.putImageData(image,0,0);
      if(kind==='ground'){
        for(let i=0;i<3200;i++){
          const x=vr()*size,y=vr()*size,l=1+vr()*5,a=vr()*Math.PI*2;
          ctx.strokeStyle=i%3===0?'rgba(130,113,72,.25)':'rgba(42,38,25,.22)';
          ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l);ctx.stroke();
        }
      }
      const tex=new THREE.CanvasTexture(canvas);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
      tex.encoding=THREE.sRGBEncoding;tex.anisotropy=4;
      return tex;
    }
    function makeNeedleTexture(){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
      const ctx=canvas.getContext('2d');ctx.lineCap='round';
      const stroke=(x,y,ex,ey,width,color)=>{
        ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(ex,ey);ctx.stroke();
      };
      // Original, irregular conifer silhouette. Paint needles and sprays, not
      // solid triangles; alpha-tested cards retain fine outlines at distance.
      stroke(256,20,256,500,6,'#514a36');
      for(let j=0;j<20;j++){
        const t=(j+1)/21,y=22+t*462;
        const span=20+Math.pow(t,.83)*204;
        for(const side of [-1,1]){
          const endX=256+side*span*(.76+vr()*.25),endY=y+12+vr()*28;
          stroke(256,y,endX,endY,Math.max(1.5,4*t),'#4a4935');
          for(let k=0;k<23;k++){
            const u=(k+.5)/23,bx=256+(endX-256)*u,by=y+(endY-y)*u;
            const size=(8+24*t)*(1-u*.68)*(.8+vr()*.35);
            for(const sign of [-1,1]){
              const ex=bx+side*size*.85,ey=by+sign*size*.7;
              const shade=Math.round(24+vr()*24),green=Math.round(47+vr()*29);
              const col='rgb('+shade+','+green+','+Math.round(shade*.83)+')';
              stroke(bx,by,ex,ey,2.4+vr()*1.8,col);
              for(let n=0;n<6;n++){
                const v=n/6,px=bx+(ex-bx)*v,py=by+(ey-by)*v;
                stroke(px,py,px+side*(4+vr()*7),py+(vr()-.58)*15,1.3+vr()*.8,col);
              }
            }
          }
        }
      }
      const tex=new THREE.CanvasTexture(canvas);tex.encoding=THREE.sRGBEncoding;tex.anisotropy=4;return tex;
    }
    function foliageGeo(radius,height,sides,phase,cardCount=3){
      const vertices=[],uvs=[],indices=[];
      // Three intersecting cards in a single draw call per instanced batch.
      for(let i=0;i<cardCount;i++){
        const a=i*Math.PI/cardCount+phase,x=Math.cos(a)*radius,z=Math.sin(a)*radius,k=vertices.length/3;
        vertices.push(-x,-height*.5,-z,x,-height*.5,z,x,height*.5,z,-x,height*.5,-z);
        uvs.push(0,0,1,0,1,1,0,1);indices.push(k,k+1,k+2,k,k+2,k+3);
      }
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
      geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();return geo;
    }
    function barkMat(color){
      return new THREE.MeshStandardMaterial({color,map:barkTexture,roughness:.96,metalness:0});
    }
    function needleMat(color){return new THREE.MeshLambertMaterial({color,map:needleTexture,alphaTest:.38,side:THREE.DoubleSide});}


    // 2H: render-only geometry. Keep the legacy world-generation random stream
    // intact, including Three r128 UUID allocation and visual placement calls.
    let grassFar=null,rootMesh=null,grassNearBase=null,fernBase=null,grassNearUltra=null,fernUltra=null;
    const bushes=[],groundCoverMeshes=[],grassTiles=[],fernTiles=[];
    const grassTileSize=24;
    let grassCoarse=null;
    const vegColor=new THREE.Color();
    const cellHash=(i,j,salt)=>{let h=Math.imul(i,374761393)^Math.imul(j,668265263)^salt;h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;};
    function geometry(p,idx,uv=null,c=null){
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
      if(uv)g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      if(c)g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
      g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere();return g;
    }
    function trunkGeometry(bottom,top,height,phase,detail){
      const p=[],uv=[],idx=[],sides=detail?10:5,levels=detail?[0,.035,.095,.37,1]:[0,.21,1];
      for(let j=0;j<levels.length;j++){
        const t=levels[j],r=bottom*Math.pow(1-t,1.35)+top*t;
        for(let i=0;i<=sides;i++){
          const a=i/sides*Math.PI*2,k=1+.09*Math.sin(a*3+phase)+(detail?.44*Math.max(0,1-t*15)*(.79+.21*Math.cos(5*a+phase)):0);
          p.push(Math.cos(a)*r*k+Math.sin(phase+t*1.6)*t*t*.20,t*height-height*.5,Math.sin(a)*r*k+Math.cos(phase+t*1.3)*t*t*.13);
          uv.push(i/sides,t*2);
          if(j<levels.length-1&&i<sides){const n=j*(sides+1)+i;idx.push(n,n+sides+1,n+1,n+1,n+sides+1,n+sides+2);}
        }
      }
      const g=geometry(p,idx,uv);
      g.userData.ringStride=sides+1;
      return g;
    }

    // Fine crevices between needles on the solid sprays. One shared,
    // mipmapped ambient-occlusion map; the bare wood samples the clear rim.
    function needleOcclusion(){
      const sheet=document.createElement('canvas');
      sheet.width=128;sheet.height=256;
      const ctx=sheet.getContext('2d');
      ctx.fillStyle='#414141';ctx.fillRect(0,0,128,256);
      for(let j=0;j<3;j++)for(let i=0;i<92;i++){
        const k=i+j*92,side=i%2?1:-1,y=244-i*2.85;
        const x=64+side*cellHash(k,31,9)*15,amount=.51+cellHash(k,70,6)*.49;
        ctx.beginPath();ctx.moveTo(x,y+47);
        ctx.quadraticCurveTo(x+side*11,y+18,x+side*63*amount,y-13-cellHash(k,81,3)*47);
        const l=Math.round(65+cellHash(k,44,21)*187);
        ctx.strokeStyle='rgb('+l+','+l+','+l+')';ctx.lineWidth=3.6-j*1.15;ctx.stroke();
      }
      ctx.fillStyle='#ededed';ctx.fillRect(0,0,7,256);
      return new THREE.CanvasTexture(sheet);
    }

    // The branch skeleton is identical on every preset. Only the number
    // of solid needle clusters changes. Keep each complete limb (even its
    // lowest hanging twigs) in the band of its attachment to the trunk.
    function tieredCrown(batch,kind,phase,detail){
      const {radius,height,detailTrunk}=batch;
      const pine=kind==='pine',young=kind==='young';
      const p=[],idx=[],c=[],bands=[],uv=[];
      const blades=[],tex=[],color=[],faces=[],joins=[],outline=[];
      const V=(x,y,z)=>new THREE.Vector3(x,y,z),up=V(0,1,0);
      let seed=(0x9e3779b9+Math.round(phase*1000))>>>0;
      const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
      const mix=(a,b,t)=>a+(b-a)*t;
      const basis=d=>{
        const u=new THREE.Vector3().crossVectors(d,Math.abs(d.y)>.94?V(1,0,0):up).normalize();
        return [u,new THREE.Vector3().crossVectors(d,u)];
      };
      const vertex=(v,col,k,x=0,y=.5)=>{p.push(v.x,v.y,v.z);c.push(col[0]*k,col[1]*k,col[2]*k);uv.push(x,y);};
      const bark=pine?[.15,.077,.038]:[.105,.068,.039];
      // Coarse bounds per bough, fine segments shared across all instances of this form.
      const boughs=[];
      function rememberTwig(a,b,r){
        if(!boughs.length)return;
        const limb=boughs[boughs.length-1];
        limb.twigs.push({a,b,radiusSq:r*r});limb.bounds.expandByPoint(a).expandByPoint(b);
      }
      let woodSegments=0,needles=0,shoots=0;
      function tube(a,b,r0,r1,sides=4,cap=true){
        if(detail===2)rememberTwig(a,b,(r0+r1)*.5);
        const dir=b.clone().sub(a).normalize(),[u,v]=basis(dir),k=p.length/3;
        for(const [center,rad] of [[a,r0],[b,r1]])for(let i=0;i<sides;i++){
          const ang=i*2*Math.PI/sides;
          vertex(center.clone().addScaledVector(u,Math.cos(ang)*rad).addScaledVector(v,Math.sin(ang)*rad),bark,.84+.19*Math.cos(ang));
        }
        for(let i=0;i<sides;i++){
          const n=(i+1)%sides;idx.push(k+i,k+n,k+sides+i,k+n,k+sides+n,k+sides+i);
        }
        if(cap)for(let i=1;i<sides-1;i++)idx.push(k,k+i+1,k+i,k+sides,k+sides+i,k+sides+i+1);
        woodSegments++;
      }
      function needle(base,direction,len,width,col,light){
        const d=direction.normalize(),[u,v]=basis(d),k=p.length/3;
        for(let i=0;i<3;i++){
          const a=i*2*Math.PI/3;
          vertex(base.clone().addScaledVector(u,Math.cos(a)*width).addScaledVector(v,Math.sin(a)*width),col,light*(.67+.12*i),.08+i*.45,0);
        }
        vertex(base.clone().addScaledVector(d,len),col,light*1.5,.51,1);
        idx.push(k,k+1,k+3,k+1,k+2,k+3,k+2,k,k+3,k+2,k+1,k);
        needles++;
      }
      // Darker older needles at the collar, yellow-green current growth at
      // the tips. Whole sprays share one hue so the layers read at a distance.
      const shade=pine?[.051,.087,.052]:young?[.051,.095,.037]:[.05,.091,.038];
      const sun=pine?[.172,.237,.126]:young?[.202,.28,.086]:[.206,.253,.081];
      function spray(a,b,girth,light,fresh){
        const dir=b.clone().sub(a).normalize(),[u,v]=basis(dir),spin=rnd()*6.28;
        const col=shade.map((n,i)=>mix(n,sun[i],fresh));
        if(detail===2){
          // A folded outer layer on the solid twig; its ridge follows the
          // growing axis and its sides curve back into the inner needles.
          const right=u.clone().multiplyScalar(Math.cos(spin)).addScaledVector(v,Math.sin(spin));
          const lift=new THREE.Vector3().crossVectors(dir,right);
          const mature=spin>(pine?3.47:young?3.16:2.86);
          const length=a.distanceTo(b)+girth*(mature?.29:.235);
          const w=Math.min(length*.50,girth*(mature?.37:.213));
          rememberTwig(a,b,w*.61);
          const k=blades.length/3;
          for(let row=0;row<2;row++)for(let j=-1;j<2;j++){
            const point=a.clone().addScaledVector(dir,length*row)
              .addScaledVector(right,j*w).addScaledVector(lift,j===0?w*.29:-w*.19);
            blades.push(point.x,point.y,point.z);tex.push((mature?.75:.25)+j*.248,row);
            const tone=light*(.52+fresh*.65)*(.67+.48*row);
            if(mature)color.push(tone*(pine?.54:.90),tone*(pine?1.08:1.18),tone*(pine?.94:.56));
            else color.push(tone*(pine?.47:.77),tone*(pine?.48:.55),tone*(pine?1.48:.91));
          }
          faces.push(k,k+1,k+3,k+1,k+4,k+3,k+1,k+2,k+4,k+2,k+5,k+4);
          // Keep the base corners and tip of every spray for the distant skyline.
          outline.push(k,k+2,k+4);
        }
        if(detail!==0)tube(a,b,.010*girth,.003*girth,3,false);
        // Keep the spine and alternate sides visible even on Low. Consume
        // the same local random samples for all quality profiles.
        for(let i=0;i<8;i++){
          const t=(i+.3)/8,angle=spin+i*2.4+rnd()*.27;
          const len=girth*(.149+.086*rnd())*(1-.29*t),w=girth*(.016+.009*rnd())*(1-.22*t);
          const lightAtTip=light*(.63+.58*t)*(.81+.37*rnd());
          if(detail===0?i!==1:detail===1?i!==1&&i!==5:i===2||i===6)continue;
          const d=dir.clone().multiplyScalar(1.02+.5*t).addScaledVector(u,Math.cos(angle)).addScaledVector(v,Math.sin(angle));
          needle(a.clone().lerp(b,t),d,len,w*(detail===0?2.36:detail===1?1.70:1.04),col,lightAtTip);
        }
        needle(a.clone().lerp(b,.83),dir,girth*.19,girth*(detail===0?.033:.017),col,light*1.19);
        shoots++;
      }

      // Anchor every branch to the real, bent trunk. Extend only the wood
      // above the last ring so a high rocket cut leaves no second upright.
      const first=batch.records[0],stride=detailTrunk.userData.ringStride,pos=detailTrunk.attributes.position;
      const offset=(first.trunk.elements[13]-first.crown.elements[13])/first.trunk.elements[5];
      const spine=[];
      for(let j=0;j<pos.count;j+=stride){
        const center=V(0,0,0);
        for(let i=0;i<stride-1;i++)center.add(new THREE.Vector3().fromBufferAttribute(pos,j+i));
        center.multiplyScalar(1/(stride-1));center.y+=offset;spine.push(center);
      }
      const top=spine[spine.length-1],tip=height*(pine?.475:.507);
      for(let i=1;i<=5;i++){
        const t=i/5,lean=pine?.40:.092;
        spine.push(V(top.x+Math.sin(phase+t*2.2)*lean*t,mix(top.y,tip,t),top.z+Math.cos(phase+t*1.4)*lean*t));
      }
      function axis(y){
        let i=1;while(i<spine.length-1&&spine[i].y<y)i++;
        const a=spine[i-1],b=spine[i];
        return a.clone().lerp(b,(y-a.y)/(b.y-a.y));
      }
      const baseY=spine[0].y;
      const liveY=pine?baseY+height*.625:baseY+(young?2.15:2.76);
      const tiers=pine?10:13;
      // Stagger the attachment heights, rather than clipping branches at
      // the cut plane. Sort once so a fracture needs two draw ranges only.
      const limbs=[];
      for(let j=0;j<(pine?15:7);j++){
        const y=mix(baseY+1.12,liveY-.08,(j+rnd())/(pine?15:7));
        limbs.push({y,angle:j*2.4+phase+rnd()*.6,dry:true});
      }
      for(let j=0;j<tiers;j++){
        const t=j/tiers,y=mix(liveY,tip-.08,t);
        const count=pine?(j<3?2:j<7?3:4):j<6?6:j<10?5:4;
        const rotate=phase+j*2.399963+rnd()*.55;
        const size=.84+.26*rnd();
        for(let i=0;i<count;i++){
          const angle=rotate+i*2*Math.PI/count+(rnd()-.5)*.49;
          limbs.push({y:y+(rnd()-.5)*(pine?.54:young?.73:.51),angle,t,size});
        }
      }
      limbs.sort((a,b)=>a.y-b.y);
      let stem=spine.indexOf(top);
      for(const {y,angle,t,size,dry} of limbs){
        const d=V(Math.cos(angle),0,Math.sin(angle)),side=V(-d.z,0,d.x),base=axis(y);
        bands.push({y,start:idx.length});
        if(detail===2){
          joins.push({y,start:faces.length});
          boughs.push({bounds:new THREE.Box3(),twigs:[]});
        }
        if(dry){
          const l=(.16+.44*rnd())*(pine?1.22:1),out=base.clone().addScaledVector(d,l).addScaledVector(up,-l*(.12+.54*rnd()));
          tube(base,out,.030,.009);
          tube(base.clone().lerp(out,.66),out.clone().addScaledVector(side,l*.37).addScaledVector(up,l*.17),.012,.003,3);
          continue;
        }
        while(stem+1<spine.length&&spine[stem].y<=y){
          const n=spine.length-stem-1;
          tube(spine[stem],spine[stem+1],.005+.005*n,.005*n,5);stem++;
        }
        const exposure=.5+.5*Math.cos(angle+phase-.5);
        const envelope=pine?(.79+.23*Math.sin(t*4.9)):(1-t)**(young?.795:.76);
        const len=radius*envelope*size*(.71+.34*rnd()+.16*exposure)*(pine?1.10:young?1.01:1.13);
        const sag=pine?.12:young?.21:.305,down=len*sag*(1-.33*t)*(.74+.45*rnd());
        const lift=pine?(-.21+1.39*rnd())*(1-.53*t):len*(.006+.14*t+.14*rnd()-(young?0:.075));
        const bend=len*(rnd()-.5)*(pine?.79:.27);
        const path=u=>base.clone().addScaledVector(d,len*u).addScaledVector(side,bend*Math.sin(u*2.85))
          .addScaledVector(up,lift*u-down*Math.sin(u*2.32));
        for(let j=0;j<3;j++){
          const thick=len*(pine?.029:.022)+.007;
          tube(path(j/3),path((j+1)/3),thick*(1-j*.30),thick*(.7-j*.30),5);
        }
        const lit=(.77+.34*rnd())*(.93+.26*t+.23*exposure);
        if(pine){
          // Scots pine: exposed crooked scaffold, forked fans at the outer
          // ends and upright tufts. Leave sky between the asymmetric fans.
          for(let k=0;k<8;k++){
            const u=.34+.66*k/7,sign=k%2?1:-1,a=path(u);
            const span=(.22+.22*len)*(.70+.51*rnd())*(1.20-.38*u);
            const end=a.clone().addScaledVector(side,span*sign).addScaledVector(d,span*(.21+.55*rnd())).addScaledVector(up,span*(.09+.43*rnd()));
            tube(a,end,.022,.006);
            for(let f=-1;f<=1;f++){
              const start=a.clone().lerp(end,f===0?.82:.55);
              const sprout=end.clone().addScaledVector(d,f*span*.48).addScaledVector(side,sign*span*rnd()*.43).addScaledVector(up,span*(.05+.31*rnd()));
              spray(start,sprout,.61+span*.80,lit*(.64+.47*u),.10+.47*u+.21*rnd());
            }
          }
        }else{
          // Norway spruce: two broken curtains of secondary twigs. Long
          // downward combs start behind the turned-up terminal shoots.
          const n=t<.50?6:t<.77?5:3;
          for(let k=0;k<n;k++){
            const u=.12+.80*(k+rnd()*.46)/n;
            for(const sign of [-1,1]){
              const a=path(u+sign*.026),span=len*(.36-.21*u)*(.68+.49*rnd());
              const drape=(.16+span*(young?.70:.86))*(.51+.77*rnd())*(1-.53*t);
              const end=a.clone().addScaledVector(d,span*(.55+.34*rnd())).addScaledVector(side,sign*span).addScaledVector(up,-drape*.40+.16*t);
              const tail=end.clone().addScaledVector(d,span*.38).addScaledVector(side,sign*span*.21).addScaledVector(up,-drape*.77);
              const girth=Math.min(1.28,.44+span*1.29);
              const light=lit*(.52+.77*u)*(.88+.21*rnd()),fresh=.08+.29*t+.43*u+.11*rnd();
              spray(a,end,girth,light,fresh);
              if(!young||k%2===0)spray(end,tail,girth*.81,light*.90,fresh*.81);
            }
          }
          for(let j=0;j<4;j++){
            const u=.22+.20*j,a=path(u),end=path(u+.21).addScaledVector(up,.038+.023*j);
            spray(a,end,Math.min(1.08,.31+len*.35),lit*(.62+.19*j),.18+.21*j);
          }
        }
      }
      // The tip and all leader wood live above the breakable trunk.
      const tipBase=axis(tip);
      tube(spine[stem],tipBase,.013,.003);
      for(let i=0;i<6;i++){
        const a=phase+i*2.4,base=axis(tip-i*.078);
        const end=base.clone().add(V(Math.cos(a)*i*.052,.16,Math.sin(a)*i*.052));
        spray(base,end,pine?.84:.32,1.08,.94);
      }
      const g=geometry(p,idx,null,c);
      g.setAttribute('uv2',new THREE.Float32BufferAttribute(uv,2));
      if(detail===2){
        g.sprigs=geometry(blades,faces,tex,color);
        g.outline=new THREE.Uint16BufferAttribute(outline,1);
        g.sprigs.userData.bands=joins;
        g.sprigs.computeBoundingBox();
      }
      g.userData={forestVolume:true,kind,bands,woodSegments,needles,shoots,triangles:idx.length/3};
      if(detail===2){
        for(const limb of boughs)limb.bounds.expandByScalar(.24);
        g.userData.boughs=boughs;
      }
      return g;
    }
    function createCrownTiles(batch,batchIndex){
      // Three.js r128 culls by the geometry bounding sphere. Each tile has
      // one immutable wrapper per preset, sharing the corresponding base
      // attributes/index across all tiles, and a single instance buffer.
      const size=40,tiles=new Map();
      for(const rec of batch.records){
        const tx=Math.floor(rec.x/size),tz=Math.floor(rec.z/size),key=rec.form+','+tx+','+tz;
        if(!tiles.has(key))tiles.set(key,{x:(tx+.5)*size,z:(tz+.5)*size,records:[]});
        tiles.get(key).records.push(rec);
      }
      batch.crownTiles=[];
      let i=0;
      for(const tile of tiles.values()){
        const bases=tile.records[0].profiles;
        const extent=new THREE.Box3();
        const wrap=base=>{
          const g=new THREE.BufferGeometry();
          for(const [name,attribute] of Object.entries(base.attributes))g.setAttribute(name,attribute);
          g.setIndex(base.index);g.userData=base.userData;return g;
        };
        const profiles=bases.map(wrap);
        const outer=wrap(bases[2].sprigs);
        const m=new THREE.InstancedMesh(profiles[2],batch.crowns.material,tile.records.length);
        m.userData.crownProfiles=profiles;
        m.name='forest-crown-near-'+batchIndex+'-'+i++;m.position.set(tile.x,0,tile.z);
        m.frustumCulled=true;m.raycast=()=>{};
        const bounds=new THREE.Box3();
        for(const g of bases)bounds.union(g.boundingBox);
        bounds.union(bases[2].sprigs.boundingBox);
        const box=new THREE.Box3();
        for(let j=0;j<tile.records.length;j++){
          tile.records[j].tile=m;tile.records[j].tileIndex=j;
          tile.records[j].crownBox=bounds.clone().applyMatrix4(tile.records[j].crown);
          tile.records[j].crownInverse=tile.records[j].crown.clone().invert();
          const mat=tile.records[j].crown.clone(),e=mat.elements;
          e[12]-=tile.x;e[14]-=tile.z;m.setMatrixAt(j,mat);m.setColorAt(j,tile.records[j].tint);
          extent.union(box.copy(bounds).applyMatrix4(mat));
        }
        // Keep a tight bound for sparse edge sectors and all presets.
        const sphere=extent.getBoundingSphere(new THREE.Sphere());
        sphere.radius+=.35;
        for(const g of profiles)g.boundingSphere=sphere;
        outer.boundingSphere=sphere;
        // All passes share the transform buffer. Felling a tree hides every version.
        const tips=new THREE.InstancedMesh(outer,batch.sprayMaterial,m.count);
        const distant=new THREE.InstancedMesh(profiles[0],m.material,m.count);
        const outline=wrap(bases[2].sprigs);
        outline.setIndex(bases[2].outline);outline.boundingSphere=sphere;
        const skyline=new THREE.InstancedMesh(outline,batch.solidMat,m.count);
        skyline.name='forest-skyline';
        for(const pass of [tips,distant,skyline]){
          pass.instanceMatrix=m.instanceMatrix;pass.instanceColor=m.instanceColor;
          pass.frustumCulled=true;pass.raycast=()=>{};m.add(pass);
        }
        distant.layers.mask=skyline.layers.mask=0;
        crownRange.push({mesh:m,tips,distant,skyline,thin:false,far:false,x:m.position.x+sphere.center.x,
          z:m.position.z+sphere.center.z,radius:sphere.radius});
        m.instanceMatrix.needsUpdate=true;scene.add(m);canopyMeshes.push(m);batch.crownTiles.push(m);
      }
      scene.remove(batch.crowns);batch.crowns.visible=false;
      batch.far.count=0;batch.far.visible=false;
    }
    const wood=globalThis.ForestHunter.assets.woodland;
    let habitat=null;
    const windLeaves=[],coverRange=[],crownRange=[];
    function woodlandFloor(){
      habitat=wood.habitat(THREE,CFG.worldSize,site,groundHeight);
      terrainDetail.attachHabitat(habitat,renderer.capabilities.maxTextures);
      const species=new Map(),rand=wood.hash;
      function plant(name,x,z,s,angle){
        const rush=name==='rush';
        if(Math.max(Math.abs(x),Math.abs(z))>CFG.worldSize/2+(rush?18:-1)||
           shopFootprint(x,z)||habitat.at(x,z,2)>.14)return;
        if(!species.has(name))species.set(name,[]);
        const list=species.get(name);
        list.push({x,z,s,angle});
        const r=name==='cones'?.22:name==='snag'?.95:.73;
        if(!rush)habitat.stamp(x,z,r*s,.58,name==='cones'?0:.64);
      }
      field.dress(habitat,plant);
      // Fireweed patches on the sunny margins of clearings.
      for(let i=0;i<420;i++){
        const x=(rand(i,0,67)-.5)*(CFG.worldSize-20),z=(rand(i,0,68)-.5)*(CFG.worldSize-20);
        if(Math.max(Math.abs(x),Math.abs(z))<CFG.coreSize/2||fieldReserved(x,z,2))continue;
        for(let j=0;j<6;j++){
          const a=rand(i,j,69)*Math.PI*2;
          plant('fireweed',x+j*.48*Math.cos(a),z+j*.36*Math.sin(a),.58+.57*rand(i,j,70),a);
        }
      }
      // Clumps on damp sand, with gaps between the reed beds.
      for(let side=0;side<4;side++)for(let i=-38;i<=38;i++){
        if(rand(i,side,78)<.45)continue;
        for(let j=0;j<11;j++){
          const u=10*i+j*.47,v=(side<2?1:-1)*(CFG.worldSize/2+6+rand(i,j,79)*8);
          const x=side%2?u:v,z=side%2?v:u,h=groundHeight(x,z);
          if(h<globalThis.ForestHunter.game.SEA_LEVEL+.045||h>-.64||isBlocked({x,z},.37))continue;
          plant('rush',x,z,.71+.57*rand(i,j,91),j*2.4);
        }
      }
      // The starting clearing stays traversable. Its low side groups are placed
      // by the same method as the plant communities along the woodland edge.
      for(const [x,z,k] of [[-2.15,-6.47,1],[9.12,-3.01,-1],[-7.55,-13.7,1],[8.95,-18.95,-1]]){
        habitat.stamp(x,z,2.1,.29,.88);
        plant('mossRock',x,z,.98,1.8);
        plant('mossRock',x+.49*k,z+.04,.52,.79);
        plant('bilberry',x-.71*k,z-.22,1.38,1.6);
        plant('bilberry',x-.96*k,z+.18,.79,3.8);
        plant('lingonberry',x+.49*k,z-.32,.82,2.5);
        plant('cones',x+.33*k,z+.58,.85,1.4);
      }
      for(const batch of forestBatches)for(const rec of batch.records){
        const {x,z}=rec,ix=Math.round(x*11),iz=Math.round(z*11);
        const scale=Math.hypot(rec.trunk.elements[0],rec.trunk.elements[2]);
        // Soft occlusion in the litter and at the roots; no extra floor pass.
        habitat.stamp(x,z,(rec.form==='pine'?2.8:3.58)*scale,.42,.89);
        habitat.stamp(x+rand(ix,iz,91)*2-1,z+rand(ix,iz,63)*2-1,2.75,.22,.85);
        habitat.stamp(x,z,1.58*scale,.71);
        for(let arm=0;arm<5;arm++){
          const az=arm*2.399963+rand(ix,iz,108),r=scale*(.78+.72*rand(ix+arm,iz,419));
          habitat.stamp(x+Math.cos(az)*r,z+Math.sin(az)*r,1.25*scale,.21);
        }
        const a=rand(ix,iz,381)*Math.PI*2;
        const nearby=(kind,r,offset,s)=>plant(kind,x+Math.cos(a+offset)*r,z+Math.sin(a+offset)*r,s,a);
        const seed=rand(ix,iz,165);
        if(seed<.47)nearby(seed<.26?'bilberry':'lingonberry',1.68,0,.68+.46*rand(ix,iz,63));
        if(seed>.89)nearby('spruce',2.45,.84,.59+.47*rand(ix,iz,75));
        if(seed>.58&&seed<.73)nearby('juniper',2.13,.53,.9);
        if(rand(ix,iz,28)<.47)nearby('cones',1.14,1.5,.87);
        if(rand(ix,iz,64)<.48)nearby('mossRock',1.72,-.6,.52+rand(ix,iz,33)*.57);
        if(rand(ix,iz,94)<.19)nearby(seed<.5?'snag':'stump',1.52,2.5,.68+rand(ix,iz,36)*.38);
      }
      for(const name of ['forest-rocks','forest-boulders']){
        const m=scene.getObjectByName(name);
        if(!m)continue;
        for(let i=0;i<m.count;i++){
          m.getMatrixAt(i,forestDummy.matrix);
          const e=forestDummy.matrix.elements;
          habitat.stamp(e[12],e[14],Math.max(.5,Math.hypot(e[0],e[1],e[2])*1.72),.49,.81);
        }
      }
      for(const [name,items] of species){
        const g=wood.specimen(THREE,name);
        const foliage=['spruce','juniper','bilberry','lingonberry','rush','fireweed'].includes(name);
        const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
        if(['mossRock','stump','snag'].includes(name)){
          const p=g.attributes.position,c=g.attributes.color,uv=[];
          for(let j=0;j<p.count;j++){
            const x=p.getX(j),y=p.getY(j),z=p.getZ(j);
            uv.push(x*.67+z*.12+y*.41,z*.67-y*.51);
            c.setXYZ(j,.31+3.25*c.getX(j),.29+3.21*c.getY(j),.31+3.32*c.getZ(j));
          }
          g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
          globalThis.ForestHunter.assets.bindSurface(THREE,mat,name==='mossRock'?'stone':'bark',{wet:.76});
        }
        if(foliage)windLeaves.push(mat);
        const sectors=new Map();
        for(const rec of items){
          const key=Math.floor(rec.x/96)+','+Math.floor(rec.z/96);
          if(!sectors.has(key))sectors.set(key,[]);
          sectors.get(key).push(rec);
        }
        for(const [key,sector] of sectors){
          const [tx,tz]=key.split(',').map(Number),cx=(tx+.5)*96,cz=(tz+.5)*96;
          const tile=new THREE.BufferGeometry();
          for(const [attribute,buffer] of Object.entries(g.attributes))tile.setAttribute(attribute,buffer);
          tile.setIndex(g.index);
          const m=new THREE.InstancedMesh(tile,mat,sector.length);
          m.name='woodland-'+name+'-'+key;m.position.set(cx,0,cz);
          m.frustumCulled=true;m.raycast=()=>{};
          let extent=0;
          for(const [i,{x,z,s,angle}] of sector.entries()){
            forestDummy.position.set(x-cx,groundHeight(x,z)-.014,z-cz);
            forestDummy.scale.setScalar(s);forestDummy.rotation.set(0,angle,0);forestDummy.updateMatrix();
            m.setMatrixAt(i,forestDummy.matrix);
            const l=.72+rand(i,Math.floor(z),49)*.35;
            m.setColorAt(i,vegColor.setRGB(l,l,l*.97));
            extent=Math.max(extent,Math.hypot(x-cx,z-cz,forestDummy.position.y)+3);
          }
          tile.boundingSphere=new THREE.Sphere(new THREE.Vector3(),extent);
          scene.add(m);
          if(foliage&&name!=='fireweed')indexShrubs(m,name==='juniper'?.72:.49);
          coverRange.push({mesh:m,radius:extent,solid:!foliage&&name!=='cones'});
        }
      }
    }

    function selectCrowns(camera,main=false){
      const p=camera.getWorldPosition(coverEye);
      // Fog-coloured trees still silhouette against the sky. Never drop a crown
      // independently of its trunk. Only distance and magnification select detail.
      const zoom=Math.max(1,camera.projectionMatrix.elements[5]/1.303);
      for(const tile of crownRange){
        const {mesh,tips,distant,skyline,x,z,radius}=tile;
        const d2=(x-p.x)**2+(z-p.z)**2;
        // The lens renders first. Only the main view owns the 12 m hysteresis.
        const thin=d2>(110*zoom+radius+(main&&!tile.thin?12:0))**2;
        const far=d2>(165*zoom+radius+(main&&!tile.far?12:0))**2;
        if(main){tile.thin=thin;tile.far=far;}
        mesh.layers.mask=thin?0:1;
        distant.layers.mask=thin&&!far?1:0;
        tips.layers.mask=far?0:1;
        skyline.layers.mask=far?1:0;
      }
      return p;
    }
    function cullWoodland(camera){
      const p=selectCrowns(camera,true),dir=camera.getWorldDirection(coverForward);
      const fogRange=2.65/scene.fog.density;
      for(const {mesh,radius,grass} of coverRange){
        const dx=mesh.position.x-p.x,dz=mesh.position.z-p.z;
        // Three's fog uses view-space depth, including at the screen edges.
        // Grass also has a radial fade independent of the current weather.
        const depth=dx*dir.x+(mesh.position.y-p.y)*dir.y+dz*dir.z;
        mesh.layers.mask=depth< -radius||depth>fogRange+radius||(grass&&dx*dx+dz*dz>(86+radius)**2)?0:1;
      }
    }
    const coverEye=new THREE.Vector3(),coverForward=new THREE.Vector3();

    function rootGeometry(){
      const p=[],uv=[],idx=[];
      // Four irregular flared root arms, two smaller offshoots. Tips buried.
      for(let j=0;j<6;j++){
        const a=j*2.399963,dx=Math.cos(a),dz=Math.sin(a),len=j<4?1.14+.24*Math.sin(j*4):.76,k=p.length/3;
        const sides=6;
        for(let i=0;i<4;i++){
          const t=i/3,r=.19+len*t,y=.29-.42*t,rad=.174*(1-t)+.016,bend=.24*Math.sin(t*4+j)*t;
          for(let s=0;s<=sides;s++){
            const angle=s/sides*Math.PI*2,w=Math.cos(angle)*rad;
            p.push(dx*r-dz*(bend+w),y+Math.sin(angle)*rad,dz*r+dx*(bend+w));uv.push(s/sides,t);
            if(i<3&&s<sides){const n=k+i*(sides+1)+s;idx.push(n,n+sides+1,n+1,n+1,n+sides+1,n+sides+2);}
          }
        }
      }
      return geometry(p,idx,uv);
    }
    function replaceGeometry(mesh,g){const old=mesh.geometry;mesh.geometry=g;old.dispose();}
    function upgradeVegetation(){
      const original=Math.random;let seed=0x291e57ac;
      Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
      try{
        let total=0;
        const occlusion=needleOcclusion();
        const image=globalThis.ForestHunter.assets.coniferShoot;
        const shootMap=new THREE.Texture(image);
        shootMap.encoding=THREE.sRGBEncoding;
        if(image.complete&&image.naturalWidth)shootMap.needsUpdate=true;
        else image.addEventListener('load',()=>{shootMap.needsUpdate=true;},{once:true});
        const sprayMaterial=new THREE.MeshLambertMaterial({vertexColors:true,map:shootMap,alphaTest:.21,side:THREE.DoubleSide});
        // Thin needles share pixel samples with the sky. Retain the cutout
        // for single-sample targets, soften its edge on MSAA targets.
        sprayMaterial.alphaToCoverage=true;
        sprayMaterial.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`
            diffuseColor.a=smoothstep(.055,.48,diffuseColor.a);
            #include <alphatest_fragment>
          `);
        };
        globalThis.ForestHunter.assets.bindWetSurface(sprayMaterial,.55);
        for(const [i,b] of forestBatches.entries()){
          const par=b.trunks.geometry.parameters;
          b.detailTrunk=trunkGeometry(par.radiusBottom,.028,par.height,i*1.7,true);
          b.coarseTrunk=trunkGeometry(par.radiusBottom,par.radiusTop,par.height,i*1.7,false);
          replaceGeometry(b.trunks,b.detailTrunk);
          const forms=new Map();
          for(const rec of b.records){
            if(!forms.has(rec.form)){
              const phase=i*.9+(rec.form===b.kind?0:3.91);
              const profiles=[0,1,2].map(detail=>{
                const g=tieredCrown(b,rec.form,phase,detail);g.computeBoundingBox();return g;
              });
              // The shop approach reserves 5.5 m from the nearest trunk.
              // Include the longest shoot on either axis and every preset.
              let radiusSq=0;
              for(const g of [...profiles,profiles[2].sprigs]){
                const p=g.attributes.position;
                for(let j=0;j<p.count;j++)radiusSq=Math.max(radiusSq,p.getX(j)**2+p.getZ(j)**2);
              }
              forms.set(rec.form,{profiles,radius:Math.sqrt(radiusSq)});
            }
            const {profiles,radius}=forms.get(rec.form);
            rec.profiles=profiles;
            const scale=new THREE.Vector3().setFromMatrixScale(rec.crown);
            const factor=5.4/(radius*Math.max(scale.x,scale.z));
            if(factor<1)rec.crown.scale(new THREE.Vector3(factor,1,factor));
          }
          b.crownProfiles=Array.from(forms.values()).flatMap(f=>f.profiles);
          if(b.crownProfiles.length)replaceGeometry(b.crowns,b.crownProfiles[2]);
          b.sprayMaterial=sprayMaterial;
          b.solidMat.side=THREE.DoubleSide;
          b.farCardMaterial=b.crowns.material;
          b.crowns.material=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,aoMap:occlusion,side:THREE.FrontSide});
          // Crossed mid/far cards are orientation-stable (no billboard rotation).
          b.billboard.dispose();b.billboard=foliageGeo(b.radius,b.height,8,i*.7,2);
          b.trunks.name='forest-trunks-'+i;b.crowns.name='forest-crown-near-'+i;b.far.name='forest-crown-far-'+i;
          createCrownTiles(b,i);total+=b.records.length;
        }
        rootMesh=new THREE.InstancedMesh(rootGeometry(),forestBatches[0].trunks.material,total);
        rootMesh.name='forest-roots';rootMesh.frustumCulled=false;rootMesh.count=0;rootMesh.raycast=()=>{};
        let roots=0;
        for(const b of forestBatches)for(const rec of b.records){
          forestDummy.matrix.copy(rec.trunk);
          forestDummy.matrix.elements[13]=groundHeight(rec.x,rec.z);
          rec.rootIndex=roots;rootMesh.setMatrixAt(roots++,forestDummy.matrix);
        }
        rootMesh.count=roots;rootMesh.instanceMatrix.needsUpdate=true;scene.add(rootMesh);
        woodlandFloor();
        replaceGeometry(grassMesh,wood.clump(THREE,geometry,1));grassNearBase=grassMesh.geometry;grassMesh.name='forest-grass-near';
        wood.dressGrass(THREE,grassMesh.material);
        grassFar=new THREE.InstancedMesh(wood.clump(THREE,geometry,2),grassMesh.material,VISUAL_MAX.grass);
        grassFar.name='forest-grass-far';grassFar.frustumCulled=false;
        grassFar.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        for(let i=0;i<VISUAL_MAX.grass;i++)grassFar.setColorAt(i,vegColor.setRGB(1,1,1));
        grassFar.count=0;scene.add(grassFar);
        grassMesh.count=0;grassMesh.visible=false;grassFar.visible=false;
        createGrassTiles();
        replaceGeometry(fernMesh,wood.specimen(THREE,'fern'));fernBase=fernMesh.geometry;fernMesh.name='forest-ferns';groundCoverMeshes.push(grassMesh,grassFar,fernMesh);
        for(const m of groundCoverMeshes){m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.instanceColor.setUsage(THREE.DynamicDrawUsage);}
        fernMesh.material.vertexColors=true;fernMesh.material.color.setHex(0xffffff);fernMesh.frustumCulled=false;
        fernMesh.count=0;fernMesh.visible=false;createFernTiles();
        // Bushes keep the original positions but use clusters of pointed leaves
        // and sit on the actual height field.
        for(const [i,b] of bushes.entries()){
          const m=b.im,g=wood.specimen(THREE,['lingonberry','juniper','bilberry'][i]);
          b.records=[];m.material.color.setRGB(1,1,1);g.scale(.94,1.27,.94);
          replaceGeometry(m,g);m.material.vertexColors=true;m.material.side=THREE.DoubleSide;
          m.name='forest-shrubs-'+i;
          for(let j=0;j<m.count;j++){
            m.getMatrixAt(j,forestDummy.matrix);
            const e=forestDummy.matrix.elements;e[13]=groundHeight(e[12],e[14])-.015;
            habitat.stamp(e[12],e[14],.82,.52,.7);
            if(shopFootprint(e[12],e[14])||habitat.at(e[12],e[14],2)>.4){forestDummy.matrix.scale(new THREE.Vector3(0,0,0));}
            m.setMatrixAt(j,forestDummy.matrix);
            b.records.push(forestDummy.matrix.clone());
          }
          indexShrubs(m,b.s);
          m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.frustumCulled=false;
          m.instanceMatrix.needsUpdate=true;
        }
      }finally{Math.random=original;}
    }
    // 2I: material-only upgrade after all legacy placement RNG has run.
    function upgradeSurfaceMaterials(){
      const assets=globalThis.ForestHunter.assets,bind=(m,k,o)=>assets.bindSurface(THREE,m,k,o);
      const tint=(g,kind)=>{
        const p=g.attributes.position,uv=g.attributes.uv,c=[];
        for(let i=0;i<p.count;i++){
          const root=kind==='root',a=uv.getX(i)*Math.PI*2,t=root?0:uv.getY(i)*.5;
          const moss=(root?.94:Math.max(0,1-t*6.4))*(.60+.28*Math.sin(3*a+t*31)+.12*Math.cos(7*a));
          const amber=kind==='pine'?THREE.MathUtils.smoothstep(t,.16,.68):0;
          const shade=(.87+.12*Math.sin(a*4+t*19)+.05*Math.cos(a*7))*(1-.18*moss);
          c.push(shade*(1-.59*moss+1.12*amber),shade*(1+.29*moss+.24*amber),shade*(1-.63*moss-.13*amber));
        }
        g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
      };
      for(const b of forestBatches){
        tint(b.detailTrunk,b.kind);tint(b.coarseTrunk,b.kind);
        const m=b.trunks.material;m.color.setRGB(.75,.77,.71);m.vertexColors=true;bind(m,'bark',{normalScale:.91,wet:1});
        // Opaque vertex-colored 3D needles and branches retain depth writes.
        for(const leaf of [b.crowns.material,b.farCardMaterial]){
          leaf.color.multiply(new THREE.Color(.74,.67,.58));leaf.emissive.setHex(0x222e1b);leaf.emissiveIntensity=.024;assets.bindWetSurface(leaf,.55);
        }
      }
      tint(rootMesh.geometry,'root');
      for(const name of ['forest-boulders','forest-rocks']){
        const mesh=scene.getObjectByName(name);if(!mesh)continue;
        if(!mesh.geometry.attributes.uv){
          const p=mesh.geometry.attributes.position,uv=[];
          for(let i=0;i<p.count;i++)uv.push(p.getX(i)*.65+p.getY(i)*.39,p.getZ(i)*.65+p.getY(i)*.47);
          mesh.geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        }
        mesh.material.color.setRGB(1.02,1.07,1.02);bind(mesh.material,'stone',{normalScale:.53,wet:1});
      }
      for(const m of new Set([grassMesh.material,fernMesh.material,...bushes.map(b=>b.im.material),...windLeaves])){
        m.emissive.setHex(0x24301a);m.emissiveIntensity=.016;assets.bindWetSurface(m,.45);
      }
    }

    // Populate the entire playable world once. Walking never changes a
    // tuft's transform, geometry or membership.
    function grassTileBounds(g){
      g.boundingSphere=new THREE.Sphere(new THREE.Vector3(),Math.hypot(grassTileSize/2+1,grassTileSize/2+1,10));
    }
    // Only the segment already travelled by a live bullet may disturb foliage.
    // Narrow phase intersects actual grass cards and checks the alpha mask in their atlas.
    const leafRay=new THREE.Raycaster(),leafHits=[],leafMatrix=new THREE.Matrix4();
    const leafPoint=new THREE.Vector3(),leafEnd=new THREE.Vector3(),leafOrigin=new THREE.Vector3();
    let leafProxy,grassAlpha;
    function bladeVisible(uv,matrix){
      if(!grassAlpha){
        const c=grassMesh.material.map.image;
        grassAlpha=c.getContext('2d').getImageData(0,0,c.width,c.height);
      }
      const {width,height,data}=grassAlpha;
      const n=Math.floor(15.7*Math.abs(matrix[12])+6.8*Math.abs(matrix[14]))%4;
      let u=uv.x,v=uv.y;
      if(u>.02||v<.96){
        u=(u+(n%2)*.5)%1;v=(v+(n>>1)*.5)%1;
        if(u>.5&&v>.5&&Math.abs(matrix[5])<.865)u-=.5;
        if(n>1)u=Math.floor(u*2)*.5+.5-u%.5;
      }
      return data[4*(Math.floor(u*width)+width*Math.floor((1-v)*height))+3]>38;
    }
    // Fixed positions, live instance heights. A blast can remove a bush after indexing.
    const shrubCells=new Map();
    function indexShrubs(mesh,radius){
      const a=mesh.instanceMatrix.array;
      for(let j=12;j<mesh.count*16;j+=16){
        if(!a[j-7])continue;
        const x=mesh.position.x+a[j],z=mesh.position.z+a[j+2];
        const r=Math.min(1.25,.25+radius*Math.hypot(a[j-12],a[j-10]));
        const item={x,z,a,j,r2:r*r};
        for(let i=Math.floor((x-r)/5);i<=Math.floor((x+r)/5);i++)
          for(let k=Math.floor((z-r)/5);k<=Math.floor((z+r)/5);k++){
            const id=i*1024+k;
            if(!shrubCells.has(id))shrubCells.set(id,[]);
            shrubCells.get(id).push(item);
          }
      }
    }
    function inShrub(x,z){
      const cell=shrubCells.get(Math.floor(x/5)*1024+Math.floor(z/5));
      if(cell)for(const b of cell)
        if((x-b.x)**2+(z-b.z)**2<b.r2&&b.a[b.j+1]>-90&&b.a[b.j-7]>.04)return true;
      return false;
    }
    function foliageContact(ray,start,length){
      if(start>80||length<.00001)return;
      ray.at(start,leafOrigin);ray.at(start+length,leafEnd);
      leafRay.set(leafOrigin,ray.direction);leafRay.far=length;
      const x0=Math.min(leafOrigin.x,leafEnd.x),x1=Math.max(leafOrigin.x,leafEnd.x);
      const z0=Math.min(leafOrigin.z,leafEnd.z),z1=Math.max(leafOrigin.z,leafEnd.z);
      const y0=Math.min(leafOrigin.y,leafEnd.y),y1=Math.max(leafOrigin.y,leafEnd.y);
      let kind;
      for(const {mesh,x,z} of grassTiles){
        if(!mesh.visible||!mesh.layers.mask||x<x0-14||x>x1+14||z<z0-14||z>z1+14)continue;
        const a=mesh.instanceMatrix.array;
        for(let i=0;i<mesh.count;i++){
          const j=i*16,py=a[j+13],h=a[j+5];
          if(py< -90||y0>py+.79*h||y1<py)continue;
          const px=x+a[j+12],pz=z+a[j+14];
          if(px<x0-1||px>x1+1||pz<z0-1||pz>z1+1)continue;
          leafPoint.set(px,py+.39*h,pz);
          if(leafRay.ray.distanceSqToPoint(leafPoint)>.38*(a[j]**2+a[j+2]**2)+.17*h*h)continue;
          mesh.getMatrixAt(i,leafMatrix);
          leafProxy??=new THREE.Mesh(mesh.geometry,mesh.material);
          leafProxy.geometry=mesh.geometry;leafProxy.material=mesh.material;
          leafProxy.matrixWorld.copy(leafMatrix);leafProxy.matrixWorld.elements[12]+=x;leafProxy.matrixWorld.elements[14]+=z;
          leafHits.length=0;leafProxy.raycast(leafRay,leafHits);
          for(const hit of leafHits)if(hit.distance<=leafRay.far&&bladeVisible(hit.uv,leafMatrix.elements)&&!weather.clipped('grass',hit.point)){
            leafRay.far=hit.distance;kind='grass';
          }
        }
      }
      for(const batch of forestBatches)for(const rec of batch.records){
        if(rec.stump||!rec.tile?.visible||rec.x<x0-5.5||rec.x>x1+5.5||rec.z<z0-5.5||rec.z>z1+5.5)continue;
        if(!rec.crownBox?.intersectsBox(leafBounds.set(leafOrigin,leafOrigin).expandByPoint(leafEnd)))continue;
        localShot.copy(leafRay.ray).applyMatrix4(rec.crownInverse);
        for(const limb of rec.profiles[2].userData.boughs){
          if(!localShot.intersectsBox(limb.bounds))continue;
          for(const twig of limb.twigs){
            if(localShot.distanceSqToSegment(twig.a,twig.b,leafPoint)>twig.radiusSq)continue;
            const distance=leafPoint.applyMatrix4(rec.crown).distanceTo(leafOrigin);
            if(distance<leafRay.far&&!weather.clipped('branch',leafPoint)){leafRay.far=distance;kind='branch';}
          }
        }
      }
      if(kind)return {kind,distance:start+leafRay.far,point:leafRay.ray.at(leafRay.far,new THREE.Vector3())};
    }
    const localShot=new THREE.Ray(),leafBounds=new THREE.Box3();
    function createGrassTiles(){
      const grid=.83,half=CFG.worldSize/2+8,tiles=new Map();
      const {sandDistance,SEA_LEVEL}=globalThis.ForestHunter.game;
      const rand=wood.hash;
      grassCoarse=wood.clump(THREE,geometry,0);
      for(const g of [grassNearBase,grassFar.geometry,grassCoarse])grassTileBounds(g);
      for(let iz=Math.floor(-half/grid);iz<=Math.floor(half/grid);iz++){
        for(let ix=Math.floor(-half/grid);ix<=Math.floor(half/grid);ix++){
          const px=(ix+rand(ix,iz,17))*grid,pz=(iz+rand(ix,iz,29))*grid;
          if(Math.abs(px)>half||Math.abs(pz)>half||shopFootprint(px,pz))continue;
          const bank=Math.max(Math.abs(px),Math.abs(pz))-CFG.worldSize/2;
          let dune=0;
          if(bank>0){
            const distance=sandDistance(px,pz,CFG.worldSize/2);
            dune=wood.smooth(-2.2,2.4,distance+1.6*(wood.noise(px*.53,pz*.53,223)-.5))*wood.smooth(0,1.8,bank);
            if(rand(ix,iz,254)<dune||groundHeight(px,pz)<SEA_LEVEL+.44)continue;
          }
          const trail=habitat.at(px,pz,2),duff=habitat.at(px,pz,0),growth=habitat.at(px,pz,1);
          const edge=wood.smooth(.12,.74,trail),shade=wood.smooth(.24,.96,duff);
          const v=rand(ix,iz,11),patch=wood.smooth(.24,.82,growth);
          if(edge>.84||v<.023+.40*(1-patch)+.54*shade+.39*edge)continue;
          const tx=Math.floor(px/grassTileSize),tz=Math.floor(pz/grassTileSize),key=tx+','+tz;
          if(!tiles.has(key))tiles.set(key,{tx,tz,records:[]});
          const dry=rand(ix,iz,93)*.56+(1-patch)*.44;
          const width=(.86+rand(ix,iz,19)*.78)*(.98+.19*patch)*(1-.68*edge);
          // Short ground cover between the larger tussocks. Keep the highest
          // panicles sparse so silhouettes at boar height remain readable.
          const height=(.24+patch*.39+Math.pow(rand(ix,iz,47),1.55)*.60)*(1-.78*edge)*(1-shade*.39)*(1-.48*dune);
          tiles.get(key).records.push({ix,iz,px,pz,dry,width,height,order:rand(ix,iz,151)});
          habitat.stamp(px,pz,width*.48,.47*height);
        }
      }
      for(const {tx,tz,records} of tiles.values()){
        const x=(tx+.5)*grassTileSize,z=(tz+.5)*grassTileSize;
        const mesh=new THREE.InstancedMesh(grassCoarse,grassMesh.material,records.length);
        mesh.name='forest-grass-tile-'+tx+','+tz;mesh.position.set(x,0,z);
        mesh.raycast=()=>{};mesh.frustumCulled=true;
        records.sort((a,b)=>a.order-b.order);
        for(let i=0;i<records.length;i++){
          const {ix,iz,px,pz,width,height,dry}=records[i];
          forestDummy.position.set(px-x,groundHeight(px,pz)-.015,pz-z);
          forestDummy.scale.set(width,height,width);
          forestDummy.rotation.set(0,rand(ix,iz,37)*Math.PI*2,0);forestDummy.updateMatrix();
          mesh.setMatrixAt(i,forestDummy.matrix);
          const light=(.57+.56*habitat.at(px,pz,3))*(.75+.42*rand(ix,iz,59));
          mesh.setColorAt(i,vegColor.setRGB(light*(.67+.55*dry),light*(1.02-.27*dry),light*(.73+.15*dry)));
        }
        mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
        scene.add(mesh);grassTiles.push({mesh,x,z,capacity:records.length});
        coverRange.push({mesh,radius:grassCoarse.boundingSphere.radius,grass:true});
      }
    }
    function createFernTiles(){
      const half=CFG.worldSize/2-2,tileSize=48,tiles=new Map();
      function add(rec){
        if(Math.abs(rec.px)>half||Math.abs(rec.pz)>half||shopFootprint(rec.px,rec.pz))return;
        const tx=Math.floor(rec.px/tileSize),tz=Math.floor(rec.pz/tileSize),key=tx+','+tz;
        if(!tiles.has(key))tiles.set(key,{tx,tz,records:[]});
        tiles.get(key).records.push(rec);
      }
      function cluster(x,z,size,seed){
        const angle=wood.hash(seed,33,81)*Math.PI*2;
        for(let j=0;j<2;j++){
          const px=x+j*.55*Math.sin(angle),pz=z+j*.55*Math.cos(angle);
          if(habitat.at(px,pz,2)>.12)continue;
          add({px,pz,size:size*(j?.68:1),angle:angle+2*j,
            r:.82,g:.96,b:.93,order:wood.hash(seed,j,41)});
          habitat.stamp(px,pz,size*.62,.43);
        }
      }
      for(let iz=Math.floor(-half/4);iz<=Math.floor(half/4);iz++){
        for(let ix=Math.floor(-half/4);ix<=Math.floor(half/4);ix++){
          const x=(ix+wood.hash(ix,iz,41))*4,z=(iz+wood.hash(ix,iz,75))*4;
          if(Math.hypot(x,z)<13||habitat.at(x,z,1)<.54||wood.hash(ix,iz,112)>.127)continue;
          cluster(x,z,.58+wood.hash(ix,iz,15)*.47,ix*472+iz);
        }
      }
      for(const b of forestBatches)for(const rec of b.records){
        const seed=Math.floor(rec.x*217+rec.z*199),angle=wood.hash(seed,0,45)*Math.PI*2;
        cluster(rec.x+Math.cos(angle)*1.69,rec.z+Math.sin(angle)*1.69,.91+wood.hash(seed,2,53)*.53,seed);
        if(wood.hash(seed,22,32)>.41)cluster(rec.x-Math.cos(angle)*2.22,rec.z-Math.sin(angle)*2.22,.81,seed+231);
      }
      cluster(-2.28,-6.06,1.34,14);cluster(8.35,-3.18,1.39,117);
      cluster(-7.48,-13.05,1.15,232);cluster(8.67,-18.54,1.17,451);
      fernBase.boundingSphere=new THREE.Sphere(new THREE.Vector3(),Math.hypot(tileSize/2+2,tileSize/2+2,10));
      for(const {tx,tz,records} of tiles.values()){
        const x=(tx+.5)*tileSize,z=(tz+.5)*tileSize;
        const mesh=new THREE.InstancedMesh(fernBase,fernMesh.material,records.length);
        mesh.frustumCulled=true;mesh.name='forest-ferns-tile-'+tx+','+tz;mesh.position.set(x,0,z);mesh.raycast=()=>{};
        records.sort((a,b)=>a.order-b.order);
        for(let i=0;i<records.length;i++){
          const {px,pz,size,angle,r,g,b}=records[i];
          forestDummy.position.set(px-x,groundHeight(px,pz)-.025,pz-z);
          forestDummy.scale.setScalar(size);forestDummy.rotation.set(0,angle,0);forestDummy.updateMatrix();
          mesh.setMatrixAt(i,forestDummy.matrix);mesh.setColorAt(i,vegColor.setRGB(r,g,b));
        }
        mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
        scene.add(mesh);fernTiles.push({mesh,capacity:records.length});
        coverRange.push({mesh,radius:fernBase.boundingSphere.radius});
      }
    }

    // One fixed geometry and density per manual preset. Neither movement nor
    // automatic quality adjustments may change any plant silhouette or count.
    function applyGroundCoverQuality(){
      const rank=graphicsProfile(forestQuality,0).rank;
      const grassGeometry=[grassCoarse,grassNearBase,grassFar.geometry,grassNearUltra][rank];
      const fernGeometry=rank===3?fernUltra:fernBase;
      const density=[.45,.75,.9,1][rank],fernDensity=[.45,.75,.9,1][rank];
      for(const {mesh,capacity} of grassTiles){
        mesh.geometry=grassGeometry;mesh.count=Math.ceil(capacity*density);mesh.visible=mesh.count>0;
      }
      for(const {mesh,capacity} of fernTiles){
        mesh.geometry=fernGeometry;mesh.count=Math.ceil(capacity*fernDensity);mesh.visible=mesh.count>0;
      }
    }
    function vegetationSnapshot(){
      let grassNear=0,grassFarCount=0,grassCapacity=0;
      for(const tile of grassTiles){
        grassCapacity+=tile.capacity;
        if(tile.mesh.geometry===grassMesh.geometry)grassNear+=tile.mesh.count;else grassFarCount+=tile.mesh.count;
      }
      return {grassNear,grassFar:grassFarCount,grassCapacity,grassTiles:grassTiles.length,ferns:fernTiles.reduce((n,t)=>n+t.mesh.count,0),fernTiles:fernTiles.length,roots:rootMesh?.visible?rootMesh.count:0,
        trees:forestBatches.map(b=>({trunks:b.trunks.count,near:b.crownTiles.reduce((n,m)=>n+m.count,0),far:b.far.count,records:b.records.length})),
        geometryIds:[...groundCoverMeshes.map(m=>m.geometry),rootMesh?.geometry,...forestBatches.flatMap(b=>[b.detailTrunk,b.coarseTrunk,...b.crownProfiles,b.solid,b.billboard]),...bushes.map(b=>b.im.geometry)].filter(Boolean).map(g=>g.uuid)};
    }
    // ===== WORLD =====
    // New ridges and dry gullies blend into the existing forest and the low beach.
    // The lateral falloff gives cabins, towers and camp furniture a level footing.
    function landHeight(x,z){
      if(Math.abs(x-site.x)<15&&Math.abs(z-site.z)<18)return 0;
      const base=Math.sin(x*.055)*Math.cos(z*.055)*.7+Math.sin(x*.12-z*.08)*.25+Math.sin((x+z)*.025)*.16;
      const d=Math.max(Math.abs(x),Math.abs(z));
      if(d<=CFG.coreSize/2)return base;
      const weight=wood.smooth(CFG.coreSize/2,CFG.coreSize/2+55,d)*wood.smooth(0,54,CFG.worldSize/2-d);
      const ridge=wood.noise(x*.011,z*.011,916);
      const stream=Math.abs(Math.sin(z*.023+.97*Math.sin(x*.028)+x*.009));
      const slopes=wood.smooth(.16,.88,ridge)*6.8*wood.smooth(.08,.75,stream);
      const height=base+weight*(slopes-.62*(1-wood.smooth(.06,.48,stream)));
      return Math.max(-1.32,height)*globalThis.ForestHunter.game.siteSlope(x,z);
    }

    function createWorld(){
      const firstWorldChild=scene.children.length;
      groundTexture=texture(256,'ground');groundTexture.repeat.set(82*CFG.worldSize/CFG.coreSize,82*CFG.worldSize/CFG.coreSize);
      barkTexture=texture(128,'bark');barkTexture.repeat.set(2,2);
      needleTexture=makeNeedleTexture();
      // Textured terrain retains the existing height field and collision boundary.
      const geo=new THREE.PlaneGeometry(CFG.worldSize,CFG.worldSize,cells,cells);
      const pos=geo.attributes.position;
      const colors=[];
      const cDark=new THREE.Color(0x30392a),cMid=new THREE.Color(0x536047),cDry=new THREE.Color(0x66573e);
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),y=pos.getY(i);
        const h=landHeight(x,-y);
        pos.setZ(i,h);
        const moisture=(Math.sin(x*.041)+Math.cos(y*.037)+2)/4;
        const col=cDark.clone().lerp(cMid,.35+moisture*.55).lerp(cDry,Math.max(0,h-.45)*.28);
        colors.push(col.r,col.g,col.b);
      }
      groundHeights=Float32Array.from({length:pos.count},(_,i)=>pos.getZ(i));
      groundCeiling=Math.max(...groundHeights)+.24;
      geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      geo.computeVertexNormals();
      const groundMat=new THREE.MeshStandardMaterial({vertexColors:true,map:groundTexture,roughness:.95,metalness:0});
      groundMaterial=groundMat;
      const ground=new THREE.Mesh(geo,groundMat);
      ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;ground.name="forest-ground";scene.add(ground);groundMesh=ground;
      terrainDetail=globalThis.ForestHunter?.assets?.createTerrainDetail?.(THREE,scene,CFG.worldSize,groundHeight,ground,
        (x,z)=>shopFootprint(x,z)||field?.atWell(x,z),syncGroundTint)||null;
    
      // Retain original world RNG sequence; the continuous ground texture replaces flat dirt overlays.
      const dirtMats=[0x635540,0x76634b,0x4c4334].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:1,transparent:true,opacity:.54,depthWrite:false}));
      for(let i=0;i<13;i++){
        const dp=new THREE.Mesh(new THREE.CircleGeometry(4+Math.random()*5,14),dirtMats[i%dirtMats.length]);
        dp.rotation.x=-Math.PI/2;dp.scale.set(1.4+Math.random(),.75+Math.random()*.55,1);
        dp.position.set((Math.random()-.5)*300,0.018,(Math.random()-.5)*300);dp.rotation.z=Math.random()*Math.PI;
        dp.geometry.dispose();
      }
    
      dirtMats.forEach(m=>m.dispose());
      createTreesInstanced(CFG.treeCount);
      createBushesInstanced(90);
      createRocksInstanced(30);
      createGrassInstanced();
      createForestFloor();
      // Keep the original forest random streams. R112 used 180 placement
      // draws and seven Three.js UUIDs for the two retired backdrop batches.
      for(let i=0;i<180+7*4;i++)Math.random();
      for(let i=0;i<140*3;i++)vr();
      coast=globalThis.ForestHunter.assets.withVisualRandom(()=>
        globalThis.ForestHunter.game.createCoast(THREE,scene,CFG.worldSize,groundHeight,skyDome,groundMesh));
      field=globalThis.ForestHunter.assets.withVisualRandom(()=>globalThis.ForestHunter.game.createFieldSites({
        T:THREE,scene,groundHeight,openShaft,structureBoxes,registerShootableProp,registerPropMesh,campfires,reserved
      }));
      createExtraWoodland();
      createMossyBoulders();
      prepareShops();
      upgradeVegetation();
      upgradeSurfaceMaterials();
      // World geometry and props have fixed local transforms. Instance matrices,
      // materials, visibility and the animated campfire flame remain mutable.
      for(const root of scene.children.slice(firstWorldChild))root.traverse(o=>{
        if(o===root.userData.flame||!o.matrixAutoUpdate)return;
        o.updateMatrix();o.matrixAutoUpdate=false;
      });
      // The scene root is an identity transform; dynamic children still update.
      scene.updateMatrix();scene.matrixAutoUpdate=false;scene.updateMatrixWorld(true);
      for(const root of scene.children.slice(firstWorldChild))registerScenery(root);
      // Include the hidden contact mesh in shader preparation before the hunt.
      if(getBoars)contactShadows=globalThis.ForestHunter.assets.withVisualRandom(()=>
        globalThis.ForestHunter.assets.boarShadows(THREE,scene,contactHeight||groundHeight));
    }
    
    function createSkyEnvironment(){
      const geo=new THREE.SphereGeometry(430,28,16);
      const mat=new THREE.ShaderMaterial({
        side:THREE.BackSide,depthWrite:false,fog:false,
        uniforms:{top:{value:new THREE.Color(0x668da9)},horizon:{value:scene.fog.color},bottom:{value:scene.fog.color},sunDir:{value:sunDirection},cloudCover:{value:0},cloudDetail:{value:0},cloudDrift:{value:0},
          breeze:{value:new THREE.Vector2(1,.38)},night:{value:0},twilight:{value:0},flash:{value:0},boltAngle:{value:0},rainbow:{value:0}},
        vertexShader:'varying vec3 vPos; void main(){vPos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);gl_Position.z=gl_Position.w;}',
        fragmentShader:globalThis.ForestHunter.game.weatherSky
      });
      // Draw the far-plane sky after depth-writing opaque/alpha-tested geometry,
      // but before transparent weather and FX; occluded sky fragments can be rejected.
      skyDome=new THREE.Mesh(geo,mat);skyDome.name='forest-sky';skyDome.frustumCulled=false;skyDome.renderOrder=10000;scene.add(skyDome);
      preserveLegacyDustRandomSequence();
    }
    function createGrassInstanced(){
      const blades=[],idx=[];
      for(let i=0;i<6;i++){
        const a=i*Math.PI/3,dx=Math.cos(a),dz=Math.sin(a),h=.35+vr()*.42;
        const x=dx*.13,z=dz*.13,k=blades.length/3;
        blades.push(x-dz*.045,0,z+dx*.045,x+dz*.045,0,z-dx*.045,x+dx*.14,h*.57,z+dz*.14,x+dx*.32,h,z+dz*.32);
        idx.push(k,k+1,k+2,k,k+2,k+3);
      }
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(blades,3));geo.setIndex(idx);geo.computeVertexNormals();
      grassMesh=new THREE.InstancedMesh(geo,new THREE.MeshLambertMaterial({color:0x364626,side:THREE.DoubleSide}),VISUAL_MAX.grass);
      const dummy=new THREE.Object3D();let placed=0;
      for(let a=0;a<440*4&&placed<440;a++){
        const x=(Math.random()-.5)*CFG.coreSize*.92,z=(Math.random()-.5)*CFG.coreSize*.92;
        if(reserved(x,z,0)||(Math.abs(x)<10&&Math.abs(z)<10))continue;
        if(isBlocked(new THREE.Vector3(x,0,z),.08))continue;
        const s=.45+Math.random()*.8;dummy.position.set(x,.01,z);dummy.scale.set(s,.55+Math.random()*.85,s);dummy.rotation.y=Math.random()*Math.PI*2;dummy.updateMatrix();grassMesh.setMatrixAt(VISUAL_MAX.grass-440+placed++,dummy.matrix);
      }
      // Dense decorative tufts near the starting clearing; independent RNG,
      // no collision additions, and no new gameplay PRNG calls.
      for(let i=0;i<VISUAL_MAX.grass-440;i++){
        const a=vr()*Math.PI*2,r=14+vr()*90;
        dummy.position.set(Math.cos(a)*r,.015,Math.sin(a)*r);const s=.65+vr()*.95;
        dummy.scale.set(s,s,s);dummy.rotation.y=vr()*Math.PI*2;dummy.updateMatrix();grassMesh.setMatrixAt(i,dummy.matrix);
      }
      grassMesh.count=VISUAL_MAX.grass-440+placed;
      for(let i=0;i<grassMesh.count;i++)grassMesh.setColorAt(i,new THREE.Color().setRGB(.65+vr()*.35,.7+vr()*.3,.58+vr()*.28));
      grassMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);grassMesh.frustumCulled=false;
      grassMesh.instanceMatrix.needsUpdate=true;grassMesh.castShadow=false;grassMesh.receiveShadow=false;scene.add(grassMesh);
    }
    function createForestFloor(){
      // Small ferns use leaf-shaped triangles in a single instanced mesh.
      const p=[],indices=[];
      for(let frond=0;frond<7;frond++){
        const a=frond*Math.PI*2/7,dx=Math.cos(a),dz=Math.sin(a);
        for(let i=0;i<5;i++){
          const t=(i+1)/6,r=.83*t,y=.13+Math.sin(t*2.3)*.51;
          const w=.16*(1-t*.75),k=p.length/3;
          p.push(dx*r,y,dz*r,dx*(r-.11)-dz*w,y-.06,dz*(r-.11)+dx*w,dx*(r+.09),y+.025,dz*(r+.09),dx*(r-.11)+dz*w,y-.06,dz*(r-.11)-dx*w);
          indices.push(k,k+1,k+2,k,k+2,k+3);
        }
      }
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(indices);g.computeVertexNormals();
      fernMesh=new THREE.InstancedMesh(g,new THREE.MeshLambertMaterial({color:0x526844,side:THREE.DoubleSide}),260);
      const d=new THREE.Object3D();
      for(let i=0;i<260;i++){
        const a=vr()*Math.PI*2,r=13+vr()*114,s=.55+vr()*.9;
        d.position.set(Math.cos(a)*r,.03,Math.sin(a)*r);d.scale.set(s,s,s);d.rotation.y=vr()*Math.PI*2;d.updateMatrix();fernMesh.setMatrixAt(i,d.matrix);
        fernMesh.setColorAt(i,new THREE.Color().setRGB(.65+vr()*.35,.72+vr()*.28,.6+vr()*.4));
      }
      fernMesh.instanceMatrix.needsUpdate=true;scene.add(fernMesh);
    }
    function preserveLegacyDustRandomSequence(){
      const arr=new Float32Array(VISUAL_MAX.dust*3);
      for(let i=0;i<VISUAL_MAX.dust;i++){arr[i*3]=(Math.random()-.5)*260;arr[i*3+1]=.5+Math.random()*13;arr[i*3+2]=(Math.random()-.5)*260;}
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(arr,3));
      // Preserve the existing world-generation RNG/UUID sequence, but never attach
      // the old additive ambient dust to the scene or render it.
      new THREE.Points(geo,new THREE.PointsMaterial({color:0xffe9bd,size:.07,transparent:true,opacity:.36,depthWrite:false,blending:THREE.AdditiveBlending}));
    }
    function coastSplash(p,size){
      if(!weather.winter&&!getReducedMotion())coast.splash(p,size);
    }
    // In r128 built-in fog is applied after output encoding, but the sky is
    // tone mapped. Ease distant land towards the same horizon radiance so
    // successive ridges in rain do not collapse into one flat band.
    const hazedMaterials=new WeakSet();
    function forestHaze(material){
      if(!material.fog||material.isShaderMaterial||material.transparent||!material.colorWrite||hazedMaterials.has(material))return;
      hazedMaterials.add(material);
      const previous=material.onBeforeCompile,key=material.customProgramCacheKey();
      material.customProgramCacheKey=()=>key+'|forest-horizon';
      material.onBeforeCompile=function(shader,renderer){
        previous.call(this,shader,renderer);
        shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
          #include <fog_fragment>
          #if defined(USE_FOG) && defined(FOG_EXP2) && defined(TONE_MAPPING)
            float haze=smoothstep(1.25,7.5,fogDepth*fogDensity);
            vec3 skyEdge=linearToOutputTexel(vec4(toneMapping(fogColor),1.)).rgb;
            gl_FragColor.rgb=mix(gl_FragColor.rgb,skyEdge,.89*haze);
          #endif
        `);
      };
    }
    function applyForestHaze(root){
      root.traverse(o=>{
        if(!o.isMesh)return;
        if(Array.isArray(o.material))o.material.forEach(forestHaze);
        else forestHaze(o.material);
      });
    }
    function initWeather(){
      weather=globalThis.ForestHunter.game.createWeatherSystem({THREE,scene,sky:skyDome,sun:getSunLight(),groundHeight,shop:getShop,...weatherLights});
      for(const m of new Set(forestBatches.flatMap(b=>[b.crowns.material,b.sprayMaterial])))weather.windMaterial(m,true);
      weather.setGround(groundMaterial);
      weather.windMaterial(grassMesh.material,false,true);
      weather.windMaterial(fernMesh.material);
      for(const b of bushes)weather.windMaterial(b.im.material);
      for(const m of windLeaves)weather.windMaterial(m);
      // Run once, after the weather hooks and the outdoor roof copies exist.
      forestHaze(groundMaterial);
      for(const b of forestBatches){
        forestHaze(b.trunks.material);forestHaze(b.crowns.material);
        forestHaze(b.sprayMaterial);forestHaze(b.solidMat);
      }
      const shop=getShop()?.mesh;
      for(const g of scene.children){
        if(g===shop||g.userData.field||g.name==='forest-rocks'||g.name==='forest-boulders'||g.name.startsWith('forest-prop-'))applyForestHaze(g);
      }
    }
    function updateEnvironmentVisuals(dt){
      const player=getPlayer();
      const light=getSunLight();
      if(!player)return;
      weather?.update(dt,player.position,getReducedMotion(),getBoars?.(),player.rotation.y);
      coast.update(dt,player.position,getReducedMotion(),weather.sound,weather.winter);
      field.wind(dt,getReducedMotion()?0:weather?.windSpeed()||0);
      sunOffset.copy(sunDirection).multiplyScalar(123);
      shadowRight.set(sunDirection.z,0,-sunDirection.x).normalize();
      shadowUp.crossVectors(sunDirection,shadowRight).normalize();
      weather?.bendGrass(player.position,getBoars?.(),getReducedMotion());
      globalThis.ForestHunter.assets.surfaceWetness(weather?.wetnessAmount()||0);
      updateScenery();
      terrainDetail?.update(player.position.x,player.position.z);
      if(skyDome)skyDome.position.copy(player.position);
      if(light){
        // Snap the shadow projection in light-space, not world-space, to reduce crawling edges.
        shadowCenter.set(player.position.x,0,player.position.z);
        if(light.castShadow){
          const texel=(light.shadow.camera.right-light.shadow.camera.left)/light.shadow.mapSize.x;
          const u=shadowCenter.dot(shadowRight),v=shadowCenter.dot(shadowUp);
          const depth=shadowCenter.dot(sunDirection);
          shadowCenter.copy(shadowRight).multiplyScalar(Math.round(u/texel)*texel)
            .addScaledVector(shadowUp,Math.round(v/texel)*texel)
            .addScaledVector(sunDirection,Math.round(depth/texel)*texel);
        }
        light.target.position.copy(shadowCenter);
        light.position.copy(shadowCenter).add(sunOffset);
        light.target.updateMatrixWorld();
      }
    }
    
    // ===== INSTANCED TREES (9 draw calls for 160 trees) =====
    function createTreesInstanced(count){
      const normCount=Math.round(count*.75),pineCount=count-normCount;
      const trunkA=new THREE.InstancedMesh(new THREE.CylinderGeometry(.13,.42,7.8,7),barkMat(0x776b5b),normCount);
      const crownA=new THREE.InstancedMesh(foliageGeo(2.6,7.9,10,0),needleMat(0xb3b9a2),normCount);
      const trunkB=new THREE.InstancedMesh(new THREE.CylinderGeometry(.11,.34,9.3,7),barkMat(0x807263),pineCount);
      const crownB=new THREE.InstancedMesh(foliageGeo(2.1,8.2,10,.4),needleMat(0x92a695),pineCount);
      const d=new THREE.Object3D();
      const set=(im,i,x,y,z,scale,ry)=>{
        d.position.set(x,y,z);d.scale.setScalar(scale);d.rotation.set(0,ry,0);d.updateMatrix();im.setMatrixAt(i,d.matrix);
      };
      let ni=0,pi=0;
      // Both tree populations respect the same clearance around the shop.
      for(let att=0;att<count*6&&(ni<normCount||pi<pineCount);att++){
        const x=(Math.random()-.5)*CFG.coreSize*.92,z=(Math.random()-.5)*CFG.coreSize*.92;
        if(reserved(x,z,3)||fieldReserved(x,z,1.4)||(Math.abs(x)<14&&Math.abs(z)<14))continue;
        const scale=.82+Math.random()*.55,ry=Math.random()*Math.PI*2;
        const normal=ni<normCount&&(pi>=pineCount||Math.random()<.75);
        if(normal){set(trunkA,ni,x,3.9*scale,z,scale,ry);set(crownA,ni,x,5.8*scale,z,scale,ry);registerTree(x,z,trunkA,ni);ni++;}
        else if(pi<pineCount){set(trunkB,pi,x,4.65*scale,z,scale,ry);set(crownB,pi,x,7.0*scale,z,scale,ry);registerTree(x,z,trunkB,pi);pi++;}
      }
      trunkA.count=crownA.count=ni;trunkB.count=crownB.count=pi;
      registerForestBatch(trunkA,crownA,2.6,7.9,'spruce');
      registerForestBatch(trunkB,crownB,2.1,8.2,'pine');
    }

    function createExtraWoodland(){
      const centre=280,count=centre+CFG.outerTrees;
      const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.10,.31,8.3,6),barkMat(0x796d5e),count);
      const crowns=new THREE.InstancedMesh(foliageGeo(2.35,8.6,10,.2),needleMat(0xa6b29a),count);
      const d=new THREE.Object3D();let placed=0;
      let groveSeed;
      for(let a=0;a<count*8&&placed<count;a++){
        // Keep the original inner grove on the same random sequence. Outside it,
        // favour stands separated by connected glades instead of a uniform scatter.
        let x,z;
        if(placed<centre){
          const theta=vr()*Math.PI*2,r=23+Math.sqrt(vr())*135;
          x=Math.cos(theta)*r;z=Math.sin(theta)*r;
        }else{
          groveSeed??=visualSeed;
          x=(vr()-.5)*(CFG.worldSize-20);z=(vr()-.5)*(CFG.worldSize-20);
          if(Math.max(Math.abs(x),Math.abs(z))<CFG.coreSize/2)continue;
          const cover=wood.noise(x*.022,z*.022,463);
          if(vr()>.13+.87*wood.smooth(.27,.72,cover))continue;
        }
        if(reserved(x,z,3)||fieldReserved(x,z,1.4)||(isBlocked(new THREE.Vector3(x,0,z),1.2)))continue;
        const scale=.68+vr()*(placed<centre?.68:1.04),ry=vr()*Math.PI*2;
        d.rotation.set(0,ry,0);d.scale.setScalar(scale);
        d.position.set(x,4.15*scale,z);d.updateMatrix();trunks.setMatrixAt(placed,d.matrix);
        d.position.y=6.6*scale;d.updateMatrix();crowns.setMatrixAt(placed,d.matrix);
        crowns.setColorAt(placed,new THREE.Color().setRGB(.72+vr()*.28,.83+vr()*.17,.76+vr()*.24));
        registerTree(x,z,trunks,placed);placed++;
      }
      trunks.count=crowns.count=placed;
      // The central boulders still use the random stream after the original trees.
      visualSeed=groveSeed??visualSeed;
      registerForestBatch(trunks,crowns,2.35,8.6,'young');
    }

    function createMossyBoulders(){
      const asset=globalThis.ForestHunter?.assets?.boulder;if(!asset)return;
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(asset.position,3));
      geo.setAttribute('color',new THREE.Float32BufferAttribute(asset.color,3));geo.setIndex(asset.index);geo.computeVertexNormals();
      const mesh=new THREE.InstancedMesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96}),35);
      const d=new THREE.Object3D();let n=0;
      for(let a=0;a<350&&n<35;a++){
        const angle=vr()*Math.PI*2,r=14+vr()*112,x=Math.cos(angle)*r,z=Math.sin(angle)*r,scale=.65+vr()*1.35;
        if(reserved(x,z,scale)||fieldReserved(x,z,scale)||(isBlocked(new THREE.Vector3(x,0,z),scale+.7)))continue;
        d.position.set(x,groundHeight(x,z)+scale*.30,z);d.scale.setScalar(scale);d.rotation.set(0,vr()*Math.PI*2,0);d.updateMatrix();mesh.setMatrixAt(n++,d.matrix);
        // Only large rocks become real movement/raycast obstacles.
        if(scale>1.1)structureBoxes.push({x,z,r:scale*.82,h:scale*1.1,impact:{mesh,index:n-1,transform:d.matrix.clone(),kind:'stone'}});
      }
      mesh.name="forest-boulders";mesh.count=n;mesh.instanceMatrix.needsUpdate=true;mesh.receiveShadow=true;scene.add(mesh);canopyMeshes.push(mesh);
    }
    // ===== INSTANCED BUSHES (3 draw calls for 90 bushes) =====
    function createBushesInstanced(count){
      const perTier=Math.ceil(count/3);
      const tiers=[
        {s:0.4, col:0x526643},{s:0.58,col:0x485a3c},{s:0.75,col:0x61714c}
      ].map(t=>({
        ...t,
        im:new THREE.InstancedMesh(
          new THREE.SphereGeometry(t.s,5,4),
          new THREE.MeshLambertMaterial({color:t.col}),
          perTier
        ),
        idx:0
      }));
      const dummy=new THREE.Object3D();
      for(let att=0;att<count*5;att++){
        if(tiers.every(t=>t.idx>=perTier))break;
        const x=(Math.random()-.5)*CFG.coreSize*0.9, z=(Math.random()-.5)*CFG.coreSize*0.9;
        if(reserved(x,z,0)||(Math.abs(x)<10&&Math.abs(z)<10))continue;
        const t=tiers[Math.floor(Math.random()*3)];
        if(t.idx>=perTier)continue;
        dummy.position.set(x,t.s*0.55,z);
        dummy.scale.set(1+Math.random()*0.4, 0.55+Math.random()*0.3, 1+Math.random()*0.4);
        dummy.rotation.y=Math.random()*Math.PI*2; dummy.updateMatrix();
        t.im.setMatrixAt(t.idx++,dummy.matrix);
      }
      tiers.forEach(t=>{
        t.im.instanceMatrix.needsUpdate=true;
        t.im.castShadow=false; t.im.count=t.idx; scene.add(t.im);bushes.push(t);
      });
    }
    
    // ===== INSTANCED ROCKS (1 draw call for 30 rocks) =====
    function createRocksInstanced(count){
      const im=new THREE.InstancedMesh(
        new THREE.DodecahedronGeometry(0.5,0),
        new THREE.MeshStandardMaterial({color:0x77796c,roughness:.93}),
        count
      );
      const dummy=new THREE.Object3D();
      let placed=0;
      for(let att=0;att<count*5&&placed<count;att++){
        const x=(Math.random()-.5)*CFG.coreSize*0.9, z=(Math.random()-.5)*CFG.coreSize*0.9;
        const s=0.3+Math.random()*0.8;
        if(reserved(x,z)||fieldReserved(x,z))continue;
        dummy.position.set(x,s*0.35,z);
        dummy.scale.set(s,s*0.7,s);
        dummy.rotation.set(Math.random()*2,Math.random()*2,Math.random()*2);
        dummy.updateMatrix(); im.setMatrixAt(placed++,dummy.matrix);
      }
      im.count=placed;im.name="forest-rocks";im.instanceMatrix.needsUpdate=true; im.castShadow=false; scene.add(im);
    }
    
    function updateCampfires(t){field.fire(t);}

    function applyVisualBudget({renderer,quality,adaptiveLevel,devicePixelRatio,width,height,sunLight}){
      const level=Math.max(0,Math.min(2,adaptiveLevel||0));
      const profile=graphicsProfile(quality,level);
      const cap=bufferLimit;
      applyRendererViewport(renderer,viewSize,quality,level,devicePixelRatio,width,height,cap);
      const maxAnisotropy=renderer.capabilities.getMaxAnisotropy();
      globalThis.ForestHunter.assets.surfaceBudget(quality,level,maxAnisotropy);
      forestQuality=quality;forestLevel=level;weather?.budget(quality,level);volumetric.budget(quality,level);coast?.budget(profile,level);
      if(grassNearBase&&fernBase){
        const folded=graphicsProfile(quality,0).foldedGroundCover;
        if(folded&&!grassNearUltra){
          globalThis.ForestHunter.assets.withVisualRandom(()=>{grassNearUltra=wood.clump(THREE,geometry,3);grassTileBounds(grassNearUltra);fernUltra=wood.specimen(THREE,'fernFine');fernUltra.boundingSphere=fernBase.boundingSphere.clone();});
        }
        grassMesh.geometry=folded?grassNearUltra:grassNearBase;
        fernMesh.geometry=folded?fernUltra:fernBase;
      }
      updateScenery(true);
      const p=getPlayer();if(p){terrainDetail?.budget(quality,level,p.position.x,p.position.z,maxAnisotropy);weather?.update(0,p.position,getReducedMotion());}
      const shadows=profile.shadow>0&&level===0;
      renderer.shadowMap.enabled=shadows;renderer.shadowMap.autoUpdate=shadows;
      for(const mesh of canopyMeshes){mesh.castShadow=shadows&&!mesh.name.startsWith('forest-crown-near-')&&!forestBatches.some(b=>b.far===mesh||b.crowns===mesh);mesh.receiveShadow=shadows&&!mesh.material.alphaTest;}
      if(rootMesh)rootMesh.receiveShadow=shadows;
      applySunShadowBudget(renderer,sunLight,shadows,profile.shadow,cap);
    }

    // Intersect the thermal footprint with the ground. A hit high in a
    // crown must not clear a patch below it. Only visit neighbouring tiles.
    function scorchGround(x,z,height=0,direct=false){
      const r2=2.45**2-Math.max(0,height)**2;
      if(r2<.25)return;
      const depth=direct?Math.max(0,terrainHeight(x,z,true)-groundHeight(x,z)):0;
      const spread=1+Math.min(.5,.31*depth);
      const radius=Math.sqrt(r2)*spread,limit=radius*1.15+.3;
      if(direct){
        if(Math.max(Math.abs(x),Math.abs(z))<CFG.worldSize/2)globalThis.ForestHunter.assets.withVisualRandom(()=>crater(x,z,spread));
        field.settle(x,z,limit+1);
      }
      habitat.scorch(x,z,radius);
      const player=getPlayer();
      if(player)terrainDetail.update(player.position.x,player.position.z,true);
      for(const {mesh,radius:extent,solid} of coverRange){
        if(solid)continue;
        const dx=mesh.position.x-x,dz=mesh.position.z-z;
        if(dx*dx+dz*dz>(extent+limit)**2)continue;
        // Include dormant instances. Pressed vegetation only restores its
        // vertical scale when the device is picked up, never its position.
        const a=mesh.instanceMatrix.array;
        let dirty=false;
        for(let j=12;j<a.length;j+=16){
          const u=dx+a[j],v=dz+a[j+2];
          if(u*u+v*v>limit*limit||a[j+1]<-90)continue;
          if(u*u+v*v>radius*radius&&habitat.at(x+u,z+v,3)>=48/255)continue;
          a[j+1]=-1000;dirty=true;
        }
        if(dirty)mesh.instanceMatrix.needsUpdate=true;
      }
      return radius;
    }

    // Each patch is smaller than half the minimum spacing between items.
    function pressGrass(x,z){
      const changed=[];
      const m=new THREE.Matrix4();
      // Include dormant instances so switching presets never uncovers an
      // upright plant through the device. Clear small loose props under it.
      for(const {mesh,radius,solid} of coverRange){
        const dx=mesh.position.x-x,dz=mesh.position.z-z;
        if(dx*dx+dz*dz>(radius+.72)**2)continue;
        for(let i=0;i<mesh.instanceMatrix.count;i++){
          mesh.getMatrixAt(i,m);
          if(Math.hypot(dx+m.elements[12],dz+m.elements[14])>.72)continue;
          const key=solid?13:5;
          changed.push({mesh,i,key,original:m.elements[key]});
          if(solid)m.elements[13]-=2;
          else m.elements[5]*=.06;
          mesh.setMatrixAt(i,m);mesh.instanceMatrix.needsUpdate=true;
        }
      }
      return ()=>{
        for(const {mesh,i,key,original} of changed){
          mesh.getMatrixAt(i,m);m.elements[key]=original;mesh.setMatrixAt(i,m);mesh.instanceMatrix.needsUpdate=true;
        }
      };
    }

    return {splash:coastSplash,field:()=>field,chart:()=>habitat,inShrub,foliageContact,pressGrass,scorchGround,overlapsScenery,removeInstance,fellTree,timberHit,strikeTimber,updateFallingTrees,navigationCamps:()=>campfires.map(c=>({x:c.position.x,z:c.position.z})),createWorld,groundHeight,groundHitDistance,createSkyEnvironment,initWeather,applyForestHaze,selectCrowns,renderFrame,volumetric:()=>volumetric,postProcessing:()=>volumetric.postProcessing(),weather:()=>weather,updateEnvironmentVisuals,updateCampfires,applyVisualBudget,terrainDetail:()=>terrainDetail,vegetationSnapshot};
  }

  return {createEnvironmentSystem};
});
