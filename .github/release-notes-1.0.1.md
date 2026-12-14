## 1.0.1 — 首个真实联调通过的版本

### 修复

- **插件启动即挂住（关键）**：`inject` 原来写成 `{ required, optional }` 对象形态。0.3.x 的 Cordis 只认数组形态，
  fiber 会一直停在 `pending`，`/dsh-plugin-doctor/*` 路由永远不挂载，日志里也**没有任何报错**。
  现在改成 `export const inject = ['webServer', 'pluginManager']`，`connection` / `timer` 改为在 `apply` 里用
  `ctx.get` 容错读取。已在 DSH `0.3.0-rc.1` 桌面版上验证：面板出现、检查跑完、重开能取回上次结果。
- **面板显示 `DSH unknown`**：宿主改为从 `resources/app.asar/dsh/package.json` 读取运行时版本
  （Electron 的 fs 能读 asar，普通 Node 读不到，所以整段包在 try/catch 里），并缓存成功结果。

### 改进

- 重开面板时，如果内存里的明细已经没了但宿主还记得上次检查时间，提示改成
  「明细只在本次会话内保留，重新跑一次检查即可看清单」，不再说「还没有检查过」。
- 两个 smoke 测试新增断言：`inject` 必须是数组且正是 `['webServer','pluginManager']`。

### 已知限制（未变）

- 装完要重启一次（`restart-required`）；profile 里存在「已停用且不兼容」的包时，DSH 会拒绝任何新安装。
- 版本豁免按精确版本生效。冒险启用前请读 README 的安全边界。

**安装**

```bash
dsh plugin add github:wlymin/dsh-plugin-doctor
```

桌面版：DSH → 设置 → 插件 → 安装 `github:wlymin/dsh-plugin-doctor`，然后重启一次，在「设置 → 插件体检」使用。
