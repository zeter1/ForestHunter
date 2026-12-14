// Art-only first-person props. Coordinates are arbitrary game units, not real-world specifications.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.assets??={};
  const {fillWeaponSurfacePixels,fillWalnutPixels,weaponPatternHash,fillTaigaPixels}=ns;
  const caches=new Map(), hands=new Map(),textures=new Map();
  const scopeHeight=.177,scopeFront=-.319;
  // Sight positions are in the decorative model's local space.
  const ironSights={
    pistol: {height:.0685,front:-.189,rear:.087},
    smg: {height:.108,front:-.239,rear:.105,frontBase:.033,rearBase:.076,gap:.017},
    shotgun: {height:.103,front:-.633,rear:.020,frontBase:.058,rearBase:.081,gap:.018},
    rifle: {height:.133,front:-.718,rear:-.157,frontBase:.024,rearBase:.092,gap:.016},
    crossbow: {height:.116,front:-.279,rear:.145,frontBase:.062,rearBase:.077,gap:.025},
    bazooka: {height:.142,front:-.703,rear:-.104}
  };
  function surface(T,kind){
    if(textures.has(kind))return textures.get(kind);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
    const c=canvas.getContext('2d'),im=c.createImageData(128,128),wood=kind==='wood'||kind==='viewWood';
    fillWeaponSurfacePixels(im.data,kind,wood);
    c.putImageData(im,0,0);const tex=new T.CanvasTexture(canvas);
    tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.encoding=T.sRGBEncoding;
    tex.repeat.set(wood?2:3,kind==='wood'?5:kind==='viewWood'?1:3);
    tex.forestSharedSurface=true;textures.set(kind,tex);return tex;
  }
  function palette(T){
    const material=(color,roughness,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
    const p={
      steel:material(0x41494b,.46,.38), edge:material(0x737b7d,.42,.28),
      black:material(0x292d2e,.76,.08), rubber:material(0x1b201f,.94),
      cloth:material(0x424a36,.92), seam:material(0x292e25,.95),
      glove:material(0x252b24,.89), pad:material(0x485041,.82),
      trim:material(0xa58c54,.72,.12)
    };
    for(const name of ["cloth","glove","pad","seam"])p[name].map=surface(T,"fabric");
    for(const [name,m] of Object.entries(p))m.userData.forestSurfaceKind=["cloth","glove","pad","seam"].includes(name)?"fabric":["steel","edge","trim"].includes(name)?"metal":"polymer";
    return p;
  }
  // Bevelled, closed render-only shapes; no internal or functional geometry.
  function roundedBox(T,w,h,d){
    const r=Math.min(w,h,d)*.13, x=w/2-r,y=h/2-r;
    const s=new T.Shape();s.moveTo(-x,-y);s.lineTo(x,-y);s.lineTo(x,y);s.lineTo(-x,y);s.closePath();
    const g=new T.ExtrudeGeometry(s,{depth:Math.max(.0001,d-2*r),bevelEnabled:true,bevelSize:r,bevelThickness:r,bevelSegments:2,steps:1,curveSegments:1});
    g.translate(0,0,-d/2+r);return g;
  }
  // Sculpted closed exterior cross-sections, in fictional game coordinates.
  // The simplified pickup path retains the old inexpensive bevels.
  function profileBox(T,w,h,d,style){
    const profiles={
      stock:[[.0,.62,.65,.08],[.07,.95,.94,0],[.32,.90,.88,-.02],[.68,.78,.70,-.06],[.94,.72,.69,-.04],[1,.54,.52,-.04]],
      grip:[[0,.62,.76,0],[.08,.91,.94,0],[.40,1,1,-.03],[.82,.85,.96,.04],[.95,.76,.87,.06],[1,.56,.67,.06]],
      body:[[0,.68,.66,.02],[.06,.94,.93,.01],[.22,1,1,0],[.78,1,.95,0],[.94,.90,.86,.02],[1,.65,.62,.03]],
      panel:[[0,.60,.60,0],[.10,.96,.94,0],[.90,.96,.94,0],[1,.60,.60,0]]
    };
    const rings=profiles[style]||profiles.body,N=16,positions=[],uv=[],index=[];
    for(const [z,sx,sy,dy] of rings){
      for(let j=0;j<N;j++){
        const a=j/N*Math.PI*2,c=Math.cos(a),q=Math.sin(a);
        positions.push(Math.sign(c)*Math.pow(Math.abs(c),.42)*w*.5*sx,
          Math.sign(q)*Math.pow(Math.abs(q),.42)*h*.5*sy+h*dy,(z-.5)*d);
        uv.push(j/N,z);
      }
    }
    for(let i=0;i<rings.length-1;i++)for(let j=0;j<N;j++){
      const a=i*N+j,b=i*N+(j+1)%N;index.push(a,b,b+N,a,b+N,a+N);
    }
    for(const end of [0,rings.length-1]){
      const [z,,,dy]=rings[end],center=positions.length/3;
      positions.push(0,h*dy,(z-.5)*d);uv.push(.5,z);
      for(let j=0;j<N;j++){const a=end*N+j,b=end*N+(j+1)%N;
        if(end===0)index.push(center,b,a);else index.push(center,a,b);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(index);g.computeVertexNormals();return g;
  }
  function mesh(T,g,mat,p,rot){
    const m=new T.Mesh(g,mat);m.position.set(...p);if(rot)m.rotation.set(...rot);return m;
  }
  function ell(T,mat,p,r){
    const m=mesh(T,new T.SphereGeometry(1,10,6),mat,p);m.scale.set(...r);return m;
  }
  function bar(T,mat,a,b,r1,r2=r1){
    const av=new T.Vector3(...a),bv=new T.Vector3(...b),dir=bv.clone().sub(av);
    const m=new T.Mesh(new T.CylinderGeometry(r2,r1,dir.length(),10,1),mat);
    m.position.copy(av.add(bv).multiplyScalar(.5));
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());return m;
  }
  // Merge decorative pieces by material for inexpensive draw calls. Every source is static.
  function batch(T,root){
    root.updateMatrixWorld(true);
    const groups=new Map();
    root.traverse(o=>{
      if(!o.isMesh||Array.isArray(o.material))return;
      const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      const arrays=groups.get(o.material)||{p:[],n:[],uv:[],color:[]};
      for(const [key,name] of [['p','position'],['n','normal'],['uv','uv'],['color','color']]){
        const a=g.getAttribute(name);
        if(a)for(const v of a.array)arrays[key].push(v);
      }
      groups.set(o.material,arrays);g.dispose();
    });
    const result=new T.Group();
    for(const [mat,a] of groups){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(a.p,3));
      g.setAttribute('normal',new T.Float32BufferAttribute(a.n,3));
      if(a.uv.length===a.p.length/3*2)g.setAttribute('uv',new T.Float32BufferAttribute(a.uv,2));
      if(a.color.length===a.p.length)g.setAttribute('color',new T.Float32BufferAttribute(a.color,3));
      g.computeBoundingSphere();g.userData.forestSharedWeapon=true;
      mat.userData.forestSharedWeapon=true;
      if(mat.isMeshStandardMaterial&&!mat.transparent&&g.attributes.uv&&!mat.userData.forestSurface&&!mat.userData.ownFinish){
        const kind=mat.userData.forestSurfaceKind||"polymer";
        ns.bindSurface(T,mat,kind,{normalScale:kind==="metal"?.17:kind==="fabric"?.27:.30});
      }
      result.add(new T.Mesh(g,mat));
    }
    return result;
  }
  // Packed Blender meshes are decoded only while building cached poses.
  function rangerArt(T,part,p,source=ns.eger){
    const group=new T.Group();
    for(const [key,[vertices,indices,contact]] of Object.entries(source[part])){
      const unpack=encoded=>Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)).buffer;
      const data=new Int16Array(unpack(vertices)),geo=new T.BufferGeometry();
      for(const [name,offset,size] of [['position',0,3],['normal',3,3],['uv',6,2]]){
        const values=new Float32Array(data.length/8*size);
        for(let i=0;i<values.length;i++)values[i]=data[Math.floor(i/size)*8+offset+i%size]/32000;
        geo.setAttribute(name,new T.BufferAttribute(values,size));
      }
      geo.setIndex(new T.BufferAttribute(new Uint16Array(unpack(indices)),1));
      // Optional Blender contact shade, one byte per vertex. Keep the shared palette intact.
      const material=contact?p[key].clone():p[key];
      if(contact){
        const shade=new Uint8Array(unpack(contact)),rgb=new Float32Array(shade.length*3);
        for(let i=0;i<shade.length;i++)rgb.fill(shade[i]/255,i*3,i*3+3);
        geo.setAttribute('color',new T.BufferAttribute(rgb,3));
        material.vertexColors=true;
      }
      group.add(new T.Mesh(geo,material));
    }
    return group;
  }
  function walnut(T,check,figured=false){
    const key=figured?'rifleGrain':check?'egerCheck':'egerGrain';
    if(textures.has(key))return textures.get(key);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
    const c=canvas.getContext('2d'),img=c.createImageData(512,512);
    fillWalnutPixels(img.data,check,figured);
    c.putImageData(img,0,0);
    if(figured){
      // Sparse pale nicks across the varnish, independent of the gameplay RNG.
      for(let i=1;i<200;i++){
        const x=(i*67+i*i*13)%511,y=(i*37+i*i*29)%509;
        c.fillStyle=i%3?'rgba(246,215,166,.55)':'rgba(72,40,25,.45)';
        c.fillRect(x,y,1+(i%3)*.65,1.3+(i%7)*.8);
      }
    }
    const map=new T.CanvasTexture(canvas);map.encoding=T.sRGBEncoding;map.anisotropy=4;
    map.forestSharedSurface=true;textures.set(key,map);return map;
  }
  function egerFinish(T,p){
    function finish(color,roughness,metalness,map=null){
      const m=new T.MeshStandardMaterial({color,roughness,metalness,map});
      m.userData.ownFinish=true;return m;
    }
    p.walnut=finish(0x381608,.59,0,walnut(T,false));
    p.check=finish(0x301005,.74,0,walnut(T,true));
    p.slate=finish(0x181b1c,.46,.44);p.steel=finish(0x0d1114,.37,.45);
    p.gold=finish(0xb27727,.39,.45);p.red=finish(0x980b04,.57,.06);
  }
  function forestFinish(T,p){
    const finish=(color,roughness,metalness=.44,map=null)=>{
      const m=new T.MeshStandardMaterial({color,roughness,metalness,map});
      m.userData.ownFinish=true;return m;
    };
    p.chestnut=finish(0x341107,.47,.02,walnut(T,false,true));
    p.satin=finish(0x101318,.36);p.iron=finish(0x0b0e11,.46);
    p.black=finish(0x050607,.69,.19);p.lip=finish(0x393126,.45);
    p.amber=finish(0x532c17,.73,.02);p.steel=p.satin;
  }
  function riflePose(T,left,part,taiga){
    const hold=taiga?new T.Vector3(-.082,-.081,.021):new T.Vector3(-.072,-.141,-.002);
    const offset=new T.Vector3();
    const thumb=left.pivot.getObjectByName('egerThumb');
    const smooth=T.MathUtils.smoothstep;
    return (p,s,empty,kick)=>{
      const reach=s*(smooth(p,.025,.21)-smooth(p,.76,.98));
      const out=s*(smooth(p,.21,.42)-smooth(p,.545,.76));
      const low=s*(smooth(p,.36,.48)-smooth(p,.52,.62));
      const turn=s*Math.sin(Math.PI*smooth(p,.21,.76));
      part.rotation.set((taiga?.38:.26)*out,.24*turn,-.16*out);
      part.position.set((taiga?-.12:-.088)*out,-.20*out-.56*low,.054*turn);
      left.pivot.position.lerp(hold,reach);
      left.pivot.position.y-=.088*Math.sin(Math.PI*reach);
      left.pivot.position.x-=.05*Math.sin(Math.PI*reach);
      left.pivot.position.add(offset.copy(hold).applyQuaternion(part.quaternion).sub(hold)).add(part.position);
      left.pivot.rotateX((taiga?-1.42:-1.28)*reach);
      left.pivot.quaternion.premultiply(part.quaternion);
      thumb.rotation.z=s*(.17*Math.sin(Math.PI*reach)-.04*kick)-(taiga?.14*reach:0);
      if(empty)left.pivot.rotation.x+=.12*s*Math.sin(Math.PI*smooth(p,.75,.98));
    };
  }
  function rangerPalette(T){
    const p=palette(T);
    p.glove.color.setHex(0x0e100b);p.pad.color.setHex(0x202315);
    p.cloth.color.setHex(0x1b200e);p.seam.color.setHex(0x191b11);
    p.olive=p.cloth;p.leather=p.seam;
    p.seam.color.setHex(0x0b0c08);
    p.stitch=new T.MeshStandardMaterial({color:0x9b7846,roughness:.88});
    return p;
  }
  // Three small, cached colour maps. Keep the fine variation stable during camera motion.
  function taigaMap(T,kind){
    const key='taiga-'+kind;
    if(textures.has(key))return textures.get(key);
    const n=kind==='grain'?512:256,canvas=document.createElement('canvas');
    canvas.width=canvas.height=n;
    const c=canvas.getContext('2d'),im=c.createImageData(n,n);
    const hash=weaponPatternHash;
    fillTaigaPixels(im.data,n,kind);
    c.putImageData(im,0,0);
    for(let i=1;kind!=='nubuck'&&i<(kind==='graphite'?23:200);i++){
      const x=n*(.5+hash(i,8)),y=n*(.5+hash(36,i));
      c.strokeStyle=i%4?'rgba(234,216,184,.32)':'rgba(34,26,23,.32)';
      c.lineWidth=.35+Math.abs(hash(i,23));
      c.beginPath();c.moveTo(x,y);c.lineTo(x+2*hash(i,7),y+9*(.5+hash(i,14)));c.stroke();
    }
    const tex=new T.CanvasTexture(canvas);tex.encoding=T.sRGBEncoding;tex.anisotropy=4;
    tex.forestSharedSurface=true;textures.set(key,tex);return tex;
  }
  function taigaGloves(T,field,lip,key='sniper',source=ns.taiga){
    const panels={lip,glove:field.glove.clone(),suede:field.seam.clone(),welt:field.pad.clone(),tack:field.stitch.clone()};
    panels.glove.color.setHex(0x101209);
    panels.suede.color.setHex(0x0b0b0a);
    panels.suede.roughness=.72;
    for(const panel of [panels.suede,panels.glove]){
      panel.map=taigaMap(T,'hide');panel.userData.ownFinish=true;
    }
    field.cloth.color.setHex(0x121608);
    field.stitch.color.setHex(0x302713);
    field.pad.color.setHex(0x16190d);
    if(key==='smg'){
      panels.glove.color.setHex(0x222011);panels.suede.color.setHex(0x141410);
      field.cloth.color.setHex(0x181a09);
    }
    hands.set(key+'-sleeve',sleeve(T,field,true));
    panels.welt.color.setHex(0x060704);
    panels.tack.color.setHex(0x392d1d);
    const make=piece=>batch(T,rangerArt(T,piece,panels,source));
    const palm=make('Left'),thumb=make('Thumb');
    thumb.name='egerThumb';palm.add(thumb);
    hands.set(key+'-left',palm);hands.set(key+'-right',make('Right'));
    return rangerArt(T,'Press',panels,source);
  }
  function egerPose(T,left,carrier){
    const thumb=left.pivot.getObjectByName('egerThumb');
    const fresh=carrier.children.filter(o=>o.material.userData.ownFinish);

    const socket=new T.Vector3(-.096,-.111,.009),smooth=T.MathUtils.smoothstep;
    const offset=new T.Vector3();
    return (p,s,kick)=>{
      const reach=s*(smooth(p,.04,.24)-smooth(p,.79,.99));
      const out=s*(smooth(p,.24,.46)-smooth(p,.53,.79));
      const swing=s*Math.sin(Math.PI*smooth(p,.24,.79));
      for(const row of fresh)row.visible=!!s&&p>=.49&&p<.78;
      carrier.rotation.set(.19*out,.32*swing,-.16*out);
      const dip=s*(smooth(p,.36,.48)-smooth(p,.50,.61));
      carrier.position.set(-.149*out,-.153*Math.sqrt(out)-.46*dip,.042*swing+.055*dip);
      left.pivot.position.lerp(socket,reach);
      left.pivot.position.y-=.054*Math.sin(Math.PI*reach);
      left.pivot.position.add(offset.copy(socket).applyQuaternion(carrier.quaternion).sub(socket)).add(carrier.position);
      left.pivot.quaternion.premultiply(carrier.quaternion);
      thumb.rotation.z=s*(.12*Math.sin(Math.PI*reach)-.04*kick);
    };
  }

  function glove(T,side,p,{animatedIndex=false,field=false}={}){
    const g=new T.Group();
    // Joined, asymmetric palm, curved articulated-looking fingers and knuckle pads.
    g.add(ell(T,p.glove,[0,-.008,.004],[.045,.056,.039]));
    g.add(ell(T,p.pad,[side*.027,.009,.023],[.023,.040,.021]));
    g.add(ell(T,p.glove,[0,-.044,.015],[.039,.034,.034]));
    for(let i=animatedIndex?1:0;i<4;i++){
      const y=.039-i*.025,short=i===3?.83:i===0?.91:1;
      const a=[-side*.026,y,-.021],b=[-side*.050*short,y-.003,-.032],
        c=[-side*.060*short,y-.006,.001],d=[-side*.039*short,y-.008,.029];
      g.add(ell(T,p.glove,a,[.023,.015,.020]),bar(T,p.glove,a,b,.014,.013),
        ell(T,p.glove,b,[.015,.014,.016]),bar(T,p.glove,b,c,.013,.012),
        ell(T,p.glove,c,[.013,.013,.014]),bar(T,p.glove,c,d,.012,.010),ell(T,p.glove,d,[.012,.011,.014]));
      const pad=[-side*.047*short,y+.006,-.013];
      g.add(field?mesh(T,profileBox(T,.020,.010,.030,'panel'),p.pad,pad,[0,side*.18,.12]):
        ell(T,p.pad,pad,[.012,.006,.018]));
    }
    const a=[side*.033,.031,.013],b=[side*.048,.045,-.009],c=[side*.018,.047,-.034];
    g.add(bar(T,p.glove,a,b,.018),ell(T,p.glove,b,[.018,.017,.018]),bar(T,p.glove,b,c,.018,.013),ell(T,p.glove,c,[.014,.013,.014]));
    for(let i=0;i<3;i++)g.add(ell(T,p.seam,[side*.050,.022-i*.024,.011],[.003,.002,.023]));
    g.add(ell(T,p.glove,[0,-.060,.019],[.041,.023,.040]),
      ell(T,p.pad,[side*.024,-.052,.050],[.018,.012,.007]));
    if(field){
      for(let j=0;j<7;j++){
        const y=-.024+j*.009,x=side*(.05-.006*(j-3)**2/9);
        g.add(bar(T,p.stitch,[x,y,.026],[x,y+.005,.026],.0011));
      }
      g.scale.set(.94,1,.95);
    }
    return batch(T,g);
  }
  function ravenGripGlove(T,p){
    const g=new T.Group();
    const wrist=[0,-.058,.019],heel=[.007,-.035,.013];
    g.add(ell(T,p.glove,wrist,[.038,.023,.032]),
      bar(T,p.glove,wrist,heel,.026,.030),
      ell(T,p.glove,heel,[.026,.028,.027]),
      ell(T,p.glove,[.010,-.003,.009],[.025,.046,.032]),
      ell(T,p.pad,[.028,-.010,.012],[.009,.033,.024]),
      ell(T,p.glove,[-.010,.025,.014],[.027,.023,.023]));
    const finger=(points,radius)=>{
      const curve=new T.CatmullRomCurve3(points.map(point=>new T.Vector3(...point)));
      g.add(new T.Mesh(new T.TubeGeometry(curve,12,radius,7,false),p.glove),
        ell(T,p.glove,points.at(-1),[radius,radius,radius]));
    };
    // Each finger wraps continuously across the front of the decorative grip.
    for(let i=0;i<3;i++){
      const y=.019-i*.025,front=-.077+i*.009;
      finger([[.014,y+.003,.015],[.014,y-.001,front+.029],[-.006,y-.004,front],
        [-.041,y-.008,front-.002],[-.069+i*.008,y-.013,front+.010]],.011-i*.0008);
    }
    finger([[.015,.034,.010],[.015,.049,-.031],[.008,.055,-.065],
      [-.010,.052,-.090]],.010);
    finger([[-.011,.016,.024],[-.028,.032,.011],[-.046,.043,-.004],
      [-.062,.037,-.012]],.012);
    g.add(bar(T,p.seam,[.014,-.060,.043],[-.023,-.057,.042],.004));
    return batch(T,g);
  }
  function pistolPressArt(T,p,joint){
    const contact=new T.Group();
    const profile=new T.Shape();
    profile.moveTo(-.080,-.060);
    profile.quadraticCurveTo(-.048,-.088,-.074,-.105);
    profile.quadraticCurveTo(-.077,-.110,-.069,-.109);
    profile.bezierCurveTo(-.046,-.103,-.030,-.079,-.050,-.060);
    profile.closePath();
    const shape=new T.ExtrudeGeometry(profile,{depth:.021,bevelSize:.0018,bevelThickness:.002,
      bevelSegments:2,steps:1,curveSegments:6});
    shape.translate(0,0,-.0105).rotateY(-Math.PI/2);
    p.black.color.setHex(0x0d0f11);
    p.black.userData.ownFinish=true;
    const hook=new T.Mesh(shape,p.black);
    const stripe=new T.QuadraticBezierCurve3(new T.Vector3(-.0125,-.069,-.051),
      new T.Vector3(-.0125,-.091,-.042),new T.Vector3(-.0125,-.104,-.066));
    hook.add(new T.Mesh(new T.TubeGeometry(stripe,10,.0011,6,false),p.trim));
    const trigger=batch(T,hook);
    trigger.name='triggerArt';
    const curve=new T.CatmullRomCurve3([
      joint,new T.Vector3(.048,-.089,-.048),
      new T.Vector3(.035,-.090,-.069),new T.Vector3(.015,-.091,-.077),
      new T.Vector3(0,-.092,-.0785),new T.Vector3(-.019,-.092,-.075),
      new T.Vector3(-.030,-.091,-.065),new T.Vector3(-.033,-.091,-.053)
    ]);
    const finger=new T.Mesh(new T.TubeGeometry(curve,24,.014,12,false),p.glove);
    finger.add(ell(T,p.glove,curve.points.at(-1).toArray(),[.014,.0138,.011]));
    const welt=new T.CatmullRomCurve3([
      new T.Vector3(-.017,-.097,-.088),new T.Vector3(-.034,-.097,-.080),
      new T.Vector3(-.043,-.096,-.064),new T.Vector3(-.046,-.096,-.052),
      new T.Vector3(-.042,-.096,-.046),new T.Vector3(-.033,-.096,-.043)
    ]);
    finger.add(new T.Mesh(new T.TubeGeometry(welt,16,.0014,6,false),p.seam));
    const thread=t=>welt.getPointAt(t).add(new T.Vector3(-.0012,-.0005,0)).toArray();
    for(let i=0;i<8;i++){
      finger.add(bar(T,p.stitch,thread(i/8),thread((i+.56)/8),.00068));
    }
    const distal=batch(T,finger);
    distal.name='pistol-index-outer';
    contact.add(trigger,distal);
    return contact;
  }
  function pistolPress(T,rig,p){
    // Both surfaces move together. Only the span back to the palm changes length.
    const joint=new T.Vector3(.049,-.089,-.018),palmZ=.096;
    if(!hands.has('pistol-press'))hands.set('pistol-press',pistolPressArt(T,p,joint));
    const contact=hands.get('pistol-press').clone(true);
    contact.name='pistol-press';
    const proximal=new T.Mesh(new T.CylinderGeometry(.014,.017,1,12),p.glove);
    proximal.rotation.x=-Math.PI/2;
    rig.add(proximal,contact);
    const pose=amount=>{
      contact.position.z=.005+.018*amount;
      const end=joint.z+contact.position.z;
      proximal.position.set(joint.x,joint.y,(palmZ+end)*.5);
      proximal.scale.y=palmZ-end;
    };
    let remaining=0;
    pose(0);
    return {
      press(){remaining=.16;pose(1);},
      update(dt){
        if(remaining===0)return;
        remaining=Math.max(0,remaining-dt);
        pose(Math.min(1,remaining/.095));
      }
    };
  }
  function sleeve(T,p,tailored=false){
    const g=new T.Group();
    // Original Blender-baked continuous cloth envelope with UVs and smooth folds.
    // Preserve the wrist origin and arm end so existing cosmetic poses still fit.
    const a=ns.viewSleeve;
    if(a){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(a.position,3));
      geo.setAttribute('normal',new T.Float32BufferAttribute(a.normal,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(a.uv,2));
      // A tapered wrist and cloth folds under the shared leather cuff.
      const pos=geo.attributes.position;
      for(let i=0;i<pos.count;i++){
        const z=pos.getZ(i),x=pos.getX(i),center=-.065*z/.32,y=pos.getY(i)-center;
        const t=z/.32,angle=Math.atan2(y,x);
        const fold=Math.sin(38*t+1.5*Math.sin(2*angle+12*t));
        const rumple=tailored?.036*Math.sin(t*56+1.7*Math.cos(3*angle-7*t))-.01:0;
        const shape=.82+.17*t+((tailored?.11:.055)*fold+.05*fold*fold+rumple)*T.MathUtils.smoothstep(t,.25,.5);
        pos.setXYZ(i,x*shape,center+y*shape,z);
        const n=geo.attributes.normal;
        if(Math.abs(n.getZ(i))<.8)n.setZ(i,n.getZ(i)-(tailored?.36:.23)*Math.cos(38*t+1.5*Math.sin(2*angle+12*t)));
      }
      geo.normalizeNormals();
      g.add(mesh(T,geo,p.cloth,[0,0,0]));
    }else{
      g.add(bar(T,p.cloth,[0,0,0],[0,-.021,.105],.048,.063),
        bar(T,p.cloth,[0,-.021,.105],[0,-.065,.32],.063,.084));
    }
    const cuff=rangerArt(T,'Cuff',p);
    cuff.rotation.x=Math.atan2(.065,.32);
    g.add(cuff);
    return batch(T,g);
  }
  function addIronSights(T,p,art,type){
    const {height,front,rear,frontBase,rearBase,gap}=ironSights[type];
    const box=(material,w,h,d,x,y,z)=>art.add(mesh(T,new T.BoxGeometry(w,h,d),material,[x,y,z]));
    const contrast=new T.MeshBasicMaterial({color:0xcfa874,toneMapped:false});
    const crown=type==='shotgun'?.008:.015;
    const support=height-frontBase-crown;
    if(type==='crossbow'){
      for(const side of [-1,1]){
        art.add(bar(T,p.steel,[side*.029,.032,front],[side*.015,height-.018,front],.007));
        box(p.edge,.006,.005,.002,side*.018,height-.006,rear+.014);
      }
      box(p.steel,.041,.009,.023,0,height-.019,front);
    }else box(p.steel,type==='shotgun'?.013:gap*1.6,support,type==='shotgun'?.02:.034,0,frontBase+support/2,front);
    if(type==='shotgun'){
      art.add(ell(T,contrast,[0,height-.004,front],[.005,.004,.005]));
    }else{
      box(p.black,.010,crown,.020,0,height-crown/2,front);
      box(contrast,.007,.005,.002,0,height-.0035,front+.011);
      if(type==='rifle'){
        for(const side of [-1,1]){
          box(p.steel,.009,crown+.015,.026,side*gap,height-.007-(crown+.015)/2,front);
        }
      }
    }
    const rearSupport=height-rearBase-.012;
    box(p.steel,.025,rearSupport,.032,0,rearBase+rearSupport/2,rear);
    box(p.steel,gap+.024,.008,.024,0,height-.016,rear);
    for(const side of [-1,1]){
      box(p.black,.012,.014,.025,side*(gap+.012)/2,height-.007,rear);
    }
  }
  // Hand-painted enamel, threaded rubber trim and stencil share the same UV cache.
  function gromFinish(T,key){
    if(textures.has(key))return textures.get(key);
    const c=document.createElement('canvas'),badge=key==='grom-badge';
    c.width=badge?1024:256;c.height=badge?208:256;
    const ctx=c.getContext('2d');
    ctx.fillStyle=badge?'#605d42':'#e2dfd8';ctx.fillRect(0,0,c.width,c.height);
    if(badge){
      ctx.fillStyle='#eddfba';
      for(const [x,y,h] of [[76,162,122],[141,183,164],[209,162,116]]){
        ctx.fillRect(x-5,y-23,10,26);
        for(let i=0;i<3;i++){
          const base=y-h*(.49-.19*i),r=h*(.183+.06*i);
          ctx.beginPath();ctx.moveTo(x,base-.37*h);ctx.lineTo(x-r,base);ctx.lineTo(x+r,base);ctx.fill();
        }
      }
      ctx.font='900 152px Georgia,serif';ctx.textBaseline='middle';
      ctx.save();ctx.translate(296,117);ctx.scale(706/ctx.measureText('ГРОМ-7').width,1);
      ctx.fillText('ГРОМ-7',0,0);
      ctx.restore();
      ctx.fillStyle='#605d42';
      for(const x of [333,471,628,726,943])ctx.fillRect(x,26,7,154);
    }else if(key==='grom-tread'){
      ctx.lineWidth=3;ctx.strokeStyle='#a19d92';
      for(let y=-8;y<270;y+=16){
        ctx.beginPath();
        for(let x=0;x<=256;x+=16)ctx.lineTo(x,y+(x%32===0?0:8));
        ctx.stroke();
      }
    }
    const pixels=ctx.getImageData(0,0,c.width,c.height),a=pixels.data;
    let seed=7459;
    for(let i=0;i<a.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const n=(seed%29)-14-(seed%151===0?68:0);
      for(let j=0;j<3;j++)a[i+j]+=n;
    }
    ctx.putImageData(pixels,0,0);
    if(key==='grom-paint'){
      ctx.strokeStyle='#fffbea';ctx.lineWidth=1.6;
      for(let i=1;i<72;i++){
        const x=i*i*67%256,y=i*193%256;
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+2+i%8,y+(i%7)-3);ctx.stroke();
      }
    }
    const tex=new T.CanvasTexture(c);tex.anisotropy=4;tex.encoding=T.sRGBEncoding;
    if(!badge){
      tex.wrapS=tex.wrapT=T.RepeatWrapping;
      tex.repeat.set(key==='grom-tread'?11:3,key==='grom-tread'?1.5:1);
    }
    tex.forestSharedSurface=true;textures.set(key,tex);return tex;
  }
  function gromMaterials(T){
    const p={};
    for(const [key,color,roughness,metalness] of [
      ['olive',0x504b24,.64,.19],['iron',0x23211f,.57,.23],['dark',0x0b0a09,.82,.08],
      ['lip',0x595449,.46,.24],['tread',0x1b1917,.88,0],['band',0xc17b09,.68,.1],
      ['badge',0xbababa,.76,.1],['amber',0x542000,.47,.12],['signal',0x46c51b,.33,0]
    ]){
      const mat=p[key]=new T.MeshStandardMaterial({color,roughness,metalness});
      mat.userData.ownFinish=true;mat.name='grom-'+key;
      if(key==='signal'||key==='amber')mat.emissive.setHex(key==='amber'?0x532100:0x36c409);
      else mat.map=gromFinish(T,key==='badge'||key==='tread'?'grom-'+key:'grom-paint');
    }
    return p;
  }
  function gromGloves(T){
    const field=rangerPalette(T);
    field.cloth.color.setHex(0x191907);field.pad.color.setHex(0x0d0e08);field.stitch.color.setHex(0x39301e);
    hands.set('grom-sleeve',sleeve(T,field,true));
    const p={glove:field.glove,suede:field.pad,welt:field.seam,tack:field.stitch,lip:field.stitch};
    for(const [k,v] of Object.entries({glove:0x0b0b07,suede:0x212013,welt:0x050504})){
      p[k].color.setHex(v);p[k].map=taigaMap(T,'hide');p[k].userData.ownFinish=true;
    }
    const glove=key=>batch(T,rangerArt(T,key,p,ns.grom));
    const palm=glove('Left'),thumb=glove('Thumb');
    thumb.name='gromThumb';palm.add(thumb);
    hands.set('grom-left',palm);hands.set('grom-right',glove('Right'));
    return rangerArt(T,'Press',p,ns.grom);
  }
  ns.createGromFlight=T=>batch(T,rangerArt(T,'Flight',gromMaterials(T),ns.grom));
  // UVs on the wide facets come from Blender. Reserve the top row for the bevels.
  function sobolFinish(T,beads){
    const key=beads?'sobol-rain':'sobol-relief';
    if(textures.has(key))return textures.get(key);
    const canvas=document.createElement('canvas');
    canvas.width=1024;canvas.height=256;
    const ctx=canvas.getContext('2d');
    if(beads){
      ctx.fillStyle='#111';ctx.fillRect(0,0,1024,256);
      for(let i=1;i<=180;i++){
        const x=i*347%1024,y=(i*173+i*i*17)%251,r=1.5+4*(.5+.5*Math.sin(i*81))**4;
        const drop=ctx.createRadialGradient(x,y,0,x,y,r);
        drop.addColorStop(0,'#fff');drop.addColorStop(.70,'#999');drop.addColorStop(1,'#111');
        ctx.fillStyle=drop;ctx.fillRect(x-r,y-r,2*r,2*r);
      }
    }else{
      ctx.fillStyle=ctx.createPattern(taigaMap(T,'graphite').image,'repeat');ctx.fillRect(0,0,1024,256);
      ctx.beginPath();ctx.rect(151,21,308,216);ctx.clip();
      const ink=ctx.createLinearGradient(150,0,455,0);
      for(const [x,a] of [[0,0],[.15,.85],[.46,1],[.85,.32],[1,0]])ink.addColorStop(x,'rgba(255,244,218,'+a+')');
      ctx.strokeStyle=ink;
      for(let k=-13;k<=16;k++){
        ctx.beginPath();
        for(let x=150;x<=460;x+=3){
          const y=131+k*10+28*Math.sin(.028*x+.06*k)+15*Math.sin(.046*x-.14*k)+6*Math.sin(.067*x+.07*k);
          ctx.lineTo(x,y);
        }
        ctx.lineWidth=k%4?1.8:3.3;ctx.stroke();
      }
    }
    const map=new T.CanvasTexture(canvas);map.anisotropy=4;
    if(!beads)map.encoding=T.sRGBEncoding;
    map.forestSharedSurface=true;textures.set(key,map);return map;
  }
  function sobolArt(T,p,frame,crown,insert,firstPerson){
    const olive=p.rubber.clone(),amber=new T.MeshBasicMaterial({color:0xff8405,toneMapped:false});
    olive.name='sobol-enamel';olive.color.setHex(0x343719);olive.roughness=.71;
    p.steel.name='sobol-charcoal';p.steel.color.setHex(0x282b30);p.steel.metalness=.29;
    p.black.color.setHex(0x07080a);p.edge.color.setHex(0x686967);
    p.trim.color.setHex(0xae632d);p.trim.metalness=.28;p.trim.roughness=.32;
    p.trim.userData.ownFinish=true;
    for(const m of [p.steel,p.edge,olive]){
      m.map=taigaMap(T,'graphite');m.userData.ownFinish=true;
    }
    const finish={iron:p.steel,satin:p.edge,black:p.black,lip:p.trim,olive,amber,glove:p.glove};
    p.glove.color.setHex(0x0b0b09);
    frame.add(rangerArt(T,firstPerson?'Body':'World',finish,ns.sobol));
    if(firstPerson){
      const finishSteel=p.steel.clone();
      finishSteel.map=sobolFinish(T,false);finishSteel.bumpMap=sobolFinish(T,true);
      finishSteel.bumpScale=0;
      crown.add(rangerArt(T,'Crown',{...finish,iron:finishSteel},ns.sobol));
      insert.add(rangerArt(T,'Insert',finish,ns.sobol));
    }
  }
  function fieldBizon(T,p,art,magazine,kick,firstPerson){
    const paint={iron:p.steel,slate:p.edge,trim:p.trim,dark:p.black,gold:p.rubber};
    paint.iron.color.setHex(0x28292b);
    paint.slate.color.setHex(0x17181b);
    paint.trim.color.setHex(0x454239);
    paint.dark.color.setHex(0x101011);
    paint.gold.color.setHex(0x994903);
    for(const material of [paint.iron,paint.slate,paint.trim]){
      material.map=taigaMap(T,'patina');
      material.userData.ownFinish=true;
    }
    art.add(rangerArt(T,firstPerson?'Body':'World',paint,ns.bizon));
    if(!firstPerson)return;
    magazine.add(rangerArt(T,'Roll',paint,ns.bizon));
    const press=taigaGloves(T,rangerPalette(T),p.trim,'smg',ns.bizon);
    kick.add(press);
  }
  // Raven X1. Only the visible shell is modelled. Moving artwork is batched separately.
  function ravenFinish(T,mark){
    const key=mark?'ravenMark':'ravenWeave';
    if(textures.has(key))return textures.get(key);
    const c=document.createElement('canvas');c.width=256;c.height=mark?64:256;
    const ctx=c.getContext('2d');
    ctx.fillStyle='#161d20';ctx.fillRect(0,0,c.width,c.height);
    if(mark){
      ctx.fillStyle='#cf4129';ctx.fillRect(4,4,8,56);
      ctx.fillStyle='#efcf94';ctx.font='bold 34px sans-serif';ctx.fillText('RAVEN  X1',24,36);
      ctx.font='bold 13px monospace';ctx.fillText('FOREST HUNTER   /   FH-006',26,54);
    }else{
      for(let y=0;y<32;y++)for(let x=0;x<32;x++){
        const a=(x+y)%4<2;
        for(let i=0;i<8;i++){
          const v=46+(a?22:0)+Math.round(Math.sin(i*.45)*16)-(i%2)*6;
          ctx.fillStyle='rgb('+v+','+(v+4)+','+(v+6)+')';
          ctx.fillRect(x*8+(a?i:0),y*8+(a?0:i),a?1:8,a?8:1);
        }
      }
    }
    const map=new T.CanvasTexture(c);map.encoding=T.sRGBEncoding;map.forestSharedSurface=true;
    map.wrapS=map.wrapT=T.RepeatWrapping;
    if(!mark)map.repeat.set(2,1);
    textures.set(key,map);return map;
  }
  function fieldRaven(T,p,art,bolt,cord,view){
    const finish=(color,roughness,metalness,kind,map)=>{
      const m=new T.MeshStandardMaterial({color,roughness,metalness,map:map||null});
      if(map)m.userData.forestSurface=kind;
      else m.userData.forestSurfaceKind=kind;
      return m;
    };
    const wood=finish(0x622b14,.56,.03,'wood'),red=finish(0xb01e10,.50,.13,'polymer');
    wood.map=surface(T,'viewWood');
    const carbon=finish(0x8c949e,.42,.23,'carbon',ravenFinish(T,false));
    p.steel.color.setHex(0x242c32);p.black.color.setHex(0x111618);p.rubber.color.setHex(0x101212);
    p.edge.color.setHex(0x556069);p.trim.color.setHex(0xb69152);
    const box=(mat,w,h,d,x,y,z,rot,style='panel')=>art.add(mesh(T,
      view?profileBox(T,w,h,d,style):new T.BoxGeometry(w,h,d),mat,[x,y,z],rot));
    // Swept chamfered ribbons give the wings a stepped profile and continuous grain.
    const ribbon=(side,mat,section,dy,thickness,width)=>{
      const pos=[],uv=[],idx=[];
      const ring=[[-.8,-1],[-1,-.48],[-1,.48],[-.8,1],[.8,1],[1,.48],[1,-.48],[.8,-1],[-.8,-1]];
      section.forEach(([x,y,z,d],i)=>{
        ring.forEach(([v,h],j)=>{
          pos.push(side*x,y+dy+h*thickness,z+v*d*width);
          uv.push(x*5,j/8);
          if(i&&j){
            const a=i*9+j;
            idx.push(a-10,a-9,a,a-10,a,a-1);
          }
        });
      });
      if(side<0)idx.reverse();
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geo.setIndex(idx);geo.computeVertexNormals();art.add(new T.Mesh(geo,mat));
    };
    box(p.black,.114,.081,.575,0,-.013,-.012,null,'body');
    box(wood,.099,.092,.259,0,-.025,.136,[-.10,0,0],'stock');
    box(p.rubber,.077,.137,.080,0,-.094,.106,[-.24,0,0],'grip');
    box(p.rubber,.105,.054,.203,0,-.053,-.133,null,'grip');
    box(p.steel,.088,.022,.49,0,.026,-.074);
    box(p.black,.033,.012,.449,0,.037,-.086);
    box(p.black,.098,.065,.132,0,.038,.181,null,'body');
    box(p.steel,.077,.023,.148,0,.071,.184);
    box(p.rubber,.105,.083,.048,0,-.011,.273,null,'stock');
    if(view){
      const label=finish(0xe1ded6,.61,.09,'raven',ravenFinish(T,true));
      art.add(mesh(T,new T.PlaneGeometry(.069,.018),label,[0,.083,.194],[-Math.PI/2,0,0]));
      box(p.black,.08,.033,.017,0,.054,.248);
      art.add(mesh(T,new T.PlaneGeometry(.073,.019),label,[0,.054,.257]));
    }
    for(const side of [-1,1]){
      const x=side;
      box(wood,.026,.057,.414,x*.052,-.007,-.002,null,'body');
      box(p.steel,.018,.024,.432,x*.041,.031,-.084);
      box(p.edge,.004,.004,.399,x*.031,.044,-.086);
      box(p.black,.034,.031,.111,x*.031,.056,.166);
      box(p.steel,.085,.067,.109,x*.063,.011,-.270,[0,side*.26,0],'body');
      const wing=[[.071,.023,-.271,.048],[.113,.036,-.289,.043],[.167,.045,-.302,.040],
        [.222,.053,-.295,.034],[.272,.056,-.273,.032],[.318,.059,-.236,.030],
        [.365,.061,-.180,.024],[.395,.064,-.127,.020]];
      ribbon(side,carbon,wing,0,.011,1);
      ribbon(side,p.steel,wing,-.026,.007,.94);
      if(view){
        ribbon(side,red,wing,.011,.0015,.095);
        ribbon(side,p.edge,wing,-.015,.002,.83);
        for(let i=0;i<6;i++)box(p.black,.008,.036,.009,x*.064,-.012,-.156+i*.019,[-.26,0,0]);
        for(const z of [-.218,.023,.152]){
          art.add(bar(T,p.black,[x*.060,0,z],[x*.067,0,z],.011),
            bar(T,p.edge,[x*.067,0,z],[x*.068,0,z],.006));
        }
      }
      box(p.black,.043,.052,.086,x*.110,.026,-.282,[0,side*.28,0],'body');
      box(red,.008,.053,.085,x*.127,.027,-.287,[0,side*.28,0]);
      for(const [u,y,z,r] of [[.078,.047,-.266,.019],[.396,.061,-.121,.039]]){
        const at=(h)=>[side*u,y+h,z];
        art.add(bar(T,p.black,at(-.035),at(.009),r),
          bar(T,p.edge,at(.009),at(.012),r*.86),
          bar(T,p.steel,at(.012),at(.015),r*.72),
          bar(T,p.trim,at(.015),at(.018),r*.29));
        if(view&&u>.3){
          art.add(bar(T,red,at(-.018),at(-.012),r*1.03));
          for(let j=0;j<6;j++){
            const a=j*Math.PI/3;
            art.add(bar(T,p.black,[x*u+.020*Math.cos(a),y+.014,z+.020*Math.sin(a)],
              [x*u+.020*Math.cos(a),y+.016,z+.020*Math.sin(a)],.005));
          }
        }
      }
      // Local Z scale animates the whole V without allocating vertex buffers per frame.
      const pt=t=>[x*.396*(1-t),.056,t*.231];
      cord.add(bar(T,p.black,pt(0),pt(1),.0032),bar(T,red,pt(.10),pt(.22),.0039),
        bar(T,p.trim,pt(.185),pt(.20),.0041),bar(T,p.rubber,pt(.77),pt(1),.004));
      if(view)art.add(bar(T,p.black,[x*.396,.039,-.121],[-x*.112,.018,-.255],.0021));
    }
    // Local -Z is forward. Reuse this same artwork for the short flight effect.
    bolt.add(bar(T,p.steel,[0,0,-.243],[0,0,.227],.008),
      bar(T,p.edge,[0,0,-.250],[0,0,-.203],.009),
      bar(T,p.edge,[0,0,-.250],[0,0,-.306],.013,.0005),
      bar(T,p.trim,[0,0,.091],[0,0,.111],.0087),
      bar(T,red,[0,0,-.122],[0,0,-.097],.0086),
      bar(T,p.trim,[0,0,-.093],[0,0,-.083],.0086),
      bar(T,red,[0,0,.208],[0,0,.230],.009));
    for(const side of [-1,1]){
      const vane=new T.Shape();
      vane.moveTo(.106,0);vane.lineTo(.174,.022);vane.lineTo(.207,.022);vane.lineTo(.198,0);vane.closePath();
      const geo=new T.ExtrudeGeometry(vane,{depth:.0025,bevelEnabled:false});
      geo.rotateY(-Math.PI/2);geo.translate(0,.005,0);geo.rotateZ(side*.88);
      bolt.add(new T.Mesh(geo,red));
    }
  }

  function ravenGlove(T,p){
    const g=new T.Group();
    const wrist=[0,-.058,.019],palm=[-.011,-.011,.002];
    g.add(ell(T,p.glove,wrist,[.040,.033,.039]),bar(T,p.glove,wrist,palm,.034,.037),
      ell(T,p.glove,palm,[.032,.046,.054]),
      ell(T,p.pad,[-.031,-.010,.007],[.015,.035,.044]),
      bar(T,p.seam,[0,-.055,.019],[0,-.068,.022],.043),
      bar(T,p.pad,[0,-.050,.019],[0,-.056,.019],.044));
    for(let i=0;i<4;i++){
      const z=-.037+i*.024,q=i===3?.85:1;
      const a=[-.018,-.015,z],b=[.006,-.025,z],c=[.045*q,-.024,z],d=[.078*q,-.010,z-.003];
      g.add(ell(T,p.pad,a,[.022,.023,.013]),bar(T,p.glove,a,b,.014),
        bar(T,p.glove,b,c,.014,.012),ell(T,p.glove,c,[.012,.013,.012]),
        bar(T,p.glove,c,d,.012,.010),ell(T,p.glove,d,[.011,.011,.010]),
        bar(T,p.seam,[-.036,-.018,z],[-.038,.003,z-.003],.002));
    }
    const a=[-.011,.009,.030],b=[.006,.038,.009],c=[.010,.061,-.030];
    g.add(ell(T,p.glove,a,[.023,.024,.021]));
    const thumb=new T.Group();
    thumb.add(bar(T,p.glove,a,b,.021,.017),
      ell(T,p.glove,b,[.018,.018,.018]),bar(T,p.glove,b,c,.017,.013),
      ell(T,p.glove,c,[.013,.014,.014]),bar(T,p.pad,[-.006,.040,.006],[-.002,.058,-.026],.007));
    const palmMesh=batch(T,g),thumbMesh=batch(T,thumb);
    thumbMesh.name='ravenThumb';palmMesh.add(thumbMesh);
    return palmMesh;
  }

  function ravenPose(T,body,left){
    const arrow=body.getObjectByName('ravenBolt'),cord=body.getObjectByName('ravenCord');
    const thumb=left.pivot.getObjectByName('ravenThumb'),smooth=T.MathUtils.smoothstep;
    const target=new T.Vector3(),offset=new T.Vector3();
    return (p,reloading,loaded,s,kick)=>{
      const draw=smooth(p,.16,.40),lift=smooth(p,.52,.71),settle=smooth(p,.71,.83);
      const pulled=reloading?draw:loaded?1:0;
      cord.scale.z=.06+.94*pulled+.085*s*kick*Math.sin(kick*16);
      const carrying=reloading&&p>=.51&&p<.83&&s;
      arrow.visible=reloading?!!carrying||p>=.83:loaded;
      arrow.position.set(0,.056,-.12);
      arrow.rotation.set(0,0,0);
      thumb.rotation.z=0;
      if(!s||!reloading)return;

      // The wrist follows the cord, drops beyond the frame, then follows the new artwork.
      const reach=smooth(p,.035,.155),drop=smooth(p,.395,.51),release=smooth(p,.82,.97);
      target.set(-.060,.083,cord.position.z+.231*cord.scale.z+.014);
      left.pivot.position.lerp(target,reach);
      left.pivot.position.x-=.081*Math.sin(Math.PI*reach);
      left.pivot.rotation.z-=.32*reach;
      const pinch=smooth(p,.105,.17)-smooth(p,.382,.445)+smooth(p,.47,.54)-smooth(p,.807,.869);
      thumb.rotation.z=-1.24*pinch;
      const carry=1-settle;
      offset.set(-.29*(1-lift)-.09*carry,-.72*(1-lift)+.099*carry,.113*(1-lift));
      if(carrying){
        arrow.position.add(offset);
        arrow.rotation.set(-.32*(1-lift),.14*carry,-.21*carry);
      }
      target.set(-.060,.081,-.046).add(offset);
      left.pivot.position.lerp(target,drop).lerp(left.base,release);
      left.pivot.position.x-=.081*Math.sin(Math.PI*release)+.048*Math.sin(Math.PI*drop);
      left.pivot.rotation.z+=.32*release;
      left.pivot.rotation.x-=.36*drop*(1-lift);
    };
  }

  // Detailed Blender silhouette for display, deployed ground art and hands. Each copy owns its pose.
  function sledArt(T){
    if(caches.has('sled'))return caches.get('sled');
    const material=(color,roughness,metalness)=>new T.MeshStandardMaterial({color,roughness,metalness});
    const p={iron:material(0x170f0b,.69,.34),dark:material(0x080705,.77,.25),
      copper:material(0x8b3210,.53,.44),rim:material(0x564835,.45,.52),
      amber:material(0xc06006,.75,.22),leather:material(0x53240d,.78,.06)};
    const tile=document.createElement('canvas');tile.width=tile.height=256;
    const c=tile.getContext('2d');
    c.fillStyle='#ded9d3';c.fillRect(0,0,256,256);
    for(let i=0;i<1900;i++){
      c.fillStyle=i%2?'#522b0c41':'#32281f38';
      c.beginPath();c.arc(Math.random()*256,Math.random()*256,Math.random()**3*6,.1,6.3);c.fill();
    }
    for(let i=0;i<6200;i++){
      const x=Math.random()*256,y=Math.random()*256;
      c.fillStyle=i%4?'#34261b34':'#fff6ec80';
      c.fillRect(x,y,i%23===0?10:1.6,.9);
    }
    const grain=new T.CanvasTexture(tile);grain.forestSharedSurface=true;
    grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.repeat.set(6,6);
    for(const m of Object.values(p)){m.map=grain;m.userData.ownFinish=true;}
    p.iron.name='sled-iron';p.iron.bumpMap=sobolFinish(T,true);p.iron.bumpScale=0;
    const result=new T.Group();
    for(const part of ['Frame','West','East','Loop']){
      const group=batch(T,rangerArt(T,part,p,ns.sled));
      group.name='sled'+part;result.add(group);
    }
    caches.set('sled',result);
    return result;
  }

  // Render-only simplified pickup. Detailed display, view and deployed art stay in sledArt.
  // Cache a separate geometry/material set; reuse only the existing finish textures.
  function sledPickupArt(T){
    if(caches.has('sled:pickup'))return caches.get('sled:pickup');
    const original=sledArt(T),palette=new Map();
    original.traverse(o=>{
      if(!o.isMesh)return;
      const key=o.material.color.getHex();
      if(!palette.has(key))palette.set(key,o.material.clone());
    });
    const iron=palette.get(0x170f0b),dark=palette.get(0x080705),copper=palette.get(0x8b3210),
      rim=palette.get(0x564835),amber=palette.get(0xc06006),leather=palette.get(0x53240d);
    const body=new T.Group();
    const group=name=>{const g=new T.Group();g.name='sled'+name;return g;};
    const frame=group('Frame'),west=group('West'),east=group('East'),loop=group('Loop');
    const arc=(g,mat,r1,r2,bottom,profile)=>{
      const p=[],i=[];
      for(const [a,top] of profile){
        const c=Math.cos(a),s=Math.sin(a);
        for(const [r,y] of [[r1,bottom],[r2,bottom],[r2,top],[r1,top]])p.push(r*c,y,r*s);
      }
      for(let j=0;j<profile.length-1;j++)for(let k=0;k<4;k++){
        const a=j*4+k,b=j*4+(k+1)%4;i.push(a,b,b+4,a,b+4,a+4);
      }
      const e=(profile.length-1)*4;i.push(0,2,1,0,3,2,e,e+1,e+2,e,e+2,e+3);
      const indexed=new T.BufferGeometry();
      indexed.setAttribute('position',new T.Float32BufferAttribute(p,3));indexed.setIndex(i);
      const geo=indexed.toNonIndexed();indexed.dispose();geo.computeVertexNormals();
      const {position,normal}=geo.attributes,uv=[];
      for(let n=0;n<position.count;n++){
        const v=[position.getX(n),position.getY(n),position.getZ(n)];
        const a=[Math.abs(normal.getX(n)),Math.abs(normal.getY(n)),Math.abs(normal.getZ(n))];
        const axes=[0,1,2].sort((x,y)=>a[x]-a[y]);
        uv.push(.5+v[axes[0]]*1.63,.5+v[axes[1]]*1.63);
      }
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.add(new T.Mesh(geo,mat));
    };
    const flat=(start,end,n,y)=>Array.from({length:n+1},(_,i)=>[start+(end-start)*i/n,y]);
    const cylinder=(g,mat,r,h,x,y,z,n=16,rotation=0)=>{
      const m=mesh(T,new T.CylinderGeometry(r,r,h,n,1),mat,[x,y,z]);m.rotation.x=rotation;g.add(m);
    };
    const box=(g,mat,w,h,d,x,y,z,rotation=0)=>{
      const m=mesh(T,new T.BoxGeometry(w,h,d),mat,[x,y,z]);m.rotation.y=rotation;g.add(m);
    };
    for(const [side,jaw] of [[Math.PI,west],[0,east]]){
      arc(frame,dark,.131,.162,.003,flat(side,side+Math.PI,14,.019));
      arc(frame,rim,.159,.163,.009,flat(side,side+Math.PI,14,.012));
      const profile=[];
      for(let i=0;i<5;i++)for(const [f,h] of [[0,.042],[.24,.046],[.4,.066],[.68,.066],[.84,.046]])
        profile.push([side-1.544+(i+f)*3.088/5,h]);
      profile.push([side+1.544,.042]);
      arc(jaw,iron,.138,.156,.020,profile);
      for(let i=0;i<5;i++){
        const a=side-1.544+(i+.4)*3.088/5;
        arc(jaw,rim,.140,.154,.065,flat(a,a+.17,1,.0664));
      }
      const a=Math.PI/2+(side?1:-1)*.125;
      arc(jaw,amber,.136,.158,.019,flat(a-.039,a+.039,2,.043));
      arc(frame,amber,.156,.165,.004,flat(a-.039,a+.039,2,.0205));
    }
    for(let i=0;i<4;i++){
      const a=Math.PI*(.25+i*.5);
      box(frame,iron,.090,.012,.032,.095*Math.cos(a),.011,.095*Math.sin(a),-a);
    }
    cylinder(frame,dark,.061,.014,0,.019,0);
    cylinder(frame,copper,.055,.012,0,.030,0,20);
    cylinder(frame,dark,.004,.0015,-.014,.0365,.006,8);
    cylinder(frame,dark,.004,.0015,.014,.0365,.006,8);
    // Decorative carry silhouette, with the original colour grouping.
    cylinder(loop,dark,.017,.011,.18,.021,.0265,10,Math.PI/2);
    cylinder(loop,leather,.0135,.099,.18,.021,.0815,10,Math.PI/2);
    cylinder(loop,dark,.017,.011,.18,.021,.1365,10,Math.PI/2);
    for(const z of [.038,.125])cylinder(loop,copper,.014,.008,.18,.021,z,10,Math.PI/2);
    for(const z of [.023,.135])box(loop,iron,.075,.016,.016,.147,.019,z);
    for(const source of [frame,west,east,loop]){
      const packed=batch(T,source);packed.name=source.name;body.add(packed);
      source.traverse(o=>{if(o.isMesh)o.geometry.dispose();});
    }
    caches.set('sled:pickup',body);
    return body;
  }
  ns.createSled=T=>ns.withVisualRandom(()=>sledArt(T).clone(true));
  // One draw for a distant free item. Bake the same exterior into vertex colours once.
  ns.distantSled=T=>ns.withVisualRandom(()=>{
    if(!caches.has('sled:far')){
      const base=sledArt(T),xyz=[],normals=[],colors=[];
      base.traverse(o=>{
        if(!o.isMesh)return;
        const {position,normal}=o.geometry.attributes;
        for(let i=0;i<position.count;i++){
          xyz.push(position.getX(i),position.getY(i),position.getZ(i));
          normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));
          colors.push(o.material.color.r*.72,o.material.color.g*.72,o.material.color.b*.72);
        }
      });
      const geometry=new T.BufferGeometry();
      for(const [name,data] of [['position',xyz],['normal',normals],['color',colors]])
        geometry.setAttribute(name,new T.Float32BufferAttribute(data,3));
      const material=new T.MeshLambertMaterial({vertexColors:true});
      geometry.userData.forestSharedWeapon=material.userData.forestSharedWeapon=true;
      const far=new T.Mesh(geometry,material);
      far.scale.setScalar(2.85);far.visible=false;
      caches.set('sled:far',far);
    }
    return caches.get('sled:far').clone();
  });
  function setSledFinish(model,wet){
    const steel=model.getObjectByName('sledWest').children[0].material;
    steel.roughness=.71-.37*wet;steel.bumpScale=.00055*wet;
  }
  ns.sledPose=(model,fold,wet)=>{
    const west=model.getObjectByName('sledWest'),east=model.getObjectByName('sledEast');
    west.rotation.z=-fold;east.rotation.z=fold;
    setSledFinish(model,wet);
  };
  // Match the topology of the grasp and release poses so all five fingers uncurl.
  // Both field items use the same morph topology but different wrapped grips.
  function sledGlove(T,side,p,krot=false){
    const at=(x,y,z)=>[x*side,y,z];
    function pose(open){
      const palm=new T.Group();
      const pad=(m,pos,r,rot=0)=>{
        const part=ell(T,m,pos,r);part.rotation.z=rot*side;palm.add(part);
      };
      pad(p.glove,at(.012,-.008,.005),[.034,.051,.064],-.31);
      pad(p.glove,at(.023,-.026,.046),[.042,.042,.054],.4);
      pad(p.pad,at(.024,.005,.012),[.024,.033,.048],.26);
      pad(p.seam,at(.023,-.029,.069),[.044,.039,.025]);
      const tube=(mat,r,points)=>{
        const curve=new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)));
        palm.add(new T.Mesh(new T.TubeGeometry(curve,10,r,8,false),mat),
          ell(T,mat,points.at(-1),[r,r,r]));
      };
      for(let i=0;i<4;i++){
        const z=-.036+i*.023,l=[.004,0,.005,.014][i],s=i-1.5;
        const path=open?
          [at(.011,-.005,z),at(.007+.009*s,.025,-.03+i*.013),at(.012+.019*s,.057-l,-.060+i*.014),at(.014+.023*s,.070-l,-.094+i*.016)]:
          krot?[at(.017,-.004,z),at(.012,-.033,z),at(-.022,-.047,z),
            at(-.052+l,-.048,z-.002),at(-.075+l,-.043,z-.004)]:
          [at(.018,-.003,z),at(.005,-.026,z),at(-.019,-.034,z),at(-.038+l,-.024,z),at(-.04+l,-.001,z)];
        tube(p.glove,i===3?.0105:.012,path);
        tube(p.pad,.0075,open?path.slice(0,3):[at(.030,-.006,z),at(.02,-.018,z),at(.009,-.027,z)]);
      }
      tube(p.glove,.0175,open?[at(.012,.006,.029),at(-.013,.026,.004),at(-.04,.037,-.015),at(-.060,.047,-.034)]:
        krot?[at(.014,.007,.034),at(-.002,.036,.025),at(-.027,.058,.004),at(-.051,.059,-.014),at(-.066,.056,-.029)]:
        [at(.012,.006,.029),at(.005,.032,.012),at(-.016,.040,-.016),at(-.036,.029,-.035)]);
      tube(p.pad,.010,open?[at(.006,.018,.02),at(-.012,.037,.006),at(-.045,.047,-.021)]:
        krot?[at(.001,.043,.028),at(-.019,.063,.010),at(-.038,.064,-.002)]:
        [at(.011,.037,.017),at(-.007,.049,-.004),at(-.026,.043,-.024)]);
      tube(p.stitch,.0011,[at(.039,.023,.027),at(.038,.031,.003),at(.026,.025,-.03)]);
      if(krot){
        pad(p.glove,at(.018,-.017,.074),[.049,.048,.054],.12);
        if(open)tube(p.stitch,.0009,[at(.014,.022,.028),at(.003,.04,.008),at(-.038,.052,-.014)]);
        else tube(p.stitch,.0009,[at(.008,.04,.02),at(-.016,.063,.003),at(-.039,.068,-.018)]);
        pad(p.pad,at(.018,-.018,.087),[.049,.046,.023],.12);
        for(let i=0;i<2;i++){
          const path=[];
          for(let j=0;j<=10;j++){
            const a=j*Math.PI/5;
            path.push(at(.018+.048*Math.cos(a),-.018+.044*Math.sin(a),.081+i*.009));
          }
          tube(i?p.seam:p.stitch,i?.002:.00085,path);
        }
      }
      return batch(T,palm);
    }
    const closed=pose(false),open=pose(true);
    closed.children.forEach((m,i)=>{
      const dst=open.children[i].geometry;
      m.material=m.material.clone();m.material.morphTargets=true;m.material.morphNormals=true;
      for(const attr of ['position','normal'])m.geometry.morphAttributes[attr]=[dst.attributes[attr]];
      m.updateMorphTargets();
      m.geometry.computeBoundingSphere();
      dst.dispose();
    });
    return closed;
  }

  function krotArt(T){
    if(!caches.has('krot')){
      const result=batch(T,rangerArt(T,'Body',ns.krotPalette(T),ns.krot));
      result.name='krotModel';caches.set('krot',result);
    }
    return caches.get('krot');
  }
  ns.createKrot=T=>krotArt(T).clone(true);
  function art(T,legacy,type,firstPerson,variant){
    if(type==='mine'){
      if(firstPerson||variant==='display')return krotArt(T);
      if(!caches.has('krot:pickup')){
        // Only the shell, grip, name and silhouette are legible at pickup scale.
        const pickup=new T.Group();
        for(const m of krotArt(T).children){
          if(!['krot-paint','krot-grip','krot-face','krot-mark'].includes(m.material.name))continue;
          const part=m.clone();part.geometry=m.geometry.clone();pickup.add(part);
        }
        caches.set('krot:pickup',pickup);
      }
      return caches.get('krot:pickup');
    }
    if(type==='trap')return firstPerson||variant==='display'?sledArt(T):sledPickupArt(T);
    const cacheKey=type+(firstPerson?':view':':pickup');
    if(caches.has(cacheKey))return caches.get(cacheKey);
    const fieldView=type==='pistol';
    const bizon=type==='smg';
    const raven=type==='crossbow';
    const eger=type==='shotgun',taiga=type==='sniper',rifle=type==='rifle'||taiga;
    const p=palette(T),g=fieldView||bizon||raven||eger||rifle||type==='bazooka'?new T.Group():legacy.clone(true);
    g.position.set(0,0,0);g.rotation.set(0,0,0);
    const mats=new Map(),parts=g.children.slice();
    const detailGroup=new T.Group(),reloadGroup=new T.Group(),kickGroup=new T.Group();
    let round;
    g.traverse(o=>{
      if(!o.isMesh)return;
      const old=o.material;
      if(!mats.has(old)){
        const m=old.clone();
        if(m.isMeshStandardMaterial){
          m.userData.forestSurfaceKind=m.metalness>.18?"metal":"polymer";
          m.metalness=Math.min(.49,m.metalness);m.roughness=Math.max(firstPerson?.53:.43,m.roughness);
          if(m.transparent){m.roughness=.18;m.metalness=.06;}
          else if(m.color.r>m.color.b*1.35&&m.color.r>m.color.g*1.25){
            m.roughness=.83;m.map=surface(T,firstPerson?"viewWood":"wood");m.color.multiplyScalar(.82);m.userData.forestSurfaceKind="wood";
          }
        }
        mats.set(old,m);
      }
      o.material=mats.get(old);
      const a=o.geometry.parameters;
      if(o.geometry.type==='BoxGeometry'&&a){
        const wood=o.material.userData.forestSurfaceKind==='wood';
        const style=a.height>a.depth*1.2?'grip':wood&&o.position.z>.2?'stock':a.height<.06?'panel':'body';
        o.geometry=firstPerson?profileBox(T,a.width,a.height,a.depth,style):roundedBox(T,a.width,a.height,a.depth);
      }
    });
    const bolt=raven?new T.Group():null,cord=raven?new T.Group():null;
    if(raven)fieldRaven(T,p,detailGroup,bolt,cord,firstPerson);
    if(eger){
      egerFinish(T,p);
      detailGroup.add(rangerArt(T,firstPerson?'Body':'World',p));
      if(firstPerson){
        reloadGroup.add(rangerArt(T,'Cassette',p));
        const field=rangerPalette(T);
        kickGroup.add(rangerArt(T,'Press',{...field,gold:p.gold}));
      }
    }
    if(rifle){
      forestFinish(T,p);
      const artwork=taiga?ns.taiga:ns.akm;
      if(taiga){
        p.walnut=p.chestnut;p.walnut.color.setHex(0x321809);
        p.walnut.map=taigaMap(T,'grain');p.walnut.roughness=.42;
        p.satin.color.setHex(0x191d21);p.satin.roughness=.45;
        for(const m of [p.iron,p.satin,p.black,p.lip])m.map=taigaMap(T,'patina');
        p.iron.color.setHex(0x161616);p.lip.color.setHex(0x303133);
        p.leather=new T.MeshStandardMaterial({color:0x201610,map:taigaMap(T,'hide'),roughness:.52});
        p.thread=new T.MeshStandardMaterial({color:0x402c16,roughness:.88});
        p.leaf=new T.MeshStandardMaterial({color:0xbb7b2c,metalness:.48,roughness:.43});
        p.glass=ns.taigaGlass(T);
        for(const m of [p.leather,p.thread,p.leaf])m.userData.ownFinish=true;
      }
      detailGroup.add(rangerArt(T,firstPerson?'Body':'World',p,artwork));
      if(firstPerson){
        reloadGroup.add(rangerArt(T,'Curve',p,artwork));
        const field=rangerPalette(T);
        if(taiga){
          kickGroup.add(taigaGloves(T,field,p.lip));
        }else{
          detailGroup.add(rangerArt(T,'Wrap',field,ns.akm));
          const press=rangerArt(T,'Press',{...field,gold:p.iron});
          press.position.y=-.018;kickGroup.add(press);
        }
      }
    }
    if(type==='bazooka'){
      const paint=gromMaterials(T);
      detailGroup.add(rangerArt(T,firstPerson?'Body':'World',paint,ns.grom));
      if(firstPerson){
        round=rangerArt(T,'Round',paint,ns.grom);
        reloadGroup.add(rangerArt(T,'Panel',paint,ns.grom));
        kickGroup.add(gromGloves(T));
      }
    }
    if(fieldView)sobolArt(T,p,detailGroup,kickGroup,reloadGroup,firstPerson);
    if(bizon)fieldBizon(T,p,detailGroup,reloadGroup,kickGroup,firstPerson);
    if(firstPerson){
      // Isolated cosmetic moving parts; the fixed body and world pickup never follow them.
      const box=(parent,material,size,at,style='panel',rot)=>parent.add(mesh(T,profileBox(T,...size,style),material,at,rot));
      const collar=(parent,material,r,w,z)=>parent.add(bar(T,material,[0,0,z-w/2],[0,0,z+w/2],r));
      // Individual exterior silhouettes; decorative, non-functional game assets.
      if(type!=='pistol'&&type!=='bazooka'&&ironSights[type])addIronSights(T,p,detailGroup,type);
    }else if(bizon||raven||eger||type==='rifle')addIronSights(T,p,detailGroup,type);
    g.add(detailGroup);
    const result=new T.Group();const body=batch(T,g);body.name='fixedArt';result.add(body);
    if(reloadGroup.children.length){const part=batch(T,reloadGroup);part.name='reloadArt';result.add(part);}
    if(kickGroup.children.length){const part=batch(T,kickGroup);part.name='kickArt';result.add(part);}
    if(round){
      const charge=batch(T,round);charge.name='rocketRound';result.add(charge);
    }
    if(raven){
      const arrow=batch(T,bolt),string=batch(T,cord);
      arrow.name='ravenBolt';arrow.position.set(0,.056,-.12);
      string.name='ravenCord';string.position.z=-.121;
      result.add(arrow,string);
    }
    if(taiga)body.children.find(m=>m.material===p.glass).name='scopeReticle';
    caches.set(cacheKey,result);return result;
  }
  const grips={
    // Palm centers and pitched hand poses, in the decorative model's space.
    pistol:[[.012,-.086,.122,0],[-.046,-.213,.099,-.22]],
    smg:[[.081,-.072,.191,0],[-.078,-.110,-.034,0]],
    shotgun:[[.111,-.032,.222,0],[-.087,-.091,-.195,0]],
    rifle:[[.11,-.066,.229,0],[-.102,-.1,-.221,0]],
    sniper:[[.082,-.077,.273,0],[-.092,-.071,-.278,0]],
    crossbow:[[.045,-.083,.129,-.15],[-.079,-.055,-.125,0]],
    bazooka:[[.082,-.131,-.166,0],[-.121,-.092,-.476,0]],
    trap:[[.194,.026,.077,0],[-.181,.026,.008,0]],
    mine:[[.184,.037,.046,0],[-.190,.036,.079,0]]
  };
  // Distances and angles are framing choices for the first-person camera.
  const framing={
    pistol:[.325,-.121,-.086],
    smg:[.274,-.213,-.222],
    shotgun:[.39,-.198,-.236],
    rifle:[.321,-.209,-.29],
    sniper:[.255,-.264,-.34],
    crossbow:[.215,-.222,-.178],
    bazooka:[.467,-.211,-.195,.423],
    trap:[.197,-.244,-.137,-.22],
    mine:[.105,-.245,-.145,-.079]
  };
  const readyFrustum=Math.tan(75*Math.PI/360);
  // These are render anchors measured from the virtual mesh, not physical specifications.
  const muzzle={
    pistol:[0,0,-.276],smg:[0,0,-.309],shotgun:[.033,.026,-.67],rifle:[0,0,-.805],
    sniper:[0,0,-.98],crossbow:[0,.056,-.426],bazooka:[0,0,-1.064]
  };
  const eject={
    pistol:[.05,.035,.01],smg:[.057,.049,.015],shotgun:[.07,.04,.05],
    rifle:[.056,.045,.06],sniper:[.05,.043,.06]
  };
  ns.createWeaponVisual=(T,legacy,type,firstPerson=true,variant)=>{
    const root=new T.Group();root.position.copy(legacy.position);
    const rig=new T.Group(),body=art(T,legacy,type,firstPerson,variant).clone(true);rig.add(body);root.add(rig);
    if(type==='mine'){
      root.krotBody=body;
      if(variant==='display'){
        const sample=body.children.find(m=>m.material.name==='krot-paint');
        sample.material=sample.material.clone();sample.material.userData.forestSharedWeapon=false;
      }
    }
    if(type==='trap'){
      root.sledBody=body;
      if(!firstPerson){
        // Keep the historical detailed-material reset when a pickup is constructed.
        if(variant!=='display')setSledFinish(sledArt(T),0);
        ns.sledPose(body,.105,0);
      }
    }
    if(firstPerson){
      const raven=type==='crossbow',eger=type==='shotgun',taiga=type==='sniper',rifle=type==='rifle'||taiga;
      if(!hands.has('right')){
        const field=rangerPalette(T);
        hands.set('field',field);hands.set('sleeve',sleeve(T,field));
        hands.set('right',glove(T,1,field,{field:true}));
        hands.set('left',glove(T,-1,field,{field:true}));
        const hide=rangerPalette(T);
        hide.glove.color.setHex(0x181411);hide.pad.color.setHex(0x503b20);
        hide.glove.map=taigaMap(T,'hide');hide.glove.roughness=.62;
        hide.glove.bumpMap=hide.glove.map;hide.glove.bumpScale=.00045;
        hide.pad.map=taigaMap(T,'nubuck');hide.stitch.color.setHex(0x96602a);
        hide.cloth.color.setHex(0x232812);
        hide.glove.userData.ownFinish=hide.pad.userData.ownFinish=hide.stitch.userData.ownFinish=true;
        hands.set('sobol-hide',hide);
        hands.set('pistol-cuff',batch(T,rangerArt(T,'Cuff',hide,ns.sobol)));
        hands.set('pistol-sleeve',batch(T,rangerArt(T,'Sleeve',hide,ns.sobol)));
        hands.set('pistol-right',batch(T,rangerArt(T,'Right',hide,ns.sobol)));
        hands.set('pistol-left',batch(T,rangerArt(T,'Left',hide,ns.sobol)));
      }
      const field=hands.get('field');
      if(raven&&!hands.has('crossbow-left')){
        hands.set('crossbow-left',ravenGlove(T,field));
        hands.set('crossbow-right',ravenGripGlove(T,field));
      }
      const launcher=type==='bazooka';
      if((eger||type==='rifle')&&!hands.has('shotgun-left')){
        const palm=batch(T,rangerArt(T,'Left',field)),thumb=batch(T,rangerArt(T,'Thumb',field));
        thumb.name='egerThumb';palm.add(thumb);
        hands.set('shotgun-left',palm);hands.set('shotgun-right',batch(T,rangerArt(T,'Right',field)));
      }
      const pistol=type==='pistol';
      const bizon=type==='smg';
      const round=launcher?body.getObjectByName('rocketRound'):null;
      const launchTarget=launcher?new T.Vector3():null;
      const launchRotation=launcher?new T.Quaternion():null;
      const roundGrip=launcher?new T.Vector3():null;
      const magazineHand=bizon?new T.Vector3():null;
      const forwardAxis=launcher?new T.Vector3(0,0,-1):null;
      const chargeHandOffset=launcher?new T.Vector3(-.092,-.069,-.026):null;
      let launcherFrame,launchBlend=0;
      const sled=type==='trap',mine=type==='mine';
      if(mine&&!hands.has('krot-right')){
        const source=hands.get('sobol-hide'),hide={...source,glove:source.glove.clone(),pad:source.pad.clone()};
        hide.glove.color.setHex(0x291e16);hide.pad.color.setHex(0x4b3b20);
        for(const [key,side] of [['left',-1],['right',1]])hands.set('krot-'+key,sledGlove(T,side,hide,true));
        hands.set('krot-sleeve',sleeve(T,hands.get('field'),true));
      }
      if(sled&&!hands.has('sled-right')){
        const source=hands.get('sobol-hide'),hide={...source,pad:source.pad.clone(),glove:source.glove.clone()};
        hide.pad.color.setHex(0x201c0f);hide.glove.color.setHex(0x100e09);
        hands.set('sled-right',sledGlove(T,1,hide));
        hands.set('sled-left',sledGlove(T,-1,hide));
        hands.set('sled-sleeve',sleeve(T,hands.get('field'),true));
      }
      const deployable=type==='trap'||type==='mine';
      const optic=taiga?ns.taigaOptic(T,root,rig):null;
      const [readyX,readyY,depth,yaw]=framing[type];
      const wrist=new T.Vector3(),dir=new T.Vector3(),shoulder=new T.Vector3();
      const armSpace=new T.Matrix4(),axis=new T.Vector3(0,0,1);
      const sleeveEnd=new T.Vector3(0,-.065,.32),sleeveLength=sleeveEnd.length();
      const sleeveToAxis=new T.Quaternion().setFromUnitVectors(sleeveEnd.normalize(),axis);
      const attach=(side,index)=>{
        const support=launcher&&side==='left';
        const handKey=mine?'krot-'+side:sled?'sled-'+side:launcher?'grom-'+side:taiga?'sniper-'+side:rifle?'shotgun-'+side:pistol||bizon||eger||raven?type+'-'+side:side;
        const pivot=new T.Group(),hand=hands.get(handKey).clone(true),arm=new T.Group();
        if(type==='rifle'&&side==='left')hand.scale.set(1.19,1.235,1.15);
        const sleeveMesh=hands.get(mine?'krot-sleeve':sled?'sled-sleeve':launcher?'grom-sleeve':taiga||bizon||pistol?type+'-sleeve':'sleeve').clone(true);
        if(!pistol)sleeveMesh.quaternion.copy(sleeveToAxis);
        if(eger||rifle||support)sleeveMesh.scale.set(.91,.91,1);
        const strap=pistol?hands.get('pistol-cuff').clone(true):null;
        if(strap)arm.add(strap);
        if(raven)sleeveMesh.scale.set(.84,.84,1);
        if(bizon)sleeveMesh.scale.set(.87,.87,1);
        arm.add(sleeveMesh);
        const [x,y,z,pitch]=grips[type][index];
        pivot.position.set(x,y,z);
        pivot.rotation.set(pitch,0,deployable||pistol||bizon||raven||eger||rifle||launcher?0:side==='left'?.16:-.16);
        pivot.name='hand-'+side;arm.name='sleeve-'+side;pivot.add(hand);rig.add(pivot,arm);
        return {pivot,arm,strap,sleeveMesh,base:pivot.position.clone(),rotation:pivot.rotation.clone()};
      };
      const right=attach('right',0),left=attach('left',1);
      const poseRaven=raven?ravenPose(T,body,left):null;
      let breath=0,pressTime=0;
      const press=pistol?pistolPress(T,rig,hands.get('sobol-hide')):null;
      const irons=ironSights[type];
      const sight=deployable?null:{
        axisY:muzzle[type][1],
        height:optic?scopeHeight:irons.height,
        reference:new T.Vector3(),
        direction:new T.Vector3(),
        inverse:new T.Quaternion()
      };
      const followArm=(hand,screenX,frustum,aspect,endDepth,inspect=0)=>{
        if(mine)wrist.set(hand===left?-.018:.018,-.021,.067);
        else if(sled)wrist.set(hand===left?-.025:.025,-.051,.083);
        else wrist.set(0,-.058,.019);
        wrist.applyQuaternion(hand.pivot.quaternion).add(hand.pivot.position);
        // Extend the continuous sleeve past the bottom edge at every zoom.
        const margin=taiga&&hand===left?1.76:1.48;
        shoulder.set(screenX*endDepth*frustum*aspect,-margin*endDepth*frustum,-endDepth).applyMatrix4(armSpace);
        // The screen-space elbow can cross the centre of the model on wide screens.
        // Keep this sleeve on the outside as the camera moves between poses.
        if(rifle&&hand===right){
          // In the side-on inspection pose the right cuff projects higher on wide screens.
          shoulder.y=Math.min(shoulder.y,-.37-.24*inspect);
          shoulder.x=Math.max(shoulder.x,taiga?.265:.08);
          if(taiga)shoulder.z=Math.max(shoulder.z,.39);
        }
        if(eger&&hand===right){
          shoulder.x=Math.max(shoulder.x,.225);
          shoulder.z=Math.max(shoulder.z,.41);
        }
        if(bizon){
          const rightSide=hand===right;
          shoulder.x=rightSide?Math.max(.34,shoulder.x):Math.min(wrist.x-.13,shoulder.x);
          shoulder.y=Math.min(shoulder.y,wrist.y-(rightSide?.33+.29*inspect:.31));
          if(rightSide)shoulder.z=Math.max(.40,shoulder.z);
        }
        if(pistol&&hand===right){
          shoulder.y=Math.min(shoulder.y,wrist.y-.22-.48*inspect);
          shoulder.z=Math.max(shoulder.z,wrist.z+.14+.20*inspect);
          shoulder.x=Math.max(shoulder.x,wrist.x+.20);
        }
        dir.subVectors(shoulder,wrist);
        hand.arm.position.copy(wrist);
        hand.arm.scale.z=dir.length()/sleeveLength;
        if(hand.strap){
          const inverseLength=1/Math.max(.01,hand.arm.scale.z);
          const main=hand===right;
          hand.strap.scale.set(1.12,1.12,(main?.84:1)*inverseLength);
          hand.strap.position.z=(main?.009:.026)*inverseLength;
          // The support sleeve shortens as the hand descends. Keep the gathers behind the cuff.
          const inset=main?0:Math.min(.26,.036*inverseLength/sleeveLength);
          hand.sleeveMesh.position.z=inset*sleeveLength;
          hand.sleeveMesh.scale.z=1-inset;
        }
        hand.arm.quaternion.setFromUnitVectors(axis,dir.normalize());
      };
      const reloadPart=body.getObjectByName('reloadArt'),kickPart=body.getObjectByName('kickArt');
      const outgoing=pistol?reloadPart.clone(true):null;
      if(outgoing){outgoing.name='sobolOutgoing';outgoing.visible=false;body.add(outgoing);}
      const thumbBizon=bizon?left.pivot.getObjectByName('egerThumb'):null;
      const poseEger=eger?egerPose(T,left,reloadPart):null;
      const poseRifle=rifle?riflePose(T,left,reloadPart,taiga):null;
      const pressTravel=bizon||launcher?.008:taiga?.009:.017;
      let inspectTime=0,lift=0,land=0,airborne=false;
      const lamp=launcher?body.getObjectByName('fixedArt').children.find(o=>o.material.name==='grom-signal'):null;
      const enamel=launcher?body.getObjectByName('fixedArt').children.find(o=>o.material.name==='grom-olive'):null;
      for(const mesh of [lamp,enamel])if(mesh){
        mesh.material=mesh.material.clone();mesh.material.userData.forestSharedWeapon=false;
      }
      const thumb=launcher?left.pivot.getObjectByName('gromThumb'):null;
      const coat=pistol?body.getObjectByName('fixedArt').children.find(o=>o.material.name==='sobol-enamel'):null;
      const steel=pistol?kickPart.children.find(o=>o.material.name==='sobol-charcoal'):null;
      for(const mesh of [coat,steel])if(mesh){
        mesh.material=mesh.material.clone();mesh.material.userData.forestSharedWeapon=false;
      }
      let soot=0,idle=0,winded=0,flinch=0,shake=0;
      const inspectDuration=pistol?3.15:2.2;
      if(pistol)root.reactViewHit=()=>{flinch=1;};
      if(deployable||pistol||rifle||launcher||bizon){
        // Preserve V pressed during equip. Aiming or another action takes priority.
        root.inspectView=()=>{if(inspectTime)return false;inspectTime=inspectDuration;return true;};
        root.endInspect=()=>{
          if(!inspectTime)return;
          inspectTime=0;
          root.updateViewVisual({dt:0,progress:0,aiming:false,reduced:false,zoom:75});
        };
      }
      const state={reload:0,aim:0,kick:0,sprint:0,equip:0,deploy:0};
      root.userData.viewmodel=true;root.userData.pose=state;
      root.userData.visualAnchors={
        muzzle:muzzle[type]||null,eject:eject[type]||null,
        frontSight:sight?[0,sight.height,optic?scopeFront:irons.front]:null,
        rearSight:irons?[0,sight.height,irons.rear]:null
      };
      root.getViewAnchor=(kind,out)=>{
        const point=root.userData.visualAnchors[kind];
        return point?rig.localToWorld(out.fromArray(point)):null;
      };
      root.getMuzzleDirection=out=>out.set(0,0,-1).transformDirection(rig.matrixWorld);
      root.updateViewVisual=frame=>{
        const {dt,reloading,progress,aiming,reduced,zoom,moving=false,running=false,loaded=true}=frame;
        if(launcher)launcherFrame=frame;
        const blend=1-Math.exp(-dt*14),s=reduced?0:1;
        const p=reloading?Math.max(0,Math.min(1,progress)):0;
        const envelope=reloading?Math.sin(p*Math.PI):0;
        state.reload+=(envelope-state.reload)*blend;
        const aimTarget=sight&&aiming&&!((pistol||bizon||raven||eger||rifle||launcher)&&reloading&&!reduced)?1:0;
        if(optic)state.aim=optic(aiming&&!reloading?1:0,dt,reduced,state.kick,breath);
        else state.aim+=(aimTarget-state.aim)*(reduced?1:blend);
        state.sprint+=((moving&&running&&!aiming?1:0)-state.sprint)*blend;
        state.kick*=Math.exp(-dt*(launcher?10:eger?12:20));state.equip*=Math.exp(-dt*8);state.deploy*=Math.exp(-dt*7);
        const motionReload=(pistol||eger||rifle||launcher||bizon?envelope:state.reload)*s,sprint=state.sprint*s,equip=state.equip*s,deploy=state.deploy*s;
        const camera=root.parent;
        const aspect=camera?.aspect||16/9;
        const frustum=camera?.isPerspectiveCamera?1/camera.projectionMatrix.elements[5]:
          Math.tan((aiming?zoom:75)*Math.PI/360);
        const scale=taiga?1-.04*state.aim:frustum/readyFrustum;
        const narrow=Math.min(1,aspect/(16/9));
        const aim=state.aim;
        if(aiming||reloading||running||frame.busy||reduced)inspectTime=0;
        if(state.equip<.1&&state.kick<.05)inspectTime=Math.max(0,inspectTime-dt);
        const phase=1-inspectTime/inspectDuration;
        const inspect=pistol?T.MathUtils.smoothstep(phase,0,.32)*(1-T.MathUtils.smoothstep(phase,.65,1)):
          inspectTime?Math.sin(Math.PI*inspectTime/2.2)**2:0;
        if(pistol||deployable)state.inspect=inspect;
        const present=launcher?s*T.MathUtils.smoothstep(p,.04,.32)*(1-T.MathUtils.smoothstep(p,.79,.985)):0;
        const wideOffset=launcher?.037*Math.min(1,Math.max(0,(aspect-1.78)*2.8)):0;
        const x=readyX*narrow+.032*sprint+wideOffset;
        const lower=(launcher?.067:.028)*motionReload+.052*sprint+.027*equip+.075*deploy;
        rig.scale.setScalar(scale);
        rig.position.set(x*scale-.25,(readyY-lower)*scale+.30,depth+.025*sprint);
        const kick=state.kick*s;
        const pitch=.09*motionReload+kick*(launcher?.081:bizon?.036:raven?.016:eger?.084:.052)-.08*sprint-.12*equip-.19*deploy;
        const roll=-.16*motionReload-.08*sprint-.08*equip-(bizon?.105*(1-aim)*s+.27*motionReload+.19*inspect-.019*kick:0)
          +(raven?(.105*(1-aim)-.28*motionReload-.18*equip)*s:0)+(eger?-.065*s*(1-aim)-.43*motionReload:0);
        if(pistol){
          winded+=((running&&moving?1:0)-winded)*(1-Math.exp(-dt*(running?1.4:.68)));
          breath=(breath+dt*(1.72+1.85*winded))%(Math.PI*2);
          flinch*=Math.exp(-dt*12);
          if(airborne&&frame.grounded)land=1;
          airborne=frame.grounded===false;
          land*=Math.exp(-dt*9);
          lift+=((airborne?.027:0)-lift)*blend;
          idle=moving||reloading||aiming||running||frame.busy||inspect||reduced||kick>.01?0:(idle+dt)%12;
          const relax=Math.sin(Math.PI*T.MathUtils.smoothstep(idle,9,11.4))**2;
          const free=s*(1-aim),wall=frame.wall||0;
          const wet=frame.wetness||0;
          shake=wet>.45?relax*Math.sin(16*(idle-9)):0;
          rig.position.y+=scale*(free*((.004+.007*winded)*Math.sin(breath)-lift-.033*land-.093*wall
            -.18*(frame.gps||0)-.025*relax+.017*shake-.035*flinch-.034*sprint)
            +.184*motionReload+.198*inspect);
          rig.position.x-=scale*narrow*(.094*motionReload+.218*inspect+.018*shake+.016*flinch*free);
          rig.position.z+=.043*kick-.14*motionReload+.045*inspect*narrow+.055*wall*free;
          rig.scale.multiplyScalar(1+.32*inspect*narrow);
          rig.position.z-=.20*(1-narrow)*(1-aim)*(1-.48*inspect);
          soot=Math.max(0,soot-dt*wet*.025);
          steel.material.roughness=.46-.26*wet+.08*soot;
          steel.material.bumpScale=.0038*wet*(1-.6*Math.abs(shake));
          steel.material.color.setHex(0x282b30).multiplyScalar(1-.16*soot);
          coat.material.roughness=.71-.31*wet;
          coat.material.color.setHex(0x343719).multiplyScalar(1-.12*wet-.22*soot);
        }
        if(rifle||bizon){
          breath=(breath+dt*1.72)%(Math.PI*2);
          if(airborne&&frame.grounded)land=1;
          airborne=frame.grounded===false;
          land*=Math.exp(-dt*9);
          lift+=((airborne?.034:0)-lift)*blend;
          const show=s*(1-aim),tilt=frame.emptyReload?.084*Math.sin(Math.PI*T.MathUtils.smoothstep(p,.745,.94)):0;
          rig.position.y+=scale*(show*(.003*Math.sin(breath)-lift-.037*land+(taiga?.183:bizon?.11:.072)*inspect)+(.123+tilt)*motionReload);
          rig.position.x-=scale*(.065*motionReload+.175*inspect*narrow);
          rig.position.z+=.038*kick-.069*motionReload-.10*inspect;
          if(bizon){
            rig.position.y-=scale*(.04*motionReload+.046*equip+.055*s*(frame.wall||0)*(1-aim));
            rig.position.x+=scale*.011*kick*Math.sin(breath*6);
          }
        }
        if(eger){
          breath=(breath+dt*1.65)%(Math.PI*2);
          rig.position.y+=scale*(s*.003*Math.sin(breath)*(1-aim)+.123*motionReload);
          rig.position.x-=scale*.069*motionReload;
          rig.position.z-=.075*motionReload;
        }
        if(raven){
          breath=(breath+dt*1.8)%(Math.PI*2);
          rig.position.y+=scale*s*(.003*Math.sin(breath)*(1-aim)-.053*equip);
          rig.position.x-=scale*.062*motionReload;
        }
        if(launcher){
          const free=(1-aim)*s;
          breath=(breath+dt*(moving?5.8:1.55))%(Math.PI*2);
          if(airborne&&frame.grounded)land=1;
          airborne=frame.grounded===false;
          land*=Math.exp(-dt*8);lift+=((airborne?.034:0)-lift)*blend;
          rig.position.y+=scale*(free*((moving?.008:.004)*Math.sin(breath)-lift-.048*land+.118*inspect)+.137*motionReload-.037*present);
          rig.position.x-=scale*(.088*motionReload+.196*inspect)*narrow;
          rig.position.z+=.055*kick-.056*motionReload-.16*inspect-.30*(1-narrow)*(1-aim)-(.125+.24*(1-narrow))*present;
          const wet=frame.wetness||0;
          soot=Math.max(0,soot-dt*wet*.05);
          enamel.material.color.setHex(0x504b24).multiplyScalar(1-.24*soot-.12*wet);
          enamel.material.roughness=.64-.39*wet;
          lamp.material.emissive.setHex(reloading||frame.cooling?0xef6504:loaded?0x087d03:0xec1006);
          lamp.material.color.copy(lamp.material.emissive).multiplyScalar(.1);
        }
        left.pivot.position.copy(left.base);left.pivot.rotation.copy(left.rotation);
        right.pivot.position.copy(right.base);right.pivot.rotation.copy(right.rotation);
        if(sight){
          sight.inverse.copy(root.quaternion).invert();
          if(launcher){
            rig.rotation.set(.017,yaw*narrow,-.044);
          }else{
            sight.direction.set(0,0,-4).sub(root.position).applyQuaternion(sight.inverse).sub(rig.position);
            const axisY=sight.axisY*scale;
            const forward=Math.sqrt(Math.max(0,sight.direction.lengthSq()-axisY*axisY));
            sight.reference.set(0,axisY,-forward).normalize();
            rig.quaternion.setFromUnitVectors(sight.reference,sight.direction.normalize());
          }
          if(aim>0)rig.quaternion.slerp(sight.inverse,aim);
          rig.rotateX(taiga?pitch*(1-aim):pitch);
          if(pistol){
            const tilt=inspect*Math.sin((phase-.47)*7);
            rig.rotateX((.013-.20*(frame.wall||0)-.11*flinch+.055*shake)*s*(1-aim)+.076*tilt);
            rig.rotateZ(-.255*inspect);
            rig.rotateY((.22*s*(1-aim)+.32*motionReload+.775*inspect+.065*tilt)*narrow);
            rig.rotateZ(-.028*s*(1-aim)-.12*motionReload+.17*inspect-.16*tilt+.040*kick+
              (.082*shake+.07*flinch-.12*sprint)*s*(1-aim));
          }
          rig.rotateY((launcher?(.07*motionReload+.64*inspect)*narrow+present*(.91+.18*(1-narrow)):0)+.10*sprint*(taiga?1-aim:1)+(bizon?(.205*(1-aim)+.30*motionReload+.81*inspect)*narrow:raven?.145*(1-aim)*narrow:eger?(.33*(1-aim)+.26*motionReload)*narrow:rifle?((taiga?.108:.198)*(1-aim)+.25*motionReload+.72*inspect)*narrow:0));
          rig.rotateZ((roll+(launcher?-.11*motionReload-.19*inspect:0)+(rifle?-.062*s*(1-aim)-.395*motionReload-.32*inspect+.018*kick:0))*(taiga?1-aim:1));
          if(aim>0){
            // The camera looks along both sights. Keep both in the model's moving frame.
            const eyeDepth=optic?-.183*scale-.2072+.014*kick:depth-.5+(launcher?.022:eger?.155:rifle?.347:.12);
            sight.direction.set(0,-(sight.height+(taiga?0:lower))*scale,eyeDepth)
              .sub(root.position).applyQuaternion(sight.inverse);
            rig.position.lerp(sight.direction,aim);
          }
          if(launchBlend>0){
            // This target is in camera space. The muzzle lies on the rig's local axis.
            if(dt>0)launchBlend=reduced?0:launchBlend*Math.exp(-dt*12);
            sight.direction.copy(launchTarget).sub(root.position).applyQuaternion(sight.inverse).sub(rig.position);
            launchRotation.setFromUnitVectors(forwardAxis,sight.direction.normalize());
            rig.quaternion.slerp(launchRotation,launchBlend);
            if(launchBlend<.001)launchBlend=0;
          }
        }else if(mine){
          const elapsed=frame.krotAge??2;
          const step=(a,b)=>T.MathUtils.smoothstep(elapsed,a,b);
          const reach=s*(step(0,.23)-step(.32,.68)),open=s*(step(.16,.33)-step(.51,.68));
          const drop=s*(step(.26,.64)-step(.69,1.08));
          const show=elapsed<.185||((loaded||reloading)&&elapsed>=.67);
          body.visible=show;
          breath+=dt*(moving?5.4:1.55);
          rig.position.set((x-.087*inspect-.078*reach)*scale-.25,
            (readyY-.036*sprint-.04*equip+.143*inspect-.047*reach-.34*drop+.003*s*Math.sin(breath))*scale+.30,
            depth-.055*(1-narrow)-.135*reach+.032*inspect);
          rig.rotation.set(.30+.34*inspect-.16*reach-.09*sprint,yaw-.26*inspect,.044+.12*inspect-.055*sprint+.139*motionReload);
          for(const hand of [left,right]){
            const side=hand===right?1:-1;
            hand.pivot.position.x+=side*.076*open;
            hand.pivot.position.y+=open*(side===1?.022:.009);
            hand.pivot.rotation.z+=side*.34*open;
            for(const mesh of hand.pivot.children[0].children)mesh.morphTargetInfluences[0]=open;
            hand.pivot.visible=hand.arm.visible=show||(!reduced&&elapsed<.67);
          }
        }else if(sled){
          const elapsed=frame.sledAge??2;
          const step=(a,b)=>T.MathUtils.smoothstep(elapsed,a,b);
          const reach=s*(step(0,.15)-step(.28,.65)),drop=s*(step(.26,.58)-step(.69,1.04));
          const show=elapsed<.12||((loaded||reloading)&&elapsed>=.66);
          body.visible=show;
          breath+=dt*(moving?5.2:1.58);
          rig.position.y+=(.12*inspect+.035*reach-.40*drop+.004*s*Math.sin(breath)+.075*deploy+.028*motionReload)*scale;
          rig.position.x-=(.15*inspect+.13*reach)*narrow;
          rig.position.z-=.16*reach+.055*(1-narrow);
          rig.rotation.set(.26+.32*inspect-.19*reach-.10*sprint,yaw-.32*inspect,.043+.10*inspect-.045*sprint+.165*motionReload);
          ns.sledPose(body,.105,frame.wetness||0);
          for(const hand of [left,right]){
            const side=hand===right?1:-1;
            const open=s*(step(.12,.25)-step(.47,.65));
            hand.pivot.position.x+=side*.056*open;
            hand.pivot.position.y+=open*(side===1?.006:.026);
            hand.pivot.rotation.z+=side*.19*open;
            for(const mesh of hand.pivot.children[0].children)mesh.morphTargetInfluences[0]=open;
            hand.pivot.visible=hand.arm.visible=show||(!reduced&&elapsed<.66);
          }
        }else{
          rig.rotation.set(-.34+pitch,yaw+.10*sprint,roll);
        }
        const travel=motionReload;
        if(pistol){
          // Both props share GPU buffers, but have independent paths. Derive
          // visibility from progress so a cancelled cycle resets in one frame.
          const swap=reloading&&!reduced&&p>0;
          const out=swap?T.MathUtils.smoothstep(p,.21,frame.emptyReload?.51:.46):0;
          const enter=swap?1-T.MathUtils.smoothstep(p,.38,.76):0;
          outgoing.visible=swap&&out<1;
          outgoing.position.set(.085*out*out,-.75*out,-.08*out);
          outgoing.rotation.set(.29*out,0,.43*out*out);
          reloadPart.visible=!swap||p>.38;
          reloadPart.position.set(-.19*enter*enter,-.66*enter,.035*enter);
          reloadPart.rotation.set(-.19*enter,.16*enter,-.17*enter*enter);
        }else if(reloadPart&&!bizon&&!eger&&!rifle&&!launcher){
          reloadPart.position.set(0,-.10*travel,.035*travel);
          reloadPart.rotation.x=-.14*travel;
        }
        if(eger||rifle||launcher||bizon){
          pressTime=Math.max(0,pressTime-dt);
          kickPart.position.z=pressTravel*T.MathUtils.smoothstep(pressTime,0,.105)*(bizon?s:1);
        }else if(pistol){
          const held=frame.emptyReload&&reloading?1-T.MathUtils.smoothstep(p,.85,.9):!loaded?1:0;
          kickPart.position.z=.044*s*Math.max(held,state.kick);
        }else if(kickPart)kickPart.position.z=.036*state.kick*s;
        press?.update(dt);
        if(rifle){
          poseRifle(p,s,frame.emptyReload,state.kick);
        }else if(eger){
          poseEger(p,s,state.kick);
        }else if(raven){
          poseRaven(p,reloading,loaded,s,state.kick);
        }else if(launcher){
          const phase=(a,b)=>T.MathUtils.smoothstep(p,a,b);
          // Keep the same mesh in the hand, at the rim and in the idle pose.
          // Travel is staged in prop space so camera motion cannot separate the hand.
          const hold=phase(.08,.24)*(1-phase(.775,.97))*s;
          const raise=phase(.225,.485),align=phase(.415,.558);
          const slide=phase(.575,.807),release=phase(.664,.82);
          const carry=reloading&&!reduced;
          round.visible=(carry&&p>=.21)||(!reloading&&loaded)||(reduced&&p>=.81);
          if(carry){
            round.position.set(-.22*(1-align),-(1.14-1.03*raise)*(1-align),-1.06+.201*slide);
            round.rotation.set(-.44*(1-align),.35*(1-align),-.08*(1-align));
          }else{
            round.position.set(0,0,-.859);
            round.rotation.set(0,0,0);
          }
          roundGrip.copy(chargeHandOffset).applyQuaternion(round.quaternion).add(round.position);
          roundGrip.x-=.056*release;roundGrip.y-=.078*release;
          left.pivot.position.lerp(roundGrip,hold);
          left.pivot.rotation.set(-.34*(1-align)*hold,.21*hold,.23*hold);
          thumb.rotation.z=-.19*hold+.035*kick;
          // Rotate around a point on the skin, not the centre of the model.
          const angle=.19*travel;
          reloadPart.rotation.x=angle;
          reloadPart.position.set(0,-.089*(1-Math.cos(angle))-.565*Math.sin(angle),
            .089*Math.sin(angle)-.565*(1-Math.cos(angle)));
        }else if(bizon){
          const phase=(a,b)=>T.MathUtils.smoothstep(p,a,b);
          const turn=s*(phase(.09,.27)-phase(.63,.78));
          const dip=s*(phase(.21,.435)-phase(.49,.755));
          const settle=s*Math.sin(Math.PI*phase(.755,.84));
          // Carry the striped shell out of frame and back with its glove.
          reloadPart.position.set(-.075*turn-.06*dip,-.115*turn-.65*dip+.002*settle,-.024*turn);
          reloadPart.rotation.set(.20*dip,.19*turn-.40*dip,-.165*turn);
          thumbBizon.rotation.z=-.035*turn;
          magazineHand.copy(left.base).applyQuaternion(reloadPart.quaternion).add(reloadPart.position);
          left.pivot.position.copy(magazineHand);
          left.pivot.quaternion.multiplyQuaternions(reloadPart.quaternion,left.pivot.quaternion);
        }else if(pistol){
          left.pivot.position.applyQuaternion(reloadPart.quaternion).add(reloadPart.position);
          left.pivot.quaternion.premultiply(reloadPart.quaternion);
        }else if(reloadPart){
          left.pivot.position.y-=.092*travel;
          left.pivot.position.z+=(.066-left.base.z)*travel;
          left.pivot.rotation.x+=.34*travel;
        }else if(!deployable){
          left.pivot.position.y-=.032*travel;
          left.pivot.position.z+=.077*travel;
          left.pivot.rotation.x+=.29*travel;
        }
        if(!deployable){left.pivot.rotation.z-=.09*deploy;right.pivot.rotation.x+=.10*deploy;}
        root.updateMatrix();rig.updateMatrix();
        armSpace.multiplyMatrices(root.matrix,rig.matrix).invert();
        const endDepth=pistol?.345:.82-.55*scale;
        if(pistol){
          const reach=T.MathUtils.smoothstep(p,.36,.48)*(1-T.MathUtils.smoothstep(p,.77,.99))*s;
          shoulder.set(-.16*endDepth*frustum*aspect,-2.05*endDepth*frustum,-endDepth).applyMatrix4(armSpace);
          left.pivot.position.lerp(shoulder,1-reach);
          left.pivot.visible=left.arm.visible=reach>0;
        }
        followArm(left,mine?-.83:sled?-.34:taiga?-.39-.04*aim:rifle?-.375-.06*aim:launcher?-.16-.20*aim:eger?-.195-.18*aim:raven?-.12-.28*aim:pistol?-.26:bizon?-.69+.19*aim:.13-.43*aim,frustum,aspect,endDepth);
        followArm(right,mine?.96:sled?.94:rifle?.365+.38*aim+.11*motionReload:eger?1.28-.68*aim+.38*motionReload:raven?.82-.33*aim:launcher?.71-.34*aim:pistol?.77-.33*aim:bizon?.91-.32*aim:.73-.23*aim,frustum,aspect,endDepth,taiga||bizon||pistol?inspect:0);
      };
      root.updateViewVisual({dt:0,reloading:false,progress:0,aiming:false,reduced:false,zoom:75});
      if(launcher)root.alignRocketShot=point=>{
        // The shot is created before the next render updates matrixWorld.
        root.parent.updateWorldMatrix(true,false);
        root.parent.worldToLocal(launchTarget.copy(point));
        if(state.aim>.99)return root.getViewAnchor('muzzle',new T.Vector3());
        launchBlend=1;
        root.updateViewVisual({...launcherFrame,dt:0});
        rig.updateWorldMatrix(true,false);
        return root.getViewAnchor('muzzle',new T.Vector3());
      };
      root.kickViewVisual=()=>{
        if(eger||rifle||launcher||bizon){pressTime=.15;kickPart.position.z=pressTravel;}
        if(pistol){soot=Math.min(1,soot+.014);kickPart.position.z=.044;}
        if(launcher)soot=Math.min(1,soot+.17);
        state.kick=1;press?.press();if(round){round.visible=false;lamp.material.emissive.setHex(0xea5400);}
        if(raven)poseRaven(0,false,false,0,0);};
      root.equipViewVisual=()=>{
        state.equip=1;
        if(pistol||deployable){flinch=idle=winded=shake=inspectTime=0;}
        if(eger||rifle||launcher||bizon){pressTime=0;kickPart.position.z=0;}
        if(pistol||rifle||launcher||bizon){airborne=false;land=lift=0;}
      };
      root.deployViewVisual=()=>{state.deploy=1;};
    }
    root.traverse(c=>{if(c.isMesh){c.castShadow=false;c.receiveShadow=false;}});
    return root;
  };
  const create=ns.createWeaponVisual;
  ns.createWeaponVisual=(...args)=>ns.withVisualRandom(()=>create(...args));
})();
