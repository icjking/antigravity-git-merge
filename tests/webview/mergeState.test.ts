import { describe, it, expect } from 'vitest';
import type { MergeDocumentPayload } from '../../src/shared/types';
import {
  createInitialMergeState,
  mergeReducer,
} from '../../src/webview/merge/mergeState';

function makePayload(
  baseText: string,
  yoursText: string,
  theirsText: string,
  overrides: Partial<MergeDocumentPayload> = {},
): MergeDocumentPayload {
  return {
    repoPath: '/repo',
    filePath: '/repo/src/TaskDialog.vue',
    relativePath: 'src/TaskDialog.vue',
    operation: 'merge',
    yoursLabel: 'main',
    theirsLabel: 'feature/layout',
    baseText,
    yoursText,
    theirsText,
    initialResultText: baseText,
    yoursEol: 'CRLF',
    theirsEol: 'LF',
    resultEol: 'LF',
    encoding: { encoding: 'utf8', bom: false, isBinary: false },
    unmergedCode: 'UU',
    isBinary: false,
    isReopenResolved: false,
    ...overrides,
  };
}

describe('mergeState reducer', () => {
  it('supports hunk apply, undo, and redo restoring exact resultLines and hunk states', () => {
    const payload = makePayload(
      'a\nspan:8,\nc\n',
      'a\nspan:8,\nc\n',
      'a\ncolProps:{\n  span:8\n},\nc\n',
    );
    const s0 = createInitialMergeState(payload);
    const hunkId = s0.model.hunks[0].id;

    const s1 = mergeReducer(s0, { type: 'applyHunk', hunkId, side: 'right' });
    expect(s1.model.resultLines).toEqual(['a', 'colProps:{', '  span:8', '},', 'c']);
    expect(s1.canUndo).toBe(true);
    expect(s1.hasDivergedFromBase).toBe(true);

    const s2 = mergeReducer(s1, { type: 'undo' });
    expect(s2.model.resultLines).toEqual(['a', 'span:8,', 'c']);
    expect(s2.model.hunks[0].rightState).toBe('pending');
    expect(s2.canRedo).toBe(true);

    const s3 = mergeReducer(s2, { type: 'redo' });
    expect(s3.model.resultLines).toEqual(['a', 'colProps:{', '  span:8', '},', 'c']);
    expect(s3.model.hunks[0].rightState).toBe('applied');
  });

  it('tracks manual multi-line Chinese edits and shifts downstream hunk coordinates cleanly', () => {
    const base = ['l0', 'l1', 'l2', 'span:12,', 'l4'].join('\n') + '\n';
    const right = ['l0', 'l1', 'l2', 'colProps: { span: 12 },', 'l4'].join('\n') + '\n';
    const s0 = createInitialMergeState(makePayload(base, base, right));
    expect(s0.model.hunks[0].resultStart).toBe(3);

    // User manually inserts 3 Chinese lines at line 1 in Center editor
    const editedLines = [
      'l0',
      'label: "任务名称",',
      'prop: "name1",',
      'placeholder: "路径",',
      'l1',
      'l2',
      'span:12,',
      'l4',
    ];
    const s1 = mergeReducer(s0, {
      type: 'manualEdit',
      nextResultLines: editedLines,
      editFromLine: 1,
      editOldEndLine: 1,
      editNewEndLine: 4,
    });
    expect(s1.hasDivergedFromBase).toBe(true);
    expect(s1.model.hunks[0].resultStart).toBe(6);
    expect(s1.model.hunks[0].resultEnd).toBe(7);

    // Applying the downstream right hunk replaces line 6 ("span:12,") accurately!
    const s2 = mergeReducer(s1, {
      type: 'applyHunk',
      hunkId: s1.model.hunks[0].id,
      side: 'right',
    });
    expect(s2.model.resultLines).toEqual([
      'l0',
      'label: "任务名称",',
      'prop: "name1",',
      'placeholder: "路径",',
      'l1',
      'l2',
      'colProps: { span: 12 },',
      'l4',
    ]);
  });

  it('guards Ignore Whitespace changes once edits exist unless confirmReset is true', () => {
    const base = '  a\nb\n';
    const left = '    a\nb\n';
    const right = '  a\nb_right\n';
    const s0 = createInitialMergeState(makePayload(base, left, right));
    expect(s0.model.hunks).toHaveLength(2);

    // Before edits: switching to 'trim' immediately recomputes hunks (only right change remains)
    const sTrim = mergeReducer(s0, { type: 'changeWhitespaceMode', mode: 'trim' });
    expect(sTrim.model.whitespaceMode).toBe('trim');
    expect(sTrim.model.hunks).toHaveLength(1);

    // After applying a hunk (hasDivergedFromBase === true): unconfirmed mode switch is a safe no-op
    const sEdited = mergeReducer(s0, {
      type: 'applyHunk',
      hunkId: s0.model.hunks[1].id,
      side: 'right',
    });
    const sBlocked = mergeReducer(sEdited, { type: 'changeWhitespaceMode', mode: 'trim' });
    expect(sBlocked.model.whitespaceMode).toBe('none');
    expect(sBlocked.model.resultLines).toEqual(['  a', 'b_right']);

    // With explicit confirmReset: resets to base and recomputes under new mode
    const sConfirmed = mergeReducer(sEdited, {
      type: 'changeWhitespaceMode',
      mode: 'trim',
      confirmReset: true,
    });
    expect(sConfirmed.model.whitespaceMode).toBe('trim');
    expect(sConfirmed.model.resultLines).toEqual(['  a', 'b']);
    expect(sConfirmed.model.hunks).toHaveLength(1);
    expect(sConfirmed.hasDivergedFromBase).toBe(false);
  });

  it('supports acceptWholeSide, markHunkResolved, and safe resolveSimple', () => {
    const base = 'a\nsep\nreal\n';
    const left = 'aL\nsep\nrealL\n';
    const right = 'a\nsep\nrealR\n';
    const s0 = createInitialMergeState(makePayload(base, left, right));

    const sSimple = mergeReducer(s0, { type: 'resolveSimple' });
    expect(sSimple.model.resultLines).toEqual(['aL', 'sep', 'real']);
    expect(sSimple.model.hunks[1].kind).toBe('conflict');
    expect(sSimple.model.hunks[1].leftState).toBe('pending');

    const sMarked = mergeReducer(sSimple, {
      type: 'markHunkResolved',
      hunkId: sSimple.model.hunks[1].id,
    });
    expect(sMarked.model.hunks[1].leftState).toBe('ignored');
    expect(sMarked.model.hunks[1].rightState).toBe('ignored');

    const sAcceptRight = mergeReducer(s0, { type: 'acceptWholeSide', side: 'right' });
    expect(sAcceptRight.model.resultLines).toEqual(['a', 'sep', 'realR']);
    expect(
      sAcceptRight.model.hunks.every(
        (h) => h.leftState !== 'pending' && h.rightState !== 'pending',
      ),
    ).toBe(true);
  });
});
