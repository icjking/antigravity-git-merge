import { describe, it, expect } from 'vitest';
import { isValidWebviewMessage } from '../../src/shared/protocol';

describe('protocol message guard', () => {
  it('accepts valid conflicts and merge messages', () => {
    expect(isValidWebviewMessage({ type: 'conflicts:ready' })).toBe(true);
    expect(
      isValidWebviewMessage({
        type: 'merge:applyChanges',
        repoPath: '/r',
        filePath: 'a.vue',
        content: 'x',
        eol: 'LF',
      }),
    ).toBe(true);
  });

  it('rejects malformed or unknown messages', () => {
    expect(isValidWebviewMessage(null)).toBe(false);
    expect(isValidWebviewMessage({ type: 'unknown:op' })).toBe(false);
  });
});
