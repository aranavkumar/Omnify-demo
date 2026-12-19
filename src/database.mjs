import fs from 'node:fs';

// Every run has a fresh, isolated database. No environment connection strings.
async function localDB() {
  const {PGlite}=await import('@electric-sql/pglite');
  const pg=new PGlite('memory://');
  return {kind:'embedded-postgresql',exec:q=>pg.exec(q),query:(...args)=>pg.query(...args),
    close:()=>pg.close(),transaction:work=>pg.transaction(work)};
}

export async function openDB({native=false}={}) {
  const db=native?await (await import('./hosted-db.mjs')).hostedDB():await localDB();
  try {
    await db.exec(fs.readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
    return db;
  } catch (error) {
    await db.close().catch(()=>{});
    throw error;
  }
}
