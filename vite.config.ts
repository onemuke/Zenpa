import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Phosphor 每个图标都导出六套路径。只裁剪生产包中的样式表，保留原组件与路径。
function iconWeights(): Plugin {
  return {
    name: 'zenpa-icon-weights',
    apply: 'build',
    transform(code, id) {
      if (!id.includes('/@phosphor-icons/react/dist/defs/') || !id.endsWith('.es.js')) return
      // Rollup 在 ESTree 节点上提供源代码偏移量。
      const span = (node: unknown) => node as { start: number; end: number }
      for (const statement of this.parse(code).body) {
        if (statement.type !== 'VariableDeclaration') continue
        const init = statement.declarations[0]?.init
        if (init?.type !== 'NewExpression' || init.callee.type !== 'Identifier' || init.callee.name !== 'Map') continue
        const entries = init.arguments[0]
        if (entries?.type !== 'ArrayExpression') continue
        const kept = entries.elements.flatMap(entry => {
          if (entry?.type !== 'ArrayExpression') return []
          const key = entry.elements[0]
          if (key?.type !== 'Literal' || (key.value !== 'bold' && key.value !== 'fill')) return []
          return [code.slice(span(entry).start, span(entry).end)]
        })
        if (kept.length === 2) {
          return code.slice(0, span(entries).start) + '[' + kept.join(',') + ']' + code.slice(span(entries).end)
        }
      }
      this.warn('图标模块结构有变化，保留全部样式 ' + id)
    },
  }
}

function offlineShell(): Plugin {
  return {
    name: 'zenpa-offline-shell',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const assets = Object.keys(bundle).filter(name => name.endsWith('.js') || name.endsWith('.css')).sort()
        const key = assets.join('|')
        let version = 2166136261
        for (const char of key) version = Math.imul(version ^ char.charCodeAt(0), 16777619)
        const source = [
          'const scope = self.registration.scope;',
          'const prefix = "zenpa-shell:" + scope + ":";',
          'const cacheName = prefix + ' + JSON.stringify((version >>> 0).toString(36)) + ';',
          'const shell = new URL("./", scope).href;',
          'const index = new URL("index.html", scope).href;',
          'const files = new Set(' + JSON.stringify(assets) + '.map(path => new URL(path, scope).href));',
          'files.add(shell);',
          'self.addEventListener("install", event => {',
          '  self.skipWaiting();',
          '  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...files].map(url => new Request(url, { cache: "reload" })))));',
          '});',
          'self.addEventListener("activate", event => {',
          '  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim()));',
          '});',
          'self.addEventListener("fetch", event => {',
          '  if (event.request.method !== "GET") return;',
          '  const url = new URL(event.request.url);',
          '  const route = url.origin + url.pathname;',
          '  if (event.request.mode === "navigate" && (route === shell || route === index)) {',
          '    event.respondWith(fetch(event.request).then(res => { const copy = res.clone(); void caches.open(cacheName).then(cache => cache.put(shell, copy)); return res; }).catch(() => caches.open(cacheName).then(cache => cache.match(shell))));',
          '    return;',
          '  }',
          '  if (files.has(event.request.url)) event.respondWith(caches.open(cacheName).then(cache => cache.match(event.request.url)).then(hit => hit || fetch(event.request)));',
          '});',
        ].join('\n')
        this.emitFile({ type: 'asset', fileName: 'sw.js', source })
      },
    },
  }
}

export default defineConfig({ plugins: [react(), iconWeights(), offlineShell()] })
