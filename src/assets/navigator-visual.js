// Camera-local GPS prop. Shared hand geometry is borrowed from the current viewmodel.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.assets??={};
  ns.createNavigatorVisual=(T,weapon)=>{
    const root=new T.Group();root.name='handheld-gps';root.visible=false;
    const body=new T.Group(),details=new T.Group();root.add(body,details);
    const mat=(color,roughness,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness,fog:false});
    // Fine-grain moulding. One repeatable local texture, shared by every grip.
    const grain=document.createElement('canvas');grain.width=grain.height=128;
    const gc=grain.getContext('2d'),noise=gc.createImageData(128,128);
    let seed=1199;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<noise.data.length;i+=4){
      const v=135+rand()*120;
      noise.data.set([v,v,v,255],i);
    }
    gc.putImageData(noise,0,0);
    const mould=new T.CanvasTexture(grain);mould.wrapS=mould.wrapT=T.RepeatWrapping;mould.repeat.set(16,16);
    const rubber=mat(0x080c0f,.88),plastic=mat(0x222e27,.62,.23),trim=mat(0x06080a,.81),metal=mat(0x858272,.4,.7),button=mat(0x111518,.65);
    for(const m of [plastic,rubber,trim,button]){m.map=mould;m.bumpMap=mould;m.bumpScale=.00023;}
    const add=(parent,geometry,material,x,y,z)=>{const mesh=new T.Mesh(geometry,material);mesh.position.set(x,y,z);parent.add(mesh);return mesh;};
    function rounded(w,h,d,r,m,x,y,z){
      const s=new T.Shape(),a=w/2,b=h/2;
      s.moveTo(-a+r,-b);s.lineTo(a-r,-b);s.quadraticCurveTo(a,-b,a,-b+r);s.lineTo(a,b-r);s.quadraticCurveTo(a,b,a-r,b);s.lineTo(-a+r,b);s.quadraticCurveTo(-a,b,-a,b-r);s.lineTo(-a,-b+r);s.quadraticCurveTo(-a,-b,-a+r,-b);
      const g=new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelThickness:.003,bevelSize:.003,bevelSegments:2,curveSegments:5});
      g.translate(0,0,-d/2);return add(body,g,m,x,y,z);
    }
    const amber=mat(0xe8540a,.59,.22),rail=mat(0x252928,.53,.45);
    const lit=color=>new T.MeshBasicMaterial({color,toneMapped:false,fog:false});
    const ivory=lit(0xd0d5bd),ink=lit(0x242d28);
    // Shock-absorbing back, bright gasket and a raised bezel around the LCD.
    rounded(.188,.321,.054,.03,rubber,0,-.004,-.009);
    rounded(.18,.308,.038,.024,rail,0,-.004,.003);
    rounded(.169,.294,.009,.019,amber,0,0,.015);
    rounded(.164,.289,.014,.017,plastic,0,0,.022);
    rounded(.157,.213,.008,.01,rail,0,.021,.031);
    rounded(.153,.207,.008,.008,trim,0,.021,.035);
    rounded(.144,.2,.004,.006,rubber,0,.021,.038);
    rounded(.143,.056,.007,.012,trim,0,-.116,.032);
    for(const side of [-1,1]){
      rounded(.021,.215,.045,.009,rubber,side*.084,.004,-.001);
      rounded(.011,.096,.033,.005,plastic,side*.093,.022,-.001);
    }
    const post=(geo,m,x,y,z)=>add(details,geo,m,x,y,z);
    post(new T.CylinderGeometry(.013,.015,.057,16),rubber,-.057,.162,-.006);
    post(new T.SphereGeometry(.013,16,8),rubber,-.057,.19,-.006);
    for(let i=0;i<5;i++)post(new T.CylinderGeometry(.016,.016,.004,16),i===0?amber:trim,-.057,.156+.006*i,-.006);
    for(const side of [-1,1]){
      for(let j=0;j<2;j++)rounded(.027,.059,.059,.009,rubber,side*.081,j?.126:-.13,.004);
      for(let i=0;i<8;i++){
        const grip=rounded(.008,.003,.043,.001,trim,side*.094,-.076+i*.021,.002);
        grip.rotation.z=side*.1;
      }
    }
    // Machined collars and rubber guards around the antenna and side rocker.
    post(new T.CylinderGeometry(.019,.02,.018,24),rail,-.057,.162,-.006);
    post(new T.CylinderGeometry(.0162,.0162,.004,24),amber,-.057,.174,-.006);
    rounded(.016,.052,.025,.006,trim,.101,.052,0);
    rounded(.012,.039,.023,.004,amber,.106,.052,.001);
    // Recessed display, matte optical coating and molded physical keys.
    const canvas=document.createElement('canvas');canvas.width=384;canvas.height=512;
    const ctx=canvas.getContext('2d'),texture=new T.CanvasTexture(canvas);
    texture.encoding=T.sRGBEncoding;texture.minFilter=T.LinearFilter;texture.magFilter=T.LinearFilter;texture.generateMipmaps=false;
    const screen=add(body,new T.PlaneGeometry(.144,.192),new T.MeshBasicMaterial({map:texture,toneMapped:false,fog:false}),0,.021,.044);
    screen.name='gps-live-screen';
    const key=(x,y,r,m,z=.041)=>add(body,new T.CylinderGeometry(r,r+.001,.005,24),m,x,y,z).rotateX(Math.PI/2);
    const dash=(x,y,width,height,angle,m=ivory,z=.048)=>post(new T.BoxGeometry(width,height,.0007),m,x,y,z).rotateZ(angle);
    // Knurled dial and inset screws. Printed symbols sit above the physical keys.
    for(const side of [-1,1]){
      const x=side*.048;
      key(x,-.116,.019,rail);key(x,-.116,.017,trim,.044);key(x,-.116,.0139,button,.047);
      for(const y of [-.136,.135]){
        const u=side*.081;
        key(u,y,.007,ink,.039);key(u,y,.0048,metal,.041);
        for(let i=0;i<3;i++)dash(u,y,.005,.0015,i*Math.PI/3,ink,.044);
        for(let i=0;i<3;i++)dash(u,y+Math.sign(y)*(i*.003+.01),.014,.0013,0,rail,.037);
      }
    }
    for(let i=-1;i<=1;i++)dash(-.048,-.116+i*.004,.012,.0015,0,ivory,.05);
    post(new T.TorusGeometry(.0057,.00085,6,24,5.2),ivory,.048,-.116,.05).rotation.z=2.09;
    dash(.048,-.11,.0015,.008,0,ivory,.05);
    key(0,-.116,.029,ink);key(0,-.116,.025,rail,.044);
    key(0,-.116,.023,button,.046);key(0,-.116,.014,trim,.049);
    key(0,-.116,.011,amber,.052);
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2;
      for(const sign of [-1,1])dash(.018*Math.sin(a)+sign*.002*Math.cos(a),-.116+.018*Math.cos(a)-sign*.002*Math.sin(a),.005,.0013,-a-sign*.6,ivory,.049);
    }
    const orange=lit(0xff8a30);
    for(const s of [-1,1])dash(s*.048,-.14,.021,.0016,0,s===1?orange:rail,.04);
    const labelCanvas=document.createElement('canvas');labelCanvas.width=384;labelCanvas.height=52;
    const lc=labelCanvas.getContext('2d');lc.fillStyle='#d5dbca';lc.font='italic 900 39px sans-serif';lc.textAlign='left';lc.fillText('T R A I L',79,41);
    lc.fillStyle='#ff8b38';lc.fillText('7',307,41);
    for(let i=0;i<3;i++){lc.beginPath();lc.moveTo(6+i*17,40);lc.lineTo(27+i*17,9);lc.strokeStyle=i===2?'#ff8b38':'#ced7c8';lc.lineWidth=10;lc.stroke();}
    const labelTex=new T.CanvasTexture(labelCanvas);labelTex.encoding=T.sRGBEncoding;
    add(body,new T.PlaneGeometry(.098,.0133),new T.MeshBasicMaterial({map:labelTex,fog:false,toneMapped:false,transparent:true}),0,.135,.034);
    key(.054,.135,.005,ink,.034);key(.054,.135,.0025,lit(0x8affc7),.037);
    const axis=new T.Vector3(0,0,1);
    // Reuse existing support-hand and sleeve art, independently posed.
    const handSource=weapon?.getObjectByName('hand-left'),armSource=weapon?.getObjectByName('sleeve-left');
    if(handSource&&armSource){
      const hand=handSource.clone(true),arm=armSource.clone(true);
      // The pistol hides its support hand between reloads. The GPS has its own pose.
      hand.visible=arm.visible=true;
      hand.position.set(-.098,-.106,.010);hand.rotation.set(-.2,.12,-.40);
      root.add(hand,arm);
      const wrist=new T.Vector3(0,-.058,.019).applyQuaternion(hand.quaternion).add(hand.position);
      const direction=new T.Vector3(-.14,-.38,.29).sub(wrist);
      arm.position.copy(wrist);
      arm.getObjectByName('sleeve-cloth').scale.z=direction.length()/Math.hypot(.065,.32);
      arm.quaternion.setFromUnitVectors(axis,direction.normalize());
    }
    // North-up survey from the same surface the hunter walks on. Cache it for this hunt.
    let previous='',map,half,scale;
    root.userData.screenRevision=0;
    const text=(s,x,y,size,color='#f2f6dd',align='center',limit=364)=>{
      ctx.font='700 '+size+'px "Segoe UI",sans-serif';ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(s,x,y,limit);
    };
    const circle=(x,y,r,color)=>{ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();};
    const line=(x,y,a,b,color,width=2)=>{ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.stroke();};
    const pointer=(x,y,angle,size,color)=>{
      ctx.save();ctx.translate(x,y);ctx.rotate(angle*Math.PI/180);
      ctx.beginPath();ctx.moveTo(0,-size);ctx.lineTo(.65*size,.75*size);ctx.lineTo(0,.45*size);ctx.lineTo(-.65*size,.75*size);ctx.closePath();
      ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#122432';ctx.lineWidth=3;ctx.stroke();ctx.restore();
    };
    function survey(height,size,sea,winter,land,trees){
      const n=768;half=size/2+50;scale=n/(half*2);
      map=document.createElement('canvas');map.width=map.height=n;
      const mc=map.getContext('2d'),img=mc.createImageData(n,n),last=new Float32Array(n);
      for(let j=0;j<n;j++){
        let left=0;
        for(let i=0;i<n;i++){
          const x=i/scale-half,z=j/scale-half,y=height(x,z),k=4*(j*n+i);
          const edge=Math.max(Math.abs(x),Math.abs(z))-size*.5;
          const water=edge>0&&y<=sea+.1;
          const contour=Math.floor(y*2.7);
          const ridge=i&&j&&(contour!==Math.floor(left*2.7)||contour!==Math.floor(last[i]*2.7));
          const cover=land.at(x,z,1),shade=Math.round(Math.max(-28,Math.min(28,(left+last[i]-2*y)*160+y*12)))-(ridge?25:0);
          const f=cover*53+land.at(x,z,0)*49;
          const color=water?(winter?[164,204,217]:[52,122,158]):edge>4?[218,201,142]:
            land.at(x,z,2)>.35?[225,196,141]:[159+shade-f,193+shade-f*.77,141+shade-f*.59];
          img.data[k]=color[0];img.data[k+1]=color[1];img.data[k+2]=color[2];img.data[k+3]=255;
          left=last[i]=y;
        }
      }
      mc.putImageData(img,0,0);
      for(const tree of trees){
        if(tree.impact.section)continue;
        const x=(tree.x+half)*scale,z=(tree.z+half)*scale;
        mc.fillStyle='rgba(16,60,44,.42)';mc.beginPath();mc.arc(x,z,3.8,0,Math.PI*2);mc.fill();
        mc.fillStyle='#356549';mc.beginPath();mc.moveTo(x,z-3.8);mc.lineTo(x+2.6,z+2);mc.lineTo(x-2.6,z+2);mc.fill();
      }
      mc.fillStyle='rgba(20,54,49,.24)';
      for(let d=0;d<n;d+=50*scale){mc.fillRect(d,0,1,n);mc.fillRect(0,d,n,1);}
    }
    function drawMap(d){
      // Frame the player and destination, keeping local detail at short range.
      const goal=d.markers.find(m=>m.id===d.selected);
      let x0=Math.min(d.x,goal.x),x1=Math.max(d.x,goal.x),z0=Math.min(d.z,goal.z),z1=Math.max(d.z,goal.z);
      for(const m of d.markers)if(m.stash){
        x0=Math.min(x0,m.x);x1=Math.max(x1,m.x);z0=Math.min(z0,m.z);z1=Math.max(z1,m.z);
      }
      const zoom=Math.min(2.4,302/Math.max(1,x1-x0),260/Math.max(1,z1-z0));
      const cx=(x0+x1)/2,cz=(z0+z1)/2;
      const X=x=>192+(x-cx)*zoom,Y=z=>215+(z-cz)*zoom;
      ctx.save();ctx.beginPath();ctx.rect(0,55,384,324);ctx.clip();
      ctx.fillStyle=d.winter?'#a4ccd9':'#347a9e';ctx.fillRect(0,55,384,324);
      ctx.drawImage(map,X(-half),Y(-half),2*half*zoom,2*half*zoom);
      line(X(d.x),Y(d.z),X(goal.x),Y(goal.z),'#153e43',8);
      ctx.setLineDash([9,6]);line(X(d.x),Y(d.z),X(goal.x),Y(goal.z),'#f8d15b',4);ctx.setLineDash([]);
      for(const m of d.markers){
        const x=X(m.x),y=Y(m.z),selected=m===goal;
        if(m.stash){
          const ink=m.color||(m.marked?'#ffe272':'#ff9956');
          const vx=x-X(d.x),vy=y-Y(d.z),len=Math.hypot(vx,vy);
          const mx=len>0&&len<39?X(d.x)+vx*39/len:x,my=len>0&&len<39?Y(d.z)+vy*39/len:y;
          if(selected)circle(mx,my,21,'#fffada');
          circle(mx,my,17,'#162a23');
          ctx.fillStyle=ink;ctx.fillRect(mx-10,my-8,20,16);
          line(mx-10,my-2,mx+10,my-2,'#192e29',3);line(mx,my-2,mx,my+3,'#192e29',4);
          continue;
        }
        // Keep the destination legible when the shop and central camps overlap.
        if(!selected&&zoom<1&&Math.hypot(x-X(goal.x),y-Y(goal.z))<36)continue;
        circle(x,y,selected?22:14,'#182927');circle(x,y,selected?18:11,selected?'#ffbf3b':'#f3edc9');
        if(m.trap){
          ctx.fillStyle=m.caught?'#e6412a':'#276da3';
          ctx.beginPath();ctx.moveTo(x,y-11);ctx.lineTo(x+10,y);ctx.lineTo(x,y+11);ctx.lineTo(x-10,y);ctx.fill();
        }else if(typeof m.id==='number'){
          ctx.fillStyle='#244337';ctx.fillRect(x-7,y-3,14,11);line(x-9,y-1,x,y-10,'#244337',4);line(x,y-10,x+9,y-1,'#244337',4);
        }else{
          ctx.fillStyle='#173828';ctx.beginPath();ctx.moveTo(x,y-9);ctx.lineTo(x+9,y+6);ctx.lineTo(x-9,y+6);ctx.fill();
          line(x,y,x,y+6,'#ffe7bb',3);
        }
      }
      const px=X(d.x),py=Y(d.z);
      ctx.beginPath();ctx.moveTo(px,py);ctx.arc(px,py,83,(d.heading-117)*Math.PI/180,(d.heading-63)*Math.PI/180);ctx.closePath();
      ctx.fillStyle='rgba(4,119,255,.25)';ctx.fill();
      circle(px,py,25,'#173945');circle(px,py,22,'#ecffff');pointer(px,py,d.heading,20,'#1685fa');
      circle(30,89,22,'#142d29');text('N',30,98,26);
      const metres=zoom>1.8?25:zoom>.85?50:zoom>.48?100:200;
      ctx.fillStyle='#152d29';ctx.fillRect(8,334,metres*zoom+23,39);
      line(19,366,19+metres*zoom,366,'white',4);text(metres+' m',19+metres*zoom/2,360,21);
      ctx.restore();
    }
    function drawCompass(d){
      const cx=192,cy=216;
      circle(cx,cy,154,'#44605b');circle(cx,cy,150,'#111f22');
      for(const size of [75,109,145]){
        ctx.beginPath();ctx.arc(cx,cy,size,0,Math.PI*2);ctx.strokeStyle='#4b6866';ctx.lineWidth=1.5;ctx.stroke();
      }
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        line(cx+Math.sin(a)*25,cy-Math.cos(a)*25,cx+Math.sin(a)*82,cy-Math.cos(a)*82,'#425f5a',2);
      }
      line(cx-8,61,cx,75,'#ffd879',5);line(cx,75,cx+8,61,'#ffd879',5);
      for(let i=0;i<72;i++){
        const angle=(5*i-d.heading)*Math.PI/180,s=Math.sin(angle),c=Math.cos(angle);
        const len=i%9===0?20:i%3===0?13:7;
        line(cx+s*(143-len),cy-c*(143-len),cx+s*143,cy-c*143,i?'#b8d4c7':'#ff8465',i%3?2:4);
        if(i%18===0)text('NESW'[i/18],cx+s*100,cy-c*100+11,34,i?'#edf8dc':'#ff8667');
      }
      circle(cx,cy,70,'#203b3a');
      ctx.save();ctx.translate(cx,cy);ctx.rotate(d.bearing*Math.PI/180);
      for(const side of [-1,1]){
        for(const north of [-1,1]){
          ctx.beginPath();ctx.moveTo(0,north*80);ctx.lineTo(side*22,0);ctx.lineTo(0,0);ctx.closePath();
          ctx.fillStyle=north===1?(side===1?'#759493':'#afc9bd'):(side===1?'#ed8e31':'#ffce57');ctx.fill();
        }
      }
      ctx.restore();circle(cx,cy,13,'#152424');circle(cx,cy,7,'#eee4c6');
    }
    root.updateScreen=(d,height,size,sea,land,trees)=>{
      const signature=JSON.stringify(d);if(signature===previous)return;
      if(!map||d.winter!==root.userData.navigation?.winter)survey(height,size,sea,d.winter,land,trees);
      previous=signature;
      ctx.fillStyle='#102222';ctx.fillRect(0,0,384,512);
      ctx.fillStyle='#203c37';ctx.fillRect(0,0,384,55);
      for(let i=0;i<4;i++){ctx.fillStyle='#98edaf';ctx.fillRect(16+i*10,34-i*6,7,8+i*6);}
      text(d.title.toUpperCase(),75,39,32,'#e1ffe4','left',176);
      text(d.heading+'°',366,39,34,'#ffd678','right');
      if(d.mode==='map')drawMap(d);else drawCompass(d);
      line(0,379,384,379,'#e1ac50',4);
      text(d.target,192,423,34);text(d.distance,26,482,46,'#ffcb59','left',157);
      text(d.status,368,479,30,'#a9ecce','right',186);
      const glass=ctx.createLinearGradient(0,0,350,480);
      glass.addColorStop(0,'rgba(226,250,255,.15)');glass.addColorStop(.42,'rgba(226,250,255,.024)');glass.addColorStop(.421,'rgba(4,27,34,.04)');glass.addColorStop(1,'rgba(3,19,30,.08)');
      ctx.fillStyle=glass;ctx.fillRect(0,0,384,512);
      ctx.strokeStyle='#05100e88';ctx.lineWidth=7;ctx.strokeRect(0,0,384,512);
      texture.needsUpdate=true;root.userData.screenRevision++;root.userData.navigation=d;
    };
    root.pose=(amount,aspect,bobX,bobY)=>{
      const narrow=Math.min(1,aspect/1.35);
      root.position.set(-.165*narrow+bobX*.38,-.005-(1-amount)*.55-bobY*.35,-.429);
      root.rotation.set(-.085-(1-amount)*.55,.162,-.065+(1-amount)*.25);
      root.scale.setScalar(Math.min(1,aspect/1.05));
      root.visible=amount>.001;
    };
    return root;
  };
})();
