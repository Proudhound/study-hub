import { openLocal, inspectLocal, requestPersistence, persistenceMessage } from '../../packages/local-persistence/src/persistence.ts';
import { syntheticConfig } from '../../packages/local-persistence/src/synthetic.ts';
const connections = new Map(), raw = new Map(), notices = [];
async function open(name, version=2, approval, signal) {
  const result = await openLocal(syntheticConfig(version), {name, approval, signal, onVersionChange: v=>notices.push(v)});
  connections.set(name,result); return result.version;
}
function close(name) { connections.get(name)?.close(); connections.delete(name); raw.get(name)?.close(); raw.delete(name); }
async function attempt(fn) { try { return {ok:true,value:await fn()}; } catch(e) { return {ok:false,code:e.code,message:persistenceMessage(e)}; } }
async function seed(name,version=2) {
  await open(name,version); const db=connections.get(name);
  const parent=db.newRecord('parents',{label:'SYNTHETIC-PARENT'}), child=db.newRecord('children',{label:'SYNTHETIC-CHILD',parentId:parent.id});
  await db.write([{kind:'add',store:'parents',record:parent},{kind:'add',store:'children',record:child}]); return {parent,child};
}
async function snapshot(name){const db=connections.get(name); return {parents:await db.list('parents'),children:await db.list('children')};}
window.persistenceTest={open,close,seed,snapshot,notices,inspect:name=>inspectLocal({name}),tryOpen:(...args)=>attempt(()=>open(...args)),
  write:(name,cmd)=>attempt(()=>connections.get(name).write(cmd)),
  read:(name,store,id)=>attempt(()=>connections.get(name).read(store,id)),
  quota:async name=>{const db=connections.get(name);const buffer=new Uint8Array(4*1024*1024);for(let i=0;i<buffer.length;i+=65536)crypto.getRandomValues(buffer.subarray(i,i+65536));const row=db.newRecord('parents',{label:'SYNTHETIC-QUOTA',buffer});return attempt(()=>db.write([{kind:'add',store:'parents',record:row}]));},
  unavailable:()=>attempt(()=>openLocal(syntheticConfig(),{name:'synthetic-unavailable',factory:{open(){throw new DOMException('test only','SecurityError')}}})),
  rawOpen:name=>new Promise((resolve,reject)=>{let r=indexedDB.open(name);r.onsuccess=()=>{raw.set(name,r.result);resolve(r.result.version)};r.onerror=()=>reject(r.error)}),
  cancelOpen:async name=>{let c=new AbortController();let pending=attempt(()=>open(name,2,{from:1,to:2},c.signal));setTimeout(()=>c.abort(),100);return pending;},
  persist:()=>requestPersistence(),
  invalidMigration:async name=>{const config=syntheticConfig(); config.schema.steps[1]={version:2,*run(db,tx){let rows=yield tx.objectStore('children').getAll();tx.objectStore('children').createIndex('byParent','parentId');yield tx.objectStore('children').put({...rows[0],parentId:'invalid'});}};return attempt(async()=>{let db=await openLocal(config,{name,approval:{from:1,to:2}}); db.close();});},
};
