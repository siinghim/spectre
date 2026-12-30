// The bootstrap package needs no Linux tools. The full build uses the same
// manifest, then hands the native runtime tree and its symlinks to dpkg-deb.
import { dirname, join, resolve } from 'node:path'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { bootstrapDeb } from './deb.mjs'

const root = realpathSync(resolve(import.meta.dirname, '../..'))
const [mode, output] = process.argv.slice(2)
const bootstrap = mode === '--bootstrap'
if ((!bootstrap && mode !== '--stage') || !output)
  throw new Error('Usage: node packaging/linux/build.mjs --bootstrap OUTPUT_DIR | --stage EMPTY_PACKAGE_ROOT')
const read = name => {
  const full = join(root, name)
  if (realpathSync(full) !== full) throw new Error('Unexpected symlink: ' + name)
  return readFileSync(full)
}
const { version, dependencies } = JSON.parse(read('package.json'))
if (!/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(version) ||
    JSON.parse(read('app/marx-ui/package.json')).version !== version ||
    !read('app/mcp.mjs').includes("version: '" + version + "'") ||
    !read('pnpm-lock.yaml').includes("specifier: " + dependencies['@deepseek-ai/dsh']) ||
    !['MARX_PROFILE_DIR', 'MARX_RUNTIME_DIR'].every(k => read('launch.mjs').includes(k)))
  throw new Error('Inconsistent version, dependency lock or missing per-user launcher support.')

const files = []
const add = (name, bytes, mode = 0o644) => files.push({ name, bytes, mode })
const app = 'usr/lib/gongdu-marx/'
const docs = 'usr/share/doc/gongdu-marx/'
const modules = [
  'advanced', 'archive-worker', 'archive', 'argument', 'bilingual', 'books25', 'corpus',
  'discovery', 'epwt', 'guide', 'indicators', 'labs', 'library', 'marx-host', 'marx-models',
  'mcp', 'memory-context', 'memory-store', 'papers25', 'policy', 'political-economy', 'public-request', 'research',
  'roundtable', 'roundtable-store', 'roundtable-search', 'search'
]
for (const file of [
  'launch.mjs', 'package.json', '共读练习.html',
  ...modules.map(name => 'app/' + name + '.mjs'),
  'app/cordis.patch.yml', 'app/marx.patch.yml', 'app/tutor.md', 'app/roundtable-schools.json',
  'app/catalog/library.json', 'app/catalog/library.en.json', 'app/catalog/international.json',
  'app/catalog/perspectives.json', 'app/catalog/policy-data.json', 'app/catalog/resource-sites.json',
  'app/marx-ui/index.js', 'app/marx-ui/client.js', 'app/marx-ui/package.json',
  'app/vendor/argdown.cjs', 'app/vendor/argdown-LICENSE.txt', 'app/vendor/logi-operations.mjs',
  'app/vendor/logi.js-0.1.8-LICENSE.txt', 'app/vendor/ml-matrix.cjs',
  'app/vendor/ml-matrix-6.15.1-LICENSE.txt', 'app/vendor/ml-matrix-dependencies.txt'
]) add(app + file, read(file))
if (bootstrap) {
  add(app + 'pnpm-lock.yaml', read('pnpm-lock.yaml'))
  add(app + 'setup-runtime.sh', read('packaging/linux/setup-runtime.sh'))
}
add('usr/bin/marx', read('packaging/linux/marx'), 0o755)
add('usr/share/applications/gongdu-marx.desktop', read('packaging/linux/gongdu-marx.desktop'))
add('usr/share/icons/hicolor/scalable/apps/gongdu-marx.svg', read('app/marx-ui/mark.svg'))
add(docs + 'copyright', read('LICENSE'))
for (const file of ['INSTALL.zh-CN.md', 'INSTALL.en.md', '使用指南.md', '语料管理.md', 'MARX-政治经济学导航.html'])
  add(docs + file, read('docs/' + file))

// The bundled package supersedes the bootstrap of the same upstream version.
const control = Buffer.from([
  'Package: gongdu-marx',
  'Version: ' + version.replace('-', '~') + (bootstrap ? '-0bootstrap1' : '-1'),
  'Architecture: amd64',
  'Section: education',
  'Priority: optional',
  'Maintainer: MARX project <siinghim@users.noreply.github.com>',
  'Homepage: https://github.com/siinghim/spectre',
  'Depends: bash, coreutils, util-linux, xdg-utils, ca-certificates, libc6 (>= 2.28), libstdc++6, libgcc-s1' +
    (bootstrap ? ', curl, tar, xz-utils' : ''),
  'Description: MARX political economy study companion',
  ' Read and discuss political economy in your local browser.',
  bootstrap ? ' Offline practice included. First interactive use offers to download Node and DSH.' :
    ' Node and DeepSeek Harness are bundled for offline installation.',
  ''
].join('\n'))
if (bootstrap) {
  mkdirSync(output, { recursive: true })
  const target = join(output, 'MARX-' + version + '-ubuntu-amd64-bootstrap.deb')
  writeFileSync(target, bootstrapDeb(files, control), { flag: 'wx' })
  console.log(target)
} else {
  add('DEBIAN/control', control)
  for (const { name, mode, bytes } of files) {
    const target = join(output, name)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, bytes, { flag: 'wx', mode })
  }
}
