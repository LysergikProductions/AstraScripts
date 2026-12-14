(() => {
  'use strict';

  const MAX = 999;
  const START = '1 = 1\n2 = 2\n3 = 3\n4 = 4\n5 = 5';
  const validX = x => Number.isInteger(x) && x >= 0 && x <= MAX;
  const validY = s => /^[+-]?\d+$/.test(s) && Number.isSafeInteger(Number(s));

  function parsePairs(text) {
    const pairs = new Map();
    text.split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      const match = /^([+-]?\d+)(?:\s*(?:=>|->|→|=|:|,)\s*|\s+)([+-]?\d+)$/.exec(line.trim());
      if (!match) throw Error(`Line ${i + 1} needs a pair like 3 = 9.`);
      const x = Number(match[1]), y = Number(match[2]);
      if (!validX(x)) throw Error(`Use an input from 0 to ${MAX} on line ${i + 1}.`);
      if (!validY(match[2])) throw Error(`The result on line ${i + 1} exceeds safe integer precision.`);
      if (pairs.has(x) && pairs.get(x) !== y) throw Error(`Input ${x} has conflicting results on line ${i + 1}.`);
      pairs.set(x, y);
    });
    return pairs;
  }

  // A complete output vector is a collision-free key on this finite domain.
  // Simpler labels are inserted first when multiple names describe one function.
  function buildLibrary(demo = false) {
    const unique = new Map();
    function rule(label, complexity, f) {
      const values = Int32Array.from({length: MAX + 1}, (_, x) => f(x));
      const key = values.join(',');
      if (unique.has(key)) unique.get(key).aliases.push(label);
      else unique.set(key, {label, aliases: [], complexity, values});
    }
    const digits = x => Array.from(String(x), Number);
    const sum = x => digits(x).reduce((a, b) => a + b);
    rule('x', 0, x => x);
    rule('First digit', 1, x => Number(String(x)[0]));
    rule('Last digit', 1, x => x % 10);
    rule('Digit sum', 1, sum);
    rule('x mod 6', 1, x => x % 6);
    if (demo) return [...unique.values()];

    rule('Digital root', 2, x => x === 0 ? 0 : 1 + (x - 1) % 9);
    rule('Digit product', 1, x => digits(x).reduce((a, b) => a * b));
    rule('Digit count', 1, x => digits(x).length);
    rule('Largest digit', 1, x => Math.max(...digits(x)));
    rule('Smallest digit', 1, x => Math.min(...digits(x)));
    rule('Reversed digits', 1, x => Number(digits(x).reverse().join('')));
    rule('Sum of squared digits', 2, x => digits(x).reduce((a, b) => a + b*b, 0));
    rule('Number of ones in binary', 2, x => x.toString(2).replace(/0/g, '').length);
    rule('⌊√x⌋', 2, x => Math.floor(Math.sqrt(x)));
    rule('x(x + 1) / 2', 2, x => x * (x + 1) / 2);
    rule('x(x − 1) / 2', 2, x => x * (x - 1) / 2);
    const shift = n => n ? (n > 0 ? ' + ' : ' − ') + Math.abs(n) : '';
    for (let b = -9; b <= 9; b++) {
      rule(String(b), 1, () => b);
      for (let a = -9; a <= 9; a++) {
        if (!a || (a === 1 && b === 0)) continue;
        const scale = (a < 0 ? '−' : '') + (Math.abs(a) === 1 ? '' : Math.abs(a));
        rule(scale + 'x' + shift(b), Number(a !== 1) + Number(b !== 0), x => a*x + b);
      }
      rule('x²' + shift(b), b ? 2 : 1, x => x*x + b);
      rule('x³' + shift(b), b ? 2 : 1, x => x*x*x + b);
    }
    for (let n = 2; n <= 32; n++) {
      if (n !== 6) rule('x mod ' + n, 1, x => x % n);
      rule(`⌊x / ${n}⌋`, 2, x => Math.floor(x / n));
      rule(`⌈x / ${n}⌉`, 2, x => Math.ceil(x / n));
      rule(`Round(x / ${n})`, 2, x => Math.round(x / n));
    }
    return [...unique.values()].sort((a, b) => a.complexity - b.complexity);
  }

  function split(rules, x) {
    const groups = new Map();
    for (const rule of rules) {
      const y = rule.values[x];
      groups.set(y, (groups.get(y) || 0) + 1);
    }
    let gain = 0;
    for (const count of groups.values()) {
      const p = count / rules.length;
      gain -= p * Math.log2(p);
    }
    return {x, groups, gain};
  }

  function infer(library, pairs) {
    const matches = library.filter(rule => {
      for (const [x, y] of pairs) if (rule.values[x] !== y) return false;
      return true;
    });
    // A deterministic rule's answer has zero entropy given the rule.
    // With equal weight per distinct rule, information gain is answer entropy.
    let best = null;
    if (matches.length > 1) {
      for (let x = 0; x <= MAX; x++) {
        if (pairs.has(x)) continue;
        const trial = split(matches, x);
        if (!best || trial.gain > best.gain + 1e-10) best = trial;
      }
    }
    return {matches, best};
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {START, MAX, parsePairs, buildLibrary, split, infer};
    return;
  }

  register('rules', root => {
    const libraries = {full: buildLibrary(), demo: buildLibrary(true)};
    root.innerHTML = `
      <style>
        .rd-input {font: 1rem/1.6 ui-monospace, monospace; min-height: 9rem; resize: vertical}
        .rd-pair {display: grid; grid-template-columns: minmax(0,1fr) auto minmax(0,1fr) auto; gap: 10px; align-items: end}
        .rd-pair span {align-self: end; line-height: 42px}
        .rd-next {font-size: clamp(1.55rem,4vw,2.3rem); font-weight: 650; letter-spacing: -.03em}
        .rd-answers {display: flex; flex-wrap: wrap; gap: 7px}
        .rd-answers .btn {font-variant-numeric: tabular-nums; padding: 6px 11px; gap: 9px; font-size: .95rem}
        .rd-answers .btn[aria-pressed=true] {border-color: var(--accent); color: var(--accent)}
        .rd-answers button small {color: var(--muted); font-size: .74rem}
        .rd-answers button b {font-weight: 600}
        .rd-empty:empty {display: none}
        .rd-list {margin-top: 16px}
        .rd-list td:last-child, .rd-list th:last-child {text-align: right}
        .rd-list td:first-child, .rd-list th:first-child {width: 48px}
        .rd-status {min-height: 1.4em}
        .rd-pair label {min-width: 0}
        .rd-scope {width: auto; max-width: 100%}
        @media(max-width: 720px) {
          .rd-pair {grid-template-columns: minmax(0,1fr) auto minmax(0,1fr)}
          .rd-pair button {grid-column: 1/-1}
        }
      </style>
      <div class="grid asym">
        <section class="panel stack">
          <div class="row between"><h2>Examples</h2><button class="btn ghost" id="rd-reset">Reset</button></div>
          <label for="rd-pairs">One input and result per line</label>
          <textarea class="rd-input" id="rd-pairs" rows="5" spellcheck="false" placeholder="3 = 9">${START}</textarea>
          <div class="row between">
            <button class="btn ghost" id="rd-clear">Clear</button>
            <select class="rd-scope" id="rd-lib" aria-label="Rule library">
              <option value="full">All ${libraries.full.length} rules</option>
              <option value="demo">Five-rule demo</option>
            </select>
          </div>
          <div class="small muted">Use inputs from 0 to 999 and integer results. Try your own examples or switch to the five-rule demo.</div>
          <div id="rd-error" class="error rd-empty" role="alert"></div>
        </section>
        <section class="panel stack">
          <div id="rd-status" class="rd-status" aria-live="polite"></div>
          <form id="rd-form" class="rd-pair">
            <label>Input x<input id="rd-x" type="text" inputmode="numeric" required autocomplete="off"></label>
            <span class="muted" aria-hidden="true">→</span>
            <label>Result y<input id="rd-y" type="text" inputmode="text" required autocomplete="off" placeholder="?"></label>
            <button class="btn primary" type="submit">Add pair</button>
          </form>
          <div class="error rd-empty" id="rd-warning" role="alert"></div>
          <div id="rd-gain" class="small muted rd-empty"></div>
          <div id="rd-answers" class="rd-answers rd-empty"></div>
          <div id="rd-preview" class="small accent rd-empty" aria-live="polite"></div>
        </section>
      </div>
      <section class="panel stack rd-list">
        <div class="row between">
          <h2 id="rd-count">Matching rules</h2>
          <button class="btn" id="rd-save">Export JSON</button>
        </div>
        <div class="tablewrap" id="rd-table"></div>
        <div id="rd-pages" class="row between rd-empty"></div>
        <details class="small muted">
          <summary>How are rules compared?</summary>
          <p>Simpler formulas appear first. Rules with identical answers for every input from 0 to 999 count once. Even one match only identifies a rule within the selected library.</p>
          <p>The recommendation maximizes the information in the predicted result. Each distinct matching rule gets equal weight. Ties go to the smallest untested input. Two equally likely answers yield one bit of information.</p>
        </details>
      </section>`;

    const $ = id => root.querySelector('#rd-' + id);
    const pairsBox = $('pairs'), input = $('x'), answer = $('y'), library = $('lib');
    let rows, matches, best, trial, page, showAll;
    const pageSize = 10;
    const plural = n => n === 1 ? 'rule' : 'rules';

    function drawTable() {
      const count = matches.length;
      $('count').textContent = `${count} matching ${plural(count)}`;
      const start = page * pageSize;
      const end = Math.min(start + pageSize, count);
      $('table').innerHTML = count ? `<table><thead><tr><th>#</th><th>Rule</th>
        <th>${trial ? 'y at x = ' + trial.x : 'y'}</th></tr></thead><tbody>` +
        matches.slice(start, end).map((r, i) => `<tr><td class="muted">${start+i+1}</td>
          <td>${esc(r.label)}${r.aliases.length ? ' <span class="small muted">or ' + esc(r.aliases.join(', ')) + '</span>' : ''}</td>
          <td class="mono accent">${trial ? r.values[trial.x] : '—'}</td></tr>`).join('') + '</tbody></table>'
        : '<span class="muted">Edit the examples or choose another library to start again.</span>';
      $('pages').innerHTML = count > pageSize ? `<button class="btn" data-page="-1" ${page === 0 ? 'disabled' : ''}>Previous</button>
        <span class="small muted">${start+1}–${end} of ${count}</span>
        <button class="btn" data-page="1" ${end === count ? 'disabled' : ''}>Next</button>` : '';
    }

    function preview() {
      const y = answer.value.trim();
      const ready = trial && validY(y);
      for (const button of $('answers').querySelectorAll('[data-value]')) {
        button.setAttribute('aria-pressed', String(Boolean(ready && Number(y) === +button.dataset.value)));
      }
      const n = ready ? trial.groups.get(Number(y)) || 0 : 0;
      $('preview').textContent = !ready || !matches.length || rows.has(trial.x) ? ''
        : n ? `This answer would leave ${n} ${plural(n)}.` : 'This answer would rule out every remaining candidate.';
    }

    function drawTest() {
      const x = Number(input.value);
      trial = rows && /^\d+$/.test(input.value.trim()) && validX(x) ? split(matches, x) : null;
      $('warning').textContent = !rows ? '' : !trial ? 'Choose an input from 0 to 999.'
        : rows.has(x) ? 'This input is already listed. Edit the original line to change it.' : '';
      $('form').querySelector('button').disabled = !trial || rows.has(x);
      if (best) {
        const custom = !trial || trial.x !== best.x;
        $('best').style.display = custom ? '' : 'none';
        $('prompt').textContent = !trial ? 'Choose an input below.' : `What does your rule return for ${trial.x}?`;
      }
      $('gain').textContent = '';
      $('answers').innerHTML = '';
      if (trial && matches.length) {
        const n = trial.groups.size;
        $('gain').textContent = n > 1 ? `${n} predicted results · ${trial.gain.toFixed(2)} bits. Pick a value to preview it or enter your own. Counts show how many rules predict each result.`
          : 'All remaining rules agree on this result.';
        const list = [...trial.groups].sort((a,b) => b[1] - a[1] || a[0] - b[0]);
        $('answers').innerHTML = list.slice(0, showAll ? n : 8).map(([v, k]) =>
          `<button class="btn" data-value="${v}" aria-label="Result ${v} predicted by ${k} ${plural(k)}"><b>${v}</b><small>×${k}</small></button>`).join('') +
          (n > 8 ? `<button class="btn ghost" data-more>${showAll ? 'Show fewer' : '+' + (n - 8) + ' more'}</button>` : '');
      }
      drawTable();
      preview();
    }

    function update() {
      rows = null; matches = []; best = null; page = 0; showAll = false;
      $('error').textContent = '';
      answer.value = '';
      try {
        rows = parsePairs(pairsBox.value);
        ({matches, best} = infer(libraries[library.value], rows));
      } catch (error) {
        $('error').textContent = error.message;
      }
      input.disabled = answer.disabled = $('save').disabled = !rows;
      let next = 0;
      while (rows && rows.has(next)) next++;
      input.value = !rows || next > MAX ? '' : best ? best.x : next;
      const count = matches.length;
      $('status').innerHTML = !rows ? '<h2>Check your examples</h2>' : best ?
        `<div class="row between"><span class="eyebrow">Best next test</span><span class="chip">${count} rules left</span></div>
        <div class="row between"><strong class="rd-next accent">x = ${best.x}</strong><button class="btn ghost" id="rd-best">Use suggestion</button></div>
        <div class="muted" id="rd-prompt"></div>` :
        count ? `<div class="eyebrow">One library match</div><div class="rd-next accent">${esc(matches[0].label)}</div>
        <div class="small muted">Other rules outside this library can still fit. Test a new input to check this candidate.</div>` :
        '<h2>No exact match</h2><p class="muted">Check the examples. Your rule may be outside this library.</p>';
      if (rows && next > MAX) {
        input.disabled = answer.disabled = true;
        $('status').innerHTML += '<p>Every input has been tested.</p>';
      }
      drawTest();
      if (rows && next > MAX) $('warning').textContent = '';
    }

    pairsBox.oninput = library.onchange = update;
    $('reset').onclick = () => { pairsBox.value = START; library.value = 'full'; update(); };
    $('clear').onclick = () => { pairsBox.value = ''; update(); pairsBox.focus(); };
    $('status').onclick = e => {
      if (e.target.id === 'rd-best' && best) {
        input.value = best.x; input.oninput(); answer.focus();
      }
    };
    input.oninput = () => { answer.value = ''; showAll = false; drawTest(); };
    answer.oninput = () => {
      if (trial && !rows.has(trial.x)) $('warning').textContent = '';
      preview();
    };
    $('answers').onclick = e => {
      const button = e.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-more')) { showAll = !showAll; drawTest(); return; }
      answer.value = button.dataset.value; answer.oninput(); answer.focus();
    };
    $('pages').onclick = e => {
      if (!e.target.dataset.page) return;
      page += Number(e.target.dataset.page); drawTable();
    };
    $('form').onsubmit = e => {
      e.preventDefault();
      if (!trial || rows.has(trial.x)) return;
      if (!validY(answer.value.trim())) { $('warning').textContent = 'Enter a whole number within safe integer precision.'; return; }
      pairsBox.value = (pairsBox.value.trimEnd() + '\n' + trial.x + ' = ' + Number(answer.value)).trimStart();
      update();
      pairsBox.scrollTop = pairsBox.scrollHeight;
      answer.focus();
    };
    $('save').onclick = () => {
      saveFile('rule-detective.json', JSON.stringify({
        library: library.value, inputDomain: [0,MAX], examples: [...rows],
        recommendation: best && {x: best.x, expectedBits: best.gain},
        testInput: trial ? trial.x : null,
        matches: matches.map(m => ({rule: m.label, aliases: m.aliases, result: trial ? m.values[trial.x] : null}))
      }, null, 2), 'application/json');
    };
    update();
    return () => {};
  });
})();
