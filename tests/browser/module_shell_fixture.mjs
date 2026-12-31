import { openLocal, inspectLocal } from '../../packages/local-persistence/src/persistence.ts';
import { syntheticConfig } from '../../packages/local-persistence/src/synthetic.ts';
import { moduleConfig, readModuleState, readOptionalDemo, setModuleEnabled } from '../../packages/module-shell/src/settings.ts';
const connections = new Map(), raw = new Map();
const attempt = async fn => {try{return {ok:true,value:await fn()}}catch(e){return {ok:false,code:e.code}}};
async function open(name, version=3, approval) {
  const db=await openLocal(version===3?moduleConfig():syntheticConfig(version),{name,approval});
  connections.set(name,db);return db.version;
}
async function seed(name,version=2){
  await open(name,version);const db=connections.get(name);
  const parent=db.newRecord('parents',{label:'SYNTHETIC-PARENT'}),child=db.newRecord('children',{label:'SYNTHETIC-CHILD',parentId:parent.id});
  await db.write([{kind:'add',store:'parents',record:parent},{kind:'add',store:'children',record:child}]);return {parent,child};
}
function close(name) {connections.get(name)?.close();connections.delete(name);raw.get(name)?.close();raw.delete(name);}
window.moduleTest={open:(...args)=>attempt(()=>open(...args)),seed,close,inspect:name=>inspectLocal({name}),
  snapshot:name=>connections.get(name).snapshot(),
  read:name=>attempt(()=>readOptionalDemo(connections.get(name))),
  state:name=>readModuleState(connections.get(name)),
  toggle:(name,id,value,expected)=>attempt(()=>setModuleEnabled(connections.get(name),id,value,expected)),
  addFlag:(name,moduleId,enabled)=>attempt(async()=>{const db=connections.get(name);const record=db.newRecord('moduleFlags',{moduleId,enabled});return await db.write([{kind:'add',store:'moduleFlags',record}]);}),
  rawOpen:name=>new Promise((resolve,reject)=>{const r=indexedDB.open(name);r.onsuccess=()=>{raw.set(name,r.result);resolve(r.result.version)};r.onerror=()=>reject(r.error)}),
  badMigration:name=>attempt(async()=>{const config=moduleConfig();const step=config.schema.steps[2];config.schema.steps[2]={version:3,*run(db,tx){yield* step.run(db,tx);const rows=yield tx.objectStore('children').getAll();yield tx.objectStore('children').put({...rows[0],parentId:'invalid'});}};const db=await openLocal(config,{name,approval:{from:2,to:3}});db.close();}),
};
