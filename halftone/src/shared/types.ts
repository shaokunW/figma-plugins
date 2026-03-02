export type SupportedShapeType = 'RECTANGLE' | 'ELLIPSE';

export type GradientDirection = 'BIG_TO_SMALL' | 'SMALL_TO_BIG';
export type CenterMode = 'SELECTION_CENTER' | 'CUSTOM';

export interface UiColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface GenerateHalftonePayload {
  spacingPx: number;
  minDotPx: number;
  maxDotPx: number;
  direction: GradientDirection;
  centerMode: CenterMode;
  customCenter?: {
    xNorm: number;
    yNorm: number;
  };
  color: UiColor;
  replacePrevious: boolean;
}

export type UiToMainMessage =
  | {
      type: 'REQUEST_SELECTION_INFO';
    }
  | {
      type: 'GENERATE_HALFTONE';
      payload: GenerateHalftonePayload;
    };

export type SelectionInfoReason =
  | 'NONE_SELECTED'
  | 'MULTIPLE_SELECTED'
  | 'UNSUPPORTED_TYPE'
  | 'ZERO_SIZE';

export interface SelectionInfoPayload {
  supported: boolean;
  reason?: SelectionInfoReason;
  nodeName?: string;
  shapeType?: SupportedShapeType;
  bounds?: {
    width: number;
    height: number;
  };
}

export interface GenerateSuccessPayload {
  nodeId: string;
  dotCount: number;
  elapsedMs: number;
  usedSpacingPx: number;
  spacingAdjusted: boolean;
}

export interface GenerateErrorPayload {
  message: string;
}

export type MainToUiMessage =
  | {
      type: 'SELECTION_INFO';
      payload: SelectionInfoPayload;
    }
  | {
      type: 'GENERATE_SUCCESS';
      payload: GenerateSuccessPayload;
    }
  | {
      type: 'GENERATE_ERROR';
      payload: GenerateErrorPayload;
    };
