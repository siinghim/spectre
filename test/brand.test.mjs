import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { bundle } from '../app/build-ui.mjs'

const read = path => readFileSync(new URL('../app/' + path, import.meta.url), 'utf8')
const manifest = JSON.parse(read('marx-ui/package.json'))
const client = bundle()

test('Harness 可发现 MARX 浏览器插件并注册侧栏、首页与主题服务', () => {
  assert.equal(manifest.name, 'marx-ui')
  assert.equal(manifest.dsh.client.platform, 'web')
  const rows = []
  runInNewContext(client, { window: { __ModuleLoader__: { load: row => rows.push(row) } } })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].id, manifest.name)
  const plugin = rows[0].factory(name => {
    assert.equal(name, 'react')
    return { createContext: () => ({}), createElement: () => {} }
  })
  for (const service of ['slots', 'theme', 'locale', 'configForms','layout','uiWorkspace']) assert.ok(plugin.inject.includes(service))
  const seats = new Set()
  let language = 'zh'
  const registered = {}
  plugin.apply({
    locale:{getSnapshot:()=>({active:language})},
    effect() {}, // Defer DOM effects. Only check registration here.
    slots: {
      inject: (_, setup) => setup(),
      register(options, component) {
        const {name} = options
        if (name==='main' || name==='sidebar.panellist') (registered[options.key ?? options.id] ??= {})[name] = options
        assert.equal(typeof component, 'function')
        seats.add(name)
      }
    }
  })
  const panels = registered['marx-resources']
  const table = registered['marx-roundtable']
  assert.equal(table.main.key,table['sidebar.panellist'].id)
  assert.equal(table['sidebar.panellist'].order,6)
  assert.equal(table['sidebar.panellist'].label(),'多智能体圆桌')
  assert.equal(panels.main.key, 'marx-resources')
  assert.equal(panels['sidebar.panellist'].id,panels.main.key)
  assert.equal(panels['sidebar.panellist'].order,5)
  assert.equal(panels['sidebar.panellist'].label(),'资源总览')
  language='en'
  assert.equal(table['sidebar.panellist'].label(),'Roundtable')
  assert.equal(panels['sidebar.panellist'].label(),'Resources')
  for (const name of ['sidebar.brand.mark', 'sidebar.brand.name', 'conversation.hero.headline',
    'conversation.hero.frame', 'conversation.session.header.utilities']) {
    assert.ok(seats.has(name), name)
  }
})

test('资源页覆盖全部导读和国际来源，补充网站只使用明确的 HTTPS 链接', () => {
  const js = client.replace('return { inject: ["slots"', 'return { resourceCollections, localLabs, inject: ["slots"')
  let plugin
  runInNewContext(js, {window:{__ModuleLoader__:{load:r=>{plugin=r}}}})
  const {resourceCollections, localLabs} = plugin.factory(()=>({createContext:()=>({})}))
  for (const en of [false,true]) {
    const {books,sites,data,tools,schools} = resourceCollections(en)
    assert.deepEqual([...books.flatMap(b=>b.chapters.map(c=>c.id))].sort(),JSON.parse(read('catalog/library.json')).map(c=>c.id).sort())
    assert.deepEqual([...sites.flatMap(s=>s.entries.map(e=>e.id))].sort(),JSON.parse(read('catalog/international.json')).map(e=>e.id).sort())
    assert.equal(sites.length,64)
    assert.equal(new Set(sites.map(s=>s.id)).size,sites.length)
    assert.doesNotMatch(client,/境外来源优先|International sources first/)
    for(const s of sites){
      assert.ok(s.entries.length+s.links.length>0)
      for (const [, , url] of s.links) assert.equal(new URL(url).protocol,'https:')
    }
    assert.equal(data.length,36)
    assert.equal(tools.length,10)
    assert.equal(schools.length,17)
    const textIds=JSON.parse(read('catalog/international.json')).filter(i=>i.keyword).map(i=>i.id)
    for(const school of schools) {
      for(const [group,rows] of Object.entries({data,tools,sites})) {
        for(const id of school[group]) assert.ok(rows.some(x=>x.id===id),school.title+' '+id)
      }
      for(const id of school.readings) assert.ok(textIds.includes(id),id)
    }
    for(const tool of tools) assert.ok(read('cordis.patch.yml').includes('mcp__marx__'+tool.id))
  }
  assert.equal(localLabs().checkArgument({premises:['P -> Q','Q'],conclusion:'P'}).valid,false)
  assert.equal(localLabs().inputOutput({coefficients:[[0,.5],[.5,0]],demand:[50,50]}).output[0],100)
})

