import {draft,signals} from './operations.mjs';
import {assess,validateContext} from './sla.mjs';
import {encode,predictTrees,sensitivities} from './trees.mjs';
import {urgent} from './policy.mjs';
// Training and the API share this feature map. No final status, ID, or resolution metadata.
export const fields = ['complaint_id','complaint_date','complaint_time','source','circle_name',
  'division_name','sub_division_name','section_name','segment_rural_urban','category'];
export const windowSeconds = 600;
export function timestamp(x) {
  return Date.parse(x.complaint_date+'T'+x.complaint_time+'+05:30')/1000;
}
export function validate(x,rules) {
  if (!x || typeof x!=='object' || Array.isArray(x)) return 'Expected a JSON object';
  const allowed = [...fields,'reported_emergency',...(rules?['sla_rule_id','sla_anchor_ist']:[])];
  if(Object.keys(x).some(k=>!allowed.includes(k))) return 'Unexpected field. Use intake fields only.';
  for (const k of fields) {
    if (typeof x[k]!=='string'||!x[k].trim()||x[k].trim()!==x[k]||x[k].length>160||/[\x00-\x1f]/.test(x[k]))
      return 'Missing or invalid '+k;
  }
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(x.complaint_id)) return 'Invalid complaint_id';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.complaint_date)||
      !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(x.complaint_time)||
      !Number.isFinite(timestamp(x))||new Date(x.complaint_date).toISOString().slice(0,10)!==x.complaint_date)
    return 'Invalid date or time (IST)';
  if (!['RURAL','URBAN'].includes(x.segment_rural_urban)) return 'Invalid rural/urban segment';
  if ('reported_emergency' in x && typeof x.reported_emergency!=='boolean') return 'Invalid emergency flag';
  if(rules)return validateContext(x,rules,timestamp(x));
}
export const sectionKey=x=>JSON.stringify([x.circle_name,x.division_name,x.sub_division_name,x.section_name]);
export function softmax(a,T=1) {
  const max=Math.max(...a), e=a.map(x=>Math.exp((x-max)/T)), total=e.reduce((u,v)=>u+v);
  return e.map(x=>x/total);
}
export function argmax(a) {
  let best=0;
  for(let j=1;j<a.length;j++) if(a[j]>a[best]) best=j;
  return best;
}

const logistic=z=>1/(1+Math.exp(-z));
const labelled=(keys,values)=>Object.fromEntries(keys.map((key,i)=>[key,values[i]]));

// The complaint classifier averages class probabilities across three fitted tree ensembles.
function pooled(model,row){
  const logits=model.pool.map(tree=>softmax(predictTrees(tree,row)));
  return model.classes.map((_,j)=>logits.reduce((sum,v)=>sum+v[j],0)/logits.length);
}
export function recommend(m,x,previous,{explain=true,history=[],links}={}){
  const row=encode(m.features,x,previous);
  const prob=pooled(m,row),best=argmax(prob),type=m.classes[best];
  const runner=argmax(prob.map((v,i)=>i===best?-1:v));
  const logits=v=>pooled(m,v).map(p=>Math.log(Math.max(p,1e-12)));
  const head=name=>predictTrees(m.heads[name],row);
  const officeProb=softmax(head('office')),office=argmax(officeProb);
  const sub=m.subtypes[best],subProb=softmax(predictTrees(sub.tree,row)),kind=argmax(subProb);
  const median=Math.max(0,Math.expm1(head('median')[0]));
  const upper=Math.max(median,Math.expm1(head('upper')[0]));
  const risk=logistic(head('emergency')[0]),explicit=x.reported_emergency===true;
  const alert=urgent(explicit,type,risk,m.policy);
  const now=timestamp(x);
  const related=signals(m.operations,x,type,now,history);
  if(links)Object.assign(links,related);
  const d={
    action:alert?'URGENT_HUMAN_REVIEW':'OFFICER_REVIEW',requires_human:true,
    emergency_probability:risk,priority_threshold:m.policy.threshold,explicit_emergency:explicit,
    resolution_hours:median,resolution_p90_hours:upper,
    sla:assess(m.rules,x,type,now,median,upper,logistic(head('billing')[0])),
    suggested_type:type,suggested_office:m.offices[office],suggested_subtype:sub.classes[kind],
    type_probability:prob[best],office_probability:officeProb[office],subtype_probability:subProb[kind],
    probabilities:labelled(m.classes,prob),office_probabilities:labelled(m.offices,officeProb),
    conditional_subtype_probabilities:labelled(sub.classes,subProb),
    prior_section_complaints_10m:previous,model_version:m.version,
    unseen_values:Object.keys(m.features.vocab).filter(k=>!m.features.vocab[k].includes(x[k])),
    explanation:{
      priority_reason:explicit?'Explicit hazard report':type==='Emergency'?'Predicted emergency':
        alert?'Emergency probability above review threshold':'Standard human review',
      reason:explicit?'Reported hazards always require review.':
        'The routing model suggests '+m.offices[office]+'. The usual simulated route for '+type+' is '+m.offices[m.routes[best]]+'.',
      most_probable_type:type,compared_with:m.classes[runner],routing_disagreement:office!==m.routes[best],
      strongest_contributions:explain?sensitivities(m,row,logits(row),best,runner,logits):[]
    },
    outage:related.outage,
    duplicate:{candidate:related.repeat.length>0,matches:related.repeat.length,
      window_seconds:m.operations.repeatSeconds,confirmed:false}
  };
  d.automation=draft(d,m.operations.gate);
  return d;
}
