(function attachForestWeaponGeometry(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.weapons??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function createForestWeaponGeometry(){
  'use strict';
  function rayCircleDistanceXZ(ray,center,radius,maxDist,height){
    const ox=(Number(ray?.origin?.x)||0)-(Number(center?.x)||0),oz=(Number(ray?.origin?.z)||0)-(Number(center?.z)||0);
    const dx=Number(ray?.direction?.x)||0,dz=Number(ray?.direction?.z)||0,a=dx*dx+dz*dz;
    if(a<1e-8)return null;
    const r=Math.max(0,Number(radius)||0),b=2*(ox*dx+oz*dz),cc=ox*ox+oz*oz-r*r,disc=b*b-4*a*cc;
    if(disc<0)return null;
    const root=Math.sqrt(disc);let t=(-b-root)/(2*a);if(t<0)t=(-b+root)/(2*a);
    if(t<0||t>Number(maxDist))return null;
    const y=(Number(ray?.origin?.y)||0)+(Number(ray?.direction?.y)||0)*t;
    if(y<(center?.baseY??0)+.02||y>Number(height))return null;
    return t;
  }
  function solidCircleStop(x,z,dx,dz,a,skin,cx,cz,r,stop){
    const ox=x-cx,oz=z-cz;
    const c=ox*ox+oz*oz-r*r,b=ox*dx+oz*dz;
    if(c<=0)return b<0?0:stop;
    if(b>=0)return stop;
    const disc=b*b-a*c;
    if(disc<=0)return stop;
    const t=c/(-b+Math.sqrt(disc));
    return t<stop?Math.max(0,t-skin):stop;
  }
  function insideWall(x,z,box,pad){
    return x>box.min.x-pad&&x<box.max.x+pad&&z>box.min.z-pad&&z<box.max.z+pad;
  }
  function shopWallStop(x,z,dx,dz,box,pad,skin,stop){
    const minX=box.min.x-pad,maxX=box.max.x+pad,minZ=box.min.z-pad,maxZ=box.max.z+pad;
    if(insideWall(x,z,box,pad)){
      const distances=[x-minX,maxX-x,z-minZ,maxZ-z];
      const nearest=Math.min(...distances);
      return distances.some((d,i)=>d<=nearest+1e-8&&[-dx,dx,-dz,dz][i]>0)?stop:0;
    }
    let enter=0,exit=stop;
    for(const [p,d,min,max] of [[x,dx,minX,maxX],[z,dz,minZ,maxZ]]){
      if(Math.abs(d)<1e-12){if(p<=min||p>=max)return stop;continue;}
      const a=(min-p)/d,b=(max-p)/d;
      enter=Math.max(enter,Math.min(a,b));exit=Math.min(exit,Math.max(a,b));
      if(exit<=enter)return stop;
    }
    return enter<stop?Math.max(0,enter-skin):stop;
  }
  // Signed gap and strict-interior sweep for symmetric convex support planes.
  function convexSupportGapXZ(x,z,normals,support,scale){
    let gap=-Infinity;
    for(let i=0;i<normals.length;i++){
      const n=normals[i],r=support[Math.min(i,normals.length-i)]*scale;
      gap=Math.max(gap,x*n[0]+z*n[1]-r);
    }
    return gap;
  }
  function convexSupportSweepFractionXZ(x,z,vx,vz,distance,normals,support,scale){
    let entry=0,exit=1,maxGap=-Infinity,maxRate=-Infinity;
    for(let i=0;i<normals.length;i++){
      const n=normals[i],g=x*n[0]+z*n[1]-support[Math.min(i,normals.length-i)]*scale;
      const rate=vx*n[0]+vz*n[1];
      if(g>maxGap+1e-10){maxGap=g;maxRate=rate;}
      else if(g>=maxGap-1e-10){maxGap=Math.max(maxGap,g);maxRate=Math.max(maxRate,rate);}
      // World-to-local rotation introduces roundoff at exact tangency.
      // Treat only sub-nanometric signed gaps/rates as parallel contact.
      if(Math.abs(rate)<=1e-10){if(g>=-1e-10)return 1;}
      else if(rate<0)entry=Math.max(entry,-g/rate);
      else exit=Math.min(exit,-g/rate);
      if(entry>=exit-1e-12)return 1; // No strict interior on this segment.
    }
    if(maxGap<0)return maxRate>=-1e-10?1:0;
    return Math.max(0,entry-1e-4/distance);
  }
  return {rayCircleDistanceXZ,solidCircleStop,insideWall,shopWallStop,convexSupportGapXZ,convexSupportSweepFractionXZ};
});
