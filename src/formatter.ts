/**
 * Output formatting layer.
 *
 * Renders a {@link PulseAnalysis} either to the terminal (colorful, with
 * `chalk`) or to Markdown for a `CHANGELOG.md` file.
 */

import { promises as fs } from 'node:fs';
import path from 'node:path';
import chalk from 'chalk';
import type { PulseAnalysis, RepoMeta } from './types.js';

interface Section {
  key: keyof Omit<PulseAnalysis, 'summary'>;
  title: string;
  emoji: string;
}

const SECTIONS: Section[] = [
  { key: 'features', title: 'New Features', emoji: '🚀' },
  { key: 'fixes', title: 'Bug Fixes', emoji: '🐛' },
  { key: 'performance', title: 'Performance & Refactoring', emoji: '⚡' },
  { key: 'docs', title: 'Documentation & Chores', emoji: '📝' },
];

const CHANGELOG_HEADER =
  '# Changelog\n\nAll notable changes to this project will be documented in this file.\n\n';

/** Naive word-wrap that keeps the terminal output tidy. */
function wrap(text: string, width: number, indent: string): string {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (current.length === 0) {
      current = word;
    } else if ((current + ' ' + word).length <= width) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  return lines.map((line) => indent + line).join('\n');
}

/** Render the analysis for the terminal. */
export function formatTerminal(analysis: PulseAnalysis, meta: RepoMeta): string {
  const out: string[] = [];

  out.push('');
  out.push('  ' + chalk.bgHex('#7C3AED').white.bold(' git-pulse ') + '  ' + chalk.gray('AI commit digest'));
  out.push(
    '  ' +
      chalk.dim(
        `${meta.repo} · ${meta.branch} · ${meta.commitCount} commits · ${meta.provider}:${meta.model}`,
      ),
  );
  out.push('  ' + chalk.dim('─'.repeat(60)));
  out.push('');
  out.push('  ' + chalk.bold.magenta('🧭 Executive Pulse'));
  out.push(wrap(analysis.summary, 74, '  '));

  for (const section of SECTIONS) {
    const items = analysis[section.key];
    if (items.length === 0) continue;
    out.push('');
    out.push('  ' + chalk.bold(`${section.emoji} ${section.title}`));
    for (const item of items) {
      out.push('    ' + chalk.green('•') + ' ' + item);
    }
  }

  out.push('');
  return out.join('\n');
}

/** Render the analysis as a Markdown changelog entry. */
export function formatMarkdown(
  analysis: PulseAnalysis,
  meta: RepoMeta,
  date = new Date(),
): string {
  const dateStr = date.toISOString().slice(0, 10);
  const lines: string[] = [];

  lines.push(`## ${dateStr} — Pulse (${meta.commitCount} commits)`);
  lines.push('');
  lines.push(`> ${analysis.summary}`);

  for (const section of SECTIONS) {
    const items = analysis[section.key];
    if (items.length === 0) continue;
    lines.push('');
    lines.push(`### ${section.emoji} ${section.title}`);
    lines.push('');
    for (const item of items) {
      lines.push(`- ${item}`);
    }
  }

  lines.push('');
  return lines.join('\n');
}

/**
 * Prepend a Markdown entry into `CHANGELOG.md`, creating the file with a
 * standard header when it does not exist yet.
 *
 * @returns The absolute path of the written file.
 */
export async function saveChangelog(markdown: string, cwd = process.cwd()): Promise<string> {
  const file = path.join(cwd, 'CHANGELOG.md');
  const entry = markdown.trimEnd();

  let existing = '';
  try {
    existing = await fs.readFile(file, 'utf8');
  } catch {
    // File does not exist yet — we will create it.
  }

  let next: string;
  // Insert the new entry above the first existing "## " release heading so that
  // the file title and description stay at the top.
  const firstEntry = existing.match(/^##\s/m);

  if (existing.trim().length === 0) {
    next = `${CHANGELOG_HEADER}${entry}\n`;
  } else if (firstEntry && firstEntry.index !== undefined) {
    const header = existing.slice(0, firstEntry.index).trimEnd();
    const entries = existing.slice(firstEntry.index).trimStart();
    next = `${header}\n\n${entry}\n\n${entries}`;
  } else {
    next = `${existing.trimEnd()}\n\n${entry}\n`;
  }

  await fs.writeFile(file, next, 'utf8');
  return file;
}
