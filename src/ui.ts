/**
 * Embedded single-page web UI for `git-pulse serve`.
 *
 * The whole UI (markup, styles, and a tiny vanilla-JS client) lives in this
 * module so no extra build step or static assets are required at runtime.
 */

/** Return the full HTML document for the local web UI. */
export function renderHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>git-pulse · AI commit digest</title>
<style>
  :root {
    --bg: #0b0d12;
    --card: #141824;
    --card-2: #1a1f2e;
    --border: #262d40;
    --text: #e7e9f0;
    --muted: #949cb2;
    --accent: #7c3aed;
    --accent-2: #a855f7;
    --green: #34d399;
    --red: #f87171;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    color: var(--text);
    background:
      radial-gradient(1100px 500px at 15% -10%, rgba(124,58,237,.30), transparent 60%),
      radial-gradient(900px 500px at 90% 0%, rgba(168,85,247,.18), transparent 55%),
      var(--bg);
    padding: 40px 20px 80px;
  }
  .wrap { max-width: 860px; margin: 0 auto; }
  header { margin-bottom: 28px; }
  .brand {
    display: flex; align-items: center; gap: 10px;
    font-size: 26px; font-weight: 800; letter-spacing: -.5px;
  }
  .dot {
    width: 14px; height: 14px; border-radius: 50%;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    box-shadow: 0 0 22px rgba(168,85,247,.75);
  }
  .tag { color: var(--muted); margin: 8px 0 0; font-size: 15px; }
  .card {
    background: linear-gradient(180deg, var(--card), var(--card-2));
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 22px;
    box-shadow: 0 18px 50px rgba(0,0,0,.35);
  }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  @media (max-width: 620px) { .grid { grid-template-columns: 1fr; } }
  label { display: flex; flex-direction: column; gap: 7px; font-size: 13px; color: var(--muted); }
  input, select {
    background: #0e1220; color: var(--text);
    border: 1px solid var(--border); border-radius: 10px;
    padding: 11px 12px; font-size: 14px; outline: none;
    transition: border-color .15s ease, box-shadow .15s ease;
  }
  input:focus, select:focus { border-color: var(--accent-2); box-shadow: 0 0 0 3px rgba(124,58,237,.25); }
  .check {
    flex-direction: row; align-items: center; gap: 9px;
    margin: 18px 0 4px; font-size: 14px; color: var(--text);
  }
  .check input { width: 16px; height: 16px; accent-color: var(--accent); }
  button {
    cursor: pointer; border: 0; border-radius: 11px;
    font-size: 15px; font-weight: 700; color: #fff;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    padding: 12px 22px;
    transition: transform .12s ease, opacity .12s ease;
  }
  button:hover:not(:disabled) { transform: translateY(-1px); }
  button:disabled { opacity: .55; cursor: not-allowed; }
  #run { width: 100%; margin-top: 18px; padding: 14px; }
  .ghost {
    background: transparent; border: 1px solid var(--border);
    color: var(--text); font-weight: 600; font-size: 13px; padding: 9px 14px;
  }
  .hidden { display: none !important; }
  .status, .error {
    margin-top: 20px; padding: 14px 16px; border-radius: 12px; font-size: 14px;
  }
  .status { background: rgba(124,58,237,.12); border: 1px solid rgba(124,58,237,.35); color: #cbb6ff; }
  .error { background: rgba(248,113,113,.10); border: 1px solid rgba(248,113,113,.4); color: #fca5a5; }
  .results { margin-top: 28px; }
  .meta { color: var(--muted); font-size: 13px; margin-bottom: 16px; }
  .pulse, .sec {
    background: var(--card); border: 1px solid var(--border);
    border-radius: 14px; padding: 18px 20px; margin-bottom: 14px;
  }
  .pulse { border-color: rgba(168,85,247,.4); background: linear-gradient(180deg, rgba(124,58,237,.14), rgba(124,58,237,.04)); }
  .pulse h2, .sec h3 { margin: 0 0 10px; font-size: 16px; }
  .pulse p { margin: 0; line-height: 1.6; }
  .sec ul { margin: 0; padding-left: 20px; line-height: 1.7; }
  .sec li { margin-bottom: 3px; }
  .saved { color: var(--green); font-size: 14px; margin: 6px 2px 16px; }
  .actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 6px; }
  footer { color: var(--muted); font-size: 12.5px; margin-top: 34px; line-height: 1.7; }
  code { background: #0e1220; border: 1px solid var(--border); border-radius: 6px; padding: 1px 6px; }
</style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="brand"><span class="dot"></span> git-pulse</div>
      <p class="tag">Point at any repository and get an AI-categorized changelog in seconds.</p>
    </header>

    <section class="card">
      <div class="grid">
        <label>Repository path
          <input id="path" placeholder="defaults to the server working directory" />
        </label>
        <label>Commits to analyze
          <input id="limit" type="number" min="1" value="20" />
        </label>
        <label>Provider
          <select id="provider">
            <option value="gemini">Google Gemini</option>
            <option value="ollama">Ollama (local)</option>
          </select>
        </label>
        <label>Model
          <input id="model" placeholder="gemini-2.5-flash" />
        </label>
        <label id="hostWrap" class="hidden">Ollama host
          <input id="host" value="http://localhost:11434" />
        </label>
      </div>
      <label class="check"><input id="save" type="checkbox" /> Save the result to CHANGELOG.md</label>
      <button id="run">Analyze</button>
    </section>

    <div id="status" class="status hidden"></div>
    <div id="error" class="error hidden"></div>
    <div id="results" class="results"></div>

    <footer>
      JSON API: <code>POST /api/analyze</code> &nbsp;·&nbsp; <code>GET /api/health</code><br />
      Send a JSON body like <code>{ "limit": 20, "provider": "gemini" }</code> to integrate git-pulse into your own tools.
    </footer>
  </div>

<script>
  var $ = function (id) { return document.getElementById(id); };
  var providerEl = $('provider');
  var hostWrap = $('hostWrap');
  var modelEl = $('model');
  var lastMarkdown = '';

  function reveal(id) { $(id).classList.remove('hidden'); }
  function conceal(id) { $(id).classList.add('hidden'); }
  function setStatus(text) {
    var el = $('status');
    if (text) { el.textContent = text; reveal('status'); } else { conceal('status'); }
  }
  function setError(text) { var el = $('error'); el.textContent = text; reveal('error'); }
  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function syncProvider() {
    var isLocal = providerEl.value === 'ollama';
    if (isLocal) { reveal('hostWrap'); } else { conceal('hostWrap'); }
    modelEl.placeholder = isLocal ? 'llama3' : 'gemini-2.5-flash';
  }
  providerEl.addEventListener('change', syncProvider);
  syncProvider();

  function render(data) {
    conceal('status');
    var a = data.analysis;
    var m = data.meta;
    lastMarkdown = data.markdown || '';
    var html = '';
    html += '<div class="meta">' + esc(m.repo) + ' · ' + esc(m.branch) + ' · ' + m.commitCount +
      ' commits · ' + esc(m.provider) + ':' + esc(m.model) + '</div>';
    html += '<div class="pulse"><h2>🧭 Executive Pulse</h2><p>' + esc(a.summary) + '</p></div>';
    var sections = [
      ['🚀', 'New Features', a.features],
      ['🐛', 'Bug Fixes', a.fixes],
      ['⚡', 'Performance & Refactoring', a.performance],
      ['📝', 'Documentation & Chores', a.docs]
    ];
    sections.forEach(function (section) {
      var items = section[2];
      if (!items || !items.length) return;
      html += '<div class="sec"><h3>' + section[0] + ' ' + esc(section[1]) + '</h3><ul>';
      items.forEach(function (item) { html += '<li>' + esc(item) + '</li>'; });
      html += '</ul></div>';
    });
    if (data.saved) html += '<div class="saved">✔ Saved to ' + esc(data.saved) + '</div>';
    html += '<div class="actions">' +
      '<button id="copy" class="ghost">Copy Markdown</button>' +
      '<button id="download" class="ghost">Download .md</button></div>';

    var box = $('results');
    box.innerHTML = html;
    reveal('results');

    $('copy').addEventListener('click', function () {
      if (navigator.clipboard) navigator.clipboard.writeText(lastMarkdown);
    });
    $('download').addEventListener('click', function () {
      var blob = new Blob([lastMarkdown], { type: 'text/markdown' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url; link.download = 'CHANGELOG.md'; link.click();
      URL.revokeObjectURL(url);
    });
  }

  $('run').addEventListener('click', function () {
    var btn = $('run');
    var payload = {
      path: $('path').value.trim() || undefined,
      limit: parseInt($('limit').value, 10) || 20,
      provider: providerEl.value,
      model: modelEl.value.trim() || undefined,
      host: $('host').value.trim() || undefined,
      save: $('save').checked
    };
    btn.disabled = true;
    $('results').innerHTML = '';
    conceal('error');
    setStatus('Analyzing commits… this can take a few seconds.');
    fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(function (res) {
        return res.json().then(function (data) { return { ok: res.ok, data: data }; });
      })
      .then(function (result) {
        if (!result.ok || !result.data.ok) {
          throw new Error(result.data.error || 'Request failed');
        }
        render(result.data);
      })
      .catch(function (err) {
        conceal('status');
        setError(err && err.message ? err.message : String(err));
      })
      .then(function () { btn.disabled = false; });
  });
</script>
</body>
</html>
`;
}
