// Forest Arsenal. Blender mesh library and interactive retail displays.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.assets,art=ns.arsenal;
  let shared;
  function palette(T){
    if(shared)return shared;
    function texture(w,h,draw){
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
      if(!draw&&w===1024)canvas.getContext('2d',{willReadFrequently:true});
      draw?.(canvas.getContext('2d'),w,h);
      const t=new T.CanvasTexture(canvas);t.encoding=T.sRGBEncoding;t.anisotropy=4;
      t.minFilter=T.LinearMipmapLinearFilter;t.forestSharedSurface=true;return t;
    }
    const basic=(map,color=0xffffff)=>new T.MeshBasicMaterial({map,color,toneMapped:false});
    // Grain is mapped along the long axis in object space, including tilted beams.
    let seed=3411;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const grain=texture(512,256,(c,w,h)=>{
      const data=c.createImageData(w,h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const a=x*Math.PI/256,v=y+2.7*Math.sin(a+y*.064)+.64*Math.cos(a*4-y*.084);
        const ring=Math.hypot((x-187)*.36,(y-88)*1.32);
        const r=v+Math.sin(ring*.24)*Math.max(0,5-ring*.178);
        const n=Math.min(255,220+random()*21+11*Math.sin(r*.52)+7*Math.cos(r*1.98)-26*(Math.sin(r*.82)>.89)-Math.max(0,56-5*ring));
        const i=(y*w+x)*4;data.data.set([n,n,n,255],i);
      }
      c.putImageData(data,0,0);
    });grain.wrapS=grain.wrapT=T.RepeatWrapping;
    const backing=texture(256,256,(c,w,h)=>{
      const grad=c.createLinearGradient(0,0,0,h);
      for(const [t,col] of [[0,'#c2935b'],[.065,'#fff2c6'],[.34,'#f1d9a8'],[.84,'#c79f6e'],[1,'#815333']])grad.addColorStop(t,col);
      c.fillStyle=grad;c.fillRect(0,0,w,h);
      const g=c.createLinearGradient(0,0,w,0);
      for(const [t,k] of [[0,.5],[.13,.09],[.48,0],[.88,.1],[1,.5]])g.addColorStop(t,'rgba(61,26,10,'+k+')');
      c.fillStyle=g;c.fillRect(0,0,w,h);
      c.fillStyle='rgba(70,50,32,.08)';for(let i=0;i<12000;i++)c.fillRect(random()*w,random()*h,.8,2);
    });
    const map=texture(1024,512,(c,w,h)=>{
      c.fillStyle='#beac7c';c.fillRect(0,0,w,h);
      for(let i=0;i<48;i++){
        c.fillStyle=i%2?'#657d5055':'#52735847';c.beginPath();
        c.ellipse(random()*w,random()*h,random()*150,random()*85,random()*4,0,7);c.fill();
      }
      const z=(x,y)=>Math.sin(x*.018+y*.012)+Math.cos(y*.024+x*.009)+.4*Math.cos(x*.033-y*.04)+.24*Math.sin(x*.04+y*.081)+.08*Math.sin(y*.19+x*.12);
      c.fillStyle='#533e2285';
      for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(Math.abs(Math.round(z(x,y)*5)-z(x,y)*5)<.065)c.fillRect(x,y,1,1);
      c.strokeStyle='#5e8383';c.lineWidth=8;c.beginPath();c.moveTo(20,0);c.bezierCurveTo(470,165,94,295,664,521);c.stroke();
      c.setLineDash([9,6]);c.strokeStyle='#6d3727';c.lineWidth=3;c.beginPath();c.moveTo(191,522);c.lineTo(545,317);c.lineTo(687,351);c.lineTo(910,48);c.stroke();
      c.strokeStyle='#322d2099';c.setLineDash([]);c.lineWidth=1.5;
      for(let i=0;i<16;i++){c.beginPath();c.moveTo(i*64,0);c.lineTo(i*64,h);c.moveTo(0,i*64);c.lineTo(w,i*64);c.stroke();}
      c.lineWidth=4;c.strokeRect(11,11,w-22,h-22);
      c.translate(95,99);c.fillStyle='#392d1f';c.font='bold 31px Georgia';c.fillText('N',-12,-44);
      c.beginPath();c.arc(0,0,35,0,7);c.stroke();c.beginPath();c.moveTo(0,-38);c.lineTo(-14,28);c.lineTo(0,12);c.lineTo(14,28);c.fill();
    });
    const wood=new T.MeshStandardMaterial({color:0x795335,roughness:.86});
    shared={basic,texture,map,wood,trim:new T.MeshStandardMaterial({color:0x273c2c}),
      glass:new T.MeshStandardMaterial({color:0x9ecbc6,metalness:.18,roughness:.14,transparent:true,opacity:.115,depthWrite:false}),
      grain,backing};
    return shared;
  }
  ns.shopPalette=palette;
  const woodNames=new Set(['bark','edge','honey','oak','cedar','sage','pine','ash']);
  function library(T,p){
    const unpack=str=>Uint8Array.from(atob(str),ch=>ch.charCodeAt(0));
    const meshes=art.meshes.map(([coords,faces])=>{
      const v=new DataView(unpack(coords).buffer),idx=new Uint16Array(unpack(faces).buffer);
      const verts=[],half=new T.Vector3();
      for(let j=0;j<v.byteLength;j+=9){
        const at=new T.Vector3(v.getInt16(j,true),v.getInt16(j+2,true),v.getInt16(j+4,true)).multiplyScalar(.0005);
        const n=new T.Vector3(v.getInt8(j+6),v.getInt8(j+7),v.getInt8(j+8)).normalize();
        half.max(at);verts.push({at,n});
      }
      return {idx,verts,half};
    });
    const colors=Object.entries(art.materials).map(([name,value])=>[name,new T.Color('#'+value).convertSRGBToLinear()]);
    const mats={};
    const normal=new T.Vector3(),v=new T.Vector3(),turn=new T.Quaternion(),offset=new T.Vector3();
    return function assemble(id){
      const group=new T.Group(),buckets=new Map();
      for(const [index,paint,x,y,z,qx,qy,qz,qw,shade] of art.parts[id]){
        const {idx,verts,half}=meshes[index],[name,color]=colors[paint];
        const surface=woodNames.has(name)?'grain':name==='linen'&&id==='joinery'?'backing':
          ['gold','brass','iron','slate','bronze'].includes(name)?'metal':
          ['bulb','amber','linen'].includes(name)?'light':'matte';
        let b=buckets.get(surface);
        if(!b){b={pos:[],norm:[],tint:[],uv:[],ix:[]};buckets.set(surface,b);}
        turn.set(qx,qy,qz,qw).normalize();offset.set(x,y,z);
        const first=b.pos.length/3,inside=id==='joinery'||id==='details';
        const lum=id==='roof'?.64:inside?.91:.84;
        for(const {at,n} of verts){
          normal.copy(n).applyQuaternion(turn);v.copy(at).applyQuaternion(turn).add(offset);
          b.pos.push(v.x,v.y,v.z);b.norm.push(normal.x,normal.y,normal.z);
          const ny=normal.y,nz=normal.z;
          let light=shade*lum*(.86+.25*ny+.09*nz-.056*normal.x);
          if(id==='shell'&&v.z>3.32&&v.z<4.2){
            const glow=Math.exp(-2.2*(Math.pow(Math.abs(v.x)-2.04,2)+Math.pow(v.y-2.32,2)));
            light*=.66+glow*1.6;
          }
          if(inside&&v.z< -4.25)light*=.71+.37*Math.exp(-.56*(Math.abs(v.x)-1.9)**2);
          if(id==='roof'&&name==='slate')light*=1.24;
          if(inside&&v.y<.82)light*=.75+.28*v.y;
          if(id==='floor'){
            // Precomputed contact shading at the corners of each plank.
            const d=Math.min(6.6-Math.abs(v.x),v.z+6.32,Math.abs(v.z+4.8)+Math.max(0,Math.abs(v.x)-2.68),
              Math.max(0,Math.abs(v.x+3.13)-.52)+Math.max(0,Math.abs(v.z+1.04)-1.2),
              Math.max(0,Math.abs(v.x-3.13)-.52)+Math.max(0,Math.abs(v.z+.49)-.52));
            light*=.66+.48*T.MathUtils.smoothstep(d,.08,1.56);
            if(v.z>3.5)light*=1.24;
          }
          if(surface==='light'||surface==='backing')b.tint.push(1,1,1);
          else b.tint.push(color.r*light,color.g*light,color.b*light);
          if(surface==='backing')b.uv.push(.5+at.z/(2*half.z),.5+at.y/(2*half.y));
          else {
            const lateral=Math.abs(n.x)>.7,top=Math.abs(n.y)>.7;
            let u=lateral?at.z:at.x,t=top?at.z:at.y;
            if((lateral?half.z:half.x)<(top?half.z:half.y))[u,t]=[t,u];
            b.uv.push(u*.49+y*.877,t*.89+x*.82+z*.149);
          }
        }
        for(const i of idx)b.ix.push(i+first);
      }
      for(const [s,b] of buckets){
        const geo=new T.BufferGeometry();
        for(const [name,data,size] of [['position',b.pos,3],['normal',b.norm,3],['color',b.tint,3],['uv',b.uv,2]])
          geo.setAttribute(name,new T.Float32BufferAttribute(data,size));
        geo.setIndex(b.ix);geo.computeBoundingBox();geo.computeBoundingSphere();
        const key=s==='light'&&id.startsWith('health')?'cross':s;
        if(!mats[key]){
          const m=s==='light'||s==='backing'?new T.MeshBasicMaterial({toneMapped:false,color:s==='backing'||key==='cross'?0xffffff:0xffe6a2}):
            new T.MeshStandardMaterial({roughness:s==='metal'?.45:.79,metalness:s==='metal'?.21:0,emissive:0x030201});
          m.vertexColors=true;m.map=p[s]||null;mats[key]=m;
        }
        const mesh=new T.Mesh(geo,mats[key]);mesh.name='arsenal-'+id+'-'+s;
        mesh.receiveShadow=id==='shell'||id==='floor';mesh.userData.surfaceImpact=s==='metal'?'metal':'wood';group.add(mesh);
      }
      group.name='arsenal-'+id;return group;
    };
  }
  function plane(T,mat,w,h,x,y,z,ry=0){
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),mat);mesh.position.set(x,y,z);mesh.rotation.y=ry;return mesh;
  }
  function createSign(T,g,p,key,x,y,z,w,h,rotation=0,title=null){
    const texture=p.texture(1024,192);
    const mesh=plane(T,p.basic(texture),w,h,x,y,z,rotation);
    mesh.name='shop-sign-'+key;g.add(mesh);
    (g.userData.shopSigns??=[]).push({mesh,canvas:texture.image,texture,title,language:null,heading:'',revision:0});
  }
  ns.updateShopSigns=(g,language,name)=>{
    for(const entry of g.userData.shopSigns){
      if(entry.language===language)continue;
      const {canvas,texture,title}=entry,c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
      const text=title?title[language==='en'?1:0]:name;
      c.fillStyle='#162e26';c.fillRect(0,0,w,h);
      c.fillStyle='#0c1914';c.textAlign='center';c.textBaseline='middle';
      c.font=title?'bold 90px Segoe UI':'bold 102px Georgia';
      c.fillText(text.toUpperCase(),w/2+3,h*.543,w-57);
      const ink=c.createLinearGradient(0,36,0,155);ink.addColorStop(0,'#fff0c1');ink.addColorStop(1,'#e0ad5b');
      c.fillStyle=ink;c.fillText(text.toUpperCase(),w/2,h*.513,w-57);
      entry.language=language;entry.heading=text;entry.revision++;texture.needsUpdate=true;
    }
  };
  ns.updateShopStockLabels=(g,language,stock,nameForSku,stockText,priceForSku)=>{
    let change=false;
    for(const [key,e] of g.userData.shopStockLabels){
      const count=stock[key]||0,price=priceForSku(key);
      if(e.language===language&&e.count===count&&e.price===price)continue;
      const c=e.canvas.getContext('2d'),en=language==='en';
      const title=nameForSku(key).replace(/^.+?: /,'');
      c.fillStyle='#432c19';c.fillRect(0,0,512,128);
      c.fillStyle=count?'#e6c382':'#be8870';c.fillRect(4,4,504,120);
      c.fillStyle='#20372b';c.fillRect(8,8,355,112);
      c.fillStyle='#fff4d5';c.textAlign='left';c.font='bold 43px Segoe UI';c.fillText(title,20,57,330);
      c.fillStyle=count?'#eed09b':'#ffc1a8';c.font='600 31px Segoe UI';c.fillText(stockText(count),21,101,325);
      c.fillStyle='#2e2317';c.font='bold 46px Segoe UI';c.textAlign='center';c.fillText(en?'$'+price:price+' $',436,81,131);
      if(e.stamp&&e.language!==language){
        const label=e.stamp.image.getContext('2d');
        label.fillStyle='#edd7a2';label.fillRect(0,0,256,128);
        label.strokeStyle='#6b4c29';label.lineWidth=5;label.strokeRect(7,7,242,114);
        label.textAlign='center';label.fillStyle='#29352b';label.font='bold 30px Georgia';
        label.fillText(en?'AMMO':'ПРИПАСЫ',128,46);
        label.font='bold 46px Segoe UI';label.fillText(title,128,100,219);e.stamp.needsUpdate=true;
      }
      e.language=language;e.count=count;e.price=price;e.revision++;e.texture.needsUpdate=true;change=true;
    }
    return change;
  };
  // Only the selected article draws an expanded back-face outline. The depth
  // buffer keeps the rim behind the actual model and occluding furniture.
  function makeOutline(T){
    return new T.ShaderMaterial({side:T.BackSide,depthWrite:false,
      vertexShader:'void main(){vec4 p=modelViewMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*normal);p.xyz+=n*clamp(-p.z*.006,.003,.022);gl_Position=projectionMatrix*p;}',
      fragmentShader:'void main(){gl_FragColor=vec4(1.,.72,.19,1.);}'});
  }
  function article(T,p,g,assemble,weaponModel,slot,rim){
    const [key,x,y,z,yaw,w,h,d,px,py,pz,pw,ph]=slot;
    const [category,type]=key.split(':'),stock=category!=='weapon',med=category==='health';
    const root=new T.Group();root.userData.catalogKey=key;
    root.name=stock?'shop-case-'+type:'shop-display-'+type;
    root.userData.shopPackage=stock;root.rotation.y=yaw;
    let stamp=null;
    if(stock){
      root.add(assemble(key));root.position.set(x,med?1.02:1.733,z);
      if(!med){
        stamp=p.texture(256,128);
        root.add(plane(T,p.basic(stamp),.37,.19,0,.173,.244));
      }
    }else{
      const model=weaponModel(type,false,'display');
      model.position.set(0,0,0);model.rotation.set(0,0,0);
      if(type!=='trap'&&type!=='mine')model.rotation.y=Math.PI/2;
      if(type==='crossbow')model.rotation.x=.71;
      if(type==='trap'||type==='mine')model.rotation.x=.57;
      const mount=new T.Group();mount.add(model);
      if(type==='mine'){
        // A felt-lined angled plinth. The normal shop label and selection outline remain live.
        const stand=new T.Group();
        stand.rotation.x=.40;model.rotation.x=.40;
        for(const [mat,dy,w,d,h] of [[p.wood,-.022,.429,.397,.036],[p.trim,-.004,.405,.372,.008]]){
          const slab=new T.Mesh(new T.BoxGeometry(w,h,d),mat);
          slab.position.set(0,dy,-.03);stand.add(slab);
        }
        const foot=new T.Mesh(new T.BoxGeometry(.37,.067,.117),p.wood);
        foot.position.set(0,-.076,-.131);mount.add(foot,stand);
      }
      mount.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(mount),size=bounds.getSize(new T.Vector3());
      const center=bounds.getCenter(new T.Vector3());
      const scale=Math.min(w/size.x,h/size.y,d/size.z);
      mount.scale.setScalar(scale);mount.position.copy(center).multiplyScalar(-scale);
      if(type==='trap'||type==='mine')mount.position.y=1.035-y-bounds.min.y*scale;
      else mount.position.y+=.072;
      root.add(mount);root.position.set(x,y,z);
    }
    g.add(root);
    const texture=p.texture(512,128),tag=plane(T,p.basic(texture),pw,ph,px,py,pz,yaw);
    tag.name='shop-stock-'+key.replace(':','-');tag.userData.catalogKey=key;
    const outline=new T.Group();outline.name='shop-selection';outline.visible=false;
    root.updateWorldMatrix(true,true);
    const inverse=root.matrixWorld.clone().invert();
    root.traverseVisible(o=>{
      if(!o.isMesh||o.material?.transparent||o.geometry.type==='PlaneGeometry')return;
      const m=new T.Mesh(o.geometry,rim);m.matrixAutoUpdate=false;
      m.matrix.multiplyMatrices(inverse,o.matrixWorld);m.raycast=()=>{};outline.add(m);
    });
    root.add(outline);g.add(tag);
    const border=plane(T,new T.MeshBasicMaterial({color:0xffb934,toneMapped:false}),pw+.047,ph+.036,px,py,pz,yaw);
    border.translateZ(-.002);border.visible=false;g.add(border);
    g.userData.shopStockLabels.set(key,{key,stamp,texture,canvas:texture.image,tag,root,outline,border,revision:0});
  }
