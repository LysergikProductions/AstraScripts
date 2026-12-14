// BugShrinker · offline delta debugging for text
(() => {
  'use strict';

  // A normal JSON.parse keeps only the last value of a repeated property.
  // Check the syntax first, then read the original keys in each object scope.
  function duplicateKey(text, target = null) {
    try { JSON.parse(text); } catch { return null; }
    const tokens = /"(?:\\[\s\S]|[^"\\])*"\s*:?|[{}]/g;
    const stack = [];
    let match;
    while ((match = tokens.exec(text)) !== null) {
      const token = match[0];
      if (token === '{') stack.push(new Set());
      else if (token === '}') stack.pop();
      else if (token.endsWith(':')) {
        const name = JSON.parse(token.slice(0, -1));
        const keys = stack[stack.length - 1];
        if (keys.has(name) && (target === null || name === target)) return name;
        keys.add(name);
      }
    }
    return null;
  }

  function condition(mode, text, literals) {
    if (mode === 'json') {
      const name = duplicateKey(text);
      if (name === null) throw new Error('Use valid JSON with a repeated key in the same object.');
      return {
        label: 'Repeated key ' + JSON.stringify(name),
        test: value => duplicateKey(value, name) !== null
      };
    }
    if (literals.length > 100000) throw new Error('Use shorter fragments.');
    const required = [...new Set(literals.split(/\r?\n/).filter(Boolean))];
    if (!required.length) throw new Error('Enter at least one fragment to keep.');
    if (required.length > 64) throw new Error('Use up to 64 different fragments.');
    return {
      label: required.length + (required.length === 1 ? ' required fragment' : ' required fragments'),
      test: value => required.every(fragment => value.includes(fragment))
    };
  }

  // Yield after each attempt so the page can redraw or cancel between tests.
  // Once a pass fails at full granularity we have tried every single deletion.
  function* minimize(text, test, unit = 'both', budget = 1000) {
    if (!Number.isInteger(budget) || budget < 1) throw new Error('Invalid test budget.');
    if (!['lines', 'characters', 'both'].includes(unit)) throw new Error('Unknown unit.');
    if (!test(text)) throw new Error('The original input must contain every required fragment.');
    let checks = 1, cuts = 0;
    const phases = unit === 'both' ? ['lines', 'characters'] : [unit];
    for (const phase of phases) {
      let items = phase === 'lines' ? text.match(/[^\n]*\n|[^\n]+$/g) || [] : Array.from(text);
      let divisions = 2;
      while (items.length) {
        const parts = Math.min(divisions, items.length);
        let reduced = false;
        for (let i = 0; i < parts; i++) {
          if (checks >= budget) return {text, checks, cuts, phase, complete: false};
          const start = Math.floor(i * items.length / parts);
          const end = Math.floor((i + 1) * items.length / parts);
          const candidate = items.slice(0, start).concat(items.slice(end));
          const value = candidate.join('');
          checks++;
          if (test(value)) {
            text = value;
            items = candidate;
            cuts++;
            reduced = true;
            divisions = Math.max(2, parts - 1);
          }
          yield {text, checks, cuts, phase, reduced};
          if (reduced) break;
        }
        if (!reduced) {
          if (parts === items.length) break;
          divisions = Math.min(parts * 2, items.length);
        }
      }
    }
    return {text, checks, cuts, phase: phases[phases.length - 1], complete: true};
  }

  const examples = {
    json: [
      '{', '  "batch": "MON-4726",', '  "warehouse": "Laval",',
      '  "sku": "CP-389",', '  "quantity": 24,', '  "fragile": false,',
      '  "destination": "Receiving",', '  "sku": "CP-890"', '}'
    ].join('\n'),
    text: [
      '16:02:30  Session started', '16:02:32  Loaded 42 records',
      '16:02:33  Picking order 381', '16:02:34  Queue paused',
      '16:02:35  RETRY delivery', '16:02:38  Queue resumed',
      '16:02:39  DUPLICATE shipment', '16:02:40  Session stopped'
    ].join('\n')
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = {duplicateKey, condition, minimize, examples};
    return;
  }

  register('bugs', root => {
    root.innerHTML = `
      <style>
        .bs-ui textarea{display:block;width:100%;resize:vertical;font-size:13px;line-height:1.55}
        .bs-ui .bs-code{min-height:11rem;white-space:pre-wrap;overflow-wrap:anywhere}
        .bs-ui .bs-control{flex:1 1 9rem;min-width:0}
        .bs-ui .bs-control>*{width:100%;margin-top:6px}
        .bs-ui .bs-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
        .bs-ui .bs-monitor{display:flex;flex-wrap:wrap;align-items:center;gap:1.25rem}
        .bs-ui .bs-monitor>div{min-width:0}
        .bs-ui .bs-graph{flex:1 1 100px;min-width:60px;height:60px;overflow:visible}
        .bs-ui .bs-status{min-height:2.9em;overflow-wrap:anywhere}
        .bs-ui [hidden]{display:none!important}
      </style>
      <div class="bs-ui grid">
        <section class="panel stack">
          <div class="row between">
            <h2>Starting input</h2>
            <div class="bs-actions">
              <button class="btn ghost" id="bs-demo">Example</button>
              <button class="btn" id="bs-open">Open file</button>
              <input hidden type="file" id="bs-file" accept="text/*,.json,.log,.csv">
            </div>
          </div>
          <textarea id="bs-source" class="bs-code mono" rows="9" aria-label="Original text" spellcheck="false"></textarea>
          <label class="stack" style="gap:6px">Condition to preserve
            <select id="bs-mode">
              <option value="json">Duplicate JSON key</option>
              <option value="text">Required text fragments</option>
            </select>
          </label>
          <div class="muted small" id="bs-help"></div>
          <textarea id="bs-required" aria-label="Required fragments, one per line" class="mono" spellcheck="false" rows="3" hidden>RETRY
DUPLICATE</textarea>
          <div class="row">
            <label class="bs-control">Reduce by
              <select id="bs-unit">
                <option value="both">Lines, then characters</option>
                <option value="lines">Lines only</option>
                <option value="characters">Characters only</option>
              </select>
            </label>
            <label class="bs-control">Test budget
              <input id="bs-budget" type="number" inputmode="numeric" value="1000" min="1" max="20000" step="1">
            </label>
          </div>
          <div class="bs-actions">
            <button class="btn primary grow" id="bs-run">Shrink input</button>
            <button class="btn" id="bs-stop" hidden>Cancel</button>
          </div>
        </section>
        <section class="panel stack">
          <div class="row between"><h2>Smallest found</h2><span class="chip" id="bs-badge">Ready</span></div>
          <div class="bs-monitor">
            <div><div class="eyebrow">Removed</div><div id="bs-percent" class="metric accent">—</div></div>
            <svg class="bs-graph" aria-label="Input size over successive tests" role="img" viewBox="0 0 240 60" preserveAspectRatio="none">
              <path d="M0 3H240M0 30H240M0 57H240" fill="none" stroke="var(--line)" stroke-dasharray="3 3"/>
              <path id="bs-area" fill="var(--accent)" opacity=".12"/>
              <path id="bs-line" fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke"/>
            </svg>
          </div>
          <div class="row between small mono muted"><span id="bs-length"></span><span id="bs-checks"></span></div>
          <textarea readonly id="bs-result" class="bs-code mono" rows="7" aria-label="Reduced input" placeholder="Run the reducer to see which parts survive." spellcheck="false"></textarea>
          <div id="bs-status" role="status" class="bs-status small muted"></div>
          <div class="bs-actions">
            <button class="btn" id="bs-copy" disabled>Copy result</button>
            <button class="btn" id="bs-save" disabled>Save file</button>
          </div>
          <div class="note small">A complete run checks every remaining single deletion. Smaller results may still exist if you remove several parts together. The Python companion can test a local program.</div>
        </section>
      </div>`;
    const find = name => el(root, '#bs-' + name);
    const source = find('source'), mode = find('mode'), budget = find('budget');
    const output = find('result'), required = find('required'), status = find('status');
    const number = x => x.toLocaleString('en-US');
    const length = text => Array.from(text).length;
    const maxChars = 100000;
    const locks = ['source', 'mode', 'budget', 'required', 'unit', 'run', 'open', 'demo'];
    let timer, task = null, generation = 0, alive = true;
    function active(busy) {
      locks.forEach(name => { find(name).disabled = busy; });
      find('stop').hidden = !busy;
      find('run').textContent = busy ? 'Shrinking…' : 'Shrink input';
    }
    function note(message, error = false) {
      status.textContent = message;
      status.classList.toggle('error', error);
    }
    function reset() {
      generation++;
      required.hidden = mode.value === 'json';
      find('help').textContent = required.hidden
        ? 'Keep valid JSON with the first repeated key found in one object. Values may change.'
        : 'Keep every fragment anywhere in the text. Enter one per line. Case and spaces count.';
      output.value = '';
      find('save').disabled = find('copy').disabled = true;
      find('percent').textContent = '—';
      find('checks').textContent = '0 tests';
      find('badge').textContent = 'Ready';
      find('length').textContent = source.value.length <= maxChars
        ? number(length(source.value)) + ' characters' : 'Input too long';
      find('line').removeAttribute('d');
      find('area').removeAttribute('d');
      note('Try the example, paste text or open a UTF-8 file. Input stays on this device.');
    }
    function demo() { source.value = examples[mode.value]; required.value = 'RETRY\nDUPLICATE'; reset(); }
    function paint(state) {
      const {points, initial, limit} = task;
      const size = points[points.length - 1][1];
      const percent = initial ? 100 * (initial - size) / initial : 0;
      find('percent').textContent = (Math.floor(percent * 10) / 10) + '%';
      find('length').textContent = number(initial) + ' → ' + number(size) + ' characters';
      find('checks').textContent = number(state.checks) + ' / ' + number(limit) + ' tests';
      output.value = state.text;
      let d = 'M0 3';
      for (const [i, count] of points) {
        d += ' H' + (240 * i / state.checks).toFixed(2) + ' V' + (3 + 54 * (1 - count / initial)).toFixed(2);
      }
      find('line').setAttribute('d', d + ' H240');
      find('area').setAttribute('d', d + ' H240 V60 H0 Z');
    }
    function finish(state, stopped = false) {
      clearTimeout(timer);
      paint(state);
      const complete = !stopped && state.complete;
      find('badge').textContent = stopped ? 'Cancelled' : complete ? 'Complete' : 'Budget reached';
      const noun = state.phase === 'lines' ? 'line' : 'character';
      note(task.label + ' preserved. ' + (complete
        ? 'Every remaining ' + noun + ' is necessary for this result.'
        : 'Kept the best result so far. Single deletions remain unchecked.'));
      task = null;
      active(false);
      find('save').disabled = find('copy').disabled = false;
    }
    function batch() {
      const end = performance.now() + 12;
      do {
        const next = task.steps.next();
        if (next.done) { finish(next.value); return; }
        const state = task.latest = next.value;
        if (state.reduced) task.points.push([state.checks, length(state.text)]);
      } while (performance.now() < end);
      paint(task.latest);
      note(task.label + ' · Testing ' + task.latest.phase);
      timer = setTimeout(batch, 10);
    }
    find('run').onclick = () => {
      reset();
      const text = source.value;
      const limit = budget.valueAsNumber;
      if (!budget.checkValidity() || !Number.isInteger(limit)) return note('Choose an integer budget from 1 to 20,000.', true);
      if (!text || text.length > maxChars) return note('Use 1 to 100,000 UTF-16 code units of input.', true);
      try {
        const {test, label} = condition(mode.value, text, required.value);
        const initial = length(text);
        task = {label, limit, initial, points: [[0, initial]], latest: {text, checks: 1},
          steps: minimize(text, test, find('unit').value, limit)};
        active(true);
        find('badge').textContent = 'Running';
        batch();
      } catch (error) {
        task = null;
        active(false);
        find('badge').textContent = 'Check input';
        note(error.message, true);
      }
    };
    find('stop').onclick = () => { if (task) finish(task.latest, true); };
    find('demo').onclick = demo;
    find('open').onclick = () => find('file').click();
    find('file').onchange = async event => {
      const file = event.target.files[0];
      if (!file) return;
      event.target.value = '';
      reset();
      const token = generation;
      try {
        if (file.size > maxChars * 4) throw Error('Use a smaller text file.');
        const text = new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer());
        if (!alive || token !== generation) return;
        if (text.length > maxChars) throw Error('Use a file under 100,000 UTF-16 code units.');
        source.value = text;
        reset();
      } catch (e) {
        if (alive && token === generation) note('Could not open the file. Choose a smaller UTF-8 text file.', true);
      }
    };
    find('copy').onclick = async () => {
      try { await navigator.clipboard.writeText(output.value); if (alive) toast('Copied reduced input'); }
      catch { if (alive) { output.select(); note('Text selected. Use your copy shortcut.'); } }
    };
    find('save').onclick = () => saveFile(mode.value === 'json' ? 'reduced.json' : 'reduced.txt',
      output.value, mode.value === 'json' ? 'application/json' : 'text/plain');
    for (const name of ['source', 'required', 'mode', 'unit', 'budget']) find(name).oninput = reset;
    demo();
    return () => { clearTimeout(timer); alive = false; task = null; };
  });
})();
