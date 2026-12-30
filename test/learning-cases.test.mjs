import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { catalog } from '../app/library.mjs'
import { createSearch } from '../app/search.mjs'
import { createBilingualSearch, englishCatalog } from '../app/bilingual.mjs'

const suite = JSON.parse(readFileSync(new URL('learning-cases.json', import.meta.url), 'utf8'))
const search = createBilingualSearch(catalog, englishCatalog, createSearch)
const languages = ['zh', 'en']

// Retrieval is checked by ID. Evaluating an actual response and its evidence requires a separate review.
test('人工验收题集含双语提问与判据（仅检查结构，不评估模型回答）', () => {
  const bilingual = (field, id) => {
    for (const lang of languages) {
      assert.ok(typeof field?.[lang] === 'string' && field[lang].trim(), id + ' ' + lang)
    }
  }
  bilingual(suite.instructions, 'instructions')
  assert.ok(suite.cases.length >= 10)
  assert.equal(new Set(suite.cases.map(row => row.id)).size, suite.cases.length)
  assert.ok(suite.cases.filter(row => row.lookup).length >= 6)
  for (const row of suite.cases) {
    assert.match(row.id, /^[a-z]+(-[a-z]+)*$/)
    bilingual(row.prompt, row.id)
    bilingual(row.check, row.id)
    if (row.setup) bilingual(row.setup, row.id)
    if (row.lookup) {
      bilingual(row.lookup, row.id)
      assert.ok([1, 2, 3, 4, 5].includes(row.lookup.top))
      assert.ok(catalog.some(book => book.id === row.lookup.target), row.id)
    }
  }
})

for (const { id, lookup } of suite.cases.filter(row => row.lookup)) {
  test('双语书目排名 · ' + id, () => {
    for (const lang of languages) {
      const hits = search(lookup[lang], lookup.top, lang).map(book => book.id)
      assert.ok(hits.includes(lookup.target), [id, lang, lookup.target, ...hits].join(' '))
    }
  })
}