ns.buildArsenal=(T,g,weaponModel)=>{
    const p=palette(T),assemble=library(T,p),roof=assemble('roof'),details=assemble('details');
    roof.name='shop-roof-gable';
    // Local dimensions of the three overlapping roofs in build-arsenal.py.
    // The bronze window awnings are part of the shell, outside the roof batch.
    roof.userData.rainRoof={
      back:-7.424,
      main:{half:7.66,front:4.424,lip:4.16,peak:6.69},
      awning:{half:7.075,front:5.412,lip:3.61,peak:3.93},
      entrance:{half:3.73,back:1.638,front:6.014,lip:3.96,peak:6.32}
    };
    Object.assign(g.userData,{shopProfile:'armorer',shopStockLabels:new Map(),detailBatches:[details],detailVisible:true});
    g.add(assemble('shell'),assemble('floor'),assemble('joinery'),roof,details);
    function pane(parent,x,y,z,w,h){
      const glass=new T.Mesh(new T.BoxGeometry(w,h,.026),p.glass);
      glass.name='shop-window-glass';glass.position.set(x,y,z);parent.add(glass);
    }
    const pivot=assemble('left'),right=assemble('right');
    for(const side of [-1,1]){
      const door=side<0?pivot:right;
      door.position.set(side*1.55,0,art.layout.front);g.add(door);
      pane(door,-side*.775,1.969,0,1.23,1.97);
      pane(g,side*4.4,1.99,3.48,3.98,2.20);
      createSign(T,g,p,'aisle'+side,side*6.49,3.4,-1.5,3.38,.56,-side*Math.PI/2,
        side<0?['Оружие','Weapons']:['Боеприпасы','Ammunition']);
    }
    createSign(T,g,p,'exterior',0,3.82,5.98,5.20,.87);
    createSign(T,g,p,'interior',0,3.46,-5.90,4.04,.66);
    g.add(plane(T,p.basic(p.map),4.18,2.15,0,1.869,-6.176));
    const rim=makeOutline(T);
    for(const slot of art.slots)article(T,p,g,assemble,weaponModel,slot,rim);
    // Warm halos share a single texture and never write to the depth buffer.
    const halo=p.texture(128,128,c=>{
      const r=c.createRadialGradient(64,64,1,64,64,63);
      r.addColorStop(0,'rgba(255,244,171,.70)');r.addColorStop(.21,'rgba(255,190,75,.22)');
      r.addColorStop(1,'rgba(255,153,43,0)');c.fillStyle=r;c.fillRect(0,0,128,128);
    });
    const warm=new T.SpriteMaterial({map:halo,depthWrite:false,blending:T.AdditiveBlending});
    for(const [x,y,z] of [[-2.04,2.32,4.13],[2.04,2.32,4.13],[-2.16,2.98,1.49],[2.16,2.98,1.49],[-2.16,2.98,-2.62],[2.16,2.98,-2.62]]){
      const light=new T.Sprite(warm);light.scale.setScalar(1.43);light.position.set(x,y,z);light.raycast=()=>{};details.add(light);
    }
    const contact=p.texture(128,128,c=>{
      const r=c.createRadialGradient(64,64,4,64,64,64);
      r.addColorStop(0,'rgba(22,9,0,.68)');r.addColorStop(.58,'rgba(22,9,0,.40)');
      r.addColorStop(1,'rgba(22,9,0,0)');c.fillStyle=r;c.fillRect(0,0,128,128);
    });
    const shade=new T.MeshBasicMaterial({map:contact,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
    for(const [x,z,w,d,y] of [[-3.13,-1.04,2.58,4.67,0],[3.13,-.485,2.51,2.85,0],[0,-4.78,8.52,2.52,0],
      [-5.98,-1.5,1.83,13.85,0],[5.98,-1.5,1.83,13.85,0],[-3.16,-1.7,1.19,1.41,1.023],
      [-3.16,-.37,1.19,1.41,1.023],[3.17,-.485,.98,1.39,1.023],[4.4,4.39,3.54,1.25,0],[-4.5,4.39,2.5,1.5,0]]){
      const o=plane(T,shade,w,d,x,y+.003,z);o.rotation.x=-Math.PI/2;o.raycast=()=>{};details.add(o);
    }
    return {roof,pivot,right};
  };
  // Geometry is attached to each hinged leaf, so both faces stay registered
  // as the player opens a damaged door. No gameplay random numbers are used.
  ns.createDoorDamage=(T,shop,left,right)=>{
    const leaves=[left,right],front=art.layout.front,fallen=[];
    // Keep hinges authoritative for collision. Flex only the visible timber.
    const panels=leaves.map(leaf=>{
      const panel=new T.Group();
      panel.add(...leaf.children.slice());leaf.add(panel);
      return panel;
    });
    let seed=341,shake=0,sign=1,stage=0,age=0,debris=null,remains=null;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    function fracture(leaf,hand,level){
      const vertices=[],colors=[];
      function chip(x,y,u,v,z,w,color){
        const len=Math.hypot(u-x,v-y)||1,dx=(v-y)*w/len,dy=(x-u)*w/len;
        const c=new T.Color(color);
        for(const [a,b] of [[x-dx,y+dy],[x+dx,y-dy],[u+dx*.5,v-dy*.5],[u+dx*.5,v-dy*.5],[u-dx*.5,v+dy*.5],[x-dx,y+dy]]){
          vertices.push(a*hand,b,z);colors.push(c.r,c.g,c.b);
        }
      }
      const cx=level===1?1.18:level===2?.55:1.08,cy=(level===1?1.22:level===2?1.62:2.28)+random()*.21;
      for(let i=0;i<8;i++){
        const a=i*.785+random()*.46,len=.36+random()*.76;
        let x=cx,y=cy;
        for(let j=1;j<=7;j++){
          const u=cx+Math.cos(a)*len*j/7+(random()-.5)*.064;
          const v=cy+Math.sin(a)*len*j/7+(random()-.5)*.064;
          if(u<.17||u>1.38||v<.99||v>2.93)break;
          for(const face of [-1,1]){
            chip(x,y,u,v,.019*face,.009-j*.00087,0x263230);
            chip(x+.006,y+.005,u+.006,v+.005,.02*face,.005-j*.00046,0xdcf6f1);
            if(j===2||j===4)chip(x,y,u-.055,v+.074,.021*face,.004,0xbdd9d7);
          }
          x=u;y=v;
        }
      }
      // A dark tear along the wood grain, with a narrow raw edge and
      // smaller splinters spreading away from the split beside the latch.
      const y0=.38+level*.12+random()*.067;
      for(let i=0;i<4;i++){
        let x=1.32-random()*.21,y=y0+(random()-.5)*.115;
        for(let j=0;j<9;j++){
          const u=Math.max(.24,x-.038-random()*.086);
          const v=y+(random()-.53)*.066-(i===1?.027:0);
          const w=(i===0?.025:.009)*(1-j*.083);
          for(const face of [-1,1]){
            chip(x,y,u,v,.106*face,w,0x211710);
            chip(x,y+w,u,v+w,.107*face,w*.39,0xa57443);
            if(j===3||j===6)chip(x,y,u-.055,v+.031,.108*face,.004,0x4c3019);
          }
          x=u;y=v;
        }
      }
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      const cracks=new T.Mesh(geo,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}));
      cracks.name='shop-door-fracture';cracks.raycast=()=>{};leaf.add(cracks);
    }
    function scatter(reduced){
      // Detached parts belong to the hunt, even if the building later collapses.
      remains=new T.Group();remains.name='shop-door-remains';
      remains.position.copy(shop.position);shop.parent.add(remains);
      // The exact two frames tear away with the handles still attached.
      // Keep glass and flying splinters separate from the heavy leaves.
      for(let i=0;i<2;i++){
        const leaf=leaves[i],panel=panels[i],hand=i===0?1:-1;
        panel.children.find(m=>m.name==='shop-window-glass').visible=false;
        for(const m of panel.children)if(m.name==='shop-door-fracture')m.visible=false;
        const center=new T.Group();remains.add(center);
        center.position.set(.775*hand,1.575,0).applyQuaternion(leaf.quaternion).add(leaf.position);
        panel.position.set(-.775*hand,-1.575,0);panel.rotation.set(0,0,0);
        center.add(panel);panel.updateMatrix();
        fallen.push({center,hand,start:center.position.clone(),yaw:leaf.rotation.y,delay:i*.089,reduced});
      }
      const group=debris=new T.Group();remains.add(group);
      const plank=new T.BoxGeometry(1,1,1),glass=new T.TetrahedronGeometry(1);
      const materials=[new T.MeshStandardMaterial({color:0x74431f,roughness:.89}),
        new T.MeshStandardMaterial({color:0xae8050,roughness:.84}),
        new T.MeshBasicMaterial({color:0xb6d6d4,transparent:true,opacity:.61})];
      for(let i=0;i<(reduced?8:42);i++){
        const shard=i>=18,side=i%2?1:-1;
        const m=new T.Mesh(shard?glass:plank,materials[shard?2:i%3===0?1:0]);
        // The narrow axis faces up once the shard lands flat on the runner.
        if(shard)m.scale.set(.034+random()*.073,.007,.046+random()*.11);
        else m.scale.set(.09+random()*.39,.018+random()*.04,.013+random()*.032);
        const x=side*(.14+random()*1.23);
        m.position.set(x,shard?1+random()*1.86:i<8?.24+random()*.62:random()*2.9,front);
        m.rotation.set(random(),random()*3,random()*2);
        m.userData.speed=new T.Vector3((random()-.5)*2.1,random()*2.3,-sign*(1.1+random()*2.5)).multiplyScalar(reduced?.28:1);
        m.userData.spin=(random()-.5)*14;
        group.add(m);
      }
    }
    function settle(){
      // One static batch per material keeps the settled fragments at 2–3 draws.
      const batches=new Map();
      for(const m of debris.children){
        if(!batches.has(m.material))batches.set(m.material,[]);
        batches.get(m.material).push(m);
      }
      for(const [material,pieces] of batches){
        const batch=new T.InstancedMesh(pieces[0].geometry,material,pieces.length);
        pieces.forEach((m,i)=>{m.updateMatrix();batch.setMatrixAt(i,m.matrix);});
        remains.add(batch);
      }
      remains.remove(debris);debris=null;
      for(const {center} of fallen)center.matrixAutoUpdate=false;
      fallen.length=0;
    }
    function impact(hp,side,reduced){
      sign=side;shake=reduced?0:.32;
      if(hp>0){
        const next=hp<36?3:hp<69?2:1;
        while(stage<next){stage++;fracture(panels[0],1,stage);fracture(panels[1],-1,stage);}
        for(let i=0;i<2;i++){
          const panel=panels[i],hand=i===0?1:-1;
          panel.rotation.z=-hand*(i?.54:1)*(1-hp/100)**2*.048;
          panel.rotation.y=sign*hand*(i?.48:1)*(1-hp/100)**2*.092;
          panel.updateMatrix();
        }
        return;
      }
      for(const leaf of leaves)leaf.visible=false;
      scatter(reduced);
    }
    function update(dt){
      if(shake>0){
        shake=Math.max(0,shake-dt);
        for(const leaf of leaves){
          leaf.position.z=front-sign*.21*shake*Math.sin(shake*49);
          leaf.updateMatrix();
        }
      }
      if(!debris)return;
      age+=dt;
      let moving=false;
      for(const {center,hand,start,yaw,delay,reduced} of fallen){
        const t=Math.max(0,age-delay),f=Math.min(1,t/.61);
        const bounce=Math.max(0,1-Math.abs(t-.68)/.07)*(reduced?0:.104);
        const a=Math.PI*.5*(f*.32+f*f*.68)-bounce;
        center.rotation.set(-sign*a,yaw*(1-f)+hand*f*.19,0,'YXZ');
        const slide=1-(1-Math.min(1,t/.88))**2;
        if(slide<1)moving=true;
        center.position.set(start.x-hand*slide*.59,1.575*Math.cos(a)+.133*Math.sin(a),
          start.z-sign*(1.54*Math.sin(a)+.34*slide));
        center.updateMatrix();
      }
      for(const m of debris.children){
        const v=m.userData.speed;
        if(v){
          v.y-=13*dt;m.position.addScaledVector(v,dt);
          m.rotation.x+=dt*m.userData.spin;m.rotation.z+=dt*m.userData.spin*.7;
          const rug=Math.abs(m.position.x)<1.27&&Math.abs(m.position.z-1.975)<1.11;
          const rest=m.scale.y*.5+(rug?.017:.002);
          if(m.position.y<rest){
            m.position.y=rest;m.rotation.x=m.rotation.z=0;
            m.updateMatrix();m.matrixAutoUpdate=false;m.userData.speed=null;
          }else moving=true;
        }
      }
      if(!moving)ns.withVisualRandom(settle);
      return moving;
    }
    function onCollapse(groundHeight){
      // The floor is gone. Keep the fallen parts on the terrain, and let
      // the ruins finish advancing any fragments that are still in flight.
      remains.position.y=groundHeight(shop.position.x,shop.position.z+front);
      return debris?update:null;
    }
    return {impact,update,onCollapse};
  };

  ns.prepareShopCollapse=(T,shop,palette,groundHeight)=>{
    const root=new T.Group();root.name='shop-ruins';root.position.copy(shop.position);
    const bodies=[],groups=new Map(),unit=new T.BoxGeometry(1,1,1);
    // Tint only the copies, never the active stock or another site's door.
    const finishes=new Map();
    function finish(material){
      if(!finishes.has(material))finishes.set(material,material.clone());
      return finishes.get(material);
    }
    let seed=3819;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const glass=new T.MeshStandardMaterial({color:0x93bdbe,roughness:.16,metalness:.48,side:T.DoubleSide});
    const shard=new T.BufferGeometry();
    shard.setAttribute('position',new T.Float32BufferAttribute([-.5,-.5,0,.5,-.26,0,-.17,.5,0],3));
    shard.computeVertexNormals();
    function body(kind,position,rotation,size,object=null){
      const p={kind,position,rotation,size,object,velocity:new T.Vector3(),spin:new T.Vector3(),rest:false};
      const {x,y,z}=size;
      p.short=Math.min(x,y,z);
      p.axis=new T.Vector3(x===p.short?1:0,x!==p.short&&y===p.short?1:0,x!==p.short&&y!==p.short?1:0);
      if(kind==='sign')p.axis.set(0,0,1);
      if(object){
        if(kind==='door'||kind==='goods'||kind==='shelf'||kind==='sign'){
          object.traverse(m=>{
            if(m.isMesh)m.material=Array.isArray(m.material)?m.material.map(finish):finish(m.material);
          });
        }
        root.add(object);object.matrixAutoUpdate=false;
      }
      bodies.push(p);return p;
    }
    function segment(kind,material,origin,q,size){
      const p=body(kind,origin,q.clone(),size);
      if(!groups.has(material))groups.set(material,[]);
      groups.get(material).push(p);
      return p;
    }
    function panel(o,offset,kind){
      const s=o.scale.clone(),params=o.geometry.parameters;
      if(o.geometry.type==='ShapeGeometry'){
        const face=o.clone(),holder=new T.Group();
        face.geometry.computeBoundingBox();
        const bounds=face.geometry.boundingBox,middle=bounds.getCenter(new T.Vector3());
        const size=bounds.getSize(new T.Vector3());size.z=.06;
        face.position.copy(middle).negate();face.quaternion.identity();holder.add(face);
        face.material=o.material.clone();face.material.side=T.DoubleSide;
        const pos=middle.applyQuaternion(o.quaternion).add(o.position).add(offset);
        const p=body('gable',pos,o.quaternion.clone(),size,holder);
        p.face=face;p.baseColor=face.material.color.clone();return;
      }
      if(!params?.width||!params.depth)return;
      s.multiply(new T.Vector3(params.width,params.height,params.depth));
      const centre=o.position.clone().add(offset);
      const isGlass=o.name==='shop-window-glass';
      const material=isGlass?glass:o.material;
      if(isGlass)kind='glass';
      else if(kind!=='roof'&&centre.y<1.6&&centre.z<-1.8&&Math.abs(centre.x)<2.4)kind='counter';
      if(s.x<.05&&s.z<.05||o.userData.shopDetail)return;
      if(s.z>6&&s.x>7)kind='roof';
      // Unequal bays break up the roof, cladding and long beams. The pieces
      // exactly cover the source panel until its local support gives way.
      const cuts=d=>{
        const count=isGlass&&d>.1?4:Math.ceil(d/(kind==='roof'?2.45:2.08));
        const values=[-d*.5];
        for(let i=1;i<count;i++)values.push(d*((i+(random()-.5)*.49)/count-.5));
        values.push(d*.5);return values;
      };
      const a=cuts(s.x),b=cuts(s.y),c=cuts(s.z);
      for(let i=1;i<a.length;i++)for(let j=1;j<b.length;j++)for(let k=1;k<c.length;k++){
        const pos=new T.Vector3(a[i]+a[i-1],b[j]+b[j-1],c[k]+c[k-1]).multiplyScalar(.5)
          .applyQuaternion(o.quaternion).add(centre);
        const size=new T.Vector3(a[i]-a[i-1],b[j]-b[j-1],c[k]-c[k-1]);
        const p=segment(kind,material,pos,o.quaternion,size);
        p.solid=!!o.userData.impactWall;
      }
    }
    const zero=new T.Vector3();
    for(const o of shop.children){
      if(o.name.startsWith('shop-roof-')){
        for(const child of o.children)panel(child,o.position,'roof');
      }else if(o.userData.shopPackage||o.name==='shop-shelf-board'||o.name.startsWith('shop-sign-')||o.name.startsWith('shop-display-')){
        const sign=o.name.startsWith('shop-sign-'),display=o.name.startsWith('shop-display-');
        const kind=sign?'sign':display?'display':o.userData.shopPackage?'goods':'shelf';
        const copy=o.clone(true),holder=new T.Group();
        copy.position.set(0,0,0);copy.quaternion.identity();copy.updateMatrix();holder.add(copy);
        const bounds=new T.Box3().setFromObject(copy),middle=bounds.getCenter(new T.Vector3());
        const size=bounds.getSize(new T.Vector3());
        copy.position.sub(middle);copy.updateMatrix();
        if(sign){
          size.z=.085;copy.position.z+=.044;copy.updateMatrix();
          const back=new T.Mesh(unit,palette.trim);back.scale.copy(size);holder.add(back);
        }
        const pos=middle.applyQuaternion(o.quaternion).add(o.position);
        body(kind,pos,o.quaternion.clone(),size,holder);
      }else if(o.isMesh&&o.name!=='shop-floor')panel(o,zero,'wall');
    }
    // A compact set of instanced draws for all structural pieces.
    const batches=[];
    for(const [material,list] of groups){
      const batch=new T.InstancedMesh(material===glass?shard:unit,material.clone(),list.length);
      batch.name='ruins-'+list[0].kind;batch.frustumCulled=false;batch.raycast=()=>{};
      batch.userData.roofIndices=list.flatMap((p,i)=>p.kind==='roof'?[i]:[]);
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
      for(const [index,p] of list.entries()){
        p.batch=batch;p.index=index;
        batch.setColorAt(index,new T.Color(1,1,1));
      }
      root.add(batch);batches.push(batch);
    }
    const matrix=new T.Matrix4(),axis=new T.Vector3(),normal=new T.Vector3(),delta=new T.Quaternion();
    const scale=new T.Vector3(),local=new T.Vector3(),up=new T.Vector3(0,1,0);
    const pile=new Map();
    const cell=(x,z)=>Math.round(x*2)*512+Math.round(z*2);
    function write(p,factor){
      scale.copy(p.size).multiplyScalar(factor);
      if(p.batch){
        matrix.compose(p.position,p.rotation,scale);
        p.batch.setMatrixAt(p.index,matrix);p.batch.instanceMatrix.needsUpdate=true;
      }else{
        p.object.matrix.compose(p.position,p.rotation,scale.setScalar(factor));
        p.object.matrixWorldNeedsUpdate=true;
      }
    }
    function release(p,hit,reduced){
      const v=p.velocity.subVectors(p.position,hit),dist=v.length();
      const small=p.kind==='glass'||p.kind==='goods'||p.kind==='display';
      const roof=p.kind==='roof'||p.kind==='gable';
      const heavy=roof||p.kind==='counter';
      const strength=(reduced?.46:1)*(small?1.55:heavy?.61:1);
      // The impact opens a local breach. Fire travels along the building
      // before the remaining bays lose support, top down.
      const span=Math.hypot(v.x,v.z)*.58,near=dist<1.68;
      p.ignition=Math.max(0,dist*.36-.8+random()*.42);
      p.char=.14+random()*.31;
      if(p.kind==='glass'||near)p.delay=.035*dist+random()*.09;
      else if(roof)p.delay=2.1+span*.73+random()*.82;
      else if(p.kind==='goods'||p.kind==='shelf'||p.kind==='display')p.delay=2.8+span*.56+random()*.48;
      else p.delay=3.5+span*.73+Math.max(0,4-p.position.y)*.55+random()*.58;
      if(!near&&p.kind!=='glass')p.delay=Math.max(p.delay,p.ignition+1.6);
      v.y=0;v.normalize().multiplyScalar(5.2/(1+.38*dist));
      v.x+=random()*2-1;v.z+=random()*2-1;
      // The walls buckle inward. Packages tumble out of the side racks.
      if(small){
        v.x-=p.position.x*(p.kind==='goods'?.65:.86);
        v.z+=(p.kind==='glass'?1.5:3.85)+random()*3.1;
      }
      else if(p.kind==='sign'){v.z+=p.position.z>0?1.38:3.2;}
      else if(!heavy){v.x-=p.position.x*.48;v.z-=p.position.z*.42;}
      v.y=(small?2.8:1.55)*random()+2.1/(1+dist);
      v.multiplyScalar(strength);
      if(!near&&!small){
        v.y*=.09;v.x*=.58;v.z*=p.kind==='sign'?1:.52;
        if(roof){v.x+=p.position.x*.37;v.z-=.62;}
      }
      p.spin.set(random()-.5,random()-.5,random()-.5).multiplyScalar(strength*(heavy?3:8));
      p.bounces=0;
      write(p,1);
    }
    const color=new T.Color(),sources=[],world=new T.Vector3();
    const ray=new T.Ray(),bounds=new T.Box3(),probe=new T.Vector3(),probeRay=new T.Raycaster();
    let elapsed=0,walls,effects,smokeNext=0,smokeIndex=0;
    // Keep movement and repeated hits consistent with still-standing parts.
    function dropWall(p){
      if(!p.wall)return;
      for(const panel of p.wall){
        const i=walls.indexOf(panel);if(i>=0)walls.splice(i,1);
      }
      p.wall=null;
    }
    function roofContact(line,limit){
      if(elapsed>13||line.distanceSqToPoint(root.position)>130)return null;
      let best=null;
      for(const p of bodies){
        if(elapsed>=p.delay||p.kind!=='roof'&&!p.face)continue;
        if(p.face){
          p.face.updateWorldMatrix(true,false);probeRay.ray.copy(line);probeRay.far=limit;
          const hit=probeRay.intersectObject(p.face,false)[0];
          if(hit&&hit.distance<limit)best=limit=hit.distance;
        }else{
          delta.copy(p.rotation).invert();
          ray.origin.subVectors(line.origin,root.position).sub(p.position).applyQuaternion(delta);
          ray.direction.copy(line.direction).applyQuaternion(delta);
          bounds.setFromCenterAndSize(zero,p.size);
          if(ray.intersectBox(bounds,probe)){
            const d=probe.distanceTo(ray.origin);if(d<limit)best=limit=d;
          }
        }
      }
      return best;
    }
    function strike(point){
      local.subVectors(point,root.position);
      for(const p of bodies){
        if(elapsed>=p.delay||p.position.distanceToSquared(local)>5.76)continue;
        p.delay=elapsed;p.ignition=0;dropWall(p);
        p.velocity.subVectors(p.position,local).multiplyScalar(2.4);p.velocity.y+=1.3;
      }
    }
    function source(p,at,delay,size){
      const offset=at.clone().sub(p.position).applyQuaternion(delta.copy(p.rotation).invert());
      const mesh=new T.Object3D();
      sources.push({p,mesh,offset,delay,size,peak:size,timber:true,life:20-delay,lit:false});
    }
    let doorMotion=null;
    function start(door,point,reduced,obstacles,fx){
      walls=obstacles;effects=fx;
      if(door.broken)doorMotion=door.damage.onCollapse(groundHeight);
      else for(const [leaf,offset] of [[door.pivot,.775],[door.right,-.775]]){
        const copy=leaf.clone(true),holder=new T.Group();
        copy.position.set(-offset,-1.575,0);copy.quaternion.identity();copy.updateMatrix();holder.add(copy);
        body('door',new T.Vector3(offset,1.575,0).applyQuaternion(leaf.quaternion).add(leaf.position),
          leaf.quaternion.clone(),new T.Vector3(1.55,3.15,.22),holder);
      }
      local.subVectors(point,root.position);
      let closest=null,best=Infinity;
      const fuel=[];
      for(const p of bodies){
        release(p,local,reduced);
        if((p.solid||p.kind==='door')&&p.delay>.3){
          // A single world AABB around a half-open door blocks empty space.
          const count=p.kind==='door'?14:1;
          const size=p.size.clone();size.x/=count;
          p.wall=[];
          for(let i=0;i<count;i++){
            world.set((i+.5-count/2)*size.x,0,0).applyQuaternion(p.rotation).add(p.position).add(root.position);
            const box=new T.Box3().setFromCenterAndSize(world,size);
            const panel={box,walk:p.kind!=='roof'&&box.min.y<root.position.y+2,impact:{ruin:api}};
            walls.push(panel);p.wall.push(panel);
          }
        }
        if(p.kind==='glass'||(!p.solid&&p.kind!=='roof'&&!p.face&&p.kind!=='door'))continue;
        probe.subVectors(local,p.position).applyQuaternion(delta.copy(p.rotation).invert());
        bounds.setFromCenterAndSize(zero,p.size);
        const d=bounds.distanceToPoint(probe);
        if(d<best){best=d;closest=p;}
        if(p.delay>1&&p.size.length()>1.4)fuel.push(p);
      }
      probe.subVectors(local,closest.position).applyQuaternion(delta.copy(closest.rotation).invert());
      bounds.setFromCenterAndSize(zero,closest.size).clampPoint(probe,probe);
      source(closest,probe.applyQuaternion(closest.rotation).add(closest.position),0,3.8);
      // Select separated sources across the facade, rafters and stockroom.
      fuel.sort((a,b)=>a.ignition-b.ignition);
      for(const p of fuel){
        if(sources.length>=(reduced?4:9))break;
        if(sources.some(s=>s.p.position.distanceToSquared(p.position)<7))continue;
        source(p,p.position,Math.max(.7,p.ignition),2.05+random()*1.64);
      }
      root.userData.parts=bodies.reduce((counts,p)=>{counts[p.kind]=(counts[p.kind]||0)+1;return counts;},{});
    }
    function step(p,dt){
      const pos=p.position,v=p.velocity;
      v.y-=13.4*dt;pos.addScaledVector(v,dt);
      const speed=p.spin.length();
      if(speed>.001)p.rotation.premultiply(delta.setFromAxisAngle(axis.copy(p.spin).normalize(),speed*dt));
      // Oriented support radius of the rotating box, with settled debris as
      // a coarse height field. Heavy panels compress small loose material.
      normal.copy(up).applyQuaternion(delta.copy(p.rotation).invert());
      const radius=.5*(Math.abs(normal.x)*p.size.x+Math.abs(normal.y)*p.size.y+Math.abs(normal.z)*p.size.z);
      const key=cell(pos.x,pos.z);
      const ground=groundHeight(pos.x+root.position.x,pos.z+root.position.z)-root.position.y;
      const base=ground+Math.min(pile.get(key)||0,p.kind==='roof'?.68:1.13);
      if(pos.y>base+radius||v.y>0)return;
      pos.y=base+radius;
      if(!p.bounces&&v.y<-2){
        v.y*=-.23;v.x*=.57;v.z*=.57;p.spin.multiplyScalar(.47);p.bounces++;return;
      }
      // Settle on the broad face, preserving yaw and a slight tilt on rubble.
      axis.copy(p.axis).applyQuaternion(p.rotation);
      if(axis.y<0&&p.kind!=='sign')axis.negate();
      normal.set(.18*Math.sin(pos.x*3),1,.21*Math.cos(pos.z*4)).normalize();
      p.target=p.rotation.clone().premultiply(delta.setFromUnitVectors(axis,normal));
      p.landing=pos.y;p.tilt=0;
      pos.y=base+p.short*.5+Math.min(.18,Math.max(p.size.x,p.size.z)*.045);
      pile.set(key,pos.y-ground+p.short*.5);
      p.height=pos.y;pos.y=p.landing;
      p.rest=true;
    }
    function update(dt){
      if(doorMotion&&!doorMotion(dt))doorMotion=null;
      elapsed+=dt;
      if(elapsed>=30)return false;
      if(elapsed-dt<13){
        const t=T.MathUtils.smoothstep(elapsed,2,13);
        for(const [source,copy] of finishes){
          copy.color.copy(source.color).multiplyScalar(1-.65*t);
        }
      }
      for(const p of bodies){
        if((p.batch||p.face)&&p.kind!=='glass'&&elapsed>p.ignition&&!p.burnt){
          const t=T.MathUtils.smoothstep(elapsed-p.ignition,0,6.6);
          const shade=1-(1-p.char)*t;
          color.setRGB(shade,shade*(1-.38*t),shade*(1-.55*t));
          if(p.face)p.face.material.color.copy(p.baseColor).multiply(color);
          else{p.batch.setColorAt(p.index,color);p.batch.instanceColor.needsUpdate=true;}
          p.burnt=t>=1;
        }
        if(elapsed<=p.delay||p.rest&&p.tilt>=1&&elapsed<28)continue;
        dropWall(p);
        let left=Math.min(dt,elapsed-p.delay,2);
        while(left>0&&!p.rest){const h=Math.min(left,1/60);step(p,h);left-=h;}
        if(p.rest&&p.tilt<1){
          const f=Math.min(1,left/.24/(1-p.tilt));
          p.rotation.slerp(p.target,f);p.position.y+=(p.height-p.position.y)*f;
          p.tilt=Math.min(1,p.tilt+left/.24);
        }
        write(p,Math.min(1,(30-elapsed)*.5));
      }
      if(elapsed<20){
        for(const s of sources){
          if(elapsed<s.delay)continue;
          const pos=s.mesh.position.copy(s.offset).applyQuaternion(s.p.rotation).add(s.p.position).add(root.position);
          pos.y=Math.max(groundHeight(pos.x,pos.z)+.06,pos.y);
          const fade=T.MathUtils.smoothstep(elapsed,9,17);
          const grow=T.MathUtils.smoothstep(elapsed-s.delay,0,1.24);
          s.size=s.peak*(.46+.64*grow)*(1-.65*fade);
          if(!s.lit){s.lit=true;effects.blast.ignitePieces([s]);}
        }
        if(elapsed>=smokeNext){
          smokeNext=elapsed+.081;
          const s=sources[smokeIndex++%sources.length];
          if(s.lit)effects.shopSmoke(s.mesh.position,elapsed);
        }
      }
      if((elapsed>=5&&elapsed-dt<5)||(elapsed>=9&&elapsed-dt<9))effects.blast.collapseDust(root.position);
      return true;
    }
    function dispose(){
      for(const p of bodies){dropWall(p);if(p.face)p.face.material.dispose();}
      effects.blast.forgetPieces(sources);
      for(const m of finishes.values())m.dispose();
      unit.dispose();shard.dispose();glass.dispose();
      for(const batch of batches){batch.material.dispose();batch.dispose();}
    }
    const api={root,batches,start,update,dispose,roofContact,strike};return api;
  };

})();
