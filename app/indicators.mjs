import { readPublic } from './public-request.mjs'
import { epwtUrl, epwtMetrics, epwtSeries } from './epwt.mjs'

const household = ['依据住户调查，可能采用收入或消费口径。跨国、跨年需先核对调查定义。',
  'Household surveys may measure income or consumption. Check survey definitions before comparing.']
const definitions = [
  ['labour_share','SDG_1041_NOC_RT_A','劳动收入占 GDP 比重','Labour income share of GDP',
    'ILO 模型估计，含雇员报酬及自雇者劳动收入估计。I 表示插补。不能代替剩余价值率。',
    'ILO modelled estimates include employee compensation and estimated labour income of the self-employed. I means imputed. This does not measure the rate of surplus value.'],
  ['productivity','SL.GDP.PCAP.EM.KD','每名就业者 GDP','GDP per person employed',
    '按 2021 年不变价购买力平价国际元计。按就业人数计算，未按工时折算。',
    'Constant 2021 PPP international dollars per employed person, without adjustment for hours worked.'],
  ['gini','SI.POV.GINI','基尼指数（0–100）','Gini index (0–100)', ...household],
  ['top10','SI.DST.10TH.10','最高 10% 人群收入份额','Income share of the highest 10%', ...household],
  ['bottom10','SI.DST.FRST.10','最低 10% 人群收入份额','Income share of the lowest 10%', ...household],
  ['unemployment','SL.UEM.TOTL.ZS','失业率','Unemployment rate',
    '失业者占劳动力的比例，采用 ILO 模型估计。','Unemployed people as a share of the labour force. ILO modelled estimate.'],
  ['investment','NE.GDI.FTOT.ZS','固定资本形成总额占 GDP 比重','Gross fixed capital formation / GDP',
    '国民账户固定资产投资口径，不能直接代表马克思所说的资本积累率。',
    'National accounts measure of fixed investment. It does not directly measure the Marxian rate of accumulation.'],
  ['manufacturing','NV.IND.MANF.ZS','制造业增加值占 GDP 比重','Manufacturing value added / GDP',
    '按制造业增加值衡量产业结构。','Share of national output contributed by manufacturing.'],
  ["trade","NE.TRD.GNFS.ZS","进出口总额占 GDP 比重","Trade / GDP","货物与服务的进出口合计，可能超过 100%。","Exports plus imports of goods and services. Can exceed 100%."],
  ["fdi","BX.KLT.DINV.WD.GD.ZS","外商直接投资净流入占 GDP 比重","FDI net inflows / GDP","流量，不代表累计外资存量，撤资可能使数值为负。","A flow, not a stock. Disinvestment can result in negative values."],
  ["credit","FS.AST.PRVT.GD.ZS","私人部门国内信贷占 GDP 比重","Domestic credit to the private sector / GDP","金融机构向私人部门提供的信贷，不能等同于新增贷款。","Credit provided by financial corporations. Distinguish from new lending."],
  ["inflation","FP.CPI.TOTL.ZG","消费价格年涨幅","Consumer price inflation","居民消费价格指数的年变化率。","Annual rate of change of the consumer price index."],
  ["rd","GB.XPD.RSDV.GD.ZS","研发支出占 GDP 比重","R&D expenditure / GDP","衡量研发投入，无法单独衡量创新产出。","Measures spending on research and development, not the resulting innovations."],
  ["rent","NY.GDP.TOTL.RT.ZS","自然资源租金占 GDP 比重","Natural resource rents / GDP","石油、天然气、煤炭、矿产和森林租金的总和。","Oil, gas, coal, mineral and forest rents combined."],
  ["renewable","EG.FEC.RNEW.ZS","可再生能源消费占比","Renewable share of final energy","分母为终端能源消费总量，区别于发电占比。","Denominator is total final energy consumption, distinct from electricity generation."],
  ["participation_f","SL.TLF.CACT.FE.ZS","女性劳动参与率","Female labour force participation","在 15 岁及以上同一性别人口中计算，采用 ILO 模型估计。","Share of the same-sex population aged 15+, ILO modelled estimate."],
  ["care_f","SG.TIM.UWRK.FE","女性无酬家务和照护时间占比","Unpaid domestic and care work · women","占每天 24 小时的百分比。时间利用调查年份稀疏，先核对调查范围。","Share of a 24-hour day. Time-use surveys are infrequent. Check survey coverage."],
  ["participation_m","SL.TLF.CACT.MA.ZS","男性劳动参与率","Male labour force participation","在 15 岁及以上同一性别人口中计算，采用 ILO 模型估计。","Share of the same-sex population aged 15+, ILO modelled estimate."],
  ["care_m","SG.TIM.UWRK.MA","男性无酬家务和照护时间占比","Unpaid domestic and care work · men","占每天 24 小时的百分比。时间利用调查年份稀疏，先核对调查范围。","Share of a 24-hour day. Time-use surveys are infrequent. Check survey coverage."],
  ["wage_jobs","SL.EMP.WORK.ZS","受薪雇员占就业人数比重","Wage and salaried workers / employment","采用 ILO 模型估计，衡量就业身份，区别于劳动收入份额。","ILO modelled estimate of employment status, distinct from the labour share of income."],
  ["vulnerable","SL.EMP.VULN.ZS","脆弱就业占比","Vulnerable employment","自营劳动者和家庭帮工占就业人数的比重，采用 ILO 模型估计。","Own-account and contributing family workers as a share of employment, ILO modelled estimate."],
  ["gov","NE.CON.GOVT.ZS","政府最终消费占 GDP 比重","Government final consumption / GDP","一般政府最终消费，不含所有政府支出。","General government final consumption, a subset of government outlays."],
  ["consumption","NE.CON.PRVT.ZS","住户等最终消费占 GDP 比重","Household and NPISH consumption / GDP","包括为住户服务的非营利机构。分母是 GDP，不能直接代入边际消费倾向。","Includes non-profits serving households. This ratio is not a marginal propensity to consume."],
  ["tax","GC.TAX.TOTL.GD.ZS","税收收入占 GDP 比重","Tax revenue / GDP","不要与家庭有效税率混用，跨国对照需核对政府层级。","Check government coverage across countries. Not a household effective tax rate."],
  ["agri","NV.AGR.TOTL.ZS","农林渔业增加值占 GDP 比重","Agriculture, forestry and fishing / GDP","按行业增加值计算，含畜牧业。","Value added of agriculture including livestock, forestry and fishing."],
  ["jobs_agr","SL.AGR.EMPL.ZS","农业就业占比","Agricultural employment share","占就业总人数的百分比，采用 ILO 模型估计。","Share of total employment, ILO modelled estimate."],
  ["jobs_ind","SL.IND.EMPL.ZS","工业就业占比","Industrial employment share","占就业总人数的百分比，采用 ILO 模型估计。","Share of total employment, ILO modelled estimate."],
  ["jobs_srv","SL.SRV.EMPL.ZS","服务业就业占比","Service employment share","占就业总人数的百分比，采用 ILO 模型估计。","Share of total employment, ILO modelled estimate."],
  ['growth','NY.GDP.MKTP.KD.ZG','实际 GDP 年增长率','Real GDP growth',
    '以不变价本币计算的年度增长率。','Annual growth rate calculated in constant local currency.']
]
export const metrics = definitions.map(([id,code,title,titleEn,note,noteEn]) => {
  const ilo = id === 'labour_share'
  const unit = id === 'gini' ? '0–100' : id === 'productivity' ? '2021 PPP $' : '%'
  return { id, code, title, titleEn, note, noteEn, unit,
    changeUnit: unit === '%' ? '百分点' : id === 'gini' ? '指数点' : unit,
    changeUnitEn: unit === '%' ? 'pp' : id === 'gini' ? 'points' : unit,
    source: ilo ? 'ILOSTAT' : 'World Bank · WDI',
    url: ilo ? 'https://ilostat.ilo.org/databases/ilosdg/description/' : 'https://data.worldbank.org/indicator/' + code }
})
metrics.push(
  {id:'hourly',code:'PWT/hour',title:'每小时劳动产出',titleEn:'Output per hour worked',
    unit:'2021 PPP $/h',changeUnit:'2021 PPP $/h',changeUnitEn:'2021 PPP $/h',source:'Penn World Table · OWID',
    url:'https://ourworldindata.org/grapher/labor-productivity-per-hour-pennworldtable',
    note:'GDP 除以总工时，按 2021 年不变价国际元计。请与按就业人数计算的生产率区分。',
    noteEn:'GDP divided by total hours worked in constant 2021 international dollars. Distinguish this from output per employed person.'},
  {id:'top1',code:'WID/top1',title:'税前收入最高 1% 人群收入份额',titleEn:'Pre-tax income share of the richest 1%',
    unit:'%',changeUnit:'百分点',changeUnitEn:'pp',source:'WID · OWID',
    url:'https://ourworldindata.org/grapher/income-share-top-1-before-tax-wid-extrapolations',
    note:'税前、养老金发放后口径。E 表示仅有外推值，留空且不纳入计算。与世行住户调查的分位数不可直接拼接。',
    noteEn:'Before tax, after pensions. E marks extrapolation-only years, excluded from all calculations. Do not splice with World Bank survey deciles.'}
)

