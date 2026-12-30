import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyse, checkAnalysis, correlations, summarize } from '../app/indicators.mjs'
import { readPublic } from '../app/public-request.mjs'

const query = { indicator:'gini', country:'chn', from:2020, to:2023 }
const wbUrl = 'https://api.worldbank.org/v2/country/CHN/indicator/SI.POV.GINI?format=json&date=2020:2023&per_page=100&source=2'
const iloUrl = 'https://rplumber.ilo.org/data/indicator?id=SDG_1041_NOC_RT_A&ref_area=CHN&timefrom=2020&timeto=2023&format=.json&type=both'
const wb = (year, value, extra) => ({
  countryiso3code:'CHN', indicator:{ id:'SI.POV.GINI' }, date:String(year), value, ...extra
})
const wdi = (rows, meta) => [{
  page:1, pages:1, sourceid:'2', total:rows?.length ?? 0, lastupdated:'2026-12-16', ...meta
}, rows]
const ilo = (year, obs_value, extra) => ({
  ref_area:'CHN', indicator:'SDG_1041_NOC_RT', source:'XA:2070', 'source.label':'ILO - Modelled Estimates',
  time:String(year), obs_value, ...extra
})
const binary = data => new Response(JSON.stringify(data), { headers:{'content-type':'application/octet-stream'} })

// Advance the shared request window between cases without sleeping or making real network requests.
let now = 1700000000000
function offline(t, respond) {
  now += 61000
  t.mock.method(Date, 'now', () => now)
  return t.mock.method(globalThis, 'fetch', respond)
}

test('世行和 ILO 只请求指定国家与年份，按年排序并区分缺失、零和插补值', async t => {
  const fetch = offline(t, url => url === iloUrl
    ? binary([ilo(2023, 51.062, {obs_status:'I'}), ilo(2022, 51.602)])
    : Response.json(wdi([wb(2023, null), wb(2022, 36), wb(2020, 0)])))
  const result = await analyse({...query, compareIndicator:'labour_share'})
  assert.deepEqual(fetch.mock.calls.map(c => c.arguments[0]).sort(), [wbUrl, iloUrl].sort())
  for (const {arguments:[, options]} of fetch.mock.calls) {
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, 'omit')
    assert.ok(options.signal instanceof AbortSignal)
  }
  assert.deepEqual(result.years, [2020,2021,2022,2023])
  const [gini, share] = result.series
  assert.deepEqual([gini.api, share.api], [wbUrl, iloUrl])
  assert.equal(gini.updated, '2026-12-16')
  assert.deepEqual(gini.values, [0,null,36,null])
  assert.deepEqual(gini.summary, {count:2, mean:18, firstYear:2020, lastYear:2022, change:36, cagrPct:null})
  assert.deepEqual([gini.unit, gini.changeUnit], ['0–100','指数点'])
  assert.deepEqual(share.values, [null,null,51.602,51.062])
  assert.deepEqual(share.flags, {2023:'I'})
  assert.deepEqual(share.summary, {count:2, mean:51.332, firstYear:2022, lastYear:2023, change:-0.54, cagrPct:null})
  assert.deepEqual([share.unit, share.changeUnit, share.changeUnitEn], ['%','百分点','pp'])
  assert.deepEqual(result.correlation, {levels:{n:1,r:null}, annualDifferences:{n:0,r:null}})
  assert.equal(result.gap, undefined)
})

test('两国之差只比较同年有效值，方向为第一国减第二国', async t => {
  offline(t, url => url.includes('ref_area=USA')
    ? binary([ilo(2021,40,{ref_area:'USA'}), ilo(2022,50,{ref_area:'USA'}), ilo(2023,55.385,{ref_area:'USA'})])
    : binary([ilo(2020,51), ilo(2022,51.602), ilo(2023,51.062)]))
  const result = await analyse({...query, indicator:'labour_share', compareCountry:'uSa'})
  assert.deepEqual(result.series.map(s => s.country), ['CHN','USA'])
  assert.deepEqual(result.gap, [null,null,1.602,-4.323])
  assert.equal(result.correlation, undefined)
})

test('每名就业者 GDP 仅用首末有效年份的实际间隔计算复合年增速', async t => {
  const indicator = {id:'SL.GDP.PCAP.EM.KD', value:'GDP per person employed (constant 2021 PPP $)'}
  offline(t, () => Response.json(wdi([wb(2023,121,{indicator}), wb(2021,100,{indicator})])))
  const {series:[s]} = await analyse({...query, indicator:'productivity'})
  assert.equal(s.unit, '2021 PPP $')
  assert.deepEqual(s.summary, {count:2, mean:110.5, firstYear:2021, lastYear:2023, change:21, cagrPct:10})
  assert.equal(summarize([0,121], 2021, true).cagrPct, null)
  assert.equal(summarize([null,100], 2021, true).change, null)
})

