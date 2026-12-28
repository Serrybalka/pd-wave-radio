'use strict';
// Likes are independent of playback. The radio works even if the API is offline.
(() => {
  const endpoint = 'https://pd-wave-likes.netlify.app/api/likes';
  const userKey = 'pd-wave:listener:v1', cacheKey = 'pd-wave:likes:v1';
  const pending = new Map();
  const toast = document.getElementById('like-toast');
  const dialog = document.getElementById('likes-info');
  let toastTimer, fetching = false, lastRead = 0, failed = false;
  let state = {version:-1, counts:{}, mine:[]};
  const buttons = () => document.querySelectorAll('.like[data-track]');
  document.getElementById('about-likes').onclick = () => dialog.showModal();
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });

  function say(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.hidden = false;
    toastTimer = setTimeout(() => {toast.hidden = true;}, 3600);
  }

  function identity() {
    try {
      const id = localStorage.getItem(userKey);
      if (id && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) return id;
    } catch {}
    return null;
  }

  // Create the credential on the first vote only. Tabs share it, never via URL.
  async function ensureIdentity() {
    const create = () => {
      const current = identity();
      if (current) return current;
      const id = crypto.randomUUID();
      localStorage.setItem(userKey,id);
      return identity();
    };
    return navigator.locks ? navigator.locks.request(userKey,create) : create();
  }

  function valid(data) {
    return Number.isSafeInteger(data?.version) && data.version >= 0 &&
      Array.isArray(data.mine) && data.counts && typeof data.counts === 'object' &&
      Object.values(data.counts).every(n => Number.isSafeInteger(n) && n >= 0) &&
      data.mine.every(k => data.counts[k] > 0);
  }

  let lastFavorites = '';
  function render(pulse) {
    // Include pending changes and their rollback, even for rows hidden by a filter.
    const mine = new Set(state.mine);
    for (const [track, liked] of pending) {
      if (liked) mine.add(track);
      else mine.delete(track);
    }
    const status = state.version >= 0 || !identity() ? 'ready' : failed ? 'error' : 'loading';
    const signature = JSON.stringify([status,...mine]);
    if (signature !== lastFavorites) {
      lastFavorites = signature;
      window.dispatchEvent(new CustomEvent('pd:favorites',{detail:{mine,status}}));
    }
    for (const b of buttons()) {
      const key=b.dataset.track, known=state.mine.includes(key), busy=pending.has(key);
      const liked = busy ? pending.get(key) : known;
      const total = state.counts[key];
      const number = Number.isSafeInteger(total) ? total + Number(liked) - Number(known) : null;
      const label = (liked ? 'Снять лайк' : 'Поставить лайк') + ' · «' + b.dataset.song + '»';
      b.setAttribute('aria-pressed',String(liked));
      b.setAttribute('aria-busy',String(busy));
      b.setAttribute('aria-disabled',String(busy));
      b.querySelector('span').textContent = number === null ? '–' : String(number);
      const count = number === null ? 'Нет данных' : 'Лайков — ' + number;
      b.title = b.ariaLabel = label + '. ' + count + (failed ? '. Нет связи со счётчиком' : '');
      if (key === pulse) {
        b.classList.remove('pulse');
        void b.offsetWidth;
        b.classList.add('pulse');
      }
    }
  }

  function cached() {
    try {
      const data = JSON.parse(localStorage.getItem(cacheKey));
      if (valid(data) && data.version >= state.version && identity()) state=data;
    } catch {}
    render();
  }

  async function call(id,change) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(),9500);
    try {
      const res = await fetch(endpoint,{
        method:id ? 'POST' : 'GET', body:id ? JSON.stringify({id,...change}) : undefined,
        cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal,
        keepalive:Boolean(change)
      });
      if (!res.ok) throw new Error(String(res.status));
      const data=await res.json();
      if (!valid(data)) throw new Error('Bad response');
      // Ignore out-of-order reads, including an anonymous request from before
      // the first like. Never replace another browser profile's selection.
      if (identity() !== id || data.version < state.version) return;
      state=data;
      failed=false;
      if (id) {
        try {
          const encoded=JSON.stringify(data);
          if (localStorage.getItem(cacheKey)!==encoded) localStorage.setItem(cacheKey,encoded);
        } catch {}
      }
    } finally {clearTimeout(timer);}
  }

  async function refresh(force=false) {
    if (fetching || pending.size || (!force && Date.now()-lastRead<5000)) return;
    fetching=true;
    lastRead=Date.now();
    try {await call(identity());}
    catch {failed=true;}
    finally {fetching=false;render();}
  }

  async function vote(track) {
    if (pending.has(track)) return;
    if (!Number.isSafeInteger(state.counts[track])) {
      await refresh(true);
      if (pending.has(track)) return;
      if (!Number.isSafeInteger(state.counts[track])) {
        say('Счётчик пока недоступен. Попробуйте ещё раз через минуту.');
        return;
      }
    }
    const liked=!state.mine.includes(track);
    pending.set(track,liked);
    render(liked ? track : undefined);
    let id;
    try {
      id=await ensureIdentity();
      if (!id) throw new Error('Storage disabled');
      await call(id,{track,liked});
    } catch (error) {
      failed=true;
      say(!id ? 'Для лайков разрешите хранение данных сайта в браузере.' :
        error.message==='429' ? 'Слишком много запросов. Повторите через минуту.' :
        'Не удалось подтвердить лайк. Проверим отметки при подключении.');
      if (id) setTimeout(()=>refresh(true),error.message==='429'?61000:4000);
    } finally {
      pending.delete(track);
      render();
    }
  }

  document.addEventListener('click', e => {
    const b=e.target.closest('.like[data-track]');
    if (b) vote(b.dataset.track);
    if (e.target.closest('.tabs button')) refresh();
  });
  window.addEventListener('pd:queue',()=>render());
  window.addEventListener('storage',e=>{
    if (e.key===cacheKey) cached();
    if (e.key===userKey || e.key===null) {
      state={version:-1,counts:state.counts,mine:[]};
      render();refresh(true);
    }
  });
  window.addEventListener('online',()=>refresh(true));
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh(true);});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  setInterval(()=>{if(!document.hidden)refresh();},60000);
  cached();
  refresh();
})();
