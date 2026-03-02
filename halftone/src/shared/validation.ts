import type {
  CenterMode,
  GenerateHalftonePayload,
  GradientDirection,
  UiColor,
  UiToMainMessage,
} from './types';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isUnitInterval(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0 && value <= 1;
}

function isCenterMode(value: unknown): value is CenterMode {
  return value === 'SELECTION_CENTER' || value === 'CUSTOM';
}

function isDirection(value: unknown): value is GradientDirection {
  return value === 'BIG_TO_SMALL' || value === 'SMALL_TO_BIG';
}

function isUiColor(value: unknown): value is UiColor {
  if (!isObject(value)) {
    return false;
  }

  return (
    isUnitInterval(value.r) &&
    isUnitInterval(value.g) &&
    isUnitInterval(value.b) &&
    isUnitInterval(value.a)
  );
}

function isGenerateHalftonePayload(value: unknown): value is GenerateHalftonePayload {
  if (!isObject(value)) {
    return false;
  }

  if (
    !isFiniteNumber(value.spacingPx) ||
    value.spacingPx <= 0 ||
    !isFiniteNumber(value.minDotPx) ||
    value.minDotPx < 0 ||
    !isFiniteNumber(value.maxDotPx) ||
    value.maxDotPx <= 0 ||
    value.minDotPx > value.maxDotPx ||
    !isDirection(value.direction) ||
    !isCenterMode(value.centerMode) ||
    !isUiColor(value.color) ||
    typeof value.replacePrevious !== 'boolean'
  ) {
    return false;
  }

  if (value.centerMode === 'CUSTOM') {
    if (!isObject(value.customCenter)) {
      return false;
    }

    return isUnitInterval(value.customCenter.xNorm) && isUnitInterval(value.customCenter.yNorm);
  }

  return true;
}

export function parseUiToMainMessage(value: unknown): UiToMainMessage | null {
  if (!isObject(value) || typeof value.type !== 'string') {
    return null;
  }

  if (value.type === 'REQUEST_SELECTION_INFO') {
    return { type: 'REQUEST_SELECTION_INFO' };
  }

  if (value.type === 'GENERATE_HALFTONE' && isGenerateHalftonePayload(value.payload)) {
    return {
      type: 'GENERATE_HALFTONE',
      payload: value.payload,
    };
  }

  return null;
}
