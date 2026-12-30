// Search public metadata on explicit user requests only. Never request book files,
// scrape the Gutenberg website, or follow URLs embedded in search responses.
// https://www.gutenberg.org/ebooks/offline_catalogs.html (OPDS)
// https://openlibrary.org/developers/api and /dev/docs/api/search
const pg = 'https://www.gutenberg.org/ebooks/'
export const classics = Object.freeze([
  ['共产党宣言', 'The Communist Manifesto', 'Karl Marx & Friedrich Engels', 61],
  ['英国工人阶级状况', 'The Condition of the Working-Class in England in 1844', 'Friedrich Engels', 17306],
  ['社会主义从空想到科学的发展', 'Socialism, Utopian and Scientific', 'Friedrich Engels', 39257],
  ['国富论', 'An Inquiry into the Nature and Causes of the Wealth of Nations', 'Adam Smith', 3300],
  ['政治经济学及赋税原理', 'On the Principles of Political Economy, and Taxation', 'David Ricardo', 33310],
  ['政治经济学原理（劳克林编本）', 'Principles of Political Economy (ed. J. L. Laughlin)', 'John Stuart Mill', 30107],
  ['有闲阶级论', 'The Theory of the Leisure Class', 'Thorstein Veblen', 833]
].map(([title,titleEn,author,id])=>Object.freeze({title,titleEn,author,url:pg+id})))

const unavailable = () => Object.assign(new Error('书目服务暂不可用，请稍后重试或访问原站。'), {code:'OFFLINE'})
function label(value) {
  return typeof value==='string' ? value.replace(/[\p{Cc}\p{Cf}\s]+/gu,' ').trim().slice(0,240) : ''
}

// The search API returns works. first_publish_year is not the date of a specific edition.
function works(text, isbn) {
  const {docs} = JSON.parse(text)
  if (!Array.isArray(docs)) throw unavailable()
  const items = []
  for (const row of docs) {
    const key = typeof row?.key === 'string' && /^(?:\/works\/)?(OL[1-9]\d{0,11}W)$/.exec(row.key)
    const title = label(row?.title)
    if (!key || !title) continue
    const authors = Array.isArray(row.author_name) ? row.author_name.slice(0,8).map(label).filter(Boolean) : []
    const year = row.first_publish_year
    items.push({title,authors,year:Number.isInteger(year) && year>0 && year<=9999 ? year : null,
      url:'https://openlibrary.org/works/'+key[1], ...(isbn ? {isbn} : {})})
    if (items.length===6) break
  }
  if (docs.length && !items.length) throw unavailable()
  return items
}

function atomText(value) {
  const named = {amp:'&',lt:'<',gt:'>',apos:"'",quot:'"'}
  return label(value?.replace(/&(amp|lt|gt|apos|quot|#\d{1,7}|#x[0-9a-fA-F]{1,6});/g, (_,code)=>{
    if (code[0]!=='#') return named[code]
    const point = code[1]==='x' ? parseInt(code.slice(2),16) : Number(code.slice(1))
    return point<=0x10ffff && (point<0xd800 || point>0xdfff) ? String.fromCodePoint(point) : ''
  }))
}

// The search feed mixes author/subject navigation entries and book subsections.
// Extract the fixed OPDS subset without resolving XML declarations or external entities.
function gutenberg(xml) {
  if (!/<feed\b[^>]*xmlns="http:\/\/www\.w3\.org\/2005\/Atom"/.test(xml) ||
      !/<\/feed>\s*$/.test(xml) || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw unavailable()
  const items = []
  for (const entry of xml.split(/<entry\s*>/).slice(1)) {
    const part = entry.split('</entry>',1)[0]
    const id = /<id>https?:\/\/www\.gutenberg\.org\/ebooks\/([1-9]\d{0,7})\.opds<\/id>/.exec(part)?.[1]
    const title = atomText(/<title>([^<]+)<\/title>/.exec(part)?.[1])
    if (!id || !title) continue
    const author = atomText(/<content type="text">([^<]+)<\/content>/.exec(part)?.[1])
    items.push({title,authors:author ? author.split(' and ').map(s=>s.trim()).filter(Boolean) : [],
      year:null,url:pg+id})
    if (items.length===6) break
  }
  return items
}

async function lookup(url,open,isbn) {
  let response
  try {
    response = await fetch(url.href, {redirect:'error', credentials:'omit', signal:AbortSignal.timeout(14000),
      headers:{Accept:open?'application/json':'application/atom+xml','User-Agent':'MARX-Reading/2.5'}})
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (!response.ok || (open ? mime!=='application/json' : mime!=='application/atom+xml')) throw unavailable()
    let size = 0
    const chunks = []
    for await (const chunk of response.body) {
      size += chunk.byteLength
      if (size>512*1024) throw unavailable()
      chunks.push(chunk)
    }
    const text = new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))
    return open ? works(text,isbn) : gutenberg(text)
  } catch {
    if (response?.body && !response.body.locked) await response.body.cancel().catch(()=>{})
    throw unavailable()
  }
}

const cache = new Map()
const pending = new Map()
const requests = new Map()
export async function findBooks(provider,query) {
  const open = provider==='openlibrary'
  if ((!open && provider!=='gutenberg') || typeof query!=='string' || !query.trim() ||
      query.length>100 || /[\p{Cc}\ud800-\udfff]/u.test(query)) {
    throw Object.assign(new Error('请指定书目服务及 1 到 100 字的书目关键词。'),{code:'INVALID'})
  }
  const term = query.trim()
  const digits = term.replace(/^isbn(?:-1[03])?\s*[:：]?\s*/i,'').replace(/[-\s]/g,'').toUpperCase()
  const isbn = open && /^(?:\d{9}[\dX]|97[89]\d{10})$/.test(digits) ? digits : ''
  const url = new URL(open ? 'https://openlibrary.org/search.json' : pg+'search.opds/')
  url.searchParams.set(open?'q':'query',isbn ? 'isbn:'+isbn : term)
  if (open) {
    url.searchParams.set('fields','key,title,author_name,first_publish_year')
    url.searchParams.set('limit','6')
  }
  const now = Date.now()
  for (const [key,item] of cache) if (item.until<=now) cache.delete(key)
  const key = url.href
  if (cache.has(key)) return structuredClone(cache.get(key).items)
  if (pending.has(key)) return structuredClone(await pending.get(key))
  const starts = (requests.get(provider)||[]).filter(t=>now-t<60000)
  if (starts.length>=6 || (starts.length && now-starts.at(-1)<1200) || pending.size>=4) throw unavailable()
  requests.set(provider,[...starts,now])
  const job = lookup(url,open,isbn)
  pending.set(key,job)
  try {
    const items = await job
    if (cache.size>=20) cache.delete(cache.keys().next().value)
    cache.set(key,{items,until:Date.now()+10*60000})
    return structuredClone(items)
  } finally { pending.delete(key) }
}
