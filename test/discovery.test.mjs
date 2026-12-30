import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {checkLookup,discover,reserveLookup} from '../app/discovery.mjs'
import {jsonRoute} from '../app/marx-host.mjs'

function isolatedHome(t) {
  const dir=mkdtempSync(join(tmpdir(),'marx-lookup-test-'))
  const old=process.env.DSH_HOME
  process.env.DSH_HOME=dir
  t.after(()=>{
    if (old===undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME=old
    rmSync(dir,{recursive:true,force:true})
  })
  return dir
}

test('只允许已知目录、公开短词和匹配的论文标识链接',()=>{
  const valid={provider:'openlibrary',query:'资本论'}
  for(const arg of [undefined,null,[],{},'bad',{...valid,extra:0},{query:'X'}, {provider:'other',query:'X'},
    ...[false,' ','\u200b','x'.repeat(101),'\ud800','test\ntext','https://other.example/','https://arxiv.org/abs/2402.00159']
      .map(query=>({...valid,query}))]) assert.throws(()=>checkLookup(arg),{code:'INVALID'})
  assert.deepEqual(checkLookup({...valid,query:' 资本论 '}),valid)
  for(const arg of [{provider:'arxiv',query:'https://arxiv.org/abs/2402.00159'},
    {provider:'crossref',query:'https://doi.org/10.7554/eLife.32822'}]) assert.deepEqual(checkLookup(arg),arg)
})

test('同一目录的并发和冷却时间跨连接生效，各目录互不阻塞',t=>{
  const dir=isolatedHome(t)
  const done=reserveLookup(dir,'arxiv')
  try {
    assert.throws(()=>reserveLookup(dir,'arxiv'),{code:'BUSY'})
    reserveLookup(dir,'gutenberg')()
  } finally {done()}
  assert.throws(()=>reserveLookup(dir,'arxiv'),{code:'BUSY'})
  assert.throws(()=>reserveLookup(dir,'other'),{code:'INVALID'})
})

test('合并相同查询，限流库不记录检索词和返回题名', async t=>{
  const dir=isolatedHome(t)
  const query='sample-query-only-938247'
  const title='sample-result-123456'
  const fetch=t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(new URL(url).searchParams.get('q'),query)
    return Response.json({docs:[{key:'/works/OL100W',title}]})
  })
  const lookup=()=>discover({provider:'openlibrary',query})
  const [a,b]=await Promise.all([lookup(),lookup()])
  assert.equal(a.items[0].title,title)
  assert.match(a.scope,/首版年/)
  assert.deepEqual(a,b)
  assert.equal(fetch.mock.callCount(),1)
  await assert.rejects(lookup(),{code:'BUSY'})
  for(const file of readdirSync(dir)) {
    const bytes=readFileSync(join(dir,file))
    for(const term of [query,title])assert.equal(bytes.includes(term),false)
  }
})

test('桌面检索接口区分无效输入、上游异常和频率限制',async t=>{
  isolatedHome(t)
  const route=jsonRoute('/marx/lookup',discover)
  const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('upstream details')})
  const send=async data=>{
    let status,body
    const host='127.0.0.1:23456'
    await route.handler({method:'POST',headers:{host,origin:'http://'+host,'x-marx-client':'1','content-type':'application/json'},
      async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(data))}},
      {writeHead(code,headers){status=code;assert.equal(headers['Cache-Control'],'no-store')},end(raw){body=JSON.parse(raw)}},
      {principal:{kind:'owner'}})
    return [status,body]
  }
  assert.deepEqual(await send({query:'test'}),[400,{error:'INVALID'}])
  const arg={query:'socialism',provider:'gutenberg'}
  assert.deepEqual(await send(arg),[503,{error:'OFFLINE'}])
  assert.deepEqual(await send(arg),[429,{error:'BUSY'}])
  assert.equal(fetch.mock.callCount(),1)
})
