// Deterministic, render-only forest floor. No gameplay RNG or collision registration.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.assets??={};
  function hash(x,z,s=0){
    let h=Math.imul(x,374761393)^Math.imul(z,668265263)^s;
    h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;
  }
  const lerp=(a,b,t)=>a+(b-a)*t;
  function sceneryFade(distance,end,width){
    const t=Math.max(0,Math.min(1,(end-distance)/width));
    return t*t*(3-2*t);
  }
  // Fade against the actual outer edge, including when the instance budget
  // fills first. Selecting by distance avoids a moving square of full-size props.
  function forEachSceneryInstance(candidates,limit,end,width,draw){
    if(candidates.length>limit){
      candidates.sort((a,b)=>a.distance-b.distance);
      end=candidates[limit].distance;
    }
    let count=0;
    for(let i=0;i<Math.min(limit,candidates.length);i++){
      const item=candidates[i],fade=sceneryFade(item.distance,end,width);
      if(fade>0)draw(item,fade,count++);
    }
    return count;
  }
  // Render-only ground cover shapes; caller owns BufferGeometry construction and lifetime.
  function createGroundCoverGeometry(geometry){
    function shrubGeometry(){
      const p=[],idx=[],c=[];
      for(let j=0;j<9;j++){
        const a=j*2.399963,dx=Math.cos(a),dz=Math.sin(a),h=.24+.36*(j%3)/2;
        for(let i=0;i<3;i++){
          const t=(i+1)/3,r=.23*t,y=h*t,w=.10+.02*(j%2),k=p.length/3;
          p.push(dx*(r-.06),y-.07,dz*(r-.06),dx*r-dz*w,y+.015,dz*r+dx*w,dx*(r+.18),y+.08,dz*(r+.18),dx*r+dz*w,y+.015,dz*r-dx*w);
          c.push(.48,.62,.34,.69,.82,.46,.88,.92,.54,.69,.82,.46);
          idx.push(k,k+1,k+2,k,k+2,k+3);
        }
      }
      return geometry(p,idx,null,c);
    }
    function curvedGrass(detailed,blades=detailed?7:4){
      const p=[],idx=[],c=[];
      for(let blade=0;blade<blades;blade++){
        const i=blades===2?blade*2+1:blade;
        const a=i*2.399963,dx=Math.cos(a),dz=Math.sin(a),h=.29+(i%4)*.085,w=.017+(i%3)*.009;
        const steps=detailed?2:1,k=p.length/3;
        for(let j=0;j<=steps;j++){
          const t=j/(steps+1),r=.045+(.15+.07*(i%3))*t*t,span=w*(1-.82*t),y=h*t;
          for(const s of [-1,1]){
            p.push(dx*r-dz*span*s,y,dz*r+dx*span*s);
            c.push(.58+.35*t,.71+.29*t,.53+.20*t);
          }
          if(j<steps){const n=k+j*2;idx.push(n,n+1,n+2,n+1,n+3,n+2);}
        }
        const tip=p.length/3;p.push(dx*(.21+.08*(i%3)),h,dz*(.21+.08*(i%3)));c.push(.96,.93,.68);
        idx.push(tip-2,tip-1,tip);
      }
      return geometry(p,idx,null,c);
    }
    // Folded blades retain the same tuft height, footprint and placement.
    // The central ridge gives true varying normals instead of one flat ribbon.
    function foldedGrass(blades=7,steps=4){
      const p=[],idx=[],c=[];
      for(let i=0;i<blades;i++){
        const a=i*2.399963,dx=Math.cos(a),dz=Math.sin(a),h=.29+(i%4)*.085,w=.017+(i%3)*.009,k=p.length/3;
        for(let j=0;j<steps;j++){
          const t=j/steps,r=.045+(.15+.07*(i%3))*t*t,span=w*(1-.82*t),y=h*t;
          for(const s of [-1,0,1]){
            const ridge=s===0?span*.29:0;
            p.push(dx*(r+ridge)-dz*span*s,y+(s===0?span*.18:0),dz*(r+ridge)+dx*span*s);
            const shade=s===0?1:.91;
            c.push((.58+.35*t)*shade,(.71+.29*t)*shade,(.53+.20*t)*shade);
          }
          if(j<steps-1)for(let side=0;side<2;side++){
            const n=k+j*3+side;idx.push(n,n+1,n+3,n+1,n+4,n+3);
          }
        }
        const tip=p.length/3;p.push(dx*(.21+.08*(i%3)),h,dz*(.21+.08*(i%3)));c.push(.96,.93,.68);
        idx.push(tip-3,tip-2,tip,tip-2,tip-1,tip);
      }
      return geometry(p,idx,null,c);
    }
    // Six arching rachises with tapered, folded leaflets and pointed tips.
    // No new textures, materials, instances or draw calls.
    function foldedFern(fronds=6,steps=8,leaves=7){
      const p=[],idx=[],c=[];
      const vertex=(x,y,z,shade)=>{p.push(x,y,z);c.push(.65*shade,.84*shade,.47*shade);return p.length/3-1;};
      for(let j=0;j<fronds;j++){
        const a=j*2.399963,dx=Math.cos(a),dz=Math.sin(a);
        const point=t=>[.73*t,.09+Math.sin(t*2.65)*.39];
        for(let i=0;i<steps;i++){
          const t=i/steps,u=(i+1)/steps,[r,y]=point(t),[rr,yy]=point(u),k=p.length/3,w=.009*(1-t)+.002;
          vertex(dx*r-dz*w,y,dz*r+dx*w,.72);vertex(dx*r+dz*w,y,dz*r-dx*w,.72);
          vertex(dx*rr-dz*w,yy,dz*rr+dx*w,.86);vertex(dx*rr+dz*w,yy,dz*rr-dx*w,.86);
          idx.push(k,k+1,k+2,k+1,k+3,k+2);
        }
        for(let i=1;i<=leaves;i++){
          const t=i/(leaves+1),[r,y]=point(t),w=.17*Math.sin(Math.PI*t)*(.95-.3*t);
          for(const side of [-1,1]){
            const k=p.length/3,l=w*.56;
            const v=(along,across,up,shade)=>vertex(dx*(r+along)-dz*across*side,y+up,dz*(r+along)+dx*across*side,shade);
            v(-.038,0,-.013,.72);v(.005,w*.53,.008,.94);v(.095,w,.025,1.10);
            v(.063,w*.45,.011,.88);v(.031,w*.47,.029,1.14);
            idx.push(k,k+1,k+4,k+1,k+2,k+4,k+2,k+3,k+4,k+3,k,k+4);
          }
        }
      }
      return geometry(p,idx,null,c);
    }
    function fernGeometry(){
      const p=[],idx=[],c=[];
      for(let j=0;j<6;j++){
        const a=j*2.399963,dx=Math.cos(a),dz=Math.sin(a);
        for(let i=0;i<6;i++){
          const t=(i+1)/7,r=.73*t,y=.09+Math.sin(t*2.65)*.39,w=.17*Math.sin(Math.PI*t)*(.95-.3*t);
          for(const side of [-1,1]){
            const k=p.length/3;
            p.push(dx*(r-.05),y-.025,dz*(r-.05),dx*(r+.10)-dz*w*side,y+.025,dz*(r+.10)+dx*w*side,dx*(r+.075),y+.015,dz*(r+.075));
            c.push(.49,.65,.38,.85,.96,.58,.68,.82,.46);idx.push(k,k+1,k+2);
          }
        }
      }
      return geometry(p,idx,null,c);
    }
    return {shrubGeometry,curvedGrass,foldedGrass,foldedFern,fernGeometry};
  }
  Object.assign(ns,{sceneryFade,forEachSceneryInstance,createGroundCoverGeometry});
  function tiles(T,size=512){
    const canvases=[document.createElement('canvas'),document.createElement('canvas')];
    for(const c of canvases)c.width=c.height=size;
    const [albedo,height]=canvases.map(c=>c.getContext('2d'));
    const a=albedo.createImageData(size,size),b=height.createImageData(size,size);
    function noise(x,y,n,s){
      const u=x/size*n,v=y/size*n,ix=Math.floor(u),iy=Math.floor(v);
      let fx=u-ix,fy=v-iy;fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
      const at=(i,j)=>hash((i+n)%n,(j+n)%n,s);
      return lerp(lerp(at(ix,iy),at(ix+1,iy),fx),lerp(at(ix,iy+1),at(ix+1,iy+1),fx),fy);
    }
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const broad=noise(x,y,7,43),grain=noise(x,y,55,17),fine=hash(x,y,83);
      const moss=Math.max(0,Math.min(1,(broad-.43)*3.1));
      const shade=.68+.36*grain+.23*fine,base=[110,85,61],green=[85,99,62],i=(y*size+x)*4;
      for(let k=0;k<3;k++)a.data[i+k]=lerp(base[k],green[k],moss)*shade;
      a.data[i+3]=255;
      const h=78+46*broad+48*grain+23*fine;
      b.data[i]=b.data[i+1]=b.data[i+2]=h;b.data[i+3]=255;
    }
    albedo.putImageData(a,0,0);height.putImageData(b,0,0);
    // Draw wrap-safe botanical litter and grit into matching color and bump tiles.
    function stamp(x,y,r,paint){
      for(const dx of [-size,0,size])for(const dy of [-size,0,size]){
        if(x+dx+r<0||x+dx-r>size||y+dy+r<0||y+dy-r>size)continue;
        paint(x+dx,y+dy);
      }
    }
    function leaf(ctx,x,y,l,w,angle,color,vein){
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);
      ctx.beginPath();ctx.moveTo(-l/2,0);
      ctx.quadraticCurveTo(-l*.15,-w,l/2,0);ctx.quadraticCurveTo(l*.08,w,-l/2,0);
      ctx.fillStyle=color;ctx.fill();ctx.strokeStyle=vein;ctx.lineWidth=.85;
      ctx.beginPath();ctx.moveTo(-l*.43,0);ctx.lineTo(l*.45,0);ctx.stroke();ctx.restore();
    }
    const leaves=['#80613e','#8d683d','#604529','#a0824f','#6c5034'];
    for(let i=0;i<420;i++){
      const x=hash(i,1,7)*size,y=hash(i,2,7)*size,l=5+hash(i,3,7)*19,w=l*(.19+hash(i,4,7)*.22),ang=hash(i,5,7)*Math.PI*2;
      stamp(x,y,l,(px,py)=>{
        leaf(albedo,px+1,py+1,l,w,ang,'rgba(40,26,13,.44)','rgba(40,26,13,.2)');
        leaf(albedo,px,py,l,w,ang,leaves[i%leaves.length],'rgba(208,170,102,.46)');
        leaf(height,px,py,l,w,ang,'#a2a2a2','#c6c6c6');
      });
    }
    for(let i=0;i<1500;i++){
      const x=hash(i,1,13)*size,y=hash(i,2,13)*size,len=2+hash(i,3,13)*9,angle=hash(i,4,13)*Math.PI*2;
      stamp(x,y,len,(px,py)=>{
        for(const [ctx,col] of [[albedo,i%3===0?'#ab8b54':'#56432e'],[height,'#b3b3b3']]){
          ctx.strokeStyle=col;ctx.lineWidth=.55+hash(i,5,13)*.75;ctx.beginPath();
          ctx.moveTo(px,py);ctx.lineTo(px+Math.cos(angle)*len,py+Math.sin(angle)*len);ctx.stroke();
        }
      });
    }
    for(let i=0;i<240;i++){
      const x=hash(i,1,91)*size,y=hash(i,2,91)*size,r=.8+hash(i,3,91)*2.9;
      stamp(x,y,r+2,(px,py)=>{
        albedo.fillStyle=i%2?'#77756b':'#948d78';albedo.beginPath();albedo.ellipse(px,py,r,r*.65,i,0,Math.PI*2);albedo.fill();
        height.fillStyle='#b9b9b9';height.beginPath();height.ellipse(px,py,r,r*.65,i,0,Math.PI*2);height.fill();
      });
    }
    // Bake a tangent-space normal map from the same periodic height tile.
    const pixels=height.getImageData(0,0,size,size).data;
    const nc=document.createElement('canvas');nc.width=nc.height=size;
    const ctx=nc.getContext('2d'),normal=ctx.createImageData(size,size);
    const h=(x,y)=>pixels[((y+size)%size*size+(x+size)%size)*4]/255;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const dx=(h(x-1,y)-h(x+1,y))*1.6,dy=(h(x,y+1)-h(x,y-1))*1.6;
      const len=Math.hypot(dx,dy,1),i=(y*size+x)*4;
      normal.data[i]=128+127*dx/len;normal.data[i+1]=128+127*dy/len;normal.data[i+2]=128+127/len;normal.data[i+3]=255;
    }
    ctx.putImageData(normal,0,0);
    const map=new T.CanvasTexture(canvases[0]),relief=new T.CanvasTexture(nc);
    for(const tex of [map,relief]){tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=4;}
    map.encoding=T.sRGBEncoding;return {map,relief};
  }
  // One draw for all the gravel. Scattered chips share the original pebble
  // geometry allocation so decoration never advances the world's random stream.
  function gravelGeometry(T){
    const g=new T.IcosahedronGeometry(1,0),v=g.attributes.position;
    const positions=[],colors=[];
    for(let i=0;i<8;i++){
      const angle=i*2.3999,r=i===0?0:1.55+i*.68;
      const sx=i===0?.85:.19+.42*hash(i,6,9),sz=sx*(.58+hash(i,3,7)*.81);
      const shade=.55+hash(i,5,45)*.82;
      for(let j=0;j<v.count;j++){
        positions.push(Math.cos(angle)*r+v.getX(j)*sx,
          (v.getY(j)*.7+.3)*sx,Math.sin(angle)*r+v.getZ(j)*sz);
        colors.push(shade,shade,shade*(.82+hash(i,1,39)*.3));
      }
    }
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.deleteAttribute('normal');g.deleteAttribute('uv');g.computeVertexNormals();
    return g;
  }
  function leafGeometry(T){
    const p=[],c=[],idx=[];
    const shades=[0xb68b48,0xd3a959,0x74512d,0xad8a4c,0x787839];
    for(let i=0;i<9;i++){
      const a=hash(i,9,21)*Math.PI*2,x=(hash(i,10,21)-.5)*.49,z=(hash(i,11,21)-.5)*.49;
      const l=.075+hash(i,12,21)*.10,w=l*.31,k=p.length/3,dx=Math.cos(a),dz=Math.sin(a);
      p.push(x,.009,z);
      for(let j=0;j<8;j++){
        const u=Math.cos(j*Math.PI/4),v=Math.sin(j*Math.PI/4);
        const a=u*l*.5,b=v*w*(1-.38*u);
        p.push(x+dx*a-dz*b,.011+Math.abs(v)*.008+u*.006,z+dz*a+dx*b);
        idx.push(k,k+1+(j+1)%8,k+1+j);
      }
      const col=new T.Color(shades[i%shades.length]);
      for(let j=0;j<9;j++){
        const shade=j===0?.69:.79+.3*hash(i,j,37);
        c.push(col.r*shade,col.g*shade,col.b*shade);
      }
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setIndex(idx);g.computeVertexNormals();return g;
  }
  function rootGeometry(T){
    const p=[],c=[],idx=[];
    // Low, irregular woody twig silhouette. Ends taper into the soil.
    const n=9,segments=5,col=new T.Color(0x785f4a);
    for(let i=0;i<n;i++){
      const t=i/(n-1),x=(t-.5)*.89,z=Math.sin(t*7)*.055+Math.sin(t*15)*.024,r=.012+(1-t)*.019;
      for(let j=0;j<segments;j++){
        const a=j/segments*Math.PI*2;
        p.push(x,.009+Math.sin(t*Math.PI)*.024+Math.cos(a)*r,z+Math.sin(a)*r);
        const s=.68+.32*hash(i,j,55);c.push(col.r*s,col.g*s,col.b*s);
        if(i<n-1){const k=i*segments+j,q=i*segments+(j+1)%segments;idx.push(k,q,k+segments,q,q+segments,k+segments);}
      }
    }
    // Two broken lateral spurs interrupt the silhouette of the fallen twig.
    for(const [section,side] of [[3,1],[6,-1]]){
      const offset=section*segments*3,k=p.length/3;
      for(let j=0;j<3;j++){
        const f=j*.5,r=.015-.011*f;
        for(let l=0;l<4;l++){
          const a=l*Math.PI/2;
          p.push(p[offset]+f*.17+Math.sin(a)*r,p[offset+1]-.02+Math.cos(a)*r,p[offset+2]+side*(.21*f-.04*f*f));
          c.push(col.r*.72,col.g*.69,col.b*.64);
          if(j){const b=k+j*4+l,n=k+j*4+(l+1)%4;idx.push(b-4,n-4,b,b,n-4,n);}
        }
      }
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setIndex(idx);g.computeVertexNormals();return g;
  }
  ns.createTerrainDetail=(T,scene,size,heightAt,ground,exclude=()=>false,onTintChange)=>{
    const legacy={map:ground.material.map,vertexColors:ground.material.vertexColors};
    const repeat=size/2.5;
    // Skip the old CPU normal-map bake when the new textures decoded at boot.
    const ready=ns.soilScans?.every(img=>img.complete&&img.naturalWidth);
    const tex=ready?{map:new T.Texture(ns.soilScans[0]),relief:new T.Texture(ns.soilScans[1])}:tiles(T);
    tex.map.encoding=T.sRGBEncoding;
    tex.map.repeat.set(repeat,repeat);tex.relief.repeat.set(repeat,repeat);
    const originalColors=ground.geometry.attributes.color.clone();
    const brighter=originalColors.clone();
    // Old dark vertex tints multiplied an already-dark texture. Retain the
    // large-scale variation but avoid crushing the fine albedo detail.
    const stride=ground.geometry.parameters.widthSegments+1;
    for(let i=0;i<brighter.count;i++){
      const v=originalColors.getY(i);
      const x=i%stride,z=Math.floor(i/stride),macro=.91+.13*hash(Math.floor(x/2),Math.floor(z/2),311);
      brighter.setXYZ(i,(.54+v*1.45)*macro,(.52+v*1.65)*macro,(.52+v*1.05)*macro);
    }
    const mat=ground.material;
    let field=null,soil=null,canUseNormals=true;
    // Keep the original material & height mesh. The visual pass runs after tree
    // and shop placement and doesn't consume any world-generation random draws.
    function attachHabitat(habitat,textureUnits){
      canUseNormals=textureUnits>=11;
      field=habitat;
      soil=ns.woodland.soil(T,field,size,tex);
      mat.onBeforeCompile=shader=>{if(enabled)soil.compile(shader);};
      mat.customProgramCacheKey=()=>enabled?'woodland-soil-1':'plain-floor';
    }
    const batches=[];
    const make=(key,g,max,opts)=>{
      const m=new T.InstancedMesh(g,new T.MeshLambertMaterial(opts),max);
      m.name='terrain-detail-'+key;m.userData.terrainDetail=true;m.frustumCulled=false;
      // r128 allocates instanceColor from the current count on the first write.
      m.setColorAt(0,new T.Color(0xffffff));m.count=0;
      m.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(m);batches.push({key,m,max});return m;
    };
    make('litter',leafGeometry(T),240,{color:0x705e43,vertexColors:true,side:T.DoubleSide});
    make('pebbles',gravelGeometry(T),100,{color:0x514d47,vertexColors:true});
    make('twigs',rootGeometry(T),44,{color:0x665d54,vertexColors:true,side:T.DoubleSide});
    const dummy=new T.Object3D(),tint=new T.Color();
    let quality='medium',level=0,lastX=Infinity,lastZ=Infinity,enabled=true;
    function apply(){
      const tint=enabled?brighter:originalColors;
      if(ground.geometry.attributes.color!==tint){
        ground.geometry.setAttribute('color',tint);
        onTintChange?.();
      }
      mat.map=enabled?tex.map:legacy.map;
      mat.normalMap=enabled&&canUseNormals&&globalThis.ForestHunter.game.graphicsProfile(quality,level).rank>=2&&level===0?tex.relief:null;
      mat.normalScale.set(.78,.78);mat.needsUpdate=true;
      for(const {m} of batches)m.visible=enabled&&m.count>0;
    }
    function update(x,z,force=false){
      if(!force&&(x-lastX)**2+(z-lastZ)**2<.25**2)return;
      lastX=x;lastZ=z;
      const limits=globalThis.ForestHunter.game.graphicsProfile(quality,level).terrain;
      const budget=[1,.72,.44][level];
      for(const [index,b] of batches.entries()){
        const count=Math.floor(limits[index]*budget),grid=index===0?.73:index===1?.83:1.59;
        const salt=101+index*17;
        const radius=grid*(2+Math.sqrt(count/(Math.PI*.71)));
        const candidates=[];
        for(let iz=Math.floor((z-radius)/grid);iz<=Math.floor((z+radius)/grid);iz++){
          for(let ix=Math.floor((x-radius)/grid);ix<=Math.floor((x+radius)/grid);ix++){
            const v=hash(ix,iz,salt);if(index!==1&&v<.29)continue;
            const px=(ix+hash(ix,iz,salt+1)*.84)*grid,pz=(iz+hash(ix,iz,salt+2)*.84)*grid;
            if(Math.abs(px)>size/2-1||Math.abs(pz)>size/2-1||exclude(px,pz))continue;
            const trail=field?.at(px,pz,2)||0,wood=field?.at(px,pz,0)||0;
            // Fewer leaves on the trail, more gravel along its margins.
            if(index===1&&hash(ix,iz,181)<.62-.62*trail)continue;
            if(index!==1&&hash(ix,iz,177+index)<.12+.55*trail-.23*wood)continue;
            const distance=Math.hypot(px-x,pz-z);
            if(distance<radius)candidates.push({ix,iz,px,pz,v,distance});
          }
        }
        if(index===2&&field){
          // A few thicker broken branches on the verges of the approach.
          for(const [dz,side] of [[14.53,-1.64],[15.11,2.4],[6.85,-1.35],[3.15,1.31]]){
            const pz=field.porchZ+dz,px=field.center(pz)+side;
            const distance=Math.hypot(px-x,pz-z);
            if(distance<radius)candidates.push({px,pz,v:1,angle:side*.19,distance});
          }
        }
        const n=forEachSceneryInstance(candidates,count,radius,Math.min(3,radius*.45),({ix,iz,px,pz,v,angle},fade,i)=>{
          const y=heightAt(px,pz);
          dummy.position.set(px,y+(index===1?.003:.009),pz);
          const s=(.46+v*.48)*(index===2?1.19:index===1?.96:1.04)*fade;
          dummy.scale.set(index===1?.055*s:s,index===1?.047*s:s,index===1?.075*s:s);
          dummy.rotation.set(0,angle??hash(ix,iz,salt+3)*Math.PI*2,0);dummy.updateMatrix();
          b.m.setMatrixAt(i,dummy.matrix);
          const light=(field?.at(px,pz,3)??1)*(.57+v*.52);
          tint.setRGB(light,light*.97,light*.94);b.m.setColorAt(i,tint);
        });
        b.m.count=n;b.m.visible=enabled&&n>0;b.m.instanceMatrix.needsUpdate=true;
        if(b.m.instanceColor)b.m.instanceColor.needsUpdate=true;
      }
    }
    function budget(q,l,x,z,maxAnisotropy=4){
      quality=q;level=Math.max(0,Math.min(2,l));
      const anisotropy=Math.min(maxAnisotropy,globalThis.ForestHunter.game.graphicsProfile(q,level).anisotropy);
      if(soil)soil.budget(anisotropy);
      else for(const t of [tex.map,tex.relief])if(t.anisotropy!==anisotropy){t.anisotropy=anisotropy;t.needsUpdate=true;}
      apply();update(x,z,true);
    }
    function setEnabled(v){enabled=Boolean(v);apply();}
    return {update,budget,setEnabled,attachHabitat,stats:()=>({enabled,quality,level,normal:!!mat.normalMap,repeat,mapSize:tex.map.image.width,batches:batches.map(({key,m,max})=>({key,count:m.count,max,visible:m.visible,colorCapacity:m.instanceColor.count,triangles:(m.geometry.index?.count||m.geometry.attributes.position.count)/3*m.count}))})};
  };
})();
