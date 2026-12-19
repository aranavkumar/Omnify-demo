import {posting,scope} from './workflow.mjs';
import {employeeLogin} from './auth.mjs';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {basename} from 'node:path';

const staticFiles={
  '/':['../web/index.html','text/html; charset=utf-8'],
  '/login':['../web/index.html','text/html; charset=utf-8'],
  '/grid':['../web/index.html','text/html; charset=utf-8'],
  '/console':['../web/console.html','text/html; charset=utf-8'],
  '/portal.mjs':['../web/portal.mjs','text/javascript'],
  '/grid.mjs':['../web/grid.mjs','text/javascript'],
  '/portal.css':['../web/portal.css','text/css'],
  '/roles.mjs':['../web/roles.mjs','text/javascript'],
  '/desk.mjs':['../web/desk.mjs','text/javascript'],
  '/desk.css':['../web/desk.css','text/css'],
  '/app.css':['../web/app.css','text/css'],
  '/app.mjs':['../web/app.mjs','text/javascript'],
  '/charts.mjs':['../web/charts.mjs','text/javascript'],
  '/mark.svg':['../web/mark.svg','image/svg+xml'],
  '/inter.woff2':['../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2','font/woff2']
};
const random=()=>randomBytes(32).toString('hex');
const ttl=8*60*60*1000;
function publicUser({id,role,permissions,territory},mode){
  return {id,role,permissions,mode,territory};
}
function icons(){
  const files=['app.mjs','charts.mjs','portal.mjs'].map(f=>readFileSync(new URL('../web/'+f,import.meta.url),'utf8')).join('\n');
  const list=files.match(/ICONS: [a-z0-9 -]+/g)??[];
  const names=new Set(list.flatMap(line=>line.slice(7).trim().split(' ')));
  const body=[...names].map(name=>{
    const svg=readFileSync(new URL('../node_modules/lucide-static/icons/'+basename(name)+'.svg',import.meta.url),'utf8');
    return '<symbol id="'+name+'" viewBox="0 0 24 24">'+svg.slice(svg.indexOf('>',svg.indexOf('<svg'))+1,svg.indexOf('</svg>'))+'</symbol>';
  }).join('');
  return '<svg xmlns="http://www.w3.org/2000/svg">'+body+'</svg>';
}

