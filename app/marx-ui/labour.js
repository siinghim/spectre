function LabourLab({en,discuss}) {
  const t=(zh,eng)=>en?eng:zh
  const example={a:[[.2,.1],[.3,.2]],l:[2,1]}
  const [state,edit]=React.useState(example)
  const n=state.l.length
  function resize(m) {
    const l=Array.from({length:m},(_,i)=>state.l[i]??1)
    const a=l.map((_,i)=>l.map((_,j)=>state.a[i]?.[j]??(i===j ? .1 : .04)))
    edit({a,l})
  }
  const number=v=>v===''?NaN:Number(v)
  const input={coefficients:state.a.map(row=>row.map(number)),labour:state.l.map(number)}
  let result,error
  try { result=marxModels.labourValues(input) }
  catch(e) {
    error=en?'Check non-negative inputs, positive total direct labour and a productive, stable matrix. Non-zero values must be within 10⁻¹² to 10¹².':e.message
  }
  const sector=i=>t('部门 ','Sector ')+(i+1)
  const fmt=v=>v!==0 && (v<.0001 || v>=1e8)?v.toExponential(3):
    v.toLocaleString(en?'en-US':'zh-CN',{maximumFractionDigits:4})
  function table(headers,rows) {
    return h('div',{className:'mx-table'},h('table',null,
      h('thead',null,h('tr',null,headers.map((s,i)=>h('th',{key:i,scope:'col'},s)))),
      h('tbody',null,rows.map(([s,...values],i)=>h('tr',{key:i},h('th',{scope:'row'},s),
        values.map((v,j)=>h('td',{key:j},v)))))))
  }
  const field=(v,label,set)=>h('input',{type:'number',min:0,step:'any',value:v,'aria-label':label,onChange:e=>set(e.target.value)})
  function download() {
    const url=URL.createObjectURL(new Blob([result.script],{type:'text/plain;charset=utf-8'}))
    const a=document.createElement('a')
    a.href=url
    a.download='MARX-labour-values.R'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  return h('div',{className:'mx-economics mx-lab mx-advanced'},
    h('div',{className:'mx-links'},
      resourceLink('https://people.umass.edu/dbasu/ltvpp.html',t('巴苏的模型说明','Basu’s model')),
      resourceLink('https://cran.r-project.org/web/packages/clptheory/refman/clptheory.html','clptheory'),
      h('button',{type:'button',onClick:()=>edit(example)},t('恢复示例','Reset example'))),
    h('p',null,t('假设部门 1 生产钢材，部门 2 生产机器。提高钢材的直接劳动时间，机器中包含的劳动会怎样变化？',
      'Suppose sector 1 produces steel and sector 2 machinery. What happens to the labour embodied in machinery if steel requires more direct labour?')),
    h('label',{className:'mx-lab-line'},t('部门数量','Sectors'),h('select',{value:n,onChange:e=>resize(Number(e.target.value))},
      [2,3,4,5,6].map(m=>h('option',{key:m,value:m},m)))),
    h('p',{className:'mx-count'},t('每列表示生产一单位该产品所需的投入。A 的行代表投入品，末行 ℓ 为同质直接劳动小时数。',
      'Each column describes one unit of output. Rows of A are inputs. The last row ℓ gives direct hours of comparable labour.')),
    table(['A',...state.l.map((_,i)=>sector(i))],[
      ...state.a.map((row,i)=>[sector(i),...row.map((v,j)=>field(v,'A'+(i+1)+(j+1),val=>{
        const a=state.a.map(r=>r.slice())
        a[i][j]=val
        edit({...state,a})
      }))]),
      [t('直接劳动 ℓ','Direct ℓ'),...state.l.map((v,j)=>field(v,t('直接劳动 ','Direct labour ')+(j+1),val=>{
        edit({...state,l:state.l.map((old,k)=>k===j?val:old)})
      }))]
    ]),
    result && h('section',{className:'mx-lab-result','aria-live':'polite'},
      h('h3',null,t('单位劳动价值','Labour per unit'),' · λ = ℓ + λA'),
      table([t('产品','Product'),t('直接 ℓ','Direct ℓ'),t('间接 λA','Indirect λA'),t('合计 λ','Total λ')],
        result.total.map((v,i)=>[sector(i),fmt(result.direct[i]),fmt(result.indirect[i]),fmt(v)])),
      h('p',{className:'mx-count'},t('单位为小时。假定固定技术和流动资本，间接劳动包含各级中间投入所需的劳动。该算例不能直接推算市场价格。',
        'Hours per unit, with fixed techniques and circulating capital. Indirect labour includes all upstream stages. Market prices require additional assumptions.')),
      h('details',null,h('summary',null,t('查看 R 复算脚本','Inspect R script')),
        h('pre',{tabIndex:0},result.script))),
    error && h('p',{role:'alert'},error),
    h('p',{className:'mx-count'},t('页面在本机计算。导出脚本可用基础 R 复算。另装 clptheory 后，脚本还会用 ppstdint1 的劳动价值结果交叉核对。',
      'The page computes locally. Base R can reproduce the result. If clptheory is installed, the script also checks the labour values from ppstdint1.')),
    h('div',{className:'mx-links'},
      h('button',{type:'button',disabled:!result,onClick:download},t('导出 R 脚本','Export R script')),
      h('button',{type:'button',className:'mx-archive-go',disabled:!result,onClick:()=>discuss(
        t('请用 labour_values 核算直接劳动和间接劳动，解释两者与市场价格的关系。','Use labour_values to calculate direct and indirect labour and discuss their relation to market prices.')+
        '\n'+JSON.stringify(input))},t('带去讨论','Discuss in chat'))))
}
