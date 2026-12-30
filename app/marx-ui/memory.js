// A session can be pending or unassigned. Never substitute a different project.
function MemoryPanel({ lang, sessionId, useWorkspaces }) {
  const project = useWorkspaces(s => {
    if (!sessionId || s.phase !== 'ready' || s.state !== 'idle' || s.archivedSessionIds.includes(sessionId)) return
    const owners = s.items.filter(w => w.sessionIds.includes(sessionId))
    if (owners.length === 1) return owners[0]
  })
  if (!project?.workspaceId) return null
  return h(MemoryEditor, { key: JSON.stringify([project.workspaceId, sessionId]),
    sessionId, workspaceId: project.workspaceId, title: project.title, lang })
}

function MemoryEditor({ sessionId, workspaceId, title, lang }) {
  const t = (zh, en) => lang === 'en' ? en : zh
  const dialog = React.useRef(null)
  const editor = React.useRef(null)
  const request = React.useRef(null)
  const id = React.useId()
  const [scope, setScope] = React.useState('project')
  const [snapshot, setSnapshot] = React.useState(null)
  const [drafts, setDrafts] = React.useState({})
  const [pendingDelete, setPendingDelete] = React.useState(null)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState('')
  const data = snapshot?.[scope]
  const draft = drafts[scope] ?? { text: '' }
  const length = Array.from(draft.text).length
  const editing = Boolean(draft.id)
  const conflict = editing && data && data.notes.find(note => note.id === draft.id)?.text !== draft.original
  const full = data && !editing && data.notes.length >= 40
  const label = t('记忆', 'Memory')
  const personal = scope === 'personal'

  React.useEffect(() => () => request.current?.abort(), [])

  function setDraft(value) {
    setDrafts(previous => ({ ...previous, [scope]: value }))
  }

  async function update(action, fields = {}) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    const timer = setTimeout(() => controller.abort(), 12000)
    setLoading(true)
    setError('')
    setPendingDelete(null)
    try {
      const payload = { sessionId, workspaceId, action }
      if (action !== 'read') Object.assign(payload, { scope, revision: data.revision }, fields)
      const result = await fetch('/marx/memory', {
        method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-Marx-Client': '1' },
        body: JSON.stringify(payload), signal: controller.signal
      })
      if (!result.ok) {
        setError(result.status === 409 ? 'conflict' : 'failed')
        return
      }
      const next = await result.json()
      if (!next.project || !next.personal) throw new Error('Invalid memory response')
      setSnapshot(next)
      if (action === 'save') setDraft(undefined)
    } catch {
      setError('failed')
    } finally {
      clearTimeout(timer)
      request.current = null
      setLoading(false)
    }
  }

  function open() {
    dialog.current.showModal()
    if (!request.current) {
      setSnapshot(null)
      update('read')
    }
  }
  function changeScope(next) {
    setScope(next)
    setPendingDelete(null)
  }
  function exportNotes() {
    const value = { scope, ...(personal ? {} : { project: title }), notes: data.notes }
    const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'MARX-' + scope + '-' + new Date().toISOString().slice(0, 10) + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const button = (text, onClick, props) => h('button', { type: 'button', onClick, ...props }, text)
  const busy = loading || !!error
  const tab = (key, text) => button(text, () => changeScope(key), {
    disabled: loading, 'aria-pressed': scope === key, 'data-scope': key
  })
  const entry = note => h('li', { key: note.id },
    h('p', null, note.text),
    h('div', { className: 'mx-memory-row' },
      pendingDelete === note.id ? h(React.Fragment, null,
        h('span', { role: 'alert' }, t('删除这条记忆？', 'Delete this note?')),
        button(t('取消', 'Cancel'), () => setPendingDelete(null)),
        button(t('确认删除', 'Confirm deletion'), () => update('delete', { id: note.id }),
          { className: 'mx-memory-confirm', disabled: busy }))
      : h(React.Fragment, null,
        h('span', null, new Date(note.updatedAt).toLocaleDateString(lang)),
        button(t('编辑', 'Edit'), () => {
          setDraft({ id: note.id, text: note.text, original: note.text })
          setPendingDelete(null)
          editor.current.focus()
        }, { className: 'mx-memory-edit', disabled: busy || !!draft.text || editing }),
        button(t('删除', 'Delete'), () => setPendingDelete(note.id),
          { className: 'mx-memory-delete', disabled: busy || note.id === draft.id }))))

  return h(React.Fragment, null,
    h('button', { type: 'button', className: 'mx-memory-open', title: label, 'aria-label': label,
      'aria-haspopup': 'dialog', 'aria-controls': id, onClick: open },
      h('svg', { viewBox: '0 0 24 24', width: 17, height: 17, 'aria-hidden': true, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' },
        h('path', { d: 'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6V3ZM3 7h5M3 12h5M3 17h5M12 8h4M12 12h4' })),
      h('span', null, label)),
    h('dialog', { className: 'mx-memory', lang, id, ref: dialog, 'aria-labelledby': id + '-title',
      onClose: () => setPendingDelete(null),
      onClick: e => { if (e.target === dialog.current) dialog.current.close() },
      onKeyDown: e => {
        e.stopPropagation()
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.preventDefault()
          if (pendingDelete) setPendingDelete(null)
          else dialog.current.close()
        }
      } },
      h('div', { className: 'mx-memory-row mx-memory-heading' },
        h('h2', { id: id + '-title' }, t('学习记忆', 'Learning memory')),
        button('×', () => dialog.current.close(), { 'aria-label': t('关闭记忆', 'Close memory') })),
      h('div', { className: 'mx-memory-tabs', role: 'group', 'aria-label': t('记忆范围', 'Memory scope') },
        tab('project', t('本项目', 'This project')), tab('personal', t('个人偏好', 'Personal preferences'))),
      h('div', { className: 'mx-memory-body', key: scope },
        h('div', { className: 'mx-memory-row' },
          h('strong', null, personal ? t('所有项目共用', 'Shared across projects') : title),
          data && button(t('用于对话', 'Use in chat'), () => update('toggle', { enabled: !data.enabled }),
            { role: 'switch', 'aria-checked': data.enabled, disabled: busy, className: 'mx-memory-toggle' })),
        h('p', { className: 'mx-memory-help' },
          t('仅保存你手动添加的笔记。开启后，近期笔记会随之后的提问发给模型。关闭或删除不会清除已发送的聊天记录。',
            'Only notes you save here are stored. When enabled, recent notes go to the model with future questions. Turning this off or deleting a note leaves past chats intact.')),
        loading && h('p', { role: 'status' }, t('正在同步…', 'Updating…')),
        error && h('div', { className: 'mx-memory-row', role: 'alert' },
          h('span', null, error === 'conflict'
            ? t('笔记已在别处更新。请刷新后核对，草稿会保留。', 'Notes changed elsewhere. Refresh to review them. Your draft stays here.')
            : t('无法同步笔记。请检查连接后刷新。', 'Could not sync. Check your connection and refresh.')),
          button(t('刷新', 'Refresh'), () => update('read'))),
        data && h(React.Fragment, null,
          h('textarea', { ref: editor, value: draft.text, rows: 3, maxLength: 1200, readOnly: loading,
            'aria-invalid': length > 600,
            'aria-label': personal ? t('个人偏好', 'Personal preference') : t('项目笔记', 'Project note'),
            onChange: e => setDraft({ ...draft, text: e.target.value }),
            placeholder: personal
              ? t('例如，先用生活中的例子说明，再介绍术语。', 'For example, start with an everyday example before introducing terms.')
              : t('例如，读到《资本论》第八章，下次讨论工作日的界限。', 'For example, next time discuss the limits of the working day in Chapter 8 of Capital.') }),
          conflict && h('p', { role: 'alert' },
            t('原笔记已更改或删除。请保留为新草稿或取消编辑。', 'The original changed or was deleted. Keep a new draft or cancel.')),
          full && h('p', { role: 'alert' }, t('已满 40 条，请先删除一条。', 'Limit of 40 reached. Delete a note first.')),
          h('div', { className: 'mx-memory-row' },
            h('span', { role: length > 600 ? 'alert' : undefined }, length + ' / 600'),
            (editing || draft.text) && button(t('取消', 'Cancel'), () => setDraft(undefined), { disabled: loading }),
            conflict ? button(t('转为新草稿', 'Keep as new'), () => setDraft({ text: draft.text }))
              : button(editing ? t('保存修改', 'Save changes') : t('保存笔记', 'Save note'),
                () => update('save', { text: draft.text.trim(), id: draft.id }),
                { className: 'mx-memory-save', disabled: busy || full || length > 600 || !draft.text.trim() })),
          h('div', { className: 'mx-memory-row mx-memory-count' },
            h('span', null, t('已保存', 'Saved') + ' · ' + data.notes.length + ' / 40'),
            button(t('导出 JSON', 'Export JSON'), exportNotes, { className: 'mx-memory-export', disabled: busy || !data.notes.length })),
          h('ul', { className: 'mx-memory-notes' }, data.notes.map(entry)))))
  )
}
