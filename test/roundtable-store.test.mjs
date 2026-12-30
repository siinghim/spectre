import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { RoundtableStore } from '../app/roundtable-store.mjs'

const at = '2026-01-02T12:00:00.000Z'
function meeting() {
  return {
    id: randomUUID(), topic: '同一个议题', materials: '“私人材料”\n第二行', ids: ['marx', 'neo'],
    lang: 'zh', query: '公开关键词', sources: [{ no: 1, url: 'https://example.org/' }],
    batches: [{
      meetingId: randomUUID(), at, model: 'mock', provider: 'local', rounds: 2,
      focus: '', turns: [{ phase: 'opening', id: 'marx', text: '原始发言' }], running: true
    }]
  }
}

test('圆桌按最后写入顺序列出摘要，同名同时间的场次独立，重复保存不新增场次', t => {
  const db = new RoundtableStore(':memory:')
  t.after(() => db.close())
  const a = meeting(), b = meeting()
  assert.deepEqual(db.list(), [])
  db.save(a)
  db.save(b)
  const summary = ({ id, topic }) => ({ id, topic, at, rounds: 2 })
  assert.deepEqual(db.list(), [summary(b), summary(a)])
  a.batches[0].running = false
  a.batches[0].finished = true
  assert.equal(db.get(a.id).batches[0].running, true)
  db.save(a)
  assert.deepEqual(db.list(), [summary(a), summary(b)])
  const copy = db.get(a.id)
  copy.batches[0].turns[0].text = '修改副本'
  assert.deepEqual(db.get(a.id), a)
  assert.equal(db.get("' OR 1=1 --"), null)
  assert.equal(db.remove("' OR 1=1 --"), false)
  assert.deepEqual(db.get(b.id), b)
})

test('本地记录按需创建，重启后可多次追加并保留中断前发言，删除只影响选定场次', t => {
  const dir = mkdtempSync(join(tmpdir(), 'marx-test-roundtables-'))
  const file = join(dir, 'profile', 'roundtables.sqlite')
  let db = new RoundtableStore(file)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  assert.equal(existsSync(file), false)
  const a = meeting(), b = meeting()
  db.save(a)
  db.save(b)
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o077, 0)
  db.close()
  db.close()
  db = new RoundtableStore(file)
  assert.deepEqual(db.get(a.id), a)
  Object.assign(a.batches[0], { running: false, finished: true })
  for (let i = 1; i <= 3; i++) {
    const time = new Date(Date.parse(at) + i * 60000).toISOString()
    a.batches.push({
      ...meeting().batches[0], rounds: 1, at: time, focus: '追问' + i,
      turns: [{ phase: 'reply', id: 'neo', text: '回应' + i }], running: false,
      ...(i === 3 ? { problem: 'STOP' } : { finished: true })
    })
    db.save(a)
    assert.deepEqual(db.list()[0], { id: a.id, topic: a.topic, at: time, rounds: 2 + i })
  }
  db.close()
  db = new RoundtableStore(file)
  assert.deepEqual(db.get(a.id), a)
  assert.equal(db.remove(a.id), true)
  assert.equal(db.remove(a.id), false)
  db.close()
  db = new RoundtableStore(file)
  assert.equal(db.get(a.id), null)
  assert.deepEqual(db.get(b.id), b)
  assert.equal(db.list().length, 1)
})
