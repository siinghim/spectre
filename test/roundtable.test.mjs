import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { setImmediate as nextTick } from 'node:timers/promises'
import { createRoundtable } from '../app/roundtable.mjs'
import schools from '../app/roundtable-schools.json' with {type:'json'}

const base = {
  meetingId:'11111111-2222-4333-8444-555555555555',
  topic:'假设某地实行工时新规，会怎样影响收入？', materials:'仅供本轮讨论的假设材料',
  query:'', ids:['marx','keynes','neo'], rounds:2, lang:'zh'
}
const route = {provider:'local-mock',model:'test-model'}
const done = {type:'finish',reason:{kind:'stop'}}
const visible = text => ({type:'block-end',index:1,block:{type:'text',text}})
const partial = text => ({type:'text-delta',index:1,text})
const result = tag => '观点-'+tag

// Match DSH's one-shot request and stream shapes. Never open a network connection.
function fixture({respond,ready=true,sources=[],selection=route}={}) {
  const events=[], calls=[], searches=[], probes=[]
  let active=0, peak=0
  const services = {
    agentDefaultModel:{currentSelection:()=>selection},
    llm:{async prepareCall(config) {
      return {config,async *stream(request) {
        const tag=/^\[MARX:([^\]]+)\]/.exec(request.system)?.[1]
        calls.push({tag,request})
        peak=Math.max(peak,++active)
        try {
          await nextTick()
          const chunks=await respond?.(tag,request.signal)
          yield* chunks ?? [visible(result(tag)),done]
        } finally { active-- }
      }}
    }},
    web:{
      async searchReady(provider) {probes.push(provider);return ready},
      async search(request) {searches.push(request);return {sources,truncated:false}}
    }
  }
  const table=createRoundtable({get:key=>services[key]})
  return {
    events, calls, searches, probes, table,
    peak:()=>peak, active:()=>active,
    run:(extra={},signal)=>table.run({...base,...extra},signal,event=>events.push(event))
  }
}

function userData({request}) {
  assert.equal(request.provider,route.provider)
  assert.equal(request.model,route.model)
  assert.equal(request.tools?.length??0,0)
  assert.equal(request.messages.length,1)
  const [message]=request.messages
  assert.equal(message.role,'user')
  assert.equal(message.content.length,1)
  assert.equal(message.content[0].type,'text')
  return JSON.parse(message.content[0].text)
}

test('三席双轮独立开场、共享上轮快照、主持收束，共七次请求且并发上限为二',async()=>{
  const f=fixture()
  assert.deepEqual(f.table.info(),route)
  await f.run()
  assert.equal(f.peak(),2)
  assert.equal(f.active(),0)
  assert.deepEqual(f.probes,[])
  assert.deepEqual(f.searches,[])
  const tags=phase=>base.ids.map(id=>phase+':'+id)
  assert.deepEqual(f.calls.map(c=>c.tag),[...tags('opening'),...tags('reply'),'host'])
  const data=f.calls.map(userData)
  for(const packet of data) {
    assert.ok(!Object.hasOwn(packet,'meetingId'))
    assert.equal(packet.topic,base.topic)
    assert.equal(packet.materials,base.materials)
    assert.deepEqual(packet.sources,[])
    assert.equal(packet.at,data[0].at)
  }
  for(const [i,id] of base.ids.entries()) {
    const school=schools.find(s=>s.id===id)
    assert.ok(f.calls[i].request.system.includes(school.lens))
    assert.deepEqual(data[i],data[0])
    assert.doesNotMatch(JSON.stringify(data[i]),/观点-|openings|replies/)
    assert.equal(data[i+3].ownSchool,school.zh)
    assert.deepEqual(data[i+3].openings,data[6].openings)
    assert.doesNotMatch(JSON.stringify(data[i+3]),/观点-reply|replies/)
  }
  assert.deepEqual(data[6].openings.map(r=>r.text),tags('opening').map(result))
  assert.deepEqual(data[6].replies.map(r=>r.text),tags('reply').map(result))
  assert.equal(f.events.filter(e=>e.type==='turn').length,7)
  assert.equal(f.events.at(-2).phase,'host')
  assert.equal(f.events.at(-1).type,'done')
})

