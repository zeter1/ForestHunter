// Art-only first-person props. Coordinates are arbitrary game units, not real-world specifications.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.assets??={};
  const caches=new Map(), hands=new Map(),textures=new Map();
  const scopeHeight=.170,scopeFront=-.253;
  // Sight positions are in the decorative model's local space.
  const ironSights={
    pistol: {height:.0685,front:-.189,rear:.087},
    smg: {height:.108,front:-.239,rear:.105,frontBase:.033,rearBase:.076,gap:.017},
    shotgun: {height:.112,front:-.544,rear:.020,frontBase:.031,rearBase:.080,gap:.019},
    rifle: {height:.116,front:-.938,rear:-.132,frontBase:.015,rearBase:.096,gap:.015},
    crossbow: {height:.116,front:-.264,rear:.111,frontBase:.037,rearBase:.043,gap:.024},
    bazooka: {height:.142,front:-.503,rear:-.086,frontBase:.090,rearBase:.088,gap:.029}
  };
  function surface(T,kind){
    if(textures.has(kind))return textures.get(kind);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
    const c=canvas.getContext('2d'),im=c.createImageData(128,128),wood=kind==='wood'||kind==='viewWood';
    for(let y=0;y<128;y++)for(let x=0;x<128;x++){
      const n=((Math.imul(x+17,374761393)^Math.imul(y+71,668265263))>>>0)%43;
      const v=kind==='viewWood'?190+15*Math.sin(x*.29+1.6*Math.sin(y*.055))+7*Math.sin(x*.63+y*.022)+n*.34:
        wood?174+22*Math.sin(y*.30+3*Math.sin(x*.028))+n:
        172+n+((x%4===0||y%4===0)?-30:16);
      const i=(y*128+x)*4;im.data[i]=im.data[i+1]=im.data[i+2]=Math.max(0,Math.min(255,v));im.data[i+3]=255;
    }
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
      const arrays=groups.get(o.material)||{p:[],n:[],uv:[]};
      for(const [key,name] of [['p','position'],['n','normal'],['uv','uv']]){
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
      g.computeBoundingSphere();g.userData.forestSharedWeapon=true;
      mat.userData.forestSharedWeapon=true;
      if(mat.isMeshStandardMaterial&&!mat.transparent&&g.attributes.uv&&!mat.userData.forestSurface){
        const kind=mat.userData.forestSurfaceKind||"polymer";
        ns.bindSurface(T,mat,kind,{normalScale:kind==="metal"?.17:kind==="fabric"?.27:.30});
      }
      result.add(new T.Mesh(g,mat));
    }
    return result;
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
    if(field)g.scale.set(.94,1,.95);
    return batch(T,g);
  }
  function bizonSupportGlove(T,p){
    const g=new T.Group();
    const wrist=[0,-.058,.019],heel=[-.006,-.035,.028],palm=[.004,-.024,-.010];
    g.add(ell(T,p.glove,wrist,[.038,.023,.035]),
      bar(T,p.glove,wrist,heel,.029,.035),
      ell(T,p.glove,heel,[.036,.022,.037]),
      ell(T,p.glove,palm,[.047,.018,.052]),
      ell(T,p.pad,[-.011,-.038,-.012],[.035,.008,.036]));
    // The fingers curl up the far side of the magazine. The thumb rides the near side.
    for(let i=0;i<4;i++){
      const z=-.047+i*.024,short=i===3?.79:i===0?.92:1;
      const a=[.030,-.018,z],b=[.054,-.006,z-.006],
        c=[.073,.022*short,z-.006],d=[.070,.040*short,z-.012];
      g.add(ell(T,p.glove,a,[.022,.013,.014]),
        bar(T,p.glove,a,b,.012,.011),ell(T,p.pad,b,[.013,.011,.013]),
        bar(T,p.glove,b,c,.011,.010),ell(T,p.glove,c,[.011,.010,.011]),
        bar(T,p.glove,c,d,.010,.009),ell(T,p.glove,d,[.010,.010,.010]));
    }
    const thumbRoot=[-.027,-.020,.020],joint=[-.043,.002,.001],tip=[-.047,.031,-.028];
    g.add(ell(T,p.glove,thumbRoot,[.022,.018,.026]),
      bar(T,p.glove,thumbRoot,joint,.016,.014),
      ell(T,p.pad,joint,[.016,.016,.016]),
      bar(T,p.glove,joint,tip,.014,.011),ell(T,p.glove,tip,[.012,.013,.015]));
    g.add(bar(T,p.seam,[-.019,-.059,.040],[.013,-.064,.043],.004));
    return batch(T,g);
  }
  function bizonGripGlove(T,p){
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
  function pistolPress(T,rig,p){
    const base=new T.Vector3(.040,-.057,.086);
    const middle=new T.Vector3(),tip=new T.Vector3(),direction=new T.Vector3();
    const up=new T.Vector3(0,1,0);
    const proximal=new T.Mesh(new T.CylinderGeometry(.010,.014,1,8),p.glove);
    const distal=new T.Mesh(new T.CylinderGeometry(.008,.010,1,8),p.pad);
    distal.name='pistol-index-outer';
    const knuckle=ell(T,p.pad,[0,0,0],[.012,.011,.013]);
    const fingertip=ell(T,p.pad,[0,0,0],[.010,.009,.012]);
    fingertip.name='pistol-index-tip';
    const trigger=new T.Group();
    trigger.name='triggerArt';
    trigger.add(bar(T,p.seam,[0,-.045,0],[0,-.061,-.008],.006),
      bar(T,p.seam,[0,-.061,-.008],[0,-.070,-.005],.005));
    rig.add(proximal,distal,knuckle,fingertip,trigger);
    const link=(part,a,b)=>{
      direction.subVectors(b,a);
      part.position.copy(a).lerp(b,.5);
      part.scale.y=direction.length();
      part.quaternion.setFromUnitVectors(up,direction.normalize());
    };
    const pose=amount=>{
      middle.set(.028,-.060,.010+amount*.010);
      tip.set(-.049-.004*amount,-.063,-.009+amount*.021);
      knuckle.position.copy(middle);
      fingertip.position.copy(tip);
      link(proximal,base,middle);
      link(distal,middle,tip);
      trigger.position.z=.018*amount;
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
  function sleeve(T,p){
    const g=new T.Group();
    // Original Blender-baked continuous cloth envelope with UVs and smooth folds.
    // Preserve the wrist origin and arm end so existing cosmetic poses still fit.
    const a=ns.viewSleeve;
    if(a){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(a.position,3));
      geo.setAttribute('normal',new T.Float32BufferAttribute(a.normal,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(a.uv,2));
      g.add(mesh(T,geo,p.cloth,[0,0,0]));
    }else{
      g.add(bar(T,p.cloth,[0,0,0],[0,-.021,.105],.048,.063),
        bar(T,p.cloth,[0,-.021,.105],[0,-.065,.32],.063,.084));
    }
    g.add(bar(T,p.seam,[0,-.002,.009],[0,-.012,.055],.053,.057));
    g.add(bar(T,p.pad,[0,-.012,.053],[0,-.018,.081],.058,.061));
    return batch(T,g);
  }
  function addIronSights(T,p,art,type){
    const {height,front,rear,frontBase,rearBase,gap}=ironSights[type];
    const box=(material,w,h,d,x,y,z)=>art.add(mesh(T,new T.BoxGeometry(w,h,d),material,[x,y,z]));
    const contrast=new T.MeshBasicMaterial({color:0xcfa874,toneMapped:false});
    const crown=type==='shotgun'||type==='bazooka'?.008:.015;
    const support=height-frontBase-crown;
    box(p.steel,gap*1.6,support,.034,0,frontBase+support/2,front);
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
  // Fictional exterior shell, with a separate moving panel for the reload pose.
  function fieldLauncher(T,p,art,panel,round){
    p.steel.color.setHex(0x363d3e);
    p.edge.color.setHex(0x575e5a);
    p.black.color.setHex(0x212726);
    const olive=new T.MeshStandardMaterial({color:0x454e34,roughness:.78,metalness:.22});
    olive.userData.forestSurfaceKind='metal';
    const amber=new T.MeshStandardMaterial({color:0xb99148,roughness:.76,metalness:.14});
    const tube=(material,front,rear,a,b=a)=>art.add(bar(T,material,[0,0,front],[0,0,rear],a,b));
    const plate=(parent,material,size,at,roll=0)=>parent.add(mesh(T,profileBox(T,...size,'panel'),material,at,[0,0,roll]));
    tube(olive,-.653,.108,.075,.078);
    tube(p.black,-.742,-.601,.099,.085);
    tube(p.steel,-.765,-.709,.098,.101);
    tube(p.black,-.765,-.750,.074);
    tube(p.rubber,-.767,-.752,.058);
    tube(p.steel,.082,.135,.087,.082);
    tube(p.black,.135,.176,.082,.065);
    tube(p.rubber,.176,.181,.050);
    for(const z of [-.590,-.461,.047]){
      tube(p.black,z-.015,z+.015,.085);
      tube(p.edge,z+.009,z+.014,.086);
    }
    plate(art,p.rubber,[.115,.065,.201],[0,-.071,-.338]);
    plate(art,p.steel,[.103,.030,.474],[0,.077,-.294]);
    plate(art,p.rubber,[.078,.151,.117],[0,-.130,-.059],.03);
    for(const side of [-1,1]){
      plate(art,p.black,[.021,.067,.201],[side*.071,.012,-.266]);
      plate(art,olive,[.012,.045,.176],[side*.082,.011,-.267]);
      for(const z of [-.327,-.216])art.add(bar(T,p.edge,[side*.084,.012,z],[side*.090,.012,z],.007));
    }
    for(const side of [-1,1])for(const z of [-.401,-.420,-.439]){
      plate(art,amber,[.010,.012,.009],[side*.077,.026,z],-side*.40);
    }
    plate(panel,p.black,[.099,.044,.162],[0,-.094,-.325]);
    plate(panel,p.trim,[.072,.009,.025],[0,-.113,-.283]);
    // The short decorative round doubles as the replacement carried in the hand.
    round.add(bar(T,olive,[0,0,-.068],[0,0,.108],.038,.036),
      bar(T,p.edge,[0,0,-.109],[0,0,-.068],.007,.038),
      bar(T,amber,[0,0,-.057],[0,0,-.038],.040),
      bar(T,p.black,[0,0,.085],[0,0,.110],.037));
  }
  // The field pistol uses faceted exterior shells with separate painted and metal surfaces.
  function pistolShell(T,outline,front,rear,bevel){
    const shape=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)));
    return new T.ExtrudeGeometry(shape,{
      depth:rear-front,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,
      bevelSegments:1,curveSegments:1,steps:1
    }).translate(0,0,front);
  }
  function fieldPistol(T,p,frame,slide,magazine){
    p.steel.color.setHex(0x1d242a);
    p.steel.roughness=.61;
    p.steel.metalness=.34;
    p.edge.color.setHex(0x3b4144);
    p.edge.roughness=.60;
    p.black.color.setHex(0x15191a);
    const painted=p.black.clone();
    painted.color.setHex(0x303720);
    painted.roughness=.88;
    const amber=new T.MeshBasicMaterial({color:0xc58a31,toneMapped:false});

    const upper=[[-.037,-.026],[.037,-.026],[.044,-.016],[.044,.034],
      [.026,.052],[-.026,.052],[-.044,.034],[-.044,-.016]];
    const tail=[[-.031,-.024],[.031,-.024],[.038,-.014],[.038,.030],
      [.022,.046],[-.022,.046],[-.038,.030],[-.038,-.014]];
    const lower=[[-.030,-.061],[.030,-.061],[.039,-.049],[.039,-.034],
      [.032,-.025],[-.032,-.025],[-.039,-.034],[-.039,-.049]];
    slide.add(mesh(T,pistolShell(T,upper,-.229,.099,.0035),p.steel,[0,0,0]),
      mesh(T,pistolShell(T,tail,.096,.118,.004),p.steel,[0,0,0]),
      mesh(T,roundedBox(T,.049,.043,.005),p.black,[0,.009,.121]),
      mesh(T,roundedBox(T,.036,.005,.005),p.edge,[0,.020,.124]));
    frame.add(mesh(T,pistolShell(T,lower,-.223,.108,.003),painted,[0,0,0]),
      mesh(T,profileBox(T,.078,.164,.108,'grip'),p.rubber,[0,-.125,.066],[.13,0,0]));

    // Closed decorative front cap, with the flash anchored just ahead of it.
    frame.add(bar(T,p.black,[0,0,-.271],[0,0,-.223],.018,.022),
      bar(T,p.edge,[0,0,-.273],[0,0,-.267],.0145,.0165),
      bar(T,p.rubber,[0,0,-.274],[0,0,-.272],.010));

    const edgeStrip=roundedBox(T,.003,.004,.161);
    const textureRib=roundedBox(T,.005,.028,.007);
    const rearNotch=roundedBox(T,.018,.014,.025);
    for(const side of [-1,1]){
      slide.add(mesh(T,edgeStrip,p.edge,[side*.047,.029,-.090]),
        mesh(T,rearNotch,p.black,[side*.016,.0615,ironSights.pistol.rear]));
      for(let i=0;i<5;i++){
        slide.add(mesh(T,textureRib,p.black,[side*.0475,.007,.023+i*.013],[.26,0,0]));
      }
    }
    slide.add(mesh(T,roundedBox(T,.015,.015,.028),p.black,[0,.061,ironSights.pistol.front]),
      mesh(T,new T.PlaneGeometry(.008,.007),amber,[0,.063,-.174]));

    const guard=[[0,-.052,-.066],[0,-.077,-.055],[0,-.086,-.016],
      [0,-.086,.034],[0,-.062,.062]];
    for(let i=1;i<guard.length;i++){
      frame.add(bar(T,painted,guard[i-1],guard[i],.006),
        ell(T,painted,guard[i],[.006,.006,.006]));
    }
    magazine.add(mesh(T,roundedBox(T,.078,.018,.088),p.rubber,[0,-.205,.068]));
  }
  function fieldBizon(T,p,art,magazine,firstPerson){
    p.steel.color.setHex(0x273337);
    p.steel.roughness=.53;
    p.edge.color.setHex(0x56605e);
    p.black.color.setHex(0x171d1d);
    const polymer=new T.MeshStandardMaterial({color:0x4c5043,roughness:.79,metalness:.06});
    polymer.userData.forestSurfaceKind='polymer';
    const box=(group,material,size,at,style='body',rot)=>
      group.add(mesh(T,firstPerson?profileBox(T,...size,style):new T.BoxGeometry(...size),material,at,rot));
    const points=profile=>profile.map(([z,y])=>new T.Vector2(z,y));
    const plate=(material,outline,thickness,x=0,opening)=>{
      const shape=new T.Shape(points(outline));
      if(opening)shape.holes.push(new T.Path(points(opening).reverse()));
      const d=.0022;
      const g=new T.ExtrudeGeometry(shape,{depth:thickness-2*d,bevelEnabled:true,
        bevelThickness:d,bevelSize:d,bevelSegments:1,steps:1});
      g.translate(0,0,-(thickness-2*d)*.5);
      art.add(mesh(T,g,material,[x,0,0],[0,-Math.PI/2,0]));
    };
    const axisPart=(group,material,y,profile)=>
      group.add(mesh(T,new T.LatheGeometry(points(profile),firstPerson?24:12),
        material,[0,y,0],[Math.PI/2,0,0]));

    plate(p.steel,[[-.183,-.021],[-.196,.024],[-.161,.060],[.091,.058],
      [.155,.040],[.175,.017],[.168,-.016],[.086,-.038],[-.119,-.035]],.090);
    plate(p.black,[[-.160,.054],[-.126,.077],[.075,.076],[.128,.061],[.153,.050],[.104,.044],[-.124,.045]],.080);
    plate(p.steel,[[-.251,-.016],[-.247,.037],[-.204,.042],[-.173,.026],[-.177,-.022]],.059);
    // The cover sits proud of the steel receiver, so their side faces cannot share depth.
    plate(polymer,[[-.197,-.012],[-.162,-.015],[-.083,-.018],[-.072,-.037],[-.172,-.050],[-.194,-.037]],.100);
    plate(p.black,[[.048,-.027],[.101,-.025],[.153,-.148],[.131,-.167],[.088,-.156]],.074);
    if(firstPerson){
      for (const x of [-.044,.044]){
        plate(p.edge,[[-.145,.046],[.083,.046],[.129,.034],[.122,.027],[-.146,.035]],.008,x);
        plate(p.black,[[-.089,.020],[.105,.019],[.091,-.008],[-.089,-.014],[-.120,.002]],.008,x);
        for(const z of [-.146,-.130,-.114]){
          box(art,p.black,[.005,.015,.006],[x,-.023,z],'panel');
        }
        for(const z of [-.120,.121]){
          art.add(bar(T,p.edge,[x*.92,.012,z],[x*1.19,.012,z],.005));
        }
      }
      box(art,p.rubber,[.008,.019,.053],[.051,.049,.015],'panel');
      for(const x of [-.018,.018]){
        box(art,p.steel,[.008,.042,.030],[x,.066,-.239],'panel');
      }
      const guard=[[0,-.031,-.018],[0,-.073,-.005],[0,-.085,.054],[0,-.066,.080]];
      for(let i=1;i<guard.length;i++)art.add(bar(T,p.black,guard[i-1],guard[i],.006));
    }

    // Closed, shaded muzzle cap for the game prop.
    axisPart(art,p.black,0,[[0,-.308],[.020,-.308],[.024,-.299],[.024,-.271],[.017,-.266],[.017,-.235],[0,-.235]]);
    if(firstPerson)axisPart(art,p.edge,0,[[.019,-.307],[.025,-.300],[.025,-.292],[.024,-.289]]);

    plate(p.steel,[[.154,.039],[.286,.035],[.303,.020],[.297,-.072],
      [.271,-.078],[.160,-.024]],.028,0,
    [[.173,.019],[.268,.014],[.266,-.050],[.176,-.013]]);
    plate(p.rubber,[[.281,.026],[.305,.021],[.300,-.075],[.276,-.080]],.044);

    // Long satin cylinder with a stepped cap and restrained highlights.
    axisPart(magazine,p.black,-.083,[[0,-.291],[.036,-.291],[.048,-.282],
      [.052,-.271],[.052,.077],[.046,.102],[.035,.109],[0,.109]]);
    axisPart(magazine,p.steel,-.083,[[.038,-.289],[.051,-.281],[.055,-.273],[.055,-.258],[.051,-.252]]);
    if(firstPerson){
      for(const z of [-.243,-.231,.056,.073]){
        axisPart(magazine,p.steel,-.083,[[.051,z-.004],[.054,z-.002],[.054,z+.002],[.051,z+.004]]);
      }
      for(const x of [-.049,.049]){
        box(magazine,polymer,[.011,.016,.149],[x,-.101,-.067],'panel');
      }
    }
    box(magazine,p.steel,[.069,.026,.060],[0,-.034,.073],'panel');
  }
  function art(T,legacy,type,firstPerson){
    const cacheKey=type+(firstPerson?':view':':pickup');
    if(caches.has(cacheKey))return caches.get(cacheKey);
    const fieldView=type==='pistol'&&firstPerson;
    const bizon=type==='smg';
    const p=palette(T),g=fieldView||bizon?new T.Group():legacy.clone(true);
    g.position.set(0,0,0);g.rotation.set(0,0,0);
    const mats=new Map(),parts=g.children.slice();
    const detailGroup=new T.Group(),reloadGroup=new T.Group(),kickGroup=new T.Group(),scopeGroup=new T.Group();
    let round;
    const reloadIndex={rifle:4,sniper:4}[type];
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
    if(bizon)fieldBizon(T,p,detailGroup,firstPerson?reloadGroup:detailGroup,firstPerson);
    if(firstPerson){
      // Isolated cosmetic moving parts; the fixed body and world pickup never follow them.
      if(Number.isInteger(reloadIndex)&&parts[reloadIndex])reloadGroup.add(parts[reloadIndex]);
      const box=(parent,material,size,at,style='panel',rot)=>parent.add(mesh(T,profileBox(T,...size,style),material,at,rot));
      const pin=(at,r)=>detailGroup.add(bar(T,p.edge,[at[0]-.008,at[1],at[2]],at,r));
      const collar=(parent,material,r,w,z)=>parent.add(bar(T,material,[0,0,z-w/2],[0,0,z+w/2],r));
      // Individual exterior silhouettes; decorative, non-functional game assets.
      if(type==='pistol'){
        fieldPistol(T,p,detailGroup,kickGroup,reloadGroup);
      }else if(type==='shotgun'){
        box(detailGroup,p.edge,[.134,.025,.207],[0,.072,.020]);
        box(detailGroup,p.black,[.017,.014,.39],[0,.031,-.39]);
        box(detailGroup,parts[3].material,[.087,.089,.113],[0,-.048,.154],'grip',[-.27,0,0]);
        box(detailGroup,p.rubber,[.105,.142,.037],[0,.012,.491],'stock');
        for(const z of [-.026,.092])pin([.071,.015,z],.007);
      }else if(type==='rifle'){
        g.remove(parts[5],parts[6]);
        box(detailGroup,p.steel,[.094,.027,.265],[0,.077,.05],'body');
        box(detailGroup,p.black,[.033,.035,.071],[0,.090,-.134]);
        box(detailGroup,p.rubber,[.089,.123,.035],[0,.02,.68],'stock');
        box(detailGroup,p.black,[.069,.128,.077],[0,-.106,.198],'grip',[-.27,0,0]);
        for(const z of [-.084,.087,.164])pin([.058,.014,z],.007);
        box(reloadGroup,p.rubber,[.058,.022,.109],[0,-.244,.039],'panel',[.12,0,0]);
      }else if(type==='sniper'){
        g.remove(parts[2],parts[5],parts[6],parts[8]);
        const wood=parts[2].material;
        box(detailGroup,wood,[.083,.062,.390],[0,.061,.434],'stock');
        box(detailGroup,wood,[.078,.049,.306],[0,-.041,.463],'stock',[.22,0,0]);
        box(detailGroup,p.rubber,[.096,.15,.037],[0,.003,.635],'stock');
        box(detailGroup,p.black,[.063,.128,.085],[0,-.091,.211],'grip',[-.25,0,0]);
        parts[7].position.y=.094;parts[7].scale.y=1.3;
        const scopeWall=p.black.clone();scopeWall.side=T.DoubleSide;
        const tube=new T.CylinderGeometry(.047,.050,.38,24,1,true).rotateX(Math.PI/2);
        detailGroup.add(mesh(T,tube,scopeWall,[0,scopeHeight,-.067]));
        for(const [z,r] of [[-.257,.045],[.123,.051]]){
          detailGroup.add(mesh(T,new T.TorusGeometry(r,.008,8,24),p.black,[0,scopeHeight,z]));
        }
        detailGroup.add(bar(T,p.steel,[0,scopeHeight+.043,-.086],[0,scopeHeight+.060,-.086],.023));
        const marks=new T.MeshBasicMaterial({color:0x1c2721});
        scopeGroup.add(
          mesh(T,new T.BoxGeometry(.074,.0018,.001),marks,[0,scopeHeight,scopeFront]),
          mesh(T,new T.BoxGeometry(.0018,.074,.001),marks,[0,scopeHeight,scopeFront])
        );
      }else if(type==='crossbow'){
        // Replace the disconnected legacy wing silhouettes with connected curved exterior shapes.
        for(const i of [1,2,3])g.remove(parts[i]);
        for(const side of [-1,1]){
          const path=new T.CatmullRomCurve3([[0,.031,-.15],[side*.105,.049,-.27],[side*.21,.074,-.25],[side*.32,.085,-.16]].map(v=>new T.Vector3(...v)));
          detailGroup.add(mesh(T,new T.TubeGeometry(path,12,.022,8,false),p.black,[0,0,0]));
          detailGroup.add(ell(T,p.edge,[side*.315,.085,-.16],[.029,.015,.029]));
          detailGroup.add(bar(T,p.seam,[side*.315,.087,-.16],[0,.056,-.010],.0035));
        }
        box(detailGroup,p.black,[.105,.027,.38],[0,.029,-.040],'body');
        box(detailGroup,p.rubber,[.099,.080,.091],[0,-.032,-.16],'body');
      }else if(type==='bazooka'){
        g.remove(...parts);
        round=new T.Group();
        fieldLauncher(T,p,detailGroup,reloadGroup,round);
      }else if(type==='trap'){
        g.remove(...parts);
        const jawMaterial=parts[1].material;
        detailGroup.add(mesh(T,new T.TorusGeometry(.144,.016,8,24),p.steel,[0,0,-.109]));
        box(detailGroup,p.trim,[.13,.105,.034],[0,-.006,-.077],'body');
        box(detailGroup,p.black,[.318,.038,.036],[0,-.063,-.085],'body');
        for(const side of [-1,1]){
          const jaw=mesh(T,new T.TorusGeometry(.132,.017,7,18,Math.PI),jawMaterial,[side*.022,.006,-.029],[0,side*.26,side*Math.PI/2]);
          detailGroup.add(jaw);
          for(let i=1;i<=5;i++){
            const a=Math.PI*i/6+side*Math.PI/2;
            const tooth=mesh(T,new T.ConeGeometry(.010,.026,4),p.edge,[side*.022+Math.cos(a)*.121,.006+Math.sin(a)*.121,-.023]);
            tooth.rotation.z=a+Math.PI/2;
            detailGroup.add(tooth);
          }
        }
        for(const x of [-.135,.135]){
          box(detailGroup,p.steel,[.067,.096,.047],[x,-.051,-.052],'body');
          box(detailGroup,p.rubber,[.040,.085,.037],[x,-.047,-.019],'body');
        }
      }else if(type==='mine'){
        g.remove(parts[1],parts[2],parts[3]);
        collar(detailGroup,p.black,.186,.018,-.064);
        collar(detailGroup,p.pad,.123,.032,-.047);
        collar(detailGroup,p.black,.079,.014,-.027);
        collar(detailGroup,p.pad,.055,.009,-.018);
        box(detailGroup,p.trim,[.100,.034,.014],[0,.089,-.025]);
        for(const x of [-.062,0,.062]){
          box(detailGroup,p.steel,[.022,.028,.021],[x,-.100,-.039]);
        }
        for(const x of [-.153,.153]){
          box(detailGroup,p.rubber,[.053,.091,.064],[x,-.032,-.053],'body');
        }
      }
      if(type!=='pistol'&&ironSights[type])addIronSights(T,p,detailGroup,type);
    }else if(bizon)addIronSights(T,p,detailGroup,type);
    g.add(detailGroup);
    const result=new T.Group();const body=batch(T,g);body.name='fixedArt';result.add(body);
    if(reloadGroup.children.length){const part=batch(T,reloadGroup);part.name='reloadArt';result.add(part);}
    if(kickGroup.children.length){const part=batch(T,kickGroup);part.name='kickArt';result.add(part);}
    if(round){
      const charge=batch(T,round);charge.name='rocketRound';result.add(charge);
    }
    if(scopeGroup.children.length){
      const marks=batch(T,scopeGroup);marks.name='scopeReticle';marks.visible=false;result.add(marks);
    }
    caches.set(cacheKey,result);return result;
  }
  const grips={
    // Palm centers and pitched hand poses, in the decorative model's space.
    pistol:[[.037,-.080,.085,-.42],[-.042,-.193,.074,-.87]],
    smg:[[.043,-.104,.130,0],[-.014,-.122,-.052,0]],
    shotgun:[[.046,-.036,.145,-.51],[-.058,-.064,-.208,-1.29]],
    rifle:[[.040,-.112,.205,-.31],[-.047,-.053,-.278,-1.20]],
    sniper:[[.038,-.102,.207,-.33],[-.045,-.053,-.238,-1.15]],
    crossbow:[[.038,-.102,.090,-.34],[-.047,-.055,-.158,-1.18]],
    bazooka:[[.038,-.135,-.051,-.32],[-.051,-.114,-.328,-1.20]],
    trap:[[.142,-.043,-.014,-.74],[-.138,-.043,-.013,-.67]],
    mine:[[.153,-.044,-.030,-.68],[-.153,-.043,-.028,-.65]]
  };
  // Distances and angles are framing choices for the first-person camera.
  const framing={
    pistol:[.210,-.189,-.36],
    smg:[.286,-.277,-.30],
    shotgun:[.235,-.238,-.30],
    rifle:[.231,-.227,-.31],
    sniper:[.239,-.229,-.31],
    crossbow:[.174,-.249,-.29],
    bazooka:[.310,-.255,-.35,.127],
    trap:[.140,-.225,-.34,.14],
    mine:[.150,-.225,-.33,.16]
  };
  const readyFrustum=Math.tan(75*Math.PI/360);
  // These are render anchors measured from the virtual mesh, not physical specifications.
  const muzzle={
    pistol:[0,0,-.276],smg:[0,0,-.309],shotgun:[.042,.01,-.67],rifle:[0,0,-1.125],
    sniper:[0,0,-1.39],crossbow:[0,.024,-.44],bazooka:[0,0,-.824]
  };
  const eject={
    pistol:[.05,.035,.01],smg:[.057,.049,.015],shotgun:[.07,.04,.05],
    rifle:[.056,.045,.06],sniper:[.05,.043,.06]
  };
  ns.createWeaponVisual=(T,legacy,type,firstPerson=true)=>{
    const root=new T.Group();root.position.copy(legacy.position);
    const rig=new T.Group(),body=art(T,legacy,type,firstPerson).clone(true);rig.add(body);root.add(rig);
    if(firstPerson){
      if(!hands.has('right')){
        const p=palette(T);
        hands.set('right',glove(T,1,p));hands.set('left',glove(T,-1,p));hands.set('sleeve',sleeve(T,p));
        const field=palette(T);
        field.glove.color.setHex(0x171c16);
        field.pad.color.setHex(0x353b30);
        hands.set('pistol-right',glove(T,1,field,{animatedIndex:true,field:true}));
        hands.set('pistol-left',glove(T,-1,field,{field:true}));hands.set('pistol-palette',field);
        const launcher=palette(T);
        launcher.glove.color.setHex(0x202520);
        launcher.pad.color.setHex(0x444942);
        hands.set('bazooka-right',glove(T,1,launcher,{field:true}));
        hands.set('bazooka-left',glove(T,-1,launcher,{field:true}));
        const bizon=palette(T);
        bizon.glove.color.setHex(0x232820);
        bizon.pad.color.setHex(0x44483d);
        hands.set('smg-right',bizonGripGlove(T,bizon));
        hands.set('smg-left',bizonSupportGlove(T,bizon));
      }
      const pistol=type==='pistol';
      const bizon=type==='smg';
      const launcher=type==='bazooka';
      const round=launcher?body.getObjectByName('rocketRound'):null;
      const launchTarget=launcher?new T.Vector3():null;
      const launchRotation=launcher?new T.Quaternion():null;
      const roundGrip=launcher?new T.Vector3():null;
      const magazineHand=bizon?new T.Vector3():null;
      const forwardAxis=launcher?new T.Vector3(0,0,-1):null;
      const chargeHandOffset=launcher?new T.Vector3(.025,-.054,.055):null;
      let launcherFrame,launchBlend=0;
      const deployable=type==='trap'||type==='mine';
      const optic=body.getObjectByName('scopeReticle');
      if(optic)root.hideScopeReticle=()=>{optic.visible=false;};
      const [readyX,readyY,depth,yaw]=framing[type];
      const wrist=new T.Vector3(),dir=new T.Vector3(),shoulder=new T.Vector3();
      const armSpace=new T.Matrix4(),axis=new T.Vector3(0,0,1);
      const sleeveEnd=new T.Vector3(0,-.065,.32),sleeveLength=sleeveEnd.length();
      const sleeveToAxis=new T.Quaternion().setFromUnitVectors(sleeveEnd.normalize(),axis);
      const attach=(side,index)=>{
        const handKey=pistol||bizon||launcher?type+'-'+side:side;
        const pivot=new T.Group(),hand=hands.get(handKey).clone(true),arm=new T.Group();
        const sleeveMesh=hands.get('sleeve').clone(true);
        sleeveMesh.quaternion.copy(sleeveToAxis);
        if(pistol)sleeveMesh.scale.set(.94,.94,1);
        if(bizon)sleeveMesh.scale.set(.91,.91,1);
        arm.add(sleeveMesh);
        const [x,y,z,pitch]=grips[type][index];
        pivot.position.set(x,y,z);
        pivot.rotation.set(pitch,0,bizon?0:side==='left'?.16:-.16);
        pivot.name='hand-'+side;arm.name='sleeve-'+side;pivot.add(hand);rig.add(pivot,arm);
        return {pivot,arm,base:pivot.position.clone(),rotation:pivot.rotation.clone()};
      };
      const right=attach('right',0),left=attach('left',1);
      const press=pistol?pistolPress(T,rig,hands.get('pistol-palette')):null;
      const irons=ironSights[type];
      const sight=deployable?null:{
        axisY:muzzle[type][1],
        height:optic?scopeHeight:irons.height,
        reference:new T.Vector3(),
        direction:new T.Vector3(),
        inverse:new T.Quaternion()
      };
      const followArm=(hand,screenX,frustum,aspect,endDepth)=>{
        wrist.set(0,-.058,.019).applyQuaternion(hand.pivot.quaternion).add(hand.pivot.position);
        // Extend the continuous sleeve past the bottom edge at every zoom.
        shoulder.set(screenX*endDepth*frustum*aspect,-1.48*endDepth*frustum,-endDepth).applyMatrix4(armSpace);
        dir.subVectors(shoulder,wrist);
        hand.arm.position.copy(wrist);
        hand.arm.scale.z=dir.length()/sleeveLength;
        hand.arm.quaternion.setFromUnitVectors(axis,dir.normalize());
      };
      const reloadPart=body.getObjectByName('reloadArt'),kickPart=body.getObjectByName('kickArt');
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
        const aimTarget=sight&&aiming&&!(bizon&&reloading&&!reduced)?1:0;
        state.aim+=(aimTarget-state.aim)*(reduced?1:blend);
        if(optic)optic.visible=aiming&&state.aim>.90;
        state.sprint+=((moving&&running&&!aiming?1:0)-state.sprint)*blend;
        state.kick*=Math.exp(-dt*(launcher?10:20));state.equip*=Math.exp(-dt*8);state.deploy*=Math.exp(-dt*7);
        const motionReload=state.reload*s,sprint=state.sprint*s,equip=state.equip*s,deploy=state.deploy*s;
        const camera=root.parent;
        const aspect=camera?.aspect||16/9;
        const frustum=camera?.isPerspectiveCamera?1/camera.projectionMatrix.elements[5]:
          Math.tan((aiming?zoom:75)*Math.PI/360);
        const scale=frustum/readyFrustum;
        const narrow=Math.min(1,aspect/(16/9));
        const aim=state.aim;
        const x=readyX*narrow+.032*sprint;
        const lower=(launcher?.067:.028)*motionReload+.052*sprint+.027*equip+.075*deploy;
        rig.scale.setScalar(scale);
        rig.position.set(x*scale-.25,(readyY-lower)*scale+.30,depth+.025*sprint);
        const kick=state.kick*s;
        const pitch=.09*motionReload+kick*(launcher?.081:bizon?.036:.052)-.08*sprint-.12*equip-.19*deploy;
        const roll=-.16*motionReload-.08*sprint-.08*equip-(bizon?.23*(1-aim)*s:0);
        if(launcher)rig.position.z+=.044*kick;
        if(sight){
          sight.inverse.copy(root.quaternion).invert();
          if(launcher){
            rig.rotation.set(-.037,yaw*narrow,-.055);
          }else{
            sight.direction.set(0,0,-4).sub(root.position).applyQuaternion(sight.inverse).sub(rig.position);
            const axisY=sight.axisY*scale;
            const forward=Math.sqrt(Math.max(0,sight.direction.lengthSq()-axisY*axisY));
            sight.reference.set(0,axisY,-forward).normalize();
            rig.quaternion.setFromUnitVectors(sight.reference,sight.direction.normalize());
          }
          if(aim>0)rig.quaternion.slerp(sight.inverse,aim);
          rig.rotateX(pitch);
           rig.rotateY(.10*sprint+(bizon?.135*(1-aim):0));
          rig.rotateZ(roll);
          if(aim>0){
            // The camera looks along both sights. Keep both in the model's moving frame.
            const eyeDepth=depth-.5+(optic?.46:launcher?.036:type==='rifle'?.015:.12);
            sight.direction.set(0,-(sight.height+lower)*scale,eyeDepth)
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
        }else{
          rig.rotation.set(-.34+pitch,yaw+.10*sprint,roll);
        }
        const travel=motionReload;
        if(reloadPart&&!bizon){
          reloadPart.position.set(0,-.10*travel,(launcher?.071:.035)*travel);
          reloadPart.rotation.x=launcher?0:-.14*travel;
        }
        if(kickPart)kickPart.position.z=.036*state.kick*s;
        press?.update(dt);
        left.pivot.position.copy(left.base);left.pivot.rotation.copy(left.rotation);
        right.pivot.position.copy(right.base);right.pivot.rotation.copy(right.rotation);
        if(launcher){
          const swapping=reloading&&!reduced;
          const carry=swapping&&p>=.16&&p<.87;
          const raise=T.MathUtils.smoothstep(p,.13,.43);
          const seat=T.MathUtils.smoothstep(p,.45,.87);
          const hold=T.MathUtils.smoothstep(p,.05,.22)*(1-T.MathUtils.smoothstep(p,.76,1));
          round.visible=carry||(!reloading&&loaded)||p>=.87;
          round.position.set(swapping?-.146*(1-seat):0,swapping?(-.31+.26*raise)*(1-seat):0,
            swapping?-.29-.425*seat:-.715);
          round.rotation.set(swapping?-.35*(1-seat):0,swapping?.32*(1-seat):0,0);
          roundGrip.copy(round.position).add(chargeHandOffset);
          left.pivot.position.lerp(roundGrip,hold*s);
          left.pivot.rotation.x+=.20*hold*s;
        }else if(bizon){
          const release=T.MathUtils.smoothstep(p,.15,.40);
          const seating=T.MathUtils.smoothstep(p,.53,.96);
          const drop=(release-seating)*s;
          reloadPart.visible=reduced||!reloading||p<.40||p>=.53;
          reloadPart.position.set(-.09*drop,-.96*drop,.067*drop);
          reloadPart.rotation.set(.28*drop,-.26*drop,-.19*drop);
          magazineHand.copy(left.base).applyQuaternion(reloadPart.quaternion).add(reloadPart.position);
          left.pivot.position.copy(magazineHand);
          left.pivot.quaternion.multiplyQuaternions(reloadPart.quaternion,left.pivot.quaternion);
        }else if(pistol){
          left.pivot.position.add(reloadPart.position);
          left.pivot.rotation.x+=.22*travel;
        }else if(reloadPart){
          left.pivot.position.y-=.092*travel;
          left.pivot.position.z+=(.066-left.base.z)*travel;
          left.pivot.rotation.x+=.34*travel;
        }else if(!deployable){
          left.pivot.position.y-=.032*travel;
          left.pivot.position.z+=.077*travel;
          left.pivot.rotation.x+=.29*travel;
        }
        left.pivot.rotation.z-=.09*deploy;right.pivot.rotation.x+=.10*deploy;
        root.updateMatrix();rig.updateMatrix();
        armSpace.multiplyMatrices(root.matrix,rig.matrix).invert();
        const endDepth=.82-.55*scale;
        if(pistol){
          const reach=T.MathUtils.smoothstep(p,.04,.32)*(1-T.MathUtils.smoothstep(p,.69,.97))*s;
          shoulder.set(-.16*endDepth*frustum*aspect,-2.05*endDepth*frustum,-endDepth).applyMatrix4(armSpace);
          left.pivot.position.lerp(shoulder,1-reach);
          left.pivot.visible=left.arm.visible=reach>0;
        }
        followArm(left,launcher?.20-.48*aim:pistol?-.26:bizon?-.13-.38*aim:.13-.43*aim,frustum,aspect,endDepth);
        followArm(right,launcher?.90-.41*aim:pistol?.70-.24*aim:bizon?.80-.27*aim:.73-.23*aim,frustum,aspect,endDepth);
      };
      root.updateViewVisual({dt:0,reloading:false,progress:0,aiming:false,reduced:false,zoom:75});
      if(launcher)root.alignRocketShot=point=>{
        // The shot is created before the next render updates matrixWorld.
        root.parent.updateWorldMatrix(true,false);
        root.parent.worldToLocal(launchTarget.copy(point));
        launchBlend=1;
        root.updateViewVisual({...launcherFrame,dt:0});
        rig.updateWorldMatrix(true,false);
        return root.getViewAnchor('muzzle',new T.Vector3());
      };
      root.kickViewVisual=()=>{state.kick=1;press?.press();if(round)round.visible=false;};
      root.equipViewVisual=()=>{state.equip=1;};
      root.deployViewVisual=()=>{state.deploy=1;};
    }
    root.traverse(c=>{if(c.isMesh){c.castShadow=false;c.receiveShadow=false;}});
    return root;
  };
  const create=ns.createWeaponVisual;
  ns.createWeaponVisual=(...args)=>ns.withVisualRandom(()=>create(...args));
})();
