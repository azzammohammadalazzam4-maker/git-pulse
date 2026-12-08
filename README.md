# ⚡ git-pulse

> **Your git history, decoded.** Point it at any repository and get a clean, AI-categorized changelog and a two-sentence project pulse — in seconds.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](#-license)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org)
[![npm version](https://img.shields.io/npm/v/git-pulse.svg)](https://www.npmjs.com/package/git-pulse)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#-contributing)

---

## 🤔 Why git-pulse?

Commit history is noisy. `feat: stuff`, `fix typo`, `wip`, `merge branch...` — none of it tells a human what actually changed or where the project is heading.

`git-pulse` reads your recent commits and turns them into:

- 🚀 **New Features**
- 🐛 **Bug Fixes**
- ⚡ **Performance & Refactoring**
- 📝 **Documentation & Chores**

…plus an **Executive Pulse Summary** that captures the momentum of your project in two sentences.

**Zero config. One command. Works offline.**

---

## 🚀 Quickstart

No install required — run it straight from `npx` inside any git repository:

```bash
npx git-pulse
```

That's it. You'll get a colorful, categorized digest printed right in your terminal.

To also write a `CHANGELOG.md`:

```bash
npx git-pulse --save
```

---

## 📦 Installation

Install globally if you use it often:

```bash
npm install -g git-pulse
git-pulse
```

Or run it locally without installing:

```bash
npx git-pulse --limit 50
```

---

## 🎬 Demo

> 📹 Demo GIF: not captured yet. When it exists it will go to `docs/demo.gif`.

```
  git-pulse   AI commit digest
  my-project · main · 20 commits · gemini:gemini-2.5-flash
  ────────────────────────────────────────────────────────────

  🧭 Executive Pulse
  The project doubled down on performance this cycle, shipping a new
  caching layer and a faster build pipeline. Stability work dominated
  the rest of the week, with several long-standing bugs closed.

  🚀 New Features
    • Added deep-link support to the dashboard
    • Introduced multi-workspace accounts

  🐛 Bug Fixes
    • Fixed a crash when opening settings with no network
    • Corrected timezone handling in scheduled reports

  ⚡ Performance & Refactoring
    • Rewrote the query builder to cut N+1 requests

  📝 Documentation & Chores
    • Updated the contributing guide and bumped CI to Node 20
```

---

## 🛠 Usage

```bash
git-pulse [options]
```

| Flag | Short | Description | Default |
| --- | --- | --- | --- |
| `--limit <number>` | `-n` | Number of recent commits to analyze. | `20` |
| `--save` | `-s` | Prepend the result to `CHANGELOG.md`. | `false` |
| `--local` | `-l` | Use a local **Ollama** model instead of Gemini. | `false` |
| `--model <name>` | `-m` | AI model to use. | `gemini-2.5-flash` / `llama3` |
| `--host <url>` | | Ollama server URL (with `--local`). | `http://localhost:11434` |
| `--quiet` | | Hide spinners (useful for scripts / CI). | `false` |
| `--version` | `-v` | Print the version number. | |
| `--help` | `-h` | Show help. | |

### Examples

```bash
# Digest the last 20 commits (default)
git-pulse

# Analyze the last 100 commits and save them to CHANGELOG.md
git-pulse --limit 100 --save

# Run fully offline with a local Ollama model
git-pulse --local --model llama3

# Use a different Gemini model
git-pulse --model gemini-2.5-pro
```

---

## 🌐 Web UI & API

Prefer clicking to typing? Start the built-in server to get a clean web interface **and** a JSON API:

```bash
git-pulse serve
```

Then open the printed URL (defaults to <http://127.0.0.1:3000>). The UI lets you pick a repository path, commit count, provider and model, and renders the categorized digest — with buttons to copy or download the Markdown.

### `serve` options

| Flag | Short | Description | Default |
| --- | --- | --- | --- |
| `--port <number>` | `-p` | Port to listen on. | `3000` |
| `--bind <address>` | | Address to bind (use `0.0.0.0` to expose on the network). | `127.0.0.1` |
| `--open` | | Open the web UI in your default browser. | `false` |

```bash
# Start on a custom port and open the browser
git-pulse serve --port 4321 --open
```

### HTTP API

The server exposes a small JSON API you can call from scripts, dashboards, or your own tools.

**`POST /api/analyze`** — analyze a repository.

```bash
curl -X POST http://127.0.0.1:3000/api/analyze \
  -H "Content-Type: application/json" \
  -d '{ "path": "D:/my-repo", "limit": 30, "provider": "gemini" }'
```

Request body (all fields optional):

| Field | Type | Description | Default |
| --- | --- | --- | --- |
| `path` | string | Repository path to analyze. | server working directory |
| `limit` | number | Number of recent commits. | `20` |
| `provider` | `"gemini"` \| `"ollama"` | AI provider. | `"gemini"` |
| `model` | string | Model name. | provider default |
| `host` | string | Ollama host URL. | `http://localhost:11434` |
| `save` | boolean | Write the result to `CHANGELOG.md`. | `false` |

Example response:

```json
{
  "ok": true,
  "meta": { "repo": "my-repo", "branch": "main", "commitCount": 30, "provider": "gemini", "model": "gemini-2.5-flash" },
  "analysis": {
    "summary": "The project focused on performance and stability this cycle…",
    "features": ["Added deep-link support to the dashboard"],
    "fixes": ["Corrected timezone handling in scheduled reports"],
    "performance": ["Rewrote the query builder to cut N+1 requests"],
    "docs": ["Updated the contributing guide"]
  },
  "markdown": "## 2026-12-06 — Pulse (30 commits)…",
  "saved": null
}
```

**`GET /api/health`** — liveness probe.

```bash
curl http://127.0.0.1:3000/api/health
# { "ok": true, "name": "git-pulse", "service": "api" }
```

> ℹ️ The server reads `GEMINI_API_KEY` from its own environment. For `provider: "gemini"` the key must be set before starting `serve`; otherwise use `provider: "ollama"`.

---

## 🔑 Configuration

`git-pulse` reads configuration from **environment variables** — either from your shell or from a `.env` file in the current directory.

| Variable | Used by | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Gemini | Your Google AI Studio API key. |
| `OLLAMA_HOST` | Ollama | Ollama server URL. Defaults to `http://localhost:11434`. |

### Option A — Google Gemini (default)

1. Get a free API key at <https://aistudio.google.com/app/apikey>.
2. Create a `.env` file in your repository:

   ```env
   GEMINI_API_KEY=your-key-here
   ```

   …or export it in your shell:

   ```bash
   # Bash / Zsh
   export GEMINI_API_KEY=your-key-here

   # PowerShell
   $env:GEMINI_API_KEY="your-key-here"
   ```

3. Run `git-pulse`.

If the key is missing, `git-pulse` prints friendly setup instructions instead of failing silently.

### Option B — Local Ollama (offline, private, free)

1. Install [Ollama](https://ollama.com).
2. Pull a model: `ollama pull llama3`.
3. Run `git-pulse --local`.

Your commits never leave your machine in this mode.

---

## 🧱 Project Structure

```
git-pulse/
├── src/
│   ├── index.ts       # CLI entry point (commander, ora, chalk)
│   ├── git.ts         # git log extraction via child_process
│   ├── ai.ts          # Gemini + Ollama providers & prompt engineering
│   ├── formatter.ts   # terminal & Markdown rendering, CHANGELOG writing
│   ├── server.ts      # `serve` command: HTTP API + static UI host
│   ├── ui.ts          # embedded single-page web interface
│   └── types.ts       # shared TypeScript types
├── dist/              # compiled output (generated)
├── package.json
├── tsconfig.json
└── README.md
```

---

## 💻 Development

```bash
# Install dependencies
npm install

# Build the TypeScript sources into dist/
npm run build

# Run locally
node dist/index.js --help

# Watch mode
npm run dev
```

---

## 🤝 Contributing

Contributions are welcome! Open an issue or submit a pull request.

1. Fork the repo and create your branch: `git checkout -b feature/amazing-thing`.
2. Commit your changes (ironically, `git-pulse` will summarize them for you 🙂).
3. Push and open a PR.

---

## 📄 License

Released under the [MIT License](LICENSE).

Built and maintained by **محمد حسام العزام (Muhammad Husam Al-Azzam)** — PSHE Studio.
The package metadata still credits "git-pulse contributors" as the npm author;
this line is the human author of record.

---

<p align="center">Built with ❤️ for developers who hate writing changelogs by hand.</p>
