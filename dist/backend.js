"use strict"
const particles=/^(?:은|는|이|가|을|를|과|와|도|만|에|의|로|으로|에서|까지|부터|에게|에는|에도|에서만|으로는|로는|이라도|라도|처럼|보다|한테|에만|조차|밖에|까지는|으로도)$/

const wholeWords=new Set(('종이 송이 높이 길이 놀이 먹이 살이 같이 한도 지도 고도 포도 온도 인도 기도 수도 속도 양도 궤도 도로 미로 근로 내과 치과 학과 평가 작가 국가 휴가 화가 사과 가을 마을').split(' '))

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

 const short=words.length<=3
 for(const w of words){
  if(!/^[가-힣]/.test(w)){q.add(w);continue}
  const k=short?extra(w):''
  if(k)q.add(k)
  if(k.startsWith('#')){
   if(w.length>1)q.add('='+w)
  }else if(w.length===1)q.add(w)
  else for(let i=1;i<w.length;i++)q.add(w.slice(i-1,i+1))
 }
 const clean=s.normalize('NFKC').trim()
 const nounOnly=words.length===1&&q.has('#'+words[0] [0])
 const key=short&&!nounOnly&&/^[가-힣 \t]{2,64}$/.test(clean)?clean.replace(/[ \t]/g,''):''

 const phrase=key.length>2?new RegExp(key.split('').join('[ \\t]*')):
  key.length===2?new RegExp('(?:^|[^가-힣])'+key[0]+'[ \\t]+'+key[1]+'(?![가-힣])'):null
 const keys=[...q]
 return {q,phrase,noun:keys.some(x=>x.startsWith('#')),verb:keys.some(x=>x.startsWith('~')),
  single:keys.some(x=>/^[가-힣]$/.test(x)),pair:keys.some(x=>/^[가-힣]{2}$/.test(x))}
}

