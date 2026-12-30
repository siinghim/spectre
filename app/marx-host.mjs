import { fork } from 'node:child_process'
import { join } from 'node:path'
import { MemoryStore } from './memory-store.mjs'
import { installRecall } from './memory-context.mjs'
import { checkAnalysis } from './indicators.mjs'
import { checkLookup } from './discovery.mjs'
import { createRoundtable } from './roundtable.mjs'
import { RoundtableStore } from './roundtable-store.mjs'

// The UI and the preset each resolve the active project through the host.
export const inject = ['webServer', 'workspaceRegistry', 'systemPrompt', 'agents', 'agentPresets']
const invalid = () => { throw Object.assign(new Error('Invalid request'), {code:'INVALID'}) }
const searchErrors=['SEARCH','SEARCH_CONFIG','SEARCH_QUOTA','SEARCH_TIMEOUT','EMPTY_SEARCH','PREVIEW_EXPIRED']

export function studyService(registry, store) {
  function owner(sessionId) {
    if (typeof sessionId !== 'string' || !sessionId || sessionId.length > 256) return
    return registry.resolveBySession(sessionId)?.id
  }
  return {
    recall(sessionId) {
      try {
        const project = owner(sessionId)
        return project ? store.recall(project) : ''
      } catch { return '' }
    },
    request({ sessionId, workspaceId, ...change }) {
      const project = owner(sessionId)
      if (!project || project !== workspaceId) {
        throw Object.assign(new Error('Workspace unavailable'), {code:'SCOPE'})
      }
      if (change.action === 'read') return store.read(project)
      return store.mutate(project, change)
    }
  }
}

export function jsonRoute(path, operation, stream = false) {
  return { kind: 'exact', path, auth: 'required', async handler(req, res, peer) {
    const send = (status, data) => {
      res.writeHead(status, {'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store'})
      res.end(JSON.stringify(data))
    }
    const host = req.headers.host
    if (peer?.principal?.kind !== 'owner' || peer.signal?.aborted ||
        !/^127\.0\.0\.1:\d+$/.test(host) || req.headers.origin !== 'http://' + host ||
        req.headers['x-marx-client'] !== '1') return send(403, {error:'FORBIDDEN'})
    if (req.method !== 'POST') return send(405, {error:'METHOD'})
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'])) return send(415, {error:'TYPE'})
    try {
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > (stream ? 24576 : 8192)) return send(413, {error:'SIZE'})
        chunks.push(chunk)
      }
      let data
      try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { invalid() }
      if (!data || typeof data !== 'object' || Array.isArray(data)) invalid()
      if (peer.signal?.aborted) return send(403, {error:'FORBIDDEN'})
      const disconnected = new AbortController()
      res.once?.('close',()=>disconnected.abort())
      const signal = peer.signal ? AbortSignal.any([peer.signal,disconnected.signal]) : disconnected.signal
      if (!stream) return send(200, await operation(data,signal))
      const emit = event => {
        if (res.destroyed || peer.signal?.aborted) return
        if (!res.headersSent) res.writeHead(200, {'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store'})
        res.write(JSON.stringify(event)+'\n')
      }
      try {
        await operation(data,signal,emit)
      } catch(error) {
        const allowed=['BUSY','INVALID','CONFIG','QUOTA','TOO_FEW','HOST','STORAGE','CONFLICT',...searchErrors]
        emit({type:'error',code:allowed.includes(error.code)?error.code:error.name==='TimeoutError'?'TIMEOUT':'MODEL'})
      }
      if (!res.destroyed) res.end()
    } catch (error) {
      if (res.destroyed) return
      const status = searchErrors.includes(error.code)?503:new Map([['SCOPE',403],['CONFLICT',409],['INVALID',400],['BUSY',429],['OFFLINE',503]]).get(error.code)
      send(status || 500, {error:status ? error.code : 'UNAVAILABLE'})
    }
  } }
}

