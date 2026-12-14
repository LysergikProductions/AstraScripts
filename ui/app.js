const programs = [
  {id:'rules', name:'RuleDetective', group:'Experiments', ink:'#6aebcb',
   description:'Find rules that fit your examples and pick the best input to test next.',
   steps:['Switch to the five-rule demo. All five rules fit the starting examples.', 'Enter a result for 12. Try 3 to keep the digit sum rule.', 'Switch to the full library to find more explanations. Each suggested input separates the surviving predictions as much as possible.']},
  {id:'human', name:'HumanRandom', group:'Experiments', ink:'#ba9aff',
   description:'Try to outsmart a predictor that learns your left and right choices.',
   steps:['Choose a round length. Press the left or right arrow key, or tap a key on the screen.', 'The predictor commits to a guess before you choose. Aim to keep its accuracy near or below 50%.', 'Check your score at the end. Compare a session where you tried to be unpredictable with a session where you used a real coin.']},
  {id:'room', name:'RoomFingerprint', group:'Utilities', ink:'#ffba76',
   description:'Measure how a handclap echoes and fades across frequencies in a room.',
   steps:['The demo uses a simulated decay so you can explore the graph immediately.', 'Record with the microphone or drop in a short file. Leave a second of quiet, clap once and let the echo fade.', 'Compare the estimated decay across bands. Repeat a few times in the same position before drawing conclusions.']},
  {id:'bugs', name:'BugShrinker', group:'Utilities', ink:'#89b8ff',
   description:'Reduce a failing input until only the parts needed to trigger it remain.',
   steps:['Run the sample to shrink a JSON document while keeping its duplicate key.', 'For a text log, choose required fragments and enter one per line. The reducer removes sections while checking that all fragments survive.', 'The companion Python command in tools/bugshrinker.py can run a trusted local program against candidate inputs. See docs/bugs.md in the repository.']},
  {id:'odds', name:'Coincidence', group:'Experiments', ink:'#ff958d',
   description:'See how often a rare event turns up when it has more chances to happen.',
   steps:['Choose independent trials, a streak, or shared birthdays.', 'Use the slider to see how the number of opportunities affects the probability.', 'Try a streak of ten heads in 1,000 tosses. Possible starts overlap, so the streak calculation accounts for their dependence.']},
  {id:'cpu', name:'CoreBench', group:'Utilities', ink:'#c9e784',
   description:'Compare CPU throughput with a single worker and several running in parallel.',
   steps:['Keep the tab in front, close busy apps and choose the number of workers. The test uses CPU heavily for a short time.', 'Start the benchmark. Each worker warms up before the measured trials. You can stop the test at any time.', 'Save a baseline before changing your setup. Compare using the same browser version, power mode and settings.']}
];
const mounts = new Map();
function register(id, fn) { mounts.set(id, fn); }
const el = (root, selector) => root.querySelector(selector);
function esc(text) {
  return String(text).replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[ch]));
}
function saveFile(filename, data, mime='text/plain') {
  const blob = data instanceof Blob ? data : new Blob([data], {type:mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
let toastTimer;
function toast(message) {
  const place = document.getElementById('toast');
  place.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => place.textContent = '', 3200);
}
const arrow = (back=false) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${back?'M20 12H4m7-7-7 7 7 7':'M4 12h16m-7-7 7 7-7 7'}"/></svg>`;
const numberOf = p => String(1+programs.indexOf(p)).padStart(2,'0');
let category = 'All', current = null, unmount;
function library(stage) {
  document.title='AstraScripts · Tool library';
  stage.innerHTML = `<div class="library-heading">
      <div><h1 tabindex="-1">Tool library</h1>
        <p>Six small programs for testing ideas, data and hardware.</p></div>
      <div class="categories" role="group" aria-label="Filter tools">
        ${['All','Experiments','Utilities'].map(k=>`<button data-category="${k}">${k}</button>`).join('')}
      </div></div>
    <div id="catalog"></div>`;
  function filter() {
    stage.querySelectorAll('[data-category]').forEach(b=>b.setAttribute('aria-pressed', String(category===b.dataset.category)));
    el(stage,'#catalog').innerHTML = programs.filter(p=>category==='All'||category===p.group).map(p=>`
      <a class="card" style="--ink:${p.ink}" href="#${p.id}">
        <div class="card-visual">${diagram(p.id)}<span class="card-no">${numberOf(p)}</span></div>
        <div class="card-body"><h2>${p.name}${arrow()}</h2><p>${p.description}</p></div>
      </a>`).join('');
  }
  for(const b of stage.querySelectorAll('[data-category]')) {
    b.onclick = () => {category = b.dataset.category; filter();};
  }
  filter();
}
function render(initial=false) {
  const stage = document.getElementById('stage');
  const next = programs.find(p=>p.id===(solo||location.hash.slice(1)));
  if(!initial && next===current) return;
  if (typeof unmount === 'function') unmount();
  unmount = null;
  current = next;
  document.getElementById('guide').close();
  document.getElementById('toast').textContent='';
  if (!current) library(stage);
  else {
    document.title = current.name+' · AstraScripts';
    stage.innerHTML = `<div class="tool-heading" style="--ink:${current.ink}">
      ${solo?'':`<a href="#home" id="back-link">${arrow(true)} All tools</a>`}
      <h1 tabindex="-1"><span class="tool-index">${numberOf(current)}</span>${current.name}</h1>
      <p>${current.description}</p></div><div id="workspace"></div>`;
    unmount = mounts.get(current.id)(el(stage,'#workspace'));
  }
  if (!initial) {
    el(stage,'h1').focus({preventScroll:true});
    window.scrollTo(0,0);
  }
}
function startApp() {
  const dialog=document.getElementById('guide');
  if(solo) {
    const logo=document.getElementById('home');
    logo.removeAttribute('href');
    logo.style.cursor='default';
  }
  document.getElementById('open-guide').onclick = () => {
    el(dialog,'#guide-title').textContent=current ? current.name : 'Field guide';
    el(dialog,'#guide-content').innerHTML = current ?
      `<ol>${current.steps.map(s=>`<li>${s}</li>`).join('')}</ol>` :
      `<p>Choose a question to get started. Each program has its own guide.</p>
        ${programs.map(p=>`<div><a href="#${p.id}">${p.name} →</a><p class="small">${p.description}</p></div>`).join('')}`;
    el(dialog,'#guide-content').innerHTML += '<hr><p>Calculations run on your device. Save any results you want to keep before closing a tool.</p>';
    dialog.showModal();
  };
  document.getElementById('close-guide').onclick=()=>dialog.close();
  dialog.onclick=e=>{if(e.target===dialog && !dialog.matches(':hover'))dialog.close();};
  window.addEventListener('hashchange',()=>render());
  render(true);
}

