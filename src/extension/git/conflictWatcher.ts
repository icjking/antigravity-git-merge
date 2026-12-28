import path from 'node:path';
import * as vscode from 'vscode';
import type { ConflictFileItem, RepoConflictSession } from '../../shared/types';
import type { SessionStore } from '../state/sessionStore';
import type { GitService } from './gitService';

interface BuiltinGitRepository {
  rootUri: vscode.Uri;
  state: {
    onDidChange: vscode.Event<void>;
  };
}

interface BuiltinGitApi {
  repositories: BuiltinGitRepository[];
  onDidOpenRepository: vscode.Event<BuiltinGitRepository>;
  onDidCloseRepository: vscode.Event<BuiltinGitRepository>;
}

interface BuiltinGitExtension {
  getAPI(version: 1): BuiltinGitApi;
}

const DEBOUNCE_MS = 250;

export class ConflictWatcher implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  private readonly repoWatchers = new Map<string, vscode.Disposable[]>();
  private readonly statusBarItem: vscode.StatusBarItem;
  private readonly onDidChangeEmitter = new vscode.EventEmitter<RepoConflictSession[]>();

  readonly onDidChangeSessions: vscode.Event<RepoConflictSession[]> =
    this.onDidChangeEmitter.event;

  private sessions: RepoConflictSession[] = [];
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshing = false;
  private pendingRefresh = false;

  constructor(
    private readonly gitService: GitService,
    private readonly sessionStore: SessionStore,
    private readonly onOpenConflictsRequested: (repoPath?: string) => void,
  ) {
    this.statusBarItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Left,
      100,
    );
    this.statusBarItem.command = 'antigravityGitMerge.openConflicts';
    this.disposables.push(this.statusBarItem, this.onDidChangeEmitter);
  }

  async start(): Promise<void> {
    this.disposables.push(
      vscode.workspace.onDidChangeWorkspaceFolders(() => {
        void this.syncRepoWatchers().then(() => this.scheduleRefresh());
      }),
      vscode.window.onDidChangeActiveTextEditor(() => {
        this.updateActiveFileContext();
      }),
    );

    await this.attachBuiltinGitExtension();
    await this.syncRepoWatchers();
    await this.refresh();
  }

  private async attachBuiltinGitExtension(): Promise<void> {
    try {
      const gitExt = vscode.extensions.getExtension<BuiltinGitExtension>('vscode.git');
      if (!gitExt) {
        return;
      }
      if (!gitExt.isActive) {
        await gitExt.activate();
      }
      const api = gitExt.exports?.getAPI?.(1);
      if (!api) {
        return;
      }

      const hookRepo = (repo: BuiltinGitRepository) => {
        const sub = repo.state.onDidChange(() => this.scheduleRefresh());
        this.disposables.push(sub);
      };

      for (const repo of api.repositories) {
        hookRepo(repo);
      }

      this.disposables.push(
        api.onDidOpenRepository((repo) => {
          hookRepo(repo);
          void this.syncRepoWatchers().then(() => this.scheduleRefresh());
        }),
        api.onDidCloseRepository(() => {
          void this.syncRepoWatchers().then(() => this.scheduleRefresh());
        }),
      );
    } catch {
      // Fall back silently to direct workspace discovery + FileSystemWatcher
    }
  }

  private async discoverRepoRoots(): Promise<string[]> {
    const roots = new Set<string>();

    try {
      const gitExt = vscode.extensions.getExtension<BuiltinGitExtension>('vscode.git');
      if (gitExt?.isActive) {
        const api = gitExt.exports?.getAPI?.(1);
        for (const repo of api?.repositories ?? []) {
          roots.add(repo.rootUri.fsPath);
        }
      }
    } catch {
      // Ignore
    }

    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      const root = await this.gitService.findRepoRoot(folder.uri.fsPath);
      if (root) {
        roots.add(root);
      }
    }

    return Array.from(roots).sort();
  }

  private async syncRepoWatchers(): Promise<void> {
    const roots = await this.discoverRepoRoots();
    const rootSet = new Set(roots);

    for (const [repoPath, watchers] of this.repoWatchers.entries()) {
      if (!rootSet.has(repoPath)) {
        for (const w of watchers) {
          w.dispose();
        }
        this.repoWatchers.delete(repoPath);
      }
    }

    for (const repoPath of roots) {
      if (this.repoWatchers.has(repoPath)) {
        continue;
      }
      try {
        const gitDir = await this.gitService.getGitDir(repoPath);
        const pattern = new vscode.RelativePattern(
          vscode.Uri.file(gitDir),
          '{index,MERGE_HEAD,REBASE_HEAD,CHERRY_PICK_HEAD,REVERT_HEAD,MERGE_MSG,rebase-merge/**,rebase-apply/**}',
        );
        const watcher = vscode.workspace.createFileSystemWatcher(pattern);
        const onChange = () => this.scheduleRefresh();
        const subs = [
          watcher,
          watcher.onDidChange(onChange),
          watcher.onDidCreate(onChange),
          watcher.onDidDelete(onChange),
        ];
        this.repoWatchers.set(repoPath, subs);
      } catch {
        // Ignore non-git or inaccessible folder
      }
    }
  }

  scheduleRefresh(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.refresh();
    }, DEBOUNCE_MS);
  }

  async refresh(): Promise<RepoConflictSession[]> {
    if (this.refreshing) {
      this.pendingRefresh = true;
      return this.sessions;
    }
    this.refreshing = true;

    try {
      const roots = await this.discoverRepoRoots();
      const nextSessions: RepoConflictSession[] = [];

      for (const repoPath of roots) {
        const rawSession = await this.gitService.detectConflictSession(repoPath);
        if (!rawSession) {
          await this.sessionStore.syncActiveSession(repoPath, null);
          continue;
        }

        await this.sessionStore.syncActiveSession(repoPath, rawSession.sessionId);

        const unresolvedPaths = new Set(rawSession.files.map((f) => f.path));
        const mergedFiles: ConflictFileItem[] = rawSession.files.map((f) => ({
          ...f,
          hasDraft: this.sessionStore.hasDraft(repoPath, rawSession.sessionId, f.path),
        }));

        // Append resolved files recorded during this conflict session so they stay in Resolved group
        const resolvedRecords = this.sessionStore.getResolvedRecords(
          repoPath,
          rawSession.sessionId,
        );
        for (const rec of resolvedRecords) {
          if (unresolvedPaths.has(rec.filePath)) {
            continue;
          }
          const lastSlash = rec.filePath.lastIndexOf('/');
          const fileName = lastSlash >= 0 ? rec.filePath.slice(lastSlash + 1) : rec.filePath;
          const dirPath = lastSlash >= 0 ? rec.filePath.slice(0, lastSlash) : '';
          mergedFiles.push({
            path: rec.filePath,
            fileName,
            dirPath,
            unmergedCode: rec.snapshot.unmergedCode,
            yoursStatus: rec.snapshot.yoursStatus,
            theirsStatus: rec.snapshot.theirsStatus,
            isBinary:
              rec.snapshot.yoursStatus === 'Binary' ||
              rec.snapshot.theirsStatus === 'Binary',
            resolved: true,
            snapshot: rec.snapshot,
          });
        }

        // Only surface a session if it has unresolved conflicts OR previously resolved files awaiting finish
        if (mergedFiles.length > 0 || rawSession.operation !== 'stash') {
          nextSessions.push({
            ...rawSession,
            files: mergedFiles,
          });
        }

        // Trigger once-per-session toast when unresolved conflicts appear
        const unresolvedCount = rawSession.files.length;
        if (
          unresolvedCount > 0 &&
          !this.sessionStore.hasNotifiedSession(repoPath, rawSession.sessionId)
        ) {
          await this.sessionStore.markNotifiedSession(repoPath, rawSession.sessionId);
          void vscode.window
            .showWarningMessage(
              `发现 ${unresolvedCount} 个合并冲突文件（${rawSession.repoName}）`,
              '打开 Conflicts',
              '忽略',
            )
            .then((choice) => {
              if (choice === '打开 Conflicts') {
                this.onOpenConflictsRequested(repoPath);
              }
            });
        }
      }

      this.sessions = nextSessions;
      this.updateStatusBar();
      this.updateActiveFileContext();
      this.onDidChangeEmitter.fire(this.sessions);
      return this.sessions;
    } finally {
      this.refreshing = false;
      if (this.pendingRefresh) {
        this.pendingRefresh = false;
        void this.refresh();
      }
    }
  }

  getSessions(): RepoConflictSession[] {
    return this.sessions;
  }

  getSessionForRepo(repoPath: string): RepoConflictSession | undefined {
    return this.sessions.find((s) => s.repoPath === repoPath);
  }

  isFileConflicted(fsPath: string): boolean {
    const resolved = path.resolve(fsPath);
    for (const session of this.sessions) {
      const rel = path.relative(session.repoPath, resolved).replace(/\\/g, '/');
      if (
        !rel.startsWith('..') &&
        session.files.some((f) => !f.resolved && f.path === rel)
      ) {
        return true;
      }
    }
    return false;
  }

  private updateStatusBar(): void {
    const totalUnresolved = this.sessions.reduce(
      (sum, s) => sum + s.files.filter((f) => !f.resolved).length,
      0,
    );
    if (totalUnresolved > 0) {
      this.statusBarItem.text = `$(git-merge) ${totalUnresolved} Conflict${totalUnresolved > 1 ? 's' : ''}`;
      this.statusBarItem.tooltip = 'Open Antigravity Git Merge Conflicts';
      this.statusBarItem.backgroundColor = new vscode.ThemeColor(
        'statusBarItem.warningBackground',
      );
      this.statusBarItem.show();
    } else if (this.sessions.length > 0) {
      this.statusBarItem.text = `$(git-merge) Merge Ready`;
      this.statusBarItem.tooltip = 'All conflicts resolved — click to finish merge';
      this.statusBarItem.backgroundColor = undefined;
      this.statusBarItem.show();
    } else {
      this.statusBarItem.hide();
    }
  }

  private updateActiveFileContext(): void {
    const activeUri = vscode.window.activeTextEditor?.document.uri;
    const isConflicted =
      activeUri?.scheme === 'file' ? this.isFileConflicted(activeUri.fsPath) : false;
    void vscode.commands.executeCommand(
      'setContext',
      'antigravityGitMerge.activeFileConflicted',
      isConflicted,
    );
  }

  dispose(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    for (const watchers of this.repoWatchers.values()) {
      for (const w of watchers) {
        w.dispose();
      }
    }
    this.repoWatchers.clear();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
