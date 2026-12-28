import { describe, it, expect } from 'vitest';
import type { MergeHunk } from '../../src/shared/types';
import {
  buildScrollAnchors,
  mapLineBetweenPanes,
  buildBezierRibbonPath,
  computeOverviewTicks,
} from '../../src/core/scrollSync';

describe('scrollSync and Bezier geometry', () => {
  const sampleHunks: MergeHunk[] = [
    {
      id: 'hunk-0',
      kind: 'right-only',
      changeType: 'modified',
      baseStart: 50,
      baseEnd: 51,
      leftStart: 50,
      leftEnd: 51,
      rightStart: 50,
      rightEnd: 61, // 10 extra lines on right
      resultStart: 50,
      resultEnd: 51,
      leftState: 'ignored',
      rightState: 'pending',
    },
    {
      id: 'hunk-1',
      kind: 'conflict',
      changeType: 'conflict',
      baseStart: 80,
      baseEnd: 82,
      leftStart: 80,
      leftEnd: 82,
      rightStart: 90,
      rightEnd: 92,
      resultStart: 80,
      resultEnd: 82,
      leftState: 'applied',
      rightState: 'ignored', // resolved!
    },
  ];

  it('builds monotonic anchors from 0 to end line counts', () => {
    const anchors = buildScrollAnchors(sampleHunks, 100, 100, 110);
    expect(anchors[0]).toEqual({ left: 0, center: 0, right: 0 });
    expect(anchors[anchors.length - 1]).toEqual({ left: 100, center: 100, right: 110 });
    for (let i = 1; i < anchors.length; i++) {
      expect(anchors[i].left).toBeGreaterThanOrEqual(anchors[i - 1].left);
      expect(anchors[i].center).toBeGreaterThanOrEqual(anchors[i - 1].center);
      expect(anchors[i].right).toBeGreaterThanOrEqual(anchors[i - 1].right);
    }
  });

  it('maps lines piecewise-linearly across mismatched hunk heights', () => {
    const anchors = buildScrollAnchors(sampleHunks, 100, 100, 110);
    expect(mapLineBetweenPanes(anchors, 'right', 'center', 40)).toBeCloseTo(40, 5);
    // Midpoint of right hunk [50, 61] is 55.5 -> maps to midpoint of center hunk [50, 51] = 50.5
    expect(mapLineBetweenPanes(anchors, 'right', 'center', 55.5)).toBeCloseTo(50.5, 5);
    // After hunk: right 70 -> center 60
    expect(mapLineBetweenPanes(anchors, 'right', 'center', 70)).toBeCloseTo(60, 5);
    expect(mapLineBetweenPanes(anchors, 'center', 'right', 60)).toBeCloseTo(70, 5);
  });

  it('builds closed cubic Bezier ribbon SVG paths and enforces 2px min thickness on zero-height sides', () => {
    const path = buildBezierRibbonPath(44, 100, 120, 100, 180);
    expect(path.startsWith('M 0,100 C ')).toBe(true);
    expect(path.endsWith(' Z')).toBe(true);
    expect(path).toContain('44,100');
    expect(path).toContain('44,180');

    const deletionPath = buildBezierRibbonPath(44, 100, 100, 100, 160);
    // Left zero-height expands to [99, 101] (2px thick)
    expect(deletionPath).toContain('M 0,99 C ');
    expect(deletionPath).toContain('0,101 Z');
  });

  it('computes overview ruler ticks excluding resolved hunks and clamped to [0, 1]', () => {
    const ticks = computeOverviewTicks(sampleHunks, 100);
    expect(ticks).toHaveLength(1);
    expect(ticks[0].hunkId).toBe('hunk-0');
    expect(ticks[0].colorType).toBe('modified');
    expect(ticks[0].topRatio).toBeCloseTo(0.5, 5);
    expect(ticks[0].heightRatio).toBeGreaterThan(0);
    expect(ticks[0].topRatio + ticks[0].heightRatio).toBeLessThanOrEqual(1);
  });
});
