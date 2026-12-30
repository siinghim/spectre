// Browsing the catalogue never contacts a publisher. Sending a draft is a separate action.
function InternationalPanel({ en, insert, openData }) {
  const related = {'wid-inequality':'top1','ilo-labour':'labour_share','worldbank-unemployment':'unemployment'}
  const [query,setQuery] = React.useState('')
  const [kind,setKind] = React.useState('')
  const types = en
    ? {'':'All types',original:'Primary texts',study:'Study guides',research:'Research & debate',data:'Data portals'}
    : {'':'全部类型',original:'原著',study:'导读与教材',research:'研究与争论',data:'数据网站'}
  const items = findSources(international,query).filter(row=>!kind || row.kind === kind)
  const label = en ? 'Search topics, authors or sites' : '搜主题、作者或网站'
  function draft(row) {
    const task = {id:row.id,query:row.keyword}
    insert(en
      ? 'Please use source_read with ' + JSON.stringify(task) + ' to study “' + row.titleEn +
        '”. Identify the kind of source and explain one argument with a link. Say if the passage could not be verified.'
      : '请用 source_read 读取这篇文献 ' + JSON.stringify(task) + '，带我读「' + row.title +
        '」。区分原著与作者解读，用中文解释一个论点并给出原页链接。若未核实请说明。')
  }
  return h(React.Fragment,null,
    h('div',{className:'mx-intro-search'},
      h('input',{type:'search',value:query,placeholder:label,'aria-label':label,maxLength:100,onChange:e=>setQuery(e.target.value)}),
      h('select',{'aria-label':en?'Source type':'文献类别',value:kind,onChange:e=>setKind(e.target.value)},
        Object.entries(types).map(([key,value])=>h('option',{key,value:key},value))),
      h('div',{className:'mx-count',role:'status'},items.length + (en
        ? ' entries · Local catalogue. Links open the source website.'
        : ' 项 · 本地筛选，点原页才在浏览器中打开网站。'))),
    h('ol',{key:query+kind},items.length ? items.map(row=>h('li',{key:row.id},
      h('div',{className:'mx-author'},[row.site,types[row.kind],row.lang==='zh'?'中文':'English'].join(' · ')),
      h('h3',null,en?row.titleEn:row.title),
      !en && row.lang === 'en' && h('p',{lang:'en'},row.titleEn),
      h('div',{className:'mx-links'},
        h('a',{href:row.url,hrefLang:row.lang,target:'_blank',rel:'noopener noreferrer'},en?'Open source ↗':'打开原页 ↗'),
        related[row.id] && h('button',{type:'button',onClick:()=>openData(related[row.id])},en?'Explore data':'分析相关指标'),
        row.keyword && h('button',{type:'button',onClick:()=>draft(row)},en?'Read together':'带去精读'))))
      : h('li',null,en?'Try “value” or select another category.':'试试“价值”或切换分类。')))
}

