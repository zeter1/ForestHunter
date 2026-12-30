// Sites are placed before vegetation. A short local frame keeps paths, doors,
// footprints and GPS coordinates in agreement on every world seed.
(()=>{
  'use strict';
  const ns=ForestHunter.game;
  // Position, orientation (radians). Keep existing GPS numbers in the inner forest.
  const outerCamps=[[258,126,-.82],[-277,194,1.7],[224,-288,.96],[-165,-286,2.4]];
  const outerLookouts=[[322,-99,-.92],[-321,-114,2.21],[-12,309,-1.7],[75,-330,.63]];
  const outerCabins=[[-325,28,1.17],[305,277,-2.61],[-185,318,2.85],[344,-254,-1.24]];
  const logging=[[-241,-240,.3],[247,-37,-2.61],[-73,234,-1.2],[156,338,2.52]];
  const shore=ns.CFG.worldSize/2;
  const landings=[[shore-10,63,Math.PI/2],[-shore+10,-86,-Math.PI/2],
    [-76,shore-10,0],[158,-shore+10,Math.PI]];
  const outposts=[...outerCamps,...outerLookouts,...outerCabins,...logging,...landings];
  const camps=[[44,28,0],[-36,52,.78],[70,-44,2.83],[-64,-32,-1.02],...outerCamps];
  function siteSlope(x,z){
    let d=Infinity;
    for(const [a,b] of outposts)d=Math.min(d,Math.max(Math.abs(x-a),Math.abs(z-b)));
    const t=Math.max(0,Math.min(1,(d-26)/28));
    return t*t*(3-2*t);
  }
  const clearings=[[44,26,10],[-36,52,10],[70,-44,10],[-64,-32,10],
    [24,-76,6],[82,12,6],[-83,65,6],[58,-85,6],
    [-29,7,10],[14,56,10],[-87,-8,10],[91,-79,10],
    [29,-25,10],[-53,85,10],[96,46,10],[-39,-78,10],
    [-63,18,8],[66,67,8],[9,96,7],[-102,-63,8],
    [-11,-53,7],[105,-17,7],[-6,37,7],[4,-108,7]];
  function fieldReserved(x,z,extra=0){
    for(const [a,b] of outposts)if(Math.abs(x-a)<12+extra&&Math.abs(z-b)<12+extra)return true;
    for(const [a,b,r] of clearings)if(Math.abs(x-a)<r+extra&&Math.abs(z-b)<r+extra)return true;
    return false;
  }
  // One terrain-conforming batch for soft contact shadows and local ground detail.
  // Vertices are fixed except at a new crater. Removing a prop hides its own marks.
  function groundDetail(T,scene,groups,local,height){
    const c=document.createElement('canvas');c.width=c.height=512;
    const ctx=c.getContext('2d'),xyz=[],uv=[],ix=[],spans=new Map();
    const grad=ctx.createRadialGradient(128,128,0,128,128,122);
    grad.addColorStop(0,'rgba(9,7,5,.85)');grad.addColorStop(.4,'rgba(7,6,5,.6)');
    grad.addColorStop(.73,'rgba(9,7,5,.24)');grad.addColorStop(1,'rgba(10,9,7,0)');
    ctx.fillStyle=grad;ctx.fillRect(0,0,256,256);
    for(const s of [-1,1]){
      ctx.fillStyle='rgba(12,9,5,.82)';
      ctx.beginPath();ctx.ellipse(384+s*36,101,29,69,s*.24,0,Math.PI*2);ctx.fill();
      ctx.beginPath();ctx.ellipse(384+s*62,202,15,20,s*.23,0,Math.PI*2);ctx.fill();
    }
    let seed=341;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<196;i++){
      const oats=i>42;
      ctx.save();ctx.translate((oats?384:128)+(rand()-.5)*217,384+(rand()-.5)*216);
      ctx.rotate(rand()*Math.PI);
      const w=oats?2+rand():rand()*2.75,h=oats?3:2+rand()*11;
      ctx.fillStyle='rgba(21,14,9,.56)';ctx.fillRect(-w-1,-h+2,2*w+2,2*h);
      ctx.fillStyle=oats?rand()<.52?'#c79343':'#eec576':rand()<.57?'#79624b':'#c3a786';
      ctx.fillRect(-w,-h,2*w,2*h);ctx.restore();
    }
    for(const g of groups){
      const start=ix.length;
      function mark(x,z,w,d,tile=0,turn=0){
        const nx=Math.ceil(w*4.4),nz=Math.ceil(d*4.4),cs=Math.cos(turn),sn=Math.sin(turn);
        for(let i=0;i<=nz;i++)for(let j=0;j<=nx;j++){
          const a=j/nx,b=i/nz,l=(2*a-1)*w,h=(2*b-1)*d;
          const [px,pz]=local(g,x+l*cs+h*sn,z+h*cs-l*sn),q=xyz.length/3;
          xyz.push(px,height(px,pz)+.009,pz);
          uv.push(((tile%2)+.012+.976*a)*.5,1-((tile>>1)+.012+.976*b)*.5);
          if(i&&j)ix.push(q-nx-2,q-1,q,q,q-nx-1,q-nx-2);
        }
      }
      const kind=g.userData.field;
      if(kind==='well')continue;
      if(kind==='boat'){
        mark(0,0,1.08,2.77);mark(0,-.17,.73,2.03);
      }else if(kind==='gazebo'){
        mark(0,0,3.54,2.77);mark(0,0,2.96,2.25);mark(-1.16,1.83,.77,.71);mark(-1.08,2.19,1.013,.692,2);
        for(const s of [-1,1])for(const t of [-1,1])mark(s*1.87,t*1.34,.66,.68);
      }else if(kind==='bench'){
        mark(0,0,2.05,.83);mark(0,-.076,1.83,.613);
        for(const s of [-1,1])mark(s*.887,0,.446,.483);
        mark(-.714,.579,.759,.523,2);
      }else if(kind==='feeder'){
        mark(0,0,1.75,1.05);mark(-.24,.862,.77,.439,3);mark(.21,.785,.61,.391,3);
        for(let i=0;i<11;i++)mark((i%2?.103:-.103)+Math.sin(i*.516)*.226,1.02+i*.378,.132,.179,1,(rand()-.5)*.81);
      }else if(kind==='tower'){
        mark(0,0,2.48,2.66);
        for(const s of [-1,1])for(const t of [-1,1])mark(s*1.381,t*1.381,.577,.54);
      }else if(kind==='tent'){
        mark(0,0,3.257,3.162);
        for(const s of [-1,1])mark(s*1.589,0,.666,2.992);
        mark(.76,2.021,.759,.429);
      }else if(kind==='car'||kind==='tractor'||kind==='logs'){
        mark(0,0,2.33,3.38);mark(0,0,1.864,2.991);
        for(const s of [-1,1])for(const t of [-1,1])mark(s*.949,t*1.052,.641,.887);
        if(kind==='logs')for(let j=0;j<3;j++)mark(.874*j-.821,1.761,.911,.665,2);
      }else if(kind==='campfire'){
        mark(0,0,1.35,1.251);mark(0,0,1.126,1.213);
      }else if(kind==='fence'){
        for(let j=-3;j<=3;j++)if(j)mark(j,0,.382,.37);
      }else{
        const r=g.userData.extent;
        mark(0,0,r*1.582+.15,r*1.423+.11);
        if(kind==='camera'||kind==='salt')mark(0,0,.716,.744);
      }
      spans.set(g,[start,ix.length]);
    }
    const geometry=new T.BufferGeometry(),pos=new T.Float32BufferAttribute(xyz,3);
    geometry.setAttribute('position',pos);geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(ix);
    const map=new T.CanvasTexture(c);map.encoding=T.sRGBEncoding;map.anisotropy=4;
    const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({map,transparent:true,opacity:.66,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
    mesh.name='field-ground-detail';mesh.raycast=()=>{};mesh.renderOrder=-2;scene.add(mesh);
    return {
      remove(g){
        const range=spans.get(g);
        if(!range)return;
        geometry.index.array.fill(0,...range);geometry.index.needsUpdate=true;spans.delete(g);
      },
      settle(x,z,r){
        let changed=false;
        for(let i=0;i<pos.count;i++)if(Math.abs(pos.getX(i)-x)<r&&Math.abs(pos.getZ(i)-z)<r){
          pos.setY(i,height(pos.getX(i),pos.getZ(i))+.009);changed=true;
        }
        if(changed)pos.needsUpdate=true;
      }
    };
  }
  // One private, indexed mesh per destroyed prop. Only position and normal data
  // move during flight. The original model remains shared by the intact copies.
  function collapse(T,scene,g,height,impact,direction,material,reduced){
    const source=g.children[0].geometry,geometry=source.clone();
    const mesh=new T.Mesh(geometry,material),at=source.attributes,buf=geometry.attributes;
    const kind=g.userData.field,tower=kind==='tower',sections=source.userData.sections;
    mesh.name='field-fallen-'+kind;mesh.position.copy(g.position);mesh.rotation.y=g.rotation.y;
    mesh.receiveShadow=true;mesh.raycast=()=>{};mesh.frustumCulled=false;scene.add(mesh);
    // The below-ground shaft and its mortar are never ejected.
    geometry.setDrawRange(sections[0].index,geometry.index.count-sections[0].index);
    buf.flutter.array.fill(0);buf.snowExposure.array.fill(1);
    const v=new T.Vector3(),turn=new T.Quaternion(),offset=new T.Vector3(),m=new T.Matrix4();
    const c=Math.cos(g.rotation.y),s=Math.sin(g.rotation.y);
    const hit=impact.clone().sub(g.position).applyAxisAngle(T.Object3D.DefaultUp,-g.rotation.y);
    const dir=direction?direction.clone().applyAxisAngle(T.Object3D.DefaultUp,-g.rotation.y):new T.Vector3();
    const blast=!tower||!!direction;
    const parts=[];
    // Canvas crumples as the poles let go. Use the same final vertex heights
    // for the landing test and for the last frame of the animation.
    const fold=(x,y,z)=>.21*y+.043*Math.sin(10*x+3*z)+.039*Math.cos(8*z);
    for(const [i,piece] of sections.entries()){
      const {first:start,mode}=piece,end=sections[i+1]?.first??at.position.count;
      if(mode==='fixed'||start===end)continue;
      const bounds=new T.Box3();
      for(let j=start;j<end;j++)bounds.expandByPoint(v.fromBufferAttribute(at.position,j));
      const centre=bounds.getCenter(new T.Vector3());
      const noise=Math.sin(17*i+hit.x*.83-hit.z*.73);
      const heavy=mode==='stone'||mode==='chassis'||mode==='hood';
      const wheel=mode==='wheel',light=mode==='loose',log=mode==='log',cloth=mode==='canvas';
      const dist=centre.distanceTo(hit);
      const kick=blast?(heavy?.15:light?1.42:wheel?.72:.46)*(.86+.22*noise)/(1+.42*dist):0;
      const yaw=noise*(tower?.59:mode==='chassis'?.049:log?.21:wheel?.47:mode==='roof'?.29:.375);
      const rest=new T.Quaternion().setFromEuler(new T.Euler(piece.pitch,yaw,piece.roll,'YXZ'));
      const x=centre.x+piece.x+kick*(dir.x+.72*(centre.x-hit.x));
      const z=centre.z+piece.z+kick*(dir.z+.72*(centre.z-hit.z));
      let y=-Infinity;
      for(let j=start;j<end;j++){
        v.fromBufferAttribute(at.position,j);
        if(blast){
          // Local heat staining, strongest on faces close to the impact point.
          const f=.968-(mode==='stone'?.385:.64)*Math.max(0,1-v.distanceTo(hit)*.543);
          buf.color.setXYZ(j,at.color.getX(j)*f,at.color.getY(j)*f,at.color.getZ(j)*f);
        }
        v.sub(centre).applyQuaternion(rest);
        if(cloth)v.y=fold(v.x,v.y,v.z);
        const px=g.position.x+c*(x+v.x)+s*(z+v.z),pz=g.position.z+c*(z+v.z)-s*(x+v.x);
        y=Math.max(y,height(px,pz)-g.position.y-v.y);
      }
      // Heavy pieces touch the terrain. Roof panels, gates and the engine
      // settle on the lower timbers or chassis instead of all lying flush.
      if(tower)y+=(centre.y>5.3?.174:centre.y>3?.07:.009)+.029*(i%4);
      else if(mode==='hood')y+=kind==='tractor'?.317:.254;
      else if(mode==='roof')y+=kind==='well'?.025:.083;
      else if(mode==='frame'||mode==='panel')y+=.041+.045*(1+noise);
      else if(log)y+=.038*(1+noise)*Math.min(1,centre.y);
      const lift=kick*(heavy?.73:wheel?1.79:2.33),dy=centre.y-y;
      const fall=(lift+Math.sqrt(lift*lift+19.62*Math.max(.04,dy)))/9.81;
      parts.push({start,end,centre,rest,x,y,z,fall,lift,wheel,cloth,delay:piece.delay+.046*(.5+.5*noise),
        bounce:heavy?.024:wheel?.198:light?.151:.082});
    }
    let elapsed=0;
    const spin=new T.Quaternion(),axle=new T.Vector3(1,0,0);
    function advance(dt){
      elapsed+=dt;
      let done=true;
      for(const b of parts){
        if(b.done)continue;
        const age=Math.max(0,elapsed-b.delay),t=Math.min(1,age/b.fall),after=Math.max(0,age-b.fall);
        const land=Math.min(1,after/(b.wheel?.48:.26)),hop=b.bounce*Math.sin(land*Math.PI)*(1-land);
        if(land<1)done=false;else b.done=true;
        const u=t*(b.wheel?.76:.91)+(b.wheel?.24:.09)*land*(2-land);
        turn.identity().slerp(b.rest,Math.min(1,t*t*(3-2*t)-hop));
        if(b.wheel)turn.multiply(spin.setFromAxisAngle(axle,Math.sign(b.x-b.centre.x)*u*2*Math.PI));
        const rise=b.lift*b.fall*t*(1-t);
        offset.set(b.centre.x+(b.x-b.centre.x)*u,b.centre.y+(b.y-b.centre.y)*t*t+rise+hop,b.centre.z+(b.z-b.centre.z)*u);
        const cy=offset.y;
        offset.sub(v.copy(b.centre).applyQuaternion(turn));
        m.makeRotationFromQuaternion(turn).setPosition(offset);
        for(let j=b.start;j<b.end;j++){
          v.fromBufferAttribute(at.position,j).applyMatrix4(m);
          if(b.cloth)v.y+=t*t*(fold(v.x-b.x,v.y-cy,v.z-b.z)+cy-v.y);
          buf.position.setXYZ(j,v.x,v.y,v.z);
          v.fromBufferAttribute(at.normal,j).applyQuaternion(turn);buf.normal.setXYZ(j,v.x,v.y,v.z);
        }
      }
      buf.position.needsUpdate=buf.normal.needsUpdate=true;
      if(done){
        if(parts.some(b=>b.cloth))geometry.computeVertexNormals();
        geometry.computeBoundingBox();geometry.computeBoundingSphere();
        mesh.frustumCulled=true;mesh.updateMatrix();mesh.matrixAutoUpdate=false;
      }
      return done;
    }
    if(reduced)advance(Infinity);
    return {mesh,advance};
  }
  function wellWater(T,clock){
    const geometry=new T.CircleGeometry(.758,48);
    geometry.rotateX(-Math.PI/2);
    const material=new T.ShaderMaterial({
      uniforms:{clock},
      vertexShader:`
        varying vec3 eye;
        varying vec2 coord;
        void main(){
          coord=position.xz;
          vec4 p=modelMatrix*vec4(position,1.);
          eye=cameraPosition-p.xyz;
          gl_Position=projectionMatrix*viewMatrix*p;
        }`,
      fragmentShader:`
        uniform float clock;
        varying vec3 eye;
        varying vec2 coord;
        void main(){
          float t=clock*.93,d=length(coord);
          vec2 p=coord*24.;
          vec2 wave=vec2(sin(p.x*.87+p.y+t),cos(p.y*1.72-t*1.16+sin(p.x*.82)));
          wave+=.45*vec2(cos(p.y*2.7+t),sin(p.x*3.1+p.y*.92+t*.79));
          vec3 n=normalize(vec3(wave.x*.022,1.,wave.y*.037));
          vec3 r=reflect(-normalize(eye),n);
          vec2 q=coord+r.xz/max(.09,r.y)*.71;
          float sky=1.-smoothstep(.28,.83,length(q));
          float edge=1.-smoothstep(.44,.67,d);
          float glint=pow(max(0.,dot(r,normalize(vec3(-.48,.86,.27)))),42.);
          float ring=fract(d*2.26-t*.47);
          float ripple=smoothstep(.943,.99,ring)*edge;
          vec3 col=mix(vec3(.013,.032,.031),vec3(.054,.12,.124),.52+.16*wave.x);
          col+=vec3(.054,.094,.132)*sky+.019*wave.y*vec3(.52,.75,.91);
          col=(col+vec3(.061,.116,.147)*glint)*(.17+.83*edge)+ripple*vec3(.025,.037,.042);
          gl_FragColor=vec4(max(vec3(.006),col),1.);
          #include <tonemapping_fragment>
          #include <encodings_fragment>
        }`
    });
    return ()=>{const mesh=new T.Mesh(geometry,material);mesh.name='well-water';mesh.position.y=-.395;return mesh;};
  }
  function createFieldSites({T,scene,groundHeight,openShaft,structureBoxes,registerShootableProp,registerPropMesh,campfires,reserved}){
    const kit=ForestHunter.assets.fieldKit(T),groups=[],towers=[],feeders=[],marks=[],flares=[];
    const falling=[],wrecks=[];
    const wells=new Map(),clock={value:0},water=wellWater(T,clock);
    const units=[],interiors=[],tmp=new T.Raycaster();
    let x0=0,z0=0,angle=0;
    const turn=(x,z,a)=>{x0=x;z0=z;angle=a;};
    function world(x,z){return [x0+x*Math.cos(angle)+z*Math.sin(angle),z0+z*Math.cos(angle)-x*Math.sin(angle)];}
    function trail(x,z,r,strength=1){marks.push([...world(x,z),r,strength]);}
    function local(g,x,z){
      const a=g.rotation.y;
      return [g.position.x+x*Math.cos(a)+z*Math.sin(a),g.position.z+z*Math.cos(a)-x*Math.sin(a)];
    }
    function circle(g,x,z,r,h=2.35){
      const [a,b]=local(g,x,z);
      structureBoxes.push({x:a,z:b,r,h,impact:g.userData.receiver});
    }
    // Walls are continuous boxes in the building's rotated coordinates.
    // The circumscribed radius is used only for the coarse spatial index.
    function wall(g,x,z,w,d){
      const [a,b]=local(g,x,z);
      structureBoxes.push({x:a,z:b,r:Math.hypot(w,d)*.5,impact:g.userData.receiver,
        wall:{c:Math.cos(g.rotation.y),s:Math.sin(g.rotation.y),
          min:{x:-w*.5,z:-d*.5},max:{x:w*.5,z:d*.5}}});
    }
    function row(g,x,z,endX,endZ,r,h){
      const n=Math.max(1,Math.ceil(Math.hypot(endX-x,endZ-z)/(1.46*r)));
      for(let i=0;i<=n;i++)circle(g,x+(endX-x)*i/n,z+(endZ-z)*i/n,r,h);
    }
    function place(kind,x,z,yaw=0,v=0){
      const [wx,wz]=world(x,z),red=kind==='barrel'&&v===1;
      if(reserved(wx,wz,4))throw Error('Field site in protected approach');
      const g=kit.model(kind,v,red),main=g.children[0],box=main.geometry.boundingBox;
      g.name='forest-prop-'+kind;g.rotation.y=angle+yaw;
      g.position.set(wx,groundHeight(wx,wz)-(kind==='boat'?.048:0),wz);
      scene.add(g);groups.push(g);
      const info=g.userData;
      info.field=kind;
      if(['cabin','ruin','warehouse','dugout','woodshed','hide','gazebo','tower','pallet'].includes(kind))
        interiors.push({g,kind,c:Math.cos(g.rotation.y),s:Math.sin(g.rotation.y)});
      const r=Math.max(Math.abs(box.min.x),box.max.x,Math.abs(box.min.z),box.max.z);
      info.extent=r;info.large=r>1.17||kind==='tower';
      info.receiver={group:g,slack:2*r+1};
      if(red){
        const prop={mesh:g,hp:95,maxHp:95,exploded:false,position:new T.Vector3(wx,g.position.y+.45,wz)};
        main.userData.prop=prop;registerPropMesh(main);registerShootableProp(prop);
      }else if(kind!=='campfire'&&kind!=='pallet'){
        info.breakable=true;
        const bounds=box.clone().applyMatrix4(new T.Matrix4().makeRotationY(g.rotation.y)).translate(g.position);
        if(kind==='tower'){bounds.expandByScalar(.61);g.rotation.order='YXZ';}
        units.push({g,bounds});
      }
      const roof=(w,d,h,rise=0)=>{info.roof=[w,d,h,rise];};
      switch(kind){
        case 'gazebo':
          roof(2.47,1.984,2.43,1.25);
          wall(g,0,-1.32,3.98,.193);
          wall(g,1.868,0,.236,2.918);
          circle(g,-1.87,1.34,.54);circle(g,-1.17,1.83,.51);wall(g,-1.21,-.19,1.11,2.07);circle(g,.96,-.83,.74);break;
        case 'tent':
          roof(1.72,1.74,.34,2.04);
          wall(g,0,0,3.44,3.679);
          break;
        case 'feeder':circle(g,-.54,0,.689);circle(g,.54,0,.689);
          feeders.push({g,point:local(g,0,1.9)});break;
        case 'tower':
          roof(1.29,1.28,5.38,.55);
          for(const s of [-1,1])for(const t of [-1,1])circle(g,s*1.314,t*1.314,.403,3.15);
          circle(g,0,2,.579);towers.push({g,deck:3.12,entry:local(g,0,3.015),
            supports:structureBoxes.filter(b=>b.impact===info.receiver),hp:100,nextHit:0});break;
        case 'cabin':case 'ruin':case 'warehouse':
          if(kind!=='ruin')roof(2.5,2,2.49,.87);
          wall(g,0,-1.64,4.562,.236);
          for(const s of [-1,1]){
            wall(g,s*2.14,0,.239,3.56);
            wall(g,s*1.402,1.696,1.661,.386);
          }
          if(kind==='cabin'){
            wall(g,-1.364,-.88,.75,.874);wall(g,.994,-.955,1.497,.726);
          }else if(kind==='warehouse')wall(g,0,-1.184,3.856,.703);
          else wall(g,-1.338,-.731,.922,.663);
          break;
        case 'dugout':case 'hide':case 'woodshed':
          roof(1.615,1.22,2.25);
          if(kind!=='hide')wall(g,0,-1.182,3.17,.23);
          for(const s of [-1,1]){
            if(kind==='hide')wall(g,s*1.064,-1.182,1.004,.244);
            wall(g,s*1.501,0,.241,2.479);
            if(kind==='dugout'){
              wall(g,s*2.134,0,1.034,3.194);
              wall(g,s*1.06,1.229,.956,.258);
            }
          }
          if(kind==='woodshed')row(g,-1.01,0,1.01,0,.914);
          if(kind==='hide')wall(g,0,1.18,3.108,.238);
          break;
        case 'well':
          circle(g,0,0,1.049);
          wells.set(g,openShaft(wx,wz));g.add(water());break;
        case 'boat':
          row(g,0,-1.28,0,.82,.745,.84);
          circle(g,0,-1.84,.51,.89);circle(g,0,1.46,.54,.91);circle(g,0,2.01,.31,1.06);
          break;
        case 'camera':circle(g,0,0,.588);break;
        case 'salt':case 'sign':circle(g,0,0,.371);break;
        case 'logs':case 'tractor':case 'car':row(g,0,-1.03,0,1.03,1.29);break;
        case 'fence':for(const s of [-1,1])row(g,s*.97,.04,s*3,.04,.32);break;
      }
      marks.push([wx,wz,Math.max(.58,r*(kind==='tent'?.83:1.04)),.86]);
      return g;
    }
    function flameTexture(){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
      const c=canvas.getContext('2d');
      c.globalCompositeOperation='lighter';
      for(let i=0;i<14;i++){
        c.save();c.translate(64+Math.sin(i*17)*41,116);c.rotate(Math.sin(i*43)*.23);c.scale(9+i%4*3,29+(i*19)%72);
        const grad=c.createRadialGradient(0,-.17,.02,0,-.4,.69);
        grad.addColorStop(0,'rgba(255,201,76,.97)');grad.addColorStop(.51,'rgba(235,68,7,.61)');grad.addColorStop(1,'rgba(180,20,0,0)');
        c.fillStyle=grad;c.beginPath();c.moveTo(-1,0);c.bezierCurveTo(-.87,-.57,.14,-.38,.164,-1.12);c.bezierCurveTo(.8,-.726,1,-.38,1,0);c.fill();c.restore();
      }
      return new T.CanvasTexture(canvas);
    }
    const fireMaterial=new T.SpriteMaterial({map:flameTexture(),transparent:true,depthWrite:false,blending:T.AdditiveBlending});
    camps.forEach(([x,z,yaw],i)=>{
      turn(x,z,yaw);
      const cf=place('campfire',0,0);
      const glow=new T.PointLight(0xff8a38,1.9,9),flame=new T.Sprite(fireMaterial);
      glow.visible=i<4;
      glow.position.y=.56;flame.position.y=.364;flame.scale.set(.673,.56,1);
      cf.add(glow,flame);campfires.push(cf);flares.push({flame,glow});
      const sign=i%2?-1:1;
      place('tent',sign*(i===0?6.48:4.88),i===0?-4.63:-3.03,-.959*sign+i*.067,i);
      place('gazebo',(i===0?-4.593:-3.94)*sign,i===0?-5.283:-4.173,1.235*sign-i*.077,i%2);
      place('bench',sign*2.677,i===0?1.591:1.9,-.69*sign,i%3);
      if(i!==2)place('crate',-6.914*sign,-6.733,.25,i%2);
      else place('tools',5.75,.41,.3);
      trail(0,-.9,1.87,.88);trail(.04,1.57,1.237,.53);
      trail(sign*2.07,1.817,1.04,.81);trail(sign*6,-3.18,1.55,.93);
    });
    for(const [i,[x,z]] of clearings.slice(4,8).entries()){
      turn(x,z,i*1.62);place('tent',0,0,-.19,i);place(i%2?'crate':'sign',-2.95,1.14,.6,1);trail(-.5,2.45,1.78);
    }
    function lookout(x,z,yaw){
      turn(x,z,yaw);
      place('tower',4.847,-5.867,.061);const feeder=place('feeder',-2.82,1.537,.731);
      place('camera',3.328,4.557,-1.34);place('salt',-5.07,-.22,.18);
      trail(-2.39,2.27,1.984);
      for(let j=0;j<10;j++)marks.push([...local(feeder,0,.92+j*.382),.736,.91]);
    }
    for(const [i,[x,z]] of clearings.slice(8,12).entries())lookout(x,z,[1.34,-2.66,1.8,-1.31][i]);
    for(const site of outerLookouts)lookout(...site);
    for(const [i,[x,z]] of clearings.slice(12,16).entries()){
      turn(x,z,[0,.914,-.95,2.937][i]);
      place(i%2?'car':'tractor',-5.17,.183,1.122);place('logs',-2.047,-2.14,1.215);
      place('pallet',3.75,1.893);
      place('barrel',3.261,1.511,0,1);place('barrel',4.18,1.69);
      place('crate',3.946,2.434,-.344,1);place('tools',5.128,1.644);
      place('sign',2.45,-4.531,-.53);
      for(const s of [-1,1])for(let j=-13;j<=13;j++)trail(1.08+s*.731+.27*Math.sin(j*.19),j*.6,.68,.982);
    }
    for(const [i,[x,z]] of clearings.slice(16).entries()){
      turn(x,z,[.04,-1.843,2.976,.351,.024,-.628,3.1,-.038][i]);
      const name=['cabin','ruin','warehouse','dugout','woodshed','hide','cabin','warehouse'][i];
      place(name,0,0);
      if(i%2===0||i===1||i===3)place('well',-4.432,2.187);
      if(i%2)place('fence',3.62,3.095,-.34);
      if(name==='warehouse'||name==='woodshed'){
        place('barrel',3.41,-.46,0,1);place('crate',3.564,.54,.15,i%2);
      }
      if(name==='cabin')place('bench',3.941,.58,-1.31,2);
      trail(0,2.426,2.363);trail(.327,4.123,1.51,.63);
    }
    for(const [x,z,yaw] of outerCabins){
      turn(x,z,yaw);
      place('cabin',0,0);place('bench',3.941,.58,-1.31);
      place('well',-4.432,2.187);place('crate',3.41,-.46,.5);
      trail(0,2.426,2.363);trail(.327,4.123,1.51,.63);
    }
    for(const [i,[x,z,yaw]] of logging.entries()){
      turn(x,z,yaw);
      place(['woodshed','ruin','dugout','warehouse'][i],-4,-3,.18);
      place(i%2?'car':'tractor',4,1,-.38);
      place('logs',1,-5,1.28);place('tools',2.08,1.23,.84);
      place('pallet',-4,2);place('crate',-6,2.74,.19);place('sign',4.38,5.22,.3);
      for(let s=-6;s<=8;s++)trail(-.41+.28*Math.sin(s*.43),s,.95,.8);
    }
    // Pull each boat just above the waterline. Pick the flattest length
    // of sand so the keel rests on the bank in summer and winter alike.
    for(const [i,[x,z,yaw]] of landings.entries()){
      turn(x,z,yaw);
      place('gazebo',0,0);place('crate',3.24,.5,.18,1);
      place('bench',-3.72,1.5,-.4);place('tools',-2.85,2.36);
      place('sign',4.51,3.54,.72);place('tent',-5.8,-4.33,.81,i);
      for(let d=0;d<10;d++)trail(.27*Math.sin(d),d,1.13,.83);
      for(const [j,along] of [0,-210,218].entries()){
        let best=Infinity,bx,bz;
        for(let a=along-8;a<=along+8;a++)for(let d=16;d<=29;d+=.5){
          const h=groundHeight(...world(a,d));
          if(h<=ns.SEA_LEVEL+.04)continue;
          const score=Math.abs(h-ns.SEA_LEVEL-.16)+.005*Math.abs(a-along)+
            Math.abs(h-groundHeight(...world(a+2,d)))+Math.abs(h-groundHeight(...world(a-2,d)));
          if(score<best){best=score;bx=a;bz=d;}
        }
        if(!Number.isFinite(best))throw Error('Missing boat landing');
        place('boat',bx,bz,(i%2?-1:1)*Math.PI/2,(i+j)%2);
        place('crate',bx-2.9,bz-2.42,-.22,1);
      }
    }
    // Same physical meshes for projectiles at all settings. Skip full triangle
    // tests until the finite ray actually reaches the object's world bounds.
    // Inside rotated footprints, prevent head clipping and traps buried in timber floors.
    function ceiling(p){
      for(const {g,kind,c,s} of interiors){
        if(!g.parent||!g.userData.roof)continue;
        const x=p.x-g.position.x,z=p.z-g.position.z;
        if(Math.abs(x)>4||Math.abs(z)>4)continue;
        const [w,d,y]=g.userData.roof;
        if(Math.abs(x*c-z*s)<=w+.09&&Math.abs(z*c+x*s)<=d+.09)
          return g.position.y+(kind==='tower'?2.78:y-.291);
      }
      return Infinity;
    }
    function onBoards(p,r){
      for(const {g,kind,c,s} of interiors){
        if(!g.parent)continue;
        const a=p.x-g.position.x,b=p.z-g.position.z;
        if(Math.abs(a)>4||Math.abs(b)>4)continue;
        const x=Math.abs(a*c-b*s)-r,z=b*c+a*s;
        if(kind==='pallet'&&x<1.1&&Math.abs(z)<.86+r)return true;
        if(kind==='gazebo'&&x<1.98&&Math.abs(z)<1.49+r)return true;
        if((kind==='cabin'||kind==='warehouse'||kind==='ruin')&&
          ((x<2.17&&Math.abs(z)<1.71+r)||(x<1.09&&Math.abs(z-2.04)<.41+r)))return true;
      }
      return false;
    }
    const contacts=groundDetail(T,scene,groups,local,groundHeight);
    const hitPoint=new T.Vector3();
    function hit(ray,range,ignore){
      tmp.ray.copy(ray);tmp.near=0;tmp.far=range;
      let first=null;
      for(const {g,bounds} of units){
        if(!g.parent||g.userData.receiver===ignore)continue;
        if(tmp.far<3&&(Math.abs(g.position.x-ray.origin.x)>g.userData.extent*1.5+tmp.far+1||
          Math.abs(g.position.z-ray.origin.z)>g.userData.extent*1.5+tmp.far+1))continue;
        if(!bounds.containsPoint(ray.origin)&&(!ray.intersectBox(bounds,hitPoint)||ray.origin.distanceToSquared(hitPoint)>tmp.far*tmp.far))continue;
        const h=tmp.intersectObject(g.children[0],false)[0];
        if(h&&(!first||h.distance<tmp.far)){tmp.far=h.distance;first={hit:h,receiver:g.userData.receiver};}
      }
      return first;
    }
    function detail(x,z,quality,level){
      // Only four camp lights enter the shader, even on an eight-camp island.
      // Each pair is hundreds of metres apart, far beyond the glow radius.
      for(let i=0;i<4;i++){
        const a=campfires[i].position,b=campfires[i+4].position;
        const inner=(a.x-x)**2+(a.z-z)**2<=(b.x-x)**2+(b.z-z)**2;
        flares[i].glow.visible=inner;flares[i+4].glow.visible=!inner;
      }
      const range=level>1?12:quality==='low'?16:quality==='medium'||level?25:42;
      for(const mesh of wrecks){
        const d=(mesh.position.x-x)**2+(mesh.position.z-z)**2;
        mesh.castShadow=d<range*range;
        mesh.visible=d<Math.max(48,range*2.5)**2;
      }
      for(const g of groups){
        if(!g.parent)continue;
        const d=(g.position.x-x)**2+(g.position.z-z)**2;
        const mesh=g.children[0],trim=g.children[1];
        mesh.castShadow=d<range*range;
        if(trim?.isMesh)trim.visible=d<(range+(trim.visible?3:0))**2;
        if(g.userData.field==='well')g.children[g.children.length-1].visible=d<11*11;
      }
    }
    function fire(t){
      for(const {flame,glow} of flares){
        glow.intensity=1.86+Math.sin(8*t)*.46+Math.sin(13*t)*.32;
        flame.scale.set(.642+.047*Math.sin(5.1*t),.543+.097*Math.sin(9*t),1);
        flame.updateMatrix();
      }
    }
    return {towers,feeders,hit,detail,fire,ceiling,onBoards,atlas:kit.base.map,settle:contacts.settle,
      wind(dt,speed){
        clock.value+=dt;kit.wind(dt,speed);
        for(let i=falling.length-1;i>=0;i--)if(falling[i](dt))falling.splice(i,1);
      },
      remove(g,point,direction,reduced){
        if(wells.has(g)){wells.get(g)();wells.delete(g);}
        const {mesh,advance}=collapse(T,scene,g,groundHeight,point,direction,g.userData.field==='boat'?g.children[0].material:kit.base,reduced);
        wrecks.push(mesh);
        if(!reduced)falling.push(advance);
        contacts.remove(g);
      },
      atWell(x,z,radius=1.27){
        for(const g of wells.keys())if((x-g.position.x)**2+(z-g.position.z)**2<radius*radius)return g;
        return null;
      },
      pickup:kind=>kit.model(kind),
      dress(habitat,plant){
        for(const [x,z,r,a] of marks)habitat.trample(x,z,r,a);
        for(const g of groups){
          const kind=g.userData.field;
          if(kind==='feeder')plant('mossRock',...local(g,-1.79,-1.33),1.85,1.53);
          if(kind==='gazebo')plant('spruce',...local(g,-4.41,-.94),1.944,.81);
          if(['gazebo','camera','cabin','logs','feeder','tent','tractor'].includes(kind)){
            const r=g.userData.extent;
            plant('bilberry',...local(g,-r-.28,.39),1.124,.71);
            plant('lingonberry',...local(g,-r-.34,1.038),1.023,.813);
            plant('juniper',...local(g,-r-.679,-.68),.98,2.18);
          }
        }
      }};
  }
  // Share the placement anchors, including the actual shore and logging sites.
  ns.stashSites={landings,logging:[...logging,...clearings.slice(12,16)],all:[...outposts,...clearings]};
  Object.assign(ns,{fieldReserved,siteSlope,createFieldSites});
})();
