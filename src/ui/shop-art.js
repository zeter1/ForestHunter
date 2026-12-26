// Artwork is shared by the picker, item details and cart. Create it only on a counter visit.
(()=>{
'use strict';
const G=ForestHunter.game;
const assets={};
for(const name of Object.keys(G.SHOP_PRICES))assets[name]='src/assets/hud-icons/'+name+'.png';
for(const name of ['armor','explode','mag','reload'])assets[name]='src/assets/upgrade-icons/'+name+'.png';
const icon=(name,cl='')=>'<svg aria-hidden="true" class="i '+cl+'"><use href="#ar-'+name+'"/></svg>';
const picture=(key,cl='')=>'<img alt="" draggable="false" class="shop-preview product '+key+' '+cl+'" src="'+assets[key]+'">';
const vector=(svg)=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="520" height="264" viewBox="0 0 260 132">'+svg+'</svg>');
assets.gps=vector(`<g transform="translate(130 66) rotate(9)">
  <rect x="-34" y="-65" width="17" height="27" rx="6" fill="#222c26"/>
  <rect x="-41" y="-58" width="82" height="118" rx="12" fill="#252c26" stroke="#131d19" stroke-width="5"/>
  <rect x="-35" y="-54" width="70" height="108" rx="8" fill="#485447" stroke="#98a082" stroke-width="2"/>
  <rect x="-30" y="-44" width="60" height="71" rx="4" fill="#98c39b" stroke="#121e1d" stroke-width="5"/>
  <path d="M-27 4L-4-7 11 0 27-9V24H-27Z" fill="#417865"/><path d="M-27-23L2-16 9 2 27 9" stroke="#fcefaa" stroke-width="4" fill="none"/>
  <path d="M-8 7L0-17 9 7 0 2Z" fill="#0c8ce1" stroke="white" stroke-width="2"/>
  <circle cy="41" r="10" fill="#d48633" stroke="#172320" stroke-width="4"/><path d="M-28 41h13m30 0h13" stroke="#1b231e" stroke-width="10"/>
</g>`);
function metal(id,stops,vertical=false){
  return '<linearGradient id="'+id+'" '+(vertical?'x2="0" y2="1"':'')+'>'+stops.split(' ').map((color,i,colors)=>'<stop offset="'+i/(colors.length-1)+'" stop-color="#'+color+'"/>').join('')+'</linearGradient>';
}
const palette='<defs>'+metal('brass','684524 db9d50 fff1bd dfa85b a26b35 5c3821 cf9257')+metal('cu','58321b bd6a37 f1b977 b76a39 693421 c06f3e')+metal('red','782114 e24a2d f1754a b83422 781e16 ac3022')+metal('metal','282e30 848d8f d0d5c9 565d5d 303a3d 818788')+metal('green','3c4334 8d9466 c5c08b 969959 58653f 414530 686d48')+metal('box','606649 3c432e 4b4c37',true)+metal('fabric','ce5842 963124 74201b',true)+metal('band','baa781 e6d9ba b09570',true)+'</defs>';
function cartridge(t){
 const shell=t==='shotgun',small=['smg','pistol'].includes(t);
 const body=shell?'<rect x="-12" y="-75" width="24" height="75" rx="2" fill="url(#red)"/><path d="M-12-71h24M-12-68h24M-12-64h24M-12-27h24M-12-23h24" stroke="#35170f" opacity=".55"/><path d="M-12-75q12-4 24 0" fill="#ec9570"/><rect x="-12" y="-19" width="24" height="17" fill="url(#brass)"/>':small?'<path d="M-9-24v-8Q-8-45 0-46Q8-45 9-32v8Z" fill="url(#cu)"/><rect x="-10" y="-31" width="20" height="27" fill="url(#brass)"/>':'<path d="M-5-49v-15L0-85L5-64v15" fill="url(#cu)"/><path d="M-6-58H6v9l3 5v41H-9v-41l3-5Z" fill="url(#brass)"/><path d="M-6-49H6M-9-44H9" stroke="#b2854a"/>';
 const w=shell?13:small?10:9;
 return body+'<rect x="-'+(w-2)+'" y="-5" width="'+(w*2-4)+'" height="4" fill="url(#cu)"/><rect x="-'+w+'" y="-2" width="'+(w*2)+'" height="4" rx="1" fill="url(#brass)"/>';
}
function pack(t,label,trim){
 let bullets='';
 const number=t==='shotgun'?3:4;
 for (let i=0;i<number;i++)bullets+='<g transform="translate('+(t==='shotgun'?163+i*26:158+i*20)+' '+(108-i%2*4)+') scale('+(t==='sniper'?1.16:t==='pistol'||t==='smg'?1.12:1)+')">'+cartridge(t)+'</g>';
 return vector(palette+'<g transform="translate(24 42) skewY(4)"><path d="M0 0 44-27H173L129 0Z" fill="#8a8b61" stroke="#b5ac80"/><path d="M129 0 173-27V39L129 66Z" fill="#34382a"/><path d="M0 0H129V66H0Z" fill="url(#box)" stroke="#858461"/><path fill="none" d="M0 13H129L173-14M2 62H128" stroke="#20251b" stroke-width="2"/><path fill="none" d="M0 1H129L173-26" stroke="#c1b892"/><path d="M11 66V0L55-27H74L30 0V66Z" fill="'+trim+'"/><path d="M11 0h19" stroke="#faf3c6"/><path d="M88-23h55L119-9H65Z" fill="#42462f"/><path d="M88-21h41m-46 3h43m-47 3h33" stroke="#bfb593" stroke-width="1.5"/><rect x="38" y="20" width="82" height="37" rx="2" fill="#d8c99e"/><text x="79" y="43" font-family="Arial" font-weight="800" text-anchor="middle" font-size="17" fill="#33362a">'+label+'</text><path d="M43 49h32m3 0h23m2 0h10" stroke="#36372e" stroke-width="2"/></g>'+bullets);
}
// Workshop emblems use the same brass finish as ammunition and the counter trim.
const tools={
  precision:'<circle r="22"/><path d="M0-32v20M0 12v20M-32 0h20M12 0h20"/><circle r="3" fill="#ffd974"/>',
  choke:'<path d="M-30-21h12l30 11h18M-30 21h12L12 10h18M-30 0h60M-30-10l26 5m-26 15 26-5"/>',
  brake:'<path d="M-32-7h14v-7h44v28h-44V7h-14m35-13v12m12-12v12M-8-6v12M-14-23l-8-8M-1-23l-8-8m-5 54-8 8m21-8-8 8"/>',
  rapid:'<path d="M-30-22-9 0l-21 22M-10-22 11 0l-21 22M10-22 31 0 10 22" stroke-width="8"/>',
  power:'<g transform="rotate(32)"><path d="M0-36q11 13 11 27h-22q0-14 11-27Z" fill="#f3b354"/><path d="M-13 0h26v26h-26zM-14 34h28M-4 5v14"/></g>',
  buck:'<g fill="url(#brass)" stroke="#624323" stroke-width="1">'+[[0,0],[0,-23],[20,-11],[20,11],[0,23],[-20,11],[-20,-11]].map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="9"/>').join('')+'</g>',
  string:'<path d="M-32 0h65M21-10 33 0 21 10M-18 0l-12-10m12 10-12 10M4-30Q-21 0 4 30M4-30-17 0 4 30"/>',
  winch:'<circle r="23"/><circle r="8"/><path d="M-12-28h29M-12 28h29M0 0l26-18v-14"/>',
  burst:'<path d="M0-36 7-16 25-26 16-6 36 0 16 7 25 26 6 16 0 36-7 16-25 26-16 6-36 0-16-7-25-26-6-16Z" fill="#a96323"/><circle r="7" fill="#ffe1a0"/>',
  fuse:'<circle cy="5" r="25"/><path d="M0-32v11M-9-32H9M0 5 13-7m8-5 6-7M0 18v4M-17 5h4M0-11v4"/>',
  spring:'<path d="M-14-33v8L18-15Q26-11 16-9L-16-4Q-24-2-16 1L16 6Q24 8 16 11L-16 17Q-24 19-16 22L14 27V34"/>'
};
function emblem(mark){
 const body=palette+'<circle r="60" stroke="#151a14" stroke-width="6" fill="url(#brass)"/>'+
   '<circle r="53" fill="#1c231f" stroke="#815c2b" stroke-width="3"/><circle r="47" fill="#2b3026" stroke="#8e7947" stroke-width="2"/>'+
   '<g stroke="#ffda80" stroke-linecap="round" stroke-linejoin="round" stroke-width="5" fill="none">'+mark+'</g>';
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="-66 -66 132 132">'+body+'</svg>');
}
function buildArt(en){
for(const [mode,mark] of Object.entries(tools))assets[mode]=emblem(mark);
for (const [t,label,trim] of [['pistol','9 мм','#c9a158'],['smg','9 мм ПП','#69a8a6'],['rifle','7,62 мм','#c7803b'],['shotgun','ДРОБЬ','#a93c26'],['sniper','12,7 мм','#7285a7']])assets['a-'+t]=pack(t,en?({pistol:'9 mm',smg:'9 SMG',rifle:'7.62 mm',shotgun:'SHELLS',sniper:'12.7 mm'})[t]:label,trim);
assets['a-crossbow']=vector(palette+[0,1,2].map((n)=>'<g transform="translate('+(13+12*n)+' '+(76+n*18)+') rotate(-14)"><path d="M23 0H204" stroke="#3a3933" stroke-width="6"/><path d="M23-1H204" stroke="#bbbdb6" stroke-width="1.5"/><path d="M0 0 30-8 26 0 30 8Z" fill="#898e8c"/><path d="M0 0 30-8 25 0Z" fill="#d6dbd6"/><path d="M158-3 191-12H209L201-3Z" fill="#d96c32"/><path d="M158 3 191 12H209l-8-9Z" fill="#d1c5a6"/><rect x="210" y="-4" height="8" width="4" fill="#e79640"/></g>').join(''));
assets['a-bazooka']=vector(palette+[0,1].map(n=>'<g transform="translate('+(22+n*10)+' '+(80+n*34)+') rotate(-16)"><path d="M0 0 37-14H95L119-8H194V8H119L95 14H37Z" fill="url(#green)" transform="rotate(0)"/><path d="M2 0 37-11H94L119-6H187" stroke="#c3c4a0" stroke-width="3" opacity=".65" fill="none"/><path d="M155-6 178-17H201L196-5ZM155 6 178 17H201L196 5Z" fill="#565948"/><path d="M42-14v28m49-28v28" stroke="#e9c85d" stroke-width="6"/><rect x="196" y="-8" width="9" height="16" fill="url(#metal)"/></g>').join(''));
assets.medkit=vector(palette+'<g transform="translate(34 21) rotate(-5 96 60)"><rect x="63" y="-6" width="64" height="30" rx="10" stroke="#342e28" stroke-width="10" fill="none"/><path d="M4 23 25 7H177Q193 8 194 24V85L175 101Z" fill="#732e20"/><path d="M6 22 26 6H177L159 22Z" fill="#de765b"/><rect x="0" y="19" width="178" height="86" rx="14" fill="url(#fabric)" stroke="#682b23" stroke-width="2"/><rect x="6" y="24" width="166" height="75" rx="10" stroke="#ef9a71" stroke-dasharray="4 3" fill="none"/><path d="M24 104V19L44 6H61L40 19V104M136 104V19L157 6H174L152 19V104" fill="url(#band)"/><path fill="none" d="M0 59H178L193 46M0 62H178L193 49" stroke="#4a281f" stroke-width="2"/><rect x="55" y="29" width="67" height="64" rx="9" fill="#81241a" stroke="#dd8262"/><path d="M81 37H97V53H113V69H97V85H81V69H65V53H81Z" fill="#fff1d2"/><path d="M21 54h21v17H21Zm112 0h21v17h-21Z" fill="#393c32" stroke="#948373" stroke-width="2"/><path d="M25 62h13m100 0h12" stroke="#bca987" stroke-width="3"/></g>');
assets.trophy=vector(palette+'<circle cx="130" cy="66" r="59" stroke="url(#brass)" stroke-width="8" fill="#494839"/><circle cx="130" cy="66" r="49" stroke="#d3ab64" stroke-width="2" fill="#332f24"/><path transform="translate(84 29) scale(2.2)" fill-rule="evenodd" fill="url(#brass)" d="M1 22c1-3 3-4 5-6l3-6 5-1-2-6 7 4 6-5-1 3 7-3-1 3 6-1-2 2c5 2 7 6 7 9l-3-1 2 6-4-1-1 6-7-4-4 7-1-3-4 5-6-4-6 .8-4-.6Zm10-9 1 3 4-2Zm7-3 4-4-1 6Zm-6 12 7-3-2 4Zm-9-1 1 2 2-1-1-2Z"/>');
}
function artwork(item){
 const {kind,type}=item;
 if(kind==='ammo'&&['trap','mine'].includes(type))return '<div class="pair">'+picture(type)+picture(type)+'</div>';
 if(kind==='gear'&&G.GEAR[type].weapon)return '<div class="module">'+picture(G.GEAR[type].weapon)+picture(G.GEAR[type].icon)+'</div>';
 return picture(kind==='trophy'?'trophy':kind==='ammo'?'a-'+type:kind==='gear'&&type!=='gps'?(type==='vest'?'armor':'explode'):type);
}
function treeline(){
 let seed=48831;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 function spruce(){
   let d='M-.8 2L-.4 -75 0 -99 .7 -75 1 2Z';
   for(let i=0;i<34;i++){
     let y=-97+i*2.52+rand()*2,sign=i%2?-1:1;
     let w=(1.15+Math.pow((100+y)/94,.79)*15)*(rand()*.45+.7);
     let slope=.23+rand()*.54,up=rand()*3;
     const b=(u,v)=>' '+(u*sign).toFixed(1)+' '+(y+v).toFixed(1);
     d+='M0 '+(y-2).toFixed(1)+'L'+b(.46*w,w*slope*.5)+b(.49*w,w*slope*.5-up)+b(.7*w,w*slope*.7)+b(w,w*slope-rand()*2)+b(.77*w,w*slope+1.5)+b(.91*w,w*slope+2)+b(.47*w,w*slope+2.6)+b(.56*w,w*slope+4)+b(.2*w,w*slope*.61+4)+b(0,w*slope+4)+'Z';
   }
   return '<path d="'+d+'"/>';
 }
 let trees='';
 for(let i=0;i<4;i++)trees+='<g id="ar-tree'+i+'">'+spruce()+'</g>';
 let layers='';
 for(let j=0;j<5;j++){
   const h=[13,21,30,51,93][j],color=['#b1aa7a','#858e64','#53674c','#304d3c','#152e25'][j];
   let dots='',base='M-10 145',x=-10;
   while(x<935){
     const dist=Math.abs(x-436)/450;
     let y=[57,75,94,124,159][j]+(8+2*j)*Math.sin(j*.7+x*.016)+7*Math.cos(j*.8+x*.027)-dist*(16+5*j);
     if(j===4)y+=56*Math.exp(-((x-462)**2)/15000)-18;
     const level=h*(.55+.81*rand())*(j===4?(.68+dist):1);
     base+='L'+x.toFixed(1)+' '+(y-4).toFixed(1);
     dots+='<use href="#ar-tree'+Math.floor(rand()*4)+'" transform="translate('+x.toFixed(1)+' '+y.toFixed(1)+') scale('+(level/100*(1+rand()*.33)).toFixed(3)+' '+(level/100).toFixed(3)+')"/>';
     x+=h*(.063+rand()*.104)+.65;
   }
   layers+='<g fill="'+color+'"><path d="'+base+'V180H-10Z"/>'+dots+'</g>';
   if(j===2)layers+='<ellipse cx="432" cy="73" rx="250" ry="76" fill="url(#ar-haze)"/>';
 }
 return '<svg aria-hidden="true" viewBox="0 0 900 132" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg"><defs>'+trees+
 '<linearGradient id="ar-skyline" x2="0" y2="1"><stop stop-color="#93a297"/><stop offset=".46" stop-color="#edd39a"/><stop offset="1" stop-color="#c5a066"/></linearGradient><radialGradient id="ar-haze"><stop stop-color="#ffe4a0" stop-opacity=".73"/><stop offset="1" stop-color="#faca79" stop-opacity="0"/></radialGradient></defs>'+
 '<rect width="900" height="132" fill="url(#ar-skyline)"/><ellipse cx="438" cy="42" rx="230" ry="123" fill="url(#ar-haze)"/><circle cx="439" cy="48" r="22.5" fill="#fff3c1"/><path d="M0 56L190 11L285 41L323 25L384 56L415 51L452 63L498 38L519 42L560 20L685 41L793 5L900 33V132H0Z" fill="#626f5e" opacity=".47"/><path d="M0 54Q214 15 380 73Q520 51 606 44T900 54V140H0Z" fill="#65755b" opacity=".32"/>'+layers+
 '<path d="M370 29q5-1 8 3 2-6 10-7m-28 15q5-2 8 2 3-5 8-5m14 4q4-1 6 2 3-4 7-4" stroke="#283d30" stroke-width="1.7" fill="none" stroke-linecap="round"/></svg>';
}

let lastLanguage;
ForestHunter.ui.shopArt={icon,artwork,gps:assets.gps,prepare(root,en){
  if(lastLanguage!==en){buildArt(en);lastLanguage=en}
  if(!root.firstChild)root.innerHTML=treeline();
}};
})();
