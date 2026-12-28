import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';

export const darculaEditorTheme = EditorView.theme(
  {
    '&': {
      color: '#bcbec4',
      backgroundColor: '#1e1f22',
      height: '100%',
      fontSize: '12.5px',
      fontFamily:
        '"JetBrains Mono", "SF Mono", Menlo, Monaco, Consolas, "PingFang SC", monospace',
    },
    '.cm-scroller': {
      overflow: 'auto',
      lineHeight: '1.52',
      fontFamily: 'inherit',
    },
    '.cm-content': {
      caretColor: '#ced0d6',
      padding: '4px 0 24px 0',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: '#ced0d6',
      borderLeftWidth: '1.5px',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
      {
        backgroundColor: '#214283',
      },
    '.cm-activeLine': {
      backgroundColor: 'rgba(255, 255, 255, 0.03)',
    },
    '.cm-gutters': {
      backgroundColor: '#1e1f22',
      color: '#4e5157',
      border: 'none',
      borderRight: '1px solid #2b2d30',
      userSelect: 'none',
      minWidth: '42px',
    },
    '.cm-lineNumbers .cm-gutterElement': {
      padding: '0 8px 0 6px',
      minWidth: '38px',
      textAlign: 'right',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(255, 255, 255, 0.04)',
      color: '#a1a3ab',
    },
    '.cm-panels': {
      backgroundColor: '#2b2d30',
      color: '#bcbec4',
      borderTop: '1px solid #393b40',
    },
    '.cm-panels input, .cm-panels button': {
      backgroundColor: '#1e1f22',
      color: '#dfe1e5',
      border: '1px solid #4e5157',
      borderRadius: '3px',
    },
    /* Diff line background decorations */
    '.cm-diff-line-modified': {
      backgroundColor: 'rgba(56, 85, 112, 0.45) !important',
    },
    '.cm-diff-line-inserted': {
      backgroundColor: 'rgba(41, 68, 54, 0.52) !important',
    },
    '.cm-diff-line-deleted': {
      backgroundColor: 'rgba(60, 63, 65, 0.52) !important',
    },
    '.cm-diff-line-conflict': {
      backgroundColor: 'rgba(110, 42, 46, 0.50) !important',
    },
    '.cm-diff-line-active': {
      boxShadow: 'inset 0 1px 0 rgba(130, 180, 245, 0.55), inset 0 -1px 0 rgba(130, 180, 245, 0.55)',
    },
    /* Inline word/token diff highlights */
    '.cm-diff-inline-modified': {
      backgroundColor: 'rgba(74, 134, 200, 0.55)',
      borderRadius: '2px',
    },
    '.cm-diff-inline-inserted': {
      backgroundColor: 'rgba(65, 122, 86, 0.58)',
      borderRadius: '2px',
    },
    '.cm-diff-inline-conflict': {
      backgroundColor: 'rgba(168, 60, 66, 0.58)',
      borderRadius: '2px',
    },
  },
  { dark: true },
);

export const darculaHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.controlKeyword, t.moduleKeyword], color: '#cf8e6d' },
  { tag: [t.atom, t.bool, t.null], color: '#cf8e6d' },
  { tag: [t.number, t.integer, t.float], color: '#2aacb8' },
  { tag: [t.string, t.special(t.string)], color: '#6aab73' },
  { tag: [t.regexp, t.escape], color: '#cf8e6d' },
  { tag: [t.propertyName, t.attributeName], color: '#c77dbb' },
  { tag: [t.definition(t.propertyName)], color: '#c77dbb' },
  { tag: [t.variableName], color: '#bcbec4' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.definition(t.variableName)], color: '#56a8f5' },
  { tag: [t.typeName, t.className, t.namespace], color: '#d5b778' },
  { tag: [t.tagName], color: '#d5b778' },
  { tag: [t.angleBracket], color: '#d5b778' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: '#7a7e85', fontStyle: 'italic' },
  { tag: [t.meta, t.annotation], color: '#b3ae60' },
  { tag: [t.punctuation, t.bracket, t.brace, t.paren, t.separator], color: '#bcbec4' },
  { tag: [t.operator], color: '#bcbec4' },
  { tag: [t.invalid], color: '#f75464' },
]);

export const darculaSyntax = syntaxHighlighting(darculaHighlightStyle);
