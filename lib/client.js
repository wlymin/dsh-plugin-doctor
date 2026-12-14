/**
 * dsh-plugin-doctor — Client half (Settings → 插件体检).
 *
 * Hand-written module bundle: DSH's client loader reads `window.__ModuleLoader__`,
 * and the id below must equal the package name.
 */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-doctor',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    var react = require('react')
    var h = react.createElement
    var useState = react.useState
    var useEffect = react.useEffect
    var useCallback = react.useCallback
    var useMemo = react.useMemo

    var API = '/dsh-plugin-doctor'
    var CSS_ID = 'dsh-plugin-doctor-css'

    // ── i18n ────────────────────────────────────────────────────────────────
    var zh = {
      title: '插件体检',
      subtitle: '检查插件是否失效、版本不兼容、市场里消失，或可以升级到兼容版本。',
      marketTitle: '插件市场',
      market_ok: '页面可用',
      market_broken: '已失效',
      market_page_missing: '页面缺失',
      market_absent: '未安装',
      market_unknown: '无法判断',
      checkFast: '快速检查',
      checkDeep: '深度检查',
      checking: '检查中…',
  never: '还没有检查过',
  staleHint: '明细只在本次会话内保留，重新跑一次检查即可看清单。',
      checkedAt: '上次检查',
      deepHint: '深度检查会向 npm registry 查询每个插件的可用版本，需要十几秒。',
      total: '插件',
      failed: '加载失败',
      incompatible: '不兼容',
      disabled: '已停用',
      missing: '文件缺失',
      update: '可更新',
      ok: '正常',
      platform: '平台不支持',
      error: '异常',
      allOk: '没有发现问题。',
      actionsRequired: '个插件需要处理',
      status_ok: '正常',
      status_update: '可更新',
      status_disabled: '已停用',
      status_failed: '加载失败',
      status_incompatible: '不兼容',
      status_platform: '平台不支持',
      status_missing: '文件缺失',
      status_error: '异常',
      btnEnable: '启用',
      btnDisable: '停用',
      btnUpdate: '更新',
      btnExempt: '冒险启用',
      btnReload: '重试加载',
      btnDetail: '详情',
      btnHide: '收起',
      exemptConfirm: '版本豁免会让不兼容的插件强行运行，可能导致 DSH 崩溃或数据丢失。只有在你知道风险并愿意承担时才继续。确定继续吗？',
      restart: '改动已保存，但需要重启 DSH Desktop 才会生效。',
      applied: '已生效。',
      failedOp: '操作失败',
      settings: '设置',
      autoCheck: '自动检查',
      interval: '检查间隔（小时）',
      autoUpdate: '自动更新白名单',
      autoUpdateHint: '只对白名单里、且存在「与本机 DSH 兼容的新版本」的插件自动更新；其余插件只提示，不会改动。',
      allowlist: '白名单',
      allowlistEmpty: '白名单为空：不会自动更新任何插件。',
      save: '保存设置',
      saved: '设置已保存。',
      history: '操作记录',
      historyEmpty: '暂无记录。',
      copy: '复制诊断',
      copied: '已复制到剪贴板。',
      none: '（无）',
      updateTo: '更新到',
      newVersionBlocked: '更高版本已发布但与当前 DSH 不兼容',
      note: '说明',
      statePath: '状态文件',
      retry: '重试',
      loadFailed: '读取状态失败',
      selfNote: '插件体检自身的更新请走插件市场。',
    }
    var en = {
      title: 'Plugin Doctor',
      subtitle: 'Finds plugins that stopped working, became incompatible, disappeared from the market, or can upgrade to a compatible version.',
      marketTitle: 'Market',
      market_ok: 'page available',
      market_broken: 'broken',
      market_page_missing: 'page missing',
      market_absent: 'not installed',
      market_unknown: 'cannot tell',
      checkFast: 'Quick check',
      checkDeep: 'Deep check',
      checking: 'Checking…',
  never: 'Never checked yet',
  staleHint: 'The per-plugin list lives in this session only - run a check again to see it.',
      checkedAt: 'Last check',
      deepHint: 'A deep check asks the npm registry for every plugin’s available versions and takes a while.',
      total: 'Plugins',
      failed: 'Load failures',
      incompatible: 'Incompatible',
      disabled: 'Disabled',
      missing: 'Missing files',
      update: 'Updates',
      ok: 'Healthy',
      platform: 'Unsupported platform',
      error: 'Errors',
      allOk: 'No problems found.',
      actionsRequired: 'plugins need attention',
      status_ok: 'Healthy',
      status_update: 'Update',
      status_disabled: 'Disabled',
      status_failed: 'Load failed',
      status_incompatible: 'Incompatible',
      status_platform: 'Unsupported',
      status_missing: 'Missing',
      status_error: 'Error',
      btnEnable: 'Enable',
      btnDisable: 'Disable',
      btnUpdate: 'Update',
      btnExempt: 'Force enable',
      btnReload: 'Try reload',
      btnDetail: 'Details',
      btnHide: 'Hide',
      exemptConfirm: 'A version exemption runs an incompatible plugin anyway and can crash DSH or lose data. Continue only if you accept that risk.',
      restart: 'Saved, but DSH Desktop must restart for this to take effect.',
      applied: 'Applied.',
      failedOp: 'Operation failed',
      settings: 'Settings',
      autoCheck: 'Automatic checks',
      interval: 'Interval (hours)',
      autoUpdate: 'Auto-update allowlist',
      autoUpdateHint: 'Only allowlisted plugins with a newer version compatible with this DSH are updated automatically. Everything else is only reported.',
      allowlist: 'Allowlist',
      allowlistEmpty: 'Allowlist is empty: nothing updates automatically.',
      save: 'Save settings',
      saved: 'Settings saved.',
      history: 'Activity',
      historyEmpty: 'Nothing yet.',
      copy: 'Copy diagnostics',
      copied: 'Copied.',
      none: '(none)',
      updateTo: 'Update to',
      newVersionBlocked: 'A newer version exists but is incompatible with this DSH',
      note: 'Note',
      statePath: 'State file',
      retry: 'Retry',
      loadFailed: 'Cannot read state',
      selfNote: 'Update Plugin Doctor itself through the plugin market.',
    }

    function detectLanguage() {
      var candidates = []
      try {
        if (typeof navigator !== 'undefined') candidates.push(navigator.language || '')
        if (typeof document !== 'undefined' && document.documentElement) {
          candidates.push(document.documentElement.lang || '')
        }
      } catch (error) {}
      for (var i = 0; i < candidates.length; i += 1) {
        if (/^zh/i.test(candidates[i])) return 'zh'
      }
      return 'en'
    }

    var dict = detectLanguage() === 'zh' ? zh : en

    function t(key) {
      return dict[key] !== undefined ? dict[key] : key
    }

    // ── styles ──────────────────────────────────────────────────────────────
    function ensureStyle() {
      if (typeof document === 'undefined') return
      if (document.getElementById(CSS_ID)) return
      var css = [
        '.__pd_root{display:flex;flex-direction:column;gap:14px;padding:4px 2px 18px;min-width:0;color:var(--dsw-alias-label-primary,#1f2329)}',
        '.__pd_head{display:flex;flex-wrap:wrap;gap:8px;align-items:baseline;justify-content:space-between}',
        '.__pd_title{font-size:15px;font-weight:600;line-height:1.4}',
        '.__pd_sub{font-size:12px;color:var(--dsw-alias-label-tertiary,#8b9098);line-height:1.6;margin-top:2px}',
        '.__pd_btns{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
        '.__pd_btn{appearance:none;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));background:transparent;color:inherit;border-radius:8px;padding:5px 12px;font-size:12px;line-height:1.5;cursor:pointer;transition:background .15s,border-color .15s,opacity .15s;font-family:inherit}',
        '.__pd_btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-3,rgba(128,128,128,.10));border-color:var(--dsw-alias-label-tertiary,#8b9098)}',
        '.__pd_btn:disabled{opacity:.45;cursor:default}',
        '.__pd_btn_primary{background:var(--dsw-alias-state-business-primary,#3964fe);border-color:transparent;color:#fff;font-weight:500}',
        '.__pd_btn_primary:hover:not(:disabled){background:var(--dsw-alias-state-business-primary,#3964fe);filter:brightness(1.08)}',
        '.__pd_btn_danger{color:var(--dsw-alias-state-error-primary,#e5484d);border-color:var(--dsw-alias-state-error-primary,#e5484d)}',
        '.__pd_chips{display:flex;flex-wrap:wrap;gap:6px}',
        '.__pd_chip{display:inline-flex;gap:5px;align-items:center;border-radius:999px;padding:2px 10px;font-size:11px;line-height:1.7;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));color:var(--dsw-alias-label-secondary,#5b6068)}',
        '.__pd_chip b{font-weight:600;color:var(--dsw-alias-label-primary,#1f2329)}',
        '.__pd_chip_bad{border-color:var(--dsw-alias-state-error-primary,#e5484d);color:var(--dsw-alias-state-error-primary,#e5484d)}',
        '.__pd_banner{font-size:12px;line-height:1.6;border-radius:8px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));background:var(--dsw-alias-bg-layer-3,rgba(128,128,128,.08))}',
        '.__pd_banner_error{border-color:var(--dsw-alias-state-error-primary,#e5484d);color:var(--dsw-alias-state-error-primary,#e5484d)}',
        '.__pd_banner_ok{border-color:var(--dsw-alias-state-business-primary,#3964fe)}',
        '.__pd_market_label{font-weight:600;font-size:12px;line-height:1.7}',
        '.__pd_market_bad .__pd_market_label{color:var(--dsw-alias-state-error-primary,#e5484d)}',
        '.__pd_list{display:flex;flex-direction:column;gap:8px;max-height:min(58vh,620px);overflow:auto;padding-right:2px}',
        '.__pd_row{border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));border-radius:10px;padding:9px 11px;display:flex;flex-direction:column;gap:7px;background:var(--dsw-alias-bg-layer-3,rgba(128,128,128,.04))}',
        '.__pd_row_head{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}',
        '.__pd_row_id{display:flex;flex-wrap:wrap;gap:8px;align-items:baseline;min-width:0}',
        '.__pd_name{font-size:13px;font-weight:600;overflow-wrap:anywhere}',
        '.__pd_ver{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b9098);font-family:ui-monospace,SFMono-Regular,Menlo,monospace}',
        '.__pd_badge{font-size:11px;line-height:1.6;padding:1px 8px;border-radius:999px;border:1px solid currentColor;white-space:nowrap}',
        '.__pd_reason{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary,#5b6068);overflow-wrap:anywhere}',
        '.__pd_detail{font-size:11.5px;line-height:1.6;color:var(--dsw-alias-label-tertiary,#8b9098);overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}',
        '.__pd_row_actions{display:flex;flex-wrap:wrap;gap:6px}',
        '.__pd_entries{display:flex;flex-direction:column;gap:2px;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b9098)}',
        '.__pd_grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}',
        '.__pd_field{display:flex;flex-direction:column;gap:5px;font-size:12px;color:var(--dsw-alias-label-secondary,#5b6068)}',
        '.__pd_field input[type=number],.__pd_field input[type=text]{border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));background:transparent;color:inherit;border-radius:8px;padding:4px 8px;font-size:12px;font-family:inherit;width:100%;box-sizing:border-box}',
        '.__pd_check{display:flex;gap:6px;align-items:center;font-size:12px;color:var(--dsw-alias-label-secondary,#5b6068);cursor:pointer}',
        '.__pd_allow{display:flex;flex-wrap:wrap;gap:6px 12px;max-height:180px;overflow:auto;border:1px dashed var(--dsw-alias-border-l2,rgba(128,128,128,.28));border-radius:8px;padding:8px 10px}',
        '.__pd_hist{display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b9098);max-height:160px;overflow:auto}',
        '.__pd_hist_row{display:flex;gap:8px;align-items:baseline}',
        '.__pd_hist_type{min-width:64px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}',
        '.__pd_details{border-top:1px dashed var(--dsw-alias-border-l2,rgba(128,128,128,.28));padding-top:8px;margin-top:2px}',
        '.__pd_summary{cursor:pointer;font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary,#5b6068);list-style:none}',
        '.__pd_summary::-webkit-details-marker{display:none}',
        '.__pd_muted{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b9098)}',
        '.__pd_ok{color:var(--dsw-alias-state-business-primary,#3964fe)}',
        '.__pd_bad{color:var(--dsw-alias-state-error-primary,#e5484d)}',
        '.__pd_warn{color:var(--dsw-alias-state-warning-primary,#d97706)}',
      ].join('\n')
      var style = document.createElement('style')
      style.id = CSS_ID
      style.setAttribute('data-plugin', 'dsh-plugin-doctor')
      style.textContent = css
      document.head.appendChild(style)
    }

    var STATUS_TEXT = {
      ok: 'status_ok',
      update: 'status_update',
      disabled: 'status_disabled',
      failed: 'status_failed',
      incompatible: 'status_incompatible',
      platform: 'status_platform',
      missing: 'status_missing',
      error: 'status_error',
    }

    var STATUS_COLOR = {
      ok: '__pd_ok',
      update: '__pd_ok',
      failed: '__pd_bad',
      incompatible: '__pd_bad',
      missing: '__pd_bad',
      error: '__pd_bad',
      platform: '__pd_warn',
      disabled: '__pd_warn',
    }

    // ── api ─────────────────────────────────────────────────────────────────
    function request(path, options) {
      var init = options || {}
      init.credentials = 'same-origin'
      init.headers = Object.assign({ Accept: 'application/json' }, init.headers || {})
      return fetch(API + path, init).then(function (response) {
        return response
          .text()
          .then(function (text) {
            var data
            try {
              data = text ? JSON.parse(text) : {}
            } catch (error) {
              data = { ok: false, error: text.slice(0, 200) }
            }
            if (!response.ok) {
              var message = data && data.error ? data.error : 'HTTP ' + response.status
              var failure = new Error(message)
              failure.status = response.status
              failure.data = data
              throw failure
            }
            return data
          })
      })
    }

    function command(body) {
      return request('/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    }

    function formatTime(iso) {
      if (!iso) return ''
      var date = new Date(iso)
      if (Number.isNaN(date.getTime())) return iso
      try {
        return date.toLocaleString()
      } catch (error) {
        return date.toISOString()
      }
    }

    function summarizeText(state) {
      var lines = []
      lines.push('dsh-plugin-doctor report')
      lines.push('runtime: ' + (state.runtimeVersion || 'unknown'))
      lines.push('checked: ' + (state.lastCheck && state.lastCheck.at ? state.lastCheck.at : 'never'))
      var report = state.report
      if (report && report.market) {
        lines.push(
          'market: ' + report.market.verdict + (report.market.detail ? ' - ' + report.market.detail : ''),
        )
      }
      if (report && Array.isArray(report.rows)) {
        for (var i = 0; i < report.rows.length; i += 1) {
          var row = report.rows[i]
          lines.push(
            '- ' + row.name + '@' + (row.installedVersion || '?') + ' [' + row.status + '] ' + (row.reason || '') +
              (row.latest && row.latest.version ? ' -> ' + row.latest.version : ''),
          )
        }
      }
      if (state.statePath) lines.push('state: ' + state.statePath)
      return lines.join('\n')
    }

    // ── components ──────────────────────────────────────────────────────────
    function Row(props) {
      var row = props.row
      var busy = props.busy
      var onAction = props.onAction
      var allowlisted = props.allowlisted
      var expanded = props.expanded
      var toggle = props.toggle

      var colorClass = STATUS_COLOR[row.status] || '__pd_muted'
      var statusLabel = t(STATUS_TEXT[row.status] || 'status_error')
      var badge = h('span', { className: '__pd_badge ' + colorClass }, statusLabel)

      var actionButtons = []
      var actions = Array.isArray(row.actions) ? row.actions : []
      for (var i = 0; i < actions.length; i += 1) {
        var action = actions[i]
        var label = t('btnEnable')
        var primary = false
        if (action.kind === 'update') {
          label = t('updateTo') + ' ' + (action.payload.version || '')
          primary = true
        } else if (action.kind === 'enable') {
          label = t('btnEnable')
          primary = true
        } else if (action.kind === 'disable') {
          label = t('btnDisable')
        } else if (action.kind === 'exempt') {
          label = t('btnExempt')
        } else if (action.kind === 'reload') {
          label = t('btnReload')
        }
        ;(function (one) {
          actionButtons.push(
            h(
              'button',
              {
                key: one.kind + ':' + (one.payload && one.payload.version ? one.payload.version : ''),
                className: '__pd_btn' + (primary ? ' __pd_btn_primary' : '') + (one.kind === 'exempt' ? ' __pd_btn_danger' : ''),
                disabled: Boolean(busy),
                onClick: function () {
                  onAction(one, row)
                },
              },
              label,
            ),
          )
        })(action)
      }

      var entries = Array.isArray(row.entries) ? row.entries : []
      var brokenEntries = []
      for (var j = 0; j < entries.length; j += 1) {
        if (entries[j].phase === 'failed' || entries[j].diagnostic) brokenEntries.push(entries[j])
      }

      var detailLines = []
      if (row.status === 'incompatible' && row.detail) detailLines.push(row.detail)
      if (row.blocked && row.blocked.version) {
        detailLines.push(t('newVersionBlocked') + ': ' + row.blocked.version)
      }
      if (row.note) detailLines.push(t('note') + ': ' + row.note)
      if (row.error) detailLines.push('error: ' + row.error)
      if (row.source) detailLines.push('source: ' + row.source)

      return h(
        'div',
        { className: '__pd_row', key: row.name },
        h(
          'div',
          { className: '__pd_row_head' },
          h(
            'div',
            { className: '__pd_row_id' },
            h('span', { className: '__pd_name' }, row.title || row.name),
            h('span', { className: '__pd_ver' }, row.name + (row.installedVersion ? '@' + row.installedVersion : '')),
            badge,
            allowlisted ? h('span', { className: '__pd_badge __pd_ok' }, '★') : null,
          ),
          h(
            'div',
            { className: '__pd_row_actions' },
            actionButtons,
            detailLines.length || brokenEntries.length
              ? h(
                  'button',
                  {
                    className: '__pd_btn',
                    onClick: function () {
                      toggle(row.name)
                    },
                  },
                  expanded ? t('btnHide') : t('btnDetail'),
                )
              : null,
          ),
        ),
        row.reason ? h('div', { className: '__pd_reason' }, row.reason) : null,
        expanded
          ? h(
              'div',
              { className: '__pd_details' },
              detailLines.length
                ? detailLines.map(function (line, index) {
                    return h('div', { className: '__pd_detail', key: 'd' + index }, line)
                  })
                : null,
              brokenEntries.length
                ? h(
                    'div',
                    { className: '__pd_entries' },
                    brokenEntries.map(function (entry) {
                      return h(
                        'div',
                        { key: entry.rowId || entry.moduleName },
                        (entry.title || entry.moduleName) + ' · ' + entry.moduleName + ' · ' + (entry.phase || 'unknown') +
                          (entry.enabled === false ? ' · disabled' : ''),
                      )
                    }),
                  )
                : null,
            )
          : null,
      )
    }

    function Panel() {
      ensureStyle()
      var stateHook = useState(null)
      var state = stateHook[0]
      var setState = stateHook[1]
      var busyHook = useState('')
      var busy = busyHook[0]
      var setBusy = busyHook[1]
      var messageHook = useState(null)
      var message = messageHook[0]
      var setMessage = messageHook[1]
      var errorHook = useState(null)
      var error = errorHook[0]
      var setError = errorHook[1]
      var expandedHook = useState({})
      var expanded = expandedHook[0]
      var setExpanded = expandedHook[1]
      var settingsHook = useState(null)
      var settingsDraft = settingsHook[0]
      var setSettingsDraft = settingsHook[1]
      var showSettingsHook = useState(false)
      var showSettings = showSettingsHook[0]
      var setShowSettings = showSettingsHook[1]
      var allowNewHook = useState('')
      var allowNew = allowNewHook[0]
      var setAllowNew = allowNewHook[1]

      var hydrate = useCallback(function (payload) {
        setState(payload)
        setSettingsDraft(
          payload && payload.settings
            ? {
                autoCheck: Boolean(payload.settings.autoCheck),
                intervalHours: payload.settings.intervalHours,
                autoUpdate: {
                  enabled: Boolean(payload.settings.autoUpdate && payload.settings.autoUpdate.enabled),
                  allow: (payload.settings.autoUpdate && payload.settings.autoUpdate.allow) || [],
                },
              }
            : null,
        )
      }, [])

      useEffect(
        function () {
          var alive = true
          request('/state')
            .then(function (payload) {
              if (alive) hydrate(payload)
            })
            .catch(function (failure) {
              if (alive) setError(t('loadFailed') + ': ' + failure.message)
            })
          return function () {
            alive = false
          }
        },
        [hydrate],
      )

      var runCheck = useCallback(
        function (deep) {
          setBusy('check')
          setError(null)
          setMessage(null)
          command({ op: 'check', deep: Boolean(deep) })
            .then(function (payload) {
              if (payload && payload.state) hydrate(payload.state)
              setMessage(deep ? null : payload && payload.report ? null : null)
            })
            .catch(function (failure) {
              setError(failure.message)
            })
            .then(function () {
              setBusy('')
            })
        },
        [hydrate],
      )

      var onAction = useCallback(
        function (action, row) {
          var body = Object.assign({ op: action.kind }, action.payload || {})
          if (action.kind === 'exempt') {
            var confirmed = true
            try {
              confirmed = window.confirm(t('exemptConfirm'))
            } catch (confirmError) {
              confirmed = false
            }
            if (!confirmed) return
          }
          setBusy(row.name)
          setError(null)
          setMessage(null)
          command(body)
            .then(function (payload) {
              setMessage(payload && payload.requiresRestart ? t('restart') : t('applied'))
              return command({ op: 'check', deep: false }).then(function (next) {
                if (next && next.state) hydrate(next.state)
              })
            })
            .catch(function (failure) {
              setError(t('failedOp') + ': ' + failure.message)
            })
            .then(function () {
              setBusy('')
            })
        },
        [hydrate],
      )

      var toggle = useCallback(function (name) {
        setExpanded(function (previous) {
          var next = Object.assign({}, previous)
          next[name] = !next[name]
          return next
        })
      }, [])

      var saveSettings = useCallback(
        function () {
          if (!settingsDraft) return
          setBusy('settings')
          setError(null)
          command({ op: 'settings', settings: settingsDraft })
            .then(function (payload) {
              if (payload && payload.state) hydrate(payload.state)
              setMessage(t('saved'))
            })
            .catch(function (failure) {
              setError(t('failedOp') + ': ' + failure.message)
            })
            .then(function () {
              setBusy('')
            })
        },
        [settingsDraft, hydrate],
      )

      var copyReport = useCallback(
        function () {
          if (!state) return
          var text = summarizeText(state)
          var done = function () {
            setMessage(t('copied'))
          }
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(text).then(done, function () {})
              return
            }
          } catch (error) {}
          try {
            var area = document.createElement('textarea')
            area.value = text
            document.body.appendChild(area)
            area.select()
            document.execCommand('copy')
            document.body.removeChild(area)
            done()
          } catch (error) {}
        },
        [state],
      )

      var report = state && state.report ? state.report : null
      var counts = report && report.counts ? report.counts : null
      var rows = report && Array.isArray(report.rows) ? report.rows : []
      var market = report && report.market ? report.market : null
      var marketClass = !market
        ? ''
        : market.verdict === 'ok'
        ? '__pd_market_ok'
        : market.verdict === 'unknown' || market.verdict === 'absent'
        ? '__pd_market_warn'
        : '__pd_market_bad'
      var marketLabel = market
        ? t('marketTitle') + ' ' + t('market_' + String(market.verdict).replace(/-/g, '_'))
        : ''

      var chips = []
      if (counts) {
        chips.push({ label: t('total'), value: counts.total })
        ;[
          ['failed', 'failed'],
          ['incompatible', 'incompatible'],
          ['missing', 'missing'],
          ['disabled', 'disabled'],
          ['update', 'update'],
        ].forEach(function (pair) {
          if (counts[pair[1]] > 0) chips.push({ label: t(pair[0]), value: counts[pair[1]], bad: pair[1] !== 'update' })
        })
        if (!counts.failed && !counts.incompatible && !counts.missing && !counts.disabled && !counts.update) {
          chips.push({ label: t('ok'), value: counts.ok })
        }
      }

      var allowSet = {}
      var allow = settingsDraft && settingsDraft.autoUpdate ? settingsDraft.autoUpdate.allow || [] : []
      for (var a = 0; a < allow.length; a += 1) allowSet[allow[a]] = true

      var installedNames = []
      for (var r = 0; r < rows.length; r += 1) installedNames.push(rows[r].name)

      var lastCheckText = state && state.lastCheck && state.lastCheck.at
        ? t('checkedAt') + ' ' + formatTime(state.lastCheck.at) + (state.lastCheck.scope === 'deep' ? ' · deep' : '')
        : t('never')

      var history = state && Array.isArray(state.history) ? state.history : []

      return h(
        'div',
        { className: '__pd_root' },
        h(
          'div',
          { className: '__pd_head' },
          h(
            'div',
            null,
            h('div', { className: '__pd_title' }, t('title')),
            h('div', { className: '__pd_sub' }, t('subtitle')),
            h(
              'div',
              { className: '__pd_muted', style: { marginTop: '4px' } },
              lastCheckText +
                (state && state.runtimeVersion && state.runtimeVersion !== 'unknown'
                  ? ' · DSH ' + state.runtimeVersion
                  : ''),
            ),
          ),
          h(
            'div',
            { className: '__pd_btns' },
            h(
              'button',
              { className: '__pd_btn __pd_btn_primary', disabled: Boolean(busy), onClick: function () { runCheck(true) } },
              busy === 'check' ? t('checking') : t('checkDeep'),
            ),
            h(
              'button',
              { className: '__pd_btn', disabled: Boolean(busy), onClick: function () { runCheck(false) } },
              t('checkFast'),
            ),
            h(
              'button',
              { className: '__pd_btn', onClick: function () { setShowSettings(!showSettings) } },
              t('settings'),
            ),
            h('button', { className: '__pd_btn', disabled: !state, onClick: copyReport }, t('copy')),
          ),
        ),
        message ? h('div', { className: '__pd_banner __pd_banner_ok' }, message) : null,
        error
          ? h(
              'div',
              { className: '__pd_banner __pd_banner_error' },
              error,
              ' ',
              h('button', { className: '__pd_btn', onClick: function () { runCheck(false) } }, t('retry')),
            )
          : null,
        report && report.degraded ? h('div', { className: '__pd_banner __pd_banner_error' }, report.degraded) : null,
        chips.length
          ? h(
              'div',
              { className: '__pd_chips' },
              chips.map(function (chip, index) {
                return h(
                  'span',
                  { className: '__pd_chip' + (chip.bad ? ' __pd_chip_bad' : ''), key: 'c' + index },
                  chip.label,
                  h('b', null, String(chip.value)),
                )
              }),
            )
          : null,
        report && counts && !counts.actionRequired && rows.length
          ? h('div', { className: '__pd_banner __pd_banner_ok' }, t('allOk'))
          : null,
        market
          ? h(
              'div',
              {
                className:
                  '__pd_banner' +
                  (marketClass === '__pd_market_ok'
                    ? ' __pd_banner_ok'
                    : marketClass === '__pd_market_bad'
                    ? ' __pd_banner_error __pd_market_bad'
                    : ''),
              },
              h('span', { className: '__pd_market_label' }, marketLabel),
              market.detail
                ? h('div', { className: '__pd_muted', style: { marginTop: '3px' } }, market.detail)
                : null,
            )
          : null,
        report && Array.isArray(report.autoUpdated) && report.autoUpdated.length
          ? h(
              'div',
              { className: '__pd_banner' },
              report.autoUpdated
                .map(function (item) {
                  return item.name + ' → ' + item.version + (item.error ? ' (' + item.error + ')' : ' [' + item.application + ']')
                })
                .join(' · '),
            )
          : null,
        rows.length
          ? h(
              'div',
              { className: '__pd_list' },
              rows.map(function (row) {
                return h(Row, {
                  key: row.name,
                  row: row,
                  busy: Boolean(busy) && busy !== 'check' && busy !== 'settings',
                  allowlisted: Boolean(allowSet[row.name]),
                  expanded: Boolean(expanded[row.name]),
                  toggle: toggle,
                  onAction: onAction,
                })
              }),
            )
          : !busy
          ? h(
              'div',
              { className: '__pd_muted' },
              state && state.lastCheck && state.lastCheck.at
                ? t('staleHint')
                : t('never') + ' — ' + t('checkFast') + ' / ' + t('checkDeep'),
            )
          : null,
        showSettings && settingsDraft
          ? h(
              'div',
              { className: '__pd_details' },
              h('div', { className: '__pd_title', style: { fontSize: '13px', marginBottom: '8px' } }, t('settings')),
              h(
                'div',
                { className: '__pd_grid' },
                h(
                  'label',
                  { className: '__pd_check' },
                  h('input', {
                    type: 'checkbox',
                    checked: Boolean(settingsDraft.autoCheck),
                    onChange: function (event) {
                      setSettingsDraft(Object.assign({}, settingsDraft, { autoCheck: Boolean(event.target.checked) }))
                    },
                  }),
                  t('autoCheck'),
                ),
                h(
                  'label',
                  { className: '__pd_field' },
                  t('interval'),
                  h('input', {
                    type: 'number',
                    min: 1,
                    max: 168,
                    value: settingsDraft.intervalHours,
                    onChange: function (event) {
                      var value = Number(event.target.value)
                      setSettingsDraft(
                        Object.assign({}, settingsDraft, {
                          intervalHours: Number.isFinite(value) ? value : settingsDraft.intervalHours,
                        }),
                      )
                    },
                  }),
                ),
                h(
                  'label',
                  { className: '__pd_check' },
                  h('input', {
                    type: 'checkbox',
                    checked: Boolean(settingsDraft.autoUpdate.enabled),
                    onChange: function (event) {
                      setSettingsDraft(
                        Object.assign({}, settingsDraft, {
                          autoUpdate: Object.assign({}, settingsDraft.autoUpdate, { enabled: Boolean(event.target.checked) }),
                        }),
                      )
                    },
                  }),
                  t('autoUpdate'),
                ),
              ),
              h('div', { className: '__pd_muted', style: { margin: '8px 0 6px' } }, t('autoUpdateHint')),
              h(
                'div',
                { className: '__pd_allow' },
                installedNames.length
                  ? installedNames.map(function (name) {
                      return h(
                        'label',
                        { className: '__pd_check', key: 'allow:' + name },
                        h('input', {
                          type: 'checkbox',
                          checked: Boolean(allowSet[name]),
                          onChange: function (event) {
                            var next = allow.filter(function (item) {
                              return item !== name
                            })
                            if (event.target.checked) next.push(name)
                            setSettingsDraft(
                              Object.assign({}, settingsDraft, {
                                autoUpdate: Object.assign({}, settingsDraft.autoUpdate, { allow: next }),
                              }),
                            )
                          },
                        }),
                        name,
                      )
                    })
                  : h('span', { className: '__pd_muted' }, t('allowlistEmpty')),
              ),
              h(
                'div',
                { className: '__pd_btns', style: { marginTop: '10px' } },
                h(
                  'button',
                  { className: '__pd_btn __pd_btn_primary', disabled: busy === 'settings', onClick: saveSettings },
                  t('save'),
                ),
                h('button', { className: '__pd_btn', onClick: function () { setShowSettings(false) } }, t('btnHide')),
              ),
              state && state.statePath
                ? h('div', { className: '__pd_muted', style: { marginTop: '8px' } }, t('statePath') + ': ' + state.statePath)
                : null,
            )
          : null,
        history.length
          ? h(
              'details',
              { className: '__pd_details' },
              h('summary', { className: '__pd_summary' }, t('history') + ' (' + history.length + ')'),
              h(
                'div',
                { className: '__pd_hist', style: { marginTop: '6px' } },
                history.slice(0, 20).map(function (item, index) {
                  return h(
                    'div',
                    { className: '__pd_hist_row', key: 'h' + index },
                    h('span', { className: '__pd_hist_type' }, item.type || '?'),
                    h('span', null, (item.name || '') + (item.version ? '@' + item.version : '')),
                    h('span', { className: item.error ? '__pd_bad' : '__pd_muted' }, item.error ? item.error : item.application || ''),
                    h('span', { className: '__pd_muted' }, formatTime(item.at)),
                  )
                }),
              ),
            )
          : null,
      )
    }

    function apply(ctx) {
      ctx.slots.inject('settings.section', function () {
        return ctx.slots.register(
          {
            name: 'settings.section',
            id: 'dsh-plugin-doctor',
            order: 27,
            label: function () {
              return t('title')
            },
          },
          function () {
            return h(Panel, {})
          },
        )
      })
    }

    exports.apply = apply
    exports.inject = ['slots']
    return module.exports
  },
})
