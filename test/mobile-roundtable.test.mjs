import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { before, test } from 'node:test'
import { Script } from 'node:vm'

let script
before(() => {
  const dir = mkdtempSync(join(tmpdir(),'marx-mobile-test-'))
  try {
    execFileSync(process.execPath,[join(import.meta.dirname,'../android/prepare-assets.mjs'),dir])
    const page = readFileSync(join(dir,'index.html'),'utf8')
    script = new Script(page.match(/<script>([\s\S]*?)<\/script>/)[1])
  } finally { rmSync(dir,{recursive:true,force:true}) }
})

// Relaunch the actual packaged page against the same WebView storage. Only
// completed messages cross this simulated native bridge, never credentials.
function launch(store, {full = false, approve = true} = {}) {
  const localStorage = {
    get length() { return store.size },
    key: n => [...store.keys()][n],
    getItem: key => store.get(key) ?? null,
    setItem(key,value) {
      if (full) throw Error('quota')
      store.set(key,value)
    },
    removeItem: key => store.delete(key)
  }
  const nodes = {}
  const createElement = () => ({
    children:[],value:'',textContent:'',
    replaceChildren(...items) { this.children = items },
    append(...items) { this.children.push(...items) },
    setAttribute() {}, addEventListener() {}, scrollIntoView() {}
  })
  const document = {documentElement:{},createElement,querySelectorAll:() => [],
    getElementById:id => nodes[id] ??= createElement()}
  const window = {addEventListener(type,fn) { this[type] = fn },scrollTo() {}}
  const calls = []
  const port = {postMessage(message) {
    const {type,value} = JSON.parse(message)
    if (type === 'call') calls.push(value)
  }}
  const receive = (type,value) => port.onmessage({data:JSON.stringify({type,value})})
  script.runInNewContext({document,window,localStorage,confirm:() => approve,scrollY:0})
  window.message({data:'MARX',ports:[port]})
  nodes.chatTab.onclick()
  nodes.debate.onclick()
  return {
    nodes,calls,receive,
    model:() => receive('model','test'),
    choose(key) { nodes.history.value = key; nodes.history.onchange() },
    send(text = '') { nodes.draft.value = text; nodes.send.onclick() },
    answer(...texts) { for (const text of texts) receive('answer',text) },
    log:() => nodes.log.children.flatMap(row => row.children.map(node => node.textContent)).join('\n'),
    packet:(index = -1) => JSON.parse(calls.at(index)[1].content)
  }
}

test('手机分场保存，重启后可离线打开，再追加多轮。每轮只发送本场上轮快照并保留旧总结', () => {
  const store = new Map([['marx.notes','私人笔记']])
  const first = launch(store)
  first.model()
  first.nodes.two.onclick()
  first.send('住房租金')
  first.answer('初评甲','初评乙','初评丙','回应甲','回应乙','回应丙','首场总结')
  assert.equal(first.calls.length,7)
  const key = first.nodes.history.value
  first.nodes.newMeeting.onclick()
  first.nodes.one.onclick()
  first.send('另一场')
  first.answer('A','B','C','他场总结')
  assert.notEqual(first.nodes.history.value,key)

  const next = launch(store)
  assert.equal(next.nodes.history.children.length,3)
  next.choose(key)
  assert.ok(next.nodes.send.hidden)
  assert.match(next.log(),/第 2 轮[\s\S]*首场总结/)
  assert.doesNotMatch(next.log(),/另一场|他场总结|私人笔记/)
  assert.equal(next.calls.length,0)
  next.model()
  assert.equal(next.nodes.send.textContent,'追加一轮')
  next.send('可用什么证据？')
  next.answer('三甲','三乙','三丙','第三轮总结')
  assert.equal(next.calls.length,4)
  const packet = next.packet(0)
  assert.deepEqual(packet,next.packet(1))
  assert.deepEqual(packet,next.packet(2))
  assert.equal(packet.topic,'住房租金')
  assert.equal(packet.followup,'可用什么证据？')
  assert.deepEqual(packet.previous.turns.map(t => t.content),['回应甲','回应乙','回应丙'])
  assert.equal(packet.previous.summary,'首场总结')
  assert.deepEqual(next.packet().replies.map(t => t.content),['三甲','三乙','三丙'])
  next.send()
  assert.equal(next.packet().previous.summary,'第三轮总结')
  assert.equal(next.packet().previous.focus,'可用什么证据？')
  assert.doesNotMatch(JSON.stringify(next.packet()),/初评|首场总结/)
  next.answer('四甲','四乙','四丙','第四轮总结')
  assert.equal(next.calls.length,8)
  assert.doesNotMatch(JSON.stringify(next.calls),/另一场|他场总结|私人笔记/)
  next.nodes.saveChat.onclick()
  assert.match(store.get('marx.notes'),/首场总结[\s\S]*第 3 轮[\s\S]*第三轮总结[\s\S]*第 4 轮[\s\S]*第四轮总结/)
  const reloaded = launch(store)
  reloaded.choose(key)
  assert.equal(reloaded.log(),next.log())
  reloaded.nodes.clearChat.onclick()
  assert.ok(!store.has(key))
  assert.ok(store.has(first.nodes.history.value))
  assert.ok(store.has('marx.notes'))
})

test('手机中途停止和主持人失败后只重试缺失发言，保持原席位与轮次', () => {
  const store = new Map()
  const first = launch(store)
  first.model()
  first.nodes.two.onclick()
  first.send('工时')
  first.answer('甲')
  const key = first.nodes.history.value
  first.nodes.stop.onclick()
  first.answer('已取消')
  const next = launch(store,{approve:false})
  next.model()
  next.choose(key)
  assert.equal(next.nodes.send.textContent,'继续讨论')
  next.send()
  assert.equal(next.calls[0][0].content,first.calls[1][0].content)
  next.answer('乙','丙','答甲','答乙','答丙')
  assert.equal(next.calls.length,6)
  assert.deepEqual(next.packet().openings.map(t => t.content),['甲','乙','丙'])
  next.receive('failure','network')
  next.send()
  assert.deepEqual(next.packet(),next.packet(-2))
  next.answer('总结')
  assert.doesNotMatch(next.log(),/已取消/)
  assert.equal(next.nodes.send.textContent,'追加一轮')
  next.nodes.clearChat.onclick()
  assert.ok(store.has(key))
})

test('损坏记录不影响其他本机记录，写入失败时提示备份，普通对话与圆桌草稿分离', () => {
  const store = new Map([['marx.roundtable.v1.bad','{'],['marx.reader.language','en']])
  const app = launch(store,{full:true})
  app.model()
  assert.match(app.nodes.archiveStatus.textContent,/could not be read/)
  app.nodes.talk.onclick()
  app.nodes.draft.value = 'Chat draft'
  app.nodes.debate.onclick()
  assert.equal(app.nodes.draft.value,'')
  app.send('Housing')
  app.answer('A','B','C','Summary')
  assert.match(app.nodes.archiveStatus.textContent,/could not be saved/)
  assert.equal(app.nodes.send.textContent,'Add a round')
  assert.doesNotMatch(JSON.stringify(app.calls),/Chat draft/)
  assert.match(app.log(),/Summary/)
  app.nodes.talk.onclick()
  assert.equal(app.nodes.draft.value,'Chat draft')
  assert.equal(store.size,2)
})
