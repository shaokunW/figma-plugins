export type NodeType = 'FRAME' | 'RECTANGLE' | 'TEXT';

export type AutoLayoutMode = 'NONE' | 'HORIZONTAL' | 'VERTICAL';

export type AlignPrimary = 'MIN' | 'CENTER' | 'MAX' | 'SPACE_BETWEEN';
export type AlignCounter = 'MIN' | 'CENTER' | 'MAX' | 'BASELINE';
export type SizeMode = 'FIXED' | 'HUG' | 'FILL';

export interface SizeSpec {
  mode: SizeMode;
  value?: number;
}

export interface SizingSpec {
  width?: SizeSpec;
  height?: SizeSpec;
}

export interface PaddingSpec {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

export interface LayoutSpec {
  mode?: AutoLayoutMode;
  padding?: PaddingSpec;
  gap?: number;
  primaryAlign?: AlignPrimary;
  counterAlign?: AlignCounter;
  sizing?: SizingSpec;
  strokesIncludedInLayout?: boolean;
}

export interface SolidFillSpec {
  type: 'SOLID';
  color: string;
  visible?: boolean;
  opacity?: number;
}

export interface StrokeSpec {
  color: string;
  weight?: number;
  align?: 'CENTER' | 'INSIDE' | 'OUTSIDE';
}

export interface ShadowEffectSpec {
  type: 'DROP_SHADOW' | 'INNER_SHADOW';
  color: string;
  offset?: { x?: number; y?: number };
  blur?: number;
  spread?: number;
  visible?: boolean;
}

export interface StyleSpec {
  fills?: SolidFillSpec[];
  strokes?: StrokeSpec;
  cornerRadius?: number;
  opacity?: number;
  effects?: ShadowEffectSpec[];
}

export interface TextFontSpec {
  family: string;
  style: string;
}

export interface TextStyleSpec {
  font?: TextFontSpec;
  size?: number;
  lineHeight?: number;
  letterSpacing?: number;
  fills?: SolidFillSpec[];
}

export interface CanonicalNode {
  id: string;
  type: NodeType;
  name?: string;
  managed?: boolean;
  layout?: LayoutSpec;
  style?: StyleSpec;
  text?: TextStyleSpec;
  content?: string;
  children?: CanonicalNode[];
}

export interface CanonicalMount {
  name: string;
  reuse: boolean;
  prune?: boolean;
}

export interface CanonicalSpec {
  version: 1;
  mount: CanonicalMount;
  root: CanonicalNode;
}

export type SourceMapByNodeId = Record<string, string>;

export interface FailureEntry {
  path: string;
  nodeId?: string;
  reason: string;
  suggestion?: string;
}

export interface DegradationEntry {
  path: string;
  reason: string;
}

export interface SkippedEntry {
  path: string;
  reason: string;
}

export interface ApplySummary {
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  deleted: number;
  degraded: number;
}

export interface ApplyReport {
  specVersion: number;
  mountNodeId: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  summary: ApplySummary;
  failures: FailureEntry[];
  degradations: DegradationEntry[];
  skipped: SkippedEntry[];
}

export interface ConnectionConfig {
  baseUrl: string;
  token: string;
  mountStrategy: 'USE_SELECTION' | 'CREATE_OR_REUSE_ROOT';
}

export interface ApplySpecPayload {
  specVersion: number;
  canonicalAst: CanonicalSpec;
  sourceMap: SourceMapByNodeId;
}

export type UiToMainMessage =
  | {
      type: 'GET_STATUS';
    }
  | {
      type: 'SET_CONNECTION_CONFIG';
      payload: ConnectionConfig;
    }
  | {
      type: 'APPLY_SPEC_NOW';
      payload: ApplySpecPayload;
    };

export interface StatusPayload {
  isBusy: boolean;
  mode: 'READY' | 'READ_ONLY';
  connection: ConnectionConfig;
}

export type MainToUiMessage =
  | {
      type: 'STATUS';
      payload: StatusPayload;
    }
  | {
      type: 'APPLY_STARTED';
      payload: {
        specVersion: number;
      };
    }
  | {
      type: 'APPLY_DONE';
      payload: {
        report: ApplyReport;
      };
    }
  | {
      type: 'APPLY_ERROR';
      payload: {
        message: string;
      };
    };

export interface ServerSpecResponse {
  specVersion: number;
  canonicalAst: CanonicalSpec;
  sourceMap: SourceMapByNodeId;
}

export interface ServerPostReportRequest {
  report: ApplyReport;
}

export interface ServerPairResponse {
  token: string;
  issuedAt: string;
}
