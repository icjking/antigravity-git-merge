import type {
  CommitDetails,
  EolType,
  MergeDocumentPayload,
  MergeHunk,
  RepoConflictSession,
} from './types';

export type ExtToWebviewMessage =
  | {
      type: 'conflicts:state';
      sessions: RepoConflictSession[];
      selectedRepoPath: string | null;
    }
  | {
      type: 'conflicts:toast';
      level: 'info' | 'warning' | 'error';
      message: string;
    }
  | {
      type: 'merge:init';
      payload: MergeDocumentPayload;
    }
  | {
      type: 'merge:detailsUpdate';
      yoursDetails?: CommitDetails;
      theirsDetails?: CommitDetails;
    }
  | {
      type: 'merge:toast';
      level: 'info' | 'warning' | 'error';
      message: string;
    }
  | {
      type: 'merge:externalChangePrompt';
      filePath: string;
      diskText: string;
      draftText: string;
      draftEol: EolType;
      draftHunks: MergeHunk[];
    }
  | {
      type: 'merge:actionResult';
      action: 'saveAndClose' | 'applyChanges' | 'deleteFile';
      ok: boolean;
      error?: string;
    };

export type WebviewToExtMessage =
  | { type: 'conflicts:ready' }
  | { type: 'conflicts:selectRepo'; repoPath: string }
  | { type: 'conflicts:openMerge'; repoPath: string; filePath: string }
  | { type: 'conflicts:resolveAllSimple'; repoPath: string }
  | { type: 'conflicts:acceptSide'; repoPath: string; filePath: string; side: 'yours' | 'theirs' }
  | { type: 'conflicts:openInEditor'; repoPath: string; filePath: string }
  | { type: 'conflicts:finish'; repoPath: string }
  | { type: 'conflicts:close' }
  | { type: 'merge:ready' }
  | {
      type: 'merge:draftUpdate';
      repoPath: string;
      filePath: string;
      resultText: string;
      resultEol: EolType;
      hunks: MergeHunk[];
    }
  | {
      type: 'merge:saveAndClose';
      repoPath: string;
      filePath: string;
      content: string;
      eol: EolType;
      hunks: MergeHunk[];
    }
  | {
      type: 'merge:applyChanges';
      repoPath: string;
      filePath: string;
      content: string;
      eol: EolType;
    }
  | {
      type: 'merge:deleteFile';
      repoPath: string;
      filePath: string;
    }
  | {
      type: 'merge:acceptWholeSide';
      repoPath: string;
      filePath: string;
      side: 'yours' | 'theirs';
    }
  | {
      type: 'merge:requestDetails';
      repoPath: string;
      filePath: string;
    }
  | {
      type: 'merge:externalChangeChoice';
      repoPath: string;
      filePath: string;
      choice: 'keepDisk' | 'restoreDraft' | 'resetBase';
    }
  | { type: 'merge:close' };

const VALID_WEBVIEW_MESSAGE_TYPES: ReadonlySet<WebviewToExtMessage['type']> = new Set([
  'conflicts:ready',
  'conflicts:selectRepo',
  'conflicts:openMerge',
  'conflicts:resolveAllSimple',
  'conflicts:acceptSide',
  'conflicts:openInEditor',
  'conflicts:finish',
  'conflicts:close',
  'merge:ready',
  'merge:draftUpdate',
  'merge:saveAndClose',
  'merge:applyChanges',
  'merge:deleteFile',
  'merge:acceptWholeSide',
  'merge:requestDetails',
  'merge:externalChangeChoice',
  'merge:close',
]);

export function isValidWebviewMessage(msg: unknown): msg is WebviewToExtMessage {
  if (!msg || typeof msg !== 'object') {
    return false;
  }
  const candidate = msg as { type?: unknown };
  return (
    typeof candidate.type === 'string' &&
    VALID_WEBVIEW_MESSAGE_TYPES.has(candidate.type as WebviewToExtMessage['type'])
  );
}
