"use strict";
const $=id=>document.getElementById(id);
const audio=$('stream'),pi=Math.PI,tau=2*pi;
const time=n=>Math.floor(Math.max(n,0)/60)+':'+String(Math.max(0,Math.floor(n%60))).padStart(2,'0');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let config,tr=[],cycle=0,nowIndex=-1,live=true,want=false,playing=false,view='upcoming',current=0,drag=false,serial=0,manualPos=0,pending=null;
let autoPending=false,blockedOnEntry=false;
let installPrompt=null;
window.addEventListener('beforeinstallprompt',event=>{
 event.preventDefault();
 installPrompt=event;
 $('install').hidden=false;
});
window.addEventListener('appinstalled',()=>{installPrompt=null;$('install').hidden=true});
$('install').onclick=async()=>{
 if(!installPrompt)return;
 const prompt=installPrompt;
 installPrompt=null;$('install').hidden=true;
 try{await prompt.prompt()}catch{$('notice').textContent='Установка доступна через меню браузера.'}
};
const help=$('help');
$('host').textContent=location.hostname;
const desktopChrome=/Chrome\//.test(navigator.userAgent)&&!/Android|Mobile|Edg\/|OPR\//.test(navigator.userAgent)&&!matchMedia('(display-mode: standalone)').matches;
$('desktop-tip').hidden=!desktopChrome;
$('generic-tip').hidden=desktopChrome;
$('why').onclick=()=>help.showModal();
help.querySelector('.start-now').onclick=e=>{
 e.preventDefault();help.close();start();
};
help.addEventListener('click',e=>{if(e.target===help)help.close()});
const icon=(id,name)=>$(id).querySelector('use').setAttribute('href','#'+name);
const palette=['#c9ff4f','#b09bff','#ff774a','#56c2fe','#ffa8dc','#9cdbfc','#e8ff80','#9c87ff','#ffb55f','#80efd1','#89a3ff','#e1b8ff','#ff8a75','#9cd8ff','#ffcf6a','#c8fc5e','#f389da','#79d9ff','#a9a0ff','#ffe55e','#f7a4da'];
const canvas=(n)=>{const a=document.createElement('canvas');a.height=a.width=n;return a};
function art(i){
 const a=canvas(180),c=a.getContext('2d');c.fillStyle=palette[i%palette.length];c.fillRect(0,0,180,180);c.translate(90,90);c.rotate(.3+i*1.38);c.strokeStyle=c.fillStyle='#14151a';c.lineWidth=3.3;
 for(let k=0;k<16;k++){
 c.beginPath();switch(i%7){
 case 0:c.ellipse(0,0,76,15,k*.18,0,tau);break;
 case 1:c.ellipse(0,-50+k*6.6,69-Math.abs(8-k)*3,21,.2*Math.sin(k*.4),0,tau);break;
 case 2:c.moveTo(-92,k*10-72);c.bezierCurveTo(-16,k*8+9,23,k*10-155,92,k*8-37);break;
 case 3:c.rotate(tau/16);c.moveTo(20,0);c.lineTo(76,-9);c.lineTo(76,11);c.closePath();c.fill();break;
 case 4:c.rotate(.115);c.rect(-65+k*2.7,-65+k*2.7,130-k*5.4,130-k*5.4);break;
 case 5:c.ellipse(0,0,10+k*4,24+k*3,k*.6,0,tau);break;
 case 6:c.arc((k%4-1.5)*35,(Math.floor(k/4)-1.5)*35,Math.abs(4-k)/1.2+7,0,tau);c.fill();
 }c.stroke();}
 return a.toDataURL();
}
function circle(c,r,color,fill=true,l=1){c.beginPath();c.arc(0,0,r,0,tau);if(fill){c.fillStyle=color;c.fill()}else{c.strokeStyle=color;c.lineWidth=l;c.stroke()}}
const wax=$('wax'),cx=wax.getContext('2d'),lp=canvas(1024),label=canvas(1024);
function makeDisc(){
 const c=lp.getContext('2d');c.setTransform(1,0,0,1,512,512);c.clearRect(-512,-512,1024,1024);
 circle(c,460,'#343638');circle(c,456,'#08090b');circle(c,450,'#4c4d4d',false,2);circle(c,445,'#191a19');
 for(let i=202;i<446;i+=2.6){circle(c,i,'rgba(0,0,0,'+(.34+.22*Math.sin(i*1.37))+')',false,1.35)}
 for(const i of [211,267,329,386,433]){circle(c,i,'#090a0d',false,5);circle(c,i+4,'#393938',false,1.5)}
 const grad=c.createConicGradient?c.createConicGradient(-.6,0,0):c.createLinearGradient(-445,-150,445,150);
 for(let i=0;i<2;i++)for(const [p,a] of [[0,0],[.045,.04],[.13,0],[.28,.13],[.37,.02],[.48,0],[.69,.06],[.77,.25],[.8,.46],[.82,.21],[.87,.08],[.98,0]])grad.addColorStop((i+p)*.5,'rgba(218,227,234,'+a+')');
 circle(c,455,grad);circle(c,207,'#070909');circle(c,202,'#3b3e39',false,3);
 const g=label.getContext('2d');g.setTransform(1,0,0,1,512,512);g.clearRect(-512,-512,1024,1024);
 circle(g,194,'#e1fa0a');circle(g,180,'#212718',false,2);circle(g,143,'#212718',false,1.5);
 g.fillStyle='#141610';g.textAlign='center';g.textBaseline='middle';g.font='bold 20px Inter, Arial';
 const str='ВОЛНА ПРОДУКТОВОГО ДИЗАЙНА   ✳   PRODUCT DESIGN RADIO   ✳   ';
 for(let j=0;j<str.length;j++){g.save();g.rotate(tau*j/str.length);g.fillText(str[j],0,-161);g.restore()}
 const brand=$('brandmark');
 if(brand.complete&&brand.naturalWidth)g.drawImage(brand,-139,-139,278,278);
}
let rotation=0,last=0,lightTheme=false;
function vinyl(t,repaint=false){
 if(wax.hidden){last=t;return}
 if(!repaint&&t-last<32)return;
 const song=tr[nowIndex],y=playing&&!reduced;
 if(y&&!repaint)rotation+=(Math.min(t-last,70))*.00056;
 last=t;cx.setTransform(1,0,0,1,512,512);cx.clearRect(-512,-512,1024,1024);
 if(!song)return;
 cx.drawImage(lp,-512,-512);cx.save();cx.rotate(rotation);cx.drawImage(label,-512,-512);cx.restore();
 const p=Math.floor(current*20),power=song.power;
 const played=lightTheme?'#22252a':'#e1fa0a',remaining=lightTheme?'#a6abb3':'#484b48';
 cx.lineCap='round';
 for(let i=0;i<180;i++){
  const r=tau*(i/180-.25);const a=Math.cos(r),b=Math.sin(r),ang=i/180;
  const boost=y?parseInt(power[Math.max(0,p-Math.abs(i%60-30))]||'0',16)/15:0;
  let length=9+(i%5==0?6:0)+boost*boost*21;
  cx.beginPath();cx.moveTo(476*a,476*b);cx.lineTo((476+length)*a,(476+length)*b);cx.strokeStyle=ang<current/song.duration?played:remaining;cx.lineWidth=i%5?3:4;cx.stroke();
 }
}
function drawProgress(){
 let item=tr[nowIndex];if(!item)return;
 let v=drag?Number($('seek').value):current;v=Math.max(0,Math.min(item.duration,v));
 const r=v/item.duration,c=$('wave').getContext('2d'),p=item.wave;
 const played=lightTheme?'#22252a':'#e1fa0a',remaining=lightTheme?'#b1b5bf':'#505257';
 c.clearRect(0,0,1100,90);c.lineCap='round';c.lineWidth=5.1;
 p.forEach((b,j)=>{const x=5+j*1090/(p.length-1),h=Math.max(3,.392*b);c.beginPath();c.moveTo(x,45-h);c.lineTo(x,45+h);c.strokeStyle=j/p.length<r?played:remaining;c.stroke()});
 $('pointer').style.setProperty('--played',(r*100)+'%');
 $('elapsed').textContent=time(v);
 if(!drag)$('seek').value=v;
 $('seek').setAttribute('aria-valuetext',time(v)+' из '+time(Math.round(item.duration)));
}
function station(t=Date.now()){
 let s=((t-config.epoch)/1000%cycle+cycle)%cycle;
 for(let n=0;n<tr.length;n++){if(s<tr[n].duration)return [n,s];s-=tr[n].duration}
 return [0,0]
}
function bindDownload(a,item){
 a.href=item.src;
 a.download='PD — '+item.name.replace(/[\\/:*?"<>|]/g,'-')+'.mp3';
 a.title='Скачать «'+item.name+'» в MP3';
 a.setAttribute('aria-label',a.title);
}
function bindLike(button,item){
 button.dataset.track=item.src;
 button.dataset.song=item.name;
 button.disabled=false;
}
// Opening Favorites is a preview until a track is chosen or restored.
let favorites = new Set(), favoriteStatus = 'loading', playingFavorites = false;
const playlistTabs = ['upcoming','all','favorites'];
const tabKey='pd-wave:tab:v1', favoriteTrackKey='pd-wave:favorite-track:v1';
const favoritePositionKey='pd-wave:favorite-position:v1';
function recalled(key){try{return localStorage.getItem(key)}catch{return null}}
function remember(key,value){try{localStorage.setItem(key,value)}catch{}}
function favoritePosition(item){
 try{
  const mark=JSON.parse(recalled(favoritePositionKey));
  if(mark?.src===item.src&&Number.isFinite(mark.seconds)&&mark.seconds>0&&mark.seconds<item.duration)return mark.seconds;
 }catch{}
 return 0;
}
let lastSavedPosition=0;
function saveFavoritePosition(seconds){
 const item=tr[nowIndex];
 if(!playingFavorites||!item||!favorites.has(item.src)||!Number.isFinite(seconds))return;
 if(recalled(favoriteTrackKey)!==item.src)remember(favoriteTrackKey,item.src);
 remember(favoritePositionKey,JSON.stringify({src:item.src,seconds}));
 lastSavedPosition=seconds;
}
// Use the media clock even in a background tab. During startup or a seek the
// requested position is already saved and currentTime may still be zero.
function checkpointFavorite(){
 if(playingFavorites&&want&&!autoPending&&!pending&&!audio.seeking&&!audio.ended&&audio.readyState>=1)
  saveFavoritePosition(audio.currentTime);
}
audio.ontimeupdate=()=>{
 if(playingFavorites&&playing&&Math.abs(audio.currentTime-lastSavedPosition)>=1)checkpointFavorite();
};
window.addEventListener('pagehide',checkpointFavorite);
let releaseStartup;
window.addEventListener('pd:favorites',({detail})=>{
 favorites=detail.mine;
 favoriteStatus=detail.status;
 if(favoriteStatus!=='loading')releaseStartup?.();
 if(view==='favorites' && tr.length)buildQ();
});
// The schedule and the likes cache can arrive in either order. Never start the
// live stream while the saved favorites queue is still being restored.
function waitForFavorites(){
 return new Promise(resolve=>{
  releaseStartup=()=>{
   clearTimeout(deadline);
   releaseStartup=null;
   resolve();
  };
  // Keep the player usable if the likes script itself fails to load.
  const deadline=setTimeout(releaseStartup,10000);
 });
}
function playOnEntry(){
 if(view==='favorites'){
  const last=recalled(favoriteTrackKey);
  const index=favorites.has(last)?tr.findIndex(item=>item.src===last):-1;
  const first=index>=0?index:tr.findIndex(item=>favorites.has(item.src));
  if(first>=0){
   playingFavorites=true;
   select(first,index>=0?favoritePosition(tr[first]):0,false,true);
   return;
  }
 }
 select(0,0,true,true);
}
function queueIndex(step){
 for(let offset=1;offset<=tr.length;offset++){
  const i=(nowIndex+step*offset+tr.length)%tr.length;
  if(!playingFavorites || favorites.has(tr[i].src))return i;
 }
 return -1;
}
function skip(step){
 const next=queueIndex(step);
 if(next>=0)select(next);
 else if(playingFavorites){
  // The last like was removed. Never start an unrelated song automatically.
  stop();
  current=manualPos=0;
  drawProgress();
 }
}
function updateCount(n,seconds){
 const word=n%10===1&&n%100!==11?'трек':n%10>1&&n%10<5&&![12,13,14].includes(n%100)?'трека':'треков';
 $('count').textContent=n+' '+word+' · '+time(seconds);
}
// A touch can arrive before the browser focuses the button. Media startup and
// the mobile toolbar can move the viewport again after the click has returned.
const touchLayout=event=>innerWidth<=720||event?.pointerType==='touch'||matchMedia('(pointer:coarse)').matches;
const rowTop=line=>line.getBoundingClientRect().top-(window.visualViewport?.offsetTop||0);
const rowPosition=line=>({top:rowTop(line),listTop:$('list').scrollTop,at:Date.now()});
let releaseRow;
function keepRowVisible(line,position){
 releaseRow?.();
 const list=$('list'),id=serial,controller=new AbortController();
 const options={capture:true,passive:true,signal:controller.signal};
 let timer;
 function release(){
  clearTimeout(timer);
  controller.abort();
  if(releaseRow===release)releaseRow=null;
 }
 function restore(){
  if(controller.signal.aborted)return;
  if(serial!==id||document.hidden)return release();
  if(!line.isConnected)line=list.querySelector('.entry.active');
  if(!line)return release();
  if(list.scrollTop!==position.listTop)list.scrollTop=position.listTop;
  const delta=rowTop(line)-position.top;
  if(Math.abs(delta)>=1)document.scrollingElement.scrollTop+=delta;
 }
 releaseRow=release;
 // Never compete with a subsequent swipe, tap, key press or mouse wheel.
 for(const name of ['pointerdown','touchstart','touchmove','wheel','keydown','pagehide','orientationchange'])
  window.addEventListener(name,release,options);
 window.addEventListener('scroll',restore,options);
 window.addEventListener('resize',restore,options);
 window.visualViewport?.addEventListener('resize',restore,options);
 window.visualViewport?.addEventListener('scroll',restore,options);
 audio.addEventListener('loadedmetadata',restore,options);
 audio.addEventListener('playing',()=>{
  restore();
  if(controller.signal.aborted)return;
  clearTimeout(timer);
  // Some browsers finish adjusting the viewport well after playback begins.
  timer=setTimeout(release,4000);
 },{...options,once:true});
 timer=setTimeout(release,10000);
 restore();
 requestAnimationFrame(restore);
}
function buildQ(){
 let scroll=$('list').scrollTop;
 const personal=view==='favorites';
 let seq=tr.map((a,i)=>view==='upcoming'?(nowIndex+i)%tr.length:i);
 // Pin the release in the catalog only. Keep the broadcast clock, artwork
 // indices and the listener's favorites in their existing order.
 if(view==='all'){
  const pin=tr.findIndex(item=>item.featured);
  if(pin>0)seq.unshift(...seq.splice(pin,1));
 }
 if(personal)seq=seq.filter(i=>favorites.has(tr[i].src));
 const empty=$('favorites-empty');
 empty.hidden=!personal||seq.length>0;
 $('list').hidden=!empty.hidden;
 if(!empty.hidden){
  const ready=favoriteStatus==='ready';
  empty.querySelector('strong').textContent=ready?'В избранном пока пусто':
    favoriteStatus==='loading'?'Загружаем избранное…':'Не удалось загрузить избранное';
  empty.querySelector('span').textContent=ready?'Нажмите на сердечко рядом с треком, чтобы добавить его сюда.':
    favoriteStatus==='error'?'Проверьте соединение и откройте вкладку ещё раз.':'';
 }
 if(personal && favoriteStatus!=='ready' && !seq.length)$('count').textContent='';
 else updateCount(seq.length,personal?seq.reduce((sum,i)=>sum+tr[i].duration,0):cycle);
 $('list').replaceChildren(...seq.map(i=>{
 let o=tr[i],b=document.createElement('button');b.className='row';b.ariaLabel='Слушать «'+o.name+'» с начала';b.setAttribute('aria-current',String(i===nowIndex));
 b.innerHTML='<img alt=""><span class="mini"><svg><use href="#play"/></svg><span class="equal"><i></i><i></i><i></i><i></i></span></span><span class="meta"><b></b><span></span></span><span class="dur"></span>';
 if(!o.image)o.image=art(i);
 b.querySelector('img').src=o.image;b.querySelector('b').textContent=o.name;b.querySelector('.meta span').textContent=o.theme;b.querySelector('.dur').textContent=time(Math.round(o.duration));
 const line=document.createElement('div'),down=document.createElement('a');
 line.className='entry'+(i===nowIndex?' active':'');
 b.type='button';
 let press;
 b.onpointerdown=event=>{
  press=touchLayout(event)&&event.isPrimary&&event.button===0?rowPosition(line):null;
 };
 b.onpointercancel=()=>{press=null};
 b.onmousedown=event=>{if(press&&event.button===0)event.preventDefault()};
 b.onclick=event=>{
  const start=press&&Date.now()-press.at<1000?press:null;
  press=null;
  playingFavorites=personal;
  if(!start&&!touchLayout(event))return select(i);
  const position=start||rowPosition(line);
  select(i,0,false,false,line);
  keepRowVisible(line,position);
 };
 down.className='get';down.innerHTML='<svg aria-hidden="true"><use href="#getmp3"/></svg>';
 const heart=document.createElement('button');
 heart.type='button';heart.className='like';
 heart.innerHTML='<svg aria-hidden="true"><use href="#heart"/></svg><span>–</span>';
 heart.setAttribute('aria-pressed','false');
 bindLike(heart,o);
 bindDownload(down,o);line.append(b,heart,down);return line;}));
 $('list').scrollTop=view==='upcoming'?0:scroll;
 syncQueueLikes();
}
function syncQueueLikes(){
 if(tr[nowIndex])bindLike($('like-current'),tr[nowIndex]);
 window.dispatchEvent(new Event('pd:queue'));
}
function display(i,tappedRow){
 if(nowIndex===i)return;
 nowIndex=i;let item=tr[i];bindDownload($('download'),item);$('song').textContent=item.name;$('subtitle').textContent=item.theme;$('seek').max=item.duration;
 $('length').textContent=time(Math.round(item.duration));
 if(tappedRow){
  // Update in place. Rebuilding "Сейчас и далее" would move the tapped row to the top.
  const old=$('list').querySelector('.entry.active');
  old?.classList.remove('active');
  old?.querySelector('.row').setAttribute('aria-current','false');
  tappedRow.classList.add('active');
  tappedRow.querySelector('.row').setAttribute('aria-current','true');
  syncQueueLikes();
 }else buildQ();
 if('mediaSession' in navigator&&typeof MediaMetadata!=='undefined'){
 if(!item.image)item.image=art(i);
 navigator.mediaSession.metadata=new MediaMetadata({title:item.name,artist:'Волна продуктового дизайна',album:item.theme,artwork:[{src:item.image,type:'image/png',sizes:'180x180'}]});
 }
}
function state(){
 document.body.classList.toggle('on',playing);
 const waitingForFavorite=playingFavorites&&blockedOnEntry&&!want;
 const idle=(live&&!want)||waitingForFavorite;
 const label=waitingForFavorite?'Слушать избранное':'Слушать эфир';
 $('listen-label').textContent=$('help-action').textContent=help.querySelector('.start-now').textContent=label;
 $('listen').hidden=!idle;
 $('why').hidden=!(blockedOnEntry&&idle);
 $('listen').classList.toggle('ready',idle&&blockedOnEntry);
 $('mode').hidden=!live||idle;
 $('live').hidden=live||waitingForFavorite;
 $('status').textContent=!playing?'Подключение…':audio.muted?'Звук выключен':'В эфире';
 $('pointer').hidden=idle;
 $('wax').classList.toggle('can-start',idle);
 let desc=want&&!autoPending?(live?'Выключить эфир':'Пауза'):(live?'Включить эфир':'Продолжить воспроизведение');
 $('toggle').ariaLabel=$('toggle').title=desc;
 icon('toggle',want&&!autoPending?(live?'stop':'pause'):'play');
 if('mediaSession' in navigator)navigator.mediaSession.playbackState=playing?'playing':'paused';
}
// A local blob keeps seeking independent of HTTP range support. Cache only a small window.
const prepared=new Map(),fetching=new Set(),retryAfter=new Map();
let loaded='',usingBlob=false;
function prime(i){
 const path=tr[i]?.src;
 if(!path||prepared.has(path)||fetching.has(path)||Date.now()<(retryAfter.get(path)||0))return;
 fetching.add(path);
 fetch(path).then(async response=>{
   if(!response.ok||response.headers.get('content-type')?.includes('text/'))throw Error('audio');
   const file=await response.blob();
   if(!file.size)throw Error('audio');
   prepared.set(path,URL.createObjectURL(file.slice(0,file.size,'audio/mpeg')));
   for(const [key,url] of prepared){
     if(prepared.size<=3)break;
     if(key===loaded||key===tr[nowIndex]?.src||key===path)continue;
     URL.revokeObjectURL(url);prepared.delete(key);
   }
 }).catch(()=>retryAfter.set(path,Date.now()+20000)).finally(()=>fetching.delete(path));
}
// The station clock only determines where to join. It is never a playback timer.
function idlePlayer(){
 playing=want=autoPending=false;
 pending=null;
 if(live)current=manualPos=0;
 else current=manualPos;
 state();drawProgress();
}
function fail(id,error){
 if(serial!==id||!want)return;
 const blocked=error?.name==='NotAllowedError'||
  (autoPending&&audio.muted&&error?.name==='AbortError'&&!audio.error);
 blockedOnEntry=blocked&&(live||(playingFavorites&&autoPending));
 idlePlayer();
 $('notice').textContent=blocked?'Браузер ждёт нажатия для запуска звука.':'Не удалось запустить звук. Нажмите воспроизведение ещё раз.';
}
function playingNow(){
 if(!want||audio.paused||audio.ended||audio.readyState<2)return;
 autoPending=blockedOnEntry=false;playing=true;
 if(!pending&&!drag&&!audio.seeking)current=audio.currentTime;
 state();drawProgress();
}
function playNow(id,retryMuted=autoPending&&audio.muted){
 function rejected(error){
  if(serial!==id||!want)return;
  // A muted startup can be interrupted while the source is being loaded.
  // Retry only that request, never a denied autoplay or a user pause.
  if(retryMuted&&autoPending&&audio.muted&&!audio.error&&error?.name==='AbortError'){
   setTimeout(()=>{
    if(serial===id&&want&&autoPending&&audio.muted)playNow(id,false);
   },300);
   return;
  }
  if(autoPending&&audio.muted&&error?.name!=='NotAllowedError')console.warn('Muted playback:',error?.name);
  fail(id,error);
 }
 // Invoke play synchronously for both play buttons so a tap works on mobile.
 try{
  const request=audio.play();
  if(request)request.then(()=>{if(serial===id)playingNow()}).catch(rejected);
 }catch(error){rejected(error)}
}
function select(i,p=0,air=false,automatic=false,tappedRow=null){
 if(!tr.length)return;
 releaseRow?.();
 blockedOnEntry=false;
 if(air){checkpointFavorite();playingFavorites=false;[i,p]=station()}
 i=(i+tr.length)%tr.length;
 const next=tr[i],id=++serial;
 live=air;playing=false;want=true;autoPending=automatic;
 current=air?0:p;manualPos=p;pending={id,p};
 $('notice').textContent='';
 if(loaded!==next.src||audio.error){
  loaded=next.src;usingBlob=prepared.has(loaded);
  audio.src=prepared.get(loaded)||loaded;
 }
 // Keep play() on the gesture stack. Artwork and queue rendering can follow.
 playNow(id);
 display(i,tappedRow);state();drawProgress();
 if(playingFavorites)saveFavoritePosition(p);
 if(audio.readyState>=1)syncStart();
}
function syncStart(){
 if(!pending||pending.id!==serial||audio.readyState<1)return;
 const pos=station(),t=live&&pos[0]===nowIndex?pos[1]:pending.p;
 try{audio.currentTime=Math.max(0,Math.min(t,tr[nowIndex].duration-.015));pending=null}catch{}
}
audio.onloadedmetadata=syncStart;
audio.onplaying=playingNow;
audio.onwaiting=()=>{if(want&&playing){playing=false;state()}};
audio.onvolumechange=()=>{if(tr.length)state()};
audio.onpause=()=>{
 if(!audio.paused||audio.ended||pending||audio.seeking||!want)return;
 if(!live){manualPos=audio.currentTime;saveFavoritePosition(manualPos)}
 idlePlayer();
};
audio.onerror=()=>{if(want&&audio.error)fail(serial)};
function advance(){
 if(!want||drag)return;
 if(!live){skip(1);return}
 const [n,at]=station();
 if(n===nowIndex&&at>tr[n].duration-.6){
   const id=serial;
   setTimeout(()=>{if(want&&live&&!drag&&id===serial)select(0,0,true)},Math.max(20,1000*(tr[n].duration-at)+10));
 }else select(0,0,true);
}
audio.onended=advance;
function stop(){
 ++serial;
 if(!live){manualPos=pending?.p??audio.currentTime;saveFavoritePosition(manualPos)}
 audio.pause();idlePlayer();
}
function start(){if(tr.length)select(nowIndex,manualPos,live)}
$('toggle').onclick=()=>want&&!autoPending?stop():start();
$('listen').onclick=start;
$('wax').onclick=()=>{if((live||blockedOnEntry)&&!want)start()};
$('live').onclick=()=>select(0,0,true);
$('prev').onclick=()=>skip(-1);
$('nextTrack').onclick=()=>skip(1);
const seek=$('seek'),rail=seek.parentElement,stamp=$('stamp');
function seekTo(t){
 const item=tr[nowIndex];
 if(!item||!Number.isFinite(t))return;
 const p=Math.max(0,Math.min(t,item.duration-.12));
 const shouldPlay=want||live;
 live=autoPending=blockedOnEntry=false;current=manualPos=p;
 saveFavoritePosition(p);
 $('notice').textContent='';
 // An ordinary seek moves the existing media without reloading or pausing.
 if(loaded!==item.src||audio.error){select(nowIndex,p,false);return}
 const id=++serial;
 pending={id,p};want=shouldPlay;
 if(!usingBlob&&prepared.has(loaded)&&(!audio.seekable.length||audio.seekable.end(audio.seekable.length-1)<p)){
   usingBlob=true;playing=false;audio.src=prepared.get(loaded);
 }
 if(audio.readyState>=1)syncStart();
 else {try{audio.currentTime=p}catch{}}
 if(shouldPlay&&(audio.paused||!playing))playNow(id);
 state();drawProgress();
}
function preview(e){
 const box=seek.getBoundingClientRect();
 const r=Math.min(1,Math.max(0,(e.clientX-box.left)/box.width));
 stamp.textContent=time(r*Number(seek.max));
 rail.style.setProperty('--at',(100*r)+'%');rail.classList.add('preview');
 return r*Number(seek.max);
}
let held=null;
seek.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0||seek.disabled)return;
 e.preventDefault();seek.focus({preventScroll:true});held=e.pointerId;
 seek.setPointerCapture(held);drag=true;seek.value=preview(e);drawProgress();
});
seek.addEventListener('pointermove',e=>{
 if(held===e.pointerId){seek.value=preview(e);drawProgress()}
 else if(!drag&&e.pointerType==='mouse')preview(e);
});
seek.addEventListener('pointerleave',()=>{if(!drag)rail.classList.remove('preview')});
function endDrag(e){
 if(e.pointerId!==held)return;
 held=null;drag=false;rail.classList.remove('preview');
 if(e.type==='pointerup')seekTo(preview(e));else if(audio.ended&&want)advance();
 rail.classList.remove('preview');drawProgress();
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])seek.addEventListener(type,endDrag);
seek.addEventListener('input',()=>{if(!drag)seekTo(Number(seek.value))});
seek.addEventListener('keydown',e=>{
 const positions={Home:0,End:Number(seek.max)-.25,ArrowLeft:current-5,ArrowDown:current-5,ArrowRight:current+5,ArrowUp:current+5,PageDown:current-10,PageUp:current+10};
 if(Object.hasOwn(positions,e.key)){e.preventDefault();seekTo(positions[e.key])}
});
function showTab(key){
 releaseRow?.();
 if(key!==view&&(key==='favorites'||view==='favorites'))$('list').scrollTop=0;
 // Leaving Favorites immediately restores full-list navigation, including
 // auto-advance and media buttons, without reloading the current audio.
 if(key!=='favorites' && playingFavorites){
  checkpointFavorite();
  playingFavorites=false;
  state();
 }
 view=key;
 for(const n of playlistTabs)$(n).setAttribute('aria-pressed',String(n===key));
 if(tr.length)buildQ();
}
const savedTab=recalled(tabKey);
if(playlistTabs.includes(savedTab))showTab(savedTab);
for(const key of playlistTabs)$(key).onclick=()=>{
 remember(tabKey,key);
 showTab(key);
 if(key!=='favorites')releaseStartup?.();
};
// Keep the last audible level for unmuting, even after a new visit.
const levelKey='pd-level',mutedKey='pd-wave:muted:v1';
let lastAudible=82;
function volume(v,save=true){
 v=Math.max(0,Math.min(100,v));
 const resume=save&&v>0&&audio.muted&&(blockedOnEntry||(want&&autoPending&&audio.paused));
 if(v>0)lastAudible=v;
 audio.muted=v===0;
 try{audio.volume=v/100}catch{}
 $('level').value=v;$('level').style.setProperty('--vol',v+'%');
 icon('sound',v?'loud':'mute');$('sound').ariaLabel=v?'Выключить звук':'Включить звук';
 if(save){
  remember(levelKey,String(lastAudible));
  remember(mutedKey,v?'0':'1');
  if(resume)start();
 }
}
function restoreVolume(event){
 if(event&&!event.persisted)return;
 const saved=recalled(levelKey),muted=recalled(mutedKey);
 if(event&&saved===null&&muted===null)return;
 const level=Number(saved);
 if(Number.isInteger(level)&&level>0&&level<=100)lastAudible=level;
 volume(muted==='1'||saved==='0'?0:lastAudible,false);
}
restoreVolume();
window.addEventListener('pageshow',restoreVolume);
$('sound').onclick=()=>volume(audio.muted?lastAudible:0);
$('level').oninput=()=>volume(Number($('level').value));
if(/iPhone|iPad|iPod/.test(navigator.userAgent))$('level').hidden=true;
if('mediaSession'in navigator)for(const [event,callback] of Object.entries({play:start,pause:stop,stop,
 seekto:e=>{if(Number.isFinite(e.seekTime))seekTo(e.seekTime)},
 seekbackward:e=>seekTo(current-(e.seekOffset||10)),seekforward:e=>seekTo(current+(e.seekOffset||10)),previoustrack:()=>$('prev').click(),nexttrack:()=>$('nextTrack').click()}))try{navigator.mediaSession.setActionHandler(event,callback)}catch{}