function EconomicPanel({en,insert,startingMetric}) {
  const t = (zh,eng)=>en?eng:zh
  const [params,change] = React.useState({country:'CHN',compareCountry:'USA',indicator:startingMetric,compareIndicator:startingMetric==='productivity'?'labour_share':'productivity',
    mode:'countries',from:startingMetric==='top1'||startingMetric?.startsWith('epwt_')?'2000':'2015',to:startingMetric?.startsWith('epwt_')?'2019':'2024'})
  const [state,show] = React.useState({})
  const pending = React.useRef(null)
  const status = React.useRef(null)
  const countryList = React.useId()
  React.useEffect(()=>()=>pending.current?.abort(),[])
  React.useEffect(()=>{
    if (state.result || state.failed || state.invalid) status.current?.scrollIntoView({block:'start'})
  },[state])
  const selected = metrics.find(m=>m.id===params.indicator)
  const sheet = selected.id.startsWith('epwt_') || (params.mode==='metrics' && params.compareIndicator.startsWith('epwt_'))
  const currentYear = new Date().getUTCFullYear()
  function set(key,value) {
    pending.current?.abort()
    pending.current = null
    show({})
    const next = {...params,[key]:value}
    if (next.indicator === next.compareIndicator) next.compareIndicator = params.indicator
    change(next)
  }
  function argumentsForModel() {
    const {mode,country,indicator,compareCountry,compareIndicator,from,to} = params
    const args = {country,indicator,from:Number(from),to:Number(to)}
    if (mode==='countries') args.compareCountry = compareCountry
    if (mode==='metrics') args.compareIndicator = compareIndicator
    return args
  }
  async function submit() {
    if (pending.current) return
    const args = argumentsForModel()
    if (![args.country,args.compareCountry ?? 'USA'].every(c=>/^[A-Z]{3}$/.test(c)) ||
        args.country === args.compareCountry || ![args.from,args.to].every(Number.isInteger) ||
        args.from<1960 || args.to>currentYear || args.to<args.from || args.to-args.from>=40) {
      show({invalid:true})
      return
    }
    const controller = new AbortController()
    pending.current = controller
    show({loading:true})
    const timer = setTimeout(()=>controller.abort(),sheet?45000:25000)
    try {
      const response = await fetch('/marx/economic',{method:'POST',redirect:'error',signal:controller.signal,
        headers:{'Content-Type':'application/json','X-Marx-Client':'1'},body:JSON.stringify(args)})
      if (!response.ok) throw Error()
      const result = await response.json()
      if (controller === pending.current) show({result})
    } catch {
      if (controller === pending.current) show({failed:true})
    } finally {
      clearTimeout(timer)
      if (pending.current === controller) pending.current=null
    }
  }
  function draft() {
    insert(t('请用 economic_data 按以下参数复核数据，列出来源、口径、缺失年份和关键计算。结合政治经济学提出一种解释和一个竞争性解释，说明数据的局限。\n',
      'Recheck the following economic_data query. Include sources, definitions, missing years and calculations. Compare two political economy explanations and discuss limitations.\n') +
      JSON.stringify(argumentsForModel()))
  }
  function select(key,label,options) {
    return h('label',{className:'mx-wide'},label,h('select',{value:params[key],onChange:e=>set(key,e.target.value)},
      options.map(([id,text])=>h('option',{key:id,value:id},text))))
  }
  function area(key,label) {
    return h('label',null,label,h('input',{type:'text',list:countryList,value:params[key],maxLength:3,
      autoComplete:'off',onChange:e=>set(key,e.target.value.trim().toUpperCase())}))
  }
  const year = (key,label)=>h('label',null,label,h('input',{type:'number',min:1960,max:currentYear,value:params[key],
    onChange:e=>set(key,e.target.value)}))
  const indicatorOptions = metrics.map(m=>[m.id,t(m.title,m.titleEn)])
  return h('div',{className:'mx-economics'},
    h('div',{className:'mx-parameters'},
      select('mode',t('分析方式','Analysis'),[
        ['countries',t('两国同一指标 · 逐年差值','Two countries · annual gaps')],
        ['metrics',t('一国两项指标 · 相关分析','Two indicators · correlation')],
        ['single',t('一国一项指标 · 趋势','One indicator · trend')]]),
      select('indicator',t('指标','Indicator'),indicatorOptions),
      params.mode==='metrics' && select('compareIndicator',t('对比指标','Second indicator'),indicatorOptions.filter(([id])=>id!==params.indicator)),
      area('country',t('国家或地区代码','Economy code')),
      params.mode==='countries' && area('compareCountry',t('对比国家或地区','Compare with')),
      h('datalist',{id:countryList},['CHN','USA','GBR','DEU','FRA','JPN','IND','BRA','MEX','ZAF','KOR','RUS','CAN','AUS','VNM'].map(code=>
        h('option',{key:code,value:code}))),
      h('div',{className:'mx-wide mx-count'},t('使用三字母代码，如中国 CHN、美国 USA、德国 DEU。最多 40 年。',
        'Enter a three-letter code such as CHN, USA or DEU. Up to 40 years.')),
      year('from',t('起始年','From')),year('to',t('结束年','To'))),
    h('p',{className:'mx-count'},selected.source+' · '+t(selected.note,selected.noteEn)),
    sheet && h('p',{className:'mx-count'},t('EPWT 首次查询需从大学网站读取约 5 MB 的固定表，只在内存中处理。可查至 2019 年。',
      'The first EPWT query reads a 5 MB workbook into memory. Last available year is 2019.')),
    h('div',{className:'mx-links'},
      h('button',{className:'mx-archive-go',type:'button',onClick:submit,disabled:!!state.loading},
        state.loading?t('正在读取…','Loading…'):t('联网查询','Fetch data')),
      state.result?.series.some(s=>s.status==='ok') && h('button',{type:'button',onClick:draft},t('带去讨论','Discuss results'))),
    h('div',{ref:status,role:'status',className:'mx-data-status'},
      state.failed && t('服务暂不可用，请稍后重试。','Service unavailable. Try again later.'),
      state.invalid && t('请检查三字母代码、对比国家和年份范围。','Check the economy codes, comparison and year range.'),
      state.result && t('查询结束。各序列结果见下方。','Query complete. See each series below.')),
    state.result && h(EconomicResults,{result:state.result,en,insert}))
}

