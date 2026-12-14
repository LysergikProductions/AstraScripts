'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {START, MAX, parsePairs, buildLibrary, infer, split} = require('../tools/rules.js');
const full = buildLibrary();
const demo = buildLibrary(true);

test('RuleDetective accepts common pair formats and collapses repeated observations', () => {
  assert.deepEqual([...parsePairs(' 1=1\r\n1 1\n2 → 4\n3->9\n4 => 16\n5,-25\n\n999:0')],
    [[1,1],[2,4],[3,9],[4,16],[5,-25],[999,0]]);
  assert.deepEqual([...parsePairs('')], []);
});

test('invalid or inconsistent evidence is rejected with line numbers', () => {
  for (const text of ['1=5', '1000=1', '-2=7', '1a3', '2=0x4', '3=NaN', '2=3.1', '3=9007199254740992']) {
    assert.throws(() => parsePairs('1=1\n' + text), /line 2/i);
  }
});

test('the original five hypotheses split five ways at 12, the first optimal input', () => {
  const {best, matches} = infer(demo, parsePairs(START));
  assert.equal(matches.length, 5);
  assert.equal(best.x, 12);
  assert.deepEqual([...best.groups.keys()], [12, 1, 2, 3, 0]);
  assert.ok(Math.abs(best.gain - Math.log2(5)) < 1e-10);
});

test('all library rules are distinct on the entire test domain and aliases count once', () => {
  const vectors = new Set(full.map(r => r.values.join(',')));
  assert.equal(vectors.size, full.length);
  assert.equal(full.length, 535);
  assert.deepEqual(full.find(r => r.label === 'Last digit').aliases, ['x mod 10']);
  assert.equal(full.find(r => r.label === 'x³ + 9').values[MAX], MAX**3 + 9);
  assert.ok(full.every((r,i) => i === 0 || r.complexity >= full[i-1].complexity));
});

test('the full library recommends a globally optimal split for the sample', () => {
  const observed = parsePairs(START);
  const {best, matches} = infer(full, observed);
  assert.equal(matches.length, 35);
  assert.equal(best.x, 47);
  assert.equal(best.groups.size, 22);
  assert.equal(split(matches, 3).gain, 0);
  for (let x = 0; x <= MAX; x++) {
    // Check the equivalent reduction in expected log-size independently.
    const bins = [...split(matches, x).groups.values()];
    const expected = bins.reduce((total,n) => total + n*Math.log2(n)/matches.length, 0);
    assert.ok(Math.log2(matches.length) - expected <= best.gain + 1e-10);
  }
});

test('an extra observation separates a digit sum from modulo 9 and digital root', () => {
  const input = START + '\n12=3';
  const {matches, best} = infer(full, parsePairs(input));
  assert.deepEqual(matches.map(r => r.label), ['Digit sum', 'x mod 9', 'Digital root']);
  assert.equal(best.x, 99);
  assert.deepEqual([...best.groups], [[18,1], [0,1], [9,1]]);
  const last = infer(full, parsePairs(input + '\n99=18'));
  assert.deepEqual(last.matches.map(r => r.label), ['Digit sum']);
  assert.equal(last.best, null);
});

test('linear rules allow negative coefficients and no matching formula yields no recommendation', () => {
  const linear = infer(full, parsePairs('1=4\n2=1\n100=-293'));
  assert.deepEqual(linear.matches.map(r => r.label), ['−3x + 7']);
  assert.deepEqual(infer(full, parsePairs('1=1\n2=999999')), {matches: [], best: null});
});
