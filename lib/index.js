/**
 * dsh-plugin-doctor — Host half.
 *
 * Diagnoses the profile's installed plugins after a DSH upgrade: load failures,
 * version incompatibilities, market entries that disappeared, and available
 * DSH-compatible updates. Repairs through the official plugin manager only
 * (`pluginManager.listPlugins/listBundles/listVersions/updateBundle/…`), so no
 * profile file is ever written by this plugin itself.
 *
 * Everything the settings panel needs is served over three authenticated
 * routes under `/dsh-plugin-doctor`.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'

export const name = 'dsh-plugin-doctor'

// Array form: every entry is a hard requirement. `connection` and `timer` are read
// defensively inside `apply` (ctx.get), because this profile composes hosts where
// the browser carrier exists without a client connection.
export const inject = ['webServer', 'pluginManager']

const PACKAGE_NAME = 'dsh-plugin-doctor'
const ROUTE_BASE = '/dsh-plugin-doctor'
const STATE_VERSION = 1
const MAX_HISTORY = 40
const VERSION_CACHE_MS = 6 * 60 * 60 * 1000
const VERSION_TIMEOUT_MS = 20_000
const BODY_LIMIT = 64 * 1024
const TICK_MS = 30 * 60 * 1000

const DEFAULT_SETTINGS = {
  autoCheck: true,
  intervalHours: 6,
  autoUpdate: { enabled: false, allow: [] },
}

/** Bundles this plugin must never disable or auto-update through itself. */
const SELF_NAMES = new Set([PACKAGE_NAME])

// ── small utilities ─────────────────────────────────────────────────────────

function log(...args) {
  // eslint-disable-next-line no-console
  console.log('[dsh-plugin-doctor]', ...args)
}

function warn(...args) {
  // eslint-disable-next-line no-console
  console.warn('[dsh-plugin-doctor]', ...args)
}

function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
}

function statePath() {
  return path.join(dshHome(), `${PACKAGE_NAME}.json`)
}

function clampInt(value, min, max, fallback) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

function uniqueStrings(value) {
  if (!Array.isArray(value)) return []
  const out = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const name = item.trim()
    if (name && !out.includes(name) && name !== PACKAGE_NAME) out.push(name)
  }
  return out.slice(0, 200)
}

function iso(now = Date.now()) {
  return new Date(now).toISOString()
}

function safeMessage(error) {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  try {
    return JSON.stringify(error)
  } catch {
    return String(error)
  }
}

function errorCode(error) {
  if (!error || typeof error !== 'object') return undefined
  const code = error.code
  return typeof code === 'string' ? code : undefined
}

/** Parse `1.2.3-rc.4+build` into comparable parts (no registry dependency). */
function parseVersion(text) {
  if (typeof text !== 'string') return undefined
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(text.trim())
  if (!match) return undefined
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.') : [],
  }
}

/** Compare two version strings; unparsable input sorts as `0`. */
function compareVersions(left, right) {
  const a = parseVersion(left)
  const b = parseVersion(right)
  if (!a || !b) return 0
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1
  }
  const ap = a.prerelease
  const bp = b.prerelease
  if (!ap.length && !bp.length) return 0
  if (!ap.length) return 1
  if (!bp.length) return -1
  const length = Math.max(ap.length, bp.length)
  for (let i = 0; i < length; i += 1) {
    const x = ap[i]
    const y = bp[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const xn = /^\d+$/.test(x)
    const yn = /^\d+$/.test(y)
    if (xn && yn) {
      if (Number(x) !== Number(y)) return Number(x) < Number(y) ? -1 : 1
      continue
    }
    if (xn !== yn) return xn ? -1 : 1
    if (x !== y) return x < y ? -1 : 1
  }
  return 0
}

function isNewer(candidate, installed) {
  return compareVersions(candidate, installed) > 0
}

// ── persisted state (our own file, never the profile) ───────────────────────

function normalizeSettings(input) {
  const raw = input && typeof input === 'object' ? input : {}
  const auto = raw.autoUpdate && typeof raw.autoUpdate === 'object' ? raw.autoUpdate : {}
  return {
    autoCheck: raw.autoCheck === undefined ? DEFAULT_SETTINGS.autoCheck : Boolean(raw.autoCheck),
    intervalHours: clampInt(raw.intervalHours, 1, 168, DEFAULT_SETTINGS.intervalHours),
    autoUpdate: {
      enabled: Boolean(auto.enabled),
      allow: uniqueStrings(auto.allow),
    },
  }
}

function emptyState() {
  return {
    version: STATE_VERSION,
    settings: normalizeSettings(DEFAULT_SETTINGS),
    lastCheck: { at: null, status: 'never', summary: null },
    history: [],
    versionCache: {},
  }
}

