import { catalog } from './library.mjs'
import { CorpusStoreError, loadCorpus, searchCorpus } from './corpus.mjs'

// These are editorial questions. Only the separate corpus result contains text hits.
const relations = {
  accumulation: {
    label: '竞争与积累', id: 'capital-22', query: '竞争',
    question: '哪一笔收入要转成下一轮生产的条件？若企业暂缓投入，具体会失去哪项订单、技术优势或融资资格？区分自有剩余再投入、借款和股权融资。',
    contrast: '比较单家推迟和同行共同推迟。若需求和技术风险相近，共同推迟消除了客户转单压力，哪些到期付款仍在？租用设备本身推不出必须扩张。'
  },
  realization: {
    label: '商品出售与价值实现', id: 'capital-03', query: '商品的形态变化',
    question: '谁向谁出售什么？区分产品完成、签约、交付验收与回款。某项承诺改变了使用条件、购买资格还是付款时间？计费单位不能当作劳动时间。',
    contrast: '比较有无同一验收条款的订单。若只有要求该条款的客户改变采购，优先查市场准入。若生产本身也变了，再查工序和实际耗时。'
  },
  control: {
    label: '协作与生产指挥权', id: 'capital-11', query: '指挥',
    question: '哪些人的协作形成生产能力？谁协调工序，谁能设定目标、改变定额、否决投产？把产权、日常指挥和对集体成果的处分权分开。',
    contrast: '对照咨询权和有约束力的否决权。遇到同样会损失订单的分歧时，查谁曾让生产计划改变，谁能撤回这一权利。'
  },
  machinery: {
    label: '机器与劳动过程', id: 'capital-13', query: '劳动强度',
    question: '分开设备供应者与使用设备的雇主。哪道工序被替代，哪些监督、返工转给别人？谁能决定省下的时间用于缩时、增产还是减员？',
    contrast: '比较同类订单采用技术前后的用工、实际工时、定额和工资。把外包与无酬时间计入，检验人均产出上升能否由劳动强化解释。'
  },
  piecework: {
    label: '计件工资', id: 'capital-19', query: '计件工资',
    question: '谁规定合格件、派单和奖惩？按件支付怎样把等待、返工或工具成本转给劳动者？计件方式本身不足以判断雇佣关系。',
    contrast: '固定同一批劳动者，把扣除自付成本后的报酬除以含等待的总投入时间。对照单价、订单密度、强度与退出者，检验增收来自提价还是延时。'
  },
  working_day: {
    label: '工作日与集体约束', id: 'capital-08', query: '工作日的界限',
    question: '哪些时间由用工方支配？劳动者怎样借助组织、谈判或公共规则改变工时边界？查实际执行和违规成本。',
    contrast: '对照同一行业规则覆盖内外的打卡、带回家工作和外包工时。法定缩时若伴随隐性加班，名义和实际工作日就会分离。'
  },
  reproduction: {
    label: '劳动力再生产', id: 'capital-21', query: '个人消费',
    question: '劳动者怎样靠工资、家庭照料和公共服务维持下一期生活与劳动？企业节约的开支是否在家庭中变成额外支出或无酬工时？',
    contrast: '对照收入相近但照护服务可及性不同的家庭，追踪自付费用、照护时间与有酬工作时间，区分真正节约劳动和转移负担。'
  },
  distribution: {
    label: '生产条件与分配', id: 'gotha', query: '生产条件',
    question: '哪些人决定如何使用生产资料、如何从总产品中扣除更新和公共需要？区分事后补偿、收入请求权与事前改变生产的权利。',
    contrast: '在补偿额相同的条件下，比较有无共同决策权时投资方向或裁员方案会不会改变。查表决规则、议案和实际执行。'
  }
}

export const relationIds = Object.freeze(Object.keys(relations))
export const relationOptions = relationIds.map(key => key + ' ' + relations[key].label).join('、')

export function politicalEconomy(input, load = loadCorpus) {
  if (!input || Object.keys(input).length !== 1 || !Object.hasOwn(input, 'relation') ||
      !relationIds.includes(input.relation)) throw new Error('请只传入一个有效的 relation 编号。')
  const { id, query, ...guide } = relations[input.relation]
  const { author, work, section, url } = catalog.find(book => book.id === id)
  const result = {
    relation: input.relation,
    scope: 'guide 是 MARX 自拟的分析问题，reading 是书目线索。仅 corpus.passages 是本机清洗稿片段，原页未核。三者均不能证明现实个案。',
    guide, reading: { id, author, work, section, url, query }
  }
  try {
    result.corpus = searchCorpus(load(), query, id)
  } catch (error) {
    const reason = error instanceof CorpusStoreError ? error.message : '本机文献库读取或校验失败。'
    result.corpus = { passages: [], note: reason + '未取得正文，未联网。' }
  }
  return result
}
