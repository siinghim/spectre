import { closeSync, mkdirSync, openSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// Local to a DSH profile, separate from chat history and model memory.
export class RoundtableStore {
  #file
  #db

  constructor(file) {
    this.#file = file
  }

  #open() {
    if (this.#db) return this.#db
    if (this.#file !== ':memory:') {
      mkdirSync(dirname(this.#file), { recursive: true, mode: 0o700 })
      // Restrict new transcripts even in an existing shared directory.
      closeSync(openSync(this.#file, 'a', 0o600))
    }
    const db = new DatabaseSync(this.#file, { timeout: 2000 })
    try {
      db.exec(`
        PRAGMA secure_delete = ON;
        CREATE TABLE IF NOT EXISTS roundtables (
          saved INTEGER PRIMARY KEY,
          id TEXT UNIQUE NOT NULL,
          topic TEXT NOT NULL,
          at TEXT NOT NULL,
          rounds INTEGER NOT NULL,
          transcript TEXT NOT NULL
        ) STRICT;
      `)
    } catch (error) {
      db.close()
      throw error
    }
    this.#db = db
    return db
  }

  // The host owns validation and scheduling. Each snapshot replaces one row
  // atomically and gets a new sequence number, even for simultaneous timestamps.
  save(item) {
    const { id, topic, batches } = item
    const rounds = batches.reduce((count, batch) => count + batch.rounds, 0)
    this.#open().prepare(`
      INSERT OR REPLACE INTO roundtables (id, topic, at, rounds, transcript)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, topic, batches.at(-1).at, rounds, JSON.stringify(item))
  }

  list() {
    return this.#open().prepare(
      'SELECT id, topic, at, rounds FROM roundtables ORDER BY saved DESC'
    ).all().map(row => ({ ...row }))
  }

  get(id) {
    const row = this.#open().prepare('SELECT transcript FROM roundtables WHERE id = ?').get(id)
    return row ? JSON.parse(row.transcript) : null
  }

  remove(id) {
    return this.#open().prepare('DELETE FROM roundtables WHERE id = ?').run(id).changes > 0
  }

  close() {
    if (this.#db?.isOpen) this.#db.close()
  }
}
