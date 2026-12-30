import makeArgdown from './vendor/argdown.cjs'

// Only the Argdown lexer and grammar are loaded. The tree is local to each
// synchronous call. No file includes, HTML rendering or document plugins.
let argdownEngine
function argumentProblem(code, line) {
  const messages = {
    size: '请提供 1 至 3000 个字符的论证文本。',
    lines: '请写一条主张和至少一项理由，总计不超过 24 行。',
    text: '每行最多 180 个字符。请用空格缩进，移除制表符或控制字符。',
    root: '首行直接写主张，不缩进。',
    layout: '每层缩进两个空格，最多四层。用 + 或 - 加一个空格，再写理由。',
    syntax: '请用单个主张和逐行缩进的支持、反对理由，不支持其他 Argdown 结构。'
  }
  const err = new Error((line ? '第 ' + line + ' 行，' : '') + messages[code])
  err.code = code
  err.line = line
  throw err
}

export function argumentMap(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Reflect.ownKeys(input).length !== 1) argumentProblem('size')
  const source = Object.getOwnPropertyDescriptor(input, 'source')?.value
  if (typeof source !== 'string' || source.length > 3000 || !source.trim()) argumentProblem('size')
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  while (lines.length && !lines.at(-1).trim()) lines.pop()
  if (lines.length < 2 || lines.length > 24) argumentProblem('lines')

  // Check limits before lexing. Keep the reader's original wording for each
  // node, using Argdown's AST (not indentation alone) to determine its edges.
  let previous = 0
  const labels = lines.map((raw, i) => {
    if (raw.length > 180 || /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u.test(raw)) argumentProblem('text', i+1)
    const line = raw.trimEnd()
    if (!i) {
      if (!line || /^(?:\s|[+-]\s)/u.test(line)) argumentProblem('root', 1)
      return line
    }
    const row = /^( {2,8})[+-] (\S.*)$/u.exec(line)
    if (!row || row[1].length % 2 || row[1].length > previous + 2) argumentProblem('layout', i+1)
    previous = row[1].length
    return row[2]
  })

  const {parser, tokenize} = argdownEngine ??= makeArgdown()
  let tree
  try {
    parser.input = tokenize(lines.join('\n')).tokens
    tree = parser.argdown()
    if (parser.errors.length) tree = null
  } catch {
    // Do not leak raw parser diagnostics or retain a partial map.
    tree = null
  } finally {
    parser.input = []
  }
  if (tree?.children?.length !== 1) argumentProblem('syntax')
  const nodes = [], edges = []
  function visit(item, parent, relation, depth) {
    const id = nodes.length + 1
    if (!['statement','argument'].includes(item?.name) || item.startLine !== id || !labels[id-1] || depth > 4) argumentProblem('syntax', id)
    if (parent && !lines[id-1].startsWith('  '.repeat(depth) + (relation === 'support' ? '+ ' : '- '))) argumentProblem('syntax', id)
    nodes.push({id, text: labels[id-1], depth})
    if (parent) edges.push({from: id, to: parent, relation})
    const links = item.children.find(child => child.name === 'relations')
    if (!links) return
    for (const branch of links.children) {
      if (branch.type !== 'rule-node') continue // Indent and dedent tokens.
      const role = branch.name === 'outgoingSupport' ? 'support' : branch.name === 'outgoingAttack' ? 'attack' : null
      if (!role || branch.children.length !== 2) argumentProblem('syntax', branch.startLine)
      visit(branch.children[1], id, role, depth + 1)
    }
  }
  visit(tree.children[0], null, null, 0)
  if (nodes.length !== labels.length) argumentProblem('syntax')
  return {nodes, edges}
}
