import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { argumentMap } from '../app/argument.mjs'

const source = '缩短工作日能减轻疲劳\n  + 时间更充裕\n    - 通勤变长\n  - 劳动强度上升'

test('Argdown 中的边由理由指向对应主张，支持、反驳和同级关系互不混淆', () => {
  const tree = argumentMap({source})
  assert.deepEqual(tree, {
    nodes: [
      {id:1, text:'缩短工作日能减轻疲劳', depth:0},
      {id:2, text:'时间更充裕', depth:1},
      {id:3, text:'通勤变长', depth:2},
      {id:4, text:'劳动强度上升', depth:1}
    ],
    edges: [
      {from:2, to:1, relation:'support'},
      {from:3, to:2, relation:'attack'},
      {from:4, to:1, relation:'attack'}
    ]
  })
  assert.deepEqual(argumentMap({source:source.replaceAll('\n','\r\n')+'\r\n'}), tree)
  assert.deepEqual(JSON.parse(JSON.stringify(tree)), tree)
})

test('Argdown 保留中英文标题及特殊字符，标签作为纯文本返回', () => {
  const text = '[Claim]: Wages\n  + <Reason>: Demand may rise\n  - <img src=a>'
  const {nodes,edges} = argumentMap({source:text})
  assert.deepEqual(nodes.map(n=>n.text),['[Claim]: Wages','<Reason>: Demand may rise','<img src=a>'])
  assert.deepEqual(edges.map(e=>e.relation),['support','attack'])
})

test('限制输入尺寸、缩进和结构，拒绝不支持的 Argdown 标题、空行及控制字符', () => {
  const branches = 'Root\n  + A\n    - B\n      + C\n        - D'
  assert.equal(argumentMap({source:branches}).nodes.length,5)
  assert.equal(argumentMap({source:'Root'+'\n  + A'.repeat(23)}).nodes.length,24)
  for (const [code,text] of [
    ['size',''], ['size','X'.repeat(3001)], ['text','A\n  + '+'a'.repeat(177)], ['lines','A'],
    ['lines','A'+'\n  - B'.repeat(24)], ['root',' + X\n  - Y'], ['layout','A\n + B'],
    ['layout',branches+'\n          - E'], ['layout','A\n    + B'], ['layout','A\n\n  + X'],
    ['layout','A\n  +B'], ['text','A\n\t+ B'], ['text','A\n  - B\u2068'],
    ['syntax','# Heading\n  + child'], ['syntax','A\n  - /*comment*/']
  ]) assert.throws(()=>argumentMap({source:text}),{code})
  assert.equal(argumentMap({source}).nodes.length,4,'An invalid parse must not affect subsequent maps')
})

test('论证工具仅读取一个显式文本字段', () => {
  let touched = false
  for (const val of [null,{},'oops',[],{source:true},{source,extra:1},Object.create({source}),
      {get source(){touched=true;return source}}]) assert.throws(()=>argumentMap(val),{code:'size'})
  assert.equal(touched,false)
})

test('浏览器离线包在禁用动态代码、网络和模块加载时仍能生成同样的图', () => {
  const read = path=>readFileSync(new URL('../app/'+path,import.meta.url),'utf8')
  const vendor = read('vendor/argdown.cjs').replace('module.exports = ', 'const makeArgdown = ')
  assert.ok(vendor.replaceAll('\r\n','\n').includes(read('vendor/argdown-LICENSE.txt').trim().replaceAll('\r\n','\n')))
  assert.doesNotMatch(vendor,/\b(?:eval|Function|require|fetch|import)\s*\(/)
  const parser = read('argument.mjs').replace(/^import .*$/m,'').replace('export function argumentMap','function argumentMap')
  const script = [vendor, parser, read('marx-ui/argument.js'), 'JSON.stringify(argumentMap({source}))'].join('\n')
  const js = runInNewContext(script,{source},{contextCodeGeneration:{strings:false,wasm:false},timeout:4000})
  assert.deepEqual(JSON.parse(js),argumentMap({source}))
})
