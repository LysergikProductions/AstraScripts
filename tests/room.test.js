'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { demo, analyze } = require('../tools/room.js');

test('RoomFingerprint recovers a known decay, reflection times and octave estimates', () => {
  const result = analyze(demo(),48000);
  assert.ok(Math.abs(result.fit.rt60 - 0.84) < 0.02);
  assert.ok(result.fit.r2 > 0.99);
  assert.equal(result.peakSeconds, 0.3);
  assert.deepEqual(result.reflections.map(p => p.ms), [12,30]);
  assert.ok(Math.abs(result.reflections[0].extraMetres - 4.116) < 0.001);
  assert.deepEqual(result.bands.map(b => b.hz),[125,250,500,1000,2000,4000]);
  for (const band of result.bands) assert.ok(Math.abs(band.fit.rt60 - 0.84) < 0.10);
  assert.deepEqual(result.warnings, []);
  assert.ok(result.plot.curve.every((value,i,a) => i===0 || value <= a[i-1]));
});

test('RoomFingerprint works across sample rates, decay times, polarity and DC offsets', () => {
  for (const [rate, seconds] of [[16000,0.84],[44100,0.45],[48000,1.36]]) {
    const x = demo(rate,seconds).map(n => -0.1*n + 0.03);
    const a = analyze(x,rate);
    assert.ok(Math.abs(a.fit.rt60 - seconds) < 0.03);
  }
});

test('RoomFingerprint rejects sustained sounds, repeated claps and overloaded recordings', () => {
  const x = demo();
  x[48000] = 0.7;
  const multi = analyze(x,48000);
  assert.equal(multi.fit,null);
  assert.match(multi.warnings.join(' '),/Several/);
  const clipped = analyze(demo().fill(1,14400,14410),48000);
  assert.equal(clipped.fit,null);
  assert.equal(clipped.clipped,10);
  assert.match(clipped.warnings.join(' '),/overloaded/);
  const ongoing = analyze(new Float32Array(48000).map((_,i) => Math.sin(i / 40) * 0.45),48000);
  assert.equal(ongoing.fit,null);
  const impulse = new Float32Array(48000);
  impulse[300] = 0.5;
  assert.equal(analyze(impulse,48000).fit,null);
});

test('RoomFingerprint avoids reporting decay when the room noise masks the tail', () => {
  const x = demo();
  for (let i=0; i<x.length; i++) x[i] += (i%2 ? 1 : -1)*0.002;
  const result = analyze(x,48000);
  assert.equal(result.fit,null);
  assert.deepEqual(result.bands,[]);
  assert.match(result.warnings.join(' '),/noise floor|tail/);
});

test('RoomFingerprint checks recording duration, remaining tail and sample validity', () => {
  assert.throws(() => analyze(new Float32Array(200),48000), /0.4/);
  assert.throws(() => analyze(new Float32Array(48000),48000), /silent/);
  assert.throws(() => analyze(demo().subarray(0,24000),48000),/near the end/);
  assert.throws(() => analyze(demo().fill(NaN,0,1),48000),/invalid samples/);
  assert.throws(() => analyze(demo(),NaN),/sample rate/);
  assert.match(analyze(demo().subarray(0,48000),48000).warnings.join(' '),/during the decay/);
});
