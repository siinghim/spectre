import { createHash } from 'node:crypto'
import { inflateRawSync } from 'node:zlib'
import { readPublic } from './public-request.mjs'

// Marquetti, Morrone & Miebach (2021), EPWT 7.0. Only this reviewed workbook
// is ever parsed. Do not treat other XLSX files as having the same layout.
export const epwtUrl = 'https://people.umass.edu/dbasu/Data/EPWT%207.0%20FV.xlsx'
const digest = '358389fcd00d082382a76a44f26612852d450c3d1b5775fa40e8a7219f623344'
const fields = {
  AC:['rnatcur','当期价格净利润率','Net profit rate at current prices','（1 − 劳动份额）× 当期产出资本比 − 折旧率。国民账户口径，不等于剩余价值率。','(1 − labour share) × current output/capital ratio − depreciation. Not the rate of surplus value.'],
  I:['LabShare','劳动份额','Labour share','本表 GDP 中的劳动份额，勿与 ILO 序列直接拼接。','Labour share of GDP in this table. Do not splice with the ILO series.'],
  Y:['rhonatcur','当期产出资本比','Output/capital at current prices','当期本币 GDP 与资本存量之比，按百分数展示。','GDP relative to capital stock, both at current national prices, expressed as a percentage.'],
  L:['delta','资本折旧率','Depreciation rate','资本存量的年度折旧率。','Annual depreciation rate of capital stock.'],
  AL:['rppp2017','2017 年购买力平价净利润率','Net profit rate at 2017 PPP','按 2017 年购买力平价核算，不能与当期价格序列拼接。','2017 PPP valuation. Keep separate from current-price rates.']
}
export const epwtMetrics = Object.values(fields).map(([code,zh,en,note,noteEn])=>({
  id:'epwt_'+code.toLowerCase(),code,title:'EPWT · '+zh,titleEn:'EPWT · '+en,
  source:'EPWT 7.0 · Marquetti, Morrone & Miebach (2021)',url:'https://people.umass.edu/dbasu/Data/Documentation%20EPWT%207.0.pdf',
  unit:'%',changeUnit:'百分点',changeUnitEn:'pp',
  note:'截至 2019 年。'+note,noteEn:'Through 2019. '+noteEn
}))

export function parseEpwt(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error('Unknown EPWT version')
  const sheets = {}
  for (let offset=0; bytes.readUInt32LE(offset)===0x04034b50;) {
    const size = bytes.readUInt32LE(offset+18)
    const nameEnd = offset+30+bytes.readUInt16LE(offset+26)
    const name = bytes.toString('utf8',offset+30,nameEnd)
    const start = nameEnd+bytes.readUInt16LE(offset+28)
    offset = start+size
    if (name === 'xl/sharedStrings.xml' || name === 'xl/worksheets/sheet2.xml') {
      sheets[name] = inflateRawSync(bytes.subarray(start,offset),{maxOutputLength:18_000_000}).toString()
    }
  }
  const shared = Array.from(sheets['xl/sharedStrings.xml'].matchAll(/<si>(.*?)<\/si>/gs),m=>m[1].replace(/<[^>]+>/g,''))
  const table = new Map()
  for (const [row] of sheets['xl/worksheets/sheet2.xml'].matchAll(/<row [^>]+>.*?<\/row>/gs)) {
    const cell = {}
    for (const [,col,attrs,value] of row.matchAll(/<c r="(B|F|AC|I|Y|L|AL)\d+"([^>]*)><v>([^<]+)<\/v>/g)) {
      cell[col] = attrs.includes('t="s"') ? shared[Number(value)] : Number(value)
    }
    if (cell.B === 'Countrycode') {
      if (Object.entries(fields).some(([col,[code]])=>cell[col]!==code)) throw new Error('Unexpected EPWT header')
      continue
    }
    if (!/^[A-Z]{3}$/.test(cell.B) || !Number.isInteger(cell.F)) continue
    const record = {}
    for (const [col,[code]] of Object.entries(fields)) {
      if (Number.isFinite(cell[col])) record[code] = Number((100*cell[col]).toPrecision(12))
    }
    const key = cell.B+cell.F
    if (table.has(key)) throw new Error('Duplicate EPWT observation')
    table.set(key,record)
  }
  if (table.size<10000) throw new Error('Incomplete EPWT')
  return table
}

let cache, until=0
export async function epwtSeries(info,years) {
  if (years[0]>2019) return {values:years.map(()=>null), flags:{}, updated:null}
  if (!cache || Date.now()>=until) {
    until = Date.now()+30*60*1000
    cache = readPublic(epwtUrl,'epwt').then(parseEpwt).catch(e=>{cache=null; throw e})
  }
  const table = await cache
  return {values:years.map(y=>table.get(info.country+y)?.[info.code]??null),flags:{},updated:null}
}