function readState() {
  const file = statePath()
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    const base = emptyState()
    return {
      version: STATE_VERSION,
      settings: normalizeSettings(parsed.settings),
      lastCheck: parsed.lastCheck && typeof parsed.lastCheck === 'object' ? parsed.lastCheck : base.lastCheck,
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY) : [],
      versionCache: parsed.versionCache && typeof parsed.versionCache === 'object' ? parsed.versionCache : {},
    }
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') warn('cannot read state, starting fresh:', safeMessage(error))
    return emptyState()
  }
}

function writeState(state) {
  const file = statePath()
  const tmp = `${file}.${process.pid}.tmp`
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, file)
  } catch (error) {
    warn('cannot persist state:', safeMessage(error))
    try {
      fs.rmSync(tmp, { force: true })
    } catch {}
  }
}

function pushHistory(state, entry) {
  state.history.unshift({ at: iso(), ...entry })
  state.history = state.history.slice(0, MAX_HISTORY)
}

// ── runtime version ────────────────────────────────────────────────────────

let runtimeVersionCache

function resolveRuntimeVersion() {
  if (runtimeVersionCache !== undefined) return runtimeVersionCache
  for (const key of ['DSH_PLUGIN_DOCTOR_RUNTIME_VERSION', 'DSH_VERSION', 'DSH_RUNTIME_VERSION', 'DSH_APP_VERSION']) {
    const value = process.env[key]
    if (typeof value === 'string' && parseVersion(value)) return (runtimeVersionCache = value.trim())
  }
  const require = createRequire(import.meta.url)
  for (const spec of ['@deepseek-ai/dsh/package.json', '@deepseek-ai/dsh-core/package.json', 'dsh/package.json', 'cordis/package.json']) {
    try {
      const file = require.resolve(spec)
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (typeof pkg.version === 'string' && parseVersion(pkg.version)) return (runtimeVersionCache = pkg.version)
    } catch {}
  }
  // The desktop build keeps the harness itself inside `resources/app.asar`; Electron's
  // patched fs can read that archive, plain Node cannot (so this stays in try/catch).
  const candidates = [
    path.join(path.dirname(process.execPath), 'resources', 'app.asar', 'dsh', 'package.json'),
    path.join(process.cwd(), 'resources', 'app.asar', 'dsh', 'package.json'),
  ]
  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (typeof pkg.version === 'string' && parseVersion(pkg.version)) return (runtimeVersionCache = pkg.version)
    } catch {}
  }
  return 'unknown'
}

// ── report ──────────────────────────────────────────────────────────────────

function rowTitle(row, bundle) {
  const title = row?.meta?.title ?? bundle?.meta?.title
  if (typeof title === 'string') return title
  if (title && typeof title === 'object') return title.en ?? Object.values(title)[0] ?? row.moduleName
  return row?.moduleName ?? bundle?.name ?? 'unknown'
}

function incompatibleDetail(error) {
  const list = error?.incompatible
  if (!Array.isArray(list) || !list.length) return undefined
  return list
    .map((item) => {
      const requirements = Object.entries(item?.requirements ?? {})
        .map(([key, range]) => `${key} ${range}`)
        .join(', ')
      return requirements ? `${item.name}@${item.version} 需要 ${requirements}（当前 ${item.runtimeVersion}）` : `${item.name}@${item.version}`
    })
    .join('；')
}

function buildRow(bundle, pluginRows) {
  const name = bundle.name
  const installedVersion = bundle.version ?? bundle.installTarget?.version ?? null
  const rows = Array.isArray(bundle.rows) ? bundle.rows : []
  const entries = []
  for (const row of rows) {
    const match = row.entryId
      ? pluginRows.find((plugin) => plugin.entryId === row.entryId)
      : pluginRows.find((plugin) => plugin.moduleName === row.moduleName)
    entries.push({
      rowId: row.rowId,
      moduleName: row.moduleName,
      title: rowTitle(row, bundle),
      entryId: match?.entryId ?? row.entryId ?? null,
      enabled: match ? match.enabled : true,
      phase: match ? match.fiberPhase ?? null : null,
      diagnostic: match?.diagnostic ?? null,
    })
  }

  const failedEntries = entries.filter((entry) => entry.phase === 'failed' || (entry.enabled === false && entry.phase === null))
  const firstError = bundle.error ?? undefined
  const errorCodeName = typeof firstError?.code === 'string' ? firstError.code : undefined
  const incompatible = incompatibleDetail(firstError ?? entries.find((e) => e.diagnostic)?.diagnostic)

  const row = {
    name,
    title: rowTitle(rows[0], bundle),
    installedVersion,
    official: Boolean(bundle.official),
    availability: bundle.availability ?? null,
    installed: Boolean(bundle.installed),
    enabled: Boolean(bundle.enabled),
    removable: Boolean(bundle.removable),
    updateChannel: bundle.update ?? null,
    source: bundle.source ?? null,
    entries,
    status: 'ok',
    reason: '',
    error: errorCodeName ?? null,
    detail: incompatible ?? firstError?.diagnostic ?? null,
    latest: null,
    candidates: [],
    actions: [],
    autoUpdatable: false,
  }

  if (SELF_NAMES.has(name)) row.reason = '插件体检自身的更新请走插件市场或 dsh plugin update。'

  if (bundle.availability === 'missing') {
    row.status = 'missing'
    row.reason = '在 profile 依赖里声明了，但磁盘上找不到：安装已损坏，需要重装。'
  } else if (errorCodeName === 'incompatible-version' || errorCodeName === 'unsupported-platform') {
    row.status = errorCodeName === 'unsupported-platform' ? 'platform' : 'incompatible'
    row.reason = errorCodeName === 'unsupported-platform'
      ? '当前平台不受支持。'
      : '版本与当前 DSH 不兼容，已被插件管理停用。'
  } else if (!bundle.enabled) {
    row.status = 'disabled'
    row.reason = 'bundle 层已在 profile 中取消选择。'
  } else if (failedEntries.length) {
    row.status = 'failed'
    row.reason = failedEntries[0].diagnostic || `插件 ${failedEntries[0].moduleName} 加载失败。`
  } else if (bundle.error) {
    row.status = 'error'
    row.reason = bundle.error.diagnostic || errorCodeName || '插件管理报告了一个错误。'
  }

  return row
}

