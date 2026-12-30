import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findSources, readSource, searchSources, sources } from '../app/research.mjs'

const ids = rows => rows.map(row => row.id)
const html = body => new Response(body, {headers:{'content-type':'text/html; charset=utf-8'}})
const noNetwork = t => t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected network request'))

test('国际书目与本地 JSON 一致，条目只读，数据导航不提供正文关键词', () => {
  const file = new URL('../app/catalog/international.json', import.meta.url)
  assert.deepEqual(sources, JSON.parse(readFileSync(file, 'utf8')))
  assert.ok(Object.isFrozen(sources))
  assert.equal(new Set(ids(sources)).size, sources.length)
  assert.equal(new Set(sources.map(s => s.url)).size, sources.length)
  for (const s of sources) {
    assert.ok(Object.isFrozen(s))
    assert.match(s.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    assert.match(s.url, /^https:\/\//)
    assert.ok(['zh','en'].includes(s.lang))
    assert.ok(['original','study','research','data'].includes(s.kind))
    for (const field of ['site','title','titleEn','tags']) assert.ok(s[field].trim(), s.id)
    assert.equal(s.keyword.trim() === '', s.kind === 'data', s.id)
  }
})

test('《资本论》中英文版按章名配对，剩余价值率和工作日分别核对两种章号', () => {
  for (const [topic, cn, en, cnNumber] of [
    ['商品','01','01','第一章'], ['剩余价值率','07','09','第七章'], ['工作日','08','10','第八章']
  ]) {
    const pair = searchSources(topic).items.filter(s => s.site === 'MIA' && s.title.includes(topic))
    const zh = pair.find(s => s.lang === 'zh')
    const eng = pair.find(s => s.lang === 'en')
    assert.equal(zh.url, 'https://www.marxists.org/chinese/marx/capital/' + cn + '.htm')
    assert.equal(eng.url, 'https://www.marxists.org/archive/marx/works/1867-c1/ch' + en + '.htm')
    assert.ok(zh.title.includes(cnNumber) && eng.title.includes(cnNumber))
    assert.ok(eng.titleEn.includes('Chapter ' + Number(en) + ' '))
    assert.equal(zh.kind, 'original')
    assert.equal(eng.kind, 'original')
  }
  for (const term of ['产业政策','雇主如何行使权力']) {
    const pair = searchSources(term).items.slice(0, 2)
    assert.deepEqual(pair.map(s => s.lang).sort(), ['en','zh'])
    assert.equal(pair[0].titleEn, pair[1].titleEn)
  }
})

test('离线目录能查到价值论争鸣两方，识别英美拼写，空检索返回全部书目', t => {
  const fetch = noNetwork(t)
  const hits = searchSources('劳动价值论 争论').items.slice(0, 2)
  assert.deepEqual(ids(hits).sort(), ['harvey-value','roberts-harvey-value'])
  assert.ok(hits.every(s => s.kind === 'research' && !('tags' in s)))
  assert.equal(searchSources('HARVEY roberts debate').items[0].id, 'roberts-harvey-value')
  assert.deepEqual(ids(searchSources('labor contract').items), ids(findSources(sources, 'labour contract')))
  assert.equal(searchSources('labor contract').items[0].id, 'rocca-labour-contract')
  assert.deepEqual(ids(searchSources('').items), ids(sources))
  assert.deepEqual(searchSources('zzznosuchkeyword').items, [])
  for (const q of [null, {}, '词'.repeat(101)]) assert.throws(() => searchSources(q))
  assert.equal(fetch.mock.callCount(), 0)
})

test('用户网址、未知编号、数据导航及非法关键词在发起请求前被拒绝', async t => {
  const fetch = noNetwork(t)
  const data = sources.filter(s => s.kind === 'data')
  assert.ok(data.length >= 3)
  for (const id of [...ids(data), sources[0].url, 'https://example.invalid/', 'unknown', {url:sources[0].url}]) {
    await assert.rejects(readSource(id, 'value'))
  }
  for (const q of [null, {}, '', '  ', 'a'.repeat(101)]) await assert.rejects(readSource('harvey-value', q))
  assert.equal(fetch.mock.callCount(), 0)
})

test('按编号只读固定网址，在本地匹配正文，排除脚本、目录、短行和重复片段', async t => {
  const filler = 'A longer passage allows us to check that the excerpt stays near the match. '.repeat(4)
  const first = '<p>' + filler + 'First example of use&nbsp;value in context. ' + filler + '</p>'
  const page = [
    '<script>ignore this hidden use value ' + filler + '</script>',
    '<nav>misleading use value ' + filler + '</nav>',
    '<p>Section 1 - use value ' + filler + '</p>',
    '<p>use value</p>', first, first,
    '<p>Second example of use <em>value</em> in context. ' + filler + '</p>',
    '<p>Third example of use value in context. ' + filler + '</p>'
  ].join('\n')
  const fetch = t.mock.method(globalThis, 'fetch', () => html(page))
  const [hit, miss] = await Promise.all([
    readSource('marx-commodity-en', ' USE   VALUE '),
    readSource('marx-commodity-en', 'hidden')
  ])
  assert.equal(fetch.mock.callCount(), 1)
  const [url, options] = fetch.mock.calls[0].arguments
  assert.equal(url, 'https://www.marxists.org/archive/marx/works/1867-c1/ch01.htm')
  assert.equal(options.method ?? 'GET', 'GET')
  assert.equal(options.body, undefined)
  assert.equal(options.credentials, 'omit')
  assert.equal(options.redirect, 'error')
  assert.doesNotMatch(JSON.stringify(options.headers), /hidden|USE\s+VALUE/i)
  assert.equal(hit.url, url)
  assert.equal(hit.id, 'marx-commodity-en')
  assert.ok(Number.isFinite(Date.parse(hit.checkedAt)))
  assert.deepEqual(hit.passages.map(p => p.position), [3,5])
  assert.match(hit.passages[0].text, /First example of use value/)
  assert.match(hit.passages[1].text, /Second example of use value/)
  assert.ok(hit.passages.every(p => p.text.length <= 180))
  assert.deepEqual(miss.passages, [])
  assert.ok(miss.note)
})

test('中文正文命中后保留清理后的段落序号，标题不会冒充引文', async t => {
  const text = '课堂练习把工人的一天分成必要劳动时间和剩余劳动时间，再比较二者的比例。'
  t.mock.method(globalThis, 'fetch', () => html('<h1>第七章 剩余劳动' + text + '</h1><p>' + text + '</p>'))
  const result = await readSource('marx-surplus-rate-zh', '剩余劳动')
  assert.deepEqual(result.passages, [{position:2, text}])
})

test('重定向、错误格式、超限网页和网络失败不返回引文，后续可重试', async t => {
  const fetch = noNetwork(t)
  const read = () => readSource('harvey-value', 'Ricardo')
  for (const respond of [
    () => Response.redirect('https://example.invalid/'),
    () => Response.json({text:'Ricardo'}),
    () => html('x'.repeat(2 * 1024 * 1024 + 1)),
    () => { throw new Error('private connection details') }
  ]) {
    fetch.mock.mockImplementation(respond)
    await assert.rejects(read(), {code:'OFFLINE'})
  }
  fetch.mock.mockImplementation(() => html('<p>This example compares Ricardo with Marx on capital accumulation and value.</p>'))
  assert.equal((await read()).passages.length, 1)
})
