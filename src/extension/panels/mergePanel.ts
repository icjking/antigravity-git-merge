import fs from 'node:fs/promises';
import path from 'node:path';
import * as vscode from 'vscode';
import {
  decodeFileBuffer,
  encodeFileBuffer,
  sha256Buffer,
} from '../../core/encoding';
import { parseConflictMarkersFallback } from '../../core/threeWayDiff';
import { isValidWebviewMessage, type ExtToWebviewMessage } from '../../shared/protocol';
import type {
  FileEncodingInfo,
  GitOperationType,
  MergeDocumentPayload,
  StageOidSnapshot,
} from '../../shared/types';
import type { ConflictWatcher } from '../git/conflictWatcher';
import type { GitService } from '../git/gitService';
import type { SavedDraft, SessionStore } from '../state/sessionStore';
import { buildWebviewHtml } from './webviewHtml';

interface OpenMergeEntry {
  panel: vscode.WebviewPanel;
  repoPath: string;
  relPath: string;
  sessionId: string;
  operation: GitOperationType;
  snapshot: StageOidSnapshot;
  encoding: FileEncodingInfo;
  payload: MergeDocumentPayload;
  pendingMismatch?: {
    diskText: string;
    draft: SavedDraft;
  };
  ready: boolean;
}

export class MergePanelManager implements vscode.Disposable {
  private readonly panels = new Map<string, OpenMergeEntry>();
  private onAfterFileResolved?: () => void;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly gitService: GitService,
    private readonly watcher: ConflictWatcher,
    private readonly sessionStore: SessionStore,
  ) {}

  setOnAfterFileResolved(cb: () => void): void {
    this.onAfterFileResolved = cb;
  }

  private key(repoPath: string, relPath: string): string {
    return `${repoPath}::${relPath}`;
  }

  private getCommitRefsForOperation(operation: GitOperationType): {
    yoursRef: string;
    theirsRef: string;
  } {
    switch (operation) {
      case 'merge':
        return { yoursRef: 'HEAD', theirsRef: 'MERGE_HEAD' };
      case 'rebase':
        return { yoursRef: 'REBASE_HEAD', theirsRef: 'HEAD' };
      case 'cherry-pick':
        return { yoursRef: 'HEAD', theirsRef: 'CHERRY_PICK_HEAD' };
      case 'revert':
        return { yoursRef: 'HEAD', theirsRef: 'REVERT_HEAD' };
      case 'stash':
        return { yoursRef: 'HEAD', theirsRef: 'stash@{0}' };
    }
  }

  async openForFile(repoPath: string, relPath: string): Promise<void> {
    const normalizedRel = relPath.replace(/\\/g, '/');
    const mapKey = this.key(repoPath, normalizedRel);

    const existing = this.panels.get(mapKey);
    if (existing) {
      existing.panel.reveal(vscode.ViewColumn.Active);
      return;
    }

    const session =
      this.watcher.getSessionForRepo(repoPath) ??
      (await this.gitService.detectConflictSession(repoPath));

    const operation: GitOperationType = session?.operation ?? 'merge';
    const sessionId = session?.sessionId ?? `${operation}:adhoc`;
    const yoursLabel = session?.yoursBranch ?? 'HEAD';
    const theirsLabel = session?.theirsBranch ?? 'incoming';

    const resolvedRec = this.sessionStore.getResolvedRecord(
      repoPath,
      sessionId,
      normalizedRel,
    );
    const isReopenResolved = Boolean(resolvedRec);

    const { base, yours, theirs, snapshot } = await this.gitService.readThreeWayBuffers(
      repoPath,
      normalizedRel,
      operation,
      resolvedRec?.snapshot,
    );

    const configuredEncoding = vscode.workspace
      .getConfiguration('files')
      .get<string>('encoding');

    const fullPath = path.join(repoPath, normalizedRel);
    let diskBuf: Buffer | null = null;
    try {
      diskBuf = await fs.readFile(fullPath);
    } catch {
      diskBuf = null;
    }

    const baseDec = base
      ? decodeFileBuffer(base, configuredEncoding)
      : decodeFileBuffer(Buffer.alloc(0), configuredEncoding);
    const yoursDec = yours
      ? decodeFileBuffer(yours, configuredEncoding)
      : decodeFileBuffer(Buffer.alloc(0), configuredEncoding);
    const theirsDec = theirs
      ? decodeFileBuffer(theirs, configuredEncoding)
      : decodeFileBuffer(Buffer.alloc(0), configuredEncoding);

    const isBinary =
      baseDec.encoding.isBinary ||
      yoursDec.encoding.isBinary ||
      theirsDec.encoding.isBinary;

    let baseText = baseDec.text;
    let yoursText = yoursDec.text;
    let theirsText = theirsDec.text;
    let usedMarkerFallback = false;

    // Fallback: if Git index stages are missing (e.g. manually pasted conflict markers), parse working tree
    if (!isBinary && base === null && yours === null && theirs === null && diskBuf) {
      const diskDec = decodeFileBuffer(diskBuf, configuredEncoding);
      const parsed = parseConflictMarkersFallback(diskDec.text);
      if (parsed.foundMarkers) {
        baseText = parsed.baseText;
        yoursText = parsed.leftText;
        theirsText = parsed.rightText;
        usedMarkerFallback = true;
      } else {
        baseText = diskDec.text;
        yoursText = diskDec.text;
        theirsText = diskDec.text;
      }
    }

    const primaryEncoding = yours
      ? yoursDec.encoding
      : theirs
        ? theirsDec.encoding
        : base
          ? baseDec.encoding
          : diskBuf
            ? decodeFileBuffer(diskBuf, configuredEncoding).encoding
            : { encoding: 'utf8', bom: false, isBinary: false };

    const yoursEol = yours ? yoursDec.eol : base ? baseDec.eol : 'LF';
    const theirsEol = theirs ? theirsDec.eol : base ? baseDec.eol : 'LF';
    let resultEol = yours ? yoursDec.eol : theirs ? theirsDec.eol : 'LF';
    let initialResultText = baseText;
    let initialHunks = undefined as MergeDocumentPayload['initialHunks'];
    let pendingMismatch: OpenMergeEntry['pendingMismatch'];

    if (isReopenResolved && diskBuf && !isBinary) {
      const diskDec = decodeFileBuffer(diskBuf, configuredEncoding);
      initialResultText = diskDec.text;
      resultEol = diskDec.eol;
    } else if (!isBinary) {
      const draft = this.sessionStore.getDraft(repoPath, sessionId, normalizedRel);
      if (draft) {
        if (draft.savedToDisk && draft.diskChecksum && diskBuf) {
          const currentDiskSha = sha256Buffer(diskBuf);
          if (currentDiskSha !== draft.diskChecksum) {
            const diskDec = decodeFileBuffer(diskBuf, configuredEncoding);
            pendingMismatch = { diskText: diskDec.text, draft };
          } else {
            initialResultText = draft.resultText;
            resultEol = draft.resultEol;
            initialHunks = draft.hunks;
          }
        } else {
          initialResultText = draft.resultText;
          resultEol = draft.resultEol;
          initialHunks = draft.hunks;
        }
      }
    }

    const payload: MergeDocumentPayload = {
      repoPath,
      filePath: fullPath,
      relativePath: normalizedRel,
      operation,
      yoursLabel,
      theirsLabel,
      baseText,
      yoursText,
      theirsText,
      initialResultText,
      yoursEol,
      theirsEol,
      resultEol,
      encoding: primaryEncoding,
      unmergedCode: snapshot.unmergedCode,
      isBinary,
      ...(isBinary
        ? {
            binaryMeta: {
              yoursSize: yours ? yours.length : null,
              theirsSize: theirs ? theirs.length : null,
              yoursOid: snapshot.yoursOid,
              theirsOid: snapshot.theirsOid,
            },
          }
        : {}),
      isReopenResolved,
      ...(initialHunks ? { initialHunks } : {}),
      ...(usedMarkerFallback ? { usedMarkerFallback } : {}),
    };

    const title = `Merge Revisions for ${path.basename(normalizedRel)}`;
    const panel = vscode.window.createWebviewPanel(
      'antigravityGitMerge.merge',
      title,
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview'),
        ],
      },
    );
    panel.iconPath = vscode.Uri.joinPath(this.extensionUri, 'resources', 'git-merge.svg');
    panel.webview.html = buildWebviewHtml(
      panel.webview,
      this.extensionUri,
      'merge',
      title,
    );

    const entry: OpenMergeEntry = {
      panel,
      repoPath,
      relPath: normalizedRel,
      sessionId,
      operation,
      snapshot,
      encoding: primaryEncoding,
      payload,
      pendingMismatch,
      ready: false,
    };

    this.panels.set(mapKey, entry);

    panel.webview.onDidReceiveMessage((raw: unknown) => {
      if (!isValidWebviewMessage(raw)) {
        return;
      }
      void this.handleMessage(entry, raw);
    });

    panel.onDidDispose(() => {
      this.panels.delete(mapKey);
    });

    // Fetch commit details asynchronously and push once panel is ready
    const { yoursRef, theirsRef } = this.getCommitRefsForOperation(operation);
    void Promise.all([
      this.gitService.getCommitDetails(repoPath, yoursRef, yoursLabel),
      this.gitService.getCommitDetails(repoPath, theirsRef, theirsLabel),
    ]).then(([yoursDetails, theirsDetails]) => {
      entry.payload.yoursDetails = yoursDetails;
      entry.payload.theirsDetails = theirsDetails;
      if (entry.ready) {
        this.post(entry, {
          type: 'merge:detailsUpdate',
          yoursDetails,
          theirsDetails,
        });
      }
    });
  }

  private post(entry: OpenMergeEntry, msg: ExtToWebviewMessage): void {
    void entry.panel.webview.postMessage(msg);
  }

  private async handleMessage(
    entry: OpenMergeEntry,
    msg: import('../../shared/protocol').WebviewToExtMessage,
  ): Promise<void> {
    try {
      switch (msg.type) {
        case 'merge:ready': {
          entry.ready = true;
          this.post(entry, { type: 'merge:init', payload: entry.payload });
          if (entry.pendingMismatch) {
            this.post(entry, {
              type: 'merge:externalChangePrompt',
              filePath: entry.relPath,
              diskText: entry.pendingMismatch.diskText,
              draftText: entry.pendingMismatch.draft.resultText,
              draftEol: entry.pendingMismatch.draft.resultEol,
              draftHunks: entry.pendingMismatch.draft.hunks,
            });
          }
          break;
        }

        case 'merge:draftUpdate': {
          await this.sessionStore.saveDraft(entry.repoPath, entry.sessionId, {
            filePath: entry.relPath,
            resultText: msg.resultText,
            resultEol: msg.resultEol,
            hunks: msg.hunks,
            savedToDisk: false,
            updatedAt: Date.now(),
          });
          break;
        }

        case 'merge:saveAndClose': {
          const outBuf = encodeFileBuffer(msg.content, msg.eol, entry.encoding);
          const fullPath = path.join(entry.repoPath, entry.relPath);
          await fs.mkdir(path.dirname(fullPath), { recursive: true });
          await fs.writeFile(fullPath, outBuf);
          const diskChecksum = sha256Buffer(outBuf);

          await this.sessionStore.saveDraft(entry.repoPath, entry.sessionId, {
            filePath: entry.relPath,
            resultText: msg.content,
            resultEol: msg.eol,
            hunks: msg.hunks,
            diskChecksum,
            savedToDisk: true,
            updatedAt: Date.now(),
          });

          entry.panel.dispose();
          await this.watcher.refresh();
          this.onAfterFileResolved?.();
          break;
        }

        case 'merge:applyChanges': {
          const outBuf = encodeFileBuffer(msg.content, msg.eol, entry.encoding);
          const fullPath = path.join(entry.repoPath, entry.relPath);
          await fs.mkdir(path.dirname(fullPath), { recursive: true });
          await fs.writeFile(fullPath, outBuf);
          await this.gitService.stageFile(entry.repoPath, entry.relPath);

          await this.sessionStore.clearDraft(entry.repoPath, entry.sessionId, entry.relPath);
          await this.sessionStore.markResolved(entry.repoPath, entry.sessionId, {
            filePath: entry.relPath,
            snapshot: entry.snapshot,
            resolvedAt: Date.now(),
            wasDeleted: false,
          });

          entry.panel.dispose();
          const sessions = await this.watcher.refresh();
          await this.advanceOrRevealConflicts(entry.repoPath, sessions);
          break;
        }

        case 'merge:deleteFile': {
          await this.gitService.removeFile(entry.repoPath, entry.relPath);
          await this.sessionStore.clearDraft(entry.repoPath, entry.sessionId, entry.relPath);
          await this.sessionStore.markResolved(entry.repoPath, entry.sessionId, {
            filePath: entry.relPath,
            snapshot: entry.snapshot,
            resolvedAt: Date.now(),
            wasDeleted: true,
          });

          entry.panel.dispose();
          const sessions = await this.watcher.refresh();
          await this.advanceOrRevealConflicts(entry.repoPath, sessions);
          break;
        }

        case 'merge:acceptWholeSide': {
          // Used directly for binary files where Webview cannot edit bytes
          const { yours, theirs } = await this.gitService.readThreeWayBuffers(
            entry.repoPath,
            entry.relPath,
            entry.operation,
            entry.snapshot,
          );
          const chosen = msg.side === 'yours' ? yours : theirs;
          const fullPath = path.join(entry.repoPath, entry.relPath);
          if (chosen === null) {
            await this.gitService.removeFile(entry.repoPath, entry.relPath);
          } else {
            await fs.mkdir(path.dirname(fullPath), { recursive: true });
            await fs.writeFile(fullPath, chosen);
            await this.gitService.stageFile(entry.repoPath, entry.relPath);
          }
          await this.sessionStore.clearDraft(entry.repoPath, entry.sessionId, entry.relPath);
          await this.sessionStore.markResolved(entry.repoPath, entry.sessionId, {
            filePath: entry.relPath,
            snapshot: entry.snapshot,
            resolvedAt: Date.now(),
            wasDeleted: chosen === null,
          });

          entry.panel.dispose();
          const sessions = await this.watcher.refresh();
          await this.advanceOrRevealConflicts(entry.repoPath, sessions);
          break;
        }

        case 'merge:externalChangeChoice': {
          const mismatch = entry.pendingMismatch;
          entry.pendingMismatch = undefined;
          if (!mismatch) {
            break;
          }
          if (msg.choice === 'keepDisk') {
            entry.payload = {
              ...entry.payload,
              initialResultText: mismatch.diskText,
              initialHunks: undefined,
            };
            await this.sessionStore.clearDraft(entry.repoPath, entry.sessionId, entry.relPath);
          } else if (msg.choice === 'restoreDraft') {
            entry.payload = {
              ...entry.payload,
              initialResultText: mismatch.draft.resultText,
              resultEol: mismatch.draft.resultEol,
              initialHunks: mismatch.draft.hunks,
            };
          } else {
            entry.payload = {
              ...entry.payload,
              initialResultText: entry.payload.baseText,
              initialHunks: undefined,
            };
            await this.sessionStore.clearDraft(entry.repoPath, entry.sessionId, entry.relPath);
          }
          this.post(entry, { type: 'merge:init', payload: entry.payload });
          break;
        }

        case 'merge:requestDetails': {
          const { yoursRef, theirsRef } = this.getCommitRefsForOperation(entry.operation);
          const [yoursDetails, theirsDetails] = await Promise.all([
            this.gitService.getCommitDetails(
              entry.repoPath,
              yoursRef,
              entry.payload.yoursLabel,
            ),
            this.gitService.getCommitDetails(
              entry.repoPath,
              theirsRef,
              entry.payload.theirsLabel,
            ),
          ]);
          this.post(entry, { type: 'merge:detailsUpdate', yoursDetails, theirsDetails });
          break;
        }

        case 'merge:close':
          entry.panel.dispose();
          break;

        default:
          break;
      }
    } catch (err: unknown) {
      const text = err instanceof Error ? err.message : String(err);
      this.post(entry, { type: 'merge:toast', level: 'error', message: text });
    }
  }

  private async advanceOrRevealConflicts(
    repoPath: string,
    sessions: import('../../shared/types').RepoConflictSession[],
  ): Promise<void> {
    const autoAdvance = vscode.workspace
      .getConfiguration('antigravityGitMerge')
      .get<boolean>('autoAdvanceNextConflict', false);

    if (autoAdvance) {
      const repoSession = sessions.find((s) => s.repoPath === repoPath);
      const nextUnresolved = repoSession?.files.find((f) => !f.resolved);
      if (nextUnresolved) {
        await this.openForFile(repoPath, nextUnresolved.path);
        return;
      }
    }

    this.onAfterFileResolved?.();
  }

  dispose(): void {
    for (const entry of this.panels.values()) {
      entry.panel.dispose();
    }
    this.panels.clear();
  }
}
