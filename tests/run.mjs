import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'vite'

const browserPath = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find(existsSync)

if (!browserPath) throw new Error('请安装 Chrome，或通过 CHROME_PATH 指定 Chromium 可执行文件')
if (!globalThis.WebSocket) throw new Error('运行浏览器测试需要 Node.js 22 或以上')

const profile = await mkdtemp(resolve('.bookie-test-'))
let vite
let browser
let socket

async function connect() {
  const portFile = resolve(profile, 'DevToolsActivePort')
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const [port] = (await readFile(portFile, 'utf8')).split('\n')
      const tabs = await fetch('http://127.0.0.1:' + port + '/json/list').then(response => response.json())
      const page = tabs.find(tab => tab.type === 'page')
      if (page) return page.webSocketDebuggerUrl
    } catch {}
    await delay(70)
  }
  throw new Error('Chrome 测试实例未能启动')
}

try {
  vite = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, clearScreen: false })
  await vite.listen()
  const url = vite.resolvedUrls.local[0]
  browser = spawn(browserPath, [
    '--headless=new', '--no-first-run', '--disable-background-networking', '--disable-crash-reporter',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, url + 'tests/runner.html',
  ], { stdio: 'ignore' })
  socket = new WebSocket(await connect())
  await new Promise((ready, reject) => {
    socket.addEventListener('open', ready, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  const pending = new Map()
  let requestId = 0
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    const receive = pending.get(message.id)
    if (receive) {
      pending.delete(message.id)
      receive(message)
    }
  })
  async function evaluate(expression) {
    const id = ++requestId
    const message = await new Promise(resolve => {
      pending.set(id, resolve)
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }))
    })
    if (message.error) throw new Error(message.error.message)
    const { result, exceptionDetails } = message.result
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }

  for (let attempt = 0; attempt < 100; attempt++) {
    if (await evaluate('document.readyState') === 'complete' && await evaluate('location.pathname') === '/tests/runner.html') break
    await delay(70)
  }
  const groups = process.argv.slice(2)
  const results = await evaluate('import("/tests/repository.test.ts").then(module => module.runTests(' + JSON.stringify(groups) + '))')
  for (const result of results) {
    console.log((result.error ? 'FAIL ' : 'PASS ') + result.name)
    if (result.error) {
      console.error(result.error)
      process.exitCode = 1
    }
  }
  if (!results.length) throw new Error('没有匹配的测试')
} finally {
  socket?.close()
  if (browser && browser.exitCode === null && browser.signalCode === null) {
    browser.kill()
    await new Promise(resolve => browser.once('exit', resolve))
  }
  await vite?.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 3 })
}
