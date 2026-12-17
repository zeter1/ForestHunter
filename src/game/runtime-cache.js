(function attachRuntimeCache(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  const ns=root.ForestHunter??=(Object.create(null));
  Object.assign(ns.game??=(Object.create(null)),api);
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  // Source files are mutable. Only a complete versioned package has a
  // worker and an integrity manifest. Never block startup or touch saves.
  async function cacheGameAssets(){
    const build=document.querySelector('meta[name="game-version"]')?.dataset.build;
    if(!/^[a-f0-9]{12}$/.test(build)||!window.isSecureContext||
        !/^https?:$/.test(location.protocol)||!('serviceWorker' in navigator))return false;
    const scope=new URL('./',location.href);
    if(scope.pathname==='/')return false;
    const worker=new URL('fh-sw.js',scope).href;
    const sw=navigator.serviceWorker;
    const previous=await sw.getRegistration(scope.href);
    if(previous?.scope===scope.href&&[previous.installing,previous.waiting,previous.active]
      .some(w=>w&&w.scriptURL!==worker))return false;
    const registration=await sw.register(worker,{scope:scope.href,updateViaCache:'none'});
    // Navigations already trigger a browser update check. Also pick up
    // releases during long sessions, without refreshing an active hunt.
    let checked=Date.now();
    const update=()=>{
      if(document.hidden||!navigator.onLine||registration.installing||
          Date.now()-checked<15*60*1000)return;
      checked=Date.now();
      registration.update().catch(err=>console.warn('Forest Hunter update:',err.name));
    };
    document.addEventListener('visibilitychange',update);
    window.addEventListener('online',update);
    window.setInterval(update,15*60*1000);
    return true;
  }
  function initRuntimeCache(){
    const start=()=>cacheGameAssets().catch(err=>console.warn('Forest Hunter offline:',err.name));
    if(document.readyState==='complete')start();
    else window.addEventListener('load',start,{once:true});
  }
  return {cacheGameAssets,initRuntimeCache};
});
