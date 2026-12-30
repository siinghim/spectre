// Shared by the DSH connector and the offline reader.
export function createSearch(catalog) {
  const normalize = s => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '')
  const bounded = (n, max, fallback) => Number.isInteger(n) ? Math.min(max, Math.max(1, n)) : fallback
  const index = catalog.map(entry => ({
    entry,
    title: normalize(entry.work),
    author: normalize(entry.author),
    section: normalize(entry.section),
    tags: entry.tags.map(normalize),
    intro: normalize(entry.summary)
  }))
  const terms = [...new Set(['资本论', ...index.flatMap(r => [r.title, ...r.tags])])]
    .filter(t => t.length >= 2).sort((a, b) => b.length - a.length)
  const related = [
    [/薪水|薪资|工钱|薪酬|涨薪|加薪|报酬/, ['工资']],
    [/日结|钟点工|小时工资/, ['计时工资']],
    [/每单|接单|跑单|快递|跑腿|按件|计件|网约车/, ['计件工资']],
    [/打工|上班|雇主|出卖劳动/, ['雇佣劳动', '劳动力']],
    [/工人.*卖|工人.*出售|劳动者.*卖|劳动者.*出售|出卖.*劳动|劳动[和与跟、还是]+劳动力|劳动力[和与跟、还是]+劳动|工资.*买/, ['劳动力的买和卖', '工资形式']],
    [/价格[与和跟、]+价值|价值[与和跟、]+价格/, ['价值尺度','货币或商品流通']],
    [/996|加班|下班|熬夜|工作时间|工作时长|小时工作|多干活|多干几小时/, ['工作日', '工时']],
    [/老板.*赚|赚钱|挣钱|获利|盈利/, ['利润', '剩余价值']],
    [/榨取|压榨|被剥削|无偿劳动|没欠薪|不欠薪/, ['剥削', '剩余劳动']],
    [/机器换人|机器人|人工智能|\bai\b|算法/, ['自动化']],
    [/下岗|找不到工作|被裁|失业/, ['产业后备军']],
    [/房东|租金|买不起房|房子|房贷/, ['住房']],
    [/贫富差距|贫富分化/, ['分配', '贫困']],
    [/唯物史观|历史唯物/, ['历史唯物主义']],
    [/左翼|左派|零基础|初学|从哪.*读|从哪.*学|马克思主义入门|^(什么是)?马克思主义(是什么)?$/, ['入门', '左派']],
    [/无产者|工人阶级/, ['无产阶级']],
    [/劳动价值论|价值规律|劳动时间.*价值/, ['社会必要劳动时间', '商品']],
    [/工资.*剥削|剥削.*工资/, ['剩余价值率', '工资形式']]
  ]

  /** Match the curated Chinese reading notes locally, without fetching a page. */
  return function search(query, limit = 5) {
    const n = bounded(limit, catalog.length, 5)
    const raw = String(query ?? '').trim().slice(0, 256)
    if (!raw) return catalog.slice(0, n)
    const q = normalize(raw)
    if (!q) return []
    if (/资本论第(?:二|三|[23])卷/.test(q)) return []
    const chapter = q.match(/资本论(?:第[一1]卷)?第([0-9一二三四五六七八九十]+)章/) ||
      q.match(/^第([0-9一二三四五六七八九十]+)章$/)
    if (chapter) {
      return catalog.filter(r => r.id.startsWith('capital-') &&
        (r.id === 'capital-' + chapter[1].padStart(2, '0') ||
         r.section.startsWith('第' + chapter[1] + '章'))).slice(0, n)
    }
    const weights = new Map([[q, 3]])
    const add = (t, w) => weights.set(t, Math.max(w, weights.get(t) ?? 0))
    // Prefer the longest concept, e.g. 剩余价值率 over 价值.
    let rest = q
    for (const t of terms) {
      if (rest.includes(t)) {
        add(t, 2)
        rest = rest.replaceAll(t, ' ')
      }
    }
    for (const [pattern, hints] of related) {
      if (pattern.test(q)) for (const hint of hints) add(hint, 1)
    }
    for (const word of raw.split(/[\s\p{P}]+/u)) {
      if (word.length >= 2) add(normalize(word), 2)
    }
    const ranked = []
    for (const row of index) {
      let score = row.entry.id === raw ? 1000 : 0
      for (const [t, weight] of weights) {
        if (!t) continue
        const hit = row.title === t ? 16 : row.section.includes(t) ? 12 :
          row.title.includes(t) ? 10 : row.tags.includes(t) ? 9 :
          row.author.includes(t) ? 7 : row.tags.some(tag => tag.includes(t)) ? 4 :
          row.intro.includes(t) ? 2 : 0
        score += hit * weight * Math.min(t.length, 8)
      }
      if (score) ranked.push({ entry: row.entry, score })
    }
    return ranked.sort((a, b) => b.score - a.score).slice(0, n).map(r => r.entry)
  }
}
