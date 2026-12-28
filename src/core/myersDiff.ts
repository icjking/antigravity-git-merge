import type { InlineRange } from '../shared/types';

export interface DiffOp {
  type: 'equal' | 'delete' | 'insert';
  aStart: number;
  aEnd: number;
  bStart: number;
  bEnd: number;
}

const DEFAULT_MAX_INLINE_LEN = 4000;
const MAX_EDIT_DISTANCE = 4096;

export function splitLines(lfText: string): string[] {
  if (lfText.length === 0) {
    return [];
  }
  const normalized = lfText.endsWith('\n') ? lfText.slice(0, -1) : lfText;
  if (normalized.length === 0 && lfText === '\n') {
    return [''];
  }
  return normalized.split('\n');
}

export function joinLines(lines: readonly string[], hasTrailingNewline: boolean): string {
  if (lines.length === 0) {
    return '';
  }
  return lines.join('\n') + (hasTrailingNewline ? '\n' : '');
}

function pushOrMergeOp(ops: DiffOp[], op: DiffOp): void {
  if (op.aStart === op.aEnd && op.bStart === op.bEnd) {
    return;
  }
  const last = ops[ops.length - 1];
  if (last && last.type === op.type && last.aEnd === op.aStart && last.bEnd === op.bStart) {
    last.aEnd = op.aEnd;
    last.bEnd = op.bEnd;
  } else {
    ops.push({ ...op });
  }
}

export function myersDiff<T>(
  a: readonly T[],
  b: readonly T[],
  equals: (x: T, y: T) => boolean = (x, y) => x === y,
): DiffOp[] {
  const aLen = a.length;
  const bLen = b.length;

  if (aLen === 0 && bLen === 0) {
    return [];
  }
  if (aLen === 0) {
    return [{ type: 'insert', aStart: 0, aEnd: 0, bStart: 0, bEnd: bLen }];
  }
  if (bLen === 0) {
    return [{ type: 'delete', aStart: 0, aEnd: aLen, bStart: 0, bEnd: 0 }];
  }

  let prefix = 0;
  const minLen = Math.min(aLen, bLen);
  while (prefix < minLen && equals(a[prefix], b[prefix])) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    equals(a[aLen - 1 - suffix], b[bLen - 1 - suffix])
  ) {
    suffix++;
  }

  const ops: DiffOp[] = [];
  if (prefix > 0) {
    pushOrMergeOp(ops, { type: 'equal', aStart: 0, aEnd: prefix, bStart: 0, bEnd: prefix });
  }

  const n = aLen - prefix - suffix;
  const m = bLen - prefix - suffix;

  if (n === 0 && m > 0) {
    pushOrMergeOp(ops, {
      type: 'insert',
      aStart: prefix,
      aEnd: prefix,
      bStart: prefix,
      bEnd: prefix + m,
    });
  } else if (m === 0 && n > 0) {
    pushOrMergeOp(ops, {
      type: 'delete',
      aStart: prefix,
      aEnd: prefix + n,
      bStart: prefix,
      bEnd: prefix,
    });
  } else if (n > 0 && m > 0) {
    const maxD = Math.min(n + m, MAX_EDIT_DISTANCE);
    const offset = maxD;
    const v = new Int32Array(2 * maxD + 1);
    const trace: Int32Array[] = [];

    let foundD = -1;
    for (let d = 0; d <= maxD; d++) {
      const snap = new Int32Array(2 * d + 1);
      for (let k = -d; k <= d; k += 2) {
        let x: number;
        if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) {
          x = v[offset + k + 1];
        } else {
          x = v[offset + k - 1] + 1;
        }
        let y = x - k;
        while (x < n && y < m && equals(a[prefix + x], b[prefix + y])) {
          x++;
          y++;
        }
        v[offset + k] = x;
        snap[k + d] = x;
        if (x >= n && y >= m) {
          foundD = d;
          break;
        }
      }
      trace.push(snap);
      if (foundD >= 0) {
        break;
      }
    }

    if (foundD < 0) {
      // Safety fallback when edit distance exceeds MAX_EDIT_DISTANCE
      pushOrMergeOp(ops, {
        type: 'delete',
        aStart: prefix,
        aEnd: prefix + n,
        bStart: prefix,
        bEnd: prefix,
      });
      pushOrMergeOp(ops, {
        type: 'insert',
        aStart: prefix + n,
        aEnd: prefix + n,
        bStart: prefix,
        bEnd: prefix + m,
      });
    } else {
      const revOps: DiffOp[] = [];
      let x = n;
      let y = m;
      for (let d = foundD; d > 0; d--) {
        const prev = trace[d - 1];
        const k = x - y;
        let prevK: number;
        if (k === -d || (k !== d && prev[k - 1 + (d - 1)] < prev[k + 1 + (d - 1)])) {
          prevK = k + 1;
        } else {
          prevK = k - 1;
        }
        const prevX = prev[prevK + (d - 1)];
        const prevY = prevX - prevK;

        while (x > prevX && y > prevY) {
          revOps.push({
            type: 'equal',
            aStart: prefix + x - 1,
            aEnd: prefix + x,
            bStart: prefix + y - 1,
            bEnd: prefix + y,
          });
          x--;
          y--;
        }

        if (x === prevX) {
          revOps.push({
            type: 'insert',
            aStart: prefix + prevX,
            aEnd: prefix + prevX,
            bStart: prefix + prevY,
            bEnd: prefix + y,
          });
        } else {
          revOps.push({
            type: 'delete',
            aStart: prefix + prevX,
            aEnd: prefix + x,
            bStart: prefix + prevY,
            bEnd: prefix + prevY,
          });
        }
        x = prevX;
        y = prevY;
      }

      while (x > 0 && y > 0) {
        revOps.push({
          type: 'equal',
          aStart: prefix + x - 1,
          aEnd: prefix + x,
          bStart: prefix + y - 1,
          bEnd: prefix + y,
        });
        x--;
        y--;
      }

      for (let i = revOps.length - 1; i >= 0; i--) {
        pushOrMergeOp(ops, revOps[i]);
      }
    }
  }

  if (suffix > 0) {
    pushOrMergeOp(ops, {
      type: 'equal',
      aStart: aLen - suffix,
      aEnd: aLen,
      bStart: bLen - suffix,
      bEnd: bLen,
    });
  }

  return ops;
}

