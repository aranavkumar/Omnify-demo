import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {sample} from './support.mjs';
import {openDB} from '../src/database.mjs';
import {sectionKey} from '../ml/runtime/model.mjs';
import {act,board,caseFile,runTimers,posting,actions} from '../src/workflow.mjs';
import {roles,fields} from '../web/roles.mjs';
import {service} from '../src/server.mjs';

const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const paths=[fields.map(k=>sample[k]),['Elsewhere','Other division','Other subdivision','Other section']];
async function fixture(t){
  const db=await openDB({dir:'memory://'});t.after(()=>db.close());
  for(const [id,path,office] of [['p',0,'Section Office'],['q',1,'Section Office'],['b',0,'Billing Group'],['m',0,'Meter Management Group']]){
    const x={...sample,...Object.fromEntries(fields.map((k,i)=>[k,paths[path][i]])),complaint_id:id};
    await db.query(`INSERT INTO gs_complaints(id,payload,section_key,occurred_at,decision,model_version)
      VALUES($1,$2::text::jsonb,$3,now(),$4::text::jsonb,'test')`,[id,JSON.stringify(x),sectionKey(x),JSON.stringify({suggested_type:'Supply Issues',suggested_office:office,action:'REVIEW',explicit_emergency:false})]);
  }
  const user=(role,area=0)=>({id:'test',...posting(role,area,paths)});
  const move=(id,role,revision,action,props={})=>act(db,id,{action,revision,note:'verified',...props},user(role),fail);
  const get=(id,role,area=0)=>caseFile(db,id,user(role,area),fail);
  const list=(role,query)=>board(db,user(role),new URLSearchParams(query),fail);
  return {db,move,get,list};
}
test('separate territorial and functional desks, including aggregate and search restrictions',async t=>{
  const {get,list}=await fixture(t);
  const expected={care:4,je:1,line:0,billing:1,meter:1,safety:0,regulatory:4,sdo:1,division:3,circle:3,operations:2,commercial:2,ceo:4,sales:2};
  for(const role of Object.keys(roles)){
    const r=await list(role);assert.equal(r.totals.all,expected[role],role);
    assert.equal(r.groups.reduce((n,g)=>n+g.total,0),expected[role]);
  }
  assert.equal((await list('je','q=Elsewhere')).matches,0);
  await assert.rejects(get('q','je'),{status:404});
  assert.equal((await get('q','je',1)).id,'q');
  assert.equal(posting('bogus',0,paths),null);assert.equal(posting('je',3,paths),null);
});
test('field assignment, concurrent edits, escalation acknowledgement, direction, verification and reopening',async t=>{
  const {get,move,list}=await fixture(t);
  await assert.rejects(move('p','ceo',0,'send-line'),{status:404});
  await assert.rejects(move('p','line',0,'start'),{status:404});
  await move('p','je',0,'send-line');
  assert.equal((await list('line')).totals.assigned,1);
  await move('p','line',1,'start');
  await assert.rejects(move('p','line',1,'resolve'),{status:409});
  await move('p','je',2,'escalate');
  assert.equal((await list('sdo','filter=incoming')).matches,1);
  await move('p','sdo',3,'ack');
  await move('p','line',4,'resolve');
  await assert.rejects(move('p','je',5,'close'),{status:403});
  await move('p','sdo',5,'respond');
  await move('p','je',6,'close');
  assert.equal((await get('p','care')).stage,'closed');
  await assert.rejects(get('p','ceo'),{status:404});
  assert.equal((await get('p','care')).events.length,7);
  await move('p','care',7,'reopen');
  assert.equal((await get('p','line')).stage,'assigned');
});
test('meter transfer, safety acknowledgement and owner sign-off are distinct',async t=>{
  const {move,get,list}=await fixture(t);
  await move('b','billing',0,'send-meter');
  await assert.rejects(get('b','billing'),{status:404});
  assert.equal((await list('meter')).totals.all,2);
  await move('b','meter',1,'alert');
  await move('b','meter',2,'start');await move('b','meter',3,'resolve');
  await assert.rejects(move('b','sales',4,'close'),{status:403});
  await move('b','safety',4,'ackSafety');await move('b','safety',5,'checkSafety');
  await move('b','sales',6,'close');
  assert.equal((await list('commercial')).totals.closed,1);
});
test('a due timer escalates once without reassigning work and follows the chain',async t=>{
  const {db,get,move}=await fixture(t);let count=0;
  await move('p','je',0,'deadline',{due:new Date(Date.now()+300000).toISOString()});
  await db.query("UPDATE gs_work SET followup_at=now()-interval '1 minute'");
  for(let i=0;i<2;i++)await runTimers(db,fail,()=>count++);
  assert.equal(count,1);
  assert.equal((await get('p','sdo')).supervisor,'sdo');
  await move('p','sdo',2,'escalate');
  const c=await get('p','division');
  assert.equal(c.supervisor,'division');assert.equal(c.owner,'je');
  assert.ok(!actions(c,'je').some(([a])=>a==='escalate'));
});
test('two browser tabs keep separate cookies and see committed changes across endpoints',async t=>{
  const app=await service({seed:false});
  t.after(()=>app.close());app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const base='http://127.0.0.1:'+app.server.address().port+'/api/v1/';
  let cookies=[];
  const req=(slot,path,x,method=x?'POST':'GET')=>fetch(base+path,{headers:{'x-gs-tab':slot.repeat(24),'x-omnify':'console','content-type':'application/json',cookie:cookies.join('; ')},method,body:x&&JSON.stringify(x)});
  const json=async(...args)=>{const r=await req(...args);const body=await r.json();assert.ok(r.ok,JSON.stringify(body));return body};
  for(const [slot,role] of [['a','care'],['b','je'],['c','line'],['d','ceo']]){
    const r=await req(slot,'session',{employeeId:'TPCODL-10427',password:'123',role});assert.equal(r.status,200);
    cookies.push(r.headers.get('set-cookie').split(';')[0]);
  }
  const cat=await json('a','catalog');
  const x={...sample,...Object.fromEntries(fields.map((k,i)=>[k,cat.paths[0][i]])),source:'Fuse Call Centre',category:'Domestic',reported_emergency:true};
  await json('a','complaints',x);
  assert.equal((await json('c','complaints')).items.length,0);
  assert.equal((await json('d','work?report=desk')).totals.all,1);
  assert.equal((await json('d','overview')).series[0].total,1);
  assert.equal((await req('d','complaints')).status,403);
  assert.equal((await req('d','complaints/case-1')).status,404);
  assert.equal((await req('d','complaints/case-1/related')).status,404);
  assert.equal((await req('d','work?filter=all')).status,403);
  assert.equal((await req('c','complaints/case-1/related')).status,404);
  assert.equal((await req('c','complaints/case-1/review',{})).status,403);
  await json('b','complaints/case-1/work',{revision:0,action:'send-line',note:'check'});
  assert.equal((await json('c','work')).totals.assigned,1);
  assert.equal((await json('a','complaints/case-1')).events[0].posting,'je');
  assert.equal((await json('a','changes')).revision,2);
  await json('b','posting',{area:1});
  assert.equal((await json('b','overview')).series.length,0);
  assert.equal((await req('b','complaints/case-1')).status,404);
  assert.equal((await req('b','complaints/case-1/review',{action:'accept',reason:'outside'})).status,404);
  await json('b','session',null,'DELETE');
  assert.equal((await req('b','work')).status,401);
  assert.equal((await json('a','session')).role,'care');
});
test('oversight follows the commercial chain, preserves the office and records regulatory findings',async t=>{
  const {get,move,list}=await fixture(t);
  await move('b','regulatory',0,'audit');
  const chain=['billing','sales','division','circle','commercial','ceo'];
  for(const [i,role] of chain.slice(0,-1).entries()){
    await move('b',role,i+1,'escalate');
    assert.equal((await list(chain[i+1],'filter=incoming')).matches,1);
    assert.equal((await get('b',chain[i+1])).owner,'billing');
  }
  await assert.rejects(move('b','ceo',6,'escalate'),{status:403});
  await move('b','ceo',6,'ack');
  await move('b','ceo',7,'respond');
  assert.equal((await get('b','billing')).supervisor,null);
  assert.equal((await list('operations','filter=escalated')).matches,0);
});

