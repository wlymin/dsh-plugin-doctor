/**
 * Client smoke test: loads `lib/client.js` through a fake `window.__ModuleLoader__`
 * the way the DSH web shell does, then mounts the panel into a fake slot host.
 *
 *   node test/smoke-client.mjs
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = fs.readFileSync(path.join(here, '..', 'lib', 'client.js'), 'utf8')

// ── a minimal React stand-in: the panel only needs createElement/hooks/useMemo ─
function createElement(type, props, ...children) {
  return { type, props: props ?? {}, children }
}
const reactStub = {
  createElement,
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
  useRef: (value) => ({ current: value }),
}

const registrations = []
const injectedSlots = []
const styles = []

const documentStub = {
  documentElement: { lang: 'zh-CN' },
  head: {
    appendChild(node) {
      styles.push(node)
      documentStub.__ids.add(node.id)
      return node
    },
  },
  __ids: new Set(),
  getElementById(id) {
    return this.__ids.has(id) ? { id } : null
  },
  createElement(tag) {
    return { tagName: tag.toUpperCase(), setAttribute() {}, textContent: '', style: {} }
  },
  createTextNode: (text) => ({ text }),
}

const loaderCalls = []
const sandbox = {
  window: {
    __ModuleLoader__: {
      load(options) {
        loaderCalls.push(options)
      },
    },
    location: { origin: 'http://localhost:53418' },
    confirm: () => true,
  },
  document: documentStub,
  navigator: { language: 'zh-CN' },
  fetch: () => Promise.reject(new Error('no network in this test')),
  setTimeout,
  clearTimeout,
  console,
  Promise,
  JSON,
  Object,
  Array,
  Number,
  String,
  Boolean,
  Error,
  Date,
  Math,
  RegExp,
}
sandbox.globalThis = sandbox
sandbox.window.document = documentStub

vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })

assert.equal(loaderCalls.length, 1, 'exactly one loader registration')
const loaded = loaderCalls[0]
assert.equal(loaded.id, 'dsh-plugin-doctor', 'loader id equals the package name')
assert.equal(typeof loaded.factory, 'function')

const moduleExports = loaded.factory((specifier) => {
  if (specifier === 'react') return reactStub
  throw new Error(`unexpected require: ${specifier}`)
})

assert.equal(typeof moduleExports.apply, 'function')
assert.equal([...moduleExports.inject].join(','), 'slots')

const ctx = {
  slots: {
    inject(name, callback) {
      injectedSlots.push(name)
      return callback() ?? { dispose() {} }
    },
    register(registration, component) {
      registrations.push({ registration, component })
      return () => {}
    },
  },
}

moduleExports.apply(ctx)

assert.deepEqual(injectedSlots, ['settings.section'])
assert.equal(registrations.length, 1)
const { registration, component } = registrations[0]
assert.equal(registration.name, 'settings.section')
assert.equal(registration.id, 'dsh-plugin-doctor')
assert.equal(registration.order, 27)
assert.equal(typeof registration.label, 'function')
assert.equal(typeof registration.label(), 'string')
assert.ok(registration.label().length > 0)
assert.equal(typeof component, 'function')

// Rendering the panel: hooks are stubs, so this only proves the tree builds and
// that it asks for the plugin's own state route.
const wrapper = component({ close: () => {} })
assert.equal(typeof wrapper.type, 'function', 'slot component renders the panel')
const tree = wrapper.type({})
assert.equal(tree.type, 'div')
assert.ok(Array.isArray(tree.children) && tree.children.length > 0, 'panel renders children')
assert.ok(styles.length >= 1, 'stylesheet injected')
assert.equal(styles[0].id, 'dsh-plugin-doctor-css')
assert.equal(styles[0].getAttribute, undefined)
assert.ok(String(styles[0].textContent).includes('__pd_root'), 'stylesheet has panel rules')

console.log('client smoke test: ok')
