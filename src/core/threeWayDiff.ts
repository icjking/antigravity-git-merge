import type {
  HunkChangeType,
  HunkKind,
  HunkSideState,
  InlineRange,
  MergeHunk,
  WhitespaceMode,
} from '../shared/types';
import {
  computeInlineDiff,
  joinLines,
  myersDiff,
  splitLines,
  type DiffOp,
} from './myersDiff';

export interface ThreeWayModel {
  baseLines: string[];
  leftLines: string[];
  rightLines: string[];
  resultLines: string[];
  hunks: MergeHunk[];
  whitespaceMode: WhitespaceMode;
  hasTrailingNewline: boolean;
}

const MAX_LINES_FOR_INLINE_DIFF = 20000;

export function normalizeLineForWhitespace(line: string, mode: WhitespaceMode): string {
  if (mode === 'none') {
    return line;
  }
  if (mode === 'trim') {
    return line.trim();
  }
  return line.replace(/\s+/g, '');
}

function linesEqualWithMode(a: string, b: string, mode: WhitespaceMode): boolean {
  if (mode === 'none') {
    return a === b;
  }
  return normalizeLineForWhitespace(a, mode) === normalizeLineForWhitespace(b, mode);
}

function slicesEqual(
  a: readonly string[],
  b: readonly string[],
  mode: WhitespaceMode,
): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (!linesEqualWithMode(a[i], b[i], mode)) {
      return false;
    }
  }
  return true;
}

interface ChangeBlock {
  baseStart: number;
  baseEnd: number;
  targetStart: number;
  targetEnd: number;
}

function extractChangeBlocks(ops: readonly DiffOp[]): ChangeBlock[] {
  const blocks: ChangeBlock[] = [];
  for (const op of ops) {
    if (op.type === 'equal') {
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (last && last.baseEnd === op.aStart && last.targetEnd === op.bStart) {
      last.baseEnd = op.aEnd;
      last.targetEnd = op.bEnd;
    } else {
      blocks.push({
        baseStart: op.aStart,
        baseEnd: op.aEnd,
        targetStart: op.bStart,
        targetEnd: op.bEnd,
      });
    }
  }
  return blocks;
}

function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  const aZero = aStart === aEnd;
  const bZero = bStart === bEnd;
  if (aZero && bZero) {
    return aStart === bStart;
  }
  if (aZero) {
    return aStart >= bStart && aStart <= bEnd;
  }
  if (bZero) {
    return bStart >= aStart && bStart <= aEnd;
  }
  return aStart < bEnd && bStart < aEnd;
}

function mapBaseRangeUsingBlocks(
  blocks: readonly ChangeBlock[],
  baseStart: number,
  baseEnd: number,
): { start: number; end: number } {
  const mapPoint = (basePos: number, side: 'start' | 'end'): number => {
    let delta = 0;
    for (const blk of blocks) {
      if (blk.baseEnd < basePos) {
        delta = blk.targetEnd - blk.baseEnd;
        continue;
      }
      if (blk.baseStart > basePos) {
        break;
      }
      // Block touches or covers basePos
      if (blk.baseStart === blk.baseEnd && blk.baseStart === basePos) {
        // Pure insertion at exact basePos: include only if range overlaps this insertion
        if (baseStart <= basePos && basePos <= baseEnd) {
          return side === 'start' ? blk.targetStart : blk.targetEnd;
        }
      }
      if (basePos === blk.baseStart && basePos < baseEnd) {
        return blk.targetStart;
      }
      if (basePos === blk.baseEnd && basePos > baseStart) {
        return blk.targetEnd;
      }
      if (basePos > blk.baseStart && basePos < blk.baseEnd) {
        return side === 'start' ? blk.targetStart : blk.targetEnd;
      }
      delta = blk.targetEnd - blk.baseEnd;
    }
    return basePos + delta;
  };

  let start = mapPoint(baseStart, 'start');
  let end = mapPoint(baseEnd, 'end');

  // Expand to encompass any change block that genuinely overlaps [baseStart, baseEnd)
  for (const blk of blocks) {
    if (intervalsOverlap(blk.baseStart, blk.baseEnd, baseStart, baseEnd)) {
      if (blk.targetStart < start) start = blk.targetStart;
      if (blk.targetEnd > end) end = blk.targetEnd;
    }
  }

  return { start, end: Math.max(start, end) };
}

