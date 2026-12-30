import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { MemoryStore } from '../app/memory-store.mjs'

const save = (text, revision = 0, scope = 'project') => ({ action: 'save', scope, revision, text })
const remove = (id, revision) => ({ action: 'delete', scope: 'project', revision, id })
const toggle = (enabled, revision, scope = 'project') => ({ action: 'toggle', scope, revision, enabled })

function open(t, file = ':memory:') {
  const store = new MemoryStore(file)
  t.after(() => store.close())
  return store
}

test('个人记忆跨项目共享，项目笔记按工作区精确隔离，禁止用其他范围的 ID 改写', t => {
  const db = open(t)
  assert.equal(db.recall('A'), '')
  const pref = db.mutate('A', save(' 习惯先举例 ', 0, 'personal')).personal.notes[0]
  assert.equal(pref.text, '习惯先举例')
  const note = db.mutate('A', save('讨论工资形式')).project.notes[0]
  assert.ok(Number.isFinite(Date.parse(note.updatedAt)))
  for (const id of ['A1', 'a', 'personal', 'project:A', 'A/1', "x' OR 1=1 --"]) {
    assert.deepEqual(db.read(id).project.notes, [])
    assert.deepEqual(db.read(id).personal.notes, [pref])
    assert.doesNotMatch(db.recall(id), /工资形式/)
    assert.throws(() => db.mutate(id, { ...save('覆盖'), id: note.id }), { code: 'INVALID' })
    assert.throws(() => db.mutate(id, remove(note.id, 0)), { code: 'INVALID' })
  }
  assert.throws(() => db.mutate('A', remove(pref.id, 1)), { code: 'INVALID' })
  assert.deepEqual(db.read('A').project.notes, [note])
})

test('跨连接的旧版本不能覆盖新笔记，重启后记忆、删除及停用状态可恢复', t => {
  const dir = mkdtempSync(join(tmpdir(), 'marx-test-memory-'))
  const file = join(dir, 'memory', 'test.db')
  const handles = new Set()
  function connect() {
    const db = new MemoryStore(file)
    handles.add(db)
    return db
  }
  t.after(() => {
    for (const db of handles) db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const first = connect()
  const second = connect()
  const stale = second.read('A')
  const note = first.mutate('A', save('项目一')).project.notes[0]
  assert.throws(() => second.mutate('A', save('项目二', stale.project.revision)), { code: 'CONFLICT' })
  second.mutate('A', save('个人', 0, 'personal'))
  assert.throws(() => first.mutate('B', toggle(false, 0, 'personal')), { code: 'CONFLICT' })
  second.mutate('A', toggle(false, 1))
  first.close()
  second.close()
  const reopened = connect()
  assert.equal(reopened.read('A').project.enabled, false)
  assert.deepEqual(reopened.read('A').project.notes, [note])
  assert.doesNotMatch(reopened.recall('A'), /项目一/)
  reopened.mutate('A', remove(note.id, 2))
  reopened.close()
  const again = connect()
  assert.deepEqual(again.read('A').project, { enabled: false, revision: 3, notes: [] })
  assert.deepEqual(again.read('B').project, { enabled: true, revision: 0, notes: [] })
  assert.throws(() => again.mutate('A', save('重放')), { code: 'CONFLICT' })
})

test('拒绝空项目、错误字段、无效字符和超长笔记，失败不会修改版本或原文', t => {
  const db = open(t)
  for (const id of [null, undefined, 1, {}, '', ' ', 'A ', 'A\0b', '\ud800']) {
    assert.throws(() => db.read(id), { code: 'INVALID' })
    assert.throws(() => db.mutate(id, save('x', 0, 'personal')), { code: 'INVALID' })
  }
  const state = db.mutate('A', save('原文'))
  const id = state.project.notes[0].id
  for (const change of [null, [], {}, save('x', -1), save('x', 0, 'global'), save('x', '1'),
    remove(undefined, 1), toggle(1, 1), { ...save('x', 1), workspaceId: 'B' },
    ...[' ', 1, '', '字'.repeat(601), 'X\0', '\udfff'].map(text => ({ ...save(text, 1), id }))]) {
    assert.throws(() => db.mutate('A', change), { code: 'INVALID' })
  }
  assert.deepEqual(db.read('A'), state)
})

test('每个范围最多 40 条，编辑保留 ID，最近条目优先，召回不截断 JSON', t => {
  const db = open(t)
  for (let i = 0; i < 40; i++) db.mutate('A', save('章'.repeat(598) + String(i).padStart(2, '0'), i))
  assert.throws(() => db.mutate('A', save('超出上限', 40)), { code: 'INVALID' })
  const original = db.read('A').project.notes.at(-1)
  const updated = db.mutate('A', { ...save('第一章\n"价值" {{原著}}', 40), id: original.id }).project.notes
  assert.equal(updated.length, 40)
  assert.equal(updated[0].id, original.id)
  assert.ok(updated[1].text.endsWith('39'))
  db.mutate('A', save('新手', 0, 'personal'))
  const context = db.recall('A')
  assert.ok(context.length <= 3000)
  const selected = JSON.parse(context.split('\n')[1])
  assert.deepEqual(selected.personal, ['新手'])
  assert.deepEqual(selected.project, updated.slice(0, selected.project.length).map(n => n.text))
  assert.ok(selected.project.length > 1)
  db.mutate('A', toggle(false, 1, 'personal'))
  assert.doesNotMatch(db.recall('A'), /新手/)
  db.mutate('A', toggle(false, 41))
  assert.equal(db.recall('A'), '')
  db.mutate('A', toggle(true, 42))
  assert.match(db.recall('A'), /第一章/)
})