function EconomicResults({result,en,insert}) {
  const {series,years,correlation,gap} = result
  const t = (zh,eng)=>en?eng:zh
  const num = n=>Number.isFinite(n)?n.toLocaleString(en?'en-US':'zh-CN',{maximumFractionDigits:3}):'—'
  const changeUnit = s=>t(s.changeUnit,s.changeUnitEn)
  function trend(rows) {
    const vs = rows.flatMap(row=>row.values).filter(Number.isFinite)
    const min = Math.min(...vs), max = Math.max(...vs)
    const x = i=>years.length===1?171:57+i*229/(years.length-1)
    const y = v=>max===min?46:80-68*(v-min)/(max-min)
    const ticks = min===max?[min]:[min,(min+max)/2,max]
    return h('figure',null,
      h('figcaption',null,rows.map((s,j)=>h('strong',{key:s.country,className:j?'mx-second':''},(j?'■  ':'●  ')+s.country)),rows[0].unit),
      h('svg',{viewBox:'0 0 300 103',role:'img','aria-label':t('按年趋势，详见下表','Annual series, values in the table below')},
        ticks.map(v=>h('g',{key:v},
          h('line',{x1:54,x2:289,y1:y(v),y2:y(v),stroke:'var(--marx-rule)',strokeWidth:.6}),
          h('text',{x:50,y:y(v)+3,textAnchor:'end'},num(v)))),
        years.map((year,i)=>i===0 || i===years.length-1 || (years.length>4 && i===Math.floor(years.length/2))
          ? h('text',{key:year,x:x(i),y:99,textAnchor:'middle'},year):null),
        rows.map((s,j)=>h('g',{key:s.country,className:j?'mx-second':''},s.values.map((v,i)=>v===null?null:h('g',{key:i},
          i>0 && s.values[i-1]!==null && h('line',{x1:x(i-1),y1:y(s.values[i-1]),x2:x(i),y2:y(v),
            stroke:'currentColor',strokeDasharray:j?'4 2':undefined,strokeWidth:1.4}),
          h(j?'rect':'circle',{fill:'currentColor',...(j?{x:x(i)-2,y:y(v)-2,width:4,height:4}:{cx:x(i),cy:y(v),r:2.1})},
            h('title',null,s.country+' · '+years[i]+' · '+num(v)))))))))
  }
  function card(s) {
    const m = s.summary
    return h('section',{key:s.country+s.code,className:'mx-series'},
      h('div',{className:'mx-author'},s.source+' · '+s.code),
      h('h3',null,s.country+' · '+t(s.title,s.titleEn)+' ('+s.unit+')'),
      s.status==='ok' ? h(React.Fragment,null,!gap && trend([s]),
        h('div',null,t('有效年份 ','Years observed ')+m.count+'/'+years.length+' · '+t('均值 ','Mean ')+num(m.mean)),
        m.count>1 && h('div',null,m.firstYear+'–'+m.lastYear+t(' 变化 ',' change ')+num(m.change)+' '+changeUnit(s)),
        m.cagrPct!==null && h('div',null,t('年均复合增速 ','CAGR ')+num(m.cagrPct)+'%'))
        : h('p',null,s.status==='empty'?t('此范围暂无可计算的记录。','No usable observations in range.'):t('读取失败，请核对代码或稍后重试。','Unavailable. Check the code or retry.')),
      h('p',{className:'mx-count'},t(s.note,s.noteEn)),
      h('div',{className:'mx-links'},
        h('a',{target:'_blank',rel:'noopener noreferrer',href:s.url},t('指标说明 ↗','Definition ↗')),
        h('a',{target:'_blank',rel:'noopener noreferrer',href:s.api},t('原始数据 ↗','Raw data ↗'))))
  }
  const stat = ({n,r})=>'r = '+num(r)+' (n = '+n+')'
  const usable = series.some(s=>s.status==='ok')
  const header = series.map(s=>s.country+' · '+t(s.title,s.titleEn)+' ('+s.unit+')')
  const pairs=correlation?years.flatMap((year,i)=>series.every(s=>Number.isFinite(s.values[i]))?[i]:[]):[]
  const [fit,showFit]=React.useState(false)
  const initial=pairs.length>=3 && {x:pairs.map(i=>series[0].values[i]),y:pairs.map(i=>series[1].values[i]),
    xLabel:header[0],yLabel:header[1]+' · '+t('共同年份 ','Years ')+pairs.map(i=>years[i]).join(', ')}
  function exportTable() {
    const rows = [['year','country','indicator','unit','value','status','flag','source_url','checked_at']]
    for (const s of series) years.forEach((year,i)=>rows.push([year,s.country,s.code,s.unit,s.values[i]??'',
      s.status==='ok' && s.values[i]===null?'missing':s.status,s.flags[year]||'',s.api,result.checkedAt]))
    const csv = rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}))
    const a = document.createElement('a')
    a.href=url
    a.download='MARX-'+series[0].country+'-'+years[0]+'-'+years.at(-1)+'.csv'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  return h('div',null,gap && h('div',null,h('h3',null,t(series[0].title,series[0].titleEn)),trend(series)),series.map(card),
    correlation && h('section',{className:'mx-series'},
      h('h3',null,t('皮尔逊相关系数','Pearson correlation')),
      h('div',null,t('同年水平值 ','Levels ')+stat(correlation.levels)),
      h('div',null,t('连续年份的一阶差分 ','Annual differences ')+stat(correlation.annualDifferences)),
      h('p',{className:'mx-count'},t('只用成对有效值。少于三对或常量序列不计算。共同趋势和小样本可能误导，相关不代表因果。',
        'Only matched years count. Requires three pairs and non-constant series. Trends and small samples can mislead. Correlation does not imply causation.')),
      initial && h('div',{className:'mx-links'},h('button',{type:'button','aria-expanded':fit,onClick:()=>showFit(!fit)},
        fit?t('收起回归','Hide regression'):t('用共同年份做回归','Fit matched years'))),
      fit && initial && h(AdvancedLab,{id:'regression',en,discuss:insert,initial})),
    usable && h(React.Fragment,null,
      h('div',{className:'mx-links'},h('h3',null,t('年度明细','Annual data')),
        h('button',{type:'button',onClick:exportTable},t('导出 CSV','Export CSV'))),
      h('p',{className:'mx-count'},t('缺失值留空，不补零。均值按各列有效年份计算。','Missing values are omitted from each mean.')+
        (gap?' '+t('差值为第一列减第二列。','The gap is the first column minus the second.'):'')+' · '+result.checkedAt.slice(0,10)+' UTC'),
      h('div',{className:'mx-table'},h('table',null,
        h('thead',null,h('tr',null,h('th',null,t('年','Year')),header.map(label=>h('th',{key:label},label)),
          gap && h('th',null,t('差值','Gap')+' ('+changeUnit(series[0])+')'))),
        h('tbody',null,years.map((year,i)=>h('tr',{key:year},h('th',{scope:'row'},year),
          series.map(s=>h('td',{key:s.code+s.country},num(s.values[i]),s.flags[year] && ' '+s.flags[year])),
          gap && h('td',null,num(gap[i]))))))))
  )
}
