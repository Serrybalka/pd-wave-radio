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
 const equalizing=()=>mode==='cube'&&forms[formIndex]==='equalizer';
 function describe(){
  const hint=mode==='cube'
   ? labels[formIndex]+'. Нажмите для перехода к форме «'+labels[(formIndex+1)%forms.length]+'». Потяните, чтобы повернуть.'
   : 'Морф. Нажмите для волны или потяните за сетку';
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
 let impact=0,clickX=0,clickY=0;
 let levels=null,requested=false,envelope=null,source=null,beat=0;
 let bass=0,mid=0,treble=0,renderCube=null;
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
  if(reduced){pullX=dragX;pullY=dragY;impact=0;return}
  const steps=Math.ceil(dt*120)||1,h=dt/steps;
  for(let n=0;n<steps;n++){
   const k=grab?780:195,d=grab?42:16;
   velX+=h*(k*(dragX-pullX)-d*velX);velY+=h*(k*(dragY-pullY)-d*velY);
   pullX+=h*velX;pullY+=h*velY;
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
 function pulse(x,y){
  if(mode==='cube'){
   formIndex=(formIndex+1)%forms.length;
   remember(formKey,forms[formIndex]);
   describe();
   renderCube.cycle();
  }else{
   clickX=x;clickY=y;impact=1;
   if(reducedMotion.matches)turnX+=.38;
  }
  wake(1650);
 }
 surface.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||grab)return;
  e.preventDefault();
  const [x,y]=position(e);
  const threshold=mode==='cube'?(e.pointerType==='touch'?8:5)*size/Math.min(surface.clientWidth,surface.clientHeight):11;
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
  const amount=mode==='morph'?.0012:.0056;
  turnX=grab.a+clamp(dx,-1280,1280)*amount;
  turnY=clamp(grab.b+(mode==='cube'?dy:-dy)*amount,-1.23,1.23);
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
 function displayForm(next,animate=true){
  if(mode===next)return;
  release();
  if(frameId)cancelAnimationFrame(frameId);
  frameId=0;mode=next;previous=0;
  turnX=turnY=yaw=pitch=pullX=pullY=velX=velY=impact=0;
  renderCube?.reset();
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
