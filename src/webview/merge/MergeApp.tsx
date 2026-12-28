import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { joinLines } from '../../core/myersDiff';
import {
  buildScrollAnchors,
  computeOverviewTicks,
  mapLineBetweenPanes,
  type PaneSide,
} from '../../core/scrollSync';
import { countRemaining } from '../../core/threeWayDiff';
import type {
  CommitDetails,
  MergeDocumentPayload,
  WhitespaceMode,
} from '../../shared/types';
import { ConfirmDialog, type ConfirmDialogAction } from '../components/ConfirmDialog';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  DoubleChevronLeftIcon,
  DoubleChevronRightIcon,
  GearIcon,
  LockIcon,
  MagicWandIcon,
  UndoIcon,
} from '../components/Icons';
import { postMessage, useExtensionMessages } from '../vscodeApi';
import { CodePane, type CodePaneHandle, type DiffHighlightRange } from './CodePane';
import { ConnectorOverlay, type BridgeGeometry } from './ConnectorOverlay';
import { OverviewRuler } from './OverviewRuler';
import { createInitialMergeState, mergeReducer, type MergeUiState } from './mergeState';
import './merge.css';

interface ExternalMismatchState {
  filePath: string;
}

type ModalState =
  | null
  | { kind: 'applyWithConflicts'; conflicts: number }
  | { kind: 'applyWithPendingChanges'; changes: number }
  | { kind: 'acceptWholeSide'; side: 'left' | 'right' }
  | { kind: 'whitespaceReset'; mode: WhitespaceMode }
  | { kind: 'resetToBase' }
  | { kind: 'deleteFile' };

const BRIDGE_WIDTH = 44;

