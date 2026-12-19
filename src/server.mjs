import {act,board,caseFile,readCase,reviewed,runTimers} from './workflow.mjs';
import {consoleHandler,overview} from './console.mjs';
import {earlier,link,clusters,related} from './related.mjs';
import http from 'node:http';
import {loadArtifact} from '../ml/runtime/artifact.mjs';
import {queue,detail} from './queue.mjs';
import {isDeepStrictEqual} from 'node:util';
import {openDB} from './database.mjs';
import {sectionKey,windowSeconds,timestamp,validate,recommend} from '../ml/runtime/model.mjs';

process.umask(0o077);
export const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
export const send=(res,status,body)=>{
  const content=JSON.stringify(body);
  res.writeHead(status,{'Content-Length':Buffer.byteLength(content),'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff'});
  res.end(content);
};
export async function readBody(req){
  if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')fail(415,'Expected application/json');
  if(Number(req.headers['content-length'])>16384)fail(413,'Request too large');
  let size=0,parts=[];
  for await(const part of req){size+=part.length;if(size>16384)fail(413,'Request too large');parts.push(part)}
  try{return JSON.parse(Buffer.concat(parts).toString('utf8'))}catch{fail(400,'Invalid JSON')}
}
async function decide(tx,m,x,preview,user) {
  const error=validate(x,m.rules);
  if(error)fail(422,error);
  if(!Object.hasOwn(m.operations.sectionThresholds,sectionKey(x))||
      !['source','category'].every(k=>m.features.vocab[k].includes(x[k])))fail(422,'Use a fictional service area and demo options.');
  const key=sectionKey(x), when=timestamp(x);
  if(!preview) {
    const existing=(await tx.query(detail+' WHERE id=$1',[x.complaint_id])).rows[0];
    if(existing){
      if(!isDeepStrictEqual(existing.payload,x))fail(409,'That complaint ID already has different intake data');
      if(!user.permissions.includes('read'))return [200,{id:existing.id,decision:existing.decision}];
      return [200,existing];
    }
  }
  const history=await earlier(tx,key,when-windowSeconds,when,x.complaint_id);
  const prior=history.length;
  const links={};
  const decision=recommend(m,x,prior,{history,links});
  if(preview)return [200,{id:x.complaint_id,decision}];
  await tx.query(`INSERT INTO gs_complaints(id,payload,section_key,occurred_at,decision,model_version,submitted_by)
    VALUES($1,$2::text::jsonb,$3,to_timestamp($4),$5::text::jsonb,$6,$7)`,
    [x.complaint_id,JSON.stringify(x),key,when,JSON.stringify(decision),m.version,user.id]);
  await link(tx,x.complaint_id,links);
  if(user.territory){
    await tx.query(`INSERT INTO gs_work(complaint_id,revision,state) VALUES($1,0,'{}')`,[x.complaint_id]);
    await tx.query(`INSERT INTO gs_events(complaint_id,revision,actor,posting,action,label,note)
      VALUES($1,0,$2,$3,'intake','Complaint registered',$4)`,[x.complaint_id,user.id,user.role,x.source]);
  }
  if(!user.permissions.includes('read'))return [201,{id:x.complaint_id,decision}];
  return [201,(await tx.query(detail+' WHERE id=$1',[x.complaint_id])).rows[0]];
}
async function review(db,id,x,m,user) {
  if(x && 'officer' in Object(x)&&x.officer!==user.id)fail(403,'Officer identity is bound to the authenticated account');
  if(!x||!['accept','override'].includes(x.action)||typeof x.reason!=='string'||!x.reason.trim()||x.reason.length>1000||x.reason.includes('\0'))
    fail(422,'Provide action (accept or override) and reason');
  return db.transaction(async tx=>{
    const record=await readCase(tx,id,user,fail,true);
    if(user.territory&&x.revision!==undefined&&x.revision!==record.revision)fail(409,'Case updated. Check the latest changes.');
    if(record.stage==='closed')fail(409,'Reopen this case before reviewing.');
    if(!record)fail(404,'Unknown complaint');
    const override=x.action==='override';
    if(override&&(!m.classes.includes(x.type)||!m.offices.includes(x.office)))
      fail(422,'Override requires a known type and office');
    const isExplicit=record.decision.explicit_emergency;
    if(isExplicit && x.hazard_acknowledged!==true)fail(422,'Explicit hazard requires acknowledgement of the emergency procedure');
    if(!override && isExplicit && record.decision.suggested_type!=='Emergency')
      fail(422,'An explicit hazard conflicts with the prediction. Review and correct the type.');
    if(override && isExplicit && x.type!=='Emergency')fail(422,'An explicit hazard cannot be downgraded');
    const feedback={action:x.action,officer:user.id,reason:x.reason,
      type:override?x.type:record.decision.suggested_type,office:override?x.office:record.decision.suggested_office};
    if('subtype' in x){
      if(!m.operations||record.model_version!==m.version)fail(422,'Use the original model version for subtype or training feedback');
      const subtype=x.subtype??(override?null:record.decision.suggested_subtype);
      const labels=m.operations.subtypes.find(h=>h.parent===feedback.type)?.classes;
      if(!labels?.includes(subtype))fail(422,'Select a subtype under the reviewed type');
      if(!override&&subtype!==record.decision.suggested_subtype)fail(422,'Use override to correct a subtype');
      feedback.subtype=subtype;
    }
    if(isExplicit)feedback.hazard_acknowledged=true;
    if(user.territory)feedback.posting=user.role;
    if((record.stage!=='open'||record.supervisor)&&feedback.type==='Emergency'&&!record.urgent)
      fail(409,'Flag this case for safety review before reclassifying.');
    const result=await tx.query(`INSERT INTO gs_reviews(complaint_id,feedback)
      VALUES($1,$2::text::jsonb) ON CONFLICT DO NOTHING RETURNING complaint_id`,[id,JSON.stringify(feedback)]);
    if(!result.rows.length)fail(409,'Already reviewed');
    if(user.territory)await reviewed(tx,record,user,feedback);
    return (await tx.query(detail+' WHERE id=$1',[id])).rows[0];
  });
}
export async function service({seed=true,publicHost,native=false}={}){
  if(publicHost!==undefined&&(!/^(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}$/.test(publicHost)||publicHost.length>253))
    throw Error('Expected one public HTTPS hostname');
  const {model,report,version,cases}=loadArtifact();
  const db=await openDB({native});
  let ui;
  try {
    ui=consoleHandler({readBody,send,fail,model,db,publicHost});
    // Send only the synthetic intake fields through the same path as new tickets.
    if(seed)await db.transaction(async tx=>{
      for(const {intake} of cases) {
        const [status]=await decide(tx,model,intake,false,{id:'demo-seed',permissions:['submit']});
        if(status!==201)throw Error('Duplicate synthetic input');
      }
    });
  } catch(error){await db.close();throw error}
  let revision=0,sweep;
  const changed=()=>{revision++};
  const timer=setInterval(()=>{
    if(!sweep)sweep=runTimers(db,fail,changed).catch(e=>console.error('Workflow timer',e.message)).finally(()=>sweep=null);
  },10000);
  const server=http.createServer(async(req,res)=>{
    try{
      const path=req.url.split('?')[0],method=req.method;
      if(method==='GET'&&path==='/health'){
        await db.query('SELECT 1');
        return send(res,200,{status:'ok',synthetic:true,initialCases:seed?cases.length:0,database:db.kind,model_version:version});
      }
      const user=await ui(req,res,path);
      if(res.writableEnded)return;
      if(!user)fail(401,'Sign in to continue');
      if(user.territory){
        if(method==='GET'&&path==='/api/v1/changes')return send(res,200,{revision});
        if(method==='GET'&&path==='/api/v1/work')return send(res,200,await board(db,user,new URLSearchParams(req.url.split('?')[1]),fail));
        if(user.role==='ceo'&&['/api/v1/complaints','/api/v1/clusters','/api/v1/model'].includes(path))
          fail(403,'Use the executive reports or decisions inbox');
        const work=path.match(/^\/api\/v1\/complaints\/([\w-]+)\/work$/);
        if(work&&method==='POST'){
          const result=await act(db,work[1],await readBody(req),user,fail);
          changed();return send(res,200,result);
        }
      }
      const permission=method==='GET'?'read':path.endsWith('/review')?'review':'submit';
      if(!user.permissions.includes(permission))fail(403,'Insufficient permission');
      if(method==='GET'&&path==='/api/v1/overview')return send(res,200,await overview(db,{...user,aggregate:true}));
      if(method==='GET'&&path==='/api/v1/model')return send(res,200,{...report,policy:model.policy,
        classes:model.classes,offices:model.offices,response_rules:model.rules,
        subtypes:model.operations?.subtypes.map(({parent,classes})=>({parent,classes}))});
      if(method==='POST'&&['/api/v1/complaints','/api/v1/decisions/evaluate'].includes(path)){
        const x=await readBody(req);
        const [status,value]=await db.transaction(tx=>decide(tx,model,x,path.endsWith('evaluate'),user));
        if(status===201){changed()}
        return send(res,status,value);
      }
      if(method==='GET'&&path==='/api/v1/complaints'){
        return send(res,200,await queue(db,new URLSearchParams(req.url.split('?')[1]),fail,user));
      }
      if(method==='GET'&&path==='/api/v1/clusters')
        return send(res,200,await clusters(db,new URLSearchParams(req.url.split('?')[1]),fail,user));
      const relatedId=path.match(/^\/api\/v1\/complaints\/([\w-]+)\/related$/);
      if(method==='GET'&&relatedId)return send(res,200,await related(db,relatedId[1],fail,user));
      const match=path.match(/^\/api\/v1\/complaints\/([\w-]+)(\/review)?$/);
      if(match && match[2] && method==='POST'){
        const result=await review(db,match[1],await readBody(req),model,user);
        changed();return send(res,201,result);
      }
      if(match && !match[2] && method==='GET'){
        if(user.territory)return send(res,200,await caseFile(db,match[1],user,fail));
        const record=(await db.query(detail+' WHERE id=$1',[match[1]])).rows[0];
        if(!record)fail(404,'Unknown complaint');
        return send(res,200,record);
      }
      fail(404,'Unknown endpoint');
    }catch(e){
      if(['55P03','57014','40001','40P01','CONNECTION_CLOSED','CONNECT_TIMEOUT','ECONNREFUSED'].includes(e.code))
        return send(res,503,{error:'Database unavailable or busy. Retry with the original ID.'});
      if(!e.status)console.error('API failure',e.name,e.code??'unexpected');
      send(res,e.status??500,{error:e.status?e.message:'Request failed'});
    }
  });
  server.requestTimeout=15000;
  server.headersTimeout=10000;
  return {server,close:async()=>{
    clearInterval(timer);await sweep;
    await new Promise(resolve=>server.close(resolve));await db.close();
  }};
}
