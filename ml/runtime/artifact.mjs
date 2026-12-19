import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {validTrees} from './trees.mjs';
import {sectionKey,timestamp,validate} from './model.mjs';
import {evaluate} from '../evaluation/evaluate.mjs';

function read(relative){
  return JSON.parse(readFileSync(new URL(relative,import.meta.url),'utf8'));
}
// These examples are for the workflow demonstration only. They are not regulatory rules.
const rule=(id,family,hours,description)=>({
  id,family,hours,anchor:'registration',period:hours+' h',description:'Demo · '+description
});
export function loadArtifact(){
  const model=read('../synthetic.json'),cases=read('../../data/complaints.json');
  assert.equal(model.synthetic,true);
  assert.deepEqual(model.pool.map(p=>p.kind),['catboost','lightgbm','xgboost']);
  function check(tree,n){
    assert(validTrees({ensemble:tree,features:model.features,classes:Array(n)}),'Invalid synthetic model');
  }
  for(const component of model.pool)check(component,model.classes.length);
  for(const [key,tree] of Object.entries(model.heads))check(tree,key==='office'?model.offices.length:1);
  for(const sub of model.subtypes)check(sub.tree,sub.classes.length);
  model.version='demo-'+createHash('sha256').update(JSON.stringify(model)).digest('hex').slice(0,12);
  model.rules=[rule('bill','billing',36,'Billing investigation'),rule('supply','outage',6,'Supply interruption'),
    rule('meter','meter',48,'Meter inspection'),rule('voltage','voltage',12,'Voltage check')];
  // Demonstration settings. A draft never dispatches or closes a case.
  model.policy={threshold:.23};
  model.operations={subtypes:model.subtypes,window:600,repeatSeconds:180,globalThreshold:3,
    sectionThresholds:Object.fromEntries(model.paths.map(p=>[JSON.stringify(p),3])),
    gate:{enabled:true,threshold:.62,risk_ceiling:.10}};
  assert.equal(cases.length,100);
  let prev=-Infinity;
  for(const [i,{intake:x}] of cases.entries()){
    assert.equal(x.complaint_id,'DEMO-'+String(i+1).padStart(3,'0'));
    assert(!validate(x,model.rules));
    assert(Object.hasOwn(model.operations.sectionThresholds,sectionKey(x)));
    assert(timestamp(x)>=prev);
    prev=timestamp(x);
  }
  const report={version:model.version,synthetic:true,validation:evaluate(model,cases)};
  return {model,version:model.version,cases,report};
}
