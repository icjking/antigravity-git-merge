import React from 'react';
import { buildBezierRibbonPath } from '../../core/scrollSync';
import type { HunkChangeType, MergeHunk } from '../../shared/types';
import {
  DismissCrossIcon,
  DoubleChevronLeftIcon,
  DoubleChevronRightIcon,
  GreenCheckIcon,
} from '../components/Icons';

export interface BridgeGeometry {
  hunk: MergeHunk;
  sourceTop: number;
  sourceBottom: number;
  centerTop: number;
  centerBottom: number;
}

interface ConnectorOverlayProps {
  side: 'left' | 'right';
  width: number;
  height: number;
  geometries: BridgeGeometry[];
  activeHunkId: string | null;
  onApply: (hunkId: string, side: 'left' | 'right') => void;
  onIgnore: (hunkId: string, side: 'left' | 'right') => void;
  onMarkResolved: (hunkId: string) => void;
}

const RIBBON_COLORS: Record<HunkChangeType, { fill: string; stroke: string }> = {
  modified: { fill: 'rgba(56, 85, 112, 0.52)', stroke: '#4b749f' },
  inserted: { fill: 'rgba(41, 68, 54, 0.58)', stroke: '#497859' },
  deleted: { fill: 'rgba(74, 78, 82, 0.55)', stroke: '#61656b' },
  conflict: { fill: 'rgba(118, 46, 50, 0.56)', stroke: '#a64a50' },
};

export const ConnectorOverlay: React.FC<ConnectorOverlayProps> = ({
  side,
  width,
  height,
  geometries,
  activeHunkId,
  onApply,
  onIgnore,
  onMarkResolved,
}) => {
  const visible = geometries.filter((g) => {
    const isPending =
      side === 'left' ? g.hunk.leftState === 'pending' : g.hunk.rightState === 'pending';
    if (!isPending) {
      return false;
    }
    const minY = Math.min(g.sourceTop, g.centerTop);
    const maxY = Math.max(g.sourceBottom, g.centerBottom);
    return maxY >= -20 && minY <= height + 20;
  });

  return (
    <div className="merge-bridge" style={{ width }}>
      <svg
        width={width}
        height={Math.max(1, height)}
        className="merge-bridge-svg"
        aria-hidden="true"
      >
        {visible.map((g) => {
          const leftTop = side === 'left' ? g.sourceTop : g.centerTop;
          const leftBottom = side === 'left' ? g.sourceBottom : g.centerBottom;
          const rightTop = side === 'left' ? g.centerTop : g.sourceTop;
          const rightBottom = side === 'left' ? g.centerBottom : g.sourceBottom;
          const d = buildBezierRibbonPath(width, leftTop, leftBottom, rightTop, rightBottom);
          const palette = RIBBON_COLORS[g.hunk.changeType];
          const isActive = g.hunk.id === activeHunkId;

          return (
            <path
              key={g.hunk.id}
              d={d}
              fill={palette.fill}
              stroke={isActive ? '#82b4f5' : palette.stroke}
              strokeWidth={isActive ? 1.4 : 1}
            />
          );
        })}
      </svg>

      {visible.map((g) => {
        const anchorY = g.sourceTop;
        if (anchorY < -14 || anchorY > height - 6) {
          return null;
        }
        const topPx = Math.max(1, Math.min(height - 22, anchorY + 1));
        const otherApplied =
          side === 'left'
            ? g.hunk.rightState === 'applied'
            : g.hunk.leftState === 'applied';
        const applyTitle =
          g.hunk.kind === 'conflict' && otherApplied
            ? side === 'left'
              ? 'Append Left change'
              : 'Append Right change'
            : side === 'left'
              ? 'Accept Left change'
              : 'Accept Right change';
        const ignoreTitle =
          side === 'left' ? 'Ignore Left change' : 'Ignore Right change';

        return (
          <div
            key={`act-${g.hunk.id}`}
            className="merge-bridge-actions"
            style={{ top: topPx }}
          >
            {side === 'left' ? (
              <>
                <button
                  type="button"
                  className="merge-gutter-btn"
                  title={applyTitle}
                  aria-label={applyTitle}
                  onClick={() => onApply(g.hunk.id, 'left')}
                >
                  <DoubleChevronRightIcon size={11} />
                </button>
                <button
                  type="button"
                  className="merge-gutter-btn merge-gutter-btn-dismiss"
                  title={ignoreTitle}
                  aria-label={ignoreTitle}
                  onClick={() => onIgnore(g.hunk.id, 'left')}
                >
                  <DismissCrossIcon size={10} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="merge-gutter-btn"
                  title={applyTitle}
                  aria-label={applyTitle}
                  onClick={() => onApply(g.hunk.id, 'right')}
                >
                  <DoubleChevronLeftIcon size={11} />
                </button>
                <button
                  type="button"
                  className="merge-gutter-btn merge-gutter-btn-dismiss"
                  title={ignoreTitle}
                  aria-label={ignoreTitle}
                  onClick={() => onIgnore(g.hunk.id, 'right')}
                >
                  <DismissCrossIcon size={10} />
                </button>
              </>
            )}
            {g.hunk.manuallyEdited && (
              <button
                type="button"
                className="merge-gutter-btn"
                title="Mark manually edited conflict resolved"
                aria-label="Mark resolved"
                onClick={() => onMarkResolved(g.hunk.id)}
              >
                <GreenCheckIcon size={10} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
