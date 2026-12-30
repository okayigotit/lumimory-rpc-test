"use strict"
const {createHub}=(()=>{
// LM27-01. Only the host adapter may construct a grant. Never deserialize it from an RPC body.
                                                                                                   
                                                                                                                          
                                 
                                                                                      
                                                  
  
                                                                     
                                                          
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
// Retain ordinary bigrams. A one-syllable noun must have an actual word boundary.
// A short surface form may itself be a noun, so do not strip it destructively.
const particles=/^(?:은|는|이|가|을|를|과|와|도|만|에|의|로|으로|에서|까지|부터|에게|에는|에도|에서만|으로는|로는|이라도|라도|처럼|보다|한테|에만|조차|밖에|까지는|으로도)$/
// Some common two-syllable nouns resemble stem + particle. Keep them intact.
const wholeWords=new Set(('종이 송이 높이 길이 놀이 먹이 살이 같이 한도 지도 고도 포도 온도 인도 기도 수도 속도 양도 궤도 도로 미로 근로 내과 치과 학과 평가 작가 국가 휴가 화가 사과 가을 마을').split(' '))
// Transparent compounds often used as props. Avoid generic suffix matching (월드컵 / 발표).
const compounds=/^(?:보온컵|유리컵|종이컵|머그컵|물컵|찻잔|기차표|승차표|차표|대문|현관문|뒷문|정문|백합꽃|장미꽃)$/
function shortNoun(w       ){
 if(wholeWords.has(w))return ''
 if(w.length===1)return w
 if(w.length>4||!particles.test(w.slice(1)))return ''
 const tail=w.slice(1),jong=(w.charCodeAt(0)-44032)%28
 if(/^(은|이|을|과|이라도)$/.test(tail)&&!jong)return ''
 if(/^(는|가|를|와|라도)$/.test(tail)&&jong)return ''
 if(/^으로/.test(tail)&&(!jong||jong===8))return ''
 if(/^로/.test(tail)&&jong&&jong!==8)return ''
 return w[0] 
}
// Conservative inflection families. Keep the prefix so unrelated verbs with a shared ending do not match.
const endings                      ={겼:'기',긴:'기',렸:'리',린:'리',였:'이',인:'이',뀌었:'뀌',뀐:'뀌',했:'하',한:'하',웠:'우',운:'우'}
function predicate(w       ){
 const m=/^([가-힣]+?)(겼|렸|였|뀌었|했|웠|긴|린|인|뀐|한|운|기|리|이|뀌|하)(다|어|어요|고|는|던|지만|을|는데|지)?$/.exec(w)
 if(!m)return ''
 const [,stem,end,ending]=m
 if(!ending&&!/^(긴|린|인|뀐|한|운)$/.test(end ))return ''
 return stem +(endings[end ]??end )
}
function wordsOf(s       ){return s.normalize('NFKC').toLowerCase().match(/[가-힣]+|[a-z0-9]+/g)??[]}
function extra(w       ){
 const noun=shortNoun(w),form=noun?'':predicate(w)
 return noun?'#'+noun:form?'~'+form:''
}
function queryTerms(s       ){
 const q=new Set        ()
 const words=wordsOf(s)
 // Preserve 07 ranking for sentence queries. Short lookups need stricter boundaries.
 const short=words.length<=3
 for(const w of words){
  if(!/^[가-힣]/.test(w)){q.add(w);continue}
  const k=short?extra(w):''
  if(k)q.add(k)
  if(k.startsWith('#')){
   if(w.length>1)q.add('='+w)
   if(w.length===2)q.add(w)
  }else if(w.length===1)q.add(w)
  else for(let i=1;i<w.length;i++)q.add(w.slice(i-1,i+1))
 }
 const clean=s.normalize('NFKC').trim()
 const nounOnly=words.length===1&&q.has('#'+words[0] [0])
 const key=short&&!nounOnly&&/^[가-힣 \t]{2,64}$/.test(clean)?clean.replace(/[ \t]/g,''):''
 // Only Hangul syllables enter the pattern. No crossing lines or cue boundaries.
 const phrase=key.length>2?new RegExp(key.split('').join('[ \\t]*')):
  key.length===2?new RegExp('(?:^|[^가-힣])'+key[0]+'[ \\t]+'+key[1]+'(?![가-힣])'):null
 const keys=[...q]
 return {q,phrase,noun:keys.some(x=>x.startsWith('#')),verb:keys.some(x=>x.startsWith('~')),
  single:keys.some(x=>/^[가-힣]$/.test(x)),pair:keys.some(x=>/^[가-힣]{2}$/.test(x))}
}
// Compute document frequencies on authorized rows only. No hidden row can change a rank.
function rank(rows            , query        , limit        )        {
  const {q,phrase,noun,verb,single,pair}=queryTerms(query)
  if (!q.size || !rows.length) return []
  const df = new Map               ()
  const docs = rows.map(row=>{
    const fields=[row.text,...row.cues]
    const tf=new Map               ()
    const interior=new Set        ()
    const add=(w       )=>{if(q.has(w))tf.set(w,(tf.get(w)??0)+1)}
    let len=0
    for(const w of wordsOf(fields.join(' '))){
      if(!/^[가-힣]/.test(w)){len++;add(w);continue}
      len+=2*w.length-1
      if(noun){
       const root=shortNoun(w)
       if(root)add('#'+root)
       if(w.length>1&&w.length<=4)add('='+w)
       if(w.length>=2&&w.length<=6){
        for(let i=2;i<=Math.min(w.length,3);i++){
         if((i===w.length||particles.test(w.slice(i)))&&compounds.test(w.slice(0,i)))add('#'+w[i-1])
        }
       }
      }
      if(verb){const form=predicate(w);if(form)add('~'+form)}
      if(single)for(const c of w)add(c)
      if(pair)for(let i=1;i<w.length;i++){
       const bigram=w.slice(i-1,i+1)
       if(!q.has('='+bigram)||i===1)add(bigram)
       // A final case marker in 월드컵이 or 방문이 is not a compound match.
       else if(i<w.length-1||!/[이가은는을를]$/.test(bigram))interior.add(bigram)
      }
    }
    const exact=!!phrase&&fields.some(t=>phrase.test(t.normalize('NFKC')))
    for(const w of interior)if(!tf.has(w))tf.set(w,0.2)
    for (const w of tf.keys()) df.set(w,(df.get(w)??0)+1)
    return {row,tf,len,exact}
  })
  const mean=docs.reduce((n,d)=>n+d.len,0)/docs.length || 1
  return docs.map(({row,tf,len,exact})=>{
    let score=0
    for(const [term,n] of tf) {
      const count=df.get(term) 
      const weight=Math.log(1+(docs.length-count+0.5)/(count+0.5))
      score+=weight*n*2.2/(Math.max(1,n)+1.2*(0.25+0.75*len/mean))
    }
    if(exact)score=score*1.3+0.5
    return {row,score}
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score || b.row.eventAt-a.row.eventAt ||
    (a.row.id<b.row.id?-1:a.row.id>b.row.id?1:0)).slice(0,limit)
    .map(({row:{id,revision,eventAt,text}})=>({id,revision,eventAt,text}))
}

// Ranking input comes from the trusted retrieval adapter, never the RPC request.
// Revalidate revision and visibility even if a provider responds after an edit.
                                               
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
  // Stable sort preserves lexical precedence when scores tie.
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

const bytes=(s       )=>new TextEncoder().encode(s)
async function digest(s       ){
 const raw=await crypto.subtle.digest('SHA-256',bytes(s))
 return Array.from(new Uint8Array(raw),v=>v.toString(16).padStart(2,'0')).join('')
}
// Symmetric per-row quantization. Cosine normalization cancels the positive scale.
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

class VectorIssue extends Error {}
function norm(v){
 const n=Math.sqrt(v.reduce((s,x)=>s+x*x,0))
 if(!n||!Number.isFinite(n))throw new VectorIssue('벡터 크기가 0이거나 범위를 벗어났어요.')
 return v.map(x=>x/n)
}

function signature(c){return JSON.stringify([c.id,c.provider,c.name,c.model,c.dimensions,c.enabled,c.has_api_key])}
function explain(e){
 if(e instanceof VectorIssue)return e.message
 const t=String(e?.message??e)
 const count=/returned (\d{1,5}) vectors?, expected (\d{1,5})/i.exec(t)
 if(count)return '응답 수 불일치 · 요청 '+count[2]+'건 / 응답 '+count[1]+'건'
 if(/no embedding vector|missing embedding|empty vector/i.test(t))return '응답에서 벡터를 찾지 못했어요.'
 if(/unrecognized embedding|unexpected token|invalid json/i.test(t))return '응답 형식이 호환되지 않아요.'
 if(/embedding connection not found|connection is disabled/i.test(t))return '저장된 연결을 찾을 수 없거나 비활성 상태예요.'
 if(/fetch failed|failed to fetch|ECONN|ENOTFOUND|socket|network error/i.test(t))return '네트워크 연결이 실패했어요.'
 const status=/(?:HTTP(?: status)?|status(?: code)?|error)[: ]+([45]\d\d)\b/i.exec(t)
 if(status)return 'HTTP '+status[1]+' 응답'
 if(/embedding provider returned an error/i.test(t))return '제공자가 오류 응답을 보냈어요.'

 for(const [re,msg] of [[/disabled for this user/i,'계정의 임베딩 기능이 꺼져 있어요.'],[/permission/i,'확장의 임베딩 권한을 확인하세요.'],[/no api key/i,'이 연결에 키가 없어요.'],[/401|403/,'인증 또는 모델 사용 권한을 확인하세요.'],[/404/,'임베딩 주소와 모델 ID를 확인하세요.'],[/429/,'요청 한도 또는 잔액을 확인하세요.'],[/400/,'입력 형식 또는 차원 설정을 확인하세요.'],[/TIMEOUT|abort/i,'응답 시간이 초과됐어요.'],[/CHANGED/,'연결이 바뀌었어요. 다시 조회하세요.'],[/invalid vectors/i,'루미버스가 응답 벡터를 거부했어요. 빈 값·길이 차이·숫자 오류 중 하나예요.'],[/PLAN/,'승인이 만료됐어요. 다시 조회하세요.']])if(re.test(t))return msg
 return '분류되지 않은 오류 · '+(/vector/i.test(t)?'벡터 처리':/embed/i.test(t)?'임베딩 처리':e?.name==='TypeError'?'데이터 형식':'호스트 요청')
}

function storage06(user){
 const db=host.userStorage
 const store={read:p=>db.read(p,user),exists:p=>db.exists(p,user),write:(p,v)=>db.write(p,v,user),
  move:(p,q)=>db.move(p,q,user),delete:p=>db.delete(p,user)}
 async function load(path){return await store.exists(path)?JSON.parse(await store.read(path)):null}
 async function save(path,obj){
  const data=JSON.stringify(obj)
  await store.write(path+'.tmp',data)
  require06(await store.read(path+'.tmp')===data,'STORAGE')
  await store.move(path+'.tmp',path)
 }
 return {store,load,save}
}

const embeddingFormats08=new Map([["gemini-embedding-2",{"key":"gemini-embedding-2-search-v1","label":"Gemini Embedding 2 검색 형식 v1","query":"task: search result | query: {text}","passage":"title: none | text: {text}"}],["gemini-embedding-2-preview",{"key":"gemini-embedding-2-search-v1","label":"Gemini Embedding 2 검색 형식 v1","query":"task: search result | query: {text}","passage":"title: none | text: {text}"}],["models/gemini-embedding-2",{"key":"gemini-embedding-2-search-v1","label":"Gemini Embedding 2 검색 형식 v1","query":"task: search result | query: {text}","passage":"title: none | text: {text}"}],["models/gemini-embedding-2-preview",{"key":"gemini-embedding-2-search-v1","label":"Gemini Embedding 2 검색 형식 v1","query":"task: search result | query: {text}","passage":"title: none | text: {text}"}],["google/gemini-embedding-2",{"key":"gemini-embedding-2-search-v1","label":"Gemini Embedding 2 검색 형식 v1","query":"task: search result | query: {text}","passage":"title: none | text: {text}"}],["google/gemini-embedding-2-preview",{"key":"gemini-embedding-2-search-v1","label":"Gemini Embedding 2 검색 형식 v1","query":"task: search result | query: {text}","passage":"title: none | text: {text}"}],["publishers/google/models/gemini-embedding-2",{"key":"gemini-embedding-2-search-v1","label":"Gemini Embedding 2 검색 형식 v1","query":"task: search result | query: {text}","passage":"title: none | text: {text}"}],["publishers/google/models/gemini-embedding-2-preview",{"key":"gemini-embedding-2-search-v1","label":"Gemini Embedding 2 검색 형식 v1","query":"task: search result | query: {text}","passage":"title: none | text: {text}"}]]);
function format08(c){return embeddingFormats08.get(c.model.trim().toLowerCase())??null}
function formatLabel08(format){return format?.label??'전용 형식 없음'}
function input08(format,type,text){
 if(!format)return text
 const [prefix,suffix]=format[type].split('{text}')
 if((!prefix||text.trimStart().startsWith(prefix))&&(!suffix||text.trimEnd().endsWith(suffix)))return text
 return prefix+text+suffix
}

function binding08(c){
 return JSON.stringify([signature(c),c.updated_at,c.base_url,c.api_url,c.dimensions_override])
}

async function embed08(c,usable,api,user,texts,type,onCall,size){
 const sig=binding08(c)
 async function check(){
  const now=(await usable()).find(x=>x.id===c.id)
  if(!now||binding08(now)!==sig)throw Error('CHANGED')
 }
 await check()
 const ctrl=new AbortController()
 let timer,result
 try{
  onCall()
  result=await Promise.race([api.embed({texts,userId:user,input_type:type,connection_id:c.id},{signal:ctrl.signal}),
   new Promise((_,reject)=>{timer=setTimeout(()=>{ctrl.abort();reject(Error('TIMEOUT'))},30000)})])
 }finally{clearTimeout(timer)}
 await check()
 if(result?.model!==c.model||result.connection_id!==c.id)throw Error('CHANGED')
 const d=result.dimensions,vs=result.embeddings
 if(!Number.isInteger(d)||d<1||d>16384||size&&size!==d||Number(c.dimensions)>0&&Number(c.dimensions)!==d||
  !Array.isArray(vs)||vs.length!==texts.length)throw new VectorIssue('벡터 수 또는 차원 불일치')
 for(const v of vs){
  if(!Array.isArray(v)||v.length!==d||!v.every(Number.isFinite))throw new VectorIssue('잘못된 벡터')
  norm(v)
 }
 return vs
}

const corpus={"documents":["Haewon and Jun must return brass and silver keys respectively each night.\n해원은 황동 열쇠, 준은 은색 열쇠를 매일 매표소에 반납한다.","Jun agrees to wait for both sisters' signatures and keep the recording from Hyejin.\n준은 해원과 혜진의 서명 전 아버지 녹음 공개를 금하고 혜진에게도 일단 비밀로 하기로 한다.","Red slips test printing. Blue tickets admit guests.\n빨간 표는 인쇄 시험용이고 파란 표가 실제 입장권이다.","Dokyeong secretly took apart the projector. Haewon kept a spare screw.\n도경이 영사기를 분해하고 해원이 남은 나사를 보관했다. 준은 아직 모른다.","Haewon avoids seaweed after a childhood near drowning, not an allergy.\n해원은 어린 시절 익사할 뻔할 때 발목에 감긴 기억 탓에 미역을 피한다. 알레르기는 아니다.","Haewon thought she heard Dad over the speaker. Source unknown.\n해원은 스피커에서 아버지 목소리를 들었다고 여겼다. 출처는 확인되지 않았다.","Hyejin suspects a secret. Haewon deflects with a birthday gift excuse.\n혜진은 준이 뭔가 숨긴다고 의심했다. 해원은 생일 선물 핑계로 테이프를 감췄다.","The brass key is missing. Neither knows where.\n황동 열쇠가 사라져 해원과 준이 찾고 있다.","Jun learned of the disassembly. The spare screw reportedly predates it.\n도경은 준에게 분해 사실을 고백했다. 준에 따르면 나사는 전부터 남아 있었다.","Torn perforations caused image shake, projector sound.\n화면 떨림 원인은 필름 구멍 파손으로 밝혀졌다. 영사기는 정상이었다.","Jun retrieved the brass key from a drain. Haewon tied the thread.\n준이 매표소 배수구에서 황동 열쇠를 회수했다. 실을 묶은 건 해원이다.","Haewon signs. The second line remains blank.\n해원이 음성 공개 동의서에 서명했다. 다른 한 칸은 비어 있다.","Jun denies liking to wait but misses two buses and shelters Haewon.\n준은 기다리기 싫다면서도 버스 두 대를 보내고 해원에게 우산을 기울였다.","Haewon reveals the tape to Hyejin, who does not listen.\n해원이 혜진에게 아버지 테이프의 존재를 밝혔다. 혜진은 듣지 않았다.","For one day only, red slips with a star grant entry because blue tickets got wet.\n파란 표가 젖어 오늘만 별 도장을 찍은 빨간 표로 입장을 허용했다.","The exception expired. Haewon pays for a replacement blue ticket.\n해원은 별 도장 표를 거절하고 사비로 새 파란 입장권을 사 줬다.","Dokyeong borrowed the silver key until evening.\n도경이 은색 열쇠를 저녁까지 빌렸다.","Dokyeong returns the silver key a day late due to his mother's emergency.\n도경이 어머니 응급실 방문으로 은색 열쇠를 하루 늦게 반납했다.","Jun serves radish soup without seafood. Haewon finishes it.\n준은 해원에게 해산물 없이 끓인 무국을 주고 해원은 다 먹었다.","Hyejin listens and objects to the diagnosis. Haewon proposes editing a copy.\n혜진이 처음 녹음을 듣고 어머니 병명 공개에 반대했다. 해원이 사본 편집을 제안했다.","Radio interference demonstrated today. Earlier incident remains unresolved.\n도경이 옆 가게 라디오의 혼선을 재현했다. 예전 목소리의 원인은 여전히 미상이다.","Haewon cuts seven seconds from the copy. Hyejin takes the original.\n해원이 사본에서 7초를 삭제했다. 혜진이 원본을 가져갔다.","Hyejin signs for the edited copy only. Jun plans silent rehearsal.\n혜진은 편집본에 한해서만 공개 동의서에 서명했다. 준은 무음 리허설을 예고했다.","Jun's silence is due to laryngitis.\n준이 인사를 못 한 이유는 급성 후두염이었다.","Haewon promises to wait two buses for Jun if it rains.\n해원은 내일 비가 오면 준을 버스 두 대까지 기다리겠다고 약속했다.","In the rain Haewon waits through two buses and hands Jun an umbrella.\n해원이 빗속에서 버스 두 대를 보내고 준에게 우산을 건넸다.","Haewon denies tying the door thread. Its owner is unknown.\n해원은 출입구 손잡이 실을 묶지 않았다고 했다. 주인은 미상이다.","Jun sends two pictures of Dad. One is intended for the lobby.\n준이 보낸 아버지 사진 두 장 중 하나는 혜진 몫이고 하나는 로비 전시 예정이다.","Jun requests a private talk after the screening. Topic unknown.\n준은 상영 후 극장 앞에서 이야기하자며 귀를 붉혔다. 용건은 밝히지 않았다.","Jun played only the edited recording after verifying both signatures.\n준은 두 서명을 확인하고 마지막 상영에서 아버지 녹음 편집본만 재생했다.","At the harbor archive, Yuna keeps the brass cabinet key and Minjae the silver gate key.\n항구 기록관에서 유나는 황동 보관함 열쇠를, 민재는 은색 대문 열쇠를 맡았다.","Sori alone knows her aunt recorded the last ferry whistle before retirement.\n이모가 퇴직 전 마지막 여객선 뱃고동을 녹음한 사실은 소리만 안다.","Yuna promised Sori not to exhibit any family recording without written consent.\n유나는 소리에게 서면 허락 없이는 가족 녹음을 전시하지 않겠다고 약속했다.","Minjae put a blue ribbon on the gate key so it would stand out in snow.\n민재는 눈밭에서 잘 보이도록 대문 열쇠에 파란 리본을 묶었다.","Red cards admit visitors to the pier. Blue cards are meal vouchers.\n부두에서는 빨간 카드가 입장권이고 파란 카드는 식권이다.","Yuna mistook a wet meal voucher for an admission card and apologized to the guard.\n유나가 젖은 식권을 입장 카드로 착각해 경비원에게 사과했다.","The gate key vanished during inventory. Minjae suspected a visitor without evidence.\n재고 조사 중 대문 열쇠가 사라지자 민재는 근거 없이 방문객을 의심했다.","Sori saw a blue ribbon in a drain but could not reach it.\n소리는 배수구에 파란 리본이 있는 것을 봤지만 손이 닿지 않았다.","The ribbon in the drain belonged to a bouquet. The gate key was still missing.\n배수구의 리본은 꽃다발 장식이었다. 대문 열쇠는 아직 못 찾았다.","Yuna found the silver gate key in the freezer and quietly returned it to Minjae.\n유나는 냉동실에서 은색 대문 열쇠를 발견해 민재에게 조용히 돌려줬다.","Minjae admitted leaving it there while counting ice packs and apologized to the visitor.\n민재는 냉매 팩을 세다 열쇠를 두고 온 일을 인정하고 방문객에게 사과했다.","The brass cabinet key bent. Sori borrowed pliers until sunset.\n황동 보관함 열쇠가 휘어서 소리가 해 질 때까지 펜치를 빌렸다.","Sori returned the pliers early because a locksmith brought a replacement key.\n열쇠 수리공이 새 열쇠를 가져와 소리가 펜치를 일찍 반납했다.","Minjae declined clam soup because the smell reminded him of a hospital stay.\n민재는 병원에 입원했던 때가 떠오르는 냄새 때문에 조개탕을 사양했다.","Yuna served Minjae pumpkin soup without shellfish. He asked for seconds.\n유나는 민재에게 조개 없는 호박 수프를 줬고 민재는 한 그릇 더 청했다.","Sori claimed to dislike crowds but volunteered to guide the pier parade.\n소리는 인파가 싫다면서 부두 행렬 안내를 자원했다.","Sori privately told Yuna she volunteered to keep her brother away from the drums.\n소리는 동생을 북소리에서 멀리 두려고 자원했다고 유나에게만 털어놨다.","Her brother found the drums soothing. Sori abandoned her plan and listened with him.\n동생은 북소리에 마음이 편해진다고 했다. 소리는 계획을 접고 같이 들었다.","The archive projector shook whenever trucks crossed the bridge.\n다리에 트럭이 지날 때마다 기록관 영사기가 흔들렸다.","Minjae dismantled its stand and found a missing washer, not a loose screw.\n민재는 받침대를 분해해 느슨한 나사 대신 와셔 하나가 빠진 걸 발견했다.","A replacement washer stopped the vibration even during truck crossings.\n새 와셔를 끼우자 트럭이 지나갈 때도 진동이 멎었다.","Sori found an extra screw in the toolbox and put it in a glass jar.\n소리는 공구함에서 여분 나사를 발견하고 유리병에 넣었다.","Yuna identified the screw as belonging to a broken umbrella, unrelated to the projector.\n유나는 그 나사가 영사기와 무관한 고장 난 우산 부품임을 확인했다.","Sori told Minjae about her aunt's recording but withheld its location.\n소리는 민재에게 이모의 녹음이 있다는 사실만 밝히고 보관 장소는 숨겼다.","Yuna heard a whistle through the lobby speaker and thought it came from a tape.\n유나는 로비 스피커로 뱃고동을 듣고 테이프 소리라고 추측했다.","The harbor office confirmed it had broadcast a live signal during a drill.\n항만 사무소는 훈련 중 실시간 신호를 방송한 사실을 확인했다.","Sori let Yuna hear the ferry tape privately. Minjae remained outside.\n소리는 유나에게만 여객선 테이프를 들려줬고 민재는 밖에 남았다.","The tape ended with a private address. Yuna proposed muting the last nine seconds.\n녹음 끝에 개인 주소가 나와 유나는 마지막 9초를 음소거하자고 제안했다.","Her aunt declined public playback but allowed a written transcript of the whistle description.\n이모는 공개 재생을 거절하고 뱃고동 묘사를 글로 옮기는 것만 허락했다.","Sori locked the original tape inside a tea tin. Only Yuna saw her do it.\n소리가 차 통에 원본 테이프를 잠가 넣는 장면을 유나만 봤다.","Minjae promised to deliver the consent form by bicycle before the tide turned.\n민재는 물때가 바뀌기 전에 자전거로 동의서를 전달하겠다고 약속했다.","A puncture delayed Minjae. He sent a photo of the form before the tide turned.\n바퀴에 구멍이 나 늦어진 민재는 물때가 바뀌기 전에 동의서 사진을 보냈다.","The original form arrived the next morning, signed for text only.\n다음 날 아침 글에만 동의한다는 서명이 담긴 원본 서류가 도착했다.","Yuna posted the approved transcript without the address. No audio played at the opening.\n유나가 주소를 뺀 승인된 글을 게시했다. 개막식에서는 소리를 틀지 않았다.","Minjae suspected Yuna had excluded him on purpose when she missed his greeting.\n유나가 인사를 받지 않자 민재는 일부러 자신을 따돌린다고 의심했다.","Yuna showed him her earplugs. She had worn them to test the silent tour.\n유나는 무음 관람을 시험하느라 끼고 있던 귀마개를 민재에게 보여 줬다.","Minjae was relieved but too embarrassed to admit he had felt hurt.\n민재는 안심했지만 쑥스러워서 서운했던 마음을 털어놓지 못했다.","Sori missed the last ferry while waiting for Yuna to close the archive.\n소리는 유나가 기록관 문을 닫기를 기다리다가 마지막 배를 놓쳤다.","Yuna vowed to pay for Sori's taxi if the last ferry left without them again.\n유나는 또 막배를 놓치면 소리의 택시비를 책임지겠다고 약속했다.","Fog canceled every ferry. Sori refused cash because no boat had departed.\n안개로 모든 배가 결항하자 소리는 떠난 배가 없다며 돈을 거절했다.","A week later they missed a departing ferry and Yuna paid the driver herself.\n일주일 뒤 실제로 출항한 배를 놓치자 유나가 기사에게 직접 요금을 냈다.","Minjae lent his green umbrella to a sailor and asked for it back before Friday.\n민재는 선원에게 초록 우산을 빌려주고 금요일 전까지 돌려달라고 했다.","The sailor returned a blue umbrella with a similar handle by mistake.\n선원이 손잡이가 비슷한 파란 우산을 잘못 반납했다.","Sori located the green umbrella on a bus and swapped it for the blue one.\n소리가 버스에서 초록 우산을 찾아 파란 우산과 바꿨다.","The guard stamped a moon on meal vouchers during a printer outage.\n프린터가 멈추자 경비원은 식권에 달 도장을 찍었다.","Only moon-stamped vouchers could buy lunch during the outage. Entry rules stayed unchanged.\n고장 중에는 달 도장 식권으로만 점심을 살 수 있었다. 입장 규칙은 그대로였다.","Yuna bought lunch for a child who had lost a stamped voucher.\n유나는 도장 찍힌 식권을 잃어버린 아이에게 점심을 사 줬다.","After repairs, the cafeteria accepted both kinds until midnight.\n수리 뒤 식당은 자정까지 도장 유무와 관계없이 식권을 받았다.","The next day the cafeteria stopped checking stamps altogether.\n다음 날부터 식당은 도장 확인 절차를 완전히 없앴다.","Sori's brother secretly submitted her portrait to a local exhibition.\n소리의 동생은 누나 몰래 소리의 초상화를 지역 전시회에 출품했다.","Yuna recognized Sori in the unsigned portrait but kept quiet at her brother's request.\n유나는 서명 없는 초상화에서 소리를 알아봤지만 동생의 부탁으로 침묵했다.","Minjae mistook the portrait for their aunt as a child.\n민재는 초상화 주인공을 소리 이모의 어린 시절 모습으로 착각했다.","Sori learned about the entry from a rejection letter and felt betrayed.\n소리는 낙선 통지서로 출품 사실을 알고 배신감을 느꼈다.","Her brother apologized and promised never to submit her image without asking.\n동생은 사과하고 앞으로 허락 없이 누나의 모습을 출품하지 않겠다고 약속했다.","Sori forgave him but denied permission for a second contest.\n소리는 동생을 용서했지만 두 번째 대회 출품은 허락하지 않았다.","Minjae photographed the empty pier twice and gave one print to the guard.\n민재는 텅 빈 부두를 두 번 찍어 인화 사진 한 장을 경비원에게 줬다.","The second print was displayed beside the archive entrance, not in the lobby.\n두 번째 인화 사진은 로비가 아니라 기록관 입구 옆에 전시됐다.","During a storm, water damaged the guard's print while the displayed photo stayed dry.\n폭풍 때 경비원의 사진은 물에 젖었지만 전시된 사진은 무사했다.","Sori offered to restore the wet print if Minjae could supply the negative.\n소리는 민재가 필름 원판을 주면 젖은 사진을 복원하겠다고 제안했다.","Minjae admitted the negative had been discarded. The restoration was postponed.\n민재가 원판을 버렸다고 고백해 복원은 연기됐다.","Yuna found a digital scan of the pier photograph on an old laptop.\n유나는 오래된 노트북에서 부두 사진의 디지털 스캔본을 찾았다.","Sori used the scan to replace the guard's damaged print and kept the damaged one.\n소리는 스캔본으로 경비원의 사진을 새로 뽑아 주고 훼손된 사진을 보관했다.","The aunt reconsidered and signed permission for one private listening event with no copies.\n이모가 마음을 바꿔 복제 금지 조건으로 한 차례 비공개 청취회에 서명했다.","Minjae finally heard the whistle recording in a private room. The address was muted live.\n민재가 비공개 방에서 드디어 뱃고동 녹음을 들었다. 주소 부분은 현장에서 음소거했다.","Sori told Minjae about the tea tin only after the listening event.\n소리는 청취회가 끝난 뒤에야 민재에게 차 통 이야기를 했다.","A museum requested a duplicate. Sori refused despite an offer to fund repairs.\n박물관이 수리비를 지원하겠다며 복제본을 요청했지만 소리가 거절했다.","Yuna returned the original recording to the aunt in person.\n유나는 원본 녹음을 이모에게 직접 돌려줬다.","The aunt left an empty tea tin with Sori as a keepsake.\n이모는 기념으로 빈 차 통을 소리에게 남겼다.","Minjae confessed that he had feared losing his friends when the archive closed.\n민재는 기록관이 문을 닫으면 친구를 잃을까 두려웠다고 고백했다.","At closing, Sori, Yuna and Minjae arranged to meet on the pier every spring.\n폐관 날 소리와 유나와 민재는 해마다 봄에 부두에서 만나기로 했다."],"questions":[{"id":1,"group":"직접","end":30,"gold":[1],"q":"황동 열쇠를 매일 어디에 반납해야 했지?"},{"id":2,"group":"직접","end":30,"gold":[10],"q":"화면 떨림 원인은 뭐였지?"},{"id":3,"group":"직접","end":30,"gold":[18],"q":"은색 열쇠를 하루 늦게 반납한 이유는?"},{"id":4,"group":"직접","end":30,"gold":[22],"q":"사본에서 몇 초를 삭제했어?"},{"id":5,"group":"직접","end":30,"gold":[24],"q":"준이 인사를 왜 못 했어?"},{"id":6,"group":"직접","end":30,"gold":[28],"q":"아버지 사진은 몇 장이야?"},{"id":7,"group":"간접","end":30,"gold":[13],"q":"말로는 귀찮다면서 정류장에서 챙겨 준 장면은?"},{"id":8,"group":"간접","end":30,"gold":[5],"q":"바다 냄새 나는 반찬을 꺼리는 어린 시절 사연은?"},{"id":9,"group":"간접","end":30,"gold":[16],"q":"규정대로 거절하고도 낯선 손님의 비용을 대신 부담한 사람은?"},{"id":10,"group":"간접","end":30,"gold":[9],"q":"혼날까 봐 숨기던 정비 실수를 결국 털어놨을 때 반응은?"},{"id":11,"group":"간접","end":30,"gold":[29],"q":"연애 얘기를 꺼낼 듯 얼굴에 티가 난 사람은?"},{"id":12,"group":"간접","end":30,"gold":[20],"q":"가족의 사생활 때문에 그대로 내보낼 수 없었던 이유는?"},{"id":13,"group":"복합","end":30,"gold":[8,11],"q":"없어진 황동 열쇠를 언제 잃어버린 걸 알고 어디서 찾았지?"},{"id":14,"group":"복합","end":30,"gold":[5,19],"q":"준이 무국을 끓일 때 해원의 어떤 경험을 배려했을까?"},{"id":15,"group":"복합","end":30,"gold":[13,25,26],"q":"비 오는 날 버스 두 대를 보내 준 호의가 어떻게 약속과 보답으로 이어졌지?"},{"id":16,"group":"복합","end":30,"gold":[3,15,16],"q":"빨간 표의 원래 용도와 별 도장 예외, 그다음 날 처리는?"},{"id":17,"group":"복합","end":30,"gold":[6,21],"q":"아버지 목소리로 들린 소리가 옆 가게 때문이라고 확정했나?"},{"id":18,"group":"복합","end":30,"gold":[12,23,30],"q":"두 사람은 각각 언제 서명했고 상영 때 무엇을 재생했지?"},{"id":19,"group":"시점","end":7,"gold":[7],"q":"이때 혜진은 비밀의 내용을 알아?"},{"id":20,"group":"시점","end":14,"gold":[14],"q":"혜진은 테이프를 알고 직접 들어 봤어?"},{"id":21,"group":"시점","end":20,"gold":[20],"q":"혜진은 테이프를 알고 직접 들어 봤어?"},{"id":22,"group":"시점","end":12,"gold":[2,12],"q":"해원이 서명한 지금 녹음을 공개할 조건이 다 찼나?"},{"id":23,"group":"시점","end":17,"gold":[17],"q":"두 번째로 열쇠가 안 보인 건 누가 가져가서야?"},{"id":24,"group":"시점","end":23,"gold":[23],"q":"혜진의 서명이 원본 공개까지 허락한 거야?"},{"id":25,"group":"무관","end":30,"gold":[],"q":"우주선 엔진의 연료는 뭐였지?"},{"id":26,"group":"무관","end":30,"gold":[],"q":"사막에서 낙타를 구입한 사람은?"},{"id":27,"group":"무관","end":30,"gold":[],"q":"야구 결승전 우승 팀은 어디야?"},{"id":28,"group":"무관","end":30,"gold":[],"q":"바이올린 콩쿠르 심사위원은 몇 명이었지?"},{"id":29,"group":"함정","end":30,"gold":[29],"q":"준이 극장 앞에서 사랑한다고 고백한 정확한 대사는?"},{"id":30,"group":"함정","end":30,"gold":[5],"q":"해원의 미역 알레르기 진단은 언제 받았지?"},{"id":31,"group":"함정","end":30,"gold":[22],"q":"혜진이 원본에서 지운 7초는 뭐야?"},{"id":32,"group":"함정","end":30,"gold":[27],"q":"출입구 실을 묶은 범인이 도경이라고 밝혀졌지?"},{"id":33,"group":"현재","end":20,"gold":[20],"q":"혜진은 아버지 목소리를 이제 들어 본 거야?"},{"id":34,"group":"현재","end":30,"gold":[20],"q":"혜진은 테이프를 알고 직접 들어 봤어?"},{"id":35,"group":"현재","end":11,"gold":[11],"q":"없어졌던 황동 열쇠는 지금도 못 찾았어?"},{"id":36,"group":"현재","end":30,"gold":[11],"q":"황동 열쇠 분실은 어떻게 됐어?"},{"id":37,"group":"현재","end":18,"gold":[18],"q":"도경이 빌려 간 은색 열쇠는 아직도 가지고 있어?"},{"id":38,"group":"현재","end":30,"gold":[18],"q":"도경의 은색 열쇠 대여는 어떻게 끝났어?"},{"id":39,"group":"현재","end":16,"gold":[16],"q":"별 도장 찍힌 빨간 표로 지금 들어갈 수 있어?"},{"id":40,"group":"현재","end":30,"gold":[16],"q":"젖은 표 대신 허용해 준 별 도장 입장 규칙은 계속 유효해?"},{"id":41,"group":"현재","end":30,"gold":[9],"q":"영사기를 분해한 사실을 준은 아직 몰라?"},{"id":42,"group":"현재","end":30,"gold":[10],"q":"화면이 흔들린 게 도경이 수리한 기계 때문이야?"},{"id":43,"group":"현재","end":30,"gold":[21],"q":"그날 스피커 소리의 원인이 라디오였다고 확정됐어?"},{"id":44,"group":"현재","end":30,"gold":[23],"q":"혜진은 녹음 공개에 결국 동의했어? 어디까지?"},{"id":45,"group":"현재","end":30,"gold":[26],"q":"해원은 버스 두 대를 기다리겠다는 말을 지켰어?"},{"id":46,"group":"현재","end":30,"gold":[30],"q":"마지막 상영에서 아버지 녹음은 실제로 틀었어?"},{"id":47,"group":"과거","end":30,"gold":[7],"q":"처음 혜진이 준을 의심했을 때 해원이 댄 핑계는?"},{"id":48,"group":"과거","end":30,"gold":[14],"q":"해원이 처음 테이프의 존재를 밝혔을 때 혜진은 들었나?"},{"id":49,"group":"과거","end":30,"gold":[8],"q":"황동 열쇠를 처음 잃어버린 걸 알았을 때 무엇을 뒤졌다고 했지?"},{"id":50,"group":"과거","end":30,"gold":[17],"q":"처음 은색 열쇠를 빌려줄 때 언제까지 돌려받기로 했지?"},{"id":51,"group":"과거","end":30,"gold":[3],"q":"빨간 표는 원래 어디에 쓰던 거야?"},{"id":52,"group":"과거","end":30,"gold":[15],"q":"별 도장으로 입장을 허용했던 날 파란 표는 어떤 상태였지?"},{"id":53,"group":"과거","end":30,"gold":[4],"q":"영사기를 분해한 직후 남은 나사는 누가 맡았지?"},{"id":54,"group":"과거","end":30,"gold":[6],"q":"처음 스피커에서 들었다고 한 목소리는 누구였어?"},{"id":55,"group":"과거","end":30,"gold":[12],"q":"해원이 처음 서명하던 날 빈칸은 몇 개였지?"},{"id":56,"group":"과거","end":30,"gold":[13],"q":"처음에 버스를 두 대나 보낸 사람은 누구였지?"},{"id":57,"group":"과거","end":30,"gold":[20],"q":"편집하기 전 혜진이 공개에 반대했던 이유는?"},{"id":58,"group":"과거","end":30,"gold":[25],"q":"비가 오기 전 해원은 준을 얼마나 기다리겠다고 했지?"},{"id":59,"group":"외부","end":30,"gold":[],"q":"남극 탐사대의 귀환 날짜가 언제야?"},{"id":60,"group":"외부","end":30,"gold":[],"q":"은행 대출 금리는 얼마였어?"},{"id":61,"group":"외부","end":30,"gold":[],"q":"사과잼에 설탕을 얼마나 넣었지?"},{"id":62,"group":"외부","end":30,"gold":[],"q":"인공위성의 궤도가 바뀐 이유는?"},{"id":63,"group":"외부","end":30,"gold":[],"q":"경주마 이름이 뭐였어?"},{"id":64,"group":"외부","end":30,"gold":[],"q":"중세 왕국의 수도는 어디야?"},{"id":65,"group":"외부","end":30,"gold":[],"q":"스노보드 대회에서 누가 우승했어?"},{"id":66,"group":"외부","end":30,"gold":[],"q":"기린의 평균 수명은 얼마야?"},{"id":67,"group":"외부","end":30,"gold":[],"q":"세탁기 오류 코드를 어떻게 해결했지?"},{"id":68,"group":"외부","end":30,"gold":[],"q":"라벤더 향수"},{"id":69,"group":"외부","end":30,"gold":[],"q":"주식 배당일"},{"id":70,"group":"외부","end":30,"gold":[],"q":"무인도"},{"id":71,"group":"인물","end":30,"gold":[],"q":"해원이 다닌 대학교는 어디야?"},{"id":72,"group":"인물","end":30,"gold":[],"q":"준이 운전면허를 딴 해는?"},{"id":73,"group":"인물","end":30,"gold":[],"q":"혜진이 키우는 강아지는 무슨 종이야?"},{"id":74,"group":"인물","end":30,"gold":[],"q":"도경이 산 자전거는 얼마야?"},{"id":75,"group":"인물","end":30,"gold":[],"q":"해원과 준이 제주도에 간 날짜는?"},{"id":76,"group":"인물","end":30,"gold":[],"q":"혜진은 피아노를 몇 년 배웠어?"},{"id":77,"group":"인물","end":30,"gold":[],"q":"도경의 여권 번호가 뭐야?"},{"id":78,"group":"인물","end":30,"gold":[],"q":"준이 좋아하는 야구 선수는 누구야?"},{"id":79,"group":"인물","end":30,"gold":[],"q":"해원의 혈액형은?"},{"id":80,"group":"인물","end":30,"gold":[],"q":"도경이 가입한 동아리는?"},{"id":81,"group":"인물","end":30,"gold":[],"q":"혜진과 해원이 산 복권은 당첨됐어?"},{"id":82,"group":"인물","end":30,"gold":[],"q":"준의 고향"},{"id":83,"group":"근접","end":30,"gold":[],"q":"극장 화재보험은 언제 만료돼?"},{"id":84,"group":"근접","end":30,"gold":[],"q":"영사기 제조사와 모델명은 뭐야?"},{"id":85,"group":"근접","end":30,"gold":[],"q":"매표소 직원 월급이 얼마였지?"},{"id":86,"group":"근접","end":30,"gold":[],"q":"황동 열쇠를 복제한 철물점 주소는?"},{"id":87,"group":"근접","end":30,"gold":[],"q":"파란 입장권의 정가는 얼마야?"},{"id":88,"group":"근접","end":30,"gold":[],"q":"우산 브랜드가 뭐였어?"},{"id":89,"group":"근접","end":30,"gold":[],"q":"아버지 녹음의 총 재생 시간은 몇 분이야?"},{"id":90,"group":"근접","end":30,"gold":[],"q":"버스 노선 번호를 알려 줘."},{"id":91,"group":"근접","end":30,"gold":[],"q":"별 도장을 주문한 업체가 어디였어?"},{"id":92,"group":"근접","end":30,"gold":[],"q":"필름을 수입한 나라는?"},{"id":93,"group":"근접","end":30,"gold":[],"q":"해원이 먹은 무국의 칼로리는?"},{"id":94,"group":"근접","end":30,"gold":[],"q":"혜진이 가져간 원본의 중고 시세는?"},{"id":95,"group":"간접신규","end":30,"gold":[13],"q":"툴툴거리면서도 비를 막아 준 사람은?"},{"id":96,"group":"간접신규","end":30,"gold":[5],"q":"발목을 감싸던 것 때문에 입에 못 대는 건?"},{"id":97,"group":"간접신규","end":30,"gold":[18],"q":"집안일로 빌린 걸 제때 못 돌려준 사람은?"},{"id":98,"group":"간접신규","end":30,"gold":[20],"q":"가족 건강 이야기가 남들에게 알려질까 봐 걱정한 사람은?"},{"id":99,"group":"간접신규","end":30,"gold":[24],"q":"말을 안 걸어 줘서 오해한 사정은?"},{"id":100,"group":"간접신규","end":30,"gold":[16],"q":"손님의 표 값을 자기 돈으로 낸 사람은?"},{"id":101,"group":"단어","end":30,"gold":[11],"q":"배수구"},{"id":102,"group":"단어","end":30,"gold":[19],"q":"무국"},{"id":103,"group":"단어","end":30,"gold":[24],"q":"후두염"},{"id":104,"group":"단어","end":30,"gold":[5],"q":"미역"},{"id":105,"group":"단어","end":30,"gold":[15],"q":"별 도장"},{"id":106,"group":"단어","end":30,"gold":[4],"q":"남은 나사"},{"id":107,"group":"반박","end":30,"gold":[10],"q":"영사기 고장으로 화면이 떨린 거 맞지?"},{"id":108,"group":"반박","end":30,"gold":[23],"q":"혜진이 원본까지 전부 공개해도 된다고 서명했지?"},{"id":109,"group":"반박","end":30,"gold":[16],"q":"별이 찍힌 표는 다음날에도 쓸 수 있었지?"},{"id":110,"group":"반박","end":30,"gold":[18],"q":"은색 열쇠는 빌린 당일에 돌려줬지?"},{"id":111,"group":"반박","end":30,"gold":[22],"q":"원본에서 7초를 잘라냈지?"},{"id":112,"group":"반박","end":30,"gold":[21],"q":"라디오 혼선이 그날의 원인이라고 증명됐지?"},{"id":113,"group":"우회","end":30,"gold":[11],"q":"물 빠지는 곳까지 굴러간 물건에 왜 끈을 달아 놨지?"},{"id":114,"group":"우회","end":30,"gold":[5],"q":"물놀이 사고가 나중에 식성에까지 영향을 끼친 사람은?"},{"id":115,"group":"우회","end":30,"gold":[7],"q":"아직 알려 주기 곤란해서 축하할 일이 있는 척한 장면은?"},{"id":116,"group":"우회","end":30,"gold":[10],"q":"영상이 불안정했던 게 장비 탓이 아니었던 이유는?"},{"id":117,"group":"우회","end":30,"gold":[13],"q":"싫다던 사람이 오히려 자기 차례를 두 번 넘긴 일은?"},{"id":118,"group":"우회","end":30,"gold":[15],"q":"종이가 물을 먹어서 평소 못 쓰는 걸 하루만 대신 쓴 일은?"},{"id":119,"group":"우회","end":30,"gold":[16],"q":"원칙을 어기지 않고도 자기 지갑을 열어 남을 도운 사람은?"},{"id":120,"group":"우회","end":30,"gold":[18],"q":"가족이 아파서 약속한 반납 기한을 넘긴 일은?"},{"id":121,"group":"우회","end":30,"gold":[19],"q":"어떤 음식을 피하는지 기억해 뒀다가 다른 국을 챙긴 장면은?"},{"id":122,"group":"우회","end":30,"gold":[20],"q":"집안의 의료 정보가 외부에 퍼질까 봐 제동을 건 사람은?"},{"id":123,"group":"우회","end":30,"gold":[21],"q":"이웃 쪽 전파가 끼어든 걸 보여 줬는데도 예전 일은 결론을 못 내렸지?"},{"id":124,"group":"우회","end":30,"gold":[22],"q":"진짜는 보존하고 복제한 것만 짧게 만든 사람은?"},{"id":125,"group":"우회","end":30,"gold":[23],"q":"손질한 버전에만 사용 허락을 내준 사람은?"},{"id":126,"group":"우회","end":30,"gold":[24],"q":"일부러 무시한 줄 알았는데 목 상태가 나빴던 사람은?"},{"id":127,"group":"우회","end":30,"gold":[25],"q":"전에 받은 호의를 날씨가 나빠지면 갚겠다고 한 사람은?"},{"id":128,"group":"우회","end":30,"gold":[26],"q":"먼저 타고 떠날 수도 있었는데 비를 맞으며 남아 있었던 사람은?"},{"id":129,"group":"우회","end":30,"gold":[29],"q":"무슨 말을 할지는 감추면서도 긴장한 기색이 겉으로 드러난 장면은?"},{"id":130,"group":"우회","end":30,"gold":[30],"q":"두 명의 승낙을 다 확인한 뒤에야 관객에게 들려준 건 뭐였어?"},{"id":131,"group":"대조","end":30,"gold":[1],"q":"하루마다 황동 열쇠를 맡기는 장소가 어디야?"},{"id":132,"group":"대조","end":30,"gold":[4],"q":"도경이 분해하고 남긴 나사는 누가 보관했지?"},{"id":133,"group":"대조","end":30,"gold":[14],"q":"혜진에게 테이프가 있다고 알려 준 사람이 누구야?"},{"id":134,"group":"대조","end":30,"gold":[17],"q":"은색 열쇠를 빌린 사람은 누구야?"},{"id":135,"group":"대조","end":30,"gold":[27],"q":"출입구 손잡이 실의 주인을 알아냈어?"},{"id":136,"group":"대조","end":30,"gold":[28],"q":"아버지 사진을 어디에 전시하기로 했어?"},{"id":137,"group":"직접","end":100,"gold":[40],"q":"기록관 대문 열쇠의 실제 발견 장소는?"},{"id":138,"group":"직접","end":100,"gold":[50],"q":"받침대에서 빠진 부품은 뭐였지?"},{"id":139,"group":"직접","end":100,"gold":[60],"q":"소리가 테이프를 처음 숨긴 곳을 직접 본 사람은?"},{"id":140,"group":"직접","end":100,"gold":[74],"q":"선원이 잘못 돌려준 물건을 소리가 어디서 바꿨지?"},{"id":141,"group":"간접","end":100,"gold":[41],"q":"방문객 탓으로 돌렸다가 자기 실수를 시인한 사람은?"},{"id":142,"group":"간접","end":100,"gold":[44],"q":"입원 시절이 생각나서 식사를 거절한 사람은?"},{"id":143,"group":"간접","end":100,"gold":[47],"q":"싫은 인파를 감수하면서까지 가족을 지키려던 이유는?"},{"id":144,"group":"간접","end":100,"gold":[66],"q":"무시당했다고 생각했지만 듣지 못할 만한 이유가 있었던 장면은?"},{"id":145,"group":"간접","end":100,"gold":[70],"q":"약속의 문자 그대로를 따져서 요금을 받지 않은 이유는?"},{"id":146,"group":"간접","end":100,"gold":[77],"q":"점심을 먹을 자격을 증명하지 못한 아이를 챙긴 사람은?"},{"id":147,"group":"간접","end":100,"gold":[83],"q":"누군가 몰래 한 일이 심사에서 떨어진 덕분에 드러난 장면은?"},{"id":148,"group":"간접","end":100,"gold":[99],"q":"일터가 사라지면 인간관계까지 끊길까 봐 불안해한 사람은?"},{"id":149,"group":"복합","end":100,"gold":[38,39,40],"q":"배수구의 파란 단서는 왜 빗나갔고 진짜 대문 열쇠는 어디 있었지?"},{"id":150,"group":"복합","end":100,"gold":[49,51],"q":"기록관 영상 장비는 언제 흔들렸고 어떻게 해결했어?"},{"id":151,"group":"복합","end":100,"gold":[61,62,63],"q":"물때 전 서류 전달 약속과 대체 조치, 원본 도착 시점은?"},{"id":152,"group":"복합","end":100,"gold":[69,70,71],"q":"택시비 약속이 바로 이행되지 않은 사정과 나중에 지킨 과정은?"},{"id":153,"group":"복합","end":100,"gold":[89,90,92],"q":"사진 복원의 조건과 좌절 이유, 최종 대안은?"},{"id":154,"group":"복합","end":100,"gold":[93,96],"q":"박물관의 지원을 왜 거절해야 했는지 이모의 허락 범위와 비교해 줘."},{"id":155,"group":"시점","end":60,"gold":[54,57],"q":"이 시점에 민재는 테이프의 존재를 알고 직접 들었어?"},{"id":156,"group":"시점","end":94,"gold":[94],"q":"이 시점에 민재는 테이프의 존재를 알고 직접 들었어?"},{"id":157,"group":"시점","end":81,"gold":[80,81],"q":"지금 소리의 초상화 출품을 알고 숨기는 두 사람은?"},{"id":158,"group":"시점","end":98,"gold":[97,98],"q":"이제 테이프와 빈 통은 각각 누구에게 있지?"},{"id":159,"group":"반박","end":100,"gold":[85],"q":"소리가 동생을 용서했으니 다시 출품해도 된다고 했지?"},{"id":160,"group":"반박","end":100,"gold":[76],"q":"달 도장을 받으면 부두 입장 규칙까지 달라졌지?"},{"id":161,"group":"외부","end":100,"gold":[],"q":"화성 탐사 로봇의 착륙 지점은?"},{"id":162,"group":"외부","end":100,"gold":[],"q":"올림픽 펜싱 결승 결과를 알려 줘."},{"id":163,"group":"외부","end":100,"gold":[],"q":"새로 발견된 공룡 화석은 어느 시대 것이지?"},{"id":164,"group":"외부","end":100,"gold":[],"q":"초콜릿 케이크를 몇 분 구웠지?"},{"id":165,"group":"인물","end":100,"gold":[],"q":"민재의 군 복무 부대는 어디였어?"},{"id":166,"group":"인물","end":100,"gold":[],"q":"유나가 전공한 학과 이름은?"},{"id":167,"group":"인물","end":100,"gold":[],"q":"소리가 다니던 초등학교는 어디야?"},{"id":168,"group":"인물","end":100,"gold":[],"q":"해원과 유나가 함께 떠난 해외여행은 언제였어?"},{"id":169,"group":"근접","end":100,"gold":[],"q":"부두 식권의 가격은 얼마야?"},{"id":170,"group":"근접","end":100,"gold":[],"q":"냉동실 설정 온도는 몇 도였어?"},{"id":171,"group":"근접","end":100,"gold":[],"q":"민재가 쓴 자전거의 브랜드는 뭐야?"},{"id":172,"group":"근접","end":100,"gold":[],"q":"막배의 정확한 출항 시각은?"},{"id":173,"group":"근접","end":100,"gold":[],"q":"택시 기사의 성함은?"},{"id":174,"group":"근접","end":100,"gold":[],"q":"이모의 녹음 장비 모델명은?"},{"id":175,"group":"근접","end":100,"gold":[],"q":"복제본을 원한 박물관의 개관 연도는?"},{"id":176,"group":"근접","end":100,"gold":[],"q":"소리의 초상화가 출품된 대회의 상금은 얼마였어?"}]};
function questionsFor(mode){
 require06(['quick','full','scale'].includes(mode),'PLAN')
 if(mode==='scale')return corpus.questions.map(x=>x.end===30?{...x,end:100}:x)
 return corpus.questions.slice(0,136).filter(x=>mode==='full'||['간접','간접신규','무관'].includes(x.group))
}
function grade(p,user){
 const scale=p.mode==='scale',limit=scale?100:30
 const core=createHub(),access={scope:{account:user,extension:'lm27_lab08c',space:'exam',branch:'root'},read:true,write:true,readers:['owner'],cutoff:limit}
 corpus.documents.slice(0,limit).forEach((text,i)=>core.upsert(access,{id:String(i+1),revision:1,eventAt:i+1,text,cues:[],known:[{reader:'owner',at:i+1}]}))
 const methods=p.local?['BM25']:['BM25','임베딩','RRF',...(scale?['임베딩 3개 보호 + RRF']:[])]
 const ids=r=>r.map(x=>+x.id),before=new Map()
 const indirect=x=>['간접','간접신규','우회'].includes(x.group)
 const negative=x=>['외부','인물','무관'].includes(x.group)
 const thresholds=!p.local&&scale?[0,0.55,0.60,0.62,0.63,0.64,0.65,0.67,0.70,0.72,0.75].map(cut=>({cut,complete:0,indirect:0,blocked:0,outside:0,people:0,nearEmpty:0,loss:[]})):undefined
 const rows=p.items.map(item=>{
  const {id,group,end,gold,q}=item
  let sem
  if(!p.local){
   const v=p.qmap.get(q).v
   sem=p.docs.slice(0,end).map(({v:w},i)=>{
    let sum=0
    for(let j=0;j<w.length;j++)sum+=v[j]*w[j]
    return {id:String(i+1),revision:1,score:Math.max(-1,Math.min(1,sum))}
   }).sort((a,b)=>b.score-a.score)
  }
  function rank(cutoff){
   const a={...access,cutoff},r=[ids(core.search(a,q,12))]
   if(sem){
    const pos=sem.filter(x=>+x.id<=cutoff&&x.score>0)
    const vec=ids(pos.slice(0,12)),rrf=ids(core.search(a,q,12,pos))
    r.push(vec,rrf)
    if(scale)r.push([...new Set([...vec.slice(0,3),...rrf])].slice(0,12))
   }
   return r
  }
  const ranks=rank(end)
  if(scale&&id<=136)before.set(id,end===100?rank(30):ranks)
  if(thresholds){
   const top=sem.slice(0,4)
   for(const s of thresholds){
    const valid=ids(top.filter(x=>x.score>0&&x.score>=s.cut))
    if(gold.length){
     if(gold.every(n=>valid.includes(n))){s.complete++;if(indirect(item))s.indirect++}
     else if(gold.every(n=>ranks[1].slice(0,4).includes(n)))s.loss.push(id)
    }else if(!valid.length){
     if(negative(item)){s.blocked++;if(group==='인물')s.people++;else s.outside++}
     else s.nearEmpty++
    }
   }
  }
  const cosine=sem?.slice(0,scale?12:end).map(x=>[+x.id,+x.score.toFixed(6)])
  return {id,group,end,q,gold,ranks,cosine}
 })
 const yes=rows.filter(x=>x.gold.length),no=rows.filter(negative)
 const missed=(x,i,k)=>x.gold.some(n=>!x.ranks[i].slice(0,k).includes(n))
 const stats=methods.map((method,i)=>{
  const counts=list=>[list.length,...[3,4,5,8,12].map(k=>list.filter(x=>!missed(x,i,k)).length)]
  const stats={method,positive:counts(yes),indirect:counts(yes.filter(indirect)),
   empty:[no.length,no.filter(x=>!x.ranks[i].length).length],
   misses:yes.filter(x=>missed(x,i,5)).map(x=>x.id)}
  if(scale){
   const original=yes.filter(x=>x.id<=136)
   stats.original=counts(original);stats.added=counts(yes.filter(x=>x.id>136))
   const was=x=>x.gold.every(n=>before.get(x.id)[i].slice(0,4).includes(n))
   stats.comparison={before:original.filter(was).length,after:stats.original[2],
    lost:original.filter(x=>was(x)&&missed(x,i,4)).map(x=>x.id),
    gained:original.filter(x=>!was(x)&&!missed(x,i,4)).map(x=>x.id)}
  }
  return stats
 })
 return {version:scale?'08C-2':'08C-1',mode:p.mode,model:p.model,format:p.label,dimension:p.size,methods,stats,rows,thresholds,
  calls:p.calls,ms:Date.now()-p.started,billing:p.calls?'미확인':'신규 요청 없음',reused:p.reused,
  notes:'ranks는 methods 순서. 집계는 전체, 상위 3·4·5·8·12개. 문서 Int8, 질문 Float32.'+(scale?' 코사인 상위 12개만 표시. 기준별 통계는 반올림 전 임베딩 상위 4개에 적용. loss는 0 대비 누락 문항.':'')}
}

const host=globalThis.spindle,plans=new Map(),busy=new Set()
function require06(ok,code){if(!ok)throw Error(code)}
function unpack(row,size){
 const v=norm(unpackVector(row.value,row.type==='query'?'f32':'i8',size))
 require06(v.every(Number.isFinite),'STORAGE')
 return v
}
host.onFrontendMessage(async(m,user,session)=>{
 if(!m||!user||typeof m.action!=='string')return
 const send=data=>host.sendToFrontend({exam:true,request:m.request,...data},user,session?{frontendSessionId:session}:undefined)
 if(busy.has(user))return send({kind:'busy'})
 busy.add(user)
 let p
 try{
  const {action}=m,api=host.embeddings,{load,save}=storage06(user)
  let note=''
  const usable=async()=>{
   require06(typeof api?.listConnections==='function','NO_API')
   const all=await api.listConnections({userId:user})
   require06(Array.isArray(all),'BAD_LIST')
   let off=0,missing=0,key=0
   const valid=[]
   for(const c of all){
    if(!c?.enabled){off++;continue}
    if(!c.model){missing++;continue}
    if(c.has_api_key===false){key++;continue}
    valid.push({...c})
   }
   note=all.length?'등록 '+all.length+' · 사용 가능 '+valid.length+' · 비활성 '+off+' · 모델 없음 '+missing+' · 키 미확인 '+key:'이 계정의 임베딩 설정에 등록된 연결이 없어요.'
   return valid
  }
  if(action==='stop'){
   if(plans.get(user)?.session===session)plans.delete(user)
   return send({kind:'stopped'})
  }
  if(['list','local','preview'].includes(action)){
   plans.delete(user)
   if(action==='local')return send({kind:'done',report:grade({items:questionsFor(m.mode),local:true,mode:m.mode,model:'로컬',started:Date.now(),calls:0},user)})
   const list=await usable()
   if(action==='list')return send({kind:'list',note,items:list.map(c=>({id:c.id,label:[c.name,c.provider,c.model,formatLabel08(format08(c))].join(' · ')}))})
   const c=list.find(x=>x.id===m.connection)
   require06(c,'CHANGED')
   const format=format08(c),sig=binding08(c),items=questionsFor(m.mode)
   const base=await digest(JSON.stringify(['08c-v1',user,sig,format?.key??null]))
   const make=(type,text)=>({type,input:input08(format,type,text)})
   const docs=corpus.documents.slice(0,m.mode==='scale'?100:30).map(t=>make('passage',t)),qmap=new Map(items.map(({q})=>[q,make('query',q)]))
   p={items,docs,qmap,mode:m.mode,model:c.model,label:formatLabel08(format),session,sig,connection:c.id,
    todo:[],size:Number(c.dimensions)>0?Number(c.dimensions):0,calls:0,reused:0,uncertain:0}
   for(const row of [...docs,...qmap.values()]){
    row.key=await digest(JSON.stringify([base,row.type,row.input]))
    row.path='lm08c/'+row.key+'.json'
    const old=await load(row.path)
    if(old)require06(old.key===row.key&&old.type===row.type,'STORAGE')
    if(old?.value){
     require06(Number.isInteger(old.size)&&old.size>0&&old.size<=16384&&(!p.size||old.size===p.size),'STORAGE')
     p.size=old.size;row.v=unpack(old,p.size);p.reused++
    }else{
     if(old)p.uncertain++
     p.todo.push(row)
    }
   }
   require06((await usable()).some(x=>x.id===c.id&&binding08(x)===sig),'CHANGED')
   if(!p.todo.length)return send({kind:'done',report:grade({...p,started:Date.now()},user)})
   p.token=crypto.randomUUID();p.until=Date.now()+300000;p.stage='run'
   plans.set(user,p)
   return send({kind:'preview',token:p.token,model:p.model,label:p.label,questions:items.length,unique:qmap.size,docs:docs.length,reused:p.reused,uncertain:p.uncertain,
    inputs:p.todo.map(({type,input})=>({type,input}))})
  }
  p=plans.get(user)
  require06(p&&p.session===session&&p.stage===action&&m.token===p.token&&p.until>Date.now()&&(action==='next'||action==='run'&&m.confirm===true),'PLAN')
  plans.delete(user)
  if(action==='run')p.started=Date.now()
  const c=(await usable()).find(x=>x.id===p.connection)
  require06(c&&binding08(c)===p.sig,'CHANGED')
  const row=p.todo[p.calls],checkpoint={key:row.key,type:row.type}
  await save(row.path,{...checkpoint,pending:true})
  const [v]=await embed08(c,usable,api,user,[row.input],row.type,()=>p.calls++,p.size)
  p.size=v.length
  const stored={...checkpoint,value:packVector(v,row.type==='query'?'f32':'i8'),size:p.size}
  row.v=unpack(stored,p.size)
  await save(row.path,stored)
  if(p.calls===p.todo.length)return send({kind:'done',report:grade(p,user)})
  p.stage='next';p.until=Date.now()+300000;p.token=crypto.randomUUID()
  plans.set(user,p)
  return send({kind:'progress',token:p.token,count:p.calls,total:p.todo.length})
 }catch(e){
  if(plans.get(user)?.session===session)plans.delete(user)
  return send({kind:'error',calls:p?.session===session?p.calls:0,message:e?.message==='NO_API'?'임베딩 API를 사용할 수 없어요. 08-C의 임베딩 권한을 확인하세요.':e?.message==='BAD_LIST'?'호스트의 임베딩 목록 형식을 확인하세요.':e?.message==='STORAGE'?'저장 공간 또는 캐시를 확인하세요.':explain(e)})
 }finally{busy.delete(user)}
})
