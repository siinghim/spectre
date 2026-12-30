import { readFileSync } from 'node:fs'
import { catalog } from './library.mjs'

// A translated reading note must always lead to the same Chinese source.
const rows = JSON.parse(readFileSync(new URL('./catalog/library.en.json', import.meta.url), 'utf8'))
const byId = new Map(rows.map(row => [row.id, row]))
if (byId.size !== rows.length || rows.length !== catalog.length) {
  throw new Error('英文书目有缺项或重复编号')
}
export const englishCatalog = Object.freeze(catalog.map(({ id, url }) => {
  const row = byId.get(id)
  if (!row || !Array.isArray(row.tags) || !row.tags.length ||
      ![row.author, row.work, row.section, row.summary, ...row.tags].every(s => typeof s === 'string' && s.trim())) {
    throw new Error('英文书目不完整 ' + id)
  }
  const { author, work, section, summary, tags } = row
  return Object.freeze({ id, author, work, section, tags: Object.freeze(tags), summary, url })
}))

// Inlined in both browser builds. The query language and display language are independent.
export function createBilingualSearch(books, booksEn, createSearch) {
  const zh = createSearch(books)
  const english = new Map(booksEn.map(book => [book.id, book]))
  const normalize = s => s.normalize('NFKC').toLowerCase().replace(/labour/g, 'labor')
    .replace(/[^a-z0-9]+/g, ' ').trim()
  const index = books.map(book => {
    const { author, work, section, tags, summary } = english.get(book.id)
    const fields = [work, section, ...tags, author, summary].map(normalize)
    return { book, fields, all: fields.join(' ') }
  })
  function lookup(raw, limit) {
    if (!/[a-z]/i.test(raw) || /\p{Script=Han}/u.test(raw)) return zh(raw, limit)
    const q = normalize(raw).replace(/^beginners?$/, 'introduction')
    if (/\bvol(?:ume)? (?:ii|iii|2|3|two|three)\b/.test(q)) return []
    const ch = q.match(/\bch(?:apter)? *(\d+)\b/)
    if (ch && !q.includes('manifesto')) {
      return books.filter(book => book.id === 'capital-' + String(Number(ch[1])).padStart(2, '0'))
    }
    const words = q.split(' ').filter(w => w && !/^(?:a|of|the|and|in|on|is|what|how|do|does|are)$/.test(w))
    if (!words.length) return []
    const ranked = []
    for (const { book, fields, all } of index) {
      if (book.id === raw.toLowerCase()) {
        ranked.push({ book, score: 20 })
        continue
      }
      if (!words.every(w => all.includes(w))) continue
      const score = fields[0] === q ? 12 : fields[1].includes(q) ? 10 :
        fields.includes(q) ? 8 : fields[0].includes(q) ? 7 :
        fields.some(f => f.includes(q)) ? 5 : 1
      ranked.push({ book, score })
    }
    return ranked.length ? ranked.sort((a, b) => b.score - a.score).slice(0, limit).map(r => r.book) : zh(raw, limit)
  }
  return (query, limit = 5, language = 'zh') => {
    const n = Number.isInteger(limit) ? Math.max(1, Math.min(limit, books.length)) : 5
    const hits = lookup(String(query ?? '').normalize('NFKC').trim().slice(0, 256), n)
    return language === 'en' ? hits.map(book => english.get(book.id)) : hits
  }
}
