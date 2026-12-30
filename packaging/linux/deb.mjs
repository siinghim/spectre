// Minimal cross-platform Debian 2.0 archive for a fixed manifest of small
// regular files. No maintainer scripts, links or host file metadata.
import { gzipSync } from 'node:zlib'

const epoch = Number(process.env.SOURCE_DATE_EPOCH || 0)
const octal = (number, digits) => number.toString(8).padStart(digits, '0')
function tarGzip(entries) {
  const chunks = []
  const seen = new Set()
  function append(name, bytes, mode, type) {
    if (Buffer.byteLength(name) > 100 || seen.has(name) || bytes.length >= 2 ** 33)
      throw new Error('Duplicate or oversized tar entry: ' + name)
    seen.add(name)
    const h = Buffer.alloc(512)
    h.write(name)
    h.write(octal(mode, 7), 100)
    h.write('0000000\0' + '0000000', 108)
    h.write(octal(bytes.length, 11), 124)
    h.write(octal(epoch, 11), 136)
    h.fill(32, 148, 156)
    h.write(type, 156)
    h.write('ustar\0' + '00', 257)
    h.write('root', 265)
    h.write('root', 297)
    h.write(octal(h.reduce((a, b) => a + b), 6) + '\0 ', 148)
    chunks.push(h, bytes, Buffer.alloc((512 - bytes.length % 512) % 512))
  }
  for (const { name, bytes, mode } of entries) {
    if (name.split('/').some(p => !p || p === '.' || p === '..' || /[\\:\x00-\x1f]/.test(p)))
      throw new Error('Invalid tar path: ' + name)
    let prefix = './'
    for (const dir of name.split('/').slice(0, -1)) {
      prefix += dir + '/'
      if (!seen.has(prefix)) append(prefix, Buffer.alloc(0), 0o755, '5')
    }
    append('./' + name, bytes, mode, '0')
  }
  chunks.push(Buffer.alloc(1024))
  return gzipSync(Buffer.concat(chunks), { level: 9 })
}

export function bootstrapDeb(files, control) {
  if (!Number.isSafeInteger(epoch) || epoch < 0 || epoch >= 2 ** 33) throw new Error('Invalid build timestamp')
  const parts = [Buffer.from('!<arch>\n')]
  function member(name, data) {
    const header = [name, epoch, 0, 0, '100644', data.length]
      .map((v, i) => String(v).padEnd([16, 12, 6, 6, 8, 10][i])).join('')
    parts.push(Buffer.from(header + '\x60\n'), data)
    if (data.length % 2) parts.push(Buffer.from('\n'))
  }
  member('debian-binary', Buffer.from('2.0\n'))
  member('control.tar.gz', tarGzip([{ name: 'control', bytes: control, mode: 0o644 }]))
  member('data.tar.gz', tarGzip(files))
  return Buffer.concat(parts)
}
