import type { GradientDirection, SupportedShapeType } from '../shared/types';

export const DOT_RENDER_THRESHOLD_PX = 0.2;
export const DEFAULT_MAX_DOTS = 12_000;

function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }

  if (value > max) {
    return max;
  }

  return value;
}

function shapeArea(width: number, height: number, shape: SupportedShapeType): number {
  if (shape === 'ELLIPSE') {
    return Math.PI * (width / 2) * (height / 2);
  }

  return width * height;
}

function roundTo2Decimals(value: number): number {
  return Math.round(value * 100) / 100;
}

export function estimateDotCount(
  width: number,
  height: number,
  spacingPx: number,
  shape: SupportedShapeType,
): number {
  if (width <= 0 || height <= 0 || spacingPx <= 0) {
    return 0;
  }

  const area = shapeArea(width, height, shape);
  return Math.ceil(area / (spacingPx * spacingPx));
}

export function computeSafeSpacingPx(params: {
  width: number;
  height: number;
  spacingPx: number;
  shape: SupportedShapeType;
  maxDots: number;
}): number {
  const { width, height, spacingPx, shape, maxDots } = params;

  if (width <= 0 || height <= 0 || maxDots <= 0) {
    return spacingPx;
  }

  const estimatedDots = estimateDotCount(width, height, spacingPx, shape);
  if (estimatedDots <= maxDots) {
    return spacingPx;
  }

  const area = shapeArea(width, height, shape);
  const adjusted = Math.sqrt(area / maxDots);
  return Math.max(spacingPx, roundTo2Decimals(adjusted));
}

export function isPointInsideShape(
  shape: SupportedShapeType,
  x: number,
  y: number,
  width: number,
  height: number,
): boolean {
  if (shape === 'RECTANGLE') {
    return x >= 0 && x <= width && y >= 0 && y <= height;
  }

  if (width === 0 || height === 0) {
    return false;
  }

  const normalizedX = (x - width / 2) / (width / 2);
  const normalizedY = (y - height / 2) / (height / 2);
  return normalizedX * normalizedX + normalizedY * normalizedY <= 1;
}

export function getMaxDistanceToBounds(
  centerX: number,
  centerY: number,
  width: number,
  height: number,
): number {
  const corners = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ] as const;

  let maxDistance = 0;
  for (const [cornerX, cornerY] of corners) {
    const distance = Math.hypot(cornerX - centerX, cornerY - centerY);
    if (distance > maxDistance) {
      maxDistance = distance;
    }
  }

  return maxDistance;
}

export function interpolateDotDiameter(
  minDotPx: number,
  maxDotPx: number,
  normalizedDistance: number,
  direction: GradientDirection,
): number {
  const t = clamp(normalizedDistance, 0, 1);

  if (direction === 'BIG_TO_SMALL') {
    return maxDotPx + (minDotPx - maxDotPx) * t;
  }

  return minDotPx + (maxDotPx - minDotPx) * t;
}
