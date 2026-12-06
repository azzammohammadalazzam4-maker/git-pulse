/**
 * Shared type definitions for git-pulse.
 */

/** A single parsed git commit. */
export interface Commit {
  /** Full commit hash. */
  hash: string;
  /** Abbreviated commit hash. */
  shortHash: string;
  /** Author name. */
  author: string;
  /** Relative commit date (e.g. "2 days ago"). */
  date: string;
  /** First line of the commit message. */
  subject: string;
  /** Remaining commit message body (may be empty). */
  body: string;
}

/** Structured, categorized analysis returned by the AI. */
export interface PulseAnalysis {
  /** Two-sentence "Executive Pulse Summary". */
  summary: string;
  /** New features. */
  features: string[];
  /** Bug fixes. */
  fixes: string[];
  /** Performance improvements & refactors. */
  performance: string[];
  /** Documentation, tests & chores. */
  docs: string[];
}

/** Metadata about the analyzed repository, used for rendering. */
export interface RepoMeta {
  repo: string;
  branch: string;
  commitCount: number;
  provider: string;
  model: string;
}
