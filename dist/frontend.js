const longLab=true
function panel08(box,el,field,button,send,guard,before,query,results){
 let request=0
 const controls=el(box,'div')
 const pick=field(controls,'임베딩 연결','select')
 const area=el(controls,'div')
 function reset(){request++;area.replaceChildren();results.replaceChildren()}
 function run(action,extra={}){
  reset()
  el(area,'small',action==='run08'?'색인 및 검색 중…':'확인 중…')
  send(action,{...guard,query:query.value.trim(),cutoff:Number(before.value),connection:pick.value,request,...extra})
 }
 before.onchange=query.oninput=pick.onchange=reset
 button(controls,'연결 조회 · 무료',()=>run('list08'))
 button(controls,'의미 검색 · 먼저 요청 수 확인',()=>{
  if(!query.value.trim()||!pick.value){reset();el(area,'small','검색어 입력과 연결 조회가 필요해요.');return}
  run('plan08')
 })
 return m=>{
  if(m.branch!==guard.branch||m.rev!==guard.rev||m.request!==request)return false
  area.replaceChildren()
  if(m.kind==='options08'){
   pick.replaceChildren()
   for(const item of m.items)el(pick,'option',item.label).value=item.id
   if(!m.items.length)el(area,'small','사용 가능한 임베딩 연결이 없어요.')
  }
  if(m.kind==='plan08'){
   el(area,'p',m.model+' · 새 문서 '+m.documents+'건 + 질문 '+(m.count-m.documents)+'건 · 최대 '+m.count+'회 요청, 과금 가능')
   const details=el(area,'details')
   el(details,'summary','외부로 보낼 내용 확인')
   for(const input of m.inputs)el(details,'p',input)
   if(m.pending)el(area,'strong','이전 요청 결과가 불확실해요. 중복 과금 가능성을 확인한 뒤 진행하세요.')
   button(area,m.pending?'이전 과금 확인 · 새 전송 승인':'이번 전송 승인',()=>{
    area.replaceChildren()
    el(area,'small','색인 및 검색 중…')
    send('run08',{token:m.token,confirm:true,ack:m.pending})
   })
  }
  return m.kind==='hits'
 }
}

