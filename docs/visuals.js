'use strict';
// Separate visual clock. No live audio routing or writes to the media element.
(()=>{
 const group=$('visuals'),surface=$('sculpture'),art=surface.parentElement;
 const ctx=surface.getContext('2d',{alpha:true});
 if(!ctx)return;
 const modes=Array.from(group.querySelectorAll('button'));
 const visualKey='pd-wave:visual:v1';
 const formKey='pd-wave:cube-form:v1';
 const forms=['cube','sphere','equalizer','wave'];
 const labels=['Куб','Сфера','Эквалайзер','Волна'];
 let formIndex=Math.max(0,forms.indexOf(recalled(formKey)));
 const morphKey='pd-wave:morph-form:v1';
 const morphForms=['plasma','jellyfish','pulsar'];
 const morphLabels=['Плазма','Медуза','Пульсар'];
 let morphIndex=Math.max(0,morphForms.indexOf(recalled(morphKey)));
 const equalizing=()=>mode==='cube'&&forms[formIndex]==='equalizer';
 function describe(){
  const hint=mode==='cube'
   ? labels[formIndex]+'. Нажмите для перехода к форме «'+labels[(formIndex+1)%forms.length]+'». Потяните, чтобы повернуть.'
   : morphLabels[morphIndex]+'. Нажмите для перехода к форме «'+morphLabels[(morphIndex+1)%morphForms.length]+'». Потяните, чтобы повернуть и растянуть сетку.';
  surface.title=hint;
  surface.setAttribute('aria-label',hint);
  if(equalizing())loadSpectrum();
 }
 const {sin:S,cos:C,PI,exp,abs,sqrt}=Math,T=2*PI;
 const clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n));
 const mix=(a,b,t)=>a+(b-a)*t;
 const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
 const size=surface.width,center=size/2,cy=370;
 let mode='vinyl',clock=0,previous=0,frameId=0,settle=0;
 let grab=null,hoverX=0,hoverY=0,turnX=0,turnY=0,yaw=0,pitch=0;
 let anchorX=0,anchorY=0,dragX=0,dragY=0,pullX=0,pullY=0,velX=0,velY=0;
 let levels=null,requested=false,envelope=null,source=null,beat=0;
 let bass=0,mid=0,treble=0,renderCube=null,renderMorph=null;
 function loadLevels(){
  if(requested)return;
  requested=true;
  fetch('visual-levels.json?v=1',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(data=>{
   if(data?.fps>0&&data.tracks){levels=data;source=null}else requested=false;
  }).catch(()=>{requested=false});
 }
 function react(dt,running){
  const item=tr[nowIndex],time=audio.currentTime;
  let lo=0,body=0,air=0,strike=0;
  if(item&&running&&Number.isFinite(time)){
   if(source!==item.src){
    source=item.src;envelope=null;
    const encoded=levels?.tracks[source];
    if(encoded)try{envelope=atob(encoded)}catch{}
   }
   if(envelope){
    const p=Math.min(time*levels.fps,envelope.length/2-1),k=Math.floor(p),u=p-k;
    const i=2*k,j=Math.min(i+2,envelope.length-2);
    const a=envelope.charCodeAt(i),b=envelope.charCodeAt(j),d=envelope.charCodeAt(i+1),e=envelope.charCodeAt(j+1);
    lo=mix(a>>4,b>>4,u)/15;body=mix(a&15,b&15,u)/15;
    air=mix(d>>4,e>>4,u)/15;strike=mix(d&15,e&15,u)/15;
   }else{
    // Use the existing waveform for new tracks and while the band data loads.
    const n=Math.floor(time*20),level=i=>parseInt(item.power[Math.max(0,i)]||'0',16)/15;
    lo=level(n);body=level(n-1);air=level(n-2);strike=clamp(3*(lo-body));
   }
  }
  beat=Math.max(strike,beat*exp(-dt*8.6));
  bass=mix(bass,lo,1-exp(-dt*(lo>bass?22:9)));
  mid=mix(mid,body,1-exp(-dt*12));treble=mix(treble,air,1-exp(-dt*19));
 }
 // Audio stays on the native player. Read the packed 11-band spectrum at its
 // actual playback position, including after a seek or a favorite is resumed.
 const heights=[5,6,7,5,6,7,6,5,7,6,4];
 const power=new Float32Array(heights.length);
 let spectrum=null,loadingSpectrum=false,eqSrc=null,eqTrack=null;
 function loadSpectrum(){
  if(spectrum||loadingSpectrum)return;
  loadingSpectrum=true;
  fetch('equalizer.json?v=1',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(data=>{
   if(data?.fps>0&&data.edges?.length===heights.length+1&&data.tracks){
    spectrum=data;eqSrc=null;
   }
  }).catch(()=>{}).finally(()=>{loadingSpectrum=false});
 }
 function bandValue(index){
  const pair=eqTrack.charCodeAt(index>>1);
  return ((index&1)?pair&15:pair>>4)/15;
 }
 let lastMediaTime=null,driftTime=0;
 function updateBands(dt,active){
  const item=tr[nowIndex],time=audio.currentTime;
  const running=active&&item&&Number.isFinite(time);
  if(running&&eqSrc!==item.src){
   eqSrc=item.src;eqTrack=null;lastMediaTime=null;
   const data=spectrum?.tracks[eqSrc];
   if(data)try{eqTrack=atob(data)}catch{}
  }
  const count=power.length,frames=eqTrack?Math.floor(eqTrack.length*2/count):0;
  const pos=frames&&running?clamp(time*spectrum.fps,0,frames-1):0;
  const frame=Math.floor(pos),next=Math.min(frame+1,frames-1);
  const jump=running&&(lastMediaTime===null||abs(time-lastMediaTime)>.25);
  for(let i=0;i<count;i++){
   let value=0;
   if(running){
    // Use the ordinary three-band track envelope while loading or offline.
    value=frames?mix(bandValue(frame*count+i),bandValue(next*count+i),pos-frame)
                :i<3?bass:i<7?mid:treble;
   }
   const rate=value>power[i]?28:11;
   power[i]=jump?value:mix(power[i],value,1-exp(-dt*rate));
  }
  lastMediaTime=running?time:null;
 }
 function halo(x,y,r,color,strength){
  ctx.save();ctx.globalAlpha=strength;
  const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color+'00');
  ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);ctx.restore();
 }
 // Allocate the material, light maps and preview buffer only on first use.
 function makeMorph(){
  const n=surface.clientWidth<300?544:672,canvas=document.createElement('canvas');
  canvas.width=canvas.height=n;
  const s=S,c=C,smooth=u=>u*u*(3-2*u);
  let transition=null;
  // Every surface has the same material coordinates. The material moves with the
  // music, and the same points carry over when the user changes silhouette.
  const N=168,M=65,L=N*M;
  const create=()=>new Float32Array(L), field=()=>({x:create(),y:create(),z:create(),gl:create(),weft:create(),warp:create()});
  const mesh=field(),before=field(),u0=create(),cu=create(),su=create(),vr=create(),sv=create(),cv=create(),delay=create(),noise=create();
  let seed=1913;
  function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  for(let j=0,k=0;j<M;j++)for(let i=0;i<N;i++,k++){
   let u=T*i/N,v=(j+.06)/(M-.88);
   u0[k]=u;cu[k]=c(u);su[k]=s(u);vr[k]=v;sv[k]=s(v*PI);cv[k]=c(v*PI);
   delay[k]=.10+.060*s(3*u+v*5)+.086*v;noise[k]=rnd();
  }
  function form(out,id,t){
   const low=bass,body=mid,high=treble,hit=beat;
   const volume=1+.067*low+.023*hit, energy=body*.055+hit*.02;

   const tilt=[-.23+.28*s(t*.23),.09+.13*s(t*.49),.26*s(t*.24)][id];
   const spin=id===2?.28*s(t*.36):.15*t;
   const roll=[-.51+.14*s(t*.27),-.14+.115*s(t*.38),-.13+.098*t][id];
   const sa=s(tilt),ca=c(tilt),sb=s(spin),cb=c(spin),sw=s(roll),cw=c(roll);
   const pulse=1+.023*s(t*1.52),str=volume*pulse;
   for(let k=0;k<L;k++){
    const u=u0[k],v=vr[k],a=cu[k],b=su[k],h=sv[k],d=cv[k];
    let x,y,z,g=0,r,w,link=1,cross=1;
    switch(id){
     case 0:{
      // Flowing meridians on a rotating, softly folded sphere.
      const X=h*a,Y=-d,Z=h*b;
      const A=s(3.62*X-1.3*Z+.66*t+.38*body)*c(3.6*Y+2.2*Z-.67*t);
      const B=c(3.3*Z+1.6*X+1.76*Y+.42*t);
      const C=s(5.2*Y+1.65*X-1.92*Z-.61*t+1.35*A);
      const D=s(9.3*X-4.1*Z+2.2*Y+1.65*t)*c(7.5*Y-.87*t);
      r=.825+(.176+energy)*A+.115*B+.097*C+(.018+.028*high)*D;
      w=.79*Y+.33*s(3.4*Z+.37*t)+.18*B;
      x=(X*c(w)+Z*s(w))*r+.12*s(2.98*Y+.48*t);
      z=(Z*c(w)-X*s(w))*r+.093*s(3.6*X-.27*t);
      y=Y*r+.14*s(3.56*X+2.37*Z+t*.64)+.051*C;
      g=.43+.37*c(9*Y+2*X+3.1*B-t*.98)+.24*C;
      break;
     }
     case 1:{
      const bell=1+.074*s(t*1.55)+.09*low;
      if(v<=.46875){
       const n=v/.46875,th=n*1.975;
       r=(.684+.038*s(10*u+.7*t)*n*n+.024*c(5*u-1.25*t))*s(th)*bell;
       w=u+.36*n+.08*s(t+n*4);
       x=r*c(w);z=r*s(w);
       y=-.213-.65*c(th)/bell+(.052+.02*low)*s(10*u+t*.78)*n**3+.035*s(t*1.5);
       g=.41+.32*c(10*u+.48*t)+.53*n**9;cross=1.46;
      }else{
       const n=(v-.46875)/.53125,group=k%N;
       const root=.684+.038*s(10*u+.7*t)+.024*c(5*u-1.25*t);
       const depth=.395+.51*(.5+.5*c(7*u))+.103*s(u*3);
       const length=.54+.42*(.5+.5*s(5*u+.26))+.053*s(9*u);
       w=u+.36+.08*s(t+4)+n*(.56+.36*s(t*.65+u*3));
       r=bell*root*.92*(.97-.46*n-.39*s(n*PI))*depth+.071*s(13*n+u*5-1.87*t)*s(n*PI);
       x=r*c(w)+.136*n*s(6*n-t*1.1);z=r*s(w)+.19*n*c(4*n-t);
       y=.034+.049*s(10*u+.78*t)*(1-n)+n*length+.035*s(t*1.5);
       g=.32+.35*c(16*n-2.36*t+u*4)+.44*n**5;
       link=0;cross=group%4===0?2.36:group%2===0?.85:.19;
      }
      y-=.053;break;
     }
     case 2:{
      // Six pointed ridges and a pair of polar cusps, edged with oscillating facets.
      const q=.5+.5*c(6*u);
      const spike=(1-abs(s(3*u)))**1.95;
      const P=abs(d),dip=1-.63*P;
      const rim=(.46+(.57+energy)*spike)*(1-.065*c(t*.98+6*u));
      r=h*dip*(rim+.045*s(13*v+t)*q)+.09*h*s(PI*P);
      w=u+.29*d+.09*s(t*.84)*h;
      x=r*c(w);y=r*s(w);z=d*(.37+.65*P**5)+.156*s(3*u)*h;
      g=.27+.59*spike+.26*c(16*v-1.63*t)+.27*P**5;cross=1.05;break;
     }
    }
    const i=x*cb+z*sb,l=z*cb-x*sb,j=y*ca-l*sa;
    out.x[k]=(i*cw-j*sw)*str;out.y[k]=(i*sw+j*cw)*str;
    out.z[k]=(l*ca+y*sa)*str;out.gl[k]=clamp(g);
    out.weft[k]=link;out.warp[k]=cross;
   }
  }
  function interpolate(ts){
   if(!transition)return 0;
   const {before,start}=transition;
   const dur=1260,u=clamp((ts-start)/dur);
   if(u>=1){transition=null;return 0}
   for(let k=0;k<L;k++){
    const f=smooth(clamp((u-delay[k])/.75)),peak=4*f*(1-f);
    const m=.82*peak*(.64+.4*sv[k]),cc=c(m),ss=s(m);
    const x=mix(before.x[k],mesh.x[k],f),y=mix(before.y[k],mesh.y[k],f),z=mix(before.z[k],mesh.z[k],f);
    const r=peak*(.24+.19*sv[k]+.061*s(u0[k]*5+vr[k]*8));
    mesh.x[k]=x*cc-y*ss+r*cu[k];
    mesh.y[k]=y*cc+x*ss+r*su[k];
    mesh.z[k]=z+peak*.31*s(u0[k]*2+vr[k]*4);
    mesh.gl[k]=mix(before.gl[k],mesh.gl[k],f)+.36*peak;
    mesh.weft[k]=mix(before.weft[k],mesh.weft[k],f);
    mesh.warp[k]=mix(before.warp[k],mesh.warp[k],f);
   }
   return s(PI*u);
  }
  const palettes=[
   [['#ff73e9','#b078ff','#706dff','#3caeff','#5affef'],['#aa136f','#7022cf','#3822bb','#025fbc','#007584']],
   [['#ff99f4','#c77cff','#8474ff','#429dff','#6afffc'],['#af2e80','#8824bf','#4c31c2','#175fca','#007b89']],
   [['#ffe880','#ff9e44','#ff587c','#f955db','#ad87ff'],['#985100','#c54404','#ca1946','#bd1587','#7017ab']],
  ];
  const px=create(),py=create(),pz=create(),lighting=create(),visibility=create(),spots=create();
  const buffer=document.createElement('canvas'),blurctx=buffer.getContext('2d',{willReadFrequently:true});
  // Monochrome coverage buffer: draw each fibre once with subpixel coverage,
  // then colourise in one pass. This also keeps dense meshes light on mobile GPUs.
  let cover=new Float32Array(0),framebuffer, stride=0;
  const ramp=new Uint32Array(512*256),stops=new Int16Array(15);
  let oldPalette='';
  function inkPalette(pal,light){
   const key=pal.join('');
   if(oldPalette===key)return;
   oldPalette=key;
   for(let i=0;i<5;i++){
    const color=parseInt(pal[i].slice(1),16);
    stops[i*3]=color>>16;stops[i*3+1]=(color>>8)&255;stops[i*3+2]=color&255;
   }
   for(let i=0;i<256;i++){
    const p=i/255*4,idx=Math.min(3,p|0),f=p-idx,n=idx*3;
    const r=mix(stops[n],stops[n+3],f),g=mix(stops[n+1],stops[n+4],f),b=mix(stops[n+2],stops[n+5],f);
    for(let j=0;j<512;j++){
     const k=j/106,shade=light?1-.19*clamp((k-1)/2.8):Math.max(1,k);
     const red=Math.min(255,r*shade)|0,green=Math.min(255,g*shade)|0,blue=Math.min(255,b*shade)|0;
     const alpha=(255*(light?1-exp(-1.32*k):Math.min(1,k)))|0;
     ramp[(j<<8)+i]=(alpha<<24)|(blue<<16)|(green<<8)|red;
    }
   }
  }
  function thread(i,j,strength){
   let x=px[i],y=py[i],dx=px[j]-x,dy=py[j]-y,ax=abs(dx),ay=abs(dy);
   if(ax>=ay){
    if(ax<.003)return;
    if(dx<0){x+=dx;y+=dy;dy=-dy}
    const slope=dy/ax,xend=x+ax,left=x|0,right=xend|0;
    let col=left,row=y+(.5-(x-left))*slope;
    const bright=strength*(1+.403*slope*slope);
    for(;col<=right;col++,row+=slope){
     const frac=row-(row|0),p=(row|0)*stride+col;
     const value=bright*((col===right?xend-col:1)-(col===left?x-left:0));
     cover[p]+=value*(1-frac);cover[p+stride]+=value*frac;
    }
   }else{
    if(dy<0){x+=dx;y+=dy;dx=-dx}
    const slope=dx/ay,yend=y+ay,top=y|0,bottom=yend|0;
    let row=top,col=x+(.5-(y-top))*slope;
    const bright=strength*(1+.403*slope*slope);
    for(;row<=bottom;row++,col+=slope){
     const frac=col-(col|0),p=row*stride+(col|0);
     const value=bright*((row===bottom?yend-row:1)-(row===top?y-top:0));
     cover[p]+=value*(1-frac);cover[p+1]+=value*frac;
    }
   }
  }
  function speck(x,y,intensity){
   const a=x-(x|0),b=y-(y|0),p=(y|0)*stride+(x|0);
   cover[p]+=intensity*(1-a)*(1-b);cover[p+1]+=intensity*a*(1-b);
   cover[p+stride]+=intensity*(1-a)*b;cover[p+stride+1]+=intensity*a*b;
  }
  function renderFibres(ctx,o,id,w,h,unit,density,pal,scale,dx,dy,air,t,part){
   if(!framebuffer||stride!==w||framebuffer.height!==h){
    stride=w;cover=new Float32Array(w*h);
    framebuffer=ctx.createImageData(w,h);
   }else cover.fill(0);
   inkPalette(pal,lightTheme);
   const tint=density,amount=106*tint*unit*(lightTheme?1.17:1.04)*(1-.39*part);
   const time=t*1.16+.42*air;
   const skip=id===1?1:3;
   for(let j=0,k=0;j<M;j++){
    const strand=j%8===0?1.5:j%4===0?1.13:.85;
    for(let i=0;i<N;i++,k++){
     if(o.weft[k]>.01){
      const l=i===N-1?k-N+1:k+1;
      const value=(lighting[k]+lighting[l])*.5*o.weft[k]*strand;
      thread(k,l,amount*(.043+.282*value+.067*value*value));
     }
     if((i%skip===0)&&j<M-1&&o.warp[k]>.02){
      const lane=i%8===0?.97:i%4===0?.74:.53;
      const value=(lighting[k]+lighting[k+N])*.5*o.warp[k]*lane;
      thread(k,k+N,amount*(.032+.284*value+.061*value*value));
     }
     const hot=.5+.5*c(u0[k]*2+vr[k]*8.4-time+1.6*o.gl[k]),h2=hot*hot,h4=h2*h2,bright=h4*h4*hot;
     spots[k]=bright;
     const glint=(i%3===0&&j%3===0?1.05:noise[k]>.97?.86:.33);
     const l=lighting[k]*(glint*(.72+.57*bright)+.19*o.gl[k]+.19*part);
     if(l<.18)continue;
     const r=unit*(.33+.89*l+.33*air*bright),v=106*clamp(.06+l*.62)*tint*r*r;
     if(r<1.46)speck(px[k],py[k],v);
     else{
      const x=px[k],y=py[k],d=r*.275;
      speck(x-d,y,v*.29);speck(x+d,y,v*.29);speck(x,y+d,v*.29);speck(x,y-d,v*.29);
     }
    }
   }
   const rgba=new Uint32Array(framebuffer.data.buffer),factor=127.5/(scale*scale),step=dx*factor,stepY=dy*factor;
   let line=127.5-step*w*.5-stepY*h*.5;
   for(let y=0,k=0;y<h;y++,line+=stepY){
    for(let x=0;x<w;x++,k++){
     const f=cover[k]|0;
     rgba[k]=f===0?0:ramp[(Math.min(f,511)<<8)+Math.max(0,Math.min(255,line+x*step))|0];
    }
   }
   ctx.putImageData(framebuffer,0,0);
  }

  const sprites=[0,1,2].map((n)=>{
   const el=document.createElement('canvas');el.width=el.height=40;
   const ctx=el.getContext('2d'),g=ctx.createRadialGradient(20,20,0,20,20,20);
   const shade=['#ad7aff','#75e8ff','#ff95e3'][n];
   g.addColorStop(0,'#ffffff');g.addColorStop(.095,'#fbfeff');g.addColorStop(.19,shade+'c4');
   g.addColorStop(.38,shade+'5c');g.addColorStop(1,shade+'00');ctx.fillStyle=g;ctx.fillRect(0,0,40,40);return el;
  });
  const pull={x:0,y:0,dx:0,dy:0};
  let zoom=n*.392,ofsX=0,ofsY=0;
  const gridSize=80,depth=new Float32Array(gridSize*gridSize),cells=new Int16Array(L);
  function project(o,w,h,amount){
   const cp=c(pitch),sp=s(pitch),cy=c(yaw),sy=s(yaw);
   let x0=0,x1=0,y0=0,y1=0;
   const elastic=(abs(pull.dx)+abs(pull.dy)>.001);
   depth.fill(-20);
   for(let k=0;k<L;k++){
    const a=o.x[k]*cy+o.z[k]*sy,b=o.z[k]*cy-o.x[k]*sy,l=o.y[k]*cp+b*sp;
    const z=b*cp-o.y[k]*sp,p=1/(1-.091*z);
    let x=a*p,y=l*p;
    if(elastic){
     const f=exp(-((x-pull.x)**2+(y-pull.y)**2)*4.7)*clamp(.78+.36*z);
     x+=f*pull.dx;y+=f*pull.dy;
    }
    x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
    px[k]=x;py[k]=y;pz[k]=z;
    const g=clamp(40+24*x,1,78)|0,gg=clamp(40+24*y,1,78)|0,cell=g+gridSize*gg;
    cells[k]=cell;if(z>depth[cell])depth[cell]=z;
   }
   const ox=(x0+x1)*.5,oy=(y0+y1)*.5;
   const X=ox*.75,Y=oy*.75;
   const scale=Math.min(h*.392,h*.458/Math.max(y1-Y,Y-y0),w*.466/Math.max(x1-X,X-x0));
   zoom=scale;ofsX=X;ofsY=Y;
   for(let k=0;k<L;k++){
    const z=pz[k],cell=cells[k],back=depth[cell]-z;
    const hide=smooth(clamp((back-.105)/.69)),fg=clamp(.53+.63*z);
    const a=.43+.53*fg+.46*o.gl[k],b=1-hide*(.68-.24*amount);
    lighting[k]=a*b;
    visibility[k]=b;
    px[k]=(px[k]-X)*scale+w*.5;py[k]=(py[k]-Y)*scale+h*.5;
   }
   return scale;
  }
  function blendPalette(id,theme){
   const pal=palettes[id][+theme];
   if(!transition)return pal;
   const f=smooth(clamp((performance.now()-transition.start)/1020));
   return pal.map((hex,i)=>{
    const left=parseInt(transition.from[+theme][i].slice(1),16),right=parseInt(hex.slice(1),16);
    let color=0;
    for(let n=0;n<24;n+=8)color|=Math.round(mix((left>>n)&255,(right>>n)&255,f))<<n;
    return '#'+color.toString(16).padStart(6,'0');
   });
  }
  function paint(canvas,o,id,t,part=0){
   const ctx=canvas.getContext('2d',{willReadFrequently:true}),w=canvas.width,h=canvas.height,light=lightTheme;
   const scale=project(o,w,h,part);
   const pal=blendPalette(id,light);
   const beatAmt=beat,air=treble;
   const unit=clamp(h/507,.75,1.9),density=clamp(h/670,.66,1);
   const tilt=(id===1?1.18:.45)+.25*s(t*.34);
   const dx=scale*c(tilt),dy=scale*s(tilt);
   const colors=ctx.createLinearGradient(w/2-dx,h/2-dy,w/2+dx,h/2+dy);
   pal.forEach((v,i)=>colors.addColorStop(i*.25,v));
   ctx.save();
   ctx.globalCompositeOperation=light?'source-over':'lighter';
   renderFibres(ctx,o,id,w,h,unit,density,pal,scale,dx,dy,air,t,part);
    if(!light){
     // Diffuse just the mesh in a small buffer. No full-size GPU filters needed.
     const bw=Math.max(2,Math.round(w/8)),bh=Math.max(2,Math.round(h/8));
     if(buffer.width!==bw||buffer.height!==bh){buffer.width=bw;buffer.height=bh}
     else blurctx.clearRect(0,0,bw,bh);
     blurctx.drawImage(canvas,0,0,bw,bh);
     ctx.globalAlpha=.35+beatAmt*.14+.1*part;ctx.drawImage(buffer,0,0,w,h);
    }
    ctx.fillStyle=light?'#180d65':'#efffff';
    // Tracer particles slide continuously along the fibres and catch the high frequencies.
    for(let r=0;r<156;r++){
     const j=1+(r*31)%(M-2),dir=r%3?1:-1;
     let pos=((r*.61803398875+t*dir*(.022+.004*(r%7)))%1+1)%1*N;
     let i=pos|0,f=pos-i,k=j*N+i,kk=j*N+(i+1)%N;
     if(o.weft[k]<.1){
      const row=(pos/N)*(M-1);i=(r*61)%N;k=(row|0)*N+i;kk=k+N;f=row%1;
     }
     const x=mix(px[k],px[kk],f),y=mix(py[k],py[kk],f);
     const spark=(.52+.48*c(t*1.86+r*3.86))**2;
     const power=clamp(visibility[k]*(.19+.44*spots[k]+.63*spark+.19*air));
     if(power<.18)continue;
     const R=unit*(.68+1.06*spark+.58*air+.53*part);
     ctx.globalAlpha=power;
     if(light){ctx.beginPath();ctx.arc(x,y,R*.84,0,T);ctx.fill()}
     else{
      const size=R*(r%6===0?18:11);
      ctx.drawImage(sprites[r%3],x-size*.5,y-size*.5,size,size);
     }
     if(spark>.73&&r%4===0){
      ctx.globalAlpha=.63*power;ctx.fillRect(x-2.7*R,y-.33*unit,R*5.4,.66*unit);ctx.fillRect(x-.33*unit,y-2.7*R,.66*unit,R*5.4);
     }
    }
    // Release a layer of tiny charged particles around the silhouette.
    ctx.fillStyle=colors;
    for(let k=7;k<L;k+=23){
     const a=noise[k]*T+t*.11,stretch=.06+.24*noise[k-1]+.3*part;
     const x=px[k]+scale*stretch*c(a),y=py[k]+scale*stretch*s(a);
     const radius=unit*(.39+noise[k-3]*.9);
     ctx.globalAlpha=(.28+.58*part+.23*air)*(.59+.41*s(2.4*t+k));
     ctx.fillRect(x-radius*.5,y-radius*.5,radius,radius);
    }
   ctx.restore();
  }

  function draw(t,now){
   const side=size*.96;
   pull.x=anchorX*n/(zoom*side)+ofsX;pull.y=anchorY*n/(zoom*side)+ofsY;
   pull.dx=clamp(pullX*n/(zoom*side),-.58,.58);
   pull.dy=clamp(pullY*n/(zoom*side),-.58,.58);
   if(reducedMotion.matches)transition=null;
   form(mesh,morphIndex,t);
   const part=interpolate(now);
   paint(canvas,mesh,morphIndex,t,part);
   const colors=blendPalette(morphIndex,lightTheme);
   halo(-86,-56,330,colors[1],(lightTheme?.066:.115)+.038*mid);
   halo(99,67,290,colors[3],(lightTheme?.054:.095)+.045*bass);
   ctx.drawImage(canvas,-side/2,-side/2,side,side);
  }
  function cycle(){
   // Freeze the current pose, including a partial transition and manual rotation.
   if(!reducedMotion.matches){
    const from=[blendPalette(morphIndex,false),blendPalette(morphIndex,true)];
    const cp=c(pitch),sp=s(pitch),cy=c(yaw),sy=s(yaw);
    for(let i=0;i<L;i++){
     const x=mesh.x[i],y=mesh.y[i],z=mesh.z[i],b=z*cy-x*sy;
     before.x[i]=x*cy+z*sy;before.y[i]=y*cp+b*sp;before.z[i]=b*cp-y*sp;
    }
    before.gl.set(mesh.gl);before.weft.set(mesh.weft);before.warp.set(mesh.warp);
    transition={before,start:performance.now(),from};
   }else transition=null;
   turnX=turnY=yaw=pitch=hoverX=hoverY=pullX=pullY=velX=velY=0;
  }
  return {draw,cycle,reset(){transition=null}};
 }
 // The 64 rounded modules, two softboxes and depth buffer from Andromeda.
 // Build the reflection map only if this mode is actually selected.
 function makeCube(){
 const PI=Math.PI,T=2*PI,s=Math.sin,c=Math.cos,sqrt=Math.sqrt,abs=Math.abs;
 const lim=(v,l=0,h=1)=>Math.min(h,Math.max(l,v)),lerp=(a,b,t)=>a+(b-a)*t;
 const mix=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));

 function rot(x,y,z){
   const a=c(x),b=s(x),d=c(y),e=s(y),f=c(z),g=s(z);
   return (X,Y,Z)=>{const u=a*Y-b*Z,v=b*Y+a*Z,m=d*X+e*v;return [f*m-g*u,g*m+f*u,d*v-e*X]}
 }

 const total=64;
 const colors=[[.27,.014,.85],[.54,.065,1],[.52,.245,1],[.29,.21,1],[.071,.2,1],[.014,.51,1],[.014,.83,1],[.55,.97,1]];
 const palette=[];
 for(let i=0;i<512;i++){const w=(colors.length-1)*i/512,k=w|0;palette.push(mix(colors[k],colors[k+1],w-k))}
 // Two studio finishes use the same geometry, normals, depth and motion.
 const alloy=[[.35,.155,.69],[.52,.302,.802],[.53,.411,.825],[.394,.409,.812],[.275,.41,.812],[.242,.526,.826],[.205,.65,.82],[.45,.765,.833]];
 const titanium=[];
 for(let i=0;i<512;i++){const w=(alloy.length-1)*i/512,k=w|0;titanium.push(mix(alloy[k],alloy[k+1],w-k))}
 // The studio: two softboxes, a ribbon reflector and a blue horizon.
 const R=256,studio=new Float32Array(R*R*4);
 for(let y=0;y<R;y++)for(let x=0;x<R;x++){
   const X=x*2/(R-1)-1,Y=y*2/(R-1)-1,Z=sqrt(Math.max(0,1-X*X-Y*Y));
   const u=2*X*Z,v=Y*2*Z,w=2*Z*Z-1;
   let k=(y*R+x)*4;
   const band=(n,d)=>1/(1+(n/d)**4);
   const high=band(v-.67+.19*u,.19)*(.65+.35*w)+band(u+.745+.2*v,.085)*.86
          +band(u-.79+.36*v,.062)*.94+band(v+.68+.28*u,.084)*.75;
   const ax=.43+.19*v+.24*Y+.18*band(u-.4,.65)-.20*band(v-.14-.2*u,.23);
   studio[k]=lim(ax,.10,.95);
   studio[k+1]=lim(high*.88+.38*band(v-.18-.27*u,.038)+.69*(1-Z)**4,0,1.15);
   studio[k+2]=.44*Y+.28*u+.41*w;
   studio[k+3]=(.5+.5*X)*(.69+.31*c(Y*8))
 }
 const ring=[],round=3;
 for(let f=0;f<4;f++){
   for(let j=0;j<=round;j++){
     let a=PI*.5*(f+j/round);
     ring.push([c(a),s(a),f===0||f===3?1:-1,f<2?1:-1])
   }
   const a=(f+1)*PI*.5;
   ring.push([c(a),s(a),Math.round(c(a)),Math.round(s(a))])
 }
 const rr=ring.length,steps=2;
 const layers=[];
 for(let side of [-1,1]){
    for(let i=0;i<=steps;i++){
       let a=(side===1?i:steps-i)*PI/(2*steps);
       layers.push([side,c(a),s(a),side*s(a),i])
    }
 }
 const L=layers.length,V=L*rr+2;
 const verts=new Float32Array(V*total*6);
 const idx=[];
 for(let i=0;i<total;i++){
    const st=V*i;
    for(let k=0;k<rr;k++){
       let a=st+k,b=st+(k+1)%rr;
       for(let j=1;j<L;j++){
          idx.push(a,b,a+rr,a+rr,b,b+rr);
          a+=rr;b+=rr
       }
       idx.push(st+V-2,st+(k+1)%rr,st+k,st+V-1,a,b)
    }
 }
 const indices=new Uint16Array(idx);
 const zs=[];
 // A rigid module is described by its centre, half-edge, three rotation angles
 // and a light level. The same 64 modules appear in every formation.
 function orientation(outer,inner){
  const p=outer(...inner(1,0,0)),q=outer(...inner(0,1,0)),r=outer(...inner(0,0,1));
  return [Math.atan2(q[2],r[2]),Math.asin(lim(-p[2],-1,1)),Math.atan2(p[1],p[0])];
 }
 const columnPitch=.238,baseline=-.975,restStep=.208,travel=.169,halfEdge=.092,maxTilt=PI/36;
 // Fit the fully extended columns for the entire sway, not just this beat.
 // Otherwise dragging the panel to an oblique angle can cause camera pumping.
 function zoomForEQ(){
  const view=rot(pitch,yaw,0);
  let edge=0;
  for(let i=0;i<heights.length;i++){
   const x=(i-5)*columnPitch;
   for(const y of [baseline,baseline+(heights[i]-1)*(restStep+travel)]){
    for(const z of [-x*s(maxTilt),x*s(maxTilt)]){
     const p=view(x,y,z);
     edge=Math.max(edge,abs(p[0]),abs(p[1]));
    }
   }
  }
  return Math.min(.322,.447/(edge+sqrt(3)*halfEdge));
 }
 function formation(t){
  const pose=[],name=forms[formIndex];
  if(name==='cube'){
   const ph=t*.62;
   const base=rot(.47+.09*s(t*.59),-.668+.32*s(t*.44),-.13+.096*s(t*.57));
   const spread=.397+.026*bass+.021*beat;
   for(let i=0;i<total;i++){
    const x=i%4-1.5,y=((i>>2)%4)-1.5,z=(i>>4)-1.5;
    const kick=beat*(.5+.5*c(y+x*1.6+t*3));
    const turn=rot(.04*c(ph+x),y*(.048+.073*mid)+.06*s(ph+y+.5),.018*s(ph+z)+kick*.075);
    const k=spread+.011*s(ph+y+1);
    const pos=base(...turn(k*x,y*(spread+.01)+.019*s(2*x+t)*treble,k*z));
    const edge=.162+.009*c(ph+x-y-z)+.012*kick+.013*mid;
    pose.push([...pos,edge,...orientation(base,turn),0]);
   }
  }else if(name==='sphere'){
   const base=rot(.29+.13*s(.38*t),0,-.28);
   // Keep spinning in one direction at the cube's mean absolute yaw speed.
   // The cube's yaw is 0.32*sin(0.44*t), and mean(abs(cos)) is 2/PI.
   const spin=t*(.32*.44*2/PI);
   const rings=[3,7,10,12,12,10,7,3];
   for(let j=0;j<rings.length;j++){
    const a=(j-3.5)*PI/8,r=1.025+.075*bass+.06*beat+.032*s(4*a+t*2);
    for(let i=0;i<rings[j];i++){
     const b=(i+.5*(j%2))*T/rings[j]+spin+.046*s(a*4+2*spin);
     const pos=base(r*c(a)*s(b),r*s(a),r*c(a)*c(b));
     pose.push([...pos,.151,...orientation(base,rot(-a,b,0)),.28+.22*c(a*4+t*2)]);
    }
   }
  }else if(name==='equalizer'){
   // Neither the camera, module size nor baseline depends on the music.
   // Slow yaw stays within five degrees, even on a strong downbeat.
   const tilt=maxTilt*s(driftTime*T/32);
   for(let i=0;i<heights.length;i++){
    const x=(i-5)*columnPitch,level=power[i],step=restStep+travel*level;
    for(let row=0;row<heights[i];row++){
     pose.push([x*c(tilt),baseline+row*step,-x*s(tilt),halfEdge,.105,tilt,0,
       level*(.35+.65*row/(heights[i]-1))]);
    }
   }
  }else{
   // Carry the crest at the slow cube drift rate. The beat lights the crest
   // and bass changes amplitude without skipping forward in phase.
   const a=.56+.085*c(t*.46),b=-.17+.09*s(t*.44),d=.08;
   const base=rot(a,b,d);
   for(let row=0;row<4;row++)for(let col=0;col<16;col++){
    const x=col-7.5,z=row-1.5,p=x*.465-.48*t+z*.55+.45;
    const y=(.517+.098*bass+.048*mid)*s(p)+.064*c(x*.73+t*.39);
    const glow=(.52+.48*s(p))*(.36+.44*treble+.58*beat);
    pose.push([...base(.164*x,y,.184*z),.073,a+.18*c(p),b+.09*s(p),d+.51*c(p),glow]);
   }
  }
  return pose;
 }
 // Minimum-cost matching keeps neighbouring cubes together. Works for interrupted transitions, too.
 function match(from,to){
  const n=total,u=new Float64Array(n+1),v=new Float64Array(n+1),p=new Int16Array(n+1),way=new Int16Array(n+1);
  const weights=from.map(f=>to.map(g=>(f[0]-g[0])**2+(f[1]-g[1])**2+(f[2]-g[2])**2));
  const cost=new Float64Array(n+1),used=new Uint8Array(n+1);
  for(let i=1;i<=n;i++){
   p[0]=i;let j0=0;cost.fill(Infinity);used.fill(0);
   do{
    used[j0]=1;const i0=p[j0];let delta=Infinity,j1=0;
    for(let j=1;j<=n;j++)if(!used[j]){
     const cur=weights[i0-1][j-1]-u[i0]-v[j];
     if(cur<cost[j]){cost[j]=cur;way[j]=j0}
     if(cost[j]<delta){delta=cost[j];j1=j}
    }
    for(let j=0;j<=n;j++)if(used[j]){u[p[j]]+=delta;v[j]-=delta}else cost[j]-=delta;
    j0=j1;
   }while(p[j0]!==0);
   do{const j1=way[j0];p[j0]=p[j1];j0=j1}while(j0);
  }
  return to.map((_,j)=>from[p[j+1]-1]);
 }
 let displayed=null,transition=null,perspective=1;
 const smooth=u=>u*u*(3-2*u);
 const angle=(a,b)=>Math.atan2(s(b-a),c(b-a));
 function cycle(){
  // Match from the frame on screen, even during a drag or rapid clicks.
  if(displayed&&!reducedMotion.matches){
   const old=match(displayed,formation(clock));
   const swirl=old.map(([x,y],i)=>Math.atan2(y,x)+.84*s(i*19+.27));
   const delay=old.map(([x,y,z],i)=>.095*lim((1.3-y)/2.6)+.066*(.5+.5*s(3*i+z))+.055*lim(abs(x)));
   transition={old,start:performance.now(),swirl,delay,perspective};
  }else transition=null;
  turnX=turnY=yaw=pitch=hoverX=hoverY=0;
 }
 function positions(t,now){
  let target=formation(t);
  const lens=equalizing()?0:1;
  perspective=lens;
  if(transition){
   const {start,old,swirl,delay}=transition,elapsed=(now-start)*.001;
   if(elapsed>=1.12||reducedMotion.matches)transition=null;
   else{
    perspective=lerp(transition.perspective,lens,smooth(lim(elapsed/1.1)));
    target=target.map((g,i)=>{
     const f=old[i],u=lim((elapsed-delay[i])/.88),q=smooth(smooth(u)*.46+u*.54);
     const arc=s(q*PI),h=swirl[i],w=arc*(.26+.2*abs(s(i*7.3)));
     const x=lerp(f[0],g[0],q),y=lerp(f[1],g[1],q),z=lerp(f[2],g[2],q);
     const b=.43*w,sa=s(b),ca=c(b);
     return [x*ca-y*sa+w*c(h),y*ca+x*sa+w*s(h),z+w*.65*s(i*5.7),
      lerp(f[3],g[3],q),f[4]+angle(f[4],g[4])*q+arc*.55*c(h),
      f[5]+angle(f[5],g[5])*q+arc*.74*s(h),f[6]+angle(f[6],g[6])*q+arc*.36*c(h+i),
      lerp(f[7],g[7],q)+arc*.58];
    });
   }
  }
  if(pitch||yaw){
   const turn=rot(pitch,yaw,0);
   target=target.map(([x,y,z,r,a,b,d,v])=>[...turn(x,y,z),r,...orientation(turn,rot(a,b,d)),v]);
  }
  displayed=target;
  return target;
 }
 function geometry(t,now){
  const F=5.75,pose=positions(t,now);
  let ptr=0;
  const dark=!lightTheme;
  const flare=.25*s(.6*t)+.18*treble;
  zs.length=0;
  for(let i=0;i<total;i++){
    const [X,Y,Z,edgeSize,a,b,d,shine]=pose[i],wave=T*i/total;
    const orient=rot(a,b,d);
    zs.push([Z,i]);
    const U=orient(1,0,0),W=orient(0,1,0),H=orient(0,0,1);
    const u=edgeSize,v=edgeSize,h=edgeSize;
    const rad=u*.36,cham=Math.min(.034,u*.21);
    let primary=lim(.49+.285*X+.202*Y-.068*Z+.071*s(3*wave+1.5)+.086*treble);
    const radX=u-rad,radY=v-rad;
    const pulse=.065*s(wave*5+.35*t)+.165*shine;
    function pt(x,y,z,nx,ny,nz,shin,edge){
       const xx=X+x*U[0]+y*W[0]+z*H[0],yy=Y+x*U[1]+y*W[1]+z*H[1],zz=Z+x*U[2]+y*W[2]+z*H[2];
       const per=F/(F-perspective*zz);
       const face=abs(nz)>.999;
       if(face){nx=0;ny=0}
       const fx=face?X+z*H[0]:xx,fy=face?Y+z*H[1]:yy,fz=face?Z+z*H[2]:zz;
       const nX=nx*U[0]+ny*W[0]+nz*H[0],nY=nx*U[1]+ny*W[1]+nz*H[1],nZ=nx*U[2]+ny*W[2]+nz*H[2];
       const side=nZ>=0?1:-1;
       let su=lim(nX*side-fx*(dark?.162:.084),-1,1),sv=lim(nY*side-fy*(dark?.17:.084),-1,1);
       const o=(((127.5*sv+128)|0)*256+((127.5*su+128)|0))*4;
       const amp=studio[o],spec=studio[o+1],rim=studio[o+2],beta=studio[o+3];
       const shade=lim(primary+(face?.02:.157)*x+(face?.015:.117)*y+.082*rim+.031*ny,0,.999);
       const col=palette[shade*512|0],r=col[0],g=col[1],b=col[2];
       const field=lim(.502+.295*fz+.135*fy+.17*amp+pulse,.065,1.16);
       const glint=lim(.54+.46*c(5.1*fx-4.1*fy-2*fz+1.6*rim+flare));
       const base=lim((amp*.95+.625)*field+edge*.12-.167+.106*glint,.077,1.13);
       const white=lim((spec*(.108+.75*shin)+.161*amp*amp+.042*beta+.24*glint*glint*glint+edge*.27)*(.266+.94*field),0,1);
       const sheen=.28*glint*glint*field;
       const lum=lim(.5+.3*field+.23*amp,0,1);
       verts[ptr++]=xx*per;verts[ptr++]=yy*per;verts[ptr++]=zz;
       if(dark){
         // Dark titanium. Compress broad reflections and keep fine highlights on the chamfer.
         const tone=titanium[shade*512|0];
         const sweep=face?(.19*(xx-X)-.145*(yy-Y)+.11*(zz-Z)):0;
         const film=lim(.115+sweep+base*(.62+.26*base)+amp*.086+rim*.053+.03*glint,0,.89);
         const soft=white*(.26+.54*white+.05*amp)*(1-.14*base);
         const cut=edge*(.24+.19*spec+.15*beat)+.071*glint*glint*glint;
         const pool=glint*glint*field*(.54+.46*c(5*fy+rim*3));
         const rr=tone[0]*film,gg=tone[1]*film,bb=tone[2]*film;
         verts[ptr++]=lim(rr+soft*(.86-rr)+cut*.79+.045*pool+.074*shine,.035,.95);
         verts[ptr++]=lim(gg+soft*(.913-gg)+cut*.98+.036*pool+.072*shine,.052,.98);
         verts[ptr++]=lim(bb+soft*(.993-bb)+cut+.022+.044*pool+.11*shine,.109,1)
       }else{
       verts[ptr++]=lim(r*base+(1-r*base)*white+edge*.1+sheen*s(fy*5+rim*3));
       verts[ptr++]=lim(g*base+(1-g*base)*white+edge*.21+sheen*.36);
       verts[ptr++]=lim(b*base+(1-b*base)*white+.099*lum)
       }
    }
    for(let l=0;l<L;l++){
       const band=layers[l],side=band[0],co=band[1],si=band[2],nz=band[3],z=side*(h-cham+cham*si),r=rad-cham*(1-co);
       for(let k=0;k<rr;k++){
         const basis=ring[k],nx=basis[0],ny=basis[1],cx=basis[2],cy=basis[3];
         pt(radX*cx+nx*r,radY*cy+ny*r,z,nx*(co+.025*si),ny*(co+.025*si),nz,.38+.56*si+.38*si*co,si*co)
       }
    }
    pt(0,0,-h,0,0,-1,.94,0);pt(0,0,h,0,0,1,.94,0)
  }

  return {verts,indices,V,order:zs.sort((a,b)=>b[0]-a[0])}
 }
