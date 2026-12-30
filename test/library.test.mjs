import { test } from 'node:test'
import assert from 'node:assert/strict'
import { catalog, search, passages } from '../app/library.mjs'

test('第一卷各章可按序号、中文章名和编号找到，不误认第二卷', () => {
  const chapters = catalog.filter(item => item.id.startsWith('capital-'))
  assert.equal(chapters.length, 25)
  assert.equal(new Set(catalog.map(r=>r.url)).size,catalog.length)
  for (const [i, entry] of chapters.entries()) {
    const tag = 'capital-' + String(i + 1).padStart(2, '0')
    assert.equal(entry.id, tag)
    assert.equal(search('请精读《资本论》第一卷第' + (i+1) + '章。')[0].id, tag)
    assert.equal(search(entry.section.split('　')[0])[0].id, tag)
    assert.equal(search(tag)[0].id, tag)
  }
  assert.deepEqual(search('《资本论》第二卷第七章'), [])
  assert.equal(search('工人出售的是什么？')[0].id, 'capital-04')
})

test('目录、同义词和日常提问均可检索，未命中不臆测', () => {
  assert.equal(search('', 2).length, 2)
  for (const [query, expected] of [
    ['什么是剩余价值？', 'capital-07'],
    ['工资按时付清还存在剥削吗？', 'capital-07'],
    ['《资本论》第七章', 'capital-07'],
    ['资本论第7章', 'capital-07'],
    ['为什么要996？', 'capital-08'],
    ['骑手每单拿多少钱？', 'capital-19'],
    ['为什么最近一直在涨薪？', 'capital-17'],
    ['马克思主义入门', 'principles']
  ]) assert.equal(search(query, 1)[0]?.id, expected, query)
  assert.deepEqual(search('明天的天气如何'), [])
  assert.deepEqual(search('资本论第99章'), [])
})

test('不会向外部发送访问者的文字，未知 ID 和任意网址均拒绝', async t => {
  const fake = t.mock.method(globalThis, 'fetch', () => { throw new Error('不应发出请求') })
  assert.throws(() => { catalog[0].url = 'https://example.invalid' })
  await assert.rejects(passages('https://www.marxists.org/chinese/unknown.htm'), /编号无效/)
  await assert.rejects(passages('__proto__'), /编号无效/)
  await assert.rejects(passages('capital-07', '字'.repeat(101)), /100/)
  assert.equal(fake.mock.callCount(), 0)
})

test('并发合并及缓存，去掉网页噪音，保留短连续原文和段序', async t => {
  const html = [
    '<head><title>网页标题</title></head><nav>菜单</nav><script>脚本</script>',
    '<style>样式</style><!-- 注释 --><p>小标题</p>',
    '<p>面包厂每天付给工人&nbsp;&#x32;00 元，能否计算<b>剩余价值</b>？</p>',
    '<p>' + '正文'.repeat(170) + '剩余价值。</p>'
  ].join('')
  const fake = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, catalog.find(r => r.id === 'capital-07').url)
    assert.equal(options.redirect, 'error')
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
  })
  const [one, two] = await Promise.all([
    passages('capital-07', '剩余价值', 1), passages('capital-07', '剩余价值')
  ])
  assert.deepEqual(one.passages, [{ text: '面包厂每天付给工人 200 元，能否计算剩余价值？', position: 2 }])
  assert.equal(two.passages.length, 2)
  assert.ok(two.passages[1].text.length <= 180 && two.passages[1].text.endsWith('剩余价值。'))
  for (const word of ['不存在', '网页标题', '脚本', '样式', '菜单', '注释']) {
    assert.deepEqual((await passages('capital-07', word)).passages, [])
  }
  assert.equal(fake.mock.callCount(), 1)
})

test('兼容 GB2312/GBK 编码的文库页面', async t => {
  const bytes = Buffer.from('3c703ed6d0cec4b2e2cad43c2f703e', 'hex')
  t.mock.method(globalThis, 'fetch', async () =>
    new Response(bytes, { headers: { 'content-type': 'text/html; charset=gb2312' } }))
  const result = await passages('wages', '中文')
  assert.equal(result.passages[0].text, '中文测试')
})

test('错误、跳转及超大响应不冒充原文', async t => {
  const fake = t.mock.method(globalThis, 'fetch', async () => Response.redirect('https://example.invalid/'))
  await assert.rejects(passages('capital-08'), /HTTP 302/)
  fake.mock.mockImplementation(async () => new Response(new Uint8Array(4 * 1024 * 1024 + 1)))
  await assert.rejects(passages('capital-08'), /过大/)
  fake.mock.mockImplementation(async () => { throw new Error('internal connection details') })
  await assert.rejects(passages('capital-08'), /连接失败/)
})
