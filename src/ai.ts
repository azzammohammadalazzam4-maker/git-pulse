/**
 * AI analysis layer.
 *
 * Supports two providers:
 *  - Google Gemini (default) via `@google/genai`
 *  - Local Ollama models via HTTP (`/api/generate`)
 */

import { GoogleGenAI } from '@google/genai';
import type { Commit, PulseAnalysis } from './types.js';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const DEFAULT_OLLAMA_MODEL = 'llama3';
export const DEFAULT_OLLAMA_HOST = process.env.OLLAMA_HOST ?? 'http://localhost:11434';

export type Provider = 'gemini' | 'ollama';

export interface AnalyzeOptions {
  provider: Provider;
  model: string;
  /** Gemini API key (required for the gemini provider). */
  apiKey?: string;
  /** Ollama host override. */
  host?: string;
}

/** Error thrown for AI-provider failures with a user-friendly message. */
export class AIError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AIError';
  }
}

const SYSTEM_PROMPT = `You are "git-pulse", a senior release engineer who turns raw git history into concise, high-signal release notes.

Your job:
- Read the list of commits and categorize each meaningful change into EXACTLY ONE of four buckets:
  * "features"    -> new user-facing capabilities.
  * "fixes"       -> bug corrections and error handling fixes.
  * "performance" -> performance improvements, refactors, internal cleanups.
  * "docs"        -> documentation, tests, chores, dependency/build/CI changes, version bumps.
- Rewrite each commit into a short, human sentence (max ~100 characters), in the past tense.
  Strip issue numbers, commit hashes, and author names. Do NOT add bullet characters.
- Merge closely related commits into a single line and drop pure noise ("wip", "typo", merge commits, empty changes).
- Write "summary": an "Executive Pulse Summary" of EXACTLY two sentences describing the overall momentum and direction of the project.

Output requirements:
- Respond with ONLY a single valid JSON object. No markdown fences, no prose, no trailing text.
- Every value must be a string, and every bucket must be an array of strings (use [] when empty).

JSON schema:
{
  "summary": string,
  "features": string[],
  "fixes": string[],
  "performance": string[],
  "docs": string[]
}`;

/** Build the user-facing prompt from a list of commits. */
function buildUserPrompt(commits: Commit[]): string {
  const lines = commits.map((commit) => {
    const body = commit.body ? ` — ${commit.body.replace(/\s+/g, ' ').slice(0, 180)}` : '';
    return `- ${commit.subject}${body} (${commit.shortHash}, ${commit.author}, ${commit.date})`;
  });

  return [
    `Analyze the following ${commits.length} commits and produce the JSON report.`,
    '',
    ...lines,
  ].join('\n');
}

/** Coerce an unknown value into a clean array of strings. */
function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : String(item ?? '').trim()))
    .filter((item) => item.length > 0)
    .map((item) => item.replace(/^[-*•]\s*/, ''));
}

/** Parse and normalize the model output into a {@link PulseAnalysis}. */
function parseAnalysis(raw: string): PulseAnalysis {
  const withoutFences = raw
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();

  // Extract the outermost JSON object, tolerating any surrounding chatter.
  const start = withoutFences.indexOf('{');
  const end = withoutFences.lastIndexOf('}');
  const candidate =
    start !== -1 && end > start ? withoutFences.slice(start, end + 1) : withoutFences;

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(candidate) as Record<string, unknown>;
  } catch {
    throw new AIError('The AI returned a response that could not be parsed as JSON. Try again.');
  }

  const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';

  return {
    summary: summary || 'No summary was generated.',
    features: toStringArray(parsed.features),
    fixes: toStringArray(parsed.fixes),
    performance: toStringArray(parsed.performance),
    docs: toStringArray(parsed.docs),
  };
}

/** Analyze commits using the Google Gemini API. */
async function analyzeWithGemini(
  prompt: string,
  model: string,
  apiKey: string,
): Promise<PulseAnalysis> {
  const ai = new GoogleGenAI({ apiKey });

  let text: string | undefined;
  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    });
    text = response.text;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new AIError(`Gemini request failed: ${message}`);
  }

  if (!text) throw new AIError('Gemini returned an empty response.');
  return parseAnalysis(text);
}

/** Analyze commits using a local Ollama model. */
async function analyzeWithOllama(
  prompt: string,
  model: string,
  host: string,
): Promise<PulseAnalysis> {
  const url = `${host.replace(/\/+$/, '')}/api/generate`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt,
        system: SYSTEM_PROMPT,
        stream: false,
        format: 'json',
        options: { temperature: 0.2 },
      }),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new AIError(`Could not reach Ollama at ${host}. Is it running? (${message})`);
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new AIError(`Ollama responded with HTTP ${response.status}. ${body.slice(0, 300)}`);
  }

  const data = (await response.json()) as { response?: string };
  const text = data.response ?? '';
  if (!text) throw new AIError('Ollama returned an empty response.');
  return parseAnalysis(text);
}

/**
 * Send the commits to the configured AI provider and return a structured analysis.
 */
export async function analyzeCommits(
  commits: Commit[],
  options: AnalyzeOptions,
): Promise<PulseAnalysis> {
  const prompt = buildUserPrompt(commits);

  if (options.provider === 'ollama') {
    return analyzeWithOllama(prompt, options.model, options.host ?? DEFAULT_OLLAMA_HOST);
  }

  if (!options.apiKey) {
    throw new AIError('A GEMINI_API_KEY is required to use the Gemini provider.');
  }
  return analyzeWithGemini(prompt, options.model, options.apiKey);
}
