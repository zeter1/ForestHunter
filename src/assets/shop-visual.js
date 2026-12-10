// Trading-post materials and physical catalog displays. Runtime owns transactions.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.assets??={};
  let shared;
  const profiles=Object.freeze([
    Object.freeze({key:'armorer',roof:'gable',rise:1.75,wall:0xbab5a5,trim:0x9d9586,roofTint:0x89969a,accent:0xb1a27b,sign:'#27332f',light:0xffe0b0,window:[1.38,.86],section:[['БОЕПРИПАСЫ','AMMUNITION'],['СНАРЯЖЕНИЕ','EQUIPMENT']],header:['ОРУЖЕЙНАЯ МАСТЕРСКАЯ','ARMORY WORKSHOP'],stock:[[0,1,2,4],[0,2,3,5]],wallItems:['shotgun','rifle','sniper','smg'],counterItems:['trap','mine']}),
    Object.freeze({key:'supplier',roof:'shed',rise:1.45,wall:0xffd5a5,trim:0xd9bf99,roofTint:0xb7ad8b,accent:0xa9a085,sign:'#4b3928',light:0xffedc4,window:[1.65,.68],section:[['ПРИПАСЫ','SUPPLIES'],['АПТЕЧКИ И СНАРЯЖЕНИЕ','FIRST AID & GEAR']],header:['СКЛАД И СНАРЯЖЕНИЕ','SUPPLY DEPOT'],stock:[[0,3,5,1],[3,5,4,0]],wallItems:['crate','pack','medical','case'],counterItems:['kit','toolbox']}),
    Object.freeze({key:'ranger',roof:'cross-gable',rise:1.25,wall:0xbac8a2,trim:0x9ea88e,roofTint:0x86a28d,accent:0xa5ad87,sign:'#284033',light:0xffefcb,window:[1.08,1.04],section:[['ПОЛЕВАЯ АПТЕЧКА','FIELD FIRST AID'],['ОХОТНИЧЬИ ПРИПАСЫ','HUNTING SUPPLIES']],header:['ЛЕСНИЧЕСТВО / ПОЛЕВОЙ ПОСТ','RANGER FIELD STATION'],stock:[[3,5,0,4],[3,2,4,5]],wallItems:['rifle','map','pack','crossbow'],counterItems:['trap','medical']})
  ]);
  ns.shopArchitecture=id=>profiles[id-1];
  function createPalette(T){
    if(shared)return shared;
    const texture=(w,h,draw)=>{
      const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext('2d');draw(ctx,w,h);
      const t=new T.CanvasTexture(canvas);t.encoding=T.sRGBEncoding;t.anisotropy=4;t.minFilter=T.LinearMipmapLinearFilter;t.forestSharedSurface=true;return t;
    };
    const hash=(x,y)=>((Math.imul(x+31,374761393)^Math.imul(y+71,668265263))>>>0)%997/997;
    const timber=texture(1024,512,(c,w,h)=>{
      const im=c.createImageData(w,h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const row=Math.floor(y/48),v=y%48;
        const grain=Math.sin(y*.57+2.6*Math.sin(x*.024+row*2.7))+Math.sin(y*1.7+x*.017);
        const knotX=130+hash(row,11)*760,knotY=row*48+24;
        const dist=Math.hypot((x-knotX)*.28,(y-knotY)*1.6);
        const knot=dist<15?Math.sin(dist*2.0)*9-10:0;
        const n=hash(x,y)*13,shade=hash(row,4)*22-11;
        const seam=v<2?-42:v<5?9:v>45?-20:0;
        const i=(y*w+x)*4,light=grain*5+n+shade+seam+knot;
        im.data[i]=117+light;im.data[i+1]=77+light*.85;im.data[i+2]=47+light*.64;im.data[i+3]=255;
      }
      c.putImageData(im,0,0);
      for(let y=0;y<h;y+=48){c.fillStyle='#37291c';for(const x of [13,345,680,1004]){c.beginPath();c.arc(x,y+15,2,0,Math.PI*2);c.fill();}}
    });
    const darkWood=texture(512,256,(c,w,h)=>{
      const im=c.createImageData(w,h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,v=8*Math.sin(y*.4+Math.sin(x*.06))+hash(x,y)*12;im.data[i]=72+v;im.data[i+1]=43+v*.75;im.data[i+2]=25+v*.6;im.data[i+3]=255;}
      c.putImageData(im,0,0);
    });
    const roofing=texture(512,512,(c,w,h)=>{
      c.fillStyle='#35433c';c.fillRect(0,0,w,h);
      for(let x=0;x<w;x+=48){
        const grad=c.createLinearGradient(x,0,x+48,0);grad.addColorStop(0,'#1c2927');grad.addColorStop(.12,'#61716a');grad.addColorStop(.22,'#42534b');grad.addColorStop(1,'#34413b');
        c.fillStyle=grad;c.fillRect(x,0,48,h);
        for(let y=20;y<h;y+=126){c.fillStyle='#202c28';c.fillRect(x+6,y,3,4);}
      }
      for(let i=0;i<1500;i++){const x=hash(i,51)*w,y=hash(i,61)*h;c.fillStyle='rgba(180,175,141,.08)';c.fillRect(x,y,1,3+hash(i,8)*10);}
    });
    const floor=texture(512,512,(c,w,h)=>{
      c.fillStyle='#57422d';c.fillRect(0,0,w,h);
      for(let y=0;y<h;y+=32){c.fillStyle=['#59432e','#765638','#654a32','#856040'][(y/32)%4];c.fillRect(0,y,w,30);c.fillStyle='#33271e';c.fillRect(0,y+30,w,2);for(let x=(y%64)*3;x<w;x+=185)c.fillRect(x,y,2,30);}
      for(let i=0;i<1800;i++){c.fillStyle='rgba(23,16,11,.09)';c.fillRect(hash(i,1)*w,hash(i,2)*h,5+hash(i,3)*35,1);}
    });
    const windowMap=texture(256,192,(c,w,h)=>{
      const grad=c.createLinearGradient(0,0,0,h);grad.addColorStop(0,'#293b39');grad.addColorStop(.46,'#627e79');grad.addColorStop(1,'#233c32');c.fillStyle=grad;c.fillRect(0,0,w,h);
      c.fillStyle='rgba(226,240,221,.17)';for(let x=-100;x<300;x+=115){c.beginPath();c.moveTo(x,0);c.lineTo(x+35,0);c.lineTo(x+110,h);c.lineTo(x+86,h);c.fill();}
    });
    const standard=(color,map=null,roughness=.88,metalness=0)=>new T.MeshStandardMaterial({color,map,roughness,metalness});
    const basic=map=>new T.MeshBasicMaterial({map});
    const labels={};
    function label(key,base,heading,sub,accent){
      if(labels[key])return labels[key];
      const tex=texture(256,128,(c,w,h)=>{
        c.fillStyle=base;c.fillRect(0,0,w,h);c.fillStyle=accent;c.fillRect(0,0,14,h);c.fillRect(14,h-19,w-14,19);
        c.strokeStyle='rgba(255,255,255,.26)';c.strokeRect(17,5,234,98);
        c.fillStyle='#f6ead0';c.font='bold 34px sans-serif';c.textAlign='left';c.fillText(heading,24,44);
        c.font='18px sans-serif';c.fillText(sub,24,73);
        c.font='bold 10px sans-serif';c.fillText('FOREST HUNTER / SUPPLY',24,91);
        c.fillStyle='#e2d4b8';for(let i=0;i<15;i++)c.fillRect(178+i*4,107,1+(i%3),15);
      });
      return labels[key]=basic(tex);
    }
    const goods=[
      {key:'ammo',body:standard(0x48523b),label:label('ammo','#3b4832','ПАТРОНЫ','БОЕПРИПАСЫ','#a38d49')},
      {key:'shells',body:standard(0x782d26),label:label('shells','#792f28','ДРОБЬ','ОХОТНИЧЬЯ СЕРИЯ','#b9894d')},
      {key:'rifle',body:standard(0x655237),label:label('rifle','#50452e','ПАТРОНЫ','ВИНТОВОЧНЫЕ','#9f9e6d')},
      {key:'medkit',body:standard(0x626c59),label:label('medkit','#d5d2b9','+ АПТЕЧКА','ПЕРВАЯ ПОМОЩЬ','#ae4033')},
      {key:'bolts',body:standard(0x3b4148),label:label('bolts','#344d4f','БОЛТЫ','АРБАЛЕТНЫЕ','#91a79b')},
      {key:'gear',body:standard(0x7a694f),label:label('gear','#6c573b','СНАСТИ','СНАРЯЖЕНИЕ','#bca469')}
    ];
    // Dark readable lettering on pale medical package.
    goods[3].label=basic(texture(256,128,(c,w,h)=>{c.fillStyle='#dbd9bc';c.fillRect(0,0,w,h);c.strokeStyle='#a04737';c.lineWidth=7;c.strokeRect(5,5,246,118);c.fillStyle='#a04737';c.fillRect(20,40,44,16);c.fillRect(34,26,16,44);c.fillStyle='#304239';c.font='bold 27px sans-serif';c.fillText('АПТЕЧКА',78,50);c.font='17px sans-serif';c.fillText('FIRST AID',78,78);}));
    shared={wood:standard(0xffffff,timber),trim:standard(0xffffff,darkWood),roof:standard(0xffffff,roofing,.65,.16),floor:standard(0xffffff,floor),glass:new T.MeshStandardMaterial({color:0xb8dfdf,map:windowMap,roughness:.22,metalness:0,transparent:true,opacity:.16,depthWrite:false}),metal:standard(0x424e47,null,.55,.3),brass:standard(0x9b7d45,null,.55,.3),stone:standard(0x494943),canvas:standard(0x4c553e),paper:standard(0xc8ae7e),rubber:standard(0x242b24),lamp:new T.MeshBasicMaterial({color:0xffd793}),goods,texture,basic};
    shared.profiles=profiles.map(q=>({
      wall:standard(q.wall,timber),trim:standard(q.trim,darkWood),roof:standard(q.roofTint,roofing,.65,.16),
      accent:standard(q.accent,null,.8,.14)
    }));
    shared.mapPanel=basic(texture(256,320,(c,w,h)=>{
      c.fillStyle='#d2c69a';c.fillRect(0,0,w,h);c.lineWidth=1.4;c.strokeStyle='#7b8459';
      for(let j=0;j<12;j++){c.beginPath();for(let x=0;x<=w;x+=4){const y=j*30+16*Math.sin(x*.025+j*.9)+6*Math.sin(x*.074+j);if(x===0)c.moveTo(x,y);else c.lineTo(x,y);}c.stroke();}
      c.strokeStyle='#527b85';c.lineWidth=5;c.beginPath();c.moveTo(20,0);c.bezierCurveTo(170,90,35,210,212,320);c.stroke();
      c.strokeStyle='#965d37';c.lineWidth=2;c.setLineDash([6,5]);c.beginPath();c.moveTo(30,260);c.lineTo(115,170);c.lineTo(210,85);c.stroke();c.setLineDash([]);
      c.fillStyle='#374337';c.font='bold 18px sans-serif';c.fillText('N',222,28);c.beginPath();c.moveTo(230,33);c.lineTo(220,51);c.lineTo(240,51);c.closePath();c.fill();
      c.strokeStyle='#62533a';c.strokeRect(4,4,w-8,h-8);
    }));
    return shared;
  }
  ns.shopPalette=createPalette;
  // Stable mesh, canvas and texture per physical sign.
  ns.createShopSign=(T,g,p,options)=>{
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=256;
    const texture=new T.CanvasTexture(canvas);texture.encoding=T.sRGBEncoding;texture.anisotropy=4;texture.minFilter=T.LinearMipmapLinearFilter;texture.forestSharedSurface=true;
    const mesh=new T.Mesh(new T.PlaneGeometry(options.width,options.height),p.basic(texture));
    mesh.name='shop-sign-'+options.key;mesh.position.set(...options.position);mesh.rotation.y=options.rotationY||0;
    (g.userData.shopSigns??=[]).push({mesh,canvas,texture,options,language:null,revision:0,heading:''});
    g.add(mesh);return mesh;
  };
  ns.updateShopSigns=(g,language,name)=>{
    const en=language==='en';
    for(const s of g.userData.shopSigns||[]){
      if(s.language===language)continue;
      const {canvas,options}=s,c=canvas.getContext('2d'),w=768,h=192;
      c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
      const heading=options.title?options.title[en?1:0]:name;
      const sub=options.subtitle?options.subtitle[en?1:0]:'FOREST HUNTER / '+options.id;
      c.fillStyle=options.color;c.fillRect(0,0,w,h);c.strokeStyle='#c9a76a';c.lineWidth=7;c.strokeRect(7,7,w-14,h-14);
      c.fillStyle='#f0deb2';c.textAlign='center';c.font='bold '+(options.title?48:61)+'px sans-serif';c.fillText(heading.toUpperCase(),w/2,80,w-58);
      c.strokeStyle='#ac9468';c.lineWidth=2;c.beginPath();c.moveTo(40,98);c.lineTo(w-40,98);c.stroke();
      c.font='bold 28px sans-serif';c.fillText(sub,w/2,145,w-52);
      s.heading=heading;s.language=language;s.revision++;s.texture.needsUpdate=true;
    }
  };
  // Visible roof shell; runtime owns the unchanged collision ceiling and walls.
  ns.buildShopRoof=(T,g,h,id,p)=>{
    const q=profiles[id-1],m=p.profiles[id-1],roof=new T.Group();roof.name='shop-roof-'+q.roof;
    const part=(x,y,z,w,hh,d,mat,rx=0,rz=0)=>{const a=new T.Mesh(new T.BoxGeometry(w,hh,d),mat);a.position.set(x,y,z);a.rotation.set(rx,0,rz);a.receiveShadow=true;roof.add(a);return a;};
    const face=(points,x,y,z,ry)=>{const shape=new T.Shape();points.forEach(([a,b],i)=>i?shape.lineTo(a,b):shape.moveTo(a,b));shape.closePath();const f=new T.Mesh(new T.ShapeGeometry(shape),m.wall);f.position.set(x,y,z);f.rotation.y=ry;roof.add(f);};
    const rise=q.rise;
    if(q.roof==='gable'){
      for(const side of [-1,1]){
        part(side*2.3,h+rise/2,0,Math.hypot(4.6,rise)+.12,.19,8.15,m.roof,0,-side*Math.atan2(rise,4.6));
        face([[-4.25,0],[4.25,0],[0,rise]],0,h,side*3.58,side===1?0:Math.PI);
      }
      part(0,h+rise+.09,0,.26,.18,8.28,m.roof);
    }else if(q.roof==='shed'){
      const low=.26,high=rise,delta=high-low;
      part(0,h+(low+high)/2,0,Math.hypot(8.9,delta)+.16,.22,8.24,m.roof,0,Math.atan2(delta,8.9));
      face([[-4.25,0],[4.25,0],[4.25,high],[-4.25,low]],0,h,3.58,0);
      face([[-4.25,0],[4.25,0],[4.25,low],[-4.25,high]],0,h,-3.58,Math.PI);
      part(-4.18,h+low/2,0,.19,low,7.2,m.wall);part(4.18,h+high/2,0,.19,high,7.2,m.wall);
      part(-4.40,h+low-.06,0,.14,.19,8.22,p.metal);
    }else{
      for(const side of [-1,1]){
        part(0,h+rise/2,side*2.02,9.12,.18,Math.hypot(4.04,rise)+.10,m.roof,side*Math.atan2(rise,4.04));
        face([[-3.70,0],[3.70,0],[0,rise]],side*4.28,h,0,side*Math.PI/2);
      }
      part(0,h+rise+.09,0,9.25,.18,.23,m.roof);
      part(0,h+.28,4.04,3.86,.13,1.15,m.roof,.16);
    }
    g.add(roof);return roof;
  };
  // The hinged assembly is separate from the static fitting batches.
  ns.createShopDoor=(T,p,w)=>{
    const g=new T.Group();g.name='shop-door';
    const part=(x,y,z,a,b,c,material)=>{
      const m=new T.Mesh(new T.BoxGeometry(a,b,c),material);
      m.userData.surfaceImpact=material===p.metal||material===p.brass?'metal':'wood';
      m.position.set(x,y,z);m.receiveShadow=true;g.add(m);return m;
    };
    part(w/2,1.575,0,w,3.15,.17,p.wood);
    for(const z of [-.096,.096]){
      for(const y of [.23,1.55,2.92])part(w/2,y,z,w-.08,.15,.035,p.trim);
      for(const x of [.12,w-.12])part(x,1.575,z,.15,3.06,.035,p.trim);
      part(w-.22,1.38,z,.18,.29,.04,p.metal);
      part(w-.30,1.38,z*1.6,.24,.065,.09,p.brass);
    }
    for(const y of [.38,2.77])part(.045,y,0,.13,.24,.23,p.metal);
    return g;
  };
  // One persistent canvas/material per SKU and shop. Display samples remain
  // inspectable even when sold out; the physical label shows the live stock.
  ns.updateShopStockLabels=(g,language,stock,nameForSku,stockText)=>{
    let changed=false;
    for(const entry of g.userData.shopStockLabels?.values()||[]){
      const count=stock[entry.key]||0;
      if(entry.language===language&&entry.count===count)continue;
      const {canvas,texture}=entry,c=canvas.getContext('2d'),w=256,h=112;
      c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
      // Give the localized item and stock priority over decorative microtext.
      const title=nameForSku(entry.key),split=title.indexOf(': ');
      // Printed face has a modest margin, not an extra floating decal.
      c.fillStyle='#b8ad96';c.fillRect(0,0,w,h);
      c.fillStyle=count?'#172d23':'#482820';c.fillRect(5,3,w-10,h-6);
      c.fillStyle=count?'#dfc27e':'#f1ae89';c.fillRect(5,3,5,h-6);
      c.strokeStyle='#f4e3bf';c.lineWidth=2;c.strokeRect(11,4,w-16,h-8);
      c.fillStyle='#fff5de';c.textAlign='left';
      if(split>=0){
        c.font='bold 20px sans-serif';c.fillText(title.slice(0,split),18,25,w-29);
        c.font='bold 34px sans-serif';c.fillText(title.slice(split+2),18,60,w-29);
      }else{
        c.font='bold 36px sans-serif';c.fillText(title,18,55,w-29);
      }
      c.fillStyle=count?'#e4d6ae':'#ffceae';c.fillRect(12,69,w-18,h-74);
      c.fillStyle='#15231b';c.font='bold 28px sans-serif';c.fillText(stockText(count),18,98,w-29);
      entry.language=language;entry.count=count;entry.revision++;texture.needsUpdate=true;changed=true;
    }
    return changed;
  };
  ns.decorateShop=(T,g,box,h,id,weaponModel,p,counterTop=1.68,catalog=[])=>{
    const {wood,metal,brass,stone,canvas,paper,rubber,lamp,goods}=p;
    const profile=profiles[id-1],{trim,roof,accent}=p.profiles[id-1];
    g.userData.shopProfile=profile.key;
    const decorative=(x,y,z,w,hh,d,m)=>box(x,y,z,w,hh,d,m);
    const stockLabels=g.userData.shopStockLabels=new Map();
    function skuMaterial(key){
      let entry=stockLabels.get(key);
      if(!entry){
        const canvas=document.createElement('canvas');canvas.width=256;canvas.height=128;
        const texture=new T.CanvasTexture(canvas);texture.encoding=T.sRGBEncoding;texture.anisotropy=4;texture.minFilter=T.LinearMipmapLinearFilter;texture.forestSharedSurface=true;
        entry={key,canvas,texture,material:p.basic(texture),language:null,count:null,revision:0};stockLabels.set(key,entry);
      }
      return entry.material;
    }
    function stockPart(mesh,key,label=false){
      mesh.userData.catalogKey=key;
      if(label)mesh.name='shop-stock-'+key.replace(':','-');
      return mesh;
    }
    const weapons=catalog.filter(k=>k.startsWith('weapon:')),ammo=catalog.filter(k=>k.startsWith('ammo:')),health=catalog.filter(k=>k.startsWith('health:'));
    const shelfOrder=id===1?[...weapons,...ammo,...health]:id===2?[...ammo,...health,...weapons]:[...health,...ammo,...weapons];
    const packageStyle=key=>{
      const [kind,type]=key.split(':');
      if(kind==='health')return goods[3];
      if(kind==='weapon')return goods[5];
      return goods[type==='shotgun'?1:type==='rifle'||type==='sniper'?2:type==='crossbow'?4:['trap','mine','bazooka'].includes(type)?5:0];
    };
    const counterOffset=counterTop-1.68;
    const countertop=(x,y,z,w,hh,d,m)=>decorative(x,y+counterOffset,z,w,hh,d,m);
    const fascia=(x,y,z,w,hh,d,m)=>decorative(x,y*counterTop/1.68,z,w,hh*counterTop/1.68,d,m);
    // Door surround, eaves, base flashing and beam details.
    for(const side of [-1,1]){
      decorative(side*4.12,h/2,3.69,.24,h,.28,trim);
      decorative(side*1.73,h/2,3.68,.22,h,.24,trim);
      decorative(side*2.85,.20,3.67,2.1,.36,.19,stone);
      decorative(side*4.09,.21,0,.19,.38,6.9,stone);
      decorative(side*2.85,h*.52-.60,3.93,1.89,.12,.38,trim);
      decorative(side*2.85,h*.52+.63,3.86,1.91,.16,.28,trim);
      decorative(side*3.79,h*.52,3.77,.16,1.52,.14,trim);
      decorative(side*1.90,h*.52,3.77,.16,1.52,.14,trim);
      decorative(side*2.85,h-.18,3.85,2.15,.20,.24,trim);
      if(id===1){const awning=decorative(side*2.95,h-.91,3.90,2.24,.15,.74,roof);awning.rotation.x=-.14;
        for(const x of [side*2.37,side*3.34])decorative(x,h*.52,3.82,.065,.88,.075,metal);
      }else if(id===2){decorative(side*2.85,h-.63,3.80,2.18,.18,.34,metal);
        for(let i=0;i<5;i++)decorative(side*2.85-.92+i*.46,h-.34,3.79,.075,.36,.15,accent);
      }else{
        const brace=decorative(side*2.85,h*.81,3.77,1.66,.14,.15,trim);brace.rotation.z=side*.46;
        decorative(side*2.85,h*.52-.73,3.79,1.52,.11,.21,accent);
      }
      // Wall lanterns: warm emissive glass, metal caps and cage.
      decorative(side*1.98,h-1.11,3.84,.32,.11,.31,metal);
      decorative(side*1.98,h-.86,3.87,.20,.36,.19,lamp);
      decorative(side*1.98,h-.61,3.86,.34,.12,.32,metal);
      for(const dx of [-.115,.115])decorative(side*1.98+dx,h-.86,4.0,.026,.39,.026,metal);
    }
    decorative(0,h+.14,3.77,8.35,.20,.23,trim);
    decorative(0,h+.14,-3.77,8.35,.20,.23,trim);
    // The ridge and roof cap belong to the distinct roof shell.
    // Back wall slat display and the counter fascia.
    decorative(0,2.47,-3.26,5.75,1.78,.09,trim);
    // Each rail has one exposed front; no end-on bright microtexture.
    for(let i=0;i<8;i++){const rail=decorative(0,1.7+i*.22,-3.205,5.7,.06,.045,wood);rail.receiveShadow=false;}
    fascia(0,1.03,-1.99,4.48,1.02,.08,wood);
    for(let x=-2.03;x<=2.05;x+=.29)fascia(x,1.03,-1.93,.035,.94,.045,trim);
    fascia(0,.57,-1.91,4.48,.13,.09,trim);
    fascia(0,1.48,-1.92,4.48,.12,.09,trim);
    // One closed solid per package, with the printed material on its actual
    // aisle-facing face. No lid/body seam, offset label plane or depth overlap.
    // Keep only two draw groups (body + printed face) per solid. Reorder the
    // original box indices; preserve normals/UVs and identical closed bounds.
    const faceGeometries=new Map();
    function solidFaceGeometry(faceIndex){
      if(faceGeometries.has(faceIndex))return faceGeometries.get(faceIndex);
      const geometry=new T.BoxGeometry(1,1,1);
      const indices=Array.from(geometry.index.array),start=faceIndex*6;
      geometry.setIndex([...indices.slice(0,start),...indices.slice(start+6),...indices.slice(start,start+6)]);
      geometry.clearGroups();geometry.addGroup(0,30,0);geometry.addGroup(30,6,1);
      faceGeometries.set(faceIndex,geometry);return geometry;
    }
    const packageMaterials=new Map();
    function packageSolid(key,x,y,z,w,hh,d,faceIndex){
      const cacheKey=key+':'+faceIndex;
      let materials=packageMaterials.get(cacheKey);
      if(!materials){
        materials=[packageStyle(key).body,skuMaterial(key)];
        packageMaterials.set(cacheKey,materials);
      }
      const mesh=new T.Mesh(solidFaceGeometry(faceIndex),materials);
      mesh.position.set(x,y,z);mesh.scale.set(w,hh,d);
      mesh.userData.shopPackage=true;mesh.receiveShadow=false;
      stockPart(mesh,key,true);g.add(mesh);return mesh;
    }
    function packageAt(side,y,z,key,w=.39,hh=.25,d=.48){
      packageSolid(key,side*3.01,y+hh/2,z,w,hh,d,side<0?0:1);
    }
    // A single shelf board, with its front finish on the actual face rather
    // than a second box embedded in the leading edge.
    const shelfFront=new T.MeshStandardMaterial({color:0xb9a172,roughness:.88});
    function shelfBoard(side,y){
      const mesh=new T.Mesh(solidFaceGeometry(side<0?0:1),[wood,shelfFront]);
      mesh.position.set(side*3.05,y-.06,-1.05);mesh.scale.set(.47,.12,2.43);
      mesh.name='shop-shelf-board';mesh.receiveShadow=false;g.add(mesh);
    }
    let shelfIndex=0;
    for(const side of [-1,1]){
      // New shelving frames fit the original collision volume, not the aisle.
      for(const z of [-2.26,.15]){
        decorative(side*3.03,1.43,z,.065,2.56,.07,metal);
        decorative(side*3.65,1.43,z,.065,2.56,.07,metal);
      }
      for(let row=0;row<3;row++){
        const y=.70+row*.65+.055;
        shelfBoard(side,y);
        for(let col=0;col<4;col++){
          const key=shelfOrder[shelfIndex++%shelfOrder.length];
          const z=-1.98+col*.57;
          packageAt(side,y,z,key,.38, row===2?.29:.24,.47);
          if(row===0&&col%2===0)packageAt(side,y+.24,z,key,.38,.18,.47);
        }
      }
    }
    // Render-only catalog displays and dedicated furnishings. The center
    // remains free around the merchant, and measured bounds fit each slot.
    function display(type){
      const holder=new T.Group();holder.name='shop-display-'+type;
      const part=(x,y,z,w,hh,d,mat)=>{const a=new T.Mesh(new T.BoxGeometry(w,hh,d),mat);a.position.set(x,y,z);holder.add(a);return a;};
      if(['shotgun','rifle','sniper','smg','crossbow','trap','mine'].includes(type)){
        const model=weaponModel(type,false);model.position.set(0,0,0);model.rotation.x=Math.PI/2;holder.rotation.y=Math.PI/2;holder.add(model);
        holder.userData.catalogKey='weapon:'+type;
      }else if(type==='map'){
        part(0,0,0,.78,1.03,.055,trim);const map=new T.Mesh(new T.PlaneGeometry(.71,.95),p.mapPanel);map.position.z=.031;holder.add(map);
      }else if(type==='pack'){
        part(0,0,0,.68,.85,.25,canvas);part(0,.35,.08,.72,.23,.15,canvas);
        part(0,-.17,.155,.48,.31,.10,accent);for(const x of [-.22,.22]){part(x,.05,.19,.075,.72,.035,trim);part(x,-.11,.22,.12,.11,.035,brass);}
      }else{
        const med=type==='medical'||type==='kit',body=med?goods[3].body:type==='crate'?wood:metal;
        part(0,0,0,.77,.58,.35,body);part(0,.28,0,.8,.065,.37,trim);
        for(const x of [-.30,.30])part(x,0,.19,.065,.57,.035,med?accent:trim);
        part(0,.36,0,.28,.07,.07,metal);
        if(med){const label=new T.Mesh(new T.PlaneGeometry(.53,.27),skuMaterial('health:medkit'));label.position.z=.193;holder.add(label);holder.userData.catalogKey='health:medkit';}
        else if(type==='crate'){part(0,0,.19,.36,.16,.025,accent);}
        else {for(const x of [-.22,.22])part(x,.22,.195,.10,.08,.035,brass);}
      }
      return holder;
    }
    function placeDisplay(type,x,y,z,w,hh,d,onCounter=false){
      const holder=display(type);holder.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(holder),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3());
      const scale=Math.min(1.25,w/Math.max(.001,size.x),hh/Math.max(.001,size.y),d/Math.max(.001,size.z));
      holder.scale.setScalar(scale);holder.position.set(x-center.x*scale,onCounter?y-bounds.min.y*scale:y-center.y*scale,z-center.z*scale);
      g.add(holder);
    }
    const slots=[-2.15,-1.16,1.16,2.15];
    profile.wallItems.forEach((type,i)=>{
      placeDisplay(type,slots[i],2.42,-3.04,.76,1.05,.22);
      decorative(slots[i],1.84,-3.07,.72,.09,.28,metal);
    });
    // Countertop display: field supplies, ledger, register, and a medical box.
    packageSolid('health:medkit',-1.7,1.75+counterOffset,-2.35,.53,.18,.34,4);
    countertop(-.83,1.71,-2.31,.53,.06,.37,paper);countertop(-.83,1.75,-2.31,.47,.02,.34,trim);
    countertop(1.54,1.76,-2.34,.59,.19,.40,metal);
    const register=countertop(1.54,1.94,-2.43,.42,.18,.12,rubber);register.rotation.x=-.18;
    countertop(1.54,1.95,-2.35,.32,.075,.025,lamp);
    for(const [x,key] of [[-.48,'ammo:pistol'],[.46,id===3?'ammo:rifle':'ammo:shotgun']]){
      packageSolid(key,x,1.76+counterOffset,-2.085,.40,.19,.30,4);
    }
    profile.counterItems.forEach((type,i)=>placeDisplay(type,i===0?-1.22:.96,counterTop+.01,-2.46,.40,.25,.32,true));
    // Decorative closed cases and rolled fabric on the low shelving.
    for(const side of [-1,1]){
      decorative(side*3.30,.31,-1.61,.48,.36,.60,canvas);
      decorative(side*3.30,.50,-1.61,.49,.055,.61,trim);
      decorative(side*3.30,.31,-.68,.48,.36,.60,metal);
      decorative(side*3.30,.50,-.68,.49,.055,.61,trim);
    }
    for(const z of [-2.5,0,2.5]){
      decorative(0,h-.19,z,7.8,.18,.18,trim);
      decorative(0,h-.34,z,.84,.12,.24,metal);
      decorative(0,h-.43,z,.72,.08,.19,lamp);
    }
    ns.createShopSign(T,g,p,{key:'interior',id,title:profile.header,width:4.65,height:.58,position:[0,3.55,-3.12],color:profile.sign});
    for(const side of [-1,1])ns.createShopSign(T,g,p,{key:side<0?'left-section':'right-section',id,title:profile.section[side<0?0:1],subtitle:['ОТДЕЛ','SECTION'],width:2.25,height:.31,position:[side*2.79,2.80,-1.05],rotationY:-side*Math.PI/2,color:profile.sign});
  };
})();