// One short-lived process shares a bounded catalogue cache across searches.
export function archiveService() {
  let child, idle, seq = 0
  const pending = new Map()
  function close() {
    clearTimeout(idle)
    if (child?.connected) child.disconnect()
    child = undefined
    for (const finish of [...pending.values()]) finish(null)
  }
  function start() {
    const env = { HTTPS_PROXY: process.env.MARX_HTTPS_PROXY || '', NO_PROXY: process.env.NO_PROXY || '' }
    for (const key of ['SystemRoot','SYSTEMROOT','WINDIR','TEMP','TMP','PATH','HOME','USERPROFILE','DSH_HOME']) {
      if (process.env[key]) env[key] = process.env[key]
    }
    const worker = fork(new URL('./archive-worker.mjs', import.meta.url), [], {
      env, windowsHide: true, execArgv: ['--use-env-proxy','--use-system-ca'], stdio: ['ignore','ignore','ignore','ipc']
    })
    worker.on('message', ({id, result}) => pending.get(id)?.(result))
    for (const event of ['error','exit','disconnect']) worker.once(event, () => {
      if (child === worker) close()
    })
    return worker
  }
  function search({ query }) {
    if (typeof query !== 'string' || !query.trim() || query.length > 100) invalid()
    return send({query})
  }
  function economic(data) {
    return send({analysis:checkAnalysis(data)})
  }
  function lookup(data) {
    return send({lookup:checkLookup(data)})
  }
  function send(payload) {
    const offline = () => Object.assign(new Error('Archive unavailable'), {code:'OFFLINE'})
    if (pending.size >= 4) throw offline()
    clearTimeout(idle)
    child ??= start()
    const id = ++seq
    return new Promise((resolve, reject) => {
      const sheet = [payload.analysis?.indicator,payload.analysis?.compareIndicator].some(id=>id?.startsWith('epwt_'))
      const timer = setTimeout(() => pending.get(id)?.(null), sheet ? 42000 : 23000)
      pending.set(id, result => {
        pending.delete(id)
        clearTimeout(timer)
        if (!pending.size && child) idle = setTimeout(close, 10 * 60 * 1000).unref()
        if (result?.lookupError) reject(Object.assign(new Error('Lookup unavailable'),{code:result.lookupError}))
        else if (result) resolve(result)
        else reject(offline())
      })
      child.send({id,...payload}, error => { if (error) pending.get(id)?.(null) })
    })
  }
  return { search, economic, lookup, close }
}

export function apply(ctx) {
  const roundtable = createRoundtable(ctx,new RoundtableStore(join(process.env.DSH_HOME,'marx-roundtables.sqlite')))
  ctx.effect(() => () => roundtable.close())
  ctx.effect(() => ctx.webServer.register(jsonRoute('/marx/roundtable/info', roundtable.info)))
  ctx.effect(() => ctx.webServer.register(jsonRoute('/marx/roundtable/search', roundtable.search)))
  ctx.effect(() => ctx.webServer.register(jsonRoute('/marx/roundtable/history', roundtable.history)))
  ctx.effect(() => ctx.webServer.register(jsonRoute('/marx/roundtable/stop', roundtable.stop)))
  ctx.effect(() => ctx.webServer.register(jsonRoute('/marx/roundtable', roundtable.run, true)))
  const store = new MemoryStore(join(process.env.DSH_HOME, 'marx-memory.sqlite'))
  const service = studyService(ctx.workspaceRegistry, store)
  const archive = archiveService()
  ctx.effect(() => () => { archive.close(); store.close() })
  installRecall(ctx, service)
  ctx.effect(() => ctx.webServer.register(jsonRoute('/marx/memory', service.request)))
  ctx.effect(() => ctx.webServer.register(jsonRoute('/marx/archive', archive.search)))
  ctx.effect(() => ctx.webServer.register(jsonRoute('/marx/economic', archive.economic)))
  ctx.effect(() => ctx.webServer.register(jsonRoute('/marx/lookup', archive.lookup)))
}
