function ResourcesIcon({size=18}) {
  return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
    strokeWidth:1.7,strokeLinejoin:'round',strokeLinecap:'round','aria-hidden':true},
    h('path',{d:'M3 4h4v16H3zM7 4h4v16H7zm6 1 4-1 4 15-4 1zM3 8h8m-8 8h8m5.1.4 3.9-1'}))
}

const coverDesigns = [
  ['capital-01','#8b2926','资本论','第一卷','Capital I'],
  ['manifesto','#264e4e','共产党宣言','','The Communist Manifesto'],
  ['wage-labour','#885634','雇佣劳动与资本','','Wage Labour & Capital'],
  ['wages','#35465e','工资、价格','和利润','Wages, Price & Profit'],
  ['gotha','#663439','哥达纲领批判','','Gotha Programme'],
  ['principles','#405642','共产主义原理','','Principles of Communism'],
  ['preface','#765129','政治经济学批判','','Critique of Political Economy'],
  ['housing','#314958','论住宅问题','','The Housing Question'],
  ['socialism','#78352a','社会主义从空想','到科学的发展','Socialism: Utopian & Scientific'],
  ['feuerbach','#484034','关于费尔巴哈','的提纲','Theses on Feuerbach']
]

function resourceCollections(en) {
  const t = (a,b)=>en?b:a
  const books = coverDesigns.map(([id,tone,zh,part,short])=>{
    const chapters = (en?booksEn:catalog).filter(row=>id==='capital-01'?row.id.startsWith('capital-'):row.id===id)
    const searchTerms = [catalog,booksEn].flatMap(list=>list.filter(row=>chapters.some(c=>c.id===row.id)))
      .map(x=>[x.work,x.author,x.section,...x.tags].join(' ')).join(' ')
    return {id,tone,zh,part,short,chapters,title:chapters[0].work,terms:searchTerms}
  })
  const sites = resourceSites.map(site=>{
    const entries = international.filter(entry=>entry.site===site.id)
    const tool = {Argdown:'argument_map',OpenFisca:'policy_simulation',gretl:'regression',PyMRIO:'mrio',clptheory:'labour_values'}[site.id]
    const data = metrics.filter(m=>site.id==='UMass'?m.id.startsWith('epwt_'):site.id==='WID'?m.id==='top1':site.id==='OWID'?m.source.endsWith('OWID'):
      site.id==='World Bank'?m.source.startsWith('World Bank'):site.id==='ILOSTAT' && m.source==='ILOSTAT')
    const type = Object.hasOwn(lookupProviders,site.id)?t('题录检索','Catalogue search'):tool?t('本机工具','Local tool'):site.id==='UMass'?t('数据表查询','Data lookup'):data.length?t('数据接口','Data API'):entries.some(x=>x.keyword)?t('正文检索','Text lookup'):t('站外阅读','External')
    return {...site,entries,data,type,tool,title:t(site.name,site.nameEn),terms:
      [site.id,site.abbr,site.name,site.nameEn,site.topic,site.topicEn,type,...site.links.flat(),
        ...entries.flatMap(x=>[x.title,x.titleEn,x.tags]),...data.flatMap(m=>[m.title,m.titleEn])].join(' ')}
  })
  const data = metrics.map(row=>({...row,title:t(row.title,row.titleEn),terms:[row.id,row.title,row.titleEn,row.code,row.source].join(' ')}))
  const tools = [
    {id:'input_output',title:t('投入产出分析','Input–output analysis'),symbol:'x = Ly',by:'ml-matrix',
      terms:'列昂惕夫 产业关联 经济 生产 需求 Leontief matrix demand',
      note:t('调整部门需求，观察总产出和增加值如何变化。','Change final demand and compare sector outputs and value added.')},
    {id:'check_argument',title:t('命题逻辑检验','Argument checker'),symbol:'P → Q',by:'logi.js',
      terms:'哲学 逻辑 推理 论证 真值 反例 形式逻辑 philosophy logic argument truth valid',
      note:t('输入前提和结论，检验推理是否有效，寻找反例。','Test whether a conclusion follows and look for counterexamples.')},
    ...[
      ['marx_rates','剩余价值率与利润率','Surplus value and profit rates','s / v','MARX · Ⅰ & Ⅲ','调节资本构成，比较两个比率的分母。','Change capital composition and compare the denominators.'],
      ['reproduction','两大部类简单再生产','Simple reproduction','Ⅰ ⇄ Ⅱ','MARX · Ⅱ','检验生产资料与消费资料的交换条件。','Test exchange between the two departments.'],
      ['distribution','洛伦兹曲线与基尼系数','Lorenz curve and Gini index','G','MARX','调整收入分配，观察曲线偏离均等线的程度。','Change incomes and compare with equal distribution.'],
      ['argument_map','论证图','Argument map','+ / −','Argdown','梳理主张、支持理由与反驳，点击节点定位原文。','Map claims and objections. Select a node to locate the text.'],
      ['mrio','多区域投入产出','Multi-regional input–output','A ⇄ B','PyMRIO · '+t('导出脚本','Script export'),'追踪两地最终需求带动的产出与增加值。','Trace output and value added across regions.'],
      ['regression','一元线性回归','Linear regression','ŷ','gretl · '+t('导出脚本','Script export'),'绘制散点图，估计斜率与拟合优度。','Fit a line to paired observations and inspect R².'],
      ['policy_simulation','税收与福利模拟','Taxes and benefits','Δ Y','OpenFisca · '+t('教学模型','Teaching model'),'比较政策变动前后的可支配收入。','Compare disposable income under two fictional rules.'],
      ['labour_values','劳动价值计算','Labour values','λ = ℓL','R · clptheory · '+t('导出脚本','Script export'),'分解单位产品的直接劳动与间接劳动。','Separate direct and indirect labour per unit of output.']
    ].map(([id,zh,english,symbol,by,note,enNote])=>({id,title:t(zh,english),symbol,by,note:t(note,enNote),terms:[id,zh,english,note,enNote].join(' ')}))
  ]
  const schools=perspectives.map(p=>({...p,title:t(p.zh,p.en),note:t(p.q,p.question),
    terms:[p.zh,p.en,p.tags,p.q,p.question,p.intro,p.introEn,...p.sites,...p.tools].join(' ')}))
  return {books,sites,data,tools,schools}
}

