export function setup(ctx){
 const tab=ctx.ui.registerDrawerTab({id:'lm27lab08',title:'루미모리 08-B',shortName:'08-B',keywords:['루미모리','임베딩']})
 const root=document.createElement('div')
 root.style.cssText='display:grid;gap:14px;padding:16px;line-height:1.6;overflow-wrap:anywhere;grid-template-columns:minmax(0,1fr)'
 tab.root.append(root)
 function add(tag,text=''){
  const n=document.createElement(tag)
  n.textContent=text
  if(['button','select'].includes(tag))n.style.cssText='font:inherit;color:inherit;background:transparent;border:1px solid currentColor;padding:10px;border-radius:12px;min-height:48px;width:100%'
  root.append(n)
  return n
 }
 add('strong','08-B · 한국어 의미 검색 · 0.8.2 · 단건')
 add('div','07 기억은 읽지 않아요. 연결 조회는 모델을 호출하지 않아요.')
 const list=add('button','1. 연결 조회'),pick=add('select')
 pick.setAttribute('aria-label','임베딩 연결')
 const preview=add('div'),label=add('label'),check=document.createElement('input')
 check.type='checkbox'
 label.append(check,document.createTextNode(' 위 예문과 질문 6개를 선택한 연결로 전송할게요. 한 번에 한 문장씩 최대 6회 요청하며 비용이 발생할 수 있어요. 실패하면 즉시 멈춰요.'))
 const run=add('button','2. 의미 검색 시험'),status=add('div')
 status.setAttribute('role','status')
 preview.style.whiteSpace=status.style.whiteSpace='pre-wrap'
 let token,timer
 function reset(){
  token=null
  check.checked=false
  run.disabled=pick.hidden=label.hidden=run.hidden=true
  preview.textContent=''
 }
 reset()
 check.onchange=()=>{run.disabled=!check.checked}
 pick.onchange=()=>{check.checked=false;run.disabled=true}
 function submit(data){
  reset()
  list.disabled=true
  status.textContent=data.action==='list'?'연결 조회 중…':'문서와 질문을 비교하고 있어요…'
  timer=setTimeout(()=>{status.textContent='응답이 지연돼요. 실행을 요청했다면 과금 여부를 먼저 확인하세요.';list.disabled=false},210000)
  ctx.sendToBackend(data)
 }
 list.onclick=()=>submit({action:'list'})
 run.onclick=()=>{if(token&&check.checked)submit({action:'run',token,index:pick.selectedIndex,confirm:true,mode:'single6'})}
 const off=ctx.onBackendMessage(m=>{
  if(!m?.lm08)return
  clearTimeout(timer)
  list.disabled=false
  reset()
  if(!m.token){status.textContent=m.text;return}
  token=m.token
  pick.replaceChildren()
  for(const name of m.labels){
   const opt=document.createElement('option')
   opt.textContent=name
   pick.append(opt)
  }
  pick.hidden=label.hidden=run.hidden=false
  preview.textContent=m.text
  status.textContent='선택한 모델을 확인하세요. 승인은 5분간 한 번만 유효해요.'
 })
 return ()=>{clearTimeout(timer);off();tab.destroy()}
}
