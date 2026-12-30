import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'

const root = fileURLToPath(new URL('.', import.meta.url))
const here = (...parts) => resolve(root, ...parts)

// Ask Windows which proxy it already uses for the library. A fixed command,
// run once at startup, receives no model content or user-supplied arguments.
export function libraryProxy() {
  if (process.env.HTTPS_PROXY) return process.env.HTTPS_PROXY
  if (process.platform !== 'win32' || !process.env.SystemRoot) return ''
  const binary = resolve(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
  const lookup = `$u=[uri]'https://www.marxists.org/chinese/'
    $p=[System.Net.WebRequest]::GetSystemWebProxy()
    if (-not $p.IsBypassed($u)) { $p.GetProxy($u).AbsoluteUri }`
  try {
    const result = execFileSync(binary, ['-NoProfile', '-NonInteractive', '-Command', lookup], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 4000, windowsHide: true
    }).trim()
    if (!result) return ''
    const url = new URL(result)
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.origin
  } catch { /* If no system proxy is available, use Node's direct connection. */ }
  return ''
}

async function main() {
  const dependencies = process.platform === 'linux' && process.env.MARX_RUNTIME_DIR
    ? resolve(process.env.MARX_RUNTIME_DIR, 'node_modules') : 'node_modules'
  const cli = [dependencies, '.runtime/node_modules'].map(base =>
    here(base, '@deepseek-ai/dsh/lib/bin.js')).find(path => existsSync(path))
  if (!cli) {
    console.error('未找到 DeepSeek Harness。请在项目目录中运行 npm install --ignore-scripts，再启动共读。')
    process.exitCode = 1
    return
  }
  process.chdir(root)
  // Keep the study profile and history separate from any existing DSH setup.
  process.env.DSH_HOME = process.platform === 'linux' && process.env.MARX_PROFILE_DIR
    ? resolve(process.env.MARX_PROFILE_DIR) : here('.local-data')
  process.env.DSH_TELEMETRY_DISABLED = '1'
  process.env.MARX_MCP = here('app', 'mcp.mjs')
  process.env.MARX_TUTOR = here('app', 'tutor.md')
  process.env.MARX_HTTPS_PROXY = libraryProxy()
  const flags = process.argv.slice(2)
  process.argv = [process.execPath, cli, 'web', '--patch', here('app', 'cordis.patch.yml')]
  if (!flags.includes('--classic')) process.argv.push('--patch', here('app', 'marx.patch.yml'))
  if (flags.includes('--dump-config')) process.argv.push('--dump-config')
  else {
    process.argv.push('--host', '127.0.0.1', '--port', '0')
    if (flags.includes('--no-open')) process.argv.push('--no-open')
  }
  const { runCli } = await import(pathToFileURL(cli).href)
  // A desktop window owns its child. Let Harness flush the session before exit.
  if (process.env.MARX_DESKTOP === '1' && flags.includes('--no-open')) {
    process.stdin.once('end', () => {
      if (!process.emit('SIGTERM')) process.exit(0)
    })
    process.stdin.resume()
  }
  await runCli()
}
if (import.meta.main) await main()
