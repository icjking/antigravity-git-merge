import { describe, it, expect } from 'vitest';
import {
  buildThreeWayModel,
  applyHunkSide,
  ignoreHunkSide,
  applyAllNonConflicting,
  resolveSimpleConflicts,
  countRemaining,
  remapHunksAfterResultEdit,
  parseConflictMarkersFallback,
  normalizeLineForWhitespace,
} from '../../src/core/threeWayDiff';

describe('threeWayDiff engine', () => {
  it('models Screenshot #2 scenario: two right-only modifications, zero conflicts', () => {
    const base = [
      '  {',
      '    prop: "name1",',
      '    span:8,',
      '    component: "el-input",',
      '  },',
      '  {',
      '    prop: "name2",',
      '    span:12,',
      '    component: "el-input",',
      '  },',
    ].join('\n') + '\n';

    const left = base;
    const right = [
      '  {',
      '    prop: "name1",',
      '    colProps:{',
      '      span:8',
      '    },',
      '    component: "el-input",',
      '  },',
      '  {',
      '    prop: "name2",',
      '    colProps:{',
      '      span:12',
      '    },',
      '    component: "el-input",',
      '  },',
    ].join('\n') + '\n';

    const model = buildThreeWayModel(base, left, right);
    expect(countRemaining(model.hunks)).toEqual({ changes: 2, conflicts: 0 });
    expect(model.hunks).toHaveLength(2);
    expect(model.hunks[0].kind).toBe('right-only');
    expect(model.hunks[0].changeType).toBe('modified');
    expect(model.hunks[1].kind).toBe('right-only');
    expect(model.hunks[1].changeType).toBe('modified');
  });

  it('classifies left-only, right-only, both-same, and real conflict hunks', () => {
    const base = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].join('\n') + '\n';
    const left = ['a_left', 'b', 'c', 'd_same', 'e', 'f_left', 'g'].join('\n') + '\n';
    const right = ['a', 'b', 'c_right', 'd_same', 'e', 'f_right', 'g'].join('\n') + '\n';

    const model = buildThreeWayModel(base, left, right);
    expect(model.hunks.map((h) => h.kind)).toEqual([
      'left-only',
      'right-only',
      'both-same',
      'conflict',
    ]);
    expect(countRemaining(model.hunks)).toEqual({ changes: 4, conflicts: 1 });
  });

  it('supports WebStorm bidirectional conflict stacking (left-then-right, right-then-left, left-then-ignore)', () => {
    const base = 'top\nv0\nbottom\n';
    const left = 'top\nvL\nbottom\n';
    const right = 'top\nvR\nbottom\n';

    const m0 = buildThreeWayModel(base, left, right);
    const id = m0.hunks[0].id;

    // Left then Right appends right after left
    const mL = applyHunkSide(m0, id, 'left');
    expect(mL.resultLines).toEqual(['top', 'vL', 'bottom']);
    expect(mL.hunks[0].leftState).toBe('applied');
    expect(mL.hunks[0].rightState).toBe('pending');
    expect(countRemaining(mL.hunks)).toEqual({ changes: 1, conflicts: 1 });

    const mLR = applyHunkSide(mL, id, 'right');
    expect(mLR.resultLines).toEqual(['top', 'vL', 'vR', 'bottom']);
    expect(mLR.hunks[0].leftState).toBe('applied');
    expect(mLR.hunks[0].rightState).toBe('applied');
    expect(countRemaining(mLR.hunks)).toEqual({ changes: 0, conflicts: 0 });

    // Right then Left appends left after right
    const mR = applyHunkSide(m0, id, 'right');
    const mRL = applyHunkSide(mR, id, 'left');
    expect(mRL.resultLines).toEqual(['top', 'vR', 'vL', 'bottom']);
    expect(countRemaining(mRL.hunks)).toEqual({ changes: 0, conflicts: 0 });

    // Left then Ignore Right keeps only left and resolves conflict
    const mLI = ignoreHunkSide(mL, id, 'right');
    expect(mLI.resultLines).toEqual(['top', 'vL', 'bottom']);
    expect(countRemaining(mLI.hunks)).toEqual({ changes: 0, conflicts: 0 });
  });

  it('shifts downstream hunk coordinates accurately on multi-line hunk apply and manual edits', () => {
    const base = ['l1', 'target1', 'l3', 'l4', 'target2', 'l6'].join('\n') + '\n';
    const left = [
      'l1',
      'ins1',
      'ins2',
      'ins3',
      'ins4',
      'ins5',
      'ins6',
      'l3',
      'l4',
      'target2',
      'l6',
    ].join('\n') + '\n';
    const right = ['l1', 'target1', 'l3', 'l4', 'right2', 'l6'].join('\n') + '\n';

    const m0 = buildThreeWayModel(base, left, right);
    expect(m0.hunks).toHaveLength(2);
    const m1 = applyHunkSide(m0, m0.hunks[0].id, 'left');
    // Hunk 0 replaced 1 line with 6 lines => delta +5
    expect(m1.hunks[1].resultStart).toBe(m0.hunks[1].resultStart + 5);
    expect(m1.hunks[1].resultEnd).toBe(m0.hunks[1].resultEnd + 5);

    const m2 = applyHunkSide(m1, m1.hunks[1].id, 'right');
    expect(m2.resultLines).toEqual([
      'l1',
      'ins1',
      'ins2',
      'ins3',
      'ins4',
      'ins5',
      'ins6',
      'l3',
      'l4',
      'right2',
      'l6',
    ]);

    // Manual edit inserting 3 Chinese lines above hunk 1
    const remapped = remapHunksAfterResultEdit(m0.hunks, 2, 2, 5);
    expect(remapped[0].resultStart).toBe(m0.hunks[0].resultStart);
    expect(remapped[1].resultStart).toBe(m0.hunks[1].resultStart + 3);
    expect(remapped[1].resultEnd).toBe(m0.hunks[1].resultEnd + 3);

    // Manual edit overlapping inside hunk 1 marks manuallyEdited
    const remappedOverlap = remapHunksAfterResultEdit(m0.hunks, 4, 5, 6);
    expect(remappedOverlap[1].manuallyEdited).toBe(true);
    expect(remappedOverlap[1].resultEnd).toBe(6);
  });

  it('applyAllNonConflicting applies only non-conflicting hunks by scope', () => {
    const base = ['a', 'x', 'b', 'y', 'c'].join('\n') + '\n';
    const left = ['aL', 'x', 'b', 'yL', 'c'].join('\n') + '\n';
    const right = ['a', 'x', 'bR', 'yR', 'c'].join('\n') + '\n';

    const m0 = buildThreeWayModel(base, left, right);
    const leftOnly = applyAllNonConflicting(m0, 'left');
    expect(leftOnly.resultLines).toEqual(['aL', 'x', 'b', 'y', 'c']);
    expect(countRemaining(leftOnly.hunks)).toEqual({ changes: 2, conflicts: 1 });

    const allNonConflict = applyAllNonConflicting(m0, 'all');
    expect(allNonConflict.resultLines).toEqual(['aL', 'x', 'bR', 'y', 'c']);
    expect(countRemaining(allNonConflict.hunks)).toEqual({ changes: 1, conflicts: 1 });
  });

  it('resolveSimpleConflicts safely resolves non-conflicting and whitespace conflicts while never auto-resolving real semantic conflicts', () => {
    const base = [
      'const a = 1;',
      'const keep = 0;',
      '  const indent = 1;',
      'const sep1 = 1;',
      'const same = 1;',
      'const sep2 = 2;',
      'const real = 1;',
    ].join('\n') + '\n';
    const left = [
      'const a = 2;',           // left-only
      'const keep = 0;',
      '    const indent = 1;',  // whitespace-only vs base
      'const sep1 = 1;',
      'const same =  99;',      // whitespace-equivalent to right
      'const sep2 = 2;',
      'const real = 100;',      // REAL semantic conflict
    ].join('\n') + '\n';
    const right = [
      'const a = 1;',
      'const keep = 0;',
      '  const indent = 42;',   // substantive edit while left only touched indent
      'const sep1 = 1;',
      'const same = 99;',       // whitespace-equivalent to left
      'const sep2 = 2;',
      'const real = 200;',      // REAL semantic conflict
    ].join('\n') + '\n';

    const m0 = buildThreeWayModel(base, left, right);
    const { model, resolvedCount, remainingConflicts } = resolveSimpleConflicts(m0);

    expect(resolvedCount).toBe(3);
    expect(remainingConflicts).toBe(1);
    expect(model.resultLines).toEqual([
      'const a = 2;',
      'const keep = 0;',
      '  const indent = 42;',
      'const sep1 = 1;',
      'const same =  99;',
      'const sep2 = 2;',
      'const real = 1;', // untouched base — real conflict preserved!
    ]);
  });

  it('handles mixed CRLF/LF without trailing newline and whitespace modes cleanly', () => {
    expect(normalizeLineForWhitespace('  a  b  ', 'trim')).toBe('a  b');
    expect(normalizeLineForWhitespace('  a  b  ', 'ignore-all')).toBe('ab');

    // Normalized LF inputs with no trailing newline
    const base = '  line1\n  line2';
    const left = '    line1\n  line2';
    const right = '  line1\n  line2';

    const strict = buildThreeWayModel(base, left, right, 'none');
    expect(strict.hunks).toHaveLength(1);
    expect(strict.hasTrailingNewline).toBe(false);

    const trimmed = buildThreeWayModel(base, left, right, 'trim');
    expect(trimmed.hunks).toHaveLength(0);
  });

  it('runs 22,000-line 3-way diff in <200ms and skips inline diff safely', () => {
    const baseLines = Array.from({ length: 22000 }, (_, i) => `row_${i}: ${i}`);
    const leftLines = baseLines.slice();
    const rightLines = baseLines.slice();
    leftLines[500] = 'row_500: left';
    rightLines[18000] = 'row_18000: right';

    const start = performance.now();
    const model = buildThreeWayModel(
      baseLines.join('\n') + '\n',
      leftLines.join('\n') + '\n',
      rightLines.join('\n') + '\n',
    );
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThan(200);
    expect(model.hunks).toHaveLength(2);
    expect(model.hunks[0].leftInline).toBeUndefined();
    expect(model.hunks[1].rightInline).toBeUndefined();
  });

  it('parses standard 2-way and diff3 working-tree conflict markers as fallback', () => {
    const twoWay = [
      'header',
      '<<<<<<< HEAD',
      'oursLine',
      '=======',
      'theirsLine',
      '>>>>>>> feature',
      'footer',
      '',
    ].join('\n');

    const p2 = parseConflictMarkersFallback(twoWay);
    expect(p2.foundMarkers).toBe(true);
    expect(p2.leftText).toBe('header\noursLine\nfooter\n');
    expect(p2.rightText).toBe('header\ntheirsLine\nfooter\n');
    expect(p2.baseText).toBe('header\nfooter\n');

    const diff3 = [
      'header',
      '<<<<<<< HEAD',
      'oursLine',
      '||||||| base',
      'baseLine',
      '=======',
      'theirsLine',
      '>>>>>>> feature',
      'footer',
      '',
    ].join('\n');

    const p3 = parseConflictMarkersFallback(diff3);
    expect(p3.foundMarkers).toBe(true);
    expect(p3.baseText).toBe('header\nbaseLine\nfooter\n');
    expect(p3.leftText).toBe('header\noursLine\nfooter\n');
    expect(p3.rightText).toBe('header\ntheirsLine\nfooter\n');
  });

  it('does not steal adjacent lines into a false conflict when Left edits line 0 and Right edits line 1', () => {
    const base = 'A\nB\nC\n';
    const left = 'A2\nB\nC\n';
    const right = 'A\nB2\nC\n';

    const m0 = buildThreeWayModel(base, left, right);
    expect(m0.hunks).toHaveLength(2);
    expect(m0.hunks[0]).toMatchObject({
      kind: 'left-only',
      baseStart: 0,
      baseEnd: 1,
      leftStart: 0,
      leftEnd: 1,
      rightStart: 0,
      rightEnd: 1,
    });
    expect(m0.hunks[1]).toMatchObject({
      kind: 'right-only',
      baseStart: 1,
      baseEnd: 2,
      leftStart: 1,
      leftEnd: 2,
      rightStart: 1,
      rightEnd: 2,
    });

    const merged = applyAllNonConflicting(m0, 'all');
    expect(merged.resultLines).toEqual(['A2', 'B2', 'C']);

    // Reverse: Left edits line 1, Right edits line 0
    const rev = buildThreeWayModel('A\nB\nC\n', 'A\nB2\nC\n', 'A2\nB\nC\n');
    expect(rev.hunks.map((h) => h.kind)).toEqual(['right-only', 'left-only']);
    expect(applyAllNonConflicting(rev, 'all').resultLines).toEqual(['A2', 'B2', 'C']);
  });

  it('keeps zero-length insertion hunk zero-length when user edits the immediately following line', () => {
    const base = 'l0\nl1\nl2\nl3\n';
    const left = 'l0\nl1\nNEW\nl2\nl3\n';
    const right = base;

    const m0 = buildThreeWayModel(base, left, right);
    expect(m0.hunks).toHaveLength(1);
    expect(m0.hunks[0]).toMatchObject({
      changeType: 'inserted',
      resultStart: 2,
      resultEnd: 2,
    });

    // User manually edits line 2 ("l2" -> "l2_edited"), which is right after the insertion point
    const remapped = remapHunksAfterResultEdit(m0.hunks, 2, 3, 3);
    expect(remapped[0].resultStart).toBe(2);
    expect(remapped[0].resultEnd).toBe(2);

    const afterManual = {
      ...m0,
      resultLines: ['l0', 'l1', 'l2_edited', 'l3'],
      hunks: remapped,
    };
    const afterApply = applyHunkSide(afterManual, remapped[0].id, 'left');
    // Must INSERT "NEW" before "l2_edited", NOT delete "l2_edited"!
    expect(afterApply.resultLines).toEqual(['l0', 'l1', 'NEW', 'l2_edited', 'l3']);
  });

  it('runs batch applyAllNonConflicting and resolveSimpleConflicts in linear time (<100ms for 25k lines / 1500 hunks)', () => {
    const baseLines = Array.from({ length: 25000 }, (_, i) => `row_${i}`);
    const leftLines = baseLines.slice();
    const rightLines = baseLines.slice();
    for (let i = 0; i < 1500; i++) {
      const idx = i * 16;
      if (i % 2 === 0) {
        leftLines[idx] = `row_${idx}_L`;
      } else {
        rightLines[idx] = `row_${idx}_R`;
      }
    }

    const model = buildThreeWayModel(
      baseLines.join('\n') + '\n',
      leftLines.join('\n') + '\n',
      rightLines.join('\n') + '\n',
    );
    expect(model.hunks.length).toBe(1500);

    const t0 = performance.now();
    const applied = applyAllNonConflicting(model, 'all');
    const applyMs = performance.now() - t0;

    const t1 = performance.now();
    const resolved = resolveSimpleConflicts(model);
    const resolveMs = performance.now() - t1;

    expect(applyMs).toBeLessThan(100);
    expect(resolveMs).toBeLessThan(100);
    expect(countRemaining(applied.hunks)).toEqual({ changes: 0, conflicts: 0 });
    expect(resolved.resolvedCount).toBe(1500);
    expect(resolved.remainingConflicts).toBe(0);
    expect(applied.resultLines[0]).toBe('row_0_L');
    expect(applied.resultLines[16]).toBe('row_16_R');
  });
});
