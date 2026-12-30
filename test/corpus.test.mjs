import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { importCorpus, loadCorpus, searchCorpus } from '../app/corpus.mjs'

function tempCorpus(t) {
  const dir = mkdtempSync(join(tmpdir(), 'marx-corpus-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const chapter = {
  doc_id: 'a'.repeat(32), title: '第十四章',
  url: 'https://www.marxists.org/chinese/marx/capital/14.htm',
  text: '这里是讨论教员和生产劳动的合成段落，仅用于测试。'
}

test('仅导入网址完全匹配的记录，重复稿合并，拒绝损坏的清洗稿', async t => {
  const dir = tempCorpus(t)
  const other = { ...chapter, url: chapter.url + '?alias=14' }
  await assert.rejects(importCorpus([other], dir), /没有.*匹配/)
  await assert.rejects(importCorpus([{ ...chapter, text: '乱码\uFFFD' }], dir), /编码/)
  const docs = await importCorpus([other, chapter, chapter], dir)
  assert.deepEqual(docs.map(d => d.id), ['capital-14'])
  assert.deepEqual(loadCorpus(dir), docs)
})

test('版本冲突不切换当前批次，成功更新后旧批次仍可复查', async t => {
  const dir = tempCorpus(t)
  const original = await importCorpus([chapter], dir)
  const oldPath = join(dir, readdirSync(dir).find(name => name.endsWith('.jsonl')))
  const updated = { ...chapter, text: chapter.text + '修订。' }
  await assert.rejects(importCorpus([chapter, updated], dir), /多个版本/)
  assert.deepEqual(loadCorpus(dir), original)
  const current = await importCorpus([updated], dir)
  assert.notEqual(current[0].snapshot, original[0].snapshot)
  assert.deepEqual(loadCorpus(dir), current)
  assert.deepEqual(JSON.parse(readFileSync(oldPath, 'utf8')), original[0])
})

test('即使改写后仍是合法 JSON，批次哈希失配也拒绝读取', async t => {
  const dir = tempCorpus(t)
  const [doc] = await importCorpus([chapter], dir)
  const file = join(dir, readdirSync(dir).find(name => name.endsWith('.jsonl')))
  writeFileSync(file, JSON.stringify({ ...doc, text: '改写过的正文' }) + '\n')
  assert.throws(() => loadCorpus(dir), /校验失败/)
})

test('空库与缺章均不联网，参数不合法时拒绝查询，搜索不创建文件', t => {
  const dir = tempCorpus(t)
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('不应联网'))
  const docs = loadCorpus(dir)
  assert.deepEqual(searchCorpus(docs, '教员').passages, [])
  assert.match(searchCorpus(docs, '教员', 'capital-07').note, /尚无/)
  for (const query of ['  ', '字'.repeat(101)]) {
    assert.throws(() => searchCorpus(docs, query), /100/)
  }
  for (const id of ['__proto__', chapter.url, 'capital-99']) {
    assert.throws(() => searchCorpus(docs, '教员', id), /编号/)
  }
  assert.equal(fetch.mock.callCount(), 0)
  assert.deepEqual(readdirSync(dir), [])
})

test('去除粘连标题，混合换行和空行计入原行号，长段截取保留完整关键词', async t => {
  const dir = tempCorpus(t)
  const keyword = '劳动'.repeat(50)
  const first = chapter.text
  const text = '\r\n\r\n' + chapter.title + first + '\n\n' +
    '甲'.repeat(220) + keyword + '乙'.repeat(220) + '\r' + first.replace('教员', '教师')
  const [doc] = await importCorpus([{ ...chapter, text }], dir)
  const docs = loadCorpus(dir)
  const { passages } = searchCorpus(docs, '生产劳动', 'capital-14')
  assert.deepEqual(passages.map(p => p.position), [3, 6])
  assert.equal(passages[0].text, first)
  const [hit] = searchCorpus(docs, keyword).passages
  assert.equal(hit.position, 5)
  assert.equal(hit.snapshot, doc.snapshot)
  assert.ok(hit.text.length <= 180 && hit.text.includes(keyword))
  assert.equal(docs[0].text, text)
})

test('跨章优先主题相符的正文，跳过较长的编号提纲，保留不同来源', async t => {
  const other = {
    doc_id: 'b'.repeat(32), title: '第十九章　计件工资',
    url: 'https://www.marxists.org/chinese/marx/capital/19.htm',
    text: [
      '1、这里是一个比较长的计件工资章节提纲，供测试使用',
      '计件工资的第一段合成正文，供测试检索顺序时使用。',
      '计件工资的第二段合成正文，和上面一段的内容不同。'
    ].join('\n')
  }
  const docs = await importCorpus([{ ...chapter, text: '计件工资'.repeat(10) }, other], tempCorpus(t))
  const { passages } = searchCorpus(docs, '计件工资')
  assert.deepEqual(passages.map(p => [p.id, p.position]), [
    ['capital-19', 2], ['capital-14', 1], ['capital-19', 3]
  ])
})

test('外置库拔出、换盘、重新接入时不误写，MCP 同一进程恢复检索且不泄露路径', { timeout: 15000 }, async t => {
  // A separate installation keeps the real project configuration and disk out of this test.
  const project = tempCorpus(t)
  const app = join(project, 'app')
  for (const name of ['catalog','vendor']) mkdirSync(join(app, name), { recursive: true })
  for (const name of [
    'labs.mjs','vendor/ml-matrix.cjs','vendor/logi-operations.mjs','vendor/argdown.cjs',
    'argument.mjs','advanced.mjs','policy.mjs','catalog/policy-data.json','epwt.mjs','guide.mjs','catalog/perspectives.json','marx-models.mjs','catalog/resource-sites.json',
    'discovery.mjs','books25.mjs','papers25.mjs','political-economy.mjs',
    'corpus.mjs', 'mcp.mjs', 'library.mjs', 'catalog/library.json', 'search.mjs', 'bilingual.mjs', 'catalog/library.en.json',
    'archive.mjs', 'public-request.mjs', 'catalog/international.json', 'research.mjs', 'indicators.mjs'
  ]) {
    copyFileSync(new URL('../app/' + name, import.meta.url), join(app, name))
  }
  const previous = process.env.MARX_CORPUS_DIR
  process.env.MARX_CORPUS_DIR = ''
  t.after(() => {
    if (previous === undefined) delete process.env.MARX_CORPUS_DIR
    else process.env.MARX_CORPUS_DIR = previous
  })
  const local = await import(pathToFileURL(join(app, 'corpus.mjs')))
  const config = join(project, 'corpus.local.json')
  // Decoys next to the code and outside the active library are never auto-imported.
  for (const folder of [join(app,'.corpus'),join(project,'archive','.corpus')]) {
    mkdirSync(folder,{recursive:true})
    writeFileSync(join(folder,'current.json'),'invalid archived manifest')
  }
  assert.deepEqual(local.loadCorpus(),[])
  assert.ok(!existsSync(join(project,'.corpus')))
  const directory = join(project, 'private-drive')
  const detached = join(project, 'detached')
  const marker = join(directory, '.marx-store-id')
  const storeId = randomUUID()
  writeFileSync(config, JSON.stringify({ directory: 'relative', storeId }))
  await assert.rejects(local.importCorpus([chapter]), /配置/)
  writeFileSync(config, JSON.stringify({ directory, storeId }))
  await assert.rejects(local.importCorpus([chapter]), /硬盘/)
  assert.ok(!existsSync(directory))
  mkdirSync(directory)
  writeFileSync(marker, storeId + '\r\n')

  const client = spawn(process.execPath, [join(app, 'mcp.mjs')], { windowsHide: true })
  t.after(() => client.kill())
  const lines = createInterface({ input: client.stdout })[Symbol.asyncIterator]()
  let id = 0
  async function query() {
    const params = { name: 'search_passages', arguments: { query: '教员' } }
    client.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params }) + '\n')
    const { result } = JSON.parse((await lines.next()).value)
    const text = result.content[0].text
    assert.doesNotMatch(text, /private-drive|marx-corpus-/)
    return result.isError ? text : JSON.parse(text).passages
  }
  assert.deepEqual(await query(), [])
  const [doc] = await local.importCorpus([chapter])
  assert.equal((await query())[0].snapshot, doc.snapshot)
  async function* interrupted() {
    yield { ...chapter, text: '另一版本' }
    renameSync(directory, detached)
  }
  await assert.rejects(local.importCorpus(interrupted()), /硬盘/)
  assert.ok(!existsSync(directory))
  assert.match(await query(), /硬盘.*未联网/)
  mkdirSync(directory)
  writeFileSync(marker, randomUUID())
  await assert.rejects(local.importCorpus([chapter]), /标识不匹配/)
  assert.match(await query(), /标识不匹配/)
  assert.deepEqual(readdirSync(directory), ['.marx-store-id'])
  renameSync(directory, join(project, 'other-drive'))
  renameSync(detached, directory)
  assert.equal((await query())[0].snapshot, doc.snapshot)
  assert.ok(!existsSync(join(project, '.corpus')))
})
