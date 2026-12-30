import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { catalog, matchLines } from './library.mjs'

const byUrl = new Map(catalog.map(entry => [entry.url, entry]))
const hash = value => createHash('sha256').update(value).digest('hex')

// Only fixed messages from this class may be sent back to a model.
export class CorpusStoreError extends Error {}

function resolveStore(dir) {
  const override = dir || process.env.MARX_CORPUS_DIR
  if (override) return { directory: override }
  let config
  try {
    config = JSON.parse(readFileSync(new URL('../corpus.local.json', import.meta.url), 'utf8').trim())
  } catch (error) {
    if (error.code === 'ENOENT') return { directory: fileURLToPath(new URL('../.corpus/', import.meta.url)) }
    throw new CorpusStoreError('无法读取本机文献库配置，请检查配置文件。')
  }
  const { directory, storeId } = config ?? {}
  if (typeof directory !== 'string' || !isAbsolute(directory) ||
      (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(directory)) ||
      typeof storeId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(storeId)) {
    throw new CorpusStoreError('本机文献库配置需要绝对路径和有效的库标识。')
  }
  return { directory, storeId }
}

// A drive letter can be reused by another disk. Never initialize a configured store here.
function checkStore({ directory, storeId }) {
  if (!storeId) return
  let actual
  try { actual = readFileSync(join(directory, '.marx-store-id'), 'utf8').trim() }
  catch { throw new CorpusStoreError('无法读取外置文献库标识，请接好原硬盘并检查盘符后重试。') }
  if (actual.toLowerCase() !== storeId.toLowerCase()) {
    throw new CorpusStoreError('外置文献库标识不匹配，请确认接入的是原硬盘。')
  }
}

// A snapshot identifies one cleaned text, independent of import time or other books.
function select({ doc_id, title, url, text }) {
  const book = byUrl.get(url)
  if (!book) return
  if (typeof doc_id !== 'string' || !doc_id.trim() || typeof title !== 'string' ||
      typeof text !== 'string' || !text.trim() || text.includes('\uFFFD')) {
    throw new Error(book.id + ' 清洗记录不完整或有编码错误。')
  }
  const record = { id: book.id, doc_id, title, url, text }
  return { ...record, snapshot: hash(JSON.stringify(record)) }
}

export function loadCorpus(dir) {
  const store = resolveStore(dir)
  checkStore(store)
  dir = store.directory
  let manifest
  try { manifest = JSON.parse(readFileSync(join(dir, 'current.json'), 'utf8')) }
  catch (error) {
    if (error.code === 'ENOENT') {
      checkStore(store)
      return []
    }
    throw error
  }
  const { batch } = manifest
  if (manifest.format !== 1 || !/^[a-f0-9]{64}$/.test(batch)) throw new Error('快照清单无效。')
  const data = readFileSync(join(dir, batch + '.jsonl'), 'utf8')
  if (hash(data) !== batch) throw new Error('快照内容校验失败。')
  return data.trimEnd().split('\n').map(line => {
    const row = JSON.parse(line)
    const match = select(row)
    if (!match || row.snapshot !== match.snapshot) throw new Error('快照与书目不一致。')
    return match
  })
}

// Only the explicit import command writes data. Keep previous batches reproducible.
export async function importCorpus(rows, dir) {
  const store = resolveStore(dir)
  checkStore(store)
  dir = store.directory
  const selected = new Map()
  for await (const row of rows) {
    const doc = select(row)
    if (!doc) continue
    const other = selected.get(doc.id)
    if (other && other.snapshot !== doc.snapshot) throw new Error(doc.id + ' 有多个版本，请先核对。')
    selected.set(doc.id, doc)
  }
  if (!selected.size) throw new Error('没有与精选书目网址匹配的清洗稿。')
  const docs = [...selected.values()].sort((a, b) => a.id.localeCompare(b.id, 'en'))
  const data = docs.map(doc => JSON.stringify(doc) + '\n').join('')
  const batch = hash(data)
  if (!store.storeId) mkdirSync(dir, { recursive: true })
  checkStore(store)
  const file = join(dir, batch + '.jsonl')
  try { writeFileSync(file, data, { flag: 'wx', flush: true }) }
  catch (error) {
    if (error.code !== 'EEXIST' || hash(readFileSync(file)) !== batch) throw error
  }
  const next = join(dir, randomUUID() + '.tmp')
  checkStore(store)
  writeFileSync(next, JSON.stringify({ format: 1, batch, importedAt: new Date().toISOString() }) + '\n',
    { flag: 'wx', flush: true })
  checkStore(store)
  renameSync(next, join(dir, 'current.json'))
  return docs
}

