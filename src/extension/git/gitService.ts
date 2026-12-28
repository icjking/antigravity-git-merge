import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  CommitDetails,
  ConflictFileItem,
  FileChangeStatus,
  GitOperationType,
  RepoConflictSession,
  StageOidSnapshot,
} from '../../shared/types';
import { decodeFileBuffer } from '../../core/encoding';
import { execGit } from './gitExec';

const UNMERGED_CODES = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function readTrimmed(p: string): Promise<string | null> {
  try {
    const raw = await fs.readFile(p, 'utf8');
    return raw.trim();
  } catch {
    return null;
  }
}

function mapUnmergedCodeToStatuses(
  code: string,
  operation: GitOperationType,
): { yoursStatus: FileChangeStatus; theirsStatus: FileChangeStatus } {
  const mapPair = (c: string): [FileChangeStatus, FileChangeStatus] => {
    switch (c) {
      case 'UU':
        return ['Modified', 'Modified'];
      case 'AA':
        return ['Added', 'Added'];
      case 'DD':
        return ['Deleted', 'Deleted'];
      case 'UD':
        return ['Modified', 'Deleted'];
      case 'DU':
        return ['Deleted', 'Modified'];
      case 'AU':
        return ['Added', 'Modified'];
      case 'UA':
        return ['Modified', 'Added'];
      default:
        return ['Modified', 'Modified'];
    }
  };

  const [s2, s3] = mapPair(code);
  // During rebase, :2: is upstream (Theirs) and :3: is user's replayed commit (Yours)
  if (operation === 'rebase') {
    return { yoursStatus: s3, theirsStatus: s2 };
  }
  return { yoursStatus: s2, theirsStatus: s3 };
}

function parseMergeBranchFromMsg(mergeMsg: string | null): string | null {
  if (!mergeMsg) {
    return null;
  }
  const firstLine = mergeMsg.split(/\r?\n/)[0]?.trim() ?? '';
  const patterns = [
    /^Merge branch '([^']+)'/,
    /^Merge remote-tracking branch '([^']+)'/,
    /^Merge tag '([^']+)'/,
    /^Merge pull request (#\d+)/,
    /^Merge commit '([^']+)'/,
  ];
  for (const re of patterns) {
    const m = firstLine.match(re);
    if (m?.[1]) {
      return m[1];
    }
  }
  return null;
}

export class GitService {
  async findRepoRoot(fsPath: string): Promise<string | null> {
    let cwd = fsPath;
    try {
      const stat = await fs.stat(fsPath);
      if (!stat.isDirectory()) {
        cwd = path.dirname(fsPath);
      }
    } catch {
      cwd = path.dirname(fsPath);
    }

    const res = await execGit(cwd, ['rev-parse', '--show-toplevel'], {
      allowFailure: true,
    });
    if (res.exitCode !== 0) {
      return null;
    }
    return res.stdout.toString('utf8').trim() || null;
  }

  async getGitDir(repoPath: string): Promise<string> {
    const res = await execGit(repoPath, ['rev-parse', '--git-dir']);
    const raw = res.stdout.toString('utf8').trim();
    return path.isAbsolute(raw) ? raw : path.resolve(repoPath, raw);
  }

  private async getCurrentBranch(repoPath: string): Promise<string> {
    const sym = await execGit(repoPath, ['symbolic-ref', '--short', 'HEAD'], {
      allowFailure: true,
    });
    if (sym.exitCode === 0 && sym.stdout.toString('utf8').trim()) {
      return sym.stdout.toString('utf8').trim();
    }
    const short = await execGit(repoPath, ['rev-parse', '--short', 'HEAD'], {
      allowFailure: true,
    });
    return short.stdout.toString('utf8').trim() || 'HEAD';
  }

