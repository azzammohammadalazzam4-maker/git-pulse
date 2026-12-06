/**
 * Local web server exposing the git-pulse engine through a JSON API and a
 * lightweight single-page UI (started via `git-pulse serve`).
 *
 * Implemented with Node's built-in `node:http` so no extra runtime deps are
 * required. Binds to localhost by default.
 */

import http from 'node:http';
import { spawn } from 'node:child_process';
import path from 'node:path';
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
import { formatMarkdown, saveChangelog } from './formatter.js';
import { renderHtml } from './ui.js';

export interface ServerOptions {
  port: number;
  bind: string;
  open?: boolean;
  version: string;
}

/** JSON body accepted by `POST /api/analyze`. */
interface AnalyzeBody {
  path?: string;
  limit?: number;
  provider?: string;
  model?: string;
  host?: string;
  save?: boolean;
}

/** Error carrying an HTTP status code. */
class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

/** Read and JSON-parse a request body (with a size cap). */
function readJsonBody(req: http.IncomingMessage, maxBytes = 1_000_000): Promise<AnalyzeBody> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;

    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new HttpError(413, 'Request body is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw) as AnalyzeBody);
      } catch {
        reject(new HttpError(400, 'Request body must be valid JSON.'));
      }
    });

    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data, null, 2));
}

/** Run the full git-pulse pipeline for an API request. */
async function performAnalysis(body: AnalyzeBody): Promise<Record<string, unknown>> {
  if (body === null || typeof body !== 'object') {
    throw new HttpError(400, 'Expected a JSON object.');
  }

  const cwd = body.path ? path.resolve(body.path) : process.cwd();
  const limit = Number.isFinite(body.limit) ? Number(body.limit) : 20;
  if (!limit || limit <= 0) {
    throw new HttpError(400, '"limit" must be a positive number.');
  }

  const provider: Provider = body.provider === 'ollama' ? 'ollama' : 'gemini';
  const model =
    body.model && body.model.trim().length > 0
      ? body.model.trim()
      : provider === 'ollama'
        ? DEFAULT_OLLAMA_MODEL
        : DEFAULT_GEMINI_MODEL;
  const host = body.host && body.host.trim().length > 0 ? body.host.trim() : DEFAULT_OLLAMA_HOST;

  const apiKey = process.env.GEMINI_API_KEY;

  const repo = await getRepoInfo(cwd);
  const commits = await getCommits(limit, cwd);
  if (commits.length === 0) {
    throw new HttpError(400, 'No commits found in this repository.');
  }

  if (provider === 'gemini' && !apiKey) {
    throw new HttpError(
      400,
      'GEMINI_API_KEY is not set on the server. Export it and restart, or use the ollama provider.',
    );
  }

  const analysis = await analyzeCommits(commits, { provider, model, apiKey, host });
  const meta = {
    repo: repo.name,
    branch: repo.branch,
    commitCount: commits.length,
    provider,
    model,
  };

  const markdown = formatMarkdown(analysis, meta);
  let saved: string | null = null;
  if (body.save) {
    saved = path.relative(cwd, await saveChangelog(markdown, cwd)) || 'CHANGELOG.md';
  }

  return { meta, analysis, markdown, saved };
}

/** Request handler for the API + UI server. */
async function handleRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderHtml());
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/health') {
      sendJson(res, 200, { ok: true, name: 'git-pulse', service: 'api' });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/analyze') {
      const body = await readJsonBody(req);
      const result = await performAnalysis(body);
      sendJson(res, 200, { ok: true, ...result });
      return;
    }

    sendJson(res, 404, { ok: false, error: `Not found: ${req.method} ${url.pathname}` });
  } catch (error) {
    let status = 500;
    if (error instanceof HttpError) {
      status = error.status;
    } else if (error instanceof GitError) {
      status = 400;
    } else if (error instanceof AIError) {
      status = 502;
    }
    let message = error instanceof Error ? error.message : String(error);
    if (/not a git repository/i.test(message)) {
      message = 'The target path is not a git repository.';
    }
    sendJson(res, status, { ok: false, error: message });
  }
}

/** Open a URL in the user's default browser (best effort). */
function openBrowser(url: string): void {
  const platform = process.platform;
  const command = platform === 'win32' ? 'cmd' : platform === 'darwin' ? 'open' : 'xdg-open';
  const args = platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    spawn(command, args, { stdio: 'ignore', detached: true }).unref();
  } catch {
    // Opening the browser is a convenience; ignore failures.
  }
}

/** Start the HTTP server and keep the process alive. */
export async function startServer(options: ServerOptions): Promise<void> {
  const server = http.createServer((req, res) => {
    void handleRequest(req, res);
  });

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(options.port, options.bind, () => resolve());
    });
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === 'EADDRINUSE') {
      console.error(
        '\n  ' + chalk.red(`✖ Port ${options.port} is already in use.`) + ' Try --port <number>.\n',
      );
    } else {
      console.error('\n  ' + chalk.red('✖ Could not start the server: ' + (err.message ?? err)) + '\n');
    }
    process.exitCode = 1;
    return;
  }

  const host = options.bind === '0.0.0.0' || options.bind === '::' ? 'localhost' : options.bind;
  const url = `http://${host}:${options.port}`;

  console.log('');
  console.log('  ' + chalk.bgHex('#7C3AED').white.bold(' git-pulse serve '));
  console.log('  ' + chalk.green('✔') + ' Web UI:  ' + chalk.cyan(url));
  console.log('  ' + chalk.green('✔') + ' API:     ' + chalk.cyan('POST ' + url + '/api/analyze'));
  console.log('  ' + chalk.dim('Press Ctrl+C to stop.'));
  console.log('');

  if (options.open) openBrowser(url);

  process.on('SIGINT', () => {
    console.log('\n  ' + chalk.dim('Stopping git-pulse server…'));
    server.close(() => process.exit(0));
  });
}