function attachActions(row, runtimeVersion) {
  const actions = Array.isArray(row.actions) ? row.actions : []
  row.actions = actions
  if (SELF_NAMES.has(row.name)) {
    return row
  }
  if (row.status === 'missing') {
    return row
  }
  if (!row.enabled && row.installed) {
    actions.push({ kind: 'enable', label: '启用', payload: { name: row.name } })
  } else if (row.enabled && row.installed) {
    actions.push({ kind: 'disable', label: '停用', payload: { name: row.name } })
  }
  if (row.status === 'failed' && row.enabled && row.installed) {
    actions.push({ kind: 'reload', label: '重试加载', payload: { name: row.name } })
  }
  if (row.status === 'incompatible' && row.installedVersion) {
    actions.push({
      kind: 'exempt',
      label: '冒险启用',
      payload: { name: row.name, version: row.installedVersion, runtimeVersion },
    })
  }
  return row
}

async function withTimeout(promise, ms) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    return await promise(controller.signal)
  } finally {
    clearTimeout(timer)
  }
}

function pickCandidate(versions, installedVersion, updateChannel) {
  const list = Array.isArray(versions) ? versions : []
  let compatible = null
  let blocked = null
  for (const version of list) {
    if (!version || typeof version.version !== 'string') continue
    if (version.bundle === false) continue
    if (!isNewer(version.version, installedVersion ?? '0.0.0')) continue
    if (version.incompatible) {
      if (!blocked) blocked = version
      continue
    }
    if (!compatible || compareVersions(version.version, compatible.version) > 0) compatible = version
  }
  if (updateChannel === 'git' && compatible) {
    return { compatible: null, blocked, note: 'git 安装的 bundle 需要市场里的 git 更新流程，插件体检不直接改写。' }
  }
  return { compatible, blocked }
}

// ── market availability ─────────────────────────────────────────────────────

const MARKET_HINTS = ['dshmarket', 'dsh-market', 'plugin-market', 'dsh-plugin-market', 'market']

function marketHintMatches(name) {
  const value = String(name ?? '').toLowerCase()
  if (!value) return false
  return MARKET_HINTS.some((hint) => value === hint || value.endsWith('/' + hint))
}

function marketCandidates(rows, bundles, state) {
  const extra = Array.isArray(state?.settings?.marketNames) ? state.settings.marketNames : []
  const custom = extra.map((name) => String(name ?? '').toLowerCase()).filter(Boolean)
  const hit = (name) => marketHintMatches(name) || custom.includes(String(name ?? '').toLowerCase())

  const matchedRows = rows.filter(
    (row) => hit(row.name) || hit(row.title) || row.entries.some((entry) => hit(entry.moduleName)),
  )
  const matchedBundles = bundles.filter((bundle) => hit(bundle.name))
  const ids = new Set()
  for (const row of matchedRows) {
    ids.add(row.name)
    for (const entry of row.entries) {
      if (entry.moduleName) ids.add(entry.moduleName)
      if (entry.title) ids.add(entry.title)
    }
  }
  for (const bundle of matchedBundles) ids.add(bundle.name)
  return { rows: matchedRows, bundles: matchedBundles, ids: [...ids] }
}

function clientPathOf(clientModules, id) {
  if (!clientModules || typeof clientModules.clientPath !== 'function') return null
  try {
    const path = clientModules.clientPath(id)
    return typeof path === 'string' && path ? { id, path } : null
  } catch {
    return null
  }
}

