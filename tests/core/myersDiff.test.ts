import { describe, it, expect } from 'vitest';
import {
  myersDiff,
  computeInlineDiff,
  splitLines,
  joinLines,
} from '../../src/core/myersDiff';

describe('myersDiff', () => {
  it('handles empty, identical, pure insert, pure delete, and mixed edits', () => {
    expect(myersDiff([], [])).toEqual([]);
    expect(myersDiff(['a', 'b'], ['a', 'b'])).toEqual([
      { type: 'equal', aStart: 0, aEnd: 2, bStart: 0, bEnd: 2 },
    ]);
    expect(myersDiff([], ['a', 'b'])).toEqual([
      { type: 'insert', aStart: 0, aEnd: 0, bStart: 0, bEnd: 2 },
    ]);
    expect(myersDiff(['a', 'b'], [])).toEqual([
      { type: 'delete', aStart: 0, aEnd: 2, bStart: 0, bEnd: 0 },
    ]);

    const ops = myersDiff(['a', 'b', 'c', 'd'], ['a', 'x', 'y', 'c', 'd']);
    expect(ops).toEqual([
      { type: 'equal', aStart: 0, aEnd: 1, bStart: 0, bEnd: 1 },
      { type: 'delete', aStart: 1, aEnd: 2, bStart: 1, bEnd: 1 },
      { type: 'insert', aStart: 2, aEnd: 2, bStart: 1, bEnd: 3 },
      { type: 'equal', aStart: 2, aEnd: 4, bStart: 3, bEnd: 5 },
    ]);
  });

  it('computes inline token-level diff ranges cleanly', () => {
    const { oldRanges, newRanges } = computeInlineDiff(
      '  span:8,',
      '  colProps:{ span:8 }',
    );
    expect(oldRanges.length).toBeGreaterThan(0);
    expect(newRanges.length).toBeGreaterThan(0);
    expect(newRanges[0].startCol).toBe(2);
    expect('  colProps:{ span:8 }'.slice(newRanges[0].startCol, newRanges[0].endCol)).toContain(
      'colProps',
    );
  });

  it('splits and joins lines without phantom trailing empty lines', () => {
    expect(splitLines('')).toEqual([]);
    expect(splitLines('a\nb')).toEqual(['a', 'b']);
    expect(splitLines('a\nb\n')).toEqual(['a', 'b']);
    expect(joinLines(['a', 'b'], true)).toBe('a\nb\n');
    expect(joinLines(['a', 'b'], false)).toBe('a\nb');
    expect(joinLines([], true)).toBe('');
  });

  it('short-circuits huge minified single lines and runs fast on 25,000-line files', () => {
    const hugeA = 'a'.repeat(15000);
    const hugeB = 'b'.repeat(15000);
    const inline = computeInlineDiff(hugeA, hugeB);
    expect(inline).toEqual({ oldRanges: [], newRanges: [] });

    const base = Array.from({ length: 25000 }, (_, i) => `const line_${i} = ${i};`);
    const edited = base.slice();
    for (let k = 1; k <= 10; k++) {
      edited[k * 2000] = `const line_${k * 2000} = ${k * 999};`;
    }
    const start = performance.now();
    const ops = myersDiff(base, edited);
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThan(200);
    expect(ops.filter((o) => o.type === 'insert').length).toBe(10);
    expect(ops.filter((o) => o.type === 'delete').length).toBe(10);
  });
});
