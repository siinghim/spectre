// Compile the bilingual reader and Android-only controls into a single offline page.
// Run with: node android/prepare-assets.mjs path/to/empty/assets
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { catalog } from '../app/library.mjs'
import { createSearch } from '../app/search.mjs'
import { englishCatalog, createBilingualSearch } from '../app/bilingual.mjs'

const dir = process.argv[2]
if (!dir) throw new Error('Specify an empty output directory')
mkdirSync(dir, {recursive:true})
if (readdirSync(dir).some(name => name !== 'index.html')) throw new Error('Unexpected files in assets directory')

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n?/g, '\n')
const json = obj => JSON.stringify(obj).replaceAll('<', '\\u003c')
const sites = JSON.parse(read('../app/catalog/resource-sites.json'))
const schools = JSON.parse(read('../app/roundtable-schools.json'))
// Share the analysis method with desktop, without its tool or memory instructions.
const method = read('../app/tutor.md').split(/(?=^## )/m)
  .find(section => section.startsWith('## 现实问题的政治经济学分析\n'))?.trim()
if (!method?.includes('\n')) throw new Error('Missing political economy section in tutor.md')
const {version} = JSON.parse(read('../package.json'))
const license = read('../LICENSE')
for (const href of [...catalog.map(b => b.url), ...sites.flatMap(s => s.links.map(l => l[2]))]) {
  const parsed = new URL(href)
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('Bad link: '+href)
}

let page = read('../app/reader.template.html')
function sub(match, value) {
  const before = page
  page = page.replace(match, () => value)
  if (page === before) throw new Error('Reader template changed at ' + match)
}
sub('<!--__MARX_MARK__-->', read('../app/marx-ui/mark.svg').trim())
sub('</style>', read('assets/mobile.css') + '\n</style>')
sub(/<button id="help".+?<\/button>/, [
  '<button id="chatTab" aria-pressed="false" data-en="Chat">对话</button>',
  '<button id="resourcesTab" aria-pressed="false" data-en="Sites">资源</button>',
  '<button id="notesTab" aria-pressed="false" data-en="Notes">笔记</button>'
].join('\n'))
sub('<div class="language"', '<div class="scale"><button id="smaller" aria-label="缩小字号" data-label-en="Smaller text">A−</button><button id="larger" aria-label="放大字号" data-label-en="Larger text">A+</button></div><div class="language"')
sub(/<p class="hint" data-en="Search selected chapters.*?<\/p>/,
  '<p class="hint" data-en="Search the notes offline. Titles open Chinese editions online. Send a question from Chat to discuss the reading note.">离线查找导读，点书名联网阅读原著。点「带去精读」可在对话页编辑问题。</p>')
sub('</main>', read('assets/sections.html') + '\n</main>')
sub(/<dialog id="guide"[\s\S]*?<\/dialog>/, '')
sub(/function question\(text\) \{[\s\S]*?(?=function renderBooks\(\))/, '')
sub(/ask\.onclick = \(\) => question\([\s\S]*?(?=    item\.append)/, 'ask.onclick = () => discussBook(book,topic)\n')
sub(/function showBooks\(on\)[\s\S]*?(?=const languages =)/, '')
sub(/renderLanguage\(\)\s*<\/script>/, read('assets/mobile.js')+'\n</script>')
sub('/*__INDEX__*/', [
  'const books = '+json(catalog),
  'const booksEn = '+json(englishCatalog),
  'const sites = '+json(sites),
  'const schools = '+json(schools),
  'const analysisMethod = '+json(method),
  'const version = '+json(version),
  'const license = '+json(license),
  'const search = ('+createBilingualSearch.toString()+')(books,booksEn,('+createSearch.toString()+'))'
].join(';\n')+';')
// Normalize CRLF in inlined function source before hashing for the HTML parser.
page = page.replace(/\r\n?/g, '\n').replaceAll(' target="_blank"', '').replaceAll(".target='_blank';", ".target='_self';")
const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)]
if (scripts.length !== 1) throw new Error('Expected a single inline script')
const digest = createHash('sha256').update(scripts[0][1]).digest('base64')
sub('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; form-action \'none\'; style-src \'unsafe-inline\'; script-src \'sha256-'+digest+'\'">')
writeFileSync(join(dir, 'index.html'), page)
console.log('MARX '+version+' · '+catalog.length+' readings, '+sites.length+' sources, '+schools.length+' schools')
