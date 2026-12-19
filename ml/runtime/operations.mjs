import {createHash} from 'node:crypto';

const outage=type=>type?.startsWith('No Power Supply-');
const section=x=>JSON.stringify([x.circle_name,x.division_name,x.sub_division_name,x.section_name]);
export function signals(op,x,type,now,history){
  const key=section(x);
  const peers=history.filter(p=>p.id!==x.complaint_id&&p.t<now&&p.t>=now-op.window&&section(p.x)===key);
  const similar=peers.filter(p=>now-p.t<=op.repeatSeconds&&p.type===type&&p.x.source===x.source&&
    p.x.segment_rural_urban===x.segment_rural_urban&&p.x.category===x.category);
  const local=outage(type)?peers.filter(p=>outage(p.type)).sort((a,b)=>a.t-b.t||a.id.localeCompare(b.id)):[];
  const threshold=op.sectionThresholds[key]??op.globalThreshold;
  const active=local.length+1>=threshold;
  const anchor=active?(local.find(p=>p.cluster)?.cluster??
    createHash('sha256').update(JSON.stringify([key,local[0].id])).digest('hex').slice(0,24)):null;
  return {repeat:similar.map(p=>p.id),members:active?local.map(p=>p.id):[],
    outage:{candidate:active,cluster_id:anchor,threshold,nearby_supply_reports:local.length,
      window_seconds:op.window,confirmed:false}};
}
export function draft(d,gate){
  const score=Math.min(d.type_probability,d.office_probability,d.subtype_probability);
  const blocks=[];
  if(d.explicit_emergency||d.action==='URGENT_HUMAN_REVIEW'||d.suggested_type==='Emergency')blocks.push('priority');
  if(d.explanation.routing_disagreement)blocks.push('route_conflict');
  if(d.unseen_values.length)blocks.push('unknown_input');
  if(d.duplicate.candidate||d.outage.candidate)blocks.push('related_reports');
  if(['WATCH','LIKELY_LATE'].includes(d.sla.status))blocks.push('deadline_risk');
  const eligible=blocks.length===0;
  if(d.emergency_probability>=gate.risk_ceiling)blocks.push('risk_ceiling');
  if(!gate.enabled)blocks.push('gate_closed');
  if(gate.threshold===null||score<gate.threshold)blocks.push('confidence');
  const approved=blocks.length===0;
  return {score,threshold:gate.threshold,eligible,blocks,
    routing_draft:approved?{type:d.suggested_type,subtype:d.suggested_subtype,office:d.suggested_office}:null};
}