let tick=0;
function loop(t){
 if(t-tick>=125){
 tick=t;
 if(playing&&!audio.paused&&!pending&&!audio.seeking&&!drag){
   current=audio.currentTime;
 if(tr[nowIndex].duration-current<9)prime(queueIndex(1));
 }
 drawProgress();
 }
 if((playing&&!reduced)||t-last>270)vinyl(t);
 requestAnimationFrame(loop)
}
function align(){
 if(!drag&&live&&want&&playing&&!pending&&!audio.seeking&&audio.readyState>=2){
 let [i,p]=station();
 if(i!==nowIndex||Math.abs(audio.currentTime-p)>1.65)select(i,p,true);
 }
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpointFavorite();else align()});
// If sound was blocked when opened in a background tab, try once on first display.
if(document.hidden)document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&blockedOnEntry&&!want&&!help.open)select(nowIndex,manualPos,live,true);
},{once:true});
window.addEventListener('keydown',e=>{if(e.code==='Space'&&e.target===document.body){e.preventDefault();$('toggle').click()}});
function applyStation(o){
 if(!o.tracks.length)throw Error('empty');
 tr=o.tracks;config=o;cycle=0;tr.forEach(m=>{cycle+=m.duration});
 nowIndex=-1;
 current=0;
}
async function boot(){
 try{
 const initial=await firstSchedule;
 if(!initial)throw Error('station');
 if(view==='favorites'&&favoriteStatus==='loading')await waitForFavorites();
 applyStation(initial);
 seek.disabled=$('toggle').disabled=false;
 // A rejected autoplay request leaves a stationary player and an explicit play action.
 playOnEntry();
 makeDisc();$('brandmark').addEventListener('load',makeDisc);
 if(document.fonts)document.fonts.ready.then(makeDisc);
 requestAnimationFrame(loop);
 setInterval(align,7000);
 setInterval(async()=>{try{const r=await fetch('station.json',{cache:'no-store'});if(!r.ok)return;const cfg=await r.json();if(!drag&&live&&cfg.tracks.length>tr.length){let work=want;applyStation(cfg);if(work)select(0,0,true);else{display(station()[0]);state();drawProgress()}}}catch{}},120000);
 }catch(e){$('notice').textContent='Плейлист недоступен. Обновите страницу.';console.error(e)}
}
boot();

