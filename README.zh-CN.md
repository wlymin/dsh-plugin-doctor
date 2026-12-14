# 插件体检 · dsh-plugin-doctor

给 DeepSeek Harness（DSH）做体检的插件：**升级 DSH 之后，插件失效了、版本不兼容了、插件市场里那一条消失了、或者有兼容的新版本**——在这里一眼看到，并一键处理。

> Plugin health center for DeepSeek Harness: finds plugins that stopped working, became incompatible, disappeared from the market, or can upgrade to a compatible version — and repairs them with one click.

[English README](./README.md)

![插件体检面板：市场判定、统计、每个插件的状态与一键操作](docs/panel.png)

<sub>截图取自 DSH 0.3.0-rc.1 Windows 桌面版，路径里的用户名已打码。</sub>

---

## 它解决什么问题

DSH 升级后，插件生态最常见的四种故障，插件体检都会直接指出来，并给出对应操作：

| 症状 | 插件体检显示 | 一键操作 |
| --- | --- | --- |
| 插件在设置页/市场里不见了 | **文件缺失**：profile 依赖里声明了，磁盘上找不到 | 提示重装（不擅自改动） |
| 插件加载报错、功能整体失效 | **加载失败**：来自 DSH 插件运行时（`fiberPhase: failed`）的真实错误信息 | 停用 / 重试加载 |
| 升级后插件被自动停用 | **不兼容**：写明哪个包、要求哪个 DSH 版本、当前是什么版本 | 更新到兼容版本 / 冒险启用（版本豁免） |
| 有新版本但不知道能不能升 | **可更新**，并标出「更高版本已发布但与本机 DSH 不兼容」 | 更新到最新兼容版本 |
| 手动关掉过某个插件 | **已停用** | 启用 |

所有判断只来自 DSH 官方的插件管理服务（`pluginManager`），**插件体检自己不写 profile、不改 `package.json`、不碰 lockfile**。

### 插件市场还活着吗

面板顶部还有一行 **插件市场** 判定，专门覆盖「插件明明装好了、市场页面却打不开」这一类：

| 判定 | 含义 |
| --- | --- |
| **页面可用** | 市场插件有已挂载的插件行，并且它的客户端入口已注册（还能给出入口路径） |
| **已失效** | 插件的行是 `加载失败 / 不兼容 / 文件缺失 / 已停用`：市场页面因此不会出现 |
| **页面缺失** | 插件行活着，但客户端入口没有注册，或者入口路径返回 404 |
| **未安装** | profile 里找不到市场插件（名字被改过时可在 `settings.marketNames` 里补充） |
| **无法判断** | 宿主没有暴露 `clientModules`，或当前环境不允许探测 |

这一行是只读判断，不会去重装或改动市场插件。

## 安装

### 桌面端（推荐）

1. 打开 **设置 → 插件**（或插件市场）。
2. 选择从**本地路径 / 本地包**安装，指向本仓库目录或打包好的 `.tgz`。
3. 安装完成后，**设置 → 插件体检** 即可打开面板。

### 命令行

```bash
# 从 npm（发布后）
dsh plugin add dsh-plugin-doctor

# 从 GitHub
dsh plugin add github:wlymin/dsh-plugin-doctor

# 从本地目录（开发调试）
dsh plugin add link:/absolute/path/to/dsh-plugin-doctor
```

> DSH Desktop 运行时会锁住 profile，外部命令行安装可能被拒绝；此时请用桌面端界面安装，或先退出 Desktop 再执行 `dsh`。

## 使用

- **快速检查**：只读本地状态（秒级）：加载失败、不兼容、缺失、停用、以及 6 小时内缓存过的可用更新。
- **深度检查**：额外向 npm registry 查询每个已装插件的可用版本（十几秒），确认哪些更新与本机 DSH 兼容。
- **更新 / 启用 / 停用 / 重试加载**：每个按钮都调用官方插件管理，返回 DSH 自己的 `application` 结果；需要重启时面板会明确提示。
- **复制诊断**：把当前体检结果复制成文本，方便贴到 issue 里。
- **自动检查 + 自动更新白名单**：见下。
- **插件市场判定**：顶部一行，说明市场页面当前是哪一种状态（见上文「插件市场还活着吗」）。

### 设置

