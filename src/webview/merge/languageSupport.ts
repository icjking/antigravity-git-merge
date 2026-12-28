import { css } from '@codemirror/lang-css';
import { go } from '@codemirror/lang-go';
import { html } from '@codemirror/lang-html';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { less } from '@codemirror/lang-less';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { rust } from '@codemirror/lang-rust';
import { sass } from '@codemirror/lang-sass';
import { sql } from '@codemirror/lang-sql';
import { vue } from '@codemirror/lang-vue';
import { xml } from '@codemirror/lang-xml';
import { yaml } from '@codemirror/lang-yaml';
import type { Extension } from '@codemirror/state';

export function getLanguageExtension(filePath: string): Extension {
  const lower = filePath.toLowerCase();
  const ext = lower.split('.').pop() ?? '';

  switch (ext) {
    case 'vue':
      return vue();
    case 'js':
    case 'mjs':
    case 'cjs':
      return javascript();
    case 'jsx':
      return javascript({ jsx: true });
    case 'ts':
    case 'mts':
    case 'cts':
      return javascript({ typescript: true });
    case 'tsx':
      return javascript({ typescript: true, jsx: true });
    case 'html':
    case 'htm':
      return html();
    case 'css':
      return css();
    case 'scss':
    case 'sass':
      return sass();
    case 'less':
      return less();
    case 'json':
    case 'jsonc':
      return json();
    case 'md':
    case 'markdown':
      return markdown();
    case 'xml':
    case 'svg':
    case 'plist':
      return xml();
    case 'yaml':
    case 'yml':
      return yaml();
    case 'py':
      return python();
    case 'java':
      return java();
    case 'go':
      return go();
    case 'rs':
      return rust();
    case 'sql':
      return sql();
    default:
      return [];
  }
}
