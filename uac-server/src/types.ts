export type NodeType = 'FRAME' | 'RECTANGLE' | 'TEXT';

export interface SizeSpec {
  mode: 'FIXED' | 'HUG' | 'FILL';
  value?: number;
}

export interface CanonicalNode {
  id: string;
  type: NodeType;
  name?: string;
  managed: boolean;
  layout?: {
    mode: 'NONE' | 'HORIZONTAL' | 'VERTICAL';
    padding?: { top?: number; right?: number; bottom?: number; left?: number };
    gap?: number;
    primaryAlign?: 'MIN' | 'CENTER' | 'MAX' | 'SPACE_BETWEEN';
    counterAlign?: 'MIN' | 'CENTER' | 'MAX' | 'BASELINE';
    sizing?: {
      width?: SizeSpec;
      height?: SizeSpec;
    };
    strokesIncludedInLayout?: boolean;
  };
  style?: {
    fills?: Array<{ type: 'SOLID'; color: string; visible?: boolean; opacity?: number }>;
    strokes?: { color: string; weight?: number; align?: 'CENTER' | 'INSIDE' | 'OUTSIDE' };
    cornerRadius?: number;
    opacity?: number;
    effects?: Array<{
      type: 'DROP_SHADOW' | 'INNER_SHADOW';
      color: string;
      offset?: { x?: number; y?: number };
      blur?: number;
      spread?: number;
      visible?: boolean;
    }>;
  };
  text?: {
    font?: { family: string; style: string };
    size?: number;
    lineHeight?: number;
    letterSpacing?: number;
    fills?: Array<{ type: 'SOLID'; color: string; visible?: boolean; opacity?: number }>;
  };
  content?: string;
  children?: CanonicalNode[];
}

export interface CanonicalSpec {
  version: 1;
  mount: {
    name: string;
    reuse: boolean;
    prune: boolean;
  };
  root: CanonicalNode;
}

export interface StoredSpec {
  specVersion: number;
  canonicalAst: CanonicalSpec;
  sourceMap: Record<string, string>;
}

export interface ApplyReport {
  specVersion: number;
  mountNodeId: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  summary: {
    created: number;
    updated: number;
    skipped: number;
    failed: number;
    deleted: number;
    degraded: number;
  };
  failures: Array<{ path: string; nodeId?: string; reason: string; suggestion?: string }>;
  degradations: Array<{ path: string; reason: string }>;
  skipped: Array<{ path: string; reason: string }>;
}

export interface ValidationIssue {
  path: string;
  message: string;
}
