export function setup(ctx){
 const tab=ctx.ui.registerDrawerTab({id:'lm27lab06',title:'루미모리 06',shortName:'06 연결',keywords:['기억','생성','루미모리']})
 function el(parent,tag,text=''){
  const x=document.createElement(tag);x.textContent=text;parent.append(x);return x
 }
 const root=el(tab.root,'div')
 root.style.cssText='display:grid;gap:12px;padding:16px;line-height:1.6;color:inherit;overflow-wrap:anywhere'
 el(root,'strong','06 · 기억 모델 연결 · 0.6.4')
 el(root,'div','루미버스에 등록된 연결을 사용해요. 실제 대화와 기억은 읽지 않아요. 설정 확인은 무료예요.')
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
 const form=el(root,'div')
 const review=el(root,'div')
 const output=el(root,'div')
 output.style.whiteSpace='pre-wrap'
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
  fx=field(form,'OpenRouter 환산 환율 (원/USD, 선택)')
  fx.type='number';fx.value=m.config?.fx??''
  form.oninput=reset
  button(form,'설정 저장 및 전송 전 확인 · 무료',()=>{
   reset();info.textContent='설정을 확인하고 있어요.'
   send('preview',{config:{roles:roles.map(f=>f()),fx:number(fx)}})
  })
 }
 function status(s){
  output.replaceChildren()
  if(!s)return
  runId=s.id
  const label={running:'진행 중',done:'생성 완료',failed:'생성 또는 검증 실패',cancelled:'취소됨',unknown:'결과·과금 미확인',reviewed:'확인 처리됨'}
  el(output,'strong',label[s.phase]??'상태 확인 필요')
  if(s.en)el(output,'p',s.en)
  if(s.cues?.length)el(output,'p','회상 단서 · '+s.cues.join(' / '))
  if(s.ko)el(output,'p',s.ko)
  for(const [i,b] of (s.bills??[]).entries()){
   el(output,'p',(i+1)+'차 · '+s.models[i]+' · '+(b.total??'?')+' 토큰 · '+b.ms+' ms\n단가 계산 '+amount(b.calculated)+' · 보고 비용 '+amount(b.krw)+(b.usd==null?'':' (USD '+b.usd+(s.fx?' · 환율 '+s.fx:'')+')'))
  }
  if(s.phase==='running')button(output,'진행 중단 요청',()=>send('cancel',{id:s.id}))
  if(s.phase==='unknown'){
   el(output,'p','자동으로 다시 보내지 않아요. 공급자 이용 내역을 먼저 확인하세요.')
   button(output,'이용 내역 확인함 · 잠금 해제만',()=>send('ack',{id:s.id,confirm:true}))
  }
 }
 const errors={RATE:'단가와 환율을 확인해 주세요.',CONNECTION:'두 연결을 선택하고 유효한지 확인하세요.',ROUTE:'OpenRouter 공급자 ID를 입력하세요.',ROUTING_CONFLICT:'연결의 공급자 경로가 고정 설정과 충돌해요.',CHANGED:'연결이 바뀌었어요. 다시 확인하세요.',PREVIEW:'미리보기가 만료됐어요. 설정을 다시 확인하세요.',BUSY:'이미 진행 중이에요.',PENDING:'이전 요청의 과금을 먼저 확인하세요.',STORAGE:'저장 확인에 실패했어요.',HOST:'루미버스의 생성 권한과 연결 상태를 확인하세요.'}
 const off=ctx.onBackendMessage(m=>{
  if(!m?.lm06)return
  if(m.kind==='ready'){show(m);status(m.status)}
  if(m.kind==='preview'){
   reset();token=m.token;info.textContent='설정 저장 완료 · 모델 호출 0회'
   review.style.whiteSpace='pre-wrap'
   el(review,'strong','고정 예문 · 전송 전 확인')
   el(review,'p',m.resume?'저장된 영문 정본을 사용해 2차만 재시도합니다.\n'+m.resume:m.sample)
   for(const [i,r] of m.roles.entries())if(!m.resume||i===1)el(review,'p',(i+1)+'차 · '+r.name+' · '+r.provider+' / '+r.model+'\n'+r.url+(r.route?' / '+r.route:'')+'\n예상 '+amount(r.estimate))
   if(m.roles.some((r,i)=>r.provider==='custom'&&!r.delegated&&(!m.resume||i===1)))
    el(review,'p','Custom · 위 프록시 주소와 모델을 확인하세요. …는 숨긴 경로예요. 프록시 내부의 최종 모델과 요금은 제공처에서 확인하세요.')
   el(review,'p',m.resume?'예상 입력 1,000 토큰, 출력 768 토큰 설정. 예상액은 청구 상한이 아니에요.':'1차에 예문, 2차에 영문 결과와 독자 번호·시점을 각각 지시문과 함께 전송해요. 입력 400 / 1,000 토큰 가정, 출력 각 768 토큰 설정. 예상액은 청구 상한이 아니에요.')
   let hostCheck
   if(m.roles.some(r=>r.delegated)){
    el(review,'p','06에서 목적지와 HTTPS 여부를 검증할 수 없어요. 루미버스에서 같은 이름과 모델의 저장 주소를 확인하세요. 주소가 비어 있거나 모르는 연결이면 중단하세요.')
    const hostLabel=el(review,'label')
    hostCheck=el(hostLabel,'input');hostCheck.type='checkbox'
    el(hostLabel,'span',' 저장된 HTTPS 프록시를 직접 확인했고, 해당 연결로 예문 전송을 허용합니다.')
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
  if(m.kind==='status'){info.textContent=m.status?'최근 요청 상태':'요청 기록이 없어요.';status(m.status)}
  if(m.kind==='error'){info.textContent=errors[m.code]??'확인 필요 · '+m.code}
 })
 button(root,'최근 결과 조회 · 무료',()=>send('status'))
 send('load')
 return ()=>{off();tab.destroy()}
}
