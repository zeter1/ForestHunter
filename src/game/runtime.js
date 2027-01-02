
if(!window.THREE){
  const failedUi=globalThis.ForestHunter?.ui;
  const failedLanguage=failedUi?.menu?.prefs?.language==='en'?'en':'ru';
  document.documentElement.lang=failedLanguage;
  const failedText=(key,fallback)=>failedUi?.gameLocale?.format(key,{},failedLanguage)||fallback;
  document.getElementById('gc').innerHTML=`
    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:#071007;color:#fff;padding:30px;text-align:center;font-family:Segoe UI,sans-serif">
      <div style="max-width:720px;background:rgba(0,0,0,.65);border:1px solid #775500;border-radius:16px;padding:28px">
        <h1 style="color:#ffaa00;margin-bottom:14px">${failedText('loadFailureTitle','Не удалось загрузить Three.js')}</h1>
        <p style="line-height:1.6;color:#ddd">${failedText('loadFailureBody','Проверьте подключение к интернету и перезагрузите страницу. Игра попробовала загрузить библиотеку с двух серверов.')}</p>
      </div>
    </div>`;
}else{
// ===== MODULE BINDINGS =====
const ForestHunter=globalThis.ForestHunter;
if(!ForestHunter?.core||!ForestHunter?.game||!ForestHunter?.ai||!ForestHunter?.weapons||!ForestHunter?.audio||!ForestHunter?.ui){
  throw new Error('Forest Hunter modules were not loaded in the expected order');
}
const {readJson,writeJson}=ForestHunter.core;
const {SEA_LEVEL,ICE_LEVEL,createBreath,stepBreath,wadingSpeed,BREATH_SECONDS}=ForestHunter.game;
const playerLimit=ForestHunter.game.CFG.worldSize/2+40;
const {createHuntContract,advanceHuntContract,initRuntimeCache,TREE_CELL_SIZE,TREE_MOVEMENT_RADIUS,createTreeSpatialIndex}=ForestHunter.game;
const {CFG,playerMoveSpeed,pointerLockChangeIntent,createEnvironmentSystem,mastery,GEAR,gearInstalled,applyGear,advanceXpState,SHOP_PRICES,SHOP_AMMO,killPoints,killStreakPoints,killXpReward,killCash,shopOffer,createShopStock,restockShop,stockOffer,shopPurchaseQuote,createShopCart,shopSaleOffer,returnShopStock,awardShopTrophy,addShopReputation,shopReputationDiscount,SHOP_TROPHIES}=ForestHunter.game;
const {DIFFICULTIES,BOAR_VARIANTS,BS,findBoarRoute,boarStrikeFacesPlayer,canJoinAttack,queueMovementDecision,chargeSpeed,chooseVariant,boarCap,visitSpawnCandidates,rollBoarStats,stepBoarState}=ForestHunter.ai;
const {WDEFS,AMMO_NAMES,createWeapon,requiresAim,weaponFireGate,rollShotDamage,shotSpread,beginReloadState,reloadProgress,stepReloadFrame,advanceDeployableState,selectDeployableTarget,blastFalloff,selectHitCandidate,processPelletContacts,isStalePelletContact,reloadCueNames,rayCircleDistanceXZ,solidCircleStop,insideWall,shopWallStop,convexSupportGapXZ,convexSupportSweepFractionXZ}=ForestHunter.weapons;
const {createAudioSystem}=ForestHunter.audio;
const {createDomCache,buildPlayerHud,buildWeaponHud,buildContractHud,buildDeployableHud,countAliveBoars,selectNavigatorShop,buildNavigatorModel,createShopGuideState,isCombatHud,needsReloadHint}=ForestHunter.ui;
const menu=ForestHunter.ui.menu;
const gameLocale=ForestHunter.ui.gameLocale;
const gameMessage=gameLocale.message;
const gameText=(key,args={},fallback='')=>gameLocale.format(key,args,menu.prefs.language,fallback);
const weaponMessage=(type,fallback='')=>gameMessage('weapon.'+type,{},fallback);
const ammoMessage=(type,fallback='')=>gameMessage('ammo.'+type,{},fallback);
let appliedGameLanguage=null;
function renderGameMessage(value){
  if(value?.key==='upgradeAcquired'&&menu.prefs.language==='en')return gameText(value.key,{name:ForestHunter.ui.locale.translate(value.args.name)});
  return gameLocale.render(value,menu.prefs.language);
}
function applyGameLanguage(language){
  if(appliedGameLanguage===language)return;
  appliedGameLanguage=language;
  for(const [id,key] of Object.entries({'reload-label':'reload','boss-name':'bossName','esc-hint':'hud.pause','hint-target':'navEquip','wheel-hint':'navWheel','cash-label':'hud.cashLabel','enemy-legend':'enemyLegend'})){
    document.getElementById(id).textContent=gameText(key);
  }
  DOM.reloadAction.textContent=gameText('hud.reload');
  for(const [id,key] of Object.entries({score:'score',lvl:'level',bcount:'boars',kcount:'kills'})){
    document.getElementById(id).firstChild.nodeValue=gameText(key);
  }
  const comboLabel=gameText('combo',{count:Math.max(1,P.combo)});
  DOM.combo.textContent=comboLabel;HUD_LAST.comboLabel=comboLabel;
  if(P.weapons.length)updateSlots();
  const msg=document.getElementById('msg');
  if(msg._gameMessage!=null)msg.textContent=renderGameMessage(msg._gameMessage);
  DOM.eventFeed?.querySelectorAll('.feed-item').forEach(item=>{if(item._gameMessage!=null)item.textContent=renderGameMessage(item._gameMessage);});
  const hint=document.getElementById('pickup-hint');
  if(hint._pickup)hint.textContent=hint._pickup.label();
  for(const s of shops){ForestHunter.assets.updateShopSigns(s.mesh,language,shopName(s.id));updateShopStockLabels(s);}
  sceneDirty=true;
  updateShopHud();if(shopOpen)renderShop();updateNavigator();updateShopInteraction();
  if(gameStarted&&gamePaused&&!gameOver){menu.pauseStats(P,SETTINGS.difficulty,runSeconds,runContracts);renderHuntLog(false);}
  if(gameOver)renderHuntLog(true);
}
let runSeconds=0,runContracts=0,ownedUpgrades=[],lockPending=false,lockTimer=0,previewCamera=null,previewClock=0,lastPreviewFrame=0;
let unlimitedArsenalActive=false;
const shops=[],shopWalls=[];let shopInteriorLight=null,shopLightSite=null;
const SHOP_DOOR_WIDTH=1.55,SHOP_DOOR_ANGLE=Math.PI/2,SHOP_DOOR_SPEED=2.8;
const _doorLocalBox=new THREE.Box3(new THREE.Vector3(0,0,-.20),new THREE.Vector3(SHOP_DOOR_WIDTH,3.15,.20));
let gpsVisual=null,gpsSlot=null,gpsRequested=false,gpsAmount=0,gpsCamp=-1,gpsMode='map';
let shopOpen=false,activeShop=null,navigatorTarget=0;
let shopCatalog=null;
const shopCart=createShopCart();
const shopHistory=[];let shopHistorySequence=0;
const SHOP_HISTORY_LIMIT=100;
const SHOP_PRODUCT_RANGE=2.55,_shopProductRay=new THREE.Ray(),_shopProductHit=new THREE.Vector3();
const SETTINGS = {difficulty:'normal',diff:DIFFICULTIES.normal,quality:'medium',sensitivity:0.002,volume:0.7};

// ===== GLOBALS =====
let scene, camera, renderer, clock;
const modRules=ForestHunter.game.workshop;
let mods,modView;
let playerObj;
let gameStarted=false, gamePaused=false, gameOver=false;
let keys={}, shooting=false, shootOnce=false, aimHeld=false;
let boars=[], pickups=[], structureBoxes=[];
let upgradeQueue=0;
let bossActive=false, bossBoar=null, bossSpawnPending=false, bossSpawnAt=0, bossesDue=0;
let jumpQueued=false, spawnTimer=0, lastHeadshotShot=-1;
const SHOP_HERD_RADIUS=85,SHOP_HERD_LIMIT=2;
let nextShopTrailAt=45;
let contract=null, lastContractId='', contractSerial=0;
let shootableProps=[], _propMeshes=[], deployables=[];
let upgradeCountdownToken=0, upgradeChoiceArmed=false;
let sunLight=null, environment=null, huntField=null, stashField=null;
let deathCinematic=null, lockRequestId=0, lockViaEscape=false, unlockedResume=false, nativeUnlockAt=-Infinity;
let viewBobTime=0, viewBobX=0, viewBobY=0, weaponSwayX=0, weaponSwayY=0;
const VISUAL_MAX={grass:1800,dust:280};
// Pre-built list of boar meshes for raycasting (maintained on spawn/die)
let _boarMeshes=[];

// ===== PERF / PRECACHE =====
const {createFrameMeter,stepAdaptiveWindow,sceneRenderMode,isGraphicsQuality,normalizeGraphicsQuality,ADAPTIVE_WINDOW_SECONDS,ADAPTIVE_RECOVERY_WINDOWS,mouseLookDelta,playerHorizontalBasis,createFrameDiagnostics}=ForestHunter.game;
const PERF = {hudTick:0,lastFps:null,adaptiveLevel:0,slowWindows:0,fastWindows:0,sampling:false};
const frameMeter=createFrameMeter(ADAPTIVE_WINDOW_SECONDS);
const frameDiagnostics=new URLSearchParams(location.search).get('perf')==='1'?createFrameDiagnostics():null;
const inputHistory=frameDiagnostics?ForestHunter.game.createInputHistory():null;
function recordPerformance(kind,interval=0,renderMs=0){
  if(!inputHistory||!playerObj||!camera)return;
  const move=Number(actionActive('up'))+2*actionActive('down')+4*actionActive('left')+8*actionActive('right')
    +16*actionActive('run')+32*Boolean(shooting)+64*Boolean(P.aiming);
  inputHistory.record(kind,performance.now(),interval,playerObj,camera,move,
    document.pointerLockElement===renderer.domElement,document.hasFocus(),document.hidden,
    !!P.knockback,PERF.adaptiveLevel,renderer.info.programs.length,renderMs);
}
const mouseDeltaScratch={},playerBasisScratch={};
const playerMoveVector=new THREE.Vector3();
if(frameDiagnostics)window.forestPerformanceSnapshot=()=>{
  const gl=renderer?.getContext(),ext=gl?.getExtension('WEBGL_debug_renderer_info');
  return {...frameDiagnostics.snapshot(),input:inputHistory.snapshot(),quality:SETTINGS.quality,adaptiveLevel:PERF.adaptiveLevel,
    shaders:FX.preparation?{...FX.preparation}:null,
    pixelRatio:renderer?.getPixelRatio(),renderer:gl?.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER),
    version:document.querySelector('meta[name="game-version"]')?.content,
    revision:document.querySelector('meta[name="game-version"]')?.dataset.revision,
    width:renderer?.domElement.width,height:renderer?.domElement.height};
};
let sceneDirty=true,lastSceneMode='hidden';
const HUD_LAST = {};
let lastHudThreat=-Infinity;
const WEAPON_MODEL_CACHE = {};
const _screenCenter = new THREE.Vector2(0,0);
const _shootRay = new THREE.Raycaster();
const rocketRay = new THREE.Raycaster();
const rockets = [];
const {rocketLifetime,rocketTravel,rocketDrop}=ForestHunter.weapons;
const ROCKET_RANGE=rocketTravel(rocketLifetime);
const rocketNext=new THREE.Vector3(),rocketDelta=new THREE.Vector3();
const RAVEN_VISUAL_RELOAD = 1.94;
const _knockDir = new THREE.Vector3();
const SETTINGS_STORAGE_KEY = 'forestHunterSettingsV2';

function precacheAssets(){
  // Build heavy weapon models once; gameplay receives cheap clones.
  Object.keys(WDEFS).forEach(t=>{ if(!WEAPON_MODEL_CACHE[t]) WEAPON_MODEL_CACHE[t]=_buildWModel(t); });
}

// ===== DOM CACHE =====
const {DOM,cacheDom}=createDomCache(document);

// ===== PLAYER =====
const P = {
  hp:CFG.playerHp, maxHp:CFG.playerHp, score:0, kills:0, headshots:0, cash:0,
  trophies:Object.create(null), shopReputation:0,
  combo:0, comboTimer:0, maxCombo:0,
  level:1, xp:0, xpToNext:100,
  weapons:[], curWeapon:0,
  vel:new THREE.Vector3(), onGround:false, descentActor:null, knockback:null,
  aiming:false, stepTimer:0, shotCount:0, breath:createBreath(),
  dmgMult:1, reloadMult:1, spdBonus:0, critChance:0, regen:0,
  vampHeal:0, magBonus:0, lootMult:1, armor:0,
  adrenaline:false, explosive:false, berserker:false, radar:false,
  lastStand:false, lastStandUsed:false, deadlyShot:false, multiShot:0,
  damageGrace:0, lastDamageSource:null,
};

const hunt=P.hunt=mastery.create();
const boosts=hunt.boost={};
function freeAmmo(w){
  return unlimitedArsenalActive||!!(w&&!w.melee&&!w.deployable&&boosts.supply>runSeconds);
}
function armorNow(){return boosts.plate>runSeconds?1-(1-P.armor)*.7:P.armor;}
const huntUi=ForestHunter.ui.mastery;
const huntEnglish=()=>menu.prefs.language==='en';
const huntText=(ru,en)=>huntEnglish()?en:ru;
function renderHuntLog(final){
  huntUi.log(document.getElementById(final?'hunt-report':'hunt-pause'),hunt,huntEnglish(),final,P,menu.prefs);
}

// ===== AUDIO =====
const audio=createAudioSystem(()=>SETTINGS.volume);
function initAudio(){audio.init();}
function snd(type,level,pan,position){audio.play(type,level,pan,position);}
const hunterSounds={steps:0,run:0,breath:0,pulse:0,bush:false,rustle:0,ring:0,winded:false};
function updateHunterSounds(dt,travelling,running,depth){
  const h=hunterSounds,p=playerObj.position,w=environment.weather().sound;
  if(dt<=0)return;
  const dry=!depth&&!climb&&!lookout&&P.onGround;
  const sprint=dry&&travelling&&running&&!P.aiming;
  h.run=Math.max(0,Math.min(6,h.run+dt*(sprint?1:-.88)));
  if(h.run>=2.7)h.winded=true;
  if(!h.run||depth>CFG.playerHeight)h.winded=false;
  if(h.winded&&runSeconds>=h.breath){
    snd('breath',.24+.12*h.run);h.breath=runSeconds+1.6-.09*h.run;
  }
  if(P.hp>0&&P.hp<=P.maxHp*.25&&runSeconds>=h.pulse){
    snd('pulse',.87);h.pulse=runSeconds+.8+.8*P.hp/P.maxHp;
  }
  if(!travelling)return;
  w.grass=dry&&!w.indoor&&environment.chart().at(p.x,p.z,1)>.48;
  const bush=dry&&!w.indoor&&environment.inShrub(p.x,p.z);
  if(bush&&!h.bush&&runSeconds>=h.rustle){
    snd('bush',running?.91:.64);h.rustle=runSeconds+.64;
  }
  h.bush=bush;
}
function stepLayers(foot,running){
  const n=++hunterSounds.steps;
  if(foot==='boards'&&n%4===1)snd('creak',.51);
  if(foot==='step'&&n%9===4)snd('twig',.66);
  if(foot==='bubble')return;
  if(running&&!P.aiming&&n%3===0)snd('gear',.46);
  else if(n%5===1)snd('jacket',.48);
}
function shellLanding(pos){
  if(shopFootprint(pos.x,pos.z)||environment.field().onBoards(pos,0))return 'shellWood';
  for(const s of structuresAt(pos.x,pos.z))
    if(s.impact?.kind==='stone'&&(pos.x-s.x)**2+(pos.z-s.z)**2<(s.r+.15)**2)return 'shellRock';
  return 'shellSoil';
}
function boarLanding(p){
  const w=environment.weather().sound;
  if(p.y<SEA_LEVEL&&!environment.weather().winter)return 'landWater';
  if(shopFootprint(p.x,p.z)||environment.field().onBoards(p,0))return 'land';
  return w.snow>.3?'landSnow':w.wet>.41?'landMud':'land';
}
const cueDirection=new THREE.Vector3();
function sobolSound(cue,point,amount){
  const delta=cueDirection.copy(point).applyMatrix4(camera.matrixWorldInverse);
  const d=delta.length();
  const local=d<32&&/^(boar|snort|tusks|root|wheeze|armor|land|twig|collapse|tower)/.test(cue);
  snd(cue,amount/(1+d*.045),THREE.MathUtils.clamp(delta.x/Math.max(.5,d),-.9,.9),local?delta:null);
}

// ===== FX (optimised - reuse meshes) =====
function makeSmokeTexture(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d');
  // Overlapping soft lobes give the puff a broken edge without a hard sprite outline.
  const lobes=[[32,32,28],[22,28,17],[36,19,15],[44,31,16],[36,43,17],[23,40,13]];
  for(const [x,y,r] of lobes){
    const glow=ctx.createRadialGradient(x,y,0,x,y,r);
    glow.addColorStop(0,'rgba(255,255,255,.55)');
    glow.addColorStop(.38,'rgba(255,255,255,.28)');
    glow.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=glow;
    ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  return new THREE.CanvasTexture(canvas);
}

const MUZZLE_PROFILES={
  bazooka:{size:.88,light:3.5},pistol:{size:.255,light:1.92},smg:{size:.37,light:1.65},shotgun:{size:.55,light:2.55},
  rifle:{size:.44,light:2.38},sniper:{size:.51,light:2.35}
};

const FX = {
  pool:[], tracers:[], ruins:[],
  burst:0, impactCooldown:0, sobolHeat:0, shimmerPoint:new THREE.Vector3(),
  tracerPool:[], flashPool:[], explosionLightPool:[], muzzleMeshPool:[], shellPool:[],
  smokePool:[], muzzleSmokePool:[], rocketModels:[], rocketGlows:[],
  _init(){
    ForestHunter.assets.withVisualRandom(()=>{
      this.initRocketFX();
      this.blast=ForestHunter.assets.createGromEffects(THREE,scene,environment,makeSmokeTexture());
      // Decode the two shared maps before the herd appears on a quick start.
      ForestHunter.assets.prepareBoarCoat(THREE,renderer);
    });
    this.bulletBlood=ForestHunter.assets.createBulletBlood(THREE,scene,(x,z)=>environment.groundHeight(x,z));
    this.surfaceImpact=ForestHunter.assets.createSurfaceImpacts(THREE,scene,(x,z)=>environment.groundHeight(x,z),renderer);
    // Pre-create particle pool
    const geo=new THREE.SphereGeometry(0.07,4,3);
    for(let i=0;i<60;i++){
      const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0x888888}));
      m.visible=false; scene.add(m);
      this.pool.push({mesh:m,life:0,vel:new THREE.Vector3(),active:false});
    }
    // Moving tracer pool: a bright core and a soft halo make bullet flight readable.
    const tCoreGeo=new THREE.CylinderGeometry(0.018,0.005,1,5);tCoreGeo.rotateX(Math.PI/2);
    const tGlowGeo=new THREE.CylinderGeometry(0.038,0.011,1,5);tGlowGeo.rotateX(Math.PI/2);
    for(let i=0;i<40;i++){
      const group=new THREE.Group();
      const core=new THREE.Mesh(tCoreGeo,new THREE.MeshBasicMaterial({color:0xfff4b0,transparent:true,opacity:1,depthWrite:false,blending:THREE.AdditiveBlending}));
      const glow=new THREE.Mesh(tGlowGeo,new THREE.MeshBasicMaterial({color:0xffa62b,transparent:true,opacity:.28,depthWrite:false,blending:THREE.AdditiveBlending}));
      group.add(glow,core);group.visible=false;scene.add(group);
      this.tracerPool.push({mesh:group,core,glow,life:0,active:false,start:new THREE.Vector3(),dir:new THREE.Vector3(),distance:0,travel:0,speed:260,trail:3});
    }
    // Muzzle flash light pool (NO more add/remove per shot!)
    for(let i=0;i<4;i++){
      const L=new THREE.PointLight(0xffaa44,0,12);
      L.visible=false;scene.add(L);
      this.flashPool.push({light:L,life:0,active:false});
    }
    for(let i=0;i<3;i++){
      const L=new THREE.PointLight(0xff6600,0,12);
      L.visible=false;scene.add(L);
      this.explosionLightPool.push({light:L,life:0,active:false});
    }
    const bounds=new THREE.BoxGeometry(2,2,2);
    this.flashAxis=new THREE.Vector3(0,0,1);
    this.flashDirection=new THREE.Vector3();
    for(let i=0;i<6;i++){
      const mesh=ForestHunter.assets.createMuzzleVolume(THREE,bounds);
      scene.add(mesh);this.muzzleMeshPool.push({mesh,life:0,active:false});
      const puff=ForestHunter.assets.createMuzzleVolume(THREE,bounds,true);
      scene.add(puff);this.muzzleSmokePool.push({mesh:puff,age:0,velocity:new THREE.Vector3()});
    }
    const shellGeo=new THREE.CylinderGeometry(0.012,0.012,0.055,6);
    shellGeo.rotateZ(Math.PI/2);
    const sleeveGeo=new THREE.CylinderGeometry(.016,.016,.051,10);
    sleeveGeo.rotateZ(Math.PI/2);
    const sleeveMat=new THREE.MeshStandardMaterial({color:0x9e2619,roughness:.65});
    for(let i=0;i<24;i++){
      const m=new THREE.Mesh(shellGeo,new THREE.MeshStandardMaterial({color:0xb88a38,metalness:.82,roughness:.28}));
      const sleeve=new THREE.Mesh(sleeveGeo,sleeveMat);
      sleeve.position.x=.016;sleeve.visible=false;m.add(sleeve);
      m.visible=false;scene.add(m);
      this.shellPool.push({mesh:m,sleeve,life:0,vel:new THREE.Vector3(),spin:new THREE.Vector3(),active:false});
    }
  },
  prepareEffects(renderer,camera){
    // High and Ultra use the same light variants. Rebuilding the warm
    // scene on each switch also consumes random numbers for three UUIDs.
    const profile=(SETTINGS.quality==='low'?'low':'full')+'-'+renderer.shadowMap.enabled;
    if(this.shadowProfile===profile)return;
    const previous=this.shadowProfile;
    this.shadowProfile=profile;
    // Compile one representative of each effect before play. Borrow references
    // without reparenting live objects or rendering the whole world again.
    const warm=new THREE.Scene();
    warm.fog=scene.fog;
    scene.traverseVisible(o=>{if(o.isLight)warm.children.push(o);});
    warm.children.push(this.muzzleMeshPool[0].mesh,this.muzzleSmokePool[0].mesh,this.tracerPool[0].mesh,
      this.rocketModels[0],this.rocketGlows[0].mesh,this.smokePool[0].mesh,this.pool[0].mesh);
    for(const name of ['boar-bullet-blood-drops','boar-bullet-blood-mist','grom-volume','grom-fire','grom-cloud','upgrade-spark','boar-contact-shadows',
      'forest-weather-rain','forest-weather-snow','forest-weather-mist','forest-weather-contacts','sea-spray','sea-bubbles']){
      const sample=scene.getObjectByName(name);
      if(sample)warm.children.push(sample);
    }
    warm.children.push(...this.blast.debris);
    for(const shop of shops)warm.children.push(shop.collapse.root);
    this.surfaceImpact.prepare(warm);
    const transient=new Set([...this.flashPool,...this.explosionLightPool].map(f=>f.light));
    transient.add(shopInteriorLight);
    // Both cameras use the same light layout at rest and during a shot.
    // Count only permanent lights, even on a quality change mid-flash.
    scene.userData.forestIdlePoints=warm.userData.forestIdlePoints=
      warm.children.filter(o=>o.isPointLight&&!transient.has(o)&&o.layers.test(camera.layers)).length;
    const counts=SETTINGS.quality==='low'?[1,2]:[1,2,7,3];
    this.preparation=renderer.prepareForestPrograms?.(scene,camera,
      [...warm.children.filter(o=>!o.isLight),this.shellPool[0].mesh],transient,counts,!gameStarted);
    if(!this.preparation&&previous?.endsWith('-'+renderer.shadowMap.enabled)!==true)renderer.compile(warm,camera);
  },
  initRocketFX(){
    const smokeMap=makeSmokeTexture();
    for(let i=0;i<94;i++){
      const material=new THREE.SpriteMaterial({map:smokeMap,transparent:true,opacity:0,depthWrite:false});
      const mesh=new THREE.Sprite(material);
      mesh.visible=false;scene.add(mesh);
      this.smokePool.push({mesh,age:0,life:0,opacity:0,velocity:new THREE.Vector3()});
    }
    const glowCanvas=document.createElement('canvas');
    glowCanvas.width=glowCanvas.height=64;
    const ctx=glowCanvas.getContext('2d');
    const radial=ctx.createRadialGradient(32,32,1,32,32,31);
    radial.addColorStop(0,'rgba(255,244,198,1)');
    radial.addColorStop(.24,'rgba(255,184,81,.78)');
    radial.addColorStop(.62,'rgba(246,102,40,.31)');
    radial.addColorStop(1,'rgba(246,102,40,0)');
    ctx.fillStyle=radial;ctx.fillRect(0,0,64,64);
    const glowMap=new THREE.CanvasTexture(glowCanvas);glowMap.encoding=THREE.sRGBEncoding;
    for(let i=0;i<4;i++){
      const mesh=new THREE.Sprite(new THREE.SpriteMaterial({map:glowMap,transparent:true,
        opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}));
      mesh.visible=false;scene.add(mesh);
      this.rocketGlows.push({mesh,life:0});
    }
    const rocketBody=ForestHunter.assets.createGromFlight(THREE);
    rocketBody.rotation.y=Math.PI;
    // The flight node marks the visible tip, just like the held model.
    rocketBody.position.z=-.205;
    const flameGeometry=new THREE.ConeGeometry(.084,.86,10).rotateX(-Math.PI/2);
    const exhaust=(color,opacity)=>new THREE.MeshBasicMaterial({color,transparent:true,opacity,fog:false,
      blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false});
    const flameMaterial=exhaust(0xff731c,.54),coreMaterial=exhaust(0xffcf78,.76);
    for(let i=0;i<10;i++){
      const mesh=new THREE.Group();
      const flame=new THREE.Mesh(flameGeometry,flameMaterial);flame.position.z=-.57;
      const core=new THREE.Mesh(flameGeometry,coreMaterial);core.position.z=-.38;core.scale.set(.55,.55,.49);
      const plume=new THREE.Group();plume.name='plume';plume.add(flame,core);
      // A hot nozzle reads from directly behind, even when the exhaust cones are edge-on.
      const ember=new THREE.Sprite(new THREE.SpriteMaterial({map:glowMap,fog:false,depthWrite:false,toneMapped:false}));
      ember.name='hot-nozzle';ember.position.z=-.59;ember.renderOrder=3;
      plume.position.z=-.35;mesh.add(rocketBody.clone(true),plume,ember);
      mesh.visible=false;scene.add(mesh);this.rocketModels.push(mesh);
    }
  },
  rocketBurst(point,launch=false){
    const glow=this.rocketGlows.find(g=>!g.mesh.visible);
    if(!glow)return;
    glow.mesh.position.copy(point);
    glow.mesh.scale.setScalar(launch?.49:1.05);
    glow.mesh.material.opacity=launch?.72:.85;
    glow.mesh.visible=true;
    glow.launch=launch;
    glow.duration=launch?.070:.24;
    glow.life=glow.duration;
  },
  smoke(point,dust=false,angle=0,size=1,opacity=1,trail=false){
    const p=this.smokePool.find(p=>!p.mesh.visible);if(!p)return;
    const mesh=p.mesh;
    mesh.position.copy(point);
    mesh.renderOrder=0;mesh.material.rotation=angle;
    mesh.material.color.setHex(trail?0x545353:dust?0xb8a084:0xb7b9b1);
    p.opacity=(trail?.90:dust?.64:.52)*opacity;mesh.material.opacity=p.opacity;
    mesh.scale.set((dust?1.12:.62)*size,(dust?.66:.65)*size,1);
    p.age=0;p.trail=trail;p.streak=0;p.life=trail?1.66-.44*environment.weather().rainAmount():dust?.53:.63;
    if(dust)p.velocity.set(Math.cos(angle)*2.1,.42,Math.sin(angle)*2.1);
    else p.velocity.set(.58+Math.sin(angle)*.37,.54,.19+Math.cos(angle)*.3);
    mesh.visible=true;
    return p;
  },
  shopSmoke(point,time){
    if(menu.prefs.reduced||camera.getWorldPosition(_shopRayHit).distanceToSquared(point)>10000)return;
    this.blast.cinder(point,time);
    const plume=this.smoke(point,false,time,1.42,1.48,true);
    if(!plume)return;
    plume.mesh.material.color.setHex(time<14?0x342f2b:0x69625b);
    plume.mesh.position.y+=1.02;plume.mesh.renderOrder=3;
    plume.life=2.35;plume.velocity.set(.15,2.1+.36*Math.sin(5*time),.08);
  },
  _get(){return this.pool.find(p=>!p.active)||null;},
  flash(pos,rocket=false,weaponType='pistol',direction=null,guard=false){
    // Retain the pre-existing visual random draws for deterministic shot sequences.
    const variant=rocket?0:Math.random(),variation=rocket?.5+.5*Math.sin(P.shotCount*4.1):Math.random();
    if(weaponType==='crossbow')return;
    const compact=weaponType==='smg',sobol=weaponType==='pistol';
    if(sobol)this.sobolHeat=Math.min(1,this.sobolHeat+.32);
    if(compact&&!guard)this.burst=Math.min(1,this.burst+.19);
    const profile=MUZZLE_PROFILES[rocket?'bazooka':weaponType]||MUZZLE_PROFILES.pistol;
    const reduced=menu.prefs.reduced;
    const low=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2;
    // Each barrel has its own flame. All guards share a single light, yielding
    // it to the player. Together with the shop this stays within the +2 layout
    // prepared on every preset, even when the entire squad fires at once.
    // The trigger follows wall time, so on a long frame or in slow motion
    // the next player shot can arrive before the first light has faded.
    const dim=sobol?1-Math.min(1,sunLight.intensity/1.12):0;
    const shared=!rocket&&(guard||shops[0]?.defense?.guards.length)
      ?this.flashPool.find(f=>f.active&&!f.rocket):null;
    const f=shared||this.flashPool.find(f=>!f.active)||(guard?null:this.flashPool[0]);
    const createdFrame=guard||weaponType==='sniper'?renderer.info.render.frame:-1;
    if(f&&(!guard||!shared||shared.guard)){
      f.guard=guard;
      f.light.position.copy(pos);
      f.brightness=profile.light*(reduced?.19:low?.56:1)*(1+dim*.48);
      f.light.distance=rocket?12:low?2.3:3.65;
      f.light.intensity=f.brightness;f.light.visible=!rocket;
      f.active=true;f.duration=f.life=rocket?.071:reduced?.029:.049;f.rocket=rocket;
      f.createdFrame=createdFrame;
    }
    if(rocket&&!reduced)this.rocketBurst(pos,true);
    const fm=this.muzzleMeshPool.find(x=>!x.active)||this.muzzleMeshPool[0];
    // A click can arrive just before the next simulation step. Its elapsed
    // interval predates this flash, which must reach the screen at least once.
    fm.createdFrame=createdFrame;
    const axis=direction||camera.getWorldDirection(this.flashDirection);
    const seed=rocket?P.shotCount*2.39:variant*19.0;
    const steps=low||reduced?8:SETTINGS.quality==='medium'?12:16;
    const uniforms=fm.mesh.material.uniforms;
    fm.mesh.quaternion.setFromUnitVectors(this.flashAxis,axis);
    const size=profile.size*1.15*(.90+.20*variation)*(reduced?.72:1);
    // The short model hides the centre of the plume in the sight picture.
    const radius=size*(rocket?.71:sobol&&!reduced?.94:weaponType==='sniper'?.29:P.aiming?.52:.43);
    fm.mesh.scale.set(radius,radius,size*(P.aiming?.42:.50));
    fm.mesh.position.copy(pos).addScaledVector(axis,fm.mesh.scale.z);
    if(sobol&&!reduced)fm.mesh.position.y+=size*.125;
    fm.opacity=reduced?.52:sobol?1.48+dim*.28:1.17;
    uniforms.sobol.value=sobol&&!reduced?1:0;
    uniforms.seed.value=seed;uniforms.age.value=0;
    uniforms.steps.value=steps;uniforms.strength.value=fm.opacity;
    fm.mesh.visible=true;fm.duration=fm.life=reduced?.033:rocket?.094:sobol?.034+variant*.011:compact?.036+variant*.014:.058;fm.active=true;
    if(!reduced&&(!low||!this.muzzleSmokePool.some(p=>p.mesh.visible))){
      const puff=this.muzzleSmokePool.find(p=>!p.mesh.visible);
      if(puff){
        const smoke=puff.mesh.material.uniforms;
        smoke.sobol.value=sobol&&!low?1:0;
        puff.sobol=sobol;
        puff.mesh.quaternion.copy(fm.mesh.quaternion);
        puff.mesh.position.copy(pos).addScaledVector(axis,.055);
        puff.velocity.copy(axis).multiplyScalar(.60);puff.velocity.y+=.32;
        puff.age=0;puff.size=profile.size*(low?.24:.28);
        puff.opacity=low?.44:.68;
        puff.compact=compact||sobol;
        puff.duration=.34;
        if(compact){
          puff.duration=low?.26:.32+.24*this.burst;
          puff.opacity*=.57+.34*this.burst;
          puff.size*=.75+.3*this.burst;
          puff.velocity.multiplyScalar(.55);
          puff.velocity.y+=.21+variant*.15;
          puff.velocity.x+=(variation-.5)*.24;
        }else if(sobol){
          const rain=environment.weather().rainAmount();
          puff.duration=low?.27:.46+.20*this.sobolHeat-.10*rain;
          puff.opacity*=(.66+.23*this.sobolHeat)*(1-.24*rain);
          puff.size*=1.13;
          puff.velocity.multiplyScalar(.52);
          puff.velocity.y+=.30+variant*.09;
          puff.velocity.x+=(variation-.5)*.23;
          // Leave the central reticle clear, even with no wind.
          puff.velocity.addScaledVector(viewProbePoint.setFromMatrixColumn(camera.matrixWorld,0),.32+.14*variant);
        }else if(weaponType==='sniper'){
          puff.opacity*=.6;puff.velocity.x+=.22*(variation-.5);
          puff.velocity.y+=.21;puff.size*=.77;
        }else if(weaponType==='rifle'){
          puff.opacity*=.81;puff.velocity.x+=.18*(variation-.5);
          puff.velocity.y+=.13+variant*.08;
        }
        puff.mesh.scale.set(puff.size,puff.size,puff.size*1.25);
        smoke.seed.value=seed;smoke.age.value=0;smoke.strength.value=0;smoke.steps.value=low?8:12;
        puff.mesh.visible=true;
      }
    }
  },
  shell(pos,weaponType,anchored=false,ejectRight=null){
    if(SETTINGS.quality==='low'||weaponType==='crossbow'||weaponType==='bazooka')return;
    const s=this.shellPool.find(x=>!x.active);if(!s)return;
    const right=ejectRight||new THREE.Vector3(1,0,0).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
    const up=new THREE.Vector3(0,1,0);
    s.compact=weaponType==='smg'||weaponType==='pistol';s.sleeve.visible=weaponType==='shotgun';s.rifle=weaponType==='rifle'||weaponType==='sniper';s.bounced=false;
    s.mesh.position.copy(pos);
    s.sobol=weaponType==='pistol';
    s.mesh.scale.setScalar(weaponType==='pistol'?.54:1);
    if(!anchored)s.mesh.position.addScaledVector(right,.09).addScaledVector(up,.03);
    s.vel.copy(right).multiplyScalar(1.7+Math.random()*1.2).addScaledVector(up,1.6+Math.random()*.8);
    s.spin.set((Math.random()-.5)*18,(Math.random()-.5)*18,(Math.random()-.5)*18);
    s.life=1.25;s.active=true;s.mesh.visible=true;
  },
  tracer(start,end,weaponType='pistol'){
    const dir=new THREE.Vector3().subVectors(end,start);
    const len=dir.length();if(len<0.12)return;dir.normalize();
    const t=this.tracerPool.find(p=>!p.active);if(!t)return;
    const speeds={pistol:SOBOL_SPEED,smg:BIZON_SPEED,shotgun:PELLET_SPEED,rifle:RIFLE_SPEED,sniper:TAIGA_SPEED};
    const colors={pistol:0xffe09a,smg:0xfff2a8,shotgun:0xffc36a,rifle:0xfff7c8,sniper:0xe6f4ff};
    t.active=true;t.start.copy(start);t.dir.copy(dir);t.distance=Math.min(len,135);t.travel=0;
    const lengths={pistol:.71,smg:.88,shotgun:.64,rifle:1.45,sniper:1.32};
    t.speed=speeds[weaponType]||270;t.trail=lengths[weaponType]||1.1;
    const pellet=weaponType==='shotgun';
    t.flying=false;t.justHit=false;t.pellet=pellet;
    t.fadeTime=pellet?.024:.052;t.life=t.fadeTime;
    t.core.material.color.setHex(colors[weaponType]||0xfff1a8);
    t.glow.material.color.setHex(0xffa62b);
    const sobol=weaponType==='pistol';
    const light=sobol?Math.min(1,sunLight.intensity/1.12):1;
    t.core.material.opacity=t.coreAlpha=sobol?.62+.26*light:pellet?.8:1;
    t.glow.material.opacity=t.glowAlpha=sobol?.28-.15*light:pellet?.13:.32;
    t.mesh.position.copy(start);t.mesh.lookAt(end);
    const shown=Math.min(.09,t.distance);
    const width=weaponType==='pistol'?.24:pellet?.275:weaponType==='smg'?.30:weaponType==='sniper'?.32:.52;
    if(sobol)t.trail=menu.prefs.reduced?.32:.54;
    t.mesh.scale.set(width,width,shown);t.mesh.position.addScaledVector(dir,shown*.5);t.mesh.visible=true;
    return t;
  },
  impact(pos,blood,compact=false){
    const color=blood?0x990000:0xffaa33;
    const count=blood?12:8;
    for(let i=0;i<count;i++){
      const p=this._get(); if(!p)return;
      p.mesh.visible=true; p.mesh.position.copy(pos);
      p.mesh.material.color.setHex(color);
      p.mesh.scale.setScalar(compact?.38:1);
      p.vel.set((Math.random()-.5)*9,Math.random()*7,(Math.random()-.5)*9);
      p.life=compact?.25:.6; p.active=true;
    }
  },
  upgradeImpact(pos){
    const rank=menu.prefs.reduced||SETTINGS.quality==='low'||PERF.adaptiveLevel>=2?0:
      SETTINGS.quality==='medium'||PERF.adaptiveLevel?1:2;
    if(!this.blast.impact(pos,rank,!shopFootprint(pos.x,pos.z),camera,menu.prefs.reduced))return;
    if(!this.impactCooldown){
      sobolSound('upgradeBurst',pos,.82);
      this.impactCooldown=.075;
    }
    const f=this.explosionLightPool.find(f=>!f.active);
    if(!f)return;
    const dist=this.shimmerPoint.setFromMatrixPosition(camera.matrixWorld).distanceTo(pos);
    f.brightness=menu.prefs.reduced?.6:1.6+5*THREE.MathUtils.smoothstep(dist,.9,4);
    f.rocket=false;f.active=true;f.life=f.duration=.105;
    f.light.position.copy(pos);f.light.visible=true;f.light.intensity=f.brightness;
  },
  explosion(pos,compact=false,rocket=false){
    if(gameStarted&&!gamePaused&&!gameOver&&runSeconds>=hunterSounds.ring&&playerObj.position.distanceToSquared(pos)<49){
      hunterSounds.ring=runSeconds+6;snd('ears',.68);
    }
    // Keep the legacy pool's occupancy and random draws for reproducible
    // combat. Only the material-specific Grom ejecta render for rockets.
    for(let i=0;i<20;i++){
      const p=this._get(); if(!p)break;
      p.mesh.visible=!rocket; p.mesh.position.copy(pos);
      p.mesh.material.color.setHex(compact?(i<9?0xeeb15a:0x795334):(i<10?0xff6600:0xff2200));
      p.mesh.scale.setScalar(compact?.32+i%4*.11:1);
      p.vel.set((Math.random()-.5)*14,Math.random()*10+2,(Math.random()-.5)*14);
      p.life=compact?.22+i%3*.055:.9; p.active=true;
    }
    const f=this.explosionLightPool.find(f=>!f.active)||this.explosionLightPool[0];
    f.brightness=menu.prefs.reduced?3:18;
    f.rocket=rocket;
    f.light.position.copy(pos);f.light.intensity=f.brightness;f.light.visible=!rocket;
    f.active=true; f.life=f.duration=0.18;
  },
  update(dt){
    this.impactCooldown=Math.max(0,this.impactCooldown-dt);
    this.bulletBlood.update(dt);
    this.surfaceImpact.update(dt,camera);
    for(let i=this.ruins.length-1;i>=0;i--){
      const ruins=this.ruins[i];
      if(!ruins.update(dt)){
        scene.remove(ruins.root);ruins.dispose();this.ruins.splice(i,1);
      }
    }
    environment.updateFallingTrees(dt);
    this.blast.update(dt,camera,menu.prefs.reduced);
    this.sobolHeat=Math.max(0,this.sobolHeat-dt*.59);
    this.burst=Math.max(0,this.burst-dt*.88);
    const held=P.weapons[P.curWeapon];
    if(this.burst>.42&&held?.type==='smg'&&!held.reloading&&!held.visualReloadLeft&&
       !menu.prefs.reduced&&PERF.adaptiveLevel===0&&['high','ultra'].includes(SETTINGS.quality)){
      const heat=environment.volumetric().heat;
      // Use the existing distortion pass, leaving priority to explosions.
      if(!heat.w){
        const uv=held.model.getViewAnchor('muzzle',this.shimmerPoint).project(camera);
        heat.set(.5+.5*uv.x,.54+.5*uv.y,.73+.05*Math.sin(this.burst*27),.083*(this.burst-.42));
      }
    }
    advancePellets(dt);
    if(!gamePaused&&!gameOver)advanceArrows(dt);
    for(const f of this.flashPool){
      if(!f.active)continue;
      if(f.createdFrame===renderer.info.render.frame){f.createdFrame=-1;continue;}
      f.life-=dt;
      if(f.life<=0){f.light.intensity=0;f.light.visible=false;f.active=false;}
      else f.light.intensity=f.brightness*(f.life/f.duration)**1.8;
    }
    for(const f of this.explosionLightPool){
      if(!f.active)continue;
      f.life-=dt;
      if(f.life<=0){f.light.intensity=0;f.light.visible=false;f.active=false;}
      else f.light.intensity=f.brightness*(f.life/f.duration);
    }
    for(const f of this.muzzleMeshPool){
      if(!f.active)continue;
      if(f.createdFrame===renderer.info.render.frame){f.createdFrame=-1;continue;}
      f.life-=dt;
      const uniforms=f.mesh.material.uniforms;
      if(f.life<=0){f.mesh.visible=false;uniforms.strength.value=0;f.active=false;}
      else{
        const remaining=f.life/f.duration;
        uniforms.age.value=1-remaining;
        uniforms.strength.value=f.opacity*remaining**1.65;
      }
    }
    for(const p of this.muzzleSmokePool){
      if(!p.mesh.visible)continue;
      p.age+=dt;
      const progress=p.age/p.duration;
      if(progress>=1){p.mesh.visible=false;continue;}
      p.mesh.position.addScaledVector(p.velocity,dt);
      if(p.compact){
        const drift=environment.weather().windSpeed()*dt;
        p.mesh.position.x+=drift*.55;p.mesh.position.z+=drift*.2;
        p.mesh.position.y+=dt*progress*.27;
      }
      const size=p.size*(1+1.15*progress);
      p.mesh.scale.set(size,p.sobol?size*(1.28+1.16*progress):size,size*1.25);
      const rise=THREE.MathUtils.smoothstep(p.age,.004,.046);
      const uniforms=p.mesh.material.uniforms;
      uniforms.age.value=progress;
      uniforms.strength.value=p.opacity*rise*(1-progress)**1.55;
    }
    for(const s of this.shellPool){
      if(!s.active)continue;
      s.life-=dt;
      const pos=s.mesh.position;
      // Preserve the shell's existing .02 clearance, relative to the terrain
      // rather than the old flat world plane. Retire on the crossing step.
      if(s.life<=0||pos.y<environment.groundHeight(pos.x,pos.z)+.02){s.mesh.visible=false;s.active=false;continue;}
      s.vel.y-=9.8*dt;pos.addScaledVector(s.vel,dt);
      const floor=environment.groundHeight(pos.x,pos.z)+.02;
      if(pos.y<floor){
        if((!s.sleeve.visible&&!s.rifle&&!s.compact)||s.bounced){s.mesh.visible=false;s.active=false;continue;}
        pos.y=floor;s.bounced=true;s.vel.multiplyScalar(.32);s.vel.y=Math.abs(s.vel.y);
        s.spin.multiplyScalar(.55);
        sobolSound(shellLanding(pos),pos,s.compact?.36:.46);
      }
      s.mesh.rotation.x+=s.spin.x*dt;s.mesh.rotation.y+=s.spin.y*dt;s.mesh.rotation.z+=s.spin.z*dt;
    }
    for(const p of this.pool){
      if(!p.active)continue;
      p.life-=dt;
      if(p.life<=0){p.mesh.visible=false;p.active=false;continue;}
      p.vel.y-=14*dt;
      p.mesh.position.addScaledVector(p.vel,dt);
      const pos=p.mesh.position;
      // The particle center's ground termination follows the same terrain
      // triangles as actor support; particles above a depression stay alive.
      if(pos.y<environment.groundHeight(pos.x,pos.z)){p.mesh.visible=false;p.active=false;}
    }
    for(const p of this.smokePool){
      if(!p.mesh.visible)continue;
      p.age+=dt;
      if(p.age>=p.life){p.mesh.visible=false;continue;}
      const progress=p.age/p.life;
      p.mesh.position.addScaledVector(p.velocity,dt);
      if(p.trail){
        const drift=environment.weather().windSpeed();
        p.mesh.position.x+=dt*drift*.75;p.mesh.position.z+=dt*drift*.28;
        if(p.streak){
          // Project the length of the exhaust across the view. From behind
          // this stays a compact puff, from the side the lobes overlap.
          const local=rocketNext.copy(p.mesh.position).applyMatrix4(camera.matrixWorldInverse);
          const axis=rocketDelta.copy(p.heading).transformDirection(camera.matrixWorldInverse);
          const k=axis.z/Math.min(-.1,local.z);
          const x=axis.x-k*local.x,y=axis.y-k*local.y;
          const span=Math.min(1,Math.hypot(x,y));
          p.mesh.material.rotation=Math.atan2(y,x)+.24*Math.sin(p.phase+progress*4)*progress;
          p.mesh.scale.x=p.mesh.scale.y+p.streak*span*(1-progress);
        }else p.mesh.material.rotation+=dt*.6;
      }
      p.mesh.scale.multiplyScalar(1+dt*(p.trail?.91:1.65));
      p.mesh.material.opacity=p.opacity*(1-progress)*(1-progress);
    }
    for(const glow of this.rocketGlows){
      if(!glow.mesh.visible)continue;
      glow.life-=dt;
      if(glow.life<=0){glow.mesh.visible=false;continue;}
      const fade=glow.life/glow.duration;
      glow.mesh.scale.setScalar(glow.launch?.49+(1-fade)*.25:1.05+(1-fade)*3.1);
      glow.mesh.material.opacity=(glow.launch?.72:.85)*fade*fade;
    }
    for(const t of this.tracerPool){
      if(!t.active||t.flying)continue;
      if(t.justHit){t.justHit=false;continue;}
      if(t.travel>=t.distance)t.life-=dt;
      t.travel=Math.min(t.distance,t.travel+t.speed*dt);
      const shown=Math.min(t.trail,t.travel);
      t.mesh.position.copy(t.start).addScaledVector(t.dir,t.travel-shown*.5);
      t.mesh.scale.z=shown;
      const fade=Math.max(0,t.life/t.fadeTime);
      t.core.material.opacity=t.coreAlpha*fade;t.glow.material.opacity=t.glowAlpha*fade;
      if(t.life<=0){t.mesh.visible=false;t.active=false;}
    }
    for(let i=this.tracers.length-1;i>=0;i--){
      const t=this.tracers[i]; t.life-=dt;
      t.mesh.material.opacity=Math.max(0,t.life/0.05*0.8);
      if(t.life<=0){scene.remove(t.mesh);this.tracers.splice(i,1);}
    }
  }
};

// ===== WEAPON CLASS =====
function mkWeapon(type){ return createWeapon(WDEFS[type]); }

// ===== WEAPON MODELS =====
function _buildWModel(type){
  const g=new THREE.Group();
  const M =(c,me=0.85,ro=0.22)=>new THREE.MeshStandardMaterial({color:c,metalness:me,roughness:ro});
  const dark=M(0x23282a,0.42,0.34);
  const metal=M(0x44494a,0.48,0.34);
  const steel=M(0x677071,0.52,0.32);
  const wood=(c=0x5c3a1e)=>new THREE.MeshStandardMaterial({color:c,metalness:0.02,roughness:0.88});
  const glass=new THREE.MeshStandardMaterial({color:0x2255aa,metalness:0.1,roughness:0.05,transparent:true,opacity:0.65});

  if(type==='pistol'){
    const slide=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.135,0.31),metal); slide.position.set(0,0.018,-0.015);
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.022,0.022,0.22),dark); barrel.rotation.x=Math.PI/2; barrel.position.z=-0.23;
    const grip=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.19,0.11),wood()); grip.position.set(0,-0.115,0.065); grip.rotation.x=0.12;
    const trigger=new THREE.Mesh(new THREE.TorusGeometry(0.028,0.007,5,8,Math.PI),dark); trigger.position.set(0,-0.032,0.032); trigger.rotation.y=Math.PI/2;
    const sight=new THREE.Mesh(new THREE.BoxGeometry(0.02,0.014,0.016),dark); sight.position.set(0,0.077,-0.19);
    g.add(slide,barrel,grip,trigger,sight);
  } else if(type==='smg'){
    const rcv=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.12,0.36),metal); rcv.position.set(0,0.02,0.04);
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.018,0.018,0.22),dark); barrel.rotation.x=Math.PI/2; barrel.position.z=-0.19;
    const drum=new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.055,0.36,12),dark); drum.rotation.x=Math.PI/2; drum.position.set(0,-0.072,0.04);
    const stock=new THREE.Mesh(new THREE.BoxGeometry(0.065,0.08,0.22),steel); stock.position.set(0,0.01,0.31);
    const grip=new THREE.Mesh(new THREE.BoxGeometry(0.075,0.16,0.09),wood(0x2a2a2a)); grip.position.set(0,-0.09,0.08); grip.rotation.x=0.1;
    const fs=new THREE.Mesh(new THREE.BoxGeometry(0.08,0.065,0.2),dark); fs.position.set(0,-0.032,-0.09);
    g.add(rcv,barrel,drum,stock,grip,fs);
  } else if(type==='shotgun'){
    const b1=new THREE.Mesh(new THREE.CylinderGeometry(0.032,0.032,0.58),dark); b1.rotation.x=Math.PI/2; b1.position.set(0.042,0.01,-0.38);
    const b2=b1.clone(); b2.position.set(-0.042,0.01,-0.38);
    const fore=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.1,0.3),wood(0x6B3A1F)); fore.position.set(0,-0.04,-0.19);
    const stock=new THREE.Mesh(new THREE.BoxGeometry(0.12,0.16,0.42),wood()); stock.position.set(0,0.02,0.29); stock.rotation.x=-0.07;
    const rcv=new THREE.Mesh(new THREE.BoxGeometry(0.14,0.135,0.24),metal); rcv.position.set(0,0.02,0.04);
    const guard=new THREE.Mesh(new THREE.TorusGeometry(0.034,0.009,5,10,Math.PI),dark); guard.position.set(0,-0.038,0.12); guard.rotation.y=Math.PI/2;
    g.add(b1,b2,fore,stock,rcv,guard);
  } else if(type==='rifle'){
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.018,0.016,0.95),dark); barrel.rotation.x=Math.PI/2; barrel.position.z=-0.65;
    const hg=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.09,0.42),wood(0x4a2e1a)); hg.position.set(0,-0.022,-0.28);
    const rcv=new THREE.Mesh(new THREE.BoxGeometry(0.112,0.135,0.46),metal); rcv.position.set(0,0.02,0.07);
    const stock=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.135,0.46),wood()); stock.position.set(0,0.025,0.46); stock.rotation.x=-0.1;
    const mag=new THREE.Mesh(new THREE.BoxGeometry(0.065,0.2,0.12),dark); mag.position.set(0,-0.15,0.05); mag.rotation.x=0.12;
    const scope=new THREE.Mesh(new THREE.CylinderGeometry(0.02,0.02,0.22),dark); scope.rotation.x=Math.PI/2; scope.position.set(0,0.115,-0.12);
    const mnt=new THREE.Mesh(new THREE.BoxGeometry(0.045,0.038,0.2),metal); mnt.position.set(0,0.08,-0.12);
    const gas=new THREE.Mesh(new THREE.CylinderGeometry(0.016,0.016,0.28),dark); gas.rotation.x=Math.PI/2; gas.position.set(0,-0.062,-0.25);
    g.add(barrel,hg,rcv,stock,mag,scope,mnt,gas);
  } else if(type==='sniper'){
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.015,0.012,1.15),dark); barrel.rotation.x=Math.PI/2; barrel.position.z=-0.75;
    const rcv=new THREE.Mesh(new THREE.BoxGeometry(0.1,0.125,0.44),metal); rcv.position.set(0,0.02,0.06);
    const stock=new THREE.Mesh(new THREE.BoxGeometry(0.085,0.115,0.4),wood()); stock.position.set(0,0.018,0.44); stock.rotation.x=-0.1;
    const hg=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.08,0.36),wood(0x4a2e1a)); hg.position.set(0,-0.022,-0.22);
    const mag=new THREE.Mesh(new THREE.BoxGeometry(0.055,0.14,0.09),dark); mag.position.set(0,-0.12,0.04); mag.rotation.x=-0.12;
    const scopeT=new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.03,0.36),dark); scopeT.rotation.x=Math.PI/2; scopeT.position.set(0,0.115,-0.1);
    const lens=new THREE.Mesh(new THREE.CylinderGeometry(0.026,0.026,0.035,10),glass); lens.rotation.x=Math.PI/2; lens.position.set(0,0.115,-0.285);
    const mnt=new THREE.Mesh(new THREE.BoxGeometry(0.055,0.042,0.3),steel); mnt.position.set(0,0.075,-0.1);
    const brake=new THREE.Mesh(new THREE.CylinderGeometry(0.022,0.022,0.065,8),steel); brake.rotation.x=Math.PI/2; brake.position.z=-1.36;
    const cheek=new THREE.Mesh(new THREE.BoxGeometry(0.065,0.085,0.26),wood()); cheek.position.set(0,0.085,0.3);
    g.add(barrel,rcv,stock,hg,mag,scopeT,lens,mnt,brake,cheek);
  } else if(type==='crossbow'){
    const body=new THREE.Mesh(new THREE.BoxGeometry(0.13,0.058,0.56),wood(0x7B5835));
    const lbL=new THREE.Mesh(new THREE.BoxGeometry(0.04,0.025,0.42),dark); lbL.position.set(0.19,0.09,-0.04); lbL.rotation.z=0.35;
    const lbR=lbL.clone(); lbR.position.set(-0.19,0.09,-0.04); lbR.rotation.z=-0.35;
    const str=new THREE.Mesh(new THREE.BoxGeometry(0.38,0.005,0.005),new THREE.MeshBasicMaterial({color:0xdddddd})); str.position.set(0,0.2,-0.04);
    const arrow=new THREE.Mesh(new THREE.CylinderGeometry(0.011,0.011,0.52),wood(0x9B7B3E)); arrow.rotation.x=Math.PI/2; arrow.position.set(0,0.024,-0.12);
    const tip=new THREE.Mesh(new THREE.ConeGeometry(0.018,0.1,4),metal); tip.rotation.x=-Math.PI/2; tip.position.set(0,0.024,-0.39);
    const trig=new THREE.Mesh(new THREE.BoxGeometry(0.08,0.16,0.09),wood()); trig.position.set(0,-0.09,0.08); trig.rotation.x=0.08;
    g.add(body,lbL,lbR,str,arrow,tip,trig);
  } else if(type==='bazooka'){
    const tube=new THREE.Mesh(new THREE.CylinderGeometry(0.07,0.07,0.72,14),dark); tube.rotation.x=Math.PI/2; tube.position.z=-0.22;
    const muzzle=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.075,0.12,14),metal); muzzle.rotation.x=Math.PI/2; muzzle.position.z=-0.62;
    const rear=new THREE.Mesh(new THREE.CylinderGeometry(0.095,0.075,0.1,14),steel); rear.rotation.x=Math.PI/2; rear.position.z=0.2;
    const rocket=new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.035,0.34,10),new THREE.MeshStandardMaterial({color:0x775533,roughness:0.45,metalness:0.25})); rocket.rotation.x=Math.PI/2; rocket.position.z=-0.48;
    const tip=new THREE.Mesh(new THREE.ConeGeometry(0.04,0.12,10),new THREE.MeshStandardMaterial({color:0xff3322,roughness:0.35,metalness:0.2})); tip.rotation.x=-Math.PI/2; tip.position.z=-0.71;
    const grip=new THREE.Mesh(new THREE.BoxGeometry(0.07,0.16,0.1),wood(0x2a2a2a)); grip.position.set(0,-0.12,-0.08); grip.rotation.x=0.12;
    const handle=new THREE.Mesh(new THREE.BoxGeometry(0.08,0.055,0.22),steel); handle.position.set(0,0.105,-0.2);
    const sight=new THREE.Mesh(new THREE.BoxGeometry(0.035,0.08,0.08),metal); sight.position.set(0,0.16,-0.44);
    g.add(tube,muzzle,rear,rocket,tip,grip,handle,sight);
  }
  g.position.set(0.25,-0.3,-0.5);
  return g;
}
function wmodel(type,firstPerson=true,variant){
  if(!WEAPON_MODEL_CACHE[type]) WEAPON_MODEL_CACHE[type]=_buildWModel(type);
  const clone=ForestHunter.assets?.createWeaponVisual?.(THREE,WEAPON_MODEL_CACHE[type],type,firstPerson,variant)||WEAPON_MODEL_CACHE[type].clone(true);
  clone.traverse(c=>{ if(c.isMesh){ c.castShadow=false; c.receiveShadow=false; } });
  return clone;
}
function addWeapon(type,assistanceOnly=false,prepared=null){
  const w=prepared||mkWeapon(type);
  if(!w.melee&&P.magBonus>0)w.magazine=Math.round(w.baseMag*(1+P.magBonus));
  w.assistanceOnly=assistanceOnly;
  w.model=w.model||wmodel(type);w.model.visible=P.weapons.length===0;camera.add(w.model);
  if(type==='sniper'){
    renderer.includeForestActors?.(w.model.children);
    // The rifle starts hidden in the full arsenal. Upload its shared maps
    // once, before equip + aim can land in the same frame.
    const maps=new Set();
    w.model.traverse(o=>{if(o.material?.map?.image)maps.add(o.material.map);});
    for(const map of maps)renderer.initTexture(map);
  }
  P.weapons.push(w);
  return w;
}
// Converting a virtual assistance weapon must not transfer virtual pickups
// or reload state into real, sellable inventory. Preserve its existing model.
function acquireOwnedWeapon(type,prepared=null){
  const existing=P.weapons.find(w=>w.type===type);
  if(!existing)return addWeapon(type,false,prepared);
  if(existing.assistanceOnly){
    const fresh=prepared||mkWeapon(type),model=existing.model;
    if(P.magBonus>0)fresh.magazine=Math.round(fresh.baseMag*(1+P.magBonus));
    Object.assign(existing,fresh,{model,assistanceOnly:false});
    existing.visualReloadLeft=0;
    if(hasVisualMagazine(existing))existing.visualShots=0;
  }
  return existing;
}
function applyArsenalPreference(){
  const enabled=menu.prefs.unlimitedArsenal;
  if(enabled&&unlimitedArsenalActive&&!menu.prefs.sobolAutoReload){
    const sidearm=P.weapons.find(w=>w.type==='pistol');
    if(sidearm){
      sidearm.visualShots=0;
      if(sidearm.emptyReload&&sidearm.visualReloadLeft>0){
        sidearm.visualReloadLeft=0;
        if(sidearm===P.weapons[P.curWeapon])updateReloadBar(sidearm);
      }
    }
  }
  if(!gameStarted||gameOver||enabled===unlimitedArsenalActive)return;
  unlimitedArsenalActive=enabled;
  for(const w of P.weapons)if(hasVisualMagazine(w)){
    w.visualShots=0;w.visualReloadLeft=0;
  }
  if(enabled){
    for(const w of P.weapons){
      w.reloading=false;w.reloadLeft=0;w.reloadDuration=0;
    }
    for(const type of Object.keys(WDEFS)){
      if(!P.weapons.some(w=>w.type===type))addWeapon(type,true);
    }
  }else{
    if(P.weapons[P.curWeapon].assistanceOnly)switchWeapon(P.weapons.findIndex(w=>w.type==='pistol'));
    const current=P.weapons[P.curWeapon];
    P.weapons=P.weapons.filter(w=>{
      if(!w.assistanceOnly)return true;
      camera.remove(w.model);disposeObject3D(w.model,true);return false;
    });
    P.curWeapon=P.weapons.indexOf(current);
    for(const w of P.weapons)if((w.type==='crossbow'||w.type==='bazooka')&&!w.curAmmo)w.visualReloadLeft=0;
  }
  updateSlots();sceneDirty=true;
}

// Ground-relative gameplay distances retain the old planar vertical offsets
// (eye height, jump, pickup bob and deployable height). Ballistic rays and
// impact-centred explosive splash still use actual world-space geometry.
function horizontalDistanceSq(a,b){
  const x=a.x-b.x,z=a.z-b.z;return x*x+z*z;
}
function relativeHeight(pos){return pos.y-environment.groundHeight(pos.x,pos.z);}
function supportDistanceSq(a,b,ay,by){
  const y=ay-by;return horizontalDistanceSq(a,b)+y*y;
}

// ===== BOAR AI STATES =====
function canBoarAttack(boar){
  return canJoinAttack(boars,boar,CFG.maxAttackers,SETTINGS.diff.attackerBonus);
}
const BOSS_SOLID_EXTRA=1.25;
// Regular spawn uses .8, a conservative margin above every ordinary variant.
// Use lateral body width through the 3.10m entrance, including the alpha.
// Forest sweeps keep the existing trunk and rock clearance.
function shopAnimalPad(extra){
  return extra>=BOSS_SOLID_EXTRA?1.18:.68*(1+Math.max(0,extra-.55));
}
function boarSolidExtra(boar){
  return boar.isBoss?BOSS_SOLID_EXTRA:0.55+Math.max(0,(boar.variant?.scale||1)-1);
}
const BOAR_AVOIDANCE=[0,0.45,-0.45,0.9,-0.9,Math.PI/2,-Math.PI/2].map(a=>[Math.cos(a),Math.sin(a)]);
// Alive-actor core contact. These yaw-local support distances come from
// the clipped, posed continuous torso/neck loft (local z <= 1.17), measured
// across both LODs, five terrain sites, turn/gait/lunge/recoil and boss pulse.
// Rounded outward by .05 local units. The boss front also reserves the
// existing attack-reachable muzzle approach (max radius < 3.048 on ground).
// Terminal muzzle/tusks, tail, corpses and ballistic proxies are separate.
const BOAR_CONTACT_NORMALS=Array.from({length:16},(_,i)=>[Math.sin(i*Math.PI/8),Math.cos(i*Math.PI/8)]);
const BOAR_CONTACT_SHAPES={
  boss:{s:[1.38,1.31,1.15,.85,.65,.74,.88,.98,1.05],top:1.53},
  normal:{s:[1.30,1.29,1.12,.80,.53,.64,.81,.94,1.00],top:1.43},
  runner:{s:[1.29,1.27,1.08,.75,.43,.58,.80,.96,1.03],top:1.35},
  armored:{s:[1.30,1.31,1.15,.85,.65,.70,.84,.94,1.00],top:1.51},
  rabid:{s:[1.30,1.29,1.11,.79,.52,.65,.83,.97,1.03],top:1.54}
};
function boarContactScale(boar){
  // Preserve the established boss clearance independently of breathing and LOD.
  return boar.isBoss?2.1*1.04:(boar.variant?.scale||1);
}
function boarContactActive(boar){
  return !boar.dead&&!boar.dying&&!boar.removed;
}
function boarContactGap(boar,pp,yaw){
  if(!pp||!boarContactActive(boar))return Infinity;
  const p=boar.mesh.position,scale=boarContactScale(boar),shape=BOAR_CONTACT_SHAPES[boar.variantKey]||BOAR_CONTACT_SHAPES.normal;
  const ox=pp.x-p.x,oz=pp.z-p.z;
  if(ox*ox+oz*oz>(1.5*scale)**2||pp.y-CFG.playerHeight>p.y+shape.top*scale+.05||pp.y<p.y-.05)return Infinity;
  const c=Math.cos(yaw),s=Math.sin(yaw),x=ox*c-oz*s,z=ox*s+oz*c;
  return convexSupportGapXZ(x,z,BOAR_CONTACT_NORMALS,shape.s,scale);
}
function boarHeadingAllowed(boar,pp,yaw){
  return boarContactGap(boar,pp,yaw)>=Math.min(0,boarContactGap(boar,pp,boar.mesh.rotation.y))-1e-10;
}
function setBoarContactHeading(boar,pp,yaw){
  if(boarHeadingAllowed(boar,pp,yaw))boar.mesh.rotation.y=yaw;
}
// Earliest strict interior of a convex footprint along relative XZ motion.
// Like the world-circle sweep, tangency is legal; initial overlap may
// recover but must not deepen. At an interior point the maximum signed
// supporting-plane gap is convex along a segment, so an outward initial
// derivative guarantees no subsequent deepening.
function boarContactFraction(boar,pp,dx,dz,yaw){
  if(!pp||!boarContactActive(boar))return 1;
  const distance=Math.hypot(dx,dz);
  if(distance===0)return 1;
  const p=boar.mesh.position,scale=boarContactScale(boar),shape=BOAR_CONTACT_SHAPES[boar.variantKey]||BOAR_CONTACT_SHAPES.normal;
  const ox=pp.x-p.x,oz=pp.z-p.z,r=1.5*scale;
  if(Math.min(ox,ox+dx)>r||Math.max(ox,ox+dx)<-r||Math.min(oz,oz+dz)>r||Math.max(oz,oz+dz)<-r)return 1;
  // Preserve a high jump over the core. The pad covers the measured
  // terrain grade during this horizontal segment; no visual LOD query.
  if(pp.y-CFG.playerHeight>p.y+shape.top*scale+.05+.08*distance||pp.y<p.y-.05-.08*distance)return 1;
  const c=Math.cos(yaw),s=Math.sin(yaw),x=ox*c-oz*s,z=ox*s+oz*c;
  const vx=dx*c-dz*s,vz=dx*s+dz*c;
  return convexSupportSweepFractionXZ(x,z,vx,vz,distance,BOAR_CONTACT_NORMALS,shape.s,scale);
}
function playerActorSweepFraction(from,dx,dz,above=null){
  let stop=1;
  for(const boar of boars){
    if(boar===above)continue;
    stop=Math.min(stop,boarContactFraction(boar,from,dx,dz,boar.mesh.rotation.y));
    if(stop===0)break;
  }
  return stop;
}
// Descending contact with the established conservative core prism. This
// is a one-way roof: never lift an already overlapping player, never grant
// a grounded/jump state on an actor. Redirect only the unused downward
// travel along a separating plane, subject to all other horizontal solids.
function playerActorDescent(p,targetY,dt){
  let support=null,top=targetY;
  for(const b of boars){
    if(!boarContactActive(b))continue;
    const q=b.mesh.position,scale=boarContactScale(b),shape=BOAR_CONTACT_SHAPES[b.variantKey]||BOAR_CONTACT_SHAPES.normal;
    const ox=p.x-q.x,oz=p.z-q.z;
    if(ox*ox+oz*oz>(1.5*scale)**2)continue;
    const h=q.y+shape.top*scale+.05+CFG.playerHeight;
    // Root support may rise within the existing .05 vertical skin after
    // the actor update. Hold current height in that skin; never snap up.
    // A support already contacted during the preceding descending step
    // remains eligible when its root rises; do not lift the player.
    if(h<=top||(h-.05>p.y+1e-9&&b!==P.descentActor))continue;
    const c=Math.cos(b.mesh.rotation.y),s=Math.sin(b.mesh.rotation.y),x=ox*c-oz*s,z=ox*s+oz*c;
    const gap=convexSupportGapXZ(x,z,BOAR_CONTACT_NORMALS,shape.s,scale);
    if(gap<0){support=b;top=h;}
  }
  if(!support){P.descentActor=null;return false;}
  P.descentActor=support;
  p.y=Math.min(p.y,top); // downward time-of-impact, never an upward snap
  const budget=Math.min(p.y-targetY,CFG.runSpeed*dt);
  const q=support.mesh.position,scale=boarContactScale(support),shape=BOAR_CONTACT_SHAPES[support.variantKey]||BOAR_CONTACT_SHAPES.normal;
  const c=Math.cos(support.mesh.rotation.y),s=Math.sin(support.mesh.rotation.y),ox=p.x-q.x,oz=p.z-q.z;
  const x=ox*c-oz*s,z=ox*s+oz*c;
  // Prefer a flank/rear exit. A forward exit from the clipped core
  // can land in the terminal muzzle, which is not part of this prism.
  let bestGap=-Infinity,bestX=0,bestZ=0,clearExit=Infinity;
  // Look beyond this frame's small budget: prefer a complete reachable
  // flank/rear exit over a shorter normal that leads into a tree/wall.
  for(let i=4;i<=12;i++){
    const n=BOAR_CONTACT_NORMALS[i],gap=x*n[0]+z*n[1]-shape.s[Math.min(i,16-i)]*scale;
    const exit=-gap+1e-4,d=Math.min(budget,exit);
    if(exit>=clearExit&&gap+d<=bestGap+1e-10)continue;
    const nx=n[0]*c+n[1]*s,nz=-n[0]*s+n[1]*c;
    const dx=nx*d,dz=nz*d;
    const clear=exit<clearExit&&playerSweep(p.x,p.z,nx*exit,nz*exit)===1&&
      playerActorSweepFraction(p,nx*exit,nz*exit,support)===1&&
      playerFloorHeight(p.x+nx*exit,p.z+nz*exit)<=p.y;
    if(!clear&&clearExit!==Infinity)continue;
    const f=Math.min(playerSweep(p.x,p.z,dx,dz),playerActorSweepFraction(p,dx,dz,support));
    const progress=gap+d*f;
    if(f<=0||(!clear&&progress<=bestGap+1e-10))continue;
    if(playerFloorHeight(p.x+dx*f,p.z+dz*f)>p.y)continue;
    if(clear)clearExit=exit;
    bestGap=progress;bestX=dx*f;bestZ=dz*f;
  }
  p.x+=bestX;p.z+=bestZ;
  // Bound retained descent speed while redirecting; if no legal escape
  // segment exists, absorb the normal velocity rather than accumulating it.
  P.vel.y=bestX!==0||bestZ!==0?Math.max(P.vel.y,-CFG.runSpeed):0;
  return true;
}
// The clearing only constrains a roaming boss. Contact starts a hunt anywhere.
const BOSS_WOODS={min:210,max:250,boundary:160,notice:80};
function boarSweepFraction(boar,x,z,dx,dz,extra){
  const free=solidSweepFraction(x,z,dx,dz,extra);
  return boar.bossHome&&!boar.inEncounter?solidCircleStop(x,z,dx,dz,dx*dx+dz*dz,0,
    arsenalPlan.x,arsenalPlan.z,BOSS_WOODS.boundary,free):free;
}
function boarWorldContactFraction(boar,pp,dx,dz,extra){
  if(boar.tether&&runSeconds<boar.tetherEnd&&
     (boar.mesh.position.x+dx-boar.tether.x)**2+(boar.mesh.position.z+dz-boar.tether.z)**2>4)return 0;
  return Math.min(boarSweepFraction(boar,boar.mesh.position.x,boar.mesh.position.z,dx,dz,extra),
    boarContactFraction(boar,pp,-dx,-dz,boar.mesh.rotation.y));
}
function moveBoarSafely(boar,dir,distance,chargeContact=null,pp=null){
  const length=Math.hypot(dir.x,dir.z);
  if(distance<=0||length<0.01)return false;
  const p=boar.mesh.position,extra=boarSolidExtra(boar);
  const x=dir.x/length,z=dir.z/length;
  // Preserve the established full-step avoidance order. Reject a candidate
  // if any part of its horizontal segment penetrates a solid proxy.
  for(const [c,s] of BOAR_AVOIDANCE){
    if(chargeContact&&s!==0)break; // A committed rush cannot sidestep a tree.
    const dx=(x*c-z*s)*distance,dz=(x*s+z*c)*distance;
    // Charge contact uses the existing ground-relative attack range, not a
    // new physical radius. Stop at first entry before the center can pass
    // the player; validate the actual truncated path against world solids.
    if(boar.tether&&runSeconds<boar.tetherEnd&&
       (p.x+dx-boar.tether.x)**2+(p.z+dz-boar.tether.z)**2>4)continue;
    const attackStop=chargeContact&&chargeContact.radius>0?solidCircleStop(p.x,p.z,dx,dz,dx*dx+dz*dz,0,chargeContact.x,chargeContact.z,chargeContact.radius,1):1;
    const desiredYaw=Math.atan2(dx,dz);
    // If a turn would intrude at the starting position, retain the old
    // heading during translation and try the desired heading at its end.
    const yaw=boarHeadingAllowed(boar,pp,desiredYaw)?desiredYaw:boar.mesh.rotation.y;
    const actorStop=boarContactFraction(boar,pp,-dx*attackStop,-dz*attackStop,yaw);
    const t=attackStop*actorStop,hit=attackStop<1&&actorStop===1;
    if(t===0&&!hit)continue;
    const free=boarSweepFraction(boar,p.x,p.z,dx*t,dz*t,extra);
    if(chargeContact&&free<1){
      // Finish the unobstructed part, then brake. No lateral warp or hit behind a solid.
      p.x+=dx*t*free;p.z+=dz*t*free;
      boar.mesh.rotation.y=yaw;
      return false;
    }
    if(free===1){
      p.x+=dx*t;p.z+=dz*t;
      if(chargeContact)chargeContact.hit=hit;
      boar.mesh.rotation.y=yaw;
      setBoarContactHeading(boar,pp,desiredYaw);
      return true;
    }
  }
  return false;
}
function separateBoars(boar,pp=null){
  if(boar.dead||boar.dying||boar.removed)return;
  const p=boar.mesh.position,extra=boarSolidExtra(boar);
  for(const other of boars){
    if(other===boar||other.dead||other.dying||other.removed)continue;
    const dx=p.x-other.mesh.position.x,dz=p.z-other.mesh.position.z;
    const minDist=(boar.isBoss?2.6:0.85*(boar.variant?.scale||1))+(other.isBoss?2.6:0.85*(other.variant?.scale||1));
    const d2=dx*dx+dz*dz;
    if(d2<minDist*minDist){
      const d=Math.sqrt(d2),push=(minDist-d)*0.35;
      // Coincident centers have no normal. Use a deterministic heading
      // (without consuming gameplay RNG), trying other axes if obstructed.
      const nx=d>0?dx/d:Math.sin(boar.mesh.rotation.y);
      const nz=d>0?dz/d:Math.cos(boar.mesh.rotation.y);
      let sx=nx*push,sz=nz*push;
      let fraction=boarWorldContactFraction(boar,pp,sx,sz,extra);
      if(d===0&&fraction===0){
        // A coincident pair in a narrow corridor may only have lateral room.
        for(let i=0;i<3&&fraction===0;i++){
          const oldX=sx;sx=-sz;sz=oldX;
          fraction=boarWorldContactFraction(boar,pp,sx,sz,extra);
        }
      }
      p.x+=sx*fraction;p.z+=sz*fraction;
    }
  }
}
function keepBoarAtAttackQueueDistance(boar,pp,dt){
  const dx=pp.x-boar.mesh.position.x,dz=pp.z-boar.mesh.position.z;
  const len=Math.hypot(dx,dz);
  if(len<0.01)return 0;
  const dir=new THREE.Vector3(dx/len,0,dz/len);
  setBoarContactHeading(boar,pp,Math.atan2(dir.x,dir.z));
  const decision=queueMovementDecision(len,boar.attackRange,boar.queueHoldDist,boar.speed);
  if(decision.direction===0){
    // Circle at walking pace while another boar has the attack slot.
    const side=boar.queueHoldDist>3.65?1:-1;
    const pace=Math.min(1.34,.26*boar.speed);
    dir.set(dir.z*side,0,-dir.x*side);
    return moveBoarSafely(boar,dir,pace*dt,null,pp)?pace:0;
  }
  if(decision.direction<0)dir.multiplyScalar(-1);
  return moveBoarSafely(boar,dir,decision.speed*dt,null,pp)?decision.speed:0;
}

function steerBoar(boar,pp,dir,dt,rate){
  const yaw=boar.mesh.rotation.y,error=Math.atan2(dir.x,dir.z)-yaw;
  const delta=Math.atan2(Math.sin(error),Math.cos(error));
  setBoarContactHeading(boar,pp,yaw+THREE.MathUtils.clamp(delta,-rate*dt,rate*dt));
  const next=boar.mesh.rotation.y;
  dir.set(Math.sin(next),0,Math.cos(next));
  return Math.max(0,Math.cos(yaw+delta-next));
}

// ===== BOAR CLASS =====
const BOAR_CORPSE_LIFETIME_MS=120_000;
const BOAR_ACTIVE_RANGE=160;
class Boar{
  constructor(pos, lm=1, isBoss=false, variantKey=null){
    this.lm=lm; this.isBoss=isBoss;
    this.variantKey=isBoss?'boss':(variantKey||chooseVariant(P.level,Math.random()));
    this.variant=isBoss?null:BOAR_VARIANTS[this.variantKey];
    this.lastHitMeta={};
    this.dead=false; this.dying=false; this.removed=false;
    this.dyingTime=0; this.animTime=0;
    this.isFlashing=false; this.flashTimer=0;
    this.state=BS.IDLE; this.idleT=1+Math.random()*2;
    this.patrolTarget=null; this.chargeT=0;
    this.chargeCooldown=2.8+Math.random()*3.0;
    this.chargeDir=new THREE.Vector3();
    this.alertTimer=0;
    this.foraging=false;this.lastNoise=P.shotCount;this.lookTimer=0;
    this.travelX=0;this.travelZ=0;this.braking=0;
    this.inBrush=false;this.nextBrush=0;this.nextSnort=0;this.hoofCount=0;
    this.hurtCooldown=0;this.hoofCooldown=0;this.breathTimer=this.idleT;this.lungeTime=0;
    this.attackCooldown=0;this.route=null;this.ram=null;
    this.track=null;this.ramRecovery=0;
    this.stunTimer=0; this.trappedBy=null; this.deathPose=null; this.deathFragments=null;
    Object.assign(this,rollBoarStats(isBoss,this.variant,lm,SETTINGS.diff,Math.random));

    this.mesh=this.buildMesh(isBoss);
    this.mesh.position.copy(pos);
    this.mesh.rotation.order="YXZ";
    this.mesh.userData.boar=this;
    this.mesh.traverse(c=>{if(c.isMesh&&!c.userData.visualOnly){c.userData.boar=this; _boarMeshes.push(c);}});
    scene.add(this.mesh);
    if(isBoss){ this.mesh.scale.set(2.1,2.1,2.1); this.state=BS.CHASE; }
    else if(this.variant&&this.variant.scale!==1)this.mesh.scale.setScalar(this.variant.scale);
    this.syncGroundSupport();
    if(P.radar) addRadarDot(this);
  }

  syncGroundSupport(){
    const m=this.mesh,p=m.position,yaw=m.rotation.y,s=m.scale.x;
    p.y=walkSurfaceHeight(p.x,p.z);
    if(p.y<SEA_LEVEL-.6*s){
      p.y=SEA_LEVEL-.6*s;
      m.rotation.x=m.rotation.z=0;
      return;
    }
    // Fit the supporting plane over the authored four-hoof rest footprint
    // (hip x=+/- .28, contact z=.509/-.361), in the current heading.
    // Root tilt moves the visual skeleton and existing hit proxies together.
    const c=Math.cos(yaw),d=Math.sin(yaw),w=.28*s,front=.509*s,back=-.361*s;
    const rx=w*c,rz=-w*d,fx=front*d,fz=front*c,bx=back*d,bz=back*c;
    const fl=walkSurfaceHeight(p.x+fx-rx,p.z+fz-rz);
    const fr=walkSurfaceHeight(p.x+fx+rx,p.z+fz+rz);
    const bl=walkSurfaceHeight(p.x+bx-rx,p.z+bz-rz);
    const br=walkSurfaceHeight(p.x+bx+rx,p.z+bz+rz);
    m.rotation.x=-Math.atan((fl+fr-bl-br)/(2*(front-back)));
    m.rotation.z=Math.atan((fr+br-fl-bl)/(4*w));
  }

  buildMesh(boss=false){
    const {root,head,headBaseZ,legs,visual}=ForestHunter.assets.createBoarMesh(THREE,boss,this.variant,this.variantKey);
    this.head=head;this.headBaseZ=headBaseZ;this.legs=legs;this.visual=visual;
    visual?.setTerrain(walkSurfaceHeight);
    environment.applyForestHaze(root);
    return root;
  }

  // Retain a short hit signal for the skeleton and legacy hooks without
  // coloring the whole animal or mutating shared materials.
  startFlash(){
    if(!this.isFlashing){this.isFlashing=true;this.flashTimer=.09;}
  }
  updateFlash(dt){
    if(!this.isFlashing)return;
    this.flashTimer-=dt;
    if(this.flashTimer<=0)this.isFlashing=false;
  }

  updateBossRange(pp,dist,dt=0){
    if(this.inEncounter)return true;
    // Hide the entire actor (including its radar sprite) until the hunter leaves.
    this.mesh.visible=horizontalDistanceSq(pp,arsenalPlan)>SHOP_HERD_RADIUS**2;
    if(!this.mesh.visible&&this.radarDot)this.radarDot.visible=false;
    this.lookTimer-=dt;
    let detected=this.hunterDamage>0;
    if(!detected&&this.mesh.visible&&dist<=BOSS_WOODS.notice&&this.lookTimer<=0){
      this.lookTimer=.2;
      const ray=this.sightRay??=new THREE.Ray();
      ray.origin.copy(this.mesh.position);ray.origin.y+=1.55;
      ray.direction.subVectors(pp,ray.origin);
      const range=ray.direction.length();ray.direction.normalize();
      detected=!firstObstacleHit(ray,range);
    }
    if(detected){
      this.inEncounter=this.mesh.visible=true;
      this.foraging=false;this.route=this.patrolTarget=null;
      if(!this.trappedBy)this.state=BS.CHASE;
      document.getElementById('boss-wrap').style.display='flex';
      showMsg(gameMessage('bossApproaches'),3000);
      return true;
    }
    // A neighbouring animal's alarm alone must not reveal a camping hunter.
    if(this.state!==BS.IDLE&&this.state!==BS.PATROL){
      this.foraging=true;this.state=BS.IDLE;this.idleT=.5;
      this.chargeT=this.braking=0;
      this.route=this.ram=this.track=this.patrolTarget=null;
    }
    return false;
  }
  noticesPlayer(toP,dist,dt){
    if(this.cachePost){
      if(this.cachePost.opened==null&&stashField.list.includes(this.cachePost)&&dist>26&&this.lastNoise===P.shotCount)return false;
      this.cachePost=null;
    }
    if(!this.foraging)return dist<this.alertRadius;
    const heard=this.lastNoise!==P.shotCount&&hunt.quietShot!==P.shotCount;
    if(hunt.quietShot!==P.shotCount)this.lastNoise=P.shotCount;
    if(dist<10||(heard&&dist<(hunt.muffledShot===P.shotCount?8:this.hearRadius)))return true;
    if(dist<24&&shopSheltered(playerObj.position))return true;
    if(dist<30&&P.onGround&&actionActive('run')&&
      (actionActive('up')||actionActive('down')||actionActive('left')||actionActive('right')))return true;
    this.lookTimer-=dt;
    if(this.lookTimer>0||dist>27)return false;
    this.lookTimer=.21;
    const p=this.mesh.position;
    return boarStrikeFacesPlayer(toP.x,toP.z,this.mesh.rotation.y)&&
      solidSweepFraction(p.x,p.z,toP.x,toP.z)===1;
  }

  hoofBeat(dist,speed,action){
    if(this.hoofCooldown>0||dist>21||speed<.4)return;
    if(this.mesh.position.y<SEA_LEVEL){
      this.hoofCooldown=.23;
      environment.splash(this.mesh.position,this.isBoss?.65:.38);
      sobolSound('hoofWet',this.mesh.position,.52*(1-dist/22));
      return;
    }
    const rush=action==='chargeMove',wet=(environment.weather()?.wetnessAmount()||0)>.4;
    this.hoofCooldown=rush?.118:.095;
    const stride=++this.hoofCount;
    if(this.variantKey==='armored'&&stride%3===1)sobolSound('armor',this.mesh.position,.73*(1-dist/22));
    if(!wet&&stride%7===3&&!environment.weather().winter&&!shopFootprint(this.mesh.position.x,this.mesh.position.z))
      sobolSound('twig',this.mesh.position,.69*(1-dist/22));
    sobolSound(wet?'hoofWet':'hoof',this.mesh.position,(1-dist/22)*(this.isBoss?1.38:rush?1:.56));
    if(!wet&&rush&&!menu.prefs.reduced&&PERF.adaptiveLevel<2&&SETTINGS.quality!=='low'){
      const yaw=this.mesh.rotation.y;
      const pos=this.mesh.position.clone();
      pos.x-=.47*Math.sin(yaw);pos.z-=.47*Math.cos(yaw);pos.y=environment.groundHeight(pos.x,pos.z)+.065;
      const puff=FX.smoke(pos,true,-yaw-Math.PI/2,.27,.39);
      puff?.velocity.multiplyScalar(.47);
    }
  }

  update(dt,pp){
    if(this.removed)return;
    if(this.stain){
      const f=THREE.MathUtils.smoothstep(this.dyingTime+dt,this.deathFragments?.08:.36,1.67);
      this.stain.material.opacity=.96*f;
      if(f>=1)this.stain=null;
    }
    if(this.deathPose?.settled){this.dyingTime+=dt;this.visual?.updateHitMarks(dt);return;}
    if(!this.dying){
      this.ramRecovery=Math.max(0,this.ramRecovery-dt);
      if(this.trappedBy||this.stunTimer>0||menu.prefs.stopBoars){
        this.ram=null;this.track=null;this.route=null;
      }
      this.travelX=this.travelZ=0;
      this.lungeTime=Math.max(0,this.lungeTime-dt);
      if(this.head)this.head.position.z=this.headBaseZ+.18*this.lungeTime/.16;
      this.hoofCooldown=Math.max(0,this.hoofCooldown-dt);
      this.hurtCooldown=Math.max(0,this.hurtCooldown-dt);
    }
    const dist=Math.sqrt(supportDistanceSq(this.mesh.position,pp,relativeHeight(this.mesh.position),relativeHeight(pp)));
    const bossHunting=this.bossHome&&!this.dying?this.updateBossRange(pp,dist,dt):null;
    if(this.trappedBy&&!this.dying){
      this.state=BS.IDLE;this.chargeT=this.braking=0;
      this.updateFlash(dt);
      const hold=this.trappedBy.contact;
      if(hold){
        const prev=hold.time;hold.time+=dt;
        const breath=hold.boss?.53:.31;
        if(prev<breath&&hold.time>=breath)sobolSound('sledBreath',this.mesh.position,.83);
      }
      this.visual?.update(dt,0,'held',false,this.isFlashing,false,dist,SETTINGS.quality,PERF.adaptiveLevel,menu.prefs.reduced,0,hold);
      this.syncGroundSupport();return;
    }
    // Hunt assistance: stop living animals without interrupting damage or death.
    if(menu.prefs.stopBoars&&!this.dying){
      this.braking=0;
      if(this.state===BS.CHARGE||this.state===BS.ATTACK){
        this.state=BS.CHASE;this.chargeT=0;
        this.attackCooldown=Math.max(this.attackCooldown,.34);
      }
      this.updateFlash(dt);
      for(const leg of this.legs)leg.rotation.x=0;
      this.visual?.update(dt,0,'idle',false,this.isFlashing,false,dist,SETTINGS.quality,PERF.adaptiveLevel,true);
      this.syncGroundSupport();return;
    }
    // Спящих зверей рисуем без пересчёта их поведения.
    const onTrail=this.shopTrail&&shops.length&&this.foraging&&horizontalDistanceSq(this.mesh.position,arsenalPlan)<SHOP_HERD_RADIUS**2;
    if(dist>BOAR_ACTIVE_RANGE&&!this.inEncounter&&!(onTrail&&shops[0].defense.guards.length)&&this.state!==BS.ATTACK&&!this.dying){
      this.visual?.update(dt,0,"idle",false,this.isFlashing,false,dist,SETTINGS.quality,PERF.adaptiveLevel,menu.prefs.reduced);
      this.updateFlash(dt);
      return;
    }
    if(this.dying){
      this.dyingTime+=dt;
      if(this.deathFragments)updateDeathFragments(this.deathFragments,dt);
      else updateCorpsePose(this,dt,dist);
      return;
    }
    this.updateFlash(dt);
    if(this.stunTimer>0){this.stunTimer=Math.max(0,this.stunTimer-dt);this.visual?.update(dt,0,"stun",false,this.isFlashing,false,dist,SETTINGS.quality,PERF.adaptiveLevel,menu.prefs.reduced);this.syncGroundSupport();return;}

    const toP=new THREE.Vector3().subVectors(pp,this.mesh.position); toP.y=0;
    const toLen=toP.length();
    const root=this.mesh,startX=root.position.x,startZ=root.position.z,prevState=this.state;
    let moveSpeed=0,struck=false;
    const cooling=this.braking>0&&this.state===BS.CHASE;
    if(this.feedingAt&&!this.feedingAt.parent){
      this.feedingAt=null;this.patrolTarget=null;this.route=null;
    }
    const patrolDistance=this.patrolTarget
      ? Math.hypot(this.patrolTarget.x-this.mesh.position.x,this.patrolTarget.z-this.mesh.position.z)
      : Infinity;
    const swimming=root.position.y<SEA_LEVEL-.55*root.scale.x;
    const speed=(swimming?Math.min(this.speed,3.8):this.speed)*(this.slowUntil>runSeconds?1-this.slowRate:1);
    const lured=this.lureUntil>runSeconds;
    const intercept=lured?null:trackBoarTarget(this,pp,toLen,dt);
    const approach=lured?routeBoar(this,this.lure,dt,false):pursuitWaypoint(this,pp,dist,dt);
    if(!approach?.ram)this.ram=null;
    if((approach||swimming)&&this.state===BS.CHARGE){this.state=BS.CHASE;this.chargeT=0;}
    const decision=stepBoarState({
      state:this.state,idleT:this.idleT,alertTimer:this.alertTimer,
      chargeCooldown:swimming||approach||this.noCharge>runSeconds?Math.max(this.chargeCooldown,dt+.2):this.chargeCooldown,chargeT:this.chargeT,attackCooldown:this.attackCooldown,
      isBoss:this.isBoss,attackRange:this.attackRange,alertRadius:this.alertRadius
    },{
      distance:approach?Math.max(dist,this.attackRange+1.1):dist,canAttack:!cooling&&!this.ramRecovery&&canBoarAttack(this,pp),
      foraging:this.foraging,aware:bossHunting??this.noticesPlayer(toP,dist,dt),
      facing:boarStrikeFacesPlayer(toP.x,toP.z,root.rotation.y,this.isBoss),
      hasPatrolTarget:Boolean(this.patrolTarget),patrolDistance
    },dt,Math.random);

    this.state=decision.state;
    this.idleT=decision.idleT;
    this.alertTimer=decision.alertTimer;
    this.chargeCooldown=decision.chargeCooldown;
    this.chargeT=decision.chargeT;
    this.attackCooldown=decision.attackCooldown;
    if(this.state===BS.CHARGE||this.state===BS.ATTACK)lastHudThreat=runSeconds;

    if(this.state===BS.CHASE||this.state===BS.ATTACK||this.state===BS.CHARGE)this.foraging=false;
    if(this.state===BS.ALERT&&prevState!==BS.ALERT){
      decision.action='alert';
      sobolSound('grunt',root.position,.94);
      if(dist<22)sobolSound('tusks',root.position,.77);
    }
    if(decision.captureChargeDirection||this.state===BS.ATTACK&&prevState!==BS.ATTACK)
      sobolSound(this.isBoss?'boarBoss':'boarRush',root.position,1);
    if(decision.newPatrolOffset){
      this.route=null;
      this.patrolTarget=this.mesh.position.clone().add(new THREE.Vector3(decision.newPatrolOffset.x,0,decision.newPatrolOffset.z));
      this.feedingAt=null;
      if(this.bossHome&&!this.inEncounter&&horizontalDistanceSq(root.position,this.bossHome)>24**2){
        this.patrolTarget.copy(this.bossHome);
      }else if(this.cachePost&&!lured){
        this.patrolTarget.set(this.cachePost.x+decision.newPatrolOffset.x*.38,root.position.y,
          this.cachePost.z+decision.newPatrolOffset.z*.38);
      }else if(onTrail&&!lured){
        // Alternate between the two verges. The final stretch crosses the
        // open approach, never the doorway itself. Actual movement uses A*.
        const s=shops[0];
        if(horizontalDistanceSq(root.position,s)<12**2)this.trailSide*=-1;
        this.patrolTarget.x=s.x+this.trailSide*3.4;
        this.patrolTarget.z=s.z+arsenalPlan.front+6.6;
        this.idleT=50;
      }else if(this.foraging&&!this.isBoss&&!lured){
        let best=26**2;
        for(const {g,point:[x,z]} of environment.field().feeders){
          const d=(x-startX)**2+(z-startZ)**2;
          if(!g.parent||d>=best||d<1.2**2||isBlocked({x,z},boarSolidExtra(this)))continue;
          best=d;this.feedingAt=g;this.patrolTarget.set(x,root.position.y,z);
        }
      }
    }
    if(decision.alertPulse){
      boars.forEach(b=>{
        if(b!==this&&!b.dead&&!b.trappedBy&&horizontalDistanceSq(b.mesh.position,this.mesh.position)<16*16){
          if(b.state===BS.IDLE||b.state===BS.PATROL)b.state=BS.CHASE;
        }
      });
    }

    if(this.ramRecovery>0){
      decision.action='brake';
    }else if(cooling){
      this.braking=Math.max(0,this.braking-dt);
      decision.action='brake';
      const remaining=chargeSpeed(speed,this.variantKey)*this.braking*1.72*dt;
      if(remaining>0&&!moveBoarSafely(this,this.chargeDir,remaining,{radius:0},pp))this.braking=0;
    }else if(approach&&this.state===BS.CHASE){
      if(approach.backstep){
        const dz=approach.side*Math.min(approach.backstep,dt*2.7);
        root.position.z+=dz*boarWorldContactFraction(this,pp,0,dz,boarSolidExtra(this));
        decision.action='brake';
      }else if(approach.ram){
        decision.action=approach.tower?ramLookout(this,approach,dt,pp):ramShopDoor(this,approach,dt,pp);
        struck=decision.action==='ram';
      }else{
        const dir=new THREE.Vector3(approach.x-startX,0,approach.z-startZ);
        const length=dir.length();
        decision.action=length<.035?'idle':'chase';
        if(length>=.035){
          const aligned=steerBoar(this,pp,dir,dt,this.isBoss?4.1:6.4);
          if(aligned>.995){
            const step=Math.min(speed*dt,length)/length;
            const dx=(approach.x-startX)*step,dz=(approach.z-startZ)*step;
            const free=boarWorldContactFraction(this,pp,dx,dz,boarSolidExtra(this));
            root.position.x+=dx*free;root.position.z+=dz*free;
          }
        }
      }
    }else if(decision.action==='queue'){
      keepBoarAtAttackQueueDistance(this,pp,dt);
    }else if(decision.action==='patrol'&&this.patrolTarget){
      const waypoint=routeBoar(this,this.patrolTarget,dt,false);
      const dir=new THREE.Vector3(waypoint.x-startX,0,waypoint.z-startZ);
      const pace=Math.min(1.74,speed*.32)*steerBoar(this,pp,dir,dt,2.4);
      moveBoarSafely(this,dir,pace*dt,null,pp);
    }else if(decision.action==='chase'&&toLen>0.01){
      const pursuit=intercept||toP;
      const remaining=pursuit.length();
      const pace=speed*steerBoar(this,pp,pursuit,dt,this.isBoss?3.9:6.4);
      moveBoarSafely(this,pursuit,Math.min(pace*dt,remaining),null,pp);
    }else if(decision.action==='turn'||decision.action==='alert'){
      if(toLen>.01){
        const yaw=root.rotation.y;
        const aligned=steerBoar(this,pp,toP,dt,this.isBoss?3.7:5.8);
        if(yaw===root.rotation.y&&aligned<.99){
          // A player touching the flank can block the turn. Make room without
          // turning through them, even if a solid prevents a direct backstep.
          const awayX=(startX-pp.x)/toLen,awayZ=(startZ-pp.z)/toLen;
          for(const [c,s] of BOAR_AVOIDANCE){
            const dx=(awayX*c-awayZ*s)*dt*1.65,dz=(awayZ*c+awayX*s)*dt*1.65;
            const t=boarWorldContactFraction(this,pp,dx,dz,boarSolidExtra(this));
            if(t>0){root.position.x+=dx*t;root.position.z+=dz*t;break;}
          }
        }
      }
    }else if(decision.action==='chargeWindup'||decision.captureChargeDirection){
      if(toLen>.01){
        // Keep the intended line during windup. When the player steps clear
        // of a blocked turn, the actor may finally face that line.
        if(this.chargeT>.73){
          this.chargeDir.copy(intercept||toP).normalize();
          setBoarContactHeading(this,pp,Math.atan2(this.chargeDir.x,this.chargeDir.z));
          this.chargeDir.set(Math.sin(root.rotation.y),0,Math.cos(root.rotation.y));
        }
      }
      decision.action='chargeWindup';
    }else if(decision.action==='chargeMove'){
      const chSpd=chargeSpeed(this.speed,this.variantKey)*(this.slowUntil>runSeconds?1-this.slowRate:1);
      // Resolve an already-reached target before translating. Otherwise
      // sweep the same attack range along each valid movement candidate.
      // In particular, never compute knockback from the far side of a
      // player whose center was crossed during this simulation step.
      const dy=relativeHeight(pp)-relativeHeight(this.mesh.position);
      const contact={x:pp.x,z:pp.z,radius:Math.sqrt(Math.max(0,this.attackRange*this.attackRange-dy*dy)),hit:dist<this.attackRange};
      if(!contact.hit){
        if(!moveBoarSafely(this,this.chargeDir,chSpd*dt,contact,pp)){
          this.state=BS.CHASE;this.chargeT=0;this.chargeCooldown=Math.max(this.chargeCooldown,1.2);
          this.braking=.16;
        }
      }
      if(contact.hit){
        struck=boarStrikeFacesPlayer(pp.x-root.position.x,pp.z-root.position.z,Math.atan2(this.chargeDir.x,this.chargeDir.z),this.isBoss)
          &&boarStrikeClear(root.position,pp);
        if(struck){
          if(!playerTakeDmg(this.damage*2.1,root.position,true))
            playerKnockback(root.position,this.isBoss?9.0:6.8,this.isBoss?17:12.5);
        }else this.braking=.25;
        this.state=BS.CHASE;
        this.chargeT=0;
      }
      if(decision.chargeExpired&&!struck)this.braking=.26;
      if(hunt.owned.dodge&&!struck){
        const dx=root.position.x-startX,dz=root.position.z-startZ;
        const t=THREE.MathUtils.clamp(((pp.x-startX)*dx+(pp.z-startZ)*dz)/(dx*dx+dz*dz||1),0,1);
        if(Math.hypot(startX+t*dx-pp.x,startZ+t*dz-pp.z,dy)<=3)this.nearMiss=true;
        if(this.nearMiss&&this.state!==BS.CHARGE&&boarStrikeClear(root.position,pp)){
          mastery.evade(hunt,runSeconds);addFeed(gameMessage('huntEvade'));
        }
      }
    }
    if(decision.attack&&boarStrikeClear(root.position,pp)){
      if(!playerTakeDmg(this.damage,root.position,true))
        playerKnockback(root.position,this.isBoss?7.0:5.0,this.isBoss?15:10.5);
      struck=true;
    }
    if(this.state!==BS.CHARGE||decision.captureChargeDirection)this.nearMiss=false;
    if(struck||decision.action==='miss'){
      this.lungeTime=.16;
      if(this.head)this.head.position.z=this.headBaseZ+.18;
    }
    if(dt>0){
      this.travelX=(root.position.x-startX)/dt;this.travelZ=(root.position.z-startZ)/dt;
      moveSpeed=Math.hypot(this.travelX,this.travelZ);
    }
    if(this.state===BS.IDLE&&decision.action==='none')decision.action='forage';
    if(this.foraging&&dist<24){
      this.breathTimer-=dt;
      if(this.breathTimer<=0){
        this.breathTimer=4.3+this.queueHoldDist;
        sobolSound(decision.action==='forage'?'root':'boarSniff',root.position,.65);
      }
    }

    // Leg animation
    this.animTime+=dt*Math.max(moveSpeed,0)*1.8;
    if(this.legs.length>=4){
      this.legs[0].rotation.x=Math.sin(this.animTime)*0.55;
      this.legs[1].rotation.x=Math.sin(this.animTime+Math.PI)*0.55;
      this.legs[2].rotation.x=Math.sin(this.animTime+Math.PI)*0.55;
      this.legs[3].rotation.x=Math.sin(this.animTime)*0.55;
    }
    separateBoars(this,pp);
    this.syncGroundSupport();
    if(dt>0&&dist<24){
      const p=root.position;
      if(moveSpeed>.38){
        const brush=environment.inShrub(p.x,p.z);
        if(brush&&!this.inBrush&&runSeconds>=this.nextBrush){
          sobolSound('boarBrush',p,.98*(1-dist/27));this.nextBrush=runSeconds+1.1;
        }
        this.inBrush=brush;
      }
      if(!this.foraging&&this.state===BS.CHASE&&runSeconds>=this.nextSnort){
        sobolSound(this.variantKey==='rabid'?'wheeze':'snort',p,.68*(1-dist/27));
        this.nextSnort=runSeconds+3.6+this.queueHoldDist;
      }
    }
    const feet=this.visual?.feet;
    const frontL=feet?.[0].lift,frontR=feet?.[1].lift;
    this.visual?.update(dt,moveSpeed,decision.action,struck||decision.action==='miss',this.isFlashing,false,dist,SETTINGS.quality,PERF.adaptiveLevel,menu.prefs.reduced);
    if(feet&&(frontL>0&&!feet[0].lift||frontR>0&&!feet[1].lift))this.hoofBeat(dist,moveSpeed,decision.action);
    if(this.isBoss&&bossHunting!==false){
      const bfx=document.getElementById('boss-vfx');
      bfx.style.opacity=(0.12+Math.sin(performance.now()*0.004)*0.06).toString();
    }
  }

  takeDmg(amt,pt,meta={},shot=null){
    if(this.dead||this.dying||this.removed)return;
    this.lastHitMeta=meta||{};
    if(!meta?.guard)this.hunterDamage=(this.hunterDamage||0)+Math.min(this.hp,amt);
    this.hp=Math.max(0,this.hp-amt);
    const cause=this.lastHitMeta.weaponType;
    const bullet=shot&&FX.bulletBlood.supports(cause);
    this.startFlash();
    this.braking=0;this.lureUntil=0;
    if(pt&&this.visual){
      const local=this.mesh.worldToLocal(pt.clone());
      this.visual.flinch(local,cause==='sword'?(meta.heavy?1.3:.96):bullet?Math.min(1,.48+amt/280):1.23);
    }
    if(this.hp>0&&amt>25&&this.hurtCooldown===0){
      sobolSound('boarHurt',this.mesh.position,.79);this.hurtCooldown=.33;
    }
    // Do not call a distant herd to the hunter when only the guards are firing.
    const remoteGuard=meta?.guard&&horizontalDistanceSq(this.mesh.position,playerObj.position)>40**2;
    // The trail also keeps a grazing boar awake beyond the player's active radius.
    if(!remoteGuard){
      this.foraging=false;
      // A sword cut cannot cancel a charge or keep restarting the tusk wind-up.
      if(!this.trappedBy&&!(cause==='sword'&&(this.state===BS.CHARGE||this.state===BS.ATTACK))){
        this.state=BS.CHASE;this.chargeT=0;
      }
    }
    this.chargeCooldown=Math.min(this.chargeCooldown,0.55);
    if(!meta?.guard&&cause!=='sword')boars.forEach(b=>{
      if(meta?.suppressed&&horizontalDistanceSq(b.mesh.position,playerObj.position)>64)return;
      if(meta?.silent&&b.foraging&&horizontalDistanceSq(b.mesh.position,this.mesh.position)>meta.silent**2)return;
      if(b!==this&&!b.dead&&!b.dying&&!b.removed&&!b.trappedBy&&horizontalDistanceSq(b.mesh.position,this.mesh.position)<this.hearRadius*this.hearRadius){
        b.state=BS.CHASE;
        b.chargeCooldown=Math.min(b.chargeCooldown,1.0);
      }
    });
    if(bullet){
      const light=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2||menu.prefs.reduced;
      FX.bulletBlood.emit(this,shot.hit,shot.ray,cause,shot.id??P.shotCount,light);
    }else if(pt&&cause!=='sword'&&cause!=='crossbow'&&cause!=='explosive')FX.impact(pt,true,cause==='bazooka'||cause==='mine');
    if(this.isBoss){
      const pct=this.hp/this.maxHp*100;
      document.getElementById('boss-hp-fill').style.width=pct+'%';
    }
    if(this.hp<=0){this.dead=true;this.dying=true;this.die(pt);}
  }

  die(hitPoint){
    if(this.trappedBy){this.travelX=this.travelZ=0;mods.release(this.trappedBy);}
    _boarMeshes=_boarMeshes.filter(m=>m.userData.boar!==this);
    if(this.radarDot)this.radarDot.visible=false;
    this.updateFlash(1);
    const assisted=this.lastHitMeta.guard&&!ForestHunter.ai.shopGuards.guardCredit(this.hunterDamage||0,this.maxHp);
    let awarded=0;
    if(assisted){
      const cash=Math.round(killCash(this)*.2);
      P.cash+=cash;addFeed(gameMessage('guardKill',{cash}));
    }else{
      huntField.onKill(this);
      awarded=registerKill(this);
    }
    sobolSound('die',this.mesh.position,.95);
    if(this.lastHitMeta.headshot){
      const gun=P.weapons.find(w=>w.type===this.lastHitMeta.weaponType);
      mastery.refill(hunt,gun,freeAmmo(gun),runSeconds);
    }

    if(!assisted)grantXP(killXpReward(this));
    updateHUD();

    const landing=this.mesh.position.clone();
    const cause=this.lastHitMeta.weaponType;
    if(cause==='bazooka'||cause==='mine'||cause==='barrel'){
      this.deathFragments=ForestHunter.assets.withVisualRandom(()=>createDeathFragments(this,hitPoint));
      if(this.deathFragments){
        this.mesh.visible=false;
        if(cause==='bazooka'&&this.lastHitMeta.rocketDirection)
          FX.blast.ignitePieces(this.deathFragments.pieces);
      }
    }
    if(!this.deathFragments){
      const side=this.arrowSide||this.visual?.markedSide()||(Math.sin(this.mesh.position.x*17+this.mesh.position.z*31)>=0?1:-1);
      // Freeze the last actual velocity. Only retain a short part of it on impact.
      const speed=Math.hypot(this.travelX,this.travelZ);
      const slide=menu.prefs.reduced?0:Math.min(.105,1.08/Math.max(1,speed));
      const dx=this.travelX*slide,dz=this.travelZ*slide;
      const stop=slide&&speed?solidSweepFraction(landing.x,landing.z,dx,dz,boarSolidExtra(this)):0;
      const place=reserveBoarLanding(this,landing,side,dx*stop,dz*stop);
      const {driftX,driftZ}=place;
      this.deathPose={x:this.mesh.rotation.x,z:this.mesh.rotation.z,...place,settled:false,
        startX:landing.x,startZ:landing.z,bend:0};
      landing.x+=driftX;landing.z+=driftZ;
      // The hips roll off the standing pivot onto the lower flank.
      landing.x-=Math.cos(place.yaw+place.turn)*place.side*.49*this.mesh.scale.x;
      landing.z+=Math.sin(place.yaw+place.turn)*place.side*.49*this.mesh.scale.x;
    }
    const bd=this.stain=createDeathBlood(landing,this.isBoss);
    bd.material.opacity=0;
    scene.add(bd);

    if(this.isBoss){
      bossActive=false; bossBoar=null;
      if(bossesDue>0)scheduleBossSpawn();
      document.getElementById('boss-wrap').style.display='none';
      document.getElementById('boss-vfx').style.opacity='0';
      showMsg(gameMessage(assisted?'guardBoss':'bossDefeated',{points:awarded}),4500);
    }

    setTimeout(()=>{
      if(!this.removed){
        this.removed=true;
        releaseBodySupport(this);
        forgetArrows(this.mesh);
        scene.remove(this.mesh);
        disposeObject3D(this.mesh,true);
        if(this.deathFragments){
          FX.blast.forgetPieces(this.deathFragments.pieces);
          scene.remove(this.deathFragments.group);
          disposeObject3D(this.deathFragments.group,true);
        }
        boars=boars.filter(b=>b!==this);
        sceneDirty=true;
        updateHUD();
      }
      setTimeout(()=>{scene.remove(bd);disposeObject3D(bd,true);sceneDirty=true;},15_000);
    },BOAR_CORPSE_LIFETIME_MS);
  }
}


// Reserve the projected space of the resting flank before the fall starts.
// Earlier falls own their space even when two animals die in the same frame.
function reserveBoarLanding(b,origin,side,dx,dz){
  const scale=b.mesh.scale.x,yaw=b.mesh.rotation.y,c=Math.cos(yaw),s=Math.sin(yaw);
  const across={x:c,z:-s},along={x:s,z:c};
  const nearby=boars.filter(o=>o!==b&&!o.removed&&o.mesh.visible&&o.deathPose?.space&&
    horizontalDistanceSq(o.mesh.position,origin)<(6+3*scale)**2);
  const axes=[across,along];
  const project=(a,n)=>a.x*n.x+a.z*n.z;
  const radius=(a,n)=>Math.abs(project(a.axes[0],n))*a.width+Math.abs(project(a.axes[1],n))*a.length;
  const overlap=(a,o)=>Math.max(0,Math.min(...a.axes.concat(o.axes).map(n=>
    radius(a,n)+radius(o,n)-Math.abs((a.x-o.x)*n.x+(a.z-o.z)*n.z))));
  const wallAxes=[{x:1,z:0},{x:0,z:1}];
  const walls=shopWalls.filter(w=>w.walk&&w.box.distanceToPoint(origin)<scale*4).map(({box:{min,max}})=>({
    x:(min.x+max.x)/2,z:(min.z+max.z)/2,width:(max.x-min.x)/2,length:(max.z-min.z)/2,axes:wallAxes}));
  for(const shop of shops){
    if(shop.door.broken||!onShopDeck(shop,origin.x,origin.z,scale*4))continue;
    for(const hand of [1,-1]){
      const angle=shop.door.angle*hand,u=Math.cos(angle),v=Math.sin(angle);
      walls.push({x:shop.x+hand*(.775*u-1.55),z:shop.z+arsenalPlan.front-hand*.775*v,
        width:.775,length:.11,axes:[{x:u,z:-v},{x:v,z:u}]});
    }
  }
  const trunks=_treeColliders.filter(t=>horizontalDistanceSq(t,origin)<(scale*4+1)**2);
  let best=null,penalty=Infinity;
  function tryPose(sign,vx,vz,turn=0){
    const c=Math.cos(yaw+turn),s=Math.sin(yaw+turn);
    const space={axes:turn?[{x:c,z:-s},{x:s,z:c}]:axes,width:.84*scale,length:1.55*scale,
      x:origin.x+vx+(.16*s-.78*sign*c)*scale,z:origin.z+vz+(.16*c+.78*sign*s)*scale};
    let cost=0;
    for(const w of walls)cost+=4*overlap(space,w);
    for(const tree of trunks){
      const tx=tree.x-space.x,tz=tree.z-space.z;
      const gap=Math.hypot(Math.max(0,Math.abs(tx*c-tz*s)-space.width),Math.max(0,Math.abs(tx*s+tz*c)-space.length));
      cost+=Math.max(0,.57-gap);
    }
    // Prefer open floor. In a crowd put the ribs above a broad flank
    // instead of minimising overlap and balancing on the tip of a hoof.
    let height=0,offset=Infinity;
    for(const o of nearby){
      const base=o.deathPose.space;
      const depth=overlap(space,base);
      if(depth<=0)continue;
      const h=base.height,dx=space.x-base.x,dz=space.z-base.z;
      const across=Math.abs(dx*base.axes[0].x+dz*base.axes[0].z)/o.mesh.scale.x;
      const along=Math.abs(dx*base.axes[1].x+dz*base.axes[1].z)/o.mesh.scale.x;
      const d=Math.abs(along-.37)+Math.abs(across-.13);
      // Seek a saddle just off the crest. Let a loaded flank roll towards
      // lower ground instead of repeating a vertical stack of identical poses.
      const support=h*Math.min(1,depth/(.87*scale));
      if(support>height){height=support;offset=d;}
      else if(support===height)offset=Math.min(offset,d);
    }
    space.height=height+.82*scale;
    cost=cost*12+(height?1+height+offset+.11*Math.hypot(vx-dx,vz-dz):0);
    if(cost<penalty){penalty=cost;best={space,side:sign,driftX:vx,driftZ:vz,turn,yaw};}
    return cost===0;
  }
  if(tryPose(side,dx,dz)||tryPose(-side,dx,dz))return best;
  // Lose momentum or slide clear. Never move a previously settled animal.
  for(let i=0;i<=10;i++)for(let j=0;j<(i?12:1);j++){
    const a=yaw+j*Math.PI/6,vx=Math.cos(a)*i*.19*scale,vz=Math.sin(a)*i*.19*scale;
    if(solidSweepFraction(origin.x,origin.z,vx,vz,boarSolidExtra(b))<1)continue;
    if(tryPose(side,vx,vz)||tryPose(-side,vx,vz))return best;
  }
  // A blocked shoulder can turn the animal as it rolls down the pile.
  const turns=best.space.height>1.65*scale?[-.55,.55,-1.47,1.47]:[-.55,.55];
  for(const turn of turns)for(let i=1;i<=5;i++)for(let j=0;j<12;j++){
    const a=yaw+j*Math.PI/6,vx=Math.cos(a)*i*.38*scale,vz=Math.sin(a)*i*.38*scale;
    if(solidSweepFraction(origin.x,origin.z,vx,vz,boarSolidExtra(b))<1)continue;
    if(tryPose(side,vx,vz,turn)||tryPose(-side,vx,vz,turn))return best;
  }
  best.supports=nearby.filter(o=>overlap(best.space,o.deathPose.space)>0);
  return best;
}
function releaseBodySupport(body){
  if(!body.deathPose)return;
  // Re-seat dependants when the lower body expires. Dependencies
  // point only to earlier deaths, so this pass cannot form cycles.
  const lifted=new Set([body]);
  for(let pass=0;pass<boars.length;pass++){
    const count=lifted.size;
    for(const o of boars){
      const pose=o.deathPose;
      if(!pose?.supports||lifted.has(o)||!pose.supports.some(base=>lifted.has(base)))continue;
      lifted.add(o);
      pose.supports=pose.supports.filter(base=>!base.removed);
      pose.settled=false;pose.surface=pose.roof=pose.balance=null;
      pose.reseat=true;
    }
    if(count===lifted.size)break;
  }
  body.deathPose.roof=body.deathPose.surface=body.deathPose.supports=null;
}
// Sample the posed triangles on a common grid. A vertex at the tip of
// an ear must not support empty space in neighbouring columns.
function bodyContacts(mesh,world,contact){
  const indices=mesh.geometry.index.array,res=64,step=contact.fine?1:4;
  let gap=Infinity;
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
    const x=world[a]*res,z=world[a+2]*res,y=world[a+1];
    const u=world[b]*res,v=world[b+2]*res,r=world[c]*res,s=world[c+2]*res;
    const det=(u-x)*(s-z)-(v-z)*(r-x);
    if(Math.abs(det)<1e-8)continue;
    const endX=Math.max(x,u,r),endZ=Math.max(z,v,s);
    const startX=Math.ceil(Math.min(x,u,r)/step)*step,startZ=Math.ceil(Math.min(z,v,s)/step)*step;
    for(let gx=startX;gx<=endX;gx+=step)for(let gz=startZ;gz<=endZ;gz+=step){
      const p=((gx-x)*(s-z)-(gz-z)*(r-x))/det,q=((gz-z)*(u-x)-(gx-x)*(v-z))/det;
      if(p<0||q<0||p+q>1)continue;
      const key=gx*65536+gz,h=y+p*(world[b+1]-y)+q*(world[c+1]-y);
      if(contact.roof){
        if(h>(contact.roof.get(key)??-Infinity))contact.roof.set(key,h);
      }else{
        const base=contact.surface.get(key);
        if(base===undefined)continue;
        gap=Math.min(gap,h-base);
        contact.measure?.(gx/res,gz/res,h-base);
      }
    }
  }
  return gap;
}

// Fit the centre of mass, spine and neck to the support under the actual
// skin. A coarse pressure map is enough for the angles. The final height
// is always solved again on the full mesh.
function pileContact(boar,surface){
  const m=boar.mesh,scale=m.scale.x,side=boar.deathPose.side;
  const c=Math.cos(m.rotation.y),s=Math.sin(m.rotation.y);
  const cells=new Map();
  function measure(x,z,gap){
    const dx=(x-m.position.x)/scale,dz=(z-m.position.z)/scale;
    const f=dx*s+dz*c,w=dx*c-dz*s+.84*side;
    const key=Math.round(f*10)*128+Math.round(w*10);
    const d=gap/scale;
    if(d<(cells.get(key)?.d??Infinity))cells.set(key,{f,w,d,arch:Math.abs(f),neck:Math.max(0,f-.79)});
  }
  return {surface,measure,cells};
}

function balanceBody(pose,cells,relax){
  const samples=Array.from(cells.values());
  const old=pose.balance??[0,0,0,0],angles=old.slice();
  // Minimise gravitational potential with limited joint travel. The
  // shoulders and hips can sag independently of the heavier rib cage.
  function energy(){
    const [pitch,bank,arch,neck]=angles;
    let rise=-Infinity;
    for(const p of samples){
      const h=(pitch-old[0])*p.f-(bank-old[1])*p.w+(arch-old[2])*p.arch+(neck-old[3])*p.neck-p.d;
      if(h>rise)rise=h;
    }
    return rise-.08*pitch-.45*arch-.095*neck+.10*pitch*pitch+.2*bank*bank+.36*arch*arch+.058*neck*neck;
  }
  const limits=[[-.46,.46],[-.34,.34],[-.13,.33],[-.4,.86]];
  for(const step of [.24,.12,.06,.03,.015]){
    for(const j of [3,0,1,2,3]){
      const prev=angles[j];
      let best=energy(),value=prev;
      for(const sign of [-1,1]){
        angles[j]=THREE.MathUtils.clamp(prev+sign*step,limits[j][0]*relax,limits[j][1]*relax);
        const e=energy();
        if(e<best){best=e;value=angles[j];}
      }
      angles[j]=value;
    }
  }
  pose.balance=angles;
}

function restingBodySurface(supports){
  const heights=new Map();
  for(const other of supports){
    if(other.removed)continue;
    const pose=other.deathPose;
    const roof=pose.roof||new Map();
    if(!pose.roof){
      corpseSurfaceGap(other,{roof,fine:pose.settled});
      pose.roof=roof;
    }
    for(const [key,y] of roof)heights.set(key,Math.max(heights.get(key)??-Infinity,y));
  }
  return heights;
}

/** Visual-only death support: use posed vertices, not the actor's standing pivot. */
function deathSurfaceGap(mesh,positions=mesh.geometry.attributes.position,contact=null){
  mesh.updateWorldMatrix(true,false);
  const a=positions,p=new THREE.Vector3();
  const world=(contact?.roof||contact?.surface)?new Float32Array(a.count*3):null;
  let gap=Infinity;
  if(contact)contact.head=contact.trunk=Infinity;
  for(let i=0;i<a.count;i++){
    p.fromBufferAttribute(a,i);
    const morph=mesh.geometry.morphAttributes.position?.[0],influence=mesh.morphTargetInfluences?.[0]||0;
    if(morph&&influence)p.set(p.x+morph.getX(i)*influence,p.y+morph.getY(i)*influence,p.z+morph.getZ(i)*influence);
    if(mesh.isSkinnedMesh)mesh.boneTransform(i,p);
    p.applyMatrix4(mesh.matrixWorld);
    if(world)p.toArray(world,i*3);
    if(contact?.roof)continue;
    const d=p.y-walkSurfaceHeight(p.x,p.z);
    contact?.measure?.(p.x,p.z,d);
    gap=Math.min(gap,d);
    if(contact){
      if(a.getZ(i)>1.08)contact.head=Math.min(contact.head,d);
      else if(a.getZ(i)<.72)contact.trunk=Math.min(contact.trunk,d);
    }
  }
  if(world)gap=Math.min(gap,bodyContacts(mesh,world,contact));
  return gap;
}
function corpseSurfaceGap(boar,contact=null){
  boar.mesh.updateMatrixWorld(true);
  if(boar.visual?.mesh)return deathSurfaceGap(boar.visual.mesh,undefined,contact);
  let gap=Infinity;
  boar.mesh.traverse(m=>{if(m.isMesh&&m.visible&&m.material.colorWrite!==false)gap=Math.min(gap,deathSurfaceGap(m));});
  return gap;
}
function updateCorpsePose(boar,dt,dist){
  const m=boar.mesh;
  const pose=boar.deathPose??(boar.deathPose={x:m.rotation.x,z:m.rotation.z,side:1,settled:false});
  if(pose.settled)return;
  pose.roof=null;
  boar.visual?.update(dt,0,'death',false,false,true,dist,SETTINGS.quality,PERF.adaptiveLevel,menu.prefs.reduced,pose.side);
  const t=Math.min(1,boar.dyingTime/.72),e=t*t*(3-2*t);
  if(pose.startX!==undefined){
    const slide=1-(1-Math.min(1,t*1.52))**3;
    m.rotation.y=pose.yaw+pose.turn*e;
    m.position.x=pose.startX+pose.driftX*slide;
    m.position.z=pose.startZ+pose.driftZ*slide;
  }
  const motion=menu.prefs.reduced?0:1;
  const pitch=boar.isBoss?.062:.117;
  m.rotation.x=pose.x+motion*pitch*Math.sin(t*Math.PI)*(1-t);
  const settle=t>.66?Math.sin((t-.66)/.34*Math.PI)*.045:0;
  m.rotation.z=pose.z+pose.side*(Math.PI/2*e+settle*motion);
  // Once the flank rolls down, gravity acts along the neck's lateral
  // axis. Seat the cheek independently, keeping the ribs on the same soil.
  const neck=boar.visual?.bones[1];
  let contact={};
  if(pose.supports?.length&&neck){
    const surface=pose.surface??restingBodySurface(pose.supports);
    if(pose.supports.every(o=>o.deathPose.settled))pose.surface=surface;
    contact=t>.5?pileContact(boar,surface):{surface};
    contact.fine=t===1&&!!pose.surface;
    if(!pose.joints)ForestHunter.assets.withVisualRandom(()=>{pose.joints=boar.visual.enableRestJoints();});
  }else if(pose.joints){
    pose.joints.front.rotation.y=pose.joints.rear.rotation.y=0;
    pose.balance=null;
  }
  if(neck&&t>.38){
    pose.bend??=0;
    neck.rotation.y=-pose.side*pose.bend;
  }
  const drape=contact.surface&&t>.5;
  const roll=m.rotation.z,tilt=m.rotation.x;
  function applyBalance(){
    const [pitch,bank,arch,bend]=pose.balance;
    m.rotation.x=tilt+pitch;m.rotation.z=roll+bank;
    pose.joints.front.rotation.y=-pose.side*arch;
    pose.joints.rear.rotation.y=pose.side*arch;
    neck.rotation.y=-pose.side*bend;
    contact.cells.clear();
  }
  if(drape){
    // The upper pair of legs hangs over the edge rather than sticking out.
    const drop=pose.side*THREE.MathUtils.smoothstep(t,.5,1);
    for(const i of pose.side>0?[2,6]:[4,8]){
      boar.visual.bones[i].rotation.z-=.46*drop;
      boar.visual.bones[i+1].rotation.z-=.18*drop;
    }
    if(pose.balance)applyBalance();
  }
  let gap=corpseSurfaceGap(boar,contact);
  if(drape){
    const relax=THREE.MathUtils.smoothstep(t,.5,1);
    for(let i=0;i<(contact.fine?3:1);i++){
      balanceBody(pose,contact.cells,relax);
      applyBalance();
      gap=corpseSurfaceGap(boar,contact);
    }
  }else if(neck&&t>.38&&Number.isFinite(contact.head+contact.trunk)){
    const relax=THREE.MathUtils.smoothstep(t,.38,.96);
    for(let i=0;i<(t===1?4:1);i++){
      const delta=(contact.head-contact.trunk-.003)/(.69*m.scale.x);
      if(Math.abs(delta)<.0025)break;
      pose.bend=THREE.MathUtils.clamp(pose.bend+delta*relax,0,.68*relax);
      neck.rotation.y=-pose.side*pose.bend;
      gap=corpseSurfaceGap(boar,contact);
    }
  }
  if(Number.isFinite(gap))m.position.y+=.018-gap;
  pose.settled=t===1&&(!contact.surface||!!pose.surface);
  if(pose.settled){
    if(!pose.landedSound){
      pose.landedSound=true;
      sobolSound(boarLanding(m.position),m.position,boar.isBoss?1.13:.88);
    }
    pose.surface=null;
    if(pose.reseat){
      const p=m.position;
      pose.space.height=Math.max(.82*m.scale.x,p.y-walkSurfaceHeight(p.x,p.z)+.4*m.scale.x);
      pose.reseat=false;
    }
  }
}
/** Partition the displayed pose into rigid pieces without switching its LOD. */
function createDeathFragments(boar,hitPoint){
  const visual=boar.visual;
  if(!visual?.mesh)return null;
  const source=visual.mesh,g=source.geometry;
  const {position,color,furMask}=g.attributes;
  const index=g.index;
  boar.mesh.updateMatrixWorld(true);
  const points=[];
  for(let i=0;i<position.count;i++){
    const local=new THREE.Vector3().fromBufferAttribute(position,i),world=local.clone();
    source.boneTransform(i,world);world.applyMatrix4(source.matrixWorld);
    // Warp the clipping coordinates only. The posed surface stays in place.
    const {x,y,z}=local;
    local.x+=.021*Math.sin(y*12+z*8);
    local.y+=.028*Math.sin(x*11+z*14);
    local.z+=.047*Math.sin(x*15+y*9)+.024*Math.sin(y*19-z*4);
    points.push({local,world,rest:new THREE.Vector3(x,y,z),normal:new THREE.Vector3(),fur:furMask.getX(i),
      col:new THREE.Vector3().fromBufferAttribute(color,i)});
  }
  // Accumulate smooth normals on the posed surface before splitting its triangles.
  const edge=new THREE.Vector3(),face=new THREE.Vector3();
  for(let i=0;i<index.count;i+=3){
    const a=points[index.getX(i)],b=points[index.getX(i+1)],c=points[index.getX(i+2)];
    face.subVectors(b.world,a.world).cross(edge.subVectors(c.world,a.world));
    a.normal.add(face);b.normal.add(face);c.normal.add(face);
  }
  for(const point of points)point.normal.normalize();
  // The paired, tilted planes share boundaries; the asymmetry varies the silhouettes.
  const front=.69+.09*Math.random(),rear=-.72-.07*Math.random(),split=-.12+.14*Math.random();
  const slope=.19+Math.random()*.15;
  const middle=[[2,1,rear,-.21],[2,-1,front,slope]],upper=[1,1,.43,.12],lower=[1,-1,.43,.12];
  const regions=[[[2,1,front,slope]],[[2,-1,rear,-.21]],
    [...middle,upper,[2,1,split,.27]],[...middle,upper,[2,-1,split,.27]],
    ...[-1,1].flatMap(x=>[-1,1].map(z=>[...middle,lower,[0,x,0],[2,z,split,.27]]))];
  const buckets=regions.map(planes=>({planes,pos:[],rest:[],col:[],normals:[],fur:[],
    cuts:planes.map(()=>[]),bounds:new THREE.Box3(),support:new Set()}));
  const signed=(v,[axis,sign,limit,lean=0])=>
    sign*(v.local.getComponent(axis)-limit-lean*v.local.getComponent((axis+1)%3));
  const mix=(v,w,t)=>({
    local:v.local.clone().lerp(w.local,t),rest:v.rest.clone().lerp(w.rest,t),world:v.world.clone().lerp(w.world,t),
    col:v.col.clone().lerp(w.col,t),normal:v.normal.clone().lerp(w.normal,t).normalize(),
    fur:THREE.MathUtils.lerp(v.fur,w.fur,t)
  });
  function clip(poly,plane){
    const out=[];
    for(let i=0;i<poly.length;i++){
      const v=poly[i],w=poly[(i+1)%poly.length],dv=signed(v,plane),dw=signed(w,plane);
      if(dv>=0)out.push(v);
      if((dv>=0)!==(dw>=0))out.push(mix(v,w,dv/(dv-dw)));
    }
    return out;
  }
  const push=(bucket,v)=>{
    bucket.pos.push(v.world.x,v.world.y,v.world.z);
    bucket.rest.push(v.rest.x,v.rest.y,v.rest.z);
    bucket.col.push(v.col.x,v.col.y,v.col.z);
    bucket.normals.push(v.normal.x,v.normal.y,v.normal.z);
    bucket.fur.push(v.fur);
    bucket.bounds.expandByPoint(v.world);
    bucket.support.add(v.world);
  };
  for(let i=0;i<index.count;i+=3){
    const tri=[points[index.getX(i)],points[index.getX(i+1)],points[index.getX(i+2)]];
    for(const bucket of buckets){
      let poly=tri;
      for(const plane of bucket.planes){poly=clip(poly,plane);if(poly.length<3)break;}
      if(poly.length<3)continue;
      for(let j=1;j<poly.length-1;j++){push(bucket,poly[0]);push(bucket,poly[j]);push(bucket,poly[j+1]);}
      bucket.planes.forEach((plane,j)=>{for(const v of poly)if(Math.abs(signed(v,plane))<1e-7)bucket.cuts[j].push(v);});
    }
  }
  // Close each section with its original rim and a recessed, uneven inner ring.
  for(const bucket of buckets)bucket.planes.forEach(([axis],j)=>{
    const axes=[0,1,2].filter(k=>k!==axis),u=v=>v.local.getComponent(axes[0]),vtx=v=>v.local.getComponent(axes[1]);
    const verts=bucket.cuts[j].slice().sort((a,b)=>u(a)-u(b)||vtx(a)-vtx(b));
    const cross=(a,b,c)=>(u(b)-u(a))*(vtx(c)-vtx(a))-(vtx(b)-vtx(a))*(u(c)-u(a));
    const hull=list=>{const h=[];for(const p of list){while(h.length>=2&&cross(h[h.length-2],h[h.length-1],p)<=1e-10)h.pop();h.push(p);}return h;};
    if(verts.length<3)return;
    const ring=hull(verts).slice(0,-1).concat(hull(verts.reverse()).slice(0,-1));
    if(ring.length<3)return;
    const center=ring.reduce((sum,v)=>sum.add(v.world),new THREE.Vector3()).divideScalar(ring.length);
    const interior=bucket.bounds.getCenter(new THREE.Vector3());
    const recessed=center.clone().lerp(interior,.14);
    const nested=ring.map((v,k)=>{
      const ridge=.5+.5*Math.sin(k*2.4+j);
      return {point:v.world.clone().lerp(center,.27+.1*ridge).lerp(interior,.045+.09*ridge),
        shade:.77+.19*ridge};
    });
    const cap=(p,shade)=>{
      bucket.pos.push(p.x,p.y,p.z);bucket.rest.push(0,0,0);
      bucket.col.push(.125*shade,.048*shade,.034*shade);
      bucket.fur.push(0);
      bucket.support.add(p);
    };
    for(let k=0;k<ring.length;k++){
      const next=(k+1)%ring.length;
      const v=nested[k],w=nested[next];
      cap(ring[k].world,.62);cap(ring[next].world,.62);cap(w.point,w.shade);
      cap(ring[k].world,.62);cap(w.point,w.shade);cap(v.point,v.shade);
      cap(v.point,v.shade);cap(w.point,w.shade);cap(recessed,.91);
    }
  });
  const group=new THREE.Group();group.name='boar-death-fragments';
  const detailedCoat=visual.pose.lod==='near'&&SETTINGS.quality!=='low'&&PERF.adaptiveLevel<2;
  const mat=ForestHunter.assets.createBoarCoatMaterial(THREE,{value:detailedCoat?1:0});
  mat.side=THREE.DoubleSide;mat.defines.BOAR_PIECE=1;
  const pieces=[],origin=boar.mesh.position,blast=hitPoint||origin;
  const {weaponType,rocketDirection}=boar.lastHitMeta;
  const fromMine=weaponType==='mine';
  const flight=rocketDirection?.clone();
  if(flight){flight.y=0;flight.normalize();}
  const across=flight&&new THREE.Vector3(-flight.z,0,flight.x);
  for(const [i,b] of buckets.entries()){
    if(b.pos.length<9)continue;
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(b.pos,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(b.col,3));
    geo.setAttribute('furMask',new THREE.Float32BufferAttribute(b.fur,1));
    geo.setAttribute('boarRest',new THREE.Float32BufferAttribute(b.rest,3));
    geo.computeBoundingBox();
    const center=geo.boundingBox.getCenter(new THREE.Vector3());
    const support=[];
    // Match BufferGeometry.translate: its input and result are both Float32.
    for(const v of b.support)support.push(Math.fround(v.x)-center.x,Math.fround(v.y)-center.y,Math.fround(v.z)-center.z);
    const supportPositions=new THREE.Float32BufferAttribute(support,3);
    geo.translate(-center.x,-center.y,-center.z);geo.computeVertexNormals();geo.computeBoundingSphere();
    geo.attributes.normal.array.set(b.normals);
    const m=new THREE.Mesh(geo,mat);m.position.copy(center);m.castShadow=true;m.receiveShadow=true;group.add(m);
    const dir=new THREE.Vector3(center.x-blast.x,0,center.z-blast.z);
    const a=i*2.399963+origin.x*.17;
    if(dir.lengthSq()<.04)dir.set(Math.cos(a),0,Math.sin(a));else dir.normalize();
    const size=THREE.MathUtils.clamp(geo.boundingSphere.radius/(.72*boar.mesh.scale.x),.22,1);
    const lightness=1-size;
    const drift=new THREE.Vector3(Math.cos(a),0,Math.sin(a));
    const velocity=dir.clone().addScaledVector(drift,.16).normalize();
    if(fromMine){
      const near=Math.max(0,1-Math.hypot(center.x-blast.x,center.z-blast.z)/boar.mesh.scale.x);
      velocity.multiplyScalar(1.7+lightness*2.3).setY(4.5+near*1.4+lightness);
    }else if(flight){
      velocity.multiplyScalar(1+lightness*1.3).addScaledVector(flight,3.8+lightness*1.8);
      // Spread along the side of the impact as well, so neighboring sections separate.
      const offset=((center.x-origin.x)*across.x+(center.z-origin.z)*across.z)/boar.mesh.scale.x;
      velocity.addScaledVector(across,THREE.MathUtils.clamp(offset,-1.2,1.2)*2.35);
      velocity.y=2.21+lightness*3.7+rocketDirection.y*.7;
    }else{
      velocity.multiplyScalar(2.7+lightness*2.9).setY(2.6+lightness*3.1);
    }
    if(boar.isBoss)velocity.multiplyScalar(1.13);
    const tumble=2.2+lightness*6.4;
    const spin=new THREE.Vector3(velocity.z*.32+drift.x*.5,drift.z*.6,-velocity.x*.32+drift.z*.5)
      .normalize().multiplyScalar(tumble);
    pieces.push({mesh:m,supportPositions,velocity,spin,size,bounces:0,settling:null,settled:false});
  }
  if(!pieces.length){mat.dispose();return null;}
  scene.add(group);return {group,pieces};
}

function fragmentRestRotation(piece,x,z){
  const {mesh,supportPositions}=piece;
  const radius=mesh.geometry.boundingSphere.radius;
  const step=Math.max(.12,radius*.35);
  const height=walkSurfaceHeight;
  const groundUp=new THREE.Vector3(
    height(x-step,z)-height(x+step,z),2*step,height(x,z-step)-height(x,z+step)
  ).normalize();
  const incomingUp=groundUp.clone().applyQuaternion(mesh.quaternion.clone().invert());
  const points=supportPositions.array;
  const best=incomingUp.clone();
  let bestScore=Infinity;

  // A corner can sit low but still leave the mass suspended. Favor broad
  // contact over just the lowest point. Weight projected triangle areas,
  // so the many tiny bristles do not overshadow the larger surfaces.
  const vertices=mesh.geometry.attributes.position.array;
  const patches=[];
  for(let i=0;i<vertices.length;i+=9){
    const ax=vertices[i],ay=vertices[i+1],az=vertices[i+2];
    const ux=vertices[i+3]-ax,uy=vertices[i+4]-ay,uz=vertices[i+5]-az;
    const vx=vertices[i+6]-ax,vy=vertices[i+7]-ay,vz=vertices[i+8]-az;
    const x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx;
    if(x*x+y*y+z*z<1e-9)continue;
    patches.push(x,y,z,ax+(ux+vx)/3,ay+(uy+vy)/3,az+(uz+vz)/3);
  }
  function consider(up){
    let bottom=Infinity,top=-Infinity;
    for(let i=0;i<points.length;i+=3){
      const projection=points[i]*up.x+points[i+1]*up.y+points[i+2]*up.z;
      bottom=Math.min(bottom,projection);top=Math.max(top,projection);
    }
    let baseArea=0,total=0;
    for(let i=0;i<patches.length;i+=6){
      const area=Math.abs(patches[i]*up.x+patches[i+1]*up.y+patches[i+2]*up.z);
      const h=patches[i+3]*up.x+patches[i+4]*up.y+patches[i+5]*up.z-bottom;
      total+=area;
      baseArea+=area*Math.max(0,1-(h/(.19*radius))**3);
    }
    const contact=baseArea/Math.max(1e-8,total);
    const score=-bottom+.23*(top-bottom)+radius*(.046*(1-up.dot(incomingUp))-2.12*contact);
    if(score<bestScore){bestScore=score;best.copy(up);}
  }
  consider(best);
  const sample=new THREE.Vector3();
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
    if(i||j||k)consider(sample.set(i,j,k).normalize());
  }
  // Include non-axial directions on irregular, slanted cuts.
  for(let i=0;i<36;i++){
    const h=(i+.5)/18-1,r=Math.sqrt(1-h*h),angle=i*2.399963;
    consider(sample.set(r*Math.cos(angle),h,r*Math.sin(angle)));
  }
  const base=new THREE.Vector3(),side=new THREE.Vector3(),forward=new THREE.Vector3();
  for(const angle of [.36,.18,.09,.045,.0225]){
    base.copy(best);
    side.set(Math.abs(base.y)<.8?0:1,Math.abs(base.y)<.8?1:0,0).cross(base).normalize();
    forward.crossVectors(base,side);
    for(let i=0;i<8;i++){
      const heading=i*Math.PI/4;
      consider(sample.copy(base).addScaledVector(side,angle*Math.cos(heading))
        .addScaledVector(forward,angle*Math.sin(heading)).normalize());
    }
  }
  const tippedUp=best.applyQuaternion(mesh.quaternion);
  return new THREE.Quaternion().setFromUnitVectors(tippedUp,groundUp).multiply(mesh.quaternion);
}

function updateDeathFragments(effect,dt){
  for(const p of effect.pieces){
    if(p.settled)continue;
    const m=p.mesh;
    if(p.settling){
      const rest=p.settling;
      rest.elapsed+=dt;
      const t=Math.min(1,rest.elapsed/.32);
      const eased=t*t*(3-2*t);
      m.position.x=rest.x+rest.dx*eased;
      m.position.z=rest.z+rest.dz*eased;
      m.quaternion.slerpQuaternions(rest.start,rest.target,eased);
      m.position.y+=THREE.MathUtils.lerp(.018,.006,eased)-deathSurfaceGap(m,p.supportPositions);
      if(t===1){p.settling=null;p.settled=true;}
      continue;
    }
    // Clip the horizontal flight before a solid, including a long frame.
    const dx=p.velocity.x*dt,dz=p.velocity.z*dt;
    const stop=solidSweepFraction(m.position.x,m.position.z,dx,dz,.085*p.size);
    m.position.x+=dx*stop;m.position.z+=dz*stop;
    if(stop<1){
      p.velocity.x*=-.19;p.velocity.z*=-.19;p.spin.multiplyScalar(.67);
    }
    p.velocity.y-=17*dt;m.position.y+=p.velocity.y*dt;
    m.rotation.x+=p.spin.x*dt;m.rotation.y+=p.spin.y*dt;m.rotation.z+=p.spin.z*dt;
    const r=m.geometry.boundingSphere.radius;
    if(m.position.y-walkSurfaceHeight(m.position.x,m.position.z)>r+1)continue;
    const gap=deathSurfaceGap(m,p.supportPositions);
    if(gap>.018)continue;
    m.position.y+=.018-gap;
    if(p.velocity.y<0){
      p.bounces++;
      if(p.bounces>=2||Math.abs(p.velocity.y)<1.35){
        const x=m.position.x,z=m.position.z;
        const drift=.05*solidSweepFraction(x,z,p.velocity.x*.05,p.velocity.z*.05,.085*p.size);
        const dx=p.velocity.x*drift,dz=p.velocity.z*drift;
        p.settling={elapsed:0,x,z,dx,dz,start:m.quaternion.clone(),
          target:fragmentRestRotation(p,x+dx,z+dz)};
      }else{
        p.velocity.y*=-THREE.MathUtils.lerp(.32,.14,p.size);
        p.velocity.x*=.48;p.velocity.z*=.48;p.spin.multiplyScalar(.58);
      }
    }
  }
}

// Visual-only stain: private seeded random stream, no new gameplay RNG draws.
function createDeathBlood(pos,isBoss){
  let seed=(Math.imul(Math.round(pos.x*1000),73856093)^Math.imul(Math.round(pos.z*1000),19349663)^0x9e3779b9)>>>0;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(256,256),data=image.data;
  const phase=rand()*Math.PI*2,angle=rand()*Math.PI*2,cs=Math.cos(angle),sn=Math.sin(angle);
  const drops=Array.from({length:24},()=>{
    const a=rand()*Math.PI*2,r=.53+rand()*.36;
    return {x:Math.cos(a)*r,y:Math.sin(a)*r,r:.014+rand()*.055,a:.48+rand()*.38};
  });
  const clamp=v=>Math.max(0,Math.min(1,v));
  for(let j=0;j<256;j++)for(let i=0;i<256;i++){
    const u=(i+.5)/128-1,v=(j+.5)/128-1;
    const x=u*cs-v*sn,y=u*sn+v*cs;
    const ax=x/.66,ay=y/.46,t=Math.atan2(ay,ax);
    const grain=rand(),r=Math.hypot(ax,ay);
    const edge=1+.13*Math.sin(3*t+phase)+.085*Math.sin(7*t-phase)+.045*Math.sin(13*t+phase)+.035*(grain-.5);
    const coverage=clamp((edge-r)/.105);
    const wet=clamp((edge-r)/.52);
    let alpha=coverage*(.61+.28*wet)*(.78+.22*grain);
    for(const d of drops){
      const dx=u-d.x,dy=v-d.y;
      if(Math.abs(dx)>d.r*1.35||Math.abs(dy)>d.r*1.35)continue;
      alpha=Math.max(alpha,clamp((1-Math.hypot(dx,dy)/d.r)*3)*d.a*(.78+.22*grain));
    }
    const k=(j*256+i)*4;
    data[k]=Math.round(77-21*wet+17*grain);
    data[k+1]=Math.round(12-5*wet+6*grain);
    data[k+2]=Math.round(9-4*wet+4*grain);
    data[k+3]=Math.round(255*alpha*clamp((.98-Math.max(Math.abs(u),Math.abs(v)))/.06));
  }
  ctx.putImageData(image,0,0);
  // r128 texture UUID generation also calls Math.random; keep it cosmetic.
  const originalRandom=Math.random;
  let map;
  try{Math.random=rand;map=new THREE.CanvasTexture(canvas);}finally{Math.random=originalRandom;}
  map.encoding=THREE.sRGBEncoding;
  map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  const size=isBoss?5.4:2.8;
  const geo=new THREE.PlaneGeometry(size,size,20,20);
  geo.rotateX(-Math.PI/2);
  const mat=new THREE.MeshBasicMaterial({map,transparent:true,opacity:.96,depthWrite:false,alphaTest:.015,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const mesh=new THREE.Mesh(geo,mat);
  mesh.name='boar-death-blood';
  mesh.position.copy(pos);
  fitGroundStain(mesh);
  return mesh;
}
function fitGroundStain(mesh){
  const pos=mesh.position,vertices=mesh.geometry.attributes.position;
  pos.y=walkSurfaceHeight(pos.x,pos.z);
  for(let i=0;i<vertices.count;i++){
    const x=pos.x+vertices.getX(i),z=pos.z+vertices.getZ(i);
    vertices.setY(i,walkSurfaceHeight(x,z)-pos.y+.028);
  }
  vertices.needsUpdate=true;
  mesh.geometry.computeBoundingSphere();
}
function updateCraterMarks(x,z,radius){
  // Old world-space marks belong to the surface that just gave way.
  for(const mesh of scene.children){
    if(!mesh.visible)continue;
    if(mesh.name==='boar-death-blood'){
      if((mesh.position.x-x)**2+(mesh.position.z-z)**2<(radius+3.85)**2)fitGroundStain(mesh);
    }else if(mesh.name==='surface-impact-mark'&&['ground','mud'].includes(mesh.userData.surface)){
      const g=mesh.geometry;
      if(!g.boundingSphere)g.computeBoundingSphere();
      const p=g.boundingSphere.center;
      if((p.x-x)**2+(p.z-z)**2<(radius+g.boundingSphere.radius)**2)mesh.visible=false;
    }
  }
  for(const a of arrows)if(a.stuck&&a.ground&&(a.point.x-x)**2+(a.point.z-z)**2<radius*radius){
    a.point.y=environment.groundHeight(a.point.x,a.point.z);
    updateEmbeddedArrow(a,0);
  }
}

// ===== BOSS SPAWN =====
function scheduleBossSpawn(delay=2500){
  if(bossActive||bossSpawnPending||gameOver)return;
  bossSpawnPending=true;
  // Like contracts and combo timers, the warning delay uses active hunt time.
  bossSpawnAt=runSeconds+delay/1000;
}
function spawnBoss(){
  if(bossActive||gameOver||gamePaused)return;
  const pp=playerObj.position;
  const woods=BOSS_WOODS;
  // Keep the usual encounter distance for a hunter already deep in the forest.
  const nearby=horizontalDistanceSq(pp,arsenalPlan)>=woods.boundary**2&&
    findSafeSpawn(pp,50,72,32,BOSS_SOLID_EXTRA,p=>horizontalDistanceSq(p,arsenalPlan)>=woods.min**2);
  const pos=nearby||findSafeSpawn(arsenalPlan,woods.min,woods.max,32,BOSS_SOLID_EXTRA,
    p=>horizontalDistanceSq(p,pp)>=50**2);
  if(!pos){scheduleBossSpawn(1000);return;}
  bossActive=true;
  // A failed search for a spawn point leaves the milestone queued.
  if(bossesDue>0)bossesDue--;
  const lm=1+P.level*0.12;
  bossBoar=new Boar(pos,lm,true);
  bossBoar.bossHome=pos;
  bossBoar.foraging=true;bossBoar.state=BS.IDLE;
  document.getElementById('boss-wrap').style.display='none';
  const detected=bossBoar.updateBossRange(pp,Math.sqrt(horizontalDistanceSq(pp,pos)));
  boars.push(bossBoar);
  snd('boss');
  if(!detected)showMsg(gameMessage('bossInWoods'),5000);
  document.getElementById('boss-hp-fill').style.width='100%';
}

// ===== RADAR =====
function activateRadar(){
  boars.forEach(b=>{if(!b.dead&&!b.removed)addRadarDot(b);});
}
let radarDotMap=null;
const _radarRay=new THREE.Ray(),_radarTarget=new THREE.Vector3();
function addRadarDot(boar){
  if(boar.radarDot)return;
  if(!radarDotMap){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(32,32,25,0,Math.PI*2);ctx.fill();
    radarDotMap=new THREE.CanvasTexture(canvas);
    radarDotMap.forestSharedSurface=true;
  }
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:radarDotMap,color:boar.isBoss?0xff0000:0xff3300,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
  sp.scale.set(.22,.22,.22);sp.position.y=.85;
  sp.visible=false;
  boar.mesh.add(sp);boar.radarDot=sp;
}
function updateRadarDots(){
  camera.getWorldPosition(_radarRay.origin);
  for(const boar of boars){
    const dot=boar.radarDot;
    if(!dot)continue;
    if(boar.dead||boar.dying||boar.removed||!boar.mesh.visible){dot.visible=false;continue;}
    dot.getWorldPosition(_radarTarget);
    _radarRay.direction.subVectors(_radarTarget,_radarRay.origin);
    const distance=_radarRay.direction.length();
    // Only reveal hidden targets; never draw an overhead marker on a visible boar.
    dot.visible=false;
    if(distance<=.1)continue;
    _radarRay.direction.multiplyScalar(1/distance);
    const hit=firstObstacleHit(_radarRay,distance);
    dot.visible=!!hit&&hit.distance<distance-.15;
  }
}

// ===== PICKUP CLASS =====
class Pickup{
  constructor(pos,type,sub){
    this.type=type; this.sub=sub||'generic';
    this.mesh=this.build();
    this.mesh.position.copy(pos);
    // One support offset at the root; preserve the existing local visual pad
    // and bob. Pickups are stationary in XZ for their entire lifetime.
    this.supportY=environment.groundHeight(pos.x,pos.z);
    this.mesh.position.y=this.supportY+.55;
    scene.add(this.mesh);
    this.bobT=Math.random()*10;
    this.age=0;
  }
  build(){
    const g=new THREE.Group();
    if(this.type==='weapon'){
      const m=wmodel(this.sub,false);
      if(this.sub==='trap')m.rotation.set(.36,0,0);
      else m.rotation.set(0,Math.PI/2,Math.PI/2);
      m.scale.set(1.6,1.6,1.6);
      // Match the transformed model base to the top of its existing pickup pad.
      // Bounds are evaluated once at construction, not during animation.
      const bounds=new THREE.Box3().setFromObject(m);
      if(Number.isFinite(bounds.min.y))m.position.y+=0.02-bounds.min.y;
      g.add(m);
      const pad=new THREE.Mesh(new THREE.CylinderGeometry(0.4,0.4,0.04),new THREE.MeshBasicMaterial({color:0x553300}));
      g.add(pad);
    } else if(this.type==='health'||this.type==='ammo'){
      return environment.field().pickup(this.type);
    }
    return g;
  }
  update(dt){
    this.age+=dt;
    this.bobT+=dt*2.4; this.mesh.position.y=this.supportY+.55+Math.sin(this.bobT)*.1;
    this.mesh.rotation.y+=dt*1.6;
  }
  label(){
    if(this.type==='weapon'){
      const n=WDEFS[this.sub]&&WDEFS[this.sub].name||this.sub;
      return gameText('pickupWeapon',{weapon:weaponMessage(this.sub,n)});
    }
    if(this.type==='health')return gameText(P.hp>=P.maxHp-0.5?'healthFull':'pickupHealth');
    return gameText('pickupAmmo',{ammo:ammoMessage(this.sub,AMMO_NAMES[this.sub]||'')});
  }
}

function removePickupAt(index){
  const p=pickups[index];
  if(!p)return;
  scene.remove(p.mesh);
  // The field kit and weapon cache own the shared meshes and materials.
  pickups.splice(index,1);
}
function makeRoomForPickup(){
  if(pickups.length<CFG.maxPickups)return;
  let oldest=0;
  for(let i=1;i<pickups.length;i++)if(pickups[i].age>pickups[oldest].age)oldest=i;
  removePickupAt(oldest);
}
function spawnPickup(pos,type,sub){
  makeRoomForPickup();
  pickups.push(new Pickup(pos,type,sub));
}
function spawnWpnPickup(pos,forced=null){
  makeRoomForPickup();
  const types=['smg','shotgun','rifle','sniper','crossbow','bazooka','trap','mine'];
  const type=forced||types[Math.floor(Math.random()*types.length)];
  pickups.push(new Pickup(pos,'weapon',type));
}
function canCollectPickup(p){
  if(p.type==='health')return P.hp<P.maxHp-0.5;
  return true;
}
function checkPickups(){
  const pp=playerObj.position,py=relativeHeight(pp);
  let nearest=null,minD=Infinity;
  for(let i=pickups.length-1;i>=0;i--){
    const p=pickups[i]; const d=Math.sqrt(supportDistanceSq(pp,p.mesh.position,py,p.mesh.position.y-p.supportY));
    if(d<2.3&&canCollectPickup(p)){applyPickup(p);removePickupAt(i);snd('pickup');continue;}
    if(d<5&&d<minD){minD=d;nearest=p;}
  }
  const h=document.getElementById('pickup-hint');
  h._pickup=nearest;
  const display=nearest?'block':'none';
  if(h.style.display!==display)h.style.display=display;
  if(nearest){const label=nearest.label();if(h.textContent!==label)h.textContent=label;}
}
function applyPickup(p){
  if(p.type==='weapon'){
    const has=P.weapons.find(w=>w.type===p.sub);
    if(has&&!has.assistanceOnly){
      const bonus=has.baseMag*2;
      has.totalAmmo+=bonus;
      showMsg(gameMessage('duplicateWeapon',{weapon:weaponMessage(has.type,has.name),count:bonus}),2000);
    } else {
      const w=acquireOwnedWeapon(p.sub);
      updateSlots();
      showMsg(gameMessage('weaponCollected',{weapon:weaponMessage(w.type,w.name)}),2500);
    }
  } else if(p.type==='health'){
    const old=P.hp; P.hp=Math.min(P.maxHp,P.hp+30);
    showMsg(`+${Math.round(P.hp-old)} HP ❤️`,1500);
  } else if(p.type==='ammo'){
    const w=P.weapons.find(w=>w.type===p.sub&&!w.melee)||supplyWeapon();
    if(w){const b=w.baseMag*2;w.totalAmmo+=b;showMsg(gameMessage('ammoCollected',{count:b,ammo:ammoMessage(w.type,AMMO_NAMES[w.type]||gameText('ammo.fallback'))}),1500);}
  }
  updateHUD();
}

// ===== RANGER CACHES =====
function grantCacheItem(o){
  switch(o.type){
    case 'weapon':acquireOwnedWeapon(o.id);break;
    case 'ammo':{
      const held=P.weapons[P.curWeapon];
      const gun=(o.id&&P.weapons.find(w=>w.type===o.id&&!w.assistanceOnly))||
        (!held.melee&&!held.deployable&&!held.assistanceOnly?held:null)||
        P.weapons.find(w=>w.type===lastFirearm&&!w.deployable&&!w.assistanceOnly)||
        P.weapons.find(w=>w.type==='pistol');
      o.id=gun.type;o.n=gun.baseMag*2;gun.totalAmmo+=o.n;
      break;
    }
    case 'module':ForestHunter.game.unlockModule(P,o.id);break;
    case 'token':hunt.tokens++;break;
    case 'xp':grantXP(o.n);break;
    case 'cash':P.cash+=o.n;break;
    case 'shells':hunt.shells+=o.n;break;
    case 'heal':P.hp=Math.min(P.maxHp,P.hp+o.n);break;
    case 'vitality':P.maxHp+=o.n;P.hp+=o.n;break;
  }
}
function stationBoars(s){
  // Only one guarded site is scheduled. Admit two sentries at most and never
  // retry every frame in a crowded area. They join the herd after contact.
  if(s.nextGuardTry>runSeconds)return false;
  s.nextGuardTry=runSeconds+4;
  s.posted??=0;
  for(;s.posted<2;s.posted++){
    if(countAliveBoars(boars)>=CFG.maxBoars+4)return false;
    const pos=findSafeSpawn(s,5,11,14,1.1,q=>horizontalDistanceSq(q,playerObj.position)>12**2);
    if(!pos)return false;
    const b=new Boar(pos,1+(P.level-1)*.16,false,s.posted?'runner':'normal');
    b.cachePost=s;b.idleT=.4;
    if(P.radar)addRadarDot(b);
    boars.push(b);
  }
  return true;
}
function initCaches(random=ForestHunter.core.createSeededRng(crypto.getRandomValues(new Uint32Array(1))[0])){
  return ForestHunter.assets.withVisualRandom(()=>ForestHunter.game.createStashField({
    T:THREE,scene,camera,player:P,position:playerObj.position,environment,random,now:()=>runSeconds,
    english:huntEnglish,reduced:()=>menu.prefs.reduced||reducedMenuMotion.matches,
    blocked:(p,clearance)=>isBlocked(p,clearance)||shops.some(s=>horizontalDistanceSq(p,s)<18**2)||
      deployables.some(d=>!d.removed&&horizontalDistanceSq(p,d.mesh.position)<9)||
      boars.some(b=>!b.removed&&horizontalDistanceSq(p,b.mesh.position)<16),
    // Both sentries can spawn up to 11 m from their cache.
    canGuard:p=>horizontalDistanceSq(p,arsenalPlan)>=(SHOP_HERD_RADIUS+11)**2,
    obstacle:firstObstacleHit,guard:stationBoars,reward:grantCacheItem,message:addFeed,text:gameText,
    sound:(cue,level)=>{if(cue!=='gpsTarget'||menu.prefs.uiSound)snd(cue,level);}
  }));
}

// ===== MELEE =====
let lastFirearm='pistol',swordHintUntil=0;
function supplyWeapon(){
  const held=P.weapons[P.curWeapon];
  if(held&&!held.melee&&!held.assistanceOnly)return held;
  return P.weapons.find(w=>w.type===lastFirearm&&!w.assistanceOnly)||P.weapons.find(w=>w.type==='pistol');
}
function suggestSword(){
  if(runSeconds<swordHintUntil)return;
  swordHintUntil=runSeconds+2;
  addFeed(gameMessage('swordEmpty'),2100);
}
function cancelSword(w){
  if(w?.melee){w.cut=null;w.model.endInspect?.();}
}
function startSword(w,heavy){
  if(w.cut||runSeconds+1e-8<w.readyAt)return;
  w.model.endInspect();
  const cut=ForestHunter.weapons.swordStrike(w,heavy,P.dmgMult);
  if(!heavy)w.reverse=!w.reverse;
  cut.reverse=!heavy&&!w.reverse;
  cut.age=0;w.cut=cut;w.cycle=cut.duration;w.readyAt=runSeconds+cut.duration;
  if(heavy)snd('cloth',.65);
}
function advanceSword(w,dt){
  const cut=w.cut;
  if(cut){
    cut.age+=dt;
    if(!cut.sounded&&cut.age>=cut.contact-(cut.heavy?.245:.123)){
      cut.sounded=true;snd(cut.heavy?'swordHeavy':'swordLight',1,cut.reverse?-.16:.16);
    }
    if(!cut.done&&cut.age+1e-8>=cut.contact){
      cut.done=true;
      cut.impact=resolveSword(cut);
    }
    if(cut.age+1e-8>=cut.duration)w.cut=null;
  }
  const fraction=w.readyAt>runSeconds?Math.max(0,1-(w.readyAt-runSeconds)/w.cycle):1;
  if(w.readiness!==fraction){
    w.readiness=fraction;
    document.querySelector('#sword-ready i').style.transform='scaleX('+fraction+')';
  }
}
// Sweep from the player's chest, using the current look and live animal meshes.
// Every sample stops at cover. Never count the same animal twice in a swing.
function resolveSword(cut){
  playerObj.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  syncShotTargets();
  const rc=new THREE.Raycaster(),ray=rc.ray,eye=camera.getWorldPosition(new THREE.Vector3());
  ray.origin.copy(eye);ray.origin.y-=.50;rc.far=cut.reach;
  const forward=camera.getWorldDirection(new THREE.Vector3());
  const yaw=Math.atan2(forward.x,-forward.z),pitch=Math.asin(THREE.MathUtils.clamp(forward.y,-1,1));
  const half=cut.halfAngle*Math.PI/180,steps=Math.ceil(cut.halfAngle/7);
  const hits=new Map();
  let block=null;
  for(let i=0;i<=2*steps;i++){
    const u=i===0?0:(i%2?1:-1)*Math.ceil(i/2)/steps;
    const a=yaw+half*u,e=THREE.MathUtils.clamp(pitch-.24+(cut.heavy?0:.12*u*(cut.reverse?-1:1)),-1.55,1.55);
    ray.direction.set(Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e));
    const result=traceShot(rc,cut.reach,true,true,true,false,true);
    if(result.first.type==='boar'){
      const {boar,hit}=result.liveHit;
      if(!hits.has(boar))hits.set(boar,{hit,ray:ray.clone()});
      if(hits.size===cut.targets)break;
    }else if(!block&&result.first.type==='obstacle'){
      block={hit:result.obstacle,direction:ray.direction.clone()};
    }
  }
  if(hits.size){
    const light=menu.prefs.reduced||SETTINGS.quality==='low'||PERF.adaptiveLevel>=2;
    for(const [boar,contact] of hits){
      const point=FX.bulletBlood.emitCut(boar,contact.hit,contact.ray,cut,light,eye);
      if(cut.dip===undefined){
        // Keep the edge low for a close boar under the reticle. Never move the camera.
        const local=viewProbePoint.copy(point).applyMatrix4(camera.matrixWorldInverse);
        cut.dip=THREE.MathUtils.clamp(-local.y/Math.max(.35,-local.z)-.115,0,.32);
      }
      boar.takeDmg(cut.damage,point,{weaponType:'sword',heavy:cut.heavy});
      if(cut.bleed&&boarContactActive(boar))boar.swordWound={next:runSeconds+1,ticks:3};
    }
    cut.resistance=hits.size===2?.96:cut.heavy?.89:.81;
    snd(cut.heavy?'swordChopHit':'swordHit',cut.heavy?1:.86);
    return true;
  }
  if(!block)return false;
  cut.resistance=1;cut.blocked=true;
  const {hit,direction}=block;
  const wood=hit.kind==='tree'||hit.shopSolid||hit.exact&&impactKind(hit.exact)==='wood';
  snd(wood?'swordWood':hit.kind==='ground'?'sobolMud':'smgStone',.8);
  if(wood&&hit.exact)FX.surfaceImpact.emit({hit:hit.exact,kind:hit.kind==='tree'?'bark':'wood'},
    direction,camera,{reduced:menu.prefs.reduced,compact:true,owner:impactOwner(hit.receiver)});
  return true;
}

// ===== SHOOTING =====
function shoot(follow=false){
  if(!gameStarted||gamePaused||gameOver||shopOpen||climb||gpsRequested){shootOnce=false;return;}
  const w=P.weapons[P.curWeapon];
  // Ordinary weapons defend the player indoors; keep placement and explosive launch restricted.
  if((w?.deployable||w?.type==='bazooka')&&shopFootprint(playerObj.position.x,playerObj.position.z)){shootOnce=false;return;}
  const now=performance.now();
  const unlimitedAmmo=freeAmmo(w);
  const fireGate=weaponFireGate(modRules.gate(w,runSeconds),{shootOnce:shootOnce||follow,now,unlimitedAmmo,aiming:P.aiming});
  if(fireGate==='aimRequired'){
    shooting=false;shootOnce=false;
    showMsg(gameMessage('aimRequired'),2600);
    return;
  }
  if(fireGate==='blocked'){
    // A blocked click must not become a delayed pistol shot or a new burst.
    if(!w?.deployable)shootOnce=false;
    return;
  }
  if(hasVisualMagazine(w)&&w.visualReloadLeft>0){
    // Infinite assistance is cosmetic. A valid shot can interrupt it.
    w.visualReloadLeft=0;
    w.model?.updateViewVisual?.({dt:0,progress:0,aiming:P.aiming,reduced:menu.prefs.reduced,zoom:w.zoom});
  }
  if(fireGate==='empty'){
    mods.queue(null,0);shootOnce=false;w.lastShot=now;snd('empty');
    if(w.totalAmmo>0)startReload(w,true);
    else if(!w.deployable)suggestSword();
    return;
  }

  // Traps and mines are placed in front of the player instead of firing a ray.
  if(w.deployable){
    shootOnce=false;
    if(!placeDeployable(w.type))return;
    w.lastShot=now;if(!unlimitedAmmo)w.curAmmo--;
    w.model?.deployViewVisual?.();
    if(!unlimitedAmmo&&w.curAmmo<=0&&w.totalAmmo>0)startReload(w,true);
    updateHUD();return;
  }

  shootOnce=false;
  lastHudThreat=runSeconds;
  w.model?.endInspect?.();
  const mod=modRules.shot(w,hunt,runSeconds,unlimitedAmmo);
  if(!follow)mods.queue(w,mod.repeat);
  w.lastShot=now;if(!unlimitedAmmo)w.curAmmo-=mod.cost;
  const rocketShot=w.type==='bazooka';
  const indoors=(w.type==='pistol'||w.type==='smg'||w.type==='rifle'||w.type==='sniper')&&shopFootprint(playerObj.position.x,playerObj.position.z);
  snd(rocketShot?'rocketLaunch':indoors?w.type+'Room':w.type,mod.silent?.22:1);
  if(w.type==='crossbow')snd('arrow',.54);
  else if(!mod.silent)audio.startle();

  // Resolve this shot from the current aim, before visual recoil changes the camera.
  playerObj.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  const rc=_shootRay;rc.setFromCamera(_screenCenter,camera);
  const fromBarrel=!P.aiming&&(w.type==='pistol'||w.type==='smg'||w.type==='rifle'||w.type==='shotgun')&&
    !!w.model?.getViewAnchor&&!!w.model.getMuzzleDirection;
  const mpos=fromBarrel?hipFireMuzzle(w.model,rc.ray):
    w.model?.getViewAnchor?.('muzzle',new THREE.Vector3())||
    new THREE.Vector3(0,-0.12,-0.88).applyMatrix4(camera.matrixWorld);
  const epos=w.model?.getViewAnchor?.('eject',new THREE.Vector3());
  if(!rocketShot){
    const visualDirection=fromBarrel?rc.ray.direction:w.model?.getMuzzleDirection?.(FX.flashDirection)||rc.ray.direction;
    FX.flash(mpos,false,w.type,visualDirection);
  }
  FX.shell(epos||mpos,w.type,Boolean(epos));
  if(w.model&&!rocketShot){
    if(!menu.prefs.reduced)w.model.position.z+=w.type==='shotgun'||w.type==='sniper'?0.055:0.025;
    w.model.kickViewVisual?.();
    if(w.type==='crossbow'&&(unlimitedAmmo||w.curAmmo>0))w.visualReloadLeft=RAVEN_VISUAL_RELOAD;
  }

  const recoilAmt=w.type==='bazooka'?0.035:w.type==='sniper'?0.02:w.type==='shotgun'?0.022:0.01;
  camera.rotation.x=Math.min(Math.PI/2-0.01,camera.rotation.x+recoilAmt*(w.recoilScale??1));

  P.shotCount++;
  if(mod.silent)hunt.muffledShot=P.shotCount;
  const load=w.type==='shotgun'?ForestHunter.game.shotgunLoad(w):null;
  const damageState=rollShotDamage({
    baseDamage:load?.damage??w.dmg,dmgMult:rocketShot?1:P.dmgMult,
    berserker:P.berserker,hp:P.hp,maxHp:P.maxHp,
    deadlyShot:P.deadlyShot,shotCount:P.shotCount,
    critChance:P.critChance
  },Math.random);
  let dmg=damageState.damage*mod.bonus;
  const isCrit=damageState.critical;
  if(damageState.deadly)showMsg(gameMessage('deadlyShot'),700);

  const spread=shotSpread(w.action==='slug'?w.spread*.14:w.spread,P.aiming)*(hunt.hipEnd>runSeconds&&['smg','rifle'].includes(w.type)?.5:1);
  const origin=rc.ray.origin.clone();
  // Delayed impacts in a single volley share their own scoring state across weapon switches.
  const volley=w.type==='crossbow'||hasVisualMagazine(w)?{headshot:false,id:P.shotCount}:null;
  if(volley)volley.mod=mod;
  if(hasVisualMagazine(w))volley.offset=mpos.clone().sub(origin);
  mastery.beginShot(hunt,volley,w.type,runSeconds);
  if(w.type==='crossbow'&&hunt.owned.quiet)hunt.quietShot=P.shotCount;
  // Use the pre-recoil camera basis so turning or looking up cannot flatten the pattern.
  const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0);
  const up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
  const spreadDirection=width=>rc.ray.direction.clone()
    .addScaledVector(right,(Math.random()-.5)*width)
    .addScaledVector(up,(Math.random()-.5)*width).normalize();
  const shotDirection=()=>fromBarrel?rc.ray.direction.clone():spreadDirection(spread);

  if(w.type==='shotgun'){
    // Fire cones have no pellet contact. Preserve the explosive round for a solid shot.
    if(w.action==='flame'&&volley.shell){volley.shell=false;hunt.shells++;}
    if(w.perk==='shock'||w.action==='flame')mods.cone(rc.ray,w,dmg*mod.cost);
    const count=load.count;
    const axis=rc.ray.direction;
    const pellet=d=>launchPellet(new THREE.Ray(origin,d),mpos,dmg,isCrit,volley);
    if(fromBarrel&&count>1){
      // Pair pellets across the bore so the pattern stays centred at any heading.
      const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1).cross(axis).normalize();
      const up=new THREE.Vector3().crossVectors(axis,right);
      const offset=new THREE.Vector3();
      for(let shell=0;shell<mod.cost;shell++){
        for(let i=0;i+1<count;i+=2){
          offset.copy(right).multiplyScalar((Math.random()-.5)*spread)
            .addScaledVector(up,(Math.random()-.5)*spread);
          pellet(axis.clone().add(offset).normalize());
          pellet(axis.clone().sub(offset).normalize());
        }
        if(count%2)pellet(axis.clone());
      }
    }else{
      for(let i=0;i<count*mod.cost;i++)pellet(shotDirection());
    }
  } else if(rocketShot){
    const d=shotDirection();
    launchRocket(new THREE.Raycaster(origin,d),mpos,dmg,isCrit,w.blastRadius,w.blastDmg,w.model,w);
    w.model?.kickViewVisual?.();
    w.readyPending=true;
    if(unlimitedAmmo||w.curAmmo>0)w.visualReloadLeft=visualDuration(w);
  } else {
    doHit(new THREE.Raycaster(origin.clone(),shotDirection()),dmg,mpos,isCrit,{weaponType:w.type,visualTracer:true,volley});
    if(w.trigger==='fan'){
      for(const sign of [-1,1]){
        const direction=rc.ray.direction.clone().addScaledVector(right,sign*.15).normalize();
        launchArrow(new THREE.Ray(origin,direction),mpos,dmg*.5,isCrit,130,volley);
      }
    }
    if(P.multiShot>0&&Math.random()<P.multiShot){
      for(let i=0;i<2;i++){const d2=spreadDirection(.08);doHit(new THREE.Raycaster(origin.clone(),d2),dmg*0.5,mpos,false,{weaponType:w.type,visualTracer:true,volley});}
    }
  }
  if(unlimitedAmmo&&hasVisualMagazine(w)&&(w.type!=='pistol'||menu.prefs.sobolAutoReload)){
    w.visualShots=(w.visualShots||0)+1;
    if(w.visualShots>=w.magazine)startReload(w,true);
  }
  // The empty magazine starts reloading immediately after the final projectile is created.
  if(!unlimitedAmmo&&w.curAmmo<=0){
    if(w.totalAmmo>0)startReload(w,true);
    else suggestSword();
  }
  updateHUD();return true;
}

function userDataUp(object,key){
  let o=object;
  while(o){if(o.userData&&o.userData[key]!==undefined)return o.userData[key];o=o.parent;}
  return null;
}
function nearestPropHit(rc){
  if(!_propMeshes.length)return null;
  const hits=rc.intersectObjects(_propMeshes,false);
  for(const h of hits){
    const prop=userDataUp(h.object,'prop');
    if(prop&&!prop.exploded)return {hit:h,prop};
  }
  return null;
}
function damageProp(prop,amount,point,legacyImpact=true,rocket=false){
  if(!prop||prop.exploded)return;
  prop.hp-=amount;
  if(legacyImpact)prop.mesh.traverse(o=>{
    if(o.isMesh&&o.material&&o.material.emissive){
      o.material.emissive.setHex(0x551100);
      setTimeout(()=>{if(!prop.exploded&&o.material)o.material.emissive.setHex(0x000000);},70);
    }
  });
  if(legacyImpact)FX.impact(point||prop.position,false);
  if(prop.hp<=0)explodeBarrel(prop,rocket);
}
function explodeBarrel(prop,rocket=false){
  if(!prop||prop.exploded)return;
  prop.exploded=true;
  FX.surfaceImpact.forget(prop.mesh);
  forgetArrows(prop.mesh);
  const pos=prop.position.clone();
  _propMeshes=_propMeshes.filter(m=>m.userData.prop!==prop);
  shootableProps=shootableProps.filter(p=>p!==prop);
  scene.remove(prop.mesh);
  environment.field().remove(prop.mesh,pos,null,menu.prefs.reduced);
  disposeObject3D(prop.mesh,!prop.mesh.userData.field);
  FX.explosion(pos,false,rocket);
  FX.blast.burst(pos,false,menu.prefs.reduced||SETTINGS.quality==='low'?0:1,false,true);
  snd('bazooka');
  addFeed(gameMessage('barrelExploded'));
  boars.forEach(b=>{
    if(b.dead||b.dying||b.removed)return;
    const d=Math.sqrt(supportDistanceSq(b.mesh.position,pos,relativeHeight(b.mesh.position),relativeHeight(pos)));
    if(d<8)b.takeDmg(460*(1-d/8),pos,{weaponType:'barrel'});
  });
  const pd=Math.sqrt(supportDistanceSq(playerObj.position,pos,relativeHeight(playerObj.position),relativeHeight(pos)));
  if(pd<7)playerTakeDmg(Math.max(5,58*(1-pd/7)),pos);
}
function syncShotTargets(){
  for(const b of boars)if(!b.dead&&!b.removed)b.mesh.updateMatrixWorld(true);
}
// Exact scene contacts for open shelters and small props. Their broad movement
// colliders must not fill gaps between posts or block a view under the roof.
const breakableProps=[];
function traceShot(rc,range,solidObstacles=false,surfaceImpact=false,worldReady=false,rocket=false,bullet=false,skipBoars=null){
  let obstacle=firstObstacleHit(rc.ray,range,surfaceImpact,rocket,null,bullet);
  if(rocket){
    const hit=rc.intersectObjects(breakableProps,true)[0];
    if(hit&&hit.distance<=range&&hit.distance<(obstacle?.distance??Infinity)){
      let root=hit.object;
      while(root.parent&&root.parent!==scene)root=root.parent;
      const receiver=root.isInstancedMesh?{mesh:root,index:hit.instanceId,kind:'stone'}:{group:root};
      obstacle={kind:'structure',receiver,distance:hit.distance,point:hit.point,exact:hit};
    }
  }
  const propHit=nearestPropHit(rc);

  let liveHit=null;
  if(_boarMeshes.length){
    // Keep fast moving enemies and their dedicated hitboxes on the current frame.
    if(!worldReady)syncShotTargets();
    const hits=rc.intersectObjects(_boarMeshes,false);
    for(const h of hits){
      let boar=h.object.userData.boar;
      if(!boar){let o=h.object;while(o&&!boar){boar=o.userData.boar;o=o.parent;}}
      if(boar&&boar.mesh.visible&&boarContactActive(boar)&&!skipBoars?.has(boar)){liveHit={hit:h,boar};break;}
    }
  }

  const first=selectHitCandidate({
    obstacleDistance:obstacle?.distance,
    obstacleKind:obstacle?.kind,
    propDistance:propHit?.hit?.distance,
    boarDistance:(solidObstacles||obstacle?.shopSolid||obstacle?.receiver?.group?.userData.field)&&obstacle&&obstacle.distance<=liveHit?.hit.distance
      ?null:liveHit?.hit.distance,
    range
  });
  return {first,obstacle,propHit,liveHit};
}

// Aimed shots blend the tracer towards the camera ray. A shot along the
// barrel starts at the muzzle, so its tracer offset is already zero.
const SOBOL_SPEED=230,PELLET_SPEED=205,BIZON_SPEED=285,RIFLE_SPEED=340,TAIGA_SPEED=480,PELLET_RANGE=130;
const pellets=[];
const pelletStep=new THREE.Raycaster(),pelletTip=new THREE.Vector3();
function launchPellet(ray,start,damage,critical,volley,type='shotgun',visible=true,range=PELLET_RANGE){
  const speed=type==='pistol'?SOBOL_SPEED:type==='smg'?BIZON_SPEED:type==='rifle'?RIFLE_SPEED:type==='sniper'?TAIGA_SPEED:PELLET_SPEED;
  const tracer=visible?FX.tracer(start,ray.at(range,pelletTip),type):null;
  if(tracer)tracer.flying=true;
  pellets.push({type,speed,range,ray,start,damage,critical,volley,tracer,distance:0,tip:start.clone()});
}
// Compare contact times across moving projectiles. If an earlier contact removes a target,
// recheck the remaining sweep before awarding the next hit.
// A separate two-sided proxy per trunk keeps earlier contacts valid until volley commit.
const trunkSurfaces=new WeakMap(),trunkRay=new THREE.Raycaster();
const trunkSides={side:THREE.DoubleSide};
function trunkContact(ray,receiver,range){
  let proxy=trunkSurfaces.get(receiver);
  if(!proxy){
    proxy=new THREE.Mesh(receiver.mesh.geometry,trunkSides);
    proxy.userData.surfaceImpact='bark';trunkSurfaces.set(receiver,proxy);
  }
  proxy.geometry=receiver.mesh.geometry;
  receiver.mesh.updateWorldMatrix(true,false);
  proxy.matrixWorld.multiplyMatrices(receiver.mesh.matrixWorld,receiver.transform);
  trunkRay.ray.copy(ray);trunkRay.far=range;
  return trunkRay.intersectObject(proxy,false)[0];
}
const throughRay=new THREE.Raycaster(),throughInverse=new THREE.Matrix4(),throughDirection=new THREE.Vector3();
const woodLimits={sniper:.24,rifle:.16,smg:.075,pistol:.062,shotgun:.039};
function impactKind(hit){
  return hit.object.geometry.userData.impactKinds?.[hit.face.a]||hit.object.userData.surfaceImpact;
}
function surfaceCue(hit,kind,passing=false){
  const field=hit.object.parent?.userData.field;
  if(kind==='metal'){
    if(field==='barrel')return 'drumHit';
    const parts=hit.object.geometry.userData.soundParts;
    if(parts)for(const part of parts){
      if(hit.face.a>=part.first&&hit.face.a<part.end)return part.cue;
    }
    return 'steelHit';
  }
  if((kind==='wood'||kind==='bark')&&(field==='crate'||field==='logs'))return 'boardHit';
  if(kind==='wood')return 'smgWood';
  if(kind==='bark')return passing?'smgWood':'sobolBark';
  if(kind==='fabric')return 'rip';
  if(kind==='glass')return 'smgGlass';
  if(kind==='stone')return 'smgStone';
  return kind==='mud'?'sobolMud':'smgEarth';
}
function throughMaterial(p,ray,obstacle,power){
  const hit=obstacle.exact;
  if(!hit?.face||obstacle.shopSolid||p.volley.shell||power<.24)return null;
  const kind=impactKind(hit),object=hit.object;
  if(kind==='fabric')return {kind,loss:.10};
  if(kind!=='wood'&&kind!=='bark')return null;
  const timber=object.geometry.userData.timbers;
  const beam=timber?.[hit.face.a];
  if(!beam&&obstacle.kind!=='tree')return null;
  const limit=woodLimits[p.type]*power;
  throughRay.ray.copy(ray);
  throughRay.near=hit.distance+.0001;throughRay.far=hit.distance+limit;
  const back=throughRay.intersectObject(object,false)[0];
  if(!back||timber&&timber[back.face.a]!==beam)return null;
  // At the rim of a round trunk the two normals can be almost parallel.
  // Entry and exit must face opposite ways along the ray in mesh space.
  throughDirection.copy(ray.direction).transformDirection(throughInverse.copy(object.matrixWorld).invert());
  if(hit.face.normal.dot(throughDirection)*back.face.normal.dot(throughDirection)>=0)return null;
  return {kind,loss:.19+.48*(back.distance-hit.distance)/limit,back};
}
function sweepPellet(p,dt){
  const step=Math.min(p.speed*dt,p.range-p.distance);
  let offset=0,power=p.power??1,exit=p.exit,passes,skip=p.skip??0;
  let layers=p.layers??0;
  pelletStep.ray.direction.copy(p.ray.direction);
  // A re-sweep for a stale target must never duplicate marks, sounds or damage.
  while(true){
    const eps=Math.min(skip,step-offset);offset+=eps;skip-=eps;
    p.ray.at(p.distance+offset,pelletStep.ray.origin);
    const remaining=pelletStep.far=step-offset;
    const result=traceShot(pelletStep,remaining,true,true,true,false,true,p.passed);
    const corpse=FX.bulletBlood.hitCorpse(p.passed?boars.filter(b=>!p.passed.has(b)):boars,pelletStep.ray,result.first.distance);
    const travel=offset+(corpse?.distance??result.first.distance);
    const obstacle=!corpse&&result.first.type==='obstacle'&&result.obstacle;
    const out=exit&&obstacle&&obstacle.exact?.object===exit.object&&Math.abs(p.distance+travel-exit.at)<.001;
    const pass=obstacle&&!exit&&layers<5&&throughMaterial(p,pelletStep.ray,obstacle,power);
    if(!pass&&!out)return {p,result,corpse,travel,time:travel/p.speed,passes,power,exit,layers,skip};
    (passes??=[]).push({obstacle,out});
    if(out)exit=null;
    else{
      power*=1-pass.loss;layers++;
      if(pass.back)exit={object:pass.back.object,at:p.distance+offset+pass.back.distance};
    }
    offset=travel;skip=.00025;
    if(step-offset<=skip){
      skip-=step-offset;
      return {p,result:{first:{type:'none'}},travel:step,time:step/p.speed,passes,power,exit,layers,skip};
    }
  }
}
// Visual contact only. Use the actual swept segment after resolving solids
// so a hit on land cannot splash through a wall or fire twice on a recheck.
const waterContact=new THREE.Vector3();
function shotSpray(ray,start,distance,size=1){
  if(ray.direction.y>=0||environment.weather()?.winter)return;
  const t=(SEA_LEVEL-ray.origin.y)/ray.direction.y;
  if(t<=start||t>start+distance)return;
  ray.at(t,waterContact);
  const {x,z}=waterContact;
  if(Math.max(Math.abs(x),Math.abs(z))<=CFG.worldSize/2||environment.groundHeight(x,z)>=SEA_LEVEL)return;
  environment.splash(waterContact,size);
  if(t<45)snd('wade',.66/(1+t*.13));
}
function advancePellets(dt){
  if(!pellets.length||dt<=0||gamePaused||gameOver)return;
  syncShotTargets();
  let surfaces=false;
  processPelletContacts(pellets,{
    sweep:p=>sweepPellet(p,dt),
    isStale:isStalePelletContact,
    apply:({p,result,corpse,travel,passes,power=1,exit,layers,skip})=>{
      const reduced=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2||menu.prefs.reduced;
      if(passes)for(const {obstacle,out} of passes){
        const hit=obstacle.exact;
        const kind=FX.surfaceImpact.emit({hit,kind:impactKind(hit)},p.ray.direction,camera,{
          reduced,exit:!!out,pellet:p.type==='shotgun',compact:p.type==='pistol'||p.type==='smg',
          owner:impactOwner(obstacle.receiver),followMesh:false
        });
        if(!out){
          huntField.onStoneOrTree(obstacle,p.volley,p.type,p.damage*power);
          if(!p.volley.passSound){
            const cue=surfaceCue(hit,kind||impactKind(hit),true);
            sobolSound(cue,hit.point,.52);
            if(cue==='boardHit')p.volley.surfaceSound=true;
            p.volley.passSound=true;
          }
        }
        surfaces=true;
      }
      p.power=power;p.exit=exit;p.layers=layers;p.skip=skip;
      const t=p.tracer;
      const target=result.first.type==='boar'?result.liveHit.boar:null;
      const hit=!!corpse||result.first.type!=='none';
      // Visual only. Cap per volley, and never search behind the winning solid or corpse.
      let brushStart=Math.max(p.distance,p.nextBrush||0);
      while(brushStart<p.distance+travel&&(p.volley.brushed||0)<(reduced?1:3)){
        const leaf=environment.foliageContact(p.ray,brushStart,p.distance+travel-brushStart);
        if(!leaf)break;
        const wx=environment.weather();
        wx.cutFoliage(leaf.kind,leaf.point);
        FX.surfaceImpact.foliage(leaf.kind,leaf.point,p.ray.direction,reduced,wx.windSpeed());
        if(!p.volley.brushed)sobolSound(leaf.kind==='branch'?'sobolBark':'sobolCloth',leaf.point,.29);
        brushStart=p.nextBrush=leaf.distance+.85;
        p.volley.brushed=(p.volley.brushed||0)+1;surfaces=true;
      }
      shotSpray(p.ray,p.distance,travel);
      p.distance+=travel;
      p.ray.at(p.distance,pelletTip);
      if(corpse){
        corpse.distance=p.distance;
        pelletTip.copy(corpse.point);
        const light=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2||menu.prefs.reduced;
        FX.bulletBlood.emit(corpse.boar,corpse,p.ray,p.type,p.volley.id,light,true);
      }else if(hit){
        if(result.first.type==='obstacle'||result.first.type==='prop')surfaces=true;
        if(target)result.liveHit.hit.distance=p.distance;
        if(result.obstacle)result.obstacle.distance=p.distance;
        const point=resolveShot(result,p.ray,p.damage*power,p.start,p.critical,{
          weaponType:p.type,visualTracer:false,volley:p.volley
        });
        if(point)pelletTip.copy(point);
      }else{
        const k=1-THREE.MathUtils.smoothstep(p.distance,0,6);
        pelletTip.addScaledVector(p.volley.offset,k);
      }
      if(hit&&target&&!corpse&&p.volley.mod?.payload==='pierce')(p.passed??=new Set()).add(target);
      const pierce=target&&!corpse&&p.passed?.size<3;
      const done=(hit&&!pierce)||p.distance>=p.range-1e-8;
      if(p.type==='pistol'&&t&&!done&&!menu.prefs.reduced&&PERF.adaptiveLevel===0&&
          (SETTINGS.quality==='high'||SETTINGS.quality==='ultra')){
        const heat=environment.volumetric().heat;
        if(!heat.w){
          const uv=FX.shimmerPoint.copy(pelletTip).project(camera);
          if(uv.z>0&&uv.z<1)heat.set(.5+.5*uv.x,.5+.5*uv.y,.71+.05*Math.sin(p.distance),.024);
        }
      }
      if(t){
        t.dir.subVectors(pelletTip,p.tip);
        const length=t.dir.length(),shown=Math.min(t.trail,length);
        t.dir.normalize();
        t.mesh.position.copy(pelletTip).addScaledVector(t.dir,-shown*.5);
        if(shown>0)t.mesh.lookAt(pelletTip);
        t.mesh.scale.z=shown;
        if(done){
          t.flying=false;t.travel=t.distance=p.distance;t.justHit=true;
          t.start.copy(pelletTip).addScaledVector(t.dir,-p.distance);
          t.trail=shown;
        }
      }
      p.tip.copy(pelletTip);
      if(done){
        if(!target||corpse){
          if(p.type==='smg'&&p.volley.id>hunt.lastHit){hunt.streak=0;hunt.lastHit=p.volley.id;hunt.target=null;}
        }
        pellets.splice(pellets.indexOf(p),1);
      }
    },
    shouldStop:()=>gameOver||gamePaused
  });
  if(surfaces)FX.surfaceImpact.update(0,camera);
}

function doHit(rc,dmg,startPos,crit,opts={}){
  const range=opts.range||130;
  if(opts.weaponType==='pistol'||opts.weaponType==='smg'||opts.weaponType==='rifle'||opts.weaponType==='sniper'){
    // All projectiles of a bonus shot retain the original volley across slot changes.
    const volley=opts.volley??{headshot:false,id:P.shotCount,offset:startPos.clone().sub(rc.ray.origin)};
    launchPellet(rc.ray,startPos,dmg,crit,volley,opts.weaponType,opts.visualTracer!==false,range);
    return;
  }
  if(opts.weaponType==='crossbow'){
    launchArrow(rc.ray,startPos,dmg,crit,range,opts.volley);
    return;
  }
  const result=traceShot(rc,range,false,FX.bulletBlood.supports(opts.weaponType));
  if(FX.bulletBlood.supports(opts.weaponType)){
    const stop=Math.min(result.first.distance,result.obstacle?.distance??range);
    const contact=FX.bulletBlood.hitCorpse(boars,rc.ray,stop);
    if(contact){
      if(opts.visualTracer!==false)FX.tracer(startPos,contact.point,opts.weaponType);
      const light=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2||menu.prefs.reduced;
      FX.bulletBlood.emit(contact.boar,contact,rc.ray,opts.weaponType,P.shotCount,light,true);
      return;
    }
  }
  resolveShot(result,rc.ray,dmg,startPos,crit,opts);
}

function resolveShot(result,ray,dmg,startPos,crit,opts){
  const {first,obstacle,propHit,liveHit}=result;
  const hasBlast=Boolean(opts.explosionRadius&&opts.explosionDmg);
  const bullet=FX.bulletBlood.supports(opts.weaponType);
  const reduced=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2||menu.prefs.reduced;
  const v=opts.volley;
  const detonate=point=>{
    if(v?.shell){v.shell=false;explode(point);}
  };
  if(first.type==='obstacle'){
    const point=obstacle.point;
    if(obstacle.kind==='ground'||obstacle.kind==='tree')environment.weather().powder(point,hasBlast?18:5);
    huntField.onStoneOrTree(obstacle,v,opts.weaponType,dmg);
    const destroyed=hasBlast&&opts.weaponType==='bazooka'&&destroyScenery(obstacle,ray.direction);
    const soil=hasBlast&&opts.weaponType==='bazooka'&&obstacle.kind==='ground';
    const contact=soil||destroyed||obstacle.receiver?.ruin||(!bullet&&!hasBlast)?null:(obstacle.groundContact?{hit:obstacle.groundContact,kind:'ground'}:
      obstacle.exact?{hit:obstacle.exact,kind:impactKind(obstacle.exact)}:FX.surfaceImpact.find(ray,obstacle.receiver?.section||obstacle.receiver,obstacle.distance,opts.range||130));
    if(opts.visualTracer!==false)FX.tracer(startPos,contact?.hit.point||point,opts.weaponType);
    if(bullet||hasBlast){
      const kind=FX.surfaceImpact.emit(contact,ray.direction,camera,{reduced,blast:hasBlast,
        compact:opts.weaponType==='smg'||opts.weaponType==='pistol',sobol:opts.weaponType==='pistol',pellet:opts.weaponType==='shotgun',
        wet:environment.weather()?.wetnessAmount()>.40,owner:impactOwner(obstacle.receiver),followMesh:!!obstacle.receiver?.moving});
      const material=kind||contact?.kind;
      if(bullet&&material&&!v?.surfaceSound){
        if(v)v.surfaceSound=true;
        sobolSound(surfaceCue(contact.hit,material),contact.hit.point,.52);
      }
    }else if(opts.weaponType==='crossbow'){
      if(!reduced)FX.smoke(point,true,0,.24,.42);
    }else FX.impact(point,false);
    detonate(point);
    if(hasBlast)explode(point,opts.explosionRadius,opts.explosionDmg*0.8,opts.weaponType);
    return contact?.hit.point||point;
  }
  if(first.type==='prop'){
    const {hit,prop}=propHit;
    if(opts.visualTracer!==false)FX.tracer(startPos,hit.point,opts.weaponType);
    if(bullet||hasBlast)FX.surfaceImpact.emit({hit},ray.direction,camera,{reduced,blast:hasBlast,
      compact:opts.weaponType==='smg'||opts.weaponType==='pistol',sobol:opts.weaponType==='pistol',pellet:opts.weaponType==='shotgun',owner:prop.mesh});
    if(bullet&&!v?.surfaceSound){
      if(v)v.surfaceSound=true;
      sobolSound('drumHit',hit.point,.52);
    }
    damageProp(prop,dmg,hit.point,!bullet,hasBlast&&opts.weaponType==='bazooka');
    detonate(hit.point);
    if(hasBlast)explode(hit.point,opts.explosionRadius,opts.explosionDmg*0.75,opts.weaponType);
    return;
  }
  if(first.type==='boar'){
    const {hit:h,boar}=liveHit;
    const headshot=userDataUp(h.object,'hitZone')==='head'&&!hasBlast;
    const base=hasBlast&&opts.weaponType==='bazooka'?boar.hp:dmg*(headshot?1.8:1)*
      (v?.mod?.payload==='ap'&&boar.variantKey==='armored'?boar.variant.hp:1);
    const dealt=v&&!hasBlast?mastery.hit(hunt,boar,opts.weaponType,v,headshot,base,runSeconds,h.distance):base;
    const silent=opts.weaponType==='crossbow'&&hunt.owned.quiet&&boar.hp===boar.maxHp&&dealt>=boar.hp;
    if(silent)mastery.count(hunt,'quiet');
    else if(opts.weaponType==='crossbow'&&v&&hunt.quietShot===v.id)hunt.quietShot=null;
    const rocketDirection=hasBlast&&opts.weaponType==='bazooka'?ray.direction.clone():null;
    if(opts.visualTracer!==false)FX.tracer(startPos,h.point,opts.weaponType);
    boar.takeDmg(dealt,h.point,{headshot,weaponType:opts.weaponType||'unknown',rocketDirection,
      suppressed:v?.mod?.silent,silent:silent?(hunt.mastered.quiet?5:12):v?.mod?.silent?8:0},{hit:h,ray,id:v?.id});
    modRules.hit(boar,v?.mod,runSeconds);
    huntField.afterHit(boar,h.point,ray,v,dealt);
    if(headshot&&(opts.volley?!opts.volley.headshot:lastHeadshotShot!==P.shotCount)){
      if(opts.volley)opts.volley.headshot=true;
      else lastHeadshotShot=P.shotCount;
      P.headshots++;
      updateContract('headshot');
      addFeed(gameMessage('headshotFeed'));
    }
    if(headshot&&crit)showMsg(gameMessage('criticalHeadshot'),650);
    else if(headshot)showMsg(gameMessage('headshot'),520);
    else if(crit)showMsg(gameMessage('critical'),500);
    if(hasBlast)explode(h.point,opts.explosionRadius,opts.explosionDmg,opts.weaponType,boar,rocketDirection);
    else detonate(h.point);
    return;
  }

  if(opts.visualTracer!==false)FX.tracer(startPos,ray.at(first.distance,new THREE.Vector3()),opts.weaponType);
}

// Arrow meshes live outside actor hierarchies. They never enter hit tests, flash
// materials, corpse support bounds or disposal of shared first-person buffers.
const arrows=[];
const arrowDirection=new THREE.Vector3(),arrowTip=new THREE.Vector3();
const arrowForward=new THREE.Vector3(0,0,-1);
function releaseArrow(a){
  scene.remove(a.mesh);
  arrows.splice(arrows.indexOf(a),1);
}
function forgetArrows(root){
  for(let i=arrows.length-1;i>=0;i--)if(arrows[i].root===root)releaseArrow(arrows[i]);
}
function placeArrow(a,tip,direction,depth){
  // Origin of the Raven artwork is behind the tip, in the same game units as the view model.
  a.mesh.position.copy(tip).addScaledVector(direction,depth-.306*a.mesh.scale.z);
  a.mesh.quaternion.setFromUnitVectors(arrowForward,direction);
}
function launchArrow(ray,start,damage,critical,range,shot={}){
  const mesh=P.weapons[P.curWeapon].model.getObjectByName('ravenBolt').clone();
  // Keep the red vanes readable once the artwork leaves the close-up camera.
  mesh.scale.set(1.55,1.55,1.16);
  mesh.visible=true;mesh.name='flyingArrow';scene.add(mesh);
  const a={mesh,start:start.clone(),ray:ray.clone(),distance:0,range,damage,critical,shot,stuck:false,speed:P.weapons[P.curWeapon].boltSpeed??95};
  placeArrow(a,start,ray.direction,0);
  arrows.push(a);
}
function embedArrow(a,point,anchor,root,kind){
  const animal=kind==='boar';
  a.recoverable=kind==='tree'||animal;
  a.stuck=true;a.mesh.name='embeddedArrow';a.age=0;
  a.anchor=anchor;a.root=root;a.animal=animal;a.ground=kind==='ground';
  a.point=point.clone();a.axis=a.ray.direction.clone();
  if(anchor){
    anchor.updateWorldMatrix(true,false);
    anchor.worldToLocal(a.point);
    a.axis.transformDirection(new THREE.Matrix4().copy(anchor.matrixWorld).invert());
  }
  snd(animal?'ravenSoft':'ravenTap',Math.min(1,10/Math.max(1,a.distance)));
  updateEmbeddedArrow(a,0);
}
function updateEmbeddedArrow(a,dt){
  a.age+=dt;
  // Tree receivers are instance descriptors. Tree removal calls forgetArrows explicitly.
  if((a.root?.isObject3D&&(!a.root.parent||!a.root.visible))||(!a.animal&&a.age>90)){
    releaseArrow(a);return;
  }
  arrowTip.copy(a.point);arrowDirection.copy(a.axis);
  if(a.anchor){
    a.anchor.updateWorldMatrix(true,false);
    arrowTip.applyMatrix4(a.anchor.matrixWorld);
    arrowDirection.transformDirection(a.anchor.matrixWorld);
  }
  if(a.age<.38&&!menu.prefs.reduced){
    arrowDirection.y+=.072*Math.sin(a.age*72)*Math.exp(-a.age*13);
    arrowDirection.normalize();
  }
  placeArrow(a,arrowTip,arrowDirection,a.animal?.092:.055);
}
const arrowRay=new THREE.Raycaster();
const arrowFrame=[];
function advanceArrows(dt){
  if(!arrows.length)return;
  // An exploding prop can remove several attachments during this frame.
  arrowFrame.push(...arrows);
  for(const a of arrowFrame){
    if(!a.mesh.parent)continue;
    if(a.stuck){
      updateEmbeddedArrow(a,dt);
      if(a.mesh.parent&&a.recoverable&&a.shot.mod?.recover&&a.mesh.position.distanceToSquared(playerObj.position)<4&&
         (!a.animal||!boars.some(b=>b.mesh===a.root&&!b.dead))){
        const bow=P.weapons.find(w=>w.type==='crossbow'&&!w.assistanceOnly);
        if(bow){bow.totalAmmo++;a.shot.mod.recover=false;releaseArrow(a);addFeed(huntEnglish()?'Bolt recovered':'Стрела возвращена');updateHUD();}
      }
      continue;
    }
    const step=Math.min(a.speed*dt,a.range-a.distance);
    if(step<=0)continue;
    a.ray.at(a.distance,arrowRay.ray.origin);
    arrowRay.ray.direction.copy(a.ray.direction);
    arrowRay.far=step;
    const result=traceShot(arrowRay,step,true,true);
    const {first,obstacle,liveHit,propHit}=result;
    const corpse=FX.bulletBlood.hitCorpse(boars,arrowRay.ray,first.distance,true);
    shotSpray(a.ray,a.distance,corpse?.distance??first.distance,.76);
    a.distance+=corpse?.distance??first.distance;
    if(!corpse&&first.type==='none'){
      if(a.distance>=a.range){if(hunt.quietShot===a.shot.id)hunt.quietShot=null;releaseArrow(a);continue;}
      // Blend out the view-model offset while the scene ray travels to the next frame.
      const blend=1-THREE.MathUtils.smoothstep(a.distance,0,5);
      a.ray.at(a.distance,arrowTip).lerp(arrowDirection.copy(a.start).addScaledVector(a.ray.direction,a.distance),blend);
      placeArrow(a,arrowTip,a.ray.direction,0);
      continue;
    }
    // Delay the sound alert only until we know whether the arrow killed on contact.
    if((corpse||first.type!=='boar')&&hunt.quietShot===a.shot.id)hunt.quietShot=null;
    if(corpse||first.type==='boar'){
      const boar=corpse?.boar||liveHit.boar;
      const contact=corpse||FX.bulletBlood.arrowContact(boar,liveHit.hit,a.ray);
      embedArrow(a,contact.point,contact.anchor||boar.mesh,boar.mesh,'boar');
      if(corpse)continue;
      // Simulation can move or spawn an actor before the renderer updates matrixWorld.
  boar.mesh.updateWorldMatrix(true,false);
  const local=boar.mesh.worldToLocal(contact.point.clone());
      if(Math.abs(local.x)>.12)boar.arrowSide=Math.sign(local.x);
      liveHit.hit.point.copy(contact.point);
    }else if(first.type==='prop'){
      embedArrow(a,propHit.hit.point,propHit.prop.mesh,propHit.prop.mesh,'prop');
    }else{
      if(obstacle.receiver?.ruin){releaseArrow(a);continue;}
      const moving=obstacle.receiver?.moving?obstacle.receiver.group:null;
      const surface=obstacle.groundContact||FX.surfaceImpact.find(a.ray,obstacle.receiver?.section||obstacle.receiver,a.distance,a.range)?.hit;
      if(surface)obstacle.point.copy(surface.point);
      embedArrow(a,obstacle.point,moving,impactOwner(obstacle.receiver),obstacle.kind);
    }
    resolveShot(result,a.ray,a.damage,a.start,a.critical,{weaponType:'crossbow',visualTracer:false,volley:a.shot});
  }
  arrowFrame.length=0;
  while(arrows.length>28){
    const old=arrows.find(b=>b.stuck&&!b.animal)||arrows.find(b=>b.stuck);
    if(!old)break;
    releaseArrow(old);
  }
}

const modRay=new THREE.Raycaster();
function fireGrenade(){
  if(shopFootprint(playerObj.position.x,playerObj.position.z))return false;
  camera.updateWorldMatrix(true,false);modRay.setFromCamera(_screenCenter,camera);
  const position=modRay.ray.origin.clone(),direction=modRay.ray.direction.clone();
  rockets.push({grenade:true,age:0,position,start:position.clone(),direction,axis:direction.clone()});
  snd('rocketLaunch',.55);P.shotCount++;audio.startle();return true;
}
function updateWorkshopHud(active){
  const w=P.weapons[P.curWeapon];
  if(!active||!w||gpsRequested||climb){modView.hud('');return;}
  const en=huntEnglish(),key=menu.keyAction('KeyG')?(en?'MMB':'СКМ'):'G';
  let label='',laser=false,distance=0;
  if(w.accessory==='grenade')label=key+' · '+(en?'Grenades ':'Гранаты ')+hunt.grenades;
  if(w.type==='mine'&&(w.sensor==='remote'||deployables.some(d=>d.sensor==='remote'))){
    const count=deployables.filter(d=>d.sensor==='remote'&&!d.triggered&&d.age>=d.armTime&&!d.chainAt).length;
    label=key+' · '+(en?'Detonate ':'Подрыв ')+count;
  }
  if(P.aiming){
    if(w.perk==='focus'){
      const slow=mods.slow;
      label=slow.left?(en?'Slow · ':'Замедление · ')+slow.left.toFixed(1):
        slow.wait?(en?'Recovering · ':'Отдых · ')+Math.ceil(slow.wait):key+' · '+(en?'Hold breath':'Задержать дыхание');
    }
    laser=w.sight==='laser';
    if(laser||w.accessory==='rangefinder'||w.guidance==='homing'){
      camera.updateWorldMatrix(true,false);modRay.setFromCamera(_screenCenter,camera);
      const far=modRay.far=w.guidance==='homing'?ROCKET_RANGE:130;
      const result=traceShot(modRay,far,true);
      distance=result.first.distance;
      const target=result.first.type==='boar'?result.liveHit.boar:null;
      if(w.guidance==='homing'&&target)label=en?'TARGET LOCKED':'ЦЕЛЬ ЗАХВАЧЕНА';
      if(w.accessory==='rangefinder'){
        const data=(distance<far?Math.round(distance):'>'+far)+(en?' m':' м')+(target?' · '+Math.ceil(target.hp)+' HP':'');
        label=label?data+'  /  '+label:data;
      }
    }
  }
  modView.hud(label,laser?modRay.ray:null,distance);
}
function launchRocket(aim,muzzle,damage,critical,radius,blastDamage,model,owner){
  const {first,liveHit}=traceShot(aim,ROCKET_RANGE,true,false,false,true);
  const target=aim.ray.at(first.distance,new THREE.Vector3());
  // Use the distant viewing direction for contacts closer than the view model.
  const spaceForMuzzle=first.distance>=2.2;
  const poseTarget=spaceForMuzzle?target:aim.ray.at(4,new THREE.Vector3());
  muzzle=model?.alignRocketShot?.(poseTarget)||muzzle;
  // The lowered art can put the muzzle behind an obstacle beside the center ray.
  const offset=muzzle.clone().sub(aim.ray.origin);
  const muzzleDistance=offset.length();
  let start=aim.ray.origin;
  if(spaceForMuzzle&&muzzleDistance>0&&offset.dot(aim.ray.direction)<first.distance){
    const muzzleRay=new THREE.Raycaster(start,offset.divideScalar(muzzleDistance),0,muzzleDistance);
    if(traceShot(muzzleRay,muzzleDistance,true).first.type==='none')start=muzzle;
  }
  const direction=target.clone().sub(start).normalize();
  if(direction.lengthSq()===0)direction.copy(aim.ray.direction);
  if(start===muzzle){
    FX.flash(start,true,'bazooka',direction);
    if(!menu.prefs.reduced)FX.blast.kick(start,direction);
    if(!menu.prefs.reduced)FX.smoke(start.clone().addScaledVector(direction,.19),false,.55,.67,.67);
  }
  const lock=first.type==='boar'?liveHit.boar:null;
  spawnRocket(start,direction,owner?.guidance,lock,owner,false,damage,critical,radius,blastDamage);
}
function spawnRocket(start,direction,guide,lock,owner,mini=true,damage=150,critical=false,radius=4,blastDamage=255){
  const mesh=FX.rocketModels.find(model=>!model.visible);
  const plume=mesh?.getObjectByName('plume');
  if(mesh){
    mesh.position.copy(start);mesh.lookAt(start.clone().add(direction));mesh.scale.setScalar(mini?.5:1);mesh.visible=true;
    plume.scale.set(1,1,.22);
    const ember=mesh.getObjectByName('hot-nozzle');ember.scale.setScalar(.29);ember.material.opacity=1;
  }
  rockets.push({start:start.clone(),position:start.clone(),axis:direction.clone(),direction,mesh,plume,
    ember:mesh?.getObjectByName('hot-nozzle'),age:0,remaining:ROCKET_RANGE,smokeIn:.78,nextHum:.08,
    guide,lock,owner,mini,payload:mini?null:owner?.payload,travel:0,
    damage,critical,options:{weaponType:mini?'subrocket':'bazooka',visualTracer:false,explosionRadius:radius,explosionDmg:blastDamage}});
}

function impactOwner(receiver){
  return receiver?.site?.mesh||receiver?.group||receiver||null;
}
function destroyScenery(obstacle,direction){
  const r=obstacle.receiver;
  if(!r)return false;
  if(r.ruin){r.ruin.strike(obstacle.point);return true;}
  if(r.timber)return environment.strikeTimber(r,obstacle.point,direction,FX.blast);
  const site=r.site;
  let kind,owner=impactOwner(r),centre=obstacle.point;
  if(site){
    const i=shops.indexOf(site);if(i<0)return false;
    if(site.warned)clearKeeperWarning();
    site.defense.dispose();
    shops.splice(i,1);
    updateGuardStatus();
    for(let j=shopWalls.length-1;j>=0;j--)if(shopWalls[j].impact.site===site)shopWalls.splice(j,1);
    scene.remove(site.mesh);
    audio.setIndoor(false);
    site.collapse.start(site.door,obstacle.point,menu.prefs.reduced,shopWalls,FX);
    scene.add(site.collapse.root);FX.ruins.push(site.collapse);
    if(shopLightSite===site){shopLightSite=null;shopInteriorLight.visible=false;}
    if(navigatorTarget===site.id)navigatorTarget=0;
    if(!shops.length)gpsCamp=0;
    updateNavigator();updateShopInteraction();
    kind='building';centre=site.mesh.position;
  }else if(obstacle.kind==='tree'){
    const i=_treeColliders.findIndex(c=>c.impact===r);if(i<0)return false;
    const tree=_treeColliders[i];
    environment.weather().powder({x:tree.x,y:environment.groundHeight(tree.x,tree.z)+4,z:tree.z},22);
    if(!environment.fellTree(tree,obstacle.point,direction,FX.blast,isBlocked,hunt.owned.timber?huntField.treeFall:null)){
      const {x,z}=_treeColliders.splice(i,1)[0];
      _treeGrid.remove(x,z);
    }
    kind='tree';
  }else if(r.group?.userData.breakable){
    if(r.group.parent!==scene)return false;
    if(r.group.userData.field==='tower')sobolSound('collapse',r.group.position,1);
    for(let i=structureBoxes.length-1;i>=0;i--)
      if(structureBoxes[i].impact?.group===r.group)structureBoxes.splice(i,1);
    if(lookout?.g===r.group){lookout=null;climb=null;P.onGround=false;P.vel.y=0;clearSledFocus();}
    scene.remove(r.group);environment.field().remove(r.group,obstacle.point,direction,menu.prefs.reduced);
  }else if(obstacle.exact&&r.mesh){
    const index=structureBoxes.findIndex(c=>c.impact?.mesh===r.mesh&&c.impact.index===r.index);
    if(index>=0)owner=impactOwner(structureBoxes.splice(index,1)[0].impact);
    environment.removeInstance(r.mesh,r.index);kind='stone';
  }else return false;
  FX.surfaceImpact.forget(owner);forgetArrows(owner);
  if(kind==='stone')FX.blast.wreck(centre,kind);
  return true;
}
function advanceRockets(dt){
  for(let i=rockets.length-1;i>=0;i--){
    const rocket=rockets[i];
    if(dt<=0)continue;
    if(rocket.grenade){
      rocket.age+=dt;
      rocketNext.copy(rocket.start).addScaledVector(rocket.axis,49*rocket.age);
      rocketNext.y-=4.905*rocket.age**2;
      rocketDelta.subVectors(rocketNext,rocket.position);
      const step=rocketDelta.length();
      rocketRay.set(rocket.position,rocketDelta.normalize());rocketRay.far=step;
      const contact=traceShot(rocketRay,step,true);
      rocketRay.ray.at(contact.first.distance,rocketNext);
      FX.tracer(rocket.position,rocketNext,'rifle');
      rocket.position.copy(rocketNext);
      if(contact.first.type!=='none'||rocket.age>=3){
        rockets.splice(i,1);explode(rocket.position,5,360,'rifle');
      }
      continue;
    }
    const age=rocket.age=Math.min(rocketLifetime,rocket.age+dt);
    const travel=rocketTravel(age);
    const split=rocket.payload==='cluster'&&travel>=12,advance=split?12:travel;
    if(!mods.steer(rocket,dt,advance,camera,rocketNext)){
      rocketNext.copy(rocket.start).addScaledVector(rocket.axis,advance);
      rocketNext.y-=rocketDrop(age);
    }
    rocketDelta.subVectors(rocketNext,rocket.position);
    const step=rocketDelta.length();
    if(step>0)rocket.direction.copy(rocketDelta).divideScalar(step);
    rocketRay.set(rocket.position,rocket.direction);
    rocketRay.far=step;
    const hit=traceShot(rocketRay,step,true,true,false,true);
    const distance=hit.first.distance;
    const lightFX=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2||menu.prefs.reduced;
    const burn=1-THREE.MathUtils.smoothstep(age,.65,2.7);
    // At peak speed the high quality trail fits the shared smoke pool.
    const spacing=lightFX?5:SETTINGS.quality==='medium'?3.75:2.86;
    for(;rocket.smokeIn<distance;rocket.smokeIn+=travel<18?spacing*.52:spacing){
      const point=rocketRay.ray.at(rocket.smokeIn,new THREE.Vector3());
      const t=ROCKET_RANGE-rocket.remaining+rocket.smokeIn;
      const puff=FX.smoke(point,false,t*2.39,.38+Math.min(1,t/22)*.86,(lightFX?.43:.71)*(.28+.72*burn),true);
      if(puff){
        puff.mesh.scale.multiplyScalar(1.5+Math.min(1,t/40));
        (puff.heading??=new THREE.Vector3()).copy(rocket.direction);
        puff.streak=spacing*(t<18?1.6:3.1);puff.phase=t*.73;
        puff.velocity.x=.32+.27*Math.sin(t*.72);
        puff.velocity.y=.33+.22*Math.cos(t*1.14);
        puff.velocity.z+=.24*Math.sin(t*.98);
      }
    }
    rocket.smokeIn-=distance;
    shotSpray(rocketRay.ray,0,distance,1.52);
    rocket.position.addScaledVector(rocket.direction,distance);
    rocket.remaining=ROCKET_RANGE-travel;
    if(split&&hit.first.type==='none'){
      if(rocket.mesh)rocket.mesh.visible=false;
      rockets.splice(i,1);mods.split(rocket,spawnRocket);continue;
    }
    if(hit.first.type==='none'&&rocket.remaining>0){
      if(rocket.mesh){
        rocket.mesh.position.copy(rocket.position);
        rocket.mesh.lookAt(rocketNext.copy(rocket.position).add(rocket.direction));
        const flicker=lightFX?1:1+.105*Math.sin(age*69)+.065*Math.sin(age*97);
        const dia=1+Math.min(1.7,travel*.024);
        rocket.plume.scale.set(dia,dia,(.12+1.35*burn)*Math.min(1,.22+travel*.35)*flicker);
        // Keep a small angular glow instead of scaling up the projectile or drawing over walls.
        const eye=camera.getWorldPosition(rocketNext).distanceTo(rocket.position);
        rocket.ember.scale.setScalar((.32+Math.min(10,eye*.034))*(.67+.33*burn)*flicker);
        rocket.ember.material.opacity=(.82+.18*burn)*(1-THREE.MathUtils.smoothstep(age,rocketLifetime-.4,rocketLifetime));
      }
      if(age>=rocket.nextHum){
        const pan=camera.worldToLocal(rocket.position.clone()).normalize().x;
        if(rocket.nextHum===.08)audio.play('jet',.72,pan);
        audio.play('gromFlight',.35*(.2+.8*burn)/(1+travel*.024),pan);
        rocket.nextHum=age+.29;
      }
      continue;
    }
    if(rocket.mesh)rocket.mesh.visible=false;
    rockets.splice(i,1);
    if(hit.first.type==='none'){
      if(!menu.prefs.reduced)FX.rocketBurst(rocket.position);
      FX.smoke(rocket.position,false,0,3,.85);
      continue;
    }
    resolveShot(hit,rocketRay.ray,rocket.damage,rocket.position,rocket.critical,rocket.options);
    const ground=hit.first.type==='obstacle'&&hit.obstacle?.kind==='ground';
    const floor=environment.groundHeight(rocket.position.x,rocket.position.z);
    if(rocket.payload==='napalm')mods.napalm(new THREE.Vector3(rocket.position.x,floor,rocket.position.z));
    if(rocket.mini)continue;
    const radius=environment.scorchGround(rocket.position.x,rocket.position.z,rocket.position.y-floor,ground);
    if(ground){
      // Damage was resolved at the original impact. Fit the fire and nearby
      // items to the excavated surface before drawing the first frame.
      const {x,z}=rocket.position;
      rocket.position.y=environment.groundHeight(x,z);
      updateCraterMarks(x,z,radius);
      for(const item of pickups){
        const p=item.mesh.position;
        if((p.x-x)**2+(p.z-z)**2>radius*radius)continue;
        const h=environment.groundHeight(p.x,p.z);
        p.y+=h-item.supportY;item.supportY=h;
      }
      for(const d of deployables){
        const p=d.mesh.position;
        if((p.x-x)**2+(p.z-z)**2>(radius+.72)**2)continue;
        p.y=environment.groundHeight(p.x,p.z)+.012;
        fitSled(d.mesh,p,d.type,d.mesh.userData.fieldHeading);
      }
    }
    const puff=rocket.position.clone();
    puff.y+=.23;
    if(!menu.prefs.reduced)FX.rocketBurst(puff);
    const rank=lightFX?0:SETTINGS.quality==='ultra'?3:SETTINGS.quality==='high'?2:1;
    const tree=hit.first.type==='obstacle'&&hit.obstacle.kind==='tree';
    // Shop and animal fires are anchored to their moving fragments.
    let fire=null;
    if(ground){
      if(Math.max(Math.abs(rocket.position.x),Math.abs(rocket.position.z))<=CFG.worldSize/2||floor>(environment.weather().winter?ICE_LEVEL:SEA_LEVEL))fire=rocket.position;
    }
    else if(!tree&&hit.first.type!=='boar'&&!hit.obstacle?.receiver?.site&&!hit.obstacle?.receiver?.ruin){
      puff.y=floor+1;
      const down=new THREE.Ray(puff,new THREE.Vector3(0,-1,0));
      const hitGround=environment.groundHitDistance(down,2,true);
      if(hitGround)fire=hitGround.point;
    }
    FX.blast.burst(rocket.position,ground,rank,tree,false,fire);
    snd('rocketImpact',.30+.70*(rocket.remaining/ROCKET_RANGE));
    if(gameOver||gamePaused)break;
  }
}

function explode(pos,radius=2.5,baseDmg=80,weaponType='explosive',directTarget=null,rocketDirection=null){
  boars.forEach(b=>{
    if(!b.dead&&!b.dying&&!b.removed){
      const d=b.mesh.position.distanceTo(pos);
      if(d<radius)b.takeDmg(blastFalloff(baseDmg,d,radius),pos,
        {weaponType,rocketDirection:b===directTarget?rocketDirection:null});
    }
  });
  if(weaponType==='explosive')FX.upgradeImpact(pos);
  else FX.explosion(pos,Boolean(rocketDirection),weaponType==='bazooka');
}

// ===== RELOAD =====
function updateReloadBar(w){
  if(!DOM.reloadWrap||!DOM.reloadFill)return;
  document.body.classList.toggle('sobol-reload',w?.type==='pistol'&&!!(w.reloading||w.visualReloadLeft>0));
  const swapping=w?.type==='bazooka'&&w.visualReloadLeft>0;
  const visible=!gpsRequested&&Boolean((w?.reloading&&!w.deployable)||swapping),pct=swapping?100*(1-w.visualReloadLeft/visualDuration(w)):visible?reloadProgress(w):0;
  if(HUD_LAST.reloadVisible!==visible){DOM.reloadWrap.style.display=visible?'flex':'none';HUD_LAST.reloadVisible=visible;}
  if(HUD_LAST.reloadPct!==pct){DOM.reloadFill.style.transition='none';DOM.reloadFill.style.width=pct+'%';HUD_LAST.reloadPct=pct;}
}
function hasVisualMagazine(w){
  return w?.type==='pistol'||w?.type==='smg'||w?.type==='shotgun'||w?.type==='rifle'||w?.type==='sniper';
}
function visualDuration(w){
  return w.type==='crossbow'?RAVEN_VISUAL_RELOAD:w.type==='bazooka'?1/w.rof:w.visualDuration;
}
function updateReloads(dt){
  let changed=false;
  P.weapons.forEach(w=>{
    if(w.melee)return;
    const raven=w.type==='crossbow';
    const magazine=hasVisualMagazine(w),grom=w.type==='bazooka';
    const before=w.reloading?reloadProgress(w):(magazine||grom)&&w.visualReloadLeft>0?100*(1-w.visualReloadLeft/visualDuration(w)):100;
    const state=stepReloadFrame(w,dt);
    if(raven&&before<82&&(state.completed||reloadProgress(w)>=82)&&w===P.weapons[P.curWeapon])
      snd('ravenSeat');
    if(state.completed){
      changed=true;
      if(w.perk==='rain'){w.rainUntil=runSeconds+2;w.rainShots=0;}
    }
    if(w.visualReloadLeft>0){
      w.visualReloadLeft=Math.max(0,w.visualReloadLeft-dt);
      if(w===P.weapons[P.curWeapon]&&(freeAmmo(w)||w.curAmmo>0)){
        const seat=.18*RAVEN_VISUAL_RELOAD;
        if(raven&&w.visualReloadLeft<=seat&&w.visualReloadLeft+dt>seat)snd('ravenSeat');
      }
    }
    if(grom){
      const selected=w===P.weapons[P.curWeapon];
      if(selected&&before<100){
        const after=w.reloading?reloadProgress(w):w.visualReloadLeft>0?100*(1-w.visualReloadLeft/visualDuration(w)):100;
        for(const cue of reloadCueNames(w.type,before,after))snd(cue);
      }
      if(w.readyPending&&!w.reloading&&!w.visualReloadLeft&&performance.now()-w.lastShot>=1000/w.rof){
        w.readyPending=false;
        if(selected&&(freeAmmo(w)||w.curAmmo>0))snd('rocketReady');
      }
    }
    if(magazine&&before<100&&w===P.weapons[P.curWeapon]){
      const after=w.reloading?reloadProgress(w):w.visualReloadLeft>0?100*(1-w.visualReloadLeft/visualDuration(w)):100;
      for(const cue of reloadCueNames(w.type,before,after,w.emptyReload))
        snd(w.type==='sniper'&&cue==='rifleRelease'?'sniperRelease':cue);
    }
  });
  const cur=P.weapons[P.curWeapon];
  updateReloadBar(cur);
  if(changed)updateHUD();
}
function startReload(w,automatic=false){
  if(w?.melee)return false;
  if(freeAmmo(w)){
    if(!hasVisualMagazine(w)||w.visualReloadLeft>0)return false;
    w.visualShots=0;w.visualDuration=Math.max(.05,w.reload*P.reloadMult);
    w.visualReloadLeft=w.visualDuration;w.emptyReload=automatic;
    w.model?.endInspect?.();snd(w.type==='pistol'?'sobolLeather':'egerCloth');return true;
  }
  if(!beginReloadState(w,P.reloadMult))return false;
  if(w.type==='bazooka'){w.readyPending=true;w.model?.endInspect?.();}
  if(hasVisualMagazine(w)){
    w.emptyReload=w.curAmmo===0;w.model?.endInspect?.();snd(w.type==='pistol'?'sobolLeather':'egerCloth');
  }
  if(w.visualReloadLeft)w.visualReloadLeft=0;
  if(automatic&&!w.deployable&&w===P.weapons[P.curWeapon])addFeed(gameMessage('autoReload'),900);
  updateReloadBar(P.weapons[P.curWeapon]);updateHUD();return true;
}
function reload(){if(!gpsRequested)startReload(P.weapons[P.curWeapon],false);}

// ===== TRAPS AND MINES =====
function countDeployables(type){let count=0;for(const d of deployables)if(d.type===type&&!d.removed)count++;return count;}
// The preview and the accepted click use this same point and occupancy test.
const sledForward=new THREE.Vector3(),sledPoint=new THREE.Vector3();
const sledHint=document.getElementById('sled-hint');
let sledPreview=null,sledHold=null,sledSerial=0;
let krotPreview=null,krotSerial=0,krotField=null;
function getKrotField(){return krotField??=ForestHunter.assets.krotField(THREE,scene);}
const settlingSleds=[];
// The three lobes extend .676 from the centre at field scale. Include tilt and edge clearance.
const KROT_CLEARANCE=.72;
function sledPlacement(type=P.weapons[P.curWeapon]?.type){
  if(lookout)return 'sledBlocked';
  camera.getWorldDirection(sledForward);sledForward.y=0;
  if(sledForward.lengthSq()<.01)sledForward.set(0,0,-1).applyQuaternion(playerObj.quaternion);
  const from=playerObj.position;
  sledPoint.copy(from).addScaledVector(sledForward.normalize(),2.35);
  const {x,z}=sledPoint;
  sledPoint.y=environment.groundHeight(x,z)+.012;
  const limit=CFG.worldSize/2-2;
  if(Math.max(Math.abs(x),Math.abs(z))>limit)return 'sledBlocked';
  if(shopFootprint(from.x,from.z)||shopFootprint(x,z))return 'sledShop';
  const mine=type==='mine';
  const radius=mine?KROT_CLEARANCE:.45;
  if(stashField?.taken(sledPoint,radius))return 'sledBlocked';
  if(environment.field().onBoards(sledPoint,radius)||isBlocked(sledPoint,radius)||solidSweepFraction(from.x,from.z,x-from.x,z-from.z,0,limit)<1)return 'sledBlocked';
  if(mine&&environment.overlapsScenery(sledPoint,KROT_CLEARANCE,.28))return 'sledBlocked';
  if(deployables.some(d=>!d.removed&&horizontalDistanceSq(d.mesh.position,sledPoint)<2.25))return 'sledSpace';
  return '';
}
function fitSled(mesh,point,type='trap',heading=playerObj.rotation.y){
  const {x,z}=point,h=environment.groundHeight,r=.36;
  const up=new THREE.Vector3(h(x-r,z)-h(x+r,z),2*r,h(x,z-r)-h(x,z+r)).normalize();
  mesh.position.copy(point);
  if(type==='mine'){
    // A crease between terrain triangles can rise above the tangent under a corner.
    // Keep the original resting height on planar ground and lift only by the shortfall.
    let y=point.y+.008;
    for(let i=0;i<24;i++){
      const angle=i*Math.PI/12,dx=.68*Math.cos(angle),dz=.68*Math.sin(angle);
      const slope=(up.x*dx+up.z*dz)/up.y;
      y=Math.max(y,h(x+dx,z+dz)+slope+.008,h(x+dx/2,z+dz/2)+slope/2+.008);
    }
    mesh.position.y=y;
  }
  mesh.quaternion.setFromUnitVectors(THREE.Object3D.DefaultUp,up);
  mesh.userData.fieldHeading=heading;mesh.rotateY(heading);
}
function makeSledGuide(){
  const ring=new THREE.Group(),paint=new THREE.MeshBasicMaterial({color:0xfab74e,transparent:true,
    opacity:.88,depthWrite:false,side:THREE.DoubleSide,toneMapped:false});
  for(let i=0;i<4;i++){
    const arc=new THREE.Mesh(new THREE.RingGeometry(.505,.532,14,1,i*Math.PI/2-.35,.7),paint);
    arc.rotation.x=-Math.PI/2;ring.add(arc);
  }
  for(const angle of [-.785,.785]){
    const slash=new THREE.Mesh(new THREE.BoxGeometry(.61,.009,.038),paint);
    slash.rotation.y=angle;ring.add(slash);
  }
  scene.add(ring);return ring;
}
function clearSledFocus(){
  sledHold=null;
  stashField?.showHint(null);
  if(sledHint)sledHint.hidden=true;
  if(sledPreview)sledPreview.visible=false;
  if(krotPreview)krotPreview.visible=false;
}
const sledEye=new THREE.Vector3(),sledLook=new THREE.Vector3(),sledTo=new THREE.Vector3();
function focusedSled(type='trap'){
  if(!deployables.length||gpsRequested||gpsAmount>.1)return null;
  camera.getWorldPosition(sledEye);camera.getWorldDirection(sledLook);
  let nearest=null,best=.55**2;
  for(const d of deployables){
    if(d.type!==type||d.removed||d.age<d.armTime)continue;
    const pos=d.mesh.position;
    sledTo.copy(pos).sub(sledEye);sledTo.y+=.10;
    const depth=sledTo.dot(sledLook),r2=sledTo.lengthSq();
    if(depth<=0||r2>3.45**2)continue;
    const off=r2-depth*depth;
    if(off>=best||solidSweepFraction(sledEye.x,sledEye.z,sledTo.x,sledTo.z,0,CFG.worldSize/2-2)<1)continue;
    best=off;nearest=d;
  }
  return nearest;
}
function beginSledReturn(){
  const d=focusedSled();
  if(d&&!d.triggered&&!d.used)sledHold={d,elapsed:0};
}
// The ladder uses the existing interaction key and hint. Ground actors continue
// to use terrain height, even when the hunter occupies the platform above them.
let lookout=null,climb=null;
const ladderExit=new THREE.Vector3();
let drinkReadyAt=0;
function nearbyWell(){
  if(!P.onGround||climb||lookout||gpsRequested||gpsAmount>.1)return null;
  const p=playerObj.position;
  return environment.field().atWell(p.x,p.z,2.28);
}
function drinkWater(){
  if(runSeconds<drinkReadyAt)return;
  const gained=Math.min(20,P.maxHp-P.hp);
  if(gained<=0){showMsg(gameMessage('healthFull'),1200);return;}
  P.hp+=gained;drinkReadyAt=runSeconds+180;
  snd('well',.72);snd('drink');updateHUD();showMsg(huntText('Вода  +','Water  +')+Math.round(gained)+huntText(' здоровья',' HP'),1600);
}
function drinkHint(){
  const wait=Math.ceil(drinkReadyAt-runSeconds);
  if(wait>0)return huntText('Снова пить через ','Drink again in ')+Math.floor(wait/60)+':'+String(wait%60).padStart(2,'0');
  return shopInteractKey().replace('Key','')+huntText('  ·  Выпить воды','  ·  Drink water');
}
function nearbyLadder(){
  if(gpsRequested||gpsAmount>.1)return null;
  if(lookout)return lookout;
  if(!P.onGround)return null;
  const p=playerObj.position;
  for(const t of environment.field().towers){
    if(!t.g.parent||!t.hp||(p.x-t.entry[0])**2+(p.z-t.entry[1])**2>=1.38**2)continue;
    const dx=p.x-t.g.position.x,dz=p.z-t.g.position.z,a=t.g.rotation.y;
    if(dx*Math.sin(a)+dz*Math.cos(a)>2.28&&Math.abs(dx*Math.cos(a)-dz*Math.sin(a))<1.12)return t;
  }
  return null;
}
function ladderLanding(t){
  const [x,z]=t.entry,a=t.g.rotation.y;
  for(const offset of [0,.83,1.66]){
    ladderExit.set(x+offset*Math.sin(a),0,z+offset*Math.cos(a));
    ladderExit.y=walkSurfaceHeight(ladderExit.x,ladderExit.z)+CFG.playerHeight;
    if(!isBlocked(ladderExit,.16)&&!boars.some(b=>boarContactGap(b,ladderExit,b.mesh.rotation.y)<0))return true;
  }
  return false;
}
function useLadder(t){
  if(climb)return;
  const down=!!lookout;
  if(down&&!ladderLanding(t))return;
  const bottom=down?ladderExit.clone():playerObj.position.clone();
  const top=down?playerObj.position.clone():t.g.position.clone();
  if(!down)top.y+=t.deck+CFG.playerHeight;
  const a=t.g.rotation.y;
  // Clear the platform edge before crossing it in either direction.
  const ledge=top.clone().set(t.g.position.x+1.236*Math.sin(a),top.y,t.g.position.z+1.236*Math.cos(a));
  const foot=bottom.clone().set(t.entry[0],bottom.y,t.entry[1]);
  climb={t,bottom,top,ledge,foot,down,time:0,duration:menu.prefs.reduced?.32:1.36};
  lookout=t;
  cancelSword(P.weapons[P.curWeapon]);
  jumpQueued=false;resetTrigger();P.vel.set(0,0,0);P.knockback=null;
  P.descentActor=null;P.onGround=false;clearSledFocus();
}
function advanceLadder(dt){
  const c=climb,p=playerObj.position;
  const old=c.time;c.time=Math.min(1,c.time+dt/c.duration);
  const u=c.down?1-c.time:c.time;
  if(u<.13)p.lerpVectors(c.bottom,c.foot,u/.13);
  else if(u<.77)p.lerpVectors(c.foot,c.ledge,(u-.13)/.64);
  else p.lerpVectors(c.ledge,c.top,(u-.77)/.23);
  const rungs=menu.prefs.reduced?1:4;
  if(Math.floor(old*rungs)!==Math.floor(c.time*rungs))snd('ladder',.75);
  if(c.time<1)return;
  if(c.down){
    // Re-check the landing. An animal may have walked under the ladder.
    if(!ladderLanding(c.t)){c.down=false;c.time=0;return;}
    p.copy(ladderExit);lookout=null;
  }
  climb=null;P.onGround=true;P.vel.set(0,0,0);P.stepTimer=0;
}
function focusedCache(){
  if(!stashField||climb||lookout||!P.onGround||gamePaused||gameOver||shopOpen)return null;
  const s=stashField.focus();
  return s&&!shopInteraction()&&!focusedSled()&&!focusedSled('mine')?s:null;
}
function updateSledFocus(dt){
  const w=P.weapons[P.curWeapon],mine=w?.type==='mine',selected=mine||w?.type==='trap';
  if(sledPreview)sledPreview.visible=false;
  if(krotPreview)krotPreview.visible=false;
  const cache=focusedCache();
  stashField.showHint(cache,shopInteractKey().replace('Key',''));
  if(cache){sledHold=null;sledHint.hidden=true;return;}
  const ladder=nearbyLadder(),well=ladder?null:nearbyWell();
  if(climb){clearSledFocus();return;}
  if(!well&&!ladder&&!selected&&!deployables.length&&!sledHold&&!sledPreview?.visible&&sledHint?.hidden)return;
  if((!well&&!ladder&&!selected&&!deployables.length)||gamePaused||gameOver||shopOpen||gpsRequested||shopInteraction()){
    clearSledFocus();return;
  }
  const d=focusedSled();
  const fieldItem=d?null:focusedSled('mine');
  if(sledHold&&(d!==sledHold.d||d.triggered))sledHold=null;
  let label='',blocked=false;
  if(d){
    if(sledHold){
      sledHold.elapsed+=dt;
      if(sledHold.elapsed>=.6-1e-8){
        // This runs AFTER contact and expiry. A free placement never creates inventory.
        ForestHunter.weapons.returnSled(P.weapons.find(item=>item.type==='trap'),d.paid);
        removeDeployable(d);clearSledFocus();snd('sobolLeather',.7);
        addFeed(gameMessage('sledTaken',{id:d.id}));return;
      }
      const pct=Math.floor(sledHold.elapsed/.6*100);
      sledHint.style.setProperty('--held',pct+'%');
      label=gameText('sledBusy',{id:d.id,pct});
    }else if(d.triggered)label=gameText(d.caughtBoar.isBoss?'sledBoss':'sledBoar',{id:d.id});
    else if(d.used)label=(huntEnglish()?'Remaining catches: ':'Осталось поимок: ')+d.uses;
    else label=gameText(unlimitedArsenalActive&&d.paid===false?'sledPermanent':'sledReady',{id:d.id,key:shopInteractKey().replace('Key',''),seconds:Math.ceil((d.lifetime??CFG.deployableLifetime)-d.age)});
  }else if(fieldItem){
    label=gameText('mineReady',{id:fieldItem.id});
  }else if(well){
    label=drinkHint();
  }else if(ladder){
    blocked=!!lookout&&!ladderLanding(ladder);
    const action=lookout?huntText('Спуститься','Climb down'):huntText('Подняться на вышку','Climb lookout');
    label=blocked?huntText('Спуск занят','Landing blocked'):shopInteractKey().replace('Key','')+'  ·  '+action;
    if(lookout||ladder.hp<100)label+=huntText('  ·  Прочность ','  ·  Integrity ')+ladder.hp+'%';
    blocked||=ladder.hp<=40;
  }else if(selected&&!w.reloading&&!w.model.userData.pose.inspect&&((mine?w.krotAge:w.sledAge)??2)>.72){
    const reason=sledPlacement(w.type);
    const empty=!unlimitedArsenalActive&&!w.curAmmo&&!w.totalAmmo;
    blocked=!!reason||empty;
    if(blocked&&camera.rotation.x<-.19)label=gameText(empty?(mine?'mineEmpty':'sledEmpty'):reason);
    if(!empty&&camera.rotation.x<-.09){
      if(mine&&!blocked){
        krotPreview??=getKrotField().guide();
        fitSled(krotPreview,sledPoint,'mine');krotPreview.position.y+=.02;krotPreview.visible=true;
      }else{
        if(!sledPreview)sledPreview=makeSledGuide();
        fitSled(sledPreview,sledPoint);sledPreview.position.y+=.028;sledPreview.visible=true;
        sledPreview.children[0].material.color.setHex(blocked?0xff653b:0xffbe52);
        sledPreview.children[4].visible=sledPreview.children[5].visible=blocked;
      }
    }
  }
  sledHint.hidden=!label;
  if(label){
    if(sledHint.textContent!==label)sledHint.textContent=label;
    sledHint.classList.toggle('blocked',blocked);sledHint.classList.toggle('busy',!!sledHold);
  }
}
function createSledMesh(){
  const root=new THREE.Group(),item=ForestHunter.assets.createSled(THREE);
  item.name='sledModel';item.scale.setScalar(2.85);
  const shade=new THREE.Mesh(new THREE.CircleGeometry(.476,36),new THREE.MeshBasicMaterial({
    color:0x160f08,opacity:.32,transparent:true,depthWrite:false}));
  shade.rotation.x=-Math.PI/2;
  const leaves=new THREE.Group();
  for(let i=0;i<6;i++){
    const leaf=new THREE.Mesh(new THREE.OctahedronGeometry(1),new THREE.MeshLambertMaterial({color:i%2?0x76511c:0x524521}));
    leaf.scale.set(.051,.006,.02);leaves.add(leaf);
  }
  leaves.visible=false;root.add(item,shade,leaves,ForestHunter.assets.distantSled(THREE));
  return root;
}
function animateSled(d){
  const [item,shade,leaves]=d.mesh.children,age=d.age,held=d.contact;
  const reduced=menu.prefs.reduced;
  item.visible=age>=.12;
  shade.visible=age>=.28;
  if(age<.12)return;
  const t=THREE.MathUtils.smoothstep(age,.12,.32);
  if(!d.landing&&d.from&&t<1){
    const source=d.from;
    source.updateWorldMatrix(true,false);d.mesh.updateMatrixWorld(true);
    d.landing=new THREE.Matrix4().copy(d.mesh.matrixWorld).invert().multiply(source.matrixWorld);
    d.start=new THREE.Vector3();d.orient=new THREE.Quaternion();
    d.landing.decompose(d.start,d.orient,new THREE.Vector3());
    d.from=null;
  }
  if(d.start&&t<1&&!reduced){
    item.position.copy(d.start).multiplyScalar(1-t);
    item.position.y+=.11*Math.sin(t*Math.PI);
    item.quaternion.copy(d.orient).slerp(sledNeutral,t);item.scale.setScalar(1+1.85*t);
  }else{
    item.position.set(0,0,0);item.quaternion.identity();item.scale.setScalar(2.85);
  }
  if(!d.landed&&age>=.30){
    d.landed=true;d.from=null;
    const p=d.mesh.position;d.restoreGrass=environment.pressGrass(p.x,p.z);
    sobolSound(d.wet>.4?'sledWet':'sledLand',p,.85);
  }
  const time=held?held.time:age-.30;
  leaves.visible=!reduced&&time>=0&&time<.43;
  if(leaves.visible)leaves.children.forEach((leaf,i)=>{
    const u=time/.43,a=i*2.39,r=.28+u*(.24+i*.04);
    leaf.position.set(r*Math.cos(a),.02+(held?.84:.43)*u*(1-u),r*Math.sin(a));
    leaf.rotation.set(u*5,a+u*3,u*8);
  });
  const fold=held ? .84*(reduced?1:THREE.MathUtils.smoothstep(time,0,.108)) : .105*(1-t);
  ForestHunter.assets.sledPose(item,fold,d.wet||0);
}
const sledNeutral=new THREE.Quaternion();
function finishSleds(dt){
  for(let i=settlingSleds.length-1;i>=0;i--){
    const entry=settlingSleds[i],t=Math.min(1,(entry.time+=dt)/.34);
    entry.mesh.position.y-=dt*t*1.35;
    ForestHunter.assets.sledPose(entry.mesh.children[0],.84*(1-t),entry.wet||0);
    if(t===1){scene.remove(entry.mesh);disposeObject3D(entry.mesh,true);settlingSleds.splice(i,1);}
  }
}
function placeSled(){
  const reason=sledPlacement('trap');
  if(reason){showMsg(gameMessage(reason),1200);return false;}
  const mesh=createSledMesh(),w=P.weapons[P.curWeapon];
  const id=++sledSerial;
  fitSled(mesh,sledPoint);
  const d={type:'trap',id,mesh,age:0,lifetime:w.lifetime??CFG.deployableLifetime,armTime:.4,removed:false,triggered:false,paid:!unlimitedArsenalActive,
    wet:environment.weather()?.wetnessAmount()||0,from:w.type==='trap'?w.model.sledBody:null};
  mods.place(w,d);animateSled(d);scene.add(mesh);deployables.push(d);
  if(w.type==='trap'){w.sledAge=0;w.sledAt=runSeconds;w.model.endInspect?.();}
  clearSledFocus();snd('armTrap',.85);addFeed(gameMessage('trapPlaced'));updateHUD();return true;
}
// Capture each supported step in actor space before and after the simulation tick.
function sampleSledFeet(b,before){
  const pos=b.mesh.position,yaw=b.mesh.rotation.y,s=b.mesh.scale.x;
  const c=Math.cos(yaw)*s,sn=Math.sin(yaw)*s;
  const feet=b.sledFeet??=Array.from({length:4},(_,index)=>({index}));
  for(const foot of feet){
    const i=foot.index,pose=b.visual?.feet?.[i];
    const x=pose?.x??(i%2?-.28:.28),z=pose?.z??(i<2?.509:-.361);
    foot.x=pos.x+c*x+sn*z;foot.z=pos.z+c*z-sn*x;foot.lift=pose?.lift||0;
    if(before||foot.px===undefined){foot.px=foot.x;foot.pz=foot.z;foot.prevLift=foot.lift;}
  }
  return feet;
}
function catchPose(boar,d,index){
  // Simulation can move or spawn an actor before the renderer updates matrixWorld.
  boar.mesh.updateWorldMatrix(true,false);
  const local=boar.mesh.worldToLocal(d.mesh.getWorldPosition(new THREE.Vector3()));
  const side=index%2?-1:1;
  const clamp=THREE.MathUtils.clamp;
  const offset=local.z-(index<2?.509:-.361);
  const reach=clamp(local.x-side*.28,-.16,.16);
  return {index,side,time:0,boss:boar.isBoss,step:clamp(offset,-.195,.195),
    reach,lift:clamp(local.y+.094/boar.mesh.scale.x,.026,.13)};
}
function buildDeployableMesh(type){
  return type==='trap'?createSledMesh():getKrotField().build();
}
function removeDeployable(d){
  if(!d||d.removed)return;d.removed=true;
  if(d.caughtBoar){if(d.caughtBoar.trappedBy===d)d.caughtBoar.trappedBy=null;d.caughtBoar=null;}
  d.restoreGrass?.();
  if(d.contact&&!menu.prefs.reduced){
    d.mesh.children[2].visible=false;
    settlingSleds.push({mesh:d.mesh,time:0,wet:d.wet});
  }else{scene.remove(d.mesh);disposeObject3D(d.mesh,true);}
  if(sledHold?.d===d)clearSledFocus();
  deployables=deployables.filter(x=>x!==d);updateHUD();
}
function placeDeployable(type){
  if(type==='trap')return placeSled();
  const reason=sledPlacement(type);
  if(reason){
    if(sledHint.hidden||sledHint.textContent!==gameText(reason))showMsg(gameMessage(reason),1300);
    return false;
  }
  const w=P.weapons[P.curWeapon],mesh=buildDeployableMesh(type);
  fitSled(mesh,sledPoint,type);
  const d={type,id:++krotSerial,mesh,age:0,armTime:w.armTime??1.05,removed:false,triggered:false,
    from:w.type==='mine'?w.model.krotBody:null};
  if(d.from){w.model.endInspect?.();w.krotAt=runSeconds;w.krotAge=0;}
  mods.place(w,d);getKrotField().animate(d,0,menu.prefs.reduced);
  scene.add(mesh);deployables.push(d);clearSledFocus();
  snd('plant',.85);addFeed(gameMessage('minePlaced',{id:d.id}));updateHUD();return true;
}
function triggerDeployable(d,boar,index=0,airburst=false){
  if(!d||d.triggered||d.removed||(boar&&!modRules.alive(boar))||(d.type==='trap'&&(!boar||boar.trappedBy)))return;
  d.triggered=true;
  if(d.jump&&!airburst){
    d.jumpAt=runSeconds;d.baseY=d.mesh.position.y;snd('armTrap',.7);return;
  }
  if(d.type==='trap'){
    d.caughtBoar=boar;boar.trappedBy=d;boar.state=BS.IDLE;boar.chargeT=0;
    huntField.snare(boar);
    d.contact=catchPose(boar,d,index);
    mods.caught(d);
    d.mesh.children[3].visible=false;
    animateSled(d);
    if(sledHold?.d===d)clearSledFocus();
    sobolSound('sledCatch',d.mesh.position,1);
    addFeed(gameMessage(boar.isBoss?'sledBoss':'sledBoar',{id:d.id}));updateHUD();
  }else{
    if(d.chain)mods.chain(d);
    const radius=airburst?10:WDEFS.mine.blastRadius;
    const pos=d.mesh.position.clone(),wet=(environment.weather()?.wetnessAmount()||0)>.4;
    const reduced=menu.prefs.reduced,light=SETTINGS.quality==='low'||PERF.adaptiveLevel>=2;
    getKrotField().scatter(d.mesh,true,wet,light,reduced);
    removeDeployable(d);FX.explosion(pos,true);sobolSound('krotPulse',pos,1.08);
    const dust=pos.clone();dust.y+=.16;
    const count=reduced?1:wet?2:light?3:6;
    for(let i=0;i<count;i++)FX.smoke(dust,true,i*Math.PI*2/count,wet?.72:1.5);
    let hits=0,kills=0;
    for(const b of boars){
      if(b.dead||b.dying||b.removed)continue;
      const dist=Math.sqrt(supportDistanceSq(b.mesh.position,pos,relativeHeight(b.mesh.position),.02));
      if(dist>=radius)continue;
      hits++;
      b.takeDmg(blastFalloff(WDEFS.mine.dmg,dist,radius),pos,{weaponType:'mine'});
      if(b.dead)kills++;
      else if(!reduced&&!b.trappedBy)b.visual?.krotReaction(1-dist/radius);
    }
    huntField.echo(pos,WDEFS.mine.dmg,radius);
    addFeed(gameMessage('mineTriggered',{id:d.id,hits,kills}));
  }
}
const krotCandidates=[];
const contactGrid=ForestHunter.game.createDeployableGrid(CFG.worldSize,TREE_CELL_SIZE,5);
let feetTick=0;
function currentFeet(boar){
  if(boar.feetTick!==feetTick){
    sampleSledFeet(boar,false);
    boar.feetTick=feetTick;
  }
  return boar.sledFeet;
}
function updateDeployables(dt){
  finishSleds(dt);
  krotField?.tick(dt,disposeObject3D);
  if(krotField||P.weapons[P.curWeapon]?.type==='mine')ForestHunter.assets.krotWet?.(environment.weather()?.wetnessAmount()||0);
  // removeDeployable replaces the array. A blast can also release older occupied traps.
  const current=deployables;
  feetTick++;
  const indexed=current.length>=24&&boars.length>=10&&contactGrid.build(boars);
  for(let i=current.length-1;i>=0;i--){
    const d=current[i];if(d.removed)continue;
    if(d.type==='trap'){
      // Distant models leave the render queue, never the simulation.
      const range=horizontalDistanceSq(d.mesh.position,playerObj.position);
      d.mesh.visible=range<85*85;
      if(d.age>=.9){
        const [item,shade,,far]=d.mesh.children;
        far.visible=!d.triggered&&range>14*14;
        item.visible=shade.visible=!far.visible;
      }
    }
    if(d.jumpAt!=null){mods.jump(d);continue;}
    if(d.caughtBoar&&!d.caughtBoar.dead&&!d.caughtBoar.removed){
      if(d.lastAnimated===undefined||d.lastAnimated<.6)animateSled(d);
      d.lastAnimated=d.contact.time;continue;
    }
    const state=advanceDeployableState(d,dt,d.lifetime??CFG.deployableLifetime,unlimitedArsenalActive);
    d.age=state.age;
    if(d.type==='trap'&&(!d.landed||d.age<.9))animateSled(d);
    if(d.type==='mine'){
      const field=getKrotField();
      // The assistance-only model can leave the camera during a pause.
      if(d.from&&!d.start&&d.from!==P.weapons[P.curWeapon]?.model.krotBody)d.from=null;
      field.animate(d,horizontalDistanceSq(d.mesh.position,playerObj.position),menu.prefs.reduced);
      if(!d.landed&&d.age>=.405){
        d.landed=true;
        const p=d.mesh.position,wet=(environment.weather()?.wetnessAmount()||0)>.4;
        d.restoreGrass=environment.pressGrass(p.x,p.z);
        field.scatter(d.mesh,false,wet,false,menu.prefs.reduced);
        sobolSound(wet?'krotMud':'krotSet',p,.92);
      }
    }
    if(state.expired){removeDeployable(d);continue;}
    if(!state.armed||mods.automate(d))continue;
    krotCandidates.length=0;
    let closest=null,linear=0;
    let mask=indexed?contactGrid.near(d.mesh.position.x,d.mesh.position.z):0;
    while(indexed?mask!==0:linear<boars.length){
      const bi=indexed?31-Math.clz32(mask&-mask):linear++;
      if(indexed)mask&=mask-1;
      const b=boars[bi];
      if(b.dead||b.dying||b.removed||(d.type==='trap'&&b.trappedBy))continue;
      if(d.type==='trap'){
        const {x,z}=d.mesh.position;
        // Broad phase only. Contact requires a supported hoof on the visible footprint.
        if(horizontalDistanceSq(b.mesh.position,d.mesh.position)>25)continue;
        const feet=currentFeet(b);
        const hit=ForestHunter.weapons.sledContact(feet,x,z,b.mesh.scale.x);
        if(hit&&(!closest||hit.distanceSq<closest.distanceSq))closest={...hit,boar:b};
        continue;
      }
      // A hoof must cross the field item, even if a long frame spans the whole step.
      const point=d.mesh.position;
      if(horizontalDistanceSq(b.mesh.position,point)>25)continue;
      const step=ForestHunter.weapons.sledContact(currentFeet(b),point.x,point.z,b.mesh.scale.x,.46);
      if(step)krotCandidates.push({index:bi,distanceSq:step.distanceSq});
    }
    if(d.type==='trap'){
      if(closest)triggerDeployable(d,closest.boar,closest.index);
      continue;
    }
    if(!krotCandidates.length)continue;
    const target=selectDeployableTarget(krotCandidates,state.radius);
    if(target.targetIndex>=0)triggerDeployable(d,boars[target.targetIndex]);
  }
}

// ===== PLAYER =====
// ===== TREE SPATIAL GRID =====
const _CELL=TREE_CELL_SIZE;
const _treeGrid=createTreeSpatialIndex();
const _treeColliders=[];
function _regTree(x,z,mesh,index){
  _treeGrid.add(x,z);
  const transform=new THREE.Matrix4();mesh.getMatrixAt(index,transform);
  // Both ends of the ray proxy are world heights. A cut replaces h with the stump top.
  const baseY=environment.groundHeight(x,z);
  transform.elements[13]+=baseY;
  const h=baseY+mesh.geometry.parameters.height*transform.elements[5];
  _treeColliders.push({x,z,r:0.62,baseY,h,impact:{mesh,transform,index,kind:'bark'}});
}
// Static movement circles. The halo covers small actor steps across cell edges.
// Longer sweeps and exceptional radii retain the full exact sweep.
const fieldCells=new Map(),noStructures=[];
let gridCount=-1;
function structuresAt(x,z,dx=0,dz=0,extra=0){
  if(structureBoxes.length<40||Math.max(Math.abs(dx),Math.abs(dz))+extra>4)return structureBoxes;
  if(gridCount!==structureBoxes.length){
    gridCount=structureBoxes.length;fieldCells.clear();
    for(const s of structureBoxes){
      const reach=s.r+4;
      if(reach>40){gridCount=-1;return structureBoxes;}
      for(let i=Math.floor((s.x-reach)/12);i<=Math.floor((s.x+reach)/12);i++)
        for(let j=Math.floor((s.z-reach)/12);j<=Math.floor((s.z+reach)/12);j++){
          const key=i*1024+j;
          if(!fieldCells.has(key))fieldCells.set(key,[]);
          fieldCells.get(key).push(s);
        }
    }
  }
  return fieldCells.get(Math.floor(x/12)*1024+Math.floor(z/12))||noStructures;
}
function isBlocked(pos,extraRadius=0){
  const px=pos.x,pz=pos.z;
  const cx=Math.floor(px/_CELL),cz=Math.floor(pz/_CELL);
  const treeR=TREE_MOVEMENT_RADIUS+extraRadius;
  for(let dx=-1;dx<=1;dx++){for(let dz=-1;dz<=1;dz++){
    const a=_treeGrid.get(cx+dx,cz+dz);
    if(a){for(let i=0;i<a.length;i+=2){const ddx=px-a[i],ddz=pz-a[i+1];if(ddx*ddx+ddz*ddz<treeR*treeR)return true;}}
  }}
  for(const s of structuresAt(px,pz,0,0,extraRadius)){
    const x=px-s.x,z=pz-s.z,w=s.wall;
    if(w){
      if(insideWall(x*w.c-z*w.s,z*w.c+x*w.s,w,.36+extraRadius))return true;
    }else if(x*x+z*z<(s.r+extraRadius)**2)return true;
  }
  const shopPad=extraRadius>0?shopAnimalPad(extraRadius):.25;
  for(const wall of shopWalls){if(wall.walk&&insideWall(px,pz,wall.box,shopPad))return true;}
  for(const s of shops){
    if(s.door.broken)continue;
    for(const side of [1,-1]){
      const [x,z]=doorLocal(s,px,pz,s.door.angle,side);if(insideWall(x,z,_doorLocalBox,shopPad))return true;
    }
  }
  return false;
}
function findSafeSpawn(center,minDist,maxDist,attempts=24,extraRadius=0.8,accept=null){
  const lim=CFG.worldSize/2-6;
  const minSq=Math.max(0,minDist-1e-8)**2,maxSq=(maxDist+1e-8)**2;
  const p=new THREE.Vector3();
  function candidate(angle,dist){
    p.set(
      Math.max(-lim,Math.min(lim,center.x+Math.cos(angle)*dist)),0,
      Math.max(-lim,Math.min(lim,center.z+Math.sin(angle)*dist))
    );
    // Clamping at the map edge can collapse the intended spawn ring.
    const d2=horizontalDistanceSq(center,p);
    if(d2<minSq||d2>maxSq||isBlocked(p,extraRadius)||shops.some(s=>Math.abs(p.x-s.x)<9&&Math.abs(p.z-s.z)<9))return false;
    return (!accept||accept(p))&&!boars.some(b=>!b.dead&&!b.removed&&horizontalDistanceSq(b.mesh.position,p)<36);
  }
  return visitSpawnCandidates(minDist,maxDist,attempts,Math.random,candidate)?p:null;
}
function firstObstacleHit(ray,maxDist,visual=false,rocket=false,ignore=null,bullet=false){
  let barkHit;
  let best=maxDist+1,bestKind='none',shopSolid=false,receiver=null;
  for(const c of _treeColliders){
    if(rocket||bullet){
      // A trunk can stand on terrain below zero. Test the actual mesh only
      // when the swept segment passes near this tree, including short frames.
      const horizontal=ray.direction.x**2+ray.direction.z**2;
      const along=horizontal<1e-8?0:Math.max(0,Math.min(best,maxDist,
        ((c.x-ray.origin.x)*ray.direction.x+(c.z-ray.origin.z)*ray.direction.z)/horizontal));
      const x=ray.origin.x+along*ray.direction.x-c.x,z=ray.origin.z+along*ray.direction.z-c.z;
      if(x*x+z*z>1.44)continue;
      if(bullet&&!c.impact.section){
        const hit=trunkContact(ray,c.impact,Math.min(maxDist,best));
        if(hit&&hit.distance<best){best=hit.distance;bestKind='tree';receiver=c.impact;barkHit=hit;}
        continue;
      }
      const hit=FX.surfaceImpact.find(ray,c.impact.section||c.impact,along,Math.min(maxDist,best),maxDist);
      if(hit&&hit.hit.distance<best){best=hit.hit.distance;bestKind='tree';receiver=c.impact;}
      continue;
    }
    const t=rayCircleDistanceXZ(ray,c,c.r,maxDist,c.h);
    if(t!==null&&t<best){best=t;bestKind='tree';receiver=c.impact;}
  }
  if(rocket){
    const contact=environment.timberHit(ray,Math.min(best,maxDist),FX.surfaceImpact.find);
    if(contact&&contact.distance<best){best=contact.distance;bestKind='tree';receiver=contact.receiver;}
  }
  const fieldHit=environment.field().hit(ray,Math.min(best,maxDist),ignore);
  if(fieldHit&&fieldHit.hit.distance<best){
    best=fieldHit.hit.distance;bestKind='structure';receiver=fieldHit.receiver;
  }
  if(!rocket)for(const s of structureBoxes){
    if(s.impact?.group?.userData.field||(ignore&&s.impact===ignore))continue;
    const t=rayCircleDistanceXZ(ray,s,s.r,maxDist,s.h||5);
    if(t!==null&&t<best){best=t;bestKind='structure';receiver=s.impact;}
  }
  for(const wall of shopWalls){
    const hit=ray.intersectBox(wall.box,_shopRayHit);
    if(hit){const t=hit.distanceTo(ray.origin);if(t<best){best=t;bestKind='structure';shopSolid=true;receiver=wall.impact;}}
  }
  for(const s of shops){
    if(rocket&&ray.intersectsBox(s.roofBounds)){
      const contact=FX.surfaceImpact.find(ray,s.roof,0,Math.min(best,maxDist),maxDist);
      if(contact&&contact.hit.distance<best){
        best=contact.hit.distance;bestKind='structure';shopSolid=true;receiver=s.roof;
      }
    }
    if(s.door.broken)continue;
    for(const side of [1,-1]){
      const [x,z]=doorLocal(s,ray.origin.x,ray.origin.z,s.door.angle,side);
      const [dx,dz]=doorVector(s.door.angle,ray.direction.x*side,ray.direction.z);
      const localRay=new THREE.Ray(new THREE.Vector3(x,ray.origin.y-s.base,z),new THREE.Vector3(dx,ray.direction.y,dz));
      const hit=localRay.intersectBox(_doorLocalBox,_shopRayHit);
      if(hit){const t=hit.distanceTo(localRay.origin);if(t<best){best=t;bestKind='structure';shopSolid=true;receiver=visual?{group:side>0?s.door.pivot:s.door.right,moving:true,site:s}:null;}}
    }
  }
  if(rocket)for(const ruin of FX.ruins){
    const t=ruin.roofContact(ray,Math.min(best,maxDist));
    if(t!==null){best=t;bestKind='structure';shopSolid=true;receiver={ruin};}
  }
  const ground=environment.groundHitDistance(ray,Math.min(best,maxDist),visual);
  const groundT=visual?ground?.distance??null:ground;
  if(groundT!==null&&groundT<best){best=groundT;bestKind='ground';shopSolid=false;receiver=null;}
  if(best>maxDist)return null;
  return {distance:best,kind:bestKind,shopSolid,point:ray.origin.clone().addScaledVector(ray.direction,best),
    receiver,exact:bestKind==='tree'&&!receiver?.section?barkHit:receiver===fieldHit?.receiver?fieldHit?.hit:undefined,groundContact:visual&&bestKind==='ground'?ground:null};
}
function disposeObject3D(root,disposeGeometry=false){
  const geometries=new Set(),materials=new Set(),textures=new Set();
  root.traverse(obj=>{
    if(obj.isSkinnedMesh&&obj.skeleton){
      if(obj.skeleton.dispose)obj.skeleton.dispose();else obj.skeleton.boneTexture?.dispose();
    }
    if(disposeGeometry&&obj.isMesh&&obj.geometry&&!obj.geometry.userData.forestSharedBoar&&!obj.geometry.userData.forestSharedWeapon)geometries.add(obj.geometry);
    const mats=obj.material?(Array.isArray(obj.material)?obj.material:[obj.material]):[];
    mats.forEach(m=>{if(m.userData.forestSharedWeapon)return;materials.add(m);if(m.map&&!m.map.forestSharedSurface)textures.add(m.map);});
  });
  textures.forEach(t=>t.dispose&&t.dispose());
  materials.forEach(m=>m.dispose&&m.dispose());
  geometries.forEach(g=>g.dispose&&g.dispose());
}
// Earliest penetrating circle contact for a horizontal segment. Tangency
// is legal; an existing overlap may recover, but must never deepen.
const _shopRayHit=new THREE.Vector3();
// Shared horizontal movement contract. The tree grid bounds the swept
// region; structure proxies retain their registered radii. No scene scans.
function solidSweepFraction(x,z,dx,dz,extra=0,lim=playerLimit){
  const a=dx*dx+dz*dz;
  if(a===0)return 1;
  let stop=1;
  if(dx>0)stop=Math.min(stop,(lim-x)/dx);
  else if(dx<0)stop=Math.min(stop,(-lim-x)/dx);
  if(dz>0)stop=Math.min(stop,(lim-z)/dz);
  else if(dz<0)stop=Math.min(stop,(-lim-z)/dz);
  stop=Math.max(0,stop);
  if(stop===0)return 0;
  const endX=x+dx*stop,endZ=z+dz*stop;
  const skin=1e-4/Math.sqrt(a);
  const treeR=TREE_MOVEMENT_RADIUS+extra;
  const minCX=Math.floor((Math.min(x,endX)-treeR)/_CELL);
  const maxCX=Math.floor((Math.max(x,endX)+treeR)/_CELL);
  const minCZ=Math.floor((Math.min(z,endZ)-treeR)/_CELL);
  const maxCZ=Math.floor((Math.max(z,endZ)+treeR)/_CELL);
  for(let cx=minCX;cx<=maxCX;cx++)for(let cz=minCZ;cz<=maxCZ;cz++){
    const trees=_treeGrid.get(cx,cz);
    if(trees)for(let i=0;i<trees.length;i+=2){
      stop=solidCircleStop(x,z,dx,dz,a,skin,trees[i],trees[i+1],treeR,stop);
      if(stop===0)return 0;
    }
  }
  for(const s of structuresAt(x,z,dx,dz,extra)){
    const w=s.wall;
    if(w){
      const u=x-s.x,v=z-s.z;
      stop=shopWallStop(u*w.c-v*w.s,v*w.c+u*w.s,dx*w.c-dz*w.s,dz*w.c+dx*w.s,w,.36+extra,skin,stop);
    }else stop=solidCircleStop(x,z,dx,dz,a,skin,s.x,s.z,s.r+extra,stop);
    if(stop===0)return 0;
  }
  const shopPad=extra>0?shopAnimalPad(extra):.25;
  // Most search edges are far from the store. Only intersect plausible boxes.
  const minX=Math.min(x,endX)-shopPad,maxX=Math.max(x,endX)+shopPad;
  const minZ=Math.min(z,endZ)-shopPad,maxZ=Math.max(z,endZ)+shopPad;
  for(const wall of shopWalls){
    if(!wall.walk)continue;
    const {min,max}=wall.box;
    if(min.x>maxX||max.x<minX||min.z>maxZ||max.z<minZ)continue;
    stop=shopWallStop(x,z,dx,dz,wall.box,shopPad,skin,stop);
    if(stop===0)return 0;
  }
  for(const s of shops){
    if(s.door.broken)continue;
    const front=s.z+arsenalPlan.front,reach=SHOP_DOOR_WIDTH+.21+shopPad;
    if(minX>s.x+reach||maxX<s.x-reach||minZ>front+reach||maxZ<front-reach)continue;
    for(const side of [1,-1]){
      const [lx,lz]=doorLocal(s,x,z,s.door.angle,side),[ldx,ldz]=doorVector(s.door.angle,dx*side,dz);
      stop=shopWallStop(lx,lz,ldx,ldz,_doorLocalBox,shopPad,skin,stop);
    }
    if(stop===0)return 0;
  }
  return stop;
}
// Player and boars share the coast. Placement of traps and new spawns stays inland.
function playerSweep(x,z,dx,dz){return solidSweepFraction(x,z,dx,dz,0,playerLimit);}
function clipPlayerKnockback(from,to){
  const x=from.x,z=from.z,dx=to.x-x,dz=to.z-z;
  if(dx*dx+dz*dz<1e-12)return; // Preserve the knockback dead zone.
  const stop=Math.min(playerSweep(x,z,dx,dz),playerActorSweepFraction(from,dx,dz));
  to.x=x+dx*stop;to.z=z+dz*stop;
}
function playerKnockback(fromPos,power=3.5,up=7.5){
  if(!playerObj||gameOver)return;
  _knockDir.subVectors(playerObj.position,fromPos);
  _knockDir.y=0;
  if(_knockDir.lengthSq()<0.0001){
    const facing=playerHorizontalBasis(playerObj.rotation.y,playerBasisScratch);
    _knockDir.set(-facing.x,0,-facing.z);
  }
  if(_knockDir.lengthSq()>0.0001)_knockDir.normalize();
  const np=playerObj.position.clone().addScaledVector(_knockDir,power);
  clipPlayerKnockback(playerObj.position,np);
  // A new hit replaces the remaining impulse. Limit the entire path at
  // impact, then recheck each segment against moving actors and doors.
  P.knockback={dx:np.x-playerObj.position.x,dz:np.z-playerObj.position.z,time:0};
  const floor=playerFloorHeight(playerObj.position.x,playerObj.position.z);
  playerObj.position.y=P.onGround?floor:Math.max(floor,playerObj.position.y);
  P.descentActor=null;P.vel.y=Math.max(P.vel.y,up);
  P.onGround=false;
  if(inputHistory)recordPerformance("hit");
}
const KNOCKBACK_SECONDS=.30;
function advanceKnockback(dt){
  const k=P.knockback;
  if(!k||dt<=0)return;
  const a=k.time,b=Math.min(1,a+dt/KNOCKBACK_SECONDS);
  const fraction=(b-a)*(2-a-b); // Integral of linear deceleration.
  const p=playerObj.position,dx=k.dx*fraction,dz=k.dz*fraction;
  const stop=Math.min(playerSweep(p.x,p.z,dx,dz),playerActorSweepFraction(p,dx,dz));
  p.x+=dx*stop;p.z+=dz*stop;
  k.time=b;
  if(stop<1||b>=1-1e-10)P.knockback=null;
}
function showDamageDirection(fromPos){
  if(!fromPos||!DOM.damageArrow)return;
  const forward=new THREE.Vector3();camera.getWorldDirection(forward);forward.y=0;forward.normalize();
  const toSource=new THREE.Vector3().subVectors(fromPos,playerObj.position);toSource.y=0;
  if(toSource.lengthSq()<0.001)return;
  toSource.normalize();
  const cross=forward.x*toSource.z-forward.z*toSource.x;
  const dot=forward.dot(toSource);
  const angle=Math.atan2(cross,dot)*180/Math.PI;
  DOM.damageArrow.style.transform=`rotate(${angle}deg)`;
  DOM.damageArrow.classList.add('show');
  clearTimeout(DOM.damageArrow._timer);
  DOM.damageArrow._timer=setTimeout(()=>DOM.damageArrow.classList.remove('show'),420);
}
function playerTakeDmg(amt,fromPos=null,animal=false,drowning=false){
  if(animal&&fromPos&&shopBlocksAttack(fromPos,playerObj.position))return;
  if(gameOver||deathCinematic||(!drowning&&menu.prefs.invulnerable))return;
  // Небольшое окно защиты не даёт нескольким врагам снять всё здоровье в один кадр.
  if(!drowning&&P.damageGrace>0)return;
  lastHudThreat=runSeconds;
  if(!drowning)P.damageGrace=0.18;
  if(fromPos)P.lastDamageSource=fromPos.clone?fromPos.clone():new THREE.Vector3(fromPos.x||0,fromPos.y||0,fromPos.z||0);
  showDamageDirection(fromPos);
  if(!drowning&&armorNow()>0)amt=Math.round(amt*(1-armorNow()));
  amt=Math.max(1,Number.isFinite(amt)?amt:1);
  const wound=mastery.wound(hunt,P,amt,animal,runSeconds);
  if(wound.guarded)addFeed(gameMessage('huntGuard'));
  P.hp=wound.after;
  if(!menu.prefs.reduced)P.weapons[P.curWeapon]?.model?.reactViewHit?.();
  snd(drowning?'bubble':'hit');
  if(animal&&!drowning)snd('hurt',.77);
  const vig=document.getElementById('dmg-vfx');
  vig.style.opacity=1; setTimeout(()=>{vig.style.opacity=0;},200);
  if(P.hp<=0){
    if(P.lastStand&&!P.lastStandUsed){
      P.lastStandUsed=true;P.hp=Math.round(P.maxHp*0.4);P.damageGrace=1;hunt.wound=0;
      if(hunt.stats.wrap){hunt.stats.wrap.healed+=P.hp;mastery.count(hunt,'wrap');}
      showMsg(gameMessage('secondChance'),3000);updateHUD();return wound.anchored;
    }
    playerDie(drowning?null:fromPos||P.lastDamageSource,drowning);
  }
  updateHUD();return wound.anchored;
}
function finishDeathScreen(){
  document.getElementById('hud').style.display='none';
  document.getElementById('death-screen').style.display='flex';
  document.getElementById('final-score').textContent=P.score;
  document.getElementById('final-kills').textContent=P.kills;
  document.getElementById('final-level').textContent=P.level;
  document.getElementById('final-headshots').textContent=P.headshots;
  document.getElementById('final-combo').textContent=P.maxCombo;
  renderHuntLog(true);
  const run={score:P.score,kills:P.kills,level:P.level,headshots:P.headshots,maxCombo:P.maxCombo,seconds:Math.floor(runSeconds),contracts:runContracts,difficulty:SETTINGS.difficulty,date:new Date().toISOString()};
  const warning=document.getElementById('save-warning'),retry=document.getElementById('retry-save');
  warning.querySelector('p').textContent=huntText('Не все результаты сохранены. Повторите попытку до выхода из отчёта.','Some results could not be saved. Retry before leaving this report.');
  retry.textContent=huntText('Повторить сохранение','Retry save');
  let record=null;
  function saveResults(){
    record=menu.saveRun(run,record);
    const {best,failed,newRecord}=record;
    warning.hidden=failed.length===0;
    retry.onclick=warning.hidden?null:saveResults;
    document.getElementById('final-new-record').hidden=!newRecord||!warning.hidden;
    document.getElementById('final-record').textContent=best&&best.score>0?
      `Рекорд: ${best.score} очков · ${best.kills||0} убийств · ур. ${best.level||1}`:'';
    menu.focus(warning.hidden?'new-hunt-btn':'retry-save');
  }
  saveResults();
  document.getElementById('final-time').textContent=menu.duration(runSeconds);
  document.getElementById('final-contracts').textContent=runContracts;
  updateCursorState();
}
function playerDie(fromPos=null,drowning=false){
  if(gameOver||deathCinematic)return;
  P.knockback=null;
  cancelSword(P.weapons[P.curWeapon]);
  gameOver=true;bossSpawnPending=false;bossSpawnAt=0;bossesDue=0;menu.close();clearTimeout(lockTimer);lockPending=false;
  ++upgradeCountdownToken;upgradeChoiceArmed=false;
  resetCombatInput();
  if(document.pointerLockElement)document.exitPointerLock();
  document.getElementById('pause-screen').style.display='none';
  document.getElementById('upgrade-screen').style.display='none';
  document.getElementById('death-screen').style.display='none';
  document.getElementById('hud').style.display='block';
  P.weapons.forEach(w=>{if(w.model)w.model.visible=false;});

  playerObj.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  scene.attach(camera);
  const start=camera.position.clone();
  const focus=playerObj.position.clone().add(new THREE.Vector3(0,-0.58,0));
  const attacker=fromPos&&Number.isFinite(fromPos.x)?new THREE.Vector3(fromPos.x,fromPos.y||0,fromPos.z):focus.clone().add(new THREE.Vector3(4,0,4));
  const toward=new THREE.Vector3().subVectors(attacker,focus);toward.y=0;
  if(toward.lengthSq()<0.01)toward.set(1,0,1);toward.normalize();
  const side=new THREE.Vector3(-toward.z,0,toward.x);
  const end=focus.clone().addScaledVector(side,5.4).addScaledVector(toward,-2.4);end.y=focus.y+3.3;
  deathCinematic={elapsed:0,duration:menu.prefs.reduced?.05:2.35,start,end,focus,attacker};
  breathPanel.hidden=true;
  if(drowning){
    const reason=document.getElementById('drowned');
    reason.textContent=gameText('drowned');reason.hidden=false;
    // Keep the camera at the water, looking up, instead of orbiting an old attacker.
    camera.getWorldDirection(toward);toward.y=.52;
    focus.copy(start).addScaledVector(toward,3);attacker.copy(focus);
    end.copy(start);end.y-=.32;
  }
  showMsg(gameMessage(drowning?'drowned':'fatalHit'),1450);
  updateCursorState();
}
function updateDeathCinematic(dt){
  if(!deathCinematic)return;
  const d=deathCinematic;
  d.elapsed+=Math.min(dt,0.05);
  const t=Math.min(1,d.elapsed/d.duration);
  const eased=1-Math.pow(1-t,3);
  camera.position.lerpVectors(d.start,d.end,eased);
  const look=d.focus.clone().lerp(d.attacker,Math.min(.22,eased*.22));
  look.y=d.focus.y-.22;
  camera.lookAt(look);
  if(t>=1){deathCinematic=null;finishDeathScreen();}
}
function switchWeapon(idx){
  if(idx<0||idx>=P.weapons.length)return;
  if(idx===P.curWeapon){if(gpsRequested)stowGps();return;}
  if(gpsRequested)stowGps();
  clearSledFocus();
  const previous=P.weapons[P.curWeapon],w=P.weapons[idx];
  if(w.melee)swordHintUntil=0;
  if(previous.melee)cancelSword(previous);
  if(!w.melee&&!w.deployable&&!w.assistanceOnly)lastFirearm=w.type;
  previous.model.endInspect?.();
  previous.model.resetOptic?.();
  // Never start a world animation from an item that has just left the camera.
  const pending=deployables[deployables.length-1];
  if(previous.deployable&&pending?.type===previous.type&&!pending.landed){
    pending.from=pending.start=null;
    if(pending.type==='trap')animateSled(pending);
    else getKrotField().animate(pending,0,menu.prefs.reduced);
  }
  resetTrigger();
  previous.model.visible=false;
  P.curWeapon=idx;
  w.model.visible=true;
  setAimState(aimHeld);
  // Use the active game frame only, so equip freezes in a stable pause.
  const target=w.model.userData.readyPos||(w.model.userData.readyPos=new THREE.Vector3(0.25,-0.3,-0.5));
  if(menu.prefs.reduced||w.model.userData.viewmodel)w.model.position.copy(target);
  else w.model.position.set(0.5,-0.58,-0.55);
  w.model.equipViewVisual?.();
  snd(w.melee?'swordDraw':w.type==='bazooka'?'gromEquip':w.deployable?'cloth':'equip');
  updateHUD();
}
const breathPanel=document.getElementById('breath'),seaGlass=document.getElementById('sea-glass');
const breathText=breathPanel.querySelector('span'),breathValue=breathPanel.querySelector('strong'),breathBar=breathPanel.querySelector('i');
function seaDepth(p){
  if(Math.max(Math.abs(p.x),Math.abs(p.z))<=CFG.worldSize/2||environment.weather().winter)return 0;
  return Math.max(0,SEA_LEVEL+CFG.playerHeight-p.y);
}
function updateBreathing(depth,dt){
  if(!depth&&P.breath.air===BREATH_SECONDS&&breathPanel.hidden)return;
  const submerged=depth>CFG.playerHeight;
  if(seaGlass.hidden===submerged){
    snd('splash',submerged?1:.72);
    if(!submerged&&P.breath.air<BREATH_SECONDS*.55)snd('gasp',.93);
  }
  const damage=stepBreath(P.breath,submerged,dt);
  if(seaGlass.hidden===submerged)seaGlass.hidden=!submerged;
  const visible=depth>1.10||P.breath.air<BREATH_SECONDS;
  if(breathPanel.hidden===visible)breathPanel.hidden=!visible;
  if(visible){
    const percent=Math.ceil(P.breath.air*100/BREATH_SECONDS);
    const low=percent<=35&&submerged;
    const label=gameText(low?'lowAir':'airSupply');
    if(breathText.textContent!==label)breathText.textContent=label;
    if(breathValue.textContent!==percent+'%'){
      breathValue.textContent=percent+'%';
      breathBar.style.transform='scaleX('+(percent/100)+')';
    }
    breathPanel.classList.toggle('low',low);
  }
  if(damage)playerTakeDmg(Math.ceil(P.maxHp/20),null,false,true);
}
function updatePlayer(dt){
  if(!gameStarted||gamePaused||gameOver)return;
  if(P.damageGrace>0)P.damageGrace=Math.max(0,P.damageGrace-dt);
  // The frame loop caps simulation at 100 ms. Subdivide only airborne
  // physics. Keep edge actions, sound, AI, cooldowns and rendering per frame.
  const count=P.knockback||!P.onGround?Math.min(6,Math.max(1,Math.ceil(dt*60))):1;
  const isRun=actionActive('run');
  const spd=playerMoveSpeed(P,CFG,isRun);

  const dir=playerHorizontalBasis(playerObj.rotation.y,playerBasisScratch);
  const forward=Number(actionActive('up'))-Number(actionActive('down'));
  const sideways=Number(actionActive('right'))-Number(actionActive('left'));
  const move=playerMoveVector.set(dir.x*forward-dir.z*sideways,0,dir.z*forward+dir.x*sideways);
  const moving=move.lengthSq()>0;
  if(moving)move.normalize();
  const pace=(P.aiming&&hunt.walkEnd>runSeconds?CFG.walkSpeed:spd)*(hunt.rushEnd>runSeconds?1.25:1)*
    (P.weapons[P.curWeapon]?.module==='drum'&&!gpsRequested?.88:1)*(isRun&&!P.aiming&&boosts.speed>runSeconds?1.3:1);
  const airborne=!P.onGround&&!climb;
  const oldX=playerObj.position.x,oldZ=playerObj.position.z;
  for(let i=0;i<count;i++)stepPlayerMotion(dt/count,move,pace,moving);
  const depth=seaDepth(playerObj.position);
  updateBreathing(depth,dt);
  if(gameOver)return;
  const travelling=moving&&(oldX!==playerObj.position.x||oldZ!==playerObj.position.z);
  updateHunterSounds(dt,travelling,isRun,depth);
  const landed=airborne&&P.onGround&&!lookout;
  const jump=jumpQueued&&P.onGround&&!lookout&&!climb;
  if(landed||(!jump&&travelling&&P.stepTimer>(depth?.55:isRun?.26:.46)&&P.onGround)){
    P.stepTimer=0;
    const p=playerObj.position,w=environment.weather();
    const ice=w.winter&&Math.max(Math.abs(p.x),Math.abs(p.z))>CFG.worldSize/2&&
      p.y<=ICE_LEVEL+CFG.playerHeight+.001;
    const foot=ice?'iceStep':depth>CFG.playerHeight?'bubble':depth?'wade':
      lookout||shopFootprint(p.x,p.z)||environment.field().onBoards(p,0)?'boards':w.sound.snow>.3?'snow':
      ForestHunter.game.sandDistance(p.x,p.z,CFG.worldSize/2)>0?'sand':w.sound.wet>.41?'wetStep':'step';
    snd(foot,landed?1.46:isRun?1.1:1);
    if(!landed&&travelling)stepLayers(foot,isRun);
    if(depth>0&&depth<1.6&&!menu.prefs.reduced)environment.splash(p);
  }
  if(jump){P.vel.y=depth>1?5:10;P.onGround=false;snd(depth?'wade':'cloth',.82);}
  jumpQueued=false;
  if(hunt.wound&&runSeconds>=hunt.healAt){
    const before=P.hp;mastery.recover(hunt,P,runSeconds);
    if(P.hp>before)addFeed(gameMessage('huntDress',{hp:Math.round(P.hp-before)}));
  }
}
function stepPlayerMotion(dt,move,spd,moving){
  if(climb){advanceLadder(dt);return;}
  if(lookout){
    const p=playerObj.position,base=lookout.g.position;
    if(moving){
      const x=p.x+move.x*spd*dt-base.x,z=p.z+move.z*spd*dt-base.z;
      const scale=.59/Math.max(.59,Math.hypot(x,z));
      p.x=base.x+x*scale;p.z=base.z+z*scale;
    }
    p.y=playerFloorHeight(p.x,p.z);P.knockback=null;P.vel.y=0;P.onGround=true;return;
  }
  if(P.knockback)advanceKnockback(dt);
  if(moving){
    const p=playerObj.position,speed=wadingSpeed(spd,seaDepth(p));
    const dx=move.x*speed*dt,dz=move.z*speed*dt;
    // The actual shortened segment must satisfy both the established world
    // solids and alive-actor footprint, not just its requested endpoint.
    const stop=Math.min(playerSweep(p.x,p.z,dx,dz),playerActorSweepFraction(p,dx,dz));
    p.x+=dx*stop;p.z+=dz*stop;
    if(P.onGround)P.stepTimer+=dt;
  }
  const lim=playerLimit;
  playerObj.position.x=Math.max(-lim,Math.min(lim,playerObj.position.x));
  playerObj.position.z=Math.max(-lim,Math.min(lim,playerObj.position.z));
  const floor=playerFloorHeight(playerObj.position.x,playerObj.position.z);
  if(P.onGround&&P.vel.y<=0){
    // Grounded movement follows both uphill and downhill without a false jump.
    playerObj.position.y=floor;P.vel.y=0;P.descentActor=null;
  }else{
    const p=playerObj.position,targetY=p.y+P.vel.y*dt;
    P.vel.y-=CFG.gravity*dt;
    if(targetY<p.y&&playerActorDescent(p,Math.max(floor,targetY),dt)){
      // Actor contact never enables a new jump or terrain-grounded movement.
      P.onGround=false;
    }else{
      P.descentActor=null;p.y=targetY;
      if(p.y<=floor){
        p.y=floor;
        if(P.vel.y<=0){P.vel.y=0;P.onGround=true;}
      }
    }
  }
  const ceiling=Math.min(playerShopCeiling(playerObj.position),environment.field().ceiling(playerObj.position));
  if(playerObj.position.y>ceiling){
    playerObj.position.y=Math.max(floor,ceiling);
    if(P.vel.y>0)P.vel.y=0;
  }
}

const viewProbe=new THREE.Ray(),viewProbePoint=new THREE.Vector3();
// Nearby scenery only affects the view pose. The spatial grid stores pairs of x,z.
function sobolClearance(ray){
  const {x,z}=ray.origin,cx=Math.floor(x/_CELL),cz=Math.floor(z/_CELL);
  let distance=2;
  for(let i=cx-1;i<=cx+1;i++)for(let j=cz-1;j<=cz+1;j++){
    const trees=_treeGrid.get(i,j);
    if(!trees)continue;
    for(let k=0;k<trees.length;k+=2){
      const dx=trees[k]-x,dz=trees[k+1]-z;
      const along=dx*ray.direction.x+dz*ray.direction.z;
      if(along>0&&dx*dx+dz*dz-along*along<.69)distance=Math.min(distance,along-.62);
    }
  }
  for(const rock of structuresAt(x,z,0,0,2)){
    if(rock.impact?.kind!=='stone'||Math.abs(rock.x-x)>rock.r+2||Math.abs(rock.z-z)>rock.r+2)continue;
    const hit=rayCircleDistanceXZ(ray,rock,rock.r,2,rock.h);
    if(hit!==null)distance=Math.min(distance,hit);
  }
  return 1-THREE.MathUtils.smoothstep(distance,.46,1.94);
}
function updateViewMotion(dt){
  if(!camera||!gameStarted||gameOver)return;
  const moving=actionActive('up')||actionActive('down')||actionActive('left')||actionActive('right');
  const running=Boolean(actionActive('run'));
  const amp=menu.prefs.reduced?0:(P.aiming ? .006 : (running ? .022 : .014));
  if(moving&&P.onGround)viewBobTime+=dt*(running?11:7.5);
  const targetX=moving&&P.onGround?Math.sin(viewBobTime)*amp:0;
  const targetY=moving&&P.onGround?Math.abs(Math.cos(viewBobTime))*amp*.75:0;
  viewBobX+=(targetX-viewBobX)*Math.min(1,dt*10);viewBobY+=(targetY-viewBobY)*Math.min(1,dt*10);
  const sway=lookout?.sway||0;
  camera.position.x=viewBobX+sway*1.25;camera.position.y=viewBobY+FX.blast.shake()+sway*.44;
  const w=P.weapons[P.curWeapon];
  if(w?.melee&&!gpsRequested)advanceSword(w,dt);
  if(w&&w.model){
    const base=w.model.userData.readyPos||(w.model.userData.readyPos=new THREE.Vector3(.25,-.3,-.5));
    w.model.position.x+=(base.x+viewBobX*.9-w.model.position.x)*Math.min(1,dt*14);
    w.model.position.y+=(base.y-viewBobY*.45-w.model.position.y)*Math.min(1,dt*14);
    w.model.position.z+=(base.z-w.model.position.z)*Math.min(1,dt*18);
    const motion=menu.prefs.reduced?0:1;
    const grom=w.type==='bazooka';
    if(w.type==='smg'||w.type==='pistol'){
      const near=motion&&!P.aiming&&nearbyViewShops().length>0;
      let amount=0;
      if(near||(w.type==='pistol'&&motion&&!P.aiming)){
        camera.getWorldPosition(viewProbe.origin);
        camera.getWorldDirection(viewProbe.direction);
        if(w.type==='pistol')amount=sobolClearance(viewProbe);
        const structure=environment.field().hit(viewProbe,1.52);
        if(structure)amount=Math.max(amount,1-THREE.MathUtils.smoothstep(structure.hit.distance,.43,1.39));
      }
      if(near){
        for(const wall of shopWalls){
          if(!wall.box)continue;
          const point=viewProbe.intersectBox(wall.box,viewProbePoint);
          if(point)amount=Math.max(amount,1-THREE.MathUtils.smoothstep(point.distanceTo(viewProbe.origin),.38,1.34));
        }
      }
      w.wall=((w.wall||0)+(amount-(w.wall||0))*Math.min(1,dt*12))*motion;
    }
    if(grom&&moving&&P.onGround&&Math.sin(viewBobTime)<-.85&&!w.clothStep)snd('gromCloth',running?.64:.3);
    if(grom)w.clothStep=Math.sin(viewBobTime)<-.85;
    w.model.rotation.z+=((viewBobX*1.5+weaponSwayX)*motion-w.model.rotation.z)*Math.min(1,dt*(grom?6:10));
    w.model.rotation.x+=(weaponSwayY*motion-w.model.rotation.x)*Math.min(1,dt*12);
    const loaded=freeAmmo(w)||w.curAmmo>0;
    const visualReload=loaded?w.visualReloadLeft||0:0;
    const progress=w.reloading?reloadProgress(w)/100:visualReload>0?1-visualReload/visualDuration(w):0;
    if(w.type==='trap')w.sledAge=runSeconds-(w.sledAt??-2);
    if(w.type==='mine')w.krotAge=runSeconds-(w.krotAt??-2);
    w.model.updateViewVisual?.({dt,weapon:w,aspect:camera.aspect,sledAge:w.sledAge,krotAge:w.krotAge,reloading:w.reloading||visualReload>0,progress,aiming:P.aiming,reduced:menu.prefs.reduced,zoom:w.zoom,moving,running,loaded,
      cooling:w.type==='bazooka'&&loaded&&performance.now()-w.lastShot<1000/w.rof,
      wetness:w.type==='trap'||w.type==='bazooka'||w.type==='pistol'?environment.weather()?.wetnessAmount():0,
      emptyReload:w.emptyReload,wall:w.wall,gps:gpsAmount,grounded:P.onGround,busy:shooting||gpsRequested||gpsAmount>0});
    if(w.deployable)document.body.classList.toggle('sled-action',(w.type==='mine'?w.krotAge:w.sledAge)<.87||w.model.userData.pose.inspect>.03);
    if(w.type==='pistol')document.body.classList.toggle('sobol-inspect',w.model.userData.pose?.inspect>.08);
  }
  updateGpsPose(dt);
  weaponSwayX*=Math.max(0,1-dt*8);weaponSwayY*=Math.max(0,1-dt*8);
}

function forestSpawn(initial=false,relocating=false){
  const pp=playerObj.position;
  const near=horizontalDistanceSq(pp,arsenalPlan)<75**2;
  const living=boars.filter(b=>!b.dead&&!b.removed);
  // Only the opening animal uses this ring. Later visits have their own clock.
  if(initial&&near&&!living.some(b=>horizontalDistanceSq(b.mesh.position,arsenalPlan)<SHOP_HERD_RADIUS**2)){
    const local=findSafeSpawn(pp,32,54,24,.8,
      p=>horizontalDistanceSq(p,arsenalPlan)>=34**2&&horizontalDistanceSq(p,arsenalPlan)<75**2);
    if(local)return local;
  }
  const spread=near?80:28;
  const acceptable=p=>horizontalDistanceSq(p,arsenalPlan)>=(near?115:SHOP_HERD_RADIUS)**2&&
    living.every(b=>horizontalDistanceSq(b.mesh.position,p)>=spread**2);
  return findSafeSpawn(pp,near?90:CFG.spawnRadiusMin,near?(relocating?BOAR_ACTIVE_RANGE:185):CFG.spawnRadiusMax,24,.8,acceptable);
}
function shopTrailSpawn(){
  const s=shops[0];
  if(!s||menu.prefs.stopBoars)return null;
  const pp=playerObj.position;
  if(horizontalDistanceSq(pp,s)>SHOP_HERD_RADIUS**2)return null;
  const residents=boars.filter(b=>boarContactActive(b)&&horizontalDistanceSq(b.mesh.position,s)<SHOP_HERD_RADIUS**2);
  if(residents.length>=SHOP_HERD_LIMIT)return null;
  const side=residents[0]?.trailSide?-residents[0].trailSide:Math.random()<.5?-1:1;
  const forward=camera.getWorldDirection(new THREE.Vector3()),ray=new THREE.Ray();
  camera.getWorldPosition(ray.origin);
  const pos=findSafeSpawn(s,47,72,48,.8,p=>{
    if((p.x-s.x)*side<12||p.z<s.z+14||horizontalDistanceSq(pp,p)<CFG.spawnRadiusMin**2)return false;
    ray.direction.set(p.x,environment.groundHeight(p.x,p.z)+1.2,p.z).sub(ray.origin);
    const dist=ray.direction.length();ray.direction.normalize();
    // Only round a bend off screen or emerge from behind solid cover.
    return ray.direction.dot(forward)<.35||!!firstObstacleHit(ray,dist-2);
  });
  return pos&&{pos,side};
}
function updateShopTrails(){
  if(runSeconds<nextShopTrailAt||menu.prefs.stopBoars)return;
  nextShopTrailAt=runSeconds+45+Math.random()*30;
  // Pace visits independently of the difficulty's forest respawn multiplier.
  // An existing full forest herd may still be alive when the player returns.
  // Keep the two visits bounded separately from cache sentries and the boss.
  const ordinary=boars.filter(b=>boarContactActive(b)&&!b.isBoss&&!b.cachePost).length;
  const count=Math.min(Math.random()<.5?1:2,CFG.maxBoars+2+SHOP_HERD_LIMIT-ordinary);
  for(let i=0;i<count;i++){
    const trail=shopTrailSpawn();
    if(!trail)break;
    const b=new Boar(trail.pos,1+(P.level-1)*.16,false,chooseVariant(P.level,Math.random()));
    b.foraging=true;b.shopTrail=true;b.trailSide=trail.side;b.idleT=.7;
    boars.push(b);
  }
}
// Distant boars sleep beyond 160 m. On long journeys a full sleeping herd
// would otherwise occupy every spawn slot, leaving the new area empty.
function distantBoar(){
  const p=playerObj.position;
  let farthest=BOAR_ACTIVE_RANGE**2,candidate=null,awake=false;
  for(const b of boars){
    if(b.dead||b.removed||b.dying||b.trappedBy)continue;
    const d=horizontalDistanceSq(p,b.mesh.position);
    if(d<=BOAR_ACTIVE_RANGE**2){awake=true;continue;}
    if(b.cachePost&&stashField.list.includes(b.cachePost)&&b.cachePost.opened==null)continue;
    if(b.shopTrail&&shops[0]?.defense.guards.length&&horizontalDistanceSq(b.mesh.position,arsenalPlan)<SHOP_HERD_RADIUS**2)continue;
    if(b.isBoss||b.hp!==b.maxHp||b.stunTimer>0||
       b.tetherEnd>runSeconds||b.markEnd>runSeconds||b.lureUntil>runSeconds||b.slowUntil>runSeconds||
       b.state===BS.ATTACK||b.state===BS.CHARGE)continue;
    if(d>farthest){candidate=b;farthest=d;}
  }
  // Only draw from the nearer sleeping ring if there is no active animal.
  return farthest>260**2||(!awake&&!P.aiming)?candidate:null;
}
function spawnBoar(){
  const alive=countAliveBoars(boars);
  const distance=horizontalDistanceSq(playerObj.position,arsenalPlan);
  const bonus=distance<75**2?0:distance<135**2?1:2;
  const cap=boarCap(P.level,CFG,SETTINGS.diff.capBonus+bonus);
  const distant=alive>=cap&&!menu.prefs.stopBoars?distantBoar():null;
  if(alive>=cap&&!distant)return;
  const pos=forestSpawn(false,!!distant);
  if(!pos)return; // The regular respawn timer will try again.
  if(distant){
    // Reuse the same actor, collider and radar marker. No kills or rewards.
    distant.shopTrail=false;distant.hunterDamage=0;
    distant.cachePost=null;
    distant.mesh.position.copy(pos);distant.syncGroundSupport();
    distant.state=BS.IDLE;distant.idleT=1.5;distant.braking=0;
    distant.patrolTarget=distant.feedingAt=distant.route=distant.ram=distant.track=null;
    distant.lastNoise=P.shotCount;distant.foraging=distant.variantKey!=='rabid';
    distant.mesh.updateMatrixWorld(true);
    return;
  }
  const lm=1+(P.level-1)*0.16;
  const b=new Boar(pos,lm,false,chooseVariant(P.level,Math.random()));
  b.foraging=!bonus||(alive%2===1&&b.variantKey!=='rabid');
  if(P.radar)addRadarDot(b);
  boars.push(b);
}

// ===== COMBO / CONTRACTS =====
function addFeed(text,duration=2300){
  if(!DOM.eventFeed)return;
  const item=document.createElement('div');
  item.className='feed-item';item._gameMessage=text;item.textContent=renderGameMessage(text);
  DOM.eventFeed.prepend(item);
  while(DOM.eventFeed.children.length>4)DOM.eventFeed.lastElementChild.remove();
  setTimeout(()=>item.remove(),duration);
}
function registerKill(boar){
  P.combo=P.comboTimer>0?P.combo+1:1;
  P.comboTimer=CFG.comboSeconds;
  if(P.hunt?.owned.tempo){P.comboTimer+=1.5;P.hunt.stats.tempo.uses++;}
  P.maxCombo=Math.max(P.maxCombo,P.combo);
  const points=killPoints(boar,P.combo,SETTINGS.diff.scoreMult);
  P.kills++;P.score+=points;
  const bonus=P.hunt?.boost?.luck&&P.hunt.boost.luck>runSeconds?2:1;
  const cash=killCash(boar,P.lootMult*bonus);P.cash+=cash;
  if(boar instanceof Boar)awardShopTrophy(P,boar);
  addFeed(gameMessage('cashEarned',{cash}));
  updateContract('kill',boar);
  updateContract('combo',P.combo);
  if(P.combo>0&&P.combo%5===0){
    const streakBonus=killStreakPoints(P.combo,SETTINGS.diff.scoreMult);
    P.score+=streakBonus;
    P.cash+=50;
    addFeed(gameMessage('streakReward',{count:P.combo,points:streakBonus}),3200);
  }else if(boar.variantKey&&boar.variantKey!=='normal'&&!boar.isBoss)addFeed(gameMessage('eliteDefeated',{enemy:gameMessage('enemy.'+boar.variantKey,{},boar.variant.name),points}));
  else if(P.combo>=3)addFeed(gameMessage('streakFeed',{count:P.combo,points}));
  return points;
}
function updateCombo(dt){
  if(P.comboTimer<=0)return;
  P.comboTimer=Math.max(0,P.comboTimer-dt);
  if(P.comboTimer===0)P.combo=0;
}
function makeContract(){
  const c=createHuntContract(P.level,lastContractId,contractSerial+1);
  contractSerial=c.serial;
  lastContractId=c.id;
  return c;
}
function startNewContract(){
  contract=makeContract();
  updateHUD();
  addFeed(gameMessage('newContract',{title:gameMessage('contract.title.'+contract.id,{},contract.title)}),3000);
}
function updateContract(event,payload){
  if(advanceHuntContract(contract,event,payload))completeContract();
}
function completeContract(){
  if(!contract||contract.completed)return;
  contract.completed=true;runContracts++;
  const rewardScore=contract.rewardScore;
  P.score+=rewardScore;
  grantXP(contract.rewardXp);
  P.cash+=contract.rewardCash;
  const rare=mastery.contractReward(hunt,contract,P.level);
  if(rare)addFeed(gameMessage('huntRare',{name:huntUi.entry(rare,huntEnglish())[0]}),5200);
  addFeed(gameMessage('huntSwap'),3100);
  snd('levelup');
  showMsg(gameMessage('contractAward',{points:rewardScore}),3200);
  addFeed(gameMessage('suppliesAward'),3400);
  updateHUD();
  // Keep the completed contract visible until 2.2 seconds of active hunt time pass.
  contract.nextAt=runSeconds+2.2;
}

// ===== UPGRADES =====
function grantXP(amount,canTriggerBoss=true){
  const result=advanceXpState(P,amount);
  P.level=result.level;P.xp=result.xp;P.xpToNext=result.xpToNext;
  P.dmgMult=mastery.multiplier(P.level);
  upgradeQueue+=result.upgradeQueueDelta;
  if(canTriggerBoss&&result.bossesEarned){
    bossesDue+=result.bossesEarned;
    scheduleBossSpawn();
  }
  if(result.gained>0)setTimeout(()=>processUpgradeQueue(),700);
}
function processUpgradeQueue(){
  if(upgradeQueue>0&&!gamePaused&&!gameOver){upgradeQueue--;showUpgradeMenu();}
}
function claimHuntOption(id,level,master){
  if(mastery.bonuses.includes(id)){
    const w=P.weapons[P.curWeapon];
    if(id==='supply'&&w){const target=supplyWeapon();target.totalAmmo+=target.baseMag*2;}
    if(id==='care')P.hp=Math.min(P.maxHp,P.hp+35);
    if(id==='bounty')P.cash+=150;
    if(id==='cache'){P.cash+=100;hunt.shells=Math.min(18,hunt.shells+6);}
    if(id==='respite')P.damageGrace=Math.max(P.damageGrace,6);
    if(id==='pay')P.score+=300;
    if(id==='award'){P.cash+=75;P.score+=150;}
    return;
  }
  if(!mastery.learn(hunt,id,level,master))throw Error('Invalid mastery offer');
  if(master&&id==='wrap')P.lastStand=true;
}
function showUpgradeMenu(replace=null){
  if(gameOver)return;
  gamePaused=true;resetCombatInput();upgradeChoiceArmed=false;
  const token=++upgradeCountdownToken;
  document.getElementById('pause-screen').style.display='none';
  const screen=document.getElementById('upgrade-screen'),container=document.getElementById('uopts');
  const reroll=document.getElementById('hunt-swap'),en=huntEnglish(),level=P.level-upgradeQueue;
  if(document.pointerLockElement)document.exitPointerLock();
  if(!replace)snd('levelup');
  const evolutions=mastery.evolutionOptions(hunt,P,menu.prefs);
  const master=evolutions.length>0;
  const options=master?evolutions:mastery.levelOptions(hunt,P,menu.prefs,replace||[]);
  const subtitle=document.getElementById('upgrade-subtitle');
  screen.classList.toggle('earned',master);
  document.getElementById('hunt-title').textContent=master?huntText('Альфа повержен','Alpha defeated'):huntText('Уровень ','Level ')+level;
  const power=Math.round((mastery.multiplier(level)-1)*100);
  subtitle.textContent=master?huntText('Выберите мастерство · трофей остаётся у вас','Choose mastery · keep your trophy'):
    huntText('Выберите один приём · урон пуль, дроби и стрел +','Choose one skill · bullets, pellets and arrows +')+power+'%';
  container.replaceChildren();container.className='locked';
  DOM.upgradeCountdown.hidden=false;
  DOM.upgradeCountNumber.textContent='•';
  DOM.upgradeCountLabel.textContent=huntText('Выбор улучшения','Choose an upgrade');
  DOM.upgradeCountHint.textContent=huntText('Отпустите кнопки мыши, затем выберите способность.','Release the mouse buttons before choosing.');
  const owned=document.getElementById('upgrade-owned');
  owned.textContent=hunt.history.filter(v=>!v.master).map(({id})=>huntUi.entry(id,en)[hunt.mastered[id]?3:0]).join(' · ')||
    huntText('Победите Альфу, чтобы усилить один из приёмов','Defeat Alpha to evolve one of your skills');
  const live=()=>upgradeChoiceArmed&&token===upgradeCountdownToken&&!gameOver;
  const guarded=(button,run)=>{
    let fresh=false;
    button.onpointerdown=e=>{fresh=live()&&e.button===0;};
    button.onclick=e=>{
      if(!live()||e.detail>0&&!fresh)return;
      fresh=false;upgradeChoiceArmed=false;++upgradeCountdownToken;run();
    };
  };
  // Keep the contract credit if fewer than three fresh choices remain.
  reroll.hidden=master||(!hunt.swap&&!hunt.tokens)||mastery.levelOptions(hunt,P,menu.prefs,options,()=>0).length<3;
  reroll.disabled=true;
  reroll.textContent=huntText('Заменить карты · ','Redraw cards · ')+(hunt.tokens+Number(hunt.swap));
  guarded(reroll,()=>{if(hunt.swap)hunt.swap=false;else if(hunt.tokens)hunt.tokens--;else return;showUpgradeMenu(options);});
  options.forEach((id,i)=>{
    const info=huntUi.card(id,en,master,{level,enemyHp:SETTINGS.diff.enemyHp,bullet:WDEFS.smg.dmg,dmgMult:mastery.multiplier(level)});
    if(id==='supply'&&P.weapons[P.curWeapon]?.melee){
      const target=gameText('weapon.'+supplyWeapon().type);
      info.desc=huntText('Два базовых магазина для оружия «'+target+'».','Two standard magazines for '+target+'.');
    }
    const card=document.createElement('button');card.type='button';card.disabled=true;card.dataset.skill=id;
    const role=mastery.roles[id],pair=!master&&mastery.partner(hunt,id);
    card.className='ucard t'+(role===undefined?1:role+1)+(pair?' synergy':'');
    const part=(tag,cls,value)=>{const el=document.createElement(tag);el.className=cls;el.textContent=value;card.append(el);};
    part('span','tier',master?huntText('Мастерство','Mastery'):
      [huntText('Стрелок','Marksman'),huntText('Выживальщик','Survivor'),huntText('Ловчий','Trapper')][role]||huntText('Снабжение','Supplies'));
    card.append(ForestHunter.ui.upgradeIcon(info.icon));
    part('h3','',info.name);part('strong','perk-delta',info.value);part('p','',info.desc);
    const link=master?huntText('Основа · ','Base · ')+info.base:pair?huntText('Связка · ','Pairs with · ')+huntUi.entry(pair,en)[0]:
      info.next?huntText('Мастерство · ','Mastery · ')+info.next:huntText('Разовая награда','One-time reward');
    part('span','hunt-link',link);part('kbd','',String(i+1));
    guarded(card,()=>{
      claimHuntOption(id,level,master);ownedUpgrades.push(info.name);
      screen.style.display='none';container.replaceChildren();reroll.disabled=true;
      updateHUD();showMsg(gameMessage('upgradeAcquired',{name:info.name}),2200);
      if(upgradeQueue>0){upgradeQueue--;showUpgradeMenu();}
      else{gamePaused=true;requestPointerLockSafe();}
      updateCursorState();
    });
    container.append(card);
  });
  screen.style.display='flex';screen.scrollTop=0;updateCursorState();
  setTimeout(()=>{
    if(token!==upgradeCountdownToken||gameOver)return;
    DOM.upgradeCountdown.hidden=true;container.className='ready';
    container.querySelectorAll('button').forEach(card=>card.disabled=false);
    reroll.disabled=reroll.hidden;
    upgradeChoiceArmed=true;container.querySelector('button')?.focus({preventScroll:true});
  },550);
}

// ===== HUD =====
function updateHUD(){
  const combat=isCombatHud(runSeconds,lastHudThreat);
  if(HUD_LAST.combat!==combat){
    DOM.hud.classList.toggle('combat',combat);HUD_LAST.combat=combat;
  }
  if(runSeconds>=7&&!DOM.legend.hidden)DOM.legend.hidden=true;
  const w=P.weapons[P.curWeapon];
  if(w){
    const sled=w.type==='trap';
    const caught=sled?deployables.reduce((n,d)=>n+(d.caughtBoar?1:0),0):0;
    const blade=w.melee&&!gpsRequested;
    document.body.classList.toggle('sword-view',!!blade);
    DOM.slots[0].classList.toggle('suggested',!blade&&!gpsRequested&&runSeconds<swordHintUntil);
    const weaponView=w.melee?{stats:gameText('swordStats',{
      quick:ForestHunter.weapons.swordStrike(w,false,P.dmgMult).damage,
      heavy:ForestHunter.weapons.swordStrike(w,true,P.dmgMult).damage
    })}:buildWeaponHud(w,w.deployable||w.type==='bazooka'?1:P.dmgMult,countDeployables(w.type),CFG,AMMO_NAMES,menu.prefs.language,caught);
    const stats=gpsRequested?gameText('navScreenHint'):weaponView.stats;
    const weaponName=gpsRequested?'GPS · '+gameText(gpsMode==='map'?'navMap':'navCompass'):w.melee?gameText(w.trophy?'gear.alphaFang':'weapon.sword'):gameText('hud.model.'+w.type,{},gameText('weapon.'+w.type,{},w.name));
    if(HUD_LAST.wname!==weaponName){DOM.wname.textContent=weaponName;HUD_LAST.wname=weaponName;}
    if(HUD_LAST.wstats!==stats){DOM.wstats.textContent=stats;HUD_LAST.wstats=stats;}
    const free=freeAmmo(w);
    const ammo=free?'∞':w.deployable?w.curAmmo+w.totalAmmo:w.curAmmo, reserve=free?'∞':w.totalAmmo;
    if(HUD_LAST.curAmmo!==ammo){
      DOM.ammo.classList.toggle('infinite',free);
      DOM.curAmmo.textContent=ammo;HUD_LAST.curAmmo=ammo;
    }
    if(HUD_LAST.totalAmmo!==reserve){DOM.totAmmo.textContent=reserve;HUD_LAST.totalAmmo=reserve;}
    const hint=!w.melee&&!gpsRequested&&needsReloadHint(w,free);
    if(DOM.reloadHint.hidden===hint)DOM.reloadHint.hidden=!hint;
    if(hint){
      const key=menu.keyText(menu.prefs.keys.reload);
      if(DOM.reloadKey.textContent!==key)DOM.reloadKey.textContent=key;
    }
    updateReloadBar(w);
  }
  const armor=armorNow();
  const playerView=buildPlayerHud(P,menu.prefs.language,armor);
  const hpPct=playerView.hpPct;
  if(HUD_LAST.hpPct!==hpPct){DOM.hpFill.style.width=hpPct+'%';HUD_LAST.hpPct=hpPct;}
  const critical=hpPct>0&&hpPct<28;
  if(DOM.lowHpPulse)DOM.lowHpPulse.classList.toggle('on',critical);
  const hpLabel=playerView.hpLabel;
  if(HUD_LAST.hpLabel!==hpLabel||HUD_LAST.critical!==critical){
    DOM.health.classList.toggle('critical',critical);
    DOM.hpCaption.textContent=gameText(critical?'hud.wounded':'hud.health');
    DOM.hpValue.textContent=Math.ceil(Math.max(0,P.hp));
    DOM.hpMax.textContent='/ '+P.maxHp;
    HUD_LAST.hpLabel=hpLabel;HUD_LAST.critical=critical;
  }
  DOM.health.classList.toggle('armored',armor>0);
  if(armor>0){
    const armorLabel=playerView.armorLabel;
    if(HUD_LAST.armorLabel!==armorLabel){DOM.armorText.textContent=armorLabel;HUD_LAST.armorLabel=armorLabel;}
  }
  updateShopHud();
  if(HUD_LAST.score!==P.score){
    DOM.scoreSpan.textContent=P.score;HUD_LAST.score=P.score;
    DOM.scoreSpan.parentElement.classList.toggle('large',P.score>=10000);
  }
  if(HUD_LAST.kills!==P.kills){DOM.kcountSpan.textContent=P.kills;HUD_LAST.kills=P.kills;}
  if(HUD_LAST.level!==P.level){DOM.lvlSpan.textContent=P.level;HUD_LAST.level=P.level;}
  const xpPct=playerView.xpPct;
  if(HUD_LAST.xpPct!==xpPct){DOM.xpFill.style.width=xpPct+'%';HUD_LAST.xpPct=xpPct;}
  if(HUD_LAST.xp!==P.xp||HUD_LAST.nextXp!==P.xpToNext){
    DOM.xpValue.textContent=P.xp+' / '+P.xpToNext+' XP';
    HUD_LAST.xp=P.xp;HUD_LAST.nextXp=P.xpToNext;
  }
  if(HUD_LAST.contract!==contract||HUD_LAST.progress!==contract?.progress||
     HUD_LAST.completed!==contract?.completed||HUD_LAST.language!==menu.prefs.language){
    DOM.contract.innerHTML=buildContractHud(contract,menu.prefs.language);
    HUD_LAST.contract=contract;HUD_LAST.progress=contract?.progress;
    HUD_LAST.completed=contract?.completed;HUD_LAST.language=menu.prefs.language;
  }
  if(P.combo>=2&&P.comboTimer>0){
    const comboLabel=gameText('combo',{count:P.combo});
    if(HUD_LAST.comboLabel!==comboLabel){DOM.combo.textContent=comboLabel;HUD_LAST.comboLabel=comboLabel;}
    DOM.combo.classList.add('on');
  }else DOM.combo.classList.remove('on');
  if(DOM.deployableStatus){
    const deployableView=buildDeployableHud(countDeployables('trap'),countDeployables('mine'),CFG);
    if(HUD_LAST.deployableVisible!==deployableView.visible){DOM.deployableStatus.style.display=deployableView.visible?'block':'none';HUD_LAST.deployableVisible=deployableView.visible;}
    if(HUD_LAST.deployableText!==deployableView.text){DOM.deployableStatus.textContent=deployableView.text;HUD_LAST.deployableText=deployableView.text;}
  }

  // Boar count and slot classes are refreshed less often; this keeps HUD intact but cuts DOM churn.
  if((PERF.hudTick++%6)===0 || HUD_LAST.boarLen!==boars.length || HUD_LAST.weaponIdx!==P.curWeapon || HUD_LAST.weaponLen!==P.weapons.length){
    HUD_LAST.boarLen=boars.length;
    const aliveCount=countAliveBoars(boars);
    if(HUD_LAST.aliveCount!==aliveCount){DOM.bcountSpan.textContent=aliveCount;HUD_LAST.aliveCount=aliveCount;}
    DOM.slots.forEach((s,i)=>{
      s.classList.toggle('active',!gpsRequested&&i===P.curWeapon);
      s.classList.toggle('locked',i>=P.weapons.length);
    });
    gpsSlot?.classList.toggle('active',gpsRequested);
    HUD_LAST.weaponIdx=P.curWeapon;
    HUD_LAST.weaponLen=P.weapons.length;
  }
}
function updateSlots(){
  // GPS is a purchased tool. It never occupies a numbered gun slot or grants virtual ammo.
  if(hunt.gps&&!gpsSlot){
    gpsSlot=document.createElement('div');gpsSlot.className='slot';gpsSlot.id='gps-slot';
    gpsSlot.innerHTML='<div class="slotBody"><img alt="GPS"></div>';
    gpsSlot.querySelector('img').src=ForestHunter.ui.shopArt.gps;
    document.getElementById('wslots').appendChild(gpsSlot);
  }
  if(gpsSlot)gpsSlot.title=gameText('gear.gps');
  // Shop sales and pickups can put any weapon in any unlocked slot.
  DOM.slots.forEach((s,i)=>{
    const w=P.weapons[i],img=s.querySelector('img');
    s.classList.toggle('locked',!w);
    const label=w?gameText('weapon.'+w.type,{},w.name):gameText('hud.locked');
    s.title=label;
    img.alt=w?label:'';
    if(s.dataset.type!==(w?.type||'')){
      s.dataset.type=w?.type||'';
      if(w)img.src='src/assets/hud-icons/'+w.type+'.png';
      else img.removeAttribute('src');
    }
  });
  updateHUD();
}
function showMsg(txt,dur){
  const m=document.getElementById('msg');
  m.classList.toggle('aim-hint',txt?.key==='aimRequired');
  m.classList.toggle('keeper-warning',txt?.key==='shopDoorWarning');
  m._gameMessage=txt;m.textContent=renderGameMessage(txt); m.style.opacity=1;
  clearTimeout(m._t);
  m._t=setTimeout(()=>{m.style.opacity=0;},dur);
}
const arsenalPlan=ForestHunter.assets.arsenal.layout;
// ===== SHOP DEFENSE =====
function hireShopGuard(index,price){
  if(!shopTradeLegal())return false;
  const defense=activeShop.defense;
  const quote=ForestHunter.ai.shopGuards.hireQuote(defense.guards.length,P.cash,index,price);
  if(!quote)return false;
  // Construct before payment. Repeated clicks on a stale offer cannot buy a second post.
  staffGuardPost(defense,quote.post);
  P.cash=quote.balance;
  recordShopTrade('buy',activeShop.id,[{kind:'guard',type:quote.post.type,quantity:1,price}],price);
  updateShopHud();snd('trade');sceneDirty=true;
  return true;
}
function staffGuardPost(defense,post){
  ForestHunter.assets.withVisualRandom(()=>defense.hire(post));
  renderer.includeForestActors?.([defense.guards.at(-1).view.root]);
}
function guardShot(guard,rc,eject){
  const {post,gun}=guard,{ray,far}=rc;
  const visible=horizontalDistanceSq(playerObj.position,ray.origin)<110**2;
  const {first,obstacle,liveHit,propHit}=traceShot(rc,far,true,visible,false,false,true);
  const animal=first.type==='boar'?liveHit:null;
  const end=animal?.hit.point||(first.type==='obstacle'?obstacle.point:first.type==='prop'?propHit.hit.point:ray.at(far,new THREE.Vector3()));
  if(visible)ForestHunter.assets.withVisualRandom(()=>{
    sobolSound(post.type,ray.origin,.64);
    FX.flash(ray.origin,false,post.type,ray.direction,true);
    FX.shell(eject,post.type,true,new THREE.Vector3(-ray.direction.z,0,ray.direction.x).normalize());
    FX.tracer(ray.origin,end,post.type);
    if(first.type==='obstacle'){
      if(obstacle.kind==='ground')environment.weather().powder(end,4);
      const contact=obstacle.groundContact?{hit:obstacle.groundContact,kind:'ground'}:
        obstacle.exact?{hit:obstacle.exact,kind:impactKind(obstacle.exact)}:
        FX.surfaceImpact.find(ray,obstacle.receiver?.section||obstacle.receiver,obstacle.distance,far);
      if(contact)FX.surfaceImpact.emit(contact,ray.direction,camera,{reduced:menu.prefs.reduced||SETTINGS.quality==='low',
        compact:post.type==='smg',owner:impactOwner(obstacle.receiver),followMesh:!!obstacle.receiver?.moving});
      else FX.impact(end,false,true);
    }
  });
  // An errant round stops at scenery or a barrel. No player perks, barrel explosions
  // or other side effects of pressing the hunter's trigger.
  if(animal)animal.boar.takeDmg(post.damage,end,{guard:true,weaponType:post.type},
    visible?{hit:animal.hit,ray,id:gun.shots}:null);
}
function updateGuardStatus(){
  const shop=shops[0],guards=shop?.defense.guards,el=document.getElementById('guard-status');
  const show=!!guards?.length&&horizontalDistanceSq(playerObj.position,shop)<=45**2;
  if(el.hidden===show)el.hidden=!show;
  if(!show)return;
  const firing=guards.some(g=>runSeconds-g.lastShot<1.6);
  const text=gameText(firing?'guardFiring':'guardStandby',{count:guards.length});
  if(el.textContent!==text){el.textContent=text;el.classList.toggle('engaged',firing);}
}

function createShops(){
  // Terrain, vegetation and props reserve this site before placement.
  const {x,z,eaves}=arsenalPlan,base=environment.groundHeight(x,z)+.025;
  const site={id:1,x,z,base,top:base+eaves,inventory:createShopStock(1)};
  ForestHunter.assets.withVisualRandom(()=>buildShop(site));
  site.defense=ForestHunter.game.createShopDefense(THREE,site,{
    front:arsenalPlan.front,scene,player:playerObj.position,floor:walkSurfaceHeight,weapons:WDEFS,
    weapon:wmodel,alive:boarContactActive,obstacle:firstObstacleHit,shoot:guardShot,
    active:()=>!gamePaused&&!gameOver
  });
  shops.push(site);updateShopHud();
}
function buildShop(site){
  const {x,z,base,top,id}=site,{half,front,back,eaves}=arsenalPlan;
  const g=new THREE.Group();site.mesh=g;g.name='forest-shop-'+id;g.position.set(x,base,z);
  const assets=ForestHunter.assets,p=assets.shopPalette(THREE);
  const {pivot,right,roof}=assets.buildArsenal(THREE,g,wmodel);
  site.door={pivot,right,angle:SHOP_DOOR_ANGLE,target:SHOP_DOOR_ANGLE,blocked:false,
    hp:100,broken:false,cooldown:0,damage:assets.createDoorDamage(THREE,g,pivot,right)};
  setShopDoorAngle(site.door,SHOP_DOOR_ANGLE);
  site.keeper=assets.createShopkeeper(THREE,id);
  site.keeper.root.position.set(0,0,-5.58);g.add(site.keeper.root);
  site.counterTop=1.02;
  assets.updateShopSigns(g,menu.prefs.language,shopName(id));updateShopStockLabels(site);
  scene.add(g);g.updateWorldMatrix(true,true);
  site.viewSolids=[];site.sightBlockers=[];site.productSight=[];
  // Merged render buffers span entire walls. Use bounded architectural panels
  // for contact and debris so that openings stay empty even at low detail.
  const panels=new THREE.Group();panels.position.copy(g.position);
  const unit=new THREE.BoxGeometry(1,1,1);
  function bounds(a,b,c,w,h,d){
    return new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x+a,base+b,z+c),new THREE.Vector3(w,h,d));
  }
  function solid(a,b,c,w,h,d,walk=true,block=true,name='',material=p.wood){
    const box=bounds(a,b,c,w,h,d);
    const impact={group:g,site,slack:.38};
    shopWalls.push({box,walk,impact});site.viewSolids.push(box.clone().expandByScalar(.012));
    if(block)site.sightBlockers.push(box);
    if(!material)return;
    const m=new THREE.Mesh(unit,material);m.position.set(a,b,c);m.scale.set(w,h,d);
    m.userData.impactWall=walk;m.name=name;panels.add(m);
    if(material===p.glass)Object.assign(impact,{mesh:g.children.find(o=>o.name===name&&o.position.x===a),kind:'glass',group:undefined});
  }
  const depth=front-back,mid=(front+back)/2;
  for(const s of [-1,1]){
    solid(s*half,eaves/2,mid,.26,eaves,depth);
    solid(s*1.98,eaves/2,front,.86,eaves,.32);
    solid(s*6.70,eaves/2,front,.60,eaves,.32);
    solid(s*4.4,.445,front,4,.89,.28);
    solid(s*4.4,1.99,front,4,2.2,.032,true,true,'shop-window-glass',p.glass);
    solid(s*4.4,(3.09+eaves)/2,front,4,eaves-3.09,.28,false);
    for(const a of [2.60,6.12])solid(s*a,1.69,5.02,.47,3.38,.47);
    solid(s*6.44,1.415,mid,.978,2.83,9.42,true,false,'',p.trim);
    solid(s*3.32,1.53,-6.037,2.02,3.06,.61);
    solid(s*1.84,1.32,-4.855,.48,.60,.48,false);
    // Display openings extend all the way to the backboard.
    const n=s<0?6:9,step=9.36/n;
    for(let i=0;i<=n;i++)site.sightBlockers.push(bounds(s*6.46,1.73,-6.18+step*i,.82,1.66,.055));
    site.sightBlockers.push(bounds(s*6.43,.44,mid,.9,.88,9.36));
    for(let i=0;i<n;i++){
      const board=new THREE.Mesh(unit,p.wood);board.name='shop-shelf-board';
      board.scale.set(.84,.07,step-.04);board.position.set(s*6.395,s<0?.90:1.70,-6.18+(i+.5)*step);panels.add(board);
    }
  }
  solid(0,eaves/2,back,half*2,eaves,.26);
  solid(0,(3.15+eaves)/2,front,3.1,eaves-3.15,.36,false);
  solid(4.38,.435,4.4,2.29,.87,.57);solid(-4.64,.405,4.4,1.55,.81,.82);
  solid(-3.13,.51,-1.041,1.284,1.02,2.769);solid(3.13,.51,-.485,1.284,1.02,1.43);
  solid(0,.51,-4.78,5.586,1.02,1.012);
  solid(1.148,1.263,-4.819,.558,.486,.446,false);
  solid(0,.91,-5.58,.86,1.86,.42,true,false,'',null);
  for(const [key,{root,tag}] of g.userData.shopStockLabels){
    if(!Object.hasOwn(site.inventory.stock,key))throw new Error('Unlisted shop item '+key);
    for(const o of [root,tag]){
      const box=new THREE.Box3().setFromObject(o);
      site.productSight.push({key,bounds:box.clone().expandByScalar(o===tag?.018:.045)});
      site.viewSolids.push(box);
    }
    const label=tag.clone();label.userData.shopPackage=true;panels.add(label);
    const product=root.clone(false);
    for(const part of root.children)if(part.name!=='shop-selection')product.add(part.clone(true));
    panels.add(product);
  }
  for(const {mesh} of g.userData.shopSigns)panels.add(mesh.clone());
  const cover=new THREE.Group();cover.name=roof.name;panels.add(cover);
  for(const s of [-1,1]){
    const face=new THREE.Mesh(new THREE.BoxGeometry(15.31,.18,6.293),p.trim);
    face.position.set(0,5.356,mid+s*2.89);face.rotation.x=s*.396;cover.add(face);
    const triangle=new THREE.Shape();triangle.moveTo(-depth/2,0);triangle.lineTo(depth/2,0);triangle.lineTo(0,2.14);triangle.closePath();
    const end=new THREE.Mesh(new THREE.ShapeGeometry(triangle),p.wood);
    end.position.set(s*half,eaves,mid);end.rotation.y=s*Math.PI/2;cover.add(end);
  }
  site.collapse=assets.prepareShopCollapse(THREE,panels,p,environment.groundHeight);
  site.roof={group:roof,site};site.roofBounds=new THREE.Box3().setFromObject(roof);
}
function onShopDeck(s,x,z,pad=0){
  return Math.abs(x-s.x)<arsenalPlan.half+pad&&z-s.z>arsenalPlan.back-pad&&z-s.z<5.55+pad;
}
function walkSurfaceHeight(x,z){
  let ground=environment.groundHeight(x,z);
  for(const s of shops)if(onShopDeck(s,x,z))ground=Math.max(ground,s.base);
  return ground;
}
function playerFloorHeight(x,z){
  return (lookout?lookout.g.position.y+lookout.deck:walkSurfaceHeight(x,z))+CFG.playerHeight;
}
function playerShopCeiling(p){
  let y=Infinity;
  for(const s of shops){
    if(!onShopDeck(s,p.x,p.z,.2))continue;
    const x=Math.abs(p.x-s.x),z=p.z-s.z;
    y=Math.min(y,s.top-.37);
    if(x<1.95&&Math.abs(z-3.5)<.38)y=Math.min(y,s.base+2.95);
    if(Math.abs(x-2.16)<.58&&(Math.abs(z+2.62)<.58||Math.abs(z-1.49)<.58))y=Math.min(y,s.base+2.57);
  }
  return y;
}
// Render-only viewmodel clearance. Keep the simulation pose, shot anchors,
 // camera and input untouched. Mesh-local boxes enclose all rigid triangles;
 // transform them after the final animation and choose a clear render pose.
function shopViewMeshBoxes(root,space=null){
  const boxes=[];
  root.updateWorldMatrix(true,true);
  root.traverseVisible(o=>{
    if(!o.isMesh||!o.geometry)return;
    if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
    const matrix=space?new THREE.Matrix4().multiplyMatrices(space,o.matrixWorld):o.matrixWorld;
    if(!o.geometry.boundingBox.isEmpty())boxes.push(o.geometry.boundingBox.clone().applyMatrix4(matrix));
  });
  return boxes;
}
function shopFloorIntersects(s,b){
  return b.min.y<=s.base+.012&&b.min.x<=s.x+arsenalPlan.half&&b.max.x>=s.x-arsenalPlan.half&&
    b.min.z<=s.z+5.55&&b.max.z>=s.z+arsenalPlan.back;
}
function nearbyViewShops(){
  const p=playerObj.position;
  return shops.filter(s=>onShopDeck(s,p.x,p.z,3));
}
function shopViewObstacles(sites){
  return sites.map(s=>{
    s.door.pivot.updateWorldMatrix(true,true);s.door.right.updateWorldMatrix(true,true);
    const inverse=s.door.pivot.matrixWorld.clone().invert();
    return {site:s,solids:s.viewSolids.concat(shopViewMeshBoxes(s.keeper.root)),inverse,
      door:s.door.broken?[]:shopViewMeshBoxes(s.door.pivot,inverse).concat(shopViewMeshBoxes(s.door.right,inverse)).map(b=>b.expandByScalar(.012))};
  });
}
function shopViewPoseClear(root,obstacles){
  const boxes=shopViewMeshBoxes(root);
  for(const {site,solids,inverse,door} of obstacles){
    for(const b of boxes){
      if(solids.some(s=>s.intersectsBox(b))||shopFloorIntersects(site,b))return false;
    }
    const local=shopViewMeshBoxes(root,inverse);
    if(local.some(b=>door.some(d=>d.intersectsBox(b))))return false;
  }
  return true;
}
// Sample the same pose that is drawn near shop walls and field structures.
function hipFireMuzzle(model,ray){
  const muzzle=new THREE.Vector3();
  const sample=()=>{
    model.getViewAnchor('muzzle',muzzle);
    model.getMuzzleDirection(ray.direction);
    return muzzle;
  };
  if(!withShopViewClearance(()=>model.visible?drawFieldView(sample):null))sample();

  // A first-person model can project beyond a nearby trunk or wall. Retract
  // the launch point to the near side without turning the shot towards the eye.
  const offset=muzzle.clone().sub(ray.origin);
  const length=offset.length();
  if(length>0){
    const path=new THREE.Raycaster(ray.origin,offset.divideScalar(length),0,length);
    const {first}=traceShot(path,length,true,true,false,false,true);
    if(first.type!=='none')path.ray.at(Math.max(0,first.distance-.01),muzzle);
  }
  ray.origin.copy(muzzle);
  return muzzle;
}
const fieldEye=new THREE.Vector3();
function renderFieldScene(){return environment.renderFrame(camera);}
function drawFieldView(draw=renderFieldScene){
  const root=gpsVisual?.visible?gpsVisual:P.weapons[P.curWeapon]?.model;
  if(!root?.visible||root.parent!==camera)return draw();
  const p=camera.getWorldPosition(fieldEye);
  let gap=2;
  for(const s of structuresAt(p.x,p.z,0,0,2)){
    const w=s.wall;if(!w||p.y>s.impact.group.position.y+2.56)continue;
    const x=p.x-s.x,z=p.z-s.z;
    const dx=Math.max(0,Math.abs(x*w.c-z*w.s)-w.max.x);
    const dz=Math.max(0,Math.abs(z*w.c+x*w.s)-w.max.z);
    gap=Math.min(gap,Math.hypot(dx,dz));
  }
  if(gap>=2)return draw();
  const near=camera.near,ratio=Math.max(.075,gap/2);
  const position=root.position.clone(),scale=root.scale.clone();
  try{
    root.position.multiplyScalar(ratio);root.scale.multiplyScalar(ratio);
    camera.near=near*ratio;camera.updateProjectionMatrix();return draw();
  }finally{
    root.position.copy(position);root.scale.copy(scale);root.updateWorldMatrix(true,true);
    camera.near=near;camera.updateProjectionMatrix();
  }
}
function withShopViewClearance(render){
  const sites=nearbyViewShops();
  const root=gpsVisual?.visible?gpsVisual:P.weapons[P.curWeapon]?.model;
  if(!sites.length||!root?.visible)return render();
  const obstacles=shopViewObstacles(sites),position=root.position.clone(),quaternion=root.quaternion.clone();
  const visible=root.visible,scale=root.scale.clone(),near=camera.near;
  try{
    // At a shop wall preserve the glass centre and angular size. Compress
    // the whole view about the camera only during this draw, never the shot.
    if(root.renderOptic&&root.userData.pose.aim>.5){
      for(const ratio of [1,.75,.5,.32,.2,.125]){
        root.position.copy(position).multiplyScalar(ratio);
        root.scale.copy(scale).multiplyScalar(ratio);
        if(!shopViewPoseClear(root,obstacles))continue;
        if(ratio<1){camera.near=near*ratio;camera.updateProjectionMatrix();}
        return render();
      }
      root.visible=false;
      return render();
    }
    // First keep the original pose; then progressively retract/lower it.
    // A close wall, floor, shelf or register can leave no safe visible pose.
    // In that case stow the viewmodel for this frame instead of intersecting.
    const poses=[[0,0,0],[.12,.025,.10],[.24,.055,.20],[.36,.09,.30],[.48,.13,.42]];
    let clear=false;
    const browsing=highlightedProduct&&root!==gpsVisual&&!P.aiming;
    for(const [back,down,tilt] of poses){
      root.position.copy(position);root.position.z+=back;root.position.y-=down+(browsing?.112:0);
      root.quaternion.copy(quaternion);if(tilt||browsing)root.rotateX(-tilt-(browsing?.09:0));
      if(shopViewPoseClear(root,obstacles)){clear=true;break;}
    }
    root.visible=clear;
    return render();
  }finally{
    root.position.copy(position);root.quaternion.copy(quaternion);root.visible=visible;
    root.scale.copy(scale);
    if(camera.near!==near){camera.near=near;camera.updateProjectionMatrix();}
    root.updateWorldMatrix(true,true);
  }
}
function shopFootprint(x,z){return shops.some(s=>onShopDeck(s,x,z,.45));}
function insideShop(){
  return playerObj?shops.find(s=>withinShop(s,playerObj.position))||null:null;
}
function doorVector(angle,x,z){const c=Math.cos(angle),s=Math.sin(angle);return [c*x-s*z,s*x+c*z];}
function doorLocal(shop,x,z,angle=shop.door.angle,side=1){
  return doorVector(angle,(x-shop.x)*side+SHOP_DOOR_WIDTH,z-shop.z-arsenalPlan.front);
}
// Conservative swept angular clearance in the door's rotating frame.
// Each coordinate is sinusoidal: endpoints and internal extrema bound
// the whole arc, so contact on the opposite face does not freeze opening.
function shopDoorArcClear(s,p,pad,next,from=s.door.angle){
  return [1,-1].every(side=>shopLeafClear(s,p,pad,next,from,side));
}
function shopLeafClear(s,p,pad,next,from,side){
  const [x0,z0]=doorLocal(s,p.x,p.z,from,side),[x1,z1]=doorLocal(s,p.x,p.z,next,side);
  let minX=Math.min(x0,x1),maxX=Math.max(x0,x1),minZ=Math.min(z0,z1),maxZ=Math.max(z0,z1);
  const r=Math.hypot(x0,z0);
  if(z0*z1<0){if(x0>0)maxX=r;else minX=-r;}
  if(x0*x1<0){if(z0>0)maxZ=r;else minZ=-r;}
  const b=_doorLocalBox;
  if(maxX<=b.min.x-pad||minX>=b.max.x+pad||maxZ<=b.min.z-pad||minZ>=b.max.z+pad)return true;
  if(!insideWall(x0,z0,b,pad))return false;
  // Recover a legacy overlapping actor only by continuous separation
  // through its closest face. Never sweep farther into the actor.
  const distances=[x0-b.min.x+pad,b.max.x+pad-x0,z0-b.min.z+pad,b.max.z+pad-z0];
  const nearest=Math.min(...distances);
  const separates=[maxX<=x0&&x1<x0,minX>=x0&&x1>x0,maxZ<=z0&&z1<z0,minZ>=z0&&z1>z0];
  return distances.some((v,i)=>v<=nearest+1e-8&&separates[i]);
}
function shopDoorActorsClear(s,next,from=s.door.angle){
  return shopDoorArcClear(s,playerObj.position,.25,next,from)&&
    !boars.some(b=>!b.dead&&!b.dying&&!b.removed&&!shopDoorArcClear(s,b.mesh.position,shopAnimalPad(boarSolidExtra(b)),next,from));
}
function shopDoorOpeningTarget(s){
  const d=s.door,limit=Math.abs(SHOP_DOOR_ANGLE);
  if(Math.abs(d.angle)>1e-8)return Math.sign(d.angle)*limit;
  // Positive Y rotation swings into the shop. Retain the safe alternative
  // if the inward arc is occupied, including when leaving the shop.
  const preferred=limit;
  const pathClear=target=>{
    const n=Math.ceil(Math.abs(target)/.025);
    for(let i=0;i<n;i++)if(!shopDoorActorsClear(s,target*(i+1)/n,target*i/n))return false;
    return true;
  };
  return pathClear(preferred)||!pathClear(-preferred)?preferred:-preferred;
}
// Shop geometry is included in the environment's static matrix cache.
// Keep the hinged pivot's actual local matrix in sync with collision.
function setShopDoorAngle(d,angle){
  d.angle=angle;d.pivot.rotation.y=angle;d.pivot.updateMatrix();
  d.right.rotation.y=-angle;d.right.updateMatrix();
}
const doorSoundPoint=new THREE.Vector3();
function updateShopDoors(dt){
  for(const s of shops){
    const d=s.door;
    if(d.lead&&(!boarContactActive(d.lead)||d.lead.trappedBy||d.lead.stunTimer>0||
        (d.lead.mesh.position.z-s.z-arsenalPlan.front)*d.laneSide<-.34))d.lead=null;
    d.damage.update(dt);
    d.cooldown=Math.max(0,d.cooldown-dt);
    if(d.broken)continue;
    if(d.angle===d.target){d.blocked=false;continue;}
    const before=d.angle;
    let budget=menu.prefs.reduced?Math.PI:dt*SHOP_DOOR_SPEED;
    while(budget>1e-8&&Math.abs(d.target-d.angle)>1e-8){
      let step=Math.min(.025,budget,Math.abs(d.target-d.angle)),next=d.angle;
      const clear=a=>shopDoorActorsClear(s,a);
      // Subdivide near a corner instead of falsely rejecting a clear arc.
      while(step>=1e-5){
        next=d.angle+Math.sign(d.target-d.angle)*step;
        if(clear(next))break;
        step*=.5;
      }
      if(step<1e-5){
        // A requested close must never trap the player. Reopen on its
        // existing swing side; ordinary opening still requires the key.
        if(d.target===0){d.target=Math.sign(d.angle||1)*Math.abs(SHOP_DOOR_ANGLE);d.blocked=false;}else d.blocked=true;
        break;
      }
      d.blocked=false;setShopDoorAngle(d,next);budget-=step;
      if(Math.abs(d.target-d.angle)<1e-8)setShopDoorAngle(d,d.target);
    }
    if(before!==d.angle&&(before===0||d.angle===0))
      sobolSound(d.angle===0?'doorClose':'doorOpen',d.pivot.getWorldPosition(doorSoundPoint),1);
  }
}
function shopItemName(kind,type,short=false){
  if(kind==='gear'){
    const gear=GEAR[type];
    return gear.weapon?gameText('gear.'+gear.mode)+' · '+gameText('weapon.'+gear.weapon):gameText('gear.'+type);
  }
  if(kind==='health')return gameText('shopHealth');
  const weapon=gameText('weapon.'+type,{},WDEFS[type]?.name||type);
  if(kind==='weapon')return weapon;
  if(short)return gameText('shopAmmoLabel',{weapon});
  const w=P.weapons.find(w=>w.type===type&&!w.assistanceOnly);
  return gameText('shopAmmo',{weapon,count:Math.max(1,(w?.baseMag??WDEFS[type]?.mag??1)*2)});
}
function shopOfferReason(kind,type,offer){
  if(offer.available)return 'shopAvailable';
  const owned=P.weapons.some(w=>w.type===type&&!w.assistanceOnly);
  if(kind==='weapon'&&owned)return 'shopOwned';
  if(kind==='gear'){
    const gear=GEAR[type],gun=P.weapons.find(w=>w.type===gear.weapon&&!w.assistanceOnly);
    if(type==='gps'&&hunt.gps||type==='vest'&&hunt.vest)return 'shopOwned';
    if(type==='shells'&&hunt.shells>12)return 'gear.full';
    if(gear.weapon&&!gun)return 'shopRequiresWeapon';
    if(gun&&(gun.reloading||gun.visualReloadLeft))return 'gear.busy';
    if(gear.weapon&&gearInstalled(gun,gear))return 'gear.installed';
    if(gear.weapon&&hunt.workshop?.has(type))return 'shopOwned';
  }
  if(!offer.stock)return 'shopSoldOut';
  if(kind==='ammo'&&!owned)return 'shopRequiresWeapon';
  if(kind==='health'&&P.hp>=P.maxHp-.5)return 'shopFullHealth';
  if(P.cash<offer.price)return 'shopNoMoney';
  return 'shopUnavailable';
}
function updateShopStockLabels(s){
  s.discount=shopReputationDiscount(P);
  if(ForestHunter.assets.updateShopStockLabels(s.mesh,menu.prefs.language,s.inventory.stock,
    key=>shopItemName(...key.split(':'),true),count=>gameText('shopStock',{count}),
    key=>stockOffer(P,s.inventory,...key.split(':')).price))sceneDirty=true;
}
function productRayDistance(ray,bounds){
  if(bounds.containsPoint(ray.origin))return 0;
  const hit=ray.intersectBox(bounds,_shopProductHit);
  return hit?hit.distanceTo(ray.origin):Infinity;
}
function shopProductHit(s){
  camera.getWorldPosition(_shopProductRay.origin);camera.getWorldDirection(_shopProductRay.direction);
  let nearest=SHOP_PRODUCT_RANGE,key=null;
  for(const p of s.productSight){
    const distance=productRayDistance(_shopProductRay,p.bounds);
    if(distance<nearest){nearest=distance;key=p.key;}
  }
  if(!key)return null;
  // Use individual dividers and furniture for sight lines. Check moving
  // geometry only when a model or its price tag is in range.
  for(const box of s.sightBlockers)if(productRayDistance(_shopProductRay,box)<nearest-.001)return null;
  for(const root of s.door.broken?[s.keeper.root]:[s.door.pivot,s.door.right,s.keeper.root]){
    for(const box of shopViewMeshBoxes(root))if(productRayDistance(_shopProductRay,box)<nearest-.001)return null;
  }
  return {shop:s,kind:'product',key,distance:nearest};
}
function shopInteraction(){
  if(!playerObj||!P.onGround)return null;
  const p=playerObj.position;
  const s=insideShop();
  if(s){
    const product=shopProductHit(s);if(product)return product;
    if(Math.abs(p.x-s.x)<2.8&&p.z-s.z< -2.52&&p.z-s.z> -4.30)return {shop:s,kind:'counter'};
  }
  for(const s of shops){
    if(s.door.broken)continue;
    const near=Math.min(...[1,-1].map(side=>{
      const [x,z]=doorLocal(s,p.x,p.z,s.door.angle,side);
      return Math.hypot(x-Math.max(0,Math.min(SHOP_DOOR_WIDTH,x)),z);
    }));
    const frameNear=Math.hypot(Math.max(0,Math.abs(p.x-s.x)-1.55),p.z-s.z-3.5);
    if(Math.min(near,frameNear)<2.05&&Math.abs(p.x-s.x)<3.4&&Math.abs(p.z-s.z-3.5)<3.5)return {shop:s,kind:'door'};
  }
  return null;
}
function shopInteractKey(){return menu.keyAction('KeyE')?'F4':'KeyE';}
function clearKeeperWarning(){
  audio.stopKeeper();
  const msg=document.getElementById('msg');
  if(msg._gameMessage?.key==='shopDoorWarning'){
    clearTimeout(msg._t);msg.style.opacity=0;msg._gameMessage=null;
    msg.classList.remove('keeper-warning');
  }
}
const SHOP_WARNING_SECONDS=7,SHOP_GUIDE_SECONDS=6;
const shopGuide=createShopGuideState(SHOP_GUIDE_SECONDS);
function updateShopGuide(){
  const el=document.getElementById("shop-guide");if(!el)return;
  el.hidden=!shopGuide.isVisible(shops,gameStarted,gamePaused,gameOver,insideShop);
  // Model evaluates insideShop lazily and keeps the remaining active time.
  if(el.hidden)return;
  const signature=menu.prefs.language+"/"+shopInteractKey();
  if(el.dataset.guide!==signature){
    el.children[0].textContent=gameText("shopGuideTitle");
    el.children[1].textContent=gameText("shopGuideSteps");
    el.children[2].textContent=gameText(shopInteractKey()==="KeyE"?"shopGuideKeyE":"shopGuideKeyF4");
    el.children[3].textContent=gameText(shopInteractKey()==="KeyE"?"shopGuideCounterE":"shopGuideCounterF4");
    el.dataset.guide=signature;
  }
}
function updateShopkeepers(dt,elapsed=dt){
  const player=playerObj.position;
  for(const s of shops){
    const near=withinShop(s,player);
    // Start on entry, excluding the frame spent crossing the threshold.
    // Count active time even on slow frames. Trading and pause stop this loop.
    if(!s.visiting&&near&&player.z-s.z<2.9){
      s.visiting=true;snd('shopBell');audio.setIndoor(true);
      if(!bossBoar?.inEncounter)shopGuide.enter(s);
      ForestHunter.assets.greetCustomer(s.keeper,menu.prefs.reduced);
      s.doorWait=0;
    }else if(s.visiting){
      shopGuide.advance(s,elapsed);
      if(player.z-s.z>arsenalPlan.front+.14||Math.abs(player.x-s.x)>arsenalPlan.half||player.z-s.z<arsenalPlan.back){
        s.visiting=false;audio.setIndoor(false);
      }
      if(!s.visiting||s.door.broken||s.door.angle===0){
        if(s.warned&&s.doorWait>0)clearKeeperWarning();
        s.doorWait=0;
        if(!s.visiting)s.warned=false;
      }else if(!s.warned){
        s.doorWait+=elapsed;
        // A closing door may still reverse if the doorway is occupied.
        if(near&&s.door.target!==0&&s.doorWait+1e-9>=SHOP_WARNING_SECONDS){
          s.warned=true;
          showMsg(gameMessage('shopDoorWarning',{keeper:gameMessage('shopKeeper'+s.id)}),3800);
          audio.warnDoor(menu.prefs.language);
        }
      }
    }
    ForestHunter.assets.updateShopkeeper(s.keeper,dt,player,near,menu.prefs.reduced);
  }
  updateShopVisuals();
}
function updateShopVisuals(){
  if(!playerObj||!shops.length)return;
  const player=playerObj.position,quality=SETTINGS.quality;
  const radius=quality==='low'?28:quality==='medium'?60:95;
  let lit=null,lightDistance=52;
  for(const s of shops){
    if(restockShop(s.inventory,runSeconds)||s.discount!==shopReputationDiscount(P))updateShopStockLabels(s);
    const dx=player.x-s.x,dz=player.z-s.z;
    // Hysteresis prevents flicker at the detail boundary; structural meshes,
    // doors, stock, signs and NPCs are never removed by this visual LOD.
    const limit=radius+(s.mesh.userData.detailVisible?5:0),visible=dx*dx+dz*dz<limit*limit;
    if(s.mesh.userData.detailVisible!==visible){s.mesh.userData.detailVisible=visible;for(const b of s.mesh.userData.detailBatches)b.visible=visible;sceneDirty=true;}
    const distance=Math.hypot(dx,dz);
    if(distance<lightDistance){lit=s;lightDistance=distance;}
  }
  if(!shopInteriorLight)return;
  // Keep the room lit through windows and open doors. Fade only far from the porch.
  const enabled=!!lit;
  shopInteriorLight.intensity=1.45*(1-THREE.MathUtils.smoothstep(lightDistance,30,52));
  if(shopInteriorLight.visible!==enabled||shopLightSite!==lit){
    shopInteriorLight.visible=enabled;shopLightSite=lit;
    if(lit){
      shopInteriorLight.position.set(lit.x,lit.top-.65,lit.z-.7);
      shopInteriorLight.color.setHex(0xffe0b0);
      shopInteriorLight.updateMatrix();
    }
    sceneDirty=true;
  }
}
let highlightedProduct=null;
function updateShopInteraction(){
  updateShopGuide();
  const el=document.getElementById('shop-interact');if(!el)return;
  const playing=gameStarted&&!gamePaused&&!gameOver;
  const hit=playing?shopInteraction():null;
  const focus=hit?.kind==='product'?hit.shop.mesh.userData.shopStockLabels.get(hit.key):null;
  if(focus!==highlightedProduct){
    for(const entry of [highlightedProduct,focus])if(entry)entry.border.visible=entry.outline.visible=entry===focus;
    highlightedProduct=focus;sceneDirty=true;
  }
  const dot=document.getElementById('shop-dot');
  dot.hidden=!playing||!insideShop()||gpsRequested;
  dot.classList.toggle('selected',!!focus);
  el.hidden=!hit;
  if(!hit){el.removeAttribute('data-product');return;}
  const key=shopInteractKey().replace('Key','');
  if(focus){
    const [kind,type]=hit.key.split(':'),offer=stockOffer(P,hit.shop.inventory,kind,type);
    const reason=shopOfferReason(kind,type,offer);
    const signature=[key,hit.key,offer.price,offer.stock,reason,menu.prefs.language,kind==='health'?Math.ceil(P.hp):0].join('/');
    if(el.dataset.product===signature)return;
    const w=WDEFS[type],name=shopItemName(kind,type);
    const stat=kind==='weapon'?gameText(type==='mine'?'shopMineStats':'shopWeaponStats',{damage:w.dmg,capacity:w.mag}):
      kind==='health'?gameText('health',{hp:Math.ceil(P.hp),max:P.maxHp}):gameText('shopCategory.ammo');
    const line=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
    const action=line('span','');
    action.append(line('kbd',key),gameText('shopBuy',{price:offer.price}));
    if(!offer.available)action.append(' · '+gameText(reason));
    el.dataset.product=signature;el.classList.toggle('unavailable',!offer.available);
    el.replaceChildren(line('strong',name),line('small',stat+'  ·  '+gameText('shopStock',{count:offer.stock})),action);
  }else{
    el.removeAttribute('data-product');
    const message=hit.kind==='counter'?'shopKeeperTrade':hit.shop.door.blocked?'shopDoorBlocked':hit.shop.door.target===0?'shopDoorOpen':'shopDoorClose';
    const label=gameText(message,{key,keeper:gameText('shopKeeper'+hit.shop.id)});
    if(el.textContent!==label)el.textContent=label;
  }
}
function interactShop(){
  const hit=shopInteraction();if(!hit)return;
  if(hit.kind==='product'){
    const [kind,type]=hit.key.split(':'),offer=stockOffer(P,hit.shop.inventory,kind,type);
    if(!offer.available){showMsg(gameMessage(shopOfferReason(kind,type,offer)),1250);updateShopInteraction();return;}
    if(completeShopPurchase([{kind,type,quantity:1,price:offer.price}],hit.shop.id,hit.shop)){
      addFeed(gameMessage('shopPurchased',{name:shopItemName(kind,type,true),count:1,price:offer.price}));
      ForestHunter.assets.greetCustomer(hit.shop.keeper,menu.prefs.reduced);
      updateHUD();updateShopInteraction();
    }
  }else if(hit.kind==='counter')openShop(hit.shop);
  else{const d=hit.shop.door;d.target=d.target===0||(d.blocked&&Math.abs(d.angle)<1e-8)?shopDoorOpeningTarget(hit.shop):0;d.blocked=false;}
}
function withinShop(s,p){
  return Math.abs(p.x-s.x)<arsenalPlan.half-.14&&p.z-s.z>arsenalPlan.back+.14&&p.z-s.z<arsenalPlan.front-.14&&p.y<s.top;
}
function shopSheltered(p){return shops.some(s=>withinShop(s,p));}
function boarStrikeClear(p,pp){
  return !lookout&&!shopBlocksAttack(p,pp)&&solidSweepFraction(p.x,p.z,pp.x-p.x,pp.z-p.z)===1;
}
// Estimate intent only from consecutive simulation positions. Reject jumps,
// check both lines of travel and give up the lead near corners and doorways.
function trackBoarTarget(b,pp,d,dt){
  if(b.state!==BS.CHASE&&b.state!==BS.CHARGE||dt<=0){b.track=null;return null;}
  const t=b.track??={x:pp.x,z:pp.z,vx:0,vz:0};
  const u=(pp.x-t.x)/dt,v=(pp.z-t.z)/dt,k=1-Math.exp(-dt*8);
  t.x=pp.x;t.z=pp.z;
  if(u*u+v*v>225){t.vx=t.vz=0;return null;}
  t.vx+=(u-t.vx)*k;t.vz+=(v-t.vz)*k;
  if(d<5||d>34||t.vx*t.vx+t.vz*t.vz<1||b.route||shopSheltered(pp))return null;
  const p=b.mesh.position,time=Math.min(b.variantKey==='runner'?.59:.41,(d-4)*.078);
  const x=t.vx*time,z=t.vz*time,dx=pp.x+x-p.x,dz=pp.z+z-p.z;
  if(solidSweepFraction(pp.x,pp.z,x,z)<1||solidSweepFraction(p.x,p.z,dx,dz,boarSolidExtra(b))<1)return null;
  return new THREE.Vector3(dx,0,dz);
}
// Follow a verified route until it is blocked or the goal moves away.
function routeBoar(b,goal,dt,indoors){
  const p=b.mesh.position,extra=boarSolidExtra(b);
  const clear=(x,z,u,v)=>boarSweepFraction(b,x,z,u-x,v-z,extra)===1;
  let nav=b.route;
  if(nav){
    nav.life-=dt;
    const node=nav.path[0];
    if(node){
      const d=Math.hypot(node.x-p.x,node.z-p.z);
      if(d<.09){nav.path.shift();nav.best=Infinity;nav.stall=0;if(!nav.path.length)nav.life=0;}
      else if(d<nav.best-.035){nav.best=d;nav.stall=0;}
      else nav.stall+=dt;
    }
    if(nav.life<=0||nav.stall>.72||Math.hypot(nav.x-goal.x,nav.z-goal.z)>(indoors?.55:2.1))nav=null;
  }
  if(nav?.path.length){
    const next=nav.path[0];
    if(clear(p.x,p.z,next.x,next.z))return next;
    nav=null;
  }
  if(clear(p.x,p.z,goal.x,goal.z)){b.route=null;return goal;}
  if(nav)return goal;
  const path=findBoarRoute(p,goal,clear,indoors?.65:1.15,indoors?560:310);
  b.route={path,x:goal.x,z:goal.z,life:path.length?4:.46,best:Infinity,stall:0};
  return path[0]||goal;
}
// Maximum forward extent of the posed snout during the strike, scaled
// with the animal, plus the fixed thickness of the door's centre stile.
function shopRamReach(b){
  const nose=b.isBoss?1.63:b.variantKey==='armored'?1.75:1.775;
  return nose*b.mesh.scale.x+.078;
}
// Select a reachable face of the nearest support instead of chasing the
// elevated player's XZ centre. Reuse pursuit routes, turning and lunge poses.
function approachLookout(b,t,dt){
  const p=b.mesh.position;
  let post=null,dist=Infinity;
  for(const support of t.supports){
    const d=Math.hypot(support.x-p.x,support.z-p.z);
    if(d<dist){dist=d;post=support;}
  }
  const reach=Math.max(boarSolidExtra(b)+post.r+.04,1.58*b.mesh.scale.x);
  if(dist<reach+.12){
    b.route=null;
    return {ram:true,tower:t,post};
  }
  const scale=reach/dist;
  return routeBoar(b,{x:post.x+(p.x-post.x)*scale,z:post.z+(p.z-post.z)*scale},dt,false);
}
function updateLookouts(){
  for(const t of environment.field().towers){
    if(!t.g.parent||t.impactAt===undefined)continue;
    const age=runSeconds-t.impactAt;
    const reduced=menu.prefs.reduced;
    const amplitude=reduced?0:(.027+.044*(1-t.hp/100));
    const wave=amplitude*Math.exp(-3.23*age)*Math.sin(17*age);
    const lean=t.hp?0:Math.min(1,age/.37)**2*(reduced?0:.056);
    t.sway=wave+lean;
    t.g.rotation.z=t.sway*t.side;t.g.rotation.x=-.56*t.sway;
    if(age>1.46){t.g.rotation.x=t.g.rotation.z=t.sway=0;delete t.impactAt;}
    t.g.updateMatrix();t.g.updateMatrixWorld(true);
    if(!t.hp&&age>=.37){
      destroyScenery({point:t.g.position,kind:'structure',receiver:t.g.userData.receiver},null);
      addFeed(huntText('Кабаны разрушили вышку','Boars destroyed the lookout'));
    }
  }
}
function ramLookout(b,target,dt,pp){
  const {tower,post}=target,p=b.mesh.position;
  const dir=new THREE.Vector3(post.x-p.x,0,post.z-p.z);
  if(!tower.hp)return 'brake';
  if(dt<=0||steerBoar(b,pp,dir,dt,5.25)<.96){b.ram=null;return 'turn';}
  if(b.ram?.post!==post)b.ram={post,time:0};
  b.ram.time+=dt;
  if(b.ram.time<.54)return 'windup';
  if(runSeconds<tower.nextHit)return 'brake';
  b.ram=null;b.ramRecovery=.79;tower.nextHit=runSeconds+.39;
  tower.hp=Math.max(0,tower.hp-(b.isBoss?42:b.variantKey==='armored'?28:20));
  const point=new THREE.Vector3(post.x,tower.g.position.y+.81,post.z);
  sobolSound(tower.hp<55?'doorSplit':'doorThud',point,1);
  if(tower.hp)sobolSound('towerStrain',point,tower.hp<55?.92:.48);
  tower.impactAt=runSeconds;tower.side=(post.x-tower.g.position.x>=0?1:-1);
  if(!menu.prefs.reduced)FX.smoke(point,true,-Math.PI/2,.27,.39);
  return 'ram';
}
function pursuitWaypoint(b,pp,dist,dt){
  if(b.state!==BS.CHASE&&b.state!==BS.CHARGE&&b.state!==BS.ATTACK)return null;
  const p=b.mesh.position;
  if(lookout&&horizontalDistanceSq(p,lookout.g.position)<81)return approachLookout(b,lookout,dt);
  const inside=shops.find(s=>withinShop(s,p)),target=shops.find(s=>withinShop(s,pp));
  const site=inside!==target&&(inside||target);
  // A committed charge stays straight, even if the player sidesteps it.
  if(!site&&b.state===BS.CHARGE)return null;
  if(dist<b.attackRange&&boarStrikeClear(p,pp)&&(!site||site.door.broken||Math.abs(site.door.angle)>1.53)){
    b.route=null;return null;
  }
  if(site){
    const door=site.door,front=site.z+arsenalPlan.front,side=inside?-1:1;
    const x=p.x-site.x,z=(p.z-front)*side,extra=boarSolidExtra(b);
    const open=door.broken||solidSweepFraction(site.x,front+1.6,0,-3.2,extra)===1;
    // Reserve the entire pinch point. A stable tie-break matters when two
    // equal-speed animals reach opposite jambs together. A disabled leader
    // releases the lane as soon as the next animal evaluates its path.
    const queued=o=>{
      if(!o||!boarContactActive(o)||o.trappedBy||o.stunTimer>0||
        o.state!==BS.CHASE&&o.state!==BS.ATTACK&&o.state!==BS.CHARGE)return false;
      const pos=o.mesh.position;
      return Math.abs(pos.x-site.x)<1.86&&(pos.z-front)*side>-.34&&(pos.z-front)*side<4.8;
    };
    if(door.laneSide!==side||!queued(door.lead)||!boars.includes(door.lead)){
      door.laneSide=side;door.lead=null;
      let distance=Infinity;
      for(const o of boars)if(queued(o)){
        const pos=o.mesh.position,d=Math.hypot(pos.x-site.x,pos.z-front);
        if(d<distance){distance=d;door.lead=o;}
      }
    }
    if(door.lead&&door.lead!==b){
      const lane=x<0?-1:1;
      const waiting=side>0?{x:site.x+lane*2.7,z:front+6.05}:{x:site.x+lane*1.04,z:front-5.8};
      return routeBoar(b,waiting,dt,true);
    }
    // Do not race an outward-opening leaf into its own swept arc. Back out
    // while still facing the door, then follow it through when it clears.
    if(!open&&door.target*side<0&&door.angle!==door.target&&z>0&&z<3.12&&Math.abs(x)<1.86){
      b.route=null;
      return {side,backstep:3.12-z};
    }
    const reach=shopRamReach(b);
    const align=side>0?3.58:1.86;
    const point=d=>({x:site.x,z:front+d*side});
    if(!open&&Math.abs(x)<.31&&z<=reach+(b.ram?.door===door ? .76 : .12)&&z>0){
      b.route=null;
      return {site,side,ram:true,x:site.x,z:front};
    }
    // Approach the middle from clear space, then keep the axis through both
    // hinges. Re-evaluate the moving leaves every step, in either direction.
    const goal=!open?point(reach):point(-1.63);
    if(Math.abs(x)>.075&&solidSweepFraction(p.x,p.z,-x,goal.z-p.z,extra)<1&&
       (z>align-.12||Math.abs(x)>1.6))return routeBoar(b,point(align),dt,true);
    return routeBoar(b,goal,dt,true);
  }
  const near=inside||shops.some(s=>onShopDeck(s,p.x,p.z,4));
  const dx=pp.x-p.x,dz=pp.z-p.z,d=Math.hypot(dx,dz);
  const look=d>24?{x:p.x+dx*21/d,z:p.z+dz*21/d}:pp;
  if(!b.route&&solidSweepFraction(p.x,p.z,look.x-p.x,look.z-p.z,boarSolidExtra(b))===1)return null;
  const node=routeBoar(b,look,dt,!!near);
  return node===look&&!b.route?null:node;
}
function ramShopDoor(b,approach,dt,pp){
  const {site:s,side}=approach,d=s.door;
  const dir=new THREE.Vector3(0,0,-side);
  const aligned=steerBoar(b,pp,dir,dt,4);
  if(aligned<.98||d.broken||d.angle!==d.target&&!d.blocked||dt<=0){
    b.ram=null;return 'turn';
  }
  if(b.ram?.door!==d||b.ram.side!==side)b.ram={door:d,side,time:0};
  const ram=b.ram;
  ram.time+=dt;
  // Plant, take a short step back, then drive the shoulders into the panels.
  // Even the backswing obeys the same collision as the pursuit.
  const scale=b.mesh.scale.x,p=b.mesh.position;
  const wind=THREE.MathUtils.smoothstep(ram.time,-.44,-.17)*(1-THREE.MathUtils.smoothstep(ram.time,.22,.44));
  const reach=shopRamReach(b)+scale*(menu.prefs.reduced?.035:.22)*wind;
  const dz=THREE.MathUtils.clamp(s.z+arsenalPlan.front+side*reach-p.z,-dt*4,dt*4);
  p.z+=dz*boarWorldContactFraction(b,pp,0,dz,boarSolidExtra(b));
  if(ram.time<0)return 'brake';
  if(ram.time<.44||d.cooldown>0)return 'windup';
  const power=b.isBoss?42:b.variantKey==='armored'?30:b.variantKey==='runner'?17:b.variantKey==='rabid'?26:21;
  d.hp=Math.max(0,d.hp-power);d.cooldown=.54;ram.time=-.47;
  d.broken=d.hp===0;
  if(d.broken){
    d.blocked=false;d.target=d.angle;
    b.ramRecovery=.39;
    if(s.warned)clearKeeperWarning();
    s.doorWait=0;
  }
  const point=new THREE.Vector3(s.x,s.base+(b.isBoss?1.32:.81),s.z+arsenalPlan.front);
  sobolSound(d.broken?'doorCrash':d.hp<60?'doorSplit':'doorThud',point,1);
  ForestHunter.assets.withVisualRandom(()=>d.damage.impact(d.hp,side,menu.prefs.reduced));
  if(!menu.prefs.reduced)FX.smoke(point,true,-Math.PI/2,d.broken?.72:.29,.36);
  return 'ram';
}
function shopBlocksAttack(from,to){
  const dx=to.x-from.x,dz=to.z-from.z;
  return shopWalls.some(w=>w.walk&&shopWallStop(from.x,from.z,dx,dz,w.box,0,0,1)<1)||shops.some(s=>!s.door.broken&&[1,-1].some(side=>{
    const [x,z]=doorLocal(s,from.x,from.z,s.door.angle,side),[a,b]=doorVector(s.door.angle,dx*side,dz);
    return shopWallStop(x,z,a,b,_doorLocalBox,0,0,1)<1;
  }));
}
function updateShopHud(){
  if(HUD_LAST.cash!==P.cash||HUD_LAST.cashLanguage!==menu.prefs.language){
    DOM.cash.textContent=gameText('hud.cash',{cash:P.cash});
    DOM.cash.parentElement.classList.toggle('large',P.cash>=10000);
    HUD_LAST.cash=P.cash;HUD_LAST.cashLanguage=menu.prefs.language;
  }
}
function shopName(id){return gameText('shopName'+id);}
function stowGps(){
  if(!gpsRequested&&!gpsAmount)return;
  gpsRequested=false;gpsAmount=0;gpsVisual.visible=false;
  document.body.classList.remove('gps-view');
  const w=P.weapons[P.curWeapon];
  if(w?.model&&!gameOver)w.model.visible=true;
  HUD_LAST.weaponIdx=-1;updateHUD();
}
function equipGps(){
  if(!hunt.gps||!gpsVisual||gpsRequested)return;
  resetTrigger();setAimState(false);clearSledFocus();
  const w=P.weapons[P.curWeapon];
  if(w.melee)cancelSword(w);
  w.model.endInspect?.();w.model.visible=false;
  gpsMode='map';gpsRequested=true;snd('cloth');if(menu.prefs.uiSound)snd('gpsOn');document.body.classList.add('gps-view');
  HUD_LAST.weaponIdx=-1;
  updateNavigator();updateGpsPose(0);updateHUD();
}
function updateGpsPose(dt){
  if(!gpsVisual||!gpsRequested)return;
  gpsAmount=menu.prefs.reduced?1:Math.min(1,gpsAmount+dt*4.5);
  const eased=gpsAmount*gpsAmount*(3-2*gpsAmount);
  gpsVisual.pose(eased,camera.aspect,viewBobX,viewBobY);
}
function updateNavigator(){
  if(!playerObj||!gpsRequested||!hunt.gps)return;
  const pos=playerObj.position,camps=environment.navigationCamps();
  const shop=selectNavigatorShop(shops,navigatorTarget,pos);
  if(!shop&&gpsCamp<0)gpsCamp=0;
  const camp=camps[gpsCamp];
  const {target:cache,markers}=stashField.navigation();
  if(!camp&&!shop&&!cache)return;
  const {target,distance,bearing,headingText,statusKey}=buildNavigatorModel(pos,playerObj.rotation.y,shop,cache||camp,gpsCamp);
  const title=cache?cache.marked?huntText('Клад','Treasure'):cache.air?huntText('Воздушный груз','Airdrop'):
    huntText('Тайник № ','Cache #')+cache.serial:camp?gameText('navCamp',{number:gpsCamp+1}):shopName(shop.id);
  gpsVisual.updateScreen({mode:gpsMode,heading:headingText,bearing:Math.round(bearing),
    x:Math.round(pos.x*2)/2,z:Math.round(pos.z*2)/2,
    markers:[...shops.map(s=>({id:s.id,x:s.x,z:s.z+4.4})),...camps.map((c,i)=>({...c,id:'camp-'+(i+1)})),
      ...deployables.filter(d=>d.beacon&&!d.removed).map(d=>({id:'trap-'+d.id,trap:true,caught:d.triggered,x:d.mesh.position.x,z:d.mesh.position.z})),...markers],
    selected:cache?.id??target,target:title,
    distance:gameText('navDistance',{distance}),status:cache&&statusKey==='navCampArrived'?huntText('Тайник рядом','Cache nearby'):gameText(statusKey),
    title:gameText(gpsMode==='map'?'navMap':'navCompass'),
    winter:environment.weather().winter},environment.groundHeight,CFG.worldSize,SEA_LEVEL,environment.chart(),_treeColliders);
}
function cycleNavigator(){
  if(menu.prefs.uiSound)snd('gpsTarget');
  const camps=environment.navigationCamps();
  if(!stashField.navigation().target&&gpsCamp+1<camps.length)gpsCamp++;
  else if(!stashField.selectNext())gpsCamp=shops.length?-1:0;
  updateNavigator();
}
function renderShop(reset=false){
  if(!shopOpen||!activeShop)return;
  if(restockShop(activeShop.inventory,runSeconds))updateShopStockLabels(activeShop);
  if(!shopCatalog){
    shopCatalog=ForestHunter.ui.createShopCatalog({
      player:P,cart:shopCart,history:shopHistory,language:()=>menu.prefs.language,
      text:gameText,shopName,shopItemName,shopOfferReason,currentSaleOffer,
      refit:(type,remove)=>{
        if(!shopTradeLegal()||!ForestHunter.game.changeGear(P,type,WDEFS,remove))return false;
        updateSlots();updateHUD();sceneDirty=true;return true;
      },
      guardCount:()=>activeShop.defense.guards.length,hire:hireShopGuard,
      allowed:shopTradeLegal,buy:buyShopItem,sell:sellShopItem,add:addShopCart,
      quote:purchaseQuote,checkout:checkoutShopCart,close:closeShop
    });
  }
  shopCatalog.show(activeShop.inventory,runSeconds,reset);
}
function shopTradeLegal(){return !!(shopOpen&&gameStarted&&!gameOver&&gamePaused&&activeShop&&insideShop()===activeShop);}
function purchaseQuote(entries,shopId){
  if(!shopTradeLegal()||activeShop.id!==shopId)return {ok:false,reason:'shopCartInvalid'};
  return shopPurchaseQuote(P,activeShop.inventory,entries,shopId,runSeconds);
}
function recordShopTrade(operation,shopId,lines,total){
  shopHistory.push({sequence:++shopHistorySequence,shopId,operation,total,lines:lines.map(({kind,type,quantity,price})=>({kind,type,quantity,price}))});
  if(shopHistory.length>SHOP_HISTORY_LIMIT)shopHistory.shift();
}
function completeShopPurchase(entries,shopId,shelf=null){
  const shop=shelf||activeShop;
  if(shelf){
    if(!gameStarted||gamePaused||gameOver||shopOpen||isUpgradeOpen()||entries.length!==1)return false;
    const hit=shopInteraction(),entry=entries[0];
    if(hit?.kind!=='product'||hit.shop!==shelf||hit.key!==entry.kind+':'+entry.type||entry.quantity!==1)return false;
  }
  const plan=shelf?shopPurchaseQuote(P,shop.inventory,entries,shopId,runSeconds):purchaseQuote(entries,shopId);
  if(!plan.ok)return false;
  // Prepare weapon state/models before any economic mutation.
  const prepared=new Map();
  try{
    for(const line of plan.lines)if(line.kind==='weapon'){
      const w=mkWeapon(line.type);if(!P.weapons.some(v=>v.type===line.type))w.model=wmodel(line.type);prepared.set(line.type,w);
    }
  }catch(error){
    for(const w of prepared.values())if(w.model)disposeObject3D(w.model,true);
    console.error('Shop weapon preparation failed',error);return false;
  }
  for(const line of plan.lines){
    if(line.kind==='weapon')acquireOwnedWeapon(line.type,prepared.get(line.type));
    else if(line.kind==='ammo')P.weapons.find(w=>w.type===line.type&&!w.assistanceOnly).totalAmmo+=line.amount;
  }
  P.hp=plan.hp;P.cash=plan.cash;Object.assign(shop.inventory.stock,plan.stock);shop.inventory.nextRestock=plan.nextRestock;
  for(const line of plan.lines)if(line.kind==='gear')applyGear(P,line.type,WDEFS);
  if(hunt.workshop?.has('grenade-rifle')){
    for(const line of plan.lines)if(line.kind==='ammo'&&line.type==='rifle')hunt.grenades+=line.quantity;
  }
  recordShopTrade('buy',shopId,plan.lines,plan.total);
  updateShopStockLabels(shop);snd('trade');updateSlots();sceneDirty=true;return true;
}
function buyShopItem(kind,type,quantity=1,quotedPrice=null){
  if(!shopTradeLegal())return false;
  const offer=stockOffer(P,activeShop.inventory,kind,type,quantity);if(!offer)return false;
  return completeShopPurchase([{kind,type,quantity,price:quotedPrice??offer.price}],activeShop.id);
}
function clearShopCart(){shopCart.clear();}
function addShopCart(kind,type,quantity,price){
  if(!shopTradeLegal())return false;
  return shopCart.add(P,activeShop.inventory,kind,type,quantity,price);
}
function checkoutShopCart(version,shopId){
  if(version!==shopCart.version||!shopCart.size||!completeShopPurchase([...shopCart.values()],shopId))return false;
  clearShopCart();return true;
}
function currentSaleOffer(kind,type,quantity=1){
  return shopSaleOffer(P,kind,type,quantity,{equipmentBlocked:unlimitedArsenalActive,activeDeployables:(type==='trap'||type==='mine')&&countDeployables(type)>0});
}
function sellShopItem(kind,type,quantity=1){
  if(!shopOpen||!gameStarted||gameOver||!gamePaused||insideShop()!==activeShop)return false;
  const inventory=activeShop.inventory;
  if(restockShop(inventory,runSeconds))updateShopStockLabels(activeShop);
  const offer=currentSaleOffer(kind,type,quantity);if(!offer?.available)return false;
  if(kind!=='trophy'&&!returnShopStock(inventory,kind,type,quantity))return false;
  if(kind==='weapon'){
    const w=P.weapons.find(w=>w.type===type&&!w.assistanceOnly);
    if(!w||w.type==='pistol')return false;
    if(w===P.weapons[P.curWeapon])switchWeapon(P.weapons.findIndex(w=>w.type==='pistol'));
    const current=P.weapons[P.curWeapon];
    camera.remove(w.model);disposeObject3D(w.model,true);
    P.weapons.splice(P.weapons.indexOf(w),1);P.curWeapon=P.weapons.indexOf(current);
  }else if(kind==='ammo'){
    const w=P.weapons.find(w=>w.type===type&&!w.assistanceOnly);
    if(!w)return false;
    w.totalAmmo-=offer.amount*quantity;
  }else if(kind==='trophy'){
    P.trophies[type]-=quantity;addShopReputation(P,quantity);
    if(type!=='normal'&&!hunt.pack){
      const w=supplyWeapon();
      hunt.pack=true;w.totalAmmo+=w.baseMag*2;
      addFeed(gameMessage('huntPack',{n:w.baseMag*2}),3800);
    }
  }else return false;
  P.cash+=offer.price*quantity;recordShopTrade('sell',activeShop.id,[{kind,type,quantity,price:offer.price}],offer.price*quantity);updateShopStockLabels(activeShop);snd('trade');updateSlots();sceneDirty=true;return true;
}
function openShop(shop){
  if(!gameStarted||gamePaused||gameOver||isUpgradeOpen())return;
  const hit=shopInteraction();
  if(hit?.shop!==shop||hit.kind!=='counter')return;
  clearShopCart();
  activeShop=shop;shopOpen=true;gamePaused=true;resetCombatInput();unlockedResume=false;
  ForestHunter.assets.shopkeeperTrade(shop.keeper,true,menu.prefs.reduced);sceneDirty=true;
  if(document.pointerLockElement)document.exitPointerLock();
  document.getElementById('shop-screen').hidden=false;
  renderShop(true);updateShopInteraction();updateCursorState();
  document.getElementById('shop-screen').focus({preventScroll:true});
}
function closeShop(){
  if(!shopOpen)return;
  // Keep the position, orientation and movement state when leaving the UI.
  ForestHunter.assets.shopkeeperTrade(activeShop.keeper,false,menu.prefs.reduced);
  shopCatalog?.close();
  shopOpen=false;activeShop=null;clearShopCart();document.getElementById('shop-screen').hidden=true;
  updateNavigator();sceneDirty=true;
  requestPointerLockSafe(true);
}
function isUpgradeOpen(){
  return document.getElementById('upgrade-screen').style.display==='flex';
}
const movementAliases={up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight'};
function actionActive(action){
  const binding=menu.prefs.keys[action];
  return Boolean(keys[binding]||(action==='run'?binding==='ShiftLeft'&&keys.ShiftRight&&!menu.keyAction('ShiftRight'):keys[movementAliases[action]]));
}
function showOpticPower(model){
  const value=String(model.opticPower());
  DOM.wname.dataset.power=(menu.prefs.language==='en'?value:value.replace('.',','))+'×';
}
function setAimState(held){
  if(!held)huntField?.resetAim();
  if(held&&gpsRequested)return;
  if(P.weapons[P.curWeapon]?.melee)held=false;
  aimHeld=held;
  const msg=document.getElementById('msg');
  const weapon=P.weapons[P.curWeapon];
  // Stop immediately, even when both right-button events land between two frames.
  if(!held&&(weapon?.auto||weapon?.type==='bazooka')&&requiresAim(weapon)){shooting=false;shootOnce=false;}
  if(msg?._gameMessage?.key==='aimRequired'&&(held||!requiresAim(weapon))){
    clearTimeout(msg._t);msg.style.opacity=0;msg._gameMessage=null;
  }
  if(held&&!P.aiming&&weapon&&!weapon.deployable&&gameStarted&&!gamePaused&&!gameOver)snd('jacket',.56);
  P.aiming=Boolean(held&&weapon&&!weapon.deployable);
  renderer?.setForestScopeActive?.(P.aiming&&weapon.type==='sniper');
  document.body.classList.toggle('sled-view',!!weapon?.deployable);
  if(!weapon?.deployable)document.body.classList.remove('sled-action');
  document.body.classList.toggle('sobol-view',weapon?.type==='pistol');
  if(weapon?.type!=='pistol')document.body.classList.remove('sobol-inspect');
  document.body.classList.toggle('sobol-aim',P.aiming&&weapon.type==='pistol');
  document.body.classList.toggle('taiga-aim',P.aiming&&weapon.type==='sniper');
  if(P.aiming&&weapon.model?.opticPower)showOpticPower(weapon.model);
  if(!camera)return;
  camera.fov=P.aiming?weapon.zoom:75;
  camera.zoom=1;
  weapon?.model?.syncOptic?.();
  camera.updateProjectionMatrix();
}
// Aim changes affect accuracy. A slot change or interrupted input also
// cancels the held trigger and any outstanding two- or three-round burst.
function resetTrigger(){
  shooting=false;
  shootOnce=false;
  mods?.queue(null,0);
}
// Opera can consume mouseup during a gesture. Its setting is private, so
// track interrupted right presses, including heavy cuts where aimHeld is false.
let operaRightHeld=false;
function pauseForBrowser(){
  const showNotice=operaRightHeld;
  setPaused(true,false);
  if(showNotice&&gamePaused)menu.open('opera',document.getElementById('resume-btn'));
}
function confirmHuntExit(event){
  if(!gameStarted||gamePaused||gameOver||document.pointerLockElement!==renderer.domElement)return;
  event.preventDefault();
  event.returnValue=true;
  pauseForBrowser();
}
function resetCombatInput(){
  operaRightHeld=false;
  clearSledFocus();
  clearKeeperWarning();
  stowGps();
  keys={};
  resetTrigger();
  jumpQueued=false;
  P.weapons[P.curWeapon]?.model?.resetOptic?.();
  setAimState(false);
  if(camera){camera.position.x=0;camera.position.y=0;}
  viewBobX=0;viewBobY=0;
}
function updateCursorState(){
  updateShopInteraction();
  const showCursor=!gameStarted||gamePaused||(!gameOver&&unlockedResume)||isUpgradeOpen()||(gameOver&&!deathCinematic);
  document.body.classList.toggle('menu-open',showCursor);
  document.body.classList.toggle('gameplay-active',gameStarted&&!showCursor);
  if(renderer&&renderer.domElement)renderer.domElement.style.cursor=showCursor?'default':'none';
}
function resumeAfterLock(withoutLock=false){
  clearTimeout(lockTimer);lockPending=false;lockViaEscape=false;gamePaused=false;unlockedResume=withoutLock;
  document.getElementById('pause-screen').style.display='none';
  document.getElementById('menu-status').textContent='';
  const toast=document.getElementById('menu-toast');
  if(withoutLock)menu.toast('Щёлкните по игре для захвата курсора.');
  else if(toast.dataset.escapeHint==='1')toast.hidden=true;
  toast.dataset.escapeHint=withoutLock?'1':'0';
  processUpgradeQueue();updateCursorState();
}
function pointerLockFailed(requestId=lockRequestId){
  if(!lockPending||requestId!==lockRequestId||document.pointerLockElement===renderer?.domElement)return;
  const viaEscape=lockViaEscape;
  clearTimeout(lockTimer);lockPending=false;lockViaEscape=false;
  if(gameStarted&&!gameOver&&!isUpgradeOpen()){
    if(viaEscape){resumeAfterLock(true);return;}
    setPaused(true,false);
    document.getElementById('menu-status').textContent='Не удалось захватить мышь. Нажмите «Продолжить охоту», чтобы повторить.';
    menu.toast('Захват мыши недоступен. Охота приостановлена.');
  }
}
function requestPointerLockSafe(viaEscape=false){
  if(!renderer||!renderer.domElement||gameOver||isUpgradeOpen())return;
  if(document.pointerLockElement===renderer.domElement){resumeAfterLock();return;}
  if(lockPending)return;
  const requestId=++lockRequestId;
  lockViaEscape=viaEscape;unlockedResume=false;
  lockPending=true;gamePaused=true;resetCombatInput();updateCursorState();
  lockTimer=setTimeout(()=>pointerLockFailed(requestId),1800);
  try{
    const result=renderer.domElement.requestPointerLock();
    if(result&&typeof result.catch==='function')result.catch(()=>pointerLockFailed(requestId));
  }catch(e){pointerLockFailed(requestId);}
}
function setPaused(paused,requestLock=true,viaEscape=false){
  if(!gameStarted||gameOver||isUpgradeOpen())return;
  const ps=document.getElementById('pause-screen');
  if(paused){
    clearTimeout(lockTimer);lockPending=false;lockViaEscape=false;unlockedResume=false;gamePaused=true;
    if(document.getElementById('menu-toast').dataset.escapeHint==='1'){document.getElementById('menu-toast').hidden=true;document.getElementById('menu-toast').dataset.escapeHint='0';}
    document.getElementById('menu-status').textContent='';
    resetCombatInput();ps.style.display='flex';
    const w=P.weapons[P.curWeapon];
    document.getElementById('pw').textContent=w?`Оружие: ${w.name}`:'Оружие: нет';
    menu.pauseStats(P,SETTINGS.difficulty,runSeconds,runContracts);renderHuntLog(false);
    if(document.pointerLockElement)document.exitPointerLock();
    menu.focus('resume-btn');
  }else if(requestLock){
    if(document.getElementById('menu-status').textContent)document.getElementById('menu-toast').hidden=true;
    document.getElementById('menu-status').textContent='';
    requestPointerLockSafe(viaEscape);
  }
  updateCursorState();
}
function togglePause(){
  setPaused(!gamePaused,true);
}
function updateRecordText(){menu.refreshRecords();}
async function toggleFullscreen(){
  try{
    if(!document.fullscreenElement)await document.documentElement.requestFullscreen();
    else await document.exitFullscreen();
  }catch(e){menu.toast('Полноэкранный режим недоступен в этом браузере');}
}
function updateFullscreenButtons(){
  const expanded=Boolean(document.fullscreenElement);
  document.querySelectorAll('.fullscreen-btn').forEach(btn=>{
    btn.classList.toggle('is-fullscreen',expanded);
    const label=btn.querySelector('span')||btn;
    label.textContent=expanded?'Выйти из полного экрана':'На весь экран';
  });
}

function loadSavedSettings(){
  const saved=readJson(SETTINGS_STORAGE_KEY,null);
  if(!saved)return;
  if(DIFFICULTIES[saved.difficulty]){SETTINGS.difficulty=saved.difficulty;SETTINGS.diff=DIFFICULTIES[saved.difficulty];}
  if(isGraphicsQuality(saved.quality))SETTINGS.quality=saved.quality;
  if(Number.isFinite(saved.sensitivity))SETTINGS.sensitivity=Math.max(.0012,Math.min(.0036,saved.sensitivity));
  if(Number.isFinite(saved.volume))SETTINGS.volume=Math.max(0,Math.min(1,saved.volume));
}
function saveSettings(){
  writeJson(SETTINGS_STORAGE_KEY,{difficulty:SETTINGS.difficulty,quality:SETTINGS.quality,sensitivity:SETTINGS.sensitivity,volume:SETTINGS.volume});
}
function applyAdaptiveVisualBudget(){
  if(!renderer||!environment)return;
  environment.applyVisualBudget({
    renderer,quality:SETTINGS.quality,adaptiveLevel:PERF.adaptiveLevel,
    devicePixelRatio:window.devicePixelRatio||1,width:window.innerWidth,height:window.innerHeight,
    sunLight
  });
  updateShopVisuals();
  FX.prepareEffects(renderer,camera);
  sceneDirty=true;
}
function resetFrameSampling(){
  frameMeter.reset();PERF.sampling=false;PERF.lastFps=null;PERF.slowWindows=0;PERF.fastWindows=0;
  const label=document.getElementById('fps-indicator');if(label&&label.textContent!=='FPS —')label.textContent='FPS —';
}
function updateAdaptivePerformance(rawDt){
  if(!PERF.sampling){PERF.sampling=true;return;}
  const sample=frameMeter.observe(rawDt);if(!sample)return;
  PERF.lastFps=sample.fps;
  const previous=PERF.adaptiveLevel;
  const next=stepAdaptiveWindow({level:previous,slow:PERF.slowWindows,fast:PERF.fastWindows},sample.adaptiveFps,ADAPTIVE_RECOVERY_WINDOWS);
  PERF.slowWindows=next.slow;PERF.fastWindows=next.fast;
  if(next.level!==previous){
    // Crossing level zero on these presets changes every shadow shader.
    // Keep measuring, but decide from a fresh window once the scope is down.
    if(P.aiming&&P.weapons[P.curWeapon]?.type==='sniper'&&
       (SETTINGS.quality==='high'||SETTINGS.quality==='ultra')&&
       (previous===0||next.level===0))return;
    PERF.adaptiveLevel=next.level;applyAdaptiveVisualBudget();
    addFeed(gameMessage(next.level>previous?'adaptiveLower':next.level===0?'adaptiveRestore':'adaptivePartialRestore'),2600);
  }
}
const reducedMenuMotion=matchMedia('(prefers-reduced-motion: reduce)');
reducedMenuMotion.addEventListener('change',updateMenuBackground);
function updateMenuBackground(){
  document.body.classList.toggle('ui-live-background',Boolean(!gameStarted&&previewCamera&&!menu.prefs.reduced&&!reducedMenuMotion.matches));
}
function setQuality(value,notify=false){
  value=normalizeGraphicsQuality(value);
  SETTINGS.quality=value;
  if(notify){PERF.adaptiveLevel=0;resetFrameSampling();}
  if(!renderer)return;
  // Preserve color and visibility across quality/adaptive transitions.
  renderer.toneMappingExposure=1.02;
  applyAdaptiveVisualBudget();
  const vignette=document.getElementById('cinematic-vignette');if(vignette)vignette.style.opacity=value==='low' ? .55 : 1;
  if(notify)addFeed(gameMessage('qualityChanged',{quality:gameMessage('quality.'+value)}));
}
function syncSettingControls(source){
  const cls=source.className.split(' ').find(c=>c.endsWith('-select')||c.endsWith('-range'));
  if(!cls)return;
  document.querySelectorAll('.'+cls).forEach(el=>{if(el!==source)el.value=source.value;});
}
function applySettingControl(el,notify=false){
  syncSettingControls(el);
  if(el.classList.contains('difficulty-select')){
    if(gameStarted){el.value=SETTINGS.difficulty;return;}
    SETTINGS.difficulty=el.value;SETTINGS.diff=DIFFICULTIES[el.value]||DIFFICULTIES.normal;
  }
  if(el.classList.contains('quality-select')){setQuality(el.value,notify);document.querySelectorAll('.quality-select').forEach(control=>control.value=SETTINGS.quality);}
  if(el.classList.contains('sensitivity-range')){
    SETTINGS.sensitivity=0.002*(Number(el.value)/100);
    document.querySelectorAll('.sensitivity-value').forEach(v=>v.textContent=el.value+'%');
  }
  if(el.classList.contains('volume-range')){
    SETTINGS.volume=Number(el.value)/100;
    audio.setVolume(SETTINGS.volume);
    document.querySelectorAll('.volume-value').forEach(v=>v.textContent=el.value+'%');
  }
  saveSettings();
}
function initSettingsControls(){
  document.querySelectorAll('.difficulty-select').forEach(el=>el.value=SETTINGS.difficulty);
  document.querySelectorAll('.quality-select').forEach(el=>el.value=SETTINGS.quality);
  const sens=Math.round(SETTINGS.sensitivity/.002*100);
  const vol=Math.round(SETTINGS.volume*100);
  document.querySelectorAll('.sensitivity-range').forEach(el=>el.value=String(sens));
  document.querySelectorAll('.volume-range').forEach(el=>el.value=String(vol));
  document.querySelectorAll('.difficulty-select,.quality-select,.sensitivity-range,.volume-range').forEach(el=>{
    const evt=el.tagName==='SELECT'?'change':'input';
    el.addEventListener(evt,()=>applySettingControl(el,gameStarted));
  });
  document.querySelectorAll('#start-settings select,#start-settings input').forEach(el=>applySettingControl(el,false));
}
function spawnInitialBoars(){
  const count=Math.min(CFG.startBoars,boarCap(P.level,CFG,SETTINGS.diff.capBonus));
  for(let i=0;i<count;i++){
    const pos=forestSpawn(true);
    if(!pos)break; // Later regular spawns replenish the population.
    const b=new Boar(pos,1,false,chooseVariant(P.level,Math.random()));
    b.foraging=i>0;
    boars.push(b);
  }
}

// ===== INIT =====
function applyWeatherSettings(p){
  if(!environment?.weather())return;
  const weather=environment.weather(),previous=weather.winter;
  weather.configure(p,!gameStarted);
  if(gameStarted&&!gameOver&&previous!==weather.winter){
    const pos=playerObj.position;
    if(Math.max(Math.abs(pos.x),Math.abs(pos.z))>CFG.worldSize/2){
      // Changing season in the pause menu must never trap the player under the ice.
      if(weather.winter){
        const floor=playerFloorHeight(pos.x,pos.z);
        if(pos.y<floor){pos.y=floor;P.vel.y=0;P.onGround=true;}
        P.breath=createBreath();seaGlass.hidden=true;breathPanel.hidden=true;
      }else if(pos.y>playerFloorHeight(pos.x,pos.z)+.01)P.onGround=false;
    }
  }
  environment.updateEnvironmentVisuals(0);
  sceneDirty=true;
}
function init(){
  cacheDom();
  loadSavedSettings();
  initSettingsControls();
  menu.init({isStarted:()=>gameStarted,fullscreen:toggleFullscreen,updateFullscreen:updateFullscreenButtons,resetSettings:()=>{document.querySelectorAll('#start-settings select,#start-settings input').forEach(el=>{if(el.classList.contains('difficulty-select')&&gameStarted)return;el.value=el.classList.contains('difficulty-select')?'normal':el.classList.contains('quality-select')?'medium':el.classList.contains('sensitivity-range')?'100':'70';applySettingControl(el,false);});},sound:()=>{audio.resume();snd('ui');},resumeAudio:()=>audio.resume(),preferencesChanged:p=>{applyWeatherSettings(p);audio.setChannelVolume('effects',p.effectVolume/100);audio.setChannelVolume('interface',p.interfaceVolume/100);audio.setChannelVolume('music',p.musicVolume/100);updateMenuBackground();applyGameLanguage(p.language);applyArsenalPreference();}});
  updateRecordText();
  updateFullscreenButtons();
  initRuntimeCache();
  initAudio();
  clock=new THREE.Clock();
  scene=new THREE.Scene();
  scene.background=new THREE.Color(0xa0aaa4);
  scene.fog=new THREE.FogExp2(0xa0aaa4,0.0105);

  camera=new THREE.PerspectiveCamera(75,window.innerWidth/window.innerHeight,0.1,800);
  renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance',precision:'highp',forestOptics:true});
  renderer.setSize(window.innerWidth,window.innerHeight,false);
  renderer.domElement.style.width='100%';
  renderer.domElement.style.height='100%';
  renderer.outputEncoding=THREE.sRGBEncoding;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.02;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  document.getElementById('gc').appendChild(renderer.domElement);

  // Lights
  const amb=new THREE.AmbientLight(0xa2adb0,.26);scene.add(amb);
  const hemi=new THREE.HemisphereLight(0xc4d9e8,0x77705a,.72);scene.add(hemi);
  sunLight=new THREE.DirectionalLight(0xffdfaa,1.12);
  sunLight.position.set(90,58,60);sunLight.castShadow=false;
  sunLight.shadow.camera.left=-36;sunLight.shadow.camera.right=36;
  sunLight.shadow.camera.top=36;sunLight.shadow.camera.bottom=-36;
  sunLight.shadow.camera.near=20;sunLight.shadow.camera.far=220;
  sunLight.shadow.mapSize.set(1024,1024);sunLight.shadow.bias=-0.00035;sunLight.shadow.normalBias=.035;
  scene.add(sunLight);scene.add(sunLight.target);
  const fill=new THREE.DirectionalLight(0x91b4d2,.20);fill.position.set(-80,55,-60);scene.add(fill);
  environment=createEnvironmentSystem({
    contactHeight:walkSurfaceHeight,
    THREE,scene,CFG,VISUAL_MAX,structureBoxes,renderer,
    registerTree:_regTree,prepareShops:createShops,shopFootprint,
    registerPropMesh:mesh=>_propMeshes.push(mesh),
    registerShootableProp:prop=>shootableProps.push(prop),
    getPlayer:()=>playerObj,getBoars:()=>boars,
    getShop:()=>shops[0],getSunLight:()=>sunLight,getReducedMotion:()=>menu.prefs.reduced||reducedMenuMotion.matches,weatherLights:{hemi,ambient:amb,fill}
  });
  huntField=ForestHunter.game.createHuntField({THREE,scene,camera,player:P,actors:()=>boars,now:()=>runSeconds,
    live:b=>boarContactActive(b)&&b.mesh.visible,ground:(x,z)=>environment.groundHeight(x,z),obstacle:firstObstacleHit,trace:traceShot,
    prop:nearestPropHit,FX,BS,notify:(key,args)=>addFeed(gameMessage(key,args)),english:huntEnglish});
  environment.createSkyEnvironment();

  playerObj=new THREE.Object3D();
  playerObj.position.set(0,CFG.playerHeight,0);
  playerObj.add(camera); scene.add(playerObj);

  precacheAssets();
  FX._init();
  modView=ForestHunter.ui.createWorkshopView(THREE,scene,()=>menu.prefs.reduced);
  mods=modRules.create({THREE,P,hunt,now:()=>runSeconds,animals:()=>boars,placed:()=>deployables,
    view:modView,trigger:triggerDeployable,remove:removeDeployable,ground:walkSurfaceHeight,
    walk:moveBoarSafely,player:()=>playerObj.position,grenade:fireGrenade,
    charging:b=>b.state===BS.CHARGE||b.state===BS.ATTACK,
    lure:(b,p,end)=>{b.lure=p;b.lureUntil=end;b.state=BS.CHASE;b.braking=0;b.route=b.ram=b.track=null;},
    beep:id=>{snd('gpsTarget');showMsg((huntEnglish()?'Trap activated #':'Сработал капкан № ')+id,2400);},
    clearDistance:(ray,range)=>Math.min(range,firstObstacleHit(ray,range)?.distance??range,
      nearestPropHit(new THREE.Raycaster(ray.origin,ray.direction,0,range))?.hit.distance??range)
  });
  environment.createWorld();
  for(const root of scene.children){
    if(root.name==='forest-rocks'||root.name==='forest-boulders')breakableProps.push(root);
  }
  // One non-shadow-casting warm fixture, only active in a nearby interior.
  shopInteriorLight=new THREE.PointLight(0xffe6bf,1.45,12,1.35);
  shopInteriorLight.name='shop-interior-light';shopInteriorLight.visible=false;shopInteriorLight.matrixAutoUpdate=false;scene.add(shopInteriorLight);
  playerObj.position.y=environment.groundHeight(playerObj.position.x,playerObj.position.z)+CFG.playerHeight;P.onGround=true;
  environment.initWeather();
  applyWeatherSettings(menu.prefs);
  setQuality(SETTINGS.quality,false);
  previewCamera=new THREE.PerspectiveCamera(54,window.innerWidth/window.innerHeight,.1,800);
  updateMenuBackground();
  const blade=addWeapon('sword'),sidearm=addWeapon('pistol');
  blade.model.visible=false;sidearm.model.visible=true;P.curWeapon=P.weapons.indexOf(sidearm);
  renderer.includeForestActors?.([sidearm.model,blade.model]);
  gpsVisual=ForestHunter.assets.createNavigatorVisual(THREE,sidearm.model);camera.add(gpsVisual);
  stashField=initCaches();
  updateSlots();

  // Первые противники создаются после выбора сложности и нажатия «Начать охоту».




  if(inputHistory){
    for(const kind of ['pointerlockchange','visibilitychange'])document.addEventListener(kind,()=>recordPerformance(kind));
    for(const kind of ['focus','blur'])window.addEventListener(kind,()=>recordPerformance(kind));
    const button=document.createElement('button');
    button.type='button';button.className='menu-btn';button.id='save-perf-report';
    const label=()=>{button.textContent=menu.prefs.language==='en'?'Save performance report':'Сохранить отчёт о работе игры';};
    label();
    document.addEventListener('pointerlockchange',label);
    document.getElementById('resume-btn').after(button);
    button.addEventListener('click',()=>{
      const file=new Blob([JSON.stringify(window.forestPerformanceSnapshot())],{type:'application/json'});
      const url=URL.createObjectURL(file),link=document.createElement('a');
      link.href=url;link.download='ForestHunter-performance-'+Date.now()+'.json';
      try{link.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
    });
  }
  // Events
  document.addEventListener('mousemove',e=>{
    if(!gameStarted||gamePaused||gameOver)return;
    // Unlocked fallback may accept keyboard input, never unconfined mouse look.
    if(document.pointerLockElement!==renderer.domElement)return;
    // A native mouse gesture can consume the release even without navigation.
    if(operaRightHeld&&!(e.buttons&2)){pauseForBrowser();return;}
    if(aimHeld&&!(e.buttons&2))setAimState(false);
    const age=performance.now()-e.timeStamp;
    const delta=mouseLookDelta(e.movementX,e.movementY,SETTINGS.sensitivity,age,mouseDeltaScratch);
    inputHistory?.mouse(e.movementX,e.movementY,age,!!delta);
    if(!delta){frameDiagnostics?.rejectMouse();return;}
    playerObj.rotation.y+=delta.yaw;
    camera.rotation.x+=delta.pitch;
    weaponSwayX=menu.prefs.reduced?0:Math.max(-.035,Math.min(.035,-e.movementX*.00028));
    weaponSwayY=menu.prefs.reduced?0:Math.max(-.025,Math.min(.025,e.movementY*.00022));
    camera.rotation.x=Math.max(-Math.PI/2,Math.min(Math.PI/2,camera.rotation.x));
  });
  document.addEventListener('pointerlockchange',()=>{
    updateCursorState();
    // An unlock notification is not a failed request. Only an explicit
    // pointerlockerror, rejected promise or timeout can fail a pending lock.
    const intent=pointerLockChangeIntent({locked:document.pointerLockElement===renderer.domElement,shopOpen,lockPending,gameStarted,gamePaused,gameOver,unlockedResume},isUpgradeOpen);
    if(intent==='exit')document.exitPointerLock();
    else if(intent==='resume')resumeAfterLock();
    else if(intent==='pause'){nativeUnlockAt=performance.now();setPaused(true,false);}
  });
  document.addEventListener('pointerlockerror',()=>pointerLockFailed());
  document.addEventListener('keydown',e=>{
    if(menu.dialogOpen()||e.defaultPrevented)return;
    if(shopOpen){shopCatalog.keydown(e);return;}
    if(isUpgradeOpen()){
      if(!upgradeChoiceArmed||e.repeat){if(e.code==='Enter'||e.code==='Space'||/^Digit[1-5]$/.test(e.code))e.preventDefault();return;}
      const cards=[...document.querySelectorAll('#uopts button:not(:disabled)')];
      const i=cards.indexOf(document.activeElement);
      if(e.code==='Tab'){
        const swap=document.getElementById('hunt-swap');
        const choices=swap.disabled?cards:[...cards,swap];
        e.preventDefault();choices[(choices.indexOf(document.activeElement)+(e.shiftKey?choices.length-1:1))%choices.length].focus();
        return;
      }
      if(/^Digit[1-5]$/.test(e.code)){e.preventDefault();cards[Number(e.code.slice(-1))-1]?.click();}
      else if(e.code==='ArrowRight'||e.code==='ArrowLeft'){e.preventDefault();cards[(Math.max(0,i)+(e.code==='ArrowRight'?1:cards.length-1))%cards.length]?.focus();}
      return;
    }
    if(e.code==='Escape'){
      e.preventDefault();
      if(!gameStarted||gameOver||isUpgradeOpen())return;
      if(e.repeat)return;
      if(!gamePaused||lockPending){setPaused(true,false);return;}
      // The browser may deliver its unlock notification before keydown.
      // Ignore that same gesture, not a fresh press once pause has settled.
      if(performance.now()-nativeUnlockAt<250)return;
      if(document.getElementById('pause-screen').style.display==='flex')setPaused(false,true,true);
      return;
    }
    if(!gameStarted||gameOver||gamePaused||(document.pointerLockElement!==renderer.domElement&&!unlockedResume))return;
    if(e.code===shopInteractKey()){
      e.preventDefault();
      if(!e.repeat){
        if(shopInteraction())interactShop();
        else{
          const ladder=nearbyLadder(),cache=focusedCache();
          if(focusedSled()||focusedSled('mine'))beginSledReturn();
          else if(cache&&stashField.open(cache)){updateSlots();updateHUD();updateNavigator();}
          else if(ladder)useLadder(ladder);
          else if(nearbyWell())drinkWater();
        }
      }
      return;
    }
    if(e.code==='KeyG'&&!menu.keyAction(e.code)&&!e.repeat&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!gpsRequested&&!climb){
      if(mods.secondary())e.preventDefault();
      return;
    }
    if(e.code==='KeyV'&&!menu.keyAction(e.code)&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
      const w=P.weapons[P.curWeapon];
      if(!menu.prefs.reduced&&!P.aiming&&!shooting&&!w?.reloading&&!w?.visualReloadLeft&&!gpsRequested){
        if(!w?.cut&&w?.model?.inspectView?.()&&(w.melee||w.type==='pistol'||w.deployable))snd('sobolLeather',.61);
      }
    }
    keys[e.code]=true;
    if(menu.keyAction(e.code)==='jump'&&!e.repeat){e.preventDefault();jumpQueued=true;}
    if(menu.keyAction(e.code)==='reload'||(e.code==='KeyK'&&menu.prefs.keys.reload==='KeyR'&&!menu.keyAction(e.code)))reload();
    if(/^Digit[0-9]$/.test(e.code))switchWeapon((Number(e.code[5])+9)%10);
  });
  document.addEventListener('keyup',e=>{if(e.code===shopInteractKey())sledHold=null;keys[e.code]=false;if(e.code==='Escape')nativeUnlockAt=-Infinity;});
  document.addEventListener('mousedown',e=>{
    if(!gameStarted||gamePaused||gameOver)return;
    if(document.pointerLockElement!==renderer.domElement){requestPointerLockSafe();updateCursorState();return;}
    if(e.button===2)operaRightHeld=menu.isOpera();
    if(gpsRequested){
      if(e.button===0){gpsMode=gpsMode==='map'?'compass':'map';if(menu.prefs.uiSound)snd('gpsMode');updateNavigator();updateHUD();}
      if(e.button===2)cycleNavigator();
      return;
    }
    const held=P.weapons[P.curWeapon];
    if(held?.melee){
      if((e.button===0||e.button===2)&&!shopOpen&&!climb)startSword(held,e.button===2);
      return;
    }
    if(e.button===1&&!climb){e.preventDefault();mods.secondary();return;}
    if(e.button===0&&!shooting){
      shooting=true;shootOnce=true;
      // A quick click may begin and end between two animation frames.
      // The weapon gate still enforces reload, magazine and fire interval.
      shoot();
    }
    if(e.button===2)setAimState(true);
  });
  document.addEventListener('wheel',e=>{
    if(!gameStarted||gamePaused||gameOver||(document.pointerLockElement!==renderer.domElement&&!unlockedResume)||!e.deltaY)return;
    const model=P.weapons[P.curWeapon]?.model;
    if(P.aiming&&model?.adjustOptic){
      e.preventDefault();
      model.adjustOptic(e.deltaY,e.deltaMode);
      showOpticPower(model);
      return;
    }
    const count=P.weapons.length+(hunt.gps?1:0);
    if(count<2)return;
    e.preventDefault();
    const current=gpsRequested?P.weapons.length:P.curWeapon;
    const next=(current+(e.deltaY>0?1:-1)+count)%count;
    if(next===P.weapons.length)equipGps();
    else switchWeapon(next);
  },{passive:false});
  document.addEventListener('mouseup',e=>{
    if(e.button===2)operaRightHeld=false;
    if(e.button===0){shooting=false;shootOnce=false;}
    if(e.button===2&&!gpsRequested)setAimState(false);
  });
  document.addEventListener('contextmenu',e=>{if(gameStarted&&!gamePaused&&!gameOver)e.preventDefault();});
  const hud=document.getElementById('hud');
  hud.setAttribute('inert','');
  document.getElementById('start-btn').addEventListener('click',()=>{
    if(gameStarted)return;
    document.getElementById('start-screen').style.display='none';
    hud.removeAttribute('inert');
    hud.style.display='block';
    P.knockback=null;gameStarted=true;updateMenuBackground();
    gamePaused=true;
    const shop=shops[0];
    playerObj.position.set(shop.x,playerFloorHeight(shop.x,shop.z),shop.z);
    playerObj.updateMatrixWorld(true);
    staffGuardPost(shop.defense,ForestHunter.ai.shopGuards.posts[0]);
    updateGuardStatus();
    applyArsenalPreference();
    updateCursorState();
    spawnInitialBoars();
    stashField.start();
    renderer.includeForestActors?.(boars.map(b=>b.mesh));
    updateNavigator();
    startNewContract();
    resetCombatInput();
    requestPointerLockSafe();
    audio.resume();
  });
  document.getElementById('shop-close').addEventListener('click',closeShop);
  document.getElementById('resume-btn').addEventListener('click',()=>setPaused(false,true));
  document.getElementById('new-hunt-btn').addEventListener('click',()=>{try{sessionStorage.setItem('forestHunterOpenHunt','1');}catch(e){}location.reload();});
  document.getElementById('death-home-btn').addEventListener('click',()=>location.reload());
  document.querySelectorAll('.fullscreen-btn').forEach(btn=>btn.addEventListener('click',toggleFullscreen));
  document.addEventListener('fullscreenchange',updateFullscreenButtons);
  // Keep the handler registered while setPaused clears inputs. Removing the
  // last beforeunload handler during dispatch lost Opera's confirmation.
  window.addEventListener('beforeunload',confirmHuntExit);
  window.addEventListener('blur',()=>{if(gameStarted&&!gamePaused&&!gameOver&&!isUpgradeOpen())setPaused(true,false);else resetCombatInput();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)audio.updateNature(null,0,false);
    if(document.hidden&&gameStarted&&!gamePaused&&!gameOver&&!isUpgradeOpen())setPaused(true,false);});
  renderer.domElement.addEventListener('webglcontextrestored',()=>{
    FX.shadowProfile=null;FX.prepareEffects(renderer,camera);sceneDirty=true;
  });
  window.addEventListener('resize',()=>{
    camera.aspect=window.innerWidth/window.innerHeight;
    camera.updateProjectionMatrix();
    if(previewCamera){previewCamera.aspect=camera.aspect;previewCamera.updateProjectionMatrix();}
    applyAdaptiveVisualBudget();sceneDirty=true;
  });

  updateCursorState();menu.focus('hunt-btn');
  try{if(sessionStorage.getItem('forestHunterOpenHunt')){sessionStorage.removeItem('forestHunterOpenHunt');menu.open('hunt',document.getElementById('hunt-btn'));}}catch(e){}
  animate();
  document.documentElement.dataset.forestBoot='ready';
}

let _frameN=0;
function animate(){
  requestAnimationFrame(animate);
  _frameN++;
  const active=gameStarted&&!gamePaused&&!gameOver;
  const rawDt=clock.getDelta(),dt=mods.time(Math.min(rawDt,0.1),active);
  if(!active&&PERF.sampling)resetFrameSampling();
  const measure=Boolean(active&&frameDiagnostics);
  let mark=measure?performance.now():0,playerMs=0,environmentMs=0,boarMs=0,otherMs=0,renderMs=0;
  if(active){
    runSeconds+=dt;modView.begin(dt);
    if(bossSpawnPending&&runSeconds>=bossSpawnAt){bossSpawnPending=false;bossSpawnAt=0;spawnBoss();}
    if(contract?.completed&&runSeconds>=contract.nextAt)startNewContract();
    updateCombo(dt);
    spawnTimer+=dt*1000;
    if(spawnTimer>=CFG.respawnDelay*SETTINGS.diff.spawnMult){spawnTimer=0;spawnBoar();}
    updateShopTrails();
    updateShopDoors(dt);
    updateLookouts();
    updatePlayer(dt);
    updateShopkeepers(dt,rawDt);
    // The first interval spans the menu. Start the meter on the next
    // frame so that its initial sample also excludes first-scene upload.
    if(lastSceneMode==='live')updateAdaptivePerformance(rawDt);
    updateViewMotion(dt);
    if(measure){const now=performance.now();playerMs=now-mark;mark=now;}
    environment.updateEnvironmentVisuals(dt);
    if(measure){const now=performance.now();environmentMs=now-mark;mark=now;}
    const pp=playerObj.position;
    const tracking=deployables.some(d=>!d.triggered);
    for(let i=boars.length-1;i>=0&&!gameOver;i--){
      const b=boars[i];if(b.removed)continue;
      if(tracking&&!b.dead)sampleSledFeet(b,true);
      b.update(dt,pp);
    }
    if(!gameOver&&!gamePaused&&shops[0]?.defense.guards.length){
      shops[0].defense.update(dt,runSeconds,boars,menu.prefs.reduced);
      updateGuardStatus();
    }
    if(measure){const now=performance.now();boarMs=now-mark;mark=now;}
    if(!gameOver&&!gamePaused){
      if(P.radar&&_frameN%4===0)updateRadarDots();
      FX.update(dt);
      if(!gamePaused&&!gameOver)advanceRockets(dt);
    }
    // A lethal attack or rocket impact ends simulation for this frame.
    if(!gameOver&&!gamePaused){
      for(let i=pickups.length-1;i>=0;i--){
        const p=pickups[i];
        p.update(dt);
        if(p.age>CFG.pickupLifetime&&supportDistanceSq(pp,p.mesh.position,relativeHeight(pp),p.mesh.position.y-p.supportY)>900)removePickupAt(i);
      }
      huntField.update();
      stashField.update(runSeconds,dt);
      mods.tick(dt);
      updateDeployables(dt);
      updateSledFocus(dt);
      updateReloads(dt);
      if(_frameN%2===0)environment.updateCampfires(performance.now()*0.003);
      // Shoot handling
      const w=P.weapons[P.curWeapon];
      mods.follow(()=>shoot(true));
      if(shooting&&w){
        if(w.auto&&w.trigger!=='three')shoot();
        else if(shootOnce)shoot();
      }
      checkPickups();
      updateShopHud();
      if(_frameN%4===0){updateHUD();updateNavigator();}
      updateShopInteraction();
      if(_frameN%30===0&&menu.prefs.fps){const label=document.getElementById('fps-indicator');const text=PERF.lastFps===null?'FPS —':'FPS '+Math.round(PERF.lastFps);if(label.textContent!==text)label.textContent=text;}
    }
  }
  updateWorkshopHud(active);
  audio.updateNature(environment.weather().sound,menu.prefs.natureVolume/100,gameStarted&&!gamePaused&&!gameOver&&!document.hidden);
  if(deathCinematic)updateDeathCinematic(dt);
  if(measure){const now=performance.now();otherMs=now-mark;mark=now;}
  const mode=sceneRenderMode({started:gameStarted,paused:gamePaused,over:gameOver,cinematic:Boolean(deathCinematic),preview:Boolean(document.body.classList.contains('ui-live-background')&&previewCamera)});
  if(mode!==lastSceneMode){sceneDirty=true;lastSceneMode=mode;}
  if(mode==='preview'){
    const now=performance.now();if(sceneDirty||now-lastPreviewFrame>=83){lastPreviewFrame=now;previewClock+=.0025;
      previewCamera.position.set(26+Math.sin(previewClock)*5,6.4,39+Math.cos(previewClock)*5);
      previewCamera.lookAt(-12,2,-20);renderer.render(scene,previewCamera);sceneDirty=false;
    }
  }else if(mode==='live'||(mode==='static'&&sceneDirty)){
    // A constant light count avoids recompiling every lit material mid-frame.
    FX.blast.syncLight(FX.explosionLightPool.find(f=>f.active&&f.rocket)
      ||FX.flashPool.find(f=>f.active&&f.rocket));
    const view=P.weapons[P.curWeapon]?.model;
    const render=()=>{
      if(view?.visible)view.renderOptic?.(renderer,scene,camera,SETTINGS.quality,PERF.adaptiveLevel,environment.selectCrowns);
      withShopViewClearance(drawFieldView);
    };
    if(active&&P.aiming&&P.weapons[P.curWeapon]?.sight==='thermal')modView.vision(boars,render);
    else if(active&&boosts.sense>runSeconds)modView.vision(boars,render,playerObj.position);
    else render();
    sceneDirty=false;
  }
  if(measure){renderMs=performance.now()-mark;frameDiagnostics.record(rawDt*1000,playerMs,environmentMs,boarMs,otherMs,renderMs);recordPerformance("frame",rawDt*1000,renderMs);}
}

init();
}
