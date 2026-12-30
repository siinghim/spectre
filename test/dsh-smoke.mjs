// node --test test/dsh-smoke.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { importCorpus } from '../app/corpus.mjs'

test('DSH MCP SDK 自动协商、书目与原页检索、经济数据和离线段落读取', { timeout: 20000 }, async t => {
  let sdk
  try {
    const regular = new URL('../node_modules/@deepseek-ai/dsh/lib/bin.js', import.meta.url)
    const cli = realpathSync(existsSync(regular) ? regular : new URL('../.runtime/node_modules/@deepseek-ai/dsh/lib/bin.js', import.meta.url))
    sdk = createRequire(createRequire(cli).resolve('@deepseek-ai/dsh-mcp-client'))
    sdk.resolve('@modelcontextprotocol/client/stdio')
  } catch (error) {
    if (!['ENOENT', 'MODULE_NOT_FOUND', 'ERR_PACKAGE_PATH_NOT_EXPORTED'].includes(error.code)) throw error
    return t.skip('未找到 DSH MCP 客户端')
  }
  const { Client } = sdk('@modelcontextprotocol/client')
  const { StdioClientTransport } = sdk('@modelcontextprotocol/client/stdio')
  const client = new Client({ name: 'dsh-mcp-client', version: '0.0.1' }, {
    capabilities: {}, versionNegotiation: { mode: 'auto' }
  })
  const dir = mkdtempSync(join(tmpdir(), 'marx-dsh-'))
  t.after(async () => {
    try { await client.close() }
    finally { rmSync(dir, { recursive: true, force: true }) }
  })
  const url = 'https://www.marxists.org/chinese/marx/capital/14.htm'
  await importCorpus([{
    doc_id: 'a'.repeat(32), title: '第十四章', url,
    text: '此段为本地检索测试而写，专门讨论教员是否属于生产工人的问题。'
  }, {
    doc_id: 'b'.repeat(32), title: '第二十二章', url: 'https://www.marxists.org/chinese/marx/capital/22.htm',
    text: '这段合成测试材料包含竞争一词，供检查政治经济学分析的文献定位。'
  }], dir)
  // Simulate only public HTML and WDI responses. The MCP server and SDK are real.
  const stub = `globalThis.fetch = async input => {
    const url = new URL(input)
    if (url.origin === 'https://openlibrary.org' && url.pathname === '/search.json' && url.searchParams.get('q')==='isbn:9780262535014') {
      return Response.json({docs:[{key:'/works/OL20186973W',title:'Shadow Libraries',author_name:['Joe Karaganis'],first_publish_year:2018}]})
    }
    const html = text => new Response(text, {headers: {'Content-Type': 'text/html'}})
    if (url.origin === 'https://www.marxists.org' && !url.search) {
      switch (url.pathname) {
        case '/chinese/marx/capital/07.htm':
          return html('<p>离线测试段落包含剩余价值率这一关键词。</p>')
        case '/chinese/marx/capital/08.htm':
          return html('<p>模拟章节标题</p><p>这是为国际文献检索编写的测试段落，包含工作日这个关键词，用来验证中文原文定位与工具返回的段落序号。</p>')
        case '/chinese/marx-engels/25/index.htm':
          return html('<a href="002.htm">第一章 成本价格和利润</a>')
        case '/chinese/marx-engels/25/002.htm':
          return html('<p>测试正文中的成本价格只用来检查检索结果进入模型之前的流程。</p>')
      }
    }
    if (url.origin === 'https://api.worldbank.org' &&
        url.pathname === '/v2/country/CHN/indicator/SI.POV.GINI' &&
        url.searchParams.get('date') === '2020:2022' && url.searchParams.get('source') === '2') {
      const rows = [42, null, 39].map((value, i) => ({
        countryiso3code: 'CHN', indicator: {id: 'SI.POV.GINI'}, date: String(2022 - i), value
      }))
      return Response.json([{pages: 1, sourceid: '2', total: rows.length}, rows])
    }
    throw new Error('Unexpected public request')
  }`
  const transport = new StdioClientTransport({
    command: process.execPath,
    env: { MARX_CORPUS_DIR: dir, DSH_HOME: join(dir,'home') },
    args: ['--import', 'data:text/javascript,' + encodeURIComponent(stub), fileURLToPath(new URL('../app/mcp.mjs', import.meta.url))]
  })
  const options = { timeout: 5000, signal: t.signal }
  await client.connect(transport, options)
  const { tools } = await client.listTools({}, options)
  const required = {
    catalogue_search:['provider','query'],
    argument_map:['source'],policy_simulation:['salary'],regression:['x','y'],mrio:['coefficients','demand'],
    political_economy:['relation'],perspective_search:['query'],marx_rates:['c','s','v'],reproduction:['first','second'],distribution:['incomes'],
    labour_values:['coefficients','labour'],
    input_output:['coefficients','demand'], check_argument:['conclusion','premises'],
    archive_read: ['query', 'url'], archive_search: ['query'],
    economic_data: ['country', 'from', 'indicator', 'to'],
    passages: ['id', 'query'], search: ['query'], search_passages: ['query'],
    source_read: ['id', 'query'], source_search: ['query']
  }
  const optional = { search_passages: ['id'], economic_data: ['compareCountry', 'compareIndicator'],policy_simulation:['rent'] }
  assert.deepEqual(tools.map(tool => tool.name).sort(), Object.keys(required).sort())
  for (const { name, inputSchema } of tools) {
    const fields = [...required[name], ...(optional[name] ?? [])]
    assert.deepEqual([...inputSchema.required].sort(), required[name], name)
    assert.deepEqual(Object.keys(inputSchema.properties).sort(), fields.sort(), name)
    assert.equal(inputSchema.additionalProperties, false, name)
    for (const field of fields) {
      const type = ['from', 'to','rent','salary'].includes(field) ? 'integer' :
        ['c','v','s'].includes(field) ? 'number' :
        ['coefficients','demand','premises','x','y','first','second','incomes','labour'].includes(field) ? 'array' : 'string'
      assert.equal(inputSchema.properties[field].type, type, name + '.' + field)
    }
  }
  async function call(name, args) {
    const result = await client.callTool({ name, arguments: args }, options)
    assert.ok(!result.isError, JSON.stringify(result.content))
    return JSON.parse(result.content[0].text)
  }
  const study = await call('political_economy', {relation:'accumulation'})
  assert.equal(study.reading.id, 'capital-22')
  assert.match(study.corpus.passages[0].text, /合成测试材料/)
  assert.match(study.guide.contrast, /共同推迟/)
  const reasoning = await call('check_argument',{premises:['P -> Q','Q'],conclusion:'P'})
  const books=await call('catalogue_search',{provider:'openlibrary',query:'9780262535014'})
  assert.equal(books.items[0].url,'https://openlibrary.org/works/OL20186973W')
  assert.match(books.scope,/仅题录/)
  assert.equal((await call('argument_map',{source:'公共投资扩大就业\n  + 新增岗位'})).edges[0].relation,'support')
  assert.equal((await call('policy_simulation',{salary:1500})).change,450)
  assert.equal((await call('regression',{x:[1,2,3],y:[2,4,6]})).slope,2)
  assert.equal((await call('marx_rates',{c:400,v:100,s:100})).profitRate,0.2)
  assert.equal((await call('reproduction',{first:[4000,1000,1000],second:[2000,500,500]})).gap,0)
  assert.equal((await call('distribution',{incomes:[7,7]})).gini,0)
  assert.deepEqual((await call('labour_values',{coefficients:[[0,0],[0,0]],labour:[2,3]})).total,[2,3])
  const multi = await call('mrio',{coefficients:Array.from({length:4},()=>[0,0,0,0]), demand:[[10,2],[5,1],[5,4],[7,8]]})
  assert.deepEqual(multi.output[0],[10,2])
  assert.ok(!('script' in multi))
  const guides=await call('perspective_search',{query:'女性主义'})
  assert.ok(guides.paths.some(p=>p.id==='feminist' && p.data.includes('care_f')))
  assert.deepEqual(reasoning.counterexample,{P:false,Q:true})
  const flows = await call('input_output',{coefficients:[[0,0.5],[0.5,0]],demand:[50,50]})
  assert.deepEqual(flows.output,[100,100])
  const query = '剩余价值率'
  const { items: [hit] } = await call('search', { query })
  assert.equal(hit.id, 'capital-07')
  assert.equal((await call('search', { query: 'Chapter 7' })).items[0].id, hit.id)
  assert.match(hit.section, /第七章/)
  assert.equal(hit.url, 'https://www.marxists.org/chinese/marx/capital/07.htm')
  const excerpt = await call('passages', { id: hit.id, query })
  assert.equal(excerpt.url, hit.url)
  assert.match(excerpt.passages[0].text, /离线测试段落/)
  const lookup = await call('archive_search', {query:'资本论第三卷第一章'})
  assert.equal(lookup.items[0].url, 'https://www.marxists.org/chinese/marx-engels/25/002.htm')
  const original = await call('archive_read', {url:lookup.items[0].url, query:'成本价格'})
  assert.equal(original.passages.length, 1)
  assert.match(original.passages[0].text, /测试正文/)

  const sources = await call('source_search', { query: '工作日' })
  const source = sources.items.find(item => item.site === 'MIA' && item.lang === 'zh')
  assert.equal(source?.keyword, '工作日')
  const chapterText = await call('source_read', { id: source.id, query: source.keyword })
  assert.equal(chapterText.url, 'https://www.marxists.org/chinese/marx/capital/08.htm')
  assert.equal(chapterText.passages[0].position, 2)
  assert.match(chapterText.passages[0].text, /国际文献检索.*工作日/)

  const data = await call('economic_data', { country: 'CHN', indicator: 'gini', from: 2020, to: 2022 })
  assert.deepEqual(data.years, [2020, 2021, 2022])
  const [gini] = data.series
  assert.equal(gini.status, 'ok')
  assert.equal(gini.code, 'SI.POV.GINI')
  assert.deepEqual(gini.values, [39, null, 42])
  assert.equal(gini.summary.count, 2)
  assert.equal(gini.summary.mean, 40.5)
  assert.equal(gini.summary.change, 3)

  const chapter = await call('search_passages', { id: 'capital-14', query: '教员' })
  const all = await call('search_passages', { query: '教员' })
  const missing = await call('search_passages', { id: hit.id, query })
  for (const result of [chapter, all, missing]) {
    assert.equal(typeof result.scope, 'string')
    assert.equal(typeof result.note, 'string')
  }
  assert.equal(chapter.passages.length, 1)
  const [match] = chapter.passages
  assert.equal(match.id, 'capital-14')
  assert.equal(match.url, url)
  assert.ok(Number.isInteger(match.position) && match.position >= 1)
  assert.match(match.text, /教员/)
  assert.match(match.snapshot, /^[0-9a-f]{64}$/i)
  assert.deepEqual(all.passages, chapter.passages)
  assert.deepEqual(missing.passages, [])
})
