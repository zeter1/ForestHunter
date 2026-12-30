// «Секач». Weapon local +Y follows the cutting edge, +Z is the engraved face.
// The hand rides the hilt. Only the cloth stretches between wrist and offscreen elbow.
(()=>{
  'use strict';
  const ns=ForestHunter.assets;
  let atlas;
  ns.createSekach=(T,{field,arm,batch,firstPerson})=>{
    if(!atlas){
      atlas=new T.TextureLoader().load(ns.sekachFinish);
      atlas.encoding=T.sRGBEncoding;atlas.anisotropy=4;atlas.forestSharedSurface=true;
    }
    const project=(geometry,coords)=>{
      const {uv,position:p}=geometry.attributes;
      for(let i=0;i<p.count;i++)uv.setXY(i,...coords(p.getX(i),p.getY(i),uv.getX(i),uv.getY(i)));
      return geometry;
    };
    const v=(...a)=>new T.Vector3(...a);
    const metal=(name,color,roughness,metalness,map=null)=>{
      const m=new T.MeshStandardMaterial({color,map,roughness,metalness,side:T.DoubleSide});
      m.name='sekach-'+name;m.userData.ownFinish=true;return m;
    };
    const steel=metal('steel',0xd6e0e8,.34,.29,atlas);
    const coin=metal('coin',0xc7b598,.49,.19,atlas);
    const hide=metal('leather',0xe5ac85,.74,.02,atlas);
    steel.bumpMap=coin.bumpMap=hide.bumpMap=atlas;
    steel.bumpScale=.00033;coin.bumpScale=.0018;hide.bumpScale=.00065;
    const bright=metal('bevel',0xb7c2ce,.24,.53);
    const ox=metal('guard',0xe8e8ec,.39,.33,atlas);
    const brass=metal('brass',0x925420,.32,.55);
    const gold=metal('inlay',0xc0822d,.31,.51);
    const black=metal('groove',0x020304,.65,.16);
    // Use the lit metal as a base for moving, brushed highlights. Night stays dark.
    steel.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <tonemapping_fragment>',
        'vec3 reflected = reflect(-normalize(vViewPosition),normal);\n'+
        'float ribbon = smoothstep(0.35,1.0,cos(5.2*reflected.y + 1.65*reflected.x));\n'+
        'float rim = pow(1.0 - abs(dot(normal,normalize(vViewPosition))), 2.0);\n'+
        'gl_FragColor.rgb *= 2.12 + ribbon * 1.35 + 1.7 * rim;\n'+
        '#include <tonemapping_fragment>');
    };
    const wood=metal('walnut',0xaa907d,.58,.06,atlas);
    // Rims are blue-black in shadow. Broken bands of reflected sky follow the bevel.
    for(const m of [bright,brass,gold])m.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <tonemapping_fragment>',
        'vec3 reflected = reflect(-normalize(vViewPosition),normal);\n'+
        'float line = sin(reflected.x*6.4 + reflected.y*4.2 + 0.8*reflected.z);\n'+
        'gl_FragColor.rgb *= 0.61 + 0.63*smoothstep(-0.65,0.65,line) + 1.1*pow(max(line,0.0),18.0);\n'+
        '#include <tonemapping_fragment>');
    };
    const ivory=metal('tusk',0x8c704a,.52,.06);
    const iron=new T.Group(),alphaArt=new T.Group(),fist=new T.Group(),cord=new T.Group();
    function part(parent,geometry,m,x=0,y=0,z=0){
      const o=new T.Mesh(geometry,m);o.position.set(x,y,z);parent.add(o);return o;
    }
    function round(parent,m,x,y,z,rx,ry,rz){
      const o=part(parent,new T.SphereGeometry(1,16,10),m,x,y,z);o.scale.set(rx,ry,rz);return o;
    }
    function path(parent,m,r,points,closed=false){
      const line=new T.CatmullRomCurve3(points.map(a=>v(...a)),closed);
      const g=new T.TubeGeometry(line,Math.max(14,points.length*4),r,8,closed);
      if(m===hide)project(g,(x,y,u,v)=>[.53+.44*u,.03+.43*v]);
      return part(parent,g,m);
    }
    function relief(parent,m,points,z,depth,bevel=.0005){
      const s=new T.Shape(points.map(p=>new T.Vector2(...p)));
      const geometry=new T.ExtrudeGeometry(s,{depth,bevelSegments:2,bevelSize:bevel,bevelThickness:bevel,steps:1});
      if(m===ox)project(geometry,(x,y)=>[.75+x*2,.68+y*1.6]);
      return part(parent,geometry,m,0,0,z);
    }

    // Longitudinal stations describe a full wedge, a recessed fuller and a swept point.
    const stations=[[.063,-.034,.033],[.117,-.034,.033],[.153,-.034,.033],[.158,-.034,.033],[.392,-.033,.032],
      [.465,-.031,.031],[.482,-.03,.029],[.486,-.03,.028],[.512,-.028,.024],[.553,-.022,.017],[.59,-.009,.013],[.622,.01,.014],[.632,.015,.0151]];
    const cuts=[[0,.0003],[.105,.0057],[.136,.006],[.72,.006],[.738,.0044],
      [.792,.0044],[.814,.006],[.967,.0057],[1,.0038]];
    const bands=[bright,steel,steel,ox,black,bright,steel,bright];
    for(const sign of [-1,1])for(let j=0;j<cuts.length;j++){
      const pos=[],uv=[],idx=[];
      for(let i=0;i<stations.length;i++){
        const [y,l,r]=stations[i],taper=Math.min(1,(r-l)*30);
        for(let k=j;k<=j+1;k++){
          let [u,h]=cuts[Math.min(k,cuts.length-1)];
          const full=T.MathUtils.smoothstep(y,.153,.158)*(1-T.MathUtils.smoothstep(y,.482,.486));
          if(k>=3&&k<=6)u=.766+(u-.766)*full;
          const z=k>=4&&k<=5?.006+(h-.006)*full:h;
          pos.push((l+(r-l)*u)*.91,y,(k===cuts.length?0:sign*z*taper));uv.push(.647+u*.16,.511+(y-.063)*.83);
        }
        const n=i*2;
        if(i)idx.push(n-2,n-1,n,n,n-1,n+1);
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      g.setIndex(idx);g.computeVertexNormals();
      part(iron,g,bands[j]||ox);
    }
    // Gold forest maker's mark on both sides.
    for(const side of [-1,1])for(const i of [-1,0,1]){
      const x=.015*i,y=.106,h=i?.017:.026;
      const pine=[[-.05,0],[.05,0],[.05,.17],[.31,.1],[.119,.4],[.24,.34],
        [.086,.65],[.16,.60],[0,1],[-.16,.60],[-.086,.65],[-.24,.34],[-.119,.4],[-.31,.1],[-.05,.17]];
      relief(iron,gold,pine.map(([a,b])=>[x+a*h,y+b*h]),side*.00626,.00018,.00008);
    }
    // Tapered walnut grip with an exposed heel, rivets, brass ferrules and lanyard.
    const grip=[[.019,-.097],[.021,-.089],[.018,-.072],[.018,.034],[.021,.046],[.02,.049]];
    const handle=new T.LatheGeometry(grip.map(a=>new T.Vector2(...a)),40);
    part(iron,project(handle,(x,y,u)=>[.013+.465*u,.02+(y+.097)*3.1]),wood);
    for(const y of [-.074,.033])round(iron,brass,0,y,.018,.0047,.0047,.0024);
    for(const [y,r,d] of [[-.096,.022,.011],[-.088,.021,.002],[.043,.021,.005]])
      part(iron,new T.CylinderGeometry(r,r,d,32),brass,0,y);
    path(cord,hide,.0025,[[0,0,0],[.003,-.018,.005],[-.024,-.054,.004],
      [-.041,-.052,-.002],[-.029,-.024,-.006],[-.008,-.016,0],[0,0,0]]);
    // A forged bow guard, with a thin brass border and an embossed boar coin.
    const wing=[[0,.016],[.03,.015],[.048,.013],[.06,.01],[.069,.005],[.074,-.001],
      [.077,-.008],[.078,-.015],[.077,-.022],[.075,-.018],[.07,-.012],[.064,-.009],
      [.055,-.007],[.041,-.007],[.027,-.01],[.019,-.014],[0,-.015]];
    for(const side of [-1,1]){
      const profile=wing.map(([x,y])=>[x*side,y+.065]);
      relief(iron,brass,profile,-.007,.014,.00185);
      relief(iron,ox,wing.map(([x,y])=>[x*side*.975,y*.941+.065]),-.008,.016,.00156);
      // A tapered, round tusk with a horn-coloured root, pointed outwards.
      const fang=new T.CatmullRomCurve3([[.03,.055],[.038,.033],[.055,.019],[.073,.016],[.086,.021]].map(([x,y])=>v(x*side,y,0)));
      const tusk=new T.TubeGeometry(fang,24,.011,12);
      const points=tusk.attributes.position;
      for(let ring=0;ring<=24;ring++){
        const center=fang.getPointAt(ring/24),radius=(1-ring/24)**.78;
        for(let j=ring*13;j<(ring+1)*13;j++){
          const point=v().fromBufferAttribute(points,j).sub(center).multiplyScalar(radius).add(center);
          points.setXYZ(j,point.x,point.y,point.z);
        }
      }
      tusk.computeVertexNormals();part(alphaArt,tusk,ivory);
      path(alphaArt,gold,.00082,[[.024*side,.097,.006],[.024*side,.17,.006],[.023*side,.408,.006],[.02*side,.48,.006]]);
    }
    part(iron,new T.CylinderGeometry(.020,.020,.030,48),black,0,.065).rotation.x=Math.PI/2;
    for(const side of [-1,1]){
      const z=side*.015;
      part(iron,new T.TorusGeometry(.0194,.00105,8,56),brass,0,.065,z);
      const disk=project(new T.CircleGeometry(.0192,56),(x,y)=>[.247+x*11.7,.758+y*11.88]);
      part(iron,disk,coin,0,.065,side*.01535).rotation.y=side<0?Math.PI:0;
    }
    // Only the atlas, common glove finishes and sleeve buffers are cached.
    function assemble(group){
      const built=batch(T,group);
      for(const mesh of built.children){
        mesh.geometry.userData.forestSharedWeapon=false;
        if(mesh.material.name.startsWith('sekach-'))mesh.material.userData.forestSharedWeapon=false;
      }
      return built;
    }
    const sword=assemble(iron),fangs=assemble(alphaArt);
    sword.name='sekach';fangs.name='alpha-fang';fangs.visible=false;sword.add(fangs);
    const strap=assemble(cord);strap.position.y=-.1;sword.add(strap);
    if(!firstPerson)return sword;

    // Closed grip. Continuous curved fingers follow the wood with separate knuckle pads.
    round(fist,field.glove,.032,-.005,-.004,.032,.055,.034);
    round(fist,field.glove,.042,-.025,.009,.034,.039,.037);
    round(fist,field.pad,.051,-.013,.026,.021,.031,.023);
    for(let i=0;i<4;i++){
      const y=.027-i*.023,k=i===3?.88:1,r=.0127*k;
      path(fist,field.glove,r,[[.032,y,-.021],[0,y,-.027],[-.022*k,y,-.019],
        [-.032*k,y-.001,.002],[-.022*k,y-.003,.022],[.003,y-.006,.025]]);
      round(fist,field.glove,.003,y-.006,.025,r,r*.94,r);
      round(fist,field.pad,-.027*k,y+.001,.012,.011,.010,.015).rotation.y=-.42;
      path(fist,field.seam,.00095,[[-.032*k,y+.005,.022],[-.021*k,y+.005,.032],[-.005,y+.003,.036]]);
    }
    path(fist,field.glove,.017,[[.049,-.003,.014],[.036,.022,.025],[.012,.032,.036],[-.014,.02,.041]]);
    round(fist,field.glove,-.014,.02,.041,.016,.017,.016);
    path(fist,field.seam,.0017,[[.039,.014,.041],[.016,.016,.051],[-.013,.008,.055]]);
    for(let i=0;i<7;i++)path(fist,field.stitch,.0006,[[.045-i*.006,.026,.042+i*.0016],[.042-i*.006,.028,.043+i*.0016]]);
    round(fist,field.glove,.038,.007,.029,.034,.026,.018).rotation.z=.76;
    for(let i=0;i<4;i++){
      const y=.019-i*.023,k=i===3?.88:1;
      path(fist,field.seam,.00072,[[-.024*k,y+.013,.028],[-.017*k,y+.007,.036],
        [-.015*k,y,.036],[-.017*k,y-.005,.033]]);
    }
    const hand=assemble(fist);hand.position.y=-.004;
    arm.scale.multiplyScalar(.84);
    hand.name='hand-right';arm.name='sleeve-right';
    const root=new T.Group(),pivot=new T.Group();
    pivot.name='sword-wrist';pivot.add(sword,hand);root.add(pivot,arm);
    root.userData.readyPos=v(0,0,0);root.userData.viewmodel=true;
    const pose=root.userData.pose={inspect:0};
    const cloth=arm.getObjectByName('sleeve-cloth'),axis=v(0,0,1),delta=v();
    const wrist=v(.065,-.029,.008);
    const smooth=T.MathUtils.smoothstep,mix=T.MathUtils.lerp;
    // Pose coordinates are metres at 75 degrees vertical FOV, then tilt, pitch and roll.
    const ready=[.289,-.102,-.413,.222,-.463,-.32];
    const draw=[.105,-.48,-.395,1.53,-.42,-.75];
    const inspect=[.15,-.132,-.344,1.01,-.28,-.16];
    // Three keyed grips per stroke: gather, contact and free follow-through.
    // The hand starts forward before the point rotates out of the backswing.
    const slashes=[
      [[.335,-.068,-.358,-.36,-.65,.39],[.105,-.077,-.506,1.05,-1.11,-.38],[-.098,-.174,-.446,1.94,-.66,-.83]],
      [[-.078,-.143,-.382,1.58,-.59,-.76],[.052,-.110,-.5,.75,-1.22,.72],[.324,-.047,-.395,-.68,-.73,.99]],
      [[.193,.117,-.342,-.14,.11,-.84],[.081,-.062,-.497,.64,-1.16,-.70],[.021,-.245,-.447,-.49,-2.16,-.97]]
    ];
    const startPose=ready.slice();
    let lastStroke=null;
    function strikePose(cut,reduced){
      const {heavy,reverse,age:t,contact,duration,resistance=0}=cut;
      const [back,bite,finish]=slashes[heavy?2:reverse?1:0];
      const side=reverse?-1:1,weight=heavy?1.32:1;
      const before=Math.min(1,t/contact),after=Math.max(0,(t-contact)/(duration-contact));
      // Time ratios follow the fitted grip. Neither hit resistance nor recovery
      // advances the simulation clock or delays the next legal strike.
      const gather=heavy?.54:.39,drag=heavy?.105:.12;
      const freeTime=heavy?.33:.31;
      const u=Math.min(1,after/freeTime);
      const free=u*(2-u);
      // The first few centimetres load the wrist, then the edge pulls free.
      // A hard stop (wood or stone) has less travel than cutting through hide.
      const release=smooth(after,drag,.49);
      const biteTravel=.093*(1-Math.exp(-after*51));
      const travel=mix(free,biteTravel+(cut.blocked?.025:.49)*release,resistance);
      const settle=smooth(after,mix(.27,.40,resistance),1);
      const bounce=resistance*Math.sin(after*32)*Math.exp(-after*10)*weight;
      const relax=Math.sin(Math.PI*settle);
      for(let i=0;i<6;i++){
        const turn=i>=3,load=gather+(turn?.085:0);
        const drive=Math.max(0,(before-load)/(1-load));
        const accelerate=drive*drive*(1.62-.62*drive);
        const drawn=mix(startPose[i],back[i],smooth(before,0,load));
        const struck=mix(drawn,bite[i],accelerate);
        const pass=mix(struck,finish[i],travel);
        const rest=mix(pass,ready[i],settle);
        values[i]=mix(ready[i],rest,reduced?.36:1);
      }
      if(reduced)return;
      // The forearm absorbs the impact. A small roll follows the wrist as it
      // returns to guard; the view and the player's aim never get frozen.
      const dip=(cut.dip||0)*(1-smooth(after,.28,.84));
      values[0]+=.019*side*bounce;
      values[1]+=.024*bounce-.032*weight*relax-.39*dip;
      values[2]+=.047*bounce+.036*relax;
      values[3]-=(heavy?.036:.13*side)*bounce;
      values[4]+=(heavy?.22:.11)*bounce-.118*relax-.51*dip;
      values[5]+=.124*side*bounce-.125*side*relax;
    }
    let age=0,equip=1,look=0,stride=0,sprint=0,style=false,pendulum=0,speed=0;
    const values=ready.slice();
    root.equipViewVisual=()=>{equip=0;look=0;lastStroke=null;};
    root.inspectView=()=>{if(look)return false;look=1.84;return true;};
    root.endInspect=()=>{look=0;};
    root.updateViewVisual=({dt=0,weapon:w,aspect=16/9,moving,running,reduced})=>{
      const cut=w?.cut,alpha=w?.trophy==='alphaFang';
      if(style!==alpha){
        style=alpha;fangs.visible=style;
        steel.color.setHex(style?0x416999:0xd6e0e8);
        ox.color.setHex(style?0xffa43a:0xe8e8ec);
        bright.color.setHex(style?0xf7a537:0xb7c2ce);
      }
      age+=dt;equip=Math.min(1,equip+dt*2.35);
      if(cut||reduced){look=0;equip=1;}
      look=Math.max(0,look-dt);
      const turn=pose.inspect=smooth(look,0,.46)*(1-smooth(look,1.38,1.84));
      const drawT=smooth(equip,0,1);
      const run=moving&&running&&!cut&&!turn&&!reduced;
      sprint=mix(sprint,run?1:0,Math.min(1,dt*9));stride+=dt*(running?11:7.5);
      const motion=reduced?0:1,breath=motion*Math.sin(age*2.15);
      if(cut){
        if(cut!==lastStroke)for(let i=0;i<6;i++)startPose[i]=values[i];
        strikePose(cut,reduced);
      }else{
        for(let i=0;i<6;i++)values[i]=mix(mix(draw[i],ready[i],drawT),inspect[i],turn);
      }
      lastStroke=cut;
      const [x,y,z,tilt,pitch,roll]=values;
      pivot.position.set(x*Math.min(1.19,aspect/1.76),y+.003*breath-.035*sprint,
        z-.03*sprint);
      pivot.rotation.set(pitch-.24*sprint+.013*breath,roll+turn*.47*Math.sin(5.3*age),
        tilt+.063*sprint*Math.sin(stride)+.013*breath,'ZXY');
      // Damped leather loop trails the guard without adding motion to the camera.
      const trail=motion*(.40*(.2-tilt)+.22*(pitch+.46)+.15*sprint*Math.sin(stride));
      for(let left=dt;left>0;left-=.016){
        const h=Math.min(.016,left);
        speed+=((trail-pendulum)*190-speed*14)*h;
        pendulum+=h*speed;
      }
      strap.rotation.z=motion*pendulum;
      arm.position.copy(wrist).applyQuaternion(pivot.quaternion).add(pivot.position);
      delta.set(.41*Math.min(1.18,aspect/1.77),-.36,-.054).sub(arm.position);
      cloth.scale.z=delta.length()/(.305*arm.scale.z);
      arm.quaternion.setFromUnitVectors(axis,delta.normalize());
    };
    root.updateViewVisual({});
    return root;
  };
})();