interface Token {
  text: string;
  start: number;
  end: number;
}

function tokenizeLine(line: string): Token[] {
  const tokens: Token[] = [];
  const regex = /[A-Za-z0-9_]+|\s+|[\u4e00-\u9fff]|[^\w\s\u4e00-\u9fff]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    tokens.push({
      text: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return tokens;
}

function mergeRanges(ranges: InlineRange[]): InlineRange[] {
  if (ranges.length <= 1) {
    return ranges;
  }
  const merged: InlineRange[] = [{ ...ranges[0] }];
  for (let i = 1; i < ranges.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = ranges[i];
    if (curr.startCol <= prev.endCol) {
      prev.endCol = Math.max(prev.endCol, curr.endCol);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

export function computeInlineDiff(
  oldLine: string,
  newLine: string,
  maxLineLength: number = DEFAULT_MAX_INLINE_LEN,
): { oldRanges: InlineRange[]; newRanges: InlineRange[] } {
  if (
    oldLine === newLine ||
    oldLine.length > maxLineLength ||
    newLine.length > maxLineLength
  ) {
    return { oldRanges: [], newRanges: [] };
  }

  const oldTokens = tokenizeLine(oldLine);
  const newTokens = tokenizeLine(newLine);
  const ops = myersDiff(oldTokens, newTokens, (a, b) => a.text === b.text);

  const oldRanges: InlineRange[] = [];
  const newRanges: InlineRange[] = [];

  for (const op of ops) {
    if (op.type === 'delete' && op.aEnd > op.aStart) {
      oldRanges.push({
        startCol: oldTokens[op.aStart].start,
        endCol: oldTokens[op.aEnd - 1].end,
      });
    } else if (op.type === 'insert' && op.bEnd > op.bStart) {
      newRanges.push({
        startCol: newTokens[op.bStart].start,
        endCol: newTokens[op.bEnd - 1].end,
      });
    }
  }

  return {
    oldRanges: mergeRanges(oldRanges),
    newRanges: mergeRanges(newRanges),
  };
}
