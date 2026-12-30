function ModelsLab({id,en,discuss}) {
  const t=(zh,eng)=>en?eng:zh
  const rates=id==='marx_rates', income=id==='distribution'
  const example=rates?[[400,100,100]]:income?'1, 2, 3, 4, 5':[[4000,1000,1000],[2000,500,500]]
  const [raw,edit]=React.useState(example)
  const fmt=v=>(v!==0 && (Math.abs(v)<.0001 || Math.abs(v)>=1e8))?
    v.toExponential(3):v.toLocaleString(en?'en-US':'zh-CN',{maximumFractionDigits:4})
  const pct=v=>fmt(v*100)+'%'
  const number=v=>/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v)?Number(v):NaN
  const values=income?null:raw.map(row=>row.map(number))
  const args=income?{incomes:raw.trim().split(/\s*[,，]\s*|\s+/).map(number)}:
    rates?{c:values[0][0],v:values[0][1],s:values[0][2]}:{first:values[0],second:values[1]}
  let result,error
  try {
    result=rates?marxModels.marxRates(args):income?marxModels.distribution(args):marxModels.reproduction(args)
  } catch(e) {
    error=!en?e.message:(income?'Use 2–100 non-negative incomes with a positive sum.':
      rates?'Use non-negative c and s and a positive v.':'Use three non-negative entries per department with positive totals.')+
      ' Non-zero amounts must lie between 10⁻¹² and 10¹².'
  }
  const link=(zh,eng,cnName,enName)=>resourceLink('https://www.marxists.org/'+t(zh,eng),t(cnName,enName))
  const action=(label,change)=>h('button',{type:'button',onClick:change},label)
  const names=[t('不变资本','Constant capital'),t('可变资本','Variable capital'),t('剩余价值','Surplus value')]
  const sectors=[t('Ⅰ 生产资料','I · Means of production'),t('Ⅱ 消费资料','II · Consumption goods')]
  function inputs() {
    return raw.map((row,i)=>h('fieldset',{key:i},
      !rates && h('legend',null,sectors[i]),
      h('div',{className:'mx-model-fields'},row.map((v,j)=>h('label',{key:j},
        'cvs'[j]+' · '+names[j],h('input',{type:'number',min:0,step:'any',value:v,
          'aria-label':(rates?'':sectors[i]+' ')+'cvs'[j],onChange:e=>{
            const next=raw.map(r=>r.slice())
            next[i][j]=e.target.value
            edit(next)
          }}))))))
  }
  function stats(...items) {
    return h('dl',{className:'mx-model-stats'},items.map(([label,v])=>h('div',{key:label},h('dt',null,label),h('dd',null,v))))
  }
  const section=(...children)=>h('section',{className:'mx-lab-result','aria-live':'polite'},...children)
  function compare() {
    return h(React.Fragment,null,
      h('p',null,t('同一周转期内，假设预付不变资本全部转移。保持 v 和 s 不变，把 c 从 400 改为 900，哪项比率会变化？',
        'Assume one turnover with all constant capital transferred. Hold v and s fixed. Which rate changes if c rises from 400 to 900?')),
      inputs(),
      result && section(
        stats([t('剩余价值率','Rate of surplus value')+' · s/v',pct(result.surplusRate)],
          [t('利润率','Rate of profit')+' · s/(c+v)',pct(result.profitRate)]),
        h('p',null,t('预付资本','Capital advanced')+' c + v = '+fmt(result.advancedCapital),
          h('br'),t('新创造的价值','New value')+' v + s = '+fmt(result.newValue),
          h('br'),t('产品价值','Product value')+' c + v + s = '+fmt(result.outputValue)),
        h('p',{className:'mx-count'},t('s 对应中文版的 m。这里假定利润等于剩余价值，没有年化，也未考虑价格偏离价值。',
          'Profit is assumed to equal surplus value. These rates are per turnover and abstract from price deviations.'))))
  }
  function departments() {
    const indicator=!result?null:result.balanced?t('部类间交换平衡','Balanced exchange'):
      result.gap>0?t('生产资料有余，消费资料不足','Excess means of production, insufficient consumption goods'):
        t('生产资料不足，消费资料有余','Insufficient means of production, excess consumption goods')
    return h(React.Fragment,null,
      h('p',null,t('假设没有积累或对外贸易，剩余价值全部用于消费。把第二部类的 c 改为 2200，观察两种产品的缺口。金额单位须一致。',
        'Assume no accumulation or trade abroad. All surplus value goes to consumption. Set c in II to 2200 and compare the gaps. Use one monetary unit.')),
      inputs(),
      result && section(
        h('h3',null,indicator),
        h('p',null,'Ⅰ(v + s) − Ⅱc = '+fmt(result.firstExchange)+' − '+fmt(result.secondExchange)+' = '+fmt(result.gap)),
        h('div',{className:'mx-table'},h('table',null,
          h('thead',null,h('tr',null,[t('产品','Goods'),t('供给','Supply'),t('需求','Demand'),t('供给减需求','Net supply')].map(name=>h('th',{key:name,scope:'col'},name)))),
          h('tbody',null,[result.productionGoods,result.consumptionGoods].map((r,i)=>h('tr',{key:i},
            h('th',{scope:'row'},sectors[i]),h('td',null,fmt(r.supply)),h('td',null,fmt(r.demand)),h('td',null,fmt(r.gap))))))),
        h('p',{className:'mx-count'},t('生产资料需求为两部类的 c 之和，消费资料需求为两部类的 v 与 s 之和。价值平衡还需配合实物构成。',
          'Demand for means of production totals both c values. Demand for consumption goods totals both v and s values. Physical composition must also match.'))))
  }
  function lorenz() {
    const points=result.lorenz.map(([p,q])=>[36+190*p,208-190*q].join(',')).join(' ')
    const xLabel=t('累计人口占比','Cumulative population share')
    const yLabel=t('累计收入占比','Cumulative income share')
    return h('figure',null,
      h('svg',{viewBox:'0 0 260 238',role:'img','aria-label':t('洛伦兹曲线与均等线','Lorenz curve and equality line')},
        h('path',{d:'M36 18V208H226',fill:'none',stroke:'var(--marx-rule)'}),
        h('polygon',{points,fill:'currentColor',opacity:.1}),
        h('polyline',{points,fill:'none',stroke:'currentColor',strokeWidth:2.4}),
        h('path',{d:'M36 208L226 18',stroke:'var(--marx-ink)',strokeDasharray:'5 4',fill:'none'}),
        h('text',{x:36,y:12},yLabel),h('text',{x:131,y:231,textAnchor:'middle'},xLabel),
        [0,.5,1].map(v=>h('g',{key:v},h('text',{x:36+190*v,y:220,textAnchor:'middle'},pct(v)),
          h('text',{x:31,y:211-190*v,textAnchor:'end'},pct(v))))),
      h('figcaption',null,t('实线为洛伦兹曲线，虚线为完全均等线。','Solid line shows the Lorenz curve. Dashes show equality.')))
  }
  function inequality() {
    return h(React.Fragment,null,
      h('p',null,t('每个数代表一个人的同期收入。试试把 15 份收入按三种方式分给 5 个人，比较曲线的变化。','Each value is one person’s income for the same period. Compare three distributions of 15 among five people.')),
      h('div',{className:'mx-links'},action(t('均等示例','Equal'),()=>edit('3, 3, 3, 3, 3')),
        action(t('集中示例','Concentrated'),()=>edit('0, 0, 0, 0, 15'))),
      h('label',null,t('2 至 100 个等权收入，用逗号或空格分开','2–100 equally weighted incomes, separated by commas or spaces'),
        h('textarea',{value:raw,rows:2,maxLength:4000,spellCheck:false,onChange:e=>edit(e.target.value)})),
      result && section(
        stats([t('基尼系数','Gini coefficient')+' · 0–1',fmt(result.gini)],
          [t('基尼指数','Gini index')+' · 0–100',fmt(100*result.gini)]),
        h('p',null,t('若均分总收入 ','Divide total income '),fmt(result.total),t('，每人得到 ',' equally. Each receives '),
          fmt(result.equal.incomePerPerson),t('，基尼系数为 0。',' and the Gini coefficient is 0.')),
        lorenz(),
        h('p',{className:'mx-count'},t('按收入从低到高计算，无样本修正。若仅一人有收入，上限为 1 − 1/n。该练习未使用住户调查权重。',
          'Ranked from lowest to highest, without small-sample correction. The maximum is 1 − 1/n. No survey weights are used.'))))
  }
  return h('div',{className:'mx-economics mx-lab mx-models'},
    h('div',{className:'mx-links'},
      rates && link('chinese/marx/capital/07.htm','archive/marx/works/1867-c1/ch09.htm','第一卷第七章','Vol. I, ch. 9'),
      rates && link('chinese/marx-engels/25/004.htm','archive/marx/works/1894-c3/ch03.htm','第三卷第三章','Vol. III, ch. 3'),
      !rates && !income && link('chinese/marx-engels/24/022.htm','archive/marx/works/1885-c2/ch20_01.htm','第二卷第二十章','Vol. II, ch. 20'),
      income && resourceLink('https://databank.worldbank.org/metadataglossary/world-development-indicators/series/SI.POV.GINI',t('世界银行指标说明','World Bank methodology')),
      action(t('恢复示例','Reset example'),()=>edit(example))),
    rates?compare():income?inequality():departments(),
    error && h('p',{role:'alert'},error),
    h('div',{className:'mx-links'},h('span',{className:'mx-count'},t('本机试算 · 教学模型','Local teaching model')),
      h('button',{className:'mx-archive-go',type:'button',disabled:!result,onClick:()=>discuss(
        t('请用 '+id+' 复算，解释公式、假设和结论。','Use '+id+' to check the example and discuss the formulas and assumptions.')+
        '\n'+JSON.stringify(args))},t('带去讨论','Discuss in chat'))))
}
