import { readFileSync, writeFileSync } from 'node:fs'
import { catalog } from './library.mjs'
import { createSearch } from './search.mjs'
import { englishCatalog, createBilingualSearch } from './bilingual.mjs'

// The output is portable. It makes no requests until a reader opens an original.
const template = readFileSync(new URL('reader.template.html', import.meta.url), 'utf8')
const mark = readFileSync(new URL('./marx-ui/mark.svg', import.meta.url), 'utf8').trim()
const page = template.replace('<!--__MARX_MARK__-->', () => mark).replace('/*__INDEX__*/', () =>
  'const books = ' + JSON.stringify(catalog).replaceAll('<', '\\u003c') + ';\n' +
  'const booksEn = ' + JSON.stringify(englishCatalog).replaceAll('<', '\\u003c') + ';\n' +
  'const search = (' + createBilingualSearch.toString() + ')(books, booksEn, (' + createSearch.toString() + '));')
writeFileSync(new URL('../共读练习.html', import.meta.url), page)
console.log('已生成共读练习，' + catalog.length + ' 个文献入口。')
