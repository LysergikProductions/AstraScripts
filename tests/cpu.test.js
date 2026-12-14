'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { kernels, workerCode, plan, rate, median, readBaseline } = require('../tools/cpu.js');

test('CoreBench integer and floating-point reference vectors', () => {
  const { mix, fractal } = kernels();
  assert.deepEqual([mix(0), mix(1)], [117055753, 3726951385]);
  assert.deepEqual([fractal(0), fractal(1)], [3948901004, 1799316754]);
});

test('worker code runs without page globals, alternates batches and checks each result', () => {
  let ticks = 0, results = [];
  const self = { postMessage: n => results.push(n) };
  const ctx = { self, performance: { now: () => ticks++ } };
  vm.runInNewContext(workerCode, ctx);
  self.onmessage({ data: { kind: 'mix', seed: 0, duration: 7 } });
  self.onmessage({ data: { kind: 'fractal', seed: 1, duration: 3 } });
  assert.deepEqual(results, [7, 3]);
  vm.runInNewContext(workerCode.replace('3726951385', '0'), { ...ctx });
  assert.throws(() => self.onmessage({ data: { kind: 'mix', seed: 0, duration: 2 } }), /checksum/);
});

test('test plan bounds parallelism and avoids duplicate single-worker rows', () => {
  assert.deepEqual(plan(4, 'quick').series.map(r => r.count), [1, 4, 1, 4]);
  assert.deepEqual(plan(1, 'extended').series.map(r => r.count), [1, 1]);
  for (const count of [0, 1.5, 9, '3', Infinity]) assert.throws(() => plan(count, 'quick'));
  for (const mode of ['hours', 'constructor', '__proto__']) assert.throws(() => plan(4, mode));
});

test('throughput uses aggregate batches and wall time in milliseconds', () => {
  assert.equal(rate('mix', { batches: 2000, ms: 500 }), 65.536);
  assert.equal(rate('fractal', { batches: 2000, ms: 500 }), 16.384);
  assert.equal(median([]), null);
  assert.equal(median([35, 36, 1]), 35);
  assert.equal(median([35, 4, 37, 39]), 36);
});

test('baseline validation rejects mismatched versions, incomplete runs and invalid measurements', () => {
  const report = plan(2, 'quick');
  report.series.forEach(row => {
    row.samples = [250, 251, 252].map(ms => ({ ms, batches: 75 }));
  });
  assert.deepEqual(readBaseline({ ...report, finished: '2020-01-01', ignored: '<img>' }), report);
  for (const change of [
    r => { r.version = 'CoreBench/2'; },
    r => { r.mode = 'extended'; },
    r => { r.workers = 5; },
    r => { r.series.pop(); },
    r => { r.series[0].samples.pop(); },
    r => { r.series[0].samples[0].ms = 0; },
    r => { r.series[0].samples[0].ms = 247; },
    r => { r.series[0].samples[0].ms = 10001; },
    r => { r.series[0].samples[0].batches = 0.1; },
    r => { r.series[0].samples[0].ms = Infinity; },
    r => { r.series[2].kind = '<img>'; }
  ]) {
    const changed = structuredClone(report);
    change(changed);
    assert.throws(() => readBaseline(changed));
  }
});
