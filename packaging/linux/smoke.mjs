// Check a real first launch in a throwaway profile. Never print the login URL.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readdirSync, readlinkSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, join, sep } from 'node:path'
import { createInterface } from 'node:readline'

// A package that resolves back into the build machine's pnpm store would
// appear to work on the runner while breaking after installation.
const modules = join(dirname(process.execPath), 'node_modules')
for (const entry of readdirSync(modules, { withFileTypes: true, recursive: true })) {
  if (!entry.isSymbolicLink()) continue
  const path = join(entry.parentPath, entry.name)
  assert.ok(!isAbsolute(readlinkSync(path)) && realpathSync(path).startsWith(modules + sep),
    'Non-portable dependency: ' + path)
}

const server = spawn(process.argv[2], ['--no-open'], { stdio: ['ignore', 'pipe', 'pipe'] })
const done = once(server, 'exit')
const deadline = setTimeout(() => server.kill('SIGKILL'), 90_000)
try {
  const address = await new Promise((resolve, reject) => {
    for (const input of [server.stdout, server.stderr]) {
      createInterface({ input }).on('line', line => {
        const match = line.replace(/\x1b\[[0-9;]*m/g, '').match(/^\s*dsh web:\s*(http:\/\/127\.0\.0\.1:\d{1,5}\/\S*)/)
        if (match) resolve(new URL(match[1]))
      })
    }
    done.then(() => reject(new Error('MARX exited before announcing its local URL')), reject)
  })
  assert.equal(address.hostname, '127.0.0.1')
  const request = (url, options) => fetch(url, {
    ...options, redirect: 'manual', signal: AbortSignal.timeout(10_000)
  })
  const { origin } = address
  const login = await request(address)
  assert.equal(login.status, 303)
  const cookie = login.headers.getSetCookie().map(v => v.split(';')[0]).join('; ')
  await login.body?.cancel()
  assert.ok(cookie)
  const page = await request(origin, { headers: { cookie } })
  assert.equal(page.status, 200)
  assert.match(page.headers.get('content-type'), /^text\/html/)
  await page.body?.cancel()
  // A working DSH shell alone is insufficient. Check the MARX plugin without
  // sending a prompt or incurring a model call.
  const info = await request(origin + '/marx/roundtable/info', {
    method: 'POST', body: '{}', headers: { origin, cookie, 'content-type': 'application/json', 'x-marx-client': '1' }
  })
  assert.equal(info.status, 200)
  assert.equal(typeof (await info.json()).model, 'string')
  console.log('MARX loopback UI and roundtable plugin are reachable.')
} finally {
  server.kill('SIGTERM')
  await done
  clearTimeout(deadline)
}
