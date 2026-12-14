// The same trail marks and wood-grain motif follow the item from the shop to the clearing.
(()=>{
  'use strict';
  const ns=globalThis.ForestHunter.assets;
  function paint(T,size,draw){
    const c=document.createElement('canvas');c.width=c.height=size;draw(c.getContext('2d'));
    const map=new T.CanvasTexture(c);map.forestSharedSurface=true;map.anisotropy=4;return map;
  }
  ns.krotPalette=T=>{
    let seed=3391;
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const grain=paint(T,512,c=>{
      c.fillStyle='#dedbd4';c.fillRect(0,0,512,512);
      for(let i=0;i<29000;i++){
        c.fillStyle=i%2?'#23160e67':'#fff2bf98';
        c.fillRect(random()*512,random()*512,random()*1.8,random()*2);
      }
      for(let i=0;i<170;i++){
        const x=random()*512,y=random()*512;
        c.fillStyle='#412c1650';c.fillRect(x,y,random()*11,random()*.83);
      }
    });
    const label=paint(T,256,c=>{
      c.fillStyle='#000';c.fillRect(0,0,256,256);
      c.fillStyle='#fff';c.font='900 72px Arial';c.scale(1,3.55);
      c.textAlign='center';c.textBaseline='middle';c.fillText('КРОТ',128,39,230);
      c.fillStyle='#000';for(let i=0;i<400;i++)c.fillRect(random()*256,random()*256,1,random()*7);
    });
    const drops=paint(T,256,c=>{
      c.fillStyle='#777';c.fillRect(0,0,256,256);
      for(let i=0;i<240;i++){
        const x=random()*256,y=random()*256,r=.6+random()**3*3;
        const g=c.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,'#fff');g.addColorStop(.7,'#aaa');g.addColorStop(1,'#737373');
        c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
      }
    });
    const result={};
    for(const [key,color,roughness,metalness] of [
      ['paint',0x131b0a,.67,.23],['grip',0x0b0907,.75,.03],['brass',0x8c3c0d,.41,.5],
      ['gold',0xc34402,.48,.13],['line',0x0d0e06,.87,.02],['face',0x130b07,.54,.27],['mark',0xd1ae69,.8,.05]]){
      const mat=new T.MeshStandardMaterial({color,roughness,metalness,map:grain});
      mat.name='krot-'+key;mat.userData.ownFinish=true;
      if(key==='paint'){
        const coat=paint(T,512,c=>{
          c.drawImage(grain.image,0,0);
          for(let i=0;i<270;i++){
            const angle=random()*6.28,r=110+random()*118;
            const x=256+Math.cos(angle)*r,y=254+Math.sin(angle)*r;
            c.fillStyle=i%3?'#1a110965':'#fff3cfb8';
            c.fillRect(x,y,1+random()**3*9,1+random()*1.5);
          }
          for(const [x,y] of [[256,66],[66,325],[440,346]]){
            const g=c.createRadialGradient(x,y,12,x,y,76);
            g.addColorStop(0,'#170f04bb');g.addColorStop(1,'#271d1000');
            c.fillStyle=g;c.fillRect(x-76,y-76,152,152);
          }
        });
        mat.map=coat;
      }
      if(key==='mark'){mat.alphaMap=label;mat.alphaTest=.42;mat.side=T.DoubleSide;}
      if(key==='paint'||key==='grip'){mat.bumpMap=grain;mat.bumpScale=.0006;}
      result[key]=mat;
    }
    // Shared outdoor finish, independent of the dry display sample.
    ns.krotWet=w=>{
      const mat=result.paint;
      mat.roughness=.67-.46*w;
      mat.bumpMap=w>.05?drops:grain;
      mat.bumpScale=.0006+w*.004;
    };
    return result;
  };

  // A single, low-detail instanced draw serves all the middle-distance silhouettes.
  // This layer owns no game state. Only the near objects carry the detailed badge.
  ns.krotField=(T,scene)=>{
    const shape=new T.Shape();
    shape.moveTo(-.166,-.05);shape.quadraticCurveTo(-.22,-.142,0,-.125);
    shape.quadraticCurveTo(.22,-.142,.166,-.05);shape.lineTo(.049,.151);
    shape.quadraticCurveTo(0,.222,-.049,.151);shape.closePath();
    const low=new T.ExtrudeGeometry(shape,{steps:1,depth:.072,bevelEnabled:false,curveSegments:4});
    low.rotateX(-Math.PI/2);
    const olive=new T.MeshLambertMaterial({color:0x252811});
    const ground=new T.ShapeGeometry(shape,10);ground.rotateX(-Math.PI/2);
    const dark=new T.MeshBasicMaterial({color:0x130f08,transparent:true,opacity:.48,depthWrite:false});
    const pulse=new T.MeshBasicMaterial({color:0xffae28,toneMapped:false});
    const ring=new T.RingGeometry(.984,1,52);ring.rotateX(-Math.PI/2);
    const clod=new T.OctahedronGeometry(1);
    const debris=[0x3b2008,0x1b130a,0x41400d,0x6e511b].map(color=>new T.MeshLambertMaterial({color}));
    const scar=paint(T,128,c=>{
      const g=c.createRadialGradient(64,64,6,64,64,63);
      g.addColorStop(0,'#fff');g.addColorStop(.55,'#ffffff95');g.addColorStop(1,'#ffffff00');
      c.fillStyle=g;c.fillRect(0,0,128,128);
    });
    const plane=new T.PlaneGeometry(1,1);plane.rotateX(-Math.PI/2);
    for(const item of [ground,dark,pulse,ring,clod,plane,...debris])item.userData.forestSharedWeapon=true;
    scar.forestSharedSurface=true;
    const scale=3.12,unit=new T.Quaternion(),m=new T.Matrix4(),v=new T.Vector3().setScalar(scale);
    let far,capacity=0;
    const events=[];
    function begin(){
      if(far)far.count=0;
    }
    function distant(mesh){
      if(!far||far.count===capacity){
        const prev=far;
        capacity=capacity?capacity*2:16;
        far=new T.InstancedMesh(low,olive,capacity);far.count=0;
        far.name='krotDistant';far.frustumCulled=false;
        if(prev){
          far.instanceMatrix.array.set(prev.instanceMatrix.array);far.count=prev.count;
          scene.remove(prev);prev.dispose();
        }
        scene.add(far);
      }
      far.setMatrixAt(far.count++,m.compose(mesh.position,mesh.quaternion,v));
      far.instanceMatrix.needsUpdate=true;
    }
    let readyArc;
    function build(){
      const root=new T.Group(),body=ns.createKrot(T);
      const shade=new T.Mesh(ground,dark);shade.scale.setScalar(scale*1.11);
      body.scale.setScalar(scale);root.add(body,shade);
      const amber=body.children.find(o=>o.material.name==='krot-gold');
      // The first strip of the gold mesh is the curved inlay. Paint stays unlit.
      if(!readyArc){
        readyArc=new T.BufferGeometry();
        readyArc.setAttribute('position',new T.BufferAttribute(amber.geometry.attributes.position.array.slice(0,384*3),3));
        readyArc.userData.forestSharedWeapon=true;
      }
      // Only the short transition needs a private draw range.
      const strip=readyArc.clone();strip.userData={};
      const arc=new T.Mesh(strip,pulse);
      arc.position.y=.00065;arc.name='krotArc';body.add(arc);
      root.name='krotGround';return root;
    }
    function animate(d,range,reduced){
      const root=d.mesh,[body,shade]=root.children,age=d.age;
      const near=range<12*12||age<d.armTime||!d.settled;
      root.visible=near;
      if(!near){
        if(range<85*85)distant(root);
        return;
      }
      if(d.settled)return;
      const arc=body.getObjectByName('krotArc');
      arc.geometry.setDrawRange(0,6*Math.floor(64*T.MathUtils.smoothstep(age,.41,d.armTime)));
      const t=T.MathUtils.smoothstep(age,.185,.405);
      const moving=!reduced&&d.from&&t<1;
      body.visible=age>=.185;
      shade.visible=age>=.37;
      if(moving&&body.visible){
        if(!d.start){
          root.updateMatrixWorld(true);
          d.from.updateWorldMatrix(true,false);
          const initial=m.copy(root.matrixWorld).invert().multiply(d.from.matrixWorld);
          d.start=new T.Vector3();d.rotation=new T.Quaternion();
          initial.decompose(d.start,d.rotation,new T.Vector3());
        }
        body.position.copy(d.start).multiplyScalar(1-t);
        body.position.y+=.076*Math.sin(t*Math.PI);
        body.quaternion.copy(d.rotation).slerp(unit,t);
        body.scale.setScalar(1+(scale-1)*t);
      }else if(!moving){
        body.position.set(0,0,0);body.quaternion.identity();body.scale.setScalar(scale);
        d.from=d.start=d.rotation=null;
      }
      d.settled=age>=d.armTime;
      if(d.settled&&arc.geometry!==readyArc){arc.geometry.dispose();arc.geometry=readyArc;}
    }
    function scatter(mesh,blast,wet,light,reduced){
      const node=new T.Group(),count=reduced?0:blast?(light?9:24):5;
      node.name=blast?'krotBurst':'krotLeaves';
      node.position.copy(mesh.position);node.quaternion.copy(mesh.quaternion);
      const chips=new T.Group();node.add(chips);
      for(let i=0;i<count;i++){
        const piece=new T.Mesh(clod,debris[blast?i%4:2+i%2]);
        const s=(blast?.056:.025)*(1+i%5*.42);
        piece.scale.set(s,.26*s,(i%3===2?.34:.81)*s);chips.add(piece);
      }
      if(blast){
        const mark=new T.Mesh(plane,new T.MeshBasicMaterial({map:scar,color:0x160e06,opacity:.76,transparent:true,depthWrite:false}));
        mark.scale.set(2.6,1,2.38);mark.position.y=.009;node.add(mark);
        if(!reduced)for(let i=0;i<3;i++){
          const wave=new T.Mesh(ring,new T.MeshBasicMaterial({color:0xff9623,transparent:true,depthWrite:false,toneMapped:false}));
          wave.position.y=.05;node.add(wave);
        }
      }
      scene.add(node);events.push({node,blast,wet,age:0});
    }
    function tick(dt,dispose){
      begin();
      for(let i=events.length-1;i>=0;i--){
        const e=events[i],t=e.age+=dt,[chips,mark,...waves]=e.node.children;
        if(t>=(e.blast?10:.55)){
          scene.remove(e.node);dispose(e.node,true);events.splice(i,1);continue;
        }
        if(mark){
          mark.material.opacity=.76*(1-T.MathUtils.smoothstep(t,5,10));
          if(waves.length&&waves[0].visible)waves.forEach((w,k)=>{
            w.visible=t<.43;
            w.scale.setScalar((.26+2.32*(1-(1-Math.min(1,t/.43))**2))*(1-.18*k));
            w.material.opacity=.72*(1-T.MathUtils.smoothstep(t,.07,.43));
          });
        }
        if(!chips.visible)continue;
        chips.visible=t<(e.blast?1.15:.53);
        chips.children.forEach((p,j)=>{
          const a=j*2.4,r=e.blast?.14+t*(.9+j%7*.51):.33+.68*t;
          const h=.025+t*(e.blast?(3+j%9*.99)*(e.wet?.78:1):2.6)-10*t*t;
          p.visible=h>0;p.position.set(r*Math.cos(a),h,r*Math.sin(a));
          p.rotation.set(8*t+a,a+6*t,12*t);
        });
      }
    }
    function guide(){
      const line=new T.BufferGeometry().setFromPoints(shape.getPoints(12));
      line.rotateX(-Math.PI/2);
      const obj=new T.LineLoop(line,new T.LineBasicMaterial({color:0xffbf55,depthWrite:false,toneMapped:false}));
      obj.scale.setScalar(scale);scene.add(obj);return obj;
    }
    return {build,animate,scatter,tick,guide};
  };
})();

