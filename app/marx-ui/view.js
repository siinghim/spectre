// This is the browser factory body. React and all session state belong to Harness.
const h = React.createElement
const OnHome = React.createContext(false)
const prompts = [
  {
    label: '时事', question: '平台价格战，谁在承担成本？',
    text: '近期外卖平台打价格战，顾客少付的钱从哪里来？请核实一起具体案例，沿一笔订单的补贴和结算规则，解释平台、商家和骑手各自能决定什么。假如骑手单价没变，哪些证据能说明他们是否承担了成本？未核实的环节请标明。',
    icon: 'M4 4h13a2 2 0 0 1 2 2v14H5a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1ZM3 18c0-1.1.9-2 2-2h14M8 4v7l3-2 3 2V4'
  },
  {
    label: '精读', question: '商品形式的奥秘在哪里？',
    text: '一起精读《资本论》第一卷第一章第四节。请用“商品形式的奥秘”定位正文，核对原页，给出短引和链接，再解释这一段。',
    icon: 'M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15ZM16 16l5 5M7.5 9h6M7.5 12h4'
  },
  {
    label: '圆桌', question: '让不同学派讨论同一件事',
    icon: 'M5 4h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-5 3v-3a2 2 0 0 1-2-2V7a3 3 0 0 1 3-3Zm15 5a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2v3l-5-3h-4a2 2 0 0 1-2-2'
  }
]

const englishPrompts = [
  {
    label: 'Current events', question: 'Who pays for a delivery price war?',
    text: 'Who pays for a customer discount in a recent delivery price war? Verify a specific case. Trace the subsidy and settlement of one order to explain what the platform, restaurant and courier each control. If pay per delivery stays the same, how could we tell whether couriers bear any cost? Flag gaps in the evidence.'
  },
  {
    label: 'Close reading', question: 'What makes a commodity mysterious?',
    text: 'Read Section 4 of Chapter 1 of Capital, Volume I with me. Look up capital-01 in the Chinese archive and verify the passage on commodity fetishism. Give a brief Chinese quote, link to the source and explain it in English.'
  },
  {
    label: 'Roundtable', question: 'Explore one event with different schools'
  }
]

// Use the same preference as Settings. A launch patch would mask future changes.
function defaultLanguage(ctx) {
  const form = ctx.configForms.get('locale')
  // The browser can choose English before Harness connects to the local profile.
  // Hide this provisional view only during startup, never an extended outage.
  let welcome, timer
  function dismiss() {
    clearTimeout(timer)
    welcome?.remove()
  }
  if (form.getSnapshot().status === 'loading' && languageOf(ctx.locale) !== 'zh') {
    welcome = document.createElement('div')
    welcome.className = 'mx-starting'
    welcome.setAttribute('role', 'status')
    welcome.lang = 'zh-CN'
    welcome.innerHTML = '<span class="mx-mark" aria-hidden="true">' + artwork.mark +
      '</span><span class="mx-word">MARX</span><span class="mx-loading">正在载入共读…</span>'
    document.body.append(welcome)
    timer = setTimeout(dismiss, 12000)
  }
  let initialized = false
  const sync = () => {
    const state = form.getSnapshot()
    if (state.status !== 'loading') dismiss()
    if (initialized || state.status !== 'ready') return
    initialized = true
    if (state.writable && !state.value?.preference) ctx.locale.setLocale('zh')
  }
  const unsubscribe = form.subscribe(sync)
  sync()
  return () => { unsubscribe(); dismiss() }
}

function languageOf(locale) {
  return locale.getSnapshot().active === 'zh' ? 'zh' : 'en'
}

function LanguageSwitch({ lang, locale, home }) {
  return h('div', { className: home ? 'mx-language mx-language-home' : 'mx-language', role: 'group', 'aria-label': lang === 'zh' ? '语言' : 'Language' },
    [['zh', '中文'], ['en', 'English']].map(([id, label]) =>
      h('button', { type: 'button', key: id, lang: id, 'aria-pressed': lang === id,
        onClick: () => locale.setLocale(id) }, label)))
}

function picture(name) {
  return h('span', { className: 'mx-' + name, 'aria-hidden': true,
    dangerouslySetInnerHTML: { __html: artwork[name] } })
}

function Heading({ lang }) {
  const en = lang === 'en'
  return h('span', { className: 'mx-heading', lang },
    h('span', { className: 'mx-lead' },
      h('span', { className: 'mx-kicker' }, en ? 'POLITICAL ECONOMY' : '政治经济学'),
      h('span', { className: 'mx-title', role: 'heading', 'aria-level': 1 }, en ? 'Marx & Society' : '读懂经济与社会'),
      h('span', { className: 'mx-intro' }, en ? 'Explore events, ideas and original texts.' : '解读时事，比较观点，一起读原著。')),
    picture('panorama'))
}

