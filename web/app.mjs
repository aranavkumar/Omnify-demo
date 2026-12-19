import {workPage,caseWork,officerNav,officerGuide,workflowView,firstFilter} from './desk.mjs';
import {roleName,roles,areaName,menuFor,isReport,executive,desks} from './roles.mjs';
const slot=sessionStorage.getItem('gs-slot')||'';
let ranking="",deskData,workQuery={},revision,watching=false;
import {fmt,esc as e,short,percent as pct,date,summary,spark,volume,donut} from './charts.mjs';
// ICONS: layout-dashboard inbox siren network timer chart-no-axes-combined circle-help log-out plus search panel-left refresh-cw chevron-right chevron-left chevron-down arrow-right x list-checks file-text triangle-alert clock-3 files layers route check check-check activity shield-check user-round circle-alert calendar-days bolt zap filter pencil clipboard-check radar circle-check monitor-dot map-pin badge-check eye arrow-left menu
const $=s=>document.querySelector(s), app=$('#app'),panel=$('#panel');
const ic=(name,size=18)=>`<svg class="icon" width="${size}" height="${size}" aria-hidden="true"><use href="/icons.svg#${name}"/></svg>`;
const action=(act,label,cls='btn',icon='',attr='')=>`<button type="button" class="${cls}" data-act="${act}" ${attr}>${icon?ic(icon):''}${label}</button>`;
const opt=(arr,val,empty='')=>(empty?`<option value="">${e(empty)}</option>`:'')+arr.map(item=>{
  const [v,l]=Array.isArray(item)?item:[item,item];return `<option value="${e(v)}" ${v===val?'selected':''}>${e(l)}</option>`;
}).join('');
const box=(txt,cls='')=>`<span class="pill ${cls}">${e(txt)}</span>`;
const empty=(msg='No matching complaints')=>`<div class="empty">${ic('inbox',28)}${e(msg)}</div>`;
const logo=`<div class="logo"><img src="/mark.svg" width="34" height="34" alt="">Omni<span>fy</span></div>`;
const stamp=x=>date(x.complaint_date+'T00:00:00Z')+' · '+x.complaint_time.slice(0,5);
const local=s=>new Date(s).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const number=v=>Number(v).toFixed(1);
const words=s=>String(s||'').toLowerCase().replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const nav=[['overview','Overview','layout-dashboard'],['queue','Review queue','inbox'],['emergency','Emergencies','siren'],['signals','Outage signals','network'],['sla','SLA monitor','timer'],['analytics','Model performance','chart-no-axes-combined']];
const desc={queue:'Review recommendations and record an officer decision.',emergency:'Explicit hazards appear first, followed by model alerts. Follow your emergency procedure.',
  signals:'Investigate nearby reports and possible repeats. Each ticket stays separate.',
  sla:'All response times are illustrative demo settings.',
  analytics:'Synthetic examples only · These scores do not measure utility performance.'};
