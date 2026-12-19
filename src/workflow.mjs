import {roles,roleName,fields,isReport,menuFor} from '../web/roles.mjs';

export function posting(role='care',area=0,paths){
  if(typeof role!=='string'||!Object.hasOwn(roles,role)||!Number.isInteger(area)||!paths[area])return null;
  const level=roles[role][1],territory=paths[area].slice(0,level);
  const permissions=['read','work'];
  if(['care','je','billing','meter','sdo','division','sales'].includes(role))permissions.push('review');
  if(role==='care')permissions.push('submit');
  const sections=level?paths.filter(p=>territory.every((v,i)=>p[i]===v)).map(p=>JSON.stringify(p)):null;
  return {role,permissions,territory,sections};
}

// Every case query, including aggregates, joins, search and drawer links, uses this restriction.
export function scope(user,args,alias='c'){
  if(!user?.territory)return 'TRUE';
  const a=alias,role=user.role,filters=[];
  if(user.sections)filters.push(`${a}.section_key IN (SELECT jsonb_array_elements_text($${args.push(JSON.stringify(user.sections))}::text::jsonb))`);
  if(role==='ceo'&&!user.aggregate)filters.push(`${a}.supervisor='ceo'`);
  const ops=`${a}.owner IN ('je','line')`;
  const extra={
    operations:ops,sdo:ops,commercial:'NOT '+ops,sales:'NOT '+ops,
    billing:`${a}.owner='billing'`,meter:`${a}.owner='meter'`,line:`${a}.owner='line'`,
    je:ops,safety:`${a}.urgent`
  }[role];
  if(extra)filters.push(`(${extra} OR ${a}.supervisor=$${args.push(role)})`);
  return filters.join(' AND ')||'TRUE';
}

const bosses=['ceo','operations','commercial','division','circle','sales','sdo'];
const isOps=o=>['je','line'].includes(o);
export const ladder=owner=>[...(owner==='line'?['je']:[]),isOps(owner)?'sdo':'sales','division','circle',isOps(owner)?'operations':'commercial','ceo'];
function nextLevel(c,role){
  const chain=ladder(c.owner);
  return chain[chain.indexOf(c.supervisor||role)+1];
}
const safetyClear=c=>!c.urgent||c.state?.safety==='checked';
export function actions(c,role){
  const acts=[],add=(id,label)=>acts.push([id,label]);
  const own=role===c.owner,manage=bosses.includes(role),lead=role==='je'||manage;
  const sup=role===c.supervisor,done=c.stage==='closed',resolved=c.stage==='resolved';
  const verify=c.owner==='line'?['je','sdo','division']:isOps(c.owner)?['sdo','division']:['sales','division'];
  if(done){
    if(['care',...verify].includes(role))add('reopen','Reopen case');
  }else{
    if(role==='safety'){
      if(!c.state?.safety||c.state.safety==='flagged')add('ackSafety','Acknowledge alert');
      if(c.state?.safety==='acknowledged')add('checkSafety','Record safety check');
      if(c.state?.safety==='checked')add('alert','Request another safety check');
    }else if(!c.urgent||c.state?.safety==='checked')add('alert','Flag for safety review');
    if(sup){
      if(!c.state?.ack)add('ack','Acknowledge escalation');
      else add('respond','Issue direction and clear escalation');
    }
    if(!resolved){
      if(own&&['assigned','open'].includes(c.stage))add('start',role==='line'?'Acknowledge and start job':'Start work');
      if(own&&c.stage==='working')add('resolve',role==='meter'?'Submit inspection findings':role==='billing'?'Submit billing findings':'Submit completed work');
      if((role==='je'||['division','sdo'].includes(role))&&isOps(c.owner)){
        if(c.owner!=='line')add('send-line','Assign to lineman');
      }
      if(['care','division','billing','meter','je','sales','sdo'].includes(role)){
        for(const id of ['je','billing','meter']){
          if(id===c.owner&&(c.stage!=='open'||own))continue;
          if(id!=='je'&&(c.decision.explicit_emergency||c.kind==='Emergency'||!safetyClear(c)))continue;
          if(c.supervisor&&!ladder(id).includes(c.supervisor))continue;
          add('send-'+id,'Route to '+roleName(id));
        }
      }
    }
    if(resolved&&verify.includes(role)){
      if(safetyClear(c)&&!c.supervisor)add('close','Verify and close case');
      add('return','Return for more work');
    }
    const next=nextLevel(c,role);
    if(next&&(!c.supervisor||sup))add('escalate','Escalate to '+roleName(next));
    if(!c.supervisor&&(own||lead||role==='care')&&nextLevel(c,null))add('deadline','Set escalation timer');
    if(c.followup_at&&(manage||role==='je'))add('cancel','Cancel escalation timer');
    if(role==='regulatory')add('audit','Record compliance finding');
    if(manage)add('direction','Issue direction to owner');
  }
  add('note','Add case note');
  return acts;
}

