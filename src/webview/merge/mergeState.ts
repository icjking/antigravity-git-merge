import { splitLines } from '../../core/myersDiff';
import {
  applyAllNonConflicting,
  applyHunkSide,
  buildThreeWayModel,
  ignoreHunkSide,
  remapHunksAfterResultEdit,
  resolveSimpleConflicts,
  type ThreeWayModel,
} from '../../core/threeWayDiff';
import type {
  EolType,
  MergeDocumentPayload,
  MergeHunk,
  WhitespaceMode,
} from '../../shared/types';

interface HistorySnapshot {
  resultLines: string[];
  hunks: MergeHunk[];
  hasDivergedFromBase: boolean;
}

export interface MergeUiState {
  payload: MergeDocumentPayload;
  model: ThreeWayModel;
  resultEol: EolType;
  hasDivergedFromBase: boolean;
  undoStack: HistorySnapshot[];
  redoStack: HistorySnapshot[];
  canUndo: boolean;
  canRedo: boolean;
  docVersion: number;
}

export type MergeAction =
  | { type: 'init'; payload: MergeDocumentPayload }
  | { type: 'applyHunk'; hunkId: string; side: 'left' | 'right' }
  | { type: 'ignoreHunk'; hunkId: string; side: 'left' | 'right' }
  | { type: 'markHunkResolved'; hunkId: string }
  | { type: 'applyNonConflicting'; scope: 'left' | 'right' | 'all' }
  | { type: 'resolveSimple' }
  | {
      type: 'manualEdit';
      nextResultLines: string[];
      editFromLine: number;
      editOldEndLine: number;
      editNewEndLine: number;
    }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'resetToBase' }
  | { type: 'acceptWholeSide'; side: 'left' | 'right' }
  | { type: 'changeWhitespaceMode'; mode: WhitespaceMode; confirmReset?: boolean }
  | { type: 'setEol'; eol: EolType };

const MAX_HISTORY = 100;

function snapshotOf(state: MergeUiState): HistorySnapshot {
  return {
    resultLines: state.model.resultLines.slice(),
    hunks: state.model.hunks.map((h) => ({ ...h })),
    hasDivergedFromBase: state.hasDivergedFromBase,
  };
}

function pushHistory(
  state: MergeUiState,
  nextModel: ThreeWayModel,
  hasDiverged: boolean,
  bumpDocVersion: boolean,
): MergeUiState {
  const nextUndo = [...state.undoStack, snapshotOf(state)].slice(-MAX_HISTORY);
  return {
    ...state,
    model: nextModel,
    hasDivergedFromBase: hasDiverged,
    undoStack: nextUndo,
    redoStack: [],
    canUndo: nextUndo.length > 0,
    canRedo: false,
    docVersion: bumpDocVersion ? state.docVersion + 1 : state.docVersion,
  };
}

export function createInitialMergeState(
  payload: MergeDocumentPayload,
  whitespaceMode: WhitespaceMode = 'none',
): MergeUiState {
  const baseModel = buildThreeWayModel(
    payload.baseText,
    payload.yoursText,
    payload.theirsText,
    whitespaceMode,
  );

  let model = baseModel;
  let hasDivergedFromBase = false;

  if (payload.initialHunks && payload.initialHunks.length > 0) {
    model = {
      ...baseModel,
      resultLines: splitLines(payload.initialResultText),
      hunks: payload.initialHunks.map((h) => ({ ...h })),
    };
    hasDivergedFromBase = true;
  } else if (payload.initialResultText !== payload.baseText) {
    const resultLines = splitLines(payload.initialResultText);
    const markedHunks = payload.isReopenResolved
      ? baseModel.hunks.map((h) => ({
          ...h,
          leftState: 'ignored' as const,
          rightState: 'ignored' as const,
        }))
      : baseModel.hunks;
    model = {
      ...baseModel,
      resultLines,
      hunks: markedHunks,
    };
    hasDivergedFromBase = true;
  }

  return {
    payload,
    model,
    resultEol: payload.resultEol,
    hasDivergedFromBase,
    undoStack: [],
    redoStack: [],
    canUndo: false,
    canRedo: false,
    docVersion: 1,
  };
}