function clientIdsFromGraph(clientModules, hints) {
  if (!clientModules || typeof clientModules.graph !== 'function') return []
  let graph
  try {
    graph = clientModules.graph()
  } catch {
    return []
  }
  const found = new Set()
  const wanted = new Set(hints.map((hint) => hint.toLowerCase()))
  const visit = (value, depth) => {
    if (depth > 6 || value === null || value === undefined) return
    if (typeof value === 'string') {
      const lower = value.toLowerCase()
      for (const hint of wanted) {
        if (lower === hint || lower.endsWith('/' + hint) || lower.includes(hint)) found.add(value)
      }
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1)
      return
    }
    if (typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        if (typeof item === 'string' && /^(id|name|plugin|package|module)$/i.test(key)) {
          const lower = item.toLowerCase()
          for (const hint of wanted) if (lower.includes(hint)) found.add(item)
        }
        visit(item, depth + 1)
      }
    }
  }
  visit(graph, 0)
  return [...found]
}

/**
 * Answers the question a fiber check cannot: is the market actually reachable in the GUI?
 * The bundle can be enabled and its fiber active while the client entry never got
 * registered - that is the "the market page disappeared" case.
 */
async function probeMarket(ctx, rows, bundles, state, degraded = null) {
  const runtimeVersion = resolveRuntimeVersion()
  const picked = marketCandidates(rows, bundles, state)
  const detail = (text) => ({ verdict: 'unknown', runtimeVersion, candidates: picked.ids, detail: text })

  if (!picked.rows.length && !picked.bundles.length) {
    return {
      verdict: 'absent',
      runtimeVersion,
      candidates: [],
      detail: 'profile 里没有找到插件市场的 bundle：它没有安装，或者改过名字（可在 settings.marketNames 里补充）。',
    }
  }

  const blocking = picked.rows.filter((row) =>
    ['failed', 'incompatible', 'platform', 'missing', 'disabled', 'error'].includes(row.status),
  )
  if (!rows.length) {
    return detail('插件列表这次没读到（宿主降级），无法判断市场页面。')
  }
  if (degraded) {
    return detail(`插件列表这次是降级的（${degraded}），市场判定可能不准。`)
  }
  if (!picked.rows.length && picked.bundles.length) {
    const bundle = picked.bundles[0]
    return {
      verdict: 'broken',
      runtimeVersion,
      candidates: picked.ids,
      detail: `插件市场（${bundle.name}）在 profile 里，但没有任何已挂载的插件行。`,
    }
  }
  if (blocking.length && blocking.length === picked.rows.length) {
    const first = blocking[0]
    return {
      verdict: 'broken',
      runtimeVersion,
      candidates: picked.ids,
      detail: `插件市场（${first.name}）${first.reason || first.status}：市场页面因此不会出现。`,
    }
  }

  const clientModules = ctx.get('clientModules')
  if (!clientModules) return detail('宿主没有 clientModules 服务，无法判断市场页面是否已注册。')

  const graphIds = clientIdsFromGraph(clientModules, MARKET_HINTS)
  const candidates = [...new Set([...picked.ids, ...graphIds])]
  const resolved = candidates.map((id) => clientPathOf(clientModules, id)).find(Boolean) ?? null

  if (!resolved) {
    return {
      verdict: 'page-missing',
      runtimeVersion,
      candidates,
      detail: '插件市场的插件行是活的，但客户端入口没有注册：这就是「插件活着、市场页面消失」的那种情况，重装或更新市场插件通常能修回来。',
    }
  }

  const webServer = ctx.get('webServer')
  let mounted = 'unknown'
  try {
    const origin = typeof webServer?.getOrigin === 'function' ? webServer.getOrigin() : null
    if (origin && typeof globalThis.fetch === 'function') {
      const response = await withTimeout((signal) => fetch(`${origin}${resolved.path}`, { signal }), 4000)
      mounted = response.status === 404 ? 'missing' : 'mounted'
    }
  } catch {
    mounted = 'unknown'
  }
  if (mounted === 'missing') {
    return {
      verdict: 'page-missing',
      runtimeVersion,
      candidates,
      clientModule: resolved,
      detail: `客户端入口 ${resolved.path} 返回 404：注册表里有它，但路由没接上。`,
    }
  }
  return {
    verdict: 'ok',
    runtimeVersion,
    candidates,
    clientModule: resolved,
    mounted,
    detail: `插件市场（${resolved.id}）的入口已注册：${resolved.path}。`,
  }
}

