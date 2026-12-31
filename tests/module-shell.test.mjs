import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CORE_ID, DEMO_ID, MODULES, canSwitch, effectiveEnabled } from '../packages/module-shell/src/registry.ts';
import { moduleConfig, validateModuleSnapshot, setModuleEnabled, readOptionalDemo } from '../packages/module-shell/src/settings.ts';

test('WI-005 AC1/4: core always enabled; only technical demo available to switch', async () => {
  assert.equal(effectiveEnabled(CORE_ID, [{moduleId: CORE_ID, enabled:false}]), true);
  assert.equal(effectiveEnabled(DEMO_ID, []), true);
  assert.equal(effectiveEnabled(DEMO_ID, [{moduleId:DEMO_ID,enabled:false}]), false);
  assert.equal(effectiveEnabled(DEMO_ID, [{moduleId:DEMO_ID,enabled:true},{moduleId:DEMO_ID,enabled:true}]), false);
  for (const id of ['unknown', '__proto__', 'roadmap', 'exams', 'portfolio', 'learning-structure', 'tasks', 'sync']) {
    assert.equal(effectiveEnabled(id, [{moduleId:id,enabled:true}]), false);
    assert.equal(canSwitch(id), false);
    await assert.rejects(setModuleEnabled({},id,true,null), {code:'integrity'});
  }
  await assert.rejects(setModuleEnabled({},CORE_ID,false,null), {code:'integrity'});
  await assert.rejects(setModuleEnabled({},DEMO_ID,'false',null), {code:'integrity'});
  assert.equal(canSwitch(DEMO_ID),true);
  assert.equal(MODULES.find(m=>m.id==='exams').target,'mvp');
  assert.equal(MODULES.find(m=>m.id==='roadmap').target,'later');
  assert.equal(MODULES.filter(m=>m.available).length,2);
});
test('WI-005 schema extends both original steps, flags validated, unknown valid rows retained', () => {
  const config=moduleConfig();
  assert.equal(config.schema.version,3);
  assert.deepEqual(config.schema.steps.map(s=>s.version),[1,2,3]);
  assert.deepEqual(config.schema.stores,['parents','children','moduleFlags']);
  const snapshot={parents:[],children:[],moduleFlags:[{moduleId:'future',enabled:true}]};
  assert.doesNotThrow(()=>validateModuleSnapshot(snapshot));
  assert.equal(snapshot.moduleFlags.length,1);
  assert.throws(()=>validateModuleSnapshot({...snapshot,moduleFlags:[{moduleId:'future',enabled:'true'}]}),{code:'integrity'});
  assert.throws(()=>validateModuleSnapshot({...snapshot,moduleFlags:[...snapshot.moduleFlags,...snapshot.moduleFlags]}),{code:'integrity'});
});
test('WI-005 direct inactive action rejects before disclosing synthetic payload', async () => {
  const db={snapshot:async()=>({parents:[{label:'synthetic'}],children:[],moduleFlags:[{moduleId:DEMO_ID,enabled:false}]})};
  await assert.rejects(readOptionalDemo(db),{code:'conflict'});
});
