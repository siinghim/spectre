import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseEpwt,epwtUrl } from '../app/epwt.mjs'
import { metrics,analyse } from '../app/indicators.mjs'
import { guide } from '../app/guide.mjs'
import { sources } from '../app/research.mjs'
import paths from '../app/catalog/perspectives.json' with {type:'json'}

test('学派入口可按中英文学派、工具、站点离线检索，给出可核对的参考信息',t=>{
  t.mock.method(globalThis,'fetch',()=>assert.fail('offline'))
  assert.equal(guide({query:''}).perspectives.length,17)
  assert.equal(guide({query:'计划经济研究'}).sites[0].id,'CibCom')
  assert.ok(guide({query:'PyMRIO'}).sites.some(s=>s.id==='PyMRIO'))
  assert.ok(guide({query:'feminist'}).metrics.some(([id])=>id==='care_f'))
  assert.equal(guide({query:'epwt_rnatcur'}).metrics.some(([id])=>id==='epwt_rnatcur'),true)
  assert.throws(()=>guide({query:'',url:'https://example.org/'}))
  assert.throws(()=>guide({query:'A'.repeat(101)}))
  assert.equal(sources.length,46)
  assert.equal(sources.filter(s=>s.keyword).length,43)
  assert.ok(guide({query:'哈耶克'}).texts.some(x=>x.id==='hayek-knowledge'))
  assert.ok(guide({query:'知识公地'}).texts.some(x=>x.id==='commons-guide'))
  for(const path of paths) {
    const hit=guide({query:path.id})
    if (path.intro) assert.ok(path.introEn && path.readings.length>0)
    if (path.compare) assert.equal(paths.find(other=>other.id===path.compare)?.compare,path.id)
    assert.ok(hit.paths.some(p=>p.id===path.id),path.id)
    assert.ok(path.readings.every(id=>hit.texts.some(t=>t.id===id)),path.id)
  }
})

test('EPWT 只读取经校验的固定文件，拒绝改变的内容，超出样本期不发请求',async t=>{
  assert.throws(()=>parseEpwt(Buffer.from('not an EPWT workbook')),/EPWT/)
  const mock=t.mock.method(globalThis,'fetch',target=>{
    assert.equal(target,epwtUrl)
    return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'application/octet-stream'}})
  })
  const q={indicator:'epwt_rnatcur',country:'CHN',compareCountry:'USA',from:2020,to:2024}
  const empty=await analyse(q)
  assert.equal(mock.mock.callCount(),0)
  assert.equal(empty.series[0].status,'empty')
  const fail=await analyse({...q,from:2018})
  assert.equal(mock.mock.callCount(),1)
  assert.ok(fail.series.every(s=>s.status==='unavailable'&&s.values.every(v=>v===null)))
})

test('世界银行新增系列与接口参数相符，保留负值、真实零与缺年',async t=>{
  const choices=metrics.filter(m=>m.source.startsWith('World Bank'))
  assert.equal(choices.length,28)
  assert.equal(new Set(metrics.map(m=>m.id)).size,36)
  t.mock.method(globalThis,'fetch',url=>{
    const code=new URL(url).pathname.split('/').at(-1)
    const rows=[0,null,code==='BX.KLT.DINV.WD.GD.ZS'?-1:2].map((value,i)=>({
      countryiso3code:'CHN',indicator:{id:code,value:'2021 PPP'},date:String(i+2017),value
    }))
    return Response.json([{pages:1,total:3,sourceid:'2'},rows])
  })
  for(const m of choices) {
    const {series:[s]}=await analyse({country:'CHN',indicator:m.id,from:2017,to:2019})
    assert.equal(s.status,'ok',m.id)
    assert.deepEqual(s.values,[0,null,m.id==='fdi'?-1:2])
  }
})
