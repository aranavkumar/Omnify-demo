import {once} from 'node:events';
import {service} from '../src/server.mjs';

const port=Number(process.env.PORT||8790);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');
const app=await service();
try {
  app.server.listen(port,'127.0.0.1');
  await once(app.server,'listening');
  console.log('Omnify by PseudoDev · 100 fictional complaints · http://127.0.0.1:'+port);
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await app.close()});
} catch(error){
  await app.close();
  throw error;
}
