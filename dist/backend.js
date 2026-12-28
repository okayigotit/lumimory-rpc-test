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
 if(action.endsWith('2'))return runStorage(action,user,report)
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
 if(!user||!m||!['run','slow','submit','resume','clear','prepare2','inspect2','clean2'].includes(m.action))return
 const send=(line,end=false,ok=true)=>host.sendToFrontend({probe:1,line,end,ok},user,sess?{frontendSessionId:sess}:undefined)
 if(!accountRpc){send('이 호스트는 계정별 Shared RPC를 제공하지 않아요. 시험을 중단했어요.',true,false);return}
 if(busy){send('이미 시험 중',true,false);return}
 busy=true
 try{await suite(m.action,line=>send(line),user);send('완료',true)}
 catch(e){
  const msg=String(e)
  const hints={RESTART_REQUIRED:'아직 같은 허브입니다. 서버를 재시작한 후 6번을 눌러 주세요.',START_WITH_5:'먼저 5번을 실행하세요.',BAD_OP:'허브를 0.2.0으로 업데이트하세요.',UPDATE_HUB:'허브를 0.2.0으로 업데이트하세요.'}
  const key=Object.keys(hints).find(k=>msg.includes(k))
  send('확인 필요 · '+(key?hints[key]:msg.slice(0,160)),true,false)
 }
 finally{busy=false}
})

const ticket2='rpc-probe-v2/ticket.json',temp2='rpc-probe-v2/ticket.tmp'
async function runStorage(action,user,report){
 const started=Date.now()
 const info=await call('v2info')
 check(info?.version==='0.2.0','UPDATE_HUB')
 if(action==='clean2'){
  check(await call('v2clear')===true,'CLEAR_FAILED')
  for(const f of [ticket2,temp2])if(await store.exists(f,user))await store.delete(f,user)
  report('02 시험 파일만 정리 완료');return
 }
 if(action==='prepare2'){
  const run=crypto.randomUUID()
  const data=JSON.stringify({run,previous:info.incarnation})
  await store.write(temp2,data,user)
  check(await store.read(temp2,user)===data,'TICKET_VERIFY')
  await store.move(temp2,ticket2,user)
  check(await store.read(ticket2,user)===data,'TICKET_MOVE')
  const result=await call('v2prepare','a',null,run)
  check(result.incarnation===info.incarnation,'WORKER_CHANGED')
  report('두 공간 저장·수정·철회 확인 · 허브 파일 '+result.size+' B · '+(Date.now()-started)+' ms')
  report('태블릿의 루미버스 서버를 재시작한 뒤 6번을 눌러 주세요.')
  return
 }
 check(action==='inspect2','INVALID_PROBE')
 check(await store.exists(ticket2,user),'START_WITH_5')
 const files=await store.list('rpc-probe-v2',user)
 check(files.includes('ticket.json'),'TICKET_LIST')
 const {run,previous}=JSON.parse(await store.read(ticket2,user))
 check(typeof previous==='string'&&typeof run==='string'&&/^[a-f0-9-]{36}$/.test(run),'BAD_TICKET')
 check(info.incarnation!==previous,'RESTART_REQUIRED')
 const result=await call('v2inspect','a',null,run)
 check(info.incarnation===result.incarnation,'WORKER_CHANGED')
 report('허브 재기동 확인 · A 철회 유지 · B 보존 · 미반영 파일 분리')
 report('허브 파일 '+result.size+' B · 조회 '+(Date.now()-started)+' ms')
}
