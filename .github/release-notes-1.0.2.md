## 1.0.2 — 新增「插件市场」可用性探针

### 新功能

面板顶部多了一行 **插件市场** 判定，专门覆盖「插件装好了、市场页面却打不开」这一类问题 —— 这是只看插件状态看不到的：

| 判定 | 含义 |
| --- | --- |
| **页面可用** | 市场插件有已挂载的插件行，客户端入口已注册（会显示入口路径） |
| **已失效** | 插件行是 `加载失败 / 不兼容 / 文件缺失 / 已停用`，所以市场页面不会出现 |
| **页面缺失** | 插件行活着，但客户端入口没有注册，或入口路径返回 404 |
| **未安装** | profile 里找不到市场插件（改名了可在 settings.marketNames 里补充） |
| **无法判断** | 宿主没暴露 `clientModules`，或当前环境不允许探测 |

实现方式：`pluginManager.listPlugins/listBundles` 找到市场插件，再用宿主的 `clientModules.clientPath()`
（以及 `graph()` 里能匹配到的 id）确认客户端入口是否注册；这一步全部是只读的，不会重装或改动市场插件。
「复制诊断」里也会带上 `market: <verdict> - <detail>` 一行。

### 验证

- 在 DSH `0.3.0-rc.1` 桌面版上真实联调：面板显示
  `插件市场 页面可用 — 插件市场（dshmarket）的入口已注册：…\profiles\desktop\node_modules\dshmarket\client\client.js`。
- `test/smoke-host.mjs` 增加四种情形的断言：无 `clientModules`（unknown）、已注册（ok）、入口缺失（page-missing）、
  市场插件被停用（broken）；`node test/smoke-host.mjs` 与 `node test/smoke-client.mjs` 均通过。

### 已知限制（未变）

- 装完要重启一次（`restart-required`）；profile 里存在「已停用且不兼容」的包时，DSH 会拒绝任何新安装。
- 「页面缺失」只能判定「入口没注册/入口 404」；如果 DSH 本身起不来，面板也打不开，这种故障需要先修 DSH。
