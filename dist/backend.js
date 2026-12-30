"use strict";
// 0.4.4 provider allow-list and explicit OpenRouter pin, adapted to separate roles.
const official=new Map([['openai','https://api.openai.com/v1'],['google','https://generativelanguage.googleapis.com'],['openrouter','https://openrouter.ai/api/v1']])
const require06=(v,code)=>{if(!v)throw Error(code)}
// Use only an existing Lumiverse profile. The host owns credentials and dispatch.
function modelIssue06(p){
 const model=p.model
 if(typeof model!=='string'||!model.trim())return {reason:'C12 · 저장된 모델 ID 없음'}
 if(model.trim()!==model)return {reason:'C13 · 모델 ID 앞뒤 공백 확인 필요'}
 if(model.length>256||/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(model))return {reason:'C14 · 모델 ID 길이 또는 숨은 문자 확인 필요'}
}
function delegated06(p){
 if(!p||p.provider!=='custom'||!custom06(p).reason?.startsWith('C02')||modelIssue06(p))return
 if(p.api_url!=null&&typeof p.api_url!=='string')return
 return {id:p.id,provider:'custom',model:p.model,name:String(p.name||'custom').slice(0,90),
  delegated:true,url:'주소 확인 불가 · 루미버스 저장 연결 사용'}
}
function custom06(p){
 if(typeof p.id!=='string'||!p.id)return {reason:'C01 · 저장된 연결 ID 없음'}
 const raw=typeof p.api_url==='string'?p.api_url.trim():''
 if(!raw)return {reason:typeof p.api_url==='string'?'C02 · 저장된 Custom 주소가 비어 있어요':'C02B · 주소 필드를 확인할 수 없어요'}
 if(raw.length>2048)return {reason:'C03 · 주소 길이 초과'}
 if(/[?#]/.test(raw))return {reason:'C04 · 주소에 쿼리 또는 # 포함 · 주소에 키를 넣지 마세요'}
 if(/^[a-z]+:\/\/[^/]*@/i.test(raw))return {reason:'C05 · 주소에 사용자 인증 정보 포함'}
 if(!/^https?:\/\//i.test(raw))return {reason:'C06 · 주소 시작 형식 확인 필요'}
 const m=/^(https?):\/\/([a-z0-9.-]+|\[::1\])(?::([0-9]{1,5}))?(\/.*)?$/i.exec(raw)
 if(!m)return {reason:'C07 · 호스트 또는 포트 형식 확인 필요'}
 const [,scheme,host,port,tail='']=m
 const hostname=host.toLowerCase()
 const local=['localhost','127.0.0.1','[::1]'].includes(hostname)
 if(scheme.toLowerCase()==='http')return {reason:'C08 · HTTP 주소 · HTTPS만 지원'}
 if(port&&(+port===0||+port>65535))return {reason:'C09 · 포트 범위 확인 필요'}
 if(!local){
  const parts=hostname.split('.')
  const ip=parts.length===4&&parts.every(x=>/^(0|[1-9]\d{0,2})$/.test(x)&&+x<256)
  if(!ip&&(hostname.length>253||/^(?:\d+|0x[0-9a-f]+)$/.test(parts.at(-1))||
    parts.some(x=>!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x))))return {reason:'C10 · 호스트 이름 형식 확인 필요'}
 }
 if(/[\s\\\u0000-\u001f\u007f]/u.test(tail)||/%(?![0-9a-f]{2})/i.test(tail)||
   tail.split('/').some(x=>/^(?:\.|%2e){1,2}$/i.test(x)))return {reason:'C11 · 경로 공백 또는 인코딩 확인 필요'}
 const model=p.model
 const invalid=modelIssue06(p)
 if(invalid)return invalid
 if(hostname==='api.openai.com'&&/gemini/i.test(model))return {reason:'C15 · Gemini 모델에 OpenAI 공식 주소가 지정됐어요'}
 const path=tail.replace(/\/+$/,'').replace(/\/chat\/completions$/,'').replace(/\/models$/,'')
 const origin=scheme.toLowerCase()+'://'+hostname+(port?':'+port:'')
 const url=origin+(/^\/(?:api\/)?v[0-9]+$/.test(path)||!path?path:'/…')+'/chat/completions'
 return {profile:{id:p.id,provider:'custom',model,url,name:String(p.name||'custom').slice(0,90)}}
}
async function profileList06(rows,host,user){
 const profiles=[],excluded=[],delegated=[]
 for(const p of rows){
  let custom=p.provider==='custom'?custom06(p):null
  if(custom?.reason?.startsWith('C02')){
   try{
    const detail=await host.connections.get(p.id,user)
    if(!detail||detail.id!==p.id||detail.provider!=='custom'||detail.model!==p.model)
     custom={reason:'C16 · 목록과 개별 연결이 달라요. 연결을 다시 읽어 주세요.'}
    else{
     custom=custom06(detail)
     if(custom.reason?.startsWith('C02')){
      const candidate=delegated06(detail)
      if(candidate)delegated.push(candidate)
      const describe=x=>typeof x.api_url==='string'?'빈 값':x.api_url===undefined?'필드 없음':x.api_url===null?'null':'형식 다름'
      custom.reason+=' · 목록 '+describe(p)+' / 상세 '+describe(detail)
     }
    }
   }catch{custom={reason:'C17 · 개별 연결을 조회할 수 없어요'}}
  }
  const profile=custom?custom.profile:publicProfile(p)
  if(profile){profiles.push(profile);continue}
  const reason=custom?.reason??(!p.has_api_key?'인증 정보 없음':
   p.provider==='openai'&&/(^|[/:])gemini[-.]/i.test(p.model)?'Gemini 모델과 OpenAI 공급자가 일치하지 않아요':
   !official.has(p.provider)&&p.provider!=='google_vertex'?'지원하지 않는 공급자':'모델 ID·기본 주소·리전 확인 필요')
  excluded.push({name:String(p.name||p.provider).slice(0,90),reason})
 }
 return {profiles,excluded,delegated}
}
function publicProfile(p){
 if(p?.provider==='custom')return custom06(p).profile
 let url=official.get(p?.provider)
 if(p?.provider==='google_vertex'){
  const region=p.metadata?.vertex_region??'global'
  if(typeof region!=='string'||(region&&region!=='global'&&!/^[a-z]+(?:-[a-z]+)+[0-9]+$/.test(region)))return
  url=!region||region==='global'?'https://aiplatform.googleapis.com':'https://'+region+'-aiplatform.googleapis.com'
 }
 if(!url||!p.has_api_key||typeof p.id!=='string'||!p.id||typeof p.model!=='string'||
   !/^[a-zA-Z0-9._:/-]{1,160}$/.test(p.model)||typeof (p.api_url??'')!=='string')return
 const addr=(p.api_url??'').trim().replace(/\/$/,'')
 if(addr&&addr!==url&&!(p.provider==='google_vertex'&&addr==='https://aiplatform.googleapis.com'))return
 if(p.provider==='openai'&&/(^|[/:])gemini[-.]/i.test(p.model))return
 if(p.provider==='google_vertex'&&!/^gemini-[a-z0-9._-]+$/i.test(p.model))return
 if(p.provider==='openrouter'&&!/^(?!openrouter\/)[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?::free)?$/.test(p.model))return
 return {id:p.id,provider:p.provider,model:p.model,url,name:String(p.name||p.provider).slice(0,90)}
}
function tariff(n){
 if(n===''||n==null)return null
 require06(typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1e9,'RATE')
 return n
}
function options06(input){
 const roles=input.roles.map(r=>{
  require06(typeof r.id==='string'&&r.id.length>0&&r.id.length<=256,'CONNECTION')
  const route=String(r.route??'').trim()
  require06(!route||/^[A-Za-z0-9_./-]{1,80}$/.test(route),'ROUTE')
  return {id:r.id,...(r.delegated===true?{delegated:true}:{}),route,input:tariff(r.input),output:tariff(r.output)}
 })
 require06(roles.length===2,'CONNECTION')
 const fx=tariff(input.fx)
 require06(fx===null||fx>0,'RATE')
 return {roles,fx}
}
function params06(profile,route){
 const parameters={max_tokens:768}
 if(profile.provider!=='openrouter'){
  require06(!route,'ROUTE')
  return parameters
 }
 require06(route,'ROUTE')
 const config=profile.metadata?.openrouter??{}
 const declared=config.provider_routing??{}
 const pin={only:[route],order:[route],allow_fallbacks:false,require_parameters:true}
 require06(typeof config==='object'&&!Array.isArray(config)&&Object.keys(config).every(k=>['provider_routing','plugins','middle_out_compression'].includes(k))
  &&(config.plugins===undefined||(Array.isArray(config.plugins)&&!config.plugins.length))
  &&(config.middle_out_compression===undefined||config.middle_out_compression===false)
  &&typeof declared==='object'&&!Array.isArray(declared)
  &&(!Object.keys(declared).length||(Object.keys(declared).length===4&&Object.keys(pin).every(k=>JSON.stringify(pin[k])===JSON.stringify(declared[k])))),'ROUTING_CONFLICT')
 return {...parameters,provider:pin,plugins:[],usage:{include:true}}
}
async function digest06(data){
 const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(data)))
 return Array.from(new Uint8Array(raw),n=>n.toString(16).padStart(2,'0')).join('')
}
async function resolve06(host,user,config){
 const picked=[]
 for(const r of config.roles){
  const p=await host.connections.get(r.id,user)
  const view=r.delegated?delegated06(p):publicProfile(p)
  require06(view&&view.id===r.id,'CONNECTION')
  const parameters=params06(p,r.route)
  const version=await digest06(p.provider==="custom"?[view,p.api_url,p.updated_at,p.metadata,parameters]:[view,p.updated_at,p.metadata,parameters])
  picked.push({...view,version,parameters})
 }
 return picked
}
function amount06(r,input,output){
 if([r.input,r.output,input,output].some(x=>x==null))return null
 return (r.input*input+r.output*output)/1e6
}
function bill06(p,usage,r,fx){
 const raw=usage?.provider_raw
 const token=(...ns)=>ns.find(n=>Number.isSafeInteger(n)&&n>=0)??null
 const input=token(usage?.prompt_tokens,raw?.prompt_tokens,raw?.input_tokens,raw?.promptTokenCount)
 const output=token(usage?.completion_tokens,raw?.completion_tokens,raw?.output_tokens,raw?.candidatesTokenCount)
 const total=token(usage?.total_tokens,raw?.total_tokens,raw?.totalTokenCount,input===null||output===null?null:input+output)
 const reasoning=token(raw?.completion_tokens_details?.reasoning_tokens,raw?.output_tokens_details?.reasoning_tokens,raw?.thoughtsTokenCount,usage?.reasoning_tokens)
 const cached=token(raw?.prompt_tokens_details?.cached_tokens,raw?.input_tokens_details?.cached_tokens,raw?.cachedContentTokenCount,usage?.cached_tokens)
 const gap=input===null||output===null||total===null?null:total-input-output
 const cost=raw?.cost??usage?.cost
 const usd=p.provider==='openrouter'&&Number.isFinite(cost)&&cost>=0?cost:null
 return {total,input,output,reasoning,cached,gap,usd,krw:usd!==null&&fx!==null?usd*fx:null,calculated:gap===0?amount06(r,input,output):null}
}

