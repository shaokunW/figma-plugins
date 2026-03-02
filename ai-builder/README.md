# AI Builder UAC Plugin

Local-first Figma plugin that applies a canonical UI AST into a managed subtree in the current file.

## Requirements

- Node.js 22+
- Figma Desktop (Design mode for writes)
- `uac-server` running on `localhost:3210` (default)

## Scripts

```bash
npm run dev
npm run build
npm run lint
npm run typecheck
npm run test
```

## Load in Figma

1. Build plugin: `npm run build`
2. In Figma Desktop, run `Import plugin from manifest...`
3. Select `ai-builder/manifest.json`

## Runtime flow

1. Start `uac-server`
2. In plugin UI click **Pair** (fills token)
3. Upload YAML or AST to server (`POST /v1/spec`)
4. Click **Apply Now**
5. Copy the apply report for agent feedback loops
