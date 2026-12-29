# 项目管理桌面版

Electron 壳 + 本地 Hono 服务 + 共享业务内核（`lib/`、`routes/`、`tools/`、`frontend/`、`mcp-server/`）。

## 开发运行

```powershell
cd desktop
npm install
node build-ui.mjs      # 前端有改动时构建桌面 UI 到 desktop/ui-dist
npm start              # 启动 Electron 窗口
npm run smoke          # 桌面本地服务冒烟
npm run smoke:electron # Electron 运行时无窗口冒烟
```

## 数据目录

- 程序配置：`%APPDATA%\neo-project-manage\config.json`
  - `dataDir`：数据目录（缺省为 `文档\neo-project-manage`）
  - `pluginDataDir`：Hana 插件 app-data 目录（用于写入桌面服务发现文件，供插件连桌面）
- 数据目录可在桌面端首页右上角齿轮「桌面设置」中修改：
  - 空目录/不存在：默认复制当前数据到新目录后切换，原目录保留
  - 目标已有项目数据：可切换使用该目录已有数据
  - 非空且无项目数据：拒绝切换，避免混入无关文件
- 一次性导入现有插件数据：

```powershell
node desktop/import-plugin-data.mjs [--from <插件数据目录>] [--to <桌面数据目录>] [--force]
```

## 插件直连桌面

桌面启动后在 `pluginDataDir` 写入 `desktop-service.json`（本机服务地址、token、pid）。
更新后的插件后端提供 `/api/desktop-endpoint` 读取该文件，插件前端拿到后把 API 与资源请求切到桌面本地服务；桌面未启动时插件回退使用自己的 app-data。

## MCP 对接 Hana

安装后，在 Hana 的 MCP 服务里添加 stdio 方式：

- 命令：`<安装目录>\neo-project-manage.exe`
- 参数：`--mcp`

桌面程序以 `--mcp` 启动时无窗口运行 `mcp-server/index.js`，数据目录读取桌面配置文件（`MCP_DATA_DIR` 环境变量仍优先），暴露与插件一致的 129 个工具。

## 打包安装包

```powershell
cd desktop
npm run package
```

产物在 `desktop/release/neo-project-manage-setup-<version>.exe`（NSIS 安装包，x64）。