export function mergeReducer(state: MergeUiState, action: MergeAction): MergeUiState {
  switch (action.type) {
    case 'init':
      return createInitialMergeState(action.payload, state.model.whitespaceMode);

    case 'applyHunk': {
      const next = applyHunkSide(state.model, action.hunkId, action.side);
      if (next === state.model) {
        return state;
      }
      return pushHistory(state, next, true, true);
    }

    case 'ignoreHunk': {
      const next = ignoreHunkSide(state.model, action.hunkId, action.side);
      if (next === state.model) {
        return state;
      }
      return pushHistory(state, next, true, false);
    }

    case 'markHunkResolved': {
      const idx = state.model.hunks.findIndex((h) => h.id === action.hunkId);
      if (idx < 0) {
        return state;
      }
      const nextHunks = state.model.hunks.map((h, i) =>
        i === idx
          ? {
              ...h,
              leftState: h.leftState === 'pending' ? ('ignored' as const) : h.leftState,
              rightState: h.rightState === 'pending' ? ('ignored' as const) : h.rightState,
              manuallyEdited: false,
            }
          : h,
      );
      return pushHistory(state, { ...state.model, hunks: nextHunks }, true, false);
    }

    case 'applyNonConflicting': {
      const next = applyAllNonConflicting(state.model, action.scope);
      if (next === state.model) {
        return state;
      }
      return pushHistory(state, next, true, true);
    }

    case 'resolveSimple': {
      const { model: next, resolvedCount } = resolveSimpleConflicts(state.model);
      if (resolvedCount === 0) {
        return state;
      }
      return pushHistory(state, next, true, true);
    }

    case 'manualEdit': {
      const nextHunks = remapHunksAfterResultEdit(
        state.model.hunks,
        action.editFromLine,
        action.editOldEndLine,
        action.editNewEndLine,
      );
      const nextModel: ThreeWayModel = {
        ...state.model,
        resultLines: action.nextResultLines,
        hunks: nextHunks,
      };
      // Do not bump docVersion: CodeMirror already has the user's live edit buffer!
      return pushHistory(state, nextModel, true, false);
    }

    case 'undo': {
      if (state.undoStack.length === 0) {
        return state;
      }
      const prev = state.undoStack[state.undoStack.length - 1];
      const nextUndo = state.undoStack.slice(0, -1);
      const nextRedo = [...state.redoStack, snapshotOf(state)].slice(-MAX_HISTORY);
      return {
        ...state,
        model: {
          ...state.model,
          resultLines: prev.resultLines.slice(),
          hunks: prev.hunks.map((h) => ({ ...h })),
        },
        hasDivergedFromBase: prev.hasDivergedFromBase,
        undoStack: nextUndo,
        redoStack: nextRedo,
        canUndo: nextUndo.length > 0,
        canRedo: nextRedo.length > 0,
        docVersion: state.docVersion + 1,
      };
    }

    case 'redo': {
      if (state.redoStack.length === 0) {
        return state;
      }
      const nextSnap = state.redoStack[state.redoStack.length - 1];
      const nextRedo = state.redoStack.slice(0, -1);
      const nextUndo = [...state.undoStack, snapshotOf(state)].slice(-MAX_HISTORY);
      return {
        ...state,
        model: {
          ...state.model,
          resultLines: nextSnap.resultLines.slice(),
          hunks: nextSnap.hunks.map((h) => ({ ...h })),
        },
        hasDivergedFromBase: nextSnap.hasDivergedFromBase,
        undoStack: nextUndo,
        redoStack: nextRedo,
        canUndo: nextUndo.length > 0,
        canRedo: nextRedo.length > 0,
        docVersion: state.docVersion + 1,
      };
    }

    case 'resetToBase': {
      const rebuilt = buildThreeWayModel(
        state.payload.baseText,
        state.payload.yoursText,
        state.payload.theirsText,
        state.model.whitespaceMode,
      );
      return pushHistory(state, rebuilt, false, true);
    }

    case 'acceptWholeSide': {
      const chosenLines =
        action.side === 'left'
          ? state.model.leftLines.slice()
          : state.model.rightLines.slice();
      const resolvedHunks = state.model.hunks.map((h) => ({
        ...h,
        resultStart: action.side === 'left' ? h.leftStart : h.rightStart,
        resultEnd: action.side === 'left' ? h.leftEnd : h.rightEnd,
        leftState: action.side === 'left' ? ('applied' as const) : ('ignored' as const),
        rightState: action.side === 'right' ? ('applied' as const) : ('ignored' as const),
      }));
      return pushHistory(
        state,
        {
          ...state.model,
          resultLines: chosenLines,
          hunks: resolvedHunks,
        },
        true,
        true,
      );
    }

    case 'changeWhitespaceMode': {
      if (action.mode === state.model.whitespaceMode) {
        return state;
      }
      // Spec Section 5.4.1: If Center has diverged from Base, require explicit reset confirmation!
      if (state.hasDivergedFromBase && !action.confirmReset) {
        return state;
      }
      const rebuilt = buildThreeWayModel(
        state.payload.baseText,
        state.payload.yoursText,
        state.payload.theirsText,
        action.mode,
      );
      return {
        ...state,
        model: rebuilt,
        hasDivergedFromBase: false,
        undoStack: [],
        redoStack: [],
        canUndo: false,
        canRedo: false,
        docVersion: state.docVersion + 1,
      };
    }

    case 'setEol':
      return {
        ...state,
        resultEol: action.eol,
      };
  }
}
