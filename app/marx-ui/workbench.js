// All fields are local. Only the explicit discussion action creates an unsent draft.
function Workbench({id,en,discuss}) {
  const t = (zh,eng)=>en?eng:zh
  const flow = id==='input_output'
  const example = {a:[['0.2','0.1'],['0.3','0.2']],y:['100','80'],p:'P -> Q\nQ',q:'P'}
  const [state,edit] = React.useState(example)
  function update(change) { edit({...state,...change}) }
  const n = state.y.length
  function resize(size) {
    const y = Array.from({length:size},(_,i)=>state.y[i]??'50')
    const a = y.map((_,i)=>y.map((_,j)=>state.a[i]?.[j]??(i===j?'0.2':'0.05')))
    update({a,y})
  }
  const number = value=>value.trim()?Number(value):NaN
  const inputs = flow
    ? {coefficients:state.a.map(row=>row.map(number)),demand:state.y.map(number)}
    : {premises:state.p.split(/\r?\n/).map(s=>s.trim()).filter(Boolean),conclusion:state.q.trim()}
  let result,error
  try {
    const labs = localLabs()
    result = flow?labs.inputOutput(inputs):labs.checkArgument(inputs)
  } catch(e) {
    error = en?(flow?'Use non-negative numbers. Each column of coefficients must sum to less than 1.':
      'Check the formulas. Use 1–6 premises, up to six variables and 100 characters per line.'):e.message
  }
  const sector = i=>t('部门 ','Sector ')+(i+1)
  const fmt = value=>value.toLocaleString(en?'en-US':'zh-CN',{maximumFractionDigits:4})
  const valueField = (v,name,change)=>h('input',{type:'number',min:0,step:'any',value:v,'aria-label':name,onChange:e=>change(e.target.value)})
  function table(headers,rows) {
    return h('div',{className:'mx-table'},h('table',null,
      h('thead',null,h('tr',null,headers.map((label,i)=>h('th',{key:i,scope:'col'},label)))),
      h('tbody',null,rows.map((row,i)=>h('tr',{key:i},row.map((value,j)=>h(j?'td':'th',{key:j,scope:j?undefined:'row'},value)))))))
  }
  function model() {
    return h(React.Fragment,null,
      h('p',null,t('试算固定投入系数下的部门联动。每列是一种产品，每行是一种投入。最后一列是各产品的最终需求，金额单位需一致。',
        'Each column is a product, each row an input per unit of that product. Enter final demand in the last column. Use one monetary unit.')),
      h('label',{className:'mx-lab-line'},t('部门数量','Sectors'),h('select',{value:n,onChange:e=>resize(Number(e.target.value))},
        [2,3,4,5,6].map(i=>h('option',{value:i,key:i},i)))),
      table([t('投入 ↓','Input ↓'),...state.y.map((_,i)=>sector(i)),t('最终需求','Final demand')],
        state.a.map((row,i)=>[sector(i),...row.map((value,j)=>valueField(value,'A'+(i+1)+(j+1),v=>{
          const a=state.a.map(line=>line.slice())
          a[i][j]=v
          update({a})
        })),valueField(state.y[i],t('最终需求 ','Final demand ')+(i+1),v=>update({y:state.y.map((old,k)=>i===k?v:old)}))])),
      h('p',{className:'mx-count'},t('示例为假设数据。每列投入系数之和须小于 1。','Illustrative data. The sum of each coefficient column must be below 1.')),
      result && h('section',{className:'mx-lab-result','aria-live':'polite'},
        h('h3',null,t('计算结果','Results'),' · x = (I − A)⁻¹ y'),
        table([t('部门','Sector'),t('总产出','Output'),t('中间使用','Intermediate use'),t('增加值','Value added')],
          result.output.map((v,i)=>[i+1,fmt(v),fmt(result.intermediate[i]),fmt(result.valueAdded[i])])),
        h('p',null,t('增加值合计 ','Total value added '),fmt(result.valueAdded.reduce((s,v)=>s+v,0)),
          ' · ',t('最终需求合计 ','Total final demand '),fmt(inputs.demand.reduce((s,v)=>s+v,0))),
        h('details',null,h('summary',null,t('查看列昂惕夫逆矩阵','Show Leontief inverse')),
          table(['L',...result.output.map((_,i)=>i+1)],result.inverse.map((row,i)=>[i+1,...row.map(fmt)])),
          h('p',null,t('最大绝对残差 ','Maximum absolute residual '),result.residual.toExponential(2))),
        h('p',{className:'mx-count'},t('增加值包含多种收入，不能由这个模型直接得到剩余价值。','Value added includes several kinds of income and does not directly measure surplus value.'))))
  }
  function logic() {
    const truth = value=>value?t('真','true'):t('假','false')
    return h(React.Fragment,null,
      h('p',null,t('例题中 P 代表“劳动生产率提高”，Q 代表“单位成本降低”。暂且接受 P → Q，已知 Q，能否推出 P？',
        'Let P mean “productivity rises” and Q mean “unit costs fall”. Suppose P → Q. If Q is true, does P follow?')),
      h('div',{className:'mx-links'},
        h('button',{type:'button',onClick:()=>update({p:'P -> Q\nP',q:'Q'})},t('肯定前件','Modus ponens')),
        h('button',{type:'button',onClick:()=>edit(example)},t('肯定后件','Affirming the consequent'))),
      h('label',null,t('前提 · 每行一条','Premises · one per line'),
        h('textarea',{rows:3,spellCheck:false,maxLength:610,value:state.p,onChange:e=>update({p:e.target.value})})),
      h('label',null,t('结论','Conclusion'),h('input',{spellCheck:false,maxLength:100,value:state.q,onChange:e=>update({q:e.target.value})})),
      h('p',{className:'mx-count'},t('A–Z 中任选至多 6 个字母。! 否定，& 合取，| 析取，-> 蕴涵。可用括号。',
        'Up to six letters A–Z. Use ! for NOT, & for AND, | for OR, -> for implication and parentheses to group.')),
      result && h('section',{className:'mx-lab-result','aria-live':'polite'},
        h('h3',null,!result.consistent?t('前提互相矛盾','Inconsistent premises'):result.valid?t('推理形式有效','Valid argument'):t('推理无效，存在反例','Invalid argument · counterexample found')),
        h('p',null,t('使所有前提成立的赋值 ','Assignments satisfying all premises '),result.satisfying,' / ',result.assignments),
        result.counterexample && h('strong',null,Object.entries(result.counterexample).map(([k,v])=>k+' = '+truth(v)).join(' · ')),
        h('p',null,!result.consistent?t('不存在同时满足全部前提的情况。请先检查前提。','No assignment satisfies all premises. Review them first.'):
          result.valid?t('在所有前提为真的情况下，结论也为真。前提是否符合现实仍需独立核实。','The conclusion holds whenever all premises hold. Check their factual truth separately.'):
            t('以上赋值能使前提全真而结论为假。只要有一个这样的情况，结论就不必然成立。','This assignment makes every premise true and the conclusion false. One such case rules out entailment.'))))
  }
  return h('div',{className:'mx-economics mx-lab'},
    h('div',{className:'mx-links'},resourceLink(flow?'https://github.com/mljs/matrix':'https://github.com/Aniny21/logi.js',flow?'ml-matrix · 6.15.1':'logi.js · 0.1.8'),
      h('button',{type:'button',onClick:()=>edit(example)},t('恢复示例','Reset example'))),
    flow?model():logic(),
    error && h('p',{role:'alert'},error),
    h('div',{className:'mx-links'},h('span',{className:'mx-count'},t('实时计算 · 数据留在本机','Live local results')),
      h('button',{className:'mx-archive-go',disabled:!result,type:'button',onClick:()=>discuss(
        t('请调用本地工具 '+id+' 复算以下教学例题，解释步骤与适用边界。','Use '+id+' to work through this teaching example. Explain the result and limitations.')+
        (!flow && state.p===example.p && state.q===example.q?t('P 表示劳动生产率提高，Q 表示单位成本降低。',' P means productivity rises and Q means unit costs fall.'):'')+
        '\n'+JSON.stringify(inputs))},t('带去讨论','Discuss in chat'))))
}
