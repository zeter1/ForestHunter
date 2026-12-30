(function(ns){
  'use strict';
  // Scene resources are shared for the lifetime of this hunt. All world marks use depth testing.
  function createWorkshopView(THREE,scene,reduced){
    const tag=document.createElement('output');
    tag.id='workshop-readout';tag.hidden=true;tag.setAttribute('aria-live','off');document.body.append(tag);
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
    const c=canvas.getContext('2d'),g=c.createRadialGradient(32,32,1,32,32,32);
    g.addColorStop(0,'#fff');g.addColorStop(.24,'#ffffffe6');g.addColorStop(.66,'#ffffff55');g.addColorStop(1,'#ffffff00');
    c.fillStyle=g;c.fillRect(0,0,64,64);
    const map=new THREE.CanvasTexture(canvas);
    function sprite(color){
      const o=new THREE.Sprite(new THREE.SpriteMaterial({map,color,transparent:true,depthWrite:false,
        fog:false,toneMapped:false,blending:THREE.AdditiveBlending}));
      o.visible=false;scene.add(o);return o;
    }
    const dot=sprite(0xff1717),sprites=[],lines=[],fans=[];
    let used=0,ropes=0;
    function glow(p,x,y,z,w,h,color){
      if(used>=80)return;
      const o=sprites[used]??=sprite(color);used++;
      o.material.color.setHex(color);o.position.copy(p);
      o.position.x+=x;o.position.y+=y;o.position.z+=z;o.scale.set(w,h,1);o.visible=true;
    }
    function burn(p,t){
      const s=reduced()?0:Math.sin(t*19+p.x);
      glow(p,0,.79,0,1.8,2.4+s*.5,0xff5414);
      glow(p,.17,.6,0,.8,1.2-s*.24,0xffc635);
    }
    function pool(p,t,ground){
      for(let i=0;i<19;i++){
        const a=i*2.4,r=5.5*Math.sqrt(i/19),x=r*Math.sin(a),z=r*Math.cos(a);
        glow(p,x,ground(p.x+x,p.z+z)-p.y+.36,z,2.7,reduced()?1.8:1.75+.55*Math.sin(t*13+i),i%3?0xff5d0e:0xffb521);
      }
    }
    function rope(from,to){
      if(!lines[ropes]){
        const geometry=new THREE.BufferGeometry().setFromPoints([from,to]);
        const line=new THREE.Line(geometry,new THREE.LineBasicMaterial({color:0xe9c279}));
        line.frustumCulled=false;scene.add(line);lines.push(line);
      }
      const line=lines[ropes++],a=line.geometry.attributes.position;
      a.setXYZ(0,from.x,from.y+.08,from.z);a.setXYZ(1,to.x,to.y+.75,to.z);a.needsUpdate=true;line.visible=true;
    }
    function begin(dt){
      while(used)sprites[--used].visible=false;
      while(ropes)lines[--ropes].visible=false;
      for(let j=fans.length-1;j>=0;j--){
        const f=fans[j];f.age+=dt;
        if(f.age>.33){fans.splice(j,1);continue;}
        const n=reduced()?4:12;
        for(let i=0;i<n;i++){
          const d=f.distance*Math.min(1,(f.age+.04)*(1+i/n)*2),r=d*i/n*.32;
          const p=f.ray.at(d,new THREE.Vector3());
          glow(p,Math.sin(i*2.4)*r,Math.cos(i*2.4)*r*.55,Math.sin(i)*r,d*.21,d*.25,i%2?0xffb630:0xff5305);
        }
      }
    }
    function hud(label,ray,distance){
      if(tag.textContent!==label)tag.textContent=label;
      tag.hidden=!label;
      dot.visible=!!ray&&distance>0&&distance<130;
      if(dot.visible){
        ray.at(Math.max(.02,distance-.04),dot.position);
        dot.scale.setScalar(Math.max(.012,distance*.023));
      }
    }
    const thermal=new THREE.MeshBasicMaterial({color:0xffac37,fog:false,toneMapped:false});
    const core=new THREE.MeshBasicMaterial({color:0xfff1a4,fog:false,toneMapped:false});
    function vision(animals,render,near=null){
      const changed=[];
      try{
        for(const b of animals)if(!b.dead&&!b.removed&&(!near||b.mesh.position.distanceToSquared(near)<=40**2))b.mesh.traverseVisible(o=>{
          if(!o.isMesh||o.material?.visible===false||o.material?.opacity===0||o.material?.colorWrite===false)return;
          changed.push([o,o.material]);o.material=o.userData.hitZone==='head'||o===b.head?core:thermal;
        });
        render();
      }finally{for(const [mesh,material] of changed)mesh.material=material;}
    }
    return {begin,hud,burn,pool,rope,vision,poison:(p,t)=>glow(p,0,1,0,1.3,1.1,0x68f439),
      cone:(ray,distance)=>fans.push({ray:ray.clone(),distance,age:0})};
  }
  (ns.ui??={}).createWorkshopView=createWorkshopView;
})(globalThis.ForestHunter);