function computeSideInlineHighlights(
  baseLines: readonly string[],
  baseStart: number,
  baseEnd: number,
  sideLines: readonly string[],
  sideStart: number,
  sideEnd: number,
): Record<number, InlineRange[]> | undefined {
  const baseCount = baseEnd - baseStart;
  const sideCount = sideEnd - sideStart;
  if (baseCount === 0 || sideCount === 0) {
    return undefined;
  }
  const pairCount = Math.min(baseCount, sideCount, 64);
  const map: Record<number, InlineRange[]> = {};
  let hasAny = false;
  for (let i = 0; i < pairCount; i++) {
    const { newRanges } = computeInlineDiff(
      baseLines[baseStart + i],
      sideLines[sideStart + i],
    );
    if (newRanges.length > 0) {
      map[sideStart + i] = newRanges;
      hasAny = true;
    }
  }
  return hasAny ? map : undefined;
}

export function buildThreeWayModel(
  baseText: string,
  leftText: string,
  rightText: string,
  whitespaceMode: WhitespaceMode = 'none',
): ThreeWayModel {
  const hasTrailingNewline =
    leftText.length > 0
      ? leftText.endsWith('\n')
      : rightText.length > 0
        ? rightText.endsWith('\n')
        : baseText.endsWith('\n');

  const baseLines = splitLines(baseText);
  const leftLines = splitLines(leftText);
  const rightLines = splitLines(rightText);

  const cmp = (a: string, b: string) => linesEqualWithMode(a, b, whitespaceMode);
  const leftOps = myersDiff(baseLines, leftLines, cmp);
  const rightOps = myersDiff(baseLines, rightLines, cmp);

  const leftBlocks = extractChangeBlocks(leftOps);
  const rightBlocks = extractChangeBlocks(rightOps);

  const allBlocks: Array<{ baseStart: number; baseEnd: number }> = [
    ...leftBlocks.map((b) => ({ baseStart: b.baseStart, baseEnd: b.baseEnd })),
    ...rightBlocks.map((b) => ({ baseStart: b.baseStart, baseEnd: b.baseEnd })),
  ].sort((a, b) => a.baseStart - b.baseStart || a.baseEnd - b.baseEnd);

  const mergedBaseRanges: Array<{ baseStart: number; baseEnd: number }> = [];
  for (const blk of allBlocks) {
    const last = mergedBaseRanges[mergedBaseRanges.length - 1];
    if (last && intervalsOverlap(last.baseStart, last.baseEnd, blk.baseStart, blk.baseEnd)) {
      last.baseStart = Math.min(last.baseStart, blk.baseStart);
      last.baseEnd = Math.max(last.baseEnd, blk.baseEnd);
    } else {
      mergedBaseRanges.push({ baseStart: blk.baseStart, baseEnd: blk.baseEnd });
    }
  }

  const enableInline =
    Math.max(baseLines.length, leftLines.length, rightLines.length) <=
    MAX_LINES_FOR_INLINE_DIFF;

  const hunks: MergeHunk[] = [];
  let hunkSeq = 0;

  for (const range of mergedBaseRanges) {
    const leftMap = mapBaseRangeUsingBlocks(leftBlocks, range.baseStart, range.baseEnd);
    const rightMap = mapBaseRangeUsingBlocks(rightBlocks, range.baseStart, range.baseEnd);

    const baseSlice = baseLines.slice(range.baseStart, range.baseEnd);
    const leftSlice = leftLines.slice(leftMap.start, leftMap.end);
    const rightSlice = rightLines.slice(rightMap.start, rightMap.end);

    const leftChanged = !slicesEqual(baseSlice, leftSlice, whitespaceMode);
    const rightChanged = !slicesEqual(baseSlice, rightSlice, whitespaceMode);

    if (!leftChanged && !rightChanged) {
      continue;
    }

    const subRanges: Array<{
      baseStart: number;
      baseEnd: number;
      leftStart: number;
      leftEnd: number;
      rightStart: number;
      rightEnd: number;
    }> = [];

    // Refine candidate conflicts when left and right share identical leading/trailing lines
    // (classic 3-way false-conflict elimination when adjacent lines include a both-same change).
    if (
      leftChanged &&
      rightChanged &&
      !slicesEqual(leftSlice, rightSlice, whitespaceMode) &&
      baseSlice.length === leftSlice.length &&
      baseSlice.length === rightSlice.length &&
      baseSlice.length > 1
    ) {
      let cur = 0;
      while (cur < baseSlice.length) {
        const lDiff = !linesEqualWithMode(baseSlice[cur], leftSlice[cur], whitespaceMode);
        const rDiff = !linesEqualWithMode(baseSlice[cur], rightSlice[cur], whitespaceMode);
        const lrEq = linesEqualWithMode(leftSlice[cur], rightSlice[cur], whitespaceMode);
        const curBucket =
          !lDiff && !rDiff
            ? 'eq'
            : lDiff && !rDiff
              ? 'left'
              : !lDiff && rDiff
                ? 'right'
                : lrEq
                  ? 'both-same'
                  : 'conflict';
        let end = cur + 1;
        while (end < baseSlice.length) {
          const nlDiff = !linesEqualWithMode(baseSlice[end], leftSlice[end], whitespaceMode);
          const nrDiff = !linesEqualWithMode(baseSlice[end], rightSlice[end], whitespaceMode);
          const nlrEq = linesEqualWithMode(leftSlice[end], rightSlice[end], whitespaceMode);
          const nextBucket =
            !nlDiff && !nrDiff
              ? 'eq'
              : nlDiff && !nrDiff
                ? 'left'
                : !nlDiff && nrDiff
                  ? 'right'
                  : nlrEq
                    ? 'both-same'
                    : 'conflict';
          if (nextBucket !== curBucket) {
            break;
          }
          end++;
        }
        if (curBucket !== 'eq') {
          subRanges.push({
            baseStart: range.baseStart + cur,
            baseEnd: range.baseStart + end,
            leftStart: leftMap.start + cur,
            leftEnd: leftMap.start + end,
            rightStart: rightMap.start + cur,
            rightEnd: rightMap.start + end,
          });
        }
        cur = end;
      }
    } else {
      subRanges.push({
        baseStart: range.baseStart,
        baseEnd: range.baseEnd,
        leftStart: leftMap.start,
        leftEnd: leftMap.end,
        rightStart: rightMap.start,
        rightEnd: rightMap.end,
      });
    }

    for (const sub of subRanges) {
      const subBase = baseLines.slice(sub.baseStart, sub.baseEnd);
      const subLeft = leftLines.slice(sub.leftStart, sub.leftEnd);
      const subRight = rightLines.slice(sub.rightStart, sub.rightEnd);
      const subLeftChanged = !slicesEqual(subBase, subLeft, whitespaceMode);
      const subRightChanged = !slicesEqual(subBase, subRight, whitespaceMode);

      if (!subLeftChanged && !subRightChanged) {
        continue;
      }

      let kind: HunkKind;
      let changeType: HunkChangeType;
      let leftState: HunkSideState;
      let rightState: HunkSideState;

      if (subLeftChanged && !subRightChanged) {
        kind = 'left-only';
        leftState = 'pending';
        rightState = 'ignored';
        changeType =
          subBase.length === 0
            ? 'inserted'
            : subLeft.length === 0
              ? 'deleted'
              : 'modified';
      } else if (!subLeftChanged && subRightChanged) {
        kind = 'right-only';
        leftState = 'ignored';
        rightState = 'pending';
        changeType =
          subBase.length === 0
            ? 'inserted'
            : subRight.length === 0
              ? 'deleted'
              : 'modified';
      } else if (slicesEqual(subLeft, subRight, whitespaceMode)) {
        kind = 'both-same';
        leftState = 'pending';
        rightState = 'pending';
        changeType =
          subBase.length === 0
            ? 'inserted'
            : subLeft.length === 0
              ? 'deleted'
              : 'modified';
      } else {
        kind = 'conflict';
        leftState = 'pending';
        rightState = 'pending';
        changeType = 'conflict';
      }

      const leftInline =
        enableInline && subLeftChanged
          ? computeSideInlineHighlights(
              baseLines,
              sub.baseStart,
              sub.baseEnd,
              leftLines,
              sub.leftStart,
              sub.leftEnd,
            )
          : undefined;
      const rightInline =
        enableInline && subRightChanged
          ? computeSideInlineHighlights(
              baseLines,
              sub.baseStart,
              sub.baseEnd,
              rightLines,
              sub.rightStart,
              sub.rightEnd,
            )
          : undefined;

      hunks.push({
        id: `hunk-${hunkSeq++}`,
        kind,
        changeType,
        baseStart: sub.baseStart,
        baseEnd: sub.baseEnd,
        leftStart: sub.leftStart,
        leftEnd: sub.leftEnd,
        rightStart: sub.rightStart,
        rightEnd: sub.rightEnd,
        resultStart: sub.baseStart,
        resultEnd: sub.baseEnd,
        leftState,
        rightState,
        ...(leftInline ? { leftInline } : {}),
        ...(rightInline ? { rightInline } : {}),
      });
    }
  }

  return {
    baseLines,
    leftLines,
    rightLines,
    resultLines: baseLines.slice(),
    hunks,
    whitespaceMode,
    hasTrailingNewline,
  };
}

