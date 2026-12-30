import { createSearch } from './search.mjs'
import { readFileSync } from 'node:fs'

// Only these locally curated URLs are ever requested. Keep user text out of requests.
const entries = JSON.parse(readFileSync(new URL('./catalog/library.json', import.meta.url), 'utf8'))
const byId = new Map()
for (const entry of entries) {
  if (!/^[a-z0-9-]+$/.test(entry.id) || byId.has(entry.id) ||
      !/^https:\/\/www\.marxists\.org\/chinese\/(?:[\w-]+\/)*[\w.-]+\.html?$/.test(entry.url)) {
    throw new Error('中马库书目编号或链接无效')
  }
  Object.freeze(entry.tags)
  byId.set(entry.id, Object.freeze(entry))
}
export const catalog = Object.freeze(entries)

const bounded = (n, max, fallback) => Number.isInteger(n) ? Math.min(max, Math.max(1, n)) : fallback
export const search = createSearch(catalog)

export function decode(bytes) {
  // Legacy pages may carry an incorrect HTTP charset. Validate UTF-8 first.
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) }
  catch { return new TextDecoder('gb18030').decode(bytes) }
}

const entities = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', emsp: ' ', ensp: ' ',
  ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', mdash: '—', ndash: '–',
  hellip: '…', middot: '·', times: '×', divide: '÷', pound: '£'
}
function unescapeText(text) {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (original, key) => {
    if (!key.startsWith('#')) return Object.hasOwn(entities, key) ? entities[key] : original
    const code = /^#x/i.test(key) ? parseInt(key.slice(2), 16) : Number(key.slice(1))
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      ? String.fromCodePoint(code) : original
  })
}

export function paragraphs(html) {
  const clean = html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/<head\b[^<>]*>[\s\S]*?(?:<\/head\s*>|(?=<body\b)|$)/gi, '')
    .replace(/<(script|style|iframe|noscript|nav|footer|header|form|template)\b[^<>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
    .replace(/<\/?(?:p|br|div|h[1-6]|li|hr|tr|blockquote|section|article)\b[^<>]*>/gi, '\n')
    .replace(/<\/?[a-z!][^<>]*>/gi, '')
  return clean.split(/[\r\n]+/).map(s => unescapeText(s).replace(/\s+/g, ' ').trim())
    .filter(s => /[\p{L}\p{N}]/u.test(s) && !/中文马克思主义文库|回到页首|返回目录|返回首页/.test(s))
}

const MAX_BYTES = 4 * 1024 * 1024
const cache = new Map()
const inFlight = new Map()
const requests = []

async function download(url) {
  const signal = AbortSignal.timeout(12000)
  let response
  try {
    response = await fetch(url, {
      redirect: 'error', signal, headers: { Accept: 'text/html,application/xhtml+xml' }
    })
    if (!response.ok) throw new Error('HTTP ' + response.status)
    const type = response.headers.get('content-type')
    if (type && !/^(?:text\/html|application\/xhtml\+xml)\b/i.test(type)) {
      throw new Error('文库返回的内容并非网页')
    }
    let size = 0
    const chunks = []
    for await (const chunk of response.body) {
      size += chunk.length
      if (size > MAX_BYTES) throw new Error('原文过大')
      chunks.push(chunk)
    }
    const lines = paragraphs(decode(Buffer.concat(chunks)))
    if (!lines.some(s => /[\p{Script=Han}]{3}/u.test(s))) throw new Error('未识别中文正文')
    return lines
  } catch (error) {
    if (response?.body && !response.body.locked) await response.body.cancel().catch(() => {})
    const reason = signal.aborted ? '等待超时' :
      /^(HTTP |文库返回|原文过大|未识别)/.test(error.message) ? error.message : '连接失败'
    throw new Error('暂时无法读取中马库原文（' + reason + '），请稍后再试或打开原文链接。')
  }
}

function load(entry) {
  const now = Date.now()
  const cached = cache.get(entry.id)
  if (cached && cached.until > now) return cached.lines
  if (inFlight.has(entry.id)) return inFlight.get(entry.id)
  while (requests.length && requests[0] <= now - 60000) requests.shift()
  if (inFlight.size >= 3 || requests.length >= 12) throw new Error('读取原文过于频繁，请稍后再试。')
  requests.push(now)
  const task = download(entry.url).then(lines => {
    cache.delete(entry.id)
    while (cache.size >= 5) cache.delete(cache.keys().next().value)
    cache.set(entry.id, { lines, until: Date.now() + 10 * 60000 })
    return lines
  }).finally(() => inFlight.delete(entry.id))
  inFlight.set(entry.id, task)
  return task
}

/** Position is the 1-based nonempty block/line index after stripping navigation and markup. */
export async function passages(id, query = '', limit = 3) {
  const entry = byId.get(id)
  if (!entry) throw new Error('书目编号无效，请先搜索书目。')
  const needle = String(query ?? '').trim().replace(/\s+/g, ' ')
  if (needle.length > 100) throw new Error('请使用不超过 100 字的原文关键词。')
  const lines = await load(entry)
  return { id, url: entry.url, passages: matchLines(lines, needle, limit) }
}

export function matchLines(lines, needle, limit = 3) {
  const n = bounded(limit, 5, 3)
  const matches = []
  const headings = []
  const seen = new Set()
  for (const [i, line] of lines.entries()) {
    const offset = line.indexOf(needle)
    if (offset === -1) continue
    const start = Math.max(0, Math.min(offset - 48, line.length - 180))
    const text = line.slice(start, start + 180).trim()
    if (!seen.has(text)) {
      // Avoid returning only a chapter title or a table of contents when prose is available.
      const numbered = /^(?:[0-9A-Z]+[、．]|[（(][0-9a-z]+[）)])/i.test(line)
      const group = line.length < 20 || (numbered && line.length < 80) ? headings : matches
      if (group.length >= n) continue
      group.push({ text, position: i + 1 })
      seen.add(text)
    }
    if (matches.length === n) break
  }
  return matches.length ? matches : headings
}
