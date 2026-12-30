export function setup(ctx){
 const tab=ctx.ui.registerDrawerTab({id:'lm27lab08c',title:'루미모리 08-C',shortName:'08-C 시험',keywords:['검색','임베딩','시험']})
 function el(p,t,s=''){const x=document.createElement(t);x.textContent=s;p.append(x);return x}
 function control(p,t,s=''){
  const x=el(p,t,s)
  x.style.cssText='font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:10px;padding:10px;width:100%;min-width:0;box-sizing:border-box;white-space:normal'
  return x
 }
 function btn(p,s,f){const x=control(p,'button',s);x.onclick=f;return x}
 const root=el(tab.root,'div')
 root.style.cssText='display:grid;gap:12px;padding:16px;line-height:1.55;overflow-wrap:anywhere;color:inherit'
 el(root,'strong','08-C 0.8.11 · 극장일지 검색 시험')
 el(root,'small','영어 정본 + 한국어 요약 30개 · 회상 단서 제외. 실제 대화와 08-B 기억은 읽지 않아요.')
 const mode=control(el(root,'label','시험 범위'),'select')
 el(mode,'option','빠른 시험 · 간접 12 + 무관 4').value='quick'
 el(mode,'option','전체 시험 · 136문항').value='full'
 mode.value='quick'
 let pending=null,timer,seq=0
 const prefix=Date.now()+'-'+Math.random()+'-'
 function send(action,data={}){
  const request=prefix+(++seq)
  pending=request
  const failed=why=>{
   if(disposed||pending!==request)return
   pending=null;clearTimeout(timer);running=false;area.replaceChildren();lock(false)
   info.textContent=why+(['run','next'].includes(action)?' · 전송 결과 미확인. 다시 승인하기 전에 미리보기를 확인하세요.':' · 08-C 탭을 다시 열고 무료 조회를 시도하세요.')
  }
  clearTimeout(timer)
  timer=setTimeout(()=>failed('호스트 응답 시간 초과 · '+action),action==='list'?15000:60000)
  try{
   const result=ctx.sendToBackend({action,request,...data})
   if(result?.catch)result.catch(()=>failed('호스트 전달 실패'))
  }catch{failed('호스트 전달 실패')}
 }
 const local=btn(root,'키워드만 채점 · 무료',()=>start('local'))
 const list=btn(root,'임베딩 연결 조회 · 무료',()=>start('list'))
 const conn=control(el(root,'label','임베딩 연결'),'select')
 const preview=btn(root,'전송 미리보기 · 무료',()=>start('preview'))
 const info=el(root,'div','무료 채점 또는 연결 조회부터 시작하세요.')
 info.setAttribute('role','status')
 const area=el(root,'div')
 area.style.cssText='display:grid;gap:10px;min-width:0'
 let running=false,stopping=false,disposed=false
 function lock(on){for(const x of [mode,conn,list,local])x.disabled=on;preview.disabled=on||!conn.value}
 function reset(){area.replaceChildren();lock(false);info.textContent='범위를 확인하고 다시 선택하세요.'}
 mode.onchange=conn.onchange=reset
 function start(action){
  if(action==='list'){conn.replaceChildren();conn.value=''}
  area.replaceChildren();lock(true);info.textContent=action==='list'?'임베딩 연결 조회 중…':'확인 중…'
  send(action,action==='list'?{}:{mode:mode.value,connection:conn.value})
 }
 function details(title){const d=el(area,'details');el(d,'summary',title);return d}
 function render(r){
  info.textContent=r.model+' · '+r.rows.length+'문항 · 새 호스트 요청 '+r.calls+'회 · '+r.billing
  if(r.dimension)el(area,'small',r.format+' · '+r.dimension+'차원 · 캐시 '+r.reused+'건 · 이번 실행 '+(r.ms/1000).toFixed(1)+'초')
  el(area,'small','필수 근거를 모두 찾은 문항 수예요. 무관은 결과가 없을수록 좋아요. 정보가 빠진 근접 질문은 별도로 표시해요.')
  const ratio=(a,i)=>a[0]?a[i]+'/'+a[0]:'–'
  r.stats.forEach((s,i)=>{
   el(area,'strong',s.method+' · 상위 5개 '+ratio(s.positive,3))
   el(area,'div','상위 3 / 4 / 5 / 8 / 12개에서 적중 '+s.positive.slice(1).join(' / ')+' · 총 '+s.positive[0]+'문항')
   el(area,'div','간접 상위 5개 '+ratio(s.indirect,3)+' · 무관 빈 결과 '+ratio(s.empty,1))
   const d=details('놓친 문항 '+s.misses.length+'건 · 상위 5개')
   for(const x of r.rows.filter(x=>s.misses.includes(x.id)))el(d,'p','#'+x.id+' '+x.q+' · 필수 '+x.gold.join(', ')+' · 검색 '+(x.ranks[i].slice(0,5).join(', ')||'없음'))
  })
  const no=details('무관·근접 질문의 반환 결과')
  for(const x of r.rows.filter(x=>!x.gold.length))el(no,'p','#'+x.id+' '+x.group+' · '+x.q+' · '+r.methods.map((m,i)=>m+' '+x.ranks[i].slice(0,5).length+'건').join(' / '))
  const summary=['08-C · '+r.model+' · '+r.rows.length+'문항 · '+r.calls+'회 요청 · '+r.billing,
   ...r.stats.map(s=>s.method+' · 상위5 '+ratio(s.positive,3)+' · 간접 '+ratio(s.indirect,3)+' · 무관 빈 결과 '+ratio(s.empty,1)+' · 놓침 '+(s.misses.join(', ')||'없음'))].join('\n')
  btn(area,'채점 요약 복사',async()=>{
   try{await navigator.clipboard.writeText(summary);info.textContent='요약을 복사했어요.'}
   catch{const t=control(area,'textarea');t.readOnly=true;t.value=summary;t.rows=7;t.select();info.textContent='선택된 요약을 길게 눌러 복사하세요.'}
  })
  const data=JSON.stringify(r)
  const box=control(details('결과 JSON · 직접 복사 가능'),'textarea')
  box.readOnly=true;box.value=data;box.rows=6
  btn(area,'결과 전체 복사',async()=>{
   try{await navigator.clipboard.writeText(data);info.textContent='결과를 복사했어요.'}
   catch{box.parentElement.open=true;box.select();info.textContent='선택된 내용을 길게 눌러 복사하세요.'}
  })
  btn(area,'JSON 파일 저장',()=>{
   try{
    const url=URL.createObjectURL(new Blob([data],{type:'application/json'}))
    const a=el(area,'a');a.href=url;a.download='Lumimory_08C_'+r.mode+'.json';a.click();a.remove()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
   }catch{box.parentElement.open=true;info.textContent='파일 저장이 제한되면 결과를 복사하세요.'}
  })
 }
 const off=ctx.onBackendMessage(m=>{
  if(!m?.exam||disposed||!pending||m.request!==pending)return
  clearTimeout(timer);pending=null
  if(m.kind==='progress'){
   if(!running)return
   info.textContent=m.count+' / '+m.total+'건 저장 완료'
   if(stopping){running=false;send('stop');return}
   setTimeout(()=>{if(!disposed&&running){if(stopping){running=false;send('stop')}else send('next',{token:m.token})}},100)
   return
  }
  running=false;area.replaceChildren()
  if(m.kind==='list'){
   conn.replaceChildren()
   for(const c of m.items)el(conn,'option',c.label).value=c.id
   conn.value=m.items[0]?.id??''
   info.textContent=m.note+(m.items.length?' · 연결을 선택하고 미리보기를 눌러 주세요.':' · 루미버스 임베딩 설정을 확인하세요.')
  }
  lock(false)
  if(m.kind==='preview'){
   const docs=m.inputs.filter(x=>x.type==='passage').length
   info.textContent=m.model+' · '+m.label
   el(area,'strong','단건 전송 · 최대 '+m.inputs.length+'회 호스트 요청 · 과금 가능')
   el(area,'div','문서 '+m.docs+'개 · 질문 '+m.questions+'개 중 고유 '+m.unique+'개 · 재사용 '+m.reused+'건')
   el(area,'div','새 문서 '+docs+'건 + 새 질문 '+(m.inputs.length-docs)+'건 · 실제 청구액은 확인할 수 없어요.')
   el(area,'small','매번 성공 직후 저장해요. 시험 중에는 탭을 열어 두세요. 승인 유효시간 5분.')
   if(m.uncertain)el(area,'strong','이전 결과 미확인 '+m.uncertain+'건 포함 · 다시 보내면 중복 과금될 수 있어요.')
   const d=details('실제 전송 내용 '+m.inputs.length+'건')
   for(const row of m.inputs)el(d,'p',(row.type==='query'?'질문':'문서')+'\n'+row.input).style.whiteSpace='pre-wrap'
   const approve=btn(area,m.uncertain?'중복 과금 가능성 확인 · 이번 전송 승인':'이번 시험 전송 승인',()=>{
    if(running)return
    running=true;stopping=false;lock(true);approve.disabled=true;area.replaceChildren()
    info.textContent='첫 요청 중…'
    const stop=btn(area,'현재 요청 뒤 중단',()=>{stopping=true;stop.disabled=true;info.textContent='현재 요청이 끝나면 중단해요.'})
    send('run',{token:m.token,confirm:true})
   })
  }
  if(m.kind==='done')render(m.report)
  if(m.kind==='error')info.textContent=m.message+' · 이번 요청 '+m.calls+'회 · 자동 재시도 없음. 미리보기로 다시 확인하세요.'
  if(m.kind==='busy')info.textContent='다른 요청을 처리 중이에요. 잠시 후 다시 확인하세요.'
  if(m.kind==='stopped')info.textContent='중단했어요. 미리보기에서 남은 건수를 확인하세요.'
 })
 lock(false)
 return ()=>{disposed=true;clearTimeout(timer);off();tab.destroy()}
}