test('单轮英文讨论只查询显式关键词，过滤重复、带凭据和非 HTTPS 链接，所有席位共用来源',async()=>{
  const row={title:'Test bulletin',url:'https://example.org/data',snippet:'Public excerpt',publishedAt:'2026-01-01'}
  const f=fixture({sources:[row,row,{url:'https://example.org/no-excerpt',title:'No excerpt'},{url:'http://example.org/'},{url:'https://user@example.org/'},
    {url:'javascript:void(0)'},{url:'https://example.org:8900/'},{url:'https://example.org/other',summary:'Second excerpt'}]})
  await f.run({query:'  working time  ',rounds:1,lang:'en'})
  assert.deepEqual(f.probes,[undefined])
  assert.deepEqual(f.searches,[{query:'working time',maxResults:5}])
  assert.equal(f.calls.length,4)
  assert.equal(f.calls.at(-1).tag,'host')
  assert.deepEqual(userData(f.calls.at(-1)).replies,[])
  const {sources}=f.events.find(e=>e.type==='sources')
  assert.deepEqual(sources.map(s=>s.url),[row.url,'https://example.org/other'])
  assert.equal(sources[1].snippet,'Second excerpt')
  for(const call of f.calls) {
    assert.deepEqual(userData(call).sources,sources)
    assert.match(call.request.system,/English/)
  }
})

test('只发布完整可见正文，流式增量与成块内容不重复，推理内容不传给其他席位',async()=>{
  const f=fixture({respond:tag=>[
    {type:'reasoning-delta',index:0,text:'HIDDEN'},
    {type:'block-end',index:0,block:{type:'reasoning',text:'HIDDEN'}},
    partial('可见'),partial('回答'),
    ...(tag==='opening:marx'?[]:[visible('可见回答')]),done
  ]})
  await f.run()
  assert.deepEqual(f.events.filter(e=>e.type==='turn').map(e=>e.text),Array(7).fill('可见回答'))
  assert.doesNotMatch(JSON.stringify([f.events,f.calls]),/HIDDEN/)
})

test('无效的输入、重复或未知学派与越界轮次在联网或模型调用前拒绝',async()=>{
  const f=fixture()
  for(const bad of [
    {topic:'   '},{topic:'x'.repeat(1001)},{materials:'x'.repeat(3001)},{query:'x\ny'},
    {ids:['marx']},{ids:['marx','marx']},{ids:['marx','host']},{ids:schools.slice(0,6).map(s=>s.id)},
    {rounds:3},{rounds:'2'},{lang:'other'},{history:[]},{meetingId:'invalid'}
  ]) await assert.rejects(f.run(bad),{code:'INVALID'})
  assert.deepEqual(f.events,[])
  assert.deepEqual(f.probes,[])
  assert.deepEqual(f.calls,[])
})

test('缺少模型或显式联网没有证据时停止，不在未核实状态下继续讨论',async()=>{
  const missing=fixture({selection:null})
  await assert.rejects(missing.run(),{code:'CONFIG'})
  assert.deepEqual(missing.calls,[])
  for(const ready of [false,true]) {
    const f=fixture({ready})
    await assert.rejects(f.run({query:'public query'}),{code:ready?'EMPTY_SEARCH':'SEARCH_CONFIG'})
    assert.equal(f.searches.length,ready?1:0)
    assert.deepEqual(f.calls,[])
    assert.equal(f.events.some(e=>e.type==='done'),false)
  }
})

test('个别席位失败时跳过该席，部分回答和服务商内部错误不进入后续发言',async()=>{
  const f=fixture({respond:tag=>tag==='opening:keynes'?
    [partial('UNPUBLISHED'),{type:'finish',reason:{kind:'error',failure:{code:'UPSTREAM',message:'HIDDEN'}}}]:undefined})
  await f.run()
  assert.deepEqual(f.events.filter(e=>e.type==='failure'),[{type:'failure',phase:'opening',id:'keynes',code:'MODEL'}])
  assert.deepEqual(f.calls.slice(3).map(c=>c.tag),['reply:marx','reply:neo','host'])
  for(const call of f.calls.slice(3)) assert.deepEqual(userData(call).openings.map(x=>x.id),['marx','neo'])
  assert.doesNotMatch(JSON.stringify([f.events,f.calls]),/UNPUBLISHED|HIDDEN/)
  assert.equal(f.events.at(-1).type,'done')
})

