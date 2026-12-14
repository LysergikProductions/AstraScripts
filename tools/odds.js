// Coincidence • analytic probabilities, no Monte Carlo noise.
(() => {
  'use strict';

  const limits = { trials: 1e9, streak: 50000, birthday: 1e6 };
  function check(value, min, max, name, integer = true) {
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
      throw new RangeError(`${name} must be ${integer ? 'a whole number ' : ''}between ${min} and ${max}.`);
    }
  }

  // P(X >= k), X ~ Binomial(n, p). Sum the small tail directly.
  function atLeast(n, p, k = 1) {
    check(n, 0, limits.trials, 'Trials');
    check(p, 0, 1, 'Probability', false);
    check(k, 1, 100, 'Minimum hits');
    if (n < k || p === 0) return 0;
    if (p === 1) return 1;
    if (k === 1) return -Math.expm1(n * Math.log1p(-p));
    if (k === n) return p ** k;

    // Starting in log space keeps the first relevant term representable.
    const upper = n * p < k;
    const start = upper ? k : k - 1;
    let logMass = (n - start) * Math.log1p(-p) + start * Math.log(p);
    for (let j = 1; j <= start; j++) logMass += Math.log((n - j + 1) / j);
    let term = Math.exp(logMass);
    let sum = term;
    if (upper) {
      for (let i = start; i < n; i++) {
        term *= ((n - i) / (i + 1)) * (p / (1 - p));
        sum += term;
        if (term <= sum * Number.EPSILON) break;
      }
    } else {
      for (let i = start; i > 0; i--) {
        term *= (i / (n - i + 1)) * ((1 - p) / p);
        sum += term;
      }
    }
    return Math.min(1, Math.max(0, upper ? sum : 1 - sum));
  }

  // Absorb each path once, on its first run of k successes. The other
  // states track the trailing run for paths that haven't yet succeeded.
  function streakCurve(n, p, k) {
    check(n, 0, limits.streak, 'Tosses');
    check(p, 0, 1, 'Probability', false);
    check(k, 1, 64, 'Run length');
    const trailing = new Float64Array(k);
    const found = new Float64Array(n + 1);
    trailing[0] = 1;
    let total = 0;
    let compensation = 0;
    for (let i = 1; i <= n; i++) {
      const mass = p * trailing[k - 1] - compensation;
      const next = total + mass;
      compensation = (next - total) - mass;
      total = next;
      found[i] = Math.min(1, Math.max(found[i - 1], total));
      // A failure sends all previously unabsorbed paths to state zero.
      for (let j = k - 1; j > 0; j--) trailing[j] = p * trailing[j - 1];
      trailing[0] = (1 - p) * (1 - found[i - 1]);
    }
    return found;
  }

  // P(any collision) with n independent draws from m equally likely bins.
  function collision(n, m = 365) {
    check(n, 0, limits.birthday, 'Group size');
    check(m, 1, 1e6, 'Possible dates');
    if (n < 2) return 0;
    if (n > m) return 1;
    let logUnique = 0;
    for (let i = 1; i < n; i++) {
      logUnique += Math.log1p(-i / m);
      if (logUnique < -38) return 1; // Complement is below double precision.
    }
    return -Math.expm1(logUnique);
  }

  const modes = {
    trials: {
      name: 'Independent trials', unit: 'trials', n: 'Number of trials', k: 'Minimum hits',
      seed: { n: 1000000, k: 1, percent: 0.0001 },
      note: 'Each trial is independent and has the same chance of success. Choose how many hits count, in any order.'
    },
    streak: {
      name: 'Streaks', unit: 'tosses', n: 'Number of tosses', k: 'Heads in a row',
      seed: { n: 1000, k: 10, percent: 50 },
      note: 'Tosses are independent. A run of heads can start anywhere. Overlapping runs count as one successful experiment.'
    },
    birthday: {
      name: 'Birthdays', unit: 'people', n: 'People in the room',
      seed: { n: 23, days: 365 },
      note: 'Birthdays are independent and each date is equally likely. The same model works for other random labels.'
    }
  };

  function calculate(mode, values, extent = 0) {
    if (!Object.hasOwn(modes, mode)) throw new RangeError('Choose a model.');
    const birthday = mode === 'birthday';
    const { n, percent, days } = values;
    const k = birthday ? 2 : values.k;
    check(n, birthday ? 2 : 1, limits[mode], modes[mode].n);
    if (birthday) check(days, 1, 1e6, 'Possible dates');
    else {
      check(percent, 0, 100, 'Chance (%)', false);
      check(k, 1, mode === 'trials' ? 100 : 64, modes[mode].k);
      if (k > n) throw new RangeError('Increase the number of ' + modes[mode].unit + ' to at least ' + k + '.');
    }
    const p = birthday ? 1 / days : percent / 100;
    const end = Math.min(limits[mode], Math.max(n, extent || Math.max(6, Math.ceil(n * 1.5))));
    const streaks = mode === 'streak' ? streakCurve(end, p, k) : null;
    const chance = count => birthday ? collision(count, days)
      : streaks ? streaks[count] : atLeast(count, p, k);
    const fixed = birthday ? 1 / days : p ** k;
    const any = n === k ? fixed : chance(n);
    const impossible = !birthday && percent === 0;
    const fixedCertain = birthday ? days === 1 : percent === 100;
    const certain = birthday ? n > days : fixedCertain;
    const xs = new Set([0, n, end]);
    for (let i = 1; i <= 100; i++) {
      xs.add(Math.round(i * end / 100));
      xs.add(Math.round(end * (i / 100) ** 4));
    }
    const points = Array.from(xs).sort((a,b) => a - b).map(x => [x, x === n ? any : chance(x)]);
    return { fixed, any, impossible, certain, fixedCertain, end, points, k, n, birthday };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { atLeast, streakCurve, collision, calculate };
    return;
  }

  const number = n => n.toLocaleString('en-US');
  function pct(p, impossible = false, certain = false) {
    if (impossible) return '0%';
    if (certain) return '100%';
    if (p >= 0.99995) return '>99.99%';
    if (p < 1e-302) return '<1e−300%';
    if (p < 0.000001) return (p * 100).toExponential(2).replace('e-', 'e−') + '%';
    return Number((p * 100).toPrecision(4)) + '%';
  }
  function chart({ points, n, any, end, fixed }) {
    const x = v => 45 + 496 * v / end;
    const y = p => 172 - 150 * p;
    const path = points.map(([a,b]) => x(a).toFixed(2) + ',' + y(b).toFixed(2)).join(' ');
    return `<svg class="od-plot" viewBox="0 0 554 194" aria-hidden="true">
      <defs><linearGradient id="od-fill" x1="0" x2="0" y1="0" y2="1">
        <stop stop-color="var(--accent)" stop-opacity=".25"/>
        <stop offset="1" stop-color="var(--accent)" stop-opacity=".015"/>
      </linearGradient></defs>
      ${[0, 0.25, 0.5, 0.75, 1].map(p => `<path d="M45 ${y(p)} H541" stroke="var(--line)"/>
        <text x="37" y="${y(p) + 4}" text-anchor="end">${p*100}%</text>`).join('')}
      <polygon points="${path} 541,172" fill="url(#od-fill)"/>
      <polyline points="${path}" fill="none" stroke="var(--accent)" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M45 ${y(fixed)} H541" stroke="var(--warm)" stroke-width="1.8" stroke-dasharray="6 5"/>
      <path d="M${x(n)} 15 V172" stroke="var(--accent)" opacity=".55" stroke-dasharray="3 4"/>
      <circle cx="${x(n)}" cy="${y(any)}" r="9" fill="var(--accent)" opacity=".23"/>
      <circle cx="${x(n)}" cy="${y(any)}" r="5" fill="var(--accent)" stroke="var(--bg)" stroke-width="2"/>
      <text x="45" y="190">0</text><text x="541" y="190" text-anchor="end">${number(end)}</text>
    </svg>`;
  }

  register('odds', root => {
    let mode = 'trials';
    const state = Object.fromEntries(Object.entries(modes).map(([m, d]) => [m, { ...d.seed }]));
    root.innerHTML = `
      <style>
        .od-app .od-tabs { display:flex; gap:6px; flex-wrap:wrap; }
        .od-app .od-tabs button[aria-pressed=true] { border-color:var(--accent); color:var(--accent); background:color-mix(in srgb,var(--accent) 10%,transparent); }
        .od-app .od-field { display:grid; gap:7px; }
        .od-app .od-field input { width:100%; font-variant-numeric:tabular-nums; }
        .od-app .od-plot { width:100%; display:block; overflow:visible; }
        .od-app .od-plot text { font:13px ui-monospace,monospace; fill:var(--muted); }
        .od-app .od-finds { display:grid; gap:16px; grid-template-columns:1fr 1fr; }
        .od-app .od-finds > div { min-width:0; }
        .od-app .od-finds .metric { font-size:clamp(1.35rem,3vw,2.4rem); font-variant-numeric:tabular-nums; overflow-wrap:anywhere; line-height:1.25; }
        .od-app .od-finds .od-long { font-size:clamp(1rem,2.35vw,1.8rem); }
        .od-app .od-key { display:flex; align-items:center; gap:7px; }
        .od-app .od-key::before { content:''; display:block; width:16px; border-top:2px solid var(--accent); }
        .od-app .od-fix::before { border-top:2px dashed var(--warm); }
        .od-app .od-slider { width:100%; accent-color:var(--accent); cursor:pointer; padding:0; }
        .od-app [hidden] { display:none; }
        @media(max-width:560px) {
          .od-app .od-plot text { font-size:16px; }
          .od-app .od-tabs button { padding:8px; font-size:12px; }
          .od-app .od-finds { gap:8px; }
        }
      </style>
      <div class="stack od-app">
        <div class="od-tabs" role="group" aria-label="Probability model">
          ${Object.entries(modes).map(([key, item]) => `<button class="btn" data-mode="${key}">${item.name}</button>`).join('')}
        </div>
        <div class="grid asym">
          <section class="panel stack">
            <div class="row between"><h2>Experiment</h2><button class="btn ghost" data-reset>Reset example</button></div>
            <div class="stack" data-fields></div>
            <div class="muted small" data-note></div>
            <div class="error" role="alert" data-error hidden></div>
          </section>
          <section class="panel stack">
            <div class="od-finds" aria-live="polite" data-summary></div>
            <div data-plot></div>
            <div>
              <label class="row between" for="od-n"><span data-unit></span><span class="mono accent" data-count></span></label>
              <input type="range" id="od-n" class="od-slider" min="1" max="100" step="1"/>
            </div>
            <div class="small" data-result></div>
          </section>
        </div>
        <div class="note small"><strong>What else would have caught your eye?</strong>
          If you picked the pattern after seeing the data, other patterns might also have seemed remarkable.
          This calculation covers only the event and opportunities you specified.</div>
      </div>`;

    const pick = selector => el(root, selector);
    const fields = pick('[data-fields]');
    const slider = pick('#od-n');
    const error = pick('[data-error]');
    function display(keepExtent = false) {
      const v = state[mode];
      const info = modes[mode];
      let stats;
      try {
        stats = calculate(mode, v, keepExtent ? Number(slider.max) : 0);
      } catch (e) {
        error.hidden = false;
        error.textContent = e.message;
        pick('[data-summary]').innerHTML = '<span class="muted">Check your inputs</span>';
        pick('[data-plot]').innerHTML = '';
        pick('[data-count]').textContent = '—';
        pick('[data-result]').textContent = '';
        slider.disabled = true;
        return;
      }
      slider.disabled = false;
      error.hidden = true;
      const { any, fixed, certain, fixedCertain, impossible, n, k, end, birthday } = stats;
      const target = birthday ? 'Any shared birthday' : mode === 'streak' ?
        `A run of ${k} head${k === 1 ? '' : 's'}` : `At least ${k} hit${k === 1 ? '' : 's'}`;
      const planned = birthday ? 'One chosen pair' :
        mode === 'streak' ? 'One chosen start' : k === 1 ? 'One chosen trial' : `All ${k} chosen trials`;
      const metric = (label, text, color, single) => `<div>
        <div class="od-key small muted ${single ? 'od-fix' : ''}">${label}</div>
        <div class="metric ${text.length > 8 ? 'od-long' : ''}" style="color:var(--${color})">${esc(text)}</div>
      </div>`;
      pick('[data-summary]').innerHTML = metric(planned, pct(fixed, impossible, fixedCertain), 'warm', true)
        + metric(target, pct(any, impossible, certain), 'accent', false);
      pick('[data-plot]').innerHTML = chart(stats);
      slider.min = k;
      slider.max = end;
      slider.value = n;
      pick('[data-unit]').textContent = info.n;
      pick('[data-count]').textContent = number(n);
      const opportunities = birthday ? n * (n - 1) / 2 : mode === 'streak' ? n - k + 1 : n;
      let meaning = birthday
        ? `${number(n)} people make ${number(opportunities)} possible pairs.`
        : mode === 'streak'
          ? `${number(opportunities)} possible starting positions. The calculation accounts for overlap.`
          : `The expected count is ${Number((n * v.percent / 100).toPrecision(5))} across ${number(n)} trials.`;
      if (n === k) meaning = 'There is only one way to place the specified event in this experiment.';
      else if (any > 0 && fixed > 0 && any / fixed > 1.005 && any / fixed < 1e10) {
        meaning += ' Searching the whole set raises the chance by a factor of ' + number(Number((any / fixed).toPrecision(4))) + '.';
      }
      pick('[data-result]').textContent = meaning;
    }
    function render() {
      const info = modes[mode];
      const v = state[mode];
      root.querySelectorAll('[data-mode]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
      });
      const field = (key, label, min, max, step = '1') => `<label class="od-field">${label}
        <input data-field="${key}" type="number" min="${min}" max="${max}" step="${step}" value="${Number.isFinite(v[key]) ? v[key] : ''}">
      </label>`;
      fields.innerHTML = (mode === 'birthday'
        ? field('days', 'Possible dates', 1, 1e6)
        : field('percent', mode === 'streak' ? 'Chance of heads (%)' : 'Chance per trial (%)', 0, 100, 'any'))
        + field('n', info.n, mode === 'birthday' ? 2 : 1, limits[mode])
        + (mode === 'birthday' ? '' : field('k', info.k, 1, mode === 'trials' ? 100 : 64));
      pick('[data-note]').textContent = info.note;
      display();
    }
    const controller = new AbortController();
    const listen = (target, type, handler) => target.addEventListener(type, handler, { signal: controller.signal });
    listen(fields, 'input', event => {
      state[mode][event.target.dataset.field] = event.target.valueAsNumber;
      display();
    });
    listen(slider, 'input', () => {
      state[mode].n = slider.valueAsNumber;
      pick('[data-field=n]').value = slider.value;
      display(true);
    });
    root.querySelectorAll('[data-mode]').forEach(button => listen(button, 'click', () => {
      mode = button.dataset.mode;
      render();
    }));
    listen(pick('[data-reset]'), 'click', () => {
      state[mode] = { ...modes[mode].seed };
      render();
    });
    render();
    return () => controller.abort();
  });
})();
