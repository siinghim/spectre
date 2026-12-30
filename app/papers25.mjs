// Only public metadata is requested. Never follow document URLs from a result.
// API policies: https://info.arxiv.org/help/api/tou.html
// https://www.crossref.org/documentation/retrieve-metadata/rest-api/access-and-authentication/
const pending = new Map()
const results = new Map()
const gates = {arxiv:{gap:3100,after:0},crossref:{gap:1100,after:0}}
const bad = () => Object.assign(new Error('请使用完整的论文编号或简短的公开检索词。'),{code:'INVALID'})
const unavailable = () => Object.assign(new Error('论文题录暂不可用，请稍后重试。'),{code:'OFFLINE'})
const arxivId = /^(?:\d{4}\.\d{4,5}|[a-z][a-z.-]*\/\d{7})(?:v[1-9]\d*)?$/i
const doiId = /^10\.\d{4,9}\/[-a-z0-9._;()/:+]+$/i
const doiValid = s => typeof s==='string' && s.length<=200 && doiId.test(s) &&
  !s.split('/').some(segment=>!segment || segment==='.' || segment==='..')

function requestFor(provider,query) {
  if (typeof query!=='string' || !query.trim() || query.length>100 || /[\p{Cc}\p{Cf}]/u.test(query)) throw bad()
  const term=query.trim().normalize('NFKC').replace(/\s+/g,' ')
  if (provider==='arxiv') {
    const id=term.replace(/^(?:arxiv:\s*|https?:\/\/arxiv\.org\/abs\/)/i,'')
    const url=new URL('https://export.arxiv.org/api/query')
    if (arxivId.test(id)) url.searchParams.set('id_list',id)
    else {
      if (id!==term || !/[\p{L}\p{N}]/u.test(term) || /["\\]/.test(term)) throw bad()
      // A single phrase, not user-provided arXiv query syntax or a category filter.
      url.searchParams.set('search_query','all:"'+term+'"')
    }
    url.searchParams.set('start','0')
    url.searchParams.set('max_results','6')
    return {url:url.href,id:arxivId.test(id)?id:null}
  }
  if (provider!=='crossref') throw bad()
  const id=term.replace(/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)/i,'')
  const url=new URL('https://api.crossref.org/works')
  if (id!==term || /^10\.\d+\//.test(term)) {
    if (!doiValid(id)) throw bad()
    url.pathname+='/'+id.split('/').map(encodeURIComponent).join('/')
    return {url:url.href,id}
  }
  if (!/[\p{L}\p{N}]/u.test(term)) throw bad()
  url.searchParams.set('query.bibliographic',term)
  url.searchParams.set('filter','type:journal-article')
  url.searchParams.set('rows','12')
  url.searchParams.set('select','title,author,published,DOI,container-title,type')
  return {url:url.href,id:null}
}

function clean(s,limit=300) {
  if (typeof s!=='string') return ''
  const named={amp:'&',quot:'"',gt:'>',lt:'<',apos:"'",nbsp:' '}
  return s.slice(0,2000).replace(/<[^>]{1,120}>/g,'').replace(/&(amp|quot|gt|lt|apos|nbsp|#\d{1,7}|#x[\da-fA-F]{1,6});/g,
    (_,name)=>{
      if (name[0]!=='#') return named[name]
      const n=name[1]==='x'?parseInt(name.slice(2),16):Number(name.slice(1))
      return n<=0x10ffff && (n<0xd800 || n>0xdfff) ? String.fromCodePoint(n) : ''
    }).replace(/[\p{Cc}\p{Cf}\s]+/gu,' ').trim().slice(0,limit)
}
const yearOf = n=>Number.isInteger(n) && n>=1000 && n<=new Date().getUTCFullYear()+2 ? n : null
const asDoi = s=>s.split('/').map(encodeURIComponent).join('/')

function crossref(text,id) {
  const {status,message,'message-type':kind}=JSON.parse(text)
  if (status!=='ok' || !message || kind!==(id?'work':'work-list')) throw unavailable()
  const records=id?[message]:message.items
  if (!Array.isArray(records) || records.length>12) throw unavailable()
  const items=[],seen=new Set()
  for (const r of records) {
    const doi=r?.DOI
    if (id && (!doiValid(doi)||doi.toLowerCase()!==id.toLowerCase())) throw unavailable()
    if (r?.type!=='journal-article' || !doiValid(doi) || seen.has(doi.toLowerCase())) continue
    const title=clean(r.title?.[0]), venue=clean(r['container-title']?.[0],130)
    if (!title || (!id && title===venue && !r.author?.length)) continue
    const authors=Array.isArray(r.author)?r.author.slice(0,8).map(a=>clean(a?.name || [a?.given,a?.family].join(' '),100)).filter(Boolean):[]
    const year=yearOf(r.published?.['date-parts']?.[0]?.[0])
    seen.add(doi.toLowerCase())
    items.push({title,authors,year,url:'https://doi.org/'+asDoi(doi),doi,...(venue?{venue}:{})})
    if (items.length===6) break
  }
  return items
}

// Extract the subset of the official Atom feed needed for a citation only.
// No XML entity expansion, remote DTDs, embedded HTML or arbitrary link targets.
function atom(text,id) {
  if (/<!(?:DOCTYPE|ENTITY|\[CDATA)/i.test(text) || !/<feed\b[^>]*xmlns=["']http:\/\/www\.w3\.org\/2005\/Atom["']/.test(text) ||
      !/<\/feed>\s*$/.test(text)) throw unavailable()
  const total=Number(text.match(/<opensearch:totalResults\b[^>]*>\s*(\d+)\s*<\/opensearch:totalResults>/)?.[1])
  const entries=text.split(/<entry(?:\s[^>]*)?>/).slice(1)
  if (!Number.isSafeInteger(total) || entries.length>6 || entries.length>total || (total>0 && !entries.length)) throw unavailable()
  const items=[]
  for (const fragment of entries) {
    const end=fragment.indexOf('</entry>')
    if (end<0) throw unavailable()
    const row=fragment.slice(0,end)
    const number=row.match(/<id\b[^>]*>\s*https?:\/\/arxiv\.org\/abs\/([^\s<]{1,80})\s*<\/id>/)?.[1]
    const title=clean(row.match(/<title\b[^>]*>([^<]+)<\/title>/)?.[1])
    if (!number || !arxivId.test(number) || !title || title==='Error') throw unavailable()
    if (id && id!==number && id!==number.replace(/v\d+$/,'')) throw unavailable()
    const authors=Array.from(row.matchAll(/<author\b[^>]*>\s*<name\b[^>]*>([^<]+)<\/name>/g),m=>clean(m[1],100)).filter(Boolean).slice(0,8)
    const year=yearOf(Number(row.match(/<published\b[^>]*>\s*(\d{4})-/)?.[1]))
    const doi=clean(row.match(/<arxiv:doi\b[^>]*>([^<]+)<\/arxiv:doi>/)?.[1])
    items.push({title,authors,year,url:'https://arxiv.org/abs/'+number,...(doiValid(doi)?{doi}:{})})
  }
  return items
}

async function request(provider,{url,id}) {
  const gate=gates[provider]
  if (gate.busy || gate.after>Date.now()+gate.gap) throw unavailable()
  gate.busy=true
  let response
  try {
    const delay=gate.after-Date.now()
    if (delay>0) await new Promise(resolve=>setTimeout(resolve,delay))
    const preprint=provider==='arxiv'
    gate.after=Date.now()+gate.gap
    response=await fetch(url,{signal:AbortSignal.timeout(13500),redirect:'error',credentials:'omit',
      headers:{Accept:preprint?'application/atom+xml':'application/json','User-Agent':'MARX-Reading/2.5'}})
    if (response.status===429 || response.status===503) {
      const retry=response.headers.get('retry-after')||''
      const ms=/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now()
      gate.after=Date.now()+Math.max(30000,Number.isFinite(ms)?ms:0)
    }
    if (response.status===404 && id && !preprint) return []
    const mime=response.headers.get('content-type')?.split(';')[0].toLowerCase().trim()
    if (!response.ok || mime!==(preprint?'application/atom+xml':'application/json')) throw unavailable()
    const chunks=[]
    let size=0
    for await (const chunk of response.body) {
      size+=chunk.length
      if (size>768*1024) throw unavailable()
      chunks.push(chunk)
    }
    const text=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))
    return preprint?atom(text,id):crossref(text,id)
  } catch {throw unavailable()}
  finally {
    if (response?.body && !response.body.locked) await response.body.cancel().catch(()=>{})
    gate.busy=false
  }
}

export async function findPapers(provider,query) {
  const spec=requestFor(provider,query)
  const key=spec.url
  const now=Date.now()
  for (const [k,saved] of results) if (saved.until<=now) results.delete(k)
  if (results.has(key)) return structuredClone(results.get(key).items)
  if (!pending.has(key)) pending.set(key,request(provider,spec).then(items=>{
    if (results.size>=24) results.delete(results.keys().next().value)
    results.set(key,{items,until:Date.now()+600000})
    return items
  }).finally(()=>pending.delete(key)))
  return structuredClone(await pending.get(key))
}