test('席位不足、配额错误、主持中断均不宣告完成',async()=>{
  for(const [code,respond] of [
    ['TOO_FEW',tag=>tag==='opening:marx'?undefined:[done]],
    ['QUOTA',()=>{throw Object.assign(new Error('HIDDEN'),{code:'RATE_LIMIT'})}],
    ['HOST',tag=>tag==='host'?[partial('HIDDEN'),{type:'finish',reason:{kind:'max-tokens'}}]:undefined]
  ]) {
    const f=fixture({respond})
    await assert.rejects(f.run(),{code})
    assert.equal(f.events.some(e=>e.type==='done'),false)
    assert.doesNotMatch(JSON.stringify(f.events),/HIDDEN/)
    if(code==='QUOTA') assert.equal(f.calls.length,2)
    if(code==='TOO_FEW') assert.equal(f.calls.length,3)
  }
})

test('同一服务拒绝重复启动，取消时停止新发言，结束后可再次开会',async()=>{
  const controller=new AbortController()
  const f=fixture({respond:()=>{if(!controller.signal.aborted)controller.abort()}})
  const first=f.run({},controller.signal)
  await assert.rejects(f.run(),{code:'BUSY'})
  await assert.rejects(first,{name:'AbortError'})
  assert.equal(f.calls.length,2)
  assert.ok(f.calls.every(call=>call.request.signal.aborted))
  assert.equal(f.events.some(e=>['done','turn','failure'].includes(e.type)),false)
  await nextTick()
  assert.equal(f.active(),0)
  await f.run({rounds:1,ids:['marx','neo']})
  assert.equal(f.events.at(-1).type,'done')
  f.table.close()
  await assert.rejects(f.run(),{name:'AbortError'})
})

test('明确停止只影响本次会议，即使连接仍打开也不安排下一席，提前停止同样生效',async()=>{
  const f=fixture()
  const next={meetingId:'aaaaaaaa-2222-4333-8444-555555555555'}
  const first=f.run()
  await nextTick()
  assert.equal(f.calls.length,2)
  assert.deepEqual(f.table.stop({meetingId:base.meetingId}),{ok:true})
  await assert.rejects(first,{name:'AbortError'})
  await nextTick()
  assert.equal(f.calls.length,2)
  assert.ok(f.calls.every(c=>c.request.signal.aborted))
  await assert.rejects(f.run(),{name:'AbortError'})
  assert.equal(f.calls.length,2)
  const second=f.run({...next,rounds:1})
  f.table.stop({meetingId:base.meetingId})
  await second
  assert.equal(f.calls.length,6)
  assert.equal(f.events.at(-1).type,'done')
  assert.throws(()=>f.table.stop({meetingId:null}),{code:'INVALID'})
})

test('公开关键词可独立预览，开会复用原摘要，改词或伪造预览时不隐式再次计费',async t=>{
  const query='工时调查'
  const f=fixture({sources:[{url:'https://example.org/hours',snippet:'工时数据'}]})
  t.after(()=>f.table.close())
  const {previewId,sources}=await f.table.search({query})
  assert.equal(f.calls.length,0)
  assert.deepEqual(f.table.history({action:'list'}),{items:[]})
  for(const options of [{query:'新词',previewId},{query,previewId:randomUUID()},{query,previewId,engine:'openalex'}])
    await assert.rejects(f.run(options),{code:'PREVIEW_EXPIRED'})
  for(const options of [{query:''},{query:'a\nb'},{query,engine:'unknown'}])
    await assert.rejects(f.table.search(options),{code:'INVALID'})
  await assert.rejects(f.run({query,previewId,sources}),{code:'INVALID'})
  assert.equal(f.calls.length,0)
  await f.run({query,previewId})
  assert.deepEqual(f.searches,[{query,maxResults:5}])
  assert.deepEqual(userData(f.calls[0]).sources,sources)
})

