import { describe, expect, it } from 'vitest';

import { canonicalizeInput } from './canonicalize.js';

describe('canonicalizeInput', () => {
  it('fills defaults and builds source map for valid input', () => {
    const result = canonicalizeInput({
      root: {
        id: 'card',
        type: 'FRAME',
        children: [
          {
            id: 'title',
            type: 'TEXT',
            content: 'Hello',
          },
        ],
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }

    expect(result.canonicalAst.version).toBe(1);
    expect(result.canonicalAst.mount.name).toBe('UAC_Root');
    expect(result.canonicalAst.root.managed).toBe(true);
    expect(result.sourceMap.card).toBe('$.root');
    expect(result.sourceMap.title).toBe('$.root.children[0]');
  });

  it('rejects FIXED sizing without value', () => {
    const result = canonicalizeInput({
      version: 1,
      root: {
        id: 'card',
        type: 'FRAME',
        layout: {
          sizing: {
            width: {
              mode: 'FIXED',
            },
          },
        },
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }

    expect(result.issues.some((issue) => issue.path.includes('width.value'))).toBe(true);
  });

  it('rejects children for rectangle nodes in V1', () => {
    const result = canonicalizeInput({
      version: 1,
      root: {
        id: 'rect',
        type: 'RECTANGLE',
        children: [
          {
            id: 'nested',
            type: 'TEXT',
            content: 'Nope',
          },
        ],
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }

    expect(result.issues.some((issue) => issue.path.includes('children'))).toBe(true);
  });
});
