// Callers build URLs exclusively from a local catalogue or validated indicator parameters.
// No redirects, credentials or persistent cache. Pending identical lookups share a request.
const waiting = new Map()
const nextPage = new Map()
const started = []
const offline = () => Object.assign(new Error('公开来源暂不可用或返回格式不符，请稍后重试。'), { code: 'OFFLINE' })

async function request(url, format) {
  const html = format === 'html'
  const csv = format === 'csv'
  const sheet = format === 'epwt'
  let response
  try {
    if (html) {
      const host = new URL(url).hostname
      const now = Date.now()
      const start = Math.max(now, nextPage.get(host) || 0)
      if (start - now > 2500) throw offline()
      nextPage.set(host, start + 1050)
      if (start > now) await new Promise(resolve => setTimeout(resolve,start-now))
    }
    response = await fetch(url, {
      redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(sheet ? 38000 : 20000),
      headers: { Accept: html ? 'text/html,application/xhtml+xml' : csv ? 'text/csv' :
        sheet ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/octet-stream' : 'application/json,application/octet-stream' }
    })
    const mime = response.headers.get('content-type')?.split(';')[0].toLowerCase().trim()
    const allowed = html ? ['text/html','application/xhtml+xml'] : csv ? ['text/csv'] : ['application/json','application/octet-stream']
    if (!response.ok || !(sheet ? ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/octet-stream'].includes(mime) : allowed.includes(mime))) throw offline()
    let size = 0
    const chunks = []
    for await (const chunk of response.body) {
      size += chunk.length
      if (size > (sheet ? 5_142_648 : html ? 2 * 1024 * 1024 : 256 * 1024)) throw offline()
      chunks.push(chunk)
    }
    const bytes = Buffer.concat(chunks)
    if (html || sheet) return bytes
    const text = new TextDecoder('utf-8', {fatal:true}).decode(bytes)
    return csv ? text : JSON.parse(text)
  } catch {
    if (response?.body && !response.body.locked) await response.body.cancel().catch(() => {})
    throw offline()
  }
}

export function readPublic(url, format) {
  const key = format + ':' + url
  if (waiting.has(key)) return waiting.get(key)
  const now = Date.now()
  while (started.length && started[0] <= now - 60000) started.shift()
  if (waiting.size >= 6 || started.length >= 30) throw offline()
  started.push(now)
  const task = request(url, format).finally(() => waiting.delete(key))
  waiting.set(key, task)
  return task
}
