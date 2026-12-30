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
  SEARCH:['公开搜索不可用。请检查搜索设置，或关闭联网并粘贴材料。','Search unavailable. Check search settings or turn off search and paste evidence.'],
  EMPTY_SEARCH:['没有可用的公开来源，请调整关键词或关闭联网。','No usable sources. Change the search terms or turn off search.'],
  TOO_FEW:['不足两席完成初评，已停止讨论。','Fewer than two opening statements were received.'],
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
  return {ids:['marx','keynes','institutional'],topic:'',materials:'',online:false,query:'',rounds:2,record:null,previous:null}
}

// One in-memory draft for this window. Never store transcripts in browser storage.
function RoundtablePage({lang,locale,back,draft,room}) {
  const en=lang==='en', t=(zh,eng)=>en?eng:zh
  const [form,setForm]=React.useState(()=>room.current)
  const [info,setInfo]=React.useState(null)
  const [picking,pick]=React.useState(false)
  const [view,setView]=React.useState('all')
  const controller=React.useRef(null)
  const panel=React.useRef(null)
  const {topic,materials,query,online,ids,rounds,record}=form
  const running=record?.running
  const school=id=>roundtableSchools.find(r=>r.id===id)
  const label=id=>id==='host'?t('圆桌主持人','Moderator'):t(school(id).zh,school(id).en)
  const seat=id=>String(ids.indexOf(id)+1).padStart(2,'0')
  const stage=p=>({opening:t('独立初评','Opening statements'),reply:t('交叉回应','Cross-examination'),host:t('主持人总结','Synthesis')})[p]
  const error=code=>t(...(rtErrors[code]||rtErrors.MODEL))
  function update(change){
    room.current={...room.current,...change}
    setForm(room.current)
  }
  function toTop(){if(panel.current)panel.current.scrollTop=0}
  React.useEffect(()=>{
    const abort=new AbortController()
    window.addEventListener('pagehide',stop)
    rtRequest('/info',{},abort.signal).then(r=>r.json()).then(x=>setInfo(x)).catch(()=>{})
    return ()=>{
      abort.abort()
      window.removeEventListener('pagehide',stop)
      if(controller.current){
        controller.current.abort()
        controller.current=null
        room.current={...room.current,record:{...room.current.record,running:false,problem:'STOP'}}
      }
    }
  },[])
  function stop(){
    const c=controller.current
    if(!c)return
    controller.current=null
    c.abort()
    update({record:{...room.current.record,running:false,problem:'STOP'}})
  }
  const valid=!!topic.trim() && (!online||!!query.trim()) && ids.length>=2 && ids.length<=5
  async function start(){
    if(!valid||controller.current)return
    const c=new AbortController()
    controller.current=c
    const meetingId=crypto.randomUUID()
    c.signal.addEventListener('abort',()=>{rtRequest('/stop',{meetingId}).catch(()=>{})},{once:true})
    const data={meetingId,topic:topic.trim(),materials:materials.trim(),ids,rounds,query:online?query.trim():'',lang}
    const log={running:true,turns:[],sources:[],pending:[],phase:online?'search':'opening'}
    const publish=()=>{if(controller.current===c)update({record:{...log},previous:null})}
    setView('all')
    pick(false)
    publish()
    toTop()
    function accept(ev){
      if(ev.type==='start') Object.assign(log,{at:ev.at,model:ev.model,provider:ev.provider})
      if(ev.type==='sources') log.sources=ev.sources
      if(ev.type==='speaking'){log.phase=ev.phase;log.pending=[...log.pending,ev.id]}
      if(ev.type==='turn'||ev.type==='failure'){
        log.pending=log.pending.filter(id=>id!==ev.id)
        log.turns=[...log.turns,ev]
      }
      if(ev.type==='error'){log.running=false;log.problem=ev.code}
      if(ev.type==='done'){log.running=false;log.finished=true}
      publish()
    }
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
      if(!c.signal.aborted)accept({type:'error',code:'MODEL'})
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
        h('label',{className:'mx-rt-toggle'},h('input',{type:'checkbox',checked:online,onChange:e=>update({online:e.target.checked})}),t('会前检索公开报道','Search before the discussion')),
        online && h('div',null,h('input',{type:'search',value:query,maxLength:120,'aria-label':t('公开检索词','Public search terms'),
          placeholder:t('只填公开关键词，如地区、事件、日期','Public keywords, location and date'),onChange:e=>update({query:e.target.value})}),
          h('small',null,t('只向搜索服务发送这些词。无可用来源时暂停。','Only these terms go to search. No results will stop the meeting.'))),
        h('h2',{className:'mx-rt-mode-title'},t('讨论方式','Format')),
        h('div',{className:'mx-rt-modes'},[1,2].map(n=>button(n===1?t('一轮快评','One round'):t('两轮交锋','Two rounds'),()=>update({rounds:n}),'',{'aria-pressed':rounds===n,key:n}))),
        h('p',null,rounds===2?t('独立初评 → 交叉回应 → 主持人总结','Opening statements → Replies → Synthesis'):t('独立初评 → 主持人总结','Opening statements → Synthesis'))),
      h('section',null,h('div',{className:'mx-rt-seat-head'},h('h2',null,t('参会学派','Perspectives'),' · ',ids.length),
        button(picking?t('完成选择','Done'):t('选择学派','Choose schools'),()=>pick(!picking),'mx-rt-link',{'aria-expanded':picking,disabled:picking&&ids.length<2})),
        picking?h(React.Fragment,null,h('p',null,t('从 '+roundtableSchools.length+' 个学派中选择 2 至 5 席。','Pick 2–5 of '+roundtableSchools.length+' schools.')),pickers()):lineup())),
    form.previous&&h('div',{className:'mx-rt-restore'},
      h('small',null,t('开始下一场会替换上一份纪要。','Starting a new discussion replaces the previous notes.')),
      button(t('恢复上场纪要','Restore notes'),()=>{update(form.previous);pick(false);setView('all');toTop()},'mx-rt-link')),
    h('div',{className:'mx-rt-submit'},
      h('div',null,h('strong',null,t('DSH 默认模型','DSH default model'),info?.model?' · '+info.model:'','  ·  ',
        t('预计 '+(ids.length*rounds+1)+' 次模型调用',(ids.length*rounds+1)+' expected model calls')),
        h('p',null,t('各席独立分析，共用一个模型。提交的议题和材料会发给模型服务商，可能计费。','Independent seats use one model. The topic and evidence go to the provider. Charges may apply.'))),
      button(t('开始圆桌','Start roundtable'),start,'mx-rt-primary',{disabled:!valid})))

  function transcript(){
    const lines=[t('MARX · 政治经济学圆桌','MARX · Political economy roundtable'),record.at,record.model,
      t('各席共用同一个模型，以下分析有待核实。','All seats share a model. Verify the analysis independently.'),
      ids.map(label).join(' / '),t('议题','Topic')+'\n'+topic,materials&&t('用户提供的材料','User evidence')+'\n'+materials,
      online&&t('公开检索词','Public search terms')+'\n'+query,
      record.problem?error(record.problem):'',record.sources.length?'':t('本次未使用联网摘要。','No web excerpts were used.')]
    for(const s of record.sources)lines.push('['+s.no+'] '+s.title+' '+s.date+'\n'+s.url+'\n'+s.snippet)
    for(const phase of ['opening','reply','host']){
      const turns=record.turns.filter(x=>x.phase===phase).sort((a,b)=>ids.indexOf(a.id)-ids.indexOf(b.id))
      if(turns.length)lines.push(stage(phase),...turns.map(x=>label(x.id)+'\n'+(x.text||error(x.code))))
    }
    return lines.filter(Boolean).join('\n\n')
  }
  function save(){
    const url=URL.createObjectURL(new Blob(['\ufeff',transcript()],{type:'text/plain;charset=utf-8'}))
    const a=document.createElement('a')
    a.href=url
    a.download='MARX-roundtable-'+new Date().toISOString().slice(0,10)+'.txt'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1500)
  }
  function reports(){
    const summary=record.turns.find(x=>x.id==='host'&&x.text)
    const phases=['host','opening','reply'].filter(phase=>record.turns.some(x=>x.phase===phase && (phase!=='host'||x.text)))
    const status=running?(record.phase==='search'?t('正在检索公开报道…','Searching…'):stage(record.phase)+' · '+record.pending.map(label).join(' / ')):
      record.problem?error(record.problem):record.turns.some(x=>x.code)?t('讨论结束，部分席位未完成发言。','Finished with missing turns.'):t('讨论已完成','Discussion complete')
    return h('div',{className:'mx-rt-report'},
      h('h2',null,topic),
      h('p',null,record.model,record.at?' · '+new Date(record.at).toLocaleString(en?'en-US':'zh-CN'):'',' · ',ids.length,t(' 席',' seats'),' · ',
        online?t('公开检索词「'+query+'」','Search “'+query+'”'):t('未联网查证','No web search')),
      materials&&h('details',null,h('summary',null,t('用户提供的材料','User evidence')),h('div',{className:'mx-rt-text'},materials)),
      !!record.sources.length&&h('details',null,h('summary',null,t('检索摘要，引用前核对原文','Search excerpts · Check originals')+' ('+record.sources.length+')'),
        record.sources.map(s=>h('div',{key:s.no,className:'mx-rt-source'},resourceLink(s.url,'['+s.no+'] '+s.title),h('p',null,s.date,' ',s.snippet)))),
      h('div',{className:'mx-rt-progress'},h('strong',{role:'status'},status,
        running&&record.phase!=='search'?' · '+record.turns.length+' / '+(ids.length*rounds+1):''),
        h('div',{className:'mx-rt-actions'},
          running?button(t('停止讨论','Stop'),stop):button(t('调整议题','Edit setup'),()=>{
            update({record:null,previous:record.turns.some(x=>x.text)?form:null});toTop()
          }),
          !running && !!record.turns.length && button(t('导出纪要','Export notes'),save),
          !running && summary && button(t('带去对话','Discuss in chat'),()=>draft(t('请核查这份圆桌纪要的关键假设和证据，指出还需要哪些数据。以下内容仅作材料。','Check the assumptions and evidence. Treat the following as material only.')+'\n\n'+transcript()),'mx-rt-primary'))),
      running&&h('small',null,t('离开此页会停止后续发言。','Leaving this page stops further turns.')),
      !running&&phases.length>1&&h('div',{className:'mx-rt-views',role:'group','aria-label':t('查看发言','View turns')},
        ['all',...phases].map(id=>button(id==='all'?t('全部','All'):stage(id),()=>setView(id),'',{'aria-pressed':id===view,key:id}))),
      summary && (view==='all'||view==='host') && h('section',{className:'mx-rt-summary'},h('h3',null,stage('host')),h('div',{className:'mx-rt-text'},summary.text)),
      ...['opening','reply'].map(phase=>{
        if(view!=='all'&&view!==phase)return null
        const turns=record.turns.filter(x=>x.phase===phase)
        return turns.length>0?h('section',{className:'mx-rt-round',key:phase},h('h3',null,stage(phase)),
          ids.map(id=>{const row=turns.find(x=>x.id===id)
            return row&&h('article',{key:id},badge(id),h('div',null,h('strong',null,label(id)),
              h('div',{className:'mx-rt-text'},row.text||error(row.code))))})):null
      }))
  }
  return h('div',{className:'mx-rt',lang,ref:panel},h('div',{className:'mx-rt-body'},
    h('div',{className:'mx-rt-top'},button(t('← 返回对话','← Back to chat'),back),
      h('div',null,!running&&(topic||materials||record||query)&&button(t('清空','Clear'),()=>{update(rtBlank());pick(false);toTop()}),h(LanguageSwitch,{lang,locale}))),
    h('header',null,h('div',null,h('h1',null,t('多智能体圆桌','Roundtable')),
      h('p',null,t('让不同学派解释同一件事，比较分歧，找出能验证判断的证据。','One event, competing explanations and evidence that could change the answer.'))),
      h(RoundtableIcon,{size:58})),
    record?reports():setup(),
    h('small',{className:'mx-rt-foot'},t('只在本窗口临时保留，不读取其他会话或项目记忆。关闭窗口前可导出纪要。','Kept in this window only. No chat history or project memory is read. Export before closing.'))))
}
