'use strict';
// Listen to the media clock without changing playback, likes or the playlist.
(() => {
  const audio = document.getElementById('stream');
  const label = document.getElementById('audience');
  const number = document.getElementById('listeners');
  const record = document.getElementById('peak');
  const stamp = document.getElementById('peak-time');
  const hint = label.title;
  const endpoint = 'https://pd-wave-likes.netlify.app/api/listeners';
  const key = 'pd-wave:presence:v1';
  const interval = 30_000;
  const tab = crypto.randomUUID();
  let browser, seq = 0, latest = 0, active = false, away = false;
  let lastTime = audio.currentTime, lastMovement = 0, lastRequest = 0;
  let stopTimer, refreshTimer, startPending = false;

  // Independent random code, shared across tabs. Rotate after a day of inactivity.
  // Never send the identifier used to like tracks or the track being played.
  function browserCode() {
    const now = Date.now();
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
    if (typeof saved?.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(saved.id) &&
        Number.isFinite(saved.at) && saved.at <= now+5000 && now-saved.at < 86_400_000) {
      browser = saved.id;
      if (now-saved.at < 300_000) return browser;
    }
    browser ||= crypto.randomUUID();
    try { localStorage.setItem(key,JSON.stringify({id:browser,at:now})); } catch {}
    return browser;
  }

  const format = new Intl.NumberFormat('ru-RU');
  const moscow = new Intl.DateTimeFormat('ru-RU',{
    timeZone:'Europe/Moscow',day:'2-digit',month:'2-digit',year:'numeric',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  });
  let best = 0;
  function showPeak(peak,count) {
    // Older servers only returned count. Keep the last confirmed record on errors.
    if (!Number.isSafeInteger(peak?.count) || peak.count <= best || peak.count < count ||
        !Number.isSafeInteger(peak.at) || peak.at <= 0 || peak.at > 8.64e15) return;
    best = peak.count;
    record.textContent = format.format(best);
    stamp.dateTime = new Date(peak.at).toISOString();
    stamp.textContent = moscow.format(peak.at).replace(',','') + ' МСК';
    stamp.hidden = false;
  }
  async function report(kind) {
    const ticket = ++latest;
    lastRequest = Date.now();
    clearTimeout(refreshTimer);
    if (!away) refreshTimer = setTimeout(()=>refresh(),interval);
    const update = kind !== 'read';
    const options = {cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'};
    if (update) {
      options.method = 'POST';
      options.body = JSON.stringify({browser,tab,seq:++seq,active:kind==='play'});
      options.keepalive = kind === 'stop';
    }
    const controller = new AbortController();
    const timeout = setTimeout(()=>controller.abort(),9000);
    try {
      const response = await fetch(endpoint,{...options,signal:controller.signal});
      if (!response.ok) throw Error();
      const {count,peak} = await response.json();
      if (!Number.isSafeInteger(count) || count < 0) throw Error();
      if (ticket !== latest || away) return;
      number.textContent = format.format(count);
      showPeak(peak,count);
      label.title = hint;
    } catch {
      if (ticket !== latest || away) return;
      number.textContent = '—';
      label.title = 'Счётчик временно недоступен';
    } finally { clearTimeout(timeout); }
  }

  function audible() {
    return !away && !audio.paused && !audio.ended && !audio.error && !audio.muted &&
      audio.volume > 0 && !audio.seeking && audio.readyState >= 2;
  }
  async function begin() {
    if (active || startPending || !audible()) return;
    startPending = true;
    try {
      if (navigator.locks) await navigator.locks.request(key,browserCode);
      else browserCode();
    } catch { browserCode(); }
    startPending = false;
    if (audible() && Date.now()-lastMovement < 5000) {
      active = true;
      report('play');
    }
  }
  function stop() {
    clearTimeout(stopTimer);
    stopTimer = null;
    if (!active) return;
    active = false;
    report('stop');
  }
  function interrupt() {
    // Bridge short seeks and normal track changes without bouncing the counter.
    if (active && !stopTimer) stopTimer = setTimeout(stop,1800);
  }
  function progress() {
    const time = audio.currentTime;
    const advanced = time > lastTime;
    lastTime = time;
    if (!audible() || !advanced) return;
    lastMovement = Date.now();
    if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
    if (!active) begin();
    else if (lastMovement-lastRequest >= interval) refresh();
  }
  function refresh() {
    if (away) return;
    if (active && (!audible() || Date.now()-lastMovement > 12_000)) {
      if (!stopTimer) stop();
      return;
    }
    if (active) {
      browserCode();
      report('play');
    } else if (!document.hidden) report('read');
  }
  audio.addEventListener('timeupdate',progress);
  for (const event of ['waiting','seeking','emptied','ended']) audio.addEventListener(event,interrupt);
  audio.addEventListener('pause',()=>{ if (audio.ended) interrupt(); else if (audio.paused) stop(); });
  audio.addEventListener('error',stop);
  audio.addEventListener('volumechange',()=>{ if (audio.muted || audio.volume === 0) stop(); });
  window.addEventListener('pagehide',()=>{ away = true; clearTimeout(refreshTimer); stop(); });
  window.addEventListener('pageshow',event=>{ if (event.persisted) { away = false; refresh(); } });
  window.addEventListener('online',refresh);
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden && Date.now()-lastRequest > 5000) refresh();
  });
  refreshTimer = setTimeout(refresh,900);
})();
