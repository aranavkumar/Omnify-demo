export const fmt=v=>Number(v).toLocaleString('en-IN');
export const percent=(p,digits=1)=>(p*100).toFixed(digits)+'%';
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const short=t=>({'No Power Supply-Individual':'Individual power loss','No Power Supply-Area':'Area power loss',
  'Billing Matters':'Billing matters','Supply Issues':'Supply issues','Meter Management':'Meter management','Meter Reading':'Meter reading'}[t]??t);
export const date=(t,year=false)=>new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:year?'numeric':undefined,timeZone:'UTC'});
const keys=['total','pending','urgent','sla','draft','repeated','outage','overridden','late','unclear','hazard'];
export function summary(rows){
  const totals=Object.fromEntries(keys.map(k=>[k,0])),mix=new Map();
  for(const r of rows){
    for(const k of keys)totals[k]+=r[k];
    mix.set(r.kind,(mix.get(r.kind)||0)+r.total);
  }
  const a=Date.parse(rows[0]?.hour+'Z'),b=Date.parse(rows.at(-1)?.hour+'Z');
  return {rows,totals,mix:[...mix].sort((a,b)=>b[1]-a[1]),a,b};
}
function buckets(s,width,onlyLast=false){
  const step=width*3600000,end=Math.floor(s.b/step),start=onlyLast?end-23:Math.floor(s.a/step);
  const out=Array.from({length:end-start+1},(_,i)=>({at:(start+i)*step,...Object.fromEntries(keys.map(k=>[k,0]))}));
  for(const row of s.rows){
    const index=Math.floor(Date.parse(row.hour+'Z')/step)-start;
    if(out[index])for(const k of keys)out[index][k]+=row[k];
  }
  return out;
}
function line(points){
  let d='M'+points[0].join(' ');
  for(let i=1;i<points.length;i++){
    const [x,y]=points[i], [px,py]=points[i-1],delta=(x-px)*.42;
    d+=` C${px+delta} ${py} ${x-delta} ${y} ${x} ${y}`;
  }
  return d;
}
export function spark(s,k){
  if(!s.rows.length)return '';
  const series=buckets(s,Math.max(1,Math.ceil((s.b-s.a)/3600000/20))).map(b=>b[k]);
  if(series.length<2)return '';
  const max=Math.max(...series,1),p=line(series.map((v,i)=>[i/(series.length-1)*92,30-v/max*27]));
  return `<svg class="spark" viewBox="0 0 92 34" aria-hidden="true"><defs>
    <linearGradient id="${k}" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".23"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient>
    </defs><path d="${p} V34 H0Z" fill="url(#${k})"/><path d="${p}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;
}
export function volume(s,scale){
  if(!s.rows.length)return '<div class="empty">Activity will appear after the first registration.</div>';
  const width=scale==='day'?Math.max(24,24*Math.ceil((s.b-s.a)/86400000/60)):scale==='last'?1:Math.max(1,Math.ceil((s.b-s.a)/3600000/40));
  const set=buckets(s,width,scale==='last'),max=Math.max(...set.map(b=>b.total),1);
  const exp=10**Math.floor(Math.log10(max/4)),step=Math.max(1,Math.ceil(max/4/exp)*exp);
  const x=i=>set.length===1?50:i*100/(set.length-1);
  const labels=set.map((b,i)=>{
    if(i%Math.ceil(set.length/6)!==0)return '';
    const label=width<24&&(scale==='last'||s.b-s.a<86400000)?new Date(b.at).toISOString().slice(11,16):date(b.at);
    return `<span style="left:${x(i)}%">${label}</span>`;
  }).join('');
  const trace=(key,color)=>{
    const pts=set.map((b,i)=>[x(i)*6,180-b[key]*180/(step*4)]),d=line(pts);
    return `${key==='total'?`<path d="${d} V180 H0Z" fill="url(#volume)"/>`:''}
      <path d="${d}" fill="none" stroke="${color}" stroke-width="2.6" vector-effect="non-scaling-stroke" stroke-linecap="round"/>
      ${pts.length<=15?pts.map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="3.6" stroke="white" stroke-width="1.8" fill="${color}"/>`).join(''):''}`;
  };
  return `<div class="plot">
    ${[0,1,2,3,4].map(v=>`<div class="gridline" style="bottom:${v*25}%"><span>${fmt(step*v)}</span></div>`).join('')}
    <svg viewBox="0 0 600 180" preserveAspectRatio="none" aria-label="Complaint volume over time">
    <defs><linearGradient id="volume" x2="0" y2="1"><stop stop-color="#3669f5" stop-opacity=".24"/><stop offset="1" stop-color="#3669f5" stop-opacity=".015"/></linearGradient></defs>
    ${trace('total','#3567ee')}${trace('urgent','#f16a55')}</svg>
    <div class="xlabels">${labels}</div>
    ${set.map((b,i)=>{
      const end=new Date(b.at+width*3600000-1);
      const title=date(b.at)+(width<24?' · '+new Date(b.at).toISOString().slice(11,16)+'–'+end.toISOString().slice(11,16)+' IST':width>24?' – '+date(end):'');
      return `<button class="point" aria-label="${title}, ${b.total} received, ${b.urgent} urgent pending" style="left:${x(i)}%;width:${100/Math.max(1,set.length-1)}%">
        <span class="hint ${x(i)>55?'flip':''}">${title}<b>${fmt(b.total)} received</b>${fmt(b.urgent)} urgent pending</span></button>`;
    }).join('')}</div>`;
}
const palette=['#3868ee','#18b39e','#f5aa42','#8d78e6','#92a7c4'];
export function donut(s){
  if(!s.mix.length)return '<div class="empty">No classifications yet</div>';
  const parts=s.mix.slice(0,4);
  if(s.mix.length>4)parts.push(['Other',s.mix.slice(4).reduce((t,r)=>t+r[1],0)]);
  let offset=0;
  const arcs=parts.map(([,n],i)=>{
    const size=n/s.totals.total*100,start=offset;offset+=size;
    return `<circle cx="60" cy="60" r="49" pathLength="100" fill="none" stroke="${palette[i]}" stroke-width="17"
      stroke-dasharray="${Math.max(.08,size-(parts.length>1 ? Math.min(.62,size*.26) : 0))} 100" stroke-dashoffset="-${start}" transform="rotate(-90 60 60)"/>`;
  }).join('');
  return `<div class="mix"><div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true">${arcs}</svg>
    <div><strong>${fmt(s.totals.total)}</strong><span>Complaints</span></div></div>
    <div class="legend">${parts.map(([k,n],i)=>`<div title="${esc(k)} · ${fmt(n)}"><i style="background:${palette[i]}"></i><span>${esc(short(k))}</span><b>${percent(n/s.totals.total)}</b></div>`).join('')}</div></div>`;
}
