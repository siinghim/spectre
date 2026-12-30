import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findBooks, classics } from '../app/books25.mjs'

let stamp = 1800000000000
function mock(t, handler) {
  stamp+=61000
  t.mock.method(Date,'now',()=>stamp)
  return t.mock.method(globalThis,'fetch',handler)
}
const work = {key:'/works/OL20186973W', title:'Shadow Libraries', first_publish_year:2018, author_name:['Joe Karaganis']}
const atom = body=>new Response('<feed xmlns="http://www.w3.org/2005/Atom">'+body+'</feed>',{headers:{'Content-Type':'application/atom+xml; charset=utf-8'}})

test('英文经典的推荐入口只指向古登堡作品详情页',()=>{
  assert.equal(classics.length,7)
  assert.equal(new Set(classics.map(row=>row.url)).size,7)
  for(const row of classics) {
    assert.match(row.url,/^https:\/\/www\.gutenberg\.org\/ebooks\/[1-9]\d+$/)
    assert.ok(row.title && row.titleEn && row.author)
  }
})

test('Open Library 区分 ISBN 查询和作品首版年，过滤外部链接并合并与缓存查询',async t=>{
  const request=mock(t,()=>Response.json({docs:[{...work,key:'//example.org/OL1W'},work]}))
  const p=findBooks('openlibrary','ISBN-13: 978-0-262-53501-4')
  const pair=await Promise.all([p,findBooks('openlibrary','9780262535014')])
  assert.deepEqual(pair[0],pair[1])
  assert.equal(pair[0].length,1)
  assert.deepEqual(pair[0][0],{title:'Shadow Libraries',authors:['Joe Karaganis'],year:2018,isbn:'9780262535014',url:'https://openlibrary.org/works/OL20186973W'})
  pair[0][0].authors.pop()
  assert.deepEqual(await findBooks('openlibrary','9780262535014'),pair[1])
  assert.equal(request.mock.callCount(),1)
  const [target,opts]=request.mock.calls[0].arguments
  const url=new URL(target)
  assert.equal(url.origin+url.pathname,'https://openlibrary.org/search.json')
  assert.equal(url.searchParams.get('q'),'isbn:9780262535014')
  assert.equal(opts.redirect,'error')
  assert.equal(opts.credentials,'omit')
  stamp+=601000
  await findBooks('openlibrary','9780262535014')
  assert.equal(request.mock.callCount(),2)
})

test('古登堡 OPDS 仅接受图书编号，过滤导航、下载和伪造链接，不把更新时间当作首版年',async t=>{
  const request=mock(t,()=>atom(
    '<entry><id>https://www.gutenberg.org/ebooks/authors/search.opds/?query=Marx</id><title>Authors</title></entry>'+
    '<entry><id>https://www.gutenberg.org.evil/ebooks/60.opds</id><title>Bad</title></entry>'+
    '<entry><id>https://www.gutenberg.org/ebooks/61.opds</id><title>A &amp; &#x42;</title><updated>2024</updated>'+
    '<content type="text">Karl Marx and Friedrich Engels</content><link href="https://example.org/file.epub"/></entry>'))
  const items=await findBooks('gutenberg','马克思 &query=x')
  assert.deepEqual(items,[{title:'A & B',authors:['Karl Marx','Friedrich Engels'],year:null,url:'https://www.gutenberg.org/ebooks/61'}])
  const url=new URL(request.mock.calls[0].arguments[0])
  assert.equal(url.origin+url.pathname,'https://www.gutenberg.org/ebooks/search.opds/')
  assert.deepEqual([...url.searchParams],[['query','马克思 &query=x']])
})

test('目录拒绝非法请求、超大响应和错误内容类型，区分正常空结果',async t=>{
  const replies=[new Response('not json'), Response.json({docs:[],long:'a'.repeat(530000)}),
    Response.json({docs:[]}), atom('<!DOCTYPE doc>'),atom('')]
  const request=mock(t,()=>replies.shift())
  for(const [provider,term] of [['x','books'],['openlibrary','  '],['gutenberg','x'.repeat(101)],['openlibrary',[]],['gutenberg','a\nb']]) {
    await assert.rejects(findBooks(provider,term),{code:'INVALID'})
  }
  assert.equal(request.mock.callCount(),0)
  await assert.rejects(findBooks('openlibrary','retry'),{code:'OFFLINE'})
  stamp+=1500
  await assert.rejects(findBooks('openlibrary','retry'),{code:'OFFLINE'})
  stamp+=1500
  assert.deepEqual(await findBooks('openlibrary','retry'),[])
  await assert.rejects(findBooks('gutenberg','retry'),{code:'OFFLINE'})
  stamp+=1500
  assert.deepEqual(await findBooks('gutenberg','retry'),[])
})

test('按服务限制请求频率、响应条数与每分钟总次数',async t=>{
  const request=mock(t,()=>Response.json({docs:Array.from({length:12},(_,i)=>({...work,key:'OL'+(i+1)+'W'}))}))
  for(let i=0;i<6;i++){
    const items=await findBooks('openlibrary','limit '+i)
    assert.equal(items.length,6)
    assert.equal(items[0].url,'https://openlibrary.org/works/OL1W')
    await assert.rejects(findBooks('openlibrary','too soon'),{code:'OFFLINE'})
    stamp+=1500
  }
  await assert.rejects(findBooks('openlibrary','limit 7'),{code:'OFFLINE'})
  assert.equal(request.mock.callCount(),6)
})
