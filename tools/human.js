// HumanRandom · a prequential binary prediction experiment.
(() => {
  'use strict';
  // Seven contexts from no history to a suffix six decisions long. Each expert
  // has its own score. Discount evidence so a new habit can displace an old one.
  function session(limit=100, coin=Math.random) {
    if (![50,100,200].includes(limit)) throw new RangeError('Choose 50, 100 or 200 trials.');
    const rows = [];
    const contexts = Array.from({length:7}, (_, order)=>({order,counts:new Map(),score:0}));
    let history = '', hits = 0, pending;
    function commit() {
      const models = contexts.filter(m => m.order<=history.length);
      const max = Math.max(...models.map(m=>m.score));
      let total=0, sum=0;
      const votes = models.map(m => {
        const key = history.slice(history.length-m.order);
        const [left,right] = m.counts.get(key)||[0,0];
        const p = (right+.5)/(left+right+1);
        const weight = Math.exp(m.score-max);
        total += weight;
        sum += p*weight;
        return {m,key,p};
      });
      const p = sum/total;
      const guess = Math.abs(p-.5)<1e-12 ? Number(coin()>=.5) : Number(p>.5);
      pending = {p,guess,votes};
    }
    function play(bit) {
      if (!pending) throw new Error('Round complete');
      if (bit!==0 && bit!==1) throw new RangeError('Expected a binary choice');
      const {p, guess, votes}=pending;
      pending=null;
      // Always grade the stored forecast BEFORE introducing the new observation.
      const hit=Number(guess===bit);
      hits+=hit;
      const row=Object.freeze({trial:rows.length+1, bit, guess, p, hit, hits});
      rows.push(row);
      for(const vote of votes) {
        const {m,key}=vote;
        const counts = m.counts.get(key)||[0,0];
        counts[bit]++;
        m.counts.set(key,counts);
        m.score = .96*m.score + Math.log(2*(bit?vote.p:1-vote.p));
      }
      history+=bit;
      if(rows.length<limit) commit();
      return row;
    }
    commit();
    return {limit,play,get rows(){return rows.slice();},get hits(){return hits;},
      get next(){return pending && {p:pending.p,guess:pending.guess};}};
  }
  // P(H >= h) for a fixed, preselected number of independent fair flips.
  // The forecast can depend on the past without affecting this reference.
  function fairTail(n,h) {
    if (!Number.isInteger(n)||n<0||n>200||!Number.isInteger(h)||h<0||h>n) throw new RangeError();
    let term=2**(-n), sum=0;
    for(let i=n;i>=h;i--) {
      sum+=term;
      term*=i/(n-i+1);
    }
    return Math.min(1,sum);
  }
  function csv(rows) {
    return 'trial,choice,guess,p_right,hit,cumulative_hits\r\n'+
      rows.map(r=>[r.trial,r.bit,r.guess,r.p.toFixed(8),r.hit,r.hits].join(',')).join('\r\n')+'\r\n';
  }
  if(typeof module !== 'undefined' && module.exports) {
    module.exports={session,fairTail,csv};
    return;
  }
  register('human', root => {
    root.innerHTML=`
      <style>
        .hr-grid {grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}
        .hr-keys {display:grid;grid-template-columns:1fr 1fr;gap:14px}
        .hr-key {background:linear-gradient(#253244,#1e2939);border:1px solid #405065;box-shadow:0 5px 0 #0b111b;display:grid;justify-items:center;gap:1px;padding:19px 8px;transition:background .08s}
        .hr-key span {font-size:2.6rem;line-height:1.2;font-weight:450}
        .hr-key.pressed,.hr-key:active:enabled {box-shadow:0 2px 0 #0b111b;transform:translateY(3px);border-color:#bdadff;color:#d0befd}
        .hr-key:disabled{opacity:.5}
        .hr-round {display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}
        .hr-round select {width:auto}
        .hr-keybox {padding-block:6px}
        .hr-track {height:5px;background:#2b3644;border-radius:8px;overflow:hidden}
        .hr-track div {height:100%;background:#ba9aff;border-radius:8px}
        .hr-history {display:grid;grid-template-columns:repeat(10,1fr);gap:6px}
        .hr-history span {display:grid;place-items:center;border:1px solid #354051;border-radius:6px;background:#111821;height:31px;font-weight:570;font-size:18px;line-height:1}
        .hr-history .hr-yes {background:#273e3d;color:var(--accent);border-color:#355755}
        .hr-history .hr-no {background:#312b48;color:#c4adff;border-color:#4a4165}
        .hr-stat {font-size:1.25rem;letter-spacing:-.04em}
        .hr-chart {width:100%;display:block;overflow:visible}
        .hr-log {color:#c7d2e5;min-height:2.9em;margin-top:6px;font-size:.92rem}
        .hr-more {margin-top:17px}
        @media(max-width:950px){.hr-grid {grid-template-columns:100%}}
        @media(max-width:420px){.hr-history {gap:3px}.hr-key {padding:10px 8px}}
      </style>
      <div class="grid hr-grid">
        <section class="panel stack">
          <div class="hr-round">
            <h2>Make a choice</h2>
            <select id="hr-length" aria-label="Round length">
              <option value="50">50 choices</option><option value="100" selected>100 choices</option>
              <option value="200">200 choices</option>
            </select>
          </div>
          <p class="muted small">Use the arrow keys or tap a button. The predictor has already made its first guess.</p>
          <div class="hr-keys hr-keybox">
            <button class="hr-key" id="hr-left" aria-keyshortcuts="ArrowLeft"><span aria-hidden="true">←</span> Left</button>
            <button class="hr-key" id="hr-right" aria-keyshortcuts="ArrowRight"><span aria-hidden="true">→</span> Right</button>
          </div>
          <div class="hr-log" id="hr-last" role="status"></div>
          <div class="row between small"><strong id="hr-progress"></strong><span class="muted" id="hr-count"></span></div>
          <div class="hr-track"><div id="hr-bar"></div></div>
          <div class="row between small">
            <h3>Last 20 choices</h3><span><span class="accent">Correct</span> · <span style="color:#c4adff">Missed</span></span>
          </div>
          <div id="hr-history" class="hr-history"></div>
          <div class="row"><button id="hr-reset" class="btn">New round</button>
            <button id="hr-save" class="btn ghost">Save CSV</button></div>
        </section>
        <section class="panel stack">
          <div class="row between">
            <div><div class="eyebrow">Prediction accuracy</div><div class="accent metric" id="hr-rate"></div></div>
            <div class="chip" id="hr-score"></div>
          </div>
          <div id="hr-chart"></div>
          <div class="row between small">
            <span class="accent">━ Cumulative accuracy</span>
            <span class="muted">┄ Chance · 50%</span>
          </div>
          <div class="note" id="hr-summary"></div>
          <div class="row between">
            <div><div class="eyebrow">Left</div><b id="hr-l" class="hr-stat"></b></div>
            <div><div class="eyebrow">Right</div><b id="hr-r" class="hr-stat"></b></div>
            <div><div class="eyebrow">Switched sides</div><b id="hr-switch" class="hr-stat"></b></div>
          </div>
        </section>
      </div>
      <details class="panel hr-more small muted"><summary>How does it learn?</summary>
        <p>Seven models count how often you choose right after the previous zero through six moves. Their recent forecasting success sets their influence. The next guess is hidden until you move. A coin flip breaks ties.</p>
        <p>At the end we compare the score with independent fair coin flips. A high score can come from a preference for one side or from repeating a pattern. A low score cannot prove randomness. Repeating until you get an impressive result changes the odds.</p>
      </details>`;
    const get = key=>el(root,'#hr-'+key);
    const dir = b=>b?'right':'left';
    const pct = p=>(p*100).toFixed(1)+'%';
    const buttons=[get('left'),get('right')];
    let round=session(), timer;
    function render() {
      const {rows,hits,limit}=round, n=rows.length, done=n===limit, last=rows[n-1];
      const right=rows.filter(r=>r.bit===1).length;
      const switched=rows.filter((r,i)=>i>0&&r.bit!==rows[i-1].bit).length;
      get('length').disabled=n>0;
      get('save').disabled=!n;
      buttons.forEach(b=>b.disabled=done);
      get('last').textContent = last ?
        `${last.hit?'Correct.':'Missed.'} It guessed ${dir(last.guess)} and you chose ${dir(last.bit)}. ${done?'Round complete.':'Next guess locked.'}` :
        'Aim to keep the predictor near or below 50% accuracy.';
      get('progress').textContent=done?'Round complete':n?'Round in progress':'Ready';
      get('count').textContent=n+' / '+limit;
      get('bar').style.width=(100*n/limit)+'%';
      get('rate').textContent=n?pct(hits/n):'—';
      get('score').textContent=hits+' correct · '+(n-hits)+' missed';
      get('l').textContent=n-right;
      get('r').textContent=right;
      get('switch').textContent=n>1?pct(switched/(n-1)):'—';
      const recent = rows.slice(-20);
      get('history').innerHTML=Array.from({length:20},(_,i)=>{
        const r=recent[i];
        if(!r) return '<span aria-hidden="true"></span>';
        const t=`${r.trial}. Chose ${dir(r.bit)}, guessed ${dir(r.guess)}`;
        return `<span class="hr-${r.hit?'yes':'no'}" role="img" title="${t}" aria-label="${t}">${r.bit?'→':'←'}</span>`;
      }).join('');
      const x=i=>44+385*i/limit, y=p=>12+142*(1-p);
      get('chart').innerHTML=`<svg class="hr-chart" role="img" aria-label="Running accuracy over ${n} choices" viewBox="0 0 445 188">
        <g fill="#a9b6cb" font-size="13" font-family="monospace">
          ${[1,.75,.5,.25,0].map(p=>`<text x="36" y="${y(p)+4}" text-anchor="end">${p*100}%</text>
            <path d="M44 ${y(p)}h385" stroke="${p===.5?'#91a3be':'#2c3744'}" stroke-dasharray="${p===.5?'5 4':'none'}"/>`).join('')}
          ${[0,.5,1].map(p=>`<text x="${x(limit*p)}" y="178" text-anchor="middle">${limit*p}</text>`).join('')}
        </g>
        ${n ? `<polyline stroke="var(--accent)" stroke-width="2.3" fill="none" points="${rows.map(r=>x(r.trial)+','+y(r.hits/r.trial)).join(' ')}"/>
          <circle cx="${x(n)}" cy="${y(hits/n)}" r="4" fill="var(--accent)"/>`:''}
      </svg>`;
      if(done) {
        const tail=fairTail(n,hits);
        const prob=tail<.0001?(100*tail).toExponential(2)+'%':(tail>.9999&&hits>0?'>99.99%':(100*tail).toFixed(2)+'%');
        get('summary').textContent=`With ${n} independent fair flips, the chance of at least ${hits} correct predictions is ${prob}. Compare only rounds of a length chosen in advance.`;
      } else get('summary').textContent= n<8 ? 'An even split can still be predictable. Try alternating left and right and watch the score.' :
        `You switched sides ${switched} times in ${n-1} transitions. With independent fair flips, you would expect about ${((n-1)/2).toFixed(1)}. Wait for the final score before drawing conclusions.`;
    }
    function play(b) {
      if (!round.next) return;
      round.play(b);
      clearTimeout(timer);
      buttons.forEach((btn,i)=>btn.classList.toggle('pressed',b===i));
      timer=setTimeout(()=>buttons.forEach(btn=>btn.classList.remove('pressed')),115);
      render();
    }
    function keydown(e) {
      if(e.repeat||e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]')||
        e.target.closest('select,textarea,input,[contenteditable]'))return;
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();
      play(Number(e.key==='ArrowRight'));
    }
    function reset() {
      round=session(Number(get('length').value));
      render();
    }
    buttons.forEach((btn,i)=>btn.onclick=()=>play(i));
    get('reset').onclick=reset;
    get('length').onchange=()=>{reset();get('length').blur();};
    get('save').onclick=()=>saveFile('HumanRandom.csv',csv(round.rows),'text/csv;charset=utf-8');
    document.addEventListener('keydown',keydown);
    render();
    return ()=>{clearTimeout(timer);document.removeEventListener('keydown',keydown);};
  });
})();