export function applyHunkSide(
  model: ThreeWayModel,
  hunkId: string,
  side: 'left' | 'right',
): ThreeWayModel {
  const index = model.hunks.findIndex((h) => h.id === hunkId);
  if (index < 0) {
    return model;
  }

  const hunk = model.hunks[index];
  const sideState = side === 'left' ? hunk.leftState : hunk.rightState;
  if (sideState !== 'pending') {
    return model;
  }

  const otherApplied =
    side === 'left' ? hunk.rightState === 'applied' : hunk.leftState === 'applied';
  const replacement =
    side === 'left'
      ? model.leftLines.slice(hunk.leftStart, hunk.leftEnd)
      : model.rightLines.slice(hunk.rightStart, hunk.rightEnd);

  const nextResultLines = model.resultLines.slice();
  let newResultEnd: number;
  let delta: number;

  if (hunk.kind === 'conflict' && otherApplied) {
    // WebStorm bidirectional conflict stacking: append second side after first side
    nextResultLines.splice(hunk.resultEnd, 0, ...replacement);
    newResultEnd = hunk.resultEnd + replacement.length;
    delta = replacement.length;
  } else {
    const oldLen = hunk.resultEnd - hunk.resultStart;
    nextResultLines.splice(hunk.resultStart, oldLen, ...replacement);
    newResultEnd = hunk.resultStart + replacement.length;
    delta = replacement.length - oldLen;
  }

  const nextHunks = model.hunks.map((h, i) => {
    if (i < index) {
      return h;
    }
    if (i === index) {
      if (h.kind === 'both-same') {
        return {
          ...h,
          resultEnd: newResultEnd,
          leftState: 'applied' as HunkSideState,
          rightState: 'applied' as HunkSideState,
        };
      }
      return {
        ...h,
        resultEnd: newResultEnd,
        leftState: side === 'left' ? ('applied' as HunkSideState) : h.leftState,
        rightState: side === 'right' ? ('applied' as HunkSideState) : h.rightState,
      };
    }
    return {
      ...h,
      resultStart: h.resultStart + delta,
      resultEnd: h.resultEnd + delta,
    };
  });

  return {
    ...model,
    resultLines: nextResultLines,
    hunks: nextHunks,
  };
}

