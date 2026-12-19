import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {service} from '../src/server.mjs';
import {roles,isReport,desks} from '../web/roles.mjs';
import {loadArtifact} from '../ml/runtime/artifact.mjs';
import {evaluate} from '../ml/evaluation/evaluate.mjs';

test('100 synthetic complaints, distinct IDs, no outcome fields in the model input',()=>{
  const {model,report,cases}=loadArtifact();
  assert.equal(cases.length,100);
  assert.equal(model.synthetic,true);
  assert.equal(new Set(cases.map(r=>r.intake.complaint_id)).size,100);
  for(const {intake:x,expected:y} of cases){
    assert.match(x.complaint_id,/^DEMO-\d{3}$/);
    assert.match(x.section_name,/^Demo Section /);
    assert(model.classes.includes(y.type)&&model.offices.includes(y.office));
    assert(Number.isFinite(y.hours)&&y.hours>=0);
  }
  assert.equal(report.validation.rows,100);
  const change=structuredClone(cases);
  for(const c of change)c.expected.hours+=1000;
  const v=evaluate(model,change);
  assert.deepEqual(v.type,report.validation.type);
  assert(v.time.mae_hours>report.validation.time.mae_hours);
});

async function session(t){
  const app=await service();
  t.after(()=>app.close());
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const base='http://127.0.0.1:'+app.server.address().port;
  async function desk(role){
    const headers={'x-omnify':'console','content-type':'application/json'};
    async function request(path,value){
      const response=await fetch(base+'/api/v1/'+path,{method:value?'POST':'GET',headers,body:value&&JSON.stringify(value)});
      const json=await response.json();
      assert(response.ok,[role,path,response.status,json.error].join(' '));
      if(path==='session')headers.cookie=response.headers.get('set-cookie').split(';')[0];
      return json;
    }
    const user=await request('session',{role,employeeId:'TPCODL-10427',password:'123'});
    assert.equal(user.role,role);
    return request;
  }
  return {base,desk};
}
test('all 14 roles can open their own desk and share the 100 seed cases',async t=>{
  const {base,desk}=await session(t);
  const health=await (await fetch(base+'/health')).json();
  assert.equal(health.initialCases,100);assert(health.synthetic);
  assert.equal(Object.keys(roles).length,14);
  for(const role of Object.keys(roles)){
    const get=await desk(role);
    const w=await get('work?'+(isReport(role,'desk')?'report=desk':'filter='+desks[role].first));
    if(role==='ceo'||role==='care')assert.equal(w.totals.all,100);
    if(role==='ceo')assert.equal(w.items.length,0);
  }
  const care=await desk('care'),{items}=await care('complaints?limit=100');
  assert.equal(items.length,100);
  assert(items.every(r=>r.id.startsWith('DEMO-')&&!('expected' in r.payload)));
  assert.equal(new Set(items.map(r=>r.decision.suggested_office)).size,3);
  for(const key of ['outage','repeat','urgent','draft','sla']){
    assert((await care('complaints?signal='+key)).items.length>0,key);
  }
  const sample=items[0].payload;
  const preview=await care('decisions/evaluate',{...sample,complaint_id:'DEMO-NEW',reported_emergency:true});
  assert.equal(preview.decision.action,'URGENT_HUMAN_REVIEW');
  assert.equal(preview.decision.automation.routing_draft,null);
  assert.equal((await care('complaints?limit=100')).items.length,100);
});

test('the walkthrough hands DEMO-008 to Billing and resets on restart',async t=>{
  const run=await session(t);
  const care=await run.desk('care'),path='complaints/DEMO-008';
  const item=await care(path);
  assert.equal(item.payload.division_name,'Demo Division 02');
  assert.equal(item.decision.suggested_office,'Billing Group');
  await care(path+'/review',{action:'accept',revision:item.revision,reason:'Check the simulated bill.'});
  const billing=await run.desk('billing');
  const assigned=await billing(path);
  assert.equal(assigned.owner,'billing');
  assert.equal(assigned.feedback.posting,'care');
  await billing(path+'/work',{action:'start',revision:assigned.revision,note:'Checking the demo charge.'});
  assert.equal((await care(path)).stage,'working');
  const fresh=await (await session(t)).desk('care');
  const original=await fresh(path);
  assert.equal(original.stage,'open');
  assert.equal(original.events.length,0);
  assert.equal(original.feedback,null);
});

test('hosted demo accepts its HTTPS origin only and sets a secure cookie',async t=>{
  const {request}=await import('node:http');
  const publicHost='omnify-demo.example.org';
  const app=await service({publicHost});
  t.after(()=>app.close());
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const send=(host,origin)=>new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port:app.server.address().port,method:'POST',
      path:'/api/v1/session',headers:{host,'x-omnify':'console','content-type':'application/json',...(origin?{origin}:{})}},
      res=>{res.resume();resolve(res)});
    req.on('error',reject);
    req.end(JSON.stringify({employeeId:'TPCODL-10427',password:'123',role:'care'}));
  });
  const origin='https://'+publicHost;
  for(const other of [undefined,'http://'+publicHost,'https://other.example.org']){
    assert.equal((await send(publicHost,other)).statusCode,403);
  }
  assert.equal((await send('localhost',origin)).statusCode,403);
  const r=await send(publicHost,origin);
  assert.equal(r.statusCode,200);
  assert.match(r.headers['set-cookie'][0],/HttpOnly; SameSite=Strict;.*; Secure/);
});