| 设置 | 默认 | 说明 |
| --- | --- | --- |
| 自动检查 | 开 | 后台每隔一段时间检查一次（宿主支持定时器时生效） |
| 检查间隔 | 6 小时 | 1–168 小时 |
| 自动更新白名单 | 关 / 空 | 只对白名单内、**且存在与本机 DSH 兼容的新版本**的插件执行自动更新；其余插件只提示不动手 |

状态与设置保存在 `~/.dsh/dsh-plugin-doctor.json`（可用 `DSH_HOME` 覆盖），不会写进 profile 的 patch 文件。

### 版本豁免（冒险启用）

DSH 0.3 起，插件的 `engines.dsh` / DSH peer 依赖与当前版本不匹配时会被直接停用。面板的**冒险启用**按钮就是官方版本豁免（`pluginManager.setVersionExemption`）：

> ⚠️ 它会让不兼容的插件强行运行，**可能导致 DSH 崩溃或数据丢失**。只在你知道风险并愿意承担时使用；确认后通常需要重启 Desktop。

## 安全边界

- 三个 HTTP 路由（`/dsh-plugin-doctor/health|state|command`）都要求已登录会话（`auth: 'required'`），并额外经过宿主连接守卫（`connection.requestRejection` / `admit`）。
- 不能停用或自动更新插件体检自身。
- 自动更新只对白名单生效，且目标版本必须通过 DSH 的兼容性检查，否则什么都不会改。
- 失败会写入操作记录（最多 40 条），可随时在面板底部展开查看。

## 兼容性

- DSH `^0.3.0-rc.1`，已在 `0.3.0-rc.1` 的 Windows 桌面版上**真实联调通过**：设置页分区能渲染，
  快速检查跑完后报告 18 个插件 / 2 个失败 / 2 个缺失 / 2 个可升级，面板重开后能从宿主状态取回上次检查时间。
- 需要宿主提供 `pluginManager` 与 `webServer`；缺少时直接退出而不报错（面板会提示服务不可用）。
- 纯 ESM、零运行时依赖；客户端是手写 module bundle，不需要构建步骤。

## 已知限制

- **装完要重启一次。** DSH 的插件管理器对「新装/换路径」的包给出 `restart-required`，重启前 `/dsh-plugin-doctor/*` 会一直是 404，面板也不会出现。更新插件后同理。
- **profile 里存在「已停用且不兼容」的包时，DSH 会拒绝任何新安装**，并把整次改动回滚（`installation rejected: … is incompatible with dsh …`）。这是宿主的行为，不是插件体检造成的；面板会把这类包标成**不兼容**，并给出更新 / 版本豁免两条出路。在把它们更新到兼容版本（或加精确版本豁免、或移除）之前，其他插件都装不进来。
- **Electron 打包版没有可用的 `dsh` 命令**（CLI 封在 `app.asar` 内）。命令行安装请用独立安装的 `dsh`，或在 Desktop 退出后执行。
- 版本豁免按**精确版本**生效（例如只对 `@scope/name@1.2.3` + `0.3.0-rc.1`），升级插件后需要重新授予。
- **给插件作者的一个坑**：0.3.x 的 Cordis 只认数组形态的 `export const inject = ['webServer']`；写成
  `{ required, optional }` 时 fiber 会一直停在 `pending`，路由永远不挂载，而且日志里没有任何报错。
  本插件最早就是这么挂住的。

## 开发

```bash
node test/smoke-host.mjs     # 宿主半边：起假宿主、跑全部路由
node test/smoke-client.mjs   # 客户端半边：用假 __ModuleLoader__ 加载并挂载面板
node test/verify-live.mjs    # 对正在运行的 DSH 做真实联调（默认 http://127.0.0.1:53418）
```

`verify-live.mjs` 也可以用环境变量 `DSH_URL` / `DSH_COOKIE` 指向别的实例；未登录时会看到 401/403 —— 那说明路由挂上了、守卫也在工作。

目录：

```
package.json          # dsh.bundle / dsh.client 声明、engines.dsh
cordis.patch.yml      # profile patch：挂载宿主半边
lib/index.js          # 宿主：体检、路由、定时任务、状态文件
lib/client.js         # 客户端：设置 → 插件体检 面板
locale/{zh,en}.json   # 插件详情页文案
assets/icon.svg       # 插件图标（64×64）
docs/panel.png        # README 里的面板截图
test/                 # 无依赖冒烟测试
```

## License

MIT
