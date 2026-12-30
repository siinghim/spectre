// The numerical previews are local. Only an explicit export creates a script.
function AdvancedLab({id,en,discuss,initial}) {
  const t=(zh,eng)=>en?eng:zh
  const multi=id==='mrio'
  const regions=[t('甲','A'),t('乙','B')]
  const labels=regions.flatMap(r=>[r+'1',r+'2'])
  const example={
    coefficients:[[.2,.12,.06,.04],[.08,.15,.03,.08],[.05,.08,.18,.12],[.04,.03,.09,.1]],
    demand:[[70,12],[30,8],[15,60],[5,40]]
  }
  const pairs=initial || {x:[98,100,103,105,110,113],y:[96,100,99,103,108,107]}
  const XY=pairs.x.map((v,i)=>v+', '+pairs.y[i]).join('\n')
  const [raw,edit]=React.useState(multi?example:XY)
  const fmt=v=>v===null?'—':v===0?'0':Math.abs(v)<.0001 || Math.abs(v)>=1e7?
    v.toExponential(3):v.toLocaleString(en?'en-US':'zh-CN',{maximumFractionDigits:4})
  const number=v=>String(v).trim()===''?NaN:Number(v)
  const matrix=rows=>rows.map(row=>row.map(number))
  function parseRows() {
    const rows=raw.trim().split(/\r?\n/).filter(r=>r.trim()).map(line=>{
      const fields=line.trim().split(/\s*[,，]\s*|\s+/)
      if (fields.length!==2 || fields.some(f=>!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(f))) {
        throw new Error('每行填写两个数值，中间用逗号或空格分隔。')
      }
      return fields.map(number)
    })
    return {x:rows.map(row=>row[0]),y:rows.map(row=>row[1])}
  }
  let args,result,error
  try {
    args=multi?{coefficients:matrix(raw.coefficients),demand:matrix(raw.demand)}:parseRows()
    result=multi?advanced.mrio(args):advanced.regression(args)
  } catch(e) {
    error=!en?e.message:multi?
      'Use non-negative numbers. Leave a margin above 10⁻⁸ between each input column total and 1.':
      'Enter 3–120 pairs, one pair per line. X must vary. Non-zero magnitudes must be within 10⁻¹² to 10¹².'
  }
  function table(headers,rows) {
    return h('div',{className:'mx-table'},h('table',null,
      h('thead',null,h('tr',null,headers.map((v,i)=>h('th',{scope:'col',key:i},v)))),
      h('tbody',null,rows.map(([label,...values],i)=>h('tr',{key:i},h('th',{scope:'row'},label),
        values.map((value,j)=>h('td',{key:j},value)))))))
  }
  function grid(field,cols) {
    const name=field==='coefficients'?'A':'Y'
    return table([name,...cols],raw[field].map((row,i)=>[labels[i],...row.map((v,j)=>
      h('input',{'aria-label':name+' '+labels[i]+' → '+cols[j],type:'number',min:0,step:'any',value:v,
        onChange:e=>{
          const updated=raw[field].map(row=>row.slice())
          updated[i][j]=e.target.value
          edit({...raw,[field]:updated})
        }}))]))
  }
  function model() {
    return h(React.Fragment,null,
      h('p',null,t('假设两地都生产原料（1）和制成品（2）。改变甲地对乙地制成品的最终需求，观察增加值流向。',
        'Both regions produce materials (1) and finished goods (2). Change demand in A for goods made in B and observe where value is added.')),
      h('strong',null,t('最终需求 Y','Final demand Y')),
      h('p',{className:'mx-count'},t('行代表产地与行业，列代表需求地。金额单位须一致。','Rows identify producing industries. Columns indicate buyers. Use a common currency.')),
      grid('demand',regions),
      h('details',null,h('summary',null,t('调整投入系数 A','Edit input coefficients A')),
        h('p',{className:'mx-count'},t('列为产出行业，行为单位产出所需的投入。各列系数和须小于 1。','Each column shows inputs per unit of output. Its sum must be below 1.')),
        grid('coefficients',labels)),
      result && h('section',{className:'mx-lab-result','aria-live':'polite'},
        h('h3',null,t('每地最终需求带动的增加值','Value added by final demand')),
        table([t('来源','Origin'),...regions.map(r=>r+t('地需求',' demand'))],[
          ...result.valueAdded.map((row,i)=>[regions[i],...row.map(fmt)]),
          [t('最终需求总额','Total demand'),...result.finalDemand.map(fmt)],
          [t('外地增加值占比','External share'),...result.foreignShare.map(v=>v===null?'—':fmt(v*100)+'%')]
        ]),
        h('p',{className:'mx-count'},t('外地占比为外地创造的增加值除以本地最终需求。需求为零时占比留空。','External share measures the share of local demand met by value added elsewhere. It is undefined at zero demand.')),
        h('details',null,h('summary',null,t('查看分行业产出','Output by industry'),' · X = (I − A)⁻¹Y'),
          table([t('产地与行业','Industry'),...regions.map(r=>r+t('地需求',' demand'))],
            result.output.map((row,i)=>[labels[i],...row.map(fmt)]))),
        h('p',{className:'mx-count'},t('本例使用固定系数和假设数据。增加值包含多种收入，不能直接解释为剩余价值。','This example uses fixed coefficients and illustrative data. Value added includes several forms of income and cannot directly measure surplus value.'))))
  }
  function scatter() {
    const {x,y}=args
    const left=Math.min(...x), right=Math.max(...x)
    const fit=v=>result.intercept+result.slope*v
    const low=Math.min(...y,fit(left),fit(right)), high=Math.max(...y,fit(left),fit(right))
    const px=v=>40+330*((v-left)/(right-left))
    const py=v=>low===high?74:136-124*((v-low)/(high-low))
    const legend=t('散点为观测值，红线为线性拟合','Dots show observations and the red line shows the fit')
    return h('figure',null,
      h('svg',{viewBox:'0 0 390 163',role:'img','aria-label':legend},
        h('path',{d:'M40 8V136H375',stroke:'var(--marx-rule)',fill:'none'}),
        h('line',{x1:px(left),y1:py(fit(left)),x2:px(right),y2:py(fit(right)),stroke:'currentColor',strokeWidth:2}),
        x.map((v,i)=>h('circle',{key:i,cx:px(v),cy:py(y[i]),r:3.5,fill:'var(--marx-ink)',opacity:.8},
          h('title',null,'X = '+v+' · Y = '+y[i]))),
        h('text',{x:40,y:151},fmt(left)),h('text',{x:370,y:151,textAnchor:'end'},fmt(right)),
        h('text',{x:2,y:15},fmt(high)),high!==low && h('text',{x:2,y:134},fmt(low)),
        h('text',{x:202,y:154},'X'),h('text',{x:24,y:74},'Y')),
      h('figcaption',null,legend))
  }
  const dataLabels=initial?
    'X · '+(initial.xLabel||t('指标一','First indicator'))+'   Y · '+(initial.yLabel||t('指标二','Second indicator')):
    t('假设 X 是劳动生产率指数，Y 是实际工资指数，基期均为 100。','Suppose X is a labor productivity index and Y a real wage index. The base is 100 for both.')
  function fit() {
    return h(React.Fragment,null,
      h('p',null,dataLabels),
      h('label',null,t('每行输入一对 X, Y 数值，共 3 至 120 行。','Enter 3–120 observations, one X, Y pair per line.'),
        h('textarea',{rows:5,spellCheck:false,maxLength:8000,value:raw,onChange:e=>edit(e.target.value)})),
      result && h('section',{className:'mx-lab-result','aria-live':'polite'},
        h('h3',null,'Ŷ = '+fmt(result.intercept)+(result.slope<0?' − ':' + ')+fmt(Math.abs(result.slope))+' X'),
        table([t('样本数','N'),t('斜率','Slope'),'R²',t('斜率标准误','Slope SE'),t('残差标准误','Residual SE')],
          [[result.n,fmt(result.slope),fmt(result.rSquared),fmt(result.slopeStdError),fmt(result.residualStdError)]]),
        scatter(),
        h('p',{className:'mx-count'},t('普通最小二乘法，含截距。Y 为常数时 R² 无定义。经典标准误假设误差同方差且不相关。时间趋势可能造成虚假关联，斜率不能单独说明因果。',
          'OLS with an intercept. R² is undefined for constant Y. Conventional standard errors assume equal variance and uncorrelated errors. Shared trends may distort the slope, which alone cannot establish causality.'))))
  }
  function save() {
    const url=URL.createObjectURL(new Blob([result.script],{type:'text/plain;charset=utf-8'}))
    const a=document.createElement('a')
    a.href=url
    a.download=multi?'MARX-pymrio.py':'MARX-gretl.inp'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  function draft() {
    discuss(t('请用本地工具 '+id+' 复算，说明结果和局限。','Use '+id+' to verify the results and explain their limitations.')+
      (multi?t('甲乙两地各有原料和制成品两个行业。',' Both regions make materials and finished goods.'):'\n'+dataLabels)+'\n'+JSON.stringify(args))
  }
  return h('div',{className:'mx-economics mx-lab mx-advanced'},
    h('div',{className:'mx-links'},resourceLink(multi?'https://pymrio.readthedocs.io/en/stable/math.html':'https://gretl.sourceforge.net/gretl-help/cmdref.html#ols',multi?'PyMRIO':'gretl'),
      h('button',{type:'button',onClick:()=>edit(multi?example:XY)},initial?t('恢复导入值','Reset imported data'):t('恢复示例','Reset example'))),
    multi?model():fit(),
    error && h('p',{role:'alert'},error),
    h('p',{className:'mx-count'},multi?
      t('在本机试算。可导出含输入数据的脚本，在另装 PyMRIO 的 Python 环境中复算。','Local preview. Run the exported script and its embedded data in Python with PyMRIO installed.'):
      t('在本机试算。导出脚本包含全部观测值。请在新的 gretl 会话中运行，脚本会重新初始化当前数据集。','Local preview. The export contains all observations. Use a new gretl session because the script replaces the active dataset.')),
    result && h('details',null,h('summary',null,t('查看复算脚本','Inspect script')),
      h('pre',{tabIndex:0,'aria-label':t('复算脚本','Script')},result.script)),
    h('div',{className:'mx-links'},
      h('button',{type:'button',disabled:!result,onClick:save},t('导出 ','Export ')+(multi?'PyMRIO (.py)':'gretl (.inp)')),
      h('button',{className:'mx-archive-go',type:'button',disabled:!result,onClick:draft},t('带去讨论','Discuss in chat'))))
}