let user,cat,stats,report,view='overview',term='',status='pending',signal='all',kind='',scale='auto',tab='clusters',queueData,detail,trail=[],generation=0,modalId=0,toastTimer,preview=null;
let cursors=[null];
const can=key=>user?.permissions.includes(key);
async function api(path,body,method=body?'POST':'GET',extra={}){
  const res=await fetch('/api/v1/'+path,{method,headers:{'X-Omnify':'console','X-GS-Tab':slot,...(body?{'Content-Type':'application/json'}:{}),...extra},body:body?JSON.stringify(body):undefined});
  const data=await res.json();
  if(!res.ok){
    if(res.status===401&&user){user=null;panel.close();await start()}
    throw Object.assign(Error(data.error||'Request failed'),{status:res.status});
  }
  return path==='complaints'&&method==='POST'?{body:data,status:res.status}:data;
}
function notice(message){
  const el=$('#toast');el.textContent=message;el.hidden=false;clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>el.hidden=true,4200);
}
function failure(err){
  const target=panel.open?$('#modal-error'):$('#error');
  if(!target)return notice(err.message);
  target.textContent=err.message;target.hidden=false;target.scrollIntoView({block:'nearest'});
}
async function checkUpdates(){
  if(!user||watching||document.hidden)return;
  watching=true;
  try{
    const current=await api('changes');
    if(current.revision!==revision){
      const open=$('[data-case]')?.dataset.case;
      if(open){
        const latest=await api('complaints/'+open).catch(err=>{if(err.status!==404)throw err;return null});
        if(open===$('[data-case]')?.dataset.case){
          if(!latest){panel.close();notice('Case transferred to another desk.')}
          else if(latest.revision!==detail.revision){
            if($('#movement select')?.value||$('#movement textarea')?.value||$('#review textarea')?.value||$('#timer-label input')?.value)$('#case-change').hidden=false;
            else await openCase(open,false);
          }
        }
      }
      cat=await api('catalog');
      await refresh();
      revision=current.revision;
    }
    if($('#sync')){$('#sync').classList.remove('offline');$('#sync').textContent='Shared workspace · Auto-refresh on'}
  }catch(err){
    if($('#sync')){$('#sync').classList.add('offline');$('#sync').textContent='Updates paused · Reconnecting'}
  }finally{watching=false}
}
async function start(){
  const info=await api('session');
  if(!info.id){location.replace('/login');return}
  user=info;cat=await api('catalog');report=null;
  view=can('read')?'overview':'intake';term='';status='pending';signal='all';kind='';tab='clusters';cursors=[null];
  const role=info.territory?roleName(info.role):words(info.role);
  if(can('work')){
    view='desk'; revision=(await api('changes')).revision;
    setInterval(checkUpdates,3000);
    window.addEventListener('focus',checkUpdates);
    document.addEventListener('visibilitychange',checkUpdates);
  }
  app.innerHTML=`<button class="veil" data-act="menu" aria-label="Close navigation"></button>
  <aside>${logo}<nav>
  ${can('work')?officerNav(user.role,action):can('read')?nav.map(([id,label,icon],i)=>`${i===0?'<small>Workspace</small>':i===2?'<small>Monitoring</small>':i===5?'<small>Intelligence</small>':''}
    ${action('nav:'+id,`${label}<span id="count-${id}"></span>`,'nav',icon)}`).join(''):action('new','New complaint','nav','plus')}
  </nav>
  <div class="side-end"><div class="system"><i></i>Model <span>${e(cat.engine)}</span></div>
  ${can('work')?`<a class="nav" href="/login" target="_blank" rel="noopener">${ic('user-round')}Open another role ↗</a>`:''}
  ${action('help','Officer guide','nav','circle-help')}
  <div class="profile"><span class="avatar">${e(role.split(' ').map(w=>w[0]).join('').slice(0,2))}</span>
  <div><b title="${e(role)}">${e(role)}</b><span>${e(info.id)}</span></div>${action('logout','','ghost','log-out','aria-label="Sign out" title="Sign out"')}</div></div></aside>
  <main class="workspace">
  <header>${action('menu','','ghost mobile','menu','aria-label="Menu"')}
   ${executive(user.role)?`<div class="report-scope">${ic('layers',17)}${e(role)} <span> / ${e(areaName(user.territory))}</span></div>`:can('read')?`<form id="find">${ic('search',19)}<input type="search" name="q" placeholder="Search ID, section or complaint type" autocomplete="off" aria-label="Search complaints"><kbd>${/Mac/.test(navigator.platform)?'Cmd':'Ctrl'} K</kbd></form>`:'<b>Intake desk</b>'}
   <div class="head-right">${info.mode==='replay'?box('Synthetic demo','replay'):box('Local workspace','good')}
   ${action('refresh','','ghost','refresh-cw','title="Refresh data" aria-label="Refresh data"')}
   ${can('submit')?action('new','New complaint','btn primary','plus'):''}</div>
  </header>
  ${info.mode==='replay'?`<div class="mobile-note">Synthetic demo · Temporary workspace</div>`:''}
  <div id="error" role="alert" hidden></div><div id="page"  aria-live="polite"></div></main>`;
  await refresh();
}
function navigate(next,filter='all',query='',state='pending'){
  if(panel.open)panel.close();
  app.classList.remove('expanded');
  if(can('work')&&!menuFor(user.role).some(([id])=>id===next))return;
  workQuery={};ranking='';window.scrollTo(0,0);view=next;status=state;term=query;signal=filter;kind='';tab='clusters';cursors=[null];
  if($('#find input'))$('#find input').value=query;
  if(next==='sla'&&filter==='all')signal='sla';
  if(next==='emergency'&&filter==='all')signal='urgent';
  return refresh();
}
function heading(title,sub,content=''){
  return `<div class="heading"><div><h1>${e(title)}</h1><p>${e(sub)}</p></div>${content}</div>`;
}
const priority=d=>d.explicit_emergency?box('Reported hazard','red'):d.action==='URGENT_HUMAN_REVIEW'?box('Urgent','red'):d.automation?.routing_draft?box('Draft ready','good'):box('Standard','neutral');
const slaTag=d=>box(words(d.sla?.status||'Unknown'),d.sla?.status==='LIKELY_LATE'?'red':d.sla?.status==='WATCH'?'amber':'neutral');
function table(items,compact=false){
  if(!items.length)return empty(compact?'No complaints awaiting review':'No complaints match this view');
  return `<div class="scroll"><table class="tickets"><thead><tr><th>Complaint ID</th><th>Complaint type</th><th>Section</th><th>${view==='sla'?'Estimated deadline':'Registered · IST'}</th><th>${view==='sla'?'SLA status':'Priority'}</th><th>${compact?'Source':'Review'}</th><th></th></tr></thead><tbody>
    ${items.map(({id,payload:x,decision:d,feedback:f})=>`<tr data-open="${e(id)}">
    <td><button class="id" data-act="case:${e(id)}">${e(id)}</button></td>
    <td><b title="${e(d.suggested_type)}">${e(short(d.suggested_type))}</b>${!compact&&d.suggested_subtype&&d.suggested_subtype!==d.suggested_type?`<small>${e(d.suggested_subtype)}</small>`:''}</td>
    <td>${e(x.section_name)}</td><td>${view==='sla'?(d.sla?.due_at?local(d.sla.due_at):'Unconfirmed'):stamp(x)}</td>
    <td>${view==='sla'?slaTag(d):priority(d)}</td><td>${compact?e(x.source):f?box(words(f.action==='accept'?'Accepted':'Overridden'),'good'):box('Pending','neutral')}</td><td>${ic('chevron-right',16)}</td></tr>`).join('')}
  </tbody></table></div>`;
}
const statTiles=[['total','Total complaints','files','blue','queue'],['urgent','Urgent reviews','siren','red','emergency'],['sla','SLA at risk','timer','amber','sla'],['draft','Route drafts','route','green','drafts']];
function dashboard(items){
  const t=stats.totals;
  const range=t.total?(date(stats.a,true)===date(stats.b,true)?date(stats.a,true):date(stats.a,true)+' – '+date(stats.b,true))+' · IST':'No complaints registered';
  return heading('Operations overview',user.territory?roleName(user.role)+' · '+areaName(user.territory):'Complaint activity across all sections',
    `<div class="range">${ic('calendar-days',16)}${range}</div>`)+
  `<div class="tiles">${statTiles.map(([k,label,icon,color,link])=>`<button data-act="metric:${link}" class="card tile ${color}">
    <span class="tile-title"><span>${ic(icon,18)}</span>${label}</span>
    <span class="tile-value"><strong>${fmt(t[k])}</strong>${spark(stats,k)}</span>
    <small>${k==='total'?fmt(t.pending)+' pending review':k==='urgent'?'Awaiting officer review':k==='sla'?fmt(t.pending-t.unclear)+' assessed':'Ready for approval'}</small></button>`).join('')}</div>
  <div class="charts"><section class="card chart"><div class="card-head"><h2>Complaint volume</h2>
    <select id="period" aria-label="Chart period">${opt([['auto','All data'],['day','By day'],['last','Latest 24h']],scale)}</select></div>
    <div class="key"><i></i>Received<i></i>Urgent pending</div><div id="graph">${volume(stats,scale)}</div></section>
  <section class="card chart"><div class="card-head"><h2>Complaint mix</h2><small>By type</small></div>${donut(stats)}</section></div>
  <section class="card list"><div class="card-head"><h2>Priority queue</h2>${action('nav:queue','View queue '+ic('arrow-right',16),'link')}</div>${table(items,true)}</section>`;
}
function filters(){
  const signals=view==='emergency'?[['urgent','All alerts'],['explicit','Reported hazards']]:
   view==='sla'?[['sla','All at risk'],['late','Likely late'],['watch','Watch'],['needs_rule','No deadline']]:
   [['all','All signals'],['urgent','Urgent'],['draft','Route drafts'],['outage','Outage signals'],['repeat','Possible repeats'],['sla','SLA at risk']];
  return `<div class="filters"><div class="tabs">${['pending','reviewed','all'].map(v=>action('state:'+v,words(v),status===v?'selected':'')).join('')}</div>
    ${view==='signals'?'':`<select id="signal" aria-label="Filter by signal">${opt(signals,signal)}</select>
      <select id="kind" aria-label="Filter by type">${opt(cat.classes.map(t=>[t,short(t)]),kind,'All types')}</select>`}
    ${term?action('clear',e(term)+ic('x',14),'btn small'):''}</div>`;
}
function paging(){
  return `<footer>${queueData.items.length} on this page<div>${action('prev','','btn small','chevron-left','aria-label="Previous page" '+(cursors.length===1?'disabled':''))}Page ${cursors.length}${action('next','','btn small','chevron-right','aria-label="Next page" '+(!queueData.next?'disabled':''))}</div></footer>`;
}
function groupList(data){
  return data.items.length?`<div class="scroll"><table><thead><tr><th>Section</th><th>Division</th><th>Reports</th><th>First report · IST</th><th>Latest · IST</th><th></th></tr></thead><tbody>
    ${data.items.map(c=>`<tr><td><b>${e(c.section_name)}</b></td><td>${e(c.division_name)}</td><td>${fmt(c.reports)}</td><td>${local(c.first_at)}</td><td>${local(c.last_at)}</td>
      <td>${action('cluster:'+c.cluster_id,'Inspect '+ic('chevron-right',15),'link')}</td></tr>`).join('')}</tbody></table></div>`:empty('No possible outage clusters recorded');
}
function analytics(){
  const v=report.validation,p=v.priority,a=v.automation;
  return heading(can('work')?'Model validation':'Model performance',desc.analytics,box(fmt(v.rows)+' validation cases','blue'))+
  `<div class="tiles">${[['Type macro-F1',pct(v.type.macro_f1)],['Subtype macro-F1',pct(v.subtype.macro_f1)],['Office macro-F1',pct(v.office.macro_f1)],['Alert recall',pct(p.recall)]].map(([l,x])=>`<div class="card tile"><b>${l}</b><strong>${x}</strong></div>`).join('')}</div>
    <section class="card text"><h2>How to read these scores</h2>
    <p>The models learned from separate simulated examples. Only the 100 original fictional cases count here. Changes made during the demo do not affect these scores.</p>
    <p>Type accuracy ${pct(v.type.accuracy)} · Office accuracy ${pct(v.office.accuracy)} · Alert precision ${pct(p.precision)}</p></section>
    <section class="card list"><div class="card-head"><h2>Complaint classification</h2><small>${e(report.version)}</small></div>
    <div class="scroll"><table><thead><tr><th>Type</th><th>Cases</th><th>Precision</th><th>Recall</th><th>F1</th></tr></thead><tbody>
    ${v.type.perClass.map(c=>`<tr><td>${e(short(c.name))}</td><td>${fmt(c.support)}</td><td>${pct(c.precision)}</td><td>${pct(c.recall)}</td><td>${pct(c.f1)}</td></tr>`).join('')}</tbody></table></div></section>
    <div class="pair"><section class="card text"><h2>Routing drafts</h2><p>${fmt(v.actualDrafts)} drafts · ${a.n?pct(a.accuracy,2):'No qualifying cases'} joint accuracy · ${pct(a.coverage)} coverage</p><p>Correctness requires a match on type, subtype and office. Every draft requires officer review.</p></section>
    <section class="card text"><h2>Emergency & deadline checks</h2><p>${p.hits} of ${p.positives} emergencies flagged · ${fmt(p.false_alerts)} false alerts</p><p>Closure error averaged ${number(v.time.mae_hours)} hours. Time limits in this demo are illustrative.</p></section></div>`;
}
async function refresh(){
  const id=++generation;
  if(!user)return;
  $('#error').hidden=true;
  const page=$('#page');
  if(!page.childElementCount)page.innerHTML='<div class="empty">Loading workspace…</div>';
  const active=can('work')&&!menuFor(user.role).some(([key])=>key===view)?'desk':view;
  document.querySelectorAll('nav button').forEach(b=>{
    const selected=b.dataset.act==='nav:'+active;
    b.classList.toggle('active',selected);
    if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
  if(!can('read')){page.innerHTML=heading('Complaint intake','Record a complaint or preview a recommendation.')+action('new','New complaint','btn primary','plus');return}
  if(can('work')&&workflowView(view)){
    const role=user.role;
    const query=isReport(role,view)?{report:view}:{filter:firstFilter(role,view),...workQuery};
    const [data,series]=await Promise.all([api('work?'+new URLSearchParams(query)),
      view==='desk'&&executive(role)?api('overview'):null]);
    if(id!==generation||!user)return;
    if(workQuery.page&&data.matches<=workQuery.page*20){workQuery.page=0;return refresh()}
    deskData=data;
    if(series)stats=summary(series.series);
    page.innerHTML=workPage(user,cat,data,workQuery,ic,view,stats,scale,ranking);
    document.title=(menuFor(role).find(([key])=>key===view)?.[1]||roleName(role))+' · Omnify';
    for(const key of ['incoming','waiting','checking','verifyField','emergency']){
      const badge=$('#count-'+key),n=data.totals[key==='emergency'?'urgent':key];
      if(badge)badge.textContent=n?fmt(n):'';
    }
    return;
  }
  const params=new URLSearchParams({status: view==='overview'?'pending':status,signal: view==='overview'?'all':signal,limit:view==='overview'?'6':'25',q:term,type:kind});
  if(cursors.at(-1))params.set('after',cursors.at(-1));
  const groups=view==='signals'&&tab==='clusters';
  const [overview,data]=await Promise.all([api('overview'),view==='analytics'?api('model'):groups?api('clusters?limit=100'):api('complaints?'+params)]);
  if(id!==generation||!user)return;
  stats=summary(overview.series);
  if($('#count-emergency'))$('#count-emergency').textContent=stats.totals.urgent?fmt(stats.totals.urgent):'';
  const title=(can('work')?menuFor(user.role):nav).find(n=>n[0]===view)[1];
  document.title=title+' · Omnify';
  if(view==='overview'){page.innerHTML=dashboard(data.items);return}
  if(view==='analytics'){report=data;page.innerHTML=analytics();return}
  queueData=data;
  const tabs=view==='signals'?`<div class="tabs">${[['clusters','Clusters'],['outage','Triggers'],['repeat','Possible repeats']].map(([v,l])=>action('tab:'+v,l,tab===v?'selected':'')).join('')}</div>`:'';
  const t=stats.totals;
  const counters={
    queue:[[t.pending,'Pending'],[t.total-t.pending,'Reviewed'],[t.draft,'Drafts awaiting review'],[t.overridden,'Overrides']],
    emergency:[[t.urgent,'Pending alerts'],[t.hazard,'Reported hazards'],[t.urgent-t.hazard,'Model alerts']],
    sla:[[t.late,'Likely late'],[t.sla-t.late,'Watch'],[t.pending-t.unclear,'Assessed'],[t.unclear,'No deadline']],
    signals:[[t.outage,'Pending triggers'],[t.repeated,'Possible repeats pending']]
  }[view];
  const brief='<section class="brief card">'+counters.map(([n,label])=>'<span><b>'+fmt(n)+'</b>'+label+'</span>').join('')+'<small>Current scope · '+(view==='sla'?'pending':'unfiltered')+'</small></section>';
  page.innerHTML=heading(title,desc[view],tabs)+brief+`<section class="card list">${groups?`<div class="card-head"><h2>Recent candidate clusters</h2><small>Up to 100 groups</small></div>${groupList(data)}`:filters()+table(data.items)+paging()}</section>`;
}

function drawer(title,content,back=false){
  modalId++;
  panel.innerHTML=`<div class="drawer-head">${back?action('back','','ghost','arrow-left','aria-label="Previous case"'):''}<h2 id="panel-title">${e(title)}</h2>
    ${action('close','','ghost','x','aria-label="Close panel"')}</div><div id="modal-error" role="alert" hidden></div>
    <div class="drawer-body">${content}</div>`;
  if(!panel.open)panel.showModal();
  panel.scrollTop=0;
}
const pairs=rows=>`<dl>${rows.map(([a,b])=>`<div><dt>${e(a)}</dt><dd>${e(b??'Unavailable')}</dd></div>`).join('')}</dl>`;
const message=(txt,style='')=>`<div class="callout ${style}">${ic('circle-alert',17)}<span>${e(txt)}</span></div>`;
function explain(d){
  const s=d.sla;
  return `<div class="recommend"><div>${priority(d)}${d.automation?.routing_draft?'<small>Officer approval required</small>':''}</div>
    <h2>${e(short(d.suggested_type))}</h2><p>${e(d.suggested_subtype||'')} · ${e(d.suggested_office)}</p>
    <div class="mini"><div>Type probability<b>${pct(d.type_probability)}</b></div><div>Office probability<b>${pct(d.office_probability)}</b></div><div>Emergency risk<b>${pct(d.emergency_probability,2)}</b></div></div></div>
    ${d.action==='URGENT_HUMAN_REVIEW'?message(d.explanation.priority_reason+'. Follow the existing emergency procedure. Omnify cannot dispatch a team.','danger'):''}
    ${d.explanation.routing_disagreement?message('The office model and the usual route for this type disagree. Check the proposed office.','warn'):''}
    ${s?`<section class="block"><div class="spread"><h3>Closure & deadline</h3>${slaTag(d)}</div>
    ${pairs([['Median estimate',number(d.resolution_hours)+' h'],['90th percentile',number(d.resolution_p90_hours)+' h'],['Provisional deadline',s.due_at?local(s.due_at)+' IST':'Awaiting context'],['Rule',s.rule_id?words(s.rule_id)+' · '+s.period:'No confirmed rule']])}
    <small>Estimates refer to recorded closure. Confirm the cause and clock before applying a deadline.</small>
    ${s.scenarios?.length?`<details><summary>Possible rules</summary>${pairs(s.scenarios.map(v=>[words(v.rule_id),v.hours+' h · '+(v.median_exceeds_period?'median exceeds':'within median estimate')]))}</details>`:''}</section>`:''}
    <details><summary>Why this recommendation?</summary><p>${e(d.explanation.reason)}</p>
      ${pairs([['Most probable type',short(d.explanation.most_probable_type)],['Compared with',short(d.explanation.compared_with)],['Prior reports in 10 min',d.prior_section_complaints_10m],['Model',d.model_version]])}
      ${d.unseen_values?.length?message('Unseen fields: '+d.unseen_values.join(', '),'warn'):''}
      <p>Complaint type probabilities</p>
      ${Object.entries(d.probabilities).sort((a,b)=>b[1]-a[1]).map(([k,p])=>`<div class="bar"><span>${e(short(k))}</span><div><i style="width:${p*100}%"></i></div>${pct(p)}</div>`).join('')}
      ${d.automation?.blocks?.length?`<p>Draft withheld · ${e(d.automation.blocks.map(words).join(', '))}</p>`:''}
      <small>The three classifiers vote by probability. A separate model scores emergency risk.</small>
    </details>`;
}
function subOptions(type,selected){
  return opt(cat.subtypes.find(h=>h.parent===type)?.classes||[],selected,'Select subtype');
}
function reviewForm(item){
  const d=item.decision, f=item.feedback;
  if(f)return `<section class="block"><h3>Officer decision · ${e(words(f.action))}</h3>
    ${pairs([['Officer',f.officer],['Recorded',local(item.reviewed_at)+' IST'],['Type',f.type],['Subtype',f.subtype||(f.action==='accept'?d.suggested_subtype:null)],['Office',f.office],['Reason',f.reason]])}</section>`;
  if(item.stage==='closed')return message('This case is closed.');
  if(!can('review'))return message('Only authorised reviewers can change the model recommendation.');
  const forced=d.explicit_emergency&&d.suggested_type!=='Emergency',type=forced?'Emergency':d.suggested_type;
  const current=cat.version===item.model_version;
  return `<form id="review" class="block"><h3>Officer decision</h3>
    <div class="choices"><label><input type="radio" name="action" value="accept" ${forced?'disabled':'checked'}>Accept</label>
    <label><input type="radio" name="action" value="override" ${forced?'checked':''}>Override</label></div>
    ${forced?message('Correct the reported hazard to Emergency before saving.','danger'):''}
    <fieldset id="correction" ${forced?'':'disabled hidden'}>
    <label>Complaint type<select name="type" required>${opt(d.explicit_emergency?['Emergency']:cat.classes,type)}</select></label>
    ${current?`<label>Subtype<select name="subtype" required>${subOptions(type,d.suggested_subtype)}</select></label>`:''}
    <label>Resolving office<select required name="office">${opt(cat.offices,d.suggested_office)}</select></label></fieldset>
    <label>Review reason<textarea maxlength="1000" name="reason" required rows="3" placeholder="What did you verify or correct?"></textarea></label>
    ${d.explicit_emergency?'<label class="check"><input type="checkbox" required name="hazard_acknowledged">I acknowledge the emergency procedure.</label>':''}
    <button class="btn primary">${ic('check')}Save review</button><small>One review per complaint. Saving keeps the original prediction and does not dispatch or close a case.</small></form>`;
}
function linkList(label,arr){
  return arr.length?`<p>${e(label)}</p><div class="links">${arr.map(r=>action('case:'+r.id,e(r.id),'btn small')).join('')}</div>`:'';
}
async function openCase(id,push=true){
  if(push)trail.push(id);
  drawer('Complaint '+id,empty('Loading case…'),trail.length>1);
  const req=modalId;
  const compact=executive(user.role)||user.role==='line';
  const [r,related]=await Promise.all([api('complaints/'+id),compact?{possible_repeats:[],cluster_members:[]}:api('complaints/'+id+'/related')]);
  if(req!==modalId||!panel.open)return;
  detail=r;
  const x=r.payload;
  drawer('Complaint '+r.id,`<div class="spread sub"><span>${e(x.section_name)} · ${e(x.source)}</span>${compact?'':box(r.feedback?'Reviewed':'Pending',r.feedback?'good':'neutral')}</div>
   ${caseWork(r,user,cat,ic)}
   ${compact?'':explain(r.decision)}
   <details><summary>Intake details</summary>${pairs([['Registered',x.complaint_date+' · '+x.complaint_time+' IST'],['Circle',x.circle_name],['Division',x.division_name],['Subdivision',x.sub_division_name],['Section',x.section_name],['Segment',x.segment_rural_urban],['Tariff',x.category],['Submitted by',r.submitted_by]])}</details>
   ${related.possible_repeats.length||related.cluster_members.length?`<section class="block"><h3>Related reports</h3><small>Unconfirmed links. All case IDs remain separate.</small>
   ${linkList('Possible repeats',related.possible_repeats)}${linkList('Candidate outage',related.cluster_members)}</section>`:''}
   ${compact?'':reviewForm(r)}`,trail.length>1);
}
function rulesFor(segment){
  return opt(cat.rules.filter(r=>!r.segment||r.segment===segment).map(r=>[r.id,words(r.id)+' · '+r.period]),'','Assess from prediction');
}
function intake(){
  preview=null;trail=[];
  const now=new Date(Date.now()+19800000).toISOString();
  const areas=cat.paths.map((p,i)=>[String(i),p[3]+' · '+p[2]+' · '+p[1]]).sort((a,b)=>a[1].localeCompare(b[1]));
  drawer('New complaint',`<form id="intake">
    ${user.mode==='replay'?message('Use fictional information only. Restarting clears all changes.'):''}
    <label>Complaint ID<input name="complaint_id" readonly value="DEMO-${crypto.randomUUID().slice(0,8).toUpperCase()}" required maxlength="80" pattern="[a-zA-Z0-9_\\-]+"></label>
    <div class="double"><label>Registration date<input type="date" name="complaint_date" value="${now.slice(0,10)}" required></label>
    <label>Time · IST<input type="time" step="1" name="complaint_time" value="${now.slice(11,19)}" required></label></div>
    <label>Intake channel<select name="source" required>${opt(cat.sources,'','Select channel')}</select></label>
    <label>Service area<select name="path" required>${opt(areas,'','Select section and subdivision')}</select></label>
    <small id="area-note">The section determines the administrative path.</small>
    <div class="double"><label>Segment<select name="segment_rural_urban" required>${opt(['RURAL','URBAN'],'','Select segment')}</select></label>
    <label>Tariff category<select name="category" required>${opt(cat.tariffs,'','Select tariff')}</select></label></div>
    <label class="check hazard"><input type="checkbox" name="reported_emergency">Explicit hazard reported</label>
    <div id="hazard-note" hidden>${message('Use your existing emergency procedure immediately. The console only records and prioritises this report.','danger')}</div>
    <label>Known response rule (optional)<select name="sla_rule_id">${rulesFor('')}</select></label>
    <small id="rule-note"></small>
    <label id="anchor" hidden>Payment time · IST<input type="datetime-local" step="1" name="sla_anchor_ist" disabled></label>
    <div class="form-actions">${action('close','Cancel')}<button class="btn primary">Preview triage ${ic('arrow-right')}</button></div></form>`);
}
function intakeValues(form){
  const x=Object.fromEntries(new FormData(form));
  [x.circle_name,x.division_name,x.sub_division_name,x.section_name]=cat.paths[Number(x.path)];
  delete x.path;
  x.reported_emergency=!!x.reported_emergency;
  if(x.complaint_time.length===5)x.complaint_time+=':00';
  if(!x.sla_rule_id)delete x.sla_rule_id;
  if(!x.sla_anchor_ist)delete x.sla_anchor_ist;
  else if(x.sla_anchor_ist.length===16)x.sla_anchor_ist+=':00';
  return x;
}
function previewForm(form,d){
  form.hidden=true;
  $('#panel-title').textContent='Triage preview';
  form.insertAdjacentHTML('afterend',`<div id="prediction">${message('Preview only. Registration recalculates the result with the latest section history.')}
    ${pairs([['Complaint ID',preview.complaint_id],['Section',preview.section_name]])}${explain(d)}
    <div class="form-actions">${action('edit','Edit details','btn','pencil')}${action('register','Register complaint','btn primary','check')}</div></div>`);
  panel.scrollTop=0;
}
function guide(){
  if(can('work'))return drawer('Officer guide',officerGuide(user.role));
  drawer('Officer guide',`<section class="block"><h3>1. Register</h3><p>Use New complaint to record the original intake time in IST. Select a known rule only when its conditions have been confirmed. Previewing does not save a ticket.</p>
    <h3>2. Check the evidence</h3><p>Start with reported hazards. Review the proposed subtype, office and closure estimate. The emergency score is advisory. A route draft always needs approval.</p>
    <h3>3. Record your decision</h3><p>Accept or override with a reason. Each case has one review. All changes stay in the demo until restart.</p>
    <h3>4. Investigate links</h3><p>Reports from a section within ten minutes may be grouped. Similar reports within one minute can indicate a repeat. They do not identify a caller or establish an outage.</p>
    ${message('Simulation only. No DISCOM messages, dispatches or ticket closures are sent.')}
    <small>Omnify · officer console · model ${e(cat.version)} · ${e(user.id)}</small></section>`);
}

// A filtered list keeps its own posting, tab and pagination across live updates.
async function showList(filter,query={}){
  const role=user.role,tab=desks[role].tabs.find(([id])=>id===filter);
  if(executive(role)&&!tab)return;
  view=tab?tab[0]:desks[role].first?'desk':filter;
  workQuery={filter,...query};
  if($('#find input'))$('#find input').value=query.q||'';
  await refresh();
  $('#worklist')?.scrollIntoView({block:'start'});
}
async function perform(act,btn){
  const [task,val]=act.split(':');
  if(task==='reloadcase')return openCase(detail.id,false);
  if(task==='desk')return showList(val);
  if(task==='bucket')return showList(isReport(user.role,view)?'active':'all',{group:deskData.groups[Number(val)].bucket});
  if(task==='wpage'){
    workQuery.page=(workQuery.page||0)+(val==='next'?1:-1);
    await refresh();$('#worklist')?.scrollIntoView({block:'start'});return;
  }
  if(task==='retry')return location.reload();
  if(task==='menu')return app.classList.toggle('expanded');
  if(task==='close')return panel.close();
  if(task==='logout'){await api('session',null,'DELETE');sessionStorage.removeItem('gs-slot');user=null;stats=cat=detail=report=preview=queueData=null;app.replaceChildren();return location.replace('/')}
  if(task==='refresh'){await refresh();return notice('Workspace refreshed')}
  if(task==='nav')return navigate(val);
  if(task==='metric')return val==='drafts'?navigate('queue','draft'):val==='queue'?navigate('queue','all','','all'):navigate(val);
  if(task==='case'){
    if(!panel.open)trail=[];
    return openCase(val);
  }
  if(task==='cluster'){
    drawer('Candidate outage',empty('Loading reports…'));
    const id=modalId,r=await api('complaints?cluster='+val+'&limit=100');
    if(!panel.open||modalId!==id)return;
    trail=[];
    drawer('Candidate outage',message('Possible common outage. Check each report individually.')+
      (r.next?'<p>Showing the first 100 linked reports.</p>':'')+
      r.items.map(i=>action('case:'+i.id,`<b>${e(i.id)}</b> ${e(i.payload.section_name)} · ${stamp(i.payload)} ${ic('chevron-right',15)}`,'group-case')).join(''));
    return;
  }
  if(task==='back'){trail.pop();return openCase(trail.at(-1),false)}
  if(task==='help'){app.classList.remove('expanded');return guide()}
  if(task==='new'){app.classList.remove('expanded');return intake()}
  if(task==='clear'){$('#find input').value='';term=''}
  if(task==='state')status=val;
  if(task==='tab'){tab=val;signal=val==='clusters'?'all':val;status='pending'}
  if(task==='next')cursors.push(queueData.next);
  else if(task==='prev')cursors.pop();
  else cursors=[null];
  if(task==='edit'){
    $('#prediction').remove();$('#intake').hidden=false;$('#panel-title').textContent='New complaint';preview=null;
    $('#modal-error').hidden=true;return;
  }
  if(task==='register'){
    const id=modalId;
    const r=await api('complaints',preview);
    if(id!==modalId)return;
    panel.close();notice('Complaint '+r.body.id+(r.status===201?' registered':' already registered'));
    if(can('read')){cat=await api('catalog');await refresh();trail=[];return openCase(r.body.id)}
    return;
  }
  await refresh();window.scrollTo(0,0);
}
document.addEventListener('click',async ev=>{
  const btn=ev.target.closest('[data-act]'),row=ev.target.closest('[data-open]');
  const act=btn?.dataset.act??(row?'case:'+row.dataset.open:null);
  if(!act||btn?.disabled)return;
  ev.preventDefault();
  if(btn)btn.disabled=true;
  try{await perform(act,btn)}catch(err){failure(err)}finally{if(btn)btn.disabled=false}
});
document.addEventListener('change',ev=>{
  const el=ev.target,f=el.form;
  if(el.id==='posting'){
    el.disabled=true;
    api('posting',{area:Number(el.value)}).then(()=>location.reload()).catch(err=>{el.disabled=false;failure(err)});
    return;
  }
  if(el.id==='ranking'){
    ranking=el.value;
    $('#page').innerHTML=workPage(user,cat,deskData,workQuery,ic,view,stats,scale,ranking);
    $('#ranking').focus({preventScroll:true});return;
  }
  if(el.id==='work-filter'){
    const {q='',group=''}=workQuery;
    showList(el.value,{q,group}).catch(failure);return;
  }
  if(el.id==='work-group'){
    workQuery.group=el.value;workQuery.page=0;
    refresh().catch(failure);return;
  }
  if(f?.id==='movement'&&el.name==='action'){
    $('#timer-label').hidden=f.elements.due.disabled=el.value!=='deadline';
  }
  if(el.id==='period'){scale=el.value;$('#graph').innerHTML=volume(stats,scale)}
  if(['signal','kind'].includes(el.id)){
    if(el.id==='signal')signal=el.value;else kind=el.value;
    cursors=[null];refresh().catch(failure);
  }
  if(f?.id==='review'){
    if(el.name==='action')$('#correction').disabled=$('#correction').hidden=el.value!=='override';
    if(el.name==='type'&&f.elements.subtype)f.elements.subtype.innerHTML=subOptions(el.value,'');
  }
  if(f?.id!=='intake')return;
  if(el.name==='path'){
    $('#area-note').textContent=el.value?cat.paths[Number(el.value)].join(' / '):'Choose a fictional section.';
  }
  if(el.name==='reported_emergency')$('#hazard-note').hidden=!el.checked;
  if(el.name==='segment_rural_urban')f.elements.sla_rule_id.innerHTML=rulesFor(el.value);
  if(['segment_rural_urban','sla_rule_id'].includes(el.name)){
    const r=cat.rules.find(v=>v.id===f.elements.sla_rule_id.value);
    $('#rule-note').textContent=r?.description??'';
    $('#anchor').hidden=f.elements.sla_anchor_ist.disabled=r?.anchor!=='payment';
  }
});
document.addEventListener('submit',async ev=>{
  ev.preventDefault();const f=ev.target,b=ev.submitter;
  if(b)b.disabled=true;
  const id=modalId;
  if($('#modal-error'))$('#modal-error').hidden=true;
  try{
    if(f.id==='movement'){
      const item=detail.id,x=Object.fromEntries(new FormData(f));
      if(x.due)x.due+=':00+05:30';
      x.revision=detail.revision;
      const updated=await api('complaints/'+item+'/work',x);
      if(id!==modalId)return;
      panel.close();
      notice(item+' · Saved · '+(updated.supervisor?'Escalated to '+roleName(updated.supervisor):roleName(updated.owner)));
      workQuery.page=0;await refresh();
    }
    else if(f.id==='find'&&can('work')){
      await showList('all',{q:f.elements.q.value.trim()});
    }
    else if(f.id==='find')await navigate('queue','all',f.elements.q.value.trim(),'all');
    else if(f.id==='intake'){
      const payload=intakeValues(f);
      const {decision}=await api('decisions/evaluate',payload);
      if(id===modalId&&panel.open){preview=payload;previewForm(f,decision)}
    }else if(f.id==='review'){
      const x=Object.fromEntries(new FormData(f));
      for(const k of ['hazard_acknowledged'])if(k in x)x[k]=true;
      const item=detail.id;
      if(detail.revision!=null)x.revision=detail.revision;
      await api('complaints/'+item+'/review',x);
      if(id===modalId)panel.close();
      notice('Review recorded for '+item);cursors=[null];await refresh();
    }
  }catch(err){
    failure(err);
    if(f.id==='movement'&&err.status===409)$('#case-change').hidden=false;
    if(f.id==='review'&&err.status===409){notice(err.message);await openCase(detail.id,false).catch(failure)}
  }finally{if(b)b.disabled=false}
});
document.addEventListener('keydown',ev=>{
  if((ev.metaKey||ev.ctrlKey)&&ev.key.toLowerCase()==='k'&&$('#find input')&&!panel.open){
    ev.preventDefault();$('#find input').focus();
  }
  if(ev.key==='Escape')app.classList.remove('expanded');
});
panel.addEventListener('close',()=>{if(!panel.open){modalId++;panel.innerHTML='';preview=null}});
start().catch(err=>{app.innerHTML=`<div class="splash">${e(err.message)} ${action('retry','Retry','btn')}</div>`});

window.addEventListener('pageshow',ev=>{if(ev.persisted)location.reload()});
