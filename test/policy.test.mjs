import test from 'node:test'
import assert from 'node:assert/strict'
import { simulate, request, createPolicy } from '../app/policy.mjs'
import data from '../app/catalog/policy-data.json' with {type:'json'}

// To reproduce a case, use OpenFisca-Country-Template 8.2.4 with Core 46.1.1.
// POST the result of request({salary, rent}) to /calculate on that instance.
// Responses can contain float32 residue, so compare to the nearest cent.
test('OpenFisca 教学案例区分成人基本收入与住房补助，按月分摊住房税', () => {
  const result = simulate({salary:1500})
  assert.equal(result.model.template,'8.2.4')
  assert.equal(result.model.core,'46.1.1')
  assert.match(result.model.method,/Fictional/)
  assert.equal(result.household.rent,600)
  assert.deepEqual(result.before, {
    month:'2016-11',housingTax:30,incomeTax:225,contribution:60,
    basicIncome:0,allowance:150,disposable:1335
  })
  assert.deepEqual(result.after, {
    month:'2016-12',housingTax:30,incomeTax:225,contribution:60,
    basicIncome:600,allowance:0,disposable:1785
  })
  assert.equal(result.change,450)
})

test('OpenFisca 零工资、临界工资以及高租金场景', () => {
  const zero = simulate({salary:0})
  assert.equal(zero.before.disposable,720)
  assert.equal(zero.after.disposable,570)
  assert.equal(zero.change,-150)
  assert.equal(simulate({salary:1}).before.disposable,120.81)
  assert.equal(simulate({salary:3000,rent:2400}).change,0)
  const highest = simulate({salary:5000,rent:2800})
  assert.equal(highest.before.disposable,4720)
  assert.equal(highest.after.disposable,4620)
  assert.equal(highest.change,-100)
})

test('OpenFisca 离线表 25,005 组输入逐项核对收支及差额', () => {
  const {rents,maximum} = createPolicy(data)
  assert.deepEqual(rents,[400,600,1200,2400,2800])
  assert.equal(maximum,5000)
  const cents = v=>Math.round(v*100)
  for (const rent of rents) for (let salary=0;salary<=maximum;salary++) {
    const {before,after,change} = simulate({salary,rent})
    for (const step of [before,after]) {
      assert.equal(cents(step.disposable),
        salary*100+cents(step.basicIncome)+cents(step.allowance)-cents(step.incomeTax)-cents(step.contribution)-cents(step.housingTax))
    }
    assert.equal(cents(change),cents(after.disposable)-cents(before.disposable))
  }
})

test('OpenFisca 导出两期 /calculate 输入，仅包含虚拟家庭', () => {
  const input = request({salary:1321,rent:1200})
  assert.deepEqual(Object.keys(input),['persons','households'])
  const {persons:{worker},households:{home}} = input
  assert.deepEqual(worker.birth,{ETERNITY:'1980-01-01'})
  assert.deepEqual(worker.salary,{'2016-11':1321,'2016-12':1321})
  assert.deepEqual(home.rent,{'2016-11':1200,'2016-12':1200})
  assert.deepEqual(home.adults,['worker'])
  assert.deepEqual(home.housing_tax,{'2016':null})
  for (const query of [worker.income_tax,worker.basic_income,worker.social_security_contribution,home.disposable_income,home.housing_allowance]) {
    assert.deepEqual(query,{'2016-11':null,'2016-12':null})
  }
})

test('OpenFisca 拒绝未收录月租、非整数月薪、额外字段和取值器', () => {
  let touched = false
  const accessor = {get salary(){touched=true}}
  const bad = [null,[],{},accessor,{salary:'20'},{salary:-1},{salary:5001},{salary:1200.5},
    {salary:NaN},{salary:true},{salary:12,rent:null},{salary:0,rent:700},{salary:20,rent:'600'},{salary:0,name:'X'}]
  for (const fn of [simulate,request]) for (const input of bad) assert.throws(()=>fn(input))
  assert.equal(touched,false)
})
