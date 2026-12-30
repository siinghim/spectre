import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catalog } from '../app/library.mjs'
import { politicalEconomy, relationIds } from '../app/political-economy.mjs'

test('按生产关系离线查指定章节，区分分析问题、检索线索和正文', t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('分析工具不应联网'))
  const chapters = {
    accumulation: 'capital-22', realization: 'capital-03', control: 'capital-11',
    machinery: 'capital-13', piecework: 'capital-19', working_day: 'capital-08',
    reproduction: 'capital-21', distribution: 'gotha'
  }
  assert.deepEqual([...relationIds].sort(), Object.keys(chapters).sort())
  for (const [relation, id] of Object.entries(chapters)) {
    const { reading, guide, corpus } = politicalEconomy({relation}, () => [])
    assert.equal(reading.id, id)
    assert.equal(reading.url, catalog.find(b => b.id === id).url)
    assert.ok(guide.question && guide.contrast && reading.query)
    assert.deepEqual(corpus.passages, [])
    assert.match(corpus.note, /尚无/)
  }
  const rows = ['capital-01', 'capital-22'].map(id => ({
    id, title: '测试材料', text: '标题\n此处含有竞争一词，仅用于核对章节和清洗稿行号。'
  }))
  const { corpus } = politicalEconomy({relation:'accumulation'}, () => rows)
  assert.deepEqual(corpus.passages.map(p => [p.id, p.position]), [['capital-22', 2]])
  const miss = politicalEconomy({relation:'accumulation'}, () => [{...rows[1], text:'没有所需关键词'}])
  assert.deepEqual(miss.corpus.passages, [])
  assert.match(miss.corpus.note, /未找到/)
})

test('分析工具不接受个案、路径或未列出的关系，读库失败时不向模型泄露路径', () => {
  const broken = () => { throw new Error('private-path') }
  for (const input of [null, {}, {relation:'__proto__'}, {relation:['control']},
    {relation:'control', case:'private'}, {relation:'control', directory:'private-path'}]) {
    assert.throws(() => politicalEconomy(input, broken), /relation/)
  }
  const result = politicalEconomy({relation:'control'}, broken)
  assert.doesNotMatch(JSON.stringify(result), /private-path/)
  assert.match(result.corpus.note, /失败.*未联网/)
  assert.deepEqual(result.corpus.passages, [])
  assert.equal(result.reading.id, 'capital-11')
})
