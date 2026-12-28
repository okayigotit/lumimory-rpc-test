// Synthetic fixtures only. Install in user scope. Never accepts user text or paths.
const host=globalThis.spindle, pool=host.rpcPool, peer='lm_probe_client'
const check=(x,s)=>{if(!x)throw Error(s)}
const storage=host.userStorage, path='rpc-probe-v1.json'
let tail=Promise.resolve()
async function operation(ctx){
  check(ctx.requesterExtensionId===peer && !ctx.effectivePermissions.length,'DENIED')
  const q=await pool.read(peer+'.offer')
  check(q && /^[a-f0-9-]{36}$/.test(q.id) && ['a','b'].includes(q.space),'BAD_REQUEST')
  const db=await storage.exists(path)?JSON.parse(await storage.read(path)):{v:1,rooms:{},job:null}
  check(db.v===1,'SCHEMA')
  const room=db.rooms[q.space]
  let value,dirty=false
  switch(q.op){
    case 'open': db.rooms[q.space]??={item:null};dirty=true;value=true;break
    case 'upsert': check(room && ['cup','atlas'].includes(q.value),'INVALID');room.item=q.value;dirty=true;value=true;break
    case 'search': check(room,'MISSING');value=room.item===q.value ? room.item:null;break
    case 'remove': check(room,'MISSING');room.item=null;dirty=true;value=true;break
    case 'echo': check(Number.isInteger(q.value),'INVALID');value=q.value;break
    case 'submit':
      if(db.job?.id!==q.id){check(!db.job||db.job.done,'PENDING');db.job={id:q.id,ready:Date.now()+11500,done:false,commits:0};dirty=true}
      value=db.job;break
    case 'result':
      if(db.job&&!db.job.done&&Date.now()>=db.job.ready){
        db.job.done=true;db.job.commits++;dirty=true
      }
      value=db.job;break
    case 'clear': if(await storage.exists(path))await storage.delete(path);value=true;break
    default:throw Error('BAD_OP')
  }
  if(dirty)await storage.write(path,JSON.stringify(db))
  return {id:q.id,value}
}
const accountRpc=host.host?.capabilities?.['account-scoped-rpc-pool-v1']===1
if(accountRpc) pool.handle('exchange',ctx=>{
 const task=tail.then(()=>operation(ctx));tail=task.catch(()=>{});return task
},{requires:[]})
if(accountRpc) pool.handle('blocked',async()=>false,{requires:['generation']})
if(accountRpc) pool.handle('late',async ctx=>{
 check(ctx.requesterExtensionId===peer,'DENIED')
 await new Promise(resolve=>setTimeout(resolve,11500))
 return 'late'
},{requires:[]})
