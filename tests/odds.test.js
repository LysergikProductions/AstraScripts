'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { atLeast, streakCurve, collision, calculate } = require('../tools/odds.js');

function close(got, expected, tolerance = 2e-12) {
  assert.ok(Math.abs(got - expected) <= tolerance * Math.abs(expected),
    `expected ${expected}, got ${got}`);
}

test('one in a million across a million independent trials', () => {
  const result = calculate('trials', { n: 1000000, k: 1, percent: 0.0001 });
  close(result.fixed, 1e-6);
  close(result.any, 0.632120742768355);
  close(atLeast(10, 1e-21), 1e-20);
  assert.equal(atLeast(0, 1), 0);
  assert.equal(atLeast(10, 0, 8), 0);
  assert.equal(atLeast(10, 1, 10), 1);
});

test('binomial tails close to and far from the mean', () => {
  close(atLeast(200, 0.23, 55), 0.07863833698500465);
  close(atLeast(1000000000, 1e-7, 100), 0.5132988002721981);
  close(atLeast(1000000000, 1e-10, 4), 3.846833903478158e-6);
  close(atLeast(100000, 0.00075, 30), 0.9999999988511685);
  close(atLeast(50, 0.5, 25), 0.5561375863296085);
  // A tiny upper tail is lost if computed by subtraction from one.
  close(atLeast(100, 0.001, 99), 100 * (0.001 ** 99) * 0.999 + 0.001 ** 100);
});

test('streaks account for overlapping windows', () => {
  // HHT, THH, HHH. The two adjacent windows are dependent.
  close(streakCurve(3, 0.5, 2)[3], 3 / 8);
  close(streakCurve(1000, 0.5, 10)[1000], 0.38544975241248164);
  assert.deepEqual(Array.from(streakCurve(3, 1, 2)), [0, 0, 1, 1]);
  assert.deepEqual(Array.from(streakCurve(3, 0, 2)), [0, 0, 0, 0]);
});

test('streak and hit count models match exhaustive enumeration of biased coins', () => {
  for (const p of [0.15, 0.5, 0.95]) {
    for (let n = 1; n <= 8; n++) {
      for (let k = 1; k <= n; k++) {
        let runs = 0, hits = 0;
        for (let i = 0; i < 2 ** n; i++) {
          const sequence = i.toString(2).padStart(n, '0');
          const ones = sequence.split('1').length - 1;
          const mass = p ** ones * (1 - p) ** (n - ones);
          if (sequence.includes('1'.repeat(k))) runs += mass;
          if (ones >= k) hits += mass;
        }
        close(streakCurve(n, p, k)[n], runs);
        close(atLeast(n, p, k), hits);
      }
    }
  }
});

test('shared birthdays account for dependence among pairs', () => {
  close(collision(23), 0.5072972343239854);
  close(collision(2, 1000000), 1e-6);
  close(collision(3, 3), 7 / 9);
  assert.equal(collision(0), 0);
  assert.equal(collision(1), 0);
  assert.equal(collision(366), 1);
});

test('bounded and monotone plot, including the exact selected point', () => {
  for (const [mode, v] of [
    ['trials', {n: 2000, percent: 4, k: 82}],
    ['streak', {n: 50000, percent: 98, k: 64}],
    ['birthday', {n: 23, days: 365}]
  ]) {
    const result = calculate(mode, v);
    let previous = 0;
    for (const [, p] of result.points) {
      assert.ok(p >= previous - 1e-12 && p <= 1);
      previous = p;
    }
    assert.equal(new Map(result.points).get(v.n), result.any);
    assert.ok(result.any >= result.fixed);
  }
});

test('invalid domains are rejected', () => {
  for (const run of [
    () => atLeast(200, NaN),
    () => atLeast(1.5, 0.4),
    () => streakCurve(1e7, 0.5, 3),
    () => streakCurve(5, 0.5, 65),
    () => collision(5, 0),
    () => calculate('birthday', { n: 1, days: 365 }),
    () => calculate('trials', { percent: 5, n: 9, k: 10 }),
    () => calculate('streak', { percent: Infinity, n: 9, k: 1 }),
    () => calculate('unknown', {})
  ]) assert.throws(run, RangeError);
});
