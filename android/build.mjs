// JDK 17, Android SDK Platform 35 and Build Tools 35.0.0. No Gradle or network.
import { spawnSync } from 'node:child_process'
import { readFileSync, existsSync, mkdirSync, mkdtempSync, copyFileSync, constants, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const env = process.env
const root = resolve(import.meta.dirname, '..')
const { version } = JSON.parse(readFileSync(join(root, 'package.json')))
const parts = /^(\d+)\.(\d+)\.(\d+)(?:-preview\.(\d+))?$/.exec(version)
assert(parts, 'Expected x.y.z or x.y.z-preview.n')
const [major,minor,patch,preview] = parts.slice(1).map(x => x === undefined ? 99 : Number(x))
assert(minor < 100 && patch < 100 && (parts[4] === undefined || preview < 99))
const code = String(((major*100+minor)*100+patch)*100+preview)
const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT
const build = env.MARX_BUILD_TOOLS || join(sdk, 'build-tools','35.0.0')
const platform = env.MARX_ANDROID_JAR || join(sdk,'platforms','android-35','android.jar')
const binary = name => name + (process.platform === 'win32' ? '.exe' : '')
const jdk = name => env.JAVA_HOME ? join(env.JAVA_HOME,'bin',binary(name)) : binary(name)
const tool = name => join(build, binary(name))
const output = resolve(process.argv[2] || 'dist')
const dest = join(output,'MARX-'+version+'-android.apk')
const keystore = env.MARX_KEYSTORE && resolve(env.MARX_KEYSTORE)
assert(keystore && existsSync(keystore) && env.MARX_STORE_PASSWORD, 'Set MARX_KEYSTORE and MARX_STORE_PASSWORD')
assert(!existsSync(dest), 'Refusing to replace an existing APK')
assert(existsSync(platform) && existsSync(tool('aapt2')), 'Android SDK not found')
const work = mkdtempSync(join(tmpdir(), 'marx-apk-'))
const runEnv = {...env}
delete runEnv.MARX_STORE_PASSWORD
delete runEnv.MARX_KEY_PASSWORD
function run(exe, args, signing = false) {
  const result = spawnSync(exe, args, {cwd:work,encoding:'utf8',windowsHide:true,env:signing ? env : runEnv})
  if (result.error) throw result.error
  if (result.stderr) process.stderr.write(result.stderr)
  if (result.status !== 0) throw new Error(exe+' failed ('+result.status+'): '+result.stdout)
  return result.stdout
}
const signer = (...args) => run(jdk('java'), ['-jar',join(build,'lib','apksigner.jar'),...args],args[0] === 'sign')
try {
  for (const dir of ['classes','dex']) mkdirSync(join(work,dir))
  console.log(run(process.execPath,[join(root,'android','prepare-assets.mjs'),'assets']).trim())
  run(tool('aapt2'),['compile','--dir',join(root,'android','res'),'-o','res.zip'])
  run(tool('aapt2'),['link','-o','base.apk','--manifest',join(root,'android','AndroidManifest.xml'),
    '-I',platform,'-A','assets','--version-name',version,'--version-code',code,'res.zip'])
  const src = join(root,'android','src','org','siinghim','marx')
  run(jdk('javac'),['--release','8','-encoding','UTF-8','-classpath',platform,'-d','classes',
    ...readdirSync(src).filter(n=>n.endsWith('.java')).map(n=>join(src,n))])
  run(jdk('jar'),['cf','app.jar','-C','classes','.'])
  run(jdk('java'),['-cp',join(build,'lib','d8.jar'),'com.android.tools.r8.D8',
    '--release','--min-api','26','--lib',platform,'--output','dex','app.jar'])
  run(jdk('jar'),['uf','base.apk','-C','dex','classes.dex'])
  run(tool('zipalign'),['-p','4','base.apk','aligned.apk'])
  signer('sign','--ks',keystore,'--ks-key-alias',env.MARX_KEY_ALIAS || 'marx',
    '--ks-pass','env:MARX_STORE_PASSWORD','--key-pass',env.MARX_KEY_PASSWORD ? 'env:MARX_KEY_PASSWORD' : 'env:MARX_STORE_PASSWORD',
    '--v4-signing-enabled','false','--out','signed.apk','aligned.apk')
  const verified = signer('verify','--verbose','--print-certs','signed.apk')
  assert.match(verified,/Verified using v2 scheme .*: true/)
  console.log(verified.trim())
  run(tool('zipalign'),['-c','-p','4','signed.apk'])
  const info = run(tool('aapt'),['dump','badging','signed.apk'])
  assert(info.includes("package: name='org.siinghim.marx' versionCode='"+code+"' versionName='"+version+"'"))
  for (const label of ["sdkVersion:'26'","targetSdkVersion:'35'","launchable-activity: name='org.siinghim.marx.MainActivity'"])
    assert(info.includes(label),label+' missing')
  assert.deepEqual([...info.matchAll(/^uses-permission: name='([^']+)'/gm)].map(m=>m[1]), ['android.permission.INTERNET'])
  assert(!info.includes('application-debuggable'))
  const entries = run(jdk('jar'),['tf','signed.apk']).trim().split(/\r?\n/)
  assert.deepEqual(entries.filter(e=>e.startsWith('assets/')),['assets/index.html'])
  assert(entries.includes('classes.dex') && !entries.some(e=>/\.p12|\.jks|\.key|\.local-data|\.credentials/i.test(e)))
  mkdirSync(output,{recursive:true})
  copyFileSync(join(work,'signed.apk'),dest,constants.COPYFILE_EXCL)
  console.log(dest, 'versionCode='+code)
} finally {
  rmSync(work,{recursive:true,force:true})
}
