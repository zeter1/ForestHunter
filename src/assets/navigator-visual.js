// Camera-local GPS prop. Shared hand geometry is borrowed from the current viewmodel.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.assets??={};
  ns.createNavigatorVisual=(T,weapon)=>{
    const root=new T.Group();root.name='handheld-gps';root.visible=false;
    const body=new T.Group(),details=new T.Group();root.add(body,details);
    const mat=(color,roughness,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness,fog:false});
    const rubber=mat(0x171e19,.94),plastic=mat(0x343f30,.75),trim=mat(0x101814,.8),metal=mat(0x737b73,.48,.65),button=mat(0x4b5148,.85);
    const add=(parent,geometry,material,x,y,z)=>{const mesh=new T.Mesh(geometry,material);mesh.position.set(x,y,z);parent.add(mesh);return mesh;};
    function rounded(w,h,d,r,m,x,y,z){
      const s=new T.Shape(),a=w/2,b=h/2;
      s.moveTo(-a+r,-b);s.lineTo(a-r,-b);s.quadraticCurveTo(a,-b,a,-b+r);s.lineTo(a,b-r);s.quadraticCurveTo(a,b,a-r,b);s.lineTo(-a+r,b);s.quadraticCurveTo(-a,b,-a,b-r);s.lineTo(-a,-b+r);s.quadraticCurveTo(-a,-b,-a+r,-b);
      const g=new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelThickness:.003,bevelSize:.003,bevelSegments:2,curveSegments:5});
      g.translate(0,0,-d/2);return add(body,g,m,x,y,z);
    }
    rounded(.162,.272,.039,.018,rubber,0,0,0);
    rounded(.145,.25,.025,.014,plastic,0,0,.014);
    rounded(.133,.178,.009,.009,trim,0,.027,.031);
    rounded(.137,.048,.009,.009,trim,0,-.091,.031);
    rounded(.038,.054,.029,.009,rubber,-.047,.139,-.004);
    // Recessed display, matte optical coating and molded physical keys.
    const canvas=document.createElement('canvas');canvas.width=384;canvas.height=512;
    const ctx=canvas.getContext('2d'),texture=new T.CanvasTexture(canvas);
    texture.encoding=T.sRGBEncoding;texture.minFilter=T.LinearFilter;texture.magFilter=T.LinearFilter;texture.generateMipmaps=false;
    const screen=add(body,new T.PlaneGeometry(.12,.16),new T.MeshBasicMaterial({map:texture,toneMapped:false,fog:false}),0,.027,.041);
    screen.name='gps-live-screen';
    const glass=new T.MeshPhongMaterial({color:0xc2ded3,specular:0x9bc4bb,shininess:85,transparent:true,opacity:.08,depthWrite:false,fog:false});
    add(details,new T.PlaneGeometry(.12,.16),glass,0,.027,.042);
    const key=(x,y,r)=>add(body,new T.CylinderGeometry(r,r,.008,16),button,x,y,.04).rotateX(Math.PI/2);
    key(-.043,-.092,.014);key(.043,-.092,.014);key(0,-.09,.019);
    const keyCenter=add(body,new T.CylinderGeometry(.009,.009,.009,16),trim,0,-.09,.044);keyCenter.rotation.x=Math.PI/2;
    for(const side of [-1,1]){
      for(let i=0;i<6;i++)add(details,new T.BoxGeometry(.012,.008,.036),rubber,side*.081,-.035+i*.019,0);
      for(const y of [-.119,.12]){
        const screw=add(details,new T.CylinderGeometry(.004,.004,.003,8),metal,side*.065,y,.03);screw.rotation.x=Math.PI/2;
        add(details,new T.BoxGeometry(.006,.001,.001),trim,side*.065,y,.032);
      }
    }
    const labelCanvas=document.createElement('canvas');labelCanvas.width=256;labelCanvas.height=64;
    const lc=labelCanvas.getContext('2d');lc.fillStyle='#41493a';lc.fillRect(0,0,256,64);lc.fillStyle='#c2c6af';lc.font='bold 23px sans-serif';lc.textAlign='center';lc.fillText('FIELD • GPS',128,26);lc.font='12px sans-serif';lc.fillText('OUTPOST NAV',128,47);
    const labelTex=new T.CanvasTexture(labelCanvas);labelTex.encoding=T.sRGBEncoding;
    add(details,new T.PlaneGeometry(.098,.0245),new T.MeshBasicMaterial({map:labelTex,fog:false,toneMapped:false}),0,.119,.03);
    // Deterministic subtle scuffs, no gameplay RNG and no per-frame geometry.
    const scratch=new T.MeshBasicMaterial({color:0x858879,transparent:true,opacity:.27,depthWrite:false,fog:false});
    for(let i=0;i<8;i++){const x=(i%2?1:-1)*(.069+(i%3)*.001),y=-.06+i*.022;const m=add(details,new T.PlaneGeometry(.002,.006+(i%3)*.002),scratch,x,y,.031);m.rotation.z=.38*(i%3-1);}
    const axis=new T.Vector3(0,0,1);
    // Reuse existing support-hand and sleeve art, independently posed.
    const handSource=weapon?.getObjectByName('hand-left'),armSource=weapon?.getObjectByName('sleeve-left');
    if(handSource&&armSource){
      const hand=handSource.clone(true),arm=armSource.clone(true);
      // The pistol hides its support hand between reloads. The GPS has its own pose.
      hand.visible=arm.visible=true;
      hand.position.set(-.087,-.085,.009);hand.rotation.set(-.2,.12,-.40);
      root.add(hand,arm);
      const wrist=new T.Vector3(0,-.058,.019).applyQuaternion(hand.quaternion).add(hand.position);
      const direction=new T.Vector3(-.14,-.38,.29).sub(wrist);
      arm.position.copy(wrist);
      arm.getObjectByName('sleeve-cloth').scale.z=direction.length()/Math.hypot(.065,.32);
      arm.quaternion.setFromUnitVectors(axis,direction.normalize());
    }
    let previous='';root.userData.screenRevision=0;
    function draw(data,low){
      const signature=JSON.stringify([data,low]);if(signature===previous)return;previous=signature;
      const w=384,h=512;ctx.fillStyle='#152721';ctx.fillRect(0,0,w,h);
      const text=(s,x,y,size=23,color='#d6e8cb',align='center')=>{ctx.font='600 '+size+'px sans-serif';ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(s,x,y,350);};
      const line=(x,y,x2,y2,c='#6b8a73')=>{ctx.strokeStyle=c;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();};
      ctx.fillStyle='#2e493a';ctx.fillRect(0,0,w,53);
      text('GPS',18,33,23,'#c7e4c3','left');text(data.heading+'°',366,33,25,'#e1e9d8','right');
      const cx=192,cy=182,r=104;ctx.strokeStyle='#728e76';ctx.lineWidth=3;ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.stroke();
      for(let i=0;i<36;i++){const a=i*Math.PI/18-data.heading*Math.PI/180;const len=i%9===0?13:i%3===0?8:4;line(cx+Math.sin(a)*(r-len),cy-Math.cos(a)*(r-len),cx+Math.sin(a)*r,cy-Math.cos(a)*r);}
      ['N','E','S','W'].forEach((label,i)=>{const a=i*Math.PI/2-data.heading*Math.PI/180;text(label,cx+Math.sin(a)*(r-28),cy-Math.cos(a)*(r-28)+8,20,i===0?'#ffc981':'#c6dbc3');});
      ctx.save();ctx.translate(cx,cy);ctx.rotate(data.bearing*Math.PI/180);
      ctx.beginPath();ctx.moveTo(0,-62);ctx.lineTo(22,39);ctx.lineTo(0,26);ctx.lineTo(-22,39);ctx.closePath();ctx.fillStyle='#e7ca82';ctx.fill();ctx.restore();
      line(15,298,369,298);text(data.target,192,329,data.target.length>20?25:29);
      text(data.distance,192,390,49,'#eef4db');text(data.status,192,423,25,'#c5dfbb');
      text(data.direct,192,453,21,'#b9d1b9');line(15,465,369,465);text(data.hint,192,493,19,'#b8cdb5');
      if(!low){ctx.fillStyle='rgba(220,255,230,.035)';for(let y=0;y<h;y+=4)ctx.fillRect(0,y,w,1);}
      texture.needsUpdate=true;root.userData.screenRevision++;root.userData.navigation={...data};
    }
    root.updateScreen=draw;
    root.pose=(amount,aspect,bobX,bobY,low)=>{
      const narrow=Math.min(1,aspect/(16/9));
      root.position.set(-.213*narrow+bobX*.45,-.022-(1-amount)*.55-bobY*.35,-.44);
      root.rotation.set(-.06-(1-amount)*.55,.045,-.045+(1-amount)*.25);
      root.scale.setScalar(Math.min(1,aspect/1.2));details.visible=!low;
      root.visible=amount>.001;
    };
    return root;
  };
})();
