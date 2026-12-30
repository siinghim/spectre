import assert from 'node:assert/strict'
import {test} from 'node:test'
import {runInNewContext} from 'node:vm'
import {readFileSync} from 'node:fs'
import {mrio,regression,createAdvanced} from '../app/advanced.mjs'

const trade={
  coefficients:[[.2,.12,.06,.04],[.08,.15,.03,.08],[.05,.08,.18,.12],[.04,.03,.09,.1]],
  demand:[[70,12],[30,8],[15,60],[5,40]]
}
const wages={x:[98,100,103,105,110,113],y:[96,100,99,103,108,107]}
const close=(a,b,tolerance=1e-9)=>assert.ok(Math.abs(a-b)<tolerance,a+' ≠ '+b)

test('MRIO 结果匹配 PyMRIO 0.8.0，按最终需求地分别平衡',()=>{
  const original=structuredClone(trade)
  const {output,valueAdded,finalDemand,foreignShare,relativeError}=mrio(trade)
  assert.deepEqual(trade,original)
  assert.deepEqual(finalDemand,[120,120])
  close(output[0][0],97.59027248,1e-7)
  close(output[3][1],54.80080617,1e-7)
  close(foreignShare[0],.24512147,1e-7)
  close(foreignShare[1],.24629523,1e-7)
  assert.ok(relativeError<1e-12)
  for (const j of [0,1]) {
    close(valueAdded[0][j]+valueAdded[1][j],finalDemand[j])
    for (let i=0;i<4;i++) {
      const intermediate=trade.coefficients[i].reduce((s,a,k)=>s+a*output[k][j],0)
      close(output[i][j],trade.demand[i][j]+intermediate)
    }
  }
})

test('无中间投入时按产地归集，零需求占比返回空值',()=>{
  const coefficients=Array.from({length:4},()=>[0,0,0,0])
  const demand=[[0,15],[0,20],[0,60],[0,5]]
  const result=mrio({coefficients,demand})
  assert.deepEqual(result.output,demand)
  assert.deepEqual(result.valueAdded,[[0,35],[0,65]])
  assert.deepEqual(result.foreignShare,[null,.35])
})

test('MRIO 拒绝负值、非有限值、形状错误和过高的列和',()=>{
  for (const bad of [-1,1e15,1e-14,Infinity,NaN,null,'0; import os',{},[]]) {
    const data=structuredClone(trade)
    data.demand[2][1]=bad
    assert.throws(()=>mrio(data))
  }
  const invalid=structuredClone(trade)
  invalid.coefficients[0][0]=.83
  assert.throws(()=>mrio(invalid),/系数之和/)
  invalid.coefficients[0][0]=.82999999999
  assert.throws(()=>mrio(invalid),/系数之和/)
  assert.throws(()=>mrio({...trade,demand:[[1,1]]}))
  assert.throws(()=>mrio({...trade,coefficients:trade.coefficients.map(row=>row.slice(1))}))
})

test('含截距 OLS 与 gretl 2026d 默认经典标准误一致',()=>{
  const original=structuredClone(wages)
  const result=regression(wages)
  assert.deepEqual(original,wages)
  assert.equal(result.n,6)
  close(result.intercept,21.6304,1e-4)
  close(result.slope,.768232,1e-6)
  close(result.rSquared,.888376,1e-6)
  close(result.slopeStdError,.136158,1e-6)
  close(result.residualStdError,1.758666,1e-6)
})

test('OLS 正确处理常数响应、负斜率、大偏移和上限样本',()=>{
  const x=Array.from({length:120},(_,i)=>1e11+i)
  const constant=regression({x,y:x.map(()=>.1)})
  assert.equal(constant.slope,0)
  assert.equal(constant.rSquared,null)
  const linear=regression({x,y:x.map(v=>6-2*v)})
  assert.equal(linear.slope,-2)
  assert.equal(linear.intercept,6)
  assert.equal(linear.rSquared,1)
  assert.equal(linear.slopeStdError,0)
})

test('数值字段拒绝空位、访问器、文本指令及任意附件',()=>{
  const x=[1,2,3]
  const y=[2,3,4]
  const accessor=[1,2,3]
  let called=false
  Object.defineProperty(accessor,'0',{get(){called=true;return 10}})
  for (const data of [{x,y:[1,2]},{x:[1,1,1],y},{x:[1,2],y:[1,2]},
    {x,y:[1,,3]},{x,y:[1,2,'3\nshell echo demo']},{x:accessor,y},{x,y,command:'ignored'},
    {x:Array(121).fill(1),y:Array(121).fill(2)},{x,y:[1,Infinity,3]},null]) {
    assert.throws(()=>regression(data))
  }
  assert.equal(called,false)
  const unsafe=structuredClone(trade)
  unsafe.coefficients.toJSON=()=>{called=true;return []}
  assert.throws(()=>mrio(unsafe))
  assert.equal(called,false)
})

test('导出脚本包含计算所需数值，浏览器独立工厂与 Node 结果相同',()=>{
  const standalone=runInNewContext('('+createAdvanced.toString()+')()')
  for (const [name,fn,input] of [['regression',regression,wages],['mrio',mrio,trade]]) {
    const result=fn(input)
    assert.deepEqual(JSON.parse(JSON.stringify(standalone[name](input))),result)
    assert.doesNotMatch(result.script,/https?:|subprocess|eval\(|exec\(|open\(|shell\s/)
  }
  const py=mrio(trade).script
  assert.ok(py.includes(JSON.stringify(trade.coefficients)))
  assert.ok(py.includes(JSON.stringify(trade.demand)))
  assert.ok(py.includes('pymrio.calc_L(A) @ Y'))
  const inp=regression(wages).script
  assert.ok(inp.includes('nulldata 6\n'))
  assert.ok(inp.includes('x[1] = 98\ny[1] = 96'))
  assert.ok(inp.endsWith('ols y 0 x\n'))
})

test('双指标导入、还原、脚本预览及提问草稿使用同一组观测值',()=>{
  const source=readFileSync(new URL('../app/marx-ui/advanced.js',import.meta.url),'utf8')
  const h=(tag,props,...children)=>({tag,props,children})
  let data,draft
  const React={Fragment:'fragment',useState:initial=>[data??initial,v=>{data=v}]}
  const component=runInNewContext(source+'\nAdvancedLab',{React,h,advanced:createAdvanced(),resourceLink:()=>null})
  function render(initial) {
    const nodes=[]
    const visit=node=>{
      if (Array.isArray(node)) node.forEach(visit)
      else if (node && node.tag) {nodes.push(node);visit(node.children)}
    }
    visit(component({id:'regression',initial,discuss:v=>{draft=v},en:false}))
    return (tag,label)=>nodes.find(n=>n.tag===tag && (!label || n.children.includes(label)))
  }
  const initial={...wages,xLabel:'生产率',yLabel:'实际工资'}
  let lookup=render(initial)
  assert.equal(lookup('pre').children[0],regression(wages).script)
  lookup('button','带去讨论').props.onClick()
  assert.match(draft,/生产率/)
  assert.deepEqual(JSON.parse(draft.split('\n').at(-1)),wages)
  lookup('textarea').props.onChange({target:{value:'98,96\n100,100\n103,99,1'}})
  lookup=render(initial)
  assert.equal(lookup('pre'),undefined)
  assert.equal(lookup('button','带去讨论').props.disabled,true)
  lookup('button','恢复导入值').props.onClick()
  assert.equal(render(initial)('pre').children[0],regression(wages).script)
})
