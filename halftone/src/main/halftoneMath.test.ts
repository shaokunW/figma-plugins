import { describe, expect, it } from 'vitest';

import {
  computeSafeSpacingPx,
  estimateDotCount,
  getMaxDistanceToBounds,
  interpolateDotDiameter,
  isPointInsideShape,
} from './halftoneMath';

describe('estimateDotCount', () => {
  it('estimates rectangle density from spacing', () => {
    const count = estimateDotCount(100, 100, 10, 'RECTANGLE');
    expect(count).toBe(100);
  });

  it('estimates fewer dots for ellipse vs same bounds rectangle', () => {
    const rectCount = estimateDotCount(100, 100, 10, 'RECTANGLE');
    const ellipseCount = estimateDotCount(100, 100, 10, 'ELLIPSE');
    expect(ellipseCount).toBeLessThan(rectCount);
  });
});

describe('computeSafeSpacingPx', () => {
  it('returns original spacing when under limit', () => {
    const spacing = computeSafeSpacingPx({
      width: 100,
      height: 100,
      spacingPx: 10,
      shape: 'RECTANGLE',
      maxDots: 200,
    });

    expect(spacing).toBe(10);
  });

  it('increases spacing when estimated count exceeds max', () => {
    const spacing = computeSafeSpacingPx({
      width: 1000,
      height: 1000,
      spacingPx: 2,
      shape: 'RECTANGLE',
      maxDots: 1000,
    });

    expect(spacing).toBeGreaterThan(2);
  });
});

describe('interpolateDotDiameter', () => {
  it('maps big-to-small from center to edge', () => {
    expect(interpolateDotDiameter(2, 10, 0, 'BIG_TO_SMALL')).toBe(10);
    expect(interpolateDotDiameter(2, 10, 1, 'BIG_TO_SMALL')).toBe(2);
  });

  it('maps small-to-big from center to edge', () => {
    expect(interpolateDotDiameter(2, 10, 0, 'SMALL_TO_BIG')).toBe(2);
    expect(interpolateDotDiameter(2, 10, 1, 'SMALL_TO_BIG')).toBe(10);
  });
});

describe('isPointInsideShape', () => {
  it('detects points inside ellipse', () => {
    expect(isPointInsideShape('ELLIPSE', 50, 50, 100, 100)).toBe(true);
    expect(isPointInsideShape('ELLIPSE', 99, 50, 100, 100)).toBe(true);
    expect(isPointInsideShape('ELLIPSE', 100, 100, 100, 100)).toBe(false);
  });
});

describe('getMaxDistanceToBounds', () => {
  it('returns half diagonal at center', () => {
    const maxDistance = getMaxDistanceToBounds(50, 50, 100, 100);
    expect(maxDistance).toBeCloseTo(Math.sqrt(50 * 50 + 50 * 50), 6);
  });
});
