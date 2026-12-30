function PolicyLab({en,discuss}) {
  const t = (zh,english)=>en?english:zh
  const [pay,setPay] = React.useState('1500')
  const [rent,setRent] = React.useState(600)
  const salary = pay.trim()===''?NaN:Number(pay)
  const input = {salary,rent}
  const valid = Number.isInteger(salary) && salary>=0 && salary<=policy.maximum
  const result = valid && policy.simulate(input)
  const fmt = value=>value.toLocaleString(en?'en-US':'zh-CN',{maximumFractionDigits:2})
  const sign = value=>(value>0?'+':'')+fmt(value)
  const json = valid && JSON.stringify(policy.request(input),null,2)
  function download() {
    const url = URL.createObjectURL(new Blob([json],{type:'application/json'}))
    const a = document.createElement('a')
    a.href=url
    a.download='OpenFisca-template-'+salary+'-'+rent+'.json'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  function preset(s,r,label) {
    return h('button',{type:'button',onClick:()=>{setPay(String(s));setRent(r)}},label)
  }
  function results({before,after,change}) {
    const rows = [
      [t('基本收入','Basic income'),'basicIncome'],
      [t('住房补助','Housing allowance'),'allowance'],
      [t('所得税','Income tax'),'incomeTax'],
      [t('社保缴费','Social contribution'),'contribution'],
      [t('住房税月均额','Housing tax per month'),'housingTax'],
      [t('可支配收入','Disposable income'),'disposable']
    ]
    return h('section',{className:'mx-lab-result'},
      h('h3',{'aria-live':'polite'},t('可支配收入变化 ','Change in disposable income '),sign(change),' €'),
      h('p',null,t('基本收入变化 ','Change in basic income '),sign(after.basicIncome-before.basicIncome),' € · ',
        t('住房补助变化 ','Change in housing allowance '),sign(after.allowance-before.allowance),' €'),
      h('div',{className:'mx-table'},h('table',null,
        h('thead',null,h('tr',null,h('th',{scope:'col'},t('欧元 / 月','EUR / month')),
          h('th',{scope:'col'},before.month),h('th',{scope:'col'},after.month))),
        h('tbody',null,rows.map(([label,key])=>h('tr',{key},
          h('th',{scope:'row'},label),h('td',null,fmt(before[key])),h('td',null,fmt(after[key]))))))),
      h('p',{className:'mx-count'},t('工资加两项补助，再减税费。房租支出尚未扣除。11 月仅零工资者可领基本收入，12 月所有成年人都能领取，住房补助同时取消。',
        'Disposable income equals pay plus benefits less taxes and contributions, before rent. In November only adults with zero pay qualified. In December basic income covered all adults and the housing allowance ended.')))
  }
  return h('div',{className:'mx-economics mx-lab mx-policy'},
    h('p',null,t('OpenFisca 虚构地区教学模型。比较同一位成年租客在两个月的收入，住房面积 36 m²。仅供课堂试算，不适用现实税法。',
      'OpenFisca teaching model for a fictional country. Compare one adult tenant in a 36 m² home across two months. For study only.')),
    h('div',{className:'mx-parameters'},
      h('label',null,t('假设月薪 (€)','Example monthly pay (€)'),
        h('input',{type:'number',min:0,max:policy.maximum,step:1,value:pay,'aria-invalid':!valid,onChange:e=>setPay(e.target.value)})),
      h('label',null,t('假设月租 (€)','Example monthly rent (€)'),
        h('select',{value:rent,onChange:e=>setRent(Number(e.target.value))},
          policy.rents.map(v=>h('option',{key:v,value:v},fmt(v)))))),
    h('div',{className:'mx-links mx-policy-presets'},
      preset(0,600,t('零工资','No pay')),
      preset(1500,600,t('恢复示例','Reset example')),
      preset(3000,2400,t('补助相抵','Break-even rent'))),
    valid?results(result):h('p',{role:'alert'},t('请填 0 到 5000 之间的整数。','Enter a whole number from 0 to 5,000.')),
    h('div',{className:'mx-links'},
      h('button',{type:'button',disabled:!valid,onClick:download},t('导出算例 JSON','Export input JSON')),
      h('button',{type:'button',className:'mx-archive-go',disabled:!valid,onClick:()=>discuss(
        t('请调用 policy_simulation，分解这位假设租客的可支配收入变化。比较零工资和有工资两种情况，注明这是虚构地区教学模型。',
          'Use policy_simulation to explain the change in disposable income. Compare zero and positive pay, and make clear this is a fictional teaching model.')+
        '\n'+JSON.stringify(input))},t('带去讨论','Discuss in chat'))),
    h('div',{className:'mx-count mx-policy-credits'},
      h('span',null,t('预计算结果 · 本机查询','Precomputed · Offline')),
      resourceLink(policy.model.source,'OpenFisca Country Template '+policy.model.template),
      resourceLink(policy.model.engineSource,'Core '+policy.model.core),
      resourceLink('https://www.gnu.org/licenses/agpl-3.0.html','AGPL-3.0+')),
    valid && h('details',null,
      h('summary',null,t('查看如何复算','Reproduce this example')),
      h('p',{className:'mx-count'},t('将此 JSON 作为 POST 请求体发往同版本本机模型的 /calculate 接口。表格把年度住房税均摊到 12 个月，金额四舍五入到分。导出文件只含模拟输入。',
        'POST this JSON to /calculate on a local instance with the same versions. Annual housing tax is divided by 12. Values are rounded to cents. The file contains only the fictional input.')),
      resourceLink('https://openfisca.org/doc/openfisca-web-api/input-output-data.html',t('OpenFisca 接口说明','OpenFisca API guide')),
      h('textarea',{readOnly:true,rows:8,value:json,'aria-label':t('算例 JSON','Input JSON')})))
}
