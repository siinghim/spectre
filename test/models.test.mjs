import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { readFileSync } from 'node:fs'
import { createMarxModels, marxRates, reproduction, distribution, labourValues } from '../app/marx-models.mjs'

const rates={c:400,v:100,s:100}
const departments={first:[4000,1000,1000],second:[2000,500,500]}
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-12,x+' ≠ '+y)

test('劳动价值按行向量公式计算，R 复算脚本含 clptheory 交叉核对',()=>{
  const input={coefficients:[[.2,.1],[.3,.2]],labour:[2,1]}
  const original=structuredClone(input)
  const result=labourValues(input)
  assert.deepEqual(input,original)
  assert.deepEqual(result.direct,[2,1])
  close(result.total[0],190/61)
  close(result.total[1],100/61)
  close(result.indirect[0],68/61)
  close(result.indirect[1],39/61)
  close(result.residual,0)
  assert.match(result.script,/solve\(diag\(n\) - A\)/)
  assert.match(result.script,/clptheory::ppstdint1\(A=A, b=b, Q=Q, l_simple=l\)/)
  assert.match(result.script,/fit\$lvalues/)
  const standalone=runInNewContext('('+createMarxModels.toString()+')()')
  assert.deepEqual(JSON.parse(JSON.stringify(standalone.labourValues(input))),result)
})

test('允许物量投入列和大于一，检验六部门直接与间接劳动传播',()=>{
  const a=Array.from({length:6},(_,i)=>Array.from({length:6},(_,j)=>j===i+1?2:0))
  const result=labourValues({coefficients:a,labour:[1,0,0,0,0,0]})
  assert.deepEqual(result.total,[1,2,4,8,16,32])
  assert.deepEqual(result.indirect,[0,2,4,8,16,32])
})

test('劳动价值拒绝非生产性矩阵、错误维度、额外字段与恶意字符串',()=>{
  const base={coefficients:[[.2,.1],[.3,.2]],labour:[2,1]}
  for (const coefficients of [[[1,0],[0,0]],[[0,2],[.6,0]],[[0,-1],[1,0]],
    [[0],[0]],[[0,1],[0,NaN]],[[0,1],[0,'1);system("bad")']]]) {
    assert.throws(()=>labourValues({...base,coefficients}))
  }
  for (const labour of [[1],[0,0],[1,-1],[null,1],[1,2,3],Array(7).fill(1)]) {
    assert.throws(()=>labourValues({...base,labour}))
  }
  assert.throws(()=>labourValues({...base,text:'command'}))
})

test('周转一次，改变不变资本只改变两种比率中的利润率',()=>{
  assert.deepEqual(marxRates(rates),{surplusRate:1,profitRate:.2,advancedCapital:500,newValue:200,outputValue:600})
  const high=marxRates({...rates,c:900})
  assert.equal(high.profitRate,.1)
  assert.equal(high.surplusRate,1)
  assert.equal(marxRates({...rates,s:0}).profitRate,0)
  assert.equal(marxRates({...rates,c:0}).profitRate,1)
  assert.throws(()=>marxRates({...rates,v:0}))
})

test('第二卷简单再生产示例和两种相反缺口',()=>{
  const result=reproduction(departments)
  assert.equal(result.balanced,true)
  assert.equal(result.firstExchange,2000)
  assert.equal(result.secondExchange,2000)
  assert.deepEqual(result.productionGoods,{supply:6000,demand:6000,gap:0})
  assert.deepEqual(result.consumptionGoods,{supply:3000,demand:3000,gap:0})
  for (const c of [1800,2200]) {
    const changed=reproduction({...departments,second:[c,500,500]})
    assert.equal(changed.balanced,false)
    assert.equal(changed.gap,2000-c)
    assert.equal(changed.productionGoods.gap,changed.gap)
    assert.equal(changed.consumptionGoods.gap,-changed.gap)
  }
  assert.equal(reproduction({first:[1,.1,.2],second:[.3,1,1]}).balanced,true)
})

test('洛伦兹曲线按收入从低到高排列，均分后总额不变，原始输入不变',()=>{
  const incomes=[4,1,2,5,3]
  const result=distribution({incomes})
  assert.deepEqual(incomes,[4,1,2,5,3])
  assert.equal(result.total,15)
  assert.deepEqual(result.equal,{incomePerPerson:3,gini:0})
  assert.deepEqual(result.lorenz,[[0,0],[.2,1/15],[.4,3/15],[.6,6/15],[.8,10/15],[1,1]])
  close(result.gini,4/15)
  assert.equal(distribution({incomes:[0,0,0,0,15]}).gini,.8)
  assert.equal(distribution({incomes:Array(100).fill(.1)}).gini,0)
  assert.equal(distribution({incomes:[1,0]}).gini,.5)
})

test('基尼系数与两两绝对差公式及梯形面积吻合',()=>{
  for (let n=2;n<=100;n+=7) {
    const incomes=Array.from({length:n},(_,i)=>(i*37+5)%13)
    const {gini,total,lorenz}=distribution({incomes})
    const differences=incomes.flatMap(a=>incomes.map(b=>Math.abs(a-b))).reduce((s,v)=>s+v)
    close(gini,differences/(2*n*total))
    const area=lorenz.slice(1).reduce((s,[x,y],i)=>s+(x-lorenz[i][0])*(y+lorenz[i][1])/2,0)
    close(gini,1-2*area)
  }
})

test('拒绝金额越界、非法数值、空位、访问器和无定义输入',()=>{
  for (const v of [-1,1e13,1e-13,NaN,Infinity,'3',{},null,[]]) {
    assert.throws(()=>marxRates({...rates,c:v}))
    assert.throws(()=>reproduction({...departments,first:[1,v,1]}))
    assert.throws(()=>distribution({incomes:[2,v]}))
  }
  for (const incomes of [[0,0],[1],[1,,3],Array(101).fill(1)]) assert.throws(()=>distribution({incomes}))
  for (const first of [[0,0,0],[1,2],[1,2,3,4]]) assert.throws(()=>reproduction({...departments,first}))
  let called=false
  const incomes=[1,2]
  Object.defineProperty(incomes,'0',{get(){called=true;return 3}})
  assert.throws(()=>distribution({incomes}))
  assert.equal(called,false)
  assert.throws(()=>marxRates({...rates,a:2}))
  assert.throws(()=>distribution(null))
})

test('浏览器独立模型可渲染三组双语初始示例，草稿调用同一组输入',()=>{
  const marxModels=runInNewContext('('+createMarxModels.toString()+')()')
  const h=(tag,props,...children)=>({tag,props,children})
  const React={Fragment:'fragment',useState:v=>[v,()=>{}]}
  const source=readFileSync(new URL('../app/marx-ui/models.js',import.meta.url),'utf8')
  const render=runInNewContext(source+'\nModelsLab',{React,h,marxModels,resourceLink:url=>url})
  for (const en of [false,true]) {
    for (const [id,expected] of [['marx_rates',rates],['reproduction',departments],['distribution',{incomes:[1,2,3,4,5]}]]) {
      let draft
      const panel=render({en,id,discuss:v=>{draft=v}})
      const button=panel.children.at(-1).children.at(-1)
      assert.equal(button.props.disabled,false)
      button.props.onClick()
      assert.ok(draft.includes(id))
      assert.deepEqual(JSON.parse(draft.split('\n').at(-1)),expected)
    }
  }
})
