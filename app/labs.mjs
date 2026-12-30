import matrix from './vendor/ml-matrix.cjs'
import * as logic from './vendor/logi-operations.mjs'

// The browser build embeds this function verbatim with the same two local libraries.
export function createLabs(matrix, logic) {
  function field(object, key) {
    const property = Object.getOwnPropertyDescriptor(object, key)
    if (!property || !('value' in property)) throw new Error('参数缺失或格式错误。')
    return property.value
  }

  function pair(input, first, second) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || Reflect.ownKeys(input).length !== 2) {
      throw new Error('请只提供 ' + first + ' 和 ' + second + '。')
    }
    return [field(input, first), field(input, second)]
  }

  function list(items, min, max, message) {
    if (!Array.isArray(items) || items.length < min || items.length > max ||
        Reflect.ownKeys(items).length !== items.length + 1) throw new Error(message)
    return Array.from({ length: items.length }, (_, i) => field(items, i))
  }

  function clean(value) {
    if (!Number.isFinite(value)) throw new Error('结果超出计算范围，请调整投入系数或需求。')
    return Number(value.toPrecision(14))
  }

  // Compare the input decimals at a common scale before converting back to
  // doubles. For example, 0.08 + 0.57 + 0.35 is exactly 1 in this model.
  function oneMinus(column) {
    const terms = column.map(value => {
      const [mantissa, exponent] = value.toExponential().split('e')
      const digits = mantissa.replace('.', '')
      return { units: BigInt(digits), places: digits.length - 1 - Number(exponent) }
    })
    const scale = Math.max(0, ...terms.map(term => term.places))
    let balance = 10n ** BigInt(scale)
    for (const { units, places } of terms) balance -= units * 10n ** BigInt(scale - places)
    if (balance <= 0n) throw new Error('教学模型要求每列投入系数之和小于 1。')
    return Number(balance + 'e-' + scale)
  }

  function inputOutput(input) {
    const [rows, amounts] = pair(input, 'coefficients', 'demand')
    const coefficients = list(rows, 2, 6, '请填写 2 到 6 个部门的投入系数。')
    const n = coefficients.length
    const demand = list(amounts, n, n, '最终需求的个数须与部门数相同。')
    const a = coefficients.map(row => list(row, n, n, '投入系数须为方阵。'))
    if ([...a.flat(), ...demand].some(value => !Number.isFinite(value) || value < 0)) {
      throw new Error('投入系数和最终需求须为非负有限数。')
    }

    // Column j describes the inputs per unit of output j. Build I - A using
    // the same decimal subtraction on its diagonal as in the column totals.
    const shares = demand.map((_, j) => oneMinus(a.map(row => row[j])))
    const { Matrix } = matrix
    const system = new Matrix(a.map((row, i) => row.map((value, j) => i === j ? oneMinus([value]) : -value)))
    let inverse
    try {
      inverse = matrix.inverse(system)
    } catch {
      throw new Error('矩阵无法求逆，请检查投入系数。')
    }
    const y = Matrix.columnVector(demand)
    const x = inverse.mmul(y)
    const output = x.to1DArray()
    // Infinity norm of (I - A)x - y, evaluated before rounding for display.
    const residual = Math.max(...system.mmul(x).sub(y).to1DArray().map(Math.abs))
    return {
      output: output.map(clean),
      intermediate: output.map((value, i) => clean(value - demand[i])),
      valueAdded: output.map((value, j) => clean(value * shares[j])),
      inverse: inverse.to2DArray().map(row => row.map(clean)),
      residual: clean(residual)
    }
  }

  function checkArgument(input) {
    const [premises, conclusion] = pair(input, 'premises', 'conclusion')
    const { VAR, NOT, AND, OR } = logic
    const atoms = new Map()
    function parse(source) {
      if (typeof source !== 'string' || source.length > 100 || !source.trim()) {
        throw new Error('每条前提和结论须为 1 到 100 个字符的公式。')
      }
      // Keep every non-space token, including invalid characters. Only an
      // adjacent ASCII arrow is a single token.
      const tokens = source.match(/->|\S/gu)
      let index = 0
      function take(symbol) {
        if (tokens[index] !== symbol) return false
        index++
        return true
      }
      function unary() {
        if (take('!') || take('¬')) return new NOT(unary())
        if (take('(')) {
          const inner = implication()
          if (!take(')')) throw new Error('公式缺少右括号或运算符。')
          return inner
        }
        const name = tokens[index++]
        if (!/^[A-Z]$/.test(name)) throw new Error('请使用单个大写字母表示命题，并检查公式。')
        if (!atoms.has(name)) {
          if (atoms.size >= 6) throw new Error('前提与结论合计最多使用 6 个命题变量。')
          atoms.set(name, new VAR(name))
        }
        return atoms.get(name)
      }
      function conjunction() {
        let left = unary()
        while (take('&') || take('∧')) left = new AND(left, unary())
        return left
      }
      function disjunction() {
        let left = conjunction()
        while (take('|') || take('∨')) left = new OR(left, conjunction())
        return left
      }
      function implication() {
        const left = disjunction()
        // P → Q is ¬P ∨ Q. Chained implications associate to the right.
        return take('->') || take('→') ? new OR(new NOT(left), implication()) : left
      }
      const expression = implication()
      if (index !== tokens.length) throw new Error('公式含多余符号或缺少运算符。')
      return expression
    }

    const conditions = list(premises, 1, 6, '请填写 1 到 6 条前提。').map(parse)
    const result = parse(conclusion)
    const variables = [...atoms.keys()].sort()
    const assignments = 2 ** variables.length
    let satisfying = 0
    let counterexample = null
    for (let mask = 0; mask < assignments; mask++) {
      variables.forEach((name, i) => atoms.get(name).setValue((mask >> i) & 1))
      if (!conditions.every(term => term.calculate())) continue
      satisfying++
      if (!result.calculate() && counterexample === null) {
        counterexample = Object.fromEntries(variables.map(name => [name, Boolean(atoms.get(name).getValue())]))
      }
    }
    return { valid: counterexample === null, consistent: satisfying > 0, variables, assignments, satisfying, counterexample }
  }

  return { inputOutput, checkArgument }
}

export const { inputOutput, checkArgument } = createLabs(matrix, logic)