async function buildReport(ctx, state, options = {}) {
  const { deep = false, autoUpdate = false } = options
  const runtimeVersion = resolveRuntimeVersion()
  const manager = ctx.get('pluginManager')
  const report = {
    generatedAt: iso(),
    runtimeVersion,
    deep: Boolean(deep),
    degraded: null,
    counts: {
      total: 0,
      ok: 0,
      disabled: 0,
      failed: 0,
      incompatible: 0,
      platform: 0,
      missing: 0,
      update: 0,
      error: 0,
      actionRequired: 0,
    },
    rows: [],
    updates: [],
    autoUpdated: [],
    notes: [],
  }
  if (!manager) {
    report.degraded = 'pluginManager 服务不可用：当前宿主没有开放插件管理。'
    return report
  }

  let plugins = []
  try {
    plugins = await manager.listPlugins()
  } catch (error) {
    report.degraded = `读取插件列表失败：${safeMessage(error)}`
  }

  let bundles = []
  try {
    bundles = await manager.listBundles()
  } catch (error) {
    report.degraded = `读取插件包列表失败：${safeMessage(error)}`
  }

  const pluginRows = Array.isArray(plugins) ? plugins : []
  const bundleRows = (Array.isArray(bundles) ? bundles : [])
    .filter((bundle) => bundle && typeof bundle.name === 'string')
    .filter((bundle) => bundle.installed || bundle.availability === 'profile' || bundle.availability === 'missing')

  const now = Date.now()
  const tasks = bundleRows.map((bundle) => async () => {
    const row = buildRow(bundle, pluginRows)
    if (row.installed) {
      const cacheKey = row.name
      const cached = state.versionCache[cacheKey]
      const fresh = cached && typeof cached.checkedAt === 'number' && now - cached.checkedAt < VERSION_CACHE_MS
      const shouldFetch = row.installedVersion && row.updateChannel !== 'git' && (deep || !fresh)
      if (shouldFetch) {
        try {
          const listed = await withTimeout(
            (signal) => manager.listVersions(row.name, undefined, signal),
            VERSION_TIMEOUT_MS,
          )
          if (listed && listed.status === 'listed') {
            const picked = pickCandidate(listed.versions, listed.installed ?? row.installedVersion, row.updateChannel)
            state.versionCache[cacheKey] = {
              checkedAt: now,
              registry: listed.registry ?? null,
              compatible: picked.compatible?.version ?? null,
              blocked: picked.blocked?.version ?? null,
              blockedRequirements: picked.blocked?.incompatible?.requirements ?? null,
              note: picked.note ?? null,
            }
          } else if (listed && listed.status === 'refused') {
            state.versionCache[cacheKey] = {
              checkedAt: now,
              problem: `${listed.problem}: ${listed.reason}`,
              compatible: null,
            }
          }
        } catch (error) {
          state.versionCache[cacheKey] = {
            checkedAt: now,
            problem: safeMessage(error),
            compatible: null,
          }
        }
      }
      const entry = state.versionCache[cacheKey]
      if (entry) {
        row.latest = entry.compatible ? { version: entry.compatible } : null
        row.blocked = entry.blocked ? { version: entry.blocked, requirements: entry.blockedRequirements ?? null } : null
        row.note = entry.note ?? entry.problem ?? null
      }
    }
    return row
  })

  const rows = []
  for (const task of tasks) rows.push(await task())

  const seen = new Set()
  for (const row of rows) {
    seen.add(row.name)
    const hasUpdate = Boolean(row.latest?.version)
    if (hasUpdate) {
      if (row.status === 'ok') row.status = 'update'
      else if (['failed', 'disabled', 'incompatible', 'platform', 'error'].includes(row.status)) {
        row.alsoUpdatable = true
      }
    }
    if (row.status === 'update') {
      row.reason = row.blocked
        ? `可更新到 ${row.latest.version}；更新的 ${row.blocked.version} 需要更高版本 DSH。`
        : `可更新到 ${row.latest.version}。`
    }
    attachActions(row, runtimeVersion)
    if (row.latest?.version && row.name !== PACKAGE_NAME) {
      row.actions.unshift({
        kind: 'update',
        label: `更新到 ${row.latest.version}`,
        payload: { name: row.name, version: row.latest.version },
      })
      row.autoUpdatable = true
    }
    report.counts.total += 1
    const bucket = row.status === 'update' ? 'update' : row.status
    if (bucket in report.counts) report.counts[bucket] += 1
    else report.counts.error += 1
    if (row.actions.some((action) => action.kind === 'update' || action.kind === 'enable' || action.kind === 'exempt')) {
      report.counts.actionRequired += 1
    }
    report.rows.push(row)
  }

  report.rows.sort((a, b) => {
    const rank = { failed: 0, incompatible: 1, missing: 2, disabled: 3, update: 4, error: 5, platform: 6, ok: 7 }
    const diff = (rank[a.status] ?? 9) - (rank[b.status] ?? 9)
    if (diff) return diff
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  })

  report.updates = report.rows
    .filter((row) => row.latest?.version)
    .map((row) => ({
      name: row.name,
      installed: row.installedVersion,
      latest: row.latest.version,
      blocked: row.blocked?.version ?? null,
      autoUpdatable: row.autoUpdatable,
    }))

  const allow = new Set(state.settings.autoUpdate.allow)
  for (const row of report.rows) {
    if (row.actions.some((action) => action.kind === 'update')) continue
    if (!allow.has(row.name)) continue
    if (!row.installed) report.notes.push(`${row.name}：白名单中的插件当前未安装。`)
  }

  if (autoUpdate && state.settings.autoUpdate.enabled) {
    for (const row of report.rows) {
      if (!allow.has(row.name)) continue
      if (!row.autoUpdatable || !row.latest?.version) continue
      try {
        const result = await manager.updateBundle(row.name, row.latest.version, {})
        report.autoUpdated.push({
          name: row.name,
          version: row.latest.version,
          application: result?.result?.application ?? 'unknown',
        })
        pushHistory(state, {
          type: 'auto-update',
          name: row.name,
          version: row.latest.version,
          application: result?.result?.application ?? 'unknown',
        })
      } catch (error) {
        report.autoUpdated.push({ name: row.name, version: row.latest.version, application: 'failed', error: safeMessage(error) })
        pushHistory(state, { type: 'auto-update', name: row.name, version: row.latest.version, error: safeMessage(error) })
      }
    }
  }

  report.market = await probeMarket(ctx, report.rows, bundleRows, state, report.degraded)
  if (report.market.verdict === 'broken' || report.market.verdict === 'page-missing') {
    report.counts.actionRequired += 1
  }

  return report
}

