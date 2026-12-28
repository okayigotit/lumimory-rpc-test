// One in-flight envelope for this single-account probe. One test run at a time.
const host=globalThis.spindle,pool=host.rpcPool,hub='lm_probe_hub',store=host.userStorage
let active=null,tail=Promise.resolve(),busy=false
function check(value,code){if(!value)throw Error(code)}
const accountRpc=host.host?.capabilities?.['account-scoped-rpc-pool-v1']===1
if(accountRpc) pool.handle('offer',async ctx=>{
 check(ctx.requesterExtensionId===hub&&active!==null,'NO_OFFER')
 return active
},{requires:[]})
function call(op,space='a',value=null,id=crypto.randomUUID()){
 const task=tail.then(async()=>{
   active={op,space,value,id}
   try{
     const res=await pool.read(hub+'.exchange')
     check(res?.id===id,'MISMATCH')
     return res.value
   }finally{active=null}
 })
 tail=task.catch(()=>{});return task
}
const ticket='rpc-probe-ticket.txt'
async function suite(action,report,user){
 check(typeof user==='string'&&user.trim(),'NO_USER')
 const saveTicket=async id=>{
   await store.write(ticket,id,user)
   check(await store.read(ticket,user)===id,'TICKET_WRITE_FAILED')
 }
 if(action==='clear'){
   await call('clear')
   if(await store.exists(ticket,user))await store.delete(ticket,user)
   report('시험 기록 정리 완료');return
 }
 if(action==='resume'){
   const saved=await store.exists(ticket,user)?await store.read(ticket,user):null
   const job=await call('result')
   if(saved===null){
     check(job&&typeof job.id==='string'&&/^[a-f0-9-]{36}$/.test(job.id),'NO_TICKET_OR_JOB')
     await saveTicket(job.id)
     report('허브에서 접수 번호 복원 · 재시작 검증 전')
     report(job.done?'새 시험은 3번으로 접수하세요.':'12초 후 4번을 다시 누르세요.')
     return
   }
   const key=saved
   check(job?.id===key,'MISSING_JOB')
   if(!job.done){report('접수 확인 · 12초 후 다시 조회');return}
   const again=await call('submit','a',null,key)
   check(job.commits===1&&again.done&&again.commits===1,'DUPLICATE')
   report('동일 접수 ID 확인 · 완료 1회 · 중복 방지 확인');return
 }
 if(action==='slow'){
   const start=Date.now()
   let err=''
   try{await pool.read(hub+'.late')}catch(e){err=String(e)}
   const ms=Date.now()-start
   check(/timed out|timeout/i.test(err)&&ms>=9000&&ms<11500,'TIMEOUT_UNCONFIRMED')
   check(await call('echo','a',7)===7,'RECOVERY_FAILED')
   report('긴 요청 시간 초과 '+ms+'ms · 다음 왕복 정상');return
 }
 if(action==='submit'){
   const id=crypto.randomUUID()
   const job=await call('submit','a',null,id)
   check(job?.id===id&&!job.done,'NOT_ACCEPTED')
   await saveTicket(id)
   report('접수 완료 · 서버 재시작 후 복구 조회');return
 }
 check(action==='run','BAD_ACTION')
 await call('open','a');await call('open','b')
 await call('upsert','a','cup');await call('upsert','b','atlas')
 check(await call('search','a','cup')==='cup'&&await call('search','b','cup')===null,'ISOLATION')
 await call('upsert','a','atlas')
 check(await call('search','a','cup')===null&&await call('search','a','atlas')==='atlas','EDIT')
 await call('remove','a')
 check(await call('search','a','atlas')===null&&await call('search','b','atlas')==='atlas','REMOVE')
 report('두 공간 등록·조회·수정·삭제 확인')
 const before=Date.now(),arrived=[]
 await Promise.all(Array.from({length:100},(_,i)=>call('echo','a',i).then(x=>{check(x===i,'ORDER');arrived.push(x)})))
 check(arrived.length===100&&arrived.every((x,i)=>x===i),'ORDER')
 report('동시 제출 후 직렬 왕복 100/100 · '+(Date.now()-before)+'ms')
 let blocked=false
 try{await pool.read(hub+'.blocked')}catch(e){blocked=/permission/i.test(String(e))}
 check(blocked,'PERMISSION_UNCONFIRMED')
 report('권한 없는 요청 거부 확인')
}
host.onFrontendMessage(async(m,user,sess)=>{
 if(!user||!m||!['run','slow','submit','resume','clear'].includes(m.action))return
 const send=(line,end=false,ok=true)=>host.sendToFrontend({probe:1,line,end,ok},user,sess?{frontendSessionId:sess}:undefined)
 if(!accountRpc){send('이 호스트는 계정별 Shared RPC를 제공하지 않아요. 시험을 중단했어요.',true,false);return}
 if(busy){send('이미 시험 중',true,false);return}
 busy=true
 try{await suite(m.action,line=>send(line),user);send('완료',true)}
 catch(e){send('확인 필요 · '+String(e).slice(0,160),true,false)}
 finally{busy=false}
})
