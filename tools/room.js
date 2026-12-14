(() => {
  'use strict';

  const db = ratio => 10 * Math.log10(Math.max(1e-14, ratio));
  const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
  const median = a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)] || 0;

  // A known, deterministic reference for exercising the analysis without a mic.
  function demo(rate = 48000, rt = 0.84) {
    let seed = 937;
    const noise = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 2147483648 - 1;
    };
    const audio = new Float32Array(3 * rate);
    const peak = Math.round(rate * 0.3);
    for (let i = 0; i < audio.length; i++) {
      audio[i] = noise() * 0.0001;
      if (i >= peak) audio[i] += noise() * 0.042 * Math.pow(10, -3 * (i - peak) / rate / rt);
    }
    audio[peak] = 0.88;
    audio[peak + Math.round(0.012 * rate)] = 0.46;
    audio[peak + Math.round(0.030 * rate)] = -0.31;
    return audio;
  }

  // Two cascaded band-pass biquads. Q compensates for the second pass at
  // the nominal octave edges. The bands are approximate, especially near Nyquist.
  function octave(samples, rate, hz) {
    const w = 2 * Math.PI * hz / rate;
    const q = Math.sqrt(2 * (Math.SQRT2 - 1));
    const alpha = Math.sin(w) / (2 * q);
    const b = alpha / (1 + alpha);
    const a1 = 2 * Math.cos(w) / (1 + alpha);
    const a2 = (alpha - 1) / (1 + alpha);
    let src = samples;
    for (let pass = 0; pass < 2; pass++) {
      const y = new Float32Array(src.length);
      for (let i = 2; i < y.length; i++) {
        y[i] = b * (src[i] - src[i-2]) + a1 * y[i-1] + a2 * y[i-2];
      }
      src = y;
    }
    return src;
  }

  // A 1 ms grid keeps the regression independent of the file sample rate.
  function decay(samples, rate, peak, hz = 0) {
    const width = Math.round(rate / 1000);
    const dt = width / rate;
    const start = Math.max(0, peak - width * 3);
    const t0 = (start - peak) / rate;
    const power = [];
    let highest = 0;
    for (let i = start; i + width <= samples.length; i += width) {
      let sum = 0;
      for (let j = i; j < i + width; j++) sum += samples[j] ** 2;
      power.push(sum / width);
      highest = Math.max(highest, sum / width);
    }
    const tail = Math.min(Math.ceil(0.25 / dt), Math.floor(power.length / 5));
    const floor = Math.max(median(power.slice(-tail)), highest * 1e-12, 1e-20);
    const range = Math.max(0, db(highest / floor));
    const result = { t0, dt, range, curve: [], fit: null };
    const fail = reason => ({ ...result, reason });
    if (range < 35) return fail('The tail is too loud relative to the clap for a 20 dB fit.');
    const smooth = power.map((_, i) => {
      let total = 0;
      const lo = Math.max(i - 5, 0), hi = Math.min(i + 6, power.length);
      for (let j = lo; j < hi; j++) total += power[j];
      return total / (hi - lo);
    });
    // Stop at the first sustained approach to the noise floor.
    let cut = smooth.length - tail, below = 0;
    for (let i = Math.ceil(0.015 / dt); i < smooth.length; i++) {
      below = smooth[i] <= 2 * floor ? below + 1 : 0;
      if (below >= 12) { cut = Math.min(cut, i - below + 1); break; }
    }
    let energy = 0;
    for (let i = cut - 1; i >= 0; i--) {
      energy += power[i] - floor;
      result.curve[i] = Math.max(energy, result.curve[i+1] || 0);
    }
    const initial = result.curve[0];
    if (!(initial > 0)) return fail('No decay found above the background.');
    const curve = result.curve = result.curve.map(e => db(e / initial));
    const begin = curve.findIndex(d => d <= -5);
    const end = curve.findIndex(d => d <= -25);
    if (begin < 0 || end < 0 || (end - begin) * dt < Math.max(0.015, hz ? 5 / hz : 0)) {
      return fail('There is too little measurable decay. Record a longer, clearer tail.');
    }
    if (db(smooth[end] / floor) < 10) return fail('The end of the fit is too close to the noise floor.');
    const mid = (begin + end) / 2;
    let mean = 0, xx = 0, xy = 0, yy = 0;
    for (let i = begin; i <= end; i++) mean += curve[i];
    mean /= end - begin + 1;
    for (let i = begin; i <= end; i++) {
      const x = (i - mid) * dt, y = curve[i] - mean;
      xx += x*x; xy += x*y; yy += y*y;
    }
    const slope = xy / xx;
    const r2 = clamp(xy * xy / (xx * yy), 0, 1);
    if (!(slope < 0 && r2 >= 0.94)) return fail('Uneven decay. Try one isolated handclap in a quieter room.');
    const intercept = mean - slope * (t0 + mid * dt);
    result.fit = { rt60: -60 / slope, r2, slope, intercept, from: t0 + begin * dt, to: t0 + end * dt };
    return result;
  }

  function reflections(x, rate, peak) {
    const step = Math.max(1, Math.round(rate / 2000));
    const peaks = [];
    for (let i = peak; i + step < x.length && i < peak + 0.085 * rate; i += step) {
      let pos = i;
      for (let j = i + 1; j < i + step; j++) if (Math.abs(x[j]) > Math.abs(x[pos])) pos = j;
      peaks.push({ pos, mag: Math.abs(x[pos]) });
    }
    const found = [];
    for (let i = 1; i < peaks.length - 1; i++) {
      const { pos, mag } = peaks[i];
      const delay = (pos - peak) / rate;
      if (delay < 0.003 || delay > 0.08 || mag < peaks[i-1].mag || mag < peaks[i+1].mag) continue;
      const around = peaks.slice(Math.max(0,i-10), i+11).map(p => p.mag);
      const relative = db((mag / x[peak]) ** 2);
      if (mag < 3 * median(around) || relative < -30) continue;
      found.push({ ms: delay * 1000, extraMetres: delay * 343, relativeDb: relative });
    }
    const best = [];
    for (const p of found.sort((a,b) => b.relativeDb - a.relativeDb)) {
      if (best.length >= 5) break;
      if (best.every(q => Math.abs(q.ms - p.ms) > 2.5)) best.push(p);
    }
    return best.sort((a,b) => a.ms - b.ms);
  }

  function analyze(input, rate) {
    if (!Number.isFinite(rate) || rate < 8000 || rate > 192000) throw Error('Use a sample rate from 8 to 192 kHz.');
    const seconds = input.length / rate;
    if (seconds < 0.4 || seconds > 30) throw Error('Choose a recording between 0.4 and 30 seconds long.');
    const x = new Float32Array(input.length);
    let dc = 0, clipped = 0, peak = 0, energy = 0;
    for (const n of input) {
      if (!Number.isFinite(n)) throw Error('The recording contains invalid samples.');
      dc += n;
      if (Math.abs(n) >= 0.9999) clipped++;
    }
    dc /= input.length;
    for (let i = 0; i < x.length; i++) {
      x[i] = input[i] - dc;
      energy += x[i] ** 2;
      if (Math.abs(x[i]) > Math.abs(x[peak])) peak = i;
    }
    const maximum = Math.abs(x[peak]);
    if (maximum < 0.00001) throw Error('The recording is silent or too faint. Try a stronger clap.');
    if (x.length - peak < 0.3 * rate) throw Error('The peak is near the end. Leave several seconds after the clap.');
    const warnings = [];
    const wide = decay(x, rate, peak);
    let reject = '';
    if (clipped) warnings.push('Possible clipping at full scale. Move the microphone farther away.');
    if (clipped >= 3) reject = 'The recording appears overloaded. Reduce the recording level and retry.';
    else if (db(maximum ** 2 * x.length / energy) < 14) reject = 'No clear impulse. Choose a recording of one isolated clap.';
    else {
      for (let i = 0; i < x.length; i++) {
        if (Math.abs(i - peak) > rate * 0.12 && Math.abs(x[i]) > maximum * 0.45) {
          reject = 'Several strong peaks detected. Trim the recording to one clap.';
          break;
        }
      }
    }
    if (reject) { wide.fit = null; wide.reason = reject; }
    if (wide.reason) warnings.push(wide.reason);
    if (peak < 0.05 * rate) warnings.push('Little lead-in. Leave some quiet before the clap next time.');
    if (wide.fit && seconds - peak / rate < wide.fit.rt60 + 0.25) {
      warnings.push('The recording may end during the decay. Repeat with a longer tail.');
    }
    const bands = [];
    if (wide.fit) {
      // Include a short lead-in for the filters and keep long clips inexpensive.
      const lo = Math.max(0, peak - Math.floor(rate * 0.1));
      const section = x.subarray(lo);
      for (const hz of [125,250,500,1000,2000,4000]) {
        if (hz * Math.SQRT2 >= rate / 2) continue;
        const band = decay(octave(section, rate, hz), rate, peak - lo, hz);
        bands.push({ hz, fit: band.fit, reason: band.reason || null });
      }
    }
    return {
      seconds, rate, peakSeconds: peak / rate, peakDbfs: db(maximum ** 2),
      clipped, rangeDb: wide.range, fit: wide.fit, bands, warnings,
      reflections: wide.fit ? reflections(x,rate,peak) : [],
      plot: { x, peak, maximum, ...wide }
    };
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { demo, analyze };
    return;
  }

  function draw(canvas, result) {
    const { x, peak, maximum, curve, dt, t0 } = result.plot;
    const { rate, fit } = result;
    const W = Math.floor(canvas.getBoundingClientRect().width);
    if (!W) return;
    const H = 238, dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(W*dpr);
    canvas.height = Math.round(H*dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const css = getComputedStyle(canvas);
    const color = key => css.getPropertyValue('--'+key).trim();
    const accent = color('accent'), warm = color('warm'), muted = color('muted');
    const left = 33, right = W-14, top = 84, bottom = H-25;
    const length = right-left;
    const span = fit ? 1.1 * fit.rt60 : clamp(curve.length*dt, 0.4, (x.length-peak)/rate);
    const xAt = sec => left + sec * length / span;
    const yAt = d => top - (bottom - top) * d / 60;
    const line = (a,b,c,d,stroke) => {
      ctx.beginPath(); ctx.moveTo(a,b); ctx.lineTo(c,d);
      ctx.strokeStyle = stroke; ctx.stroke();
    };
    ctx.font = '11px ui-monospace, monospace';
    ctx.fillStyle = muted;
    ctx.fillText('Signal', 0, 11);
    ctx.textAlign = 'right';
    ctx.fillText('Peak at '+result.peakSeconds.toFixed(3)+' s',W-1,11);
    const start = Math.max(0,peak - Math.round(span*rate*0.08));
    const end = Math.min(x.length,peak + Math.round(span*rate));
    const step = (end - start)/W;
    ctx.beginPath();
    for (let i=0; i<W; i++) {
      let min=0, max=0;
      for (let j=start+Math.floor(i*step); j<start+Math.floor((i+1)*step); j++) {
        min = Math.min(min,x[j]); max = Math.max(max,x[j]);
      }
      // Square root display reveals quiet late arrivals alongside the direct impulse.
      ctx.moveTo(i+0.5,42-24*Math.sqrt(max/maximum));
      ctx.lineTo(i+0.5,42+24*Math.sqrt(-min/maximum)+0.5);
    }
    ctx.strokeStyle = accent; ctx.stroke();
    for (let d=0; d>=-60; d-=15) {
      line(left,yAt(d),right,yAt(d),color('line'));
      ctx.fillText(d === 0 ? 'dB' : String(d),left-8,yAt(d)+4);
    }
    const ticks = W < 370 ? 2 : 4;
    for (let i=0; i<=ticks; i++) {
      const t = span*i/ticks;
      ctx.textAlign = i === ticks ? 'right' : i === 0 ? 'left' : 'center';
      ctx.fillText(t.toFixed(2)+' s',xAt(t),H-5);
    }
    if (!curve.length) {
      ctx.textAlign='center';
      ctx.fillText('No clear decay',left+length/2,yAt(-30)-6);
      return;
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(left,top,length,bottom-top); ctx.clip();
    if (fit) {
      ctx.globalAlpha = 0.12; ctx.fillStyle = accent;
      ctx.fillRect(xAt(fit.from),top,(fit.to-fit.from)*length/span,bottom-top);
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    curve.forEach((d,i) => ctx.lineTo(xAt(t0+i*dt),yAt(d)));
    ctx.lineWidth=2; ctx.strokeStyle=accent; ctx.stroke();
    if (fit) {
      ctx.setLineDash([5,4]); ctx.lineWidth = 1.5;
      line(left,yAt(fit.intercept),right,yAt(fit.intercept+fit.slope*span),warm);
    }
    ctx.restore();
  }

  register('room', root => {
    root.innerHTML = `
      <style>
        .rf-layout .rf-drop{display:flex;flex-direction:column;align-items:center;gap:8px;justify-content:center;padding:24px 12px;background:var(--bg);color:var(--text);border:1px dashed var(--muted);border-radius:12px;width:100%;text-align:center;white-space:normal}
        .rf-layout .rf-drop:hover,.rf-layout .rf-over{border-color:var(--accent);color:var(--accent)}
        .rf-layout canvas{width:100%;height:238px;display:block}
        .rf-layout .rf-band{display:grid;grid-template-columns:4.25em 1fr 4.8em;align-items:center;gap:10px;font-variant-numeric:tabular-nums}
        .rf-layout .rf-bar{display:block;height:7px;border-radius:5px;background:var(--line);overflow:hidden}
        .rf-layout .rf-bar i{display:block;height:100%;background:var(--accent);border-radius:5px}
        .rf-layout .rf-plot-head{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}
        .rf-layout .rf-bands{display:grid;gap:11px}
        .rf-layout .rf-name{overflow-wrap:anywhere}
        .rf-layout .rf-amber{color:var(--warm)}
        .rf-layout .panel{min-width:0}
      </style>
      <div class="rf-layout stack">
        <div class="grid asym">
          <section class="panel stack">
            <div class="row between"><h2>Clap recording</h2><span class="chip" data-mode>Demo</span></div>
            <button type="button" class="rf-drop" data-open>
              <svg width="35" height="32" viewBox="0 0 36 32" fill="none" aria-hidden="true">
                <path d="M2 14v4m6-8v12m6-20v28m6-22v16m6-13v10m6-8v6" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
              </svg>
              <strong>Choose or drop audio</strong>
              <span class="small muted">WAV, MP3 or browser audio · up to 30 s</span>
            </button>
            <input type="file" accept="audio/*,.wav,.mp3,.flac,.m4a,.webm" hidden data-file>
            <div class="row">
              <button class="btn primary grow" data-mic>Record 5 s</button>
              <button class="btn" data-demo>Load demo</button>
            </div>
            <div class="small rf-name" data-status role="status"></div>
            <div class="note small">
              Wait one second, clap once, then stay quiet while the sound fades. Leave space between your hands and the mic.
              <br><br>Audio stays in this tab. Recording ends automatically.
            </div>
          </section>
          <section class="panel stack">
            <div class="rf-plot-head">
              <div>
                <div class="eyebrow">Estimated RT60</div>
                <div class="metric" data-time>—</div>
              </div>
              <div class="small muted" data-fit></div>
              <button class="btn" data-export>Save JSON</button>
            </div>
            <div>
              <canvas data-graph role="img" aria-label="Clap waveform and decay level in decibels over time after the peak"></canvas>
              <div class="row small">
                <span class="accent">━ Measured decay</span>
                <span class="rf-amber" data-line>┄ T20 fit</span>
              </div>
            </div>
            <div class="small" data-warn></div>
          </section>
        </div>
        <div class="grid">
          <section class="panel stack">
            <h2>Decay by frequency</h2>
            <div data-bands class="rf-bands small"></div>
            <div class="small muted">Approximate octave bands. A dash means the band had too little clean decay for a reliable fit.</div>
          </section>
          <section class="panel stack">
            <h2>Possible early reflections</h2>
            <div data-peaks></div>
            <div class="small muted">Extra path length assumes 343 m/s. The clap itself can create secondary peaks. These delays cannot locate a wall.</div>
          </section>
        </div>
        <details class="panel small">
          <summary>Reading the results</summary>
          <p>The shaded interval covers a 20 dB drop from −5 to −25 dB. The dashed line extends that slope. RT60 estimates the time a sound takes to decay by 60 dB at that rate. R² describes how straight the fit is.</p>
          <p>The upper trace uses square-root amplitude to reveal quieter arrivals. The lower trace shows the remaining signal energy after background correction.</p>
          <p>Use one unprocessed clap, preferably a WAV. The browser decodes the first channel. Filtering, microphone gain changes and noise suppression can distort the result. Compare repeated takes from the same location. This is an exploratory estimate.</p>
        </details>
      </div>`;

    const get = key => el(root,'[data-'+key+']');
    const mic = get('mic'), load = get('open'), file = get('file'), sample = get('demo');
    const status = get('status'), graph = get('graph');
    let current, name, source, disposed = false, active = null;
    const micAvailable = !!navigator.mediaDevices?.getUserMedia && !!window.MediaRecorder;
    const setBusy = (busy, recording = false) => {
      load.disabled = file.disabled = sample.disabled = busy;
      mic.disabled = !micAvailable || (busy && !recording);
      mic.textContent = recording ? 'Cancel recording' : micAvailable ? 'Record 5 s' : 'Mic unavailable';
    };

    function show(signal, rate, kind, title) {
      current = analyze(signal, rate);
      name = title;
      source = kind;
      const { seconds, fit, rangeDb, warnings, bands, reflections: peaks } = current;
      get('mode').textContent = kind;
      status.textContent = title+' · '+seconds.toFixed(2)+' s · '+rate/1000+' kHz';
      get('time').textContent = fit ? fit.rt60.toFixed(2)+' s' : '—';
      get('fit').innerHTML = (fit ? 'T20 · R² '+fit.r2.toFixed(3)+'<br>' : '')+Math.round(rangeDb)+' dB peak to tail';
      get('line').hidden = !fit;
      get('warn').innerHTML = warnings.length
        ? '<div class="rf-amber">'+esc(warnings.join(' '))+'</div>'
        : kind === 'Demo' ? 'Reference decay of 0.84 s with peaks at 12 and 30 ms.'
        : '<span class="muted">Allow for variation between claps. Check a second take.</span>';
      const longest = Math.max(0.01,...bands.map(b => b.fit?.rt60 || 0));
      get('bands').innerHTML = bands.map(b =>
        `<div class="rf-band" title="${esc(b.reason || '')}">
          <span>${b.hz} Hz</span>
          <span class="rf-bar"><i style="width:${100*(b.fit?.rt60 || 0)/longest}%"></i></span>
          <span style="text-align:right">${b.fit ? b.fit.rt60.toFixed(2)+' s' : '—'}</span>
        </div>`
      ).join('') || '<span class="muted">No usable broadband fit.</span>';
      get('peaks').innerHTML = peaks.length
        ? '<div class="tablewrap"><table><thead><tr><th>Delay</th><th>Extra path</th><th>Level</th></tr></thead><tbody>'+
          peaks.map(p => `<tr><td>${p.ms.toFixed(1)} ms</td><td>${p.extraMetres.toFixed(2)} m</td><td>${p.relativeDb.toFixed(1)} dB</td></tr>`).join('')+
          '</tbody></table></div>'
        : '<span class="muted">No distinct candidates in the 3–80 ms window.</span>';
      draw(graph,current);
    }

    const startDemo = () => show(demo(),48000,'Demo','Generated impulse');
    const showError = message => {
      if (!disposed) status.textContent = message+' Still showing '+name+'.';
    };
    async function loadClip(blob, kind, title) {
      if (disposed || load.disabled) return;
      setBusy(true);
      status.textContent = 'Reading the first audio channel…';
      try {
        if (blob.size > 32 * 1024 * 1024) throw Error('Choose a file under 32 MiB.');
        let decoded;
        try {
          const decoder = new OfflineAudioContext(1,1,48000);
          decoded = await decoder.decodeAudioData(await blob.arrayBuffer());
        } catch {
          throw Error('Cannot read this format. Try a PCM WAV file.');
        }
        if (!disposed) show(decoded.getChannelData(0),decoded.sampleRate,kind,title);
      } catch (err) { showError(err.message); }
      finally { if (!disposed) setBusy(false); }
    }
    function cancel() {
      if (!active) return;
      const recording = active;
      active = null;
      clearInterval(recording.timer);
      recording.stream?.getTracks().forEach(track => track.stop());
      if (recording.recorder?.state === 'recording') recording.recorder.stop();
      if (!disposed) setBusy(false);
    }
    async function record() {
      if (active) {
        cancel();
        showError('Recording cancelled.');
        return;
      }
      const capture = active = {};
      setBusy(true,true);
      status.textContent = 'Waiting for microphone access…';
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount:1, echoCancellation:false, autoGainControl:false, noiseSuppression:false }
        });
        if (active !== capture || disposed) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        capture.stream = stream;
        const recorder = capture.recorder = new MediaRecorder(stream);
        const chunks = [];
        recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
        recorder.onerror = () => {
          if (active !== capture) return;
          cancel();
          showError('Recording failed. Try uploading a WAV.');
        };
        recorder.onstop = () => {
          if (active !== capture || disposed) return;
          cancel();
          loadClip(new Blob(chunks,{type:recorder.mimeType}),'Microphone','Microphone take');
        };
        recorder.start();
        const start = performance.now();
        status.textContent = 'Recording · wait a moment…';
        capture.timer = setInterval(() => {
          const elapsed = (performance.now() - start) / 1000;
          if (elapsed >= 5) {
            clearInterval(capture.timer);
            if (recorder.state === 'recording') recorder.stop();
            stream.getTracks().forEach(track => track.stop());
          } else if (elapsed >= 1) {
            status.textContent = elapsed < 2 ? 'Clap once now!' : 'Stay quiet · '+Math.ceil(5-elapsed)+' s remaining';
          }
        },100);
      } catch {
        if (capture !== active) return;
        cancel();
        showError('Mic unavailable. Check permissions or open a recording.');
      }
    }

    mic.addEventListener('click',record);
    sample.addEventListener('click',startDemo);
    load.addEventListener('click',() => file.click());
    file.addEventListener('change',() => {
      const first = file.files[0];
      if (first) loadClip(first,'File',first.name);
      file.value = '';
    });
    load.addEventListener('dragover',event => {
      event.preventDefault();
      if (!load.disabled) load.classList.add('rf-over');
    });
    load.addEventListener('dragleave',() => load.classList.remove('rf-over'));
    load.addEventListener('drop',event => {
      event.preventDefault();
      load.classList.remove('rf-over');
      const first = event.dataTransfer.files[0];
      if (first) loadClip(first,'File',first.name);
    });
    get('export').addEventListener('click',() => {
      const {plot,...data} = current;
      const report = {source,name,method:'Noise-corrected Schroeder T20',...data};
      saveFile('room-fingerprint.json',JSON.stringify(report,null,2),'application/json');
    });
    const observer = new ResizeObserver(() => { if (current && !disposed) draw(graph,current); });
    observer.observe(graph);
    setBusy(false);
    startDemo();
    const hide = () => { if (active) { cancel(); showError('Recording stopped.'); } };
    window.addEventListener('pagehide',hide);
    const onVisibility = () => { if (document.hidden) hide(); };
    document.addEventListener('visibilitychange',onVisibility);
    return () => {
      disposed = true;
      cancel();
      observer.disconnect();
      window.removeEventListener('pagehide',hide);
      document.removeEventListener('visibilitychange',onVisibility);
      current = null;
    };
  });
})();