metrics.push(...epwtMetrics)
const invalid = () => { throw Object.assign(new Error('请使用有效指标、三个英文字母的国家代码和 1960 年以来连续不超过 40 年的区间。仅可增加一个对比国家或一个不同指标。'), {code:'INVALID'}) }
const metric = id => metrics.find(x => x.id === id) || invalid()
const iso = s => typeof s === 'string' && /^[a-zA-Z]{3}$/.test(s) ? s.toUpperCase() : invalid()
export function checkAnalysis(args) {
  if (!args || typeof args !== 'object' || Array.isArray(args) ||
      Object.keys(args).some(k => !['indicator','country','from','to','compareCountry','compareIndicator'].includes(k))) invalid()
  const {indicator, country, from, to, compareCountry, compareIndicator} = args
  if (![from,to].every(Number.isInteger) || from < 1960 || from > to || to > new Date().getUTCFullYear() ||
      to - from >= 40 || (compareCountry !== undefined && compareIndicator !== undefined)) invalid()
  const first = { country: iso(country), indicator: metric(indicator).id, from, to }
  if (compareCountry !== undefined) {
    if (iso(compareCountry) === first.country) invalid()
    return {...first, compareCountry: iso(compareCountry)}
  }
  if (compareIndicator !== undefined) {
    if (compareIndicator === indicator) invalid()
    return {...first, compareIndicator: metric(compareIndicator).id}
  }
  return first
}