  private async resolveShortRefName(repoPath: string, oid: string): Promise<string> {
    const res = await execGit(
      repoPath,
      ['name-rev', '--name-only', '--no-undefined', '--refs=refs/heads/*', oid],
      { allowFailure: true },
    );
    const name = res.stdout.toString('utf8').trim();
    if (res.exitCode === 0 && name && !name.includes('~') && !name.includes('^')) {
      return name;
    }
    return oid.slice(0, 7);
  }

  async detectConflictSession(repoPath: string): Promise<RepoConflictSession | null> {
    const gitDir = await this.getGitDir(repoPath);

    const hasRebaseMerge = await pathExists(path.join(gitDir, 'rebase-merge'));
    const hasRebaseApply = await pathExists(path.join(gitDir, 'rebase-apply'));
    const hasMergeHead = await pathExists(path.join(gitDir, 'MERGE_HEAD'));
    const hasCherryPick = await pathExists(path.join(gitDir, 'CHERRY_PICK_HEAD'));
    const hasRevertHead = await pathExists(path.join(gitDir, 'REVERT_HEAD'));

    let operation: GitOperationType | null = null;
    if (hasRebaseMerge || hasRebaseApply) {
      operation = 'rebase';
    } else if (hasMergeHead) {
      operation = 'merge';
    } else if (hasCherryPick) {
      operation = 'cherry-pick';
    } else if (hasRevertHead) {
      operation = 'revert';
    }

    const preliminaryOp: GitOperationType = operation ?? 'stash';
    const files = await this.getUnmergedFiles(repoPath, preliminaryOp);

    // If no active git operation AND no unmerged files, there is no conflict session
    if (!operation && files.length === 0) {
      return null;
    }

    const op: GitOperationType = operation ?? 'stash';
    const headOid =
      (
        await execGit(repoPath, ['rev-parse', 'HEAD'], { allowFailure: true })
      ).stdout
        .toString('utf8')
        .trim() || 'HEAD';

    let yoursBranch = await this.getCurrentBranch(repoPath);
    let theirsBranch = 'incoming';
    let incomingOid = 'none';
    let bannerParts: RepoConflictSession['bannerParts'];

    if (op === 'merge') {
      const mergeHead = (await readTrimmed(path.join(gitDir, 'MERGE_HEAD')))?.split(/\r?\n/)[0] ?? '';
      incomingOid = mergeHead || 'merge';
      const mergeMsg = await this.readMergeMessage(repoPath);
      theirsBranch =
        parseMergeBranchFromMsg(mergeMsg) ??
        (mergeHead ? await this.resolveShortRefName(repoPath, mergeHead) : 'MERGE_HEAD');
      bannerParts = {
        prefix: 'Merging branch ',
        primaryRef: theirsBranch,
        middle: ' into branch ',
        secondaryRef: yoursBranch,
      };
    } else if (op === 'rebase') {
      const rebaseDir = hasRebaseMerge
        ? path.join(gitDir, 'rebase-merge')
        : path.join(gitDir, 'rebase-apply');
      const rawHeadName = await readTrimmed(path.join(rebaseDir, 'head-name'));
      const ontoOid = (await readTrimmed(path.join(rebaseDir, 'onto'))) ?? '';
      const rebaseHead =
        (await readTrimmed(path.join(gitDir, 'REBASE_HEAD'))) ??
        (await readTrimmed(path.join(rebaseDir, 'stopped-sha'))) ??
        'rebase';
      incomingOid = rebaseHead;
      yoursBranch = rawHeadName ? rawHeadName.replace(/^refs\/heads\//, '') : yoursBranch;
      theirsBranch = ontoOid ? await this.resolveShortRefName(repoPath, ontoOid) : 'onto';
      bannerParts = {
        prefix: 'Rebasing branch ',
        primaryRef: yoursBranch,
        middle: ' onto ',
        secondaryRef: theirsBranch,
      };
    } else if (op === 'cherry-pick') {
      const cpHead = (await readTrimmed(path.join(gitDir, 'CHERRY_PICK_HEAD'))) ?? '';
      incomingOid = cpHead || 'cherry-pick';
      theirsBranch = cpHead ? cpHead.slice(0, 7) : 'CHERRY_PICK_HEAD';
      bannerParts = {
        prefix: 'Cherry-picking ',
        primaryRef: theirsBranch,
        middle: ' into branch ',
        secondaryRef: yoursBranch,
      };
    } else if (op === 'revert') {
      const revHead = (await readTrimmed(path.join(gitDir, 'REVERT_HEAD'))) ?? '';
      incomingOid = revHead || 'revert';
      theirsBranch = revHead ? revHead.slice(0, 7) : 'REVERT_HEAD';
      bannerParts = {
        prefix: 'Reverting ',
        primaryRef: theirsBranch,
        middle: ' on branch ',
        secondaryRef: yoursBranch,
      };
    } else {
      theirsBranch = 'stash';
      incomingOid = 'stash';
      bannerParts = {
        prefix: 'Applying stash into branch ',
        primaryRef: yoursBranch,
        middle: '',
        secondaryRef: '',
      };
    }

    return {
      sessionId: `${op}:${headOid}:${incomingOid}`,
      repoPath,
      repoName: path.basename(repoPath),
      operation: op,
      yoursBranch,
      theirsBranch,
      bannerParts,
      files,
    };
  }

  private async listAllStageOids(
    repoPath: string,
  ): Promise<Map<string, { stage1: string | null; stage2: string | null; stage3: string | null }>> {
    const res = await execGit(repoPath, ['ls-files', '-u', '-z'], { allowFailure: true });
    const map = new Map<
      string,
      { stage1: string | null; stage2: string | null; stage3: string | null }
    >();
    if (res.exitCode !== 0 || res.stdout.length === 0) {
      return map;
    }

    const raw = res.stdout.toString('utf8');
    const records = raw.split('\0');
    for (const rec of records) {
      if (!rec) {
        continue;
      }
      const tabIdx = rec.indexOf('\t');
      if (tabIdx < 0) {
        continue;
      }
      const meta = rec.slice(0, tabIdx).trim().split(/\s+/);
      const filePath = rec.slice(tabIdx + 1);
      if (meta.length < 3 || !filePath) {
        continue;
      }
      const oid = meta[1];
      const stage = meta[2];
      const entry = map.get(filePath) ?? { stage1: null, stage2: null, stage3: null };
      if (stage === '1') {
        entry.stage1 = oid;
      } else if (stage === '2') {
        entry.stage2 = oid;
      } else if (stage === '3') {
        entry.stage3 = oid;
      }
      map.set(filePath, entry);
    }

    return map;
  }

  async getUnmergedFiles(
    repoPath: string,
    operation: GitOperationType,
  ): Promise<ConflictFileItem[]> {
    const statusRes = await execGit(repoPath, ['status', '--porcelain=v1', '-z'], {
      allowFailure: true,
    });
    if (statusRes.exitCode !== 0 || statusRes.stdout.length === 0) {
      return [];
    }

    const stageMap = await this.listAllStageOids(repoPath);
    const entries = statusRes.stdout.toString('utf8').split('\0');
    const items: ConflictFileItem[] = [];

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry || entry.length < 4) {
        continue;
      }
      const code = entry.slice(0, 2);
      // Skip second path token for rename/copy records (R/C)
      if (code[0] === 'R' || code[0] === 'C') {
        i++;
        continue;
      }
      if (!UNMERGED_CODES.has(code)) {
        continue;
      }

      const relPath = entry.slice(3);
      const stages = stageMap.get(relPath) ?? {
        stage1: null,
        stage2: null,
        stage3: null,
      };
      const yoursOid = operation === 'rebase' ? stages.stage3 : stages.stage2;
      const theirsOid = operation === 'rebase' ? stages.stage2 : stages.stage3;

      let { yoursStatus, theirsStatus } = mapUnmergedCodeToStatuses(code, operation);

      let isBinary = false;
      const probeOid = yoursOid ?? theirsOid ?? stages.stage1;
      if (probeOid) {
        const probeBuf = await this.readBlobByOid(repoPath, probeOid);
        if (probeBuf && decodeFileBuffer(probeBuf).encoding.isBinary) {
          isBinary = true;
        }
      }
      if (!isBinary && theirsOid && theirsOid !== probeOid) {
        const probeBuf2 = await this.readBlobByOid(repoPath, theirsOid);
        if (probeBuf2 && decodeFileBuffer(probeBuf2).encoding.isBinary) {
          isBinary = true;
        }
      }

      if (isBinary) {
        if (yoursStatus !== 'Deleted') {
          yoursStatus = 'Binary';
        }
        if (theirsStatus !== 'Deleted') {
          theirsStatus = 'Binary';
        }
      }

      const lastSlash = relPath.lastIndexOf('/');
      const fileName = lastSlash >= 0 ? relPath.slice(lastSlash + 1) : relPath;
      const dirPath = lastSlash >= 0 ? relPath.slice(0, lastSlash) : '';

      items.push({
        path: relPath,
        fileName,
        dirPath,
        unmergedCode: code,
        yoursStatus,
        theirsStatus,
        isBinary,
        resolved: false,
        snapshot: {
          baseOid: stages.stage1,
          yoursOid,
          theirsOid,
          yoursStatus,
          theirsStatus,
          unmergedCode: code,
        },
      });
    }

