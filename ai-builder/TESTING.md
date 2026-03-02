# Manual Testing

## Preconditions

- `uac-server` running locally
- Plugin loaded in Figma from `ai-builder/manifest.json`
- A spec uploaded to server at `/v1/spec`

## Scenarios

1. **Idempotent re-apply**
   - Apply same spec twice.
   - Expect second apply to report mostly updates/skips and keep node IDs stable.

2. **Small patch update**
   - Change one property (e.g., `layout.padding.top` from `16` to `12`).
   - Apply again and verify only expected visual/layout change.

3. **Font failure path**
   - Set text font to unavailable family/style.
   - Apply and verify failure is listed in report with path.

4. **Managed escape hatch**
   - Set `managed: false` on a subtree.
   - Manually tweak nodes in Figma.
   - Re-apply and verify subtree is skipped.

5. **Prune behavior**
   - With `mount.prune: false`, remove node from spec and re-apply; node should remain.
   - With `mount.prune: true`, re-apply; stale managed node should be removed.

6. **Read-only mode guard**
   - Run plugin in Dev Mode.
   - Apply should fail with explicit read-only notice.