// Only an explicit switch should animate or write a new preference.
(()=>{
 const root=document.documentElement,button=$('theme-switch');
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 const duration=500;
 let busy=false;
 function apply(light){
  lightTheme=light;
  root.dataset.theme=light?'light':'dark';
  button.title=light?'Включить тёмную тему':'Включить светлую тему';
  button.setAttribute('aria-label',button.title);
  document.querySelector('meta[name=theme-color]').content=light?'#f4f5f7':'#101113';
  if(wax.hidden)window.dispatchEvent(new Event('pd:theme'));
  else vinyl(performance.now(),true);
  drawProgress();
 }
 // Older WebViews: put an inert copy of the old UI above the live page,
 // then cut the same growing circle out of it. Never clone the audio element.
 async function legacyReveal(x,y,radius,change){
  const layer=document.createElement('div');
  try{
   layer.inert=true;
   layer.setAttribute('aria-hidden','true');
   layer.style.cssText='position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:10';
   const shadow=layer.attachShadow({mode:'closed'});
   const css=document.createElement('style');
   css.textContent=Array.from(document.querySelector('link[href^="radio.css"]').sheet.cssRules,rule=>rule.cssText).join('\n').replaceAll(':root','.snapshot');
   const frame=document.createElement('div'),page=document.createElement('body');
   frame.className='snapshot';frame.dataset.theme=lightTheme?'light':'dark';
   page.className=document.body.className;
   page.style.cssText='min-height:100vh;transform:translateY(-'+window.scrollY+'px)';
   page.append(document.querySelector('.shell').cloneNode(true));
   frame.append(page);shadow.append(css,document.querySelector('body>svg').cloneNode(true),frame);
   document.body.append(layer);
   for(const c of page.querySelectorAll('canvas'))c.getContext('2d').drawImage($(c.id),0,0);
   page.querySelector('#list').scrollTop=$('list').scrollTop;
   change();
   await new Promise(resolve=>{
    const start=performance.now();
    function paint(now){
     const u=Math.min(1,Math.max(0,(now-start)/duration));
     const r=radius*u*(2-u);
     const mask='radial-gradient(circle at '+x+'px '+y+'px,transparent '+r+'px,#000 '+(r+1)+'px)';
     layer.style.webkitMaskImage=layer.style.maskImage=mask;
     if(u<1)requestAnimationFrame(paint);else resolve();
    }
    requestAnimationFrame(paint);
   });
  }finally{layer.remove()}
 }
 if(root.dataset.theme==='light')apply(true);
 button.onclick=async()=>{
  if(busy)return;
  const light=!lightTheme;
  remember(themeKey,light?'light':'dark');
  if(motion.matches){apply(light);return}
  const rect=button.getBoundingClientRect();
  const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  const radius=Math.ceil(Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y)))+2;
  const change=()=>apply(light);
  busy=true;
  root.style.setProperty('--wave-x',x+'px');
  root.style.setProperty('--wave-y',y+'px');
  root.style.setProperty('--wave-radius',radius+'px');
  root.classList.add('theme-sweep');
  try{
   if(document.startViewTransition){
    const transition=document.startViewTransition(change);
    transition.ready.catch(()=>{}); // A resize may skip the animation.
    await transition.finished;
   }else await legacyReveal(x,y,radius,change);
  }catch{
   if(lightTheme!==light)change();
  }finally{
   root.classList.remove('theme-sweep');
   for(const key of ['--wave-x','--wave-y','--wave-radius'])root.style.removeProperty(key);
   busy=false;
  }
 };
 window.addEventListener('pageshow',event=>{
  if(!event.persisted)return;
  const light=recalled(themeKey)==='light';
  if(light!==lightTheme)apply(light);
 });
})();
