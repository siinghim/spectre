import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { catalog } from '../app/library.mjs'
import { createSearch } from '../app/search.mjs'
import { createBilingualSearch, englishCatalog } from '../app/bilingual.mjs'

const search = createBilingualSearch(catalog, englishCatalog, createSearch)
const ids = results => results.map(row => row.id)

test('两种语言的书目编号与来源逐项相同，阅读提示完整', () => {
  assert.equal(englishCatalog.length, 34)
  assert.deepEqual(search('', 34), catalog)
  assert.deepEqual(search('', 34, 'en'), englishCatalog)
  for (const [i, entry] of englishCatalog.entries()) {
    assert.equal(entry.id, catalog[i].id)
    assert.equal(entry.url, catalog[i].url)
    assert.doesNotMatch(JSON.stringify(entry), /\p{Script=Han}/u)
    assert.equal(search(entry.id, 1, 'en')[0], entry)
  }
})

test('中英文检索词均可查到对应章节，章号按中文来源排列', () => {
  for (let i = 1; i <= 25; i++) {
    const expected = 'capital-' + String(i).padStart(2, '0')
    const [chapter] = search('资本论第' + i + '章', 1, 'en')
    assert.equal(chapter.id, expected)
    assert.ok(chapter.section.startsWith('Chapter ' + i + ' · '))
    assert.deepEqual(ids(search('Capital, Volume I, chapter ' + i)), [expected])
  }
  assert.deepEqual(ids(search('第十四章', 5, 'en')), ['capital-14'])
  assert.deepEqual(ids(search('CHAPTER １４')), ['capital-14'])
  for (const query of ['Capital Vol. 2 Chapter 8', 'Capital Volume III', 'Chapter 26', '天气天气', 'bananas']) {
    assert.deepEqual(search(query, 34, 'en'), [])
  }
})

test('跨语言主题搜索、拼写变体和随页分发的中英文导读', () => {
  for (const [query, id] of [['piece wages', 'capital-19'], ['surplus value', 'capital-07'],
    ['working day', 'capital-08'], ['工资按时付清还存在剥削吗？', 'capital-07']]) {
    assert.equal(search(query, 1)[0].id, id)
    assert.equal(search(query, 1, 'en')[0].id, id)
  }
  assert.deepEqual(ids(search('LABOR POWER')), ids(search('labour-power')))
  assert.ok(search('labour-power').length)
  for (const path of ['共读练习.html', 'app/marx-ui/client.js']) {
    const page = readFileSync(new URL('../' + path, import.meta.url), 'utf8')
    for (const list of [catalog, englishCatalog]) {
      assert.ok(page.includes(JSON.stringify(list).replaceAll('<', '\\u003c')), path + ' 的书目需要重新构建')
    }
  }
})
