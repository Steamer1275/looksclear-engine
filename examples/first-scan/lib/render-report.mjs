// Turn a LooksClear ScanResult into one self-contained HTML page: no scripts, no external assets.
// Everything taken from the result is escaped, because evidence snippets come from the scanned site.

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const SEVERITIES = ["critical", "high", "medium", "low"];
const CONFIDENCE = { proven: "Proven", likely: "Likely", needs_review: "Needs review" };
const ACRONYMS = { ai: "AI", ip: "IP", ugc: "UGC" };
const label = (id) => ACRONYMS[id] ?? id.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Only link to http(s) URLs; anything else is shown as text. */
function link(url, text) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return `<a href="${esc(parsed.href)}">${esc(text ?? url)}</a>`;
  } catch {}
  return esc(text ?? url);
}

function evidenceList(issue) {
  if (!issue.evidence.length) return "";
  const items = issue.evidence.slice(0, 5).map((e) => {
    const parts = [];
    if (e.detail) parts.push(`<span>${esc(e.detail)}</span>`);
    if (e.snippet) parts.push(`<code>${esc(e.snippet.slice(0, 300))}</code>`);
    if (e.url) parts.push(`<span class="muted">${esc(e.url)}</span>`);
    return `<li>${parts.join(" ")}</li>`;
  });
  const more = issue.evidence.length > 5 ? `<li class="muted">and ${issue.evidence.length - 5} more</li>` : "";
  return `<h4>Evidence</h4><ul class="evidence">${items.join("")}${more}</ul>`;
}

