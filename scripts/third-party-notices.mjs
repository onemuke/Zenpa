import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// 更新依赖后，在已同步、构建过 Release 的工程中离线运行。
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const read = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n').replace(/[ \t]+$/gm, '').trim()
const sections = []
function section(title, text) {
  sections.push(`## ${title}\n\n${text}`)
}

section('ZENPA · 钱波 · MIT', [
  '自有代码与自有界面素材采用 MIT 许可。许可不授予商标使用权，也不代表对衍生版本的官方背书。',
  '第三方名称与品牌标识仅用于识别服务，相关权利归各自权利人。第三方字体与软件适用各自的许可。',
  'https://github.com/onemuke/Zenpa',
  read('LICENSE'),
].join('\n\n'))

for (const [file, name] of [
  ['Rubik', 'Rubik Black Italic'],
  ['MaShanZheng', 'Ma Shan Zheng（子集）'],
  ['RubikDistressed', 'Rubik Distressed（子集）'],
]) {
  section(name, read(`src/assets/fonts/${file}-OFL.txt`))
}

const packages = JSON.parse(read('package-lock.json')).packages
const groups = new Map()
for (const [dir, entry] of Object.entries(packages)) {
  if (!dir || entry.dev) continue
  const { name, version } = JSON.parse(read(dir + '/package.json'))
  if (version !== entry.version) throw new Error(`${name} 与锁文件版本不一致`)
  const files = readdirSync(dir).filter(f => /^(licen[cs]e|notice|copyrightnotice)(\.|$)/i.test(f)).sort()
  if (!files.some(f => /^licen[cs]e/i.test(f))) throw new Error(`请核实 ${name} 的许可`)
  const text = files.map(f => read(dir + '/' + f)).join('\n\n')
  if (!groups.has(text)) groups.set(text, [])
  groups.get(text).push(name + '@' + version)
}
for (const [text, modules] of groups) {
  const first = modules[0].slice(0, modules[0].lastIndexOf('@'))
  const title = modules.length === 1 ? first : `${first} 等 ${modules.length} 个组件`
  section(title, modules.join('\n') + '\n\n' + text)
}
const vite = read('node_modules/vite/LICENSE.md').split('# Licenses of bundled dependencies')[0]
section('Vite · 预加载助手', vite.trim())

// 包含传递依赖和版本约束，使用 Gradle 最终选择的版本。新组件须人工核对许可。
const tree = execFileSync('./gradlew', ['--offline', '-q', ':app:dependencies', '--configuration', 'releaseRuntimeClasspath'],
  { cwd: 'android', encoding: 'utf8' })
if (tree.includes('FAILED')) throw new Error('Android 依赖未完全解析')
const apache = new Set()
const ionic = 'io.ionic.libs:ionfilesystem-android:2.0.0'
let foundIonic = false
for (const [, group, name, requested, resolved] of tree.matchAll(/--- ([\w.-]+):([\w.-]+)(?::([\w.-]+))?(?: -> ([\w.-]+))?/g)) {
  const id = `${group}:${name}:${resolved || requested}`
  if (id === ionic) foundIonic = true
  else if (group.startsWith('androidx.') || ['com.google.guava', 'org.apache.cordova', 'org.jetbrains',
    'org.jetbrains.kotlin', 'org.jetbrains.kotlinx', 'org.jspecify'].includes(group)) apache.add(id)
  else throw new Error('请核实 Android 组件许可 ' + id)
}
if (!foundIonic || !apache.has('org.apache.cordova:framework:14.0.1')) throw new Error('请更新 Ionic 和 Cordova 许可声明')
// ion-android-filesystem 2.0.0 的 MIT 文本与 @capacitor/filesystem 相同。
section('Android · Ionic Filesystem', ionic + '\n\n' + read('node_modules/@capacitor/filesystem/LICENSE'))
section('Android · Apache License 2.0', [
  [...apache].sort().join('\n'),
  'Apache Cordova\nCopyright 2015-2020 The Apache Software Foundation\n\nThis product includes software developed at\nThe Apache Software Foundation (http://www.apache.org/).',
  read('node_modules/dexie/LICENSE'),
].join('\n\n'))

mkdirSync('public', { recursive: true })
writeFileSync('public/NOTICES.txt', sections.join('\n\n') + '\n')
