import type { EolType, MergeHunk, StageOidSnapshot } from '../../shared/types';

export interface StateMemento {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Thenable<void> | Promise<void>;
}

export interface SavedDraft {
  filePath: string;
  resultText: string;
  resultEol: EolType;
  hunks: MergeHunk[];
  diskChecksum?: string;
  savedToDisk: boolean;
  updatedAt: number;
}

export interface ResolvedRecord {
  filePath: string;
  snapshot: StageOidSnapshot;
  resolvedAt: number;
  wasDeleted: boolean;
}

interface RepoSessionData {
  sessionId: string;
  notified: boolean;
  drafts: Record<string, SavedDraft>;
  resolved: Record<string, ResolvedRecord>;
}

type RootStoreData = Record<string, RepoSessionData>;

const STORAGE_KEY = 'antigravityGitMerge.sessions.v1';

export class SessionStore {
  constructor(private readonly memento: StateMemento) {}

  private readAll(): RootStoreData {
    const raw = this.memento.get<RootStoreData>(STORAGE_KEY);
    if (!raw || typeof raw !== 'object') {
      return {};
    }
    return raw;
  }

  private async writeAll(data: RootStoreData): Promise<void> {
    await this.memento.update(STORAGE_KEY, data);
  }

  async syncActiveSession(repoPath: string, sessionId: string | null): Promise<void> {
    const all = { ...this.readAll() };
    const existing = all[repoPath];

    if (!sessionId) {
      if (existing) {
        delete all[repoPath];
        await this.writeAll(all);
      }
      return;
    }

    if (!existing || existing.sessionId !== sessionId) {
      all[repoPath] = {
        sessionId,
        notified: false,
        drafts: {},
        resolved: {},
      };
      await this.writeAll(all);
    }
  }

  async saveDraft(
    repoPath: string,
    sessionId: string,
    draft: SavedDraft,
  ): Promise<void> {
    const all = { ...this.readAll() };
    const entry =
      all[repoPath] && all[repoPath].sessionId === sessionId
        ? {
            ...all[repoPath],
            drafts: { ...all[repoPath].drafts },
            resolved: { ...all[repoPath].resolved },
          }
        : { sessionId, notified: false, drafts: {}, resolved: {} };

    entry.drafts[draft.filePath] = draft;
    all[repoPath] = entry;
    await this.writeAll(all);
  }

  getDraft(
    repoPath: string,
    sessionId: string,
    filePath: string,
  ): SavedDraft | undefined {
    const entry = this.readAll()[repoPath];
    if (!entry || entry.sessionId !== sessionId) {
      return undefined;
    }
    return entry.drafts[filePath];
  }

  hasDraft(repoPath: string, sessionId: string, filePath: string): boolean {
    return this.getDraft(repoPath, sessionId, filePath) !== undefined;
  }

  async clearDraft(
    repoPath: string,
    sessionId: string,
    filePath: string,
  ): Promise<void> {
    const all = { ...this.readAll() };
    const entry = all[repoPath];
    if (!entry || entry.sessionId !== sessionId || !entry.drafts[filePath]) {
      return;
    }
    const nextDrafts = { ...entry.drafts };
    delete nextDrafts[filePath];
    all[repoPath] = { ...entry, drafts: nextDrafts };
    await this.writeAll(all);
  }

  async markResolved(
    repoPath: string,
    sessionId: string,
    record: ResolvedRecord,
  ): Promise<void> {
    const all = { ...this.readAll() };
    const entry =
      all[repoPath] && all[repoPath].sessionId === sessionId
        ? {
            ...all[repoPath],
            drafts: { ...all[repoPath].drafts },
            resolved: { ...all[repoPath].resolved },
          }
        : { sessionId, notified: false, drafts: {}, resolved: {} };

    entry.resolved[record.filePath] = record;
    all[repoPath] = entry;
    await this.writeAll(all);
  }

  getResolvedRecords(repoPath: string, sessionId: string): ResolvedRecord[] {
    const entry = this.readAll()[repoPath];
    if (!entry || entry.sessionId !== sessionId) {
      return [];
    }
    return Object.values(entry.resolved).sort((a, b) =>
      a.filePath.localeCompare(b.filePath),
    );
  }

  getResolvedRecord(
    repoPath: string,
    sessionId: string,
    filePath: string,
  ): ResolvedRecord | undefined {
    const entry = this.readAll()[repoPath];
    if (!entry || entry.sessionId !== sessionId) {
      return undefined;
    }
    return entry.resolved[filePath];
  }

  hasNotifiedSession(repoPath: string, sessionId: string): boolean {
    const entry = this.readAll()[repoPath];
    return Boolean(entry && entry.sessionId === sessionId && entry.notified);
  }

  async markNotifiedSession(repoPath: string, sessionId: string): Promise<void> {
    const all = { ...this.readAll() };
    const entry =
      all[repoPath] && all[repoPath].sessionId === sessionId
        ? { ...all[repoPath] }
        : { sessionId, notified: false, drafts: {}, resolved: {} };
    entry.notified = true;
    all[repoPath] = entry;
    await this.writeAll(all);
  }
}
