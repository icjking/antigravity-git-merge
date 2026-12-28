import type { HunkChangeType, MergeHunk } from '../shared/types';

export type PaneSide = 'left' | 'center' | 'right';

export interface LineAnchor {
  left: number;
  center: number;
  right: number;
}

export interface OverviewTick {
  hunkId: string;
  topRatio: number;
  heightRatio: number;
  colorType: HunkChangeType;
}

export function buildScrollAnchors(
  hunks: readonly MergeHunk[],
  leftLineCount: number,
  centerLineCount: number,
  rightLineCount: number,
): LineAnchor[] {
  const anchors: LineAnchor[] = [{ left: 0, center: 0, right: 0 }];

  const pushClamped = (left: number, center: number, right: number) => {
    const prev = anchors[anchors.length - 1];
    const next: LineAnchor = {
      left: Math.max(prev.left, Math.min(leftLineCount, left)),
      center: Math.max(prev.center, Math.min(centerLineCount, center)),
      right: Math.max(prev.right, Math.min(rightLineCount, right)),
    };
    if (
      next.left !== prev.left ||
      next.center !== prev.center ||
      next.right !== prev.right
    ) {
      anchors.push(next);
    }
  };

  for (const h of hunks) {
    pushClamped(h.leftStart, h.resultStart, h.rightStart);
    pushClamped(h.leftEnd, h.resultEnd, h.rightEnd);
  }

  pushClamped(leftLineCount, centerLineCount, rightLineCount);
  return anchors;
}

export function mapLineBetweenPanes(
  anchors: readonly LineAnchor[],
  from: PaneSide,
  to: PaneSide,
  line: number,
): number {
  if (from === to || anchors.length === 0) {
    return line;
  }
  if (anchors.length === 1) {
    return anchors[0][to];
  }

  if (line <= anchors[0][from]) {
    return anchors[0][to];
  }
  const last = anchors[anchors.length - 1];
  if (line >= last[from]) {
    return last[to];
  }

  // Binary search for segment [i, i + 1] where anchors[i][from] <= line <= anchors[i + 1][from]
  let lo = 0;
  let hi = anchors.length - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const a = anchors[mid][from];
    const b = anchors[mid + 1][from];
    if (line < a) {
      hi = mid - 1;
    } else if (line > b) {
      lo = mid + 1;
    } else {
      const span = b - a;
      if (span === 0) {
        return anchors[mid][to];
      }
      const ratio = (line - a) / span;
      return anchors[mid][to] + ratio * (anchors[mid + 1][to] - anchors[mid][to]);
    }
  }

  return last[to];
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export function buildBezierRibbonPath(
  width: number,
  leftTop: number,
  leftBottom: number,
  rightTop: number,
  rightBottom: number,
): string {
  const lt = leftBottom - leftTop < 2 ? leftTop - 1 : leftTop;
  const lb = leftBottom - leftTop < 2 ? leftTop + 1 : leftBottom;
  const rt = rightBottom - rightTop < 2 ? rightTop - 1 : rightTop;
  const rb = rightBottom - rightTop < 2 ? rightTop + 1 : rightBottom;
  const cp = width * 0.5;

  return (
    `M 0,${fmt(lt)} ` +
    `C ${fmt(cp)},${fmt(lt)} ${fmt(cp)},${fmt(rt)} ${fmt(width)},${fmt(rt)} ` +
    `L ${fmt(width)},${fmt(rb)} ` +
    `C ${fmt(cp)},${fmt(rb)} ${fmt(cp)},${fmt(lb)} 0,${fmt(lb)} Z`
  );
}

export function computeOverviewTicks(
  hunks: readonly MergeHunk[],
  resultLineCount: number,
): OverviewTick[] {
  const total = Math.max(1, resultLineCount);
  const ticks: OverviewTick[] = [];

  for (const h of hunks) {
    const active = h.leftState === 'pending' || h.rightState === 'pending';
    if (!active) {
      continue;
    }
    const topRatio = Math.max(0, Math.min(1, h.resultStart / total));
    const rawHeight = Math.max(1, h.resultEnd - h.resultStart) / total;
    const heightRatio = Math.min(1 - topRatio, Math.max(0.005, rawHeight));
    ticks.push({
      hunkId: h.id,
      topRatio,
      heightRatio,
      colorType: h.changeType,
    });
  }

  return ticks;
}
