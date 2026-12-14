(function attachTreeSpatialIndex(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.game??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const TREE_CELL_SIZE=10;
  const TREE_MOVEMENT_RADIUS=1.6;
  // Flat coordinate pairs preserve the existing traversal and collision order.
  function createTreeSpatialIndex(){
    const cells=new Map();
    const key=(cx,cz)=>(cx+1000)*2001+(cz+1000);
    const cellKey=(x,z)=>key(Math.floor(x/TREE_CELL_SIZE),Math.floor(z/TREE_CELL_SIZE));
    function add(x,z){
      const k=cellKey(x,z);
      let a=cells.get(k);if(!a){a=[];cells.set(k,a);}a.push(x,z);
    }
    function remove(x,z){
      const k=cellKey(x,z),a=cells.get(k);
      if(!a)return false;
      for(let i=0;i<a.length;i+=2)if(a[i]===x&&a[i+1]===z){
        a.splice(i,2);if(!a.length)cells.delete(k);return true;
      }
      return false;
    }
    // Borrowed read-only array; callers must not mutate it.
    function get(cx,cz){return cells.get(key(cx,cz));}
    return {add,remove,get};
  }

  return {TREE_CELL_SIZE,TREE_MOVEMENT_RADIUS,createTreeSpatialIndex};
});
