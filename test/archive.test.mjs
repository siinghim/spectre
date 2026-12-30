import { test } from 'node:test'
import assert from 'node:assert/strict'

const root = 'https://www.marxists.org/chinese/'
const marx = root + 'marx/index.htm'
const engels = root + 'engels/index.htm'
const source = root + 'marx/a.htm'
const fixture = '<a HREF="a.htm"><strong>共产党宣言</strong></a>'
const page = html => new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })

async function setup(t, get) {
  let now = 1700000000000
  t.mock.method(Date, 'now', () => (now += 1100))
  const proxy = t.mock.method(globalThis, 'fetch', get)
  // A separate module per case gives each test a fresh per-process cache.
  const api = await import('../app/archive.mjs?case=' + encodeURIComponent(t.name))
  return { ...api, proxy, expire() { now += 31 * 60000 } }
}

test('在线检索只请求固定目录，合并并发，未发现或已过期的链接不可读', async t => {
  const { searchArchive, readArchive, proxy, expire } = await setup(t, async url => {
    if (url === marx) return page(fixture + fixture + [
      'https://foreign.invalid/book.htm', '//foreign.invalid/a.htm', 'javascript:void(0)',
      'https://www.marxists.org.other.invalid/chinese/book.htm', '/chinese/../a.htm',
      '../marx/other.htm', 'x%2fy.htm', 'b.pdf', '/other/doc.htm', 'a.htm?name=123'
    ].map(href => '<a href="' + href + '">共产党宣言伪链接</a>').join('') +
      '<!-- <a href="old.htm">共产党宣言旧版</a> --><script><a href="ad.htm">共产党宣言广告</a></script>')
    if (url === engels) return page("<a href='principles.htm'>共产主义原理</a>")
    if (url === source) return page('<head><title>无关</title></head><script>秘密词</script><p>阶级斗争</p>' +
      [1, 2, 3, 4].map(n => '<p>关于阶级斗争的模拟段落，用于核验原页内容和短引上限 ' + n + '</p>').join(''))
    throw new Error('unexpected')
  })
  await assert.rejects(readArchive(source, '阶级'), /先检索/)
  await assert.rejects(searchArchive('  '), /100/)
  await assert.rejects(searchArchive('测'.repeat(101)), /100/)
  assert.equal(proxy.mock.callCount(), 0)
  const [zh, en] = await Promise.all([searchArchive('《共产党宣言》'), searchArchive('Communist Manifesto')])
  assert.deepEqual(zh.items, [{ title: '共产党宣言', url: source }])
  assert.deepEqual(en.items, zh.items)
  assert.deepEqual((await searchArchive('我的私人检索词')).items, [])
  await assert.rejects(readArchive(root + 'engels/principles.htm', '工人'), /先检索/)
  assert.deepEqual(proxy.mock.calls.map(c => c.arguments[0]), [marx, engels])
  await assert.rejects(readArchive(source + '?x=1', '阶级'), /先检索/)
  const result = await readArchive(source, '阶级')
  assert.equal(result.passages.length, 3)
  assert.equal(result.passages[0].position, 2)
  assert.ok(result.passages.every(row => row.text.length <= 180))
  assert.deepEqual((await readArchive(source, '秘密词')).passages, [])
  assert.equal(proxy.mock.callCount(), 3)
  assert.ok(proxy.mock.calls.every(c => c.arguments[1].redirect === 'error'))
  expire()
  await assert.rejects(readArchive(source, '阶级'), /先检索/)
  assert.equal(proxy.mock.callCount(), 3)
})

test('第一卷用原页章号，标题在链接内，按章检索不会误中第十章', async t => {
  const { searchArchive, proxy } = await setup(t, async () => page(
    '<a href="01.htm">商 品</a><a href="10.htm">相对剩余价值的概念</a>'))
  for (const term of ['第1章', '资本论第一卷第一章', 'Capital Volume I Chapter 1']) {
    assert.deepEqual((await searchArchive(term)).items,
      [{title:'《资本论》第一卷 第一章 商品', url:root+'marx/capital/01.htm'}])
  }
  assert.equal(proxy.mock.callCount(), 1)
})

test('指定卷次只取对应目录，章节按中文版对齐，兼容阿拉伯数字及中英文检索词', async t => {
  const { searchArchive, proxy } = await setup(t, async () => page(
    '<a href="index.htm">返回目录</a><a href=001.htm>恩格斯。序言</a>' +
    '<a href="002.htm">第一章　成本价格和利润……………………………………29—48</a>' +
    '<a href="015.htm">第十四章　流通时间……………………………………276—284</a>'
  ))
  assert.deepEqual((await searchArchive('《资本论》第二卷第14章')).items, [
    { title: '《资本论》第二卷 第十四章 流通时间', url: root + 'marx-engels/24/015.htm' }
  ])
  const first = (await searchArchive('Capital, Volume III, Chapter 1')).items
  assert.deepEqual(first, [{ title: '《资本论》第三卷 第一章 成本价格和利润', url: root + 'marx-engels/25/002.htm' }])
  assert.deepEqual((await searchArchive('资本论第３卷第一章')).items, first)
  assert.equal((await searchArchive('资本论第三卷', 1)).items.length, 1)
  assert.deepEqual(proxy.mock.calls.map(c => c.arguments[0]), [
    root + 'marx-engels/24/index.htm', root + 'marx-engels/25/index.htm'
  ])
})

test('卷号未知时可合并三卷目录，仅查证实际返回的条目', async t => {
  const {searchArchive, readArchive} = await setup(t, async url => {
    if (url.includes('capital/index')) return page('<a href="01.htm">商品</a>')
    if (url.includes('/24/')) return page('<a href="003.htm">第一章 货币资本的循环</a>')
    return page('<a href="002.htm">第一章 成本价格和利润</a><a href="003.htm">第二章 利润率</a>')
  })
  const result = await searchArchive('资本论 利润', 1)
  assert.match(result.scope, /第一卷.*第二卷.*第三卷/)
  assert.equal(result.items.length, 1)
  assert.match(result.note, /只列出前/)
  await assert.rejects(readArchive(root + 'marx-engels/25/003.htm', '利润'), /先检索/)
})

test('部分目录不可用须说明范围，重定向、非网页与超长响应拒绝读取', async t => {
  const { searchArchive, readArchive, proxy } = await setup(t, async url => {
    if (url === marx) return page(fixture)
    throw new Error('private transport details')
  })
  const partial = await searchArchive('宣言')
  assert.equal(partial.items.length, 1)
  assert.match(partial.note, /恩格斯目录读取失败/)
  assert.doesNotMatch(partial.scope, /恩格斯/)
  await assert.rejects(searchArchive('资本论第二卷'), /无法读取中马库/)
  for (const fail of [
    () => Response.redirect('https://example.invalid/'),
    () => new Response('中文正文', { headers: { 'content-type': 'application/pdf' } }),
    () => new Response(new Uint8Array(4194305))
  ]) {
    proxy.mock.mockImplementation(fail)
    await assert.rejects(readArchive(source, '阶级'), /无法读取中马库/)
  }
})