const demo07=[
 'On Monday, Mara found a red ticket inside the station clock. She promised Jo she would keep the clock closed until Friday. Only Mara knew about the ticket.',
 'On Tuesday, Jo noticed a scratch on the glass. He suspected that a thief had opened the clock, but had no proof. Mara neither confirmed nor denied it.',
 'On Friday, Mara unlocked the clock in front of Jo and showed him the red ticket. Jo now knew where it had been hidden. The cause of the scratch was still unknown.'
].join('\n\n')
function shelfUI07(root,el,button,field,send){
 const box=el(root,'section')
 box.style.cssText='display:grid;gap:10px;min-width:0;white-space:pre-wrap'
 let head,results,receive08
 function show(m){
  if(m.request!==undefined&&!receive08?.(m))return
  if(m.kind==='hits'){
   if(head?.id!==m.branch||head.rev!==m.rev)return
   results.replaceChildren()
   if(m.note)el(results,'p',m.note)
   el(results,'strong',m.hits.length?'검색 결과 '+m.hits.length+'건':'일치하는 기억 없음')
   for(const x of m.hits)el(results,'p','#'+x.eventAt+' · '+x.text)
   return
  }
  head=m.head;box.replaceChildren()
  el(box,'strong','저장된 기억 · 기기 내 검색')
  if(!head){el(box,'div','아직 완성된 묶음이 없어요.');return}
  const select=field(box,'묶음 및 분기','select')
  for(const x of m.heads)el(select,'option',x.title).value=x.id
  select.value=head.id
  select.onchange=()=>send('shelf',{branch:select.value})
  const guard={branch:head.id,rev:head.rev}
  const before=field(box,'마지막으로 포함할 문단','select')
  for(const row of head.rows)el(before,'option','#'+row.at).value=String(row.at)
  before.value=String(head.rows.length)
  before.onchange=()=>results.replaceChildren()
  const query=field(box,'검색어 · 한국어 또는 영어')
  query.maxLength=1024
  query.oninput=()=>results.replaceChildren()
  button(box,'현재 범위 검색 · 무료',()=>send('find',{...guard,cutoff:Number(before.value),query:query.value}))
  results=el(box,'div')
  if(typeof panel08==='function')receive08=panel08(box,el,field,button,send,guard,before,query,results)
  button(box,'선택 문단까지 새 분기 만들기',()=>send('fork',{...guard,cutoff:Number(before.value)}))
  el(box,'small','검색 범위는 문단 번호 기준이에요. 아래 관리 목록에는 전체 문단이 보여요. 변경은 선택한 묶음에만 적용돼요.')
  for(const row of head.rows){
   const card=el(box,'details')
   card.style.cssText='padding:10px;border:1px solid currentColor;border-radius:10px;overflow-wrap:anywhere'
   el(card,'summary','#'+row.at+' · v'+row.rev+(row.locked?' · 잠금':'')+' · '+(row.hidden?'삭제됨':(row.ko||row.en).slice(0,65)))
   const change=(op,extra={})=>send(op,{...guard,row:row.id,confirm:true,...extra})
   if(row.hidden){button(card,'삭제 취소',()=>change('restore'));continue}
   el(card,'p',row.en)
   el(card,'p',row.ko||'영문 수정됨 · 기존 한국어와 단서는 검색 제외')
   if(row.cues.length)el(card,'p','회상 단서 · '+row.cues.join(' / '))
   const evidence=el(card,'details')
   el(evidence,'summary','근거 원문 보기');el(evidence,'p',row.original)
   button(card,row.locked?'잠금 해제':'잠금',()=>change('lock'))
   if(row.locked)continue
   const tools=el(card,'details')
   el(tools,'summary','영문 수정 및 삭제')
   const edit=field(tools,'새 영문 정본','textarea');edit.rows=6;edit.value=row.en
   el(tools,'p','저장하면 이전 한국어와 단서는 검색에서 빠져요. 직전 영문 판본 한 개만 복원할 수 있어요.')
   button(tools,'수정본 저장 · 무료',()=>change('edit',{en:edit.value}))
   if(row.previous)button(tools,'직전 판본 복원',()=>change('restore'))
   button(tools,'현재 묶음에서 삭제 · 취소 가능',()=>change('hide'))
  }
 }
 return show
}

