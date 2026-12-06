#!/usr/bin/env node
/**
 * git-pulse — Zero-config, AI-powered changelog & commit digest generator.
 */

import 'dotenv/config';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import ora from 'ora';
import chalk from 'chalk';

import { GitError, getCommits, getRepoInfo } from './git.js';
import {
  AIError,
  analyzeCommits,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OLLAMA_HOST,
  DEFAULT_OLLAMA_MODEL,
  type Provider,
} from './ai.js';
import { formatMarkdown, formatTerminal, saveChangelog } from './formatter.js';
import { startServer } from './server.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(
  readFileSync(path.join(currentDir, '..', 'package.json'), 'utf8'),
) as { version: string };

interface CliOptions {
  local?: boolean;
  model?: string;
  limit: string;
  save?: boolean;
  host: string;
  quiet?: boolean;
}

const program = new Command();

program
  .name('git-pulse')
  .description('AI-powered commit digest & CHANGELOG generator for any git repository.')
  .version(pkg.version, '-v, --version', 'output the version number')
  .option('-l, --local', 'use a local Ollama model instead of the Google Gemini API')
  .option('-m, --model <name>', `AI model to use (default: ${DEFAULT_GEMINI_MODEL}, or ${DEFAULT_OLLAMA_MODEL} with --local)`)
  .option('-n, --limit <number>', 'number of recent commits to analyze', '20')
  .option('-s, --save', 'prepend the result to CHANGELOG.md')
  .option('--host <url>', 'Ollama host URL', DEFAULT_OLLAMA_HOST)
  .option('--quiet', 'suppress the spinner output')
  .showHelpAfterError();

program
  .command('serve')
  .description('start a local web UI + JSON API server')
  .option('-p, --port <number>', 'port to listen on', '3000')
  .option('--bind <address>', 'address to bind', '127.0.0.1')
  .option('--open', 'open the web UI in your default browser')
  .action(async (opts: { port: string; bind: string; open?: boolean }) => {
    try {
      const port = Number.parseInt(opts.port, 10);
      if (!Number.isFinite(port) || port <= 0 || port > 65535) {
        fail(`Invalid --port value "${opts.port}". Provide a number between 1 and 65535.`);
      }
      await startServer({ port, bind: opts.bind, open: opts.open, version: pkg.version });
    } catch (error) {
      handleError(error);
    }
  });

program.action(async (options: CliOptions) => {
  try {
    await runDigest(options);
  } catch (error) {
    handleError(error);
  }
});

/** Print an error message and terminate. */
function fail(message: string): never {
  console.error('\n  ' + chalk.red('✖ ' + message) + '\n');
  process.exit(1);
}

/** Print a caught error in a readable way and set a non-zero exit code. */
function handleError(error: unknown): void {
  if (error instanceof GitError || error instanceof AIError) {
    console.error('\n  ' + chalk.red('✖ ' + error.message) + '\n');
  } else {
    const message = error instanceof Error ? error.message : String(error);
    console.error('\n  ' + chalk.red('✖ Unexpected error: ' + message) + '\n');
  }
  process.exitCode = 1;
}

/** Friendly instructions shown when the Gemini API key is missing. */
function missingKeyMessage(): string {
  return [
    '',
    '  ' + chalk.red.bold('✖ Missing GEMINI_API_KEY'),
    '',
    '  git-pulse needs a Google Gemini API key to analyze your commits.',
    '',
    '  ' + chalk.bold('Option 1 — Use Gemini (recommended)'),
    '    1. Grab a free key at ' + chalk.cyan('https://aistudio.google.com/app/apikey'),
    '    2. Create a ' + chalk.bold('.env') + ' file in your repo containing:',
    '         ' + chalk.green('GEMINI_API_KEY=your-key-here'),
    '    3. Or export it in your shell:',
    '         ' + chalk.green('export GEMINI_API_KEY=your-key-here') + chalk.dim('   (PowerShell: $env:GEMINI_API_KEY="...")'),
    '',
    '  ' + chalk.bold('Option 2 — Run fully local with Ollama'),
    '    1. Install Ollama: ' + chalk.cyan('https://ollama.com'),
    '    2. Pull a model:  ' + chalk.green('ollama pull llama3'),
    '    3. Run:           ' + chalk.green('npx git-pulse --local'),
    '',
  ].join('\n');
}

/** Default action: read git history, analyze it, and print/save the digest. */
async function runDigest(options: CliOptions): Promise<void> {
  const limit = Number.parseInt(options.limit, 10);
  if (!Number.isFinite(limit) || limit <= 0) {
    fail(`Invalid --limit value "${options.limit}". Provide a positive number.`);
  }

  const provider: Provider = options.local ? 'ollama' : 'gemini';
  const model = options.model ?? (provider === 'ollama' ? DEFAULT_OLLAMA_MODEL : DEFAULT_GEMINI_MODEL);
  const cwd = process.cwd();

  // 1. Read git history.
  const spinner = options.quiet ? null : ora();
  spinner?.start('Reading git history…');

  let repo: { name: string; branch: string };
  let commits: Awaited<ReturnType<typeof getCommits>>;

  try {
    repo = await getRepoInfo(cwd);
    commits = await getCommits(limit, cwd);
  } catch (error) {
    spinner?.fail('Could not read git history.');
    handleError(error);
    return;
  }

  if (commits.length === 0) {
    spinner?.warn('No commits found.');
    console.log(
      chalk.yellow('\n  This repository has no commits yet. Make a commit, then run git-pulse again.\n'),
    );
    return;
  }

  spinner?.succeed(
    `Found ${commits.length} commit${commits.length === 1 ? '' : 's'} in ${chalk.bold(repo.name)}`,
  );

  // 2. Validate the API key for the Gemini provider.
  const apiKey = process.env.GEMINI_API_KEY;
  if (provider === 'gemini' && !apiKey) {
    console.log(missingKeyMessage());
    process.exitCode = 1;
    return;
  }

  // 3. Analyze with the AI.
  const analyzeSpinner = options.quiet
    ? null
    : ora(`Asking ${provider} (${model}) to summarize…`).start();

  let analysis: Awaited<ReturnType<typeof analyzeCommits>>;
  try {
    analysis = await analyzeCommits(commits, { provider, model, apiKey, host: options.host });
  } catch (error) {
    analyzeSpinner?.fail('AI analysis failed.');
    handleError(error);
    return;
  }

  analyzeSpinner?.succeed(`Analyzed with ${provider}:${model}`);

  const meta = {
    repo: repo.name,
    branch: repo.branch,
    commitCount: commits.length,
    provider,
    model,
  };

  // 4. Render output.
  console.log(formatTerminal(analysis, meta));

  if (options.save) {
    const markdown = formatMarkdown(analysis, meta);
    const file = await saveChangelog(markdown, cwd);
    console.log(
      '  ' + chalk.green('✔') + ' Saved to ' + chalk.bold(path.relative(cwd, file) || 'CHANGELOG.md') + '\n',
    );
  }
}

await program.parseAsync(process.argv);
