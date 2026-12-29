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
  return {
    upsert(access        , item          ) { return commit(access,snapshot(item)) },
    revoke(access        , source        , revision        ) {
      return commit(access,{id:source,revision,removed:true})
    },
    search(access        , query        , limit=3, semantic                       = []) {
      requireValue(access.read===true,'DENIED')
      const key=scopeKey(access.scope)
      const cutoff=clock(access.cutoff)
      requireValue(Array.isArray(access.readers) && access.readers.length>0,'NO_READERS')
      const readers=Array.from(access.readers,id)
      requireValue(Number.isSafeInteger(limit) && limit>0 && limit<=50,'INVALID_LIMIT')
      requireValue(typeof query==='string' && query.length<=1024,'INVALID_QUERY')
      const allowed           =[]
      for(const row of spaces.get(key)?.values()??[]) {
        if ('removed' in row || row.eventAt>cutoff) continue
        if(readers.every(reader=>row.known.some(k=>k.reader===reader && k.at<=cutoff))) allowed.push(row)
      }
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
  case 'search': return {op:'search',query:command.query,limit:command.limit??3}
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
function durableHub(storage        , authorize          , limitBytes=3*1024*1024, cacheBytes=0){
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
   if(cmd.op==='search'){
    for(const row of m.rows) if(row.digest!==null){
     core.upsert({...access,write:true},await evidence(scope,dir,row))
    }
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
const {registerHub}=(()=>{
const requirePool=(host     )=>{
 if(host.host.capabilities['account-scoped-rpc-pool-v1']!==1) throw Error('ACCOUNT_RPC_UNAVAILABLE')
 return host.rpcPool
}
function registerHub(host     ,allowed                    ,authorize          ,cacheBytes=0){
 const pool=requirePool(host)
 const run=durableHub(host.userStorage,authorize,undefined,cacheBytes)
 return pool.handle('exchange',async ctx=>{
  const peer=ctx.requesterExtensionId
  if(!allowed.has(peer)||ctx.effectivePermissions.length)throw Error('DENIED')
  const message=await pool.read(peer+'.offer')           
  return run(peer,message)
 },{requires:[]})
}
return {registerHub}})()
registerHub(globalThis.spindle,new Set(['lm27_lab_client']),async(extension,space,branch)=>{
 if(!['A','B'].includes(space)||branch!=='root')throw Error('DENIED')
 return {scope:{account:'lab',extension,space,branch},read:true,write:true,readers:['E'],cutoff:10}
},2*1024*1024)
const boot=crypto.randomUUID()
globalThis.spindle.rpcPool.handle('boot',async ctx=>{
 if(ctx.requesterExtensionId!=='lm27_lab_client'||ctx.effectivePermissions.length)throw Error('DENIED')
 return {boot}
},{requires:[]})
