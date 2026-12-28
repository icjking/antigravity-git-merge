import { execFile } from 'node:child_process';

export interface GitExecResult {
  stdout: Buffer;
  stderr: string;
  exitCode: number;
}

export interface GitExecOptions {
  allowFailure?: boolean;
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
}

const MAX_BUFFER = 64 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 30_000;

export function execGit(
  repoPath: string,
  args: readonly string[],
  options: GitExecOptions = {},
): Promise<GitExecResult> {
  const fullArgs = ['-c', 'core.quotepath=false', ...args];
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return new Promise<GitExecResult>((resolve, reject) => {
    execFile(
      'git',
      fullArgs,
      {
        cwd: repoPath,
        encoding: 'buffer',
        maxBuffer: MAX_BUFFER,
        timeout,
        env: options.env ?? process.env,
      },
      (error, stdout, stderr) => {
        const outBuf = Buffer.isBuffer(stdout)
          ? stdout
          : Buffer.from(stdout ?? '', 'utf8');
        const errStr = Buffer.isBuffer(stderr)
          ? stderr.toString('utf8')
          : String(stderr ?? '');

        if (!error) {
          resolve({ stdout: outBuf, stderr: errStr, exitCode: 0 });
          return;
        }

        const exitCode =
          typeof (error as NodeJS.ErrnoException & { code?: number | string }).code === 'number'
            ? ((error as unknown as { code: number }).code)
            : 1;

        if (options.allowFailure) {
          resolve({ stdout: outBuf, stderr: errStr, exitCode });
          return;
        }

        const msg = errStr.trim() || error.message;
        reject(new Error(`git ${args.join(' ')} failed (${exitCode}): ${msg}`));
      },
    );
  });
}
