// Two baked meshes per container (shell and hinged lid). Shared geometry, paint,
// stamps, billboards and miniature loot props live for the lifetime of the scene.
(()=>{
  'use strict';
  const ns=ForestHunter.assets;
  ns.createStashArt=(T,atlas)=>ns.withVisualRandom(()=>{
    const {rules,tiers}=ForestHunter.game.stashes;
    const PI=Math.PI,half=PI/2,iron=0x555851,steel=0xb9c2b9,gold=0xc28b47,
      black=0x262925,oak=0xd3a575,ivory=0xe7dcb8,orange=0xe86a1f,red=0xbc3e2d;
    const surface=(width,height,draw)=>{
      const c=document.createElement('canvas');c.width=width;c.height=height;
      draw(c.getContext('2d'));
      const map=new T.CanvasTexture(c);map.encoding=T.sRGBEncoding;return map;
    };
    const paint=new T.MeshStandardMaterial({map:atlas,bumpMap:atlas,bumpScale:.012,
      vertexColors:true,roughness:.79,metalness:.09,side:T.DoubleSide});
    ns.bindWetSurface(paint,.72);
    const kitTexture=new T.TextureLoader().load(ns.stashKit.webp);
    kitTexture.encoding=T.sRGBEncoding;kitTexture.anisotropy=4;
    const kitMaterial=new T.MeshStandardMaterial({map:kitTexture,bumpMap:kitTexture,bumpScale:.008,
      vertexColors:true,roughness:.71,metalness:.06,side:T.DoubleSide});
    ns.bindWetSurface(kitMaterial,.5);
    function kitPart(key){
      // Blender export. Each 14-byte vertex holds XYZ, normal, UV and baked shade.
      const [count,packed]=ns.stashKit.parts[key];
      const data=new DataView(Uint8Array.from(atob(packed),c=>c.charCodeAt(0)).buffer);
      const positions=[],normals=[],uv=[],colors=[],indices=[];
      for(let i=0;i<count*14;i+=14){
        const gain=data.getUint8(i+13)/95;
        for(let j=0;j<3;j++){
          positions.push(data.getInt16(i+2*j,true)*.0001);
          normals.push(data.getInt8(i+6+j)/127);
          colors.push(gain);
        }
        uv.push(data.getUint16(i+9,true)/65535,data.getUint16(i+11,true)/65535);
      }
      for(let i=count*14;i<data.byteLength;i+=2)indices.push(data.getUint16(i,true));
      const geometry=new T.BufferGeometry();
      for(const [name,values,n] of [['position',positions,3],['normal',normals,3],['color',colors,3],['uv',uv,2]])
        geometry.setAttribute(name,new T.Float32BufferAttribute(values,n));
      geometry.setIndex(indices);geometry.computeBoundingSphere();
      const mesh=new T.Mesh(geometry,kitMaterial);mesh.receiveShadow=true;mesh.name='field-kit-'+key;
      return mesh;
    }
    const bright=new T.MeshBasicMaterial({vertexColors:true});
    const badge=surface(128,192,c=>{
      // Stitched, folded canvas tab with brass eyelet and a socket for the seal.
      c.fillStyle='#442a1d';c.fillRect(0,0,128,192);
      c.fillStyle='#f37820';c.fillRect(4,4,120,184);
      c.fillStyle='#fda93f';c.fillRect(5,5,118,20);
      c.strokeStyle='#6c3618';c.lineWidth=4;c.setLineDash([6,4]);c.strokeRect(11,10,106,171);
      c.fillStyle='#272e24';c.beginPath();c.arc(64,85,44,0,PI*2);c.fill();
      c.fillStyle='#ffe09c';c.fillRect(59,78,10,39);
      for(let i=0;i<3;i++){
        c.beginPath();c.moveTo(64,49+i*15);c.lineTo(44-i*6,78+i*15);c.lineTo(84+i*6,78+i*15);c.fill();
      }
      c.fillStyle='#f8c679';c.beginPath();c.arc(64,21,12,0,2*PI);c.fill();
      c.fillStyle='#18221b';c.beginPath();c.arc(64,21,7,0,2*PI);c.fill();c.fillRect(21,135,86,42);
      for(let y=0;y<192;y+=4){c.fillStyle='#311a101c';c.fillRect(0,y,128,1);}
    });
    const labelMat=new T.MeshLambertMaterial({map:badge,emissive:0x351703,emissiveIntensity:.42});
    const glow=surface(96,96,c=>{
      const g=c.createRadialGradient(48,48,1,48,48,48);g.addColorStop(0,'#ffffff');
      g.addColorStop(.38,'#ffffff77');g.addColorStop(1,'#ffffff00');c.fillStyle=g;c.fillRect(0,0,96,96);
    });
    const light=new T.SpriteMaterial({map:glow,color:0xffae38,transparent:true,opacity:.48,
      blending:T.AdditiveBlending,depthWrite:false,toneMapped:false});
    const smoke=surface(128,128,c=>{
      c.fillStyle='#ffffff2a';
      for(let i=0;i<110;i++){
        const a=i*2.4,r=Math.sqrt(Math.random())*39;
        c.beginPath();c.arc(64+r*Math.cos(a),64+r*Math.sin(a),6+Math.random()*17,0,PI*2);c.fill();
      }
    });
    const plumes=Array.from({length:10},(_,i)=>new T.SpriteMaterial({map:smoke,color:i%2?0xf06829:0xda4321,
      transparent:true,depthWrite:false}));
    const box=new T.BoxGeometry(),tube=new T.CylinderGeometry(.5,.5,1,24),
      cobble=new T.DodecahedronGeometry(.55,0),round=new T.SphereGeometry(.5,16,10);
    const stampPlane=new T.PlaneGeometry(.115,.17);
    const seals=tiers.map(([, ,color])=>new T.MeshBasicMaterial({color,toneMapped:false}));
    const templates=new Map(),lootShapes=new Map();
    // Bevels share a small grid. Bake each part into one indexed buffer with
    // true world-space chamfer widths, normal gradients and locally oriented UVs.
    const soft=new T.BoxGeometry(1,1,1,5,5,5),padded=new T.BoxGeometry(1,1,1,18,14,12);
    const rivet=new T.CylinderGeometry(.5,.5,1,8);
    const eyelet=new T.TorusGeometry(.409,.091,6,18);
    const cargo={w:1.25,h:.84,d:.96,ringHeight:.149,ringDepth:.37};
    const tile=ns.fieldTiles;
    function bake(build,material=paint,shadeFloor=false){
      const pos=[],rgb=[],uv=[],norm=[],ix=[],point=new T.Vector3(),n=new T.Vector3();
      const rot=new T.Euler(),tint=new T.Color(),ref=new T.Vector3();
      function part(shape,color,x,y,z,w,h,d,rx=0,ry=0,rz=0,map='iron',radius=0){
        if(shape===box&&radius>0)shape=map==='cloth'&&radius>.04?padded:soft;
        const {position,normal,uv:tex}=shape.attributes,base=pos.length/3;
        tint.setHex(color).convertSRGBToLinear();rot.set(rx,ry,rz);
        const [tx,ty,size]=tile[map],wood=map==='plank',cloth=map==='cloth';
        const ru=Math.random(),rv=Math.random();
        const r=Math.min(w*.47,h*.47,d*.47,radius);
        const project=(a,len)=>Math.abs(a)<.39?Math.sign(a)*(len*.5-r)*(Math.abs(a)<.2?.82:1):Math.sign(a)*len*.5;
        const clampEdge=(a,len)=>Math.max(-len*.5+r,Math.min(len*.5-r,a));
        for(let i=0;i<position.count;i++){
          point.fromBufferAttribute(position,i);n.fromBufferAttribute(normal,i);
          const side=Math.abs(n.x)>.9,top=Math.abs(n.y)>.9;
          let u=tex.getX(i),v=tex.getY(i),su=Math.max(.12,side?d:w),sv=Math.max(.12,top?d:h),edge=0;
          if(shape===soft||shape===padded){
            if(shape===soft)point.set(project(point.x,w),project(point.y,h),project(point.z,d));
            else point.set(point.x*w,point.y*h,point.z*d);
            ref.set(clampEdge(point.x,w),clampEdge(point.y,h),clampEdge(point.z,d));
            n.subVectors(point,ref);
            if(n.lengthSq()<1e-10)n.fromBufferAttribute(normal,i);
            else n.normalize();
            point.copy(ref).addScaledVector(n,r);
            edge=1-Math.max(Math.abs(n.x),Math.abs(n.y),Math.abs(n.z));
            u=.5+(side?point.z/d:point.x/w);v=.5+(top?point.z/d:point.y/h);
            if(shape===padded){
              const s=point.x/w,t=point.y/h,ridge=point.z/d;
              const pull=Math.exp(-((Math.abs(s)-.31)**2)*210);
              const wave=Math.sin(t*21+s*7+Math.sin(ridge*13))+Math.cos(s*27-t*13);
              const folds=.005*wave-.013*pull+.011*(1-4*t*t);
              point.addScaledVector(n,folds);
              n.x+=.12*Math.cos(27*s-13*t);n.y+=.1*Math.sin(t*21+s*7);n.normalize();
              edge=.32*wave-.66*pull;
            }
          }else{
            point.set(point.x*w,point.y*h,point.z*d);
            n.set(n.x/w,n.y/h,n.z/d).normalize();
          }
          point.applyEuler(rot);n.applyEuler(rot);
          pos.push(point.x+x,point.y+y,point.z+z);norm.push(n.x,n.y,n.z);
          const occlusion=shadeFloor?.44+.56*Math.min(1,Math.max(0,(point.y+y)*3.3)):1;
          const gain=occlusion*(map==='iron'?1.31:wood?1.26:map==='bark'?1.45:1)*
            (1+edge*(cloth?.28:1.04))*(n.y<-.5?.73:1);
          rgb.push(tint.r*gain,tint.g*gain,tint.b*gain);
          if(wood&&su>=sv){[u,v]=[v,u];[su,sv]=[sv,su];}
          const spanU=Math.min(.99,su*(wood?.73:1.26)),spanV=Math.min(.99,sv*(wood?.73:1.26));
          const a=map==='cut'?u:ru*(1-spanU)+u*spanU,b=map==='cut'?v:rv*(1-spanV)+v*spanV;
          uv.push((tx+8+(size-16)*a)/2048,1-(ty+8+(size-16)*b)/2048);
        }
        if(shape.index)for(const i of shape.index.array)ix.push(base+i);
        else for(let i=0;i<position.count;i++)ix.push(base+i);
      }
      const block=(color,x,y,z,w,h,d,rx=0,ry=0,rz=0,map='iron',bevel=Math.min(w,h,d)>.023?.011:0)=>
        part(box,color,x,y,z,w,h,d,rx,ry,rz,map,bevel);
      const cyl=(color,x,y,z,diameter,height,rx=0,rz=0,map='iron')=>
        part(diameter<.056?rivet:tube,color,x,y,z,diameter,height,diameter,rx,0,rz,map);
      // Curved handles, cables and leather piping share the shell's draw call.
      function pipe(tint,path,diameter,map='iron',steps=12){
        const curve=new T.CatmullRomCurve3(path.map(q=>new T.Vector3(...q)));
        part(new T.TubeGeometry(curve,steps,diameter/2,6,false),tint,0,0,0,1,1,1,0,0,0,map);
      }
      build(block,cyl,part,pipe);
      const geo=new T.BufferGeometry();
      for(const [key,data,len] of [['position',pos,3],['normal',norm,3],['color',rgb,3],['uv',uv,2]])
        geo.setAttribute(key,new T.Float32BufferAttribute(data,len));
      geo.setIndex(ix);geo.computeBoundingSphere();
      const mesh=new T.Mesh(geo,material);mesh.receiveShadow=material===paint;return mesh;
    }
    const ring=new T.TorusGeometry(.48,.02,6,32);
    const marks={
      crate:['FH  •  221','12  /  08    ▲▲    14 kg','#372619'],axe:['№  07','FH   /   14  •  28','#352315'],
      army:['7.62 × 39','840    •    LOT  329-14','#f7da89'],case:['S  ━  14','FH    /    04021','#c4c9ba'],
      drop:['A–407','AIR   •   82 kg','#fff1bb'],tools:['№ 09','FH   /   SERVICE','#f6d5aa'],
      safe:['K–38','1624  /  076','#dcbd89'],tackle:['№ 12','06  /  24','#144845']
    };
    const labelPlane=new T.PlaneGeometry(1,1);
    function stencil(kind){
      const [code,serial,ink]=marks[kind];
      const map=surface(512,256,c=>{
        c.fillStyle=c.strokeStyle=ink;c.lineWidth=7;c.textAlign='center';
        c.font='900 120px "Arial Black", Arial, sans-serif';c.fillText(code,256,134,470);
        c.fillRect(22,153,468,6);
        c.font='bold 54px Consolas, monospace';c.fillText(serial,256,221,458);
        c.globalCompositeOperation='destination-out';
        for(let i=56;i<512;i+=98)c.fillRect(i,20,5,120);
        for(let i=0;i<1150;i++)c.fillRect(Math.random()*512,Math.random()*256,Math.random()*7+1,Math.random()*4+1);
      });
      return new T.MeshLambertMaterial({map,alphaTest:.32,polygonOffset:true,polygonOffsetFactor:-1});
    }
    function crest(){
      const map=surface(512,512,c=>{
        c.translate(256,256);c.strokeStyle='#ffdd8e';c.lineWidth=9;c.lineJoin=c.lineCap='round';
        function line(...points){
          c.beginPath();for(const [x,y] of points)c.lineTo(x,y);c.stroke();
        }
        for(const radius of [241,222]){
          c.beginPath();c.arc(0,0,radius,0,PI*2);c.stroke();
        }
        for(let i=0;i<32;i++){
          c.fillStyle='#ffdb87';c.fillRect(-4,192,8,i%4?10:21);c.rotate(PI/16);
        }
        c.lineWidth=12;
        for(let j=0;j<2;j++){
          c.scale(-1,1);
          line([17,0],[64,-33],[113,-55],[147,-101],[148,-118]);
          line([83,-41],[81,-92],[109,-136]);
          line([125,-70],[124,-114]);
          line([59,-32],[33,-92],[39,-136]);
          line([43,-2],[73,-12],[112,-14],[76,19],[38,27]);
        }
        c.fillStyle='#ebba62';c.beginPath();
        for(const [x,y] of [[-45,4],[0,-21],[45,4],[37,44],[14,136],[0,152],[-14,136],[-37,44]])c.lineTo(x,y);
        c.fill();c.strokeStyle='#5e3820';c.lineWidth=10;
        line([-33,33],[-16,48]);line([33,33],[16,48]);line([-8,126],[8,126]);
      });
      return new T.MeshLambertMaterial({map,alphaTest:.42,emissive:0x391600});
    }
    const barrelWall=new T.CylinderGeometry(.495,.51,1,32,1,true);
    const stumpWall=new T.CylinderGeometry(.485,.565,1,23,3,true);
    // Paint in unwrapped coordinates so the stripe, corrosion and oxide streaks
    // follow the curvature of the drum instead of protruding through it.
    function drumSkin(){
      const map=surface(1024,384,c=>{
        c.fillStyle='#9a3e26';c.fillRect(0,0,1024,384);
        c.fillStyle='#ba8a44';c.fillRect(0,126,1024,47);
        c.fillStyle='#392d25';
        for(let i=-1;i<17;i++){
          c.beginPath();c.moveTo(i*64,173);c.lineTo(i*64+28,126);c.lineTo(i*64+57,126);c.lineTo(i*64+29,173);c.fill();
        }
        c.fillStyle='#e2c99e';c.font='900 48px Arial';c.fillText('FH  /  200 L',380,241);
        for(let i=0;i<780;i++){
          const x=Math.random()*1024,y=Math.random()*384,r=Math.random()**3*25+1;
          c.fillStyle='#331e1455';c.fillRect(x,y,Math.random()*4,r*3.1);
          for(let j=0;j<15;j++){
            c.fillStyle=['#341c1188','#c16c2b85','#4d2b1d99','#462a22a1','#b898733f'][j%5];
            c.beginPath();c.arc(x+r*(Math.random()-.5),y+r*(Math.random()-.5),r*.42*Math.random(),0,PI*2);c.fill();
          }
        }
        for(const y of [0,98,258,365]){
          const g=c.createLinearGradient(0,y-6,0,y+23);
          g.addColorStop(0,'#1c130b00');g.addColorStop(.4,'#29170cc9');g.addColorStop(1,'#29170c00');
          c.fillStyle=g;c.fillRect(0,y-6,1024,30);
        }
        const pixels=c.getImageData(0,0,1024,384),data=pixels.data;
        for(let i=0;i<data.length;i+=4){
          const shade=(Math.random()-.5)*36+8*Math.sin(i*.037);
          data[i]+=shade;data[i+1]+=shade;data[i+2]+=shade;
        }
        c.putImageData(pixels,0,0);
      });
      const mat=new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.017,roughness:.72,metalness:.18,side:T.DoubleSide});
      ns.bindWetSurface(mat,.8);
      const wall=new T.Mesh(barrelWall,mat);wall.receiveShadow=true;return wall;
    }
    const pebble=new T.IcosahedronGeometry(.54,1);
    const vertices=pebble.attributes.position;
    for(let i=0;i<vertices.count;i++){
      const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
      const scale=1+.09*Math.sin(x*11+y*5)*Math.cos(14*z-8*y)+.07*Math.sin(15*x+7*z);
      vertices.setXYZ(i,x*scale,Math.min(.41,y*scale),z*scale);
    }
    pebble.computeVertexNormals();
    function moss(p,x,y,z,r){
      for(let j=0;j<20;j++){
        const a=j*2.4,f=Math.sqrt(j/20),size=r*(.48-.24*f);
        p(cobble,[0x97ad57,0x628245,0xb0a34e,0x86994d][j%4],x+Math.sin(a)*f*r,y-.01*f,z+.64*Math.cos(a)*f*r,
          size,.015+size*.43,size*.88,.22*a,a,.12,'stone');
      }
    }
    function template(kind){
      if(templates.has(kind))return templates.get(kind);
      const root=new T.Group(),lid=new T.Group();
      const wooden=['crate','axe','legend'].includes(kind),bag=kind==='pack'||kind==='snare',
        barrel=kind==='drum'||kind==='stump',stone=kind==='stones',safe=kind==='safe',golden=kind==='legend';
      const [w,h,d,col]=({
        crate:[1.05,.55,.72,0xf5ddb7],pack:[.56,.65,.38,0x899362],tools:[.89,.38,.48,0xb64526],
        medic:[.67,.43,.47,0xdedbc8],army:[1.14,.47,.59,0x717e49],drum:[.72,.87,.72,0xba542c],
        stump:[.76,.53,.76,0xb6aaa0],stones:[.88,.34,.64,0xada99a],snare:[.87,.39,.45,0xa97549],
        case:[1.06,.29,.55,0x48515a],drop:[cargo.w,cargo.h,cargo.d,0x697554],tackle:[.74,.39,.46,0x338780],
        axe:[.94,.47,.61,0xe2b27e],safe:[.74,.55,.66,0x454947],legend:[1.08,.57,.67,0xb05a39]
      })[kind];
      root.name='stash-'+kind;
      const hard=kind==='case',tools=kind==='tools',medic=kind==='medic',air=kind==='drop';
      const trim=golden?gold:safe?0x656457:hard?black:tools||medic?steel:iron;
      const top=tools?.142:kind==='tackle'?.14:.093;
      const straps=air?orange:medic?0x65402a:trim;
      const pair=[-1,1];
      if(kind==='drum'){
        const wall=drumSkin();wall.scale.set(w,h*1.04,w);wall.position.y=h*.48;root.add(wall);
      }
      const body=bag?kitPart(kind):bake((b,c,p,pipe)=>{
        // Deep, shaded interior with felt liner and divided tray.
        if(barrel){
          const stump=kind==='stump';
          if(stump)p(stumpWall,col,0,h*.48,0,w,h*1.04,w,0,0,0,'bark');
          c(0x261d15,0,h*.47,0,w*.98,.032);
          p(ring,stump?oak:steel,0,h,0,w,.8*w,w,half);
          if(stump){
            for(let j=0;j<15;j++){
              const a=j*PI*2/15,offset=.363+.019*Math.cos(3*a);
              b([0xa19a87,0x8c867c,0xafa086][j%3],offset*Math.sin(a),h*.39,offset*Math.cos(a),
                .16,h*(.96+.12*Math.sin(j)),.092,-.14,a,.08*Math.sin(j),'bark',.022);
              if(j%2===0)p(cobble,col,.415*Math.sin(a),.04,.415*Math.cos(a),.274,.515,.43,-.5,a,.13,'bark');
            }
            // Bracket fungi growing from one side of the bark.
            for(let i=0;i<5;i++){
              const a=-.8-i*.11,x=.433*Math.sin(a),z=.433*Math.cos(a),y=h*.72-i*.05;
              p(round,0xd7b682,x,y,z,.095,.028,.157,.14,a,-.1,'cut');
              p(round,0x965129,x,y+.011,z,.092,.032,.144,.14,a,-.1,'cut');
            }
          }else{
            for(const y of [.04,.27,.62,h-.024]){
              c(0x6a462f,0,y,0,w+.022,.028);
              c(0x898273,0,y+.014,0,w+.02,.011);
            }
            for(const y of [.27,.62])p(ring,iron,0,y,0,w+.047,w+.047,.944,half);
            b(iron,-.29,h-.03,.232,.06,.12,.034,0,-.88);
            c(steel,-.29,h+.01,.246,.018,.104,0,half);
          }
          for(const j of pair){
            b(iron,j*.068,h-.045,-d*.48,.064,.13,.057);
            c(steel,j*.068,h,-d*.49,.04,.074,0,half);
          }
          c(0xd0a047,.068,h*.51,0,.115,.076);
          b(0x87744f,-.076,h*.51,-.08,.12,.094,.145,0,-.4,0,'cloth');
          return;
        }
        if(stone||safe){
          for(let j=0;j<16;j++){
            const a=j*PI/8;
            p(pebble,stone?[0xabaa9e,0x878570,0xb2b0a7][j%3]:0x73502d,
              Math.sin(a)*w*.55,.018,Math.cos(a)*d*.55,.33,stone?.61+.16*Math.sin(a*7):.25,.34,.15*j,a,0,'stone');
          }
          if(stone){
            for(const j of pair){
              b(0x51402c,0,h*.44,j*d*.39,w*.72,h*.76,.043,0,0,0,'plank');
              b(0x423626,j*w*.35,h*.44,0,.035,h*.8,d*.77,0,0,0,'plank');
              p(pebble,0xb3ada0,j*.321,.178,.239,.39,.39,.45,.5,j,-.23,'stone');
              moss(p,j*.31,.31,.27,.112);
            }
            b(0x322c25,0,.098,0,w*.69,.103,d*.73);
            b(0xb19360,0,.19,0,.34,.11,.21,0,.38,0,'cloth',.031);
            return;
          }
        }
        b(black,0,h*.24,0,w-.048,h*.48,d-.05,0,0,0,'cloth');
        b(iron,0,.026,0,w+.025,.066,d+.025);
        b(0x4a4031,0,h*.43,0,.024,h*.41,d-.06);
        if(medic){
          for(let i=-1;i<2;i++){
            c(ivory,.14,.297,i*.103,.098,.173,0,half,'cloth');
            c(red,.14,.297,i*.103,.099,.037,0,half,'cloth');
            c(0x584b37,.053,.297,i*.103,.027,.009,0,half);
            const x=-.138+i*.074;
            c(0x763a1b,x,.273,-.091,.061,.124);
            c(0xede8ca,x,.269,-.091,.062,.059);
            c(red,x,.348,-.091,.041,.034);
          }
          b(ivory,-.136,.273,.089,.196,.096,.131,0,.08,0,'cloth',.024);
          b(red,-.136,.325,.089,.086,.005,.028);b(red,-.136,.326,.089,.028,.005,.086);
        }else if(tools||kind==='tackle'){
          for(let i=0;i<4;i++){
            const z=-.128+i*.085,x=i%2?.15:-.15;
            if(tools){
              c(steel,-.179,.247,z,.022,.296,0,half);
              c(i%2?red:0x36453e,-.092,.247,z,.048,.125,0,half);
              c(steel,.181,.24,z,.028,.223,0,half);
              p(eyelet,steel,.067,.24,z,.066,.066,.085,half);
              p(eyelet,steel,.299,.24,z,.082,.082,.085,half);
            }else{
              c(iron,x,.23,z,.114,.066);
              c(ivory,x,.257,z,.104,.019);
              c(iron,x,.266,z,.034,.024);
              p(round,i%2?red:gold,-x,.238,z,.173,.041,.052);
              p(eyelet,steel,-x+.11,.239,z,.056,.051,.056,half);
            }
          }
        }else{
          b(0x594129,-w*.217,h*.523,-d*.216,w*.34,.068,d*.284);
          for(let i=0;i<6;i++)for(const j of pair){
            const x=-w*.354+i*w*.052,z=-d*.22+j*.026;
            c(0xb1884f,x,h*.57,z,.036,.094);
            c(0xe5bd73,x,h*.57+.048,z,.037,.009);
            c(iron,x,h*.57+.054,z,.014,.006);
          }
          b(0x83745c,w*.22,h*.56,d*.04,w*.297,.124,d*.52,.06,.12,0,'cloth',.047);
          b(0x4c3b28,w*.22,h*.56,d*.04,.036,.14,d*.525,.06,.12,0,'cloth');
          for(const sign of pair){
            c(0x39402a,-w*.19,.56*h,d*.15+sign*.038,.069,w*.254,0,half);
            c(steel,-w*.25,.56*h,d*.15+sign*.038,.071,.025,0,half);
          }
          if(golden)for(let i=0;i<9;i++){
            const a=i*2.39;
            c(i%2?0xdd9d4c:0xedc369,.179+.067*Math.sin(a),.404+i*.006,.09+.054*Math.cos(a),.066,.012,.09);
          }
        }
        for(const j of pair){
          if(wooden){
            for(let i=0;i<4;i++){
              b(i%2?col:golden?0xa35d37:0xdfbe90,0,h*(i+.5)/4,j*(d*.5-.013),w,h/4-.005,.048,0,0,0,'plank',.007);
              b(i%2?col:oak,j*(w*.5-.012),h*(i+.5)/4,0,.044,h/4-.005,d,0,0,0,'plank',.008);
            }
            if(!golden)b(0xdac6a0,0,h*.48,j*(d*.5+.026),w*.82,.089,.036,0,0,j*.46,'plank');
            else for(const y of [.049,h-.059])b(gold,0,y,j*(d*.5+.023),w,.014,.026);
            if(!golden){
              pipe(0xbe9a64,[[j*w*.53,h*.7,-.14],[j*w*.59,h*.6,-.13],[j*w*.61,h*.46,0],
                [j*w*.59,h*.6,.13],[j*w*.53,h*.7,.14]],.034,'cloth');
              for(const k of pair)c(black,j*w*.535,h*.69,k*.14,.063,.034,0,half);
            }
          }else{
            b(col,0,h*.5,j*(d*.5-.017),w,h-.038,.044,0,0,0,'iron',.016);
            b(col,j*(w*.5-.018),h*.5,0,.049,h-.036,d,0,0,0,'iron',.017);
            if(tools||kind==='tackle'){
              for(const y of [h*.44,h*.75]){
                b(black,0,y,j*(d*.5+.017),w,.033,.026);
                b(tools?red:ivory,0,y+.016,j*(d*.5+.026),w,.023,.021);
              }
            }else if(!safe&&!medic)for(let i=-2;i<=2;i++)
              b(col,i*w*.15,h*.48,j*(d*.5+.003),.027,h*.74,.024);
          }
          // Edge guards, forged handles, catches, back plates and hinge pins.
          b(trim,j*(w*.5-.033),h*.5,0,.082,h,d+.041);
          b(trim,0,h-.028,j*d*.51,w,.046,.04);
          if(!wooden)b(black,j*(w*.5+.049),h*.61,0,.052,.043,d*.389);
          for(const k of pair){
            const x=j*w*.32,front=k*(d*.5+.047);
            if(!wooden)b(steel,j*(w*.5+.03),h*.614,k*d*.21,.086,.053,.041);
            if(!tools&&!hard&&!safe)
              b(straps,x,h*.49,k*(d*.5+.041),air?.082:.052,h,.024,0,0,0,air?'cloth':'iron');
            if(air){
              for(const u of pair)b(0x7a3418,x+u*.032,h*.47,k*(d*.5+.054),.004,h*.9,.005);
              b(iron,x,h*.38,k*(d*.5+.063),.121,.123,.032);
              b(black,x,h*.38,k*(d*.5+.086),.09,.088,.024);
              c(steel,x,h*.365,k*(d*.5+.108),.026,.111,0,half);
            }
            if(hard||air||tools){
              const edge=j*(w*.5-.045),tint=hard?black:iron;
              for(const y of [.055,h-.055]){
                b(tint,edge,y,k*d*.45,.156,.121,.137,0,0,0,'iron',.026);
                c(steel,edge,y,k*(d*.45+.069),.022,.013,half);
              }
            }
            b(black,x,h-.074,front+k*.015,.095,.135,.021);
            b(golden?gold:hard||air?0x686b63:steel,x,h-.068,front+k*.033,.078,.115,.019);
            b(iron,x,h-.056,front+k*.045,.051,.071,.008);
            c(golden?gold:hard?orange:steel,x,h-.047,front+k*.059,.021,.089,0,half);
            c(black,x,h-.103,front+k*.046,.019,.016,half);
            c(steel,x,h,front,.028,.14,0,half);
            for(const y of [.065,h*.52,h-.067]){
              c(black,j*w*.464,y,k*(d*.5+.022),.038,.017,half);
              c(golden?gold:steel,j*w*.464,y,k*(d*.5+.034),.024,.016,half);
            }
          }
        }
        if(golden){
          for(const j of pair){
            for(let i=0;i<5;i++){
              b(0xd3a357,j*(.112+i*.041),h*.6+.059*Math.sin(i*.77),d*.5+.038,.039,.037,.011,0,0,PI/4);
            }
            for(const y of [.11,.43]){
              b(gold,j*w*.414,y,d*.5+.044,.082,.082,.022,0,0,PI/4);
              c(ivory,j*w*.414,y,d*.5+.058,.027,.014,half);
            }
          }
          b(gold,0,h*.65,d*.5+.034,.162,.204,.039,0,0,.785);
          p(eyelet,0xe4c991,0,h*.61,d*.5+.071,.091,.156,.127);
          b(gold,0,h*.487,d*.5+.085,.111,.111,.052);
          c(black,0,h*.49,d*.5+.116,.025,.016,half);
          b(black,0,h*.463,d*.5+.119,.014,.027,.009);
        }
        if(safe){
          b(iron,0,h*.49,d*.5+.024,w*.6,h*.77,.037);
          c(steel,0,.26,.38,.22,.07,half);c(black,0,.26,.423,.177,.04,half);
          for(let i=0;i<20;i++)c(gold,.071*Math.sin(i*PI/10),.26+.071*Math.cos(i*PI/10),.447,i%5?.008:.015,.008,half);
          c(gold,0,.26,.45,.071,.02,half);
          for(const j of pair){
            c(steel,j*.247,.26,.382,.063,.35);
            for(const y of [.119,.249,.398])c(iron,j*.247,y,.382,.074,.025);
          }
          c(gold,.122,.29,.43,.048,.095,half);
          c(black,.131,.253,.479,.034,.18,0,.31);c(steel,.151,.169,.48,.042,.032);
        }
        if(medic){
          b(red,0,h*.5,d*.5+.027,.212,.079,.019);b(red,0,h*.5,d*.5+.029,.079,.24,.022);
        }
        if(kind==='axe'){
          b(0xd19853,-.075,.23,d*.5+.122,.81,.051,.056,0,0,.41,'plank');
          b(iron,.242,.34,d*.5+.127,.117,.23,.086,0,0,.41);
          for(let i=0;i<5;i++){
            b(i<4?iron:steel,.26+.014*i,.312-.026*i,d*.5+.127,.127+i*.022,.045,.086-i*.016,0,0,.41);
          }
          for(let i=0;i<10;i++)c(0x6e3b22,-.4+.014*i,.09+.006*i,d*.5+.122,.079,.011,0,half+.407,'cloth');
        }
      },paint,true);
      const cover=bag?kitPart(kind+'-lid'):bake((b,c,p,pipe)=>{
        if(barrel){
          if(kind==='stump'){
            c(0xb7ae97,0,.027,d/2,w+.044,.067,0,0,'bark');
            c(0xe4c297,0,.062,d/2,w-.023,.014,0,0,'cut');
            for(let i=0;i<8;i++){
              const a=i*2.39;
              pipe(0x493122,[.185,.238,.273,.339].map((r,j)=>
                [r*Math.sin(a+.052*Math.sin(j*3+i)),.069,d/2+r*Math.cos(a+.052*Math.sin(j*3+i))]),i%3?.004:.008,'bark',5);
            }
            moss(p,-.218,.069,d*.34,.132);moss(p,.166,.069,d*.82,.091);
            pipe(0x4c3b28,[[-.073,.07,d*.29],[-.046,.101,d*.29],[.041,.103,d*.29],[.074,.07,d*.29]],.018);
          }else{
            c(iron,0,.021,d/2,w+.014,.049);
            c(0x935232,0,.048,d/2,w-.048,.014);
            c(black,.2,.06,d*.39,.115,.031);
            c(steel,.2,.08,d*.39,.091,.032);
            b(iron,.2,.097,d*.39,.073,.02,.018,0,.44);
            p(ring,steel,0,.049,d/2,.618,.618,.618,half);
            c(black,-.177,.069,d*.67,.073,.042);c(gold,-.177,.092,d*.67,.063,.014);
            for(let i=0;i<24;i++){
              const a=i*PI/12;
              c(iron,.318*Math.sin(a),.057,d/2+.318*Math.cos(a),.022,.013);
            }
            pipe(0x463c2d,[[.19,.069,d*.39],[.16,.065,d*.27],[.11,.073,d*.19],[.068,.068,d*.17]],.012);
          }
          return;
        }
        if(stone){
          p(pebble,0xb7b5a2,-.032,.023,d*.5,.92,.289,.656,0,.19,.04,'stone');
          p(pebble,0x9a9b8a,.31,-.044,d*.36,.39,.268,.46,.12,-.374,.22,'stone');
          for(let i=0;i<3;i++)
            p(pebble,i%2?0xa9a588:0xd9d3be,.181,.14+i*.061,d*.46,.247-.052*i,.109,.21-i*.042,0,i,.065,'stone');
          moss(p,-.216,.123,d*.51,.135);moss(p,.1,.127,d*.735,.097);
          return;
        }
        if(golden){
          // Bent slats and three alternating brass bands follow the arch.
          for(let i=-4;i<=4;i++){
            const a=i*.173;
            const y=.244+.56*(Math.cos(a)-1),z=d/2+.504*Math.sin(a);
            b(i%2?col:0x9e5431,0,y,z,w,.049,.09,a,0,0,'plank',.005);
            for(const x of [-.49,-.32,.32,.49]){
              b(gold,x*w,y+.035,z,.057,.024,.094,a);
              if(i%2===0)c(0xf1d598,x*w,y+.051,z,.018,.014,a);
            }
          }
          for(const j of pair)for(let i=-3;i<=3;i++)
            b(gold,j*w*.48,.111-.005*i*i,d*.5+.092*i,.058,.24-.013*i*i,.098);
          for(const j of pair)b(gold,0,.048,d*.5+j*.35,w,.106,.036);
          for(const j of pair){
            for(let i=0;i<3;i++){
              const z=d/2+(i-1)*.077;
              b(0xd0a557,j*.218,.277-.005*Math.abs(i-1),z,.154-.056*Math.abs(i-1),.012,.019,(i-1)*.132);
              b(0xe4c984,j*.287,.276-.005*Math.abs(i-1),z,.031,.012,.031,0,.785);
            }
          }
          c(0xb8833d,0,.276,d/2,.305,.043);
          c(0x452a17,0,.299,d/2,.276,.014);
          p(ring,ivory,0,.307,d/2,.285,.285,.176,half);
          return;
        }else{
          b(trim,0,.016,d/2,w+.054,.032,d+.055);
          if(tools){
            b(col,0,.064,d/2,w+.024,.092,d+.016,0,0,0,'iron',.027);
            for(const j of pair)b(0xad351e,0,.117,d*(.5+j*.364),w+.021,.047,.151,j*.54,0,0,'iron',.018);
            b(red,0,top,d/2,w+.025,.046,d*.51,0,0,0,'iron',.013);
            for(const j of pair)b(steel,j*w*.355,.133,d*.5,.062,.141,d*.46,0,0,0,'iron',.019);
            pipe(iron,[[-.321,.187,d*.5],[-.29,.29,d*.5],[-.165,.305,d*.5],[.165,.305,d*.5],[.29,.29,d*.5],[.321,.187,d*.5]],.032);
            c(black,0,.305,d/2,.058,.332,0,half);
            for(let i=-6;i<=6;i++)c(iron,i*.024,.305,d/2,.061,.006,0,half);
            return;
          }
          b(kind==='tackle'?ivory:col,0,top*.62,d/2,w+.026,top-.016,d+.025,0,0,0,wooden?'plank':'iron',.026);
          if(wooden)for(let i=0;i<5;i++)
            b(i%2?col:0xefd2a1,0,top+.018,(i+.5)*d/5,w,.028,d/5-.004,0,0,0,'plank',.006);
          if(wooden)for(const j of pair){
            b(0xbda381,j*w*.396,top+.055,d/2,w*.136,.053,d+.013,0,0,0,'plank',.007);
            for(let i=0;i<5;i++)c(iron,j*w*.389,top+.083,d*(i+.48)/5,.018,.009);
            b(0x72583b,j*w*.314,top+.038,d/2,.009,.012,d+.018);
          }
          if(hard||air||safe){
            for(const j of pair)for(const k of pair){
              const x=j*(w*.5-.064),z=d*.5+k*(d*.5-.065);
              b(trim,x,.082,z,.189,.116,.191,0,0,0,'iron',.023);
              b(iron,x,.136,z,.094,.018,.099);
              c(steel,x,.149,z,.032,.011);
            }
            if(hard)for(const j of pair){
              for(let i=0;i<4;i++)b(0x303736,j*(.328+i*.039),.099,d*.5,.029,.084,d-.145);
              b(orange,j*.34,.093,d*.978,.107,.041,.067,0,0,0,'iron',.007);
            }
          }
          if(kind==='case'||kind==='army'||kind==='drop')for(const j of pair)for(let i=0;i<3;i++)
            b(col,j*w*(.201+.045*i),top+.009,d/2,.037,.023,d*.759,0,0,0,'iron',.009);
          if(kind==='tackle'){
            for(let j=-1;j<=1;j++){
              b(0x254244,j*.115,top+.014,d*.23,.111,.032,.143);
              c(0xdec99a,j*.115,top+.042,d*.23,.008,.141,half);
              p(round,j===0?orange:ivory,j*.115,top+.047,d*.23,.033,.036,.089);
              p(round,j===0?ivory:red,j*.115,top+.05,d*.23-.021,.034,.034,.046);
            }
          }
        }
        const u=top+.028;
        for(const j of pair){
          const x=j*w*.32;
          if(hard||safe)continue;
          b(straps,x,u*.5,d/2,air?.082:.064,u+.028,d+.069,0,0,0,air?'cloth':'iron');
          for(const t of [.09,.29,.71,.91]){
            c(black,x,u+.014,d*t,.025,.008);
            c(steel,x,u+.019,d*t,.017,.007);
          }
          if(kind==='drop')for(const k of pair){
            const z=d/2+k*cargo.ringDepth;
            b(iron,x,u+.022,z,.098,.035,.086);
            p(eyelet,steel,x,cargo.ringHeight,z,.082,.084,.084);
          }
        }
        if(kind==='medic'){
          c(0xf0e3c6,0,u-.006,d/2,.341,.026);
          p(ring,red,0,u+.009,d/2,.321,.321,.137,half);
          b(red,0,u+.009,d/2,.26,.013,.081);b(red,0,u+.011,d/2,.081,.017,.26);
          pipe(0x71452c,[[-.143,.085,.044],[-.11,.152,.04],[.108,.152,.04],[.143,.085,.044]],.029);
        }else if(air){
          for(const j of pair){
            b(0x624329,0,.124,d*(.5+j*.295),w+.04,.034,.086,0,0,0,'cloth');
            b(orange,0,.143,d*(.5+j*.295),w+.046,.016,.075,0,0,0,'cloth');
            for(const k of pair){
              b(black,k*w*.32,.161,d*(.5+j*.295),.107,.018,.114);
              b(steel,k*w*.32,.173,d*(.5+j*.295),.071,.018,.073);
            }
          }
        }else if(safe){
          for(const j of pair)for(let i=0;i<4;i++)b(black,j*.231,.099,d*.296+i*.084,.091,.012,.023);
        }else if(!wooden&&!hard&&kind!=='army'){
          for(const j of pair){
            b(steel,j*.128,u+.004,d/2,.085,.023,.091);
            c(steel,j*.128,u+.044,d/2,.03,.088);
            c(iron,j*.128,u+.092,d/2,.048,.045,0,half);
          }
          c(black,0,u+.092,d/2,.049,.228,0,half);
          for(let i=-5;i<=5;i++)c(iron,i*.017,u+.092,d/2,.051,.003,0,half);
        }
      });
      root.add(body,lid);lid.name='lid';lid.position.set(0,h,-d/2);lid.add(cover);
      if(bag){
        body.add(bake((b,c)=>{
          b(0x382919,0,h*.76,0,w*.676,.065,d*.6,0,0,0,'cloth',.028);
          for(const j of pair){
            c(j<0?ivory:0x717651,0,h*.85,j*.049,.084,w*.528,0,half,'cloth');
            c(0x4d3021,-.039,h*.85,j*.049,.087,.033,0,half,'cloth');
          }
        }));
      }
      if(marks[kind]){
        const plate=new T.Mesh(labelPlane,stencil(kind));
        const width=air?.474:wooden?.389:kind==='army'?.403:kind==='tackle'?.214:tools?.248:.346;
        plate.scale.set(width,width*.51,1);plate.name='stencil';
        plate.position.set(0,tools?.17:wooden?top+.037:top+.015,
          d*(kind==='tackle'?.82:wooden?.47:.5));
        plate.rotation.x=-half;plate.rotation.z=wooden?.035:0;lid.add(plate);
      }else if(golden){
        const coin=new T.Mesh(labelPlane,crest());
        coin.position.set(0,.309,d*.5);coin.scale.set(.268,.268,1);
        coin.rotation.x=-half;lid.add(coin);
      }
      if(hard){
        body.add(bake((b,c,p,pipe)=>{
          pipe(0x282e2d,[[-.163,h*.54,d*.5],[-.146,h*.54,d*.5+.116],[-.093,h*.54,d*.5+.14],
            [.093,h*.54,d*.5+.14],[.146,h*.54,d*.5+.116],[.163,h*.54,d*.5]],.031);
          c(0x222522,0,h*.54,d*.5+.143,.05,.21,0,half);
          for(const j of pair)b(steel,j*.16,h*.54,d*.5+.038,.077,.071,.071);
        }));
      }
      // A single fabric tag on the front and a short tab folded over the lip.
      const offset=golden||kind==='axe'?-.183:safe?-.169:medic?-.145:
        hard?-.225:kind==='snare'?-.208:kind==='drum'?.077:0;
      const z=bag?d/2+.116:stone?d/2+.088:barrel?d/2+(kind==='stump'?.06:.01):
        safe?d/2+.055:medic?d/2+.037:wooden?d/2+.052:d/2+.047;
      for(const side of pair){
        const x=side*offset,y=medic?h*.355:bag?h*.34:stone?h*.58:kind==='drum'?h*.765:h*.58;
        const face=new T.Mesh(stampPlane,labelMat);
        face.position.set(x,y,side*(bag&&side<0?d/2+.015:z));
        face.rotation.y=side<0?PI:0;face.scale.setScalar(medic?.55:.78);root.add(face);
        const seal=new T.Mesh(box,seals[0]);seal.name='seal';
        seal.position.set(x,y-(medic?.029:.042),face.position.z+side*.003);seal.scale.set(medic?.036:.052,.018,.006);root.add(seal);
      }
      if(!golden&&!medic&&!tools&&!air){
        const stripe=new T.Mesh(stampPlane,labelMat);
        stripe.position.set(kind==='tackle'?.162:hard?-.255:stone?-.032:0,
          stone?.155:barrel?.074:bag?.13:top+.037,d*(barrel?.55:bag?.786:.835));
        stripe.scale.set(.75,.68,1);
        stripe.rotation.x=-half;lid.add(stripe);
      }
      root.userData.h=h;root.userData.w=w;root.userData.d=d;
      templates.set(kind,root);
      return root;
    }
    // Sewn gores with a central vent. The rib end is also the actual upper
    // vertex of its suspension line. Both ends are expressed in crate space.
    const rigs=[];
    function harness(i){
      const a=(i+.5)*PI/10;
      return new T.Vector3(Math.sign(Math.cos(a))*cargo.w*.32,cargo.h+cargo.ringHeight+.035,
        Math.sign(Math.sin(a))*cargo.ringDepth);
    }
    function canopyPoint(i,f,t){
      const a=(i+.5+f)*PI/10,arch=Math.sin(PI*f);
      const r=.29+3.89*Math.sin(t*half)+.13*arch*t;
      return new T.Vector3(r*Math.cos(a),8.83-2.7*(1-Math.cos(t*half))+.14*arch*t,r*Math.sin(a));
    }
    let chute;
    function parachute(){
      if(chute)return chute.clone();
      const mesh=new T.BufferGeometry(),pos=[],uv=[],rgb=[],idx=[];
      const [x,y,size]=tile.cloth;
      for(let i=0;i<20;i++){
        const color=new T.Color(i%5<2?0xe35b17:0xe9dcc3).convertSRGBToLinear();
        const base=pos.length/3,rows=12,cols=8;
        for(let j=0;j<=rows;j++)for(let k=0;k<=cols;k++){
          const t=j/rows,f=k/cols,a=canopyPoint(i,f,t);
          pos.push(a.x,a.y,a.z);
          const shade=(.73+.27*Math.sin(PI*f))*(t===0||t===1?.7:1);
          rgb.push(color.r*shade,color.g*shade,color.b*shade);
          uv.push((x+9+(size-18)*f)/2048,1-(y+9+(size-18)*t)/2048);
          if(j&&k){
            const q=base+j*(cols+1)+k;
            idx.push(q-cols-2,q-cols-1,q,q-cols-2,q,q-1);
          }
        }
      }
      mesh.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      mesh.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
      mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      mesh.setIndex(idx);mesh.computeVertexNormals();
      const silk=new T.MeshStandardMaterial({map:atlas,roughness:.89,vertexColors:true,
        side:T.DoubleSide,emissive:0x321f0e,emissiveIntensity:.31});
      chute=new T.Mesh(mesh,silk);chute.name='drop-canopy';
      const cores=[];
      const cords=bake((b,c,p)=>{
        const localY=new T.Vector3(0,1,0),q=new T.Quaternion(),rotation=new T.Euler();
        function cord(a,end,width,tint){
          const axis=end.clone().sub(a),length=axis.length(),mid=a.clone().lerp(end,.5);
          rotation.setFromQuaternion(q.setFromUnitVectors(localY,axis.normalize()));
          p(rivet,tint,mid.x,mid.y,mid.z,width,length,width,rotation.x,rotation.y,rotation.z,'cloth');
        }
        for(let i=0;i<20;i++){
          const seam=canopyPoint(i,0,1),bottom=harness(i);
          const riser=bottom.clone().lerp(seam,.15);
          rigs.push([bottom.toArray(),seam.toArray()]);
          cores.push(bottom,seam);
          cord(bottom,riser,.044,0x765633);
          cord(riser,seam,.023,ivory);
          cord(seam,canopyPoint(i,0,11/12),.049,0x904125);
          for(let j=0;j<11;j++)cord(canopyPoint(i,0,j/12),canopyPoint(i,0,(j+1)/12),.021,0xb18a54);
          cord(canopyPoint(i,0,0),canopyPoint(i,1,0),.044,0x67452b);
          for(let k=0;k<8;k++)cord(canopyPoint(i,k/8,1),canopyPoint(i,(k+1)/8,1),.033,0x875032);
        }
      });
      cords.name='suspension';chute.userData.lines=rigs;chute.add(cords);
      // Distant cylindrical cords can be narrower than a pixel. A line through
      // each core fills the gaps, while the nearer rope surface covers it.
      chute.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(cores),
        new T.LineBasicMaterial({color:0x9b7752,opacity:.76,transparent:true,depthWrite:false})));
      return chute.clone();
    }
    function miniature(key){
      if(!lootShapes.has(key))lootShapes.set(key,bake((b,c)=>{
        if(key==='cash'){
          for(let j=0;j<3;j++){
            b(0xa6b58c,0,.025*j,0,.221,.023,.109,0,j*.06);
            b(0x546944,0,.025*j+.011,0,.21,.003,.098,0,j*.06);
          }
          b(ivory,0,.025,0,.051,.082,.117);
          for(let j=0;j<4;j++)c(j%2?gold:0xffdf83,.082,.067+j*.011,.014,.06,.011);
        }else if(key==='token'||key==='xp'){
          c(gold,0,0,0,.163,.027,half);
          c(0xffdf83,0,0,0,.137,.03,half);
          for(const j of [-1,1])b(0x714621,0,0,j*.016,.067,.067,.007,0,0,PI/4);
        }else if(key==='weapon'){
          b(iron,0,.04,0,.27,.078,.073);b(oak,-.18,.014,0,.14,.069,.061,0,0,.34);
          b(black,.194,.051,0,.17,.025,.027);b(gold,0,-.021,0,.053,.097,.052,0,0,.27);
        }else if(key==='ammo'||key==='shells'||key==='supply'){
          const number=key==='supply'?5:3;
          b(key==='shells'?red:0x514b34,0,-.013,0,.048*number,.069,.056);
          for(let i=0;i<number;i++){
            const x=(i-(number-1)/2)*.047;
            c(gold,x,0,0,.044,.123);c(red,x,.076,0,.037,.035);
          }
        }else if(key==='speed'||key==='stim'){
          c(steel,0,0,0,.059,.188);c(key==='speed'?orange:0x4ab597,0,0,0,.062,.105);
          c(iron,0,.109,0,.07,.041);c(black,0,-.109,0,.042,.044);
          c(ivory,0,.139,0,.048,.019);
        }else if(key==='plate'){
          b(0x46523e,0,0,0,.162,.209,.057,0,0,0,'cloth',.023);
          for(const j of [-1,1])b(0x4c5539,j*.069,.104,0,.039,.082,.041,0,0,j*.21);
          for(let j=0;j<3;j++)b(0x96866c,0,-.062+j*.056,0,.165,.025,.061);
        }else if(key==='sense'){
          for(const j of [-1,1]){
            c(black,j*.045,0,0,.081,.176,half);
            c(iron,j*.045,0,.059,.096,.055,half);
            c(0x43959f,j*.045,0,.089,.073,.014,half);
          }
        }else if(key==='luck'){
          for(let i=-4;i<=4;i++)b(gold,.074*Math.sin(i*.56),.074*Math.cos(i*.56),0,.049,.036,.023,0,0,-i*.56);
          for(const j of [-1,1])b(gold,j*.059,-.075,0,.059,.03,.032);
        }else if(key==='map'){
          b(ivory,0,0,0,.221,.155,.026);
          for(const j of [-1,1])b(red,0,0,.015,.122,.022,.006,0,0,j*.8);
        }else if(key==='module'){
          c(iron,0,0,0,.08,.23,0,half);for(const j of [-1,1])c(gold,j*.07,0,0,.099,.025,0,half);
        }else{
          b(red,0,0,0,.174,.149,.106);
          for(const j of [-1,1]){b(ivory,0,0,j*.054,.105,.032,.006);b(ivory,0,0,j*.054,.033,.106,.007);}
        }
      },paint));
      return lootShapes.get(key).clone();
    }
    // Fixed to the side of the container so opening its lid cannot leave a lamp in midair.
    const lantern=bake((b,c,p)=>{
      b(iron,.111,-.098,0,.241,.021,.108);
      c(black,0,-.077,0,.135,.032);c(0xffaf35,0,0,0,.095,.135);
      for(const sign of [-1,1]){
        c(gold,0,sign*.057,0,.105,.009);
        for(const z of [-1,1])c(black,sign*.043,0,z*.043,.01,.15);
      }
      c(iron,0,.076,0,.137,.027);c(black,0,.099,0,.095,.023);
      c(gold,0,.115,0,.049,.015);
      p(eyelet,steel,0,.127,0,.049,.046,.048);
    },bright);
    const shadows=new T.MeshBasicMaterial({map:glow,transparent:true,color:0x100b06,depthWrite:false,opacity:.85});
    const floor=new T.PlaneGeometry(1.87,1.53);
    function make(s){
      const root=template(s.kind).clone(),lid=root.getObjectByName('lid'),h=root.userData.h;
      for(const o of root.children)if(o.name==='seal')o.material=seals[s.rank];
      const shadow=new T.Mesh(floor,shadows);shadow.rotation.x=-half;shadow.position.y=.044;
      shadow.scale.set(root.userData.w+.32,root.userData.d+.52,1);root.add(shadow);
      const beacon=new T.Sprite(light);
      beacon.position.set(0,h+.16,0);root.add(beacon);
      if(s.night){
        const lamp=lantern.clone();lamp.position.set(-root.userData.w/2-(s.kind==='pack'||s.kind==='snare'?.238:.157),h-.018,.033);
        root.add(lamp);beacon.position.copy(lamp.position);beacon.position.x-=.049;
      }
      const canopy=s.kind==='drop'?parachute():null,puffs=[];
      if(canopy){
        root.add(canopy);
        for(const m of plumes){const f=new T.Sprite(m);root.add(f);puffs.push(f);}
      }
      return {root,lid,beacon,canopy,puffs,shadow,h,prizes:[]};
    }
    function sync(v,s,time,reduced,near){
      const {root,lid,beacon,canopy,puffs,shadow,h,prizes}=v;
      const t=time-s.land,open=s.opened!=null,age=open?time-s.opened:0;
      root.visible=near||!!canopy&&t<rules.smoke;
      if(!root.visible)return;
      const height=Math.max(0,-t)*4;
      root.position.set(s.x,s.y+height-.017,s.z);root.rotation.y=s.yaw;
      shadow.visible=t>=0;
      if(canopy){
        canopy.visible=t<0;
        const sway=reduced?0:Math.min(height/6,1);
        root.position.x+=sway*Math.sin(1.28*t)*.46;
        root.rotation.z=sway*Math.sin(1.28*t+.45)*.044;
        for(let i=0;i<puffs.length;i++){
          const p=puffs[i];
          p.visible=t>=0&&t<rules.smoke&&!open;
          if(!p.visible)continue;
          const u=reduced?(i+.5)/puffs.length:(i/puffs.length+t*.19)%1;
          const a=u*9.4;
          const fade=reduced?1:Math.min(1,u*19,(1-u)*7,Math.max(0,t+.25-u/.19)*4,(rules.smoke-t)*.45);
          p.material.opacity=(.83-.68*u)*fade;
          p.scale.setScalar(.85+a*.48);
          p.position.set(.78+.26*a+Math.sin(i*2.37)*u*.65,.35+a,Math.cos(i)*u*.52);
        }
      }
      const k=open?reduced?1:Math.min(1,age*2.5):0;
      const swing=1-(1-k)**3;
      if(s.kind==='stones'){
        // Slide the covering stones aside and let them settle back on the ground.
        lid.position.x=-.722*swing;
        lid.position.y=h+.087*Math.sin(PI*swing)-.207*swing*swing;
        lid.rotation.z=.36*swing;
      }else lid.rotation.x=(s.kind==='pack'||s.kind==='snare'?-1.77:-1.98)*swing;
      beacon.visible=s.night||s.rank===4||open;
      if(!s.night)beacon.position.y=h+(open?.16:.31);
      if(beacon.visible)beacon.scale.setScalar((open?.97:s.night?1.34:.7)*(reduced?1:1+.16*Math.sin(time*(s.night?8:3))));
      if(!open||reduced||age>1.18){
        for(const p of prizes)p.visible=false;
        return;
      }
      if(!prizes.length&&s.rewards)ns.withVisualRandom(()=>{
        for(const item of s.rewards){
          const mesh=miniature(item.type);prizes.push(mesh);root.add(mesh);
        }
      });
      for(let i=0;i<prizes.length;i++){
        const p=prizes[i],q=Math.min(1,Math.max(0,(age-.08-i*.052)/.88)),u=i-(prizes.length-1)/2;
        p.visible=q>0&&q<1;
        p.position.set(u*.25*q,h+.02+2.55*q-2.37*q*q,.04+q*.17);
        p.rotation.set(0,q*3.1+u,.23*u);p.scale.setScalar(Math.min(1,6*q,5*(1-q)));
      }
    }
    return {make:s=>ns.withVisualRandom(()=>make(s)),sync};
  });
})();
