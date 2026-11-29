"""Delivered session binding and real journal transaction, without browser/network."""
from pathlib import Path
import shutil
import subprocess

import pytest

ROOT = Path(__file__).resolve().parents[2]


@pytest.mark.parametrize('scenario', [
    'isolation', 'marker_removed', 'local_clear', 'legacy_local_ambiguous',
    'legacy_journal_ambiguous', 'contradiction', 'unavailable', 'write_failure',
    'concurrent_first_tabs', 'registry_removed_with_scoped_local',
    'registry_removed_with_scoped_journal',
])
def test_copy_storage_and_durable_recovery(scenario):
    result = subprocess.run([shutil.which('node'), '-', str(ROOT), scenario], input=r'''
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=process.argv[2],scenario=process.argv[3];
const {memoryIndexedDB}=require(root+'/tests/ui/copy_storage_harness.cjs');
const code=fs.readFileSync(root+'/astropilot/web/session-context.js','utf8');
const app=fs.readFileSync(root+'/astropilot/web/app.js','utf8');
const journalCode=app.match(/^const FIELD_OBSERVATION_RECOVERY_DB = .+;$/m)[0]+'\n'+
 app.slice(app.indexOf('function fieldObservationRecoveryError('),app.indexOf('function markResolvedFieldObservationRecovery('));
const values=new Map(),idb=memoryIndexedDB(),traffic=[];
const marker='nightmerit.browser-kit-scope.v1',identityDB='nightmerit.browser-storage-identity.v1';
const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k),key:i=>[...values.keys()][i]??null,get length(){return values.size;}};
let server='session-A';
async function page(session,scope,store=storage){
 const notices=[];
 const ctx={URL,Headers,setTimeout,clearTimeout,indexedDB:idb,
 NightMeritSessionBinding:{session_id:session,storage_scope:scope},
 document:{body:{prepend:n=>notices.push(n)},querySelector:()=>notices[0],createElement:()=>({setAttribute(){}})},
 window:{localStorage:store,location:new URL('http://127.0.0.1:32955/'),async fetch(input,init={}){
 const path=new URL(input,'http://127.0.0.1:32955/').pathname;
 traffic.push({path,method:init.method||'GET',session:new Headers(init.headers).get('X-NightMerit-Session')});
 return {ok:true,status:200,headers:new Headers({'X-NightMerit-Session':server}),json:async()=>({status:'managed',service:'application',session_id:server})};}}};
 vm.createContext(ctx);vm.runInContext(code,ctx);
 const ready=await ctx.NightMeritStorageReady;
 vm.runInContext(journalCode,ctx);
 return {ready,ctx,notices,store:ctx.NightMeritStorage,namespace:ctx.NightMeritStorageNamespace,
 async journal(value){ctx.__journal=value;return await vm.runInContext('fieldObservationRecoveryTransaction(__journal)',ctx);}};
}
const journal=id=>({version:2,entries:[],resolved:[{digest:id.repeat(64),sequence:1}],epoch:1,resolved_watermark:0});
const readOwner=()=>idb.databases.get(identityDB)?.get('identity')?.get('legacy-owner');
async function refused(p){assert.equal(p.ready,false);const n=traffic.length;await assert.rejects(p.ctx.window.fetch('/v1/configuration'),/kit_session_changed/);assert.equal(traffic.length,n);assert.throws(()=>p.store.getItem('astropilot.pendingSession'),/identity_unavailable/);}
(async()=>{
 if(scenario==='legacy_local_ambiguous'){
  values.set('astropilot.pendingSession','legacy-UUID');const before=[...values];
  await refused(await page('session-B','copy-B'));assert.deepEqual([...values],before);assert.equal(readOwner(),undefined);
 }else if(scenario==='legacy_journal_ambiguous'){
  idb.seed('fieldObservationRecovery','journal','inventory',journal('a'));
  await refused(await page('session-B','copy-B'));assert.equal(readOwner(),undefined);
  assert.deepEqual(idb.databases.get('fieldObservationRecovery').get('journal').get('inventory'),journal('a'));
 }else if(scenario==='unavailable'||scenario==='write_failure'){
  values.set(marker,'copy-A');if(scenario==='unavailable')idb.failOpen=true;else idb.failWrite=true;
  await refused(await page('session-A','copy-A'));assert.equal(values.get(marker),'copy-A');
 }else if(scenario==='concurrent_first_tabs'){
  const [a,b]=await Promise.all([page('session-A','copy-A'),page('session-B','copy-B')]);
  assert.ok(a.ready&&b.ready);assert.notEqual(a.namespace,b.namespace);
  assert.equal([a.namespace,b.namespace].filter(s=>s==='').length,1);
  assert.equal(values.get(marker),readOwner().scope);
 }else{
  // Existing marker proves the legacy owner; retain its pending UUID in place.
  values.set(marker,'copy-A');values.set('astropilot.pendingEvidence.execution-X','UUID-A');
  const a=await page('session-A','copy-A');assert.ok(a.ready);assert.equal(a.namespace,'');
  server='session-B';const b=await page('session-B','copy-B');assert.ok(b.ready);assert.notEqual(b.namespace,'');
  b.store.setItem('astropilot.pendingEvidence.execution-X','UUID-B');
  await a.journal(journal('a'));await b.journal(journal('b'));
  if(scenario.startsWith('registry_removed_with_scoped_')){
   idb.databases.delete(identityDB);idb.databases.delete('fieldObservationRecovery');
   for(const key of [...values.keys()])if(!key.startsWith(b.namespace))values.delete(key);
   if(scenario==='registry_removed_with_scoped_journal')values.clear();
   await refused(await page('session-B','copy-B'));assert.equal(readOwner(),undefined);
   assert.deepEqual(idb.databases.get('fieldObservationRecovery'+b.namespace).get('journal').get('inventory'),journal('b'));
  }else if(scenario==='marker_removed'||scenario==='local_clear'){
   if(scenario==='marker_removed')values.delete(marker);else values.clear();
   const reopened=await page('session-B','copy-B');assert.ok(reopened.ready);
   assert.equal(reopened.namespace,b.namespace,'namespace must survive marker loss');
   assert.deepEqual(await reopened.journal(),journal('b'),'real journal transaction must select B, never A');
   assert.equal(reopened.store.getItem('astropilot.pendingEvidence.execution-X'),scenario==='marker_removed'?'UUID-B':null);
   assert.equal(values.get(marker),'copy-A');
   const reopenedA=await page('session-A','copy-A');assert.equal(reopenedA.namespace,'');assert.deepEqual(await reopenedA.journal(),journal('a'));
  }else if(scenario==='contradiction'){
   values.set(marker,'copy-B');const before=[...values];await refused(await page('session-B','copy-B'));
   assert.deepEqual([...values],before);assert.equal(readOwner().scope,'copy-A');
  }else{
   assert.equal(a.store.getItem('astropilot.pendingEvidence.execution-X'),'UUID-A');
   assert.equal(a.store.length,1);assert.equal(b.store.length,1);
   const reload=await page('session-B','copy-B');assert.equal(reload.store.getItem('astropilot.pendingEvidence.execution-X'),'UUID-B');
   const event={storageArea:storage,key:b.namespace+'astropilot.pendingEvidence.execution-X',newValue:'next'};
   assert.equal(a.ctx.NightMeritStorageEvent(event),null);assert.equal(b.ctx.NightMeritStorageEvent(event).key,'astropilot.pendingEvidence.execution-X');
   assert.equal(b.ctx.NightMeritStorageEvent({key:null}).key,null);
   const n=traffic.filter(t=>t.method==='POST').length;
   await assert.rejects(a.ctx.window.fetch('/v1/projects',{method:'POST'}),/kit_session_changed/);
   assert.equal(traffic.filter(t=>t.method==='POST').length,n);
   await assert.rejects(a.ctx.window.fetch('/v1/configuration'),/kit_session_changed/);
   await b.ctx.window.fetch('/v1/configuration');assert.equal(traffic.at(-1).session,'session-B');
   server='session-C';await assert.rejects(b.ctx.window.fetch('/v1/projects',{method:'POST'}),/kit_session_changed/);
   const inaccessible=await page('session-C','copy-C',{getItem(){throw Error('denied');}});await refused(inaccessible);
  }
 }
 console.log('PASS '+scenario);
})().catch(error=>{console.error(error);process.exitCode=1;});
''', text=True, capture_output=True, timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.parametrize('mode', ['managed', 'pending', 'refused', 'unmanaged'])
def test_stored_session_initialization_waits_for_durable_identity(mode):
    """No pending UUID is read or adopted before the browser owner is resolved."""
    import shutil
    import subprocess

    source = (ROOT / 'astropilot/web/app.js').read_text()
    bootstrap = source[source.index('function initializeStoredSession()'):source.index('// Age a displayed verification')]
    program = r'''
const vm=require('node:vm'),assert=require('node:assert/strict');
const calls=[];let release;
const mode=process.argv[2];
const context={
 localStorage:{getItem(){calls.push('preference');return 'simple';}},UI_MODE_KEY:'mode',
 applyUiMode(){},restoreFieldObservationLock(){calls.push('lock');},
 restorePendingFieldObservationInventory(){calls.push('inventory');},
 restorePendingAcceptanceAttempt(){calls.push('pending');return mode==='pending';},
 showUnresolvedAcceptance(){calls.push('unresolved');},loadConfiguration(){calls.push('configuration');},
};
if(mode!=='unmanaged')context.NightMeritStorageReady=new Promise(resolve=>release=resolve);
vm.createContext(context);vm.runInContext(BOOTSTRAP,context);
(async()=>{
 if(mode!=='unmanaged'){assert.deepEqual(calls,[],'no pending storage or configuration before identity');release(mode!=='refused');await Promise.resolve();await Promise.resolve();}
 if(mode==='refused')assert.deepEqual(calls,['configuration'],'only the fetch guard may present refusal; no pending state adoption');
 else assert.deepEqual(calls,['preference','lock','inventory','pending',mode==='pending'?'unresolved':'configuration']);
})().catch(error=>{console.error(error);process.exitCode=1;});
'''.replace('BOOTSTRAP', __import__('json').dumps(bootstrap))
    result = subprocess.run([shutil.which('node'), '-', mode], input=program,
                            text=True, capture_output=True, timeout=30)
    assert result.returncode == 0, result.stdout + result.stderr