export async function readCase(tx,id,user,fail,lock=false){
  if(lock)await tx.query('SELECT id FROM gs_complaints WHERE id=$1 FOR UPDATE',[id]);
  const args=[id];
  const {rows:[c]}=await tx.query(`SELECT c.*,r.feedback,r.reviewed_at FROM gs_cases c
    LEFT JOIN gs_reviews r ON r.complaint_id=c.id WHERE c.id=$1 AND ${scope(user,args)}`,args);
  if(!c)fail(404,'Complaint not found in this workspace');
  return c;
}

export async function caseFile(db,id,user,fail){
  return db.transaction(async tx=>{
    const c=await readCase(tx,id,user,fail);
    const log=await tx.query(`SELECT actor,posting,label,note,happened_at,revision FROM gs_events
      WHERE complaint_id=$1 AND revision<=$2 ORDER BY revision DESC`,[id,c.revision]);
    return {...c,events:log.rows,actions:actions(c,user.role),chain:ladder(c.owner)};
  });
}

async function save(tx,c,user,state,action,label,note,deadline){
  const revision=c.revision+1;
  await tx.query(`INSERT INTO gs_work(complaint_id,revision,state,followup_at)
    VALUES($1,$2,$3::text::jsonb,$4) ON CONFLICT(complaint_id) DO UPDATE
    SET revision=excluded.revision,state=excluded.state,followup_at=excluded.followup_at,updated_at=now()`,
    [c.id,revision,JSON.stringify(state),deadline]);
  await tx.query(`INSERT INTO gs_events(complaint_id,revision,actor,posting,action,label,note)
    VALUES($1,$2,$3,$4,$5,$6,$7)`,[c.id,revision,user.id,user.role,action,label,note]);
  return {revision,stage:state.stage,owner:state.owner};
}

// An officer review establishes the responsible desk until work has actually been assigned.
export async function reviewed(tx,c,user,feedback){
  const state={...c.state};
  const owner=feedback.type==='Emergency'?'je':feedback.office==='Billing Group'?'billing':feedback.office==='Meter Management Group'?'meter':'je';
  if(c.stage==='open'&&!c.supervisor)state.owner=owner;
  if(feedback.type==='Emergency'&&!c.urgent)state.safety='flagged';
  await save(tx,c,user,state,'review','Review · '+feedback.type+' / '+feedback.office,feedback.reason,c.followup_at);
}

export async function act(db,id,x,user,fail){
  return db.transaction(async tx=>{
    const c=await readCase(tx,id,user,fail,true);
    const timer=user.role==='timer';
    if(timer&&(!c.followup_at||Date.parse(c.followup_at)>Date.now()||c.supervisor||c.stage==='closed'))return;
    if(!timer&&x?.revision!==c.revision)fail(409,'Another officer updated this case. Reload the case before saving.');
    const action=timer?'escalate':x.action;
    const choice=actions(c,user.role).find(([k])=>k===action);
    if(!choice)fail(403,'This action is unavailable for your role or case stage.');
    const note=timer?'The officer-set follow-up time elapsed.':x.note;
    if(typeof note!=='string'||!note.trim()||note.includes('\0')||note.length>1000)fail(422,'Enter a note of 1 to 1,000 characters.');
    const state={...c.state,owner:c.owner,stage:c.stage};
    let due=c.followup_at,label=choice[1];
    if(action.startsWith('send-')){
      state.owner=action.slice(5);state.stage='assigned';
    }else if(action==='start')state.stage='working';
    else if(action==='resolve')state.stage='resolved';
    else if(action==='close'){state.stage='closed';due=null}
    else if(action==='reopen'||action==='return'){
      state.stage='assigned';
      if(action==='reopen'&&c.urgent)state.safety='flagged';
    }
    else if(action==='alert'||action==='ackSafety'||action==='checkSafety'){
      state.safety=action==='alert'?'flagged':action==='ackSafety'?'acknowledged':'checked';
    }else if(action==='escalate'){
      state.supervisor=nextLevel(c,user.role);state.ack=false;due=null;
    }else if(action==='ack')state.ack=true;
    else if(action==='respond'){state.supervisor=null;state.ack=false}
    else if(action==='cancel')due=null;
    else if(action==='deadline'){
      if(typeof x.due!=='string'||!Number.isFinite(Date.parse(x.due))||Date.parse(x.due)<=Date.now())fail(422,'Choose a future follow-up time.');
      due=new Date(x.due).toISOString();
      label+=' · '+new Date(due).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST';
    }
    const result=await save(tx,c,user,state,action,label,note.trim(),due);
    return {...result,supervisor:state.supervisor};

  });
}

