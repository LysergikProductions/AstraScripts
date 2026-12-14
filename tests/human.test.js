'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {session,fairTail,csv} = require('../tools/human.js');
test('forecasts are committed before play and ties use the supplied coin',()=>{
  const model=session(50,()=>.87);
  assert.deepEqual(model.next,{p:.5,guess:1});
  model.next.guess=0;
  for(let i=0;i<50;i++) {
    const saved=model.next, r=model.play(1-saved.guess);
    assert.equal(r.hit,0);
    assert.equal(saved.p,r.p);
    assert.equal(saved.guess,r.guess);
    assert.equal(r.hits,0);
  }
  assert.equal(model.next,null);
  assert.throws(()=>model.play(0));
});
test('learns repetition, alternation and a cycle with a mixed base rate',()=>{
  for (const pattern of ['0','10','0011','10110']) {
    const model=session(100,()=>.1);
    for(let i=0;i<100;i++) model.play(+pattern[i%pattern.length]);
    assert.ok(model.hits>=90);
    assert.ok(model.rows.every(r=>r.p>0 && r.p<1));
  }
});
test('independent rounds and input checking',()=>{
  assert.throws(()=>session(2));
  const a=session(), b=session();
  assert.throws(()=>a.play(2));
  a.play(1);
  assert.equal(b.rows.length,0);
  assert.equal(a.rows.length,1);
  assert.match(csv(a.rows),/\r\n1,1,[01],0.50000000,[01],[01]\r\n$/);
});
test('fair-tail probability matches exact small counts',()=>{
  assert.equal(fairTail(4,3),5/16);
  assert.equal(fairTail(100,100),2**(-100));
  assert.ok(Math.abs(fairTail(100,60)-.0284439668204904)<1e-12);
  assert.equal(fairTail(0,0),1);
  assert.throws(()=>fairTail(200,201));
});
