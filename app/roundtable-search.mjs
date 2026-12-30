const fault = code => Object.assign(new Error('Roundtable search unavailable'), {code})
const clean = (s,n) => typeof s==='string'
  ? s.replace(/[\p{Cc}\p{Cf}\s]+/gu,' ').trim().slice(0,n).toWellFormed() : ''

function sourcesOf(rows) {
  if (!Array.isArray(rows)) throw fault('SEARCH')
  const sources = []
  const seen = new Set()
  for (const row of rows) {
    let url
    try { url = new URL(row.url) } catch { continue }
    if (url.protocol!=='https:' || url.username || url.password || url.port || url.href.length>1500 || seen.has(url.href)) continue
    const snippet = clean(row.snippet,450) || clean(row.summary,450)
    if (!snippet) continue
    seen.add(url.href)
    sources.push({no:sources.length+1,title:clean(row.title,180)||url.hostname,url:url.href,
      date:clean(row.publishedAt,40),snippet})
    if (sources.length===5) break
  }
  if (!sources.length) throw fault('EMPTY_SEARCH')
  return sources
}

// OpenAlex returns an inverted index. Read only the start of the abstract.
// Reject unbounded offsets from remote documents before allocating any slots.
function excerpt(index) {
  if (!index || typeof index!=='object' || Array.isArray(index)) return ''
  const words = []
  for (const [word,positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) continue
    for (const i of positions) {
      if (Number.isInteger(i) && i>=0 && i<450) words[i] = word.slice(0,450)
    }
  }
  return words.join(' ')
}

async function openAlex(query,signal) {
  const url = new URL('https://api.openalex.org/works')
  url.search = new URLSearchParams({search:query,filter:'has_abstract:true,is_retracted:false',
    select:'id,title,publication_date,doi,abstract_inverted_index',per_page:5})
  const response = await fetch(url,{signal,redirect:'error',credentials:'omit',headers:{Accept:'application/json'}})
  if (!response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type'))) {
    await response.body?.cancel().catch(()=>{})
    throw fault([402,429].includes(response.status)?'SEARCH_QUOTA':'SEARCH')
  }
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size>256*1024) throw fault('SEARCH')
    chunks.push(chunk)
  }
  const {results} = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
  if (!Array.isArray(results)) throw fault('SEARCH')
  return results.slice(0,5).map(row=>({
    url:/^https:\/\/doi\.org\/10\.\d+\/[^\s]+$/i.test(row?.doi) ? row.doi :
      /^https:\/\/openalex\.org\/W\d+$/.test(row?.id) ? row.id : '',
    title:row?.title,publishedAt:row?.publication_date,snippet:excerpt(row?.abstract_inverted_index)
  }))
}

// Unlike search(), DSH's credential preflight accepts no abort signal. Don't
// leave the one active search slot occupied if a credential store stalls.
async function ready(web,signal) {
  if (!web?.searchReady || !web.search) return false
  const {promise,reject} = Promise.withResolvers()
  const abort = ()=>reject(signal.reason)
  signal.addEventListener('abort',abort,{once:true})
  try { return await Promise.race([web.searchReady(),promise]) }
  finally { signal.removeEventListener('abort',abort) }
}

// DSH can report ready, then fail when it resolves credentials outside a chat
// session. Keep provider messages, endpoints and credential details off the wire.
function searchFailure(error) {
  const status = Number(error?.status ?? /^DeepSeek API error \(HTTP (\d{3})\)/.exec(error?.message)?.[1])
  if ([402,429].includes(status) || ['SEARCH_QUOTA','QUOTA','RATE_LIMIT','ACCOUNT_QUOTA'].includes(error?.code)) return 'SEARCH_QUOTA'
  if ([401,403].includes(status) || ['SEARCH_CONFIG','WEB_PROVIDER_CONFIGURED_MISSING','WEB_PROVIDER_CONFIGURED_UNAVAILABLE',
    'WEB_PROVIDER_CREDENTIAL_MISSING','WEB_PROVIDER_MISCONFIGURED','WEB_PROVIDER_AMBIGUOUS','WEB_PROVIDER_UNAVAILABLE',
    'AUTH','MISSING_CREDENTIAL','INVALID_CREDENTIAL','ACCOUNT_SIGN_IN_REQUIRED','ACCOUNT_TOKEN_INVALID'].includes(error?.code)) return 'SEARCH_CONFIG'
  if (error?.name==='TimeoutError' || [408,504].includes(status)) return 'SEARCH_TIMEOUT'
  return 'SEARCH'
}

// The user chooses one service per request. Never retry on another provider or
// derive a query from the topic, private materials, or earlier meeting turns.
export async function searchRoundtable(ctx,{query,engine='dsh'},parent) {
  if (!['dsh','openalex'].includes(engine) || typeof query!=='string' || query.length>120 ||
    !query.trim() || !query.isWellFormed() || /[\p{Cc}]/u.test(query)) throw fault('INVALID')
  query = query.trim()
  const timeout = AbortSignal.timeout(45000)
  const signal = parent ? AbortSignal.any([parent,timeout]) : timeout
  signal.throwIfAborted()
  let rows
  try {
    if (engine==='openalex') {
      rows = await openAlex(query,signal)
    } else {
      // Roundtables run outside a DSH model request. Let DSH use the same
      // standalone route for readiness and execution, including any explicit
      // provider and billing overrides. A chat model ID can select an account
      // check that the actual search cannot reproduce without a chat session.
      const web = ctx.get('web')
      if (!await ready(web,signal)) throw fault('SEARCH_CONFIG')
      signal.throwIfAborted()
      rows = (await web.search({query,maxResults:5},signal))?.sources
    }
    signal.throwIfAborted()
  } catch (error) {
    parent?.throwIfAborted()
    throw fault(timeout.aborted?'SEARCH_TIMEOUT':searchFailure(error))
  }
  return sourcesOf(rows)
}