const owid = m => m.id === 'hourly' || m.id === 'top1'
function endpoint(m, country, from, to) {
  if (m.id.startsWith('epwt_')) return epwtUrl
  if (owid(m)) {
    return m.url + '.csv?csvType=filtered&tab=chart&country=' + country + '&time=' + from + '..' + to + '&useColumnShortNames=true'
  }
  if (m.source === 'ILOSTAT') {
    return 'https://rplumber.ilo.org/data/indicator?id=' + m.code + '&ref_area=' + country +
      '&timefrom=' + from + '&timeto=' + to + '&format=.json&type=both'
  }
  return 'https://api.worldbank.org/v2/country/' + country + '/indicator/' + m.code +
    '?format=json&date=' + from + ':' + to + '&per_page=100&source=2'
}

function validate(ok) { if (!ok) throw new Error('Unexpected statistical response') }
// Match the published short column names. Only the leading entity name can contain quoted commas.
function decodeCsv(csv, info, from, to) {
  const top = info.id === 'top1'
  const [header,...rows] = csv.trimEnd().split(/\r?\n/)
  validate(header === (top
    ? 'entity,code,year,share_top_1__welfare_type_before_tax__extrapolated_no,share_top_1__welfare_type_before_tax__extrapolated_yes__projected'
    : 'entity,code,year,productivity'))
  const values = Array(to-from+1).fill(null)
  const flags = {}, seen = new Set()
  for (const row of rows) {
    const match = /^(?:"(?:[^"]|"")*"|[^",]+),([A-Z]{3}),(\d{4}),(\d+(?:\.\d+)?)?(,(\d+(?:\.\d+)?)?)?$/.exec(row)
    validate(match && match[1] === info.country && Boolean(match[4]) === top)
    const year = Number(match[2])
    validate(year >= from && year <= to && !seen.has(year))
    seen.add(year)
    if (top && !match[3] && match[5]) flags[year] = 'E'
    if (!match[3]) continue
    const value = Number(match[3])
    validate(Number.isFinite(value) && value <= (top ? 100 : 1e10))
    values[year-from] = value
  }
  return {values, flags, updated:null}
}
function decode(data, info, from, to) {
  const {country, code, source} = info
  const ilo = source === 'ILOSTAT'
  validate(Array.isArray(data))
  const rows = ilo ? data : data[1]
  let updated = null
  if (!ilo) {
    const meta = data[0]
    validate(data.length === 2 && String(meta?.sourceid) === '2' &&
      (meta.page === undefined || Number(meta.page) === 1) &&
      (Number(meta.pages) === 1 || (Number(meta.pages) === 0 && Number(meta.total) === 0)))
    if (Number(meta.total) === 0 && rows === null) return { updated, values: [], flags: {} }
    validate(Number(meta.total) === rows?.length)
    if (/^\d{4}-\d\d-\d\d$/.test(meta.lastupdated)) updated = meta.lastupdated
  }
  validate(Array.isArray(rows))
  const values = Array(to-from+1).fill(null)
  const seen = new Set()
  const flags = {}
  for (const row of rows) {
    if (ilo) {
      validate(row.ref_area === country && row.indicator === code.slice(0,-2) &&
        row['source.label'] === 'ILO - Modelled Estimates')
    } else {
      validate(row.countryiso3code === country && row.indicator?.id === code)
    }
    const stamp = ilo ? row.time : row.date
    validate((typeof stamp === 'string' && /^\d{4}$/.test(stamp)) || Number.isInteger(stamp))
    const year = Number(stamp)
    const value = ilo ? row.obs_value : row.value
    validate(Number.isInteger(year) && year >= from && year <= to && !seen.has(year))
    seen.add(year)
    if (value === null) continue
    validate(Number.isFinite(value) && Math.abs(value) < 1e14)
    if (['labour_share','unemployment','gini','top10','bottom10'].includes(info.id)) validate(value >= 0 && value <= 100)
    if (info.id === 'productivity') validate(value >= 0 && /2021 PPP/.test(row.indicator.value))
    values[year-from] = value
    if (row.obs_status) {
      validate(typeof row.obs_status === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,11}$/.test(row.obs_status))
      flags[year] = row.obs_status
    }
  }
  return {updated, values, flags}
}

