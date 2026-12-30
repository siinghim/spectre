import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { Script } from 'node:vm'

const root = resolve(import.meta.dirname, '..')
const read = path => readFileSync(resolve(root, path), 'utf8')
const { version } = JSON.parse(read('package.json'))
const prefix = 'MARX-' + version + '-'
const manuals = ['INSTALL.zh-CN.md', 'INSTALL.en.md']
const packages = ['win-x64-setup.exe', 'win-x64.zip', 'ubuntu-amd64-bootstrap.deb', 'android.apk', 'ubuntu-amd64.deb']
const hash = data => createHash('sha256').update(data).digest('hex')
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'marx-release-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}
const run = (...args) => execFileSync(process.execPath, args, { cwd: root, stdio: 'pipe' })

test('下载链接、两份手册和各平台的发行文件名对应同一版本', () => {
  const home = read('README.md')
  for (const suffix of packages) {
    assert.ok(home.includes('/releases/download/v' + version + '/' + prefix + suffix), suffix)
    for (const file of manuals) {
      const guide = read('docs/' + file)
      assert.ok(guide.includes('/releases/tag/v' + version))
      assert.ok(guide.includes(suffix), file + ' ' + suffix)
    }
  }
})

test('手机离线页仅使用一个通过 CSP 校验的内联脚本', t => {
  const dir = temp(t)
  run('android/prepare-assets.mjs', dir)
  assert.deepEqual(readdirSync(dir), ['index.html'])
  const page = read(join(dir, 'index.html'))
  const scripts = [...page.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)]
  assert.equal(scripts.length, 1)
  assert.equal(scripts[0][1], '')
  const source = scripts[0][2]
  new Script(source)
  const digest = createHash('sha256').update(source).digest('base64')
  assert.ok(page.includes("script-src 'sha256-" + digest + "'"))
  for (const tab of ['lessonTab', 'booksTab', 'chatTab', 'resourcesTab', 'notesTab'])
    assert.ok(page.includes('id="' + tab + '"'))
})

test('手机普通对话复用桌面分析方法，圆桌发言和主持不带入这段指令', t => {
  const dir = temp(t)
  run('android/prepare-assets.mjs', dir)
  const script = new Script(read(join(dir, 'index.html')).match(/<script>([\s\S]*?)<\/script>/)[1])
  const tutor = read('app/tutor.md').replace(/\r\n?/g, '\n')
  const method = tutor.match(/^## 现实问题的政治经济学分析\n[\s\S]+?(?=^## )/m)[0].trim()

  // Capture the generated page's WebMessagePort traffic without a WebView or API key.
  const createElement = () => ({ append() {}, replaceChildren() {}, setAttribute() {}, addEventListener() {} })
  const nodes = {}
  const document = {
    documentElement: {}, createElement, querySelectorAll: () => [],
    getElementById: id => nodes[id] ??= createElement()
  }
  const calls = []
  const port = { postMessage: message => calls.push(JSON.parse(message).value) }
  const receive = (type, value) => port.onmessage({ data: JSON.stringify({ type, value }) })
  const window = { addEventListener(type, fn) { this[type] = fn } }
  script.runInNewContext({ document, window, localStorage: { getItem: () => null } })
  window.message({ data: 'MARX', ports: [port] })
  receive('model', 'test')

  nodes.draft.value = '为什么自动化后工时没变？'
  nodes.send.onclick()
  const [system, question] = calls.shift()
  assert.equal(system.role, 'system')
  assert.ok(system.content.includes(method))
  assert.match(system.content, /no tools or live web access/)
  assert.doesNotMatch(system.content, /mcp__marx__|web_search/)
  assert.equal(question.content, '为什么自动化后工时没变？')
  receive('answer', '普通对话回复')

  nodes.debate.onclick()
  nodes.draft.value = '讨论工时'
  nodes.send.onclick()
  for (let i = 0; i < 3; i++) receive('answer', '模拟发言')
  assert.equal(calls.length, 4)
  assert.match(calls.at(-1)[0].content, /As moderator/)
  for (const messages of calls) assert.doesNotMatch(JSON.stringify(messages), /现实问题的政治经济学分析|普通对话回复/)
})

test('只汇总发行附件，逐个校验，拒绝与 Windows 清单不符的安装程序', t => {
  const dir = temp(t)
  const output = join(dir, 'release')
  const files = packages.map(suffix => prefix + suffix)
  for (const name of [...files, 'corpus.local.json', 'test.jks']) writeFileSync(join(dir, name), name)
  writeFileSync(join(dir, 'SHA256SUMS.txt'), files.slice(0, 2).map(n => hash(n) + '  ' + n).join('\r\n'))
  const collect = dest => run('packaging/assemble.mjs', dir, dir, dir, dest)
  collect(output)
  assert.deepEqual(readdirSync(output).sort(), [...files, ...manuals, 'SHA256SUMS.txt'].sort())
  const rows = read(join(output, 'SHA256SUMS.txt')).trim().split('\n')
  assert.equal(rows.length, files.length + manuals.length)
  for (const name of [...files, ...manuals])
    assert.ok(rows.includes(hash(readFileSync(join(output, name))) + '  ' + name))
  writeFileSync(join(dir, files[0]), 'changed')
  assert.throws(() => collect(join(dir, 'retry')), /Windows build hash mismatch/)
})
