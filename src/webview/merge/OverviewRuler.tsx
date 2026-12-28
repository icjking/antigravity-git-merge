import React from 'react';
import type { OverviewTick } from '../../core/scrollSync';
import type { HunkChangeType } from '../../shared/types';

interface OverviewRulerProps {
  ticks: OverviewTick[];
  onJumpToHunk: (hunkId: string) => void;
}

const TICK_COLOR: Record<HunkChangeType, string> = {
  modified: '#569cd6',
  inserted: '#6aab73',
  deleted: '#868a91',
  conflict: '#f75464',
};

export const OverviewRuler: React.FC<OverviewRulerProps> = ({
  ticks,
  onJumpToHunk,
}) => {
  return (
    <div className="merge-overview-ruler" aria-label="Changes overview ruler">
      {ticks.map((tick) => (
        <button
          key={tick.hunkId}
          type="button"
          className="merge-overview-tick"
          title={`Jump to ${tick.colorType} change`}
          aria-label={`Jump to ${tick.colorType} change`}
          style={{
            top: `${(tick.topRatio * 100).toFixed(2)}%`,
            height: `${Math.max(0.6, tick.heightRatio * 100).toFixed(2)}%`,
            backgroundColor: TICK_COLOR[tick.colorType],
          }}
          onClick={() => onJumpToHunk(tick.hunkId)}
        />
      ))}
    </div>
  );
};
