/**
 * Host smoke test: mounts `apply()` against a fake DSH host and exercises every
 * route with a fake plugin manager. No network, no real profile.
 *
 *   node test/smoke-host.mjs
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'

const tempHome = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-plugin-doctor-test-'))
process.env.DSH_HOME = tempHome
process.env.DSH_PLUGIN_DOCTOR_RUNTIME_VERSION = '0.3.0-rc.1'

const plugin = await import('../lib/index.js')

const calls = []

const bundles = [
  {
    name: 'alpha',
    official: false,
    availability: 'profile',
    installed: true,
    enabled: true,
    removable: true,
    version: '1.0.0',
    update: 'registry',
    rows: [{ rowId: 'row-alpha', moduleName: 'alpha', entryId: 'e-alpha' }],
  },
  {
    name: 'beta',
    official: false,
    availability: 'profile',
    installed: true,
    enabled: true,
    removable: true,
    version: '1.0.0',
    update: 'registry',
    rows: [{ rowId: 'row-beta', moduleName: 'beta', entryId: 'e-beta' }],
  },
  {
    name: 'jade',
    official: false,
    availability: 'profile',
    installed: true,
    enabled: true,
    removable: true,
    version: '2.0.0',
    update: 'registry',
    rows: [{ rowId: 'row-jade', moduleName: 'jade' }],
  },
  {
    name: 'krypton',
    official: false,
    availability: 'profile',
    installed: true,
    enabled: true,
    removable: true,
    version: '3.0.0',
    update: 'registry',
    rows: [],
    error: {
      code: 'incompatible-version',
      incompatible: [
        { name: 'krypton', version: '3.0.0', runtimeVersion: '0.3.0-rc.1', requirements: { dsh: '^0.4.0' } },
      ],
    },
  },
  {
    name: 'dormant',
    official: false,
    availability: 'profile',
    installed: true,
    enabled: false,
    removable: true,
    version: '1.0.0',
    update: 'registry',
    rows: [],
  },
  {
    name: 'ghost',
    official: false,
    availability: 'missing',
    installed: true,
    enabled: false,
    removable: false,
    rows: [],
  },
]

const manager = {
  async listPlugins() {
    calls.push(['listPlugins'])
    return [
      { entryId: 'e-alpha', moduleName: 'alpha', enabled: true, fiberPhase: 'failed', diagnostic: 'Cannot find module x' },
      { entryId: 'e-beta', moduleName: 'beta', enabled: true, fiberPhase: 'active' },
    ]
  },
  async listBundles() {
    calls.push(['listBundles'])
    return bundles
  },
  async listVersions(name) {
    calls.push(['listVersions', name])
    if (name === 'jade') {
      return {
        status: 'listed',
        installed: '2.0.0',
        registry: null,
        attempts: [],
        omitted: 0,
        versions: [
          { version: '2.1.0', tags: ['latest'], prerelease: false, bundle: true },
          { version: '2.2.0', tags: [], prerelease: false, bundle: true, incompatible: { name: 'jade', version: '2.2.0', runtimeVersion: '0.3.0-rc.1', requirements: { dsh: '^0.4.0' } } },
        ],
      }
    }
    return { status: 'listed', installed: '1.0.0', registry: null, attempts: [], omitted: 0, versions: [] }
  },
  async updateBundle(name, version) {
    calls.push(['updateBundle', name, version])
    return { from: '2.0.0', to: version, step: 'install', result: { changed: true, application: 'applied', stage: 'install', target: name } }
  },
  async setBundleEnabled(name, enabled) {
    calls.push(['setBundleEnabled', name, enabled])
    return { changed: true, application: 'applied', stage: 'enable', target: name }
  },
  async setVersionExemption(packageVersion, runtimeVersion, enabled, acceptRisk) {
    calls.push(['setVersionExemption', packageVersion, runtimeVersion, enabled, acceptRisk])
    return { changed: true, application: 'restart-required', stage: 'enable', target: packageVersion }
  },
}

const routes = new Map()

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    headersSent: false,
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = value
    },
    end(chunk) {
      if (chunk) this.body += chunk
      this.headersSent = true
    },
    get json() {
      return this.body ? JSON.parse(this.body) : undefined
    },
  }
}

function makeReq(method, url, body) {
  const req = new EventEmitter()
  req.method = method
  req.url = url
  req.headers = { host: 'localhost:1' }
  req.socket = { remoteAddress: '127.0.0.1' }
  if (body !== undefined) {
    const text = typeof body === 'string' ? body : JSON.stringify(body)
    req.pushBody = text
  }
  return req
}

async function call(method, suffix, body) {
  const route = routes.get(`/dsh-plugin-doctor${suffix}`)
  assert.ok(route, `route ${suffix} registered`)
  const req = makeReq(method, route.path !== undefined ? route.path : `/dsh-plugin-doctor${suffix}`, body)
  req.url = `/dsh-plugin-doctor${suffix}`
  const res = makeRes()
  const promise = route.handler(req, res)
  if (req.pushBody !== undefined) {
    // deliver the body on the next tick, as a socket would
    setImmediate(() => {
      req.emit('data', Buffer.from(req.pushBody))
      req.emit('end')
    })
  } else if (method === 'POST') {
    setImmediate(() => req.emit('end'))
  }
  await promise
  return res
}

const effects = []
const intervals = []
const ctx = {
  get(key) {
    if (key === 'webServer') return webServer
    if (key === 'pluginManager') return manager
    if (key === 'timer') return { interval: (cb, ms) => (intervals.push({ cb, ms }), () => {}) }
    if (key === 'connection') return undefined
    return undefined
  },
  inject(deps, callback) {
    return { deps, dispose() {}, __isScope: true }
  },
  effect(factory) {
    effects.push(factory())
    return () => {}
  },
}

const webServer = {
  register(route) {
    routes.set(route.path, route)
    return () => routes.delete(route.path)
  },
}

// ── mount ───────────────────────────────────────────────────────────────────
plugin.apply(ctx)

assert.equal(plugin.name, 'dsh-plugin-doctor')
  // Cordis in this DSH build only understands the array form; the object form
  // ({required, optional}) leaves the fiber stuck in `pending` forever.
  assert.ok(Array.isArray(plugin.inject), 'inject must be a plain array for DSH 0.3.x')
  assert.deepEqual(plugin.inject, ['webServer', 'pluginManager'])

assert.deepEqual([...routes.keys()].sort(), [
  '/dsh-plugin-doctor/command',
  '/dsh-plugin-doctor/health',
  '/dsh-plugin-doctor/state',
])
for (const route of routes.values()) {
  assert.equal(route.kind, 'exact')
  assert.equal(route.auth, 'required')
}

// ── health ──────────────────────────────────────────────────────────────────
{
  const res = await call('GET', '/health')
  assert.equal(res.statusCode, 200)
  assert.equal(res.json.ok, true)
  assert.equal(res.json.runtimeVersion, '0.3.0-rc.1')
  assert.equal(res.json.capabilities.updates, true)
}

// ── state before any check ──────────────────────────────────────────────────
{
  const res = await call('GET', '/state')
  assert.equal(res.statusCode, 200)
  assert.equal(res.json.ok, true)
  assert.equal(res.json.report, null)
  assert.equal(res.json.settings.intervalHours, 6)
  assert.deepEqual(res.json.settings.autoUpdate, { enabled: false, allow: [] })
}

// ── a full check ────────────────────────────────────────────────────────────
{
  const res = await call('POST', '/command', { op: 'check', deep: true })
  assert.equal(res.statusCode, 200, res.body)
  const report = res.json.report
  assert.ok(report, 'report returned')
  const byName = Object.fromEntries(report.rows.map((row) => [row.name, row]))
  assert.equal(byName.alpha.status, 'failed')
  assert.match(byName.alpha.reason, /Cannot find module x/)
  assert.equal(byName.beta.status, 'ok')
  assert.equal(byName.jade.status, 'update')
  assert.equal(byName.jade.latest.version, '2.1.0')
  assert.equal(byName.jade.blocked.version, '2.2.0')
  assert.equal(byName.krypton.status, 'incompatible')
  assert.match(byName.krypton.detail, /\^0\.4\.0/)
  assert.equal(byName.dormant.status, 'disabled')
  assert.equal(byName.ghost.status, 'missing')
  assert.ok(byName.jade.actions.some((action) => action.kind === 'update'))
  assert.ok(byName.alpha.actions.some((action) => action.kind === 'disable'))
  assert.ok(byName.alpha.actions.some((action) => action.kind === 'reload'))
  assert.ok(byName.krypton.actions.some((action) => action.kind === 'exempt'))
  assert.equal(report.counts.failed, 1)
  assert.equal(report.counts.incompatible, 1)
  assert.equal(report.counts.missing, 1)
  assert.equal(res.json.state.lastCheck.status, 'ok')
  assert.equal(res.json.state.lastCheck.scope, 'deep')
  assert.equal(report.market.verdict, 'absent', 'no market-looking bundle in the fake profile')
}

// state is persisted, and a second read serves the cached report
{
  const file = path.join(tempHome, 'dsh-plugin-doctor.json')
  assert.ok(fs.existsSync(file), 'state file written')
  const persisted = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(persisted.version, 1)
  assert.ok(persisted.versionCache.jade)
  const res = await call('GET', '/state')
  assert.ok(res.json.report, 'cached report served')
  assert.equal(res.json.report.rows.length, 6)
}

// ── update ──────────────────────────────────────────────────────────────────
{
  calls.length = 0
  const res = await call('POST', '/command', { op: 'update', name: 'jade', version: '2.1.0' })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json.update.to, '2.1.0')
  assert.deepEqual(
    calls.filter((entry) => entry[0] === 'updateBundle'),
    [['updateBundle', 'jade', '2.1.0']],
  )
}

// ── enable / disable ────────────────────────────────────────────────────────
{
  calls.length = 0
  const res = await call('POST', '/command', { op: 'enable', name: 'dormant' })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(calls.filter((entry) => entry[0] === 'setBundleEnabled'), [['setBundleEnabled', 'dormant', true]])

  const self = await call('POST', '/command', { op: 'disable', name: 'dsh-plugin-doctor' })
  assert.equal(self.statusCode, 400)
  assert.match(self.json.error, /停用/)
}

// ── exemption ───────────────────────────────────────────────────────────────
{
  calls.length = 0
  const res = await call('POST', '/command', { op: 'exempt', name: 'krypton', version: '3.0.0' })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(calls.filter((entry) => entry[0] === 'setVersionExemption'), [
    ['setVersionExemption', 'krypton@3.0.0', '0.3.0-rc.1', true, true],
  ])
  assert.equal(res.json.requiresRestart, true)
}

// ── settings ────────────────────────────────────────────────────────────────
{
  const res = await call('POST', '/command', {
    op: 'settings',
    settings: { intervalHours: 999, autoUpdate: { enabled: true, allow: ['jade', '  jade  ', 'dsh-plugin-doctor', 42] } },
  })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json.state.settings.intervalHours, 168, 'clamped to 168')
  assert.deepEqual(res.json.state.settings.autoUpdate.allow, ['jade'], 'deduped and sanitized')
  assert.equal(res.json.state.settings.autoUpdate.enabled, true)
}

// ── guarded ops ─────────────────────────────────────────────────────────────
{
  const bad = await call('POST', '/command', '{not json')
  assert.equal(bad.statusCode, 500)
  assert.match(bad.json.error, /invalid JSON/)

  const unknown = await call('POST', '/command', { op: 'nope' })
  assert.equal(unknown.statusCode, 400)

  const missing = await call('POST', '/command', { op: 'update', name: 'jade' })
  assert.equal(missing.statusCode, 400)

  const wrongMethod = await call('GET', '/command', {})
  assert.equal(wrongMethod.statusCode, 405)

  const statePost = await call('POST', '/state', {})
  assert.equal(statePost.statusCode, 405)
}

// ── a check without the manager degrades instead of throwing ────────────────
{
  const bare = {
    get(key) {
      if (key === 'webServer') return webServer
      return undefined
    },
    inject() {
      return { dispose() {} }
    },
    effect() {
      return () => {}
    },
  }
  const bareRoutes = new Map()
  const bareWeb = { register: (route) => (bareRoutes.set(route.path, route), () => {}) }
  const bareCtx = Object.assign({}, bare, {
    get(key) {
      if (key === 'webServer') return bareWeb
      return undefined
    },
  })
  plugin.apply(bareCtx)
  const route = bareRoutes.get('/dsh-plugin-doctor/command')
  const req = makeReq('POST', '/dsh-plugin-doctor/command', {})
  const res = makeRes()
  const promise = route.handler(req, res)
  setImmediate(() => {
    req.emit('data', Buffer.from(JSON.stringify({ op: 'check' })))
    req.emit('end')
  })
  await promise
  assert.equal(res.statusCode, 503)
  assert.match(res.json.error, /pluginManager/)
}

// ── scheduled tick respects settings ────────────────────────────────────────
{
  assert.ok(intervals.length >= 1, 'timer.interval registered')
  assert.equal(intervals[0].ms, 30 * 60 * 1000)
}

// ── market availability probe ───────────────────────────────────────────────
{
  const marketBundles = (enabled) => [
    {
      name: 'dshmarket',
      official: false,
      availability: 'profile',
      installed: true,
      enabled,
      removable: true,
      version: '1.0.0',
      update: 'registry',
      rows: [{ rowId: 'row-market', moduleName: 'dshmarket', entryId: 'e-market' }],
    },
  ]

  const marketRoutes = new Map()

  const makeMarketCtx = (options) => ({
    get(key) {
      if (key === 'webServer') return { register: (route) => (marketRoutes.set(route.path, route), () => {}) }
      if (key === 'pluginManager') {
        return {
          async listPlugins() {
            if (options.degraded) throw new Error('boom')
            return [
              {
                entryId: 'e-market',
                moduleName: 'dshmarket',
                enabled: options.enabled,
                fiberPhase: options.enabled ? 'active' : 'disposed',
              },
            ]
          },
          async listBundles() {
            return marketBundles(options.enabled)
          },
          async listVersions() {
            return { status: 'listed', installed: '1.0.0', registry: null, attempts: [], omitted: 0, versions: [] }
          },
        }
      }
      if (key === 'clientModules') return options.clientModules
      if (key === 'timer') return { interval: () => () => {} }
      return undefined
    },
    inject() {
      return { dispose() {} }
    },
    effect() {
      return () => {}
    },
  })

  const runCheck = async (options) => {
    marketRoutes.clear()
    plugin.apply(makeMarketCtx(options))
    const route = marketRoutes.get('/dsh-plugin-doctor/command')
    assert.ok(route, 'command route registered on the market host')
    const req = makeReq('POST', '/dsh-plugin-doctor/command', {})
    const res = makeRes()
    const promise = route.handler(req, res)
    setImmediate(() => {
      req.emit('data', Buffer.from(JSON.stringify({ op: 'check' })))
      req.emit('end')
    })
    await promise
    assert.equal(res.statusCode, 200, res.body)
    return res.json.report.market
  }

  const healthy = await runCheck({ enabled: true, clientModules: undefined })
  assert.equal(healthy.verdict, 'unknown', 'no clientModules service means it cannot tell')
  assert.match(healthy.detail, /clientModules/)

  const registered = await runCheck({
    enabled: true,
    clientModules: {
      clientPath: (id) => (id === 'dshmarket' ? '/dshmarket/client.js' : undefined),
    },
  })
  assert.equal(registered.verdict, 'ok')
  assert.equal(registered.clientModule.path, '/dshmarket/client.js')
  assert.equal(registered.mounted, 'unknown', 'no origin on the fake web server')

  const unregistered = await runCheck({
    enabled: true,
    clientModules: { clientPath: () => undefined },
  })
  assert.equal(unregistered.verdict, 'page-missing')
  assert.match(unregistered.detail, /客户端入口/)

  const graphOnly = await runCheck({
    enabled: true,
    clientModules: {
      graph: () => ({ rows: [{ id: 'dshmarket', kind: 'client' }] }),
      clientPath: (id) => (id === 'dshmarket' ? '/dshmarket/client.js' : undefined),
    },
  })
  assert.equal(graphOnly.verdict, 'ok', 'ids found in the boot graph are probed too')

  const broken = await runCheck({ enabled: false, clientModules: undefined })
  assert.equal(broken.verdict, 'broken')
  assert.match(broken.detail, /dshmarket/)

  const degraded = await runCheck({ enabled: true, degraded: true, clientModules: undefined })
  assert.equal(degraded.verdict, 'unknown', 'a degraded plugin list must not be reported as broken')
  assert.match(degraded.detail, /降级/)
}

// ── scheduled tick respects settings ────────────────────────────────────────
{
  assert.ok(intervals.length >= 1, 'timer.interval registered')
  assert.equal(intervals[0].ms, 30 * 60 * 1000)
}

assert.ok(effects.length >= 1, 'dispose effect registered')
assert.equal(typeof effects[0], 'function')

fs.rmSync(tempHome, { recursive: true, force: true })
console.log('host smoke test: ok')
