import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, it, expect, afterEach } from 'vitest';
import { GitService } from '../../src/extension/git/gitService';

const tempDirs: string[] = [];

async function makeTempRepo(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'agy-git-merge-'));
  tempDirs.push(dir);
  runGit(dir, ['init', '-b', 'main']);
  runGit(dir, ['config', 'user.name', 'Test User']);
  runGit(dir, ['config', 'user.email', 'test@example.com']);
  runGit(dir, ['config', 'commit.gpgsign', 'false']);
  return dir;
}

function runGit(cwd: string, args: string[], allowFail = false): string {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (err: unknown) {
    if (allowFail) {
      return '';
    }
    throw err;
  }
}

async function writeRepoFile(repo: string, rel: string, content: string | Buffer): Promise<void> {
  const full = path.join(repo, rel);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content);
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('GitService integration tests', () => {
  const git = new GitService();

  it('detects merge conflict, reads 3 stages, captures OID snapshot before git add, and reads blobs afterward', async () => {
    const repo = await makeTempRepo();
    await writeRepoFile(repo, 'src/pages/TaskDialog.vue', 'span: 8,\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'base']);

    runGit(repo, ['checkout', '-b', 'feature/layout']);
    await writeRepoFile(repo, 'src/pages/TaskDialog.vue', 'colProps: { span: 8 },\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'theirs change']);

    runGit(repo, ['checkout', 'main']);
    await writeRepoFile(repo, 'src/pages/TaskDialog.vue', 'span: 12,\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'yours change']);

    runGit(repo, ['merge', 'feature/layout'], true);

    const session = await git.detectConflictSession(repo);
    expect(session).not.toBeNull();
    expect(session!.operation).toBe('merge');
    expect(session!.yoursBranch).toBe('main');
    expect(session!.theirsBranch).toBe('feature/layout');
    expect(session!.bannerParts).toEqual({
      prefix: 'Merging branch ',
      primaryRef: 'feature/layout',
      middle: ' into branch ',
      secondaryRef: 'main',
    });
    expect(session!.files).toHaveLength(1);
    expect(session!.files[0].yoursStatus).toBe('Modified');
    expect(session!.files[0].theirsStatus).toBe('Modified');

    const threeWay = await git.readThreeWayBuffers(
      repo,
      'src/pages/TaskDialog.vue',
      'merge',
    );
    expect(threeWay.base?.toString('utf8')).toBe('span: 8,\n');
    expect(threeWay.yours?.toString('utf8')).toBe('span: 12,\n');
    expect(threeWay.theirs?.toString('utf8')).toBe('colProps: { span: 8 },\n');
    expect(threeWay.snapshot.baseOid).toBeTruthy();
    expect(threeWay.snapshot.yoursOid).toBeTruthy();
    expect(threeWay.snapshot.theirsOid).toBeTruthy();

    // Stage resolved file, which deletes :1:/:2:/:3: from index
    await writeRepoFile(repo, 'src/pages/TaskDialog.vue', 'colProps: { span: 12 },\n');
    await git.stageFile(repo, 'src/pages/TaskDialog.vue');

    // Original blobs remain readable via captured snapshot OIDs!
    const reopened = await git.readThreeWayBuffers(
      repo,
      'src/pages/TaskDialog.vue',
      'merge',
      threeWay.snapshot,
    );
    expect(reopened.base?.toString('utf8')).toBe('span: 8,\n');
    expect(reopened.yours?.toString('utf8')).toBe('span: 12,\n');
    expect(reopened.theirs?.toString('utf8')).toBe('colProps: { span: 8 },\n');
  });

  it('handles Unicode and spaces in file paths cleanly via NUL-delimited git output', async () => {
    const repo = await makeTempRepo();
    const rel = 'src/pages/审批流/表单 配置.vue';
    await writeRepoFile(repo, rel, 'title: "初始"\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'base']);

    runGit(repo, ['checkout', '-b', 'feat-zh']);
    await writeRepoFile(repo, rel, 'title: "对方"\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'theirs']);

    runGit(repo, ['checkout', 'main']);
    await writeRepoFile(repo, rel, 'title: "本地"\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'yours']);

    runGit(repo, ['merge', 'feat-zh'], true);

    const session = await git.detectConflictSession(repo);
    expect(session).not.toBeNull();
    expect(session!.files[0].path).toBe(rel);
    expect(session!.files[0].fileName).toBe('表单 配置.vue');
    expect(session!.files[0].dirPath).toBe('src/pages/审批流');

    const buffers = await git.readThreeWayBuffers(repo, rel, 'merge');
    expect(buffers.yours?.toString('utf8')).toBe('title: "本地"\n');
    expect(buffers.theirs?.toString('utf8')).toBe('title: "对方"\n');

    await writeRepoFile(repo, rel, 'title: "合并完成"\n');
    await git.stageFile(repo, rel);
    const afterFiles = await git.getUnmergedFiles(repo, 'merge');
    expect(afterFiles).toHaveLength(0);
  });

  it('swaps Ours/Theirs during multi-commit rebase and continues non-interactively without hanging', async () => {
    const repo = await makeTempRepo();
    await writeRepoFile(repo, 'a.txt', 'base-a\n');
    await writeRepoFile(repo, 'b.txt', 'base-b\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'base']);

    // Feature branch with 2 commits that will both conflict on rebase
    runGit(repo, ['checkout', '-b', 'my-feature']);
    await writeRepoFile(repo, 'a.txt', 'my-commit-1\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'my commit 1']);

    await writeRepoFile(repo, 'b.txt', 'my-commit-2\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'my commit 2']);

    // Upstream target branch modifies both a.txt and b.txt
    runGit(repo, ['checkout', 'main']);
    await writeRepoFile(repo, 'a.txt', 'upstream-a\n');
    await writeRepoFile(repo, 'b.txt', 'upstream-b\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'upstream updates']);

    // Rebase my-feature onto main -> conflicts on commit 1 (a.txt)
    runGit(repo, ['checkout', 'my-feature']);
    runGit(repo, ['rebase', 'main'], true);

    const session1 = await git.detectConflictSession(repo);
    expect(session1).not.toBeNull();
    expect(session1!.operation).toBe('rebase');
    expect(session1!.yoursBranch).toBe('my-feature');

    // CRITICAL: During rebase, Yours (Left) MUST be user's commit (:3:) and Theirs (Right) MUST be upstream (:2:)!
    const buf1 = await git.readThreeWayBuffers(repo, 'a.txt', 'rebase');
    expect(buf1.yours?.toString('utf8')).toBe('my-commit-1\n');
    expect(buf1.theirs?.toString('utf8')).toBe('upstream-a\n');

    // Resolve commit 1 and run non-interactive rebase --continue -> should advance to commit 2 conflict (b.txt)!
    await writeRepoFile(repo, 'a.txt', 'resolved-a\n');
    await git.stageFile(repo, 'a.txt');
    const step1 = await git.finishOperation(repo, 'rebase', 'continue');
    expect(step1.completed).toBe(false);
    expect(step1.nextConflicts).toBe(1);

    // Resolve commit 2 (b.txt) and finish rebase cleanly!
    const buf2 = await git.readThreeWayBuffers(repo, 'b.txt', 'rebase');
    expect(buf2.yours?.toString('utf8')).toBe('my-commit-2\n');
    expect(buf2.theirs?.toString('utf8')).toBe('upstream-b\n');
    await writeRepoFile(repo, 'b.txt', 'resolved-b\n');
    await git.stageFile(repo, 'b.txt');

    const step2 = await git.finishOperation(repo, 'rebase', 'continue');
    expect(step2.completed).toBe(true);
    expect(step2.nextConflicts).toBe(0);
  });

  it('detects cherry-pick conflict and completes non-interactively', async () => {
    const repo = await makeTempRepo();
    await writeRepoFile(repo, 'f.js', 'const v = 1;\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'base']);

    runGit(repo, ['checkout', '-b', 'pick-src']);
    await writeRepoFile(repo, 'f.js', 'const v = 2;\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'picked commit']);
    const pickSha = runGit(repo, ['rev-parse', 'HEAD']).trim();

    runGit(repo, ['checkout', 'main']);
    await writeRepoFile(repo, 'f.js', 'const v = 3;\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'local commit']);

    runGit(repo, ['cherry-pick', pickSha], true);

    const session = await git.detectConflictSession(repo);
    expect(session).not.toBeNull();
    expect(session!.operation).toBe('cherry-pick');
    const details = await git.getCommitDetails(repo, 'CHERRY_PICK_HEAD', 'pick-src');
    expect(details?.subject).toBe('picked commit');

    await writeRepoFile(repo, 'f.js', 'const v = 23;\n');
    await git.stageFile(repo, 'f.js');
    const fin = await git.finishOperation(repo, 'cherry-pick', 'continue');
    expect(fin.completed).toBe(true);
  });

  it('detects UD (modify/delete), AA (both added), and binary conflicts and supports removeFile', async () => {
    const repo = await makeTempRepo();
    await writeRepoFile(repo, 'del.txt', 'orig\n');
    await writeRepoFile(repo, 'img.bin', Buffer.from([0x00, 0x01, 0x02]));
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'base']);

    runGit(repo, ['checkout', '-b', 'other']);
    runGit(repo, ['rm', 'del.txt']);
    await writeRepoFile(repo, 'both.txt', 'theirs-added\n');
    await writeRepoFile(repo, 'img.bin', Buffer.from([0x00, 0x01, 0x99]));
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'other']);

    runGit(repo, ['checkout', 'main']);
    await writeRepoFile(repo, 'del.txt', 'yours-modified\n');
    await writeRepoFile(repo, 'both.txt', 'yours-added\n');
    await writeRepoFile(repo, 'img.bin', Buffer.from([0x00, 0x01, 0x77]));
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'yours']);

    runGit(repo, ['merge', 'other'], true);

    const session = await git.detectConflictSession(repo);
    expect(session).not.toBeNull();
    const byPath = new Map(session!.files.map((f) => [f.path, f]));

    expect(byPath.get('del.txt')?.unmergedCode).toBe('UD');
    expect(byPath.get('del.txt')?.yoursStatus).toBe('Modified');
    expect(byPath.get('del.txt')?.theirsStatus).toBe('Deleted');

    expect(byPath.get('both.txt')?.unmergedCode).toBe('AA');
    expect(byPath.get('both.txt')?.yoursStatus).toBe('Added');
    expect(byPath.get('both.txt')?.theirsStatus).toBe('Added');

    expect(byPath.get('img.bin')?.isBinary).toBe(true);
    expect(byPath.get('img.bin')?.yoursStatus).toBe('Binary');

    await git.removeFile(repo, 'del.txt');
    const afterRemove = await git.getUnmergedFiles(repo, 'merge');
    expect(afterRemove.some((f) => f.path === 'del.txt')).toBe(false);
  });

  it('detects stash apply conflicts as operation stash', async () => {
    const repo = await makeTempRepo();
    await writeRepoFile(repo, 's.txt', 'v1\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'base']);

    await writeRepoFile(repo, 's.txt', 'stashed\n');
    runGit(repo, ['stash', 'push', '-m', 'wip']);

    await writeRepoFile(repo, 's.txt', 'committed\n');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'local']);

    runGit(repo, ['stash', 'apply'], true);

    const session = await git.detectConflictSession(repo);
    expect(session).not.toBeNull();
    expect(session!.operation).toBe('stash');
    expect(session!.files).toHaveLength(1);
    expect(session!.files[0].path).toBe('s.txt');
  });
});