test('分发插件与构建结果一致，未混入本机文献位置、会话路径或密钥标记', () => {
  const published = read('marx-ui/' + manifest.exports['./client'])
  const privateMarker = /corpus\.local\.json|\.local-data|\.credentials\.ya?ml|\b[a-z]:[\\/]|MARX_CORPUS_DIR|DSH_HOME|(?:DEEPSEEK|OPENAI)_API_KEY|\bsk-[a-z0-9_-]{20,}/i
  for (const text of [published, client, read('marx-ui/' + manifest.exports['.']), JSON.stringify(manifest)]) {
    assert.ok(!privateMarker.test(text), '插件包含应留在本机的配置标记')
  }
  assert.ok(published.replaceAll('\r\n', '\n') === client.replaceAll('\r\n', '\n'), '请重新运行 node app/build-ui.mjs')
})

test('默认启动叠加 MARX 外观，--classic 独立保留共读预设', () => {
  const base = read('cordis.patch.yml')
  assert.match(base, /id: tool-web[\s\S]*search: true\s+fetch: false/)
  assert.match(base, /id: web-deepseek-api\s+config:\s+sendOriginalQuestion: false/)
  assert.match(base, /default:\s*gongdu\b/)
  assert.match(base, /prefix: .*readFileSync\(process\.env\.MARX_TUTOR, 'utf8'\)/)
  assert.match(base, /allow: \[.*\bmcp__marx__political_economy\b/)
  assert.doesNotMatch(base, /marx-ui|ui-brand-official/)
  const patch = read('marx.patch.yml')
  assert.match(patch, /id:\s*ui-brand-official\s+disabled:\s*true\b/)
  assert.ok(patch.includes('./marx-ui/' + manifest.exports['.'].slice(2)))
  // Intercept the CLI before import, without starting a server or accessing a user profile.
  const stub = [
    "import fs from 'node:fs'",
    "import { registerHooks, syncBuiltinESMExports } from 'node:module'",
    "fs.existsSync = () => true",
    "syncBuiltinESMExports()",
    "registerHooks({resolve(id, context, next) {",
    "  if (!id.endsWith('/dsh/lib/bin.js')) return next(id, context)",
    "  const source = 'export function runCli(){console.log(JSON.stringify({argv:process.argv,tutor:process.env.MARX_TUTOR}))}'",
    "  return {shortCircuit:true, url:'data:text/javascript,' + encodeURIComponent(source)}",
    "}})"
  ].join('\n')
  const path = name => fileURLToPath(new URL('../' + name, import.meta.url))
  function patches(...flags) {
    const {argv, tutor} = JSON.parse(execFileSync(process.execPath, [
      '--import', 'data:text/javascript,' + encodeURIComponent(stub), path('launch.mjs'), ...flags
    ], { encoding: 'utf8', env: { HTTPS_PROXY: 'http://localhost' }, windowsHide: true }))
    assert.equal(tutor, path('app/tutor.md'))
    assert.match(readFileSync(tutor, 'utf8'), /## 现实问题的政治经济学分析[\s\S]+mcp__marx__political_economy/)
    return argv.filter((_, i) => argv[i - 1] === '--patch')
  }
  assert.deepEqual(patches('--classic'), [path('app/cordis.patch.yml')])
  assert.deepEqual(patches(), [path('app/cordis.patch.yml'), path('app/marx.patch.yml')])
})