// ── HTTP plumbing ───────────────────────────────────────────────────────────

function sendJson(res, status, payload) {
  let body
  try {
    body = Buffer.from(JSON.stringify(payload), 'utf8')
  } catch (error) {
    body = Buffer.from(JSON.stringify({ ok: false, error: safeMessage(error) }), 'utf8')
    status = 500
  }
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Length', String(body.length))
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > BODY_LIMIT) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('error', reject)
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
  })
}

async function readJson(req) {
  const text = await readBody(req)
  if (!text.trim()) return {}
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`invalid JSON body: ${safeMessage(error)}`)
  }
}

/** Explicit gate for hosts that do not enforce `auth` on custom routes. */
function makeGate(ctx) {
  let gateCtx
  const scope = ctx.inject(['connection', 'connection.authentication'], (scoped) => {
    gateCtx = scoped
    return () => {
      gateCtx = undefined
    }
  })
  return {
    dispose() {
      try {
        scope?.dispose?.()
      } catch {}
    },
    check(req) {
      const connection = (gateCtx ?? ctx).get('connection')
      if (connection === undefined) return undefined
      try {
        if (typeof connection.requestRejection === 'function') {
          const verdict = connection.requestRejection(req)
          if (verdict === undefined || verdict === null || verdict === false) return undefined
          return typeof verdict === 'number' ? verdict : 403
        }
        if (typeof connection.admit === 'function') {
          const answer = connection.admit({
            method: req.method ?? 'GET',
            url: new URL(req.url ?? '/', 'http://localhost'),
            headers: req.headers ?? {},
            transport: 'http',
            socket: req.socket,
          })
          if (answer === undefined) return 403
          if (typeof answer.rejection === 'number') {
            answer.dispose?.()
            return answer.rejection
          }
          answer.dispose?.()
          return undefined
        }
      } catch (error) {
        warn('gate failed, refusing request:', safeMessage(error))
        return 503
      }
      return undefined
    },
  }
}

// ── plugin ─────────────────────────────────────────────────────────────────