export function consoleHandler({readBody,send,fail,model,db,publicHost}){
  const mode='replay';
  const sessions=new Map(),assets=new Map();
  const clean=()=>{for(const [id,s] of sessions)if(s.expires<=Date.now())sessions.delete(id)};
  const cookieBase='omnify_synthetic';
  const catalog={engine:'Demo',sources:model.features.vocab.source,tariffs:model.features.vocab.category,
    paths:model.paths,rules:model.rules,classes:model.classes,offices:model.offices,
    subtypes:model.subtypes.map(({parent,classes})=>({parent,classes})),version:model.version};
  const index=new Map(catalog?.paths.map((p,i)=>[JSON.stringify(p),i]));
  const handler=async (req,res,path)=>{
    const host=req.headers.host;
    const local=/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host);
    if(publicHost?host!==publicHost:!local)fail(403,'Unknown console host');
    if(publicHost)res.setHeader('Strict-Transport-Security','max-age=31536000');
    if(req.method==='GET'&&(Object.hasOwn(staticFiles,path)||path==='/icons.svg')){
      if(!assets.has(path)){
        const [file,mime]=staticFiles[path]??[null,'image/svg+xml'];
        assets.set(path,{mime,data:file?readFileSync(new URL(file,import.meta.url)):Buffer.from(icons())});
      }
      const {mime,data}=assets.get(path);
      res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff',
        'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
        'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"});
      res.end(data);return;
    }
    clean();
    const slot=req.headers['x-gs-tab']??'';
    if(slot&&!/^[a-f0-9]{24}$/.test(slot))fail(400,'Invalid browser tab');
    const cookieName=cookieBase+(slot?'_'+slot:'');
    const cookie=(id,age)=>cookieName+'='+id+'; HttpOnly; SameSite=Strict; Path=/api/v1; Max-Age='+age+(publicHost?'; Secure':'');
    const sid=(req.headers.cookie??'').split(/;\s*/).find(v=>v.startsWith(cookieName+'='))?.split('=')[1];
    const expectedOrigin=publicHost?'https://'+publicHost:'http://'+host;
    if(publicHost&&req.method!=='GET'&&req.headers.origin!==expectedOrigin)
      fail(403,'Use the demo website to make changes');
    const browser=req.headers['x-omnify']==='console'&&
      (req.headers.origin===expectedOrigin||!req.headers.origin)
      &&(!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin');
    if(path==='/api/v1/session'&&req.method==='POST'){
      if(!browser)fail(403,'Use the Omnify console to sign in');
      const input=await readBody(req);
      const user=employeeLogin(input);
      if(!user)fail(401,'Employee ID or password is incorrect.');
      {
        let area=input.area;
        // Prefer the latest handoff on a normal login. An explicit area link always wins.
        if(area===undefined&&posting(input.role,0,catalog.paths)?.territory.length){
          const {rows}=await db.query(`SELECT c.section_key FROM gs_cases c
            WHERE c.stage<>'closed' AND (c.supervisor=$1 OR c.owner=$1)
              AND (c.updated_at IS NOT NULL OR $1 IN ('billing','meter'))
            ORDER BY (c.supervisor IS NOT NULL) DESC,c.updated_at DESC NULLS LAST,c.created_at DESC LIMIT 1`,[input.role]);
          area=index.get(rows[0]?.section_key);
        }
        const post=posting(input.role,area,catalog.paths);
        if(!post)fail(422,'Select a valid role and service area.');
        Object.assign(user,post);
      }
      if(sessions.size>=1000)fail(429,'Session limit reached');
      sessions.delete(sid);
      const id=random();
      sessions.set(id,{user,expires:Date.now()+ttl});
      res.setHeader('Set-Cookie',cookie(id,ttl/1000));
      return send(res,200,publicUser(user,mode));
    }
    if(path==='/api/v1/session'&&req.method==='DELETE'){
      if(!browser)fail(403,'Same-origin session required');
      sessions.delete(sid);res.setHeader('Set-Cookie',cookie('',0));return send(res,200,{ok:true});
    }
    const user=browser&&sessions.get(sid)?.user;
    if(path==='/api/v1/session'&&req.method==='GET')return send(res,200,user?publicUser(user,mode):{mode,configured:false});
    if(path==='/api/v1/posting'&&req.method==='POST'&&browser&&sessions.get(sid)?.user.territory){
      const current=sessions.get(sid).user;
      const post=posting(current.role,(await readBody(req))?.area,catalog.paths);
      if(!post)fail(422,'Unknown posting');
      sessions.get(sid).user={...current,...post};
      return send(res,200,publicUser(sessions.get(sid).user,mode));
    }
    if(!user)fail(401,'Sign in to continue');
    if(path==='/api/v1/catalog'&&req.method==='GET')return send(res,200,catalog);
    return user;
  };
  return handler;
}

export async function overview(db,user){
  const args=[];
  // One row per hour with counts from the same database snapshot as the mix.
  const {rows}=await db.query(`WITH cases AS (
    SELECT date_trunc('hour',c.occurred_at AT TIME ZONE 'Asia/Kolkata') AS hr,
      c.decision->>'suggested_type' AS kind,r.complaint_id IS NULL AS pending,
      c.decision->>'action'='URGENT_HUMAN_REVIEW' AS urgent,
      c.decision->>'explicit_emergency'='true' AS hazard,
      c.decision->'sla'->>'status'='LIKELY_LATE' AS late,
      c.decision->'sla'->>'due_at' IS NULL AS unclear,
      c.decision->'sla'->>'status' IN ('WATCH','LIKELY_LATE') AS sla,
      c.decision->'automation'->>'routing_draft' IS NOT NULL AS draft,
      c.decision->'duplicate'->>'candidate'='true' AS repeated,
      c.decision->'outage'->>'candidate'='true' AS outage,
      r.feedback->>'action'='override' AS overridden
    FROM gs_cases c LEFT JOIN gs_reviews r ON r.complaint_id=c.id WHERE ${scope(user,args)})
    SELECT to_char(hr,'YYYY-MM-DD"T"HH24:00:00') AS hour,kind,count(*)::int AS total,
      count(*) FILTER(WHERE pending)::int AS pending,
      count(*) FILTER(WHERE pending AND urgent)::int AS urgent,
      count(*) FILTER(WHERE pending AND hazard)::int AS hazard,
      count(*) FILTER(WHERE pending AND late)::int AS late,
      count(*) FILTER(WHERE pending AND unclear)::int AS unclear,
      count(*) FILTER(WHERE pending AND sla)::int AS sla,
      count(*) FILTER(WHERE pending AND draft)::int AS draft,
      count(*) FILTER(WHERE pending AND repeated)::int AS repeated,
      count(*) FILTER(WHERE pending AND outage)::int AS outage,
      count(*) FILTER(WHERE overridden)::int AS overridden
    FROM cases GROUP BY hr,kind ORDER BY hr,kind`,args);
  return {series:rows};
}