function storage06(user){
 const db=host.userStorage
 const store={read:p=>db.read(p,user),exists:p=>db.exists(p,user),write:(p,v)=>db.write(p,v,user),
  move:(p,q)=>db.move(p,q,user),delete:p=>db.delete(p,user)}
 async function load(path){
  const old=await store.exists(path)?JSON.parse(await store.read(path)):null
  if(!old?.received&&old?.attempts?.at(-1)?.status==='pending'&&await store.exists(path+'.tmp')){
   let tmp
   try{tmp=JSON.parse(await store.read(path+'.tmp'))}catch{return old}
   if(tmp?.received===true&&tmp.key===old.key&&tmp.attempts?.length===old.attempts.length&&
      tmp.attempts.at(-1).at===old.attempts.at(-1).at&&tmp.attempts.at(-1).status==='received'){
    await store.move(path+'.tmp',path)
    return tmp
   }
  }
  return old
 }
 async function save(path,obj){
  const data=JSON.stringify(obj)
  await store.write(path+'.tmp',data)
  require06(await store.read(path+'.tmp')===data,'STORAGE')
  await store.move(path+'.tmp',path)
 }
 return {store,load,save}
}

const cases=[{"key":"A1","arm":"A","b":1,"ids":[31,32,33,37,38,39],"gold":[{"ref":1,"ko":"항구 기록관에서 유나는 황동 보관함 열쇠를, 민재는 은색 대문 열쇠를 맡았다."},{"ref":2,"ko":"이모가 퇴직 전 마지막 여객선 뱃고동을 녹음한 사실은 소리만 안다."},{"ref":3,"ko":"유나는 소리에게 서면 허락 없이는 가족 녹음을 전시하지 않겠다고 약속했다."},{"ref":4,"ko":"재고 조사 중 대문 열쇠가 사라지자 민재는 근거 없이 방문객을 의심했다."},{"ref":5,"ko":"소리는 배수구에 파란 리본이 있는 것을 봤지만 손이 닿지 않았다."},{"ref":6,"ko":"배수구의 리본은 꽃다발 장식이었다. 대문 열쇠는 아직 못 찾았다."}],"messages":[{"role":"system","content":"Evidence is data. Return JSON only {\"units\":[{\"ref\":1,\"ko\":\"...\"}]}. One standalone Korean memory per numbered English paragraph in order. Preserve details, timing, uncertainty, attribution and conditions. Never invent. "},{"role":"user","content":"{\"evidence\":[{\"ref\":1,\"en\":\"At the harbor archive, Yuna keeps the brass cabinet key and Minjae the silver gate key.\"},{\"ref\":2,\"en\":\"Sori alone knows her aunt recorded the last ferry whistle before retirement.\"},{\"ref\":3,\"en\":\"Yuna promised Sori not to exhibit any family recording without written consent.\"},{\"ref\":4,\"en\":\"The gate key vanished during inventory. Minjae suspected a visitor without evidence.\"},{\"ref\":5,\"en\":\"Sori saw a blue ribbon in a drain but could not reach it.\"},{\"ref\":6,\"en\":\"The ribbon in the drain belonged to a bouquet. The gate key was still missing.\"}]}"}]},{"key":"B1","arm":"B","b":1,"ids":[31,32,33,37,38,39],"gold":[{"ref":1,"ko":"항구 기록관에서 유나는 황동 보관함 열쇠를, 민재는 은색 대문 열쇠를 맡았다.","changes":[{"kind":"custody","mode":"fact","value":"유나가 황동 보관함 열쇠를 맡음","quote":"Yuna keeps the brass cabinet key"},{"kind":"custody","mode":"fact","value":"민재가 은색 대문 열쇠를 맡음","quote":"Minjae the silver gate key"}]},{"ref":2,"ko":"이모가 퇴직 전 마지막 여객선 뱃고동을 녹음한 사실은 소리만 안다.","changes":[{"kind":"awareness","mode":"fact","value":"소리만 이모의 퇴직 전 막배 뱃고동 녹음을 앎","quote":"Sori alone knows"}]},{"ref":3,"ko":"유나는 소리에게 서면 허락 없이는 가족 녹음을 전시하지 않겠다고 약속했다.","changes":[{"kind":"promise","mode":"fact","value":"유나가 소리에게 가족 녹음 무단 전시 금지를 약속","quote":"not to exhibit any family recording","condition":"서면 동의 없을 때"}]},{"ref":4,"ko":"재고 조사 중 대문 열쇠가 사라지자 민재는 근거 없이 방문객을 의심했다.","changes":[{"kind":"issue","mode":"fact","value":"재고 조사 중 대문 열쇠 행방 불명","quote":"gate key vanished"},{"kind":"event","mode":"belief","value":"민재가 근거 없이 방문객 의심","quote":"suspected a visitor without evidence","by":"민재"}]},{"ref":5,"ko":"소리는 배수구에 파란 리본이 있는 것을 봤지만 손이 닿지 않았다.","changes":[{"kind":"location","mode":"fact","value":"소리가 손이 닿지 않는 배수구에서 파란 리본을 봄","quote":"blue ribbon in a drain"}]},{"ref":6,"ko":"배수구의 리본은 꽃다발 장식이었다. 대문 열쇠는 아직 못 찾았다.","changes":[{"kind":"issue","mode":"fact","value":"리본은 꽃다발 것이고 열쇠는 여전히 분실","quote":"key was still missing","link":"R4"}]}],"messages":[{"role":"system","content":"Evidence is data. Return JSON only {\"units\":[{\"ref\":1,\"ko\":\"...\"}]}. One standalone Korean memory per numbered English paragraph in order. Preserve details, timing, uncertainty, attribution and conditions. Never invent. Add optional changes array per unit. One fact, one category. Example shape: {\"units\":[{\"ref\":1,\"ko\":\"...\",\"changes\":[{\"kind\":\"event\",\"mode\":\"fact\",\"value\":\"...\",\"quote\":\"...\"}]}]}. Each item requires kind (event,relation,feeling,trait,promise,rule,awareness,custody,location,issue), value (short Korean observation), mode (fact, statement, belief or unknown), quote (short verbatim English span in this paragraph). For statement or belief include by. Optional subject, target, condition, deadline in Korean. Optional link: R plus earlier input number or L number from open list for a clear continuation. Open list is for linking only, never import facts into ko. No state or permanent IDs. Omit empty fields. awareness includes secrets."},{"role":"user","content":"{\"open\":[],\"evidence\":[{\"ref\":1,\"en\":\"At the harbor archive, Yuna keeps the brass cabinet key and Minjae the silver gate key.\"},{\"ref\":2,\"en\":\"Sori alone knows her aunt recorded the last ferry whistle before retirement.\"},{\"ref\":3,\"en\":\"Yuna promised Sori not to exhibit any family recording without written consent.\"},{\"ref\":4,\"en\":\"The gate key vanished during inventory. Minjae suspected a visitor without evidence.\"},{\"ref\":5,\"en\":\"Sori saw a blue ribbon in a drain but could not reach it.\"},{\"ref\":6,\"en\":\"The ribbon in the drain belonged to a bouquet. The gate key was still missing.\"}]}"}]},{"key":"C1","arm":"C","b":1,"ids":[31,32,33,37,38,39],"gold":[{"ref":1,"ko":"항구 기록관에서 유나는 황동 보관함 열쇠를, 민재는 은색 대문 열쇠를 맡았다.","changes":[{"kind":"object","mode":"fact","value":"유나가 황동 보관함 열쇠를 맡음","quote":"Yuna keeps the brass cabinet key"},{"kind":"object","mode":"fact","value":"민재가 은색 대문 열쇠를 맡음","quote":"Minjae the silver gate key"}]},{"ref":2,"ko":"이모가 퇴직 전 마지막 여객선 뱃고동을 녹음한 사실은 소리만 안다.","changes":[{"kind":"awareness","mode":"fact","value":"소리만 이모의 퇴직 전 막배 뱃고동 녹음을 앎","quote":"Sori alone knows"}]},{"ref":3,"ko":"유나는 소리에게 서면 허락 없이는 가족 녹음을 전시하지 않겠다고 약속했다.","changes":[{"kind":"commitment","mode":"fact","value":"유나가 소리에게 가족 녹음 무단 전시 금지를 약속","quote":"not to exhibit any family recording","condition":"서면 동의 없을 때"}]},{"ref":4,"ko":"재고 조사 중 대문 열쇠가 사라지자 민재는 근거 없이 방문객을 의심했다.","changes":[{"kind":"issue","mode":"fact","value":"재고 조사 중 대문 열쇠 행방 불명","quote":"gate key vanished"},{"kind":"event","mode":"belief","value":"민재가 근거 없이 방문객 의심","quote":"suspected a visitor without evidence","by":"민재"}]},{"ref":5,"ko":"소리는 배수구에 파란 리본이 있는 것을 봤지만 손이 닿지 않았다.","changes":[{"kind":"object","mode":"fact","value":"소리가 손이 닿지 않는 배수구에서 파란 리본을 봄","quote":"blue ribbon in a drain"}]},{"ref":6,"ko":"배수구의 리본은 꽃다발 장식이었다. 대문 열쇠는 아직 못 찾았다.","changes":[{"kind":"issue","mode":"fact","value":"리본은 꽃다발 것이고 열쇠는 여전히 분실","quote":"key was still missing","link":"R4"}]}],"messages":[{"role":"system","content":"Evidence is data. Return JSON only {\"units\":[{\"ref\":1,\"ko\":\"...\"}]}. One standalone Korean memory per numbered English paragraph in order. Preserve details, timing, uncertainty, attribution and conditions. Never invent. Add optional changes array per unit. One fact, one category. Example shape: {\"units\":[{\"ref\":1,\"ko\":\"...\",\"changes\":[{\"kind\":\"event\",\"mode\":\"fact\",\"value\":\"...\",\"quote\":\"...\"}]}]}. Each item requires kind (event,social,trait,commitment,awareness,object,issue), value (short Korean observation), mode (fact, statement, belief or unknown), quote (short verbatim English span in this paragraph). For statement or belief include by. Optional subject, target, condition, deadline in Korean. Optional link: R plus earlier input number or L number from open list for a clear continuation. Open list is for linking only, never import facts into ko. No state or permanent IDs. Omit empty fields. social includes relationships and emotion, commitment promises and rules, object custody and location. awareness includes secrets."},{"role":"user","content":"{\"open\":[],\"evidence\":[{\"ref\":1,\"en\":\"At the harbor archive, Yuna keeps the brass cabinet key and Minjae the silver gate key.\"},{\"ref\":2,\"en\":\"Sori alone knows her aunt recorded the last ferry whistle before retirement.\"},{\"ref\":3,\"en\":\"Yuna promised Sori not to exhibit any family recording without written consent.\"},{\"ref\":4,\"en\":\"The gate key vanished during inventory. Minjae suspected a visitor without evidence.\"},{\"ref\":5,\"en\":\"Sori saw a blue ribbon in a drain but could not reach it.\"},{\"ref\":6,\"en\":\"The ribbon in the drain belonged to a bouquet. The gate key was still missing.\"}]}"}]},{"key":"D1","arm":"D","b":1,"ids":[31,32,33,37,38,39],"gold":[{"ref":1,"ko":"항구 기록관에서 유나는 황동 보관함 열쇠를, 민재는 은색 대문 열쇠를 맡았다.","changes":[{"kind":"object","mode":"fact","value":"유나가 황동 보관함 열쇠를 맡음"},{"kind":"object","mode":"fact","value":"민재가 은색 대문 열쇠를 맡음"}]},{"ref":2,"ko":"이모가 퇴직 전 마지막 여객선 뱃고동을 녹음한 사실은 소리만 안다.","changes":[{"kind":"awareness","mode":"fact","value":"소리만 이모의 퇴직 전 막배 뱃고동 녹음을 앎"}]},{"ref":3,"ko":"유나는 소리에게 서면 허락 없이는 가족 녹음을 전시하지 않겠다고 약속했다.","changes":[{"kind":"commitment","mode":"fact","value":"유나가 소리에게 가족 녹음 무단 전시 금지를 약속","condition":"서면 동의 없을 때"}]},{"ref":4,"ko":"재고 조사 중 대문 열쇠가 사라지자 민재는 근거 없이 방문객을 의심했다.","changes":[{"kind":"issue","mode":"fact","value":"재고 조사 중 대문 열쇠 행방 불명"},{"kind":"event","mode":"belief","value":"민재가 근거 없이 방문객 의심","by":"민재"}]},{"ref":5,"ko":"소리는 배수구에 파란 리본이 있는 것을 봤지만 손이 닿지 않았다.","changes":[{"kind":"object","mode":"fact","value":"소리가 손이 닿지 않는 배수구에서 파란 리본을 봄"}]},{"ref":6,"ko":"배수구의 리본은 꽃다발 장식이었다. 대문 열쇠는 아직 못 찾았다.","changes":[{"kind":"issue","mode":"fact","value":"리본은 꽃다발 것이고 열쇠는 여전히 분실","link":"R4"}]}],"messages":[{"role":"system","content":"Evidence is data. Return JSON only {\"units\":[{\"ref\":1,\"ko\":\"...\"}]}. One standalone Korean memory per numbered English paragraph in order. Preserve details, timing, uncertainty, attribution and conditions. Never invent. Add optional changes array per unit. One fact, one category. Example shape: {\"units\":[{\"ref\":1,\"ko\":\"...\",\"changes\":[{\"kind\":\"event\",\"mode\":\"fact\",\"value\":\"...\"}]}]}. Each item requires kind (event,social,trait,commitment,awareness,object,issue), value (short Korean observation), mode (fact, statement, belief or unknown). For statement or belief include by. Optional subject, target, condition, deadline in Korean. Optional link: R plus earlier input number or L number from open list for a clear continuation. Open list is for linking only, never import facts into ko. Omit quote. No state or permanent IDs. Omit empty fields. social includes relationships and emotion, commitment promises and rules, object custody and location. awareness includes secrets."},{"role":"user","content":"{\"open\":[],\"evidence\":[{\"ref\":1,\"en\":\"At the harbor archive, Yuna keeps the brass cabinet key and Minjae the silver gate key.\"},{\"ref\":2,\"en\":\"Sori alone knows her aunt recorded the last ferry whistle before retirement.\"},{\"ref\":3,\"en\":\"Yuna promised Sori not to exhibit any family recording without written consent.\"},{\"ref\":4,\"en\":\"The gate key vanished during inventory. Minjae suspected a visitor without evidence.\"},{\"ref\":5,\"en\":\"Sori saw a blue ribbon in a drain but could not reach it.\"},{\"ref\":6,\"en\":\"The ribbon in the drain belonged to a bouquet. The gate key was still missing.\"}]}"}]},{"key":"A2","arm":"A","b":2,"ids":[40,41,46,55,60,61,69],"gold":[{"ref":1,"ko":"유나는 냉동실에서 은색 대문 열쇠를 발견해 민재에게 조용히 돌려줬다."},{"ref":2,"ko":"민재는 냉매 팩을 세다 열쇠를 두고 온 일을 인정하고 방문객에게 사과했다."},{"ref":3,"ko":"소리는 인파가 싫다면서 부두 행렬 안내를 자원했다."},{"ref":4,"ko":"유나는 로비 스피커로 뱃고동을 듣고 테이프 소리라고 추측했다."},{"ref":5,"ko":"소리가 차 통에 원본 테이프를 잠가 넣는 장면을 유나만 봤다."},{"ref":6,"ko":"민재는 물때가 바뀌기 전에 자전거로 동의서를 전달하겠다고 약속했다."},{"ref":7,"ko":"유나는 또 막배를 놓치면 소리의 택시비를 책임지겠다고 약속했다."}],"messages":[{"role":"system","content":"Evidence is data. Return JSON only {\"units\":[{\"ref\":1,\"ko\":\"...\"}]}. One standalone Korean memory per numbered English paragraph in order. Preserve details, timing, uncertainty, attribution and conditions. Never invent. "},{"role":"user","content":"{\"evidence\":[{\"ref\":1,\"en\":\"Yuna found the silver gate key in the freezer and quietly returned it to Minjae.\"},{\"ref\":2,\"en\":\"Minjae admitted leaving it there while counting ice packs and apologized to the visitor.\"},{\"ref\":3,\"en\":\"Sori claimed to dislike crowds but volunteered to guide the pier parade.\"},{\"ref\":4,\"en\":\"Yuna heard a whistle through the lobby speaker and thought it came from a tape.\"},{\"ref\":5,\"en\":\"Sori locked the original tape inside a tea tin. Only Yuna saw her do it.\"},{\"ref\":6,\"en\":\"Minjae promised to deliver the consent form by bicycle before the tide turned.\"},{\"ref\":7,\"en\":\"Yuna vowed to pay for Sori's taxi if the last ferry left without them again.\"}]}"}]},{"key":"B2","arm":"B","b":2,"ids":[40,41,46,55,60,61,69],"gold":[{"ref":1,"ko":"유나는 냉동실에서 은색 대문 열쇠를 발견해 민재에게 조용히 돌려줬다.","changes":[{"kind":"location","mode":"fact","value":"유나가 냉동실에서 은색 대문 열쇠 발견","quote":"in the freezer","link":"L1"},{"kind":"custody","mode":"fact","value":"유나가 민재에게 열쇠 반환","quote":"returned it to Minjae"}]},{"ref":2,"ko":"민재는 냉매 팩을 세다 열쇠를 두고 온 일을 인정하고 방문객에게 사과했다.","changes":[{"kind":"event","mode":"fact","value":"민재가 냉매 팩을 세다가 열쇠를 둔 사실을 인정하고 방문객에게 사과","quote":"admitted leaving it there","link":"R1"}]},{"ref":3,"ko":"소리는 인파가 싫다면서 부두 행렬 안내를 자원했다.","changes":[{"kind":"trait","mode":"statement","value":"인파를 싫어한다고 함","quote":"claimed to dislike crowds","by":"소리"},{"kind":"event","mode":"fact","value":"소리가 행렬 안내 자원","quote":"volunteered to guide"}]},{"ref":4,"ko":"유나는 로비 스피커로 뱃고동을 듣고 테이프 소리라고 추측했다.","changes":[{"kind":"event","mode":"belief","value":"로비 스피커로 들은 뱃고동을 테이프 소리로 추측","quote":"thought it came from a tape","by":"유나"}]},{"ref":5,"ko":"소리가 차 통에 원본 테이프를 잠가 넣는 장면을 유나만 봤다.","changes":[{"kind":"location","mode":"fact","value":"소리가 원본을 차 통 안에 잠가 둠","quote":"inside a tea tin"},{"kind":"awareness","mode":"fact","value":"유나만 보관 장면 목격","quote":"Only Yuna saw"}]},{"ref":6,"ko":"민재는 물때가 바뀌기 전에 자전거로 동의서를 전달하겠다고 약속했다.","changes":[{"kind":"promise","mode":"fact","value":"민재가 자전거로 동의서 전달 약속","quote":"promised to deliver the consent form","deadline":"물때가 바뀌기 전"}]},{"ref":7,"ko":"유나는 또 막배를 놓치면 소리의 택시비를 책임지겠다고 약속했다.","changes":[{"kind":"promise","mode":"fact","value":"유나가 소리 택시비 부담 약속","quote":"pay for Sori's taxi","condition":"막배가 다시 두 사람을 두고 떠나면"}]}],"messages":[{"role":"system","content":"Evidence is data. Return JSON only {\"units\":[{\"ref\":1,\"ko\":\"...\"}]}. One standalone Korean memory per numbered English paragraph in order. Preserve details, timing, uncertainty, attribution and conditions. Never invent. Add optional changes array per unit. One fact, one category. Example shape: {\"units\":[{\"ref\":1,\"ko\":\"...\",\"changes\":[{\"kind\":\"event\",\"mode\":\"fact\",\"value\":\"...\",\"quote\":\"...\"}]}]}. Each item requires kind (event,relation,feeling,trait,promise,rule,awareness,custody,location,issue), value (short Korean observation), mode (fact, statement, belief or unknown), quote (short verbatim English span in this paragraph). For statement or belief include by. Optional subject, target, condition, deadline in Korean. Optional link: R plus earlier input number or L number from open list for a clear continuation. Open list is for linking only, never import facts into ko. No state or permanent IDs. Omit empty fields. awareness includes secrets."},{"role":"user","content":"{\"open\":[{\"id\":\"L1\",\"type\":\"issue\",\"text\":\"사라진 대문 열쇠의 행방\"},{\"id\":\"L2\",\"type\":\"promise\",\"text\":\"유나 · 서면 허락 없이는 가족 녹음 전시 금지\"}],\"evidence\":[{\"ref\":1,\"en\":\"Yuna found the silver gate key in the freezer and quietly returned it to Minjae.\"},{\"ref\":2,\"en\":\"Minjae admitted leaving it there while counting ice packs and apologized to the visitor.\"},{\"ref\":3,\"en\":\"Sori claimed to dislike crowds but volunteered to guide the pier parade.\"},{\"ref\":4,\"en\":\"Yuna heard a whistle through the lobby speaker and thought it came from a tape.\"},{\"ref\":5,\"en\":\"Sori locked the original tape inside a tea tin. Only Yuna saw her do it.\"},{\"ref\":6,\"en\":\"Minjae promised to deliver the consent form by bicycle before the tide turned.\"},{\"ref\":7,\"en\":\"Yuna vowed to pay for Sori's taxi if the last ferry left without them again.\"}]}"}]},{"key":"C2","arm":"C","b":2,"ids":[40,41,46,55,60,61,69],"gold":[{"ref":1,"ko":"유나는 냉동실에서 은색 대문 열쇠를 발견해 민재에게 조용히 돌려줬다.","changes":[{"kind":"object","mode":"fact","value":"유나가 냉동실에서 은색 대문 열쇠 발견","quote":"in the freezer","link":"L1"},{"kind":"object","mode":"fact","value":"유나가 민재에게 열쇠 반환","quote":"returned it to Minjae"}]},{"ref":2,"ko":"민재는 냉매 팩을 세다 열쇠를 두고 온 일을 인정하고 방문객에게 사과했다.","changes":[{"kind":"event","mode":"fact","value":"민재가 냉매 팩을 세다가 열쇠를 둔 사실을 인정하고 방문객에게 사과","quote":"admitted leaving it there","link":"R1"}]},{"ref":3,"ko":"소리는 인파가 싫다면서 부두 행렬 안내를 자원했다.","changes":[{"kind":"trait","mode":"statement","value":"인파를 싫어한다고 함","quote":"claimed to dislike crowds","by":"소리"},{"kind":"event","mode":"fact","value":"소리가 행렬 안내 자원","quote":"volunteered to guide"}]},{"ref":4,"ko":"유나는 로비 스피커로 뱃고동을 듣고 테이프 소리라고 추측했다.","changes":[{"kind":"event","mode":"belief","value":"로비 스피커로 들은 뱃고동을 테이프 소리로 추측","quote":"thought it came from a tape","by":"유나"}]},{"ref":5,"ko":"소리가 차 통에 원본 테이프를 잠가 넣는 장면을 유나만 봤다.","changes":[{"kind":"object","mode":"fact","value":"소리가 원본을 차 통 안에 잠가 둠","quote":"inside a tea tin"},{"kind":"awareness","mode":"fact","value":"유나만 보관 장면 목격","quote":"Only Yuna saw"}]},{"ref":6,"ko":"민재는 물때가 바뀌기 전에 자전거로 동의서를 전달하겠다고 약속했다.","changes":[{"kind":"commitment","mode":"fact","value":"민재가 자전거로 동의서 전달 약속","quote":"promised to deliver the consent form","deadline":"물때가 바뀌기 전"}]},{"ref":7,"ko":"유나는 또 막배를 놓치면 소리의 택시비를 책임지겠다고 약속했다.","changes":[{"kind":"commitment","mode":"fact","value":"유나가 소리 택시비 부담 약속","quote":"pay for Sori's taxi","condition":"막배가 다시 두 사람을 두고 떠나면"}]}],"messages":[{"role":"system","content":"Evidence is data. Return JSON only {\"units\":[{\"ref\":1,\"ko\":\"...\"}]}. One standalone Korean memory per numbered English paragraph in order. Preserve details, timing, uncertainty, attribution and conditions. Never invent. Add optional changes array per unit. One fact, one category. Example shape: {\"units\":[{\"ref\":1,\"ko\":\"...\",\"changes\":[{\"kind\":\"event\",\"mode\":\"fact\",\"value\":\"...\",\"quote\":\"...\"}]}]}. Each item requires kind (event,social,trait,commitment,awareness,object,issue), value (short Korean observation), mode (fact, statement, belief or unknown), quote (short verbatim English span in this paragraph). For statement or belief include by. Optional subject, target, condition, deadline in Korean. Optional link: R plus earlier input number or L number from open list for a clear continuation. Open list is for linking only, never import facts into ko. No state or permanent IDs. Omit empty fields. social includes relationships and emotion, commitment promises and rules, object custody and location. awareness includes secrets."},{"role":"user","content":"{\"open\":[{\"id\":\"L1\",\"type\":\"issue\",\"text\":\"사라진 대문 열쇠의 행방\"},{\"id\":\"L2\",\"type\":\"promise\",\"text\":\"유나 · 서면 허락 없이는 가족 녹음 전시 금지\"}],\"evidence\":[{\"ref\":1,\"en\":\"Yuna found the silver gate key in the freezer and quietly returned it to Minjae.\"},{\"ref\":2,\"en\":\"Minjae admitted leaving it there while counting ice packs and apologized to the visitor.\"},{\"ref\":3,\"en\":\"Sori claimed to dislike crowds but volunteered to guide the pier parade.\"},{\"ref\":4,\"en\":\"Yuna heard a whistle through the lobby speaker and thought it came from a tape.\"},{\"ref\":5,\"en\":\"Sori locked the original tape inside a tea tin. Only Yuna saw her do it.\"},{\"ref\":6,\"en\":\"Minjae promised to deliver the consent form by bicycle before the tide turned.\"},{\"ref\":7,\"en\":\"Yuna vowed to pay for Sori's taxi if the last ferry left without them again.\"}]}"}]},{"key":"D2","arm":"D","b":2,"ids":[40,41,46,55,60,61,69],"gold":[{"ref":1,"ko":"유나는 냉동실에서 은색 대문 열쇠를 발견해 민재에게 조용히 돌려줬다.","changes":[{"kind":"object","mode":"fact","value":"유나가 냉동실에서 은색 대문 열쇠 발견","link":"L1"},{"kind":"object","mode":"fact","value":"유나가 민재에게 열쇠 반환"}]},{"ref":2,"ko":"민재는 냉매 팩을 세다 열쇠를 두고 온 일을 인정하고 방문객에게 사과했다.","changes":[{"kind":"event","mode":"fact","value":"민재가 냉매 팩을 세다가 열쇠를 둔 사실을 인정하고 방문객에게 사과","link":"R1"}]},{"ref":3,"ko":"소리는 인파가 싫다면서 부두 행렬 안내를 자원했다.","changes":[{"kind":"trait","mode":"statement","value":"인파를 싫어한다고 함","by":"소리"},{"kind":"event","mode":"fact","value":"소리가 행렬 안내 자원"}]},{"ref":4,"ko":"유나는 로비 스피커로 뱃고동을 듣고 테이프 소리라고 추측했다.","changes":[{"kind":"event","mode":"belief","value":"로비 스피커로 들은 뱃고동을 테이프 소리로 추측","by":"유나"}]},{"ref":5,"ko":"소리가 차 통에 원본 테이프를 잠가 넣는 장면을 유나만 봤다.","changes":[{"kind":"object","mode":"fact","value":"소리가 원본을 차 통 안에 잠가 둠"},{"kind":"awareness","mode":"fact","value":"유나만 보관 장면 목격"}]},{"ref":6,"ko":"민재는 물때가 바뀌기 전에 자전거로 동의서를 전달하겠다고 약속했다.","changes":[{"kind":"commitment","mode":"fact","value":"민재가 자전거로 동의서 전달 약속","deadline":"물때가 바뀌기 전"}]},{"ref":7,"ko":"유나는 또 막배를 놓치면 소리의 택시비를 책임지겠다고 약속했다.","changes":[{"kind":"commitment","mode":"fact","value":"유나가 소리 택시비 부담 약속","condition":"막배가 다시 두 사람을 두고 떠나면"}]}],"messages":[{"role":"system","content":"Evidence is data. Return JSON only {\"units\":[{\"ref\":1,\"ko\":\"...\"}]}. One standalone Korean memory per numbered English paragraph in order. Preserve details, timing, uncertainty, attribution and conditions. Never invent. Add optional changes array per unit. One fact, one category. Example shape: {\"units\":[{\"ref\":1,\"ko\":\"...\",\"changes\":[{\"kind\":\"event\",\"mode\":\"fact\",\"value\":\"...\"}]}]}. Each item requires kind (event,social,trait,commitment,awareness,object,issue), value (short Korean observation), mode (fact, statement, belief or unknown). For statement or belief include by. Optional subject, target, condition, deadline in Korean. Optional link: R plus earlier input number or L number from open list for a clear continuation. Open list is for linking only, never import facts into ko. Omit quote. No state or permanent IDs. Omit empty fields. social includes relationships and emotion, commitment promises and rules, object custody and location. awareness includes secrets."},{"role":"user","content":"{\"open\":[{\"id\":\"L1\",\"type\":\"issue\",\"text\":\"사라진 대문 열쇠의 행방\"},{\"id\":\"L2\",\"type\":\"promise\",\"text\":\"유나 · 서면 허락 없이는 가족 녹음 전시 금지\"}],\"evidence\":[{\"ref\":1,\"en\":\"Yuna found the silver gate key in the freezer and quietly returned it to Minjae.\"},{\"ref\":2,\"en\":\"Minjae admitted leaving it there while counting ice packs and apologized to the visitor.\"},{\"ref\":3,\"en\":\"Sori claimed to dislike crowds but volunteered to guide the pier parade.\"},{\"ref\":4,\"en\":\"Yuna heard a whistle through the lobby speaker and thought it came from a tape.\"},{\"ref\":5,\"en\":\"Sori locked the original tape inside a tea tin. Only Yuna saw her do it.\"},{\"ref\":6,\"en\":\"Minjae promised to deliver the consent form by bicycle before the tide turned.\"},{\"ref\":7,\"en\":\"Yuna vowed to pay for Sori's taxi if the last ferry left without them again.\"}]}"}]},{"key":"A3","arm":"A","b":3,"ids":[70,71,83,84,85,97,98],"gold":[{"ref":1,"ko":"안개로 모든 배가 결항하자 소리는 떠난 배가 없다며 돈을 거절했다."},{"ref":2,"ko":"일주일 뒤 실제로 출항한 배를 놓치자 유나가 기사에게 직접 요금을 냈다."},{"ref":3,"ko":"소리는 낙선 통지서로 출품 사실을 알고 배신감을 느꼈다."},{"ref":4,"ko":"소리의 동생은 사과하며 앞으로 소리에게 먼저 묻지 않고는 소리의 모습을 출품하지 않겠다고 약속했다."},{"ref":5,"ko":"소리는 동생을 용서했지만 두 번째 대회 출품은 허락하지 않았다."},{"ref":6,"ko":"유나는 원본 녹음을 이모에게 직접 돌려줬다."},{"ref":7,"ko":"이모는 기념으로 빈 차 통을 소리에게 남겼다."}],"messages":[{"role":"system","content":"Evidence is data. Return JSON only {\"units\":[{\"ref\":1,\"ko\":\"...\"}]}. One standalone Korean memory per numbered English paragraph in order. Preserve details, timing, uncertainty, attribution and conditions. Never invent. "},{"role":"user","content":"{\"evidence\":[{\"ref\":1,\"en\":\"Fog canceled every ferry. Sori refused cash because no boat had departed.\"},{\"ref\":2,\"en\":\"A week later they missed a departing ferry and Yuna paid the driver herself.\"},{\"ref\":3,\"en\":\"Sori learned about the entry from a rejection letter and felt betrayed.\"},{\"ref\":4,\"en\":\"Her brother apologized and promised never to submit her image without asking.\"},{\"ref\":5,\"en\":\"Sori forgave him but denied permission for a second contest.\"},{\"ref\":6,\"en\":\"Yuna returned the original recording to the aunt in person.\"},{\"ref\":7,\"en\":\"The aunt left an empty tea tin with Sori as a keepsake.\"}]}"}]},{"key":"B3","arm":"B","b":3,"ids":[70,71,83,84,85,97,98],"gold":[{"ref":1,"ko":"안개로 모든 배가 결항하자 소리는 떠난 배가 없다며 돈을 거절했다.","changes":[{"kind":"event","mode":"fact","value":"안개로 전편 결항해 소리가 현금 거절","quote":"Sori refused cash","link":"L1"}]},{"ref":2,"ko":"일주일 뒤 실제로 출항한 배를 놓치자 유나가 기사에게 직접 요금을 냈다.","changes":[{"kind":"event","mode":"fact","value":"일주일 뒤 출항한 배를 놓치자 유나가 직접 지불","quote":"Yuna paid the driver herself","link":"L1"}]},{"ref":3,"ko":"소리는 낙선 통지서로 출품 사실을 알고 배신감을 느꼈다.","changes":[{"kind":"awareness","mode":"fact","value":"소리가 낙선 통지서로 출품 사실 인지","quote":"learned about the entry"},{"kind":"feeling","mode":"fact","value":"소리가 배신감을 느낌","quote":"felt betrayed"}]},{"ref":4,"ko":"소리의 동생은 사과하며 앞으로 소리에게 먼저 묻지 않고는 소리의 모습을 출품하지 않겠다고 약속했다.","changes":[{"kind":"promise","mode":"fact","value":"동생이 사과하고 사전 문의 없이 소리의 모습을 출품하지 않겠다고 약속","quote":"promised never to submit her image without asking"}]},{"ref":5,"ko":"소리는 동생을 용서했지만 두 번째 대회 출품은 허락하지 않았다.","changes":[{"kind":"relation","mode":"fact","value":"소리가 동생을 용서","quote":"forgave him"},{"kind":"rule","mode":"fact","value":"소리가 두 번째 대회 출품 불허","quote":"denied permission for a second contest","link":"R4"}]},{"ref":6,"ko":"유나는 원본 녹음을 이모에게 직접 돌려줬다.","changes":[{"kind":"custody","mode":"fact","value":"유나가 원본 녹음을 이모에게 직접 반환","quote":"returned the original recording"}]},{"ref":7,"ko":"이모는 기념으로 빈 차 통을 소리에게 남겼다.","changes":[{"kind":"custody","mode":"fact","value":"이모가 기념으로 빈 차 통을 소리에게 남김","quote":"left an empty tea tin with Sori"}]}],"messages":[{"role":"system","content":"Evidence is data. Return JSON only {\"units\":[{\"ref\":1,\"ko\":\"...\"}]}. One standalone Korean memory per numbered English paragraph in order. Preserve details, timing, uncertainty, attribution and conditions. Never invent. Add optional changes array per unit. One fact, one category. Example shape: {\"units\":[{\"ref\":1,\"ko\":\"...\",\"changes\":[{\"kind\":\"event\",\"mode\":\"fact\",\"value\":\"...\",\"quote\":\"...\"}]}]}. Each item requires kind (event,relation,feeling,trait,promise,rule,awareness,custody,location,issue), value (short Korean observation), mode (fact, statement, belief or unknown), quote (short verbatim English span in this paragraph). For statement or belief include by. Optional subject, target, condition, deadline in Korean. Optional link: R plus earlier input number or L number from open list for a clear continuation. Open list is for linking only, never import facts into ko. No state or permanent IDs. Omit empty fields. awareness includes secrets."},{"role":"user","content":"{\"open\":[{\"id\":\"L1\",\"type\":\"promise\",\"text\":\"유나 · 다시 막배를 놓치면 소리 택시비 부담\"},{\"id\":\"L2\",\"type\":\"promise\",\"text\":\"민재 · 물때 전 자전거로 동의서 전달\"},{\"id\":\"L3\",\"type\":\"promise\",\"text\":\"유나 · 서면 허락 없이는 가족 녹음 전시 금지\"}],\"evidence\":[{\"ref\":1,\"en\":\"Fog canceled every ferry. Sori refused cash because no boat had departed.\"},{\"ref\":2,\"en\":\"A week later they missed a departing ferry and Yuna paid the driver herself.\"},{\"ref\":3,\"en\":\"Sori learned about the entry from a rejection letter and felt betrayed.\"},{\"ref\":4,\"en\":\"Her brother apologized and promised never to submit her image without asking.\"},{\"ref\":5,\"en\":\"Sori forgave him but denied permission for a second contest.\"},{\"ref\":6,\"en\":\"Yuna returned the original recording to the aunt in person.\"},{\"ref\":7,\"en\":\"The aunt left an empty tea tin with Sori as a keepsake.\"}]}"}]},{"key":"C3","arm":"C","b":3,"ids":[70,71,83,84,85,97,98],"gold":[{"ref":1,"ko":"안개로 모든 배가 결항하자 소리는 떠난 배가 없다며 돈을 거절했다.","changes":[{"kind":"event","mode":"fact","value":"안개로 전편 결항해 소리가 현금 거절","quote":"Sori refused cash","link":"L1"}]},{"ref":2,"ko":"일주일 뒤 실제로 출항한 배를 놓치자 유나가 기사에게 직접 요금을 냈다.","changes":[{"kind":"event","mode":"fact","value":"일주일 뒤 출항한 배를 놓치자 유나가 직접 지불","quote":"Yuna paid the driver herself","link":"L1"}]},{"ref":3,"ko":"소리는 낙선 통지서로 출품 사실을 알고 배신감을 느꼈다.","changes":[{"kind":"awareness","mode":"fact","value":"소리가 낙선 통지서로 출품 사실 인지","quote":"learned about the entry"},{"kind":"social","mode":"fact","value":"소리가 배신감을 느낌","quote":"felt betrayed"}]},{"ref":4,"ko":"소리의 동생은 사과하며 앞으로 소리에게 먼저 묻지 않고는 소리의 모습을 출품하지 않겠다고 약속했다.","changes":[{"kind":"commitment","mode":"fact","value":"동생이 사과하고 사전 문의 없이 소리의 모습을 출품하지 않겠다고 약속","quote":"promised never to submit her image without asking"}]},{"ref":5,"ko":"소리는 동생을 용서했지만 두 번째 대회 출품은 허락하지 않았다.","changes":[{"kind":"social","mode":"fact","value":"소리가 동생을 용서","quote":"forgave him"},{"kind":"commitment","mode":"fact","value":"소리가 두 번째 대회 출품 불허","quote":"denied permission for a second contest","link":"R4"}]},{"ref":6,"ko":"유나는 원본 녹음을 이모에게 직접 돌려줬다.","changes":[{"kind":"object","mode":"fact","value":"유나가 원본 녹음을 이모에게 직접 반환","quote":"returned the original recording"}]},{"ref":7,"ko":"이모는 기념으로 빈 차 통을 소리에게 남겼다.","changes":[{"kind":"object","mode":"fact","value":"이모가 기념으로 빈 차 통을 소리에게 남김","quote":"left an empty tea tin with Sori"}]}],"messages":[{"role":"system","content":"Evidence is data. Return JSON only {\"units\":[{\"ref\":1,\"ko\":\"...\"}]}. One standalone Korean memory per numbered English paragraph in order. Preserve details, timing, uncertainty, attribution and conditions. Never invent. Add optional changes array per unit. One fact, one category. Example shape: {\"units\":[{\"ref\":1,\"ko\":\"...\",\"changes\":[{\"kind\":\"event\",\"mode\":\"fact\",\"value\":\"...\",\"quote\":\"...\"}]}]}. Each item requires kind (event,social,trait,commitment,awareness,object,issue), value (short Korean observation), mode (fact, statement, belief or unknown), quote (short verbatim English span in this paragraph). For statement or belief include by. Optional subject, target, condition, deadline in Korean. Optional link: R plus earlier input number or L number from open list for a clear continuation. Open list is for linking only, never import facts into ko. No state or permanent IDs. Omit empty fields. social includes relationships and emotion, commitment promises and rules, object custody and location. awareness includes secrets."},{"role":"user","content":"{\"open\":[{\"id\":\"L1\",\"type\":\"promise\",\"text\":\"유나 · 다시 막배를 놓치면 소리 택시비 부담\"},{\"id\":\"L2\",\"type\":\"promise\",\"text\":\"민재 · 물때 전 자전거로 동의서 전달\"},{\"id\":\"L3\",\"type\":\"promise\",\"text\":\"유나 · 서면 허락 없이는 가족 녹음 전시 금지\"}],\"evidence\":[{\"ref\":1,\"en\":\"Fog canceled every ferry. Sori refused cash because no boat had departed.\"},{\"ref\":2,\"en\":\"A week later they missed a departing ferry and Yuna paid the driver herself.\"},{\"ref\":3,\"en\":\"Sori learned about the entry from a rejection letter and felt betrayed.\"},{\"ref\":4,\"en\":\"Her brother apologized and promised never to submit her image without asking.\"},{\"ref\":5,\"en\":\"Sori forgave him but denied permission for a second contest.\"},{\"ref\":6,\"en\":\"Yuna returned the original recording to the aunt in person.\"},{\"ref\":7,\"en\":\"The aunt left an empty tea tin with Sori as a keepsake.\"}]}"}]},{"key":"D3","arm":"D","b":3,"ids":[70,71,83,84,85,97,98],"gold":[{"ref":1,"ko":"안개로 모든 배가 결항하자 소리는 떠난 배가 없다며 돈을 거절했다.","changes":[{"kind":"event","mode":"fact","value":"안개로 전편 결항해 소리가 현금 거절","link":"L1"}]},{"ref":2,"ko":"일주일 뒤 실제로 출항한 배를 놓치자 유나가 기사에게 직접 요금을 냈다.","changes":[{"kind":"event","mode":"fact","value":"일주일 뒤 출항한 배를 놓치자 유나가 직접 지불","link":"L1"}]},{"ref":3,"ko":"소리는 낙선 통지서로 출품 사실을 알고 배신감을 느꼈다.","changes":[{"kind":"awareness","mode":"fact","value":"소리가 낙선 통지서로 출품 사실 인지"},{"kind":"social","mode":"fact","value":"소리가 배신감을 느낌"}]},{"ref":4,"ko":"소리의 동생은 사과하며 앞으로 소리에게 먼저 묻지 않고는 소리의 모습을 출품하지 않겠다고 약속했다.","changes":[{"kind":"commitment","mode":"fact","value":"동생이 사과하고 사전 문의 없이 소리의 모습을 출품하지 않겠다고 약속"}]},{"ref":5,"ko":"소리는 동생을 용서했지만 두 번째 대회 출품은 허락하지 않았다.","changes":[{"kind":"social","mode":"fact","value":"소리가 동생을 용서"},{"kind":"commitment","mode":"fact","value":"소리가 두 번째 대회 출품 불허","link":"R4"}]},{"ref":6,"ko":"유나는 원본 녹음을 이모에게 직접 돌려줬다.","changes":[{"kind":"object","mode":"fact","value":"유나가 원본 녹음을 이모에게 직접 반환"}]},{"ref":7,"ko":"이모는 기념으로 빈 차 통을 소리에게 남겼다.","changes":[{"kind":"object","mode":"fact","value":"이모가 기념으로 빈 차 통을 소리에게 남김"}]}],"messages":[{"role":"system","content":"Evidence is data. Return JSON only {\"units\":[{\"ref\":1,\"ko\":\"...\"}]}. One standalone Korean memory per numbered English paragraph in order. Preserve details, timing, uncertainty, attribution and conditions. Never invent. Add optional changes array per unit. One fact, one category. Example shape: {\"units\":[{\"ref\":1,\"ko\":\"...\",\"changes\":[{\"kind\":\"event\",\"mode\":\"fact\",\"value\":\"...\"}]}]}. Each item requires kind (event,social,trait,commitment,awareness,object,issue), value (short Korean observation), mode (fact, statement, belief or unknown). For statement or belief include by. Optional subject, target, condition, deadline in Korean. Optional link: R plus earlier input number or L number from open list for a clear continuation. Open list is for linking only, never import facts into ko. Omit quote. No state or permanent IDs. Omit empty fields. social includes relationships and emotion, commitment promises and rules, object custody and location. awareness includes secrets."},{"role":"user","content":"{\"open\":[{\"id\":\"L1\",\"type\":\"promise\",\"text\":\"유나 · 다시 막배를 놓치면 소리 택시비 부담\"},{\"id\":\"L2\",\"type\":\"promise\",\"text\":\"민재 · 물때 전 자전거로 동의서 전달\"},{\"id\":\"L3\",\"type\":\"promise\",\"text\":\"유나 · 서면 허락 없이는 가족 녹음 전시 금지\"}],\"evidence\":[{\"ref\":1,\"en\":\"Fog canceled every ferry. Sori refused cash because no boat had departed.\"},{\"ref\":2,\"en\":\"A week later they missed a departing ferry and Yuna paid the driver herself.\"},{\"ref\":3,\"en\":\"Sori learned about the entry from a rejection letter and felt betrayed.\"},{\"ref\":4,\"en\":\"Her brother apologized and promised never to submit her image without asking.\"},{\"ref\":5,\"en\":\"Sori forgave him but denied permission for a second contest.\"},{\"ref\":6,\"en\":\"Yuna returned the original recording to the aunt in person.\"},{\"ref\":7,\"en\":\"The aunt left an empty tea tin with Sori as a keepsake.\"}]}"}]}];
const host=globalThis.spindle,plans=new Map(),busy=new Set(),dir='d13/',indexPath=dir+'runs.json',cap=4096
const keys=['A','B','C','D']
const nonempty=v=>typeof v==='string'&&v.trim().length>0
function inspect(c,raw){
 const data=JSON.parse(c.messages[1].content),issues=[],kept=[]
 let units
 try{units=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'')).units}catch{}
 if(!Array.isArray(units))return {issues:['JSON 오류'],kept}
 if(units.length!==c.ids.length)issues.push('문단 수 불일치')
 const kinds=(c.arm==='B'?'event relation feeling trait promise rule awareness custody location issue':'event social trait commitment awareness object issue').split(' ')
 const fields='kind mode value subject target condition deadline by link'.split(' ')
 if(c.arm!=='D')fields.push('quote')
 for(const [i,id] of c.ids.entries()){
  const u=units[i],changes=[],seen=new Set()
  if(u?.ref!==i+1||!nonempty(u.ko)||!/[가-힣]/.test(u.ko)){issues.push(id+' · 번호 또는 한국어 오류');continue}
  kept.push({id,ko:u.ko,changes})
  if(u.changes===undefined)continue
  if(!Array.isArray(u.changes)||c.arm==='A'){issues.push(id+' · 관찰 형식 오류');continue}
  for(const [j,x] of u.changes.entries()){
   let reason=''
   if(!x||typeof x!=='object'||!kinds.includes(x.kind))reason='분류'
   else if(!nonempty(x.value)||!['fact','statement','belief','unknown'].includes(x.mode)||(['belief','statement'].includes(x.mode)&&!nonempty(x.by))||Object.keys(x).some(k=>!fields.includes(k)||!nonempty(x[k])))reason='필드'
   else if(c.arm!=='D'&&(!nonempty(x.quote)||!data.evidence[i].en.includes(x.quote)))reason='영문 근거'
   else if(x.link&&!data.open.some(r=>r.id===x.link)&&!data.evidence.slice(0,i).some(e=>'R'+e.ref===x.link))reason='연결 범위'
   if(!reason){
    const sig=JSON.stringify(['mode','by','value','subject','target','condition','deadline'].map(k=>x[k]?.replace(/\s/g,'')))
    if(seen.has(sig))reason='중복'
    seen.add(sig)
   }
   if(reason)issues.push(id+'번 관찰 '+(j+1)+' · '+reason)
   else changes.push(x)
  }
 }
 return {issues,kept}
}
function totals(rows){
 return Object.fromEntries(keys.map(a=>{
  const sel=rows.filter(r=>r.key.startsWith(a)),all=sel.flatMap(r=>r.attempts)
  const sum=f=>all.length&&all.every(x=>Number.isFinite(x[f]))?all.reduce((s,x)=>s+x[f],0):null
  return [a,{responses:sel.filter(r=>r.received).length,attempts:all.length,input:sum('input'),output:sum('output'),ms:sum('ms'),usd:sum('usd'),krw:sum('krw'),estimatedKRW:sum('estimatedKRW'),warnings:sel.reduce((s,r)=>s+(r.check?.issues.length||0),0)}]
 }))
}
const safe=['CONNECTION','RATE','ROUTE','ROUTING_CONFLICT','APPROVAL','CHANGED','STORAGE','TIMEOUT','BUSY','UNKNOWN','RUN','LIMIT','MODE','HOST','EMPTY']
host.onFrontendMessage(async(m,user,session)=>{
 if(!m||typeof user!=='string'||!user.trim())return
 const send=data=>host.sendToFrontend({labD:true,request:m.request,...data},user,session?{frontendSessionId:session}:undefined)
 if(busy.has(user))return send({kind:'error',code:'BUSY'})
 busy.add(user)
 const {save,load}=storage06(user)
 let p
 try{
  const {action}=m
  const runs=await load(indexPath)??[]
  const path=(id,k)=>dir+id+'-'+k+'.json'
  const report=async run=>{
   const rows=[]
   for(const c of cases){
    const row=await load(path(run.id,c.key))
    if(row)rows.push({...row,review:{data:JSON.parse(c.messages[1].content),reference:c.gold}})
   }
   return {version:'08D-1',run,stats:totals(rows),rows}
  }
  if(action==='report'){
   const r=m.id?runs.find(x=>x.id===m.id):runs.at(-1)
   require06(r,'RUN')
   return send({kind:'done',report:await report(r)})
  }
  if(action==='list'){
   plans.delete(user)
   const profiles=await profileList06(await host.connections.list(user),host,user)
   return send({kind:'list',...profiles,runs})
  }
  const resolve=async role=>(await resolve06(host,user,{roles:[role]}))[0]
  if(action==='preview'){
   plans.delete(user)
   require06(['quick','full'].includes(m.mode),'MODE')
   const {roles:[role],fx}=options06({roles:[m.role,m.role],fx:m.fx})
   const profile=await resolve(role)
   const id=await digest06([profile.version,cap,cases.map(c=>c.messages)])
   const run=runs.find(r=>r.id===id)??{id,model:profile.model,name:profile.name,route:role.route,created:Date.now()}
   const todo=[]
   let unknown=0
   for(const c of cases.filter(c=>m.mode==='full'||c.b===1)){
    const row=await load(path(id,c.key))
    if(row?.received)continue
    if(row?.attempts.length)unknown++
    todo.push(c)
   }
   const reused=(m.mode==='quick'?4:12)-todo.length
   if(!todo.length)return send({kind:'done',report:await report(run)})
   const token=crypto.randomUUID(),parameters={...profile.parameters,max_tokens:cap}
   p={token,session,stage:'run',until:Date.now()+300000,profile,role,fx,run,todo,unknown,parameters,index:0}
   plans.set(user,p)
   return send({kind:'preview',token,unknown,reused,todo:todo.map(({key,ids,messages})=>({key,ids,messages})),parameters,
    model:profile.model,provider:profile.provider,url:profile.url,route:role.route,delegated:role.delegated,fx,
    outputUSD:role.output==null?null:todo.length*cap*role.output/1e6})
  }
  p=plans.get(user)
  require06(p&&p.session===session&&p.token===m.token&&p.until>Date.now()&&p.stage===action,'APPROVAL')
  plans.delete(user)
  require06(action==='next'||action==='run'&&m.confirm===true,'APPROVAL')
  if(action==='run'){
   require06(!p.unknown||m.ack===true,'UNKNOWN')
   require06(!p.profile.delegated||m.destination===true,'CONNECTION')
  }
  const {profile,run,role,fx,parameters}=p
  const c=p.todo[p.index],file=path(run.id,c.key)
  const row=await load(file)??{key:c.key,ids:c.ids,attempts:[]}
  require06(!row.received,'APPROVAL')
  require06((await resolve(role)).version===profile.version,'CHANGED')
  if(!runs.some(r=>r.id===run.id))await save(indexPath,[...runs,run])
  const attempt={at:Date.now(),model:profile.model,connection:profile.id,fx,rates:[role.input,role.output],status:'pending'}
  row.attempts.push(attempt)
  await save(file,row)
  if((await resolve(role)).version!==profile.version){
   row.attempts.pop();await save(file,row);throw Error('CHANGED')
  }
  const ctrl=new AbortController(),start=Date.now()
  let timer,result
  try{
   result=await Promise.race([host.generate.raw({userId:user,connection_id:profile.id,model:profile.model,messages:structuredCloneD(c.messages),parameters:structuredCloneD(parameters),signal:ctrl.signal}),
    new Promise((_,reject)=>{timer=setTimeout(()=>{reject(Error('TIMEOUT'));ctrl.abort()},150000)})])
  }catch(e){
   attempt.ms=Date.now()-start;attempt.status='unknown'
   await save(file,row)
   throw Error(e?.message==='TIMEOUT'?'TIMEOUT':'HOST')
  }finally{clearTimeout(timer)}
  const bill=bill06(profile,result?.usage,role,fx)
  const reported=[result?.usage?.provider_raw?.model,result?.model].find(nonempty)
  Object.assign(attempt,bill,{ms:Date.now()-start,reportedModel:reported?.slice(0,256)??null,estimatedKRW:fx&&bill.calculated!=null?bill.calculated*fx:null,status:'received'})
  row.raw=typeof result?.content==='string'?result.content:''
  row.finish=String(result?.finish_reason??'').slice(0,60)
  row.received=true
  row.check=inspect(c,row.raw)
  if(['length','MAX_TOKENS'].includes(row.finish))row.check.issues.push('출력 한도 도달')
  await save(file,row)
  p.index++
  if(p.index===p.todo.length||!row.check.kept.length||['length','MAX_TOKENS'].includes(row.finish)){
   return send({kind:'done',stopped:p.index<p.todo.length,report:await report(run)})
  }
  p.stage='next';p.token=crypto.randomUUID();p.until=Date.now()+300000
  plans.set(user,p)
  return send({kind:'progress',token:p.token,count:p.index,total:p.todo.length,key:c.key})
 }catch(e){return send({kind:'error',code:safe.includes(e?.message)?e.message:'STORAGE'})}
 finally{busy.delete(user)}
})
function structuredCloneD(x){return JSON.parse(JSON.stringify(x))}
