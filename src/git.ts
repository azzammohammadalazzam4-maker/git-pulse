/**
 * Git integration layer.
 *
 * Reads the recent commit history of a repository using the system `git`
 * binary via `child_process`, without requiring any git bindings.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import type { Commit } from './types.js';

const execFileAsync = promisify(execFile);

/** Field/record separators that are very unlikely to appear in commit text. */
const FIELD_SEP = '\u001f'; // ASCII unit separator
const RECORD_SEP = '\u001e'; // ASCII record separator

/** Error thrown for git-related failures with a user-friendly message. */
export class GitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GitError';
  }
}

/**
 * Run a git command and return its stdout.
 * Throws a {@link GitError} with a readable message on failure.
 */
async function runGit(args: string[], cwd: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      maxBuffer: 20 * 1024 * 1024,
      windowsHide: true,
    });
    return stdout;
  } catch (error: unknown) {
    const err = error as { code?: string; stderr?: string | Buffer; message?: string };
    const stderr = (err.stderr ?? '').toString().trim();

    // An empty repository has no commits yet — treat as an empty log.
    if (/does not have any commits yet/i.test(stderr)) {
      return '';
    }
    if (/not a git repository/i.test(stderr)) {
      throw new GitError(
        'This directory is not a git repository. Run git-pulse inside a repo (or run `git init` first).',
      );
    }
    if (err.code === 'ENOENT') {
      throw new GitError('Git is not installed or not available on your PATH.');
    }
    throw new GitError(stderr || err.message || 'Unknown git error.');
  }
}

/** Ensure the given directory is inside a git working tree. */
export async function assertGitRepo(cwd = process.cwd()): Promise<void> {
  const out = await runGit(['rev-parse', '--is-inside-work-tree'], cwd);
  if (out.trim() !== 'true') {
    throw new GitError('This directory is not inside a git working tree.');
  }
}

/** Resolve the repository name and current branch. */
export async function getRepoInfo(cwd = process.cwd()): Promise<{ name: string; branch: string }> {
  const [rootOut, branchOut] = await Promise.all([
    runGit(['rev-parse', '--show-toplevel'], cwd),
    runGit(['rev-parse', '--abbrev-ref', 'HEAD'], cwd),
  ]);

  const root = rootOut.trim();
  const branch = branchOut.trim() || 'HEAD';

  return {
    name: root ? path.basename(root) : 'repository',
    branch,
  };
}

/**
 * Fetch the last `limit` commits as structured objects.
 *
 * @param limit Maximum number of commits to read (default 20).
 * @param cwd   Working directory to run git in (default process.cwd()).
 */
export async function getCommits(limit = 20, cwd = process.cwd()): Promise<Commit[]> {
  const format = ['%H', '%h', '%an', '%ar', '%s', '%b'].join(FIELD_SEP) + RECORD_SEP;
  const stdout = await runGit(
    ['log', '-n', String(limit), `--pretty=format:${format}`],
    cwd,
  );

  return stdout
    .split(RECORD_SEP)
    .map((record) => record.replace(/^\r?\n+/, ''))
    .filter((record) => record.trim().length > 0)
    .map((record): Commit => {
      const [hash = '', shortHash = '', author = '', date = '', subject = '', body = ''] =
        record.split(FIELD_SEP);
      return {
        hash,
        shortHash,
        author,
        date,
        subject: subject.trim(),
        body: body.trim(),
      };
    });
}