    items.sort((a, b) => a.fileName.localeCompare(b.fileName) || a.path.localeCompare(b.path));
    return items;
  }

  async captureStageSnapshot(
    repoPath: string,
    relPath: string,
    operation: GitOperationType,
  ): Promise<StageOidSnapshot> {
    const files = await this.getUnmergedFiles(repoPath, operation);
    const match = files.find((f) => f.path === relPath);
    if (match?.snapshot) {
      return match.snapshot;
    }

    const stageMap = await this.listAllStageOids(repoPath);
    const stages = stageMap.get(relPath) ?? { stage1: null, stage2: null, stage3: null };
    const yoursOid = operation === 'rebase' ? stages.stage3 : stages.stage2;
    const theirsOid = operation === 'rebase' ? stages.stage2 : stages.stage3;
    return {
      baseOid: stages.stage1,
      yoursOid,
      theirsOid,
      yoursStatus: yoursOid ? 'Modified' : 'Deleted',
      theirsStatus: theirsOid ? 'Modified' : 'Deleted',
      unmergedCode: 'UU',
    };
  }

  async readStageBuffer(
    repoPath: string,
    stage: 1 | 2 | 3,
    relPath: string,
  ): Promise<Buffer | null> {
    const res = await execGit(repoPath, ['show', `:${stage}:${relPath}`], {
      allowFailure: true,
    });
    if (res.exitCode !== 0) {
      return null;
    }
    return res.stdout;
  }

  async readBlobByOid(repoPath: string, oid: string): Promise<Buffer | null> {
    const res = await execGit(repoPath, ['cat-file', '-p', oid], {
      allowFailure: true,
    });
    if (res.exitCode !== 0) {
      return null;
    }
    return res.stdout;
  }

  async readThreeWayBuffers(
    repoPath: string,
    relPath: string,
    operation: GitOperationType,
    snapshot?: StageOidSnapshot,
  ): Promise<{
    base: Buffer | null;
    yours: Buffer | null;
    theirs: Buffer | null;
    snapshot: StageOidSnapshot;
  }> {
    if (snapshot) {
      const [base, yours, theirs] = await Promise.all([
        snapshot.baseOid ? this.readBlobByOid(repoPath, snapshot.baseOid) : Promise.resolve(null),
        snapshot.yoursOid ? this.readBlobByOid(repoPath, snapshot.yoursOid) : Promise.resolve(null),
        snapshot.theirsOid
          ? this.readBlobByOid(repoPath, snapshot.theirsOid)
          : Promise.resolve(null),
      ]);
      return { base, yours, theirs, snapshot };
    }

    const captured = await this.captureStageSnapshot(repoPath, relPath, operation);
    const yoursStage: 2 | 3 = operation === 'rebase' ? 3 : 2;
    const theirsStage: 2 | 3 = operation === 'rebase' ? 2 : 3;

    const [base, yours, theirs] = await Promise.all([
      captured.baseOid
        ? this.readBlobByOid(repoPath, captured.baseOid)
        : this.readStageBuffer(repoPath, 1, relPath),
      captured.yoursOid
        ? this.readBlobByOid(repoPath, captured.yoursOid)
        : this.readStageBuffer(repoPath, yoursStage, relPath),
      captured.theirsOid
        ? this.readBlobByOid(repoPath, captured.theirsOid)
        : this.readStageBuffer(repoPath, theirsStage, relPath),
    ]);

    return { base, yours, theirs, snapshot: captured };
  }

  async getCommitDetails(
    repoPath: string,
    ref: string,
    refLabel: string,
  ): Promise<CommitDetails | undefined> {
    const format = '%H%x00%h%x00%an%x00%ai%x00%s';
    const res = await execGit(repoPath, ['log', '-1', `--format=${format}`, ref], {
      allowFailure: true,
    });
    if (res.exitCode !== 0) {
      return undefined;
    }
    const parts = res.stdout.toString('utf8').trim().split('\0');
    if (parts.length < 5) {
      return undefined;
    }
    return {
      oid: parts[0],
      shortOid: parts[1],
      author: parts[2],
      date: parts[3],
      subject: parts[4],
      refLabel,
    };
  }

  async stageFile(repoPath: string, relPath: string): Promise<void> {
    await execGit(repoPath, ['add', '--', relPath]);
  }

  async removeFile(repoPath: string, relPath: string): Promise<void> {
    await execGit(repoPath, ['rm', '-f', '--', relPath]);
  }

  async readMergeMessage(repoPath: string): Promise<string | null> {
    const gitDir = await this.getGitDir(repoPath);
    return readTrimmed(path.join(gitDir, 'MERGE_MSG'));
  }

  async finishOperation(
    repoPath: string,
    operation: GitOperationType,
    mode: 'commit' | 'continue' = 'continue',
  ): Promise<{ completed: boolean; nextConflicts: number; message: string }> {
    const nonInteractiveEnv: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_EDITOR: 'true',
      EDITOR: 'true',
      VISUAL: 'true',
    };

    if (operation === 'merge') {
      if (mode === 'commit') {
        const res = await execGit(
          repoPath,
          ['-c', 'core.editor=true', 'commit', '--no-edit'],
          { allowFailure: true, env: nonInteractiveEnv },
        );
        if (res.exitCode === 0) {
          return { completed: true, nextConflicts: 0, message: 'Merge commit created.' };
        }
        return {
          completed: false,
          nextConflicts: (await this.getUnmergedFiles(repoPath, 'merge')).length,
          message: res.stderr.trim() || 'Merge commit did not complete.',
        };
      }
      return {
        completed: true,
        nextConflicts: 0,
        message: 'All merge conflicts staged. Ready to commit.',
      };
    }

    if (operation === 'rebase' || operation === 'cherry-pick' || operation === 'revert') {
      const res = await execGit(
        repoPath,
        ['-c', 'core.editor=true', operation, '--continue'],
        { allowFailure: true, env: nonInteractiveEnv },
      );
      if (res.exitCode === 0) {
        return {
          completed: true,
          nextConflicts: 0,
          message: `${operation} completed successfully.`,
        };
      }
      const remaining = await this.getUnmergedFiles(repoPath, operation);
      return {
        completed: false,
        nextConflicts: remaining.length,
        message:
          remaining.length > 0
            ? `${operation} encountered ${remaining.length} new conflict(s) in the next commit.`
            : res.stderr.trim() || `${operation} --continue did not complete.`,
      };
    }

    return {
      completed: true,
      nextConflicts: 0,
      message: 'All stash conflicts resolved.',
    };
  }
}
