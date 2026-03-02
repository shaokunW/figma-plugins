import type { CanonicalSpec, ValidationIssue } from './types.js';
import { buildSourceMap } from './sourceMap.js';
import { validateSpec } from './schema.js';

export function canonicalizeInput(input: unknown):
  | { ok: true; canonicalAst: CanonicalSpec; sourceMap: Record<string, string> }
  | { ok: false; issues: ValidationIssue[] } {
  const validation = validateSpec(input);
  if (!validation.ok) {
    return validation;
  }

  return {
    ok: true,
    canonicalAst: validation.data,
    sourceMap: buildSourceMap(input),
  };
}