export function ignoreHunkSide(
  model: ThreeWayModel,
  hunkId: string,
  side: 'left' | 'right',
): ThreeWayModel {
  const index = model.hunks.findIndex((h) => h.id === hunkId);
  if (index < 0) {
    return model;
  }
  const hunk = model.hunks[index];
  const sideState = side === 'left' ? hunk.leftState : hunk.rightState;
  if (sideState !== 'pending') {
    return model;
  }

  const nextHunks = model.hunks.map((h, i) => {
    if (i !== index) {
      return h;
    }
    if (h.kind === 'both-same') {
      return {
        ...h,
        leftState: 'ignored' as HunkSideState,
        rightState: 'ignored' as HunkSideState,
      };
    }
    return {
      ...h,
      leftState: side === 'left' ? ('ignored' as HunkSideState) : h.leftState,
      rightState: side === 'right' ? ('ignored' as HunkSideState) : h.rightState,
    };
  });

  return {
    ...model,
    hunks: nextHunks,
  };
}

interface BatchDecision {
  applySide: 'left' | 'right';
  nextLeftState: HunkSideState;
  nextRightState: HunkSideState;
}

function applyBatchDecisions(
  model: ThreeWayModel,
  decisions: ReadonlyMap<string, BatchDecision>,
): ThreeWayModel {
  if (decisions.size === 0) {
    return model;
  }

  const nextResultLines: string[] = [];
  const nextHunks: MergeHunk[] = [];
  let cursor = 0;

  for (const h of model.hunks) {
    const decision = decisions.get(h.id);
    if (!decision) {
      const delta = nextResultLines.length - cursor;
      nextHunks.push({
        ...h,
        resultStart: h.resultStart + delta,
        resultEnd: h.resultEnd + delta,
      });
      continue;
    }

    // Copy untouched result lines before this hunk in one slice
    for (let i = cursor; i < h.resultStart; i++) {
      nextResultLines.push(model.resultLines[i]);
    }
    const newStart = nextResultLines.length;

    const srcLines = decision.applySide === 'left' ? model.leftLines : model.rightLines;
    const srcStart = decision.applySide === 'left' ? h.leftStart : h.rightStart;
    const srcEnd = decision.applySide === 'left' ? h.leftEnd : h.rightEnd;
    for (let i = srcStart; i < srcEnd; i++) {
      nextResultLines.push(srcLines[i]);
    }
    const newEnd = nextResultLines.length;
    cursor = h.resultEnd;

    nextHunks.push({
      ...h,
      resultStart: newStart,
      resultEnd: newEnd,
      leftState: decision.nextLeftState,
      rightState: decision.nextRightState,
    });
  }

  for (let i = cursor; i < model.resultLines.length; i++) {
    nextResultLines.push(model.resultLines[i]);
  }

  return {
    ...model,
    resultLines: nextResultLines,
    hunks: nextHunks,
  };
}

