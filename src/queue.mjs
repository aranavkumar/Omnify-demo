import {scope as jurisdiction} from './workflow.mjs';
// Unreviewed first, explicit hazards before model alerts. Within a tier use FIFO.
// PostgreSQL timestamps are kept as text in the cursor to preserve microseconds.
export const detail=`SELECT c.id,c.payload,c.occurred_at,c.created_at,c.decision,c.model_version,
 c.submitted_by,r.feedback,r.reviewed_at FROM gs_complaints c LEFT JOIN gs_reviews r ON c.id=r.complaint_id`;
const priority=`CASE WHEN c.decision->>'explicit_emergency'='true' THEN 0
 WHEN c.decision->>'action'='URGENT_HUMAN_REVIEW' THEN 1 ELSE 2 END`;
export async function queue(db,params,fail,user){
  const limit=Number(params.get('limit')??100);
  const signal=params.get('signal')??'all';
  const filters={all:'TRUE',urgent:"c.decision->>'action'='URGENT_HUMAN_REVIEW'",
    explicit:"c.decision->>'explicit_emergency'='true'",late:"c.decision->'sla'->>'status'='LIKELY_LATE'",
    watch:"c.decision->'sla'->>'status'='WATCH'",needs_rule:"c.decision->'sla'->>'due_at' IS NULL",outage:"c.decision->'outage'->>'candidate'='true'",
    repeat:"c.decision->'duplicate'->>'candidate'='true'",
    draft:"c.decision->'automation'->>'routing_draft' IS NOT NULL",
    sla:"c.decision->'sla'->>'status' IN ('WATCH','LIKELY_LATE')"};
  if(!Object.hasOwn(filters,signal))fail(400,'Unknown signal');
  const state=params.get('status')??'all';
  if(!Number.isInteger(limit)||limit<1||limit>100||!['pending','reviewed','all'].includes(state))
    fail(400,'Expected limit 1..100 and status pending, reviewed or all');
  const q=(params.get('q')??'').trim(),kind=params.get('type')??'',cluster=params.get('cluster')??'';
  if(q.length>160||kind.length>160||cluster&&!/^[a-f0-9]{24}$/.test(cluster))fail(400,'Invalid search filter');
  const scope=q||kind||cluster?JSON.stringify([state,signal,q,kind,cluster]):signal==='all'?state:state+'/'+signal;
  const args=[limit+1];
  let boundary='';
  if(params.has('after')){
    let cursor;
    try{cursor=JSON.parse(Buffer.from(params.get('after'),'base64url').toString())}catch{}
    if(!Array.isArray(cursor)||cursor.length!==5||cursor[0]!==scope||
      ![0,1].includes(cursor[1])||![0,1,2].includes(cursor[2])||
      typeof cursor[3]!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(cursor[3])||
      !Number.isFinite(Date.parse(cursor[3]))||new Date(cursor[3]).toISOString().slice(0,19)!==cursor[3].slice(0,19)||
      typeof cursor[4]!=='string'||!/^[-\w]{1,80}$/.test(cursor[4])) fail(400,'Invalid queue cursor');
    args.push(...cursor.slice(1));
    boundary='WHERE (resolved,tier,created_at,id)>($2::int,$3::int,$4::timestamptz,$5::text)';
  }
  let filter=' WHERE '+filters[signal]+(state==='all'?'':state==='pending'?' AND r.complaint_id IS NULL':' AND r.complaint_id IS NOT NULL');
  filter+=' AND '+jurisdiction(user,args);
  if(q){
    const i=args.push(q);
    filter+=` AND strpos(lower(concat_ws(' ',c.id,c.payload->>'section_name',c.payload->>'division_name',c.payload->>'source',c.decision->>'suggested_type',c.decision->>'suggested_subtype')),lower($${i}::text))>0`;
  }
  if(kind)filter+=" AND c.decision->>'suggested_type'=$"+args.push(kind);
  if(cluster)filter+=" AND EXISTS (SELECT 1 FROM gs_cluster_members g WHERE g.complaint_id=c.id AND g.group_key=$"+args.push(cluster)+")";
  const {rows}=await db.query(`WITH q AS (
     SELECT c.id,c.payload,c.occurred_at,c.created_at,c.decision,c.model_version,c.submitted_by,
       r.feedback,r.reviewed_at,(r.complaint_id IS NOT NULL)::int AS resolved,
       ${priority} AS tier,
       to_char(c.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time
     FROM gs_cases c LEFT JOIN gs_reviews r ON c.id=r.complaint_id ${filter})
     SELECT * FROM q ${boundary} ORDER BY resolved,tier,created_at,id LIMIT $1`,args);
  const page=rows.slice(0,limit),last=page.at(-1);
  const next=rows.length>limit?Buffer.from(JSON.stringify([scope,last.resolved,last.tier,last.cursor_time,last.id])).toString('base64url'):null;
  return {items:page.map(({resolved,tier,cursor_time,...record})=>record),next};
}
