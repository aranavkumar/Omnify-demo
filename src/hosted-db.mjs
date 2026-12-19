// Run PostgreSQL in a private temporary folder. No TCP listener or external database.
import {execFileSync} from 'node:child_process';
import {appendFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import postgres from 'postgres';

export async function hostedDB(){
  const root=fileURLToPath(new URL('../node_modules/@embedded-postgres/'+process.platform+'-'+process.arch+'/',import.meta.url));
  const {hydrateSymlinks}=await import(pathToFileURL(join(root,'scripts/hydrate-symlinks.js')));
  await hydrateSymlinks();
  const dir=mkdtempSync('/tmp/omnify-demo-'),data=join(dir,'db');
  const run=(file,...args)=>execFileSync(join(root,'native/bin',file),args,{timeout:45000,stdio:'pipe'});
  let started=false;
  function stop(){
    if(started)run('pg_ctl','-D',data,'-m','fast','-w','stop');
    started=false;
    rmSync(dir,{force:true,recursive:true});
  }
  try{
    run('initdb','-D',data,'-U','omnify','--auth-local=trust','--auth-host=reject','--no-sync','--locale=C','--encoding=UTF8');
    appendFileSync(join(data,'postgresql.conf'),`
listen_addresses=''
unix_socket_directories='${dir}'
shared_buffers='16MB'
work_mem='2MB'
max_connections=10
max_parallel_workers_per_gather=0
jit=off
`);
    run('pg_ctl','-D',data,'-l',join(dir,'postgres.log'),'-w','start');
    started=true;
    const sql=postgres({path:join(dir,'.s.PGSQL.5432'),database:'postgres',username:'omnify',
      max:2,prepare:false,connect_timeout:5,onnotice:()=>{},
      connection:{application_name:'omnify-demo',statement_timeout:15000,lock_timeout:5000}});
    const query=conn=>async (text,args=[])=>({rows:await conn.unsafe(text,args)});
    process.once('exit',stop);
    return {
      kind:'temporary-postgresql',exec:text=>sql.unsafe(text),query:query(sql),
      transaction:work=>sql.begin(tx=>work({query:query(tx)})),
      close:async()=>{
        try{await sql.end({timeout:3})}finally{process.off('exit',stop);stop()}
      }
    };
  }catch(e){stop();throw e}
}
