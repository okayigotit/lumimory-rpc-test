export function setup(ctx){
 const tab=ctx.ui.registerDrawerTab({id:'lm27lab04',title:'루미모리 04',shortName:'04 시험'})
 const line=document.createElement('p')
 line.textContent='단일 계정 합성 자료 전용 · 저장 후 서버를 재시작하고 조회하세요.'
 tab.root.append(line)
 for(const [action,title] of [['seed','1. 시험 저장'],['verify','2. 저장 결과 조회']]){
  const button=document.createElement('button')
  button.textContent=title
  button.onclick=()=>{line.textContent='진행 중';ctx.sendToBackend({action})}
  tab.root.append(button)
 }
 const off=ctx.onBackendMessage(m=>{if(m?.lm27)line.textContent=m.line})
 return ()=>{off();tab.destroy()}
}