export function setup(ctx){
 const tab=ctx.ui.registerDrawerTab({id:longLab?'lm27lab08b':'lm27lab06',title:longLab?'루미모리 08-B 통합':'루미모리 06',shortName:longLab?'08 통합':'06 연결',keywords:['기억','생성','루미모리']})
 function el(parent,tag,text=''){
  const x=document.createElement(tag);x.textContent=text;parent.append(x);return x
 }
 const root=el(tab.root,'div')
 root.style.cssText='display:grid;gap:12px;padding:16px;line-height:1.6;color:inherit;overflow-wrap:anywhere'
 el(root,'strong',longLab?'08-B · 통합 검색 · 0.8.4':'06 · 기억 모델 연결 · 0.6.5')
 el(root,'div',longLab?'직접 넣은 글만 사용해요. 승인한 글은 외부 모델에 전송되고 원문과 기억이 서버 계정에 저장돼요. 시험용 글로 시작하세요.':'루미버스에 등록된 연결을 사용해요. 실제 대화와 기억은 읽지 않아요. 설정 확인은 무료예요.')
 const send=(action,opts={})=>ctx.sendToBackend({action,...opts})
 function style(x){
  x.style.cssText='font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:10px;padding:10px;width:100%;min-width:0;box-sizing:border-box'
  return x
 }
 function button(parent,text,click){const x=style(el(parent,'button',text));x.onclick=click;return x}
 function field(parent,title,tag='input'){
  const label=el(parent,'label',title)
  return style(el(label,tag))
 }
 const info=el(root,'div','연결을 확인하고 있어요.')
 info.setAttribute('role','status')
 let source
 if(longLab){
  source=field(root,'시험 원문 · 빈 줄로 문단 구분 · 최대 24문단, 12,000자','textarea')
  source.rows=9
  source.placeholder='여기에 글을 붙여 넣거나 아래 예문을 사용하세요.'
  source.oninput=reset
  button(root,'빈칸에 시계탑 예문 넣기',()=>{if(!source.value.trim()){source.value=demo07;reset()}})
 }
 const form=el(root,'div')
 const review=el(root,'div')
 const output=el(root,'div')
 output.style.whiteSpace='pre-wrap'
 const shelf=longLab?shelfUI07(root,el,button,field,send):null
 let roles=[],fx,token=null,runId=null
 function reset(){review.replaceChildren();token=null}
 function amount(x){return x==null?'미확인':Number(x).toLocaleString('ko-KR',{maximumFractionDigits:6})+'원'}
 const number=x=>x.value.trim()===''?null:Number(x.value)
 function show(m){
  form.replaceChildren();reset()
  info.textContent=m.profiles.length?'사용 가능한 연결 '+m.profiles.length+'개 · 같은 연결을 두 번 선택할 수 있어요.':'루미버스 연결 설정에서 기본 주소의 OpenAI, Google AI Studio, Vertex AI(Gemini), OpenRouter 또는 Custom 연결을 확인하세요.'
  button(form,'연결 다시 읽기',()=>{reset();send('load')})
  for(const item of m.excluded??[])el(form,'div','목록 제외 · '+item.name+' · '+item.reason)
  if(m.delegated?.length){
   button(form,'주소 미확인 연결도 표시 · 무료',()=>show({...m,profiles:[...m.profiles,...m.delegated],delegated:[],excluded:m.excluded.filter(x=>!x.reason.startsWith('C02'))}))
  }
  if(!m.profiles.length)return
  el(form,'p','단가는 선택 사항이에요. 100만 토큰당 원화로 입력하면 비용을 계산해요.')
  roles=['1차 · 영문 정본과 회상 단서','2차 · 근거별 한국어 정리'].map((title,i)=>{
   const box=el(form,'div')
   box.style.cssText='display:grid;gap:8px;margin:16px 0'
   const saved=m.config?.roles?.[i]
   const pick=field(box,title,'select')
   el(pick,'option','연결 선택').value=''
   for(const p of m.profiles)el(pick,'option',(p.delegated?'[주소 미확인] ':'')+p.name+' · '+p.provider+' / '+p.model).value=p.id
   pick.value=saved?.id??''
   const route=field(box,'OpenRouter 공급자 ID (필수)')
   route.value=saved?.route??''
   const input=field(box,'입력 단가 (원)'),output=field(box,'출력 단가 (원)')
   input.value=saved?.input??'';output.value=saved?.output??''
   for(const x of [input,output]){x.type='number';x.min='0';x.step='any'}
   const refresh=()=>{route.parentElement.hidden=m.profiles.find(x=>x.id===pick.value)?.provider!=='openrouter'}
   pick.onchange=()=>{reset();route.value='';input.value='';output.value='';refresh()}
   refresh()
   return ()=>({id:pick.value,delegated:m.profiles.find(x=>x.id===pick.value)?.delegated===true,route:route.parentElement.hidden?'':route.value,input:number(input),output:number(output)})
  })
  const limits=typeof panel08==='function'?[1,2].map(step=>{
   const select=field(form,step+'차 출력 한도 · 모델에 따라 추론 포함','select')
   el(select,'option','자동 · 문단 수와 길이에 맞춤').value='0'
   for(const n of [1536,2048,3072,4096,6144,8192])el(select,'option',n+' 토큰').value=String(n)
   select.value='0'
   select.onchange=reset
   return select
  }):null
  fx=field(form,'OpenRouter 환산 환율 (원/USD, 선택)')
  fx.type='number';fx.value=m.config?.fx??''
  form.oninput=reset
  button(form,'설정 저장 및 전송 전 확인 · 무료',()=>{
   reset();info.textContent='설정을 확인하고 있어요.'
   send('preview',{text:source?.value,limits:limits?.map(x=>Number(x.value)),config:{roles:roles.map(f=>f()),fx:number(fx)}})
  })
 }
 function status(s){
  output.replaceChildren()
  if(!s)return
  runId=s.id
  const label={running:'진행 중',done:'생성 완료',failed:'생성 또는 검증 실패',cancelled:'취소됨',unknown:'결과·과금 미확인',reviewed:'확인 처리됨'}
  el(output,'strong',label[s.phase]??'상태 확인 필요')
  if(s.http)el(output,'p','연결 응답 · HTTP '+s.http)
  if(s.error)el(output,'p',({LIMIT:'출력 한도에 도달했어요.',FORMAT:'응답이 JSON 형식에 맞지 않아요.',COVERAGE:'영문과 한국어의 근거 수가 달라요.',KNOWLEDGE:'인지 범위를 확인하세요.',TIMEOUT:'처리 시간 초과',EMPTY:'빈 응답',SOURCE_REF:'출처 번호 불일치',CUES:'회상 단서 형식 확인 필요',GENERATION:'생성 결과를 확인할 수 없어요.'})[s.error]??s.error)
  if(s.count)el(output,'p',s.count+'개 문단 저장 완료 · 아래에서 검색하세요.')
  if(s.en)el(output,'p',s.en)
  if(s.cues?.length)el(output,'p','회상 단서 · '+s.cues.join(' / '))
  if(s.ko)el(output,'p',s.ko)
  for(const [i,b] of (s.bills??[]).entries()){
   const gap=b.input!=null&&b.output!=null&&b.total!=null?b.total-b.input-b.output:null
   el(output,'p',(i+1)+'차 · '+s.models[i]+' · '+(b.total??'?')+' 토큰 · '+b.ms+' ms\n입력 '+(b.input??'?')+' · 출력 '+(b.output??'?')+' · 추론 '+(b.reasoning??'?')+' · 캐시 '+(b.cached??'?')+'\n기본 단가 추정 '+amount(gap===0?b.calculated:null)+' · 보고 비용 '+amount(b.krw)+(b.usd==null?'':' (USD '+b.usd+(s.fx?' · 환율 '+s.fx:'')+')'))
   if(s.error==='LIMIT'&&i===s.bills.length-1&&longLab){
    const cap=b.cap??(b.total!=null&&b.input!=null?b.total-b.input:null)
    el(output,'p',(i+1)+'차 중단 · '+(b.cap?'설정 '+cap+' 토큰 · ':'')+(cap<8192?'해당 단계 한도를 높여 다시 승인하세요.':'문단 수를 줄여 주세요.')+(i===1&&s.en?' 같은 원문과 연결이면 2차만 다시 시도할 수 있어요.':''))
   }
   if(gap>0&&gap===b.reasoning)el(output,'div','합계 차이 '+gap+'토큰이 추론량과 일치해요. 추론 요율 미확인으로 단가 계산을 보류해요.')
   else if(gap)el(output,'div','합계와 입력·출력의 차이 '+gap+' 토큰 · 단가 계산 보류')
   if(b.cached||b.reasoning)el(output,'div','추론·캐시는 별도 합산하지 않으며 캐시 할인은 적용하지 않아요.')
  }
  if(s.phase==='running')button(output,'진행 중단 요청',()=>send('cancel',{id:s.id}))
  if(s.phase==='unknown'){
   el(output,'p','자동으로 다시 보내지 않아요. 공급자 이용 내역을 먼저 확인하세요.')
   button(output,'이용 내역 확인함 · 잠금 해제만',()=>send('ack',{id:s.id,confirm:true}))
  }
 }
 const errors={RANGE:'원문 분량이나 검색 범위를 확인하세요.',STALE:'판본이 바뀌었어요. 묶음을 다시 여세요.',LOCKED:'잠긴 기억이에요.',FULL:'시험 저장소 한도에 도달했어요.',INVALID_TEXT:'변경한 영문을 확인하세요.',RATE:'단가와 환율을 확인해 주세요.',CONNECTION:'두 연결을 선택하고 유효한지 확인하세요.',ROUTE:'OpenRouter 공급자 ID를 입력하세요.',ROUTING_CONFLICT:'연결의 공급자 경로가 고정 설정과 충돌해요.',CHANGED:'연결이 바뀌었어요. 다시 확인하세요.',PREVIEW:'미리보기가 만료됐어요. 설정을 다시 확인하세요.',BUSY:'이미 진행 중이에요.',PENDING:'이전 요청의 과금을 먼저 확인하세요.',STORAGE:'저장 확인에 실패했어요.',HOST:'루미버스의 생성 권한과 연결 상태를 확인하세요.'}
 const off=ctx.onBackendMessage(m=>{
  if(!m?.lm06)return
  if(m.kind==='ready'){show(m);status(m.status);if(longLab)send('shelf')}
  if(longLab&&['hits','shelf','options08','plan08'].includes(m.kind))shelf(m)
  if(m.kind==='preview'){
   if(longLab&&source.value!==m.sample){reset();info.textContent='원문이 바뀌었어요. 다시 확인하세요.';return}
   reset();token=m.token;info.textContent='설정 저장 완료 · 모델 호출 0회'
   review.style.whiteSpace='pre-wrap'
   el(review,'strong',longLab?m.count+'문단 · 전송할 내용':'고정 예문 · 전송 전 확인')
   el(review,'p',m.resume?'저장된 영문 정본을 사용해 2차만 재시도합니다.\n'+m.resume:m.sample)
   for(const [i,r] of m.roles.entries())if(!m.resume||i===1)el(review,'p',(i+1)+'차 · '+r.name+' · '+r.provider+' / '+r.model+'\n'+r.url+(r.route?' / '+r.route:'')+(longLab?'\n한도 '+(m.limits?.[i]??m.maxTokens)+' 토큰'+(r.outputEstimate!=null?' · 전량을 출력 단가로 가정 시 '+amount(r.outputEstimate)+' (입력 제외)':''):'\n예상 '+amount(r.estimate)))
   if(m.roles.some((r,i)=>r.provider==='custom'&&!r.delegated&&(!m.resume||i===1)))
    el(review,'p','Custom · 위 프록시 주소와 모델을 확인하세요. …는 숨긴 경로예요. 프록시 내부의 최종 모델과 요금은 제공처에서 확인하세요.')
   el(review,'p',longLab?'이번 승인으로 최대 '+(m.resume?1:2)+'회 모델을 호출해요. 추론도 한도에 포함될 수 있어요. 요금은 프록시 기준이며 청구 상한은 없어요. 2차에는 영문 정본과 소유자 번호·문단 시점을 보내요.':m.resume?'예상 입력 1,000 토큰, 출력 768 토큰 설정. 예상액은 청구 상한이 아니에요.':'1차에 예문, 2차에 영문 결과와 독자 번호·시점을 각각 지시문과 함께 전송해요. 입력 400 / 1,000 토큰 가정, 출력 각 768 토큰 설정. 예상액은 청구 상한이 아니에요.')
   let hostCheck
   if(m.roles.some(r=>r.delegated)){
    el(review,'p','확장에서 목적지와 HTTPS 여부를 검증할 수 없어요. 루미버스에서 같은 이름과 모델의 저장 주소를 확인하세요. 주소가 비어 있거나 모르는 연결이면 중단하세요.')
    const hostLabel=el(review,'label')
    hostCheck=el(hostLabel,'input');hostCheck.type='checkbox'
    el(hostLabel,'span',' 저장된 HTTPS 프록시를 직접 확인했고, 해당 연결로 표시된 내용 전송을 허용합니다.')
   }
   const label=el(review,'label'),check=el(label,'input');check.type='checkbox'
   el(label,'span',' 외부 전송과 과금 가능성에 동의합니다.')
   const go=button(review,m.resume?'한국어 정리만 재시도 · 1회':'실제 생성 시작 · 최대 2회',()=>{
    if(!token||!check.checked||(hostCheck&&!hostCheck.checked))return
    const id=token;reset();info.textContent='접수 확인 중…';send('start',{token:id,confirm:true,confirmHost:hostCheck?.checked===true})
   })
   go.disabled=true;check.onchange=()=>{go.disabled=!check.checked||!!(hostCheck&&!hostCheck.checked)}
   if(hostCheck)hostCheck.onchange=check.onchange
  }
  if(m.kind==='accepted'){info.textContent='접수 완료';status({phase:'running',id:m.id})}
  if(m.kind==='progress')info.textContent=m.step+'차 생성 중…'
  if(m.kind==='status'){if(longLab&&m.status?.phase==='done')send('shelf');info.textContent=m.status?'최근 요청 상태':'요청 기록이 없어요.';status(m.status)}
  if(m.kind==='error'){info.textContent=errors[m.code]??'확인 필요 · '+m.code}
 })
 button(root,'최근 결과 조회 · 무료',()=>send('status'))
 send('load')
 return ()=>{off();tab.destroy()}
}
