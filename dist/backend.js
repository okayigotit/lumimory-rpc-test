// Synthetic fixtures only. Use only on a single-account test server. Never accepts user text or paths.
const host=globalThis.spindle, pool=host.rpcPool, peer='lm_probe_client'
const check=(x,s)=>{if(!x)throw Error(s)}
const storage=host.userStorage, path='rpc-probe-v1.json'
let tail=Promise.resolve()
async function operation(ctx){
  check(ctx.requesterExtensionId===peer && !ctx.effectivePermissions.length,'DENIED')
  const q=await pool.read(peer+'.offer')
  check(q && /^[a-f0-9-]{36}$/.test(q.id) && ['a','b'].includes(q.space),'BAD_REQUEST')
  if(String(q.op).startsWith("v2"))return {id:q.id,value:await storageProbe(q)}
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

// These fixed synthetic files exercise host APIs, never production records.
const incarnation=crypto.randomUUID()
const folder='rpc-probe-v2'
const path2=file=>folder+'/'+file
const expectedFiles=['a.json','b.json','a.tmp','b.tmp']
async function checksum(data){
 const bytes=new TextEncoder().encode(data)
 const sum=await crypto.subtle.digest('SHA-256',bytes)
 return Array.from(new Uint8Array(sum),n=>n.toString(16).padStart(2,'0')).join('')
}
async function sample(run,rev,word){
 const body=JSON.stringify({run,rev,word})
 return JSON.stringify({body,digest:await checksum(body)})
}
async function writeSample(room,text){
 const tmp=path2(room+'.tmp'),dest=path2(room+'.json')
 await storage.write(tmp,text)
 check(await storage.read(tmp)===text,'WRITE_VERIFY')
 await storage.move(tmp,dest)
 check(!await storage.exists(tmp)&&await storage.read(dest)===text,'MOVE_VERIFY')
}
async function inspect(run){
 const a=path2('a.json'),b=path2('b.json'),staged=path2('a.tmp')
 check(await storage.read(a)===await sample(run,3,null),'A_REVIVAL')
 check(await storage.read(b)===await sample(run,1,'atlas'),'B_CHANGED')
 check(await storage.read(staged)===await sample(run,4,'pending'),'PENDING_CHANGED')
 const found=await storage.list(folder)
 const names=['a.json','b.json','a.tmp']
 check(names.every(n=>found.includes(n)),'LIST_FAILED')
 let size=0
 for(const n of names){
  const s=await storage.stat(path2(n))
  check(Number.isSafeInteger(s.sizeBytes)&&s.sizeBytes>0,'STAT_FAILED')
  size+=s.sizeBytes
 }
 return size
}
async function storageProbe(q){
 const run=q.id
 switch(q.op){
  case 'v2info':return {version:'0.2.0',incarnation}
  case 'v2prepare':{
   await writeSample('a',await sample(run,1,'cup'))
   await writeSample('b',await sample(run,1,'atlas'))
   await writeSample('a',await sample(run,2,'tea'))
   check(await storage.read(path2('b.json'))===await sample(run,1,'atlas'),'B_CHANGED')
   await writeSample('a',await sample(run,3,null))
   // Deliberately leave one unpublished file across the restart.
   await storage.write(path2('a.tmp'),await sample(run,4,'pending'))
   return {incarnation,size:await inspect(run)}
  }
  case 'v2inspect':return {incarnation,size:await inspect(run)}
  case 'v2clear':
   for(const name of expectedFiles){
    const file=path2(name)
    if(await storage.exists(file))await storage.delete(file)
    check(!await storage.exists(file),'CLEAR_FAILED')
   }
   return true
  default:throw Error('INVALID_PROBE')
 }
}
