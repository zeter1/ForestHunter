(()=>{
  'use strict';
  const assets=globalThis.ForestHunter.assets??={};
  // Legacy/proxy construction retains UUID/RNG order; skinned attachment is optional.
  assets.createBoarMesh=(THREE,boss,variant,variantKey)=>{
    const g=new THREE.Group();
    const skinCol = boss ? 0x5a0a0a : (variant?variant.skin:0x3d2817);
    const darkCol = boss ? 0x2a0505 : (variant?variant.dark:0x1f160f);
    const glowEmit = boss ? new THREE.Color(0.4,0,0) : new THREE.Color(0,0,0);
    const mk=(c,e=null)=>new THREE.MeshStandardMaterial({color:c,roughness:0.88,metalness:0,emissive:e||new THREE.Color(0,0,0)});
    const skin=mk(skinCol,glowEmit);
    const dark=mk(darkCol);
    const tusk=new THREE.MeshStandardMaterial({color:0xe8dcc0,roughness:0.28,metalness:0.12});
    const eye=new THREE.MeshStandardMaterial({color:boss?0xff0000:0xdd2200,emissive:new THREE.Color(boss?0.6:0.2,0,0),roughness:0.2,metalness:0});

    // Body
    const torso=new THREE.Mesh(new THREE.CylinderGeometry(0.46,0.56,1.2,10),skin.clone());
    torso.rotation.z=Math.PI/2; torso.position.y=0.76; torso.castShadow=true; g.add(torso);
    const back=new THREE.Mesh(new THREE.SphereGeometry(0.5,10,8),skin.clone());
    back.scale.set(1,0.72,1.2); back.position.set(0,0.94,0); back.castShadow=true; g.add(back);
    const belly=new THREE.Mesh(new THREE.SphereGeometry(0.46,10,8),skin.clone());
    belly.scale.set(0.88,0.65,1.1); belly.position.set(0,0.54,0.05); g.add(belly);

    // Bristle ridge
    for(let i=0;i<6;i++){
      const br=new THREE.Mesh(new THREE.ConeGeometry(0.038,0.22,4),dark.clone());
      br.position.set(0,1.16,-0.35+i*0.14); br.rotation.x=-0.25; g.add(br);
    }

    // Head
    const hg=new THREE.Group();
    const head=new THREE.Mesh(new THREE.BoxGeometry(0.54,0.54,0.72),skin.clone());
    head.position.set(0,0.04,0); head.castShadow=true; hg.add(head);
    const snout=new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.17,0.24,8),dark.clone());
    snout.rotation.x=Math.PI/2; snout.position.set(0,-0.04,0.47); hg.add(snout);
    // Nostrils
    const nGeo=new THREE.SphereGeometry(0.032,5,4);
    const nl=new THREE.Mesh(nGeo,dark.clone()); nl.position.set(0.055,-0.04,0.58); hg.add(nl);
    const nr=nl.clone(); nr.position.set(-0.055,-0.04,0.58); hg.add(nr);
    // Tusks
    [0.175,-0.175].forEach(tx=>{
      const t=new THREE.Mesh(new THREE.ConeGeometry(0.036,0.42,6),tusk.clone());
      t.rotation.x=Math.PI/2.1; t.position.set(tx,-0.18,0.49); hg.add(t);
    });
    // Eyes
    [0.175,-0.175].forEach(ex=>{
      const e=new THREE.Mesh(new THREE.SphereGeometry(0.068,8,8),eye.clone());
      e.position.set(ex,0.16,0.37); hg.add(e);
    });
    // Ears
    [0.25,-0.25].forEach(ex=>{
      const ea=new THREE.Mesh(new THREE.ConeGeometry(0.09,0.24,4),dark.clone());
      ea.position.set(ex,0.4,-0.04); ea.rotation.z=ex>0?-0.32:0.32; hg.add(ea);
    });
    if(boss){
      // Boss horns
      [0.2,-0.2].forEach(hx=>{
        const horn=new THREE.Mesh(new THREE.ConeGeometry(0.055,0.45,6),new THREE.MeshStandardMaterial({color:0x220000,roughness:0.4,metalness:0.3}));
        horn.position.set(hx,0.52,-0.05); horn.rotation.z=hx>0?-0.35:0.35; hg.add(horn);
      });
    }
    hg.position.set(0,0.88,0.96);
    hg.userData.hitZone='head';
    const headBaseZ=hg.position.z; g.add(hg);

    // Tail
    const tail=new THREE.Mesh(new THREE.CylinderGeometry(0.038,0.02,0.44),dark.clone());
    tail.rotation.x=Math.PI/2.3; tail.position.set(0,0.86,-0.92); g.add(tail);

    // Legs
    const legs=[];
    [[0.28,0.35,0.43],[-0.28,0.35,0.43],[0.28,0.35,-0.44],[-0.28,0.35,-0.44]].forEach(p=>{
      const lg=new THREE.Group();
      const up=new THREE.Mesh(new THREE.CylinderGeometry(0.077,0.066,0.34),dark.clone()); up.position.y=-0.17;
      const lo=new THREE.Mesh(new THREE.CylinderGeometry(0.062,0.046,0.3),dark.clone()); lo.position.y=-0.48;
      const hoof=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.08,0.1),new THREE.MeshStandardMaterial({color:0x111111,roughness:0.6})); hoof.position.y=-0.66;
      lg.add(up,lo,hoof); lg.position.set(...p); legs.push(lg); g.add(lg);
    });
    // Dedicated invisible combat hitboxes close the gaps between decorative body parts.
    const hitMat=new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,colorWrite:false});
    const bodyHit=new THREE.Mesh(new THREE.BoxGeometry(1.08,1.18,1.38),hitMat);bodyHit.position.set(0,.74,-.08);bodyHit.userData.hitZone='body';g.add(bodyHit);
    const headHit=new THREE.Mesh(new THREE.BoxGeometry(.76,.74,.88),hitMat.clone());headHit.position.set(0,.91,.95);headHit.userData.hitZone='head';g.add(headHit);
    const visual=assets.attachBoarVisual?.(THREE,g,hg,legs,variantKey);
    return {root:g,head:hg,headBaseZ,legs,visual};
  };
})();
