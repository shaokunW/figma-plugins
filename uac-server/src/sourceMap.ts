function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function walkNode(node: unknown, path: string, out: Record<string, string>): void {
  if (!isRecord(node)) {
    return;
  }

  if (typeof node.id === 'string' && !(node.id in out)) {
    out[node.id] = path;
  }

  if (!Array.isArray(node.children)) {
    return;
  }

  for (let i = 0; i < node.children.length; i += 1) {
    walkNode(node.children[i], `${path}.children[${i}]`, out);
  }
}

export function buildSourceMap(input: unknown): Record<string, string> {
  const sourceMap: Record<string, string> = {};

  if (!isRecord(input) || !('root' in input)) {
    return sourceMap;
  }

  walkNode(input.root, '$.root', sourceMap);
  return sourceMap;
}