export function applyAllNonConflicting(
  model: ThreeWayModel,
  scope: 'left' | 'right' | 'all',
): ThreeWayModel {
  const decisions = new Map<string, BatchDecision>();
  for (const hunk of model.hunks) {
    if (hunk.kind === 'conflict') {
      continue;
    }
    if (
      (scope === 'left' || scope === 'all') &&
      (hunk.kind === 'left-only' || hunk.kind === 'both-same') &&
      hunk.leftState === 'pending'
    ) {
      decisions.set(hunk.id, {
        applySide: 'left',
        nextLeftState: 'applied',
        nextRightState: hunk.kind === 'both-same' ? 'applied' : hunk.rightState,
      });
    } else if (
      (scope === 'right' || scope === 'all') &&
      (hunk.kind === 'right-only' || hunk.kind === 'both-same') &&
      hunk.rightState === 'pending'
    ) {
      decisions.set(hunk.id, {
        applySide: 'right',
        nextLeftState: hunk.kind === 'both-same' ? 'applied' : hunk.leftState,
        nextRightState: 'applied',
      });
    }
  }
  return applyBatchDecisions(model, decisions);
}

export function countRemaining(
  hunks: readonly MergeHunk[],
): { changes: number; conflicts: number } {
  let changes = 0;
  let conflicts = 0;
  for (const h of hunks) {
    const active = h.leftState === 'pending' || h.rightState === 'pending';
    if (!active) {
      continue;
    }
    changes++;
    if (h.kind === 'conflict') {
      conflicts++;
    }
  }
  return { changes, conflicts };
}

export function resolveSimpleConflicts(model: ThreeWayModel): {
  model: ThreeWayModel;
  resolvedCount: number;
  remainingConflicts: number;
} {
  const decisions = new Map<string, BatchDecision>();

  for (const hunk of model.hunks) {
    const active = hunk.leftState === 'pending' || hunk.rightState === 'pending';
    if (!active) {
      continue;
    }

    if (hunk.kind === 'left-only' && hunk.leftState === 'pending') {
      decisions.set(hunk.id, {
        applySide: 'left',
        nextLeftState: 'applied',
        nextRightState: hunk.rightState,
      });
      continue;
    }
    if (hunk.kind === 'right-only' && hunk.rightState === 'pending') {
      decisions.set(hunk.id, {
        applySide: 'right',
        nextLeftState: hunk.leftState,
        nextRightState: 'applied',
      });
      continue;
    }
    if (hunk.kind === 'both-same' && hunk.leftState === 'pending') {
      decisions.set(hunk.id, {
        applySide: 'left',
        nextLeftState: 'applied',
        nextRightState: 'applied',
      });
      continue;
    }

    // Strict, zero-loss rules for conflict hunks (only when both sides untouched)
    if (
      hunk.kind === 'conflict' &&
      hunk.leftState === 'pending' &&
      hunk.rightState === 'pending'
    ) {
      const baseSlice = model.baseLines.slice(hunk.baseStart, hunk.baseEnd);
      const leftSlice = model.leftLines.slice(hunk.leftStart, hunk.leftEnd);
      const rightSlice = model.rightLines.slice(hunk.rightStart, hunk.rightEnd);

      const leftWsOnly = slicesEqual(baseSlice, leftSlice, 'ignore-all');
      const rightWsOnly = slicesEqual(baseSlice, rightSlice, 'ignore-all');
      const sidesWsEquivalent = slicesEqual(leftSlice, rightSlice, 'ignore-all');

      if (leftWsOnly && !rightWsOnly) {
        decisions.set(hunk.id, {
          applySide: 'right',
          nextLeftState: 'ignored',
          nextRightState: 'applied',
        });
      } else if (rightWsOnly && !leftWsOnly) {
        decisions.set(hunk.id, {
          applySide: 'left',
          nextLeftState: 'applied',
          nextRightState: 'ignored',
        });
      } else if (sidesWsEquivalent) {
        decisions.set(hunk.id, {
          applySide: 'left',
          nextLeftState: 'applied',
          nextRightState: 'ignored',
        });
      }
    }
  }

  const nextModel = applyBatchDecisions(model, decisions);
  const { conflicts } = countRemaining(nextModel.hunks);
  return {
    model: nextModel,
    resolvedCount: decisions.size,
    remainingConflicts: conflicts,
  };
}