const round = n => Number(n.toPrecision(12))
export function summarize(values, from, compound = false) {
  const valid = values.flatMap((n,i) => Number.isFinite(n) ? [[from+i,n]] : [])
  const count = valid.length
  if (!count) return {count, mean:null, firstYear:null, lastYear:null, change:null, cagrPct:null}
  const [firstYear, first] = valid[0]
  const [lastYear, last] = valid.at(-1)
  const mean = round(valid.reduce((s,[,v]) => s+v,0) / count)
  const change = count > 1 ? round(last-first) : null
  const cagrPct = compound && count > 1 && first > 0 && last > 0
    ? round((Math.pow(last/first, 1/(lastYear-firstYear)) - 1) * 100) : null
  return {count, mean, firstYear, lastYear, change, cagrPct}
}

// Pair by calendar year. Changes only span consecutive, jointly observed years.
export function correlations(x, y) {
  const pairs = [], deltas = []
  for (let i=0; i<x.length; i++) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) continue
    pairs.push([x[i],y[i]])
    if (i > 0 && Number.isFinite(x[i-1]) && Number.isFinite(y[i-1])) deltas.push([x[i]-x[i-1],y[i]-y[i-1]])
  }
  function pearson(points) {
    const n = points.length
    if (n < 3) return {n, r:null}
    const mx = points.reduce((s,[a])=>s+a,0)/n
    const my = points.reduce((s,[,b])=>s+b,0)/n
    let xx=0, yy=0, xy=0
    for (const [a,b] of points) {
      xx += (a-mx)**2
      yy += (b-my)**2
      xy += (a-mx)*(b-my)
    }
    const fixed = [0,1].some(axis => points.every(p => p[axis] === points[0][axis]))
    return {n, r: !fixed && xx*yy > 0 ? round(Math.min(1,Math.max(-1,xy/Math.sqrt(xx*yy)))) : null}
  }
  return {levels:pearson(pairs), annualDifferences:pearson(deltas)}
}

export async function analyse(args) {
  const {country, indicator, from, to, compareCountry, compareIndicator} = checkAnalysis(args)
  const years = Array.from({length:to-from+1}, (_,i) => from+i)
  async function seriesFor(id, area) {
    const m = metric(id)
    const api = endpoint(m, area, from, to)
    const info = {...m, country:area, api}
    try {
      const csv = owid(m)
      const {updated, values, flags} = api === epwtUrl ? await epwtSeries(info,years) :
        (csv ? decodeCsv : decode)(await readPublic(api, csv ? 'csv' : 'json'), info, from, to)
      const summary = summarize(values, from, id === 'productivity' || id === 'hourly')
      return {...info, status:summary.count ? 'ok' : 'empty', updated, flags, summary,
        values: summary.count ? values : years.map(() => null)}
    } catch {
      return {...info, status:'unavailable', values:years.map(() => null), flags:{}, summary:null}
    }
  }
  const jobs = [seriesFor(indicator,country)]
  if (compareCountry || compareIndicator) jobs.push(seriesFor(compareIndicator || indicator, compareCountry || country))
  const series = await Promise.all(jobs)
  const result = {years, series, checkedAt:new Date().toISOString(),
    method:'values 与 years 同序。null 为缺失，不补零。各列均值按有效年份计算，change 为末个有效值减首个有效值。两项生产率的年均复合增速用首末有效值及实际年距。'}
  if (series.length === 2 && series.every(s => s.status === 'ok')) {
    const [x,y] = series.map(s => s.values)
    if (compareCountry) {
      result.gap = x.map((v,i) => v !== null && y[i] !== null ? round(v-y[i]) : null)
      result.method += ' gap 是同年第一国减第二国，单位见 changeUnit。'
    } else {
      result.correlation = correlations(x,y)
      result.method += ' Pearson r 按共同年份及连续年份的一阶差分分别计算。少于 3 对或常量序列不计算。共同趋势、小样本和口径差异可能误导，相关不代表因果。'
    }
  }
  return result
}
