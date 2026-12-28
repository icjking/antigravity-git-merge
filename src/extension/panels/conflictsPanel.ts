import fs from 'node:fs/promises';
import path from 'node:path';
import * as vscode from 'vscode';
import { decodeFileBuffer, encodeFileBuffer } from '../../core/encoding';
import { joinLines } from '../../core/myersDiff';
import { buildThreeWayModel, resolveSimpleConflicts } from '../../core/threeWayDiff';
import { isValidWebviewMessage, type ExtToWebviewMessage } from '../../shared/protocol';
import type { ConflictWatcher } from '../git/conflictWatcher';
import type { GitService } from '../git/gitService';
import type { SessionStore } from '../state/sessionStore';
import type { MergePanelManager } from './mergePanel';
import { buildWebviewHtml } from './webviewHtml';

export class ConflictsPanelManager implements vscode.Disposable {
  private panel: vscode.WebviewPanel | null = null;
  private selectedRepoPath: string | null = null;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly gitService: GitService,
    private readonly watcher: ConflictWatcher,
    private readonly sessionStore: SessionStore,
    private readonly mergePanelManager: MergePanelManager,
  ) {
    this.disposables.push(
      this.watcher.onDidChangeSessions(() => {
        this.pushState();
      }),
    );
  }

  openOrReveal(preferredRepoPath?: string): void {
    if (preferredRepoPath) {
      this.selectedRepoPath = preferredRepoPath;
    }

    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Active);
      this.pushState();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'antigravityGitMerge.conflicts',
      'Conflicts',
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
      'conflicts',
      'Conflicts',
    );

    panel.webview.onDidReceiveMessage((raw: unknown) => {
      if (!isValidWebviewMessage(raw)) {
        return;
      }
      void this.handleMessage(raw);
    });

    panel.onDidDispose(() => {
      if (this.panel === panel) {
        this.panel = null;
      }
    });

    this.panel = panel;
    void this.watcher.refresh();
  }

  revealIfOpen(): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.Active, true);
      this.pushState();
    }
  }

  private post(msg: ExtToWebviewMessage): void {
    if (this.panel) {
      void this.panel.webview.postMessage(msg);
    }
  }

  private pushState(): void {
    const sessions = this.watcher.getSessions();
    if (
      this.selectedRepoPath &&
      !sessions.some((s) => s.repoPath === this.selectedRepoPath)
    ) {
      this.selectedRepoPath = sessions[0]?.repoPath ?? null;
    } else if (!this.selectedRepoPath && sessions.length > 0) {
      this.selectedRepoPath = sessions[0].repoPath;
    }

    this.post({
      type: 'conflicts:state',
      sessions,
      selectedRepoPath: this.selectedRepoPath,
    });
  }

  async acceptSideForFile(
    repoPath: string,
    relPath: string,
    side: 'yours' | 'theirs',
  ): Promise<void> {
    const session =
      this.watcher.getSessionForRepo(repoPath) ??
      (await this.gitService.detectConflictSession(repoPath));
    if (!session) {
      return;
    }

    const existingResolved = this.sessionStore.getResolvedRecord(
      repoPath,
      session.sessionId,
      relPath,
    );
    const { yours, theirs, snapshot } = await this.gitService.readThreeWayBuffers(
      repoPath,
      relPath,
      session.operation,
      existingResolved?.snapshot,
    );

    const chosen = side === 'yours' ? yours : theirs;
    const fullPath = path.join(repoPath, relPath);

    if (chosen === null) {
      await this.gitService.removeFile(repoPath, relPath);
      await this.sessionStore.clearDraft(repoPath, session.sessionId, relPath);
      await this.sessionStore.markResolved(repoPath, session.sessionId, {
        filePath: relPath,
        snapshot,
        resolvedAt: Date.now(),
        wasDeleted: true,
      });
    } else {
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, chosen);
      await this.gitService.stageFile(repoPath, relPath);
      await this.sessionStore.clearDraft(repoPath, session.sessionId, relPath);
      await this.sessionStore.markResolved(repoPath, session.sessionId, {
        filePath: relPath,
        snapshot,
        resolvedAt: Date.now(),
        wasDeleted: false,
      });
    }

    await this.watcher.refresh();
  }

  private async resolveAllSimpleForRepo(repoPath: string): Promise<void> {
    const session = this.watcher.getSessionForRepo(repoPath);
    if (!session) {
      return;
    }

    const configuredEncoding = vscode.workspace
      .getConfiguration('files')
      .get<string>('encoding');

    const unresolved = session.files.filter((f) => !f.resolved);
    let autoResolved = 0;
    let remainingManual = 0;

    for (const file of unresolved) {
      // Only text UU / AA files can be auto-merged safely; leave binary & delete conflicts untouched
      if (file.isBinary || (file.unmergedCode !== 'UU' && file.unmergedCode !== 'AA')) {
        remainingManual++;
        continue;
      }

      const { base, yours, theirs, snapshot } = await this.gitService.readThreeWayBuffers(
        repoPath,
        file.path,
        session.operation,
      );

      const baseDecoded = base
        ? decodeFileBuffer(base, configuredEncoding)
        : decodeFileBuffer(Buffer.alloc(0), configuredEncoding);
      const yoursDecoded = yours
        ? decodeFileBuffer(yours, configuredEncoding)
        : decodeFileBuffer(Buffer.alloc(0), configuredEncoding);
      const theirsDecoded = theirs
        ? decodeFileBuffer(theirs, configuredEncoding)
        : decodeFileBuffer(Buffer.alloc(0), configuredEncoding);

      if (
        baseDecoded.encoding.isBinary ||
        yoursDecoded.encoding.isBinary ||
        theirsDecoded.encoding.isBinary
      ) {
        remainingManual++;
        continue;
      }

      const model = buildThreeWayModel(
        baseDecoded.text,
        yoursDecoded.text,
        theirsDecoded.text,
        'none',
      );
      const { model: merged, remainingConflicts } = resolveSimpleConflicts(model);

      // Strict Spec Section 5.5: ONLY auto-resolve files with 0 remaining conflicts;
      // leave files with real conflicts completely untouched on disk!
      if (remainingConflicts > 0) {
        remainingManual++;
        continue;
      }

      const finalLf = joinLines(merged.resultLines, merged.hasTrailingNewline);
      const targetEncoding = yours ? yoursDecoded.encoding : theirsDecoded.encoding;
      const targetEol = yours ? yoursDecoded.eol : theirsDecoded.eol;
      const outBuf = encodeFileBuffer(finalLf, targetEol, targetEncoding);

      const fullPath = path.join(repoPath, file.path);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, outBuf);
      await this.gitService.stageFile(repoPath, file.path);
      await this.sessionStore.clearDraft(repoPath, session.sessionId, file.path);
      await this.sessionStore.markResolved(repoPath, session.sessionId, {
        filePath: file.path,
        snapshot,
        resolvedAt: Date.now(),
        wasDeleted: false,
      });
      autoResolved++;
    }

    await this.watcher.refresh();
    this.post({
      type: 'conflicts:toast',
      level: autoResolved > 0 ? 'info' : 'warning',
      message: `已自动解决 ${autoResolved} 个文件，剩余 ${remainingManual} 个文件需手动合并`,
    });
  }

  private async handleFinish(repoPath: string): Promise<void> {
    const session = this.watcher.getSessionForRepo(repoPath);
    if (!session) {
      return;
    }

    const unresolvedCount = session.files.filter((f) => !f.resolved).length;
    if (unresolvedCount > 0) {
      this.post({
        type: 'conflicts:toast',
        level: 'warning',
        message: `仍有 ${unresolvedCount} 个冲突文件未解决，请先完成合并。`,
      });
      return;
    }

    if (session.operation === 'merge') {
      const mergeMsg = (await this.gitService.readMergeMessage(repoPath)) ?? '';
      const firstLine = mergeMsg.split(/\r?\n/)[0] || 'Merge commit';
      const picked = await vscode.window.showQuickPick(
        [
          {
            label: '$(check) 提交 Merge Commit（使用默认提交信息）',
            description: firstLine,
            action: 'commit' as const,
          },
          {
            label: '$(source-control) 打开 Source Control 面板手动编辑并提交',
            description: '所有冲突已暂存',
            action: 'scm' as const,
          },
        ],
        {
          placeHolder: '所有合并冲突已解决，选择完成方式',
        },
      );

      if (!picked) {
        return;
      }

      if (picked.action === 'commit') {
        const res = await this.gitService.finishOperation(repoPath, 'merge', 'commit');
        await this.watcher.refresh();
        if (res.completed) {
          void vscode.window.showInformationMessage('Merge 已完成并提交。');
          this.panel?.dispose();
        } else {
          this.post({ type: 'conflicts:toast', level: 'error', message: res.message });
        }
      } else {
        await vscode.commands.executeCommand('workbench.view.scm');
        this.panel?.dispose();
      }
      return;
    }

    if (
      session.operation === 'rebase' ||
      session.operation === 'cherry-pick' ||
      session.operation === 'revert'
    ) {
      const res = await this.gitService.finishOperation(
        repoPath,
        session.operation,
        'continue',
      );
      await this.watcher.refresh();
      if (res.completed) {
        void vscode.window.showInformationMessage(res.message);
        this.panel?.dispose();
      } else if (res.nextConflicts > 0) {
        this.post({
          type: 'conflicts:toast',
          level: 'warning',
          message: `已进入下一提交，发现 ${res.nextConflicts} 个新冲突文件。`,
        });
      } else {
        this.post({ type: 'conflicts:toast', level: 'error', message: res.message });
      }
      return;
    }

    void vscode.window.showInformationMessage('所有 Stash 冲突已解决。');
    this.panel?.dispose();
  }

  private async handleMessage(
    msg: import('../../shared/protocol').WebviewToExtMessage,
  ): Promise<void> {
    try {
      switch (msg.type) {
        case 'conflicts:ready':
          this.pushState();
          break;
        case 'conflicts:selectRepo':
          this.selectedRepoPath = msg.repoPath;
          this.pushState();
          break;
        case 'conflicts:openMerge':
          await this.mergePanelManager.openForFile(msg.repoPath, msg.filePath);
          break;
        case 'conflicts:resolveAllSimple':
          await this.resolveAllSimpleForRepo(msg.repoPath);
          break;
        case 'conflicts:acceptSide':
          await this.acceptSideForFile(msg.repoPath, msg.filePath, msg.side);
          break;
        case 'conflicts:openInEditor': {
          const uri = vscode.Uri.file(path.join(msg.repoPath, msg.filePath));
          await vscode.window.showTextDocument(uri, { preview: false });
          break;
        }
        case 'conflicts:finish':
          await this.handleFinish(msg.repoPath);
          break;
        case 'conflicts:close':
          this.panel?.dispose();
          break;
        default:
          break;
      }
    } catch (err: unknown) {
      const text = err instanceof Error ? err.message : String(err);
      this.post({ type: 'conflicts:toast', level: 'error', message: text });
    }
  }

  dispose(): void {
    this.panel?.dispose();
    this.panel = null;
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
