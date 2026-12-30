// Collect only expected release assets. Never include the working directory.
import { copyFileSync, existsSync, readFileSync, mkdirSync, writeFileSync, constants, lstatSync } from 'node:fs'
import { resolve, join, basename } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const version = JSON.parse(readFileSync(join(root, 'package.json'))).version
if (!/^\d+\.\d+\.\d+(?:-preview\.\d+)?$/.test(version)) throw new Error('Unexpected version')
const prefix = 'MARX-' + version + '-'
const [windows, linux, android, output] = process.argv.slice(2).map(p => resolve(p))
if (!output) throw new Error('Usage: node packaging/assemble.mjs WINDOWS_DIR LINUX_DIR ANDROID_DIR NEW_OUTPUT_DIR')
const docs = join(root, 'docs')
const files = [
  join(windows,prefix+'win-x64-setup.exe'),join(windows,prefix+'win-x64.zip'),
  join(linux,prefix+'ubuntu-amd64-bootstrap.deb'),join(android,prefix+'android.apk'),
  join(docs,'INSTALL.zh-CN.md'),join(docs,'INSTALL.en.md')
]
const bundled = join(linux,prefix+'ubuntu-amd64.deb')
if (existsSync(bundled)) files.push(bundled)
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const expected = files.map(path => {
  const meta = lstatSync(path)
  if (!meta.isFile() || meta.size === 0) throw new Error('Missing or linked file: '+path)
  return sha(path)+'  '+basename(path)
})
for (const line of expected.slice(0,2)) {
  if (!readFileSync(join(windows,'SHA256SUMS.txt'),'utf8').toLowerCase().split(/\r?\n/).includes(line.toLowerCase()))
    throw new Error('Windows build hash mismatch')
}
mkdirSync(output)
for (const [i,path] of files.entries()) {
  const dest = join(output,basename(path))
  copyFileSync(path,dest,constants.COPYFILE_EXCL)
  if (!expected[i].startsWith(sha(dest)+'  ')) throw new Error('Copy verification failed')
}
writeFileSync(join(output,'SHA256SUMS.txt'),expected.join('\n')+'\n',{flag:'wx'})
console.log(expected.join('\n'))
