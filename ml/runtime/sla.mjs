// Illustrative time limits for fictional cases only. No live utility calls.
const applicable=(r,x)=>!r.segment||r.segment===x.segment_rural_urban;
export function validateContext(x,rules,registered){
  if(!Object.hasOwn(x,'sla_rule_id')&&!Object.hasOwn(x,'sla_anchor_ist'))return;
  const r=rules.find(v=>v.id===x.sla_rule_id);
  if(!r||!applicable(r,x))return 'Unknown rule or incompatible rural/urban segment';
  if(Object.hasOwn(x,'sla_anchor_ist')){
    const a=x.sla_anchor_ist;
    if(r.anchor==='registration'||typeof a!=='string'||!/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(a)
      ||!Number.isFinite(Date.parse(a+'Z'))||new Date(a+'Z').toISOString().slice(0,19)!==a
      ||Date.parse(a+'+05:30')<registered*1000)return 'Invalid rule event time (local IST)';
  }
}
export function assess(rules,x,type,registered,median,upper,billingRisk){
  const selected=x.sla_rule_id;
  const family=type==='Billing Matters'?'billing':type==='Supply Issues'?'voltage':
      type==='Meter Management'?'meter':type.startsWith('No Power Supply-')?'outage':null;
  const possible=rules.filter(r=>r.family===family&&applicable(r,x));
  const rule=selected?rules.find(r=>r.id===selected&&applicable(r,x)):
      family==='billing'&&possible.length===1?possible[0]:undefined;
  const info={basis:selected?'provided_context':rule?'predicted_billing':'insufficient_context',
    rule_id:rule?.id??null,candidate_rules:possible.map(r=>r.id),due_at:null,period:rule?.period??null,
    predicted_breach:null,requires_confirmation:true};
  if(!rule)return {...info,status:possible.length?'NEEDS_RULE':'NO_MATCH',
    scenarios:possible.filter(r=>r.anchor==='registration'&&r.hours!==null)
      .map(r=>({rule_id:r.id,hours:r.hours,median_exceeds_period:median>r.hours}))};
  if(rule.hours===null)return {...info,status:'NEEDS_WORKING_CALENDAR',anchor:rule.anchor};
  if(rule.anchor!=='registration'&&!x.sla_anchor_ist)return {...info,status:'NEEDS_EVENT',anchor:rule.anchor};
  const start=rule.anchor==='registration'?registered*1000:Date.parse(x.sla_anchor_ist+'+05:30');
  const due=start+rule.hours*3600000, hours=(due-registered*1000)/3600000;
  const billing=rule.id==='bill'&&Number.isFinite(billingRisk);
  const predicted=median>hours||(billing&&billingRisk>0.5);
  return {...info,median_exceeds_period:median>hours,
    ...(billing?{billing_breach_probability:billingRisk}:{}),due_at:new Date(due).toISOString(),hours_from_registration:hours,
    status:predicted?'LIKELY_LATE':upper>hours?'WATCH':'WITHIN_ESTIMATE',
    predicted_breach:predicted};
}
