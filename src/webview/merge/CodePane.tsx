import { defaultKeymap, indentWithTab } from '@codemirror/commands';
import { search, searchKeymap } from '@codemirror/search';
import {
  Compartment,
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Extension,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  type DecorationSet,
} from '@codemirror/view';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import type { HunkChangeType, InlineRange } from '../../shared/types';
import { darculaEditorTheme, darculaSyntax } from './darculaCmTheme';
import { getLanguageExtension } from './languageSupport';

export interface DiffHighlightRange {
  startLine: number; // 0-based inclusive
  endLine: number; // 0-based exclusive
  changeType: HunkChangeType;
  isActive?: boolean;
  inlineRanges?: Record<number, InlineRange[]>;
}

export interface CodePaneHandle {
  getLinePixelRange: (startLine: number, endLine: number) => { top: number; bottom: number };
  getTopVisibleLine: () => number;
  scrollToLine: (line: number, align?: 'top' | 'center') => void;
  getViewportHeight: () => number;
  getLineCount: () => number;
}

interface CodePaneProps {
  paneClassName?: string;
  filePath: string;
  text: string;
  docVersion: number;
  readOnly: boolean;
  showLineNumbers: boolean;
  softWrap: boolean;
  highlights: DiffHighlightRange[];
  onScroll?: () => void;
  onManualEdit?: (
    nextResultLines: string[],
    editFromLine: number,
    editOldEndLine: number,
    editNewEndLine: number,
  ) => void;
  onUndoShortcut?: () => void;
  onRedoShortcut?: () => void;
  onSaveShortcut?: () => void;
}

const setHighlightsEffect = StateEffect.define<DiffHighlightRange[]>();

function buildDecorations(
  doc: EditorState['doc'],
  highlights: readonly DiffHighlightRange[],
): DecorationSet {
  interface RawDeco {
    from: number;
    to: number;
    deco: Decoration;
    order: number;
  }
  const items: RawDeco[] = [];
  const totalLines = doc.lines;

  for (const h of highlights) {
    const lineClass = `cm-diff-line-${h.changeType}${h.isActive ? ' cm-diff-line-active' : ''}`;
    const start = Math.max(0, h.startLine);
    const end = Math.min(totalLines, h.endLine);

    for (let ln = start; ln < end; ln++) {
      const lineObj = doc.line(ln + 1);
      items.push({
        from: lineObj.from,
        to: lineObj.from,
        deco: Decoration.line({ class: lineClass }),
        order: 0,
      });

      const inlines = h.inlineRanges?.[ln];
      if (inlines && inlines.length > 0) {
        const inlineCls =
          h.changeType === 'conflict'
            ? 'cm-diff-inline-conflict'
            : h.changeType === 'inserted'
              ? 'cm-diff-inline-inserted'
              : 'cm-diff-inline-modified';
        for (const r of inlines) {
          const from = Math.min(lineObj.to, lineObj.from + Math.max(0, r.startCol));
          const to = Math.min(lineObj.to, lineObj.from + Math.max(0, r.endCol));
          if (to > from) {
            items.push({
              from,
              to,
              deco: Decoration.mark({ class: inlineCls }),
              order: 1,
            });
          }
        }
      }
    }
  }

  items.sort((a, b) => a.from - b.from || a.order - b.order || a.to - b.to);

  const builder = new RangeSetBuilder<Decoration>();
  for (const item of items) {
    builder.add(item.from, item.to, item.deco);
  }
  return builder.finish();
}