function rank(rows            , query        , limit        )        {
  const {q,phrase,noun,verb,single,pair}=queryTerms(query)
  if (!q.size || !rows.length) return []
  const df = new Map               ()
  const docs = rows.map(row=>{
    const fields=[row.text,...row.cues]
    const tf=new Map               ()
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
      if(pair)for(let i=1;i<w.length;i++)add(w.slice(i-1,i+1))
    }
    const exact=!!phrase&&fields.some(t=>phrase.test(t.normalize('NFKC')))
    for (const w of tf.keys()) df.set(w,(df.get(w)??0)+1)
    return {row,tf,len,exact}
  })
  const mean=docs.reduce((n,d)=>n+d.len,0)/docs.length || 1
  return docs.map(({row,tf,len,exact})=>{
    let score=0
    for(const [term,n] of tf) {
      const count=df.get(term) 
      const weight=Math.log(1+(docs.length-count+0.5)/(count+0.5))
      score+=weight*n*2.2/(n+1.2*(0.25+0.75*len/mean))
    }
    if(exact)score=score*1.3+0.5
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
const host=globalThis.spindle,plans=new Map(),busy=new Set()
const docs=['유나는 비에 젖은 동생에게 마른 수건을 건넸다.','민호는 여분의 열쇠를 초록 화분 밑에 숨겼다.','소라는 기차표를 사고 승강장으로 향했다.']
const qs=['젖은 옷을 닦으라고 챙겨 준 물건','집에 못 들어갈 때 쓸 비상용 잠금 해제 도구','열차를 타려고 준비한 사람']
const rows=docs.map((text,i)=>({text,id:'ABC'[i],revision:1,eventAt:i,cues:[]}))
class VectorIssue extends Error {}
function norm(v){
 const n=Math.sqrt(v.reduce((s,x)=>s+x*x,0))
 if(!n||!Number.isFinite(n))throw new VectorIssue('벡터 크기가 0이거나 범위를 벗어났어요.')
 return v.map(x=>x/n)
}
function compare(vectors,queries,d){
 const tables=['f32','i8'].map(fmt=>vectors.map(v=>norm(unpackVector(packVector(v,fmt),fmt,d))))
 return qs.map((q,i)=>{
  const key=norm(queries[i])
  const lexical=rank(rows,q,3)
  const [f,b]=tables.map(table=>table.map((v,j)=>({...rows[j],score:v.reduce((s,x,k)=>s+x*key[k],0)})).sort((x,y)=>y.score-x.score))
  const top=list=>list.length?list.filter(x=>x.score===list[0].score).map(x=>x.id).join('='):'–'
  return rows[i].id+' 기대  ·  '+[lexical[0]?.id||'–',top(f),top(b),fuse(rows,lexical,b,3)[0].id].join('  /  ')
 }).join('\n')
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
host.onFrontendMessage(async(m,user,session)=>{
 if(!user?.trim()||!['list','run'].includes(m?.action))return
 const send=data=>host.sendToFrontend({lm08:true,...data},user,session?{frontendSessionId:session}:undefined)
 if(busy.has(user))return send({text:'이미 검사 중이에요.'})
 busy.add(user)
 let phase='연결 조회',calls=0
 try{
  const api=host.embeddings
  if(!api?.listConnections||!api.embed)return send({text:'이 호스트에 임베딩 API가 없어요.'})
  const list=()=>api.listConnections({userId:user})
  const plan=plans.get(user)
  plans.delete(user)
  if(m.action==='list'){
   const all=await list(),items=all.filter(c=>c.enabled&&c.model&&c.has_api_key!==false)
   if(!items.length)return send({text:all.length?'연결 활성화와 API 키 저장 여부를 확인하세요.':'등록된 임베딩 연결이 없어요.'})
   const token=crypto.randomUUID()
   plans.set(user,{token,session,items:items.map(c=>({id:c.id,sig:signature(c)})),until:Date.now()+300000})
   return send({token,labels:items.map(c=>[c.name,c.provider,c.model,c.dimensions||'자동 차원'].join(' · ')),text:docs.map((x,i)=>rows[i].id+'  '+x+'\n→ '+qs[i]).join('\n\n')})
  }
  if(!plan||plan.token!==m.token||plan.session!==session||plan.until<Date.now()||m.confirm!==true||m.mode!=='single6'||!Number.isInteger(m.index)||!plan.items[m.index])throw Error('PLAN')
  const item=plan.items[m.index],start=Date.now()
  let d,warning=""
  async function embed(texts,input_type){
   phase+=' · 연결 확인'
   const c=(await list()).find(x=>x.id===item.id)
   if(!c||signature(c)!==item.sig)throw Error('CHANGED')
   const ctrl=new AbortController()
   let timer,result
   try{
    phase=phase.split(' · ')[0]+' · 호스트 호출'
    calls++
    result=await Promise.race([api.embed({texts,input_type,userId:user,connection_id:c.id},{signal:ctrl.signal}),
     new Promise((_,reject)=>{timer=setTimeout(()=>{ctrl.abort();reject(Error('TIMEOUT'))},30000)})])
   }finally{clearTimeout(timer)}
   phase=phase.split(' · ')[0]+' · 응답 확인'
   if(!result)throw new VectorIssue('호스트 응답이 비어 있어요.')
   if(result.connection_id!==c.id||result.model!==c.model)throw Error('CHANGED')
   const size=result.dimensions,vs=result.embeddings
   if(!Number.isInteger(size)||size<1||size>16384)throw new VectorIssue('응답 차원 정보가 없거나 허용 범위(1~16384)를 벗어났어요.')
   if(!Array.isArray(vs))throw new VectorIssue('벡터 목록이 없어요.')
   if(vs.length!==texts.length)throw new VectorIssue('요청 '+texts.length+'건 · 응답 '+vs.length+'건. 묶음 응답 수가 달라요.')
   for(const [i,v] of vs.entries()){
    const tag=(i+1)+'번 · '
    if(!Array.isArray(v))throw new VectorIssue(tag+'벡터 배열이 없어요.')
    if(v.length!==size)throw new VectorIssue(tag+'응답 표기 '+size+'차원 · 실제 '+v.length+'차원')
    if(!v.every(Number.isFinite))throw new VectorIssue(tag+'숫자가 아닌 값이 있어요.')
    norm(v)
   }
   if(d!==undefined&&d!==size)throw new VectorIssue('문서 '+d+'차원 · 질문 '+size+'차원이라 비교를 중단했어요.')
   d=size
   // This probe never persists vectors. Matching measured sizes suffice for local comparison.
   if(Number.isInteger(c.dimensions)&&c.dimensions!==d)
    warning='연결 설정 '+c.dimensions+'차원 · 실제 '+d+'차원. 이번 시험만 실제 값으로 비교했어요. 설정과 색인은 그대로예요.\n'
   return result.embeddings
  }
  async function series(items,type,label){
   const values=[]
   for(const [i,text] of items.entries()){
    phase=label+' '+(i+1)+'/3'
    const [vector]=await embed([text],type)
    values.push(vector)
   }
   return values
  }
  const vectors=await series(docs,'passage','문서')
  const queries=await series(qs,'query','질문')
  phase='로컬 비교'
  const report=compare(vectors,queries,d)
  send({text:warning+'연결 성공 · '+d+'차원 · '+(Date.now()-start)+' ms\n키워드 / Float32 / Int8 / 결합(Int8)\n'+report+'\n문서 벡터 원시 크기 '+(12*d)+' → '+(3*d)+' B\n단건 방식 · 호스트 요청 6회 · 실제 과금 미확인'})
 }catch(e){send({text:phase+' · '+explain(e)+(calls?'\n호스트 요청 '+calls+'회 · 과금 여부 미확인':'')})}
 finally{busy.delete(user)}
})
