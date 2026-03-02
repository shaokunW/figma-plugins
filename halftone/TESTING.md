# Halftone Plugin Manual Testing

## Prerequisites
- Figma Desktop app
- Plugin loaded from `halftone/manifest.json`
- Built assets present in `halftone/dist/`

## Build
```bash
npm run build
```

## Smoke Tests
1. Select one rectangle and generate with `Center big to edge small`.
2. Select one rectangle and generate with `Center small to edge big`.
3. Select one ellipse and generate in both directions.
4. Enable custom center (`x=0.1`, `y=0.8`) and verify gradient shifts.
5. Set very dense spacing (for example `1`) and confirm spacing auto-adjust notification appears.
6. Keep `Replace previous output` enabled and regenerate from same source, verify prior generated result is replaced.
7. With no selection, verify generate button remains disabled and UI shows guidance.
8. Select multiple nodes, verify unsupported warning.
9. Select unsupported node type (for example Text), verify unsupported warning.

## Expected Results
- Generated result is a single halftone frame named `Halftone: <source-name>`.
- Rectangle source output is clipped to rectangle bounds and corner radii.
- Ellipse source output is masked to ellipse shape.
- UI stays responsive during generation on larger areas.
