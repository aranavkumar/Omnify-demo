// Perspective camera and procedurally generated lattice structures. The terrain
// and network are illustrative. No operational coordinates or feeds are used.
export function mountGrid({explore,icon}){
  const scene=document.querySelector('.scene');
  const ground=document.querySelector('#landscape'),energy=document.querySelector('#energy');
  const g=ground.getContext('2d'),fx=energy.getContext('2d');
  const motion=document.querySelector('#motion');
  let W,H,cx,cy,unit,dpr,angle=0,pitch=.295,zoom=1,small,frame=0,clock=0,last=0;
  let paused=matchMedia('(prefers-reduced-motion: reduce)').matches,paths=[],nodes=[],drag;
  const {cos,sin,PI}=Math,turn=PI*2;
  function project(x,y,z){
    const u=x*cos(angle)-z*sin(angle),v=x*sin(angle)+z*cos(angle),h=y-3.15;
    const depth=15+v*cos(pitch)-h*sin(pitch);
    if(depth<2)return null;
    const k=15*unit/depth;
    return [cx+u*k,cy-(h*cos(pitch)+v*sin(pitch))*k,k];
  }
  function stroke(points,color,width=1,ctx=g){
    ctx.beginPath();
    let on=false;
    for(const p of points){
      if(!p){on=false;continue}
      if(on)ctx.lineTo(p[0],p[1]);else ctx.moveTo(p[0],p[1]);
      on=true;
    }
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  }
  function glow(ctx,x,y,r,rgb,power=1){
    if(x<-r||x>W+r||y<-r||y>H+r||r<=0)return;
    const fill=ctx.createRadialGradient(x,y,0,x,y,r);
    for(const [t,a] of [[0,1],[.1,.6],[.38,.17],[1,0]])fill.addColorStop(t,'rgba('+rgb+','+a*power+')');
    ctx.fillStyle=fill;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  function light(ctx,p,r,color,power=1){
    if(!p)return;
    glow(ctx,p[0],p[1],r*9,color,.54*power);
    glow(ctx,p[0],p[1],r*3,color,.95*power);
    ctx.fillStyle='rgba(232,255,255,'+power+')';
    ctx.beginPath();ctx.arc(p[0],p[1],r,0,turn);ctx.fill();
  }
  function terrain(x,z){
    return .17*sin(.7*x+.24*z)+.12*cos(z*.79)+.06*sin(1.6*x-.25*z)+
      Math.max(0,Math.min(1,(z-6)/15))*(1.3+1.3*sin(x*.42+z*.13)+.7*cos(.24*x-z*.6)+.38*sin(x*1.4+z*.8));
  }
  function ring(x,z,r,color,w){
    const h=terrain(x,z)+.02;
    stroke(Array.from({length:81},(_,i)=>project(x+cos(i*PI/40)*r,h,z+sin(i*PI/40)*r)),color,w);
  }
  function landscape(random){
    g.clearRect(0,0,W,H);
    const sky=g.createRadialGradient(cx,cy-H*.02,0,cx,cy,H*.72);
    sky.addColorStop(0,'#105375');sky.addColorStop(.4,'#062f50');sky.addColorStop(.78,'#04182f');sky.addColorStop(1,'#031020');
    g.fillStyle=sky;g.fillRect(0,0,W,H);
    glow(g,cx+unit*1.1,cy+unit,unit*6,'0,151,214',.33);
    for(let i=0;i<700;i++){
      const x=random()*W,y=random()*H*.59;
      const r=random()**5;
      g.fillStyle='rgba(158,224,255,'+(.08+.6*r)+')';g.fillRect(x,y,.4+r,.4+r);
      if(r>.92)glow(g,x,y,6,'63,203,255',.43);
    }
    // Sample the mesh in camera space so it extends to the horizon at any yaw.
    const point=(u,v)=>{
      const x=u*cos(angle)+v*sin(angle),z=v*cos(angle)-u*sin(angle);
      return project(x,terrain(x,z),z);
    };
    let prev;
    for(let j=186;j>=-51;j--){
      const v=j*.215,phase=1-Math.max(0,v/44);
      const row=[];
      const d=j>50?2:1;
      for(let i=-145;i<=145;i+=d){
        const p=point(i*.22+v*.36,v);row.push(p);
        if(!p||p[0]<0||p[0]>W||p[1]>H)continue;
        if(prev?.length===1+290/d){
          const q=prev[row.length-1];
          if(q&&i%3===0)stroke([p,q],'rgba(30,160,235,'+(.08+.17*phase)+')',.58);
        }
        const a=(.15+random()**2*.75)*(.5+.5*phase),size=.45+phase*.68;
        g.fillStyle='rgba(65,202,255,'+a+')';g.fillRect(p[0],p[1],size,size);
      }
      stroke(row,'rgba(35,171,244,'+((j%4===0?.33:.14)*(.45+.55*phase))+')',j%4===0?.85:.5);
      prev=row;
    }
    for(let i=0;i<4300;i++){
      const z=random()*29-7,x=(random()-.5)*42;
      const p=project(x,terrain(x,z)+.05,z);if(!p)continue;
      const intensity=random();
      if(i%38===0)light(g,p,.42+random()*.64,'26,184,255',.85);
      else{g.fillStyle='rgba(66,184,255,'+intensity*.62+')';g.fillRect(p[0],p[1],1.1,1.1)}
    }
    // Feeder paths on the terrain.
    for(let i=0;i<15;i++){
      const start=random()*32-16;
      const line=[];
      for(let j=0;j<=115;j++){
        const z=24-j*.29,x=start+z*(i%2?.64:-.48)+.8*sin(j*.12+i);
        const p=project(x,terrain(x,z)+.07,z);
        line.push(p);
        if(j%23===0&&p)light(g,p,1.1,'21,194,255',.76);
      }
      stroke(line,'#0d8ffd22',3);stroke(line,'#2db8ff88',.72);
    }
  }
  // Each pylon has four tapered legs, X-braced faces, crossarms, insulators
  // and a pair of peaks. Conductors join matching suspension points.
  function tower(x,z,scale,rotation,main){
    const y=terrain(x,z);
    const map=(u,h,v=0)=>[x+scale*(u*cos(rotation)+v*sin(rotation)),y+scale*h,z+scale*(v*cos(rotation)-u*sin(rotation))];
    const P=(...a)=>project(...map(...a));
    const attachments=[];
    for(const s of [-1,1]){
      attachments.push(map(.63*s,6.86));
      for(const [h,b] of [[5.82,1.24],[4.69,1.55],[3.57,1.3]])attachments.push(map(b*s,h-.35));
    }
    function draw(){
      const foot=P(0,0);if(!foot||foot[0]<-W*.4||foot[0]>W*1.4)return;
      const a=Math.max(.18,Math.min(1,foot[2]*scale/unit));
      const thickness=Math.min(2.3,Math.max(.46,a*unit/59));
      const beam=(p,q,w=1,k=1)=>stroke([p,q],'rgba('+(k===1?'122,217,255':k===2?'194,252,255':'48,143,210')+','+(k===0?.59:.93)*a+')',thickness*w);
      const bands=[[0,.92],[.5,.77],[1.27,.565],[2.07,.395],[2.82,.255],[3.56,.218],[4.12,.216],[4.69,.207],[5.26,.197],[5.82,.18],[6.14,.145]];
      for(const [r,c] of [[1.45,.82],[1.63,.34],[1.94,.21]])ring(x,z,r*scale,'rgba(74,236,255,'+a*c+')',1.4);
      glow(g,foot[0],foot[1],foot[2]*scale*1.48,'0,186,255',.42*a);
      if(main)nodes.push(foot);
      for(let i=0;i<bands.length-1;i++){
        const [h,b]=bands[i],[H,B]=bands[i+1];
        for(const s of [-1,1])for(const f of [-1,1]){
          const l=P(s*b,h,f*b*.68),u=P(s*B,H,f*B*.68),lit=f<0?1:0;
          beam(l,u,1.5,lit);beam(l,P(-s*B,H,f*B*.68),.62,lit);
          beam(l,P(s*B,H,-f*B*.68),.63,s>0?0:1);
          if(s===1)beam(l,P(-b,h,f*b*.68),.85,lit);
          if(f===1)beam(l,P(s*b,h,-b*.68),.85,0);
          if(i===0)light(g,l,1.18*thickness,'78,238,255',a);
        }
      }
      for(const s of [-1,1]){
        for(const f of [-1,1]){
          const tip=P(.63*s,6.86);
          beam(P(.14*s,6.12,f*.1),tip,1.25,1);
          beam(P(.16*s,5.84,f*.1),P(.66*s,6.24,f*.08),1,0);
          beam(P(.66*s,6.24,f*.08),tip,1,2);
          beam(P(.14*s,6.12,f*.1),P(.66*s,6.24,f*.08),.95,1);
          beam(P(.18*s,5.8,f*.1),P(.18*-s,5.8,f*.1),1,2);
          for(const [h,b] of [[5.82,1.24],[4.69,1.55],[3.57,1.3]]){
            const outer=P(s*b,h,f*.07),inner=P(0,h,f*.16);
            beam(inner,outer,1.3,2);beam(P(.18*s,h+.37,f*.15),outer,1,1);
            beam(P(.21*s,h-.32,f*.14),P(.72*b*s,h,f*.1),.87,1);
            for(let j=1;j<6;j++){
              const t=j/6,l=P(t*b*s,h,f*.12),u=P((t+.12)*b*s,h+.34*(1-t),f*.12);
              beam(l,u,.67,1);beam(u,P((t+.17)*b*s,h,f*.12),.53,0);
            }
            if(f===1)continue;
            beam(P(b*s,h),P(b*s,h-.35),1,2);
            for(let j=0;j<6;j++)beam(P(b*s-.047,h-.052*j),P(b*s+.047,h-.052*j),1.15,2);
          }
        }
      }
      attachments.forEach((p,i)=>light(g,project(...p),(i%4?1.85:1.4)*thickness,i%4?'73,251,255':'255,169,66',a));
    }
    return {draw,attachments,depth:x*sin(angle)+z*cos(angle)};
  }
  function connect(A,B,sag,opacity,random){
    A.attachments.forEach((a,k)=>{
      const b=B.attachments[k],line=[];
      for(let i=0;i<=80;i++){
        const t=i/80;
        line.push(project(a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])-4*sag*t*(1-t),a[2]+t*(b[2]-a[2])));
      }
      const hot=k===2||k===6;
      const rgb=hot?'255,183,79':k%4?'54,230,255':'71,157,246';
      stroke(line,'rgba('+rgb+','+.055*opacity+')',hot?10:6);
      stroke(line,'rgba('+rgb+','+.22*opacity+')',hot?3.7:2.3);
      stroke(line,'rgba('+rgb+','+.94*opacity+')',hot?1.45:.92);
      if(k%4!==0)paths.push({line,rgb,offset:random(),speed:.08+random()*.15,opacity});
    });
  }
  function rebuild(){
    paths=[];nodes=[];
    let seed=7243;
    const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    const compact=small&&!explore;
    cx=W*(explore?.50:compact?.55:.737);
    cy=H*(explore?.545:compact?.60:.552);
    unit=Math.min(H*(compact?.09:.094),W*(small?.123:.068))*zoom;
    g.lineCap='round';g.lineJoin='round';
    landscape(random);
    const series=[
      [tower(-17,32,.66,-.37),tower(-11,20,.78,-.37),tower(-5.6,9,.85,-.44),tower(0,0,1,-.43,true),tower(8,-6,1,-.48)],
      [tower(17,34,.76,.32),tower(10,20,.84,.32),tower(5.1,8,.79,.28),tower(11,1,.83,.34)]
    ];
    for(const [j,line] of series.entries()){
      for(let i=0;i<line.length-1;i++)connect(line[i],line[i+1],i===3?1.1:.85,j?.53:i===0?.46:1,random);
    }
    for(const t of series.flat().sort((a,b)=>b.depth-a.depth))t.draw();
    render();
  }
  function render(){
    fx.clearRect(0,0,W,H);
    fx.globalCompositeOperation='lighter';
    for(const {line,rgb,offset,speed,opacity} of paths){
      const t=(clock*speed+offset)%1;
      const n=Math.floor(t*80),p=line[n],q=line[n+1];
      if(!p||!q)continue;
      const point=[p[0]+(q[0]-p[0])*(t*80-n),p[1]+(q[1]-p[1])*(t*80-n)];
      stroke([...line.slice(Math.max(0,n-2),n+1),point],'rgba('+rgb+','+.65*opacity+')',1.6,fx);
      light(fx,point,1.9,rgb,opacity);
    }
    for(const p of nodes){
      const t=clock*.42%1;
      fx.beginPath();fx.ellipse(p[0],p[1],p[2]*(1.45+t),p[2]*(1.45+t)*.43,0,0,turn);
      fx.strokeStyle='rgba(61,243,227,'+(1-t)*.44+')';fx.stroke();
    }
    fx.globalCompositeOperation='source-over';
  }
  function loop(now){
    if(paused||document.hidden)return;
    if(now-last>=32){clock+=Math.min((now-last)/1000,.08);last=now;render()}
    frame=requestAnimationFrame(loop);
  }
  function animate(){
    cancelAnimationFrame(frame);
    motion.innerHTML=icon(paused?'play':'pause');
    motion.title=paused?'Play animation':'Pause animation';
    motion.setAttribute('aria-label',motion.title);
    if(!paused&&!document.hidden)frame=requestAnimationFrame(loop);
  }
  function resize(){
    W=scene.clientWidth;H=scene.clientHeight;if(!W||!H)return;
    dpr=Math.min(2,devicePixelRatio||1);small=innerWidth<=760;
    for(const c of [ground,energy]){
      c.width=Math.round(W*dpr);c.height=Math.round(H*dpr);
      c.getContext('2d').setTransform(dpr,0,0,dpr,0,0);
    }
    rebuild();
  }
  let update=0;
  function redraw(){if(!update)update=requestAnimationFrame(()=>{update=0;rebuild()})}
  const limit=(v,min,max)=>Math.max(min,Math.min(max,v));
  function control(cmd){
    if(cmd==='rotate-ccw'){angle=0;pitch=.295;zoom=1}
    if(cmd==='plus'||cmd==='minus')zoom=limit(zoom+(cmd==='plus'?.16:-.16),.58,1.65);
    redraw();
  }
  if(explore){
    document.querySelectorAll('[data-grid]').forEach(b=>b.onclick=()=>control(b.dataset.grid));
    energy.onpointerdown=e=>{drag=[e.clientX,e.clientY,angle,pitch];energy.setPointerCapture(e.pointerId)};
    energy.onpointermove=e=>{
      if(!drag)return;
      angle=drag[2]+(e.clientX-drag[0])*.006;
      pitch=limit(drag[3]+(e.clientY-drag[1])*.003,.12,.83);redraw();
    };
    energy.onlostpointercapture=()=>{drag=null};
    energy.onkeydown=e=>{
      if(e.key==='ArrowLeft'||e.key==='ArrowRight')angle+=e.key==='ArrowLeft'?-.13:.13;
      else if(e.key==='ArrowDown'||e.key==='ArrowUp')pitch=limit(pitch+(e.key==='ArrowUp'?.06:-.06),.12,.83);
      else if(['+','-','Home'].includes(e.key))control({'+':'plus','-':'minus',Home:'rotate-ccw'}[e.key]);
      else return;
      e.preventDefault();redraw();
    };
  }
  motion.onclick=()=>{paused=!paused;animate()};
  document.addEventListener('visibilitychange',animate);
  new ResizeObserver(resize).observe(scene);animate();
}
