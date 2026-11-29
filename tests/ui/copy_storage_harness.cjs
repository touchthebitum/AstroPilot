// Memory-only IndexedDB model. Transactions commit atomically and serialize per DB.
const clone = value => value === undefined ? undefined : structuredClone(value);
function memoryIndexedDB() {
  const databases = new Map(), tails = new Map();
  const api = {databases, failOpen:false, failWrite:false, blocked:false,
    seed(name, store, key, value) {
      if (!databases.has(name)) databases.set(name,new Map());
      const db=databases.get(name);if(!db.has(store))db.set(store,new Map());
      db.get(store).set(key,clone(value));
    },
    open(name) {
      if(api.failOpen)throw Error('IndexedDB unavailable');
      const request={};setImmediate(()=>{
        if(api.blocked){request.onblocked?.();return;}
        const fresh=!databases.has(name);if(fresh)databases.set(name,new Map());
        let aborted=false;
        request.transaction={abort(){aborted=true;if(fresh)databases.delete(name);}};
        request.result={close(){},createObjectStore(store){databases.get(name).set(store,new Map());},
          transaction(storeName,mode){
            if(!databases.get(name)?.has(storeName))throw Error('NotFoundError');
            let resolveTail,active=false,aborted=false,settled=false,pending=0,snapshot;
            const wait=tails.get(name)||Promise.resolve();
            tails.set(name,new Promise(resolve=>resolveTail=resolve));
            const queued=[];
            const tx={abort(){if(settled)return;aborted=true;finish();},objectStore(){return {
              get:key=>enqueue('get',key),put:(value,key)=>enqueue('put',key,value),
            };}};
            function finish(){
              if(settled)return;settled=true;
              if(!aborted&&mode==='readwrite')databases.get(name).set(storeName,snapshot);
              if(aborted)tx.onabort?.();else tx.oncomplete?.();resolveTail();
            }
            function enqueue(kind,key,value){
              const op={};pending++;
              const run=()=>setImmediate(()=>{
                if(aborted)return;
                if(kind==='get')op.result=clone(snapshot.get(key));
                else if(api.failWrite){aborted=true;finish();return;}
                else snapshot.set(key,clone(value));
                op.onsuccess?.();pending--;setImmediate(()=>{if(!pending)finish();});
              });
              if(active)run();else queued.push(run);return op;
            }
            wait.then(()=>{if(aborted)return;active=true;snapshot=new Map(databases.get(name).get(storeName));queued.forEach(run=>run());});
            return tx;
          }};
        if(fresh)request.onupgradeneeded?.();
        if(aborted)request.onerror?.();else request.onsuccess?.();
      });return request;
    }};
  return api;
}
module.exports={memoryIndexedDB};