test('Pearson 按共同年份计算，差分绝不跨越任一列的缺口', () => {
  const x = [99,1,2,4,null,5,8,9]
  const y = [null,1,4,6,6,7,8,11]
  const {levels, annualDifferences} = correlations(x, y)
  assert.equal(levels.n, 6)
  // Six pairs have sums 29 and 37, squared sums 191 and 287, and cross-product sum 231.
  assert.ok(Math.abs(levels.r - 313 / Math.sqrt(305 * 353)) < 1e-11)
  assert.deepEqual(annualDifferences, {n:4, r:-1})
  assert.deepEqual(correlations([1,2,3], [3,2,1]), {levels:{n:3,r:-1}, annualDifferences:{n:2,r:null}})
  assert.deepEqual(correlations([1,2,3,4], [0.1,0.1,0.1,0.1]), {levels:{n:4,r:null}, annualDifferences:{n:3,r:null}})
})

test('空结果、整列缺失与接口失败可区分，均不补零', async t => {
  const fetch = offline(t, () => Response.json(wdi(null, {pages:0})))
  for (const data of [wdi(null, {pages:0}), wdi([wb(2023,null)]), []]) {
    fetch.mock.mockImplementation(() => Response.json(data))
    const {series:[s]} = await analyse({...query, indicator:data.length ? 'gini' : 'labour_share'})
    assert.equal(s.status, 'empty')
    assert.deepEqual(s.values, [null,null,null,null])
    assert.deepEqual(s.summary, {count:0, mean:null, firstYear:null, lastYear:null, change:null, cagrPct:null})
  }
})

test('拒绝来源、国家、指标、单位、年份、分页或数值不符的响应和重复年份', async t => {
  const fetch = offline(t, () => { throw new Error('fixture missing') })
  const good = wb(2021,36)
  const cases = [
    ['gini', wdi([good], {sourceid:'11'})],
    ['gini', wdi([good], {pages:2})],
    ['gini', wdi([good], {pages:0})],
    ['gini', wdi([good], {page:2})],
    ['gini', wdi([wb(2022,33,{date:[2022]})])],
    ['gini', wdi([wb(2022,33,{date:'2.022e3'})])],
    ['gini', wdi([good], {total:2})],
    ['gini', wdi([good, wb(2022,33,{countryiso3code:'USA'})])],
    ['gini', wdi([wb(2022,33,{indicator:{id:'SL.UEM.TOTL.ZS'}})])],
    ['gini', wdi([good, good])],
    ['gini', wdi([wb(2019,31)])],
    ['gini', wdi([wb(2022,'36')])],
    ['gini', wdi([wb(2022,101)])],
    ['productivity', wdi([wb(2022,500,{indicator:{id:'SL.GDP.PCAP.EM.KD', value:'2017 PPP $'}})])],
    ['labour_share', [ilo(2022,50,{'source.label':'Other'})]],
    ['labour_share', [ilo(2022,50,{indicator:'other'})]],
    ['labour_share', [ilo(2022,50,{ref_area:'USA'})]],
    ['labour_share', [ilo(2022,50,{obs_status:'<script>'})]],
    ['labour_share', [ilo(2022,50),ilo(2022,55)]],
    ['labour_share', [ilo(2022,-1)]]
  ]
  for (const [indicator,data] of cases) {
    fetch.mock.mockImplementation(() => Response.json(data))
    const {series:[s]} = await analyse({...query, indicator})
    assert.equal(s.status, 'unavailable', JSON.stringify(data))
    assert.equal(s.summary, null)
    assert.deepEqual(s.values, [null,null,null,null])
  }
  assert.equal(fetch.mock.callCount(), cases.length)
})

test('OWID 按国按年取短列名，跳过 WID 外推，小时生产率保留缺口', async t => {
  const top = 'entity,code,year,share_top_1__welfare_type_before_tax__extrapolated_no,share_top_1__welfare_type_before_tax__extrapolated_yes__projected'
  const hourly = 'entity,code,year,productivity'
  const csv = text => new Response(text,{headers:{'content-type':'text/csv;charset=UTF-8'}})
  const mock = offline(t, url => url.includes('pennworldtable')
    ? csv(hourly+'\r\nChina,CHN,2023,17.69\r\nChina,CHN,2021,16.49\r\n')
    : csv(top+'\nChina,CHN,2020,15.56,15.56\nChina,CHN,2023,,15.76\n'))
  const r = await analyse({...query, indicator:'hourly',compareIndicator:'top1'})
  const [productivity,share] = r.series
  assert.deepEqual(productivity.values,[null,16.49,null,17.69])
  assert.deepEqual(share.values,[15.56,null,null,null])
  assert.equal(share.summary.mean,15.56)
  assert.equal(share.flags[2023],'E')
  assert.equal(r.correlation.levels.n,0)
  for (const s of r.series) {
    const url = new URL(s.api)
    assert.equal(url.hostname,'ourworldindata.org')
    assert.equal(url.searchParams.get('time'),'2020..2023')
    assert.equal(url.searchParams.get('country'),'CHN')
    assert.equal(url.searchParams.get('csvType'),'filtered')
  }
  for (const data of [hourly+'\nUS,USA,2020,1',hourly+'\nChina,CHN,2020,1,2',top+'\nChina,CHN,2020,,1']) {
    mock.mock.mockImplementation(()=>csv(data))
    const bad = await analyse({...query,indicator:'hourly'})
    assert.equal(bad.series[0].status,'unavailable')
  }
})

