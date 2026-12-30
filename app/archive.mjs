import { setTimeout as wait } from 'node:timers/promises'
import { decode, paragraphs, matchLines } from './library.mjs'

// Fetch fixed public tables of contents. Only local filtering sees the search text.
const root = 'https://www.marxists.org/chinese/'
const directories = [
  { name: '马克思', url: root + 'marx/index.htm' },
  { name: '恩格斯', url: root + 'engels/index.htm' },
  { name: '《资本论》第一卷', url: root + 'marx/capital/index.htm', volume: 1 },
  { name: '《资本论》第二卷', url: root + 'marx-engels/24/index.htm', volume: 2 },
  { name: '《资本论》第三卷', url: root + 'marx-engels/25/index.htm', volume: 3 }
]
const catalogues = new Map()
const pages = new Map()
const returned = new Map()
const pending = new Map()
const recent = []
let nextStart = 0

function clean(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 100) {
    throw new Error('请使用 1 至 100 字的篇名、章节或原文短词。')
  }
  return value.trim().replace(/\s+/g, ' ')
}

function resolveLink(href, base) {
  // Do not turn arbitrary links or encoded paths into fetch capabilities.
  const path = href.trim().split('#', 1)[0]
  if (!path || /[\\%?\s\x00-\x1f\x7f]|\.\./.test(path) || path.startsWith('//')) return
  if (path.includes(':') && !path.startsWith(root)) return
  let url
  try { url = new URL(path, base).href } catch { return }
  if (!url.startsWith(root) || !/^(?:[\w-]+\/)*[\w-][\w.-]*\.html?$/i.test(url.slice(root.length))) return
  if (url.startsWith(root + 'update/') || url === base) return
  return url
}

