(() => {
  'use strict';

  // Keep this self-contained. The exact same kernels run in the tests and in each worker.
  function kernels() {
    function mix(seed) {
      let h = seed;
      for (let i = 0; i < 16384; ++i) {
        h = (h + 0x9e3779b9) | 0;
        h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
        h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
        h ^= h >>> 16;
      }
      return h >>> 0;
    }

    function fractal(phase) {
      let h = 0;
      for (let y = 0; y < 64; ++y) {
        const ci = (2 * y - 63) / 64;
        for (let x = 0; x < 64; ++x) {
          const cr = (3 * x - 127 + phase) / 64;
          let a = 0, b = 0, steps = 0;
          while (steps < 48 && a * a + b * b <= 4) {
            const next = a * a - b * b + cr;
            b = 2 * a * b + ci;
            a = next;
            ++steps;
          }
          h = (Math.imul(h, 31) + steps) | 0;
        }
      }
      return h >>> 0;
    }

    const functions = { mix, fractal };
    const expected = { mix: [117055753, 3726951385], fractal: [3948901004, 1799316754] };
    function measure({ kind, duration, seed }) {
      const fn = functions[kind];
      const start = performance.now();
      let batches = 0;
      do {
        const phase = (batches + seed) & 1;
        if (fn(phase) !== expected[kind][phase]) throw new Error('Incorrect benchmark checksum.');
        ++batches;
      } while (performance.now() - start < duration);
      return batches;
    }
    return { mix, fractal, measure };
  }

  const VERSION = 'CoreBench/1';
  const MODES = {
    quick: { name: 'Quick', trials: 3, ms: 250 },
    extended: { name: 'Extended', trials: 5, ms: 600 }
  };
  const JOBS = {
    mix: { name: '32-bit integer mix', unit: 'million rounds/s', size: 16384 },
    fractal: { name: 'Mandelbrot · Float64', unit: 'million pixels/s', size: 4096 }
  };
  const WARMUP = 150;

  function plan(workers, mode) {
    if (!Number.isInteger(workers) || workers < 1 || workers > 8 || !Object.hasOwn(MODES, mode))
      throw new Error('Unsupported test plan.');
    const series = [];
    for (const kind of Object.keys(JOBS)) {
      for (const count of new Set([1, workers])) series.push({ kind, count, samples: [] });
    }
    return { version: VERSION, workers, mode, series };
  }

  function rate(kind, sample) {
    return sample.batches * JOBS[kind].size / (1000 * sample.ms);
  }

  function median(values) {
    if (!values.length) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function validSample(sample, count, duration) {
    return Number.isSafeInteger(sample?.batches) && sample.batches >= count &&
      Number.isFinite(sample.ms) && sample.ms >= duration - 2 && sample.ms <= 10000;
  }

  function readBaseline(data) {
    const invalid = () => { throw new Error('Choose a complete CoreBench v1 JSON result.'); };
    if (data?.version !== VERSION || !Object.hasOwn(MODES, data.mode) || typeof data.mode !== 'string') invalid();
    const ref = plan(data.workers, data.mode);
    if (!Array.isArray(data.series) || data.series.length !== ref.series.length) invalid();
    for (const [i, target] of ref.series.entries()) {
      const row = data.series[i];
      if (row?.kind !== target.kind || row.count !== target.count ||
          !Array.isArray(row.samples) || row.samples.length !== MODES[ref.mode].trials) invalid();
      for (const sample of row.samples) {
        if (!validSample(sample, target.count, MODES[ref.mode].ms)) invalid();
        target.samples.push({ batches: sample.batches, ms: sample.ms });
      }
    }
    return ref;
  }

  const workerCode = 'const run = (' + kernels.toString() + ')().measure; ' +
    'self.onmessage = event => self.postMessage(run(event.data));';

  // One synchronized dispatch at a time. Include latency up to the last reply.
  function createPool(size) {
    const workers = [];
    let rejectActive, timer;
    const url = URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' }));
    function stop(reason) {
      clearTimeout(timer);
      if (rejectActive) rejectActive(new Error(reason));
      for (const worker of workers) worker.terminate();
      workers.length = 0;
    }
    try {
      for (let i = 0; i < size; i++) workers.push(new Worker(url));
    } catch (e) {
      stop();
      throw e;
    } finally {
      URL.revokeObjectURL(url);
    }

    async function sample({ count, kind }, duration) {
      if (!workers.length) throw new Error('Benchmark stopped.');
      try {
        return await new Promise((resolve, reject) => {
          rejectActive = reject;
          timer = setTimeout(() => stop('Workers timed out. Try fewer workers.'), 5000 + duration);
          let pending = count, batches = 0;
          const start = performance.now();
          for (let seed = 0; seed < count; ++seed) {
            const worker = workers[seed];
            worker.onerror = e => {
              e.preventDefault();
              stop('Worker failed. Check browser support and try again.');
            };
            worker.onmessage = ({ data }) => {
              if (!Number.isSafeInteger(data) || data < 1) return stop('Invalid worker result.');
              batches += data;
              if (--pending === 0) resolve({ batches, ms: performance.now() - start });
            };
            worker.postMessage({ kind, duration, seed });
          }
        });
      } finally {
        clearTimeout(timer);
        rejectActive = null;
      }
    }
    return { sample, stop };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { kernels, workerCode, rate, median, plan, readBaseline };
    return;
  }

  register('cpu', root => {
    const cores = navigator.hardwareConcurrency || 0;
    const max = Math.min(8, cores || 2);
    const counts = max === 1 ? [1] : Array.from({ length: max - 1 }, (_, i) => i + 2);
    const label = n => n + (n === 1 ? ' worker' : ' workers');
    const fmt = x => x.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
    const $ = selector => root.querySelector(selector);
    let pool, result, reference, disposed = false;
    root.innerHTML = `
      <style>
        .cb-track {height:11px;background:var(--line);border-radius:4px;overflow:hidden}
        .cb-fill {height:100%;background:var(--accent);border-radius:4px;transition:width .18s}
        .cb-fill.cb-many {background:var(--warm)}
        .cb-meter {display:grid;gap:7px;font-variant-numeric:tabular-nums}
        .cb-meter strong {font-size:1.15rem}
        .cb-chart {padding-top:18px;border-top:1px solid var(--line)}
        .cb-test progress {width:100%;accent-color:var(--accent);height:8px}
        .cb-test summary {cursor:pointer}
        .cb-test [hidden] {display:none}
        .cb-test label {display:grid;gap:7px}
        .cb-test select {width:100%}
        .cb-test .cb-speed {font-weight:600;font-size:1.08rem}
        .cb-test p {margin:0}
        .cb-test .cb-compare {overflow-wrap:anywhere}
      </style>
      <div class="grid asym cb-test">
        <section class="panel stack">
          <div class="row between"><h2>Test plan</h2>
            <span class="chip">${cores ? cores + ' logical CPUs reported' : 'CPU count unknown'}</span>
          </div>
          <label>Worker comparison
            <select id="cb-workers">${counts.map(n => `<option value="${n}" ${n===Math.min(max,4)?'selected':''}>${n===1?'Single worker only':'1 vs '+label(n)}</option>`).join('')}</select>
          </label>
          <label>Sample length
            <select id="cb-mode">${Object.entries(MODES).map(([id, m]) => `<option value="${id}">${m.name} · ${m.trials} × ${m.ms} ms</option>`).join('')}</select>
          </label>
          <div class="note small" id="cb-load"></div>
          <div class="row"><button class="btn primary grow" id="cb-start">Run benchmark</button>
            <button class="btn danger" id="cb-cancel" hidden>Stop</button></div>
          <progress max="1" value="0" aria-label="Benchmark progress"></progress>
          <div id="cb-status" role="status" class="muted small">Ready. Close other busy apps before testing.</div>
          <details class="small"><summary>How it measures speed</summary>
            <p class="muted">Each worker warms up, then repeats a fixed workload. Every batch is checked against a known checksum. The median throughput includes time spent waiting for the slowest worker. Browser, power mode and other apps affect results. Workers can share a CPU.</p>
          </details>
        </section>
        <section class="panel stack">
          <div class="row between"><h2>Throughput</h2><span id="cb-caption" class="chip"></span></div>
          <div id="cb-chart" class="stack"></div>
          <div class="muted small">Longer bars mean more work per second. Each test has its own scale.</div>
          <details id="cb-trials" class="small" hidden><summary>Trial measurements</summary><div class="tablewrap"></div></details>
          <div class="row">
            <button class="btn" id="cb-export" disabled>Export JSON</button>
            <button class="btn" id="cb-pin" disabled>Set baseline</button>
            <button class="btn ghost" id="cb-compare">Load baseline</button>
            <input id="cb-file" type="file" accept=".json,application/json" hidden>
          </div>
          <div class="row between small">
            <span class="muted cb-compare" id="cb-baseline">Use an earlier JSON export to compare runs.</span>
            <button class="btn ghost" id="cb-clear" hidden>Clear baseline</button>
          </div>
        </section>
      </div>`;

    const selected = () => plan(Number($('#cb-workers').value), $('#cb-mode').value);
    const speeds = row => row.samples.map(s => rate(row.kind, s));

    function paint(report = result || selected()) {
      const comparable = reference && reference.mode === report.mode && reference.workers === report.workers;
      const describe = r => MODES[r.mode].name + ' · ' + label(r.workers);
      $('#cb-caption').textContent = describe(report);
      $('#cb-clear').hidden = !reference;
      $('#cb-baseline').textContent = !reference ? 'Use an earlier JSON export to compare runs.' :
        'Baseline · ' + describe(reference) + (comparable ? ' · Changes shown in percent' : ' · Match the test plan to compare');
      $('#cb-chart').innerHTML = Object.entries(JOBS).map(([kind, job]) => {
        const rows = report.series.filter(r => r.kind === kind);
        const scores = rows.map(r => median(speeds(r)));
        const scale = Math.max(...scores) || 1;
        const gain = scores[1] ? fmt(scores[1] / scores[0]) + '×' : '';
        const bars = rows.map(({count}, i) => {
          const value = scores[i];
          let delta = '';
          if (value && comparable) {
            const old = reference.series.find(r => r.kind === kind && r.count === count);
            const change = 100 * (value / median(speeds(old)) - 1);
            delta = `<span class="small muted">${change>=0?'+':''}${change.toFixed(1)}%</span>`;
          }
          return `<div class="cb-meter"><div class="row between small"><span>${label(count)}</span>
            <span>${delta} <strong class="mono">${value ? fmt(value) : '—'}</strong></span></div>
            <div class="cb-track"><div class="cb-fill ${i?'cb-many':''}" style="width:${100*value/scale}%"></div></div></div>`;
        }).join('');
        return `<div class="stack cb-chart"><div class="row between"><div><h3>${job.name}</h3>
          <div class="muted small">${job.unit}</div></div><span class="cb-speed accent">${gain}</span></div>${bars}</div>`;
      }).join('');
      $('#cb-trials').hidden = !!pool || !result;
      if (result && !pool) {
        $('#cb-trials .tablewrap').innerHTML = '<table><thead><tr><th>Test</th><th>Workers</th><th>Trials</th></tr></thead><tbody>' +
          result.series.map(r => `<tr><td>${JOBS[r.kind].name}</td><td>${r.count}</td><td>${speeds(r).map(fmt).join(' · ')}</td></tr>`).join('') +
          '</tbody></table>';
      }
    }

    function settings() {
      const p = selected(), mode = MODES[p.mode];
      const seconds = (p.series.length * (WARMUP + mode.trials * mode.ms)) / 1000;
      $('#cb-load').textContent = `High CPU load for about ${Math.ceil(seconds)} seconds. Up to ${label(p.workers)}. Leaving this tab stops the test.`;
      paint();
    }
    function controls() {
      for (const id of ['workers', 'mode', 'start', 'compare', 'clear']) $('#cb-' + id).disabled = !!pool;
      for (const id of ['pin', 'export']) $('#cb-' + id).disabled = !!pool || !result;
      $('#cb-cancel').hidden = !pool;
    }

    async function start() {
      if (pool || disposed || document.hidden) return;
      const report = selected(), mode = MODES[report.mode], status = $('#cb-status');
      const progress = $('progress');
      progress.value = 0;
      progress.max = report.series.length * (mode.trials + 1);
      try {
        pool = createPool(report.workers);
        controls();
        paint(report);
        for (const row of report.series) {
          const title = JOBS[row.kind].name + ' · ' + label(row.count);
          status.textContent = title + ' · Warming up';
          await pool.sample(row, WARMUP);
          progress.value++;
          for (let i = 1; i <= mode.trials; i++) {
            status.textContent = title + ' · Trial ' + i + ' of ' + mode.trials;
            const trial = await pool.sample(row, mode.ms);
            if (!validSample(trial, row.count, mode.ms)) {
              throw new Error('Inconsistent trial timing. Retry with fewer workers or another browser.');
            }
            row.samples.push(trial);
            progress.value++;
            paint(report);
          }
        }
        report.finished = new Date().toISOString();
        report.logicalCPUs = cores || null;
        result = report;
        status.textContent = 'Complete. Every batch passed its checksum. Showing medians.';
      } catch (error) {
        progress.value = 0;
        status.textContent = (error.message || 'Unable to run workers.') + (result ? ' Showing last complete run.' : '');
      } finally {
        pool?.stop();
        pool = null;
        if (!disposed) { controls(); paint(); }
      }
    }
    const stop = () => pool?.stop('Benchmark stopped.');
    const onVisibility = () => { if (document.hidden) stop(); };
    $('#cb-start').onclick = start;
    $('#cb-cancel').onclick = stop;
    $('#cb-workers').onchange = $('#cb-mode').onchange = settings;
    $('#cb-pin').onclick = () => { reference = result; paint(); };
    $('#cb-clear').onclick = () => { reference = null; paint(); };
    $('#cb-export').onclick = () => saveFile('CoreBench-' + result.finished.replace(/[:.]/g, '-') + '.json',
      JSON.stringify(result, null, 2), 'application/json');
    $('#cb-compare').onclick = () => $('#cb-file').click();
    $('#cb-file').onchange = async event => {
      const file = event.target.files[0];
      event.target.value = '';
      if (!file) return;
      try {
        if (file.size > 65536) throw new Error('Baseline file is too large.');
        const data = await file.text();
        if (disposed || pool) return;
        reference = readBaseline(JSON.parse(data));
        paint();
      } catch (e) {
        if (!disposed) toast(e instanceof SyntaxError ? 'Choose a CoreBench JSON result.' : e.message);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', stop);
    settings();
    return () => {
      disposed = true;
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', stop);
    };
  });
})();
