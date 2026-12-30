export function setup(ctx){
 const tab=ctx.ui.registerDrawerTab({id:'lm27lab08d',title:'루미모리 08-D',shortName:'08-D 시험',keywords:['구조화','비용','모델']})
 function el(p,t,s=''){const x=document.createElement(t);x.textContent=s;p.append(x);return x}
 const root=el(tab.root,'div')
 root.style.cssText='display:grid;grid-template-columns:minmax(0,1fr);gap:12px;padding:16px;line-height:1.55;color:inherit;overflow-wrap:anywhere'
 const controls=new Set()
 function field(p,t,title){
  const x=el(title?el(p,'label',title):p,t)
  x.style.cssText='display:block;box-sizing:border-box;width:100%;font:inherit;line-height:1.45;color:inherit;background:transparent;border:1px solid currentColor;border-radius:10px;padding:10px;white-space:normal;margin:5px 0'
  if(t!=='textarea')controls.add(x)
  return x
 }
 function button(p,s,f){const b=field(p,'button');b.textContent=s;b.onclick=f;return b}
 function detail(p,s){const d=el(p,'details');el(d,'summary',s);return d}
 function text(p,v){
  const a=field(p,'textarea');a.readOnly=true;a.rows=6;a.value=typeof v==='string'?v:JSON.stringify(v)
  a.style.whiteSpace='pre-wrap';a.onclick=()=>a.select()
 }
 function check(p,label){
  const l=el(p,'label');l.style.display='block';const x=el(l,'input');x.type='checkbox';el(l,'span',' '+label);return x
 }
 function number(p,s){const x=field(p,'input',s);x.type='number';x.min='0';x.step='any';return x}
 function rate(x){return x.value===''?null:Number(x.value)}
 const amt=(usd,krw)=>usd==null?'미확인':(krw==null?'환율 미입력':krw.toFixed(3)+'원')+' ($'+usd.toFixed(6)+')'
 const labels={A:'한국어만',B:'10분류',C:'7분류',D:'7분류 · 영문 인용 생략'}
 el(root,'strong','08-D　항구 기록관 · 0.8.13')
 el(root,'small','정본 20문단으로 2차 추출만 비교해요. 실제 대화와 다른 실험의 기억은 읽지 않아요.')
 el(root,'div','A 한국어만　 B 10분류　 C 7분류　 D 7분류에서 영문 인용 생략')
 const form=el(root,'div')
 button(form,'① 생성 연결 조회 · 무료',()=>send('list'))
 const conn=field(form,'select','생성 연결')
 const route=field(form,'input','OpenRouter 공급자 ID · 필수')
 route.parentElement.hidden=true
 const mode=field(form,'select','시험 범위')
 el(mode,'option','먼저 6문단 · 최대 4회').value='quick'
 el(mode,'option','전체 20문단 · 최대 12회').value='full'
 mode.value='quick'
 const price=detail(form,'단가와 환율 입력 · 선택')
 el(price,'small','단가는 백만 토큰당 달러로 입력하세요. 미입력 시 호스트가 보내는 사용량과 확인 가능한 청구액만 표시해요.')
 const input=number(price,'입력 단가'),output=number(price,'출력 단가'),fx=number(price,'1달러당 원화')
 let profiles=[],pending='',timer,disposed=false,seq=0,stop=false,running=false
 const prefix=Date.now()+'-'+Math.random()
 const picked=()=>profiles.find(x=>x.id===conn.value)
 const info=el(root,'div','생성 연결을 먼저 조회하세요.')
 info.setAttribute('role','status')
 const area=el(root,'div')
 function reset(){if(!pending){area.replaceChildren();info.textContent='설정을 확인하고 미리보기를 눌러 주세요.'}}
 form.oninput=reset
 conn.onchange=()=>{reset();route.parentElement.hidden=picked()?.provider!=='openrouter';route.value=input.value=output.value=''}
 button(form,'② 전송 미리보기 · 무료',()=>{
  const p=picked()
  if(!p){info.textContent='사용할 연결을 조회하고 선택하세요.';return}
  send('preview',{mode:mode.value,role:{id:p.id,delegated:!!p.delegated,route:route.value,input:rate(input),output:rate(output)},fx:rate(fx)})
 })
 const saved=detail(form,'저장된 시험 결과 · 무료')
 const runs=field(saved,'select','연결 조회 시 목록 갱신')
 button(saved,'결과 열기',()=>send('report',{id:runs.value}))
 const halt=el(root,'button','현재 요청 후 멈추기')
 halt.style.cssText='padding:10px;min-height:42px'
 halt.hidden=true;halt.onclick=()=>{stop=true;halt.disabled=true;info.textContent='이번 응답을 저장하고 멈춰요.'}
 function lock(v){for(const x of controls){if(x.isConnected===false)controls.delete(x);else x.disabled=v}halt.hidden=!running}
 function fail(s){
  clearTimeout(timer);pending='';running=false;lock(false);area.replaceChildren();info.textContent=s
 }
 function send(action,extra={}){
  if(pending||disposed)return
  const request=pending=prefix+'-'+(++seq)
  running=['run','next'].includes(action)
  if(action!=='next'){area.replaceChildren();stop=false;halt.disabled=false;info.textContent=running?'첫 번째 요청 중…':'확인 중…'}
  lock(true)
  const failed=()=>{if(!disposed&&pending===request)fail('호스트 응답 미확인 · 자동 재시도 없음. 잠시 후 저장된 결과를 조회하세요.')}
  timer=setTimeout(failed,running?175000:30000)
  try{ctx.sendToBackend({action,request,...extra})?.catch?.(failed)}catch{failed()}
 }
 function preview(m){
  info.textContent=m.model+' · 재사용 '+m.reused+'회 · 남은 요청 최대 '+m.todo.length+'회'
  el(area,'p',m.provider+' · '+m.url+(m.route?' · '+m.route:''))
  el(area,'p','요청당 출력 한도 '+m.parameters.max_tokens+'토큰 · 출력 한도 전량 사용 시 '+amt(m.outputUSD,m.fx==null?null:m.outputUSD*m.fx)+' · 입력 비용 별도')
  el(area,'small','승인 유효 시간 5분 · 자동 재시도 없음. 중간에 멈추면 완료분은 보관해요.')
  text(detail(area,'요청 설정'),m.parameters)
  for(const c of m.todo){
   const d=detail(area,c.key+' · '+labels[c.key[0]]+' · '+c.ids.length+'문단')
   for(const x of c.messages){el(d,'small',x.role);text(d,x.content)}
  }
  const ack=m.unknown?check(area,'결과·과금 미확인 '+m.unknown+'건의 재전송으로 중복 비용이 생길 수 있음을 확인했어요.'):null
  const dest=m.delegated?check(area,'주소가 공개되지 않은 Custom 연결입니다. 루미버스의 저장 주소를 확인했어요.'):null
  button(area,'③ 최대 '+m.todo.length+'회 유료 전송 · 이번만 승인',()=>{
   if(ack&&!ack.checked||dest&&!dest.checked){info.textContent='확인 항목을 체크하세요.';return}
   send('run',{token:m.token,confirm:true,ack:!!ack?.checked,destination:!!dest?.checked})
  })
 }
 function show(r,stopped){
  info.textContent=(stopped?'응답 형식 또는 길이 확인 필요 · 중단':'저장 결과')+' · '+r.run.model+' · 응답 '+r.rows.filter(x=>x.received).length+'/12'
  el(area,'small','시도 전체 합계 · 단가 추정에는 캐시 할인 등이 반영되지 않아요. 형식 경고는 의미 채점과 별개예요.')
  for(const [a,v] of Object.entries(r.stats)){
   el(area,'p',a+' '+labels[a]+' · '+v.responses+'/3묶음 · 시도 '+v.attempts+'회 · 경고 '+v.warnings+'건')
   el(area,'div','입력 '+(v.input??'?')+' / 출력 '+(v.output??'?')+' · '+(v.ms==null?'시간 미확인':(v.ms/1000).toFixed(1)+'초'))
   el(area,'small','호스트 비용 '+amt(v.usd,v.krw)+' · 단가 추정 '+(v.estimatedKRW==null?'미확인':v.estimatedKRW.toFixed(3)+'원'))
  }
  el(area,'p','아래 칸을 눌러 전체 선택 후 복사하세요. 누락·지어냄·분류·연결은 원문과 대조해 검토해요.')
  text(area,{version:r.version,model:r.run.model,stats:r.stats})
  const compact=row=>({key:row.key,ids:row.ids,raw:row.raw,issues:row.check?.issues,finish:row.finish,attempts:row.attempts.map(({connection,...x})=>x)})
  text(detail(area,'전체 응답과 영수증'),r.rows.map(compact))
  for(const row of r.rows){
   const d=detail(area,row.key+' · 문단 '+row.ids.join(', '))
   if(row.check?.issues.length)el(d,'p',row.check.issues.join(' / '))
   text(d,compact(row))
   const review=detail(d,'영문 정본과 검토 기준 · 수작업 예시')
   if(row.review.data.open?.length)text(review,row.review.data.open)
   for(const [i,e] of row.review.data.evidence.entries()){
    el(review,'p','#'+row.ids[i]+' · R'+e.ref+'　'+e.en)
    text(review,row.review.reference[i])
   }
   for(const u of row.check?.kept??[]){el(d,'p','#'+u.id+'　'+u.ko);if(u.changes.length)text(d,u.changes)}
  }
 }
 const off=ctx.onBackendMessage(m=>{
  if(disposed||!pending||!m?.labD||m.request!==pending)return
  clearTimeout(timer);pending=''
  if(m.kind==='progress'&&!stop){
   info.textContent=m.key+' 저장 완료 · '+m.count+'/'+m.total+'회 · 다음 요청 중…'
   send('next',{token:m.token});return
  }
  running=false;lock(false);area.replaceChildren()
  if(m.kind==='progress'){info.textContent='중단 완료. 미리보기에서 남은 요청을 확인하세요.';return}
  if(m.kind==='preview')return preview(m)
  if(m.kind==='done')return show(m.report,m.stopped)
  if(m.kind==='list'){
   profiles=[...m.profiles,...m.delegated]
   const old=conn.value;conn.replaceChildren();runs.replaceChildren()
   for(const p of profiles)el(conn,'option',(p.delegated?'주소 미확인 · ':'')+p.name+' / '+p.model).value=p.id
   if(profiles.some(p=>p.id===old))conn.value=old
   conn.onchange()
   for(const r of m.runs.slice().reverse())el(runs,'option',r.name+' · '+r.model+' · '+new Date(r.created).toLocaleString()).value=r.id
   info.textContent='연결 '+profiles.length+'개 · 저장 시험 '+m.runs.length+'개'
   for(const x of m.excluded)el(area,'p',x.name+' · '+x.reason)
   return
  }
  const msg={BUSY:'이전 요청이 처리 중이에요.',UNKNOWN:'과금 미확인 항목을 확인하세요.',CONNECTION:'연결을 다시 조회하세요.',RATE:'단가와 환율을 확인하세요.',ROUTE:'OpenRouter 공급자 ID가 필요해요.',ROUTING_CONFLICT:'저장된 라우팅 설정과 충돌해요.',APPROVAL:'승인이 만료됐어요. 다시 미리보기하세요.',CHANGED:'연결이 변경됐어요. 다시 조회하세요.',RUN:'저장된 시험이 없어요.',STORAGE:'저장 공간 또는 호스트 연결을 확인하세요.',TIMEOUT:'시간 초과 · 과금 미확인',HOST:'생성 실패 · 과금 미확인'}
  fail((msg[m.code]||'시험 중단')+' · 자동 재시도 없음')
 })
 return ()=>{disposed=true;clearTimeout(timer);off();tab.destroy()}
}
