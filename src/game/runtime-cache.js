(function attachRuntimeCache(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.game??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
const CACHE_VERSION = 'v2026-07-27-ultimate-6';
const CACHE_NAME = `forest-hunter-${CACHE_VERSION}`;
const THREE_SRC = document.getElementById('three-src')?.src || 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
function canUseRuntimeCache(){
  // Service Worker / Cache API intentionally work only in secure contexts.
  // file:// is left untouched so the game does not break when opened directly.
  return location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
}
async function pruneOldRuntimeCaches(){
  if(!('caches' in window))return;
  const names=await caches.keys();
  await Promise.all(names.map(n=>n.startsWith('forest-hunter-')&&n!==CACHE_NAME?caches.delete(n):false));
}
async function cacheGameAssets(force=false){
  if(!canUseRuntimeCache() || !('caches' in window)){
    console.warn('Forest Hunter cache: нужен запуск через localhost/HTTPS, file:// не поддерживает Cache API.');
    return false;
  }
  const urls=[location.href.split('#')[0],THREE_SRC];
  const cache=await caches.open(CACHE_NAME);
  if(!force){
    let missing=false;
    for(const url of urls){
      if(!(await cache.match(url))){missing=true;break;}
    }
    if(!missing){console.info('Forest Hunter cache: уже готов.');return true;}
  }
  const attempts=[];
  for(const url of urls){
    try{
      const sameOrigin=new URL(url,location.href).origin===location.origin;
      const res=await fetch(url,{cache:'reload',mode:sameOrigin?'same-origin':'cors'});
      if(!res.ok&&res.type!=='opaque')throw new Error(`HTTP ${res.status}`);
      await cache.put(url,res.clone());
    }catch(err){
      attempts.push(`${url}: ${err&&err.message?err.message:err}`);
    }
  }
  await pruneOldRuntimeCaches();
  if(attempts.length)console.warn('Forest Hunter cache: часть ресурсов не обновилась',attempts);
  else console.info(force?'Forest Hunter cache: обновлён.':'Forest Hunter cache: создан.');
  return attempts.length===0;
}
function initRuntimeCache(){
  // В одиночном HTML нет Service Worker, поэтому не перехватываем Ctrl+F5
  // и не создаём бесполезный Cache API-кэш, который браузер всё равно не использует.
}


  return {cacheGameAssets,initRuntimeCache};
});
