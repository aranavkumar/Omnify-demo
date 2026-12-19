import {recommend,sectionKey,timestamp,windowSeconds} from '../runtime/model.mjs';
import {score} from './metrics.mjs';

// Score only after inference. Fictional outcomes are never sent to the prediction function.
export function evaluate(model,cases){
  const recent=new Map();
  const decisions=cases.map(({intake:x})=>{
    const key=sectionKey(x),t=timestamp(x),q=recent.get(key)??[];
    const history=q.filter(p=>p.t<t&&p.t>=t-windowSeconds);
    const d=recommend(model,x,history.length,{explain:false,history});
    q.push({x,t,id:x.complaint_id,type:d.suggested_type,cluster:d.outage.cluster_id});
    recent.set(key,q);
    return d;
  });
  const rows=cases.length;
  const metric=(field,labels)=>score(labels,cases.map(r=>labels.indexOf(r.expected[field])),
    decisions.map(d=>labels.indexOf(d['suggested_'+field])));
  let hits=0,flagged=0,positives=0,error=0,n=0,correct=0;
  for(const [i,d] of decisions.entries()){
    const y=cases[i].expected;
    const hazard=y.type==='Emergency',alert=d.action==='URGENT_HUMAN_REVIEW';
    hits+=Number(hazard&&alert);flagged+=Number(alert);positives+=Number(hazard);
    error+=Math.abs(d.resolution_hours-y.hours);
    const draft=d.automation.routing_draft;
    if(draft){
      n++;
      correct+=Number(draft.type===y.type&&draft.office===y.office&&draft.subtype===y.subtype);
    }
  }
  return {rows,type:metric('type',model.classes),office:metric('office',model.offices),
    subtype:metric('subtype',model.subtypes.flatMap(s=>s.classes)),
    actualDrafts:n,automation:{n,accuracy:correct/(n||1),coverage:n/rows},
    priority:{hits,flagged,positives,false_alerts:flagged-hits,recall:hits/(positives||1),precision:hits/(flagged||1)},
    time:{rows,mae_hours:error/rows}};
}