export const MergeApp: React.FC = () => {
  const [uiState, setUiState] = useState<MergeUiState | null>(null);
  const [, forceTick] = useReducer((x: number) => x + 1, 0);

  const [showLineNumbers, setShowLineNumbers] = useState(true);
  const [softWrap, setSoftWrap] = useState(false);
  const [syncScroll, setSyncScroll] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [detailsSide, setDetailsSide] = useState<'yours' | 'theirs' | null>(null);
  const [activeHunkId, setActiveHunkId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [externalMismatch, setExternalMismatch] = useState<ExternalMismatchState | null>(null);
  const [toast, setToast] = useState<{
    level: 'info' | 'warning' | 'error';
    message: string;
  } | null>(null);
  const [bridgeHeight, setBridgeHeight] = useState(400);
  const [leftGeoms, setLeftGeoms] = useState<BridgeGeometry[]>([]);
  const [rightGeoms, setRightGeoms] = useState<BridgeGeometry[]>([]);

  const leftPaneRef = useRef<CodePaneHandle | null>(null);
  const centerPaneRef = useRef<CodePaneHandle | null>(null);
  const rightPaneRef = useRef<CodePaneHandle | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);

  const scrollLockRef = useRef<PaneSide | null>(null);
  const scrollUnlockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafGeomRef = useRef<number | null>(null);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const uiStateRef = useRef<MergeUiState | null>(null);
  uiStateRef.current = uiState;

  const dispatch = useCallback((action: Parameters<typeof mergeReducer>[1]) => {
    setUiState((prev) => (prev ? mergeReducer(prev, action) : prev));
  }, []);

  useExtensionMessages((msg) => {
    if (msg.type === 'merge:init') {
      setUiState(createInitialMergeState(msg.payload));
      setExternalMismatch(null);
      setActiveHunkId(null);
    } else if (msg.type === 'merge:detailsUpdate') {
      setUiState((prev) =>
        prev
          ? {
              ...prev,
              payload: {
                ...prev.payload,
                yoursDetails: msg.yoursDetails ?? prev.payload.yoursDetails,
                theirsDetails: msg.theirsDetails ?? prev.payload.theirsDetails,
              },
            }
          : prev,
      );
    } else if (msg.type === 'merge:externalChangePrompt') {
      setExternalMismatch({ filePath: msg.filePath });
    } else if (msg.type === 'merge:toast') {
      setToast({ level: msg.level, message: msg.message });
    }
  });

  useEffect(() => {
    postMessage({ type: 'merge:ready' });
  }, []);

  // Auto-dismiss transient info toasts
  useEffect(() => {
    if (!toast || toast.level === 'error') return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Close settings popover on outside click / Escape
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
        setDetailsSide(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Debounced auto-draft persistence into workspaceState (Spec Section 5.4.4)
  useEffect(() => {
    if (!uiState || uiState.payload.isBinary || !uiState.hasDivergedFromBase) {
      return;
    }
    if (draftTimerRef.current) {
      clearTimeout(draftTimerRef.current);
    }
    draftTimerRef.current = setTimeout(() => {
      const current = uiStateRef.current;
      if (!current) return;
      const resultText = joinLines(
        current.model.resultLines,
        current.model.hasTrailingNewline,
      );
      postMessage({
        type: 'merge:draftUpdate',
        repoPath: current.payload.repoPath,
        filePath: current.payload.relativePath,
        resultText,
        resultEol: current.resultEol,
        hunks: current.model.hunks,
      });
    }, 300);

    return () => {
      if (draftTimerRef.current) {
        clearTimeout(draftTimerRef.current);
      }
    };
  }, [uiState]);

  const flushDraftNow = useCallback(() => {
    const current = uiStateRef.current;
    if (!current || current.payload.isBinary) return;
    const resultText = joinLines(
      current.model.resultLines,
      current.model.hasTrailingNewline,
    );
    postMessage({
      type: 'merge:draftUpdate',
      repoPath: current.payload.repoPath,
      filePath: current.payload.relativePath,
      resultText,
      resultEol: current.resultEol,
      hunks: current.model.hunks,
    });
    setToast({ level: 'info', message: 'Draft saved' });
  }, []);

  const model = uiState?.model ?? null;
  const payload: MergeDocumentPayload | null = uiState?.payload ?? null;

  const remaining = useMemo(
    () => (model ? countRemaining(model.hunks) : { changes: 0, conflicts: 0 }),
    [model],
  );

  const activeHunks = useMemo(
    () =>
      model
        ? model.hunks.filter((h) => h.leftState === 'pending' || h.rightState === 'pending')
        : [],
    [model],
  );

  const conflictHunks = useMemo(
    () => activeHunks.filter((h) => h.kind === 'conflict'),
    [activeHunks],
  );

  const anchors = useMemo(() => {
    if (!model) return [];
    return buildScrollAnchors(
      model.hunks,
      model.leftLines.length,
      model.resultLines.length,
      model.rightLines.length,
    );
  }, [model]);

  const overviewTicks = useMemo(
    () => (model ? computeOverviewTicks(model.hunks, model.resultLines.length) : []),
    [model],
  );

  // Compute SVG bridge geometries synced via requestAnimationFrame
  const recomputeGeometries = useCallback(() => {
    const cur = uiStateRef.current;
    if (!cur || !leftPaneRef.current || !centerPaneRef.current || !rightPaneRef.current) {
      return;
    }
    const h = centerPaneRef.current.getViewportHeight() || bodyRef.current?.clientHeight || 400;
    setBridgeHeight(h);

    const nextLeft: BridgeGeometry[] = [];
    const nextRight: BridgeGeometry[] = [];

    for (const hunk of cur.model.hunks) {
      if (hunk.leftState === 'pending') {
        const src = leftPaneRef.current.getLinePixelRange(hunk.leftStart, hunk.leftEnd);
        const ctr = centerPaneRef.current.getLinePixelRange(
          hunk.resultStart,
          hunk.resultEnd,
        );
        nextLeft.push({
          hunk,
          sourceTop: src.top,
          sourceBottom: src.bottom,
          centerTop: ctr.top,
          centerBottom: ctr.bottom,
        });
      }
      if (hunk.rightState === 'pending') {
        const src = rightPaneRef.current.getLinePixelRange(hunk.rightStart, hunk.rightEnd);
        const ctr = centerPaneRef.current.getLinePixelRange(
          hunk.resultStart,
          hunk.resultEnd,
        );
        nextRight.push({
          hunk,
          sourceTop: src.top,
          sourceBottom: src.bottom,
          centerTop: ctr.top,
          centerBottom: ctr.bottom,
        });
      }
    }

    setLeftGeoms(nextLeft);
    setRightGeoms(nextRight);
  }, []);

  const scheduleGeometrySync = useCallback(() => {
    if (rafGeomRef.current !== null) {
      cancelAnimationFrame(rafGeomRef.current);
    }
    rafGeomRef.current = requestAnimationFrame(() => {
      rafGeomRef.current = null;
      recomputeGeometries();
    });
  }, [recomputeGeometries]);

  // Re-measure whenever model, layout, or wrap settings change
  useEffect(() => {
    scheduleGeometrySync();
    const t = setTimeout(scheduleGeometrySync, 60);
    return () => clearTimeout(t);
  }, [uiState, softWrap, showLineNumbers, activeHunkId, scheduleGeometrySync]);

  // ResizeObserver for window/panel splits
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      scheduleGeometrySync();
      forceTick();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [scheduleGeometrySync]);

  const handlePaneScroll = useCallback(
    (source: PaneSide) => {
      if (syncScroll && (!scrollLockRef.current || scrollLockRef.current === source)) {
        scrollLockRef.current = source;
        if (scrollUnlockTimerRef.current) {
          clearTimeout(scrollUnlockTimerRef.current);
        }
        scrollUnlockTimerRef.current = setTimeout(() => {
          scrollLockRef.current = null;
        }, 60);

        const sourcePane =
          source === 'left'
            ? leftPaneRef.current
            : source === 'center'
              ? centerPaneRef.current
              : rightPaneRef.current;
        if (sourcePane && anchors.length > 0) {
          const topLine = sourcePane.getTopVisibleLine();
          if (source !== 'left') {
            leftPaneRef.current?.scrollToLine(
              mapLineBetweenPanes(anchors, source, 'left', topLine),
              'top',
            );
          }
          if (source !== 'center') {
            centerPaneRef.current?.scrollToLine(
              mapLineBetweenPanes(anchors, source, 'center', topLine),
              'top',
            );
          }
          if (source !== 'right') {
            rightPaneRef.current?.scrollToLine(
              mapLineBetweenPanes(anchors, source, 'right', topLine),
              'top',
            );
          }
        }
      }
      scheduleGeometrySync();
    },
    [syncScroll, anchors, scheduleGeometrySync],
  );

  const jumpToHunk = useCallback(
    (hunkId: string) => {
      const target = model?.hunks.find((h) => h.id === hunkId);
      if (!target) return;
      setActiveHunkId(target.id);
      scrollLockRef.current = 'center';
      centerPaneRef.current?.scrollToLine(target.resultStart, 'center');
      leftPaneRef.current?.scrollToLine(target.leftStart, 'center');
      rightPaneRef.current?.scrollToLine(target.rightStart, 'center');
      setTimeout(() => {
        scrollLockRef.current = null;
        scheduleGeometrySync();
      }, 60);
    },
    [model, scheduleGeometrySync],
  );

  const navigateList = useCallback(
    (list: typeof activeHunks, dir: 1 | -1) => {
      if (list.length === 0) return;
      const idx = list.findIndex((h) => h.id === activeHunkId);
      const nextIdx =
        idx < 0
          ? dir === 1
            ? 0
            : list.length - 1
          : (idx + dir + list.length) % list.length;
      jumpToHunk(list[nextIdx].id);
    },
    [activeHunkId, jumpToHunk],
  );

  // Global keyboard shortcuts (Cmd+Z / Cmd+Shift+Z / Ctrl+Y, Alt+Up/Down, F7/Shift+F7, Cmd+S)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const insideInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      const insideCm = Boolean(target?.closest('.cm-content'));

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        flushDraftNow();
      } else if (
        !insideInput &&
        !insideCm &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'z'
      ) {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
      } else if (
        !insideInput &&
        !insideCm &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'y'
      ) {
        e.preventDefault();
        dispatch({ type: 'redo' });
      } else if (e.altKey && e.key === 'ArrowDown') {
        e.preventDefault();
        navigateList(e.shiftKey ? conflictHunks : activeHunks, 1);
      } else if (e.altKey && e.key === 'ArrowUp') {
        e.preventDefault();
        navigateList(e.shiftKey ? conflictHunks : activeHunks, -1);
      } else if (e.key === 'F7') {
        e.preventDefault();
        navigateList(activeHunks, e.shiftKey ? -1 : 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeHunks, conflictHunks, dispatch, flushDraftNow, navigateList]);

  // Clean up timers & rAF handles on unmount
  useEffect(() => {
    return () => {
      if (scrollUnlockTimerRef.current) clearTimeout(scrollUnlockTimerRef.current);
      if (rafGeomRef.current !== null) cancelAnimationFrame(rafGeomRef.current);
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    };
  }, []);

  // Build diff highlight arrays per pane
  const leftHighlights = useMemo<DiffHighlightRange[]>(() => {
    if (!model) return [];
    return model.hunks
      .filter((h) => h.leftState === 'pending')
      .map((h) => ({
        startLine: h.leftStart,
        endLine: h.leftEnd,
        changeType: h.changeType,
        isActive: h.id === activeHunkId,
        inlineRanges: h.leftInline,
      }));
  }, [model, activeHunkId]);

  const centerHighlights = useMemo<DiffHighlightRange[]>(() => {
    if (!model) return [];
    return model.hunks
      .filter((h) => h.leftState === 'pending' || h.rightState === 'pending')
      .map((h) => ({
        startLine: h.resultStart,
        endLine: h.resultEnd,
        changeType: h.changeType,
        isActive: h.id === activeHunkId,
      }));
  }, [model, activeHunkId]);

  const rightHighlights = useMemo<DiffHighlightRange[]>(() => {
    if (!model) return [];
    return model.hunks
      .filter((h) => h.rightState === 'pending')
      .map((h) => ({
        startLine: h.rightStart,
        endLine: h.rightEnd,
        changeType: h.changeType,
        isActive: h.id === activeHunkId,
        inlineRanges: h.rightInline,
      }));
  }, [model, activeHunkId]);

  const leftTextJoined = useMemo(
    () => (model ? model.leftLines.join('\n') : ''),
    [model],
  );
  const centerTextJoined = useMemo(
    () => (model ? model.resultLines.join('\n') : ''),
    [model],
  );
  const rightTextJoined = useMemo(
    () => (model ? model.rightLines.join('\n') : ''),
    [model],
  );

  const performApplyChanges = () => {
    if (!uiState) return;
    const content = joinLines(
      uiState.model.resultLines,
      uiState.model.hasTrailingNewline,
    );
    postMessage({
      type: 'merge:applyChanges',
      repoPath: uiState.payload.repoPath,
      filePath: uiState.payload.relativePath,
      content,
      eol: uiState.resultEol,
    });
  };

  const handleClickApplyChanges = () => {
    if (!uiState) return;
    if (remaining.conflicts > 0) {
      setModal({ kind: 'applyWithConflicts', conflicts: remaining.conflicts });
      return;
    }
    if (remaining.changes > 0) {
      setModal({ kind: 'applyWithPendingChanges', changes: remaining.changes });
      return;
    }
    performApplyChanges();
  };

  const handleSaveAndClose = () => {
    if (!uiState) return;
    const content = joinLines(
      uiState.model.resultLines,
      uiState.model.hasTrailingNewline,
    );
    postMessage({
      type: 'merge:saveAndClose',
      repoPath: uiState.payload.repoPath,
      filePath: uiState.payload.relativePath,
      content,
      eol: uiState.resultEol,
      hunks: uiState.model.hunks,
    });
  };

  const handleWhitespaceSelect = (mode: WhitespaceMode) => {
    setSettingsOpen(false);
    if (!uiState || mode === uiState.model.whitespaceMode) return;
    if (uiState.hasDivergedFromBase) {
      setModal({ kind: 'whitespaceReset', mode });
    } else {
      dispatch({ type: 'changeWhitespaceMode', mode });
    }
  };

  if (!uiState || !model || !payload) {
    return <div className="merge-loading">Loading 3-way merge revisions...</div>;
  }

  // Binary fallback view if opened directly
  if (payload.isBinary) {
    return (
      <div className="merge-root">
        <div className="merge-titlebar">Merge Revisions for {payload.filePath}</div>
        <div className="merge-loading" style={{ flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, color: 'var(--text-bright)' }}>
            Binary conflict detected for <strong>{payload.relativePath}</strong>
          </p>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>
            Yours ({payload.yoursLabel}):{' '}
            {payload.binaryMeta?.yoursSize != null
              ? `${payload.binaryMeta.yoursSize} bytes`
              : 'Deleted'}{' '}
            | Theirs ({payload.theirsLabel}):{' '}
            {payload.binaryMeta?.theirsSize != null
              ? `${payload.binaryMeta.theirsSize} bytes`
              : 'Deleted'}
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="jb-btn jb-btn-primary"
              onClick={() =>
                postMessage({
                  type: 'merge:acceptWholeSide',
                  repoPath: payload.repoPath,
                  filePath: payload.relativePath,
                  side: 'yours',
                })
              }
            >
              Accept Left ({payload.yoursLabel})
            </button>
            <button
              type="button"
              className="jb-btn"
              onClick={() =>
                postMessage({
                  type: 'merge:acceptWholeSide',
                  repoPath: payload.repoPath,
                  filePath: payload.relativePath,
                  side: 'theirs',
                })
              }
            >
              Accept Right ({payload.theirsLabel})
            </button>
            <button
              type="button"
              className="jb-btn"
              onClick={() => postMessage({ type: 'merge:close' })}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    );
  }

  const hasDeleteConflict =
    payload.unmergedCode === 'UD' ||
    payload.unmergedCode === 'DU' ||
    payload.unmergedCode === 'DD';

  const hasNonConflictingLeft = model.hunks.some(
    (h) => (h.kind === 'left-only' || h.kind === 'both-same') && h.leftState === 'pending',
  );
  const hasNonConflictingRight = model.hunks.some(
    (h) => (h.kind === 'right-only' || h.kind === 'both-same') && h.rightState === 'pending',
  );

  const activeDetails: CommitDetails | undefined =
    detailsSide === 'yours'
      ? payload.yoursDetails
      : detailsSide === 'theirs'
        ? payload.theirsDetails
        : undefined;

  const modalConfig = ((): {
    title: string;
    message: React.ReactNode;
    actions: ConfirmDialogAction[];
  } | null => {
    if (!modal) return null;
    switch (modal.kind) {
      case 'applyWithConflicts':
        return {
          title: 'Unresolved Conflicts',
          message: `There ${modal.conflicts === 1 ? 'is' : 'are'} still ${modal.conflicts} unresolved conflict${modal.conflicts === 1 ? '' : 's'}. Apply current result and mark the file resolved anyway?`,
          actions: [
            { id: '__cancel__', label: 'Cancel', autoFocus: true },
            { id: 'confirm', label: 'Apply Anyway', variant: 'danger' },
          ],
        };
      case 'applyWithPendingChanges':
        return {
          title: 'Unprocessed Changes',
          message: `There ${modal.changes === 1 ? 'is' : 'are'} ${modal.changes} unprocessed non-conflicting change${modal.changes === 1 ? '' : 's'}. Save and apply current Result as-is, or apply all non-conflicting changes first?`,
          actions: [
            { id: '__cancel__', label: 'Cancel', autoFocus: true },
            { id: 'applyAllAndSave', label: 'Apply Non-Conflicting & Save', variant: 'primary' },
            { id: 'confirm', label: 'Save As-Is', variant: 'default' },
          ],
        };
      case 'acceptWholeSide':
        return {
          title: `Accept ${modal.side === 'left' ? 'Left' : 'Right'}`,
          message: `Replace the entire Result pane with ${modal.side === 'left' ? payload.yoursLabel : payload.theirsLabel}? Your current edits in Result will be overwritten (you can still Undo).`,
          actions: [
            { id: '__cancel__', label: 'Cancel', autoFocus: true },
            {
              id: 'confirm',
              label: `Accept ${modal.side === 'left' ? 'Left' : 'Right'}`,
              variant: 'primary',
            },
          ],
        };
      case 'whitespaceReset':
        return {
          title: 'Change Whitespace Mode',
          message:
            'Center Result already has edits or applied changes. Switching Ignore Whitespace requires resetting Result to Base and recomputing diffs. Continue?',
          actions: [
            { id: '__cancel__', label: 'Cancel', autoFocus: true },
            { id: 'confirm', label: 'Reset to Base & Re-diff', variant: 'danger' },
          ],
        };
      case 'resetToBase':
        return {
          title: 'Reset Result to Base',
          message: 'Reset all edits and applied hunks back to the original Base version?',
          actions: [
            { id: '__cancel__', label: 'Cancel', autoFocus: true },
            { id: 'confirm', label: 'Reset to Base', variant: 'danger' },
          ],
        };
      case 'deleteFile':
        return {
          title: 'Delete Conflicted File',
          message: `Remove ${payload.relativePath} via git rm and mark the conflict resolved?`,
          actions: [
            { id: '__cancel__', label: 'Cancel', autoFocus: true },
            { id: 'confirm', label: 'Delete File', variant: 'danger' },
          ],
        };
    }
  })();

  return (
    <div className="merge-root">
      <div className="merge-titlebar" title={payload.filePath}>
        Merge Revisions for {payload.filePath}
      </div>

      {/* Top Toolbar */}
      <div className="merge-toolbar" role="toolbar" aria-label="Merge revisions controls">
        <div className="merge-toolbar-group" role="group" aria-label="Navigation and apply">
          <button
            type="button"
            className="jb-icon-btn"
            title="Previous Change (Shift+F7 / Alt+Up)"
            aria-label="Previous Change"
            disabled={activeHunks.length === 0}
            onClick={() => navigateList(activeHunks, -1)}
          >
            <ArrowUpIcon />
          </button>
          <button
            type="button"
            className="jb-icon-btn"
            title="Next Change (F7 / Alt+Down)"
            aria-label="Next Change"
            disabled={activeHunks.length === 0}
            onClick={() => navigateList(activeHunks, 1)}
          >
            <ArrowDownIcon />
          </button>
          <button
            type="button"
            className="jb-icon-btn"
            title="Previous Conflict (Alt+Shift+Up)"
            aria-label="Previous Conflict"
            disabled={conflictHunks.length === 0}
            onClick={() => navigateList(conflictHunks, -1)}
          >
            <ArrowUpIcon size={12} />
            <span style={{ color: '#f75464', fontWeight: 700, fontSize: 11 }}>×</span>
          </button>
          <button
            type="button"
            className="jb-icon-btn"
            title="Next Conflict (Alt+Shift+Down)"
            aria-label="Next Conflict"
            disabled={conflictHunks.length === 0}
            onClick={() => navigateList(conflictHunks, 1)}
          >
            <ArrowDownIcon size={12} />
            <span style={{ color: '#f75464', fontWeight: 700, fontSize: 11 }}>×</span>
          </button>

          <span className="merge-toolbar-sep" role="separator" aria-orientation="vertical" />

          <span className="merge-toolbar-label">Apply non-conflicting changes:</span>
          <button
            type="button"
            className="merge-apply-btn"
            disabled={!hasNonConflictingLeft}
            onClick={() => dispatch({ type: 'applyNonConflicting', scope: 'left' })}
          >
            <DoubleChevronRightIcon size={11} />
            <span>Left</span>
          </button>
          <button
            type="button"
            className="merge-apply-btn"
            disabled={!hasNonConflictingLeft && !hasNonConflictingRight}
            onClick={() => dispatch({ type: 'applyNonConflicting', scope: 'all' })}
          >
            <DoubleChevronRightIcon size={10} />
            <DoubleChevronLeftIcon size={10} />
            <span>All</span>
          </button>
          <button
            type="button"
            className="merge-apply-btn"
            disabled={!hasNonConflictingRight}
            onClick={() => dispatch({ type: 'applyNonConflicting', scope: 'right' })}
          >
            <DoubleChevronLeftIcon size={11} />
            <span>Right</span>
          </button>

          <span className="merge-toolbar-sep" role="separator" aria-orientation="vertical" />

          <button
            type="button"
            className="jb-icon-btn"
            title="Resolve Simple Conflicts"
            aria-label="Resolve Simple Conflicts"
            disabled={remaining.changes === 0}
            onClick={() => dispatch({ type: 'resolveSimple' })}
          >
            <MagicWandIcon />
          </button>
          <button
            type="button"
            className="jb-icon-btn"
            title="Undo (Cmd+Z)"
            aria-label="Undo"
            disabled={!uiState.canUndo}
            onClick={() => dispatch({ type: 'undo' })}
          >
            <UndoIcon />
          </button>
          <button
            type="button"
            className="jb-icon-btn"
            title="Reset Result to Base"
            aria-label="Reset Result to Base"
            disabled={!uiState.hasDivergedFromBase}
            onClick={() => setModal({ kind: 'resetToBase' })}
          >
            <span style={{ fontSize: 11.5 }}>Reset</span>
          </button>
        </div>

        <div className="merge-toolbar-group" role="group" aria-label="Status and settings">
          <span className="merge-counter" role="status">
            {remaining.changes} {remaining.changes === 1 ? 'change' : 'changes'},{' '}
            {remaining.conflicts === 0 ? (
              'No conflicts'
            ) : (
              <span className="merge-counter-conflict">
                {remaining.conflicts}{' '}
                {remaining.conflicts === 1 ? 'conflict' : 'conflicts'}
              </span>
            )}
          </span>

          <div className="merge-popover-anchor" ref={settingsRef}>
            <button
              type="button"
              className="jb-icon-btn"
              title="Merge Settings"
              aria-label="Merge Settings"
              aria-haspopup="menu"
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen((v) => !v)}
            >
              <GearIcon />
            </button>
            {settingsOpen && (
              <div className="merge-popover" role="menu" aria-label="Merge settings">
                <div className="merge-popover-section">Ignore Whitespace</div>
                {(
                  [
                    ['none', 'Do not ignore'],
                    ['trim', 'Trim whitespace'],
                    ['ignore-all', 'Ignore all whitespace'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    role="menuitemradio"
                    aria-checked={model.whitespaceMode === mode}
                    className="merge-popover-item"
                    onClick={() => handleWhitespaceSelect(mode)}
                  >
                    <span>{label}</span>
                    <span>{model.whitespaceMode === mode ? '✓' : ''}</span>
                  </button>
                ))}
                <div className="merge-popover-divider" />
                <div className="merge-popover-section">Display</div>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={showLineNumbers}
                  className="merge-popover-item"
                  onClick={() => setShowLineNumbers((v) => !v)}
                >
                  <span>Show Line Numbers</span>
                  <span>{showLineNumbers ? '✓' : ''}</span>
                </button>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={softWrap}
                  className="merge-popover-item"
                  onClick={() => setSoftWrap((v) => !v)}
                >
                  <span>Soft Wraps</span>
                  <span>{softWrap ? '✓' : ''}</span>
                </button>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={syncScroll}
                  className="merge-popover-item"
                  onClick={() => setSyncScroll((v) => !v)}
                >
                  <span>Synchronize Scrolling</span>
                  <span>{syncScroll ? '✓' : ''}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3-Column Header Bar */}
      <div className="merge-col-headers">
        <div className="merge-pane-header">
          <div className="merge-pane-header-left">
            <LockIcon />
            <span>
              Changes from <strong>{payload.yoursLabel}</strong>
            </span>
          </div>
          <div className="merge-pane-header-right">
            <button
              type="button"
              className="merge-details-link"
              onClick={() => {
                setDetailsSide((s) => (s === 'yours' ? null : 'yours'));
                if (!payload.yoursDetails) {
                  postMessage({
                    type: 'merge:requestDetails',
                    repoPath: payload.repoPath,
                    filePath: payload.relativePath,
                  });
                }
              }}
            >
              Show Details
            </button>
            <span
              className={`merge-eol-badge${payload.yoursEol !== uiState.resultEol ? ' mismatch' : ''}`}
              title={`Yours line endings: ${payload.yoursEol}`}
            >
              {payload.yoursEol}
            </span>
          </div>
        </div>

        <div />

        <div className="merge-pane-header merge-pane-header-center">
          <div className="merge-pane-header-left">
            <strong>Result</strong>
            <span style={{ color: 'var(--text-secondary)' }}>{payload.relativePath}</span>
          </div>
          <div className="merge-pane-header-right">
            {payload.encoding.encoding !== 'utf8' || payload.encoding.bom ? (
              <span
                style={{ fontSize: 11, color: 'var(--text-secondary)' }}
                title="Preserved file encoding"
              >
                {payload.encoding.encoding.toUpperCase()}
                {payload.encoding.bom ? '+BOM' : ''}
              </span>
            ) : null}
            <button
              type="button"
              className="merge-eol-badge clickable"
              title="Click to toggle Result line separator (LF / CRLF)"
              onClick={() =>
                dispatch({
                  type: 'setEol',
                  eol: uiState.resultEol === 'LF' ? 'CRLF' : 'LF',
                })
              }
            >
              {uiState.resultEol}
            </button>
          </div>
        </div>

        <div />

        <div className="merge-pane-header">
          <div className="merge-pane-header-left">
            <LockIcon />
            <span>
              Changes from <strong>{payload.theirsLabel}</strong>
            </span>
          </div>
          <div className="merge-pane-header-right">
            <button
              type="button"
              className="merge-details-link"
              onClick={() => {
                setDetailsSide((s) => (s === 'theirs' ? null : 'theirs'));
                if (!payload.theirsDetails) {
                  postMessage({
                    type: 'merge:requestDetails',
                    repoPath: payload.repoPath,
                    filePath: payload.relativePath,
                  });
                }
              }}
            >
              Show Details
            </button>
            <span
              className={`merge-eol-badge${payload.theirsEol !== uiState.resultEol ? ' mismatch' : ''}`}
              title={`Theirs line endings: ${payload.theirsEol}`}
            >
              {payload.theirsEol}
            </span>
          </div>
        </div>
      </div>

      {/* Optional Commit Details Strip */}
      {detailsSide && (
        <div className="merge-details-bar">
          {activeDetails ? (
            <>
              <span>
                <strong>{activeDetails.refLabel}</strong> ({activeDetails.shortOid})
              </span>
              <span>Author: {activeDetails.author}</span>
              <span>Date: {activeDetails.date}</span>
              <span>Message: {activeDetails.subject}</span>
            </>
          ) : (
            <span>Loading commit details...</span>
          )}
          <button
            type="button"
            className="jb-icon-btn"
            style={{ marginLeft: 'auto' }}
            aria-label="Hide details"
            onClick={() => setDetailsSide(null)}
          >
            ×
          </button>
        </div>
      )}

      {hasDeleteConflict && (
        <div className="merge-deleted-banner">
          Modify/Delete conflict ({payload.unmergedCode}): one side deleted this file. Edit Result and click{' '}
          <strong>Apply Changes</strong> to keep the file, or click <strong>Delete File</strong> to remove it via git rm.
        </div>
      )}

      {payload.usedMarkerFallback && (
        <div className="merge-deleted-banner" style={{ background: '#3b2f1d', borderColor: '#9e7332', color: '#f3d19c' }}>
          Git index stages were unavailable; reconstructed 3-way view from working-tree conflict markers.
        </div>
      )}

      {/* Main 3-Pane Body with Live SVG Bezier Connectors & Overview Ruler */}
      <div className="merge-body" ref={bodyRef}>
        <CodePane
          ref={leftPaneRef}
          paneClassName="merge-pane-left"
          filePath={payload.relativePath}
          text={leftTextJoined}
          docVersion={1}
          readOnly={true}
          showLineNumbers={showLineNumbers}
          softWrap={softWrap}
          highlights={leftHighlights}
          onScroll={() => handlePaneScroll('left')}
        />

        <ConnectorOverlay
          side="left"
          width={BRIDGE_WIDTH}
          height={bridgeHeight}
          geometries={leftGeoms}
          activeHunkId={activeHunkId}
          onApply={(id, side) => dispatch({ type: 'applyHunk', hunkId: id, side })}
          onIgnore={(id, side) => dispatch({ type: 'ignoreHunk', hunkId: id, side })}
          onMarkResolved={(id) => dispatch({ type: 'markHunkResolved', hunkId: id })}
        />

        <CodePane
          ref={centerPaneRef}
          paneClassName="merge-pane-center"
          filePath={payload.relativePath}
          text={centerTextJoined}
          docVersion={uiState.docVersion}
          readOnly={false}
          showLineNumbers={showLineNumbers}
          softWrap={softWrap}
          highlights={centerHighlights}
          onScroll={() => handlePaneScroll('center')}
          onManualEdit={(nextResultLines, editFromLine, editOldEndLine, editNewEndLine) =>
            dispatch({
              type: 'manualEdit',
              nextResultLines,
              editFromLine,
              editOldEndLine,
              editNewEndLine,
            })
          }
          onUndoShortcut={() => dispatch({ type: 'undo' })}
          onRedoShortcut={() => dispatch({ type: 'redo' })}
          onSaveShortcut={flushDraftNow}
        />

        <OverviewRuler ticks={overviewTicks} onJumpToHunk={jumpToHunk} />

        <ConnectorOverlay
          side="right"
          width={BRIDGE_WIDTH}
          height={bridgeHeight}
          geometries={rightGeoms}
          activeHunkId={activeHunkId}
          onApply={(id, side) => dispatch({ type: 'applyHunk', hunkId: id, side })}
          onIgnore={(id, side) => dispatch({ type: 'ignoreHunk', hunkId: id, side })}
          onMarkResolved={(id) => dispatch({ type: 'markHunkResolved', hunkId: id })}
        />

        <CodePane
          ref={rightPaneRef}
          paneClassName="merge-pane-right"
          filePath={payload.relativePath}
          text={rightTextJoined}
          docVersion={1}
          readOnly={true}
          showLineNumbers={showLineNumbers}
          softWrap={softWrap}
          highlights={rightHighlights}
          onScroll={() => handlePaneScroll('right')}
        />
      </div>

      {/* Bottom Action Bar */}
      <div className="merge-footer">
        <div className="merge-footer-group">
          <button
            type="button"
            className="jb-btn"
            onClick={() =>
              uiState.hasDivergedFromBase
                ? setModal({ kind: 'acceptWholeSide', side: 'left' })
                : dispatch({ type: 'acceptWholeSide', side: 'left' })
            }
          >
            Accept Left
          </button>
          <button
            type="button"
            className="jb-btn"
            onClick={() =>
              uiState.hasDivergedFromBase
                ? setModal({ kind: 'acceptWholeSide', side: 'right' })
                : dispatch({ type: 'acceptWholeSide', side: 'right' })
            }
          >
            Accept Right
          </button>
        </div>

        <div className="merge-footer-group">
          {hasDeleteConflict && (
            <button
              type="button"
              className="jb-btn jb-btn-danger"
              onClick={() => setModal({ kind: 'deleteFile' })}
            >
              Delete File
            </button>
          )}
          <button type="button" className="jb-btn" onClick={handleSaveAndClose}>
            Save and Close
          </button>
          <button
            type="button"
            className="jb-btn jb-btn-primary"
            onClick={handleClickApplyChanges}
          >
            Apply Changes
          </button>
        </div>
      </div>

      {toast && (
        <div className={`jb-toast jb-toast-${toast.level} merge-toast-float`} role="status">
          <span>{toast.message}</span>
          <button
            type="button"
            className="jb-icon-btn"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
          >
            ×
          </button>
        </div>
      )}

      {/* Confirmation Dialog */}
      <ConfirmDialog
        open={modalConfig !== null}
        title={modalConfig?.title ?? ''}
        message={modalConfig?.message ?? ''}
        actions={modalConfig?.actions ?? []}
        onCancel={() => setModal(null)}
        onAction={(actionId) => {
          const curModal = modal;
          setModal(null);
          if (!curModal) return;
          if (curModal.kind === 'applyWithConflicts' && actionId === 'confirm') {
            performApplyChanges();
          } else if (curModal.kind === 'applyWithPendingChanges') {
            if (actionId === 'confirm') {
              performApplyChanges();
            } else if (actionId === 'applyAllAndSave') {
              const nextState = mergeReducer(uiState, {
                type: 'applyNonConflicting',
                scope: 'all',
              });
              setUiState(nextState);
              const content = joinLines(
                nextState.model.resultLines,
                nextState.model.hasTrailingNewline,
              );
              postMessage({
                type: 'merge:applyChanges',
                repoPath: nextState.payload.repoPath,
                filePath: nextState.payload.relativePath,
                content,
                eol: nextState.resultEol,
              });
            }
          } else if (curModal.kind === 'acceptWholeSide' && actionId === 'confirm') {
            dispatch({ type: 'acceptWholeSide', side: curModal.side });
          } else if (curModal.kind === 'whitespaceReset' && actionId === 'confirm') {
            dispatch({
              type: 'changeWhitespaceMode',
              mode: curModal.mode,
              confirmReset: true,
            });
          } else if (curModal.kind === 'resetToBase' && actionId === 'confirm') {
            dispatch({ type: 'resetToBase' });
          } else if (curModal.kind === 'deleteFile' && actionId === 'confirm') {
            postMessage({
              type: 'merge:deleteFile',
              repoPath: payload.repoPath,
              filePath: payload.relativePath,
            });
          }
        }}
      />

      {/* External Disk Edit Checksum Mismatch Dialog */}
      <ConfirmDialog
        open={externalMismatch !== null}
        title="File Modified Externally"
        message={
          <span>
            <strong>{externalMismatch?.filePath}</strong> was modified on disk outside the
            merge editor after your last Save and Close. How would you like to proceed?
          </span>
        }
        actions={[
          { id: 'keepDisk', label: 'Keep Disk Edits', variant: 'primary', autoFocus: true },
          { id: 'restoreDraft', label: 'Restore Saved Draft', variant: 'default' },
          { id: 'resetBase', label: 'Reset to Base', variant: 'danger' },
        ]}
        onCancel={() => {
          setExternalMismatch(null);
          postMessage({
            type: 'merge:externalChangeChoice',
            repoPath: payload.repoPath,
            filePath: payload.relativePath,
            choice: 'keepDisk',
          });
        }}
        onAction={(choice) => {
          setExternalMismatch(null);
          if (choice === 'keepDisk' || choice === 'restoreDraft' || choice === 'resetBase') {
            postMessage({
              type: 'merge:externalChangeChoice',
              repoPath: payload.repoPath,
              filePath: payload.relativePath,
              choice,
            });
          }
        }}
      />
    </div>
  );
};