function Starters({ inputActions, useInput, lang, openTable }) {
  const home = React.useContext(OnHome)
  const locked = useInput(s => !s || s.phase !== 'plain')
  const [error, setError] = React.useState(false)
  if (!home) return null
  const en = lang === 'en'
  return h('div', { className: 'mx-prompts', lang, 'aria-label': en ? 'Get started' : '快捷入口', role: 'group' },
    (en ? englishPrompts : prompts).map(({ label, question, text }, i) =>
      h('button', { key: i, type: 'button', className: 'mx-prompt', disabled: !!text && locked,
        title: !text ? question : en ? 'Add this question to your draft' : '把问题填入输入框', 'aria-label': label + ' · ' + question,
        onClick: !text ? openTable : () => {
          const inserted = inputActions.insertText(text, inputActions.captureInsertion())
          setError(!inserted)
        } },
        h('span', { className: 'mx-kind' },
          h('svg', { viewBox: '0 0 24 24', 'aria-hidden': true, fill: 'none', stroke: 'currentColor',
            strokeWidth: 1.7, strokeLinejoin: 'round', strokeLinecap: 'round' }, h('path', {d: prompts[i].icon})),
          label, h('span', { className: 'mx-arrow', 'aria-hidden': true }, '↗')),
        h('span', { className: 'mx-question' }, question))),
    error && h('span', { role: 'status', className: 'mx-hint' }, en ?
      'The editor is unavailable. Check your model settings or try again later.' : '输入框暂不可用，请检查模型设置或稍后重试。'))
}

function browserIdentity(locale) {
  const brands = { zh: 'MARX · 共读', en: 'MARX · Reading' }
  const original = 'DeepSeek Harness'
  const title = document.querySelector('title')
  const updateTitle = () => {
    const current = document.title
    const brand = brands[languageOf(locale)]
    const suffix = [original, ...Object.values(brands)].find(name => current.endsWith(name))
    if (suffix && suffix !== brand) document.title = current.slice(0, -suffix.length) + brand
  }
  const unsubscribe = locale.subscribe(updateTitle)
  const watch = new MutationObserver(updateTitle)
  if (title) watch.observe(title, { childList: true, characterData: true, subtree: true })
  updateTitle()
  const icon = document.createElement('link')
  icon.rel = 'icon'
  icon.type = 'image/svg+xml'
  icon.href = 'data:image/svg+xml,' + encodeURIComponent(artwork.mark)
  document.head.append(icon)
  return () => {
    unsubscribe()
    watch.disconnect()
    icon.remove()
    const brand = brands[languageOf(locale)]
    if (document.title.endsWith(brand)) document.title = document.title.slice(0, -brand.length) + original
  }
}

function apply(ctx) {
  ctx.effect(() => installTheme(ctx))
  ctx.effect(() => defaultLanguage(ctx))
  ctx.effect(() => browserIdentity(ctx.locale))
  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.marx = 'brand'
    style.textContent = css
    document.head.append(style)
    return () => style.remove()
  })
  const seat = (name, component) => ctx.slots.inject(name, () =>
    ctx.slots.register({ name, id: 'marx-ui', priority: -100 }, component))
  const subscribe = f => ctx.locale.subscribe(f)
  const language = () => languageOf(ctx.locale)
  const useLanguage = () => React.useSyncExternalStore(subscribe, language)
  const localized = Component => function Localized(props) {
    return h(Component, { ...props, lang: useLanguage(), locale: ctx.locale })
  }
  const Switch = localized(LanguageSwitch)
  const Memory = localized(MemoryPanel)
  const Library = localized(Shelf)
  const tableId = 'marx-roundtable'
  const room = { current:rtBlank() }
  const Table = localized(RoundtablePage)
  const openTable = () => ctx.layout.selectPanel(tableId)
  const back = () => ctx.layout.selectPanel(null)
  const draft = prompt => ctx.uiWorkspace.startSession(undefined,{agentPreset:'gongdu',prompt,whenDraftExists:'append'})
  ctx.slots.inject('main', () => ctx.slots.register({name:'main',key:tableId}, () =>
    h(Table, {room,back,draft})))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name:'sidebar.panellist', id:tableId, order:6,
    label:()=>language()==='zh'?'多智能体圆桌':'Roundtable'
  }, RoundtableIcon))
  const resourceId = 'marx-resources'
  const Resources = localized(ResourcePage)
  ctx.slots.inject('main', () => ctx.slots.register({name:'main',key:resourceId}, () =>
    h(Resources, {back,draft})))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name:'sidebar.panellist', id:resourceId, order:5,
    label:()=>language()==='zh'?'资源总览':'Resources'
  }, ResourcesIcon))
  seat('sidebar.brand.mark', () => picture('mark'))
  seat('sidebar.brand.name', () => h('span', { className: 'mx-word' }, 'MARX'))
  seat('conversation.hero.frame', ({ hero, children }) =>
    h(OnHome.Provider, { value: hero }, hero && h(Switch, { home: true }), children))
  seat('conversation.session.header.utilities', props => h(React.Fragment, null,
    h(Memory, props), h(Switch)))
  seat('conversation.hero.brand.mark', () => h('span', { className: 'mx-home-mark' }))
  seat('conversation.hero.headline', localized(Heading))
  seat('conversation.hero.options', props => h(React.Fragment, null,
    h(Memory, props), h(Library, props)))
  const Start = localized(Starters)
  seat('conversation.input.dock', props => h(Start,{...props,openTable}))
  ctx.slots.inject('conversation.input.placeholder', () => ctx.slots.register({
    name: 'conversation.input.placeholder', id: 'marx.hint', priority: 100, select: () => ({})
  }, function Hint() {
    const home = React.useContext(OnHome)
    if (useLanguage() === 'en') return home ? 'Ask a question, share a news excerpt or read a passage…' : 'Ask a follow-up or share your thoughts…'
    return home ? '提出问题，粘贴新闻材料，或一起读原著…' : '继续提问，或说说你的理解…'
  }))
}