export async function runTimers(db,fail,changed){
  const result=await db.query('SELECT complaint_id FROM gs_work WHERE followup_at<=now() ORDER BY followup_at LIMIT 100');
  for(const {complaint_id:id} of result.rows){
    if(await act(db,id,null,{id:'Omnify',role:'timer'},fail))changed();
  }
}

export async function board(db,user,params,fail){
  const role=user.role,report=params.get('report'),executive=role==='ceo';
  if(report&&(!isReport(role,report)||!menuFor(role).some(([id])=>id===report)))fail(403,'Report unavailable for this desk');
  const summary=!!report||(executive&&params.get('filter')!=='incoming');
  if(executive&&summary&&(params.has('q')||params.has('group')||params.has('filter')))fail(403,'Only executive escalations are available');
  // Only the summary can expand CEO visibility. No record, event or ID is returned there.
  const args=[role],where=scope(summary?{...user,aggregate:true}:user,args);
  const group=report==='capacity'?'owner':roles[role][4];
  const bucket=group==='riskGroup'?`coalesce(c.decision->'sla'->>'status','NO_MATCH')`:
    fields.includes(group)||group==='source'?`c.payload->>'${group}'`:'c.'+group;
  const filters={all:'TRUE',active:"stage<>'closed'",open:"stage='open'",assigned:"stage='assigned'",
    working:"stage='working'",resolved:"stage='resolved'",closed:"stage='closed'",
    urgent:"urgent AND stage<>'closed'",risk:"risk AND stage<>'closed'",escalated:'supervisor IS NOT NULL',
    mine:"(supervisor=$1 OR (owner=$1 AND stage<>'closed'))",incoming:'supervisor=$1',
    waiting:"urgent AND stage<>'closed' AND coalesce(safety,'')<>'checked'",
    billing:"owner='billing' AND stage<>'closed'",meter:"owner='meter' AND stage<>'closed'",
    technical:"owner IN ('line','je') AND stage<>'closed'",business:"owner IN ('meter','billing') AND stage<>'closed'",
    field:"owner='line' AND stage<>'closed'",verifyField:"owner='line' AND stage='resolved'",
    dispatch:"owner='je' AND stage IN ('open','assigned')",todo:"stage IN ('open','assigned')",
    unseen:"urgent AND stage<>'closed' AND coalesce(safety,'flagged')='flagged'",
    checking:"stage<>'closed' AND safety='acknowledged'",checked:"safety='checked'",
    unclear:"stage<>'closed' AND due IS NULL",audited:'audited',
    pending:"pending AND stage<>'closed'",timed:'followup_at IS NOT NULL',updated:'revision>0'};
  const filter=params.get('filter')||'all',team=params.get('group'),search=params.get('q')?.trim();
  const page=Number(params.get('page')||0);
  if(!Object.hasOwn(filters,filter)||!Number.isInteger(page)||page<0||page>100000||search?.length>160)fail(400,'Invalid workspace filter');
  let pick='('+filters[filter]+')';
  if(team)pick+=` AND bucket=$${args.push(team)}`;
  if(search)pick+=` AND strpos(lower(concat_ws(' ',id,section,kind,division)),lower($${args.push(search)}::text))>0`;
  // Keep the short attention list independent of the current table page and search.
  const priority={
    billing:[filters.risk,"due ASC NULLS LAST"],meter:[filters.todo,"occurred_at ASC"],
    je:[filters.waiting,"hazard DESC NULLS LAST,occurred_at ASC"],
    safety:[filters.unseen,"hazard DESC NULLS LAST,occurred_at ASC"],
    regulatory:[filters.risk,"due ASC NULLS LAST"]
  }[role];
  const focus=priority?`(SELECT jsonb_agg(f) FROM (SELECT id,section,kind,due,occurred_at,hazard,sla_status
    FROM items WHERE ${priority[0]} ORDER BY ${priority[1]},id LIMIT 3) f) AS priority,`:'';
  const counts=Object.entries(filters).map(([key,sql])=>`'${key}',count(*) FILTER (WHERE ${sql})`).join(',');
  const {rows:[data]}=await db.query(`WITH items AS MATERIALIZED (
    SELECT c.id,c.owner,c.stage,c.revision,c.updated_at,c.followup_at,c.supervisor,c.urgent,c.kind,c.risk,
    c.payload->>'section_name' AS section,c.payload->>'division_name' AS division,
    c.state->>'safety' AS safety,c.state->>'ack'='true' AS ack,c.created_at,c.occurred_at,
    c.payload->>'source' AS source,c.decision->'sla'->>'due_at' AS due,
    c.decision->'sla'->>'status' AS sla_status,c.decision->>'suggested_subtype' AS subtype,
    c.id IN (SELECT complaint_id FROM gs_events WHERE action='audit') AS audited,
    c.decision->>'explicit_emergency'='true' AS hazard, r.complaint_id IS NULL AS pending, ${bucket} AS bucket
    FROM gs_cases c LEFT JOIN gs_reviews r ON r.complaint_id=c.id WHERE ${where}),
    matched AS (SELECT * FROM items WHERE ${pick}),
    page AS (SELECT * FROM matched ORDER BY ${['care','safety','je'].includes(role)?'hazard DESC NULLS LAST,urgent DESC,':''}
      (supervisor IS NOT NULL) DESC,updated_at DESC NULLS LAST,
      ${filter==='risk'?'due ASC NULLS LAST,':''}created_at DESC,id LIMIT 20 OFFSET ${page*20}),
    groups AS (SELECT bucket,count(*) AS total,count(*) FILTER(WHERE stage<>'closed') AS active,
      count(*) FILTER(WHERE stage='closed') AS closed,count(*) FILTER(WHERE stage='working') AS working,
      count(*) FILTER(WHERE stage='resolved') AS resolved,count(*) FILTER(WHERE ${filters.risk}) AS risk,
      count(*) FILTER(WHERE ${filters.waiting}) AS waiting,count(*) FILTER(WHERE ${filters.unclear}) AS unclear,
      count(*) FILTER(WHERE ${filters.field}) AS field,count(*) FILTER(WHERE ${filters.billing}) AS billing,
      count(*) FILTER(WHERE ${filters.meter}) AS meter,count(*) FILTER(WHERE ${filters.incoming}) AS incoming,
      count(*) FILTER(WHERE supervisor IS NOT NULL) AS escalated FROM items GROUP BY bucket ORDER BY active DESC,bucket),
    feed AS (SELECT e.complaint_id AS id,e.label,e.posting,e.happened_at FROM gs_events e
      JOIN items i ON i.id=e.complaint_id ORDER BY e.seq DESC LIMIT 6)
    SELECT jsonb_build_object(${counts}) AS totals,(SELECT jsonb_agg(groups) FROM groups) AS groups,
      ${summary?`(SELECT jsonb_agg(mix) FROM (SELECT kind,count(*) AS n FROM items GROUP BY kind ORDER BY n DESC,kind) mix) AS mix`:
        `${focus}(SELECT count(*)::int FROM matched) AS matches,(SELECT jsonb_agg(page) FROM page) AS items,
        (SELECT jsonb_agg(feed) FROM feed) AS feed`} FROM items`,args);
  for(const key of ['items','groups','feed','mix','priority'])data[key]??=[];
  return data;
}
