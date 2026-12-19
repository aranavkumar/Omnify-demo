import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

// Every run has a fresh, isolated database. No environment connection strings.
export async function openDB() {
  const pg=new PGlite('memory://');
  const db={kind:'embedded-postgresql',exec:q=>pg.exec(q),query:(...args)=>pg.query(...args),
    close:()=>pg.close(),transaction:work=>pg.transaction(work)};
  try {
    await db.exec(fs.readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
    return db;
  } catch (error) {
    await db.close().catch(()=>{});
    throw error;
  }
}
