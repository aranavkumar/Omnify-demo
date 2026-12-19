import {scope} from './workflow.mjs';
export async function earlier(tx,key,start,end,id){
  const {rows}=await tx.query(`SELECT id, payload AS x, extract(epoch FROM occurred_at)::bigint AS t,
    decision->>'suggested_type' AS type, decision->'outage'->>'cluster_id' AS cluster
    FROM gs_complaints WHERE section_key=$1 AND occurred_at>=to_timestamp($2)
    AND occurred_at<to_timestamp($3) AND id<>$4 ORDER BY occurred_at,id`,[key,start,end,id]);
  return rows.map(p=>({...p,t:Number(p.t)}));
}
export async function link(tx,id,links){
  if(links.repeat?.length)await tx.query(`INSERT INTO gs_possible_repeats(complaint_id,prior_id)
    SELECT $1,value FROM jsonb_array_elements_text($2::text::jsonb) ON CONFLICT DO NOTHING`,[id,JSON.stringify(links.repeat)]);
  if(links.outage?.candidate)await tx.query(`INSERT INTO gs_cluster_members(group_key,complaint_id)
    SELECT $1,value FROM jsonb_array_elements_text($2::text::jsonb) ON CONFLICT DO NOTHING`,
    [links.outage.cluster_id,JSON.stringify([...links.members,id])]);
}
export async function clusters(db,params,fail,user){

  const limit=Number(params.get('limit')??50);
  if(!Number.isInteger(limit)||limit<1||limit>100)fail(400,'Use a cluster limit between 1 and 100');
  const args=[limit];
  const {rows}=await db.query(`SELECT g.group_key AS cluster_id, min(c.occurred_at) AS first_at,
    max(c.occurred_at) AS last_at,count(*)::int AS reports, min(c.payload->>'section_name') AS section_name,
    min(c.payload->>'division_name') AS division_name, false AS confirmed
    FROM gs_cluster_members g JOIN gs_cases c ON g.complaint_id=c.id WHERE ${scope(user,args)}
    GROUP BY g.group_key HAVING count(*)>1 ORDER BY last_at DESC,g.group_key LIMIT $1`,args);
  return {items:rows};
}
export async function related(db,id,fail,user){
  const args=[id],allowed=scope(user,args);
  if(!(await db.query(`SELECT id FROM gs_cases c WHERE id=$1 AND ${allowed}`,args)).rows.length)fail(404,'Unknown complaint');
  const repeats=await db.query(`SELECT c.id FROM gs_cases c WHERE c.id IN
    (SELECT prior_id FROM gs_possible_repeats WHERE complaint_id=$1
    UNION SELECT complaint_id FROM gs_possible_repeats WHERE prior_id=$1) AND ${allowed} ORDER BY c.id`,args);
  const members=await db.query(`SELECT b.group_key AS cluster_id,b.complaint_id AS id FROM gs_cluster_members a
    JOIN gs_cluster_members b ON a.group_key=b.group_key JOIN gs_cases c ON c.id=b.complaint_id
    WHERE a.complaint_id=$1 AND b.complaint_id<>$1 AND ${allowed}
    ORDER BY b.group_key,b.complaint_id`,args);
  return {id,confirmed:false,possible_repeats:repeats.rows,cluster_members:members.rows};
}
