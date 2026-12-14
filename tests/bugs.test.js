'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {duplicateKey, condition, minimize, examples} = require('../tools/bugs.js');

function run(...args) {
  const steps = minimize(...args);
  let item;
  do { item = steps.next(); } while (!item.done);
  return item.value;
}

test('duplicate keys are local to one object and compared after unescaping', () => {
  assert.equal(duplicateKey('[{"n":1},{"n":0}]'), null);
  assert.equal(duplicateKey('{"n":{"n":0}}'), null);
  assert.equal(duplicateKey('{"x":0,"x":1,}'), null);
  assert.equal(duplicateKey('{"":0,"":1}'), '');
  assert.equal(duplicateKey('{"z":0,"z":"{","t":[{"abc":2,"a\\u0062c":1}]}', 'abc'), 'abc');
  assert.equal(duplicateKey('{"n":"}","t":"\\\"n\\\":"}'), null);
  assert.equal(duplicateKey('[{"a":1,"a":2},{"a":4}]'), 'a');
  assert.throws(() => condition('json', '{"v":2}', ''), /valid JSON/);
});

test('demo retains the exact repeated property through both passes', () => {
  const input = examples.json;
  const {test} = condition('json', input, '');
  assert.equal(test('{"x":0,"x":1}'), false);
  const result = run(input, test);
  assert.equal(result.complete, true);
  assert.equal(result.phase, 'characters');
  assert.ok(test(result.text));
  assert.ok(result.text.length < input.length / 4);
  for (let i = 0; i < result.text.length; i++) {
    assert.equal(test(result.text.slice(0, i) + result.text.slice(i + 1)), false);
  }
});

test('all literal fragments count, preserving spaces and Unicode code points', () => {
  const input = 'unrelated\nA  🟣\n🟣 more\n';
  const {test} = condition('text', input, 'A  \n🟣\nA  \n');
  assert.equal(test('a  🟣'), false);
  assert.equal(test('A 🟣'), false);
  assert.equal(run(input, test).text, 'A  🟣');
  assert.throws(() => condition('text', input, ''), /fragment/);
  assert.throws(() => run('wrong input', test), /original input/);
});

test('line mode preserves newline delimiters and a final unterminated line', () => {
  const {text, phase} = run('a\nkeep\nb\nlast', s => s.includes('keep') && s.includes('last'), 'lines');
  assert.equal(text, 'keep\nlast');
  assert.equal(phase, 'lines');
});

test('budgets count the original and do not overclaim minimality', () => {
  let calls = 0;
  const result = run('abXY', s => { calls++; return s.includes('XY'); }, 'characters', 2);
  assert.equal(result.complete, false);
  assert.equal(result.text, 'XY');
  assert.equal(result.checks, 2);
  assert.equal(calls, 2);
  assert.equal(run('x', () => true, 'characters').text, '');
  assert.equal(run('x', s => s.length === 1, 'characters', 2).complete, true);
  assert.throws(() => run('x', Boolean, 'characters', 0));
});
