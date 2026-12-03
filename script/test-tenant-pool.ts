import assert from 'node:assert/strict';
import {actorContext,tenantPool} from '../server/tenant-context';
const traces:any[]=[];
const base={async connect(){const trace:any[]=[];traces.push(trace);return{async query(sql:string,values?:any[]){trace.push([sql,values]);return{rows:[{sql}],rowCount:1};},release(destroy?:boolean){trace.push(['release',destroy]);}};},async query(sql:string){return{rows:[{system:sql}]};}} as any;
const pool=tenantPool(base);
await assert.rejects(()=>pool.query('SELECT private_data'),/autenticado/);
const a={uid:'a',email:'a@example.com',nome:'A',role:'usuario' as const},b={...a,uid:'b'};
await Promise.all([actorContext.run(a,()=>pool.query('SELECT A')),actorContext.run(b,()=>pool.query('SELECT B'))]);
assert.equal(traces.length,2);
for(let i=0;i<2;i++){assert.equal(traces[i][0][0],'BEGIN');assert.equal(traces[i][1][0],'SET LOCAL ROLE painel_cliente');assert.equal(traces[i][2][1][0],i?'b':'a');assert.equal(traces[i].at(-2)[0],'COMMIT');assert.equal(traces[i].at(-1)[0],'release');}
await actorContext.run(a,async()=>{const c=await pool.connect();await c.query('BEGIN');await c.query('UPDATE own_data');await c.query('ROLLBACK');c.release();});
assert.equal(traces[2].filter((x:any)=>x[0]==='BEGIN').length,1,'No nested transaction resets the tenant');
assert.equal(traces[2].at(-2)[0],'ROLLBACK');
await actorContext.run({...a,role:'admin'},()=>pool.query('SELECT admin_data'));assert.equal(traces[3][1][0],'SET LOCAL ROLE painel_usuario');
console.log('PASS: fail-closed pool, concurrent account contexts, SET LOCAL restricted role, commit/rollback cleanup and explicit transaction compatibility.');