test('company reporting is aggregate only and executive access ends with the decision',async t=>{
  const {get,list,move}=await fixture(t);
  const report=await list('ceo','report=desk');
  assert.equal(report.totals.all,4);
  assert.equal(report.totals.active,4);
  assert.deepEqual(report.items,[]);
  assert.deepEqual(report.feed,[]);
  assert.deepEqual((await list('ceo','report=capacity')).groups.map(x=>x.bucket).sort(),['billing','je','meter']);
  await assert.rejects(list('ceo','q=p'),{status:403});
  await assert.rejects(list('ceo','filter=all'),{status:403});
  await assert.rejects(list('care','report=desk'),{status:403});
  await assert.rejects(get('b','ceo'),{status:404});
  for(const [i,role] of ['billing','sales','division','circle','commercial'].entries())
    await move('b',role,i,'escalate');
  assert.equal((await list('ceo','report=desk')).totals.incoming,1);
  const due=await list('ceo','filter=incoming');
  assert.deepEqual(due.items.map(c=>c.id),['b']);
  assert.ok(due.feed.every(item=>item.id==='b'));
  await move('b','ceo',5,'ack');await move('b','ceo',6,'respond');
  await assert.rejects(get('b','ceo'),{status:404});
  assert.equal((await list('ceo','filter=incoming')).matches,0);
  assert.equal((await list('ceo','report=desk')).totals.all,4);
});

