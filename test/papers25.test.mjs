import assert from 'node:assert/strict'
import { test } from 'node:test'

// New module-local timers and result caches for each isolated fixture.
let counter=0
const fresh=async()=> (await import('../app/papers25.mjs?fixture='+(++counter))).findPapers
const article={title:['Capital &amp; labour'],DOI:'10.7554/eLife.32822',type:'journal-article',
  URL:'https://example.invalid/untrusted',author:[{given:'Ada',family:'Test'},{name:'Team'}],
  'container-title':['Example journal'],published:{'date-parts':[[2018,3]]}}
const entry=(id='2402.00159v2')=>'<entry><id>http://arxiv.org/abs/'+id+'</id><title>Books &amp; data</title>'+
  '<author><name>Author &#65;</name></author><published>2024-02-01T12:00:00Z</published>'+
  '<arxiv:doi>10.4000/ABC</arxiv:doi><link href="https://example.invalid/not-the-record"/></entry>'
const xml=text=>new Response(text,{headers:{'content-type':'application/atom+xml; charset=utf-8'}})
const feed=(rows,count=1)=>xml('<feed xmlns="http://www.w3.org/2005/Atom"><opensearch:totalResults>'+count+
  '</opensearch:totalResults>'+rows+'</feed>')
const work=r=>Response.json({status:'ok','message-type':'work',message:r})
const works=rows=>Response.json({status:'ok','message-type':'work-list',message:{items:rows}})

test('arXiv 固定短语、并发合并、缓存隔离，返回原始预印本记录',async t=>{
  const find=await fresh()
  const get=t.mock.method(globalThis,'fetch',(url,opts)=>{
    const target=new URL(url)
    assert.equal(target.origin,'https://export.arxiv.org')
    assert.equal(target.searchParams.get('search_query'),'all:"political economy &sortOrder=test"')
    assert.equal(target.searchParams.has('sortOrder'),false)
    assert.equal(opts.redirect,'error')
    assert.equal(opts.credentials,'omit')
    return feed(entry())
  })
  const args=['arxiv','political economy &sortOrder=test']
  const [a,b]=await Promise.all([find(...args),find(...args)])
  assert.deepEqual(a,[{title:'Books & data',authors:['Author A'],year:2024,url:'https://arxiv.org/abs/2402.00159v2',doi:'10.4000/ABC'}])
  a[0].title='modified'
  assert.deepEqual(await find(...args),b)
  assert.equal(get.mock.callCount(),1)
})

test('arXiv 编号查询、空结果、错误编号和非法 XML 分开处理',async t=>{
  const get=t.mock.method(globalThis,'fetch',url=>{
    assert.equal(new URL(url).searchParams.get('id_list'),'2402.00159')
    return feed(entry())
  })
  assert.equal((await (await fresh())('arxiv','arXiv:2402.00159')).length,1)
  get.mock.mockImplementation(()=>feed('',0))
  assert.deepEqual(await (await fresh())('arxiv','No matches'),[])
  for(const response of [feed(entry('2402.00158v1')),feed(entry('abc/../../evil')),feed(''),xml('<!DOCTYPE foo>'),new Response('<html>')]){
    get.mock.mockImplementation(()=>response)
    await assert.rejects((await fresh())('arxiv','2402.00159'),{code:'OFFLINE'})
  }
})

test('Crossref 仅返回期刊论文，去重并忽略外部 URL、重复和不可信 DOI 路径',async t=>{
  const find=await fresh()
  t.mock.method(globalThis,'fetch',url=>{
    const target=new URL(url)
    assert.equal(target.origin,'https://api.crossref.org')
    assert.equal(target.searchParams.get('filter'),'type:journal-article')
    assert.equal(target.searchParams.get('query.bibliographic'),'income &filter=type:book')
    return works([article,article,{...article,type:'book',DOI:'10.1111/book'},{...article,DOI:'10.1111/../../evil'}])
  })
  assert.deepEqual(await find('crossref','income &filter=type:book'),[
    {title:'Capital & labour',doi:article.DOI,authors:['Ada Test','Team'],year:2018,url:'https://doi.org/'+article.DOI,venue:'Example journal'}])
})

test('Crossref 精确 DOI 验证身份和类别，查无记录不等于接口故障',async t=>{
  const get=t.mock.method(globalThis,'fetch',url=>{
    assert.equal(url,'https://api.crossref.org/works/'+article.DOI)
    return work(article)
  })
  const find=await fresh()
  for(const prefix of ['','doi:','https://doi.org/']) assert.equal((await find('crossref',prefix+article.DOI))[0].doi,article.DOI)
  assert.equal(get.mock.callCount(),1)
  get.mock.mockImplementation(()=>work({...article,DOI:'10.1111/other'}))
  await assert.rejects((await fresh())('crossref',article.DOI),{code:'OFFLINE'})
  get.mock.mockImplementation(()=>work({...article,type:'book'}))
  assert.deepEqual(await (await fresh())('crossref',article.DOI),[])
  get.mock.mockImplementation(()=>new Response(null,{status:404}))
  assert.deepEqual(await (await fresh())('crossref',article.DOI),[])
})

test('本地拒绝非法参数，过载时尊重 Retry-After，超限响应不解析',async t=>{
  const find=await fresh()
  const get=t.mock.method(globalThis,'fetch',()=>new Response(null,{status:429,headers:{'Retry-After':'60'}}))
  for(const [provider,input] of [['arxiv','" AND cat:abc'],['__proto__','x'],['arxiv',' '],['arxiv',{}],
    ['crossref','doi:10.1234/../test'],['crossref','a'.repeat(101)],['crossref','doi:10.1234/a?query=oops']]){
    await assert.rejects(find(provider,input),{code:'INVALID'})
  }
  assert.equal(get.mock.callCount(),0)
  await assert.rejects(find('crossref','test'),{code:'OFFLINE'})
  await assert.rejects(find('crossref','test'),{code:'OFFLINE'})
  assert.equal(get.mock.callCount(),1)
  get.mock.mockImplementation(()=>works([{...article,other:'a'.repeat(790000)}]))
  await assert.rejects((await fresh())('crossref','test'),{code:'OFFLINE'})
})
