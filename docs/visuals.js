'use strict';
// Separate visual clock. No live audio routing or writes to the media element.
(()=>{
 const group=$('visuals'),surface=$('sculpture'),art=surface.parentElement;
 const ctx=surface.getContext('2d',{alpha:true});
 if(!ctx)return;
 const modes=Array.from(group.querySelectorAll('button'));
 const hints={
  morph:'Морф. Нажмите для волны или потяните за сетку',
  cube:'Куб. Нажмите, чтобы изменить ширину, или потяните, чтобы повернуть',
  orbits:'Орбиты. Нажмите для вспышки звёзд или потяните за кольца'
 };
 const {sin:S,cos:C,PI,exp,abs,sqrt}=Math,T=2*PI;
 const clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n));
 const mix=(a,b,t)=>a+(b-a)*t;
 const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
 const size=surface.width,center=size/2,cy=370;
 let mode='vinyl',clock=0,previous=0,frameId=0,settle=0;
 let grab=null,hoverX=0,hoverY=0,turnX=0,turnY=0,yaw=0,pitch=0;
 let anchorX=0,anchorY=0,dragX=0,dragY=0,pullX=0,pullY=0,velX=0,velY=0;
 let impact=0,clickX=0,clickY=0,widthIndex=0,span=1,spanSpeed=0;
 let levels=null,requested=false,envelope=null,source=null,beat=0;
 let bass=0,mid=0,treble=0,renderCube=null;
 const widths=[1,1.37,.68];
 const palettes=[
  ['#ac6bff','#bda2ff','#779cff','#64e3ff','#83ffce'],
  ['#7520cd','#6033cb','#3359e1','#006ebb','#017a80']
 ];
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
 function gradient(colors,offset=0){
  const g=ctx.createLinearGradient(-308+offset,-215,282+offset,174);
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
  return g;
 }
 function halo(x,y,r,color,strength){
  ctx.save();ctx.globalAlpha=strength;
  const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color+'00');
  ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);ctx.restore();
 }
 function star(x,y,r,color,angle=0){
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.fillStyle=color;
  ctx.beginPath();ctx.moveTo(0,-r);
  const a=.075*r,b=.22*r;
  ctx.bezierCurveTo(a,-b,b,-a,r,0);
  ctx.bezierCurveTo(b,a,a,b,0,r);
  ctx.bezierCurveTo(-a,b,-b,a,-r,0);
  ctx.bezierCurveTo(-b,-a,-a,-b,0,-r);
  ctx.closePath();ctx.fill();ctx.restore();
 }
 function rotate(a,b,c){
  const co=C(a),si=S(a),cc=C(b),ss=S(b),u=C(c),v=S(c);
  return (x,y,z)=>{
   const i=x*cc+z*ss,k=z*cc-x*ss,j=y*co-k*si;
   return [i*u-j*v,i*v+j*u,y*si+k*co];
  }
 }
 // Fixed samples avoid random flicker when the track is paused or scrubbed.
 let seed=3187;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const motes=Array.from({length:260},()=>[rand()*T,rand(),rand(),rand()]);
 function dust(t,scale,colors){
  ctx.save();ctx.fillStyle=colors;
  for(const [a,b,d,f] of motes){
   const u=a+t*(.04+d*.087),r=scale*(.48+.55*b+.07*treble+.048*S(u*3+t));
   const s=(1.1+2.6*f)*(1+.4*beat);
   ctx.globalAlpha=(.15+.48*d)*(.64+.36*S(a*12+t*1.7));
   ctx.fillRect(r*C(u)-s/2,r*S(u)-s/2,s,s);
  }
  ctx.restore();
 }
 // The surface uses a continuous spherical parameterization. Deformations and
 // pointer forces act on the vertices before the lines and beads are drawn.
 const N=84,M=45,unit=new Float32Array(M*N*3),projected=new Float32Array(M*N*3);
 for(let row=0;row<M;row++){
  const v=((row+.45)/(M-.1)-.5)*PI;
  for(let col=0;col<N;col++){
   const k=(row*N+col)*3,u=T*col/N;
   unit[k]=C(v)*C(u);unit[k+1]=S(v);unit[k+2]=C(v)*S(u);
  }
 }
 function morph(t,colors){
  const blend=gradient(colors,24*S(t*.55));
  const transform=rotate(pitch+.31*S(t*.34+.5),yaw+.27*t,-.52+.2*S(t*.375));
  const radius=232+33*bass+13*beat+14*mid;
  const ripple=impact>.003,distort=.182+.069*mid,charge=treble*.073+.044*beat;
  const age=ripple?-Math.log(impact)/3:2;
  const front=age*940;
  let bound=0;
  for(let i=0;i<unit.length;i+=3){
   const x=unit[i],y=unit[i+1],z=unit[i+2];
   const p=S(3.55*x+1.6*y+.73*t+.4*mid)*C(2.92*y-2.53*z-.52*t);
   const q=S(3.52*z+1.61*x+.76*t+1.1);
   const r=1+distort*p+.122*q+.073*C(4.05*y-1.6*x-t)+charge*S(6*x-5.3*z+t*1.67);
   const curl=.64*y+.25*S(2.3*z+t*.64)+.22*mid;
   const xx=x*C(curl)+z*S(curl),zz=z*C(curl)-x*S(curl);
   const [X,Y,Z]=transform(r*xx+.12*S(2.6*y+t*.51),r*y+.143*S(3.3*x-t*.55),r*zz);
   const mag=radius*(1+.133*Z);
   let px=X*mag,py=Y*mag;
   if(ripple){
    const dx=px-clickX,dy=py-clickY,d=Math.hypot(dx,dy)+.01;
    const wave=42*sqrt(impact)*exp(-((d-front)**2)/5800);
    px+=dx/d*wave;py+=dy/d*wave;
   }
   if(abs(pullX)+abs(pullY)>.3){
    const w=exp(-((px-anchorX)**2+(py-anchorY)**2)/36400)*(.76+.24*Z);
    px+=pullX*w;py+=pullY*w;
   }
   bound=Math.max(bound,abs(px)/383,abs(py)/357);
   projected[i]=px;projected[i+1]=py;projected[i+2]=Z;
  }
  halo(-85,-58,310,lightTheme?'#7988ff':'#863dff',.14+.09*mid);
  halo(105,60,280,lightTheme?'#1dbfc3':'#00baff',.12+.09*bass);
  dust(t,315,blend);
  ctx.save();
  if(bound>1)ctx.scale(1/bound,1/bound);
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.strokeStyle=ctx.fillStyle=blend;
  // Depth bands keep back-facing strands fine and near ones bright.
  const paths=Array.from({length:6},()=>new Path2D()),beads=paths.map(()=>new Path2D());
  const links=new Path2D();
  for(let j=0;j<M;j++){
   let lastBin=-1;
   for(let k=0;k<N;k++){
    const i=(j*N+k)*3,n=k+1===N?j*N*3:i+3;
    const x=projected[i],y=projected[i+1],z=projected[i+2];
    const bin=clamp(Math.floor(2.9+2.44*z),0,5);
    const line=paths[bin];if(lastBin!==bin)line.moveTo(x,y);
    line.lineTo(projected[n],projected[n+1]);lastBin=bin;
    if(k%4===0&&j<M-1){links.moveTo(x,y);links.lineTo(projected[i+N*3],projected[i+N*3+1])}
    if((k+j)%3===0){
     const dot=beads[bin],r=(1.05+bin*.31)*(.86+.19*S(k*3+j*2+t*3)+.36*treble+.2*beat);
     dot.moveTo(x+r,y);dot.arc(x,y,r,0,T);
    }
   }
  }
  ctx.globalAlpha=lightTheme?.18:.23;ctx.lineWidth=1;ctx.stroke(links);
  for(let i=0;i<6;i++){
   ctx.globalAlpha=(lightTheme?.15:.19)+.13*i;
   ctx.lineWidth=.85+.22*i+.25*beat;ctx.stroke(paths[i]);
   ctx.globalAlpha=clamp(.42+.118*i);ctx.fill(beads[i]);
  }
  ctx.fillStyle=lightTheme?'#172167':'#f1ffff';
  for(let k=0;k<57;k++){
   const i=3*((k*853+50)%(M*N)),z=projected[i+2];
   if(z<-.42)continue;
   const f=.5+.5*C(k*.76-t*2.9);
   ctx.globalAlpha=(.34+.62*f)*clamp(z+.7);
   ctx.beginPath();ctx.arc(projected[i],projected[i+1],1.45+f*(1.8+1.35*treble),0,T);ctx.fill();
  }
  ctx.restore();
 }
 // Three fibre bundles adapted from the orbital centreline in Morph Light.
 // Each orbit has its own plane, spectrum band and travelling highlight.
 function orbits(t,colors){
  const tone=gradient(colors),drive=[bass,mid,treble],bright=lightTheme?'#313093':'#f4fcff';
  halo(0,0,323,lightTheme?'#9990ff':'#5022f1',.18+.16*bass);
  dust(t,321,tone);
  const tilt=rotate(.1*S(t*.46)+pitch,.12*C(t*.34)+yaw,turnX*.16+.13*t-.18);
  const fibres=[],glints=[];
  for(let k=0;k<3;k++){
   const rho=k*PI/3,lean=.354+.088*S(t*.72+k*2.09)+.075*drive[k];
   const r=281+drive[k]*36+beat*10+impact*21;
   const a=C(rho),b=S(rho),phase=t*(k===1?-1:1)*(.78+.14*k)+k*2.8;
   const u=tilt(a,b,0),v=tilt(-b*lean,a*lean,sqrt(1-lean*lean));
   for(let f=-10;f<=10;f++){
    const lane=f/10,tw=lane*PI+phase*.32;
    const spread=12+9*drive[k]+14*impact;
    let prev=null;
    for(let i=0;i<=128;i++){
     const theta=i*T/128+phase,band=3*theta+tw+.33*t;
     const R=r+spread*lane*(.56+.36*C(band))+(6+mid*6)*S(band+.4*k)+2.5*S(theta*7-t);
     const X=C(theta)*R,Y=S(theta)*R,Z=lane*spread*(.63+.42*S(band));
     const z=X*u[2]+Y*v[2]+Z,mag=1+z*.00027;
     const x=(X*u[0]+Y*v[0]-Z*b)*mag,y=(X*u[1]+Y*v[1]+Z*a)*mag;
     if(i%16===0){
      const path=new Path2D();path.moveTo(x,y);
      const near=clamp(.5+z/625),core=f===0;
      const weight=(core?.94:.14+.19*(1-abs(lane)))*(.4+.66*near);
      if(i<128)fibres.push({path,z,k,weight,width:core?2.45:1.04});
      if(prev)prev.lineTo(x,y);
      prev=path;
     }else prev.lineTo(x,y);
     if(i<128&&(f+10)%3===0&&(i+3*f)%4===0){
      const flare=Math.max(0,C(theta-phase))**12;
      glints.push([x,y,(1.08+flare*2+treble)*(1+z/840),z,k]);
     }
     if(f===0&&i===0)glints.push([x,y,10+7*drive[k]+beat*5,z,k]);
    }
   }
  }
  const shines=lightTheme?['#5123ca','#2362c8','#007b89']:['#c595ff','#7dadff','#77fbe8'];
  const g=shines.map((col,i)=>gradient([colors[i],col,colors[i+2]]));
  fibres.sort((a,b)=>a.z-b.z);
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  for(const f of fibres){
   ctx.strokeStyle=g[f.k];ctx.globalAlpha=f.weight;ctx.lineWidth=f.width;ctx.stroke(f.path);
  }
  for(const [x,y,r,z,k] of glints){
   ctx.globalAlpha=clamp(.71+z/900);
   ctx.fillStyle=shines[k];ctx.beginPath();ctx.arc(x,y,Math.min(4,r),0,T);ctx.fill();
   if(r>7){halo(x,y,r*2.7,shines[k],.49);star(x,y,r,bright,t*.21)}
  }
  ctx.restore();
  // A small constellation around the central pulsar.
  const scale=1+.22*bass+.095*beat+.54*impact;
  halo(0,0,139*scale,lightTheme?'#908bff':'#8c69ff',.63);
  halo(0,0,72*scale,lightTheme?'#fdfdff':'#8eeeff',.85);
  star(0,0,56*scale,tone,PI/4+S(t*.7)*.11);
  star(0,0,92*scale,bright,S(t*.7)*.11);
  star(0,0,51*scale,lightTheme?'#eefbff':'#ffffff',S(t*.7)*.11);
  for(let i=0;i<5;i++){
   const a=T*(i+.48)/5+.15*t,d=62+13*S(t+i)+treble*11+impact*52;
   star(C(a)*d,S(a)*d,7+(i%3)*3.3+6*treble,shines[i%3],.3*t);
  }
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
 function geometry(t){
  const ph=t*.62,F=5.75;
  let ptr=0;
  const dark=!lightTheme;
  const move=rot(.47+pitch+.09*s(t*.59),-.668+yaw+.32*s(t*.44),-.13+.096*s(t*.57));
  const flare=.25*s(.6*t)+.18*treble;
  const spread=.397+.026*bass+.021*beat+.041*impact;
  zs.length=0;
  for(let i=0;i<total;i++){
    const ix=i%4-1.5,iy=((i/4|0)%4)-1.5,iz=(i>>4)-1.5;
    const wave=T*i/total;
    const kick=beat*(.5+.5*c(iy+ix*1.6+t*3));
    const tw=iy*(.048+.073*mid)+.06*s(ph+iy+.5)+impact*.21*iy;
    const turn=rot(.04*c(ph+ix),tw,.018*s(ph+iz)+kick*.075);
    const orient=(x,y,z)=>move(...turn(x,y,z));
    const sx=span,sy=1.0/Math.sqrt(sx),sz=.50+.5*sx;
    const k=spread+.011*s(ph+iy+1);
    const [X,Y,Z]=orient(k*ix*sx,iy*(spread+.01)*sy+.019*s(2*ix+t)*treble,k*iz*sz);
    zs.push([Z,i]);
    const U=orient(1,0,0),W=orient(0,1,0),H=orient(0,0,1);
    const edgeSize=.162+.009*c(ph+ix-iy-iz)+.012*kick+.013*mid;
    const u=edgeSize*sx,v=edgeSize*sy,h=edgeSize*sz;
    const rad=Math.min(u,v)*.36,cham=Math.min(.034,rad*.92,h*.95);
    let primary=lim(.49+.285*X+.202*Y-.068*Z+.071*s(3*wave+1.5)+.086*treble);
    const radX=u-rad,radY=v-rad;
    const pulse=.065*s(wave*5+.35*t);
    function pt(x,y,z,nx,ny,nz,shin,edge){
       const xx=X+x*U[0]+y*W[0]+z*H[0],yy=Y+x*U[1]+y*W[1]+z*H[1],zz=Z+x*U[2]+y*W[2]+z*H[2];
       const per=F/(F-zz);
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
         verts[ptr++]=lim(rr+soft*(.86-rr)+cut*.79+.045*pool,.035,.92);
         verts[ptr++]=lim(gg+soft*(.913-gg)+cut*.98+.036*pool,.052,.947);
         verts[ptr++]=lim(bb+soft*(.993-bb)+cut+.022+.044*pool,.109,.997)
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
 return t=>{
  const scene=geometry(t);
  let edge=0;
  for(let i=0;i<verts.length;i+=6)edge=Math.max(edge,abs(verts[i]),abs(verts[i+1]));
  const zoom=Math.min(.322,.447/edge);
  raster(scene,n,zoom,pixels);
  paint.putImageData(image,0,0);
  halo(-70,-64,326,lightTheme?'#8a85ff':'#7156ff',.14+.065*bass);
  halo(90,76,275,'#30bffc',.098+treble*.056);
  ctx.drawImage(buffer,-center,-center,size,size);
 };
 }
 // Damped motion follows the pointer, then releases with a short spring.
 function advance(dt,active){
  const reduced=reducedMotion.matches;
  if(active)clock+=dt*(.68+.54*mid+.32*beat);
  const target=widths[widthIndex];
  const yawGoal=turnX+.19*hoverX,pitchGoal=turnY-.16*hoverY;
  const follow=reduced?1:1-exp(-dt*(grab?23:9));
  yaw=mix(yaw,yawGoal,follow);pitch=mix(pitch,pitchGoal,follow);
  if(reduced){span=target;pullX=dragX;pullY=dragY;impact=0;return}
  const steps=Math.ceil(dt*120)||1,h=dt/steps;
  for(let n=0;n<steps;n++){
   const k=grab?780:195,d=grab?42:16;
   velX+=h*(k*(dragX-pullX)-d*velX);velY+=h*(k*(dragY-pullY)-d*velY);
   pullX+=h*velX;pullY+=h*velY;
   spanSpeed+=h*(172*(target-span)-17*spanSpeed);
   span=clamp(span+h*spanSpeed,.61,1.46);
  }
  impact*=exp(-dt*3);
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
  const colors=palettes[+lightTheme];
  if(mode==='morph')morph(clock,colors);
  else if(mode==='cube'){
   renderCube??=makeCube();
   renderCube(clock);
  }else orbits(clock,colors);
 }
 function frame(t){
  frameId=0;
  if(mode==='vinyl'||document.hidden)return;
  draw(t);
  if((playing&&!audio.paused&&!reducedMotion.matches)||t<settle)frameId=requestAnimationFrame(frame);
 }
 function wake(ms=1000){
  if(mode==='vinyl'||document.hidden)return;
  settle=performance.now()+(reducedMotion.matches?90:ms);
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
 function pulse(x,y){
  clickX=x;clickY=y;impact=1;
  if(mode==='cube')widthIndex=(widthIndex+1)%widths.length;
  if(mode==='orbits')turnX+=.68;
  if(mode==='morph'&&reducedMotion.matches)turnX+=.38;
  wake(1650);
 }
 surface.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||grab)return;
  e.preventDefault();
  const [x,y]=position(e);
  grab={id:e.pointerId,x,y,a:yaw,b:pitch,moved:false};
  anchorX=x;anchorY=y;turnX=yaw;turnY=pitch;
  hoverX=hoverY=0;
  surface.setPointerCapture(e.pointerId);
  wake();
 });
 function move(e){
  if(!e.isPrimary)return;
  const [x,y]=position(e);
  if(!grab){
   if(e.pointerType==='mouse'&&!e.buttons){
    hoverX=clamp(x/center,-1,1);hoverY=clamp(y/center,-1,1);wake(630);
   }
   return;
  }
  if(e.pointerId!==grab.id)return;
  const dx=x-grab.x,dy=y-grab.y;
  if(!grab.moved&&Math.hypot(dx,dy)<11)return;
  grab.moved=true;
  const amount=mode==='morph'?.0012:.0056;
  turnX=grab.a+clamp(dx,-1280,1280)*amount;
  turnY=clamp(grab.b-dy*amount,-1.23,1.23);
  dragX=clamp(dx*.86,-259,259);dragY=clamp(dy*.86,-255,255);
  wake();
 }
 surface.addEventListener('pointermove',move);
 surface.addEventListener('pointerleave',()=>{if(!grab){hoverX=hoverY=0;wake(720)}});
 surface.addEventListener('pointerup',e=>{
  if(grab?.id!==e.pointerId)return;
  move(e);
  const {moved,x,y}=grab;
  release();
  if(!moved)pulse(x,y);
 });
 for(const type of ['pointercancel','lostpointercapture'])surface.addEventListener(type,e=>{
  if(grab?.id===e.pointerId)release();
 });
 surface.addEventListener('click',e=>{if(e.detail===0)pulse(0,0)});
 surface.addEventListener('keydown',e=>{
  if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat)pulse(0,0);return}
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  if(e.key==='ArrowLeft'||e.key==='ArrowRight')turnX+=e.key==='ArrowRight'?.27:-.27;
  else turnY=clamp(turnY+(e.key==='ArrowUp'?.24:-.24),-1.23,1.23);
  wake();
 });
 function displayForm(next){
  if(mode===next)return;
  release();
  if(frameId)cancelAnimationFrame(frameId);
  frameId=0;mode=next;previous=0;
  turnX=turnY=yaw=pitch=pullX=pullY=velX=velY=impact=spanSpeed=0;
  widthIndex=0;span=1;
  for(const button of modes)button.setAttribute('aria-pressed',String(button.dataset.view===next));
  const disc=next==='vinyl';
  surface.hidden=disc;wax.hidden=!disc;
  if(disc){
   delete art.dataset.form;
   vinyl(performance.now(),true);
  }else{
   art.dataset.form=next;
   surface.title=hints[next];
   surface.setAttribute('aria-label',hints[next]);
   loadLevels();
   draw(performance.now(),true);wake();
  }
  const visible=disc?wax:surface;
  if(!reducedMotion.matches&&visible.animate)visible.animate(
   [{opacity:.3,transform:'scale(.94)'},{opacity:1,transform:'scale(1)'}],
   {duration:255,easing:'cubic-bezier(.2,.7,.27,1)'});
 }
 for(const [i,button] of modes.entries()){
  button.onclick=()=>displayForm(button.dataset.view);
  button.onkeydown=e=>{
   if(e.key!=='ArrowLeft'&&e.key!=='ArrowRight')return;
   e.preventDefault();
   const target=modes[(i+(e.key==='ArrowRight'?1:-1)+modes.length)%modes.length];
   target.focus({preventScroll:true});target.click();
  };
 }
 group.hidden=false;
 window.addEventListener('pd:theme',()=>draw(performance.now(),true));
 window.addEventListener('blur',release);
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden){release();cancelAnimationFrame(frameId);frameId=0}
  else{previous=0;wake()}
 });
 for(const event of ['playing','pause','waiting','ended','seeked'])audio.addEventListener(event,()=>wake());
 reducedMotion.addEventListener?.('change',()=>wake());
})();
