# figma-plugins

一个包含多个自用 Figma 插件（TypeScript + React + Vite）以及本地 side server 的仓库。

## Projects

- `ai-builder/`: **AI Builder UAC Plugin**。Local-first 插件：把规范化后的 UI AST 应用到当前文件中的一棵“受管理子树”（managed subtree）。依赖 `uac-server`。
- `uac-server/`: **UAC Side Server**。本地校验/规范化 YAML/AST，并保存最近一次 apply report（默认 `127.0.0.1:3210`）。
- `halftone/`: **Halftone Plugin**。离线半色调点阵生成器（基于选中的 Rectangle/Ellipse 生成点阵）。

## Requirements

- Node.js 22+
- Figma Desktop（Design 模式才可写入文档；Dev Mode 只读）

## Install

本仓库不是 workspace。每个子项目都需要单独安装依赖：

```bash
cd ai-builder && npm ci
cd ../uac-server && npm ci
cd ../halftone && npm ci
```

## Develop / Build

### ai-builder

```bash
cd ai-builder
npm run dev
# or: npm run build
```

在 Figma Desktop 中导入插件：

1. `Plugins` -> `Development` -> `Import plugin from manifest...`
2. 选择 `ai-builder/manifest.json`

运行闭环（简版）：

1. 启动 `uac-server`
2. 在插件 UI 点击 **Pair**（填充 token）
3. 上传 YAML/AST 到 server（`POST /v1/spec`）
4. 点击 **Apply Now**

更多细节见 `ai-builder/README.md` 和 `ai-builder/TESTING.md`。

### uac-server

```bash
cd uac-server
npm run dev
```

默认配置与 API 见 `uac-server/README.md`。

### halftone

```bash
cd halftone
npm run dev
# or: npm run build
```

在 Figma Desktop 中导入插件：

1. `Plugins` -> `Development` -> `Import plugin from manifest...`
2. 选择 `halftone/manifest.json`

手动冒烟测试用例见 `halftone/TESTING.md`。

## Quality

各子项目通用脚本（以目录内 `package.json` 为准）：

```bash
npm run lint
npm run typecheck
npm run test
npm run build
```

## Notes (Figma Sandbox Boundaries)

- 插件 Main 线程运行在 Figma sandbox（例如 `src/main/code.ts`），不能使用 DOM/`fetch`。
- UI 运行在 iframe（例如 `src/ui/App.tsx`），可以 `fetch`，但不能直接访问 `figma.*` API。
- Main/UI 之间只通过 `postMessage` 通信，消息类型与校验逻辑通常放在 `src/shared/`。
- 网络访问需在各插件的 `manifest.json` 里显式 allowlist；例如 `ai-builder` 在开发环境允许 `http://localhost:3210`。