export function searchCorpus(docs, query, id) {
  const needle = query.trim()
  if (!needle || query.length > 100) throw new Error('请输入 1 至 100 字的连续词组。')
  if (id !== undefined && !catalog.some(book => book.id === id)) throw new Error('无效的书目编号。')
  const selected = id ? docs.filter(doc => doc.id === id) : docs
  const scope = '当前文献库的本机清洗稿，已查 ' + selected.length + ' 个入口，未联网。'
  if (!selected.length) return {
    scope, passages: [], note: id ? '该网址尚无本机快照。' : '尚未导入本机快照。'
  }
  const groups = []
  const averageLength = selected.reduce((sum, d) => sum + d.text.length, 0) / selected.length
  for (const doc of selected) {
    if (!doc.text.includes(needle)) continue
    const lines = doc.text.split(/\r\n?|\n/)
    // The cleaner sometimes joins the title and first sentence. Keep original line numbers.
    const title = doc.title.replace(/\s+/g, ' ').trim()
    const prefix = lines.slice(0, 5).findIndex(s => s.startsWith(title) && s.length > title.length)
    if (prefix >= 0) lines[prefix] = lines[prefix].slice(title.length)
    const hits = matchLines(lines, needle)
    if (!hits.length) continue
    // Single-term BM25 ordering (length normalization b = 0.75), preferring title matches.
    const frequency = doc.text.split(needle).length - 1
    groups.push({
      titleMatch: title.includes(needle),
      score: frequency / (0.25 + 0.75 * doc.text.length / averageLength),
      hits: hits.map(hit => ({
        id: doc.id, title: doc.title, url: doc.url, snapshot: doc.snapshot, ...hit
      }))
    })
  }
  // Show different sources first. A chapter-specific query can return several lines.
  groups.sort((a, b) => b.titleMatch - a.titleMatch || b.score - a.score)
  const passages = [0, 1, 2].flatMap(i => groups.map(g => g.hits[i]).filter(Boolean)).slice(0, 3)
  return { scope, passages, note: passages.length
    ? 'position 是清洗稿行号。可能有断行、拼接和脚注混排，引用前请用 passages 查原页核对。'
    : '在已查快照中未找到连续词组。可缩短关键词或查原页。' }
}

async function* readRows(file) {
  const input = file ? createReadStream(file, 'utf8') : process.stdin
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    if (line.trim()) yield JSON.parse(line)
  }
}

async function main() {
  const [cmd, value, id] = process.argv.slice(2)
  if (cmd === 'import' || cmd === 'status') {
    const docs = cmd === 'import' ? await importCorpus(readRows(value)) : loadCorpus()
    const missing = catalog.filter(book => !docs.some(doc => doc.id === book.id)).map(book => book.id)
    console.log({ directory: resolveStore().directory, matched: docs.length, catalog: catalog.length, missing })
  } else if (cmd === 'find' && value) {
    console.log(JSON.stringify(searchCorpus(loadCorpus(), value, id), null, 2))
  } else {
    console.error('用法  node app/corpus.mjs status | import [清洗稿.jsonl] | find 关键词 [书目编号]')
    process.exitCode = 1
  }
}

if (import.meta.main) {
  try { await main() }
  catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
