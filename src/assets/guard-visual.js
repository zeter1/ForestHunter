// Rigid Blender parts and the same world weapons shown at the counter.
(()=>{
  'use strict';
  const assets=globalThis.ForestHunter.assets;
  function unpack(T,key,look){
    const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
    const [data,triangles]=assets.guardMesh[key],bytes=new DataView(decode(data));
    const n=bytes.byteLength/16,geo=new T.BufferGeometry();
    const p=new Float32Array(3*n),normal=new Float32Array(3*n),rgb=new Float32Array(3*n),uv=new Float32Array(2*n);
    for(let i=0;i<n;i++){
      const offset=16*i;
      for(let j=0;j<3;j++){
        p[i*3+j]=bytes.getInt16(offset+2*j,true)/10000;
        normal[i*3+j]=bytes.getInt8(offset+6+j)/127;
        rgb[i*3+j]=(bytes.getUint8(offset+9+j)/255)**2.2;
      }
      const cloth=bytes.getUint16(offset+14,true);
      uv[2*i]=bytes.getUint16(offset+12,true)/65535;
      uv[2*i+1]=cloth/65535;
      if(look&&cloth){
        const shirt=uv[2*i]<.5&&uv[2*i+1]>.5;
        if(shirt){
          uv[2*i]+=(look.cloth%2)*.5;
          uv[2*i+1]-=Math.floor(look.cloth/2)*.5;
        }
        const tint=shirt?look.shell:look.vest;
        for(let j=0;j<3;j++)rgb[3*i+j]*=tint[j];
      }
    }
    for(const [name,values] of Object.entries({position:p,normal,color:rgb,uv}))
      geo.setAttribute(name,new T.BufferAttribute(values,name==='uv'?2:3));
    const indices=new Uint16Array(decode(triangles)),fabric=[],trim=[];
    for(let i=0;i<indices.length;i+=3){
      const batch=uv[2*indices[i]+1]?fabric:trim;
      batch.push(indices[i],indices[i+1],indices[i+2]);
    }
    geo.setIndex(fabric.concat(trim));
    if(fabric.length)geo.addGroup(0,fabric.length,0);
    if(trim.length)geo.addGroup(fabric.length,trim.length,1);
    geo.computeBoundingSphere();
    return geo;
  }
  function textile(T,data){
    const map=new T.TextureLoader().load(data);
    map.encoding=T.sRGBEncoding;map.anisotropy=4;
    return map;
  }
  // Match the projected eye, nose and lip landmarks of each portrait to a
  // curved facial surface. A narrow edge margin keeps the next tile out of view.
  const outfits=[
    {hat:'helmet',headset:true,kit:'signals',tile:0,eye:.22,nose:.545,lip:.74,jaw:1,scale:1.02,badge:[0,.277,.191],cloth:0,shell:[1.05,1.10,1.02],vest:[.68,.78,.68]},
    {hat:'boonie',kit:'ranger',tile:1,eye:.196,nose:.525,lip:.72,jaw:1.08,scale:1,badge:[0,.267,.172],cloth:3,shell:[1.20,1.03,.86],vest:[1.35,1.11,.79]},
    {hat:'watchcap',headset:true,kit:'heavy',tile:2,eye:.218,nose:.545,lip:.737,jaw:.94,scale:.98,badge:[0,.247,.184],cloth:2,shell:[1.28,1.56,1.92],vest:[.43,.57,.72]},
    {hat:'beret',kit:'officer',tile:3,eye:.187,nose:.508,lip:.736,jaw:1.02,scale:1.05,badge:[-.056,.271,.181],cloth:0,shell:[.52,.83,.66],vest:[.65,.66,.54]},
    {hat:'cap',kit:'scout',tile:4,eye:.172,nose:.508,lip:.715,jaw:1.04,scale:1,badge:null,cloth:1,shell:[1.44,1.40,1.18],vest:[.82,1.03,.75]}
  ];
  // A continuous surface from the nape, under the jaw and over the skull.
  // Local coordinates are in metres. The portrait covers the front, then
  // the cheek texels wrap round to the temples and continue under the hair.
  function sculptHead(T,look){
    const {tile,eye,nose,lip,jaw}=look;
    const mask=tile===0,beard=tile===1||tile===4;
    const bridge=[.024,.034,.028,.027,.031][tile],nostril=[.023,.024,.021,.027,.022][tile];
    const eyeX=[.045,.044,.043,.045,.044][tile];
    const chin=beard?.012:0;
    // Height, half-width, front, portrait V, nose, jaw rise, side depth, rear.
    const rows=[
      [-.083,.074,.061,.55,0,0,-.026,-.101],
      [-.021,.08,.08,.54,0,0,-.017,-.09],
      [.017,.083,.086,.51,0,.026,-.011,-.081],
      [.039-chin,.087,.109,.987,0,.04,.005,-.087],
      [.044-chin,.091,.133,.988,0,.043,.018,-.095],
      [.051-chin,.095,.15,.966,0,.041,.023,-.1],
      [.061-chin*.7,.096,.159,.91,0,.037,.026,-.104],
      [.071-chin*.4,.098,.159,.859,0,.035,.027,-.108],
      [.08,.099,.156,lip+.071,0,.03,.028,-.11],
      [.086,.1,.159,lip+.046,0,.027,.028,-.113],
      [.091,.101,.161,lip+.022,0,.024,.029,-.115],
      [.095,.102,.161,lip,0,.021,.029,-.116],
      [.099,.103,.163,lip-.023,0,.019,.03,-.117],
      [.105,.104,.161,lip-.06,0,.016,.03,-.119],
      [.115,.104,.158,nose+.093,.04,.011,.03,-.121],
      [.122,.104,.155,nose+.063,.16,.008,.03,-.123],
      [.128,.105,.151,nose+.035,.59,.005,.03,-.125],
      [.133,.106,.15,nose+.008,.95,.003,.03,-.126],
      [.138,.107,.15,nose-.018,1,.002,.03,-.128],
      [.143,.109,.15,nose-.048,.94,.001,.03,-.129],
      [.15,.11,.15,nose-.084,.8,0,.03,-.131],
      [.158,.111,.149,eye+(nose-eye)*.55,.65,0,.03,-.132],
      [.166,.111,.149,eye+.114,.53,0,.03,-.132],
      [.173,.11,.15,eye+.073,.43,0,.03,-.133],
      [.179,.11,.15,eye+.043,.35,0,.03,-.133],
      [.184,.109,.15,eye+.015,.29,0,.03,-.133],
      [.188,.109,.151,eye-.006,.25,0,.03,-.132],
      [.193,.109,.154,eye-.029,.2,0,.03,-.131],
      [.199,.109,.157,eye-.052,.15,0,.03,-.13],
      [.205,.109,.158,eye-.078,.1,0,.029,-.129],
      [.212,.109,.159,(eye-.08)*.69,.06,0,.029,-.128],
      [.225,.11,.156,.054,0,0,.028,-.124],
      [.239,.11,.151,.02,0,0,.028,-.118],
      [.256,.108,.146,.014,0,0,.024,-.111],
      [.287,.096,.126,.014,0,0,.019,-.088],
      [.32,.062,.088,.014,0,0,.02,-.054],
      [.338,.005,.025,.014,0,0,.019,.013]
    ];
    const positions=[],uv=[],triangles=[],colors=[];
    const gauss=(d,r)=>Math.exp(-((d/r)**2));
    const clamp=n=>Math.min(1,Math.max(0,n));
    function vertex(x,y,z,u,v,shade){
      positions.push(x,y,z);
      colors.push(shade,shade,shade);
      uv.push((tile%3+u)/3,1-(Math.floor(tile/3)+v)/2);
    }
    const front=64,N=front+30,panels=[],claimed=new Set();
    // Split UV islands at the temples and under the chin. Mapping the last
    // pixel column of the portrait all the way to the ears smears the skin.
    const addPanel=(a,b,c,zone)=>{
      triangles.push(a,b,c);
      if(zone)panels.push([triangles.length-3,zone]);
      else claimed.add(a).add(b).add(c);
    };
    for(const [j,[height,width,depth,v,tip,rise,side,rear]] of rows.entries()){
      for(let i=0;i<N;i++){
        const a=i<=front?Math.PI*(i/front-.5):Math.PI*(.5+(i-front)/(N-front));
        const sin=Math.sin(a),cos=Math.cos(a),q=Math.abs(sin);
        const x=sin*width*(1+(jaw-1)*clamp((.15-height)*18));
        const y=height+rise*q*q-.012*clamp(-cos)*gauss(height-.082,.043);
        const b=Math.abs(x),dx=b-eyeX;
        let z=side+cos*(cos>0?depth-side:side-rear);
        let shade=.8;
        if(cos>0){
          // Recessed sockets, projecting brows, lids, cheeks and nasolabial planes.
          const lid=gauss(dx,.021),orbit=gauss(dx,.028);
          const relief=orbit*(.008*gauss(y-.203,.011)-.012*gauss(y-.185,.016))
            +lid*(.006*gauss(y-.186,.007)+.003*gauss(y-.178,.003))
            +.012*gauss(b-.061,.036)*gauss(y-.154,.023)
            -.006*gauss(b-.062,.026)*gauss(y-.117,.021)
            -.004*gauss(b-.084,.019)*gauss(y-.192,.021);
          const noseRelief=tip*bridge*gauss(x,nostril*.69)
            +.014*gauss(b-nostril*.86,.009)*gauss(y-.132,.009)
            -.005*gauss(b-nostril*.68,.005)*gauss(y-.126,.004);
          const mouth=gauss(x,.042)*(.005*gauss(y-.09,.005)+.004*gauss(y-.1,.005)
            -.004*gauss(y-.095,.0028)-.003*gauss(y-.081,.004))
            -.003*gauss(b-.036,.006)*gauss(y-.095,.007);
          z+=relief+noseRelief+(mask?0:mouth)+.004*gauss(x,.043)*gauss(y-.063,.017);
          if(mask)z+=.006*gauss(y-.143,.051);
          if(beard)z+=.006*gauss(y-.071,.036)+.006*gauss(y-.108,.01);
          // Smooth contact shadow of the brim and soft falloff around the jaw.
          shade=(.56+.44*cos)*(1-.57*clamp((y-.198)/.04))*(.44+.56*clamp((height+chin-.035)/.032));
          if(y>.156)shade*=1-.63*clamp((q-.855)*8)*clamp((y-.156)/.04);
        }else{
          shade=.5-.39*clamp((y-.086)/.074);
        }
        const ratio=1.16-.37*gauss(y-.096,.029);
        const u=.5+.485*Math.tanh(ratio*a)/Math.tanh(ratio*Math.PI*27/64);
        vertex(x,y,z,u,v,shade);
        if(j){
          const k=j*N+i,l=j*N+(i+1)%N;
          const flank=i<5||i>=59;
          // A single continuous ring follows the hairline behind both ears.
          const zone=(j<=3||flank)?(mask||j>9?2:1):0;
          addPanel(k-N,l-N,l,zone);addPanel(k-N,l,k,zone);
        }
      }
    }
    // Visible ears on the three outfits without over-ear communications gear.
    if(!look.headset)for(const side of [-1,1]){
      const contours=[[.22,.002,.45],[.52,.009,.77],[.7,.006,.56],[.82,.012,.94],[1,.006,.67],[.91,-.012,.38]];
      const start=positions.length/3,steps=22;
      for(const [j,[radius,out,shade]] of contours.entries()){
        for(let i=0;i<steps;i++){
          const a=side*Math.PI*2*i/steps,h=radius*Math.sin(a),f=radius*Math.cos(a);
          vertex(side*(.108+out+.006*h-.008*f),.153+.038*h,.038+.023*f-.006*h+.35*out,
            .5+side*(.379+.047*f),.404-.085*h,shade*(side*h*.03+.92));
          const k=start+j*steps+i,l=start+j*steps+(i+1)%steps;
          if(j)triangles.push(k-steps,l,k,l,k-steps,l-steps);
          else if(i>0&&i<steps-1)triangles.push(start,k,k+1);
        }
      }
    }
    // Reuse a cheek or beard swatch at local scale, with a folded seam at
    // the back. Split vertices only at UV boundaries, keeping normals smooth.
    const skin=new T.BufferGeometry();
    skin.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    skin.setIndex(triangles);skin.computeVertexNormals();
    const normals=Array.from(skin.attributes.normal.array);
    const used=new Map();
    for(const [offset,zone] of panels)for(let t=offset;t<offset+3;t++){
      const k=triangles[t],id=k*3+zone;
      if(!used.has(id)){
        const x=positions[3*k],y=positions[3*k+1],z=positions[3*k+2];
        const hair=zone===2;
        const patch=hair&&!mask?(beard?tile:5):tile;
        // Keep the grain vertical on both sides. Under the chin, sample
        // skin from the outer cheek without projecting the eyes or mouth.
        const lateral=(.15-z)/.29;
        const mirror=t=>1-Math.abs(t%2-1);
        const u=hair?.021+.292*mirror(6*lateral+.6*y):.041+.139*lateral;
        const v=hair?.647+.331*mirror(9*y+.33*lateral):.345+.186*clamp((.172-y)/.235);
        const shade=hair?[.51,.34,.2,.11,.44][tile]:.34+.1*clamp((y-.02)/.11);
        let m=k;
        if(claimed.has(k)){
          m=positions.length/3;
          positions.push(x,y,z);
          normals.push(normals[k*3],normals[k*3+1],normals[k*3+2]);
        }
        claimed.add(k);used.set(id,m);
        colors[3*m]=colors[3*m+1]=colors[3*m+2]=shade;
        uv[m*2]=(patch%3+u)/3;
        uv[m*2+1]=1-(Math.floor(patch/3)+v)/2;
      }
      triangles[t]=used.get(id);
    }
    // Real curved eyelids close over the sockets. Draw only the head while
    // the eyes are open. Blinking doesn't introduce a new material or shader.
    const openCount=triangles.length,firstLid=positions.length;
    const offsets=[],lids=[];
    for(const direction of [-1,1]){
      const left=front/2+(direction<0?-16:3);
      for(let i=0;i<=13;i++){
        const column=left+i,arch=(i===0||i===13)?0:Math.sin(Math.PI*i/13)**.7;
        const top=.186+.008*arch,bottom=.185-.009*arch;
        const socket=26*N+column;
        for(let j=0;j<=5;j++){
          const f=j/5,y=top+(bottom-top)*f;
          // Sample the height of the actual eye surface from adjacent rings.
          let row=22;
          while(rows[row+1][0]<y)row++;
          const k=row*N+column,t=(y-rows[row][0])/(rows[row+1][0]-rows[row][0]);
          const z=positions[k*3+2]*(1-t)+positions[(k+N)*3+2]*t;
          const p=positions.length/3;
          const edge=j===5?.12:j===4?.54:.76;
          vertex(positions[socket*3],y,z+.0017+.0012*arch,.5+direction*(.245+.08*(i/13-.5)),eye+.094+f*.044,edge);
          offsets.push(top-y);lids.push(y);
          normals.push(normals[3*socket],normals[3*socket+1],normals[3*socket+2]);
          if(i&&j)triangles.push(p-7,p-6,p,p-7,p,p-1);
        }
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    geo.setIndex(triangles);
    const closedCount=triangles.length;
    geo.setDrawRange(0,openCount);
    geo.blink=amount=>{
      geo.drawRange.count=amount>0?closedCount:openCount;
      if(amount<=0)return;
      const coords=geo.attributes.position;
      for(let i=0;i<lids.length;i++)coords.array[firstLid+i*3+1]=lids[i]+offsets[i]*(1-amount);
      coords.updateRange.offset=firstLid;coords.updateRange.count=lids.length*3;
      coords.needsUpdate=true;
    };
    return geo;
  }
  function contactShadow(T){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
    const c=canvas.getContext('2d');
    for(const [x,y,a,b,opacity] of [[64,64,62,54,.58],[46,53,18,26,.88],[82,79,18,26,.88]]){
      const gr=c.createRadialGradient(0,0,.2,0,0,1);
      gr.addColorStop(0,'rgba(9,8,4,'+opacity+')');gr.addColorStop(1,'rgba(9,8,4,0)');
      c.save();c.translate(x,y);c.scale(a,b);c.fillStyle=gr;c.fillRect(-1,-1,2,2);c.restore();
    }
    return new T.CanvasTexture(canvas);
  }
  // One set per shop. Weapon materials belong to the shared arsenal cache.
  assets.createGuardKit=T=>{
    const mesh={shade:new T.PlaneGeometry(1.13,1.21)};
    const map=textile(T,assets.guardFabric),faceMap=textile(T,assets.guardPortraits),shadeMap=contactShadow(T);
    const uniform=new T.MeshStandardMaterial({vertexColors:true,map,roughness:.92});
    const trim=new T.MeshStandardMaterial({vertexColors:true,roughness:.77});
    const faceMaterial=new T.MeshStandardMaterial({map:faceMap,vertexColors:true,roughness:.78});
    const shade=new T.MeshBasicMaterial({map:shadeMap,depthWrite:false,transparent:true,polygonOffset:true,polygonOffsetFactor:-2});
    const down=new T.Vector3(0,-1,0);
    function create(post,model){
      const root=new T.Group(),rifle=post.type==='rifle';
      root.name='arsenal-guard-'+(post.index+1);
      const material=[uniform,trim],look=outfits[post.index];
      root.userData.guardLook=look.kit;
      function piece(name,parent=root){
        const dyed=name==='body'||name==='collar'||name==='upper'||name==='lower';
        const k=dyed?name+post.index:name;
        const m=new T.Mesh(mesh[k]??=unpack(T,name,dyed?look:null),material);
        m.name='guard-'+name;parent.add(m);m.receiveShadow=true;m.castShadow=true;
        return m;
      }
      const body=piece('body');
      if(look.kit!=='heavy'&&look.kit!=='scout')piece('collar',body);
      piece(look.kit,body);
      const shadow=new T.Mesh(mesh.shade,shade);
      shadow.rotation.x=-Math.PI/2;shadow.position.y=.008;root.add(shadow);
      const face=new T.Mesh(mesh['face'+post.index]??=sculptHead(T,look),faceMaterial);
      face.name='guard-face';face.receiveShadow=true;face.castShadow=true;
      const idleYaw=[.91,.73,1.01,.81,.94][post.index];
      const stance=[.32,.42,.51,.28,.39][post.index];
      body.rotation.y=.035*post.index-.11;
      body.scale.x=[1,.98,1.08,1.02,1.05][post.index];
      const head=new T.Group();head.name='guard-head';root.add(head);
      if(look.headset)piece('headset',head);
      head.add(face);head.scale.set(.838*look.scale,.889*look.scale,.86*look.scale);
      piece(look.hat,head);
      if(look.badge)piece('badge',head).position.set(...look.badge);
      const mount=new T.Group();mount.rotation.order='YXZ';root.add(mount);
      mount.position.set(-.148,1.49,.117);
      const scale=rifle?.66:1.0,reach=rifle?.661:.309;
      model.scale.setScalar(scale);model.rotation.set(0,Math.PI,0);model.position.set(0,0,reach*scale);
      mount.add(model);
      const magazine=model.getObjectByName('reloadArt');
      const muzzle=new T.Object3D(),eject=new T.Object3D();
      muzzle.position.z=-(rifle?.805:.309);eject.position.set(.047,.036,.012);model.add(muzzle,eject);
      const arms=[-1,1].map(side=>{
        const hand=piece('hand',mount);
        const shoulder=new T.Vector3(.222*side,1.427,.059);
        const grip=side<0?new T.Vector3(-.017,-.101,(reach-(rifle?.17:.131))*scale):
          new T.Vector3(.014,rifle?-.052:-.118,(reach+(rifle?.335:.155))*scale);
        hand.scale.x=-side;
        if(side>0)hand.rotation.z=-1.24;
        const upper=piece('upper');
        if(look.kit==='heavy')piece('pauldron',upper);
        return {hand,shoulder,grip,upper,lower:piece('lower'),side};
      });
      const wrist=new T.Vector3(),axis=new T.Vector3(),elbow=new T.Vector3(),line=new T.Vector3();
      function sleeve(part,start,end,length){
        part.position.copy(start);
        part.scale.y=line.subVectors(end,start).length()/length;
        part.quaternion.setFromUnitVectors(down,line.normalize());
      }
      let raise=0;
      function pose(g,now,reduced,dt){
        root.rotation.y=g.yaw;
        const t=now*1.5+post.index*2.7;
        const phase=(now+post.index*1.31)%(3.67+.29*post.index);
        face.geometry.blink(reduced?0:Math.max(0,Math.min(1,phase/.065,(.18-phase)/.096)));
        const reload=g.gun.reload?Math.sin(Math.PI*g.gun.reload/g.reloadSeconds):0;
        magazine.position.y=-reload*(rifle?.32:.18);
        magazine.rotation.x=reload*(rifle?.19:-.13);
        const kick=reduced?0:g.kick;
        const sway=reduced?0:Math.sin(t);
        raise=T.MathUtils.clamp(raise+(g.ready?1:-1)*(reduced?1:dt*7),0,1);
        const relaxed=1-raise;
        mount.rotation.set(g.pitch*raise+stance*relaxed-.05*kick+.14*reload,relaxed*(idleYaw+.028*sway),
          -.5*reload-relaxed*.13,'YXZ');
        mount.position.y=1.505-.076*relaxed-.13*reload+.005*sway;
        mount.position.z=.135+.125*relaxed-.035*kick;
        mount.position.x=-.148-relaxed*.072;
        head.rotation.y=-.12*raise+relaxed*(.27*Math.sin(t*.61)+.14);
        head.rotation.x=(g.ready?g.pitch*.5:.029)+reload*.3;
        head.position.x=-.057*raise;
        head.position.y=1.516-.018*raise+.003*sway;
        head.position.z=.023+.048*raise;
        for(const {hand,shoulder,grip,upper,lower,side} of arms){
          hand.position.copy(grip);
          if(side>0&&reload){
            hand.position.z-=reload*(rifle?.148:.02);
            hand.position.y-=reload*(rifle?.28:.19);
          }
          wrist.copy(hand.position).applyQuaternion(mount.quaternion).add(mount.position);
          const length=axis.subVectors(wrist,shoulder).length();axis.normalize();
          elbow.set(side*(side<0?.74:.31),-1,-.55);
          elbow.addScaledVector(axis,-axis.dot(elbow)).normalize()
            .multiplyScalar(Math.sqrt(Math.max(.004,.335**2-length**2*.25)))
            .addScaledVector(axis,length*.5).add(shoulder);
          sleeve(upper,shoulder,elbow,.31);sleeve(lower,elbow,wrist,.283);
        }
      }
      return {root,pose,muzzle,eject,mount};
    }
    function dispose(){
      Object.values(mesh).forEach(g=>g.dispose());for(const resource of [uniform,trim,shade,faceMaterial,map,faceMap,shadeMap])resource.dispose();
    }
    return {create,dispose};
  };
})();
