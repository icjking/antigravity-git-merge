import path from 'node:path';
import * as vscode from 'vscode';
import { ConflictWatcher } from './git/conflictWatcher';
import { GitService } from './git/gitService';
import { ConflictsPanelManager } from './panels/conflictsPanel';
import { MergePanelManager } from './panels/mergePanel';
import { SessionStore } from './state/sessionStore';

function extractUri(arg: unknown): vscode.Uri | undefined {
  if (arg instanceof vscode.Uri) {
    return arg;
  }
  if (arg && typeof arg === 'object' && 'resourceUri' in arg) {
    const candidate = (arg as { resourceUri?: unknown }).resourceUri;
    if (candidate instanceof vscode.Uri) {
      return candidate;
    }
  }
  return vscode.window.activeTextEditor?.document.uri;
}

export function activate(context: vscode.ExtensionContext): void {
  const gitService = new GitService();
  const sessionStore = new SessionStore(context.workspaceState);

  let conflictsPanel: ConflictsPanelManager | null = null;
  const watcher = new ConflictWatcher(gitService, sessionStore, (repoPath) => {
    conflictsPanel?.openOrReveal(repoPath);
  });

  const mergePanel = new MergePanelManager(
    context.extensionUri,
    gitService,
    watcher,
    sessionStore,
  );

  conflictsPanel = new ConflictsPanelManager(
    context.extensionUri,
    gitService,
    watcher,
    sessionStore,
    mergePanel,
  );

  mergePanel.setOnAfterFileResolved(() => {
    conflictsPanel?.revealIfOpen();
  });

  const resolveRepoAndRel = async (
    arg: unknown,
  ): Promise<{ repoPath: string; relPath: string } | null> => {
    const uri = extractUri(arg);
    if (!uri || uri.scheme !== 'file') {
      void vscode.window.showWarningMessage('请先选择一个存在合并冲突的文件。');
      return null;
    }
    const repoPath = await gitService.findRepoRoot(uri.fsPath);
    if (!repoPath) {
      void vscode.window.showWarningMessage('当前文件不在 Git 仓库中。');
      return null;
    }
    const relPath = path.relative(repoPath, uri.fsPath).replace(/\\/g, '/');
    return { repoPath, relPath };
  };

  context.subscriptions.push(
    watcher,
    mergePanel,
    conflictsPanel,

    vscode.commands.registerCommand('antigravityGitMerge.openConflicts', async () => {
      await watcher.refresh();
      conflictsPanel?.openOrReveal();
    }),

    vscode.commands.registerCommand(
      'antigravityGitMerge.mergeCurrentFile',
      async (arg?: unknown) => {
        const target = await resolveRepoAndRel(arg);
        if (!target) {
          return;
        }
        await watcher.refresh();
        await mergePanel.openForFile(target.repoPath, target.relPath);
      },
    ),

    vscode.commands.registerCommand(
      'antigravityGitMerge.acceptYours',
      async (arg?: unknown) => {
        const target = await resolveRepoAndRel(arg);
        if (!target) {
          return;
        }
        await conflictsPanel?.acceptSideForFile(target.repoPath, target.relPath, 'yours');
        void vscode.window.showInformationMessage(`已采用 Yours 版本：${target.relPath}`);
      },
    ),

    vscode.commands.registerCommand(
      'antigravityGitMerge.acceptTheirs',
      async (arg?: unknown) => {
        const target = await resolveRepoAndRel(arg);
        if (!target) {
          return;
        }
        await conflictsPanel?.acceptSideForFile(
          target.repoPath,
          target.relPath,
          'theirs',
        );
        void vscode.window.showInformationMessage(`已采用 Theirs 版本：${target.relPath}`);
      },
    ),
  );

  void watcher.start();
}

export function deactivate(): void {
  // All disposables are automatically cleaned up via context.subscriptions
}
