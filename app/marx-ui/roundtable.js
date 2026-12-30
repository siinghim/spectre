function RoundtableIcon({size=18}) {
  return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round','aria-hidden':true},
    h('circle',{cx:12,cy:13,r:4}),
    ...[[12,4],[4,17],[20,17]].map(([cx,cy])=>h('circle',{key:cx,cx,cy,r:2.4})),
    h('path',{d:'M3 12Q3 8 7 6M17 6Q21 8 21 12M8 20Q12 23 16 20'}))
}

const rtExamples=[
  ['平台调价','Platform pay','假设外卖平台降低每单配送报酬，同时推出高峰奖励。订单增加后，骑手的实际时薪一定会提高吗？','Suppose a delivery platform cuts base pay per order but adds peak bonuses. Would higher order volumes necessarily raise riders’ real hourly pay?'],
  ['工厂自动化','Automation','假设一家工厂引入自动化设备，产量上升、用工减少。效率提升的收益会怎么分配？','A hypothetical plant automates, raising output with fewer workers. How might the gains be distributed?'],
  ['住房租金','Housing','假设某市新增大量出租房，低收入家庭的租金负担却没有减轻。哪些机制可能解释这一现象？','Suppose a city adds many rental homes but low-income households still face the same rent burden. What could explain this?']
]

const rtErrors={
  CONFIG:['请在 DSH 设置中检查默认模型和登录凭据。','Check the DSH default model and credentials.'],
  QUOTA:['模型额度不足或请求受限，已停止安排后续发言。','Rate or quota limit reached. No more turns will be scheduled.'],
  BUSY:['已有圆桌在进行，请稍候再试。','Another roundtable is running. Try again shortly.'],
  SEARCH:['搜索服务暂时没有响应，请检查网络或更换检索来源。','Search failed. Check your connection or change the source.'],
  SEARCH_CONFIG:['请在「插件 → 内置插件配置 → 网页搜索与获取」检查搜索服务。使用账号登录时，可选 DeepSeek Search API 并核对计费方式。也可选「论文 · OpenAlex」。','Check the web search provider in DSH plugins. For account sign-in, check DeepSeek Search API billing. You can also select Papers · OpenAlex.'],
  SEARCH_QUOTA:['检索额度不足或请求过于频繁，请稍后再试。','Search rate or quota limit reached. Try again later.'],
  SEARCH_TIMEOUT:['检索超时，请稍后再试或更换检索来源。','Search timed out. Retry or choose another source.'],
  PREVIEW_EXPIRED:['检索预览已过期，请点「立即检索」刷新。','Preview expired. Choose Search now to refresh.'],
  STORAGE:['本机保存失败，请先导出纪要，再检查存储空间和文件权限。','Could not save locally. Export notes and check disk space and permissions.'],
  STORAGE_READ:['无法读取或更新本机记录，请检查存储空间和文件权限。','Cannot access local history. Check disk space and permissions.'],
  CONFLICT:['记录已更新或删除，请从「会议记录」重新打开。','Meeting changed or deleted. Reopen it from Meeting history.'],
  EMPTY_SEARCH:['没有可用的公开来源，请调整关键词或关闭联网。','No usable sources. Change the search terms or turn off search.'],
  TOO_FEW:['本轮不足两席完成发言，已停止讨论。','Fewer than two seats completed this round.'],
  INVALID:['请检查议题、材料和所选学派。','Check the topic, evidence and schools.'],
  TIMEOUT:['等待超时。','Request timed out.'],
  MODEL:['未收到完整答复，请检查模型或网络连接。','No complete answer. Check the model or connection.'],
  HOST:['主持人未完成总结，已保留下方发言。','The moderator could not finish. Earlier contributions remain below.'],
  LIMIT:['答复超出长度限制，未作为完整发言使用。','Response too long to use as a complete turn.'],
  STOP:['已请求停止。已发出的请求可能计费，已完成的发言仍可导出。','Stop requested. Calls already sent may be billed. Completed turns can still be exported.']
}
const rtRequest=(url,data,signal)=>fetch('/marx/roundtable'+url,{method:'POST',redirect:'error',signal,
  keepalive:url==='/stop',headers:{'Content-Type':'application/json','X-Marx-Client':'1'},body:JSON.stringify(data)})

function rtBlank(){
  return {ids:['marx','keynes','institutional'],topic:'',materials:'',online:false,engine:'dsh',query:'',rounds:2,
    batches:[],sources:[],focus:'',preview:null}
}