test('同题不同会议隔离，连续追加只参考本场最近一轮，保留历次追问、来源、发言与总结',async t=>{
  let version=1
  const f=fixture({respond:tag=>[visible(version+'-'+tag),done],sources:[{url:'https://example.org/report',snippet:'材料'}]})
  t.after(()=>f.table.close())
  const list=()=>f.table.history({action:'list'}).items
  const open=id=>f.table.history({action:'open',id})
  await f.run({query:'公开资料'})
  const id=list()[0].id
  const first=open(id)
  assert.equal(first.batches[0].turns.length,7)
  await f.run({meetingId:randomUUID(),rounds:1,materials:'另一场保密材料'})
  assert.equal(list().length,2)
  const other=list()[0].id
  assert.notEqual(id,other)
  let after=base.meetingId
  for(version=2;version<=5;version++){
    const before=f.calls.length
    const next={meetingId:randomUUID(),continueId:id,after,focus:'  追问'+version+'  '}
    await f.table.run(next,null,()=>{})
    const calls=f.calls.slice(before)
    assert.deepEqual(calls.map(c=>c.tag),['reply:marx','reply:keynes','reply:neo','host'])
    for(const [i,call] of calls.entries()){
      const packet=userData(call)
      assert.equal(packet.round,version+1)
      assert.equal(packet.focus,'追问'+version)
      assert.equal(packet.previous.focus,version===2?'':'追问'+(version-1))
      assert.deepEqual(packet.sources,first.sources)
      assert.equal(packet.previous.summary,(version-1)+'-host')
      assert.deepEqual(packet.previous.statements.map(x=>x.text),base.ids.map(seat=>(version-1)+'-reply:'+seat))
      assert.doesNotMatch(JSON.stringify(packet),/另一场保密材料|meetingId|continueId|:opening:/)
      if(i<3)assert.equal(packet.replies,undefined)
      else assert.equal(packet.replies.length,3)
    }
    assert.deepEqual(open(id).batches[0],first.batches[0])
    assert.equal(list()[0].rounds,version+1)
    assert.equal(list()[0].id,id)
    await assert.rejects(f.table.run({...next,meetingId:randomUUID()},null,()=>{}),{code:'CONFLICT'})
    after=next.meetingId
  }
  assert.equal(f.searches.length,1)
  assert.equal(open(other).batches.length,1)
  const count=f.calls.length
  for(const bad of [{focus:'x'.repeat(1001)},{history:[]},{ids:base.ids},{materials:'别的材料'}]){
    await assert.rejects(f.table.run({continueId:id,after,meetingId:randomUUID(),focus:'',...bad},null,()=>{}),{code:'INVALID'})
  }
  assert.equal(f.calls.length,count)
  assert.deepEqual(f.table.history({action:'delete',id:other}),{removed:true})
  assert.throws(()=>open(other),{code:'CONFLICT'})
  assert.equal(open(id).batches.length,5)
})

test('停止会保留已完成的发言，运行中不可删除，无发言的追加失败不破坏原记录',async t=>{
  let fail=false
  const f=fixture({respond:()=>fail?[done]:undefined})
  t.after(()=>f.table.close())
  let id
  await assert.rejects(f.table.run(base,null,ev=>{
    if(ev.type==='start')id=ev.id
    if(ev.type==='turn'){
      assert.throws(()=>f.table.history({action:'delete',id}),{code:'BUSY'})
      f.table.stop({meetingId:base.meetingId})
    }
  }),{name:'AbortError'})
  const open=()=>f.table.history({action:'open',id})
  const saved=open()
  assert.equal(saved.batches[0].problem,'STOP')
  assert.equal(saved.batches[0].turns.length,1)
  assert.equal(saved.batches[0].rounds,1)
  const next={continueId:id,after:base.meetingId,meetingId:randomUUID(),focus:''}
  fail=true
  await assert.rejects(f.table.run(next,null,()=>{}),{code:'TOO_FEW'})
  assert.deepEqual(open(),saved)
  fail=false
  await f.table.run({...next,meetingId:randomUUID()},null,()=>{})
  assert.equal(open().batches.length,2)
  assert.equal(open().batches[1].finished,true)
})

test('14 个双语席位都能独立使用各自的研究视角和检验问题',async()=>{
  assert.equal(new Set(schools.map(s=>s.id)).size,14)
  for (const lang of ['zh','en']) {
    for (let i=0;i<schools.length;i+=5) {
      const seats=schools.slice(i,i+5)
      const f=fixture()
      await f.run({ids:seats.map(s=>s.id),rounds:1,lang})
      for (const s of seats) {
        const {request}=f.calls.find(c=>c.tag==='opening:'+s.id)
        for(const k of lang==='en'?['en','lensEn','questionEn']:['zh','lens','question']) {
          assert.ok(s[k].length && request.system.includes(s[k]))
        }
      }
    }
  }
})