function parseDirectory(html, source) {
  const entries = new Map()
  const body = html.replace(/<!--[\s\S]*?(?:-->|$)|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
  for (const anchor of body.matchAll(/<a\b([^<>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const href = anchor[1].match(/\shref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'<>]+))/i)
    if (!href) continue
    const url = resolveLink(href[1] || href[2] || href[3], source.url)
    if (!url || entries.has(url)) continue
    let label = paragraphs(anchor[2]).join(' ').split(/…{2,}|\.{4,}/, 1)[0].trim()
    if (!/\p{Script=Han}/u.test(label) || label.length > 200 || /PDF下载|CHM下载|返回首页/i.test(label)) continue
    // The first volume puts the chapter number outside the hyperlink.
    if (source.volume === 1) {
      const chapter = url.match(/\/marx\/capital\/(0[1-9]|1\d|2[0-5])\.htm$/)
      if (!chapter) continue
      label = '第' + chapterNumber(chapter[1]) + '章 ' + label.replace(/\s/g, '')
    }
    if (source.volume && !/^第[一二三四五六七八九十\d]+章/.test(label)) continue
    entries.set(url, source.volume ? source.name + ' ' + label : label)
    if (entries.size >= 600) break
  }
  if (!entries.size) throw new Error('中马库目录暂时无法识别。')
  return entries
}

async function download(url, maxBytes) {
  const signal = AbortSignal.timeout(9000)
  let response
  try {
    response = await fetch(url, { signal, redirect: 'error', headers: { Accept: 'text/html,application/xhtml+xml' } })
    if (!response.ok || response.redirected) throw new Error('unavailable')
    const type = response.headers.get('content-type')
    if (type && !/^(?:text\/html|application\/xhtml\+xml)\b/i.test(type)) throw new Error('format')
    let total = 0
    const chunks = []
    if (Number(response.headers.get('content-length')) > maxBytes) throw new Error('size')
    for await (const chunk of response.body) {
      total += chunk.length
      if (total > maxBytes) throw new Error('size')
      chunks.push(chunk)
    }
    return decode(Buffer.concat(chunks))
  } catch {
    if (response?.body && !response.body.locked) await response.body.cancel().catch(() => {})
    throw new Error(signal.aborted ? '中马库响应超时，请稍后再试。' : '无法读取中马库网页，请稍后重试或直接打开原页。')
  }
}

function cached(map, url) {
  for (const [key, row] of map) if (row.until <= Date.now()) map.delete(key)
  return map.get(url)?.data
}

// One host, one start interval. Concurrent requests for the same URL share a download.
function load(url, source) {
  const map = source ? catalogues : pages
  const hit = cached(map, url)
  if (hit) return hit
  const key = (source ? 'directory:' : 'page:') + url
  if (pending.has(key)) return pending.get(key)
  const now = Date.now()
  while (recent[0] <= now - 60000) recent.shift()
  if (recent.length >= 12 || pending.size >= 4) throw new Error('中马库请求较多，请稍后再试。')
  recent.push(now)
  const task = (async () => {
    while (nextStart > Date.now()) await wait(nextStart - Date.now())
    nextStart = Date.now() + 1050
    const html = await download(url, source ? 512 * 1024 : 4 * 1024 * 1024)
    const data = source ? parseDirectory(html, source) : paragraphs(html)
    if (!source && !data.some(line => /\p{Script=Han}{3}/u.test(line))) throw new Error('未识别到中文正文。')
    if (!source && map.size >= 3) map.delete(map.keys().next().value)
    map.set(url, { data, until: Date.now() + (source ? 30 : 5) * 60000 })
    return data
  })().finally(() => pending.delete(key))
  pending.set(key, task)
  return task
}

function chapterNumber(n) {
  const digits = '零一二三四五六七八九'
  const number = Number(n)
  if (number < 1 || number > 99) return n
  const tens = Math.floor(number / 10)
  return (tens ? (tens > 1 ? digits[tens] : '') + '十' : '') + (digits[number % 10] || '').replace('零', '')
}

const aliases = new Map([
  ['communistmanifesto', '共产党宣言'], ['manifestoofthecommunistparty', '共产党宣言'],
  ['wagelabourandcapital', '雇佣劳动与资本'], ['capital', '资本论'],
  ['critiqueofthegothaprogramme', '哥达纲领批判'], ['principlesofcommunism', '共产主义原理']
])
function normalize(s) {
  return s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '')
}

export async function searchArchive(query, limit = 10) {
  const raw = clean(query).normalize('NFKC').toLowerCase()
    .replace(/\b(?:capital[,\s]*)?vol(?:ume)?\.?\s*(iii|ii|i|[123])\b/g,
      (_, n) => '资本论第' + ('一二三'[(Number(n) || n.length) - 1]) + '卷')
    .replace(/\bchapter\s+(\d+)\b/g, '第$1章')
    .replace(/第?([123一二三])卷/g, (_, n) => '第' + ('一二三'[Number(n) - 1] || n) + '卷')
    .replace(/第?(\d+)章/g, (_, n) => '第' + chapterNumber(n) + '章')
  const q = normalize(raw)
  if (!q) throw new Error('请提供篇名或章节关键词。')
  const volume = q.match(/^(?:资本论)?第([一二三])卷/)?.[1] ||
    (/^(?:资本论)?第[一二三四五六七八九十]+章$/.test(q) ? '一' : '')
  const allVolumes = !volume && /^资本论.+/.test(q)
  const sources = volume ? directories.filter(d => d.volume === '一二三'.indexOf(volume) + 1) :
    allVolumes ? directories.filter(d => d.volume) : directories.slice(0, 2)
  const needle = volume || allVolumes ? q.replace(/^(?:资本论)?(?:第[一二三]卷)?/, '') : (aliases.get(q) ?? q)
  const successful = []
  const failed = []
  const hits = new Map()
  const results = await Promise.allSettled(sources.map(async source => load(source.url, source)))
  for (const [i, result] of results.entries()) {
    const source = sources[i]
    if (result.status === 'rejected') { failed.push(source.name); continue }
    successful.push(source.name)
    for (const [url, title] of result.value) {
      const key = normalize(title)
      if (key.includes(needle) && !hits.has(url)) {
        hits.set(url, { title, url, score: key === needle ? 2 : key.startsWith(needle) ? 1 : 0 })
      }
    }
  }
  if (!successful.length) throw results[0].reason
  const n = Number.isInteger(limit) ? Math.max(1, Math.min(20, limit)) : 10
  const items = [...hits.values()].sort((a, b) => b.score - a.score).slice(0, n).map(({ title, url }) => ({ title, url }))
  for (const item of items) {
    // Limit a read to the particular directory edition that actually produced the result.
    const source = sources.find(s => catalogues.get(s.url)?.data.get(item.url) === item.title)
    if (!source) continue
    returned.delete(item.url)
    returned.set(item.url, {source: source.url, until: catalogues.get(source.url).until})
    if (returned.size > 240) returned.delete(returned.keys().next().value)
  }
  return {
    items, scope: '中马库在线目录（' + successful.join('、') + '），仅按标题检索 HTML 条目，不覆盖全站或全文。',
    note: (failed.length ? failed.join('、') + '目录读取失败，结果不完整。' : '') +
      (hits.size > n ? '只列出前 ' + n + ' 条。' : '') +
      (items.length ? '标题仅作线索，引用请核对原页。' : '未匹配，请试用更短的中文篇名，或写明《资本论》卷次和章号。')
  }
}

export async function readArchive(url, keyword) {
  const needle = clean(keyword)
  const hit = returned.get(url)
  const title = hit && hit.until > Date.now() && cached(catalogues, hit.source)?.get(url)
  if (!title) throw new Error('请先检索中马库在线目录，再用结果中的原始链接核对。目录有效期为 30 分钟。')
  const lines = await load(url)
  // Keep the page's paragraph offsets while excluding bare heading matches.
  const prose = lines.map(line => line.length < 20 || line === title ? '' : line)
  return { title, url, passages: matchLines(prose, needle, 3) }
}
