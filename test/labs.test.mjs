import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import matrix from '../app/vendor/ml-matrix.cjs'
import * as logic from '../app/vendor/logi-operations.mjs'
import { createLabs, inputOutput, checkArgument } from '../app/labs.mjs'

const economy = { coefficients: [[0.2, 0.1], [0.3, 0.2]], demand: [100, 80] }
const argument = { premises: ['P -> Q', 'P'], conclusion: 'Q' }
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' ≠ ' + b)
const rejects = (fn, input) => assert.throws(() => fn(input), { name: 'Error', message: /[一-龥]/ })

test('两部门的总产出、中间需求、列增加值与逆矩阵符合手算结果', () => {
  const original = structuredClone(economy)
  const { output, intermediate, valueAdded, inverse, residual } = inputOutput(economy)
  assert.deepEqual(economy, original)
  close(output[0], 8800 / 61)
  close(output[1], 9400 / 61)
  close(intermediate[0], 2700 / 61)
  close(intermediate[1], 4520 / 61)
  close(valueAdded[0], 4400 / 61)
  close(valueAdded[1], 6580 / 61)
  close(valueAdded[0] + valueAdded[1], 180)
  close(inverse[0][0], 80 / 61)
  close(inverse[0][1], 10 / 61)
  close(inverse[1][0], 30 / 61)
  close(inverse[1][1], 80 / 61)
  assert.ok(residual >= 0 && residual < 1e-10)
})

test('允许行和大于一，按列计算投入占比，支持六部门与零需求', () => {
  const result = inputOutput({ coefficients: [[0.5, 0.75], [0.125, 0.125]], demand: [2, 5] })
  assert.deepEqual(result.output, [16, 8])
  assert.deepEqual(result.intermediate, [14, 3])
  assert.deepEqual(result.valueAdded, [6, 1])
  const coefficients = Array.from({ length: 6 }, () => Array(6).fill(0))
  const demand = [0, 1, 2, 3, 4, 0]
  const six = inputOutput({ coefficients, demand })
  assert.deepEqual(six.output, demand)
  assert.deepEqual(six.intermediate, Array(6).fill(0))
  assert.deepEqual(six.valueAdded, demand)
  assert.equal(six.residual, 0)
})

test('拒绝维度不符、负数、非数值、列和到达一和数值溢出', () => {
  for (const coefficients of [
    [], [[0]], Array(7).fill(Array(7).fill(0)), [null, [0, 0]],
    [[0, 0], [0]], [[0, 0], [0, 0, 0]], [[0.6, 0], [0.4, 0]], [[0.7, 0], [0.4, 0]]
  ]) rejects(inputOutput, { coefficients, demand: Array(coefficients.length).fill(0) })
  for (const invalid of [-1, NaN, Infinity, null, '0.1', true, {}]) {
    rejects(inputOutput, { ...economy, coefficients: [[0, invalid], [0, 0]] })
    rejects(inputOutput, { ...economy, demand: [0, invalid] })
  }
  for (const demand of [[], [1], [1, 2, 3], Array(2), [Number.MAX_VALUE, 0]]) {
    rejects(inputOutput, { ...economy, demand })
  }
})

test('以十进制比较列和边界，保留合法的微小差额', () => {
  for (const column of [[0.7, 0.1, 0.2], [0.08, 0.57, 0.35], [0.9999999, 1e-7, 0]]) {
    rejects(inputOutput, { coefficients: column.map(value => [value, 0, 0]), demand: [1, 2, 3] })
  }
  const balanced = inputOutput({ coefficients: [[0.9999999999999999, 0], [0, 0]], demand: [1e-16, 0] })
  assert.deepEqual(balanced.output, [1, 0])
  assert.deepEqual(balanced.valueAdded, [1e-16, 0])
})

test('肯定前件有效，肯定后件返回具体反例并继续统计所有满足前提的赋值', () => {
  assert.deepEqual(checkArgument(argument), {
    valid: true, consistent: true, variables: ['P', 'Q'], assignments: 4, satisfying: 1, counterexample: null
  })
  assert.deepEqual(checkArgument({ premises: ['P → Q', 'Q'], conclusion: 'P' }), {
    valid: false, consistent: true, variables: ['P', 'Q'], assignments: 4, satisfying: 2,
    counterexample: { P: false, Q: true }
  })
})

test('矛盾前提在经典逻辑中蕴涵任意结论，仍标明不可满足', () => {
  assert.deepEqual(checkArgument({ premises: ['Z', '¬Z'], conclusion: 'A' }), {
    valid: true, consistent: false, variables: ['A', 'Z'], assignments: 4, satisfying: 0, counterexample: null
  })
})

test('否定、合取、析取、蕴涵按优先级解析，蕴涵右结合，括号可改写结合顺序', () => {
  const check = (premise, conclusion) => checkArgument({ premises: [premise], conclusion })
  assert.equal(check('!(P | Q)', '¬P ∧ ¬Q').valid, true)
  assert.equal(check('P | Q & R', 'P ∨ (Q ∧ R)').satisfying, 5)
  assert.equal(check('P | Q & R', '(P | Q) & R').valid, false)
  assert.equal(check('P -> Q -> R', 'P → (Q → R)').satisfying, 7)
  assert.equal(check('P -> Q -> R', '(P → Q) → R').valid, false)
  assert.equal(check('P | Q -> R', '(P | Q) -> R').valid, true)
  assert.equal(check('P', 'P & Q').satisfying, 2)
})

test('接受六条前提、六个变量和百字公式的上限，拒绝越界和不完整表达式', () => {
  const premises = ['A', 'B', 'C', 'D', 'E', 'F']
  const exact = checkArgument({ premises, conclusion: '!'.repeat(99) + 'F' })
  assert.equal(exact.assignments, 64)
  assert.equal(exact.satisfying, 1)
  assert.equal(exact.valid, false)
  rejects(checkArgument, { premises, conclusion: 'G' })
  for (const bad of [[], Array(7).fill('P'), Array(1), 'P']) rejects(checkArgument, { ...argument, premises: bad })
  for (const source of [
    '', '   ', false, null, {}, 1, '!'.repeat(100) + 'P', 'p', 'PQ', 'P Q', 'P - > Q',
    'P => Q', 'P && Q', 'P || Q', 'P ^ Q', 'P()', '(P', '()', 'P)', 'P |', '!', '->',
    'P -> -> Q', 'P; console.log(1)', 'P // Q', 'P\u200b', '1', 'P ∧ (Q ∨ )'
  ]) {
    rejects(checkArgument, { ...argument, premises: [source] })
    rejects(checkArgument, { ...argument, conclusion: source })
  }
})

test('两项工具均校验字段，拒绝额外参数且不触发访问器', () => {
  for (const [fn, sample] of [[inputOutput, economy], [checkArgument, argument]]) {
    for (const bad of [null, 0, [], {}, { ...sample, extra: true }]) rejects(fn, bad)
    const key = Object.keys(sample)[0]
    const accessor = Object.defineProperty({ ...sample }, key, { get() { assert.fail('不能读取访问器') } })
    rejects(fn, accessor)
  }
})

test('浏览器可单独嵌入 createLabs，无需模块作用域和网络', () => {
  const labs = runInNewContext('(' + createLabs.toString() + ')(matrix, logic)', { matrix, logic })
  assert.deepEqual(structuredClone(labs.inputOutput(economy)), inputOutput(economy))
  assert.deepEqual(structuredClone(labs.checkArgument(argument)), checkArgument(argument))
})