async function rtJson(url,data,signal){
  const response=await rtRequest(url,data,signal)
  const result=await response.json()
  if(!response.ok)throw Object.assign(Error(),{code:result.error})
  return result
}

function RoundtablePage({lang,locale,back,draft,room}) {
  const en=lang==='en', t=(zh,eng)=>en?eng:zh
  const [form,setForm]=React.useState(()=>room.current)
  const [info,setInfo]=React.useState(null)
  const [picking,pick]=React.useState(false)
  const [view,setView]=React.useState('all')
  const [history,setHistory]=React.useState(null)
  const [deleting,confirmDelete]=React.useState('')
  const [loading,setLoading]=React.useState(false)
  const [searching,setSearching]=React.useState(false)
  const [notice,setNotice]=React.useState('')
  const controller=React.useRef(null)
  const lookup=React.useRef(null)
  const panel=React.useRef(null)
  const {topic,materials,query,engine,online,ids,rounds,batches,preview,focus}=form
  const record=batches.at(-1)
  const running=record?.running
  const total=batches.reduce((n,b)=>n+b.rounds,0)
  const school=id=>roundtableSchools.find(r=>r.id===id)
  const label=id=>id==='host'?t('圆桌主持人','Moderator'):t(school(id).zh,school(id).en)
  const seat=id=>String(ids.indexOf(id)+1).padStart(2,'0')
  const stage=p=>({opening:t('独立初评','Opening statements'),reply:t('交叉回应','Cross-examination'),host:t('主持人总结','Synthesis')})[p]
  const error=code=>t(...(rtErrors[code]||rtErrors.MODEL))
  const time=at=>new Date(at).toLocaleString(en?'en-US':'zh-CN')
  const number=n=>t('第 '+n+' 轮','Round '+n)
  const sourceName=engine==='openalex'?t('OpenAlex 学术文献','OpenAlex research'):t('DSH 网页搜索','DSH web search')
  function update(change){
    room.current={...room.current,...change}
    setForm(room.current)
  }
  function toTop(){if(panel.current)panel.current.scrollTop=0}
  function reset(next=rtBlank()){
    lookup.current?.abort()
    lookup.current=null
    setSearching(false)
    setHistory(null)
    confirmDelete('')
    setNotice('')
    setView('all')
    pick(false)
    room.current=next
    setForm(next)
    toTop()
  }
  React.useEffect(()=>{
    const abort=new AbortController()
    window.addEventListener('pagehide',stop)
    rtJson('/info',{},abort.signal).then(setInfo).catch(()=>{})
    return ()=>{
      abort.abort()
      lookup.current?.abort()
      window.removeEventListener('pagehide',stop)
      stop()
    }
  },[])
  function stop(){controller.current?.abort()}
  async function manage(action,id){
    if(loading||running)return
    setLoading(true)
    setNotice('')
    try {
      const result=await rtJson('/history',{action,id})
      if(action==='list'){
        setHistory(result.items)
        confirmDelete('')
        toTop()
      }else if(action==='open'){
        reset({...rtBlank(),...result,rounds:result.batches[0].rounds,online:!!result.query})
      }else{
        if(form.id===id)reset()
        setHistory(history.filter(row=>row.id!==id))
        confirmDelete('')
      }
    }catch(e){setNotice(e.code==='BUSY'||e.code==='CONFLICT'?e.code:'STORAGE_READ')}
    finally{setLoading(false)}
  }
  function editSearch(change){
    lookup.current?.abort()
    lookup.current=null
    setNotice('')
    setSearching(false)
    update({...change,preview:null})
  }
  async function previewSearch(){
    if(!query.trim()||lookup.current||!online)return
    const c=new AbortController()
    lookup.current=c
    setSearching(true)
    setNotice('')
    update({preview:null})
    try{
      const data=await rtJson('/search',{query:query.trim(),engine},c.signal)
      if(!c.signal.aborted)update({preview:data})
    }catch(e){
      if(!c.signal.aborted)setNotice(e.code||'SEARCH')
    }finally{
      if(lookup.current===c){lookup.current=null;setSearching(false)}
    }
  }
  const valid=!!topic.trim() && (!online||!!query.trim()) && ids.length>=2 && ids.length<=5 && !searching && !loading
  async function start(append=false){
    if((!append&&!valid)||controller.current||loading)return
    const c=new AbortController()
    controller.current=c
    const meetingId=crypto.randomUUID()
    const data=append?{meetingId,continueId:form.id,after:record.meetingId,focus:focus.trim()}:
      {meetingId,topic:topic.trim(),materials:materials.trim(),ids,rounds,engine,query:online?query.trim():'',lang,previewId:preview?.previewId}
    const log={meetingId,running:true,turns:[],pending:[],rounds:1,focus:append?data.focus:'',phase:append?'reply':online?'search':'opening'}
    const current=append?{...form,focus:''}:{...form,topic:data.topic,materials:data.materials,query:data.query,lang,sources:[],preview:null}
    function publish(){
      if(controller.current!==c)return
      if(!log.running&&!log.turns.some(x=>x.text)){
        // A failed search or an empty retry must not create a phantom round.
        room.current={...form,preview:log.problem==='PREVIEW_EXPIRED'?null:preview}
        setForm(room.current)
        setNotice(log.problem||'MODEL')
      }else{
        update({...current,batches:[...batches,{...log}]})
      }
    }
    setView('all')
    setNotice('')
    setHistory(null)
    pick(false)
    publish()
    toTop()
    function accept(ev){
      if(ev.type==='start'){
        current.id=ev.id
        Object.assign(log,{at:ev.at,model:ev.model,provider:ev.provider})
      }
      if(ev.type==='sources')current.sources=ev.sources
      if(ev.type==='speaking'){log.phase=ev.phase;log.pending=[...log.pending,ev.id]}
      if(ev.type==='turn'||ev.type==='failure'){
        log.pending=log.pending.filter(id=>id!==ev.id)
        if(!append&&ev.phase==='reply')log.rounds=2
        log.turns=[...log.turns,ev]
      }
      if(ev.type==='error'){log.running=false;log.problem=ev.code}
      if(ev.type==='done'){log.running=false;log.finished=true}
      publish()
    }
    c.signal.addEventListener('abort',()=>{
      rtRequest('/stop',{meetingId}).catch(()=>{})
      if(log.running)accept({type:'error',code:'STOP'})
      if(controller.current===c)controller.current=null
    },{once:true})
    try{
      const response=await rtRequest('',data,c.signal)
      if(!response.ok||!response.body)throw Error()
      const reader=response.body.getReader(), decoder=new TextDecoder()
      let buffer=''
      while(true){
        const {value,done}=await reader.read()
        if(done)break
        buffer+=decoder.decode(value,{stream:true})
        const lines=buffer.split('\n')
        buffer=lines.pop()
        for(const line of lines)if(line)accept(JSON.parse(line))
      }
      if(log.running)throw Error()
    }catch{
      if(!c.signal.aborted&&log.running)accept({type:'error',code:'MODEL'})
    }finally{if(controller.current===c)controller.current=null}
  }
  const button=(text,action,cls='',props={})=>h('button',{type:'button',className:cls,onClick:action,...props},text)
  const select=id=>update({ids:ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]})
  const badge=id=>h('span',{className:'mx-rt-seat','aria-hidden':true},seat(id))
  const pickers=()=>h('div',{className:'mx-rt-choices'},roundtableSchools.map(s=>{
    const selected=ids.includes(s.id)
    return button([h('span',{key:'check','aria-hidden':true},selected?'✓':'+'),label(s.id)],()=>select(s.id),'',
      {key:s.id,title:t(s.lens,s.lensEn),'aria-pressed':selected,disabled:!selected&&ids.length>=5})
  }))
  const lineup=()=>h('div',{className:'mx-rt-lineup'},ids.map(id=>{
    const s=school(id)
    return h('div',{key:id},badge(id),h('div',null,h('strong',null,label(id)),h('p',null,t(s.lens,s.lensEn))))
  }))
  const sourceList=sources=>sources.map(s=>h('div',{key:s.no,className:'mx-rt-source'},
    resourceLink(s.url,'['+s.no+'] '+s.title),h('p',null,s.date,' ',s.snippet)))
  const problem=()=>notice&&h('p',{role:'alert',className:'mx-rt-error'},error(notice))
  const searchBox=()=>h('div',{className:'mx-rt-search'},
    h('div',{className:'mx-rt-actions'},['dsh','openalex'].map(key=>button(
      key==='dsh'?t('网页 · DSH','Web · DSH'):t('论文 · OpenAlex','Papers · OpenAlex'),
      ()=>editSearch({engine:key}),'',{key,'aria-pressed':engine===key}))),
    h('small',null,engine==='dsh'?t('只将关键词发给 DSH 搜索服务，可能另行计费。','Only keywords go to DSH search. Charges may apply.'):
      t('只将关键词发给 OpenAlex。免密钥，查询论文摘要，不含即时新闻。','Only keywords go to OpenAlex. No key required. Academic abstracts only.')),
    h('div',{className:'mx-rt-query'},h('input',{type:'search',value:query,maxLength:120,'aria-label':t('公开检索词','Public search terms'),
      placeholder:t('输入公开关键词','Public keywords'),onChange:e=>editSearch({query:e.target.value}),
      onKeyDown:e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();previewSearch()}}}),
      button(searching?t('检索中…','Searching…'):t('立即检索','Search now'),previewSearch,'',{disabled:!query.trim()||searching})),
    preview?h('details',{open:true},h('summary',null,t('开会将使用以下 '+preview.sources.length+' 条摘要','Using '+preview.sources.length+' excerpts for this meeting')),
      sourceList(preview.sources)):h('small',null,t('可先预览，也可在开会时检索。没有可用摘要时暂停。','Preview here or search at the start. A search requires usable excerpts.')))
  const historyList=()=>h('section',{className:'mx-rt-history'},
    h('div',{className:'mx-rt-seat-head'},h('h2',null,t('会议记录','Meeting history'),' · ',history.length),
      button(t('收起','Close'),()=>{setHistory(null);confirmDelete('')},'mx-rt-link',{disabled:loading})),
    !history.length&&h('p',null,t('还没有记录。第一席发言完成后自动保存到本机。','No meetings yet. Saving starts with the first completed contribution.')),
    history.map(row=>h('div',{key:row.id,className:'mx-rt-entry'},
      button([h('strong',{key:'topic'},row.topic),h('small',{key:'time'},time(row.at),' · ',row.rounds,t(' 轮',' rounds'),' · ',row.id.slice(0,8))],
        ()=>manage('open',row.id),'mx-rt-open',{disabled:loading,'aria-current':form.id===row.id?'true':undefined}),
      deleting===row.id?h('div',{className:'mx-rt-actions'},t('删除整场记录？','Delete all rounds?'),
        button(t('取消','Cancel'),()=>confirmDelete(''),'',{disabled:loading}),
        button(t('确认删除','Confirm deletion'),()=>manage('delete',row.id),'mx-rt-link',{disabled:loading})):
        button(t('删除','Delete'),()=>confirmDelete(row.id),'mx-rt-link',{disabled:loading}))))

  const setup=()=>h(React.Fragment,null,
    h('div',{className:'mx-rt-grid'},
      h('section',null,
        h('h2',null,t('讨论什么？','What should we discuss?')),
        h('textarea',{className:'mx-rt-topic',maxLength:1000,rows:4,value:topic,'aria-label':t('议题','Topic'),
          placeholder:t('描述一件社会事件，注明时间、地点和你关心的问题。','Describe an event, where and when it happened, and what you want to understand.'),
          onChange:e=>update({topic:e.target.value})}),
        h('div',{className:'mx-rt-examples'},h('small',null,t('假设案例','Scenarios')),
          rtExamples.map(([z,e,q,qEn])=>button(t(z,e),()=>update({topic:t(q,qEn)}),'',{key:z}))),
        h('details',{className:'mx-rt-evidence'},
          h('summary',null,t('补充报道摘录或数据','Add excerpts or data'),materials?' ('+materials.length+')':''),
          h('textarea',{rows:4,value:materials,maxLength:3000,'aria-label':t('补充材料','Evidence'),
            placeholder:t('请附出处和日期。只粘贴网址不会自动读取全文。','Include source and date. Links alone are not opened.'),onChange:e=>update({materials:e.target.value})})),
        h('label',{className:'mx-rt-toggle'},h('input',{type:'checkbox',checked:online,onChange:e=>editSearch({online:e.target.checked})}),t('会前检索公开资料','Search before the discussion')),
        online&&searchBox(),
        online&&!history&&problem(),
        h('h2',{className:'mx-rt-mode-title'},t('讨论方式','Format')),
        h('div',{className:'mx-rt-modes'},[1,2].map(n=>button(n===1?t('一轮快评','One round'):t('两轮交锋','Two rounds'),()=>update({rounds:n}),'',{'aria-pressed':rounds===n,key:n}))),
        h('p',null,rounds===2?t('独立初评 → 交叉回应 → 主持人总结','Opening statements → Replies → Synthesis'):t('独立初评 → 主持人总结','Opening statements → Synthesis'))),
      h('section',null,h('div',{className:'mx-rt-seat-head'},h('h2',null,t('参会学派','Perspectives'),' · ',ids.length),
        button(picking?t('完成选择','Done'):t('选择学派','Choose schools'),()=>pick(!picking),'mx-rt-link',{'aria-expanded':picking,disabled:picking&&ids.length<2})),
        picking?h(React.Fragment,null,h('p',null,t('从 '+roundtableSchools.length+' 个学派中选择 2 至 5 席。','Pick 2–5 of '+roundtableSchools.length+' schools.')),pickers()):lineup())),
    h('div',{className:'mx-rt-submit'},
      h('div',null,h('strong',null,t('DSH 默认模型','DSH default model'),info?.model?' · '+info.model:'','  ·  ',
        t('预计 '+(ids.length*rounds+1)+' 次模型调用',(ids.length*rounds+1)+' expected model calls')),
        h('p',null,t('各席独立分析，共用一个模型。议题和材料会发给模型服务商，可能计费。记录自动保存在本机。','Independent seats use one model. The topic and evidence go to the provider. Charges may apply. Meetings are saved locally.'))),
      button(t('开始圆桌','Start roundtable'),()=>start(),'mx-rt-primary',{disabled:!valid})))

  function sections(batch,i){
    const added=i>0
    const n=added?batches[0].rounds+i:batch.rounds
    const subtitles=[
      ['opening',number(1)+' · '+stage('opening')],
      ['reply',number(n)+' · '+(added?t('追加讨论','Follow-up'):stage('reply'))],
      ['host',stage('host')+' · '+number(n)]
    ]
    return subtitles.map(([phase,title])=>({
      phase,title,rows:batch.turns.filter(x=>x.phase===phase).sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id))
    })).filter(section=>section.rows.length)
  }
  function transcript(){
    const lines=[t('MARX · 政治经济学圆桌','MARX · Political economy roundtable'),
      t('各席共用同一个模型，以下分析有待核实。','The seats share a model per round. Verify the analysis independently.'),
      ids.map(label).join(' / '),t('议题','Topic')+'\n'+topic,materials&&t('用户提供的材料','User evidence')+'\n'+materials,
      online?sourceName+' · '+query:t('本次未使用联网摘要。','No web excerpts were used.')]
    for(const s of form.sources)lines.push('['+s.no+'] '+s.title+' '+s.date+'\n'+s.url+'\n'+s.snippet)
    batches.forEach((batch,i)=>{
      lines.push(batch.at+' · '+batch.model,batch.focus&&t('本轮追问','Follow-up question')+'\n'+batch.focus)
      for(const {title,rows} of sections(batch,i)){
        lines.push(title,...rows.map(x=>label(x.id)+'\n'+(x.text||error(x.code))))
      }
      if(batch.problem)lines.push(error(batch.problem))
    })
    return lines.filter(Boolean).join('\n\n')
  }
  function save(){
    const url=URL.createObjectURL(new Blob(['\ufeff',transcript()],{type:'text/plain;charset=utf-8'}))
    const a=document.createElement('a')
    a.href=url
    a.download='MARX-roundtable-'+record.at.slice(0,10)+'-'+form.id.slice(0,8)+'-r'+total+'.txt'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1500)
  }
  function showBatch(batch,i){
    const groups=sections(batch,i).filter(({phase})=>view==='all'||phase===view)
    if(!groups.length)return null
    const summary=groups.find(x=>x.phase==='host')
    return h('div',{key:batch.meetingId,className:'mx-rt-batch'},
      i!==batches.length-1&&h('p',null,time(batch.at),' · ',batch.model,batch.problem?' · '+error(batch.problem):''),
      batch.focus&&h('p',{className:'mx-rt-question'},t('本轮追问','Follow-up question'),' · ',batch.focus),
      summary&&h('section',{className:'mx-rt-summary'},h('h3',null,summary.title),
        h('div',{className:'mx-rt-text'},summary.rows[0].text||error(summary.rows[0].code))),
      groups.filter(x=>x!==summary).map(({phase,title,rows})=>h('section',{className:'mx-rt-round',key:phase},h('h3',null,title),
        rows.map(row=>h('article',{key:row.id},badge(row.id),h('div',null,h('strong',null,label(row.id)),
          h('div',{className:'mx-rt-text'},row.text||error(row.code))))))))
  }
  function reports(){
    const summary=batches.some(b=>b.turns.some(x=>x.id==='host'&&x.text))
    const phases=['host','opening','reply'].filter(phase=>batches.some(b=>b.turns.some(x=>x.phase===phase)))
    const status=running?(record.phase==='search'?t('正在检索公开资料…','Searching…'):stage(record.phase)+' · '+record.pending.map(label).join(' / ')):
      record.problem?error(record.problem):record.turns.some(x=>x.code)?t('部分席位未完成，已有发言已保存。','Saved with missing turns.'):t('讨论已完成，已保存到本机','Discussion complete · Saved on this device')
    return h('div',{className:'mx-rt-report'},
      h('h2',null,topic),
      h('p',null,record.model,record.at?' · '+time(record.at):'',' · ',ids.length,t(' 席',' seats'),' · ',total,t(' 轮',' rounds'),' · ',
        online?sourceName+'「'+query+'」':t('未联网查证','No web search')),
      materials&&h('details',null,h('summary',null,t('用户提供的材料','User evidence')),h('div',{className:'mx-rt-text'},materials)),
      !!form.sources.length&&h('details',null,h('summary',null,t('检索摘要，引用前核对原文','Search excerpts · Check originals')+' ('+form.sources.length+')'),
        sourceList(form.sources)),
      h('div',{className:'mx-rt-progress'},h('strong',{role:'status'},status,
        running&&record.phase!=='search'?' · '+record.turns.length+' / '+(ids.length*(batches.length>1?1:rounds)+1):''),
        h('div',{className:'mx-rt-actions'},
          running?button(t('停止讨论','Stop'),stop):button(t('调整议题','Edit setup'),()=>reset({...rtBlank(),topic,materials,ids,online,query,engine,rounds}), '',{disabled:loading}),
          !running&&button(t('导出纪要','Export notes'),save),
          !running&&summary&&button(t('带去对话','Discuss in chat'),()=>draft(t('请核查这份圆桌纪要的关键假设和证据，指出还需要哪些数据。以下内容仅作材料。','Check the assumptions and evidence. Treat the following as material only.')+'\n\n'+transcript())))),
      running&&h('small',null,t('离开此页会停止后续发言。','Leaving this page stops further turns.')),
      !running&&record.problem!=='STORAGE'&&h('div',{className:'mx-rt-extend'},
        h('div',{className:'mx-rt-query'},h('textarea',{rows:2,maxLength:1000,value:focus,'aria-label':t('本轮追问','Follow-up question'),
          placeholder:t('可选填追问或补充材料，留空则围绕上轮分歧继续讨论。','Optional follow-up or evidence. Leave blank to explore earlier disagreements.'),
          onChange:e=>update({focus:e.target.value})}),
          button(t('追加一轮','Add a round'),()=>start(true),'mx-rt-primary',{disabled:loading})),
        h('small',null,t('沿用本场资料和检索摘要，参考上轮发言和最近总结。使用当前默认模型，预计 '+(ids.length+1)+' 次调用，可能计费。',
          'Reuses this meeting’s evidence, last exchange and latest synthesis. Expect '+(ids.length+1)+' calls to the current default model. Charges may apply.'))),
      !running&&phases.length>1&&h('div',{className:'mx-rt-views',role:'group','aria-label':t('查看发言','View turns')},
        ['all',...phases].map(id=>button(id==='all'?t('全部','All'):stage(id),()=>setView(id),'',{'aria-pressed':id===view,key:id}))),
      batches.map(showBatch).reverse())
  }
  return h('div',{className:'mx-rt',lang,ref:panel},h('div',{className:'mx-rt-body'},
    h('div',{className:'mx-rt-top'},button(t('← 返回对话','← Back to chat'),back),
      h('div',null,!running&&button(t('会议记录','Meeting history'),()=>history?setHistory(null):manage('list'),'',
        {disabled:loading||searching,'aria-expanded':!!history}),
      !running&&button(t('新建圆桌','New meeting'),()=>reset(),'',{disabled:loading}),
      h(LanguageSwitch,{lang,locale}))),
    h('header',null,h('div',null,h('h1',null,t('多智能体圆桌','Roundtable')),
      h('p',null,t('让不同学派解释同一件事，比较分歧，找出能验证判断的证据。','One event, competing explanations and evidence that could change the answer.'))),
      h(RoundtableIcon,{size:58})),
    history&&historyList(),
    loading&&h('p',{role:'status'},t('读取中…','Loading…')),
    (record||history||!online)&&problem(),
    record?reports():setup(),
    h('small',{className:'mx-rt-foot'},t('会议记录自动保存在本机，可在「会议记录」中删除。圆桌不读取其他会话或项目记忆。',
      'Meetings are saved on this device. Delete them in Meeting history. No other chats or project memory are read.'))))
}