test('role filters reflect reassignment, safety, verification and recorded findings',async t=>{
  const {list,move}=await fixture(t);
  assert.equal((await list('je','filter=dispatch')).matches,1);
  await move('p','je',0,'send-line');
  assert.equal((await list('je','filter=dispatch')).matches,0);
  assert.equal((await list('line','filter=todo')).matches,1);
  assert.equal((await list('operations','report=regions')).groups.find(g=>g.bucket===paths[0][0]).field,1);
  await move('p','line',1,'start');await move('p','line',2,'resolve');
  assert.equal((await list('je','filter=verifyField')).matches,1);
  await move('p','je',3,'close');
  assert.equal((await list('ceo','report=regions')).totals.closed,1);
  assert.equal((await list('operations','report=desk')).totals.field,0);
  await move('m','meter',0,'alert');
  assert.equal((await list('safety','filter=unseen')).matches,1);
  assert.equal((await list('safety')).priority[0].id,'m');
  await move('m','safety',1,'ackSafety');
  assert.equal((await list('safety','filter=checking')).matches,1);
  await move('m','safety',2,'checkSafety');
  assert.equal((await list('safety','filter=checked')).matches,1);
  await move('m','regulatory',3,'audit');
  assert.equal((await list('regulatory','filter=audited')).matches,1);
});

test('all officer menus, reports and queues render with their own scope',async t=>{
  const {list}=await fixture(t);
  const {menuFor,desks,isReport,groups}=await import('../web/roles.mjs');
  const {officerNav,workPage,workflowView,firstFilter}=await import('../web/desk.mjs');
  const unique=new Set();
  assert.deepEqual(groups.flatMap(([,r])=>r).sort(),Object.keys(roles).sort());
  for(const role of Object.keys(roles)){
    const menu=menuFor(role);
    assert.equal(menu.length,new Set(menu.map(([id])=>id)).size);
    unique.add(officerNav(role,(_,label)=>label));
    const user=posting(role,0,paths);
    for(const [view] of menu){
      if(!workflowView(view))continue;
      const report=isReport(role,view);
      const q=report?{report:view}:{filter:firstFilter(role,view)};
      const data=await list(role,q);
      const html=workPage(user,{paths},data,q,()=>'',view);
      assert.doesNotMatch(html,/undefined|NaN|Invalid Date/,role+' '+view);
      if(report){
        assert.match(html,/id="ranking"/);
        assert.doesNotMatch(html,/data-open=|id="worklist"|data-act="case:/);
        assert.equal(data.items.length+data.feed.length,0);
      }else assert.match(html,/id="worklist"/);
    }
    assert.ok(desks[role].cards.length===4);
  }
  assert.equal(unique.size,Object.keys(roles).length);
});