function issueCard(issue) {
  const laws = issue.laws.length
    ? `<h4>Why it matters</h4><ul>${issue.laws.map((l) => `<li>${link(l.url, [l.name, l.ref].filter(Boolean).join(", "))} <span class="muted">(${esc(l.jurisdiction)})</span></li>`).join("")}</ul>`
    : "";
  const steps = issue.fix.steps?.length ? `<ol>${issue.fix.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : "";
  const confidence = issue.confidenceLabel ?? "needs_review";
  return `<article class="issue sev-${esc(issue.severity)}">
  <header>
    <span class="badge">${esc(issue.severity)}</span>
    <h3>${esc(issue.title)}</h3>
    <span class="meta">${esc(issue.ruleId)} · ${esc(label(issue.category))} · ${esc(CONFIDENCE[confidence] ?? confidence)}</span>
  </header>
  <p>${esc(issue.description)}</p>
  ${issue.note ? `<p class="note">${esc(issue.note)}</p>` : ""}
  ${evidenceList(issue)}
  ${laws}
  <h4>How to fix it</h4>
  <p>${esc(issue.fix.summary)}</p>
  ${steps}
</article>`;
}

export function renderReport(result, { title = "LooksClear scan" } = {}) {
  const { summary } = result;
  const counts = SEVERITIES.map((s) => `<li class="sev-${s}"><strong>${summary.counts[s] ?? 0}</strong> ${s}</li>`).join("");
  const categories = [...result.categoryScores]
    .sort((a, b) => a.score - b.score)
    .map((c) => `<tr><th scope="row">${esc(label(c.category))}</th><td>${c.score}</td><td>${c.issues}</td><td>${c.checked}</td></tr>`)
    .join("");
  const unconfirmed = summary.unconfirmed?.length
    ? `<section><h2>Needs a browser to confirm</h2><p class="muted">These matched in the page source but can't be confirmed without running the page in a browser, so they are left out of the score.</p><ul>${summary.unconfirmed
        .map((u) => `<li><strong>${esc(u.ruleId)}</strong> ${esc(u.title)}: ${esc(u.detail)} <span class="muted">${esc(u.reason)}</span></li>`)
        .join("")}</ul></section>`
    : "";
  const notes = summary.notes.length ? `<section><h2>Scan notes</h2><ul>${summary.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></section>` : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  :root { --ink: #1d232a; --muted: #5b6672; --line: #d9dee3; --bg: #f7f8f9; --card: #fff;
          --critical: #a4161a; --high: #c2410c; --medium: #8a6100; --low: #3b6b8f; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--ink); background: var(--bg); }
  main { max-width: 920px; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
  h1 { font-size: 1.6rem; margin: 0 0 .25rem; }
  h2 { font-size: 1.2rem; margin: 2.5rem 0 .75rem; }
  h3 { font-size: 1.05rem; margin: .25rem 0; }
  h4 { font-size: .8rem; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); margin: 1rem 0 .25rem; }
  .muted, .meta { color: var(--muted); font-size: .875rem; }
  .summary { display: flex; flex-wrap: wrap; gap: 1.5rem; align-items: center; background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 1.25rem 1.5rem; margin-top: 1.25rem; }
  .score { font-size: 3rem; font-weight: 700; line-height: 1; }
  .score small { font-size: 1rem; color: var(--muted); font-weight: 400; }
  .counts { list-style: none; display: flex; gap: 1rem; padding: 0; margin: 0; flex-wrap: wrap; }
  .counts li { border-left: 4px solid currentColor; padding-left: .5rem; }
  .counts strong { font-size: 1.3rem; color: var(--ink); }
  table { width: 100%; border-collapse: collapse; background: var(--card); border: 1px solid var(--line); }
  th, td { text-align: left; padding: .45rem .75rem; border-bottom: 1px solid var(--line); }
  thead th { font-size: .8rem; text-transform: uppercase; color: var(--muted); }
  .issue { background: var(--card); border: 1px solid var(--line); border-left: 6px solid currentColor; border-radius: 8px; padding: 1rem 1.25rem; margin: 1rem 0; }
  .issue > * { color: var(--ink); }
  .issue header { display: grid; gap: .1rem; }
  .badge { justify-self: start; font-size: .75rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #fff; background: currentColor; padding: .1rem .5rem; border-radius: 4px; }
  .issue .badge { color: inherit; }
  .sev-critical { color: var(--critical); } .sev-high { color: var(--high); } .sev-medium { color: var(--medium); } .sev-low { color: var(--low); }
  .issue.sev-critical .badge { background: var(--critical); color: #fff; } .issue.sev-high .badge { background: var(--high); color: #fff; }
  .issue.sev-medium .badge { background: var(--medium); color: #fff; } .issue.sev-low .badge { background: var(--low); color: #fff; }
  .evidence { padding-left: 1.1rem; }
  .evidence li { margin: .25rem 0; }
  code { font: .85rem/1.4 ui-monospace, Consolas, monospace; background: #eef1f4; padding: .05rem .3rem; border-radius: 3px; word-break: break-all; }
  .note { background: #fff8e6; border: 1px solid #f0dfb0; padding: .5rem .75rem; border-radius: 6px; }
  a { color: #0b5cad; }
  footer { margin-top: 3rem; color: var(--muted); font-size: .85rem; }
</style>
</head>
<body>
<main>
  <h1>${esc(title)}</h1>
  <p class="muted">${esc(result.finalUrl)} · ${summary.rulesChecked} rules checked · ${summary.pagesScanned.length} pages read · ${summary.durationMs} ms · engine ${esc(summary.engineVersion ?? "")}</p>

  <div class="summary">
    <div class="score">${result.score}<small>/100</small></div>
    <ul class="counts">${counts}</ul>
  </div>

  <h2>By category, lowest first</h2>
  <table>
    <thead><tr><th scope="col">Category</th><th scope="col">Score</th><th scope="col">Issues</th><th scope="col">Checks</th></tr></thead>
    <tbody>${categories}</tbody>
  </table>

  <h2>Findings (${result.issues.length})</h2>
  ${result.issues.map(issueCard).join("\n") || "<p>No findings.</p>"}
  ${unconfirmed}
  ${notes}

  <footer>
    Generated from real <code>@looksclear/engine</code> output by this demo. An automated risk assessment, not legal advice:
    findings marked "Needs review" need a person to check them.
  </footer>
</main>
</body>
</html>
`;
}
