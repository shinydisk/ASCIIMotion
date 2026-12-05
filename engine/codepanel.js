// engine/codepanel.js
// The little editor window under a scene: shows the scene's own source,
// lightly highlighted, and walks from one function to the next while it runs.

const KEYWORDS = /\b(const|let|var|function|return|for|if|else|while|of|in|new|export|default|import|from|this|true|false|null|undefined)\b/g;

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function highlight(line) {
  const cut = line.indexOf('//');
  const code = cut >= 0 ? line.slice(0, cut) : line;
  const comment = cut >= 0 ? line.slice(cut) : '';
  let html = escapeHtml(code)
    .replace(/\b(\d+\.?\d*|\.\d+)\b/g, '<span class="n">$1</span>')
    .replace(KEYWORDS, '<span class="k">$1</span>')
    .replace(/\b([a-zA-Z_]\w*)(?=\s*\()/g, '<span class="f">$1</span>');
  if (comment) html += `<span class="c">${escapeHtml(comment)}</span>`;
  return html;
}

const FN_LINE = /^\s*(export\s+)?(default\s+)?(async\s+)?function\s+\w+|^\s{2}\w+\s*\([^)]*\)\s*\{/;

export async function createCodePanel(host, url, filename) {
  const src = await (await fetch(url)).text();
  const lines = src.split('\n');
  const fnLines = lines.map((l, i) => (FN_LINE.test(l) ? i : -1)).filter((i) => i >= 0);

  host.innerHTML = `
    <div class="cp-head">
      <span class="cp-dots"><i></i><i></i><i></i></span>
      <span class="cp-name">${escapeHtml(filename)}</span>
      <span class="cp-status"><b>●</b>running <span class="cp-fps">-- fps</span></span>
    </div>
    <div class="cp-body"><pre>${lines
      .map((l, i) => `<div class="cp-line" data-i="${i}"><span class="ln">${i + 1}</span>${highlight(l) || ' '}</div>`)
      .join('')}</pre></div>`;

  const body = host.querySelector('.cp-body');
  const rows = host.querySelectorAll('.cp-line');
  const fps = host.querySelector('.cp-fps');
  let k = 0;
  let acc = 0;

  function focus(i) {
    rows.forEach((r) => r.classList.remove('on'));
    const row = rows[i];
    if (!row) return;
    row.classList.add('on');
    body.scrollTo({ top: row.offsetTop - body.clientHeight * 0.3, behavior: 'smooth' });
  }
  if (fnLines.length) focus(fnLines[0]);

  return {
    update(dt, currentFps) {
      fps.textContent = `${Math.round(currentFps)} fps`;
      acc += dt;
      if (acc > 2.5 && fnLines.length) {
        acc = 0;
        k = (k + 1) % fnLines.length;
        focus(fnLines[k]);
      }
    },
  };
}
