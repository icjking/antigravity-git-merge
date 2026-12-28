import { describe, it, expect } from 'vitest';
import { SessionStore, type StateMemento } from '../../src/extension/state/sessionStore';

function createMemoryMemento(): StateMemento {
  const map = new Map<string, unknown>();
  return {
    get<T>(key: string): T | undefined {
      return map.get(key) as T | undefined;
    },
    async update(key: string, value: unknown): Promise<void> {
      if (value === undefined) {
        map.delete(key);
      } else {
        map.set(key, JSON.parse(JSON.stringify(value)));
      }
    },
  };
}

describe('SessionStore persistence', () => {
  it('saves and retrieves auto-drafts and Save-and-Close disk-checksum drafts', async () => {
    const memento = createMemoryMemento();
    const store = new SessionStore(memento);

    await store.syncActiveSession('/repoA', 'merge:h1:h2');
    await store.saveDraft('/repoA', 'merge:h1:h2', {
      filePath: 'src/a.vue',
      resultText: 'draft text\n',
      resultEol: 'LF',
      hunks: [],
      savedToDisk: false,
      updatedAt: 1000,
    });

    expect(store.getDraft('/repoA', 'merge:h1:h2', 'src/a.vue')?.resultText).toBe('draft text\n');

    await store.saveDraft('/repoA', 'merge:h1:h2', {
      filePath: 'src/a.vue',
      resultText: 'disk text\n',
      resultEol: 'CRLF',
      hunks: [],
      diskChecksum: 'abc123',
      savedToDisk: true,
      updatedAt: 2000,
    });

    const reloaded = new SessionStore(memento);
    const saved = reloaded.getDraft('/repoA', 'merge:h1:h2', 'src/a.vue');
    expect(saved?.savedToDisk).toBe(true);
    expect(saved?.diskChecksum).toBe('abc123');
    expect(saved?.resultEol).toBe('CRLF');

    await reloaded.clearDraft('/repoA', 'merge:h1:h2', 'src/a.vue');
    expect(reloaded.getDraft('/repoA', 'merge:h1:h2', 'src/a.vue')).toBeUndefined();
  });

  it('persists pre-stage resolved OID snapshots across simulated IDE reload', async () => {
    const memento = createMemoryMemento();
    const store = new SessionStore(memento);

    await store.syncActiveSession('/repoA', 'merge:h1:h2');
    await store.markResolved('/repoA', 'merge:h1:h2', {
      filePath: 'src/socket.js',
      snapshot: {
        baseOid: '111',
        yoursOid: '222',
        theirsOid: '333',
        yoursStatus: 'Modified',
        theirsStatus: 'Modified',
        unmergedCode: 'UU',
      },
      resolvedAt: 12345,
      wasDeleted: false,
    });

    const reloaded = new SessionStore(memento);
    const resolved = reloaded.getResolvedRecords('/repoA', 'merge:h1:h2');
    expect(resolved).toHaveLength(1);
    expect(resolved[0].filePath).toBe('src/socket.js');
    expect(resolved[0].snapshot.theirsOid).toBe('333');
  });

  it('prunes stale drafts and resolved records when session changes or ends without touching other repos', async () => {
    const memento = createMemoryMemento();
    const store = new SessionStore(memento);

    await store.syncActiveSession('/repoA', 'merge:a1:a2');
    await store.syncActiveSession('/repoB', 'merge:b1:b2');
    await store.markResolved('/repoA', 'merge:a1:a2', {
      filePath: 'a.js',
      snapshot: {
        baseOid: '1',
        yoursOid: '2',
        theirsOid: '3',
        yoursStatus: 'Modified',
        theirsStatus: 'Modified',
        unmergedCode: 'UU',
      },
      resolvedAt: 1,
      wasDeleted: false,
    });
    await store.markResolved('/repoB', 'merge:b1:b2', {
      filePath: 'b.js',
      snapshot: {
        baseOid: '4',
        yoursOid: '5',
        theirsOid: '6',
        yoursStatus: 'Modified',
        theirsStatus: 'Modified',
        unmergedCode: 'UU',
      },
      resolvedAt: 2,
      wasDeleted: false,
    });

    // Advance repoA to a new conflict session
    await store.syncActiveSession('/repoA', 'rebase:a3:a4');
    expect(store.getResolvedRecords('/repoA', 'merge:a1:a2')).toEqual([]);
    expect(store.getResolvedRecords('/repoB', 'merge:b1:b2')).toHaveLength(1);

    // Clear repoB session
    await store.syncActiveSession('/repoB', null);
    expect(store.getResolvedRecords('/repoB', 'merge:b1:b2')).toEqual([]);
  });

  it('tracks once-per-session conflict notification cleanly', async () => {
    const memento = createMemoryMemento();
    const store = new SessionStore(memento);

    await store.syncActiveSession('/repoA', 'merge:h1:h2');
    expect(store.hasNotifiedSession('/repoA', 'merge:h1:h2')).toBe(false);
    await store.markNotifiedSession('/repoA', 'merge:h1:h2');
    expect(store.hasNotifiedSession('/repoA', 'merge:h1:h2')).toBe(true);
    expect(store.hasNotifiedSession('/repoA', 'merge:h1:h3')).toBe(false);
  });
});