test('非法参数在联网前拒绝，允许含首尾恰好 40 年的区间', async t => {
  const fetch = offline(t, () => { throw new Error('unexpected network request') })
  assert.deepEqual(checkAnalysis({...query, from:1960, to:1999}), {...query, country:'CHN', from:1960, to:1999})
  for (const overrides of [
    {country:'CHN&x=1'}, {country:'CHN;USA'}, {country:'../'}, {country:['CHN']},
    {indicator:'__proto__'}, {indicator:'SI.POV.GINI'}, {url:'https://example.invalid/'},
    {from:'2020'}, {from:1959}, {from:2021.1}, {from:2024}, {from:1960,to:2000},
    {to:new Date().getUTCFullYear()+1}, {compareCountry:'CHN'}, {compareIndicator:'gini'},
    {compareIndicator:'x'}, {compareCountry:'US?'}, {compareIndicator:'growth', compareCountry:'USA'}
  ]) await assert.rejects(analyse({...query,...overrides}), {code:'INVALID'})
  assert.equal(fetch.mock.callCount(), 0)
})

test('单侧失败保留另一列，省略不可计算的差值或相关系数', async t => {
  offline(t, url => {
    if (url === wbUrl) return Response.json(wdi([wb(2022,36)]))
    throw new Error('private network details')
  })
  for (const other of [{compareIndicator:'labour_share'}, {compareCountry:'USA'}]) {
    const result = await analyse({...query,...other})
    const [first, second] = result.series
    assert.equal(first.status, 'ok')
    assert.equal(first.summary.mean, 36)
    assert.equal(second.status, 'unavailable')
    assert.equal(second.summary, null)
    assert.equal(result.gap, undefined)
    assert.equal(result.correlation, undefined)
    assert.doesNotMatch(JSON.stringify(result), /private network details/)
  }
})

test('并发同一请求只发一次，超时统一拒绝且不阻碍随后重试', async t => {
  const controller = new AbortController()
  const timeout = t.mock.method(AbortSignal, 'timeout', () => controller.signal)
  const fetch = offline(t, (_, {signal}) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), {once:true})
  }))
  const first = readPublic(wbUrl, 'json')
  const second = readPublic(wbUrl, 'json')
  assert.equal(fetch.mock.callCount(), 1)
  assert.deepEqual(timeout.mock.calls[0].arguments, [20000])
  assert.equal(fetch.mock.calls[0].arguments[1].signal, controller.signal)
  controller.abort(new DOMException('timeout', 'TimeoutError'))
  await Promise.all([first,second].map(p => assert.rejects(p, {code:'OFFLINE'})))
  timeout.mock.restore()
  fetch.mock.mockImplementation(() => Response.json([]))
  assert.deepEqual(await readPublic(wbUrl,'json'), [])
  assert.equal(fetch.mock.callCount(), 2)
})

test('拒绝重定向、非 JSON 内容、错误状态、无效编码和超限响应', async t => {
  const headers = {'content-type':'application/json'}
  const fetch = offline(t, () => { throw new Error('fixture missing') })
  for (const response of [
    Response.redirect('https://example.invalid/'),
    new Response('[]', {headers:{'content-type':'text/html'}}),
    new Response('[]', {headers, status:503}),
    new Response('[', {headers}),
    new Response(Uint8Array.of(34,255,34), {headers}),
    new Response('[]' + ' '.repeat(256 * 1024), {headers})
  ]) {
    fetch.mock.mockImplementation(() => response)
    await assert.rejects(readPublic(wbUrl,'json'), {code:'OFFLINE'})
  }
})

test('公开请求限制并发数及每分钟次数，共享的请求只计一次', async t => {
  const fetch = offline(t, () => Response.json([]))
  const read = n => readPublic(wbUrl + '&page=' + n, 'json')
  const pending = Array.from({length:6}, (_, i) => read(i+1))
  pending.push(read(1))
  assert.throws(() => read(7), {code:'OFFLINE'})
  await Promise.all(pending)
  assert.equal(fetch.mock.callCount(), 6)
  for (let n=7; n<=30; n++) await read(n)
  assert.throws(() => read(31), {code:'OFFLINE'})
  assert.equal(fetch.mock.callCount(), 30)
  now += 60000
  assert.deepEqual(await read(31), [])
})
