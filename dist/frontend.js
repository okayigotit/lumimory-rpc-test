export function setup(ctx){
 const tab=ctx.ui.registerDrawerTab({id:'lm27lab05',title:'루미모리 05',shortName:'05 시험',keywords:['루미모리','기억']})
 const root=document.createElement('div')
 root.style.cssText='display:grid;gap:14px;padding:16px;color:inherit;font:inherit;line-height:1.6'
 tab.root.append(root)
 function add(tag,text){
  const node=document.createElement(tag)
  node.textContent=text
  root.append(node)
  return node
 }
 add('strong','05 · 기억 생성과 복구')
 add('div','모의 자료만 사용해요. 실제 채팅을 읽거나 외부 모델을 호출하지 않아요.')
 const state=add('div','1번을 누르고 저장이 끝나면 서버를 재시작하세요.')
 state.style.whiteSpace='pre-wrap'
 state.setAttribute('role','status')
 const buttons=[]
 let timer
 function done(text){
  clearTimeout(timer)
  state.textContent=text
  for(const btn of buttons)btn.disabled=false
 }
 for(const [action,title] of [['seed','1. 생성 및 실패 복구 준비'],['verify','2. 재시작 후 검증']]){
  const btn=add('button',title)
  btn.style.cssText='font:inherit;color:inherit;background:transparent;border:1px solid currentColor;padding:12px;border-radius:12px;min-height:48px'
  buttons.push(btn)
  btn.onclick=()=>{
   for(const b of buttons)b.disabled=true
   state.textContent='검사 중…'
   timer=setTimeout(()=>done('응답 대기 시간이 지났어요. 같은 번호를 다시 눌러 확인하세요.'),30000)
   ctx.sendToBackend({action})
  }
 }
 const off=ctx.onBackendMessage(m=>{if(m?.lm05)done(m.text)})
 return ()=>{clearTimeout(timer);off();tab.destroy()}
}
