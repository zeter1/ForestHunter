// Shared, bounded impact particles for bullets and sword cuts.
(() => {
  'use strict';

  const assets = ForestHunter.assets;
  const profiles = {
    pistol: {count:15, strength:1, spread:1, holeDiameter:.009},
    smg: {count:12, strength:.88, spread:.92, holeDiameter:.009},
    shotgun: {count:19, strength:1.13, spread:1.55, holeDiameter:.0048},
    rifle: {count:17, strength:1.13, spread:1.04, holeDiameter:.0076},
    sniper: {count:18, strength:1.26, spread:.84, holeDiameter:.0127}
  };

  function makeMistTexture(T) {
    const size = 64;
    const pixels = new Uint8Array(size * size * 4);
    // Overlapping wisps give the silhouette a broken edge and gaps.
    const lobes = [
      [-.23, .06, .48, .23, .9], [.19, -.04, .52, .31, .75],
      [.35, .29, .33, .24, .52], [-.43, -.22, .26, .18, .48],
      [.08, -.34, .41, .18, .49], [-.16, .40, .25, .17, .32]
    ];
    for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
      const u = 2 * (x+.5) / size - 1;
      const v = 2 * (y+.5) / size - 1;
      let opacity = 0;
      for (const [cx,cy,rx,ry,weight] of lobes) {
        const dx = (u-cx)/rx, dy = (v-cy)/ry;
        const falloff = Math.max(0, 1-dx*dx-dy*dy);
        opacity = Math.max(opacity, weight*falloff*falloff);
      }
      const grain = .76+.12*Math.sin(93*u+61*v)*Math.cos(73*v+u)+.12*Math.sin(47*u-83*v);
      const i = 4*(y*size+x);
      pixels[i] = pixels[i+1] = pixels[i+2] = 255;
      pixels[i+3] = 255*opacity*grain;
    }
    const texture = new T.DataTexture(pixels, size, size, T.RGBAFormat);
    texture.magFilter = T.LinearFilter;
    texture.minFilter = T.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
  }

  function createBulletBlood(T, scene, groundHeight) {
    const random = ForestHunter.core.createSeededRng(0xa641f3b2);
    const lastShotByBoar = new WeakMap();
    const colors = [0x260408,0x380608,0x500a0c,0x31090b].map(hex => new T.Color(hex));
    const dropGeometry = new T.LatheGeometry([
      [0,-.70],[.11,-.44],[.28,-.19],[.48,.06],[.50,.26],[.33,.46],[0,.54]
    ].map(([x,y]) => new T.Vector2(x,y)), 8);
    const drops = Array.from({length:80}, () => ({position:new T.Vector3(), velocity:new T.Vector3(), life:0}));
    const mesh = new T.InstancedMesh(dropGeometry, new T.MeshPhongMaterial({
      color:0xffffff, specular:0x0e0304, shininess:35
    }), drops.length);
    mesh.name = 'boar-bullet-blood-drops';
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(drops.length-1, colors[0]);
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    scene.add(mesh);

    const mistTexture = makeMistTexture(T);
    const mist = new T.Group();
    mist.name = 'boar-bullet-blood-mist';
    const wisps = Array.from({length:12}, () => {
      const sprite = new T.Sprite(new T.SpriteMaterial({
        map:mistTexture, transparent:true, depthWrite:false, color:0x791822
      }));
      sprite.visible = false;
      mist.add(sprite);
      return {sprite, velocity:new T.Vector3(), life:0};
    });
    scene.add(mist);

    const origin = new T.Vector3(), normal = new T.Vector3(), direction = new T.Vector3();
    const across = new T.Vector3(), along = new T.Vector3();
    const up = new T.Vector3(0,1,0), right = new T.Vector3(1,0,0);
    const transform = new T.Object3D(), axis = new T.Vector3();
    const localRay = new T.Ray(), inverse = new T.Matrix4(), normalMatrix = new T.Matrix3();
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), point = new T.Vector3();
    const closestPoint = new T.Vector3(), weights = new T.Vector3(), restPoint = new T.Vector3();
    const restNormal = new T.Vector3(), restDown = new T.Vector3();
    const closestFace = new T.Triangle(a,b,c), proxyPoint = new T.Vector3();
    const corpseBounds = new T.Sphere();
    const cutRay = new T.Ray(), stroke = new T.Vector3(), bindStroke = new T.Vector3();
    const boneMatrix = new T.Matrix4(), boneLinear = [];
    const skinIndices = new T.Vector4(), skinWeights = new T.Vector4();
    const morphOffset = new T.Vector3(), boneOffset = new T.Vector3();
    let posedVertices = new Float32Array(0);
    let nextDrop = 0, nextWisp = 0;

    function prepareSkin(skin, ray) {
      inverse.copy(skin.matrixWorld).invert();
      localRay.copy(ray).applyMatrix4(inverse);
      restDown.set(0,-1,0).transformDirection(inverse);
      const {position:positions,skinIndex,skinWeight}=skin.geometry.attributes;
      const morph = skin.geometry.morphAttributes.position?.[0];
      const influence = skin.morphTargetInfluences?.[0]||0;
      if (morph&&influence) {
        const {bones,boneInverses}=skin.skeleton;
        for (let i=0; i<bones.length; i++) {
          boneMatrix.multiplyMatrices(bones[i].matrixWorld,boneInverses[i]).multiply(skin.bindMatrix)
            .premultiply(skin.bindMatrixInverse);
          (boneLinear[i]??=new T.Matrix3()).setFromMatrix4(boneMatrix);
        }
      }
      if (posedVertices.length<positions.array.length) posedVertices = new Float32Array(positions.array.length);
      for (let i=0; i<positions.count; i++) {
        skin.boneTransform(i,point);
        // Three r128 reads the base vertex itself. Apply the relative morph through the same bone weights.
        if (morph&&influence&&morphOffset.fromBufferAttribute(morph,i).lengthSq()>0) {
          skinIndices.fromBufferAttribute(skinIndex,i);
          skinWeights.fromBufferAttribute(skinWeight,i);
          for (let j=0; j<4; j++) {
            const weight=skinWeights.getComponent(j)*influence;
            if (weight) point.addScaledVector(boneOffset.copy(morphOffset).applyMatrix3(boneLinear[skinIndices.getComponent(j)]),weight);
          }
        }
        point.toArray(posedVertices,i*3);
      }
    }

    function readTriangle(indices, offset) {
      a.fromArray(posedVertices,indices[offset]*3);
      b.fromArray(posedVertices,indices[offset+1]*3);
      c.fromArray(posedVertices,indices[offset+2]*3);
    }

    function findTriangle(indices, nearest, fallback=null) {
      let triangle = -1;
      for (let i=0; i<indices.length; i+=3) {
        readTriangle(indices,i);
        if (fallback) {
          if (closestFace.getNormal(weights).dot(localRay.direction)>=-.03) continue;
          closestFace.closestPointToPoint(fallback,point);
        }else if (!localRay.intersectTriangle(a,b,c,true,point)) continue;
        const distance = (fallback||localRay.origin).distanceToSquared(point);
        if (distance>=nearest) continue;
        nearest = distance;
        triangle = i;
        closestPoint.copy(point);
      }
      return triangle;
    }

    function readSurface(skin, triangle, blade=null) {
      const {index,attributes:{position:positions}}=skin.geometry;
      const indices=index.array;
      const ia = indices[triangle], ib = indices[triangle+1], ic = indices[triangle+2];
      readTriangle(indices,triangle);
      T.Triangle.getBarycoord(closestPoint,a,b,c,weights);
      if(blade){
        // Transport the blade tangent through the same triangle into the rest pose.
        point.copy(blade).transformDirection(inverse).add(closestPoint);
        T.Triangle.getBarycoord(point,a,b,c,bindStroke).sub(weights);
      }
      origin.copy(closestPoint).applyMatrix4(skin.matrixWorld);
      normal.subVectors(b,a).cross(c.sub(a)).applyNormalMatrix(normalMatrix.getNormalMatrix(skin.matrixWorld));
      // The material reads unposed coordinates so the mark follows the skin.
      a.fromBufferAttribute(positions,ia);
      b.fromBufferAttribute(positions,ib);
      c.fromBufferAttribute(positions,ic);
      restPoint.copy(a).multiplyScalar(weights.x).addScaledVector(b,weights.y).addScaledVector(c,weights.z);
      b.sub(a);c.sub(a);
      restNormal.crossVectors(b,c).normalize();
      if(blade){
        const {y,z}=bindStroke;
        bindStroke.copy(b).multiplyScalar(y).addScaledVector(c,z);
        if(bindStroke.lengthSq()<1e-6)bindStroke.crossVectors(restNormal,Math.abs(restNormal.y)>.9?right:up);
        bindStroke.normalize();
      }
    }

    // Choose the joint with the strongest influence at this particular skin contact.
    // Bone references survive changes of mesh detail and the transition into the death pose.
    function contactBone(skin,triangle) {
      const {index,attributes:{skinIndex,skinWeight}}=skin.geometry;
      const influence=new Float32Array(skin.skeleton.bones.length);
      for(let i=0;i<3;i++){
        const vertex=index.array[triangle+i];
        skinIndices.fromBufferAttribute(skinIndex,vertex);
        skinWeights.fromBufferAttribute(skinWeight,vertex);
        for(let j=0;j<4;j++)influence[skinIndices.getComponent(j)]+=weights.getComponent(i)*skinWeights.getComponent(j);
      }
      return skin.skeleton.bones[influence.indexOf(Math.max(...influence))];
    }
    function arrowContact(boar,hit,ray) {
      const contact={anchor:boar.mesh};
      findSurface(boar,hit,ray,contact);
      contact.point=origin.clone();
      return contact;
    }
    function findSurface(boar,hit,ray,attachment=null,blade=null) {
      origin.copy(hit.point);
      if (hit.face) normal.copy(hit.face.normal).applyNormalMatrix(normalMatrix.getNormalMatrix(hit.object.matrixWorld));
      else normal.copy(ray.direction).negate();
      if (normal.dot(ray.direction)>0) normal.negate();
      const skin=boar.visual?.mesh;
      if (!skin?.visible) return false;
      prepareSkin(skin,ray);
      if(blade)ray.at(hit.distance+.3,proxyPoint);
      else proxyPoint.copy(hit.point);
      proxyPoint.applyMatrix4(inverse);
      const depth=point.subVectors(proxyPoint,localRay.origin).dot(localRay.direction);
      const start=Math.max(0,depth-.65);
      localRay.origin.addScaledVector(localRay.direction,start);
      const indices=skin.geometry.index.array;
      let triangle=findTriangle(indices,(depth+.65-start)**2);
      // A shot accepted by a larger combat hitbox can graze past the rendered mesh.
      if (triangle<0) triangle=findTriangle(indices,Infinity,proxyPoint);
      if (triangle<0) return false;
      readSurface(skin,triangle,blade);
      if(attachment)attachment.anchor=contactBone(skin,triangle);
      return true;
    }

    function hitCorpse(boars,ray,maxDistance,attach=false) {
      let contact=null;
      let limit=maxDistance;
      for (const boar of boars) {
        if (!boar.dead||boar.removed||!boar.mesh.visible||!boar.visual?.mesh.visible) continue;
        const skin=boar.visual.mesh;
        corpseBounds.center.copy(boar.mesh.position);
        corpseBounds.radius=2.8*boar.mesh.scale.x;
        const entry=ray.intersectSphere(corpseBounds,point);
        if (!entry||(!corpseBounds.containsPoint(ray.origin)&&entry.distanceToSquared(ray.origin)>=limit*limit)) continue;
        boar.mesh.updateMatrixWorld(true);
        prepareSkin(skin,ray);
        const triangle=findTriangle(skin.geometry.index.array,(limit/boar.mesh.scale.x)**2);
        if (triangle<0) continue;
        readSurface(skin,triangle);
        const distance=origin.distanceTo(ray.origin);
        if (distance>=limit) continue;
        limit=distance;
        contact={boar,point:origin.clone(),normal:normal.clone(),restPoint:restPoint.clone(),
          restNormal:restNormal.clone(),restDown:restDown.clone(),distance};
        if(attach)contact.anchor=contactBone(skin,triangle);
      }
      return contact;
    }

    function emit(boar, hit, ray, weaponType, shot, light, prepared=false) {
      const profile = profiles[weaponType];
      const pellet = weaponType==='shotgun';
      const repeated = lastShotByBoar.get(boar)===shot;
      if (repeated && !pellet) return;

      const onSkin = prepared||findSurface(boar,hit,ray);
      if (prepared) {
        origin.copy(hit.point);
        normal.copy(hit.normal);
        restPoint.copy(hit.restPoint);
        restNormal.copy(hit.restNormal);
        restDown.copy(hit.restDown);
      }
      // Separate skin contacts, but only one spray per boar and volley.
      if (onSkin) {
        const holeRadius = profile.holeDiameter/(2*boar.mesh.scale.x);
        boar.visual.markBulletHit(restPoint,holeRadius,restNormal,restDown,pellet);
      }
      if (repeated) return;
      lastShotByBoar.set(boar,shot);
      origin.addScaledVector(normal,.025);
      const drift = ray.direction.dot(normal);
      direction.copy(ray.direction).addScaledVector(normal,.92-drift).addScaledVector(up,.17).normalize();
      across.crossVectors(Math.abs(direction.y)>.9?right:up,direction).normalize();
      along.crossVectors(direction,across);
      const distant = hit.distance>26;
      const reduced = light || distant || !onSkin;
      const count = reduced ? Math.ceil(profile.count*.55) : profile.count;
      const size = profile.strength*(boar.isBoss?1.22:1)*(onSkin?1:.64);
      for (let i=0; i<count; i++) {
        const drop = drops[nextDrop];
        nextDrop = (nextDrop+1)%drops.length;
        const streak = i<Math.ceil(count*.3);
        const speed = (.64+random()*.72)*(streak?4.8:3.1)*Math.sqrt(size);
        drop.position.copy(origin).addScaledVector(across,(random()-.5)*.045*size);
        drop.velocity.copy(direction).multiplyScalar(speed)
          .addScaledVector(across,(random()-.43)*speed*1.22*profile.spread)
          .addScaledVector(along,(random()-.46)*speed*.83*profile.spread);
        const outward = drop.velocity.dot(normal);
        if (outward<.4) drop.velocity.addScaledVector(normal,.4-outward);
        drop.size = (.007+random()*.015)*size*(streak?1.08:1);
        drop.length = drop.size*(streak?2.45+random()*2.2:1+random()*.72);
        drop.life = drop.duration = (streak?.23:.33)+random()*.17;
        drop.color = colors[Math.floor(random()*colors.length)];
      }

      if (!reduced) for (let i=0; i<2; i++) {
        const puff = wisps[nextWisp];
        nextWisp = (nextWisp+1)%wisps.length;
        puff.sprite.visible = true;
        puff.sprite.position.copy(origin).addScaledVector(direction,.06+i*.05);
        puff.sprite.material.rotation = (random()-.5)*1.6;
        puff.sprite.material.opacity = 0;
        puff.velocity.copy(direction).multiplyScalar(1.7+i*.82).addScaledVector(across,(i-.5)*.58);
        puff.life = puff.duration = .19+i*.045;
        puff.size = (.51+i*.13)*size;
      }
    }

    // Combat tests the full sweep at chest height. Paint only the already
    // accepted target, near the visible crossing of the blade and the coat.
    function emitCut(boar,hit,ray,cut,light,eye) {
      across.crossVectors(ray.direction,up).normalize();
      cutRay.set(eye,ray.direction);
      cutRay.direction.applyAxisAngle(across,cut.reverse?.072:.125);
      stroke.copy(across).multiplyScalar(cut.heavy?-.22:cut.reverse?1:-1)
        .addScaledVector(up,cut.heavy?-1:cut.reverse?.38:-.52).normalize();
      const onSkin=findSurface(boar,hit,cutRay,null,stroke);
      if(onSkin)boar.visual.markSwordCut(restPoint,restNormal,bindStroke,cut.heavy);
      const contact=origin.clone();
      if(origin.distanceToSquared(cutRay.origin)<.09)return contact;
      origin.addScaledVector(normal,.018);
      // The leading drops follow the edge. Finer droplets fan out and lose
      // speed under the shared drag/gravity update. No extra scene objects.
      const count=light?7:cut.heavy?27:19;
      const speed=cut.heavy?1.18:1;
      for(let i=0;i<count;i++){
        const drop=drops[nextDrop];
        nextDrop=(nextDrop+1)%drops.length;
        const streak=i<count*.28;
        drop.position.copy(origin).addScaledVector(stroke,(random()-.5)*.16);
        drop.velocity.copy(stroke).multiplyScalar((streak?1.6+random()*1.7:random()*1.75-.32)*speed)
          .addScaledVector(across,(random()-.5)*(cut.heavy?3.7:1.75))
          .addScaledVector(up,.88+(random()-.5)*2.65);
        // Preserve the sideways momentum even on the sloping shoulder.
        const outward=.61+random()*1.08;
        drop.velocity.addScaledVector(normal,Math.max(0,outward-drop.velocity.dot(normal)));
        drop.size=(.006+random()*.012)*speed;
        drop.length=drop.size*(streak?2.45+random()*1.35:1+random()*.87);
        drop.life=drop.duration=.18+random()*.21;
        drop.color=colors[Math.floor(random()*colors.length)];
      }
      if(!light)for(let i=0;i<(cut.heavy?3:2);i++){
        const puff=wisps[nextWisp];
        nextWisp=(nextWisp+1)%wisps.length;
        puff.sprite.visible=true;
        puff.sprite.position.copy(origin).addScaledVector(stroke,.08*(i-.5));
        puff.sprite.material.rotation=(random()-.5)*1.6;
        puff.sprite.material.opacity=0;
        puff.velocity.copy(stroke).multiplyScalar(.7+i*.43).addScaledVector(normal,.67).addScaledVector(up,.45);
        puff.life=puff.duration=.155+i*.026;
        puff.size=(.36+i*.05)*speed;
      }
      return contact;
    }

    function update(dt) {
      let count = 0;
      const drag = Math.exp(-2.4*dt);
      for (const drop of drops) {
        if (drop.life<=0) continue;
        drop.life -= dt;
        if (drop.life<=0) continue;
        drop.velocity.multiplyScalar(drag);
        drop.velocity.y -= 9.8*dt;
        drop.position.addScaledVector(drop.velocity,dt);
        if (drop.position.y<=groundHeight(drop.position.x,drop.position.z)) {
          drop.life = 0;
          continue;
        }
        const remaining = drop.life/drop.duration;
        const taper = Math.min(1, remaining*3);
        const width = drop.size*taper;
        const length = width+(drop.length-drop.size)*remaining*taper;
        transform.position.copy(drop.position);
        axis.copy(drop.velocity).normalize();
        transform.quaternion.setFromUnitVectors(up,axis);
        transform.scale.set(width,length,width*.84);
        transform.updateMatrix();
        mesh.setMatrixAt(count,transform.matrix);
        mesh.setColorAt(count,drop.color);
        count++;
      }
      mesh.count = count;
      mesh.visible = count>0;
      if (count) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
      for (const puff of wisps) {
        if (!puff.sprite.visible) continue;
        puff.life -= dt;
        if (puff.life<=0) { puff.sprite.visible = false; continue; }
        const age = 1-puff.life/puff.duration;
        puff.sprite.position.addScaledVector(puff.velocity,dt);
        const width = puff.size*(.78+1.14*age);
        puff.sprite.scale.set(width,width*.71,1);
        puff.sprite.material.opacity = .74*(1-age)*(1-age);
      }
    }

    return {
      supports: weaponType => Object.hasOwn(profiles,weaponType),
      emit, emitCut, hitCorpse, arrowContact, update
    };
  }

  assets.createBulletBlood = (...args) => assets.withVisualRandom(() => createBulletBlood(...args));
})();
