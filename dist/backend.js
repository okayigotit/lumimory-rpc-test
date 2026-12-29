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
const host=globalThis.spindle,hub='lm27_lab04_hub'
const dispatch=registerClient(host,hub)
const send=(command,requestId=crypto.randomUUID())=>dispatch({v:1,space:'fixture',branch:'root',requestId,command})
const status=()=>host.rpcPool.read(hub+'.boot')
async function editTest(verify){
 const call=(command,requestId=crypto.randomUUID())=>dispatch({v:1,space:'edits',branch:'root',requestId,command})
 const put=async(revision,text)=>call({op:'upsert',item:{id:'book',revision,text,eventAt:1,cues:[],known:[{reader:'E',at:1}]}},'edit'+revision)
 const search=query=>call({op:'search',query})
 const has=async request=>(await call({op:'status',request})).state==='committed'
 if(!verify&&!await has('remove')){
  if(!await has('edit2')){
   await put(1,'old')
   await call({op:'index',refs:[{id:'book',revision:1}]})
   if((await search('indirect')).hits[0]?.text!=='old')throw Error('OLD_MISSING')
   await put(2,'updated')
   if((await search('old')).hits.length)throw Error('STALE')
  }
  await call({op:'index',refs:[{id:'book',revision:2}]})
  if((await search('indirect')).hits[0]?.text!=='updated')throw Error('EDIT')
  await call({op:'revoke',id:'book',revision:3},'remove')
 }
 if(!await has('remove')||(await search('updated')).hits.length)throw Error('REVOKE')
 if(!verify)await call({op:'index',refs:[]})
}
let busy=false
host.onFrontendMessage(async(m,user,session)=>{
 if(!user||!['seed','verify'].includes(m?.action))return
 const reply=line=>host.sendToFrontend({lm27:true,line},user,session?{frontendSessionId:session}:undefined)
 if(busy)return reply('진행 중')
 busy=true
 try{
  const stamp='lm27/start04.txt'
  const {boot}=await status()
  if(!boot)throw Error('NO_HUB')
  const refs=['atlas','cup'].map(id=>({id,revision:1}))
  if(m.action==='seed'){
   await editTest(false)
   for(const ref of refs){
    await send({op:'upsert',item:{...ref,text:ref.id,eventAt:1,cues:['library'],known:[{reader:'E',at:2}]}},'put-'+ref.id)
   }
   await send({op:'index',refs})
   const again=await send({op:'index',refs})
   if(again.result.skipped!==2||boot!==(await status()).boot)throw Error('INDEX_REPLAY')
   await host.userStorage.write(stamp,boot,user)
   return reply('완료 · Int8 저장과 중복 방지 확인. 서버 재시작 후 2번을 눌러 주세요.')
  }
  if(!await host.userStorage.exists(stamp,user))throw Error('NO_TICKET')
  if(await host.userStorage.read(stamp,user)===boot)return reply('서버 재시작 후 2번을 눌러 주세요.')
  const q={op:'search',query:'indirect'}
  const local=await send({...q,localOnly:true})
  const result=await send(q)
  await editTest(true)
  const end=await status()
  if(end.boot!==boot||end.documents!==0||local.hits.length||result.report.mode!=='reranked'||
    result.hits[0]?.id!=='cup'||result.report.calls.length!==2)throw Error('VERIFY_FAILED')
  reply('완료 · 허브 재기동 · Int8 복원 · 문서 재호출 0 · 수정·철회 유지 · 모의 재정렬 통과')
 }catch(e){reply('확인 필요 · '+String(e).slice(0,120))}
 finally{busy=false}
})