function ResourcePage({lang,locale,back,draft}) {
  const en = lang==='en'
  const t = (a,b)=>en?b:a
  const all = React.useMemo(()=>resourceCollections(en),[en])
  const [tab,choose] = React.useState('all')
  const [query,searchFor] = React.useState('')
  const [detail,select] = React.useState(null)
  const panel = React.useRef(null)
  const label = React.useId()
  const tabs = {all:t('全部','All'),books:t('经典著作','Books'),sites:t('网站','Websites'),data:t('数据指标','Indicators'),tools:t('研究工具','Tools'),schools:t('学派与议题','Perspectives')}
  const words = query.toLowerCase().trim().split(/\s+/)
  const subset = group=>all[group].filter(x=>words.every(word=>
    [x.title,x.terms,x.by,x.id,x.note,...(group==='schools'?[]:all.schools.filter(s=>s[group]?.includes(x.id)).map(s=>s.zh+' '+s.en))].join(' ').toLowerCase().includes(word)))
  function open(kind,row) {
    select({kind,row,previous:panel.current.open?detail:null})
    if (!panel.current.open) panel.current.showModal()
  }
  function discuss(prompt) {
    panel.current.close()
    draft(prompt)
  }
  React.useEffect(()=>{
    if(detail && panel.current) {
      panel.current.scrollTop=0
      panel.current.querySelector('.mx-shelf-heading button')?.focus({preventScroll:true})
    }
  },[detail])
  function reading(item) {
    return h('li',{key:item.id},h('div',{className:'mx-author'},item.lang==='en'?'English':'中文'),
      h('h3',null,t(item.title,item.titleEn)),
      h('div',{className:'mx-links'},resourceLink(item.url,t('打开原页','Open source')),
        item.keyword && h('button',{type:'button',onClick:()=>discuss(t('请核实并解读《'+item.title+'》，说明作者的论证与局限，附原页链接。请使用 source_read ',
          'Check and discuss '+item.titleEn+' with a source link. Use source_read ')+JSON.stringify({id:item.id,query:item.keyword}))},t('带去精读','Read together'))))
  }
  function section(group,render,sub) {
    if (tab!=='all' && tab!==group) return null
    const items = subset(group)
    if (!items.length) return null
    return h('section',{className:'mx-r-section'},
      h('div',{className:'mx-r-section-title'},h('h2',null,tabs[group]),h('span',null,
        !query.trim() && sub || (items.length+t(' 项',' results')))),
      h('div',{className:'mx-r-grid mx-r-'+group},items.map((row,i)=>h('button',
        {type:'button',key:row.id,className:'mx-r-tile',onClick:()=>open(group,row),
          'aria-label':row.title,'aria-haspopup':'dialog'},render(row,i)))))
  }
  const sections = [
    section('books',book=>h('span',{className:'mx-cover',style:{'--cover':book.tone}},
      h('span',{className:'mx-cover-imprint'},'MARX'),
      h('span',{className:'mx-cover-name','data-book':book.id},en?book.short:h('span',null,book.zh),
        !en && book.part && h('span',null,book.part)),
      h('span',{className:'mx-cover-ornament'},'◆')),
      t(all.books.length+' 部著作 · '+catalog.length+' 个精读入口',all.books.length+' works · '+catalog.length+' guided readings')),
    section('sites',(site,i)=>h(React.Fragment,null,
      h('span',{className:'mx-monogram mx-tone-'+(i%5)},site.abbr),
      h('span',{className:'mx-r-meta'},h('strong',null,site.title),h('span',null,t(site.topic,site.topicEn)),
        h('small',null,site.type)),h('span',{className:'mx-r-more','aria-hidden':true},'›')),
      t('点击查看收录内容','Select a site for its entries')),
    section('data',row=>h(React.Fragment,null,h('span',{className:'mx-r-meta'},
      h('small',null,row.source),h('strong',null,row.title),h('span',null,row.unit)),h('span',{className:'mx-r-more'},'↗')),
      t('按国家和年份联网查询','Query by country and year')),
    section('tools',row=>h(React.Fragment,null,h('span',{className:'mx-r-symbol'},row.symbol),
      h('span',{className:'mx-r-meta'},h('strong',null,row.title),h('span',null,row.note),h('small',null,row.by))),
      t('在本机计算，无需模型密钥','Local computation · No API key')),
    section('schools',p=>h('span',{className:'mx-r-meta'},h('small',null,t(p.en,p.zh)),h('strong',null,p.title),h('span',null,p.note)),
      t('从问题出发，选读文献、对照数据和试算','Explore readings, data and tools by question'))
  ]
  const hint = t('搜索书名、网站、指标、工具或学派','Find resources or perspectives')
  const finderTitle=t('查书与论文','Books & papers')
  const row = detail?.row
  const Lab = ({argument_map:ArgumentLab,policy_simulation:PolicyLab,regression:AdvancedLab,mrio:AdvancedLab,labour_values:LabourLab,
    marx_rates:ModelsLab,reproduction:ModelsLab,distribution:ModelsLab})[row?.id] || Workbench
  return h('div',{className:'mx-resources',lang},
    h('div',{className:'mx-r-body'},
      h('div',{className:'mx-r-controls'},h('button',{type:'button',onClick:back},t('← 返回对话','← Back to chat')),h(LanguageSwitch,{lang,locale})),
      h('header',null,h('h1',null,t('资源总览','Resources')),
        h('label',{className:'mx-r-search'},
          h('svg',{width:17,height:17,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,'aria-hidden':true},
            h('circle',{cx:10,cy:10,r:7}),h('path',{d:'m15 15 6 6'})),
          h('input',{type:'search',value:query,onChange:e=>searchFor(e.target.value),placeholder:hint,'aria-label':hint,maxLength:100}))),
      h('nav',{'aria-label':t('资源分类','Categories')},Object.entries(tabs).map(([id,name])=>
        h('button',{key:id,type:'button','aria-pressed':id===tab,onClick:()=>choose(id)},name,
          id!=='all' && h('span',null,subset(id).length))),
        h('button',{type:'button',className:'mx-discover-open','aria-haspopup':'dialog',onClick:()=>open('lookup',{title:finderTitle,seed:query})},
          h('svg',{width:16,height:16,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,'aria-hidden':true},
            h('circle',{cx:10,cy:10,r:7}),h('path',{d:'m15 15 6 6'})),finderTitle)),
      ...sections,
      !sections.some(Boolean) && h('div',{className:'mx-r-empty',role:'status'},t('这一栏没有匹配项。','No matching resources in this section.'),
        h('button',{type:'button',onClick:()=>{searchFor('');choose('all')}},t('查看全部','Show all')))),
    h('dialog',{ref:panel,className:'mx-shelf mx-r-dialog',lang,'aria-labelledby':label,onClose:()=>select(null),
      onKeyDown:e=>{
        if(e.key==='Escape' && !e.nativeEvent.isComposing && e.nativeEvent.keyCode!==229){
          e.preventDefault()
          e.stopPropagation()
          panel.current.close()
        }
      },
      onClick:e=>{if(e.target===panel.current)panel.current.close()}},
      detail && h(React.Fragment,null,
        h('div',{className:'mx-shelf-top'},
          detail.previous && h('div',{className:'mx-links'},h('button',{type:'button',onClick:()=>select(detail.previous)},'← '+detail.previous.row.title)),
          h('div',{className:'mx-shelf-heading'},h('h2',{id:label},row.title),
            h('button',{type:'button',onClick:()=>panel.current.close(),'aria-label':t('关闭','Close')},'×')),
          detail.kind==='books' && h('div',{className:'mx-count'},row.chapters[0].author+' · '+t('中文马克思主义文库','Chinese Marxists Internet Archive')),
          detail.kind==='sites' && h('div',{className:'mx-count'},t(row.topic,row.topicEn))),
        detail.kind==='lookup' && h(Discovery,{en,insert:discuss,start:row.provider,seed:row.seed}),
        detail.kind==='books' && h('ol',null,row.chapters.map(chapter=>h('li',{key:chapter.id},
          h('h3',null,chapter.section),h('p',null,chapter.summary),
          h('div',{className:'mx-links'},resourceLink(chapter.url,t('中文原页','Chinese source')),
            h('button',{type:'button',onClick:()=>discuss(t('请先用 passages 核对书目 '+chapter.id+'，带我精读《'+chapter.work+'》'+chapter.section+'，给出原页和简短引文。',
              'Use passages with '+chapter.id+' to verify a short passage from '+chapter.work+', '+chapter.section+'. Cite the Chinese text and explain it in English.'))},t('带去精读','Read together')))))),
        detail.kind==='sites' && h('ol',null,
          Object.hasOwn(lookupProviders,row.id) && h('li',{className:'mx-links'},h('button',{type:'button',onClick:()=>open('lookup',{title:finderTitle,provider:row.id})},finderTitle)),
          row.tool && h('li',{className:'mx-links'},h('button',{type:'button',onClick:()=>open('tools',all.tools.find(x=>x.id===row.tool))},t('打开本机工具','Open local tool'))),
          row.entries.map(reading),
          row.data.map(m=>h('li',{key:m.id,className:'mx-links'},t(m.title,m.titleEn),
            h('button',{type:'button',onClick:()=>open('data',{...m,title:t(m.title,m.titleEn)})},t('查数据','Open data')))),
          row.links.map(([zh,eng,url])=>h('li',{key:url},resourceLink(url,t(zh,eng))))),
        detail.kind==='schools' && h('ol',null,
          h('li',null,h('h3',null,row.note),row.intro && h('p',null,t(row.intro,row.introEn)),
            h('div',{className:'mx-links'},h('button',{type:'button',onClick:()=>discuss(
            t('请用 perspective_search 查找','Use perspective_search to explore ')+JSON.stringify({query:row.id})+'。'+row.note+
            t('请对比另一学派的解释，区分原文、推断和可检验的证据。',' Compare a competing explanation. Separate texts, inferences and evidence.'))},t('带去讨论','Discuss in chat')),
            row.compare && detail.previous?.row.id!==row.compare && all.schools.filter(p=>p.id===row.compare).map(p=>
              h('button',{key:p.id,type:'button',onClick:()=>open('schools',p)},t('对读 · ','Compare · ')+p.title)),
            row.id==='commons' && h('button',{type:'button',onClick:()=>open('lookup',{title:finderTitle,seed:lookupProviders.openlibrary[5]})},finderTitle))),
          row.intro && reading(international.find(item=>item.id===row.readings[0])),
          ['tools','data','sites'].map(group=>h('li',{key:group},h('h3',null,tabs[group]),
            h('div',{className:'mx-links'},row[group].map(id=>{const linked=all[group].find(r=>r.id===id)
              return linked && h('button',{type:'button',key:id,onClick:()=>open(group,linked)},linked.title)})))),
          row.readings.slice(row.intro?1:0).map(id=>international.find(item=>item.id===id)).filter(Boolean).map(reading)),
        detail.kind==='data' && h(EconomicPanel,{en,insert:discuss,startingMetric:row.id}),
        detail.kind==='tools' && h(Lab,{key:row.id,en,id:row.id,initial:row.initial,discuss})) ))
}

function resourceLink(href,text) {
  return h('a',{href,target:'_blank',rel:'noopener noreferrer'},text+' ↗')
}
