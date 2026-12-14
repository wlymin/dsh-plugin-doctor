# 插件体检 · dsh-plugin-doctor

给 DeepSeek Harness（DSH）做体检的插件：**升级 DSH 之后，插件失效了、版本不兼容了、插件市场里那一条消失了、或者有兼容的新版本**——在这里一眼看到，并一键处理。

> Plugin health center for DeepSeek Harness: finds plugins that stopped working, became incompatible, disappeared from the market, or can upgrade to a compatible version — and repairs them with one click.

[English README](./README.md)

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

- DSH `^0.3.0-rc.1`（在 0.3.0-rc.1 上验证）。
- 需要宿主提供 `pluginManager` 与 `webServer`；缺少时直接退出而不报错（面板会提示服务不可用）。
- 纯 ESM、零运行时依赖；客户端是手写 module bundle，不需要构建步骤。

## 开发

```bash
node test/smoke-host.mjs     # 宿主半边：起假宿主、跑全部路由
node test/smoke-client.mjs   # 客户端半边：用假 __ModuleLoader__ 加载并挂载面板
```

目录：

```
package.json          # dsh.bundle / dsh.client 声明、engines.dsh
cordis.patch.yml      # profile patch：挂载宿主半边
lib/index.js          # 宿主：体检、路由、定时任务、状态文件
lib/client.js         # 客户端：设置 → 插件体检 面板
locale/{zh,en}.json   # 插件详情页文案
assets/icon.svg       # 插件图标（64×64）
test/                 # 无依赖冒烟测试
```

## License

MIT
