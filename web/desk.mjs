import {roles,roleName,stages,areaName,optionsFor,levels,fields,desks,menuFor,supervisory,executive,isReport} from './roles.mjs';
import {fmt,esc as e,short,percent,volume,donut} from './charts.mjs';

const metrics={
  all:['All cases','files','blue'],active:['Active','inbox','blue'],open:['New cases','inbox','blue'],
  pending:['Pending review','clipboard-check','blue'],working:['In progress','activity','blue'],field:['Field jobs','zap','blue'],
  assigned:['Assigned','route','blue'],resolved:['To verify','list-checks','amber'],closed:['Closed','circle-check','green'],
  urgent:['Urgent','siren','red'],waiting:['Safety checks due','shield-check','red'],risk:['SLA at risk','timer','amber'],
  escalated:['Escalated','triangle-alert','amber'],incoming:['Escalated to me','triangle-alert','amber'],
  timed:['Timers set','timer','amber'],updated:['With updates','activity','blue'],mine:['My responsibility','user-round','blue'],
  billing:['Billing desk','file-text','blue'],meter:['Meter desk','monitor-dot','blue'],
  closure:['Closure rate','circle-check','green'],technical:['Technical work','zap','blue'],business:['Commercial work','file-text','blue'],
  dispatch:['To assign','route','blue'],verifyField:['Verify repairs','list-checks','amber'],todo:['To start','inbox','blue'],
  unseen:['New alerts','siren','red'],checking:['Checks pending','shield-check','amber'],checked:['Checked','check-check','green'],
  unclear:['No deadline','clock-3','amber'],audited:['With findings','clipboard-check','green']
};
const display=(key,value)=>key==='owner'?roleName(value):key==='stage'?stages[value]:key==='riskGroup'?String(value).toLowerCase().replaceAll('_',' '):short(value);
const chip=stage=>`<span class="pill ${({resolved:'amber',closed:'good',assigned:'blue',working:'good'})[stage]||''}">${stages[stage]}</span>`;
const blank=label=>`<div class="desk-empty">${e(label)}</div>`;
const areaIndex=(path,cat)=>cat.paths.findIndex(p=>path.every((x,i)=>p[i]===x));
const local=t=>new Date(t).toLocaleString('en-GB',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const one=(arr,choice)=>arr.map(([v,s])=>`<option value="${e(v)}" ${String(v)===String(choice)?'selected':''}>${e(s)}</option>`).join('');
const roleLink=(role,path,cat,text)=>{
  const area=areaIndex(path,cat);
  return `<a class="link alt-role" target="_blank" rel="noopener" href="/login?role=${encodeURIComponent(role)}&area=${Math.max(0,area)}">${e(text)} ↗</a>`;
};
const labels={
  line:{todo:'New jobs',resolved:'Submitted'},billing:{todo:'New disputes',working:'Investigating',resolved:'Findings sent'},
  meter:{todo:'To inspect',working:'Inspecting',resolved:'Reports sent'},safety:{escalated:'Escalated alerts'},
  ceo:{active:'Open workload',incoming:'Decisions due'},care:{updated:'With updates',closed:'Closed cases'},
  commercial:{billing:'Active billing',meter:'Active metering'},je:{field:'With lineman'}
};
const label=(role,k)=>labels[role]?.[k]||metrics[k]?.[0]||k;
const external=['queue','signals','emergency','analytics','sla','overview'];
export const workflowView=view=>!external.includes(view);
export const firstFilter=(role,view)=>view==='desk'?desks[role].first||'all':view;
export function officerNav(role,action){
  const category=executive(role)?'Performance':supervisory(role)?'Supervision':role==='regulatory'?'Compliance':role==='safety'?'Safety':'My desk';
  return menuFor(role).map(([id,title,icon],i)=>{
    const section=i===0?category:i===1?(executive(role)?'Oversight':'Work queues'):id==='incoming'&&executive(role)?'Decisions':['analytics','signals'].includes(id)?'Analysis':'';
    return (section?'<small>'+section+'</small>':'')+action('nav:'+id,title+'<span id="count-'+id+'"></span>','nav',icon);
  }).join('');
}
export function officerGuide(role){
  const d=desks[role];
  const note={
    ceo:'Circle performance ranks each area. Service lines compares responsible desks. Service risks separates estimated delays from missing deadlines. Decisions due contains only cases escalated to you.',
    circle:'Compare divisions and inspect deadline risks. Use Interventions for the affected cases and Escalations to respond to managers.',
    operations:'Check field coverage and unresolved safety checks. Outage signals are possible links between reports, pending investigation.',
    commercial:'Compare active billing and metering work. Check provisional deadlines before directing the responsible team.',
    regulatory:'Missing deadlines need additional context. Audit findings collects cases with a recorded compliance finding. Model validation uses the 100 fictional examples from this demo.',
    safety:'Acknowledge an alert first, then record the safety check. Recording a check does not close the underlying case.',
    line:'Your section manager assigns jobs. Start an assignment, record your work, then submit it for verification.',
    je:'Assign a local case to a lineman. Verify submitted work or return it with a note. The section register also includes work you started yourself.',
    care:'Register a complaint or review a prediction. Track complaints searches across all stages. Reopen a closed case if further attention is needed.',
    billing:'Start an investigation before submitting findings. Routing a case to metering transfers ownership to the meter desk.',
    meter:'Start the inspection, then submit findings for commercial verification. A referral to billing moves the case to that desk.'
  }[role]||'Use the area comparison to open local work. Verify submitted findings, return incomplete work or respond to escalations.';
  return '<section class="block"><h3>'+e(d.home)+'</h3><p>'+e(roles[role][3])+'</p><p>'+e(note)+'</p>'+
    (roles[role][1]?'<p>Choose your posting on the dashboard. Changes are shared with other roles in that area.</p>':'')+
    '<p>Escalation adds a supervisor while the owner keeps the work. Safety checks and outstanding escalations block closure.</p><small>Simulation · No live DISCOM connection</small></section>';
}
function heading(user,cat,view,ic){
  const {role,territory}=user,[name,level,title,sub]=roles[role];
  const area=areaIndex(territory,cat),options=level?optionsFor(cat.paths,level):[];
  const description={
    regions:'Compare workload, completion and follow-up needs across your service area.',
    capacity:'Compare active work and completion by responsible desk.',
    exposure:'Separate predicted deadline risks, missing deadlines and outstanding safety checks.',
    incoming:'Acknowledge an escalation, then issue a direction. The original desk keeps responsibility.',
    unclear:'Confirm the applicable rule, event or working calendar before assigning a deadline.',
    audited:'Open the case history to review recorded compliance findings.',
    risk:'Review estimated risks and confirm the applicable response deadline.',
    waiting:'Open alerts that still require a safety check.'
  };
  const page=menuFor(role).find(([id])=>id===view);
  return `<div class="heading desk-heading"><div><div class="post-name">${ic('badge-check',16)} ${e(name)}</div>
    <h1>${e(view==='desk'?title:page?.[1]||label(role,view))}</h1><p>${e(description[view]||sub)}</p></div>
    <div class="territory">${level?`<label for="posting">${levels[level]} posting</label><select id="posting" aria-label="Service area">${one(options.map(([s,i])=>[i,s]),area)}</select>`:
    `<span>${ic('map-pin',16)} All service areas</span>`}
    <small id="sync">Shared workspace · Auto-refresh on</small></div></div>`;
}
const ratio=(n,d)=>d?percent(n/d):'—';
function tiles(role,totals,filter,ic){
  return '<div class="tiles desk-tiles">'+desks[role].cards.map(k=>{
    const [,icon,color]=metrics[k],n=k==='closure'?totals.closed:totals[k];
    const rate=totals.all?100*n/totals.all:0;
    const route={
      ceo:{active:'regions',closure:'capacity',risk:'exposure'},operations:{active:'regions',field:'capacity'},
      commercial:{billing:'capacity',meter:'capacity'},circle:{active:'regions',closed:'regions'}
    }[role]?.[k];
    const caption=k==='closure'?fmt(n)+' of '+fmt(totals.all)+' closed':k==='incoming'?'Awaiting your response':
      k==='risk'?'Predicted · active only':k==='active'?fmt(totals.all)+' registered':k==='field'?'Active field orders':ratio(n,totals.all)+' of workload';
    return `<button class="card tile ${color} ${filter===k?'chosen':''}" data-act="${route?'nav:'+route:'desk:'+k}">
      <span class="tile-title"><span>${ic(icon,17)}</span>${e(label(role,k))}</span>
      <span class="tile-value"><strong>${k==='closure'?ratio(n,totals.all):fmt(n)}</strong>${ic('chevron-right',17)}</span>
      ${supervisory(role)?`<small>${caption}</small>`:`<span class="level"><i style="width:${rate}%"></i></span>`}
      </button>`;
  }).join('')+'</div>';
}

const rankColumns={active:'Active',total:'Received',risk:'SLA at risk',waiting:'Checks due',escalated:'Escalated',
  working:'In progress',resolved:'To verify',closed:'Closed',closure:'Closure rate',unclear:'No deadline',field:'Field jobs',billing:'Billing',meter:'Metering'};
function comparison(role,view,groups,sort,ic){
  const byOwner=view==='capacity',byRisk=view==='exposure';
  const columns=byRisk?['active','risk','unclear','waiting','escalated']:
    byOwner?['active','working','resolved','closed','closure']:
    ['sdo','operations'].includes(role)?['active','field','waiting','resolved','escalated']:
    ['commercial','sales'].includes(role)?['active','billing','meter','resolved','risk']:
    ['total','active','closed','closure','risk','escalated'];
  const order=columns.includes(sort)?sort:byRisk?'risk':'active';
  const value=(g,k)=>k==='closure'?g.closed/g.total:g[k];
  const sorted=groups.map((g,index)=>({...g,index})).sort((a,b)=>value(b,order)-value(a,order)||b.active-a.active||a.bucket.localeCompare(b.bucket));
  const max=Math.max(...sorted.map(g=>value(g,order)),1);
  const title=byOwner?'Responsible desks':byRisk?'Risk by service area':roles[role][5];
  const drill=!executive(role);
  const rows=sorted.map(g=>{
    const name=byOwner?roleName(g.bucket):g.bucket;
    return `<tr><td>${drill?`<button class="link" data-act="bucket:${g.index}">${e(name)} ${ic('chevron-right',14)}</button>`:`<b>${e(name)}</b>`}
      <span class="level"><i style="width:${100*value(g,order)/max}%"></i></span></td>
      ${columns.map(k=>`<td class="${k===order?'ranked':''}">${k==='closure'?ratio(g.closed,g.total):fmt(g[k])}</td>`).join('')}</tr>`;
  }).join('');
  return `<section class="card comparison"><div class="card-head"><h2>${title}</h2>
    <label>Rank by <select id="ranking">${one(columns.map(k=>[k,rankColumns[k]]),order)}</select></label></div>
    ${rows?`<div class="scroll"><table><thead><tr><th>${byOwner?'Desk':({circle:'Division',division:'Subdivision',sdo:'Section',sales:'Section'})[role]||'Circle'}</th>
      ${columns.map(k=>`<th>${rankColumns[k]}${k===order?' ↓':''}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`:blank('No work recorded in this area.')}
    <small>${byRisk?'Risk estimates require confirmation. Cases without deadlines are counted separately.':drill?'Select an area to inspect its active work.':'Closure rate is the share of registered cases closed in this workspace.'}</small></section>`;
}
function breakdown(title,entries,total){
  return `<section class="card breakdown"><div class="card-head"><h2>${title}</h2><small>${fmt(total)} in scope</small></div>${entries.map(([name,n])=>
    `<div><span>${e(name)}</span><span class="level"><i style="width:${total?100*n/total:0}%"></i></span><b>${fmt(n)}</b></div>`).join('')}</section>`;
}
function reportPage(role,view,data,stats,scale,sort,ic){
  const {totals:t,groups}=data;
  const table=comparison(role,view,groups,sort,ic);
  const stagesChart=breakdown('Work by stage',Object.entries(stages).map(([k,name])=>[name,t[k]]),t.all);
  const follow=breakdown('Active work needing attention',[['Safety checks',t.waiting],['SLA at risk',t.risk],['Escalated',t.escalated],['Follow-up timers',t.timed]],t.active);
  const slices={mix:data.mix.map(({kind,n})=>[kind,n]),totals:{total:t.all}};
  const mix=`<section class="card chart"><div class="card-head"><h2>Service mix</h2><small>By type</small></div>${donut(slices)}</section>`;
  if(view==='regions')return table+'<div class="pair">'+stagesChart+follow+'</div>';
  if(view==='capacity')return '<div class="pair">'+stagesChart+mix+'</div>'+table;
  if(view==='exposure')return '<div class="pair">'+breakdown('Deadline coverage',[['No deadline',t.unclear],['At risk',t.risk],['Within estimate',t.active-t.unclear-t.risk]],t.active)+follow+'</div>'+table;
  const trend=stats?`<section class="card chart"><div class="card-head"><h2>Intake trend</h2><select id="period" aria-label="Chart period">${one([['auto','All data'],['day','By day'],['last','Latest 24h']],scale)}</select></div>
    <div class="key"><i></i>Received<i></i>Urgent pending review</div><div id="graph">${volume(stats,scale)}</div></section>`:'';
  const charts=role==='ceo'?trend+mix:role==='commercial'?stagesChart+mix:role==='operations'?trend+follow:role==='circle'?trend+stagesChart:'';
  const local=role==='sales'?mix:follow;
  return tiles(role,t,null,ic)+(charts?'<div class="charts">'+charts+'</div>'+table:table+'<div class="pair">'+stagesChart+local+'</div>');
}

function contextPanel(role,data,q,ic){
  const {groups,feed}=data,[,,,,key,title]=roles[role];
  const max=Math.max(1,...groups.map(g=>g.total));
  const dist=groups.map((g,i)=>`<button class="group-row ${g.bucket===q.group?'picked':''}" data-act="bucket:${i}">
    <span>${e(display(key,g.bucket))}</span><span class="level"><i style="width:${100*g.total/max}%"></i></span><b>${fmt(g.total)}</b></button>`).join('');
  const events=feed.map(r=>`<button class="event-link" data-act="case:${e(r.id)}">
    <span><b>${e(r.label)}</b><small>${e(r.id)} · ${e(roleName(r.posting))}</small></span><time>${local(r.happened_at)}</time></button>`).join('');
  const priorities={
    billing:'At-risk billing deadlines',meter:'Oldest inspections to start',je:'Outstanding safety checks',
    safety:'Alerts to acknowledge',regulatory:'Earliest at-risk deadlines'
  };
  const urgent=data.priority?.map(c=>{
    const deadline=['regulatory','billing'].includes(role);
    const tag=deadline?display('riskGroup',c.sla_status):c.hazard?'Reported hazard':short(c.kind);
    return `<button class="event-link" data-act="case:${e(c.id)}"><span><b>${e(c.section)} · ${e(tag)}</b>
      <small>${e(c.id)} · ${deadline?'Estimated due':'Received'} ${local(deadline?c.due:c.occurred_at)}</small></span>${ic('chevron-right',15)}</button>`;
  }).join('');
  const steps={
    billing:['Investigate a dispute','Start work to record billing findings. Route the case to metering if a reading needs inspection.'],
    meter:['Record an inspection','Start the job before submitting findings. Refer billing adjustments to the billing desk.'],
    je:['Coordinate repairs','Assign a job to the lineman. Verify the submitted repair or return it with a note.'],
    safety:['Respond to a hazard','Follow your emergency procedure. Acknowledge the alert, then record the safety check.'],
    regulatory:['Document compliance','Confirm the rule and time reference before recording a compliance finding.'],
    care:['Register a complaint','Preview the proposed classification and route, then register the complaint.']
  }[role];
  return `<div class="desk-grid"><section class="card"><div class="card-head"><h2>${title}</h2><small>All stages</small></div>
    <div class="desk-groups">${dist||blank('No cases in this posting.')}</div></section>
    <section class="card"><div class="card-head"><h2>${urgent?priorities[role]:events?'Recent activity':steps[0]}</h2><small>${urgent||events?'IST':''}</small></div>
    <div class="feed">${urgent||events||`<div class="feed-start">${ic(desks[role].tabs[0][2],22)}<div><p>${steps[1]}</p>
    ${role==='care'?'<button class="link" data-act="new">Start intake →</button>':''}</div></div>`}</div></section></div>`;
}
function orderCards(items,ic){
  return '<div class="orders">'+items.map(c=>`<button class="order" data-act="case:${e(c.id)}">
    <span class="spread"><b>${e(c.id)}</b>${chip(c.stage)}</span>
    <strong>${e(short(c.kind))}</strong><small>${e(c.section)} · ${local(c.occurred_at)} IST</small>
    ${c.urgent&&c.safety!=='checked'?'<span class="pill red">Safety check pending</span>':''}
    <span class="link">${c.stage==='working'?'Update job':c.stage==='assigned'?'Open assignment':'View job'} ${ic('arrow-right',16)}</span></button>`).join('')+'</div>';
}
function register(role,items,ic){
  if(role==='line')return orderCards(items,ic);
  const focus={
    care:['Channel',c=>c.source],billing:['Dispute',c=>c.subtype||short(c.kind)],
    meter:['Inspection type',c=>c.subtype||short(c.kind)],
    regulatory:['Deadline · IST',c=>c.due?local(c.due):display('riskGroup',c.sla_status||'No deadline')],
    safety:['Safety review',c=>({checked:'Checked',acknowledged:'In progress'})[c.safety]||'Unacknowledged']
  }[role]||['Owner',c=>roleName(c.owner)];
  const follow=c=>c.supervisor?`<span class="pill amber">${e(roleName(c.supervisor))}</span><small>${c.ack?'Acknowledged':'Awaiting response'}</small>`:
    c.followup_at?'Due '+local(c.followup_at):c.urgent&&c.safety!=='checked'?'<span class="pill red">Safety review</span>':
    c.risk&&c.stage!=='closed'?'SLA at risk':role==='care'?(c.pending?'Pending review':'Reviewed'):role==='regulatory'&&c.audited?'Finding recorded':'—';
  return `<div class="scroll"><table class="tickets desk-table"><thead><tr><th>${role==='ceo'?'Escalation':'Complaint'}</th><th>Type</th>
    <th>Section</th><th>${focus[0]}</th><th>Status</th><th>Follow-up</th><th></th></tr></thead><tbody>${items.map(c=>
    `<tr data-open="${e(c.id)}"><td><button class="id" data-act="case:${e(c.id)}">${e(c.id)}</button>
    <small>${c.urgent?'Urgent · ':''}${c.revision?'Updated '+local(c.updated_at):local(c.occurred_at)}</small></td>
    <td><b>${e(short(c.kind))}</b></td><td title="${e(c.division)}">${e(c.section)}</td>
    <td title="${e(focus[1](c))}">${e(focus[1](c))}</td><td>${chip(c.stage)}</td>
    <td>${follow(c)}</td><td>${ic('chevron-right',15)}</td></tr>`).join('')}</tbody></table></div>`;
}
export function workPage(user,cat,data,q,ic,view='desk',stats=null,scale='auto',sort=''){
  const {role,territory}=user,d=desks[role],key=roles[role][4];
  const banner=heading(user,cat,view,ic);
  if(isReport(role,view))return banner+reportPage(role,view,data,stats,scale,sort,ic);
  const {totals,items,groups,matches}=data;
  const filter=q.filter||firstFilter(role,view),group=q.group||'',page=q.page||0;
  const home=view==='desk',front=home?tiles(role,totals,filter,ic)+(role==='line'?'':contextPanel(role,data,q,ic)):'';
  const allowed=[...new Set([d.first,...d.cards,...d.tabs.map(([id])=>id),filter,'all'].filter(k=>k&&metrics[k]&&k!=='closure'))];
  const title=q.q?'Search results':home&&filter===d.first?d.list:filter==='incoming'?'Awaiting your decision':filter==='all'?'All records':label(role,filter);
  const noJobs=role==='line'&&!totals.all;
  const none=noJobs?`<div class="desk-empty">No field orders for this section. New assignments will appear here.<br>${roleLink('je',territory,cat,'Open section login')}</div>`:
    blank(filter==='incoming'?'No escalations awaiting your decision.':filter==='unseen'?'No new alerts to acknowledge.':filter==='todo'?'No new work to start.':'No records match this view.');
  return banner+front+`<section id="worklist" class="card list">
    <div class="work-filters"><h2>${e(title)} <small>${fmt(matches)}</small></h2>
      ${q.q?`<span class="pill blue">Search · ${e(q.q)}</span>`:''}
      ${executive(role)?'':`<select id="work-filter" aria-label="Case status">${one(allowed.map(k=>[k,label(role,k)+' ('+fmt(totals[k])+')']),filter)}</select>`}
      ${groups.length&&role!=='line'?`<select id="work-group" aria-label="Workload group">${one([['','All groups'],...groups.map(g=>[g.bucket,display(key,g.bucket)])],group)}</select>`:''}
      ${group||q.q?`<button class="link" data-act="desk:${filter}">Clear filters ${ic('x',14)}</button>`:''}</div>
    ${items.length?register(role,items,ic):none}
    ${matches>20?`<footer>${fmt(20*page+1)}–${fmt(20*page+items.length)} of ${fmt(matches)}
      <div><button class="btn small" aria-label="Previous cases" data-act="wpage:prev" ${page?'':'disabled'}>${ic('chevron-left',15)}</button> Page ${page+1}
      <button class="btn small" aria-label="Next cases" data-act="wpage:next" ${20*(page+1)<matches?'':'disabled'}>${ic('chevron-right',15)}</button></div></footer>`:''}
    </section>`;
}

export function caseWork(c,user,cat,ic){
  if(!c.actions)return '';
  const path=fields.map(k=>c.payload[k]);
  const owner=roleName(c.owner),supervisor=roleName(c.supervisor);
  const verify={line:'je',je:'sdo',meter:'sales',billing:'sales'}[c.owner];
  const pendingSafety=c.urgent&&c.state?.safety!=='checked';
  const contacts=executive(user.role)||user.role==='line'?[]:[...new Set([c.supervisor,pendingSafety?'safety':null,c.stage==='resolved'?verify:c.owner,c.actions.some(([id])=>id==='send-line')?'line':null])].filter(x=>x&&x!==user.role);
  return `<section class="workflow" data-case="${e(c.id)}">
    <div class="spread"><h2>Case activity</h2>${chip(c.stage)}</div>
    <p class="area-line"><b>${e(short(c.kind))}</b> · ${e(areaName(path))}</p>
    <div class="work-meta">
      <div><small>Responsible desk</small><b>${e(owner)}</b></div>
      <div><small>${supervisor?'Escalated to':c.stage==='resolved'?'Verification':'Next escalation'}</small><b>${e(supervisor||roleName(c.stage==='resolved'?verify:c.chain[0]))}</b></div>
    </div>
    ${supervisor?`<p class="desk-alert">${c.state?.ack?'Acknowledged by':'Waiting for'} ${e(supervisor)}. The responsible desk keeps the work.</p>`:''}
    ${c.followup_at?`<p class="desk-alert">Automatic escalation at ${local(c.followup_at)} IST if still open.</p>`:''}
    ${c.urgent?`<p class="desk-alert ${pendingSafety?'urgent':''}">${pendingSafety?(c.state?.safety==='acknowledged'?'Alert acknowledged · Safety check pending':'Safety review required before closure. Follow your emergency procedure.'):'Safety check recorded'}</p>`:''}
    <div class="desk-links">${contacts.map(id=>roleLink(id,path,cat,'Open '+roleName(id)+' login')).join('')}</div>
    <form id="movement">
      <label>Case action<select name="action" aria-label="Case action" required><option disabled selected value="">Choose an action</option>${one(c.actions)}</select></label>
      <label hidden id="timer-label">Escalate if still open at (IST)<input name="due" type="datetime-local" disabled required></label>
      <label>Officer note<textarea required maxlength="1000" rows="2" name="note" placeholder="Describe the findings or next step"></textarea></label>
      <div class="spread"><small>Simulation only</small><button class="btn primary">${ic('check',16)}Save update</button></div>
    </form>
    <div id="case-change" hidden><span>Another officer updated this case.</span><button class="link" data-act="reloadcase">Reload case</button></div>
    <details ${c.events.length?'open':''}><summary>Case history · ${c.events.length} updates</summary>
      <ol class="timeline">${c.events.map(item=>`<li><strong>${e(item.label)}</strong><small>${e(roleName(item.posting))} · ${e(item.actor)} · ${local(item.happened_at)} IST</small><p>${e(item.note)}</p></li>`).join('')}
      ${c.events.some(v=>v.revision===0)?'':`<li><strong>Complaint registered</strong><small>${e(c.payload.source)} · ${local(c.occurred_at)} IST</small></li>`}</ol>
    </details>
    <details><summary>Escalation path</summary><p>${[c.owner,...c.chain].map(roleName).map(e).join(' → ')}</p><small>Officer-set timers are separate from model estimates and provisional deadlines.</small></details>
  </section>`;
}
