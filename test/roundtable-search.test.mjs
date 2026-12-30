import assert from 'node:assert/strict'
import { existsSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { searchRoundtable } from '../app/roundtable-search.mjs'

const context = web => ({get:key=>key==='web'?web:undefined})
const terms = {query:'  外卖骑手  ',provider:'deepseek-account',topic:'PRIVATE',materials:'PRIVATE'}
const research = {...terms,engine:'openalex'}

test('实际 DSH 路由选择器使用独立搜索服务，并尊重用户显式指定的提供方',async t=>{
  let WebRuntime
  try {
    const regular=new URL('../node_modules/@deepseek-ai/dsh/lib/bin.js',import.meta.url)
    const cli=realpathSync(existsSync(regular)?regular:new URL('../.runtime/node_modules/@deepseek-ai/dsh/lib/bin.js',import.meta.url))
    WebRuntime=createRequire(cli)('@deepseek-ai/dsh-web').WebRuntime
  } catch (error) {
    if (!['ENOENT','MODULE_NOT_FOUND','ERR_PACKAGE_PATH_NOT_EXPORTED'].includes(error.code)) throw error
    return t.skip('未找到 DSH 网页搜索服务')
  }
  // Exercise DSH's own route selection with fake providers, no credentials or network.
  let configured
  const web=Object.create(WebRuntime.prototype)
  web.config={searchProvider:{get:()=>configured}}
  web.searchProviders=new Map(['deepseek-official','deepseek-search-api'].map(id=>[id,{
    id,available:()=>true,ready:()=>true,search:()=>({sources:[{url:'https://example.org/',snippet:id}]})
  }]))
  const engine=async()=> (await searchRoundtable(context(web),terms))[0].snippet
  assert.equal(web.selectSearchProvider(terms.provider).id,'deepseek-official')
  assert.equal(await engine(),'deepseek-search-api')
  configured='deepseek-official'
  assert.equal(await engine(),configured)
  configured='missing'
  await assert.rejects(engine(),{code:'SEARCH_CONFIG'})
})

test('独立网页检索在就绪检查与执行时都不传对话路由，只提交明确关键词',async()=>{
  const probes=[], requests=[]
  const ctx=context({
    searchReady(...args) {probes.push(args);return true},
    async search(request,signal) {
      assert.ok(signal instanceof AbortSignal)
      requests.push(request)
      return {sources:Array.from({length:8},(_,i)=>({
        url:'https://example.org/'+i,summary:'excerpt\n'+i,title:'title',publishedAt:'2026-01-01'
      }))}
    }
  })
  const rows=await searchRoundtable(ctx,terms)
  assert.deepEqual(probes,[[]])
  assert.deepEqual(requests,[{query:'外卖骑手',maxResults:5}])
  assert.equal(rows.length,5)
  assert.deepEqual(rows[0],{no:1,url:'https://example.org/0',title:'title',snippet:'excerpt 0',date:'2026-01-01'})
})

test('区分网页搜索配置、凭据、限额、超时和空结果，不泄露错误或改投其他服务',async t=>{
  const network=t.mock.method(globalThis,'fetch',()=>{throw Error('unexpected network')})
  const fail=(code,message='')=>{throw Object.assign(Error(message+' PRIVATE'),{code})}
  for (const [web,code] of [
    [undefined,'SEARCH_CONFIG'],[{searchReady:()=>false},'SEARCH_CONFIG'],
    [{search:()=>fail('WEB_PROVIDER_CREDENTIAL_MISSING')},'SEARCH_CONFIG'],
    [{search:()=>fail('WEB_PROVIDER_CONFIGURED_MISSING')},'SEARCH_CONFIG'],
    [{search:()=>fail('WEB_PROVIDER_ERROR','DeepSeek API error (HTTP 401)')},'SEARCH_CONFIG'],
    [{search:()=>fail('WEB_PROVIDER_ERROR','DeepSeek API error (HTTP 429)')},'SEARCH_QUOTA'],
    [{search:()=>{throw new DOMException('PRIVATE','TimeoutError')}},'SEARCH_TIMEOUT'],
    [{search:()=>fail('WEB_PROVIDER_ERROR')},'SEARCH'],
    [{search:()=>({sources:[{url:'http://example.com',snippet:'PRIVATE'}]})},'EMPTY_SEARCH']
  ]) {
    const ctx=context(web && {searchReady:()=>true,...web})
    await assert.rejects(searchRoundtable(ctx,terms),{code,message:'Roundtable search unavailable'})
  }
  assert.equal(network.mock.callCount(),0)
})

test('OpenAlex 只请求固定端点，按位置恢复有限摘要，筛掉伪造链接与无摘要记录',async t=>{
  const work={id:'https://openalex.org/W1234',title:'劳动关系',publication_date:'2026-01-01',
    abstract_inverted_index:{work:[1,3],hours:[2],study:[0],invalid:[-1,300000000,0.5]}}
  const network=t.mock.method(globalThis,'fetch',async()=>Response.json({results:[
    work,{...work,doi:'https://doi.org/10.1234/abc'},work,
    {...work,id:'https://openalex.org.example.org/W1234',doi:'https://example.org/10.12/x'},
    {...work,id:'https://openalex.org/W456',abstract_inverted_index:null}
  ]}))
  const rows=await searchRoundtable(null,{...research,query:'工时 &api_key=123'})
  assert.equal(network.mock.callCount(),1)
  const [url,options]=network.mock.calls[0].arguments
  assert.equal(url.origin+url.pathname,'https://api.openalex.org/works')
  assert.equal(url.searchParams.get('search'),'工时 &api_key=123')
  assert.equal(url.searchParams.has('api_key'),false)
  assert.doesNotMatch(url.href,/PRIVATE/)
  assert.equal(options.redirect,'error')
  assert.equal(options.credentials,'omit')
  assert.deepEqual(options.headers,{Accept:'application/json'})
  assert.deepEqual(rows.map(row=>row.url),[work.id,'https://doi.org/10.1234/abc'])
  assert.equal(rows[0].snippet,'study work hours work')
  assert.equal(rows[0].date,work.publication_date)
})

test('公开服务限流、空记录和异常响应分别处理，拒绝超长或非 JSON 数据',async t=>{
  let response
  t.mock.method(globalThis,'fetch',async()=>response)
  for (const [reply,code] of [
    [new Response('PRIVATE',{status:429}),'SEARCH_QUOTA'],
    [new Response('PRIVATE',{status:502}),'SEARCH'],
    [new Response('{"results":[]}'),'SEARCH'],
    [Response.json({results:[]}), 'EMPTY_SEARCH'],
    [Response.json({results:[],padding:'x'.repeat(256*1024)}), 'SEARCH'],
    [Response.json({error:'PRIVATE'}),'SEARCH']
  ]) {
    response=reply
    await assert.rejects(searchRoundtable(null,research),{code,message:'Roundtable search unavailable'})
  }
})

test('非法关键词或来源不外发，取消时阻止搜索或丢弃迟到的结果',async t=>{
  const cancel=new AbortController()
  const network=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected network')})
  for (const invalid of [{query:' '},{query:'a\nb'},{query:'x'.repeat(121)},{engine:'unknown'}]) {
    await assert.rejects(searchRoundtable(null,{...research,...invalid}),{code:'INVALID'})
  }
  const ctx=context({searchReady:()=>true,search(){cancel.abort();return {sources:[]}}})
  await assert.rejects(searchRoundtable(ctx,terms,cancel.signal),{name:'AbortError'})
  await assert.rejects(searchRoundtable(null,research,cancel.signal),{name:'AbortError'})
  assert.equal(network.mock.callCount(),0)
})

test('即使凭据检查仍在等待，取消预览也能及时释放检索',async()=>{
  const cancel=new AbortController()
  const ctx=context({searchReady:()=>new Promise(()=>{}),search:()=>assert.fail('unexpected request')})
  const pending=searchRoundtable(ctx,terms,cancel.signal)
  cancel.abort()
  await assert.rejects(pending,{name:'AbortError'})
})
