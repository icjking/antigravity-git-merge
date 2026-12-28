export type GitOperationType = 'merge' | 'rebase' | 'cherry-pick' | 'revert' | 'stash';

export type FileChangeStatus =
  | 'Modified'
  | 'Added'
  | 'Deleted'
  | 'Renamed'
  | 'Unchanged'
  | 'Binary';

export type EolType = 'LF' | 'CRLF' | 'CR';

export type WhitespaceMode = 'none' | 'trim' | 'ignore-all';

export interface FileEncodingInfo {
  encoding: string;
  bom: boolean;
  isBinary: boolean;
}

export interface CommitDetails {
  oid: string;
  shortOid: string;
  author: string;
  date: string;
  subject: string;
  refLabel: string;
}

export interface StageOidSnapshot {
  baseOid: string | null;
  yoursOid: string | null;
  theirsOid: string | null;
  yoursStatus: FileChangeStatus;
  theirsStatus: FileChangeStatus;
  unmergedCode: string;
}

export interface ConflictFileItem {
  path: string;
  fileName: string;
  dirPath: string;
  unmergedCode: string;
  yoursStatus: FileChangeStatus;
  theirsStatus: FileChangeStatus;
  isBinary: boolean;
  resolved: boolean;
  hasDraft?: boolean;
  snapshot?: StageOidSnapshot;
}

export interface RepoConflictSession {
  sessionId: string;
  repoPath: string;
  repoName: string;
  operation: GitOperationType;
  yoursBranch: string;
  theirsBranch: string;
  bannerParts: {
    prefix: string;
    primaryRef: string;
    middle: string;
    secondaryRef: string;
  };
  files: ConflictFileItem[];
}

export interface InlineRange {
  startCol: number;
  endCol: number;
}

export type HunkKind = 'left-only' | 'right-only' | 'both-same' | 'conflict';

export type HunkChangeType = 'modified' | 'inserted' | 'deleted' | 'conflict';

export type HunkSideState = 'pending' | 'applied' | 'ignored';

export interface MergeHunk {
  id: string;
  kind: HunkKind;
  changeType: HunkChangeType;
  baseStart: number;
  baseEnd: number;
  leftStart: number;
  leftEnd: number;
  rightStart: number;
  rightEnd: number;
  resultStart: number;
  resultEnd: number;
  leftState: HunkSideState;
  rightState: HunkSideState;
  leftInline?: Record<number, InlineRange[]>;
  rightInline?: Record<number, InlineRange[]>;
  manuallyEdited?: boolean;
}

export interface MergeDocumentPayload {
  repoPath: string;
  filePath: string;
  relativePath: string;
  operation: GitOperationType;
  yoursLabel: string;
  theirsLabel: string;
  yoursDetails?: CommitDetails;
  theirsDetails?: CommitDetails;
  baseText: string;
  yoursText: string;
  theirsText: string;
  initialResultText: string;
  yoursEol: EolType;
  theirsEol: EolType;
  resultEol: EolType;
  encoding: FileEncodingInfo;
  unmergedCode: string;
  isBinary: boolean;
  binaryMeta?: {
    yoursSize: number | null;
    theirsSize: number | null;
    yoursOid: string | null;
    theirsOid: string | null;
  };
  isReopenResolved: boolean;
  initialHunks?: MergeHunk[];
  usedMarkerFallback?: boolean;
}