export function apply(ctx) {
  const webServer = (typeof ctx.get === 'function' ? ctx.get('webServer') : undefined) ?? ctx.webServer
  if (!webServer || typeof webServer.register !== 'function') {
    warn('no web server in this host; the settings panel has nothing to talk to')
    return
  }

  const state = readState()
  const gate = makeGate(ctx)
  let chain = Promise.resolve()
  let reportCache = null
  let reportAt = 0
  let running = false

  const manager = () => ctx.get('pluginManager')

  function enqueue(task) {
    const next = chain.then(task, task)
    chain = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }

  function blockedResponse() {
    return { ok: false, error: '插件体检正在运行另一个操作，请稍候再试。' }
  }

  async function runCheck(options = {}) {
    if (running) return { ok: false, error: '已有一次检查正在进行。' }
    running = true
    const startedAt = Date.now()
    try {
      const report = await buildReport(ctx, state, options)
      report.durationMs = Date.now() - startedAt
      reportCache = report
      reportAt = Date.now()
      const summary = {
        total: report.counts.total,
        failed: report.counts.failed,
        incompatible: report.counts.incompatible,
        disabled: report.counts.disabled,
        missing: report.counts.missing,
        update: report.counts.update,
        autoUpdated: report.autoUpdated.length,
      }
      state.lastCheck = {
        at: iso(),
        status: report.degraded ? 'degraded' : 'ok',
        summary,
        scope: options.deep ? 'deep' : 'fast',
      }
      writeState(state)
      return { ok: true, report, state: publicState() }
    } catch (error) {
      warn('check failed:', safeMessage(error))
      state.lastCheck = { at: iso(), status: 'error', error: safeMessage(error), summary: null }
      writeState(state)
      return { ok: false, error: `检查失败：${safeMessage(error)}` }
    } finally {
      running = false
    }
  }

  function publicState() {
    return {
      settings: state.settings,
      lastCheck: state.lastCheck,
      history: state.history,
      report: reportCache,
      reportAt: reportAt ? iso(reportAt) : null,
      runtimeVersion: resolveRuntimeVersion(),
      statePath: statePath(),
    }
  }

  async function saveSettings(patch) {
    const next = normalizeSettings({ ...state.settings, ...(patch && typeof patch === 'object' ? patch : {}) })
    if (patch && patch.autoUpdate && typeof patch.autoUpdate === 'object') {
      next.autoUpdate = {
        enabled: patch.autoUpdate.enabled === undefined ? state.settings.autoUpdate.enabled : Boolean(patch.autoUpdate.enabled),
        allow: patch.autoUpdate.allow === undefined ? state.settings.autoUpdate.allow : uniqueStrings(patch.autoUpdate.allow),
      }
    }
    state.settings = next
    writeState(state)
    return publicState()
  }

  function register(routePath, handler) {
    return webServer.register({
      kind: 'exact',
      path: `${ROUTE_BASE}${routePath}`,
      auth: 'required',
      handler: async (req, res) => {
        const rejection = gate.check(req)
        if (rejection !== undefined) {
          sendJson(res, rejection, { ok: false, error: 'forbidden' })
          return
        }
        try {
          await handler(req, res)
        } catch (error) {
          warn('route failed:', safeMessage(error))
          if (!res.headersSent) sendJson(res, 500, { ok: false, error: safeMessage(error) })
          else res.end()
        }
      },
    })
  }

  const disposers = []

  disposers.push(
    register('/health', async (req, res) => {
      const manager0 = manager()
      sendJson(res, 200, {
        ok: true,
        plugin: PACKAGE_NAME,
        runtimeVersion: resolveRuntimeVersion(),
        capabilities: {
          manager: Boolean(manager0),
          updates: typeof manager0?.updateBundle === 'function',
          versions: typeof manager0?.listVersions === 'function',
        },
        statePath: statePath(),
      })
    }),
  )

  disposers.push(
    register('/state', async (req, res) => {
      if ((req.method ?? 'GET') !== 'GET') {
        sendJson(res, 405, { ok: false, error: 'method not allowed' })
        return
      }
      sendJson(res, 200, { ok: true, ...publicState() })
    }),
  )

  disposers.push(
    register('/command', async (req, res) => {
      if ((req.method ?? 'GET') !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method not allowed' })
        return
      }
      const body = await readJson(req)
      const op = typeof body?.op === 'string' ? body.op : ''
      const manager0 = manager()
      if (!manager0) {
        sendJson(res, 503, { ok: false, error: 'pluginManager 服务不可用。' })
        return
      }

      if (op === 'check') {
        const result = await enqueue(() => runCheck({ deep: Boolean(body.deep), autoUpdate: true }))
        sendJson(res, result.ok ? 200 : 500, result)
        return
      }

      if (op === 'settings') {
        const result = await enqueue(async () => ({ ok: true, state: await saveSettings(body.settings) }))
        sendJson(res, 200, result)
        return
      }

      if (op === 'enable' || op === 'disable') {
        const enabled = op === 'enable'
        const target = body.name
        if (typeof target !== 'string' || !target) {
          sendJson(res, 400, { ok: false, error: '缺少 bundle 名称。' })
          return
        }
        if (!enabled && SELF_NAMES.has(target)) {
          sendJson(res, 400, { ok: false, error: '不能停用插件体检自身。' })
          return
        }
        const result = await enqueue(async () => {
          try {
            const change = await manager0.setBundleEnabled(target, enabled)
            pushHistory(state, {
              type: enabled ? 'enable' : 'disable',
              name: target,
              application: change?.application ?? 'unknown',
            })
            writeState(state)
            return {
              ok: true,
              change: {
                changed: Boolean(change?.changed),
                application: change?.application ?? 'unknown',
                restartReason: change?.restartReason ?? null,
                error: change?.error ?? null,
              },
              requiresRestart: change?.application === 'restart-required',
            }
          } catch (error) {
            pushHistory(state, { type: enabled ? 'enable' : 'disable', name: target, error: safeMessage(error) })
            writeState(state)
            return { ok: false, error: safeMessage(error) }
          }
        })
        sendJson(res, result.ok ? 200 : 500, result)
        return
      }

      if (op === 'reload') {
        const target = body.name
        if (typeof target !== 'string' || !target) {
          sendJson(res, 400, { ok: false, error: '缺少 bundle 名称。' })
          return
        }
        if (SELF_NAMES.has(target)) {
          sendJson(res, 400, { ok: false, error: '不能重新加载插件体检自身。' })
          return
        }
        const result = await enqueue(async () => {
          try {
            const off = await manager0.setBundleEnabled(target, false)
            const on = await manager0.setBundleEnabled(target, true)
            const application = on?.application ?? off?.application ?? 'unknown'
            const change = { changed: Boolean(on?.changed || off?.changed), application, restartReason: on?.restartReason ?? off?.restartReason ?? null, error: on?.error ?? off?.error ?? null }
            pushHistory(state, { type: 'reload', name: target, application })
            writeState(state)
            return { ok: true, change, requiresRestart: application === 'restart-required' }
          } catch (error) {
            pushHistory(state, { type: 'reload', name: target, error: safeMessage(error) })
            writeState(state)
            return { ok: false, error: safeMessage(error) }
          }
        })
        sendJson(res, result.ok ? 200 : 500, result)
        return
      }

      if (op === 'update') {
        const target = body.name
        const version = body.version
        if (typeof target !== 'string' || !target) {
          sendJson(res, 400, { ok: false, error: '缺少 bundle 名称。' })
          return
        }
        if (typeof version !== 'string' || !parseVersion(version)) {
          sendJson(res, 400, { ok: false, error: '缺少合法的目标版本。' })
          return
        }
        if (SELF_NAMES.has(target)) {
          sendJson(res, 400, { ok: false, error: '插件体检自身请通过插件市场或 dsh plugin update 更新。' })
          return
        }
        const result = await enqueue(async () => {
          try {
            const update = await manager0.updateBundle(target, version, {})
            const application = update?.result?.application ?? 'unknown'
            pushHistory(state, { type: 'update', name: target, from: update?.from ?? null, version, application })
            writeState(state)
            return {
              ok: true,
              update: {
                from: update?.from ?? null,
                to: update?.to ?? version,
                step: update?.step ?? 'check',
                application,
                restartReason: update?.result?.restartReason ?? null,
                error: update?.result?.error ?? null,
              },
              requiresRestart: application === 'restart-required',
            }
          } catch (error) {
            pushHistory(state, { type: 'update', name: target, version, error: safeMessage(error) })
            writeState(state)
            return { ok: false, error: safeMessage(error) }
          }
        })
        sendJson(res, result.ok ? 200 : 500, result)
        return
      }

      if (op === 'exempt') {
        const target = body.name
        const version = body.version
        const runtimeVersion = resolveRuntimeVersion()
        if (typeof target !== 'string' || !target || typeof version !== 'string' || !version) {
          sendJson(res, 400, { ok: false, error: '缺少包名或版本。' })
          return
        }
        if (typeof manager0.setVersionExemption !== 'function') {
          sendJson(res, 501, { ok: false, error: '当前 DSH 不支持版本豁免。' })
          return
        }
        const result = await enqueue(async () => {
          try {
            const change = await manager0.setVersionExemption(`${target}@${version}`, runtimeVersion, true, true)
            pushHistory(state, { type: 'exempt', name: target, version, runtimeVersion, application: change?.application ?? 'unknown' })
            writeState(state)
            return {
              ok: true,
              change: { application: change?.application ?? 'unknown', restartReason: change?.restartReason ?? null },
              requiresRestart: change?.application !== 'applied',
            }
          } catch (error) {
            pushHistory(state, { type: 'exempt', name: target, version, error: safeMessage(error) })
            writeState(state)
            return { ok: false, error: safeMessage(error) }
          }
        })
        sendJson(res, result.ok ? 200 : 500, result)
        return
      }

      sendJson(res, 400, { ok: false, error: `unknown op: ${op}` })
    }),
  )

  // ── scheduled auto-check / auto-update ────────────────────────────────────
  const timer = typeof ctx.get === 'function' ? ctx.get('timer') : undefined
  if (timer && typeof timer.interval === 'function') {
    const tick = () => {
      if (!state.settings.autoCheck) return
      const last = Date.parse(state.lastCheck?.at ?? '')
      const due = !Number.isFinite(last) || Date.now() - last >= state.settings.intervalHours * 3_600_000
      if (!due) return
      enqueue(() => runCheck({ deep: true, autoUpdate: true })).catch((error) => warn('scheduled check failed:', safeMessage(error)))
    }
    disposers.push(timer.interval(tick, TICK_MS))
    log('scheduled checks enabled (every', state.settings.intervalHours, 'h)')
  }

  ctx.effect(() => () => {
    for (const dispose of disposers) {
      try {
        dispose?.()
      } catch (error) {
        warn('dispose failed:', safeMessage(error))
      }
    }
    gate.dispose()
  })

  log('ready at', `${ROUTE_BASE}/*`, '· state:', statePath())
}
