import data from './catalog/policy-data.json' with { type: 'json' }

// Offline snapshot of unmodified OpenFisca Country Template. Each triple gives
// cents at salary 0, cents at 1, and the successive differences for 2..5000.
// Checked against every integer output of the official engine before compression.
// request() produces the corresponding two-period POST body for /calculate.
export function createPolicy(data) {
  const [first, second] = data.months
  const rents = data.scenarios.map(scenario => scenario.rent)
  const model = {
    name: 'OpenFisca Country Template',
    template: data.template,
    core: data.engine,
    license: 'AGPL-3.0-or-later',
    source: 'https://github.com/openfisca/country-template',
    engineSource: 'https://github.com/openfisca/openfisca-core',
    method: 'Offline snapshot, rounded to cents. Fictional country for teaching only.'
  }
  function parse(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input) ||
        !Object.hasOwn(input, 'salary') || Reflect.ownKeys(input).some(key => key !== 'salary' && key !== 'rent')) {
      throw new Error('仅接受假设月薪 salary 和可选的假设月租 rent。')
    }
    const salary = Object.getOwnPropertyDescriptor(input, 'salary').value
    const rent = Object.hasOwn(input, 'rent') ? Object.getOwnPropertyDescriptor(input, 'rent').value : 600
    if (!Number.isInteger(salary) || salary < 0 || salary > data.maximum) {
      throw new Error('假设月薪须为 0 至 ' + data.maximum + ' 的整数。')
    }
    const scenario = data.scenarios.find(entry => entry.rent === rent)
    if (!scenario) throw new Error('假设月租可选 ' + rents.join('、') + '。')
    return { salary, rent, scenario }
  }
  function simulate(input) {
    const { salary, rent, scenario } = parse(input)
    function period(month, series) {
      const values = { month, housingTax: scenario.annualHousingTax / 12 }
      for (const [key, [zero, one, step]] of Object.entries(series)) {
        values[key] = (salary === 0 ? zero : one + (salary - 1) * step) / 100
      }
      return values
    }
    const before = period(first, scenario.prior)
    const after = period(second, scenario.later)
    const change = Math.round(100 * (after.disposable - before.disposable)) / 100
    return {
      model: { ...model },
      household: { adults: 1, children: 0, birth: data.birth, tenancyAreaM2: data.area, rent, salary },
      unit: 'EUR/month in the model. Housing tax is prorated. Disposable income is before rent.',
      before, after, change
    }
  }
  function request(input) {
    const { salary, rent } = parse(input)
    const monthly = value => ({ [first]: value, [second]: value })
    return {
      persons: { worker: {
        birth: { ETERNITY: data.birth },
        salary: monthly(salary), income_tax: monthly(null),
        social_security_contribution: monthly(null), basic_income: monthly(null)
      } },
      households: { home: {
        adults: ['worker'], rent: monthly(rent),
        accommodation_size: { '2016-01': data.area }, housing_occupancy_status: { '2016-01': 'tenant' },
        housing_tax: { '2016': null }, housing_allowance: monthly(null), disposable_income: monthly(null)
      } }
    }
  }
  return { simulate, request, rents, maximum: data.maximum, model }
}

export const { simulate, request } = createPolicy(data)