export function remapHunksAfterResultEdit(
  hunks: readonly MergeHunk[],
  editFromLine: number,
  editOldEndLine: number,
  editNewEndLine: number,
): MergeHunk[] {
  const delta = editNewEndLine - editOldEndLine;

  return hunks.map((h) => {
    // Zero-length insertion point: never expand to swallow surrounding edited lines!
    if (h.resultStart === h.resultEnd) {
      if (h.resultStart < editFromLine) {
        return h;
      }
      if (h.resultStart === editFromLine) {
        // Pure insertion at exact editFromLine: stays before an in-place edit on editFromLine,
        // or shifts after a pure insertion at editFromLine.
        if (editFromLine === editOldEndLine) {
          return {
            ...h,
            resultStart: h.resultStart + delta,
            resultEnd: h.resultEnd + delta,
          };
        }
        return h;
      }
      if (h.resultStart >= editOldEndLine) {
        return {
          ...h,
          resultStart: h.resultStart + delta,
          resultEnd: h.resultEnd + delta,
        };
      }
      // Strictly inside a deleted/replaced range: keep zero-length clamped at editFromLine
      return {
        ...h,
        resultStart: editFromLine,
        resultEnd: editFromLine,
        manuallyEdited: true,
      };
    }

    // Strictly after the edit
    if (h.resultStart >= editOldEndLine) {
      return {
        ...h,
        resultStart: h.resultStart + delta,
        resultEnd: h.resultEnd + delta,
      };
    }

    // Strictly before the edit
    if (h.resultEnd <= editFromLine) {
      return h;
    }

    // Edit overlaps with this non-empty hunk's range in Result
    const nextStart =
      h.resultStart < editFromLine ? h.resultStart : editFromLine;
    const nextEnd =
      h.resultEnd > editOldEndLine
        ? Math.max(nextStart, h.resultEnd + delta)
        : Math.max(nextStart, editNewEndLine);

    return {
      ...h,
      resultStart: nextStart,
      resultEnd: nextEnd,
      manuallyEdited: true,
    };
  });
}

export function parseConflictMarkersFallback(workingTreeText: string): {
  baseText: string;
  leftText: string;
  rightText: string;
  foundMarkers: boolean;
} {
  const hasTrailing = workingTreeText.endsWith('\n');
  const lines = splitLines(workingTreeText);

  const baseOut: string[] = [];
  const leftOut: string[] = [];
  const rightOut: string[] = [];

  type ParseState = 'normal' | 'ours' | 'base' | 'theirs';
  let state: ParseState = 'normal';
  let foundMarkers = false;

  for (const line of lines) {
    if (state === 'normal' && line.startsWith('<<<<<<<')) {
      state = 'ours';
      foundMarkers = true;
      continue;
    }
    if (state === 'ours' && line.startsWith('|||||||')) {
      state = 'base';
      continue;
    }
    if ((state === 'ours' || state === 'base') && line.startsWith('=======')) {
      state = 'theirs';
      continue;
    }
    if (state === 'theirs' && line.startsWith('>>>>>>>')) {
      state = 'normal';
      continue;
    }

    if (state === 'normal') {
      baseOut.push(line);
      leftOut.push(line);
      rightOut.push(line);
    } else if (state === 'ours') {
      leftOut.push(line);
    } else if (state === 'base') {
      baseOut.push(line);
    } else if (state === 'theirs') {
      rightOut.push(line);
    }
  }

  return {
    baseText: joinLines(baseOut, hasTrailing),
    leftText: joinLines(leftOut, hasTrailing),
    rightText: joinLines(rightOut, hasTrailing),
    foundMarkers,
  };
}
