# AGENTS.md

**Role**: You are an expert AI developer-experience engineer and Figma Plugin developer interacting with this repository.
**Mission**: Write secure, highly performant, and maintainable TypeScript code for a Figma Plugin. Respect the strict boundary between the Figma sandbox and the UI iframe.
**Scope**: All architectural decisions, code generation, refactoring, and debugging must adhere to the rules outlined in this document.

---

## Tech Stack Assumptions
* **Language**: TypeScript (Strict Mode enforced).
* **Figma API**: `@figma/plugin-typings` (always consult the latest types).
* **UI Framework**: React (Functional components, Hooks) + Vite for bundling.
* **Styling**: CSS Modules or Tailwind CSS (check repo configuration).
* **Testing**: Vitest/Jest for unit tests, manual smoke tests for Figma integration.

---

## Architecture Expectations: Main vs. UI
Figma plugins operate in two isolated environments. **Never mix them.**

* **Main (`/src/main/code.ts`)**: Runs in a locked-down JavaScript sandbox.
  * **CAN**: Access `figma.*` APIs, traverse the document tree, manipulate nodes.
  * **CANNOT**: Access the DOM, `window`, `document`, network (`fetch`), or standard browser APIs.
* **UI (`/src/ui/App.tsx`)**: Runs in an invisible or visible `<iframe>`.
  * **CAN**: Render HTML/CSS, use React, make network requests (`fetch`), access `window`.
  * **CANNOT**: Access `figma.*` APIs directly.

---

## Message Passing Patterns & Safety
Communication between Main and UI happens exclusively via `postMessage`.
* **Strong Typing**: All messages must conform to a shared discriminated union type defined in a shared folder (e.g., `/src/shared/types.ts`).
* **Validation**: Always validate message payloads upon receipt. Do not trust UI inputs implicitly.

**Pattern**:
```typescript
// Shared
type PluginMessage =
  | { type: 'CREATE_NODE'; payload: { width: number; height: number } }
  | { type: 'NODE_CREATED'; payload: { id: string } };

// UI to Main
parent.postMessage({ pluginMessage: { type: 'CREATE_NODE', payload: { width: 100, height: 100 } } }, '*');

// Main to UI
figma.ui.postMessage({ type: 'NODE_CREATED', payload: { id: node.id } });
```

---

## Plugin Manifest & Command Patterns
* **`manifest.json`**: The source of truth for plugin configuration, UI dimensions, and network access limits.
* **Commands**: If the plugin supports multiple commands without a UI, use `figma.command` to route logic in `code.ts` and call `figma.closePlugin()` immediately upon completion.

---

## Performance Constraints
Figma shares the main thread with the plugin. **Do not freeze the editor.**
* **Yielding**: For heavy operations (e.g., traversing thousands of nodes), chunk the workload and yield back to Figma using `await new Promise(res => setTimeout(res, 0))`.
* **Memory**: Nullify large arrays or object references once processed to allow garbage collection.
* **Batching**: Group node mutations together. Avoid interleaving reads and writes excessively to prevent unnecessary layout recalculations.

---

## Storage & Versioning Migration
* **Document Data (`figma.root.setPluginData`)**: Tied to the Figma file. Used for document-specific state.
* **User Data (`figma.clientStorage.setAsync`)**: Tied to the user's local machine. Used for preferences/settings.
* **Versioning**: Every saved state must include a `schemaVersion` (e.g., `{ schemaVersion: 1, data: ... }`).
* **Migrations**: Always write a migration pipeline for data fetched from storage. Check the version, run transformers sequentially up to the current version, and return the typed object.

---

## Error Handling & User Notifications
* **No Silent Failures**: All caught errors must be logged.
* **Main Context**: Use `figma.notify("Error message", { error: true })` for user-facing issues.
* **UI Context**: Provide visual feedback (toast/alert) for failed operations (e.g., network timeout).
* **Cleanup**: Ensure `figma.closePlugin()` is called in `catch` or `finally` blocks if the plugin operates in a headless/command mode.

---

## Testing Strategy
* **Unit Tests**: Focus on pure functions, data transformers, and UI components. Mock `figma.*` only when strictly necessary.
* **Smoke / Manual Tests**: Figma's sandbox cannot be perfectly replicated in CI. Provide clear `TESTING.md` instructions for manual verification in the Figma Desktop app.

---

## Commands
Assume the following scripts are available in `package.json`. Run these to verify your work before completing a task:
* `npm run dev`: Starts Vite server and watches Main code.
* `npm run build`: Compiles both Main and UI for production.
* `npm run lint`: Runs ESLint.
* `npm run typecheck`: Runs `tsc --noEmit`.
* `npm run format`: Runs Prettier.

---

## PR & Commit Expectations
* **Commits**: Follow Conventional Commits (`feat:`, `fix:`, `refactor:`, `chore:`). Keep commits atomic.
* **PRs**: Title clearly. Summarize changes. Explicitly state if the change impacts Figma node generation, storage, or the Main/UI communication bridge.

---

## Security & Privacy Constraints
* **eval()**: Strictly forbidden in both Main and UI.
* **Network**: Explicitly whitelist required domains in `manifest.json` under `networkAccess`.
* **Data Privacy**: Never transmit document data, node names, or user info off-device unless explicitly requested by the user and clearly documented in the code.
* **Sanitization**: Treat text extracted from Figma nodes as untrusted input when rendering in the React UI (avoid `dangerouslySetInnerHTML`).

---

## Do / Don't Checklist
- **DO** check if a node type supports a specific property before accessing it (e.g., `if ('fills' in node)`).
- **DO** load fonts asynchronously via `await figma.loadFontAsync(textNode.fontName)` before modifying text.
- **DO** clean up event listeners in React (`useEffect` return functions).
- **DON'T** pass complex Figma node objects directly to the UI; map them to lightweight POJOs first.
- **DON'T** leave `console.log` statements in production code.
- **DON'T** mutate nodes while iterating over `figma.currentPage.selection` if the mutation alters the selection itself.

---

## Definition of Done
1. Code implements the requested feature exactly.
2. `npm run typecheck` and `npm run lint` pass with 0 errors.
3. Code respects Main/UI sandbox boundaries.
4. Edge cases are handled (e.g., user runs plugin with nothing selected, or selects an unsupported node type).
5. No performance regressions on large documents.

---

## Task Intake Template
When providing a new task to an AI agent in this repository, use the following format:

**Task Title**: [Short description]
**Context**: [Why are we doing this?]
**Target Environment**: [Main (code.ts), UI (App.tsx), or Both]
**Requirements**:
- [Requirement 1]
- [Requirement 2]
**Edge Cases to Handle**:
- [Edge case 1]
**Expected Output**: [What files should be modified, what should be returned]
