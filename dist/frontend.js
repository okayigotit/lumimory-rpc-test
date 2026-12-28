export function setup(ctx) {
 const tab=ctx.ui.registerDrawerTab({id:'lmprobe',title:'루미모리 RPC 시험',shortName:'RPC 시험',keywords:['루미모리','RPC']})
 const root=document.createElement('div')
 root.style.cssText='display:grid;gap:12px;padding:16px;color:inherit;font:inherit;line-height:1.6'
 tab.root.append(root)
 function el(tag,text){
   const x=document.createElement(tag);x.textContent=text;root.append(x);return x
 }
 el('strong','루미모리 연결 시험 0.2.0')
 el('div','단일 계정 시험 환경 전용 · 모델 호출 없음 · 실제 채팅을 읽지 않아요.')
 const buttons=[]
 let timer
 const lock=value=>buttons.forEach(b=>b.disabled=value)
 el('strong','02 · 저장과 복구')
 el('small','5번 → 서버 재시작 → 6번 순서로 진행하세요. 5번을 다시 누르면 새 시험으로 바뀝니다.')
 const commands=[['prepare2','5. 두 공간 저장 시험'],['inspect2','6. 재시작 후 저장 확인'],['clean2','02 시험 파일만 정리'],['run','1. 두 공간과 100건 왕복 확인'],['slow','2. 시간 초과 뒤 재연결 확인'],['submit','3. 복구용 시험 작업 접수'],['resume','4. 재시작 후 복구 조회'],['clear','01 시험 자료만 정리']]
 for(const [action,label] of commands){
   if(action==='run')el('strong','01 · 기존 통신 시험')
   if(action==='resume')el('small','접수 완료 후 서버를 재시작하세요. 두 확장이 켜진 뒤 복구를 조회하세요. 재시작 없이 누르면 단순 조회만 확인됩니다.')
   const b=el('button',label);buttons.push(b);b.type='button'
   b.style.cssText='font:inherit;color:inherit;border:1px solid currentColor;border-radius:10px;padding:10px;background:transparent;cursor:pointer;min-height:44px'
   b.onclick=()=>{
     if((action==='clear'||action==='clean2')&&!confirm((action==='clear'?'01':'02')+' 시험 파일만 지울까요?'))return
     lock(true);status.textContent='실행 중…';log.textContent+='\n'+label+'\n'
     timer=setTimeout(()=>{status.textContent='응답 미확인 · 두 확장 상태와 계정을 확인하세요.';lock(false)},45000)
     ctx.sendToBackend({action})
   }
 }
 const status=el('strong','시험 대기'),log=el('pre','')
 status.setAttribute('role','status')
 log.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:0'
 const off=ctx.onBackendMessage(m=>{
   if(m?.probe!==1)return
   log.textContent+=String(m.line)+'\n'
   if(m.end){clearTimeout(timer);lock(false);status.textContent=m.ok?'시험 응답 완료':'확인 필요'}
 })
 return ()=>{clearTimeout(timer);off();tab.destroy()}
}