function makeRaster(){
 let depth,xy,pixels,size;
 function draw(scene,n,zoom,out){
   const {verts:A,indices:ids,order,V}=scene;
   if(size!==n||xy.length<A.length/3){
      size=n;depth=new Float32Array(n*n);
      xy=new Float32Array(A.length/3);
   }
   depth.fill(-20);pixels=out;out.fill(0);
   const scale=n*zoom;
   for(let i=0,j=0;i<A.length;i+=6,j+=2){
     xy[j]=A[i]*scale+n*.5;xy[j+1]=-A[i+1]*scale+n*.5
   }
   const width=ids.length/order.length;
   for(let k=0;k<order.length;k++){
     const off=width*order[k][1],max=off+width;
     for(let j=off;j<max;j+=3){
       const a=ids[j]*2,b=ids[j+1]*2,d=ids[j+2]*2;
       const x=xy[a],y=xy[a+1],xx=xy[b],yy=xy[b+1],ux=xy[d],uy=xy[d+1];
       const dx=xx-x,dy=yy-y,ex=ux-x,ey=uy-y;
       const det=dx*ey-dy*ex;
       if(det>=-.0004)continue;
       const low=Math.max(0,Math.ceil(Math.min(y,yy,uy))),hi=Math.min(n,Math.ceil(Math.max(y,yy,uy)));
       if(low>=hi)continue;
       const ax=a*3+2,bx=b*3+2,cx=d*3+2;
       const r=1/det,U=ey*r,W=-dy*r,v=-ex*r,z=dx*r;
       const az=A[ax],bz=A[bx]-az,cz=A[cx]-az,step=bz*U+cz*W;
       for(let row=low;row<hi;row++){
         const p=y<=row,q=yy<=row;
         const x1=p===q?xx+(ux-xx)*(row-yy)/(uy-yy):x+(row-y)*dx/dy;
         const x2=p===(uy<=row)?xx+(ux-xx)*(row-yy)/(uy-yy):x+(row-y)*ex/ey;
         let L=Math.max(0,Math.ceil(Math.min(x1,x2))),R=Math.min(n,Math.ceil(Math.max(x1,x2)));
         if(L>=R)continue;
         let p1=(L-x)*U+(row-y)*v,p2=(L-x)*W+(row-y)*z;
         let h=az+bz*p1+cz*p2;
         for(let l=row*n+L,last=row*n+R;l<last;l++,h+=step,p1+=U,p2+=W){
           if(h<=depth[l])continue;
           depth[l]=h;
           let f=1-p1-p2;
           const red=(A[ax+1]*f+A[bx+1]*p1+A[cx+1]*p2)*255;
           const green=(A[ax+2]*f+A[bx+2]*p1+A[cx+2]*p2)*255;
           const blue=(A[ax+3]*f+A[bx+3]*p1+A[cx+3]*p2)*255;
           out[l]=0xff000000|red|(green<<8)|(blue<<16)
         }
       }
     }
   }
 }
 return draw
}

 const raster=makeRaster(),n=surface.clientWidth<300?480:640,buffer=document.createElement('canvas');
 buffer.width=buffer.height=n;
 const paint=buffer.getContext('2d'),image=paint.createImageData(n,n);
 const pixels=new Uint32Array(image.data.buffer);
 function draw(t,now){
  const scene=geometry(t,now);
  let edge=0;
  for(let i=0;i<verts.length;i+=6)edge=Math.max(edge,abs(verts[i]),abs(verts[i+1]));
  const framing=perspective===1 ? .322 : lerp(zoomForEQ(),.322,perspective);
  const zoom=Math.min(framing,.447/edge);
  raster(scene,n,zoom,pixels);
  paint.putImageData(image,0,0);
  halo(-70,-64,326,lightTheme?'#8a85ff':'#7156ff',.14+.065*bass);
  halo(90,76,275,'#30bffc',.098+treble*.056);
  ctx.drawImage(buffer,-center,-center,size,size);
 }
 return {draw,cycle,reset(){transition=displayed=null}};
 }
 // Damped motion follows the pointer, then releases with a short spring.
 function advance(dt,active){
  const reduced=reducedMotion.matches;
  if(active)clock+=dt*(.68+.54*mid+.32*beat);
  if(equalizing()){
   if(active)driftTime+=dt;
   updateBands(dt,active);
  }
  const yawGoal=turnX+.19*hoverX,pitchGoal=turnY-.16*hoverY;
  const follow=reduced?1:1-exp(-dt*(grab?23:9));
  yaw=mix(yaw,yawGoal,follow);pitch=mix(pitch,pitchGoal,follow);
  if(reduced){pullX=dragX;pullY=dragY;return}
  const steps=Math.ceil(dt*120)||1,h=dt/steps;
  for(let n=0;n<steps;n++){
   const k=grab?780:195,d=grab?42:16;
   velX+=h*(k*(dragX-pullX)-d*velX);velY+=h*(k*(dragY-pullY)-d*velY);
   pullX+=h*velX;pullY+=h*velY;
  }
 }
 function draw(t,force=false){
  if(mode==='vinyl'||document.hidden)return;
  const active=playing&&!audio.paused&&!pending&&!audio.seeking&&!reducedMotion.matches;
  if(!force&&previous&&t-previous<31)return;
  const dt=previous?clamp((t-previous)*.001,0,.085):.033;
  previous=t;
  react(dt,active);
  advance(dt,active);
  ctx.setTransform(1,0,0,1,center,cy);
  ctx.clearRect(-center,-cy,size,size);
  if(mode==='morph'){
   renderMorph??=makeMorph();
   renderMorph.draw(clock,t);
  }else if(mode==='cube'){
   renderCube??=makeCube();
   renderCube.draw(clock,t);
  }
 }
 function frame(t){
  frameId=0;
  if(mode==='vinyl'||document.hidden)return;
  draw(t);
  if((playing&&!audio.paused&&!reducedMotion.matches)||t<settle)frameId=requestAnimationFrame(frame);
 }
 function wake(ms=1000){
  if(mode==='vinyl'||document.hidden)return;
  settle=Math.max(settle,performance.now()+(reducedMotion.matches?90:ms));
  if(!frameId)frameId=requestAnimationFrame(frame);
 }
 function release(){
  const id=grab?.id;
  grab=null;dragX=dragY=hoverX=hoverY=0;
  if(id!==undefined&&surface.hasPointerCapture(id))surface.releasePointerCapture(id);
  wake(1350);
 }
 function position(e){
  const rect=surface.getBoundingClientRect(),scale=size/Math.min(rect.width,rect.height);
  return [(e.clientX-rect.x-rect.width/2)*scale,(e.clientY-rect.y-rect.height/2)*scale+center-cy];
 }
 function pulse(){
  if(mode==='cube'){
   formIndex=(formIndex+1)%forms.length;
   remember(formKey,forms[formIndex]);
   describe();
   renderCube.cycle();
  }else{
   renderMorph?.cycle();
   morphIndex=(morphIndex+1)%morphForms.length;
   remember(morphKey,morphForms[morphIndex]);
   describe();
  }
  wake(1650);
 }
 surface.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||grab)return;
  e.preventDefault();
  const [x,y]=position(e);
  const threshold=(e.pointerType==='touch'?8:5)*size/Math.min(surface.clientWidth,surface.clientHeight);
  grab={id:e.pointerId,x,y,a:yaw,b:pitch,threshold,moved:false};
  anchorX=x;anchorY=y;turnX=yaw;turnY=pitch;
  hoverX=hoverY=0;
  surface.setPointerCapture(e.pointerId);
  wake();
 });
 function move(e){
  if(!e.isPrimary)return;
  const [x,y]=position(e);
  if(!grab){
   if(e.pointerType==='mouse'&&!e.buttons&&!equalizing()){
    hoverX=clamp(x/center,-1,1);hoverY=clamp(y/center,-1,1);wake(630);
   }
   return;
  }
  if(e.pointerId!==grab.id)return;
  const dx=x-grab.x,dy=y-grab.y;
  if(!grab.moved&&Math.hypot(dx,dy)<grab.threshold)return;
  grab.moved=true;
  const amount=mode==='morph'?.00465:.0056;
  turnX=grab.a+clamp(dx,-1280,1280)*amount;
  turnY=clamp(grab.b+dy*amount,-1.23,1.23);
  dragX=clamp(dx*.86,-259,259);dragY=clamp(dy*.86,-255,255);
  wake();
 }
 surface.addEventListener('pointermove',move);
 surface.addEventListener('pointerleave',()=>{if(!grab){hoverX=hoverY=0;wake(720)}});
 surface.addEventListener('pointerup',e=>{
  if(grab?.id!==e.pointerId)return;
  move(e);
  const {moved}=grab;
  release();
  if(!moved)pulse();
 });
 for(const type of ['pointercancel','lostpointercapture'])surface.addEventListener(type,e=>{
  if(grab?.id===e.pointerId)release();
 });
 surface.addEventListener('click',e=>{if(e.detail===0)pulse()});
 surface.addEventListener('keydown',e=>{
  if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat)pulse();return}
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  if(e.key==='ArrowLeft'||e.key==='ArrowRight')turnX+=e.key==='ArrowRight'?.27:-.27;
  else turnY=clamp(turnY+(e.key==='ArrowUp'?.24:-.24),-1.23,1.23);
  wake();
 });
 function displayForm(next,animate=true){
  if(mode===next)return;
  release();
  if(frameId)cancelAnimationFrame(frameId);
  frameId=0;mode=next;previous=0;
  turnX=turnY=yaw=pitch=pullX=pullY=velX=velY=0;
  renderCube?.reset();renderMorph?.reset();
  for(const button of modes)button.setAttribute('aria-pressed',String(button.dataset.view===next));
  const disc=next==='vinyl';
  surface.hidden=disc;wax.hidden=!disc;
  if(disc){
   delete art.dataset.form;
   vinyl(performance.now(),true);
  }else{
   art.dataset.form=next;
   describe();
   loadLevels();
   draw(performance.now(),true);wake();
  }
  const visible=disc?wax:surface;
  if(animate&&!reducedMotion.matches&&visible.animate)visible.animate(
   [{opacity:.3,transform:'scale(.94)'},{opacity:1,transform:'scale(1)'}],
   {duration:255,easing:'cubic-bezier(.2,.7,.27,1)'});
 }
 function restoreForm(){
  const index=forms.indexOf(recalled(formKey));
  if(index>=0&&index!==formIndex){
   formIndex=index;
   if(mode==='cube'){
    renderCube.reset();
    turnX=turnY=yaw=pitch=hoverX=hoverY=0;
    describe();wake();
   }
  }
  const savedMorph=morphForms.indexOf(recalled(morphKey));
  if(savedMorph>=0&&savedMorph!==morphIndex){
   morphIndex=savedMorph;
   if(mode==='morph'){
    renderMorph?.reset();
    turnX=turnY=yaw=pitch=hoverX=hoverY=pullX=pullY=velX=velY=0;
    describe();wake();
   }
  }
  const saved=recalled(visualKey);
  if(modes.some(button=>button.dataset.view===saved))displayForm(saved,false);
 }
 for(const [i,button] of modes.entries()){
  button.onclick=()=>{
   remember(visualKey,button.dataset.view);
   displayForm(button.dataset.view);
  };
  button.onkeydown=e=>{
   if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
   e.preventDefault();
   const target=modes[(i+(e.key==='ArrowRight'?1:-1)+modes.length)%modes.length];
   target.focus({preventScroll:true});target.click();
  };
 }
 group.hidden=false;
 restoreForm();
 window.addEventListener('pageshow',event=>{if(event.persisted)restoreForm()});
 window.addEventListener('pd:theme',()=>draw(performance.now(),true));
 window.addEventListener('blur',release);
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){release();cancelAnimationFrame(frameId);frameId=0}
  else{previous=0;wake()}
 });
 for(const event of ['playing','pause','waiting','ended','seeked'])audio.addEventListener(event,()=>wake());
 reducedMotion.addEventListener?.('change',()=>wake());
})();
