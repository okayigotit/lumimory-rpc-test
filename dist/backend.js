"use strict"
const {createHub}=(()=>{
const requireValue                                                          = (condition, code) => {
  if (!condition) throw new Error(code)
}
function id(s        ) {
  requireValue(typeof s === 'string' && s.length <= 256 && s.trim() === s && s.length && !/[\x00-\x1f]/.test(s),'INVALID_ID')
  return s
}
function clock(n        ) {
  requireValue(Number.isSafeInteger(n) && n >= 0, 'INVALID_TIME')
  return n
}
function scopeKey(s       ) {
  return JSON.stringify([id(s.account), id(s.extension), id(s.space), id(s.branch)])
}
function cleanText(s        ) {
  requireValue(typeof s === 'string' && s.trim().length && s.length <= 65536,'INVALID_TEXT')
  return s
}
function snapshot(item          )           {
  requireValue(Array.isArray(item.cues) && item.cues.length <= 64 && Array.isArray(item.known) && item.known.length > 0,'INVALID_EVIDENCE')
  const known = Array.from(item.known, k => ({reader:id(k.reader),at:clock(k.at)}))
  requireValue(new Set(known.map(k=>k.reader)).size === known.length,'AMBIGUOUS_READER')
  return {id:id(item.id), revision:item.revision, eventAt:clock(item.eventAt),
    text:cleanText(item.text), cues:Array.from(item.cues,cleanText), known}
}
function terms(s        ) {
  const tokens           = []
  for (const word of s.normalize('NFKC').toLowerCase().match(/[가-힣]+|[a-z0-9]+/g) ?? []) {
    if (!/^[가-힣]/.test(word)) tokens.push(word)
    else {
      for (let i=0;i<word.length;i++) {
        tokens.push(word[i] )
        if (i+1<word.length) tokens.push(word.slice(i,i+2))
      }
    }
  }
  return tokens
}
function queryTerms(s        ) {
  const q = new Set        ()
  for (const w of s.normalize('NFKC').toLowerCase().match(/[가-힣]+|[a-z0-9]+/g) ?? []) {
    if (w.length === 1 || !/^[가-힣]/.test(w)) q.add(w)
    else for (let i=1;i<w.length;i++) q.add(w.slice(i-1,i+1))
  }
  return q
}
function rank(rows            , query        , limit        )        {
  const q = queryTerms(query)
  if (!q.size || !rows.length) return []
  const df = new Map               ()
  const docs = rows.map(row=>{
    const words=terms([row.text,...row.cues].join(' '))
    const tf=new Map               ()
    for (const w of words) if(q.has(w)) tf.set(w,(tf.get(w)??0)+1)
    for (const w of tf.keys()) df.set(w,(df.get(w)??0)+1)
    return {row,tf,len:words.length}
  })
  const mean=docs.reduce((n,d)=>n+d.len,0)/docs.length || 1
  return docs.map(({row,tf,len})=>{
    let score=0
    for(const [term,n] of tf) {
      const count=df.get(term) 
      const weight=Math.log(1+(docs.length-count+0.5)/(count+0.5))
      score+=weight*n*2.2/(n+1.2*(0.25+0.75*len/mean))
    }
    return {row,score}
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score || b.row.eventAt-a.row.eventAt ||
    (a.row.id<b.row.id?-1:a.row.id>b.row.id?1:0)).slice(0,limit)
    .map(({row:{id,revision,eventAt,text}})=>({id,revision,eventAt,text}))
}
function fuse(visible            , lexical             , semantic                      , limit        )        {
  const allowed = new Map(visible.map(row=>[row.id,row]         ))
  const scores = new Map               ()
  for(const list of [lexical,semantic]) {
    const seen = new Set        ()
    for(const item of list) {
      const row=allowed.get(item.id)
      if (!row || row.revision!==item.revision || seen.has(item.id)) continue
      seen.add(item.id)
      scores.set(item.id,(scores.get(item.id)??0)+1/(60+seen.size))
    }
  }
  return Array.from(scores).sort((a,b)=>b[1]-a[1]).slice(0,limit).map(([key])=>{
    const {id,revision,eventAt,text}=allowed.get(key) 
    return {id,revision,eventAt,text}
  })
}
function createHub() {
  const spaces=new Map                        ()
  function commit(access        , next     ) {
    requireValue(access.write===true,'DENIED')
    const key=scopeKey(access.scope)
    id(next.id)
    requireValue(Number.isSafeInteger(next.revision) && next.revision>0,'INVALID_REVISION')
    const rows=spaces.get(key) ?? new Map            ()
    const prev=rows.get(next.id)
    if (prev) {
      requireValue(next.revision>=prev.revision,'STALE')
      if(next.revision===prev.revision) {
        requireValue(JSON.stringify(next)===JSON.stringify(prev),'CONFLICT')
        return 'unchanged'
      }
      requireValue(!('removed' in prev),'REVOKED')
    }
    rows.set(next.id,next)
    spaces.set(key,rows)
    return 'applied'
  }
  function visible(access       ){
      requireValue(access.read===true,'DENIED')
      const key=scopeKey(access.scope)
      const cutoff=clock(access.cutoff)
      requireValue(Array.isArray(access.readers) && access.readers.length>0,'NO_READERS')
      const readers=Array.from(access.readers,id)
      const allowed           =[]
      for(const row of spaces.get(key)?.values()??[]) {
        if ('removed' in row || row.eventAt>cutoff) continue
        if(readers.every(reader=>row.known.some(k=>k.reader===reader && k.at<=cutoff))) allowed.push(row)
      }
      return allowed
  }
  return {
    indexRows(access       ,refs                                          ){
      const allowed=new Map(visible(access).map(r=>[r.id,r]         ))
      return refs.map(ref=>{
        const row=allowed.get(ref.id)
        requireValue(row && row.revision===ref.revision,'STALE_OR_HIDDEN')
        return {id:row.id,revision:row.revision,input:[row.text,...row.cues].join(' ')}
      })
    },
    candidates(access       ){return visible(access).map(({id,revision})=>({id,revision}))},
    upsert(access        , item          ) { return commit(access,snapshot(item)) },
    revoke(access        , source        , revision        ) {
      return commit(access,{id:source,revision,removed:true})
    },
    search(access        , query        , limit=3, semantic                       = []) {
      requireValue(access.read===true,'DENIED')
      requireValue(Number.isSafeInteger(limit) && limit>0 && limit<=50,'INVALID_LIMIT')
      requireValue(typeof query==='string' && query.length<=1024,'INVALID_QUERY')
      const allowed=visible(access)
      requireValue(Array.isArray(semantic) && semantic.length <= 256,'INVALID_CANDIDATES')
      if(!query.trim()) return []
      if (!semantic.length) return rank(allowed,query,limit)
      return fuse(allowed,rank(allowed,query,256),semantic,limit)
    }
  }
}
return {createHub}})()
const {durableHub}=(()=>{
const bytes=(s       )=>new TextEncoder().encode(s)
async function hash(s       ){
 const result=await crypto.subtle.digest('SHA-256',bytes(s))
 return Array.from(new Uint8Array(result),x=>x.toString(16).padStart(2,'0')).join('')
}
function check(value        ,code       )                {
 if(!value) throw new Error(code)
}
function name(s       ){
 check(typeof s==='string' && s.length>0 && s.length<=256 && s===s.trim() && !/[\x00-\x1f]/.test(s),'INVALID_ID')
 return s
}
function token(s       ){
 check(/^[a-f0-9]{64}$/.test(s),'CORRUPT')
 return s
}
function clean(command        )         {
 switch(command.op){
  case 'status': return {op:'status',request:name(command.request)}
  case 'search': return {op:'search',query:command.query,limit:command.limit??3,localOnly:command.localOnly===true}
  case 'index':
   check(Array.isArray(command.refs)&&command.refs.length<=32,'INVALID_BATCH')
   return {op:'index',refs:command.refs.map(r=>({id:name(r.id),revision:r.revision}))}
  case 'revoke': return {op:'revoke',id:name(command.id),revision:command.revision}
  case 'upsert': {
   const {id,revision,eventAt,text,cues,known}=command.item
   check(Array.isArray(known)&&known.length<=256,'INVALID_KNOWLEDGE')
   return {op:'upsert',item:{id:name(id),revision,eventAt,text,cues,
     known:known.map(k=>({reader:k.reader,at:k.at}))}}
  }
  default: throw new Error('INVALID_OPERATION')
 }
}
async function manifest(storage        ,path       ,scope       )                  {
 if(!await storage.exists(path)) return {version:1,scope,rows:[],receipts:[]}
 const envelope=JSON.parse(await storage.read(path))
 check(typeof envelope.body==='string' && await hash(envelope.body)===envelope.digest,'CORRUPT')
 const m         =JSON.parse(envelope.body)
 check(m.version===1 && m.scope===scope && Array.isArray(m.rows)&&Array.isArray(m.receipts),'BAD_MANIFEST')
 check(new Set(m.rows.map(r=>name(r.id))).size===m.rows.length,'CORRUPT')
 return m
}
async function loadRow(storage        ,dir       ,row      ){
 const raw=await storage.read(dir+token(row.digest )+'.json')
 check(await hash(raw)===row.digest,'CORRUPT')
 const data         =JSON.parse(raw)
 check(data.id===row.id && data.revision===row.revision,'CORRUPT')
 return {data,size:bytes(raw).length}
}
function durableHub(storage        , authorize          , limitBytes=3*1024*1024, cacheBytes=0, lookup        ){
 const cache=new Map                                    ()
 let cachedScope='',used=0
 function reset(scope       ){
  cache.clear()
  used=0
  cachedScope=scope
 }
 async function evidence(scope       ,dir       ,row      ){
  if(!cacheBytes)return (await loadRow(storage,dir,row)).data
  if(scope!==cachedScope)reset(scope)
  const key=token(row.digest )
  const current=cache.get(key)
  if(current){
   check(current.data.id===row.id && current.data.revision===row.revision,'CORRUPT')
   return current.data
  }
  const item=await loadRow(storage,dir,row)
  if(scope===cachedScope && used+item.size<=cacheBytes){
   cache.set(key,item)
   used+=item.size
  }
  return item.data
 }
 const locks=new Map                      ()
 async function run(peer       ,request        ){
  const r        =JSON.parse(JSON.stringify(request))
  check(r.v===1,'VERSION')
  const space=name(r.space),branch=name(r.branch),requestId=name(r.requestId)
  const cmd=clean(r.command)
  const fingerprint=JSON.stringify(cmd)
  check(bytes(fingerprint).length<=256*1024,'REQUEST_TOO_LARGE')
  const grant=async()=>{
   const g=await authorize(name(peer),space,branch)
   check(g?.scope?.extension===peer && g.scope.space===space && g.scope.branch===branch,'DENIED')
   name(g.scope.account)
   check(cmd.op==='search'?g.read===true:g.write===true,'DENIED')
   return JSON.parse(JSON.stringify(g))          
  }
  const access=await grant()
  const recheck=async()=>check(JSON.stringify(await grant())===JSON.stringify(access),'GRANT_CHANGED')
  const scope=await hash(JSON.stringify([access.scope.account,peer,space,branch]))
  const dir='lm27/'+scope+'/',head=dir+'head.json'
  const execute=async()=>{
   await recheck()
   const m=await manifest(storage,head,scope)
   if(cmd.op==='status'){
    const receipt=m.receipts.find(x=>x.requestId===cmd.request)
    await recheck()
    return {requestId,state:receipt?'committed':'unknown',sequence:receipt?.sequence}
   }
   const core=createHub()
   if(cmd.op==='search'||cmd.op==='index'){
    if(cmd.op==='index')check(access.read===true&&lookup?.sync,'INDEX_DISABLED')
    for(const row of m.rows) if(row.digest!==null){
     core.upsert({...access,write:true},await evidence(scope,dir,row))
    }
    if(lookup && (cmd.op==='index'||!cmd.localOnly)){
     const guard=async()=>{
      const latest=await manifest(storage,head,scope)
      check(JSON.stringify(latest)===JSON.stringify(m),'STALE_HEAD')
      await recheck()
     }
     if(cmd.op==='index'){
      const active=new Map(m.rows.filter(r=>r.digest!==null).map(r=>[r.id,r.revision]         ))
      const result=await lookup.sync (core,access,cmd.refs,guard,active)
      await guard()
      return {requestId,state:'indexed',result}
     }
     const result=await lookup(core,access,cmd.query,cmd.limit??3,guard)
     await guard()
     return {requestId,state:'ok',...result}
    }
    check(cmd.op==='search','INDEX_DISABLED')
    const hits=core.search(access,cmd.query,cmd.limit)
    await recheck()
    return {requestId,state:'ok',hits}
   }
   const digest=await hash(fingerprint)
   const before=m.receipts.find(x=>x.requestId===requestId)
   if(before){
    check(before.digest===digest,'REQUEST_CONFLICT')
    await recheck()
    return {requestId,state:'committed',sequence:before.sequence,replay:true}
   }
   const {id,revision}=cmd.op==='upsert'?cmd.item:cmd
   const index=m.rows.findIndex(row=>row.id===id)
   const prior=m.rows[index]
   if(prior){
    if(prior.digest===null) core.revoke(access,id,prior.revision)
    else core.upsert(access,(await loadRow(storage,dir,prior)).data)
   }
   if(cmd.op==='upsert') core.upsert(access,cmd.item)
   else core.revoke(access,id,revision)
   const raw=cmd.op==='upsert'?JSON.stringify(cmd.item):null
   const row      ={id,revision,digest:raw===null?null:await hash(raw)}
   if(index<0)m.rows.push(row)
   else m.rows[index]=row
   const sequence=m.receipts.length+1
   m.receipts.push({requestId,digest,sequence})
   const body=JSON.stringify(m)
   const envelope=JSON.stringify({body,digest:await hash(body)})
   check(bytes(envelope).length<=limitBytes,'MANIFEST_FULL')
   if(raw!==null && row.digest!==prior?.digest){
    const path=dir+row.digest+'.json'
    await storage.write(path,raw)
    check(await storage.read(path)===raw,'VERIFY_FAILED')
   }
   const pending=dir+'pending.json'
   await storage.write(pending,envelope)
   check(await storage.read(pending)===envelope,'VERIFY_FAILED')
   await recheck()
   if(cachedScope===scope && prior?.digest){
    const old=cache.get(prior.digest)
    if(old){cache.delete(prior.digest);used-=old.size}
   }
   try { await storage.move(pending,head) }
   catch { throw new Error('CHECK_STATUS') }
   await recheck()
   return {requestId,state:'committed',sequence,replay:false}
  }
  const result=(locks.get(scope)??Promise.resolve()).then(execute)
  const barrier=result.then(()=>{},()=>{})
  locks.set(scope,barrier)
  try{return await result}finally{if(locks.get(scope)===barrier)locks.delete(scope)}
 }
 return run
}
return {durableHub}})()
const {lookupFor,indexBatch,vectorPlan}=(()=>{
async function timed   (task                                 ,ms       ){
 const controller=new AbortController()
 let timer                                        
 const deadline=new Promise       ((_,reject)=>{
  timer=setTimeout(()=>{controller.abort();reject(Error('TIMEOUT'))},ms)
 })
 try{return await Promise.race([task(controller.signal),deadline])}
 finally{clearTimeout(timer)}
}
function lookupFor(resolve                           ,timeout=2500)       {
 if(!Number.isSafeInteger(timeout)||timeout<1||timeout>3000)throw Error('INVALID_TIMEOUT')
 return async(core,access,q,limit,guard)=>{
  const report       ={mode:'bm25',attempts:[],failed:[],pairs:0}
  let hits=core.search(access,q,limit)
  const refs=core.candidates(access)
  const plan=q.trim()&&refs.length?resolve(access):undefined
  if(plan){
   const semantic=plan.prepare?.(access,refs)
   if(semantic){
    await plan.approve('embedding',1)
    await guard()
    report.attempts.push('embedding')
    let list      =[]
    try{list=await timed(s=>semantic(q,s),timeout)}
    catch{report.failed.push('embedding')}
    if(list.length){
     const ids=new Map(refs.map(x=>[x.id,x.revision]))
     const valid=list.filter(x=>ids.has(x.id)&&ids.get(x.id)===x.revision).slice(0,256)
     if(valid.length){
      hits=core.search(access,q,Math.max(limit,8),valid)
      report.mode='rrf'
     }
    }
   }
   if(report.mode==='rrf'&&plan.rerank&&hits.length>1&&limit<=8){
    const docs=hits.map(h=>h.text)
    await plan.approve('rerank',docs.length)
    await guard()
    report.pairs=docs.length
    report.attempts.push('rerank')
    try{
     const order=await timed(s=>plan.rerank (q,docs,s),timeout)
     if(order.length!==hits.length||new Set(order).size!==hits.length||
        !order.every(i=>Number.isInteger(i)&&i>=0&&i<hits.length))throw Error('INVALID_ORDER')
     hits=order.map(i=>hits[i] )
     report.mode='reranked'
    }catch{report.failed.push('rerank')}
   }
  }
  await guard()
  return {hits:hits.slice(0,limit),report}
 }
}
function unit(v         ,size       ){
 if(!Array.isArray(v)||v.length!==size||size<1||size>16384||
    !Array.from(v).every(Number.isFinite))throw Error('INVALID_VECTOR')
 const norm=Math.hypot(...v)
 if(!Number.isFinite(norm)||!norm)throw Error('INVALID_VECTOR')
 return v.map(x=>x/norm)
}
function vectorPlan(config  
 )     {
 const {model,dimensions,rank}=config
 return {
  approve:config.approve,
  prepare(access,refs){
   const rows                       =[]
   for(const ref of refs){
    const stored=config.read(access,ref)
    if(!stored||stored.model!==model)continue
    try{rows.push({ref,v:unit(stored.values,dimensions)})}catch{continue}
   }
   if(!rows.length)return
   return async(query,signal)=>{
    const out=await config.embed({model,input:[config.queryPrefix+query]},signal)   
    if((out.model!==undefined&&out.model!==model)||out.data.length!==1||out.data[0] .index!==0)throw Error('MODEL')
    const q=unit(out.data[0] .embedding,dimensions)
    return rows.map(({ref,v})=>({ref,score:v.reduce((n,x,i)=>n+x*q[i] ,0)}))
     .sort((a,b)=>b.score-a.score).slice(0,256).map(x=>x.ref)
   }
  },
  rerank:rank?async(query,documents,signal)=>{
   const out=await rank.post({model:rank.model,query,documents,top_n:documents.length},signal)   
   if((out.model!==undefined&&out.model!==rank.model)||!Array.isArray(out.results)||
      out.results.some(x=>!Number.isFinite(x.relevance_score)))throw Error('INVALID_RANK')
   return out.results.slice().sort((a,b)=>b.relevance_score-a.relevance_score).map(x=>x.index)
  }:undefined
 }
}
async function indexBatch(core     ,access       ,refs      ,guard      ,config  
 ){
 if(!access.write||!refs.length||refs.length>32||new Set(refs.map(r=>r.id)).size!==refs.length)
  throw Error('INVALID_BATCH')
 const rows=core.indexRows(access,refs)
 const input=rows.map(r=>config.passagePrefix+r.input)
 if(input.join('').length>65536)throw Error('BATCH_TOO_LARGE')
 await config.approve(rows.length)
 await guard()
 const response=await timed(signal=>config.embed({model:config.model,input},signal),3000)   
 await guard()
 core.indexRows(access,rows)
 if(response.model!==undefined&&response.model!==config.model)throw Error('MODEL')
 if(!Array.isArray(response.data)||response.data.length!==rows.length)throw Error('BAD_BATCH')
 const ordered=Array.from(response.data).sort((a,b)=>a.index-b.index)
 return rows.map(({id,revision},i)=>{
  const item=ordered[i] 
  if(item.index!==i)throw Error('BAD_BATCH')
  return {id,revision,model:config.model,values:unit(item.embedding,config.dimensions)}
 })
}
return {lookupFor,indexBatch,vectorPlan}})()
const {persistentLookup}=(()=>{
const bytes=(s       )=>new TextEncoder().encode(s)
async function digest(s       ){
 const raw=await crypto.subtle.digest('SHA-256',bytes(s))
 return Array.from(new Uint8Array(raw),v=>v.toString(16).padStart(2,'0')).join('')
}
function packVector(values         ,format                  ){
 if(!values.length||values.length>16384||!values.every(Number.isFinite))throw Error('INVALID_VECTOR')
 const peak=Math.max(...values.map(Math.abs))
 if(!peak)throw Error('ZERO_VECTOR')
 const width=format==='i8'?1:4
 const buf=new DataView(new ArrayBuffer(width*values.length))
 values.forEach((x,i)=>{
  if(width===1)buf.setInt8(i,Math.round(x/peak*127))
  else buf.setFloat32(i*4,x,true)
 })
 let raw=''
 for(const b of new Uint8Array(buf.buffer))raw+=String.fromCharCode(b)
 return btoa(raw)
}
function unpackVector(value       ,format                  ,size       ){
 const raw=atob(value)
 if(raw.length!==size*(format==='i8'?1:4))throw Error('VECTOR_SIZE')
 const view=new DataView(Uint8Array.from(raw,c=>c.charCodeAt(0)).buffer)
 return Array.from({length:size},(_,i)=>format==='i8'?view.getInt8(i):view.getFloat32(i*4,true))
}
function meter(p        ,calls       ,phase      ,post     )     {
 return async(body,signal)=>{
  const start=Date.now(),target=phase==='rerank'?p.rank :p
  const req=body                                         
  const call     ={phase,provider:target.provider,model:target.model,
   count:req.input?.length??req.documents?.length??0,ms:0,tokens:null,costKRW:null,outcome:'unknown'}
  calls.push(call)
  try{
   const answer=await post(body,signal)
   if(!signal.aborted){
    const n=(answer                                   )?.usage?.total_tokens
    if(typeof n==='number'&&Number.isSafeInteger(n)&&n>=0)call.tokens=n
    call.outcome='response'
   }
   return answer
  }finally{call.ms=Date.now()-start}
 }
}
function persistentLookup(store        ,resolve                              ,maxBytes=3*1024*1024)       {
 async function open(a       ,p        ){
  const {account,extension,space,branch}=a.scope
  if(!p.model||!p.provider||!Number.isInteger(p.dimensions)||p.dimensions<1||p.dimensions>16384||
     !['f32','i8'].includes(p.format))throw Error('INVALID_PROFILE')
  const key=await digest(JSON.stringify([1,account,extension,space,branch,p.provider,p.model,
   p.dimensions,p.format,p.passagePrefix]))
  const path='lm27/vectors/'+key+'.json'
  let state         ={key,rows:[],pending:[],last:null}
  if(await store.exists(path)){
   const data=JSON.parse(await store.read(path))
   const parsed         =data.snapshot
   if(parsed.key!==key||!Array.isArray(parsed.rows)||!Array.isArray(parsed.pending)||
    await digest(JSON.stringify(parsed))!==data.digest)throw Error('VECTOR_CORRUPT')
   state=parsed
  }
  async function save(guard                  ){
   const raw=JSON.stringify({snapshot:state,digest:await digest(JSON.stringify(state))})
   if(bytes(raw).length>maxBytes)throw Error('VECTOR_FULL')
   await store.write(path+'.tmp',raw)
   if(await store.read(path+'.tmp')!==raw)throw Error('VECTOR_VERIFY')
   await guard()
   await store.move(path+'.tmp',path)
  }
  return {state,save}
 }
 const lookup       =async(core,a,q,limit,guard)=>{
  const p=q.trim()?resolve(a):undefined,calls       =[]
  const local=async(reason       )=>({
   hits:core.search(a,q,limit),report:{mode:'bm25'         ,attempts:[],failed:[],pairs:0,reason,calls}
  })
  if(!p)return local('local')
  let state         
  try{state=(await open(a,p)).state}catch{return local('index-unavailable')}
  const byId=new Map(state.rows.map(r=>[r.id,r]         ))
  const plan=vectorPlan({...p,embed:meter(p,calls,'embedding',p.embed),
   rank:p.rank&&{model:p.rank.model,post:meter(p,calls,'rerank',p.rank.post)},
   read:(_,ref)=>{
    const row=byId.get(ref.id)
    if(!row||row.revision!==ref.revision)return
    return {model:p.model,values:unpackVector(row.value,p.format,p.dimensions)}
   }})
  const result=await lookupFor(()=>plan)(core,a,q,limit,guard)
  return {...result,report:{...result.report,calls}}
 }
 lookup.sync=async(core,a,refs,guard,active)=>{
  const p=resolve(a)
  if(!p)throw Error('INDEX_DISABLED')
  if(new Set(refs.map(x=>x.id)).size!==refs.length)throw Error('DUPLICATE_ID')
  core.indexRows(a,refs)
  const {state,save}=await open(a,p)
  if(state.pending.length){
   if(refs.length||!p.reconcile||await p.reconcile(state.pending.map(r=>({...r})))!=='acknowledge')
    throw Error('CHECK_INDEX_BILLING')
   state.pending=[]
   await save(guard)
   return {acknowledged:true,indexed:0,calls:[]}
  }
  const before=state.rows.length
  state.rows=state.rows.filter(r=>active.get(r.id)===r.revision)
  const removed=before-state.rows.length
  const seen=new Set(state.rows.map(r=>r.id))
  const fresh=refs.filter(r=>!seen.has(r.id))
  const calls       =[]
  if(fresh.length){
   if(p.maxText&&core.indexRows(a,fresh).some(r=>p.passagePrefix.length+r.input.length>p.maxText ))
    throw Error('TEXT_TOO_LONG')
   const length=4*Math.ceil(p.dimensions*(p.format==='i8'?1:4)/3)
   const projected={...state,rows:state.rows.concat(fresh.map(r=>({...r,value:'A'.repeat(length)})))}
   if(bytes(JSON.stringify(projected)).length+512+bytes(p.provider+p.model).length>maxBytes)throw Error('VECTOR_FULL')
   const batch=await indexBatch(core,a,fresh,guard,{...p,embed:meter(p,calls,'documents',p.documentEmbed??p.embed),
    approve:async n=>{
     await p.approve('documents',n)
     state.pending=fresh
     await save(guard)
    }})
   state.rows.push(...batch.map(({id,revision,values})=>({id,revision,value:packVector(values,p.format)})))
   state.pending=[]
   state.last=calls[0] 
  }
  if(removed||fresh.length)await save(guard)
  return {indexed:fresh.length,skipped:refs.length-fresh.length,removed,calls}
 }
 return lookup
}
return {persistentLookup}})()
const {registerHub}=(()=>{
const requirePool=(host     )=>{
 if(host.host.capabilities['account-scoped-rpc-pool-v1']!==1) throw Error('ACCOUNT_RPC_UNAVAILABLE')
 return host.rpcPool
}
function registerHub(host     ,allowed                    ,authorize          ,cacheBytes=0,lookup        ){
 const pool=requirePool(host)
 const run=durableHub(host.userStorage,authorize,undefined,cacheBytes,lookup)
 return pool.handle('exchange',async ctx=>{
  const peer=ctx.requesterExtensionId
  if(!allowed.has(peer)||ctx.effectivePermissions.length)throw Error('DENIED')
  const message=await pool.read(peer+'.offer')           
  return run(peer,message)
 },{requires:[]})
}
return {registerHub}})()
const host=globalThis.spindle, peer='lm27_lab04_client'
const boot=crypto.randomUUID()
let documents=0
const lookup=persistentLookup(host.userStorage,()=>({
 provider:'fixture',model:'demo',queryPrefix:'Q ',passagePrefix:'P ',dimensions:3,format:'i8',
 approve:async()=>{},
 embed:async({input})=>({data:input.map((text,index)=>{
  if(text.startsWith('P '))documents++
  return {index,embedding:text.includes('cup')?[0,1,0]:[1,0,0]}
 })}),
 rank:{provider:'fixture',model:'cross',post:async({documents})=>({
  results:documents.map((doc,index)=>({index,relevance_score:doc.includes('cup')?1:0}))
 })}
}))
registerHub(host,new Set([peer]),async(extension,space,branch)=>{
 if(!['fixture','edits'].includes(space)||branch!=='root')throw Error('DENIED')
 return {scope:{account:'lab',extension,space,branch},read:true,write:true,readers:['E'],cutoff:10}
},2*1024*1024,lookup)
host.rpcPool.handle('boot',async ctx=>{
 if(ctx.requesterExtensionId!==peer||ctx.effectivePermissions.length)throw Error('DENIED')
 return {boot,documents}
},{requires:[]})
