"use strict"
const {registerClient,ticketClient}=(()=>{
const requirePool=(host     )=>{
 if(host.host.capabilities['account-scoped-rpc-pool-v1']!==1) throw Error('ACCOUNT_RPC_UNAVAILABLE')
 return host.rpcPool
}
function registerClient(host     ,hub       ){
 const pool=requirePool(host)
 let active                  
 let queue=Promise.resolve()
 pool.handle('offer',async ctx=>{
  if(ctx.requesterExtensionId!==hub || !active || ctx.effectivePermissions.length)throw Error('DENIED')
  return active
 },{requires:[]})
 return (request        )=>{
  const copy        =JSON.parse(JSON.stringify(request))
  const task=queue.then(async()=>{
   active=copy
   try{
    const result=await pool.read(hub+'.exchange')                                   
    if(!result || result.requestId!==copy.requestId)throw Error('MISMATCH')
    return result
   }finally{active=undefined}
  })
  queue=task.then(()=>{},()=>{})
  return task
 }
}
function ticketPath(key       ){
 if(!/^[a-zA-Z0-9_-]{1,128}$/.test(key)) throw Error('INVALID_REQUEST_ID')
 return 'lm27/tickets/'+key+'.json'
}
function userId(user       ){
 if(typeof user!=='string' || !user.trim()) throw Error('NO_USER')
 return user
}
function ticketClient(store            ,send     ){
 const busy=new Set        ()
 return {
  async submit(user       ,request        ){
   const owner=userId(user)
   const copy        =JSON.parse(JSON.stringify(request))
   if(copy.v!==1 || !['upsert','revoke'].includes(copy.command.op))throw Error('NOT_MUTATION')
   const {space,branch,requestId}=copy
   const path=ticketPath(requestId)
   const key=JSON.stringify([owner,path])
   if(busy.has(key))throw Error('IN_FLIGHT')
   busy.add(key)
   try{
    if(await store.exists(path,owner))throw Error('CHECK_STATUS')
    const data=JSON.stringify({v:1,space,branch,requestId})
    await store.write(path+'.tmp',data,owner)
    if(await store.read(path+'.tmp',owner)!==data)throw Error('VERIFY_FAILED')
    await store.move(path+'.tmp',path,owner)
    return await send(copy)
   }finally{busy.delete(key)}
  },
  async recover(user       ,id       ){
   const path=ticketPath(id), owner=userId(user)
   if(!await store.exists(path,owner))throw Error('NO_TICKET')
   const ticket=JSON.parse(await store.read(path,owner))
   if(ticket.v!==1||ticket.requestId!==id)throw Error('BAD_TICKET')
   return send({v:1,space:ticket.space,branch:ticket.branch,requestId:crypto.randomUUID(),
     command:{op:'status',request:id}})
  }
 }
}
return {registerClient,ticketClient}})()
const host=globalThis.spindle
const send=registerClient(host,'lm27_lab_hub')
const tickets=ticketClient(host.userStorage,send)
const request=(space,command,requestId=crypto.randomUUID())=>({space,branch:'root',v:1,command,requestId})
const save=(space,at)=>request(space,{op:'upsert',item:{id:'atlas',eventAt:1,revision:1,
 text:'Library atlas '+space,cues:['지도책'],known:[{reader:'E',at}]}},'save'+space)
const remove=request('A',{op:'revoke',id:'atlas',revision:2},'withdrawA')
const hidden=request('B',{op:'upsert',item:{...save('B',11).command.item,id:'future'}},'futureB')
const steps=[save('A',2),save('B',2),hidden,remove]
async function verify(space,expected){
 const {hits}=await send(request(space,{op:'search',query:'지도책'}))
 if(hits.length!==expected || expected && hits[0].text!=='Library atlas '+space)throw Error('WRONG_RESULT')
}
let busy=false
host.onFrontendMessage(async(m,user,session)=>{
 if(!user||!['seed','verify'].includes(m?.action))return
 const reply=line=>host.sendToFrontend({lm27:true,line},user,session?{frontendSessionId:session}:undefined)
 if(busy)return reply('시험 진행 중')
 busy=true
 try{
  const stamp='lm27/lab-start.txt'
  const current=async()=>{
   const {boot}=await host.rpcPool.read('lm27_lab_hub.boot')
   if(typeof boot!=='string'||!boot)throw Error('INVALID_HUB')
   return boot
  }
  const token=await current()
  if(m.action==='verify'){
   if(!await host.userStorage.exists(stamp,user))throw Error('NO_TICKET')
   if(await host.userStorage.read(stamp,user)===token)throw Error('RESTART_REQUIRED')
  }
  for(const step of steps){
   const exists=await host.userStorage.exists('lm27/tickets/'+step.requestId+'.json',user)
   if(!exists && m.action==='verify')throw Error('NO_TICKET')
   const result=exists?await tickets.recover(user,step.requestId):await tickets.submit(user,step)
   if(result.state!=='committed')throw Error('CHECK_STATUS')
   if(!exists && step===steps[0])await verify('A',1)
  }
  await verify('A',0)
  await verify('B',1)
  if(token!==await current())throw Error('HUB_CHANGED')
  if(m.action==='seed'){
   await host.userStorage.write(stamp,token,user)
   if(await host.userStorage.read(stamp,user)!==token)throw Error('STAMP_FAILED')
   reply('완료 · 서버를 재시작한 뒤 2번을 눌러 주세요.')
  }else reply('완료 · 허브 재기동 · A 철회 · B 보존 · 미래 인지 제외')
 }catch(e){reply(e.message==='RESTART_REQUIRED'?'서버 재시작 후 2번을 눌러 주세요.':'확인 필요 · '+String(e).slice(0,120))}
 finally{busy=false}
})
