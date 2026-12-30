import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import { jsonRoute, studyService } from '../app/marx-host.mjs'
import { MemoryStore } from '../app/memory-store.mjs'
import { installRecall } from '../app/memory-context.mjs'

test('仅在匹配预设和工作区时召回，项目不可用时不干扰对话', () => {
  let entry, preset = 'gongdu'
  const ctx = {
    agents: {get: id => id === 'active' && {ctx:{}}},
    agentPresets: {composedPreset: () => preset},
    systemPrompt: {context: def => { entry = def }}
  }
  installRecall(ctx, {recall: () => '{{学习进度}}'})
  assert.equal(entry.interpolate, false)
  assert.equal(entry.text({}), '')
  assert.equal(entry.text({session:{id:'unknown'}}), '')
  assert.equal(entry.text({session:{id:'active'}}), '{{学习进度}}')
  preset = 'standard'
  assert.equal(entry.text({session:{id:'active'}}), '')
  const unavailable = studyService({resolveBySession(){throw Error('not ready')}}, null)
  assert.equal(unavailable.recall('active'), '')
})

// Exercise the same handler as Harness, without binding a socket or reading a profile.
const owner = { principal: { kind: 'owner' } }
const address = '127.0.0.1:43210'
async function send(route, body, { peer = owner, method = 'POST', headers, chunks, afterRead } = {}) {
  const req = {
    method,
    headers: {
      host: address, origin: 'http://' + address, 'content-type': 'application/json; charset=utf-8',
      'x-marx-client': '1', ...headers
    },
    async *[Symbol.asyncIterator]() {
      yield* chunks ?? [Buffer.from(JSON.stringify(body))]
      afterRead?.()
    }
  }
  let status, result
  await route.handler(req, {
    writeHead(code, values) {
      status = code
      assert.equal(values['Cache-Control'], 'no-store')
      assert.match(values['Content-Type'], /^application\/json/)
    },
    end(raw) { result = JSON.parse(raw) }
  }, peer)
  return { status, result }
}

test('圆桌逐行发送事件，断开连接时中止工作，不泄露服务商异常', async () => {
  for (const drop of [true,false]) {
    const rows=[]
    const req={
      method:'POST',
      headers:{host:address,origin:'http://'+address,'content-type':'application/json','x-marx-client':'1'},
      async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify({materials:'学'.repeat(3000)}))}
    }
    const res=Object.assign(new EventEmitter(),{
      writeHead(code,headers){
        assert.equal(code,200)
        assert.equal(headers['Cache-Control'],'no-store')
        assert.match(headers['Content-Type'],/^application\/x-ndjson/)
        this.headersSent=true
      },
      write(line){assert.ok(line.endsWith('\n'));rows.push(JSON.parse(line))},
      end(){this.finished=true}
    })
    let signal
    const route=jsonRoute('/marx/roundtable',(data,s,emit)=>{
      signal=s
      emit({type:'start',size:data.materials.length})
      if(drop){res.destroyed=true;res.emit('close')}
      throw new Error('PRIVATE')
    },true)
    await route.handler(req,res,owner)
    assert.equal(signal.aborted,drop)
    assert.deepEqual(rows,drop?[{type:'start',size:3000}]:[{type:'start',size:3000},{type:'error',code:'MODEL'}])
    assert.equal(!!res.finished,!drop)
  }
})

test('本机记忆接口要求登录本人、同源 JSON 和有效连接', async () => {
  let calls = 0
  const route = jsonRoute('/marx/memory', () => ({ count: ++calls }))
  assert.equal(route.auth, 'required')
  assert.equal(route.kind, 'exact')
  const abort = new AbortController()
  for (const options of [
    { peer: null },
    { peer: { principal: { kind: 'guest' } } },
    { headers: { origin: undefined } },
    { headers: { origin: 'http://127.0.0.1:43211' } },
    { headers: { host: 'example.org', origin: 'http://example.org' } },
    { headers: { 'x-marx-client': undefined } },
    { peer: { ...owner, signal: abort.signal }, afterRead: () => abort.abort() },
    { peer: { ...owner, signal: abort.signal } }
  ]) assert.equal((await send(route, {}, options)).status, 403)
  assert.equal((await send(route, {}, { method: 'GET' })).status, 405)
  assert.equal((await send(route, {}, { headers: { 'content-type': 'text/plain' } })).status, 415)
  assert.equal(calls, 0)
  assert.deepEqual(await send(route, {}), { status: 200, result: { count: 1 } })
})

test('按累计字节限制分块请求，错误只返回公开代号', async () => {
  const route = jsonRoute('/marx/memory', () => ({ok: true}))
  for (const body of ['[]', 'null', '{', '"bad"']) {
    assert.equal((await send(route, null, { chunks: [Buffer.from(body)] })).status, 400)
  }
  const json = Buffer.from('{"note":"工资"}')
  const chunks = [json.subarray(0, 10), json.subarray(10), Buffer.alloc(8192 - json.length, 32)]
  assert.equal((await send(route, null, { chunks })).status, 200)
  assert.equal((await send(route, null, { chunks: [...chunks, Buffer.from(' ')] })).status, 413)
  const broken = jsonRoute('/marx/memory', () => { throw new Error('private path, private note') })
  assert.deepEqual(await send(broken, {}), {status: 500, result: {error: 'UNAVAILABLE'}})
})

test('工作区以宿主归属为准，拒绝过期页面和旧版本写入，关闭后停止召回', async t => {
  const store = new MemoryStore(':memory:')
  t.after(() => store.close())
  const sessions = new Map([['s1', {id: 'A'}], ['s2', {id: 'A'}], ['s3', {id: 'B'}]])
  const service = studyService({resolveBySession: id => sessions.get(id)}, store)
  const route = jsonRoute('/marx/memory', service.request)
  const target = {sessionId: 's1', workspaceId: 'A'}
  const write = {...target, action: 'save', revision: 0, scope: 'project', text: '下次读第十四章'}
  assert.equal((await send(route, write)).status, 200)
  assert.equal((await send(route, write)).status, 409)
  assert.match(service.recall('s2'), /第十四章/)
  assert.equal(service.recall('s3'), '')
  assert.equal(service.recall('unknown'), '')
  for (const sessionId of ['s3', 'unknown', null]) {
    assert.equal((await send(route, {...target, sessionId, action: 'read'})).status, 403)
  }
  // A project change during the request must not silently move the pending note.
  const stale = await send(route, {...write, revision: 1}, {afterRead: () => sessions.set('s1', {id: 'B'})})
  assert.deepEqual(stale, { status: 403, result: { error: 'SCOPE' } })
  assert.equal(service.recall('s1'), '')
  assert.deepEqual(store.read('B').project.notes, [])
  const toggle = {...target, sessionId: 's2', action: 'toggle', revision: 1, scope: 'project', enabled: false}
  assert.equal((await send(route, toggle)).status, 200)
  assert.equal(service.recall('s2'), '')
  const {result} = await send(route, {...target, sessionId: 's2', action: 'read'})
  assert.equal(result.project.enabled, false)
  assert.deepEqual(result.project.notes.map(n => n.text), [write.text])
})