const diffHighlightField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decos, tr) {
    let next = decos.map(tr.changes);
    for (const eff of tr.effects) {
      if (eff.is(setHighlightsEffect)) {
        next = buildDecorations(tr.state.doc, eff.value);
      }
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const CodePane = forwardRef<CodePaneHandle, CodePaneProps>(
  (
    {
      paneClassName,
      filePath,
      text,
      docVersion,
      readOnly,
      showLineNumbers,
      softWrap,
      highlights,
      onScroll,
      onManualEdit,
      onUndoShortcut,
      onRedoShortcut,
      onSaveShortcut,
    },
    ref,
  ) => {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);
    const isExternalSyncRef = useRef(false);
    const lastSyncedVersionRef = useRef<number>(docVersion);

    const lineNumbersComp = useRef(new Compartment());
    const wrapComp = useRef(new Compartment());
    const langComp = useRef(new Compartment());

    const callbacksRef = useRef({
      onScroll,
      onManualEdit,
      onUndoShortcut,
      onRedoShortcut,
      onSaveShortcut,
    });
    callbacksRef.current = {
      onScroll,
      onManualEdit,
      onUndoShortcut,
      onRedoShortcut,
      onSaveShortcut,
    };

    useImperativeHandle(
      ref,
      () => ({
        getLinePixelRange(startLine: number, endLine: number) {
          const view = viewRef.current;
          if (!view) {
            return { top: 0, bottom: 0 };
          }
          const doc = view.state.doc;
          const scrollTop = view.scrollDOM.scrollTop;
          const total = doc.lines;
          if (total === 0) {
            return { top: 0, bottom: 0 };
          }
          if (startLine < endLine) {
            const first = doc.line(Math.max(1, Math.min(total, startLine + 1)));
            const last = doc.line(Math.max(1, Math.min(total, endLine)));
            const topBlock = view.lineBlockAt(first.from);
            const botBlock = view.lineBlockAt(last.from);
            return {
              top: topBlock.top - scrollTop,
              bottom: botBlock.bottom - scrollTop,
            };
          }
          if (startLine < total) {
            const target = doc.line(Math.max(1, startLine + 1));
            const blk = view.lineBlockAt(target.from);
            return { top: blk.top - scrollTop, bottom: blk.top - scrollTop };
          }
          const last = doc.line(total);
          const blk = view.lineBlockAt(last.from);
          return { top: blk.bottom - scrollTop, bottom: blk.bottom - scrollTop };
        },

        getTopVisibleLine() {
          const view = viewRef.current;
          if (!view) return 0;
          const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop);
          const line = view.state.doc.lineAt(block.from);
          const frac =
            block.height > 0 ? (view.scrollDOM.scrollTop - block.top) / block.height : 0;
          return line.number - 1 + Math.max(0, Math.min(1, frac));
        },

        scrollToLine(line: number, align: 'top' | 'center' = 'top') {
          const view = viewRef.current;
          if (!view) return;
          const total = view.state.doc.lines;
          if (total === 0) return;
          const clamped = Math.max(0, Math.min(total - 1, line));
          const whole = Math.floor(clamped);
          const frac = clamped - whole;
          const lineObj = view.state.doc.line(Math.min(total, whole + 1));
          const block = view.lineBlockAt(lineObj.from);
          let targetTop = block.top + frac * block.height;
          if (align === 'center') {
            targetTop = Math.max(0, targetTop - view.scrollDOM.clientHeight * 0.35);
          }
          view.scrollDOM.scrollTop = Math.max(0, targetTop);
        },

        getViewportHeight() {
          return viewRef.current?.scrollDOM.clientHeight ?? 0;
        },

        getLineCount() {
          return viewRef.current?.state.doc.lines ?? 0;
        },
      }),
      [],
    );

    // Mount CodeMirror 6 instance once
    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;

      const customKeyBindings = keymap.of([
        {
          key: 'Mod-z',
          run: () => {
            if (!readOnly && callbacksRef.current.onUndoShortcut) {
              callbacksRef.current.onUndoShortcut();
              return true;
            }
            return false;
          },
        },
        {
          key: 'Mod-Shift-z',
          mac: 'Mod-Shift-z',
          run: () => {
            if (!readOnly && callbacksRef.current.onRedoShortcut) {
              callbacksRef.current.onRedoShortcut();
              return true;
            }
            return false;
          },
        },
        {
          key: 'Mod-y',
          run: () => {
            if (!readOnly && callbacksRef.current.onRedoShortcut) {
              callbacksRef.current.onRedoShortcut();
              return true;
            }
            return false;
          },
        },
        {
          key: 'Mod-s',
          run: () => {
            callbacksRef.current.onSaveShortcut?.();
            return true;
          },
        },
      ]);

      const extensions: Extension[] = [
        darculaEditorTheme,
        darculaSyntax,
        diffHighlightField,
        lineNumbersComp.current.of(showLineNumbers ? lineNumbers() : []),
        wrapComp.current.of(softWrap ? EditorView.lineWrapping : []),
        langComp.current.of(getLanguageExtension(filePath)),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        search({ top: true }),
        customKeyBindings,
        keymap.of([...searchKeymap, ...defaultKeymap, indentWithTab]),
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !isExternalSyncRef.current && !readOnly) {
            let minOldLine = Number.POSITIVE_INFINITY;
            let maxOldLine = 0;
            let maxNewLine = 0;

            update.changes.iterChanges((fromA, toA, fromB, toB) => {
              const startA = update.startState.doc.lineAt(fromA).number - 1;
              const endA = update.startState.doc.lineAt(toA).number;
              const endB = update.state.doc.lineAt(toB).number;
              const startB = update.state.doc.lineAt(fromB).number - 1;
              if (startA < minOldLine) minOldLine = startA;
              if (endA > maxOldLine) maxOldLine = endA;
              if (endB > maxNewLine) maxNewLine = endB;
              if (startB < minOldLine) minOldLine = startB;
            });

            const fullText = update.state.doc.toString();
            const nextLines = fullText.length === 0 ? [] : fullText.split('\n');
            callbacksRef.current.onManualEdit?.(
              nextLines,
              Number.isFinite(minOldLine) ? minOldLine : 0,
              maxOldLine,
              maxNewLine,
            );
          }
        }),
      ];

      const view = new EditorView({
        state: EditorState.create({
          doc: text,
          extensions,
        }),
        parent: host,
      });
      viewRef.current = view;

      const onScrollDom = () => {
        callbacksRef.current.onScroll?.();
      };
      view.scrollDOM.addEventListener('scroll', onScrollDom, { passive: true });
      view.scrollDOM.classList.add('jb-scroller');

      return () => {
        view.scrollDOM.removeEventListener('scroll', onScrollDom);
        view.destroy();
        viewRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [readOnly]);

    // Sync programmatic text changes (only on docVersion bump for editable Center, avoiding per-keystroke full-doc string diff)
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      if (!readOnly && lastSyncedVersionRef.current === docVersion) {
        return;
      }
      lastSyncedVersionRef.current = docVersion;
      const current = view.state.doc.toString();
      if (current !== text) {
        isExternalSyncRef.current = true;
        try {
          view.dispatch({
            changes: { from: 0, to: current.length, insert: text },
          });
        } finally {
          isExternalSyncRef.current = false;
        }
      }
    }, [text, docVersion, readOnly]);

    // Reconfigure language on filePath change
    useEffect(() => {
      viewRef.current?.dispatch({
        effects: langComp.current.reconfigure(getLanguageExtension(filePath)),
      });
    }, [filePath]);

    // Reconfigure line numbers
    useEffect(() => {
      viewRef.current?.dispatch({
        effects: lineNumbersComp.current.reconfigure(showLineNumbers ? lineNumbers() : []),
      });
    }, [showLineNumbers]);

    // Reconfigure soft wrap
    useEffect(() => {
      viewRef.current?.dispatch({
        effects: wrapComp.current.reconfigure(softWrap ? EditorView.lineWrapping : []),
      });
    }, [softWrap]);

    // Update diff highlight decorations
    useEffect(() => {
      viewRef.current?.dispatch({
        effects: setHighlightsEffect.of(highlights),
      });
    }, [highlights, text, docVersion]);

    return <div ref={hostRef} className={`merge-code-pane ${paneClassName ?? ''}`} />;
  },
);

CodePane.displayName = 'CodePane';
