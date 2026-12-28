import {createHash} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';

const origin = 'https://serrybalka.github.io';
const key = 'active-v1';
const ttl = 75_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const digest = s => createHash('sha256').update(s).digest('base64url');

function reply(status,count,peak) {
  return new Response(count === undefined ? null : JSON.stringify({count,peak}), {status,headers:{
    'Access-Control-Allow-Origin':origin,
    'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':'Content-Type',
    'Access-Control-Max-Age':'3600',
    'Vary':'Origin',
    'Cache-Control':'private, no-store',
    'Content-Type':'application/json; charset=utf-8',
    'X-Content-Type-Options':'nosniff'
  }});
}

async function parse(request) {
  const type = request.headers.get('content-type')?.split(';')[0];
  if (!['text/plain','application/json'].includes(type) ||
      Number(request.headers.get('content-length')) > 256) return null;
  const raw = await request.text();
  if (raw.length > 256) return null;
  const value = JSON.parse(raw);
  if (!value || Object.keys(value).length !== 4) return null;
  const {browser,tab,seq,active} = value;
  if (typeof browser !== 'string' || typeof tab !== 'string' ||
      !uuid.test(browser) || !uuid.test(tab) || !Number.isSafeInteger(seq) ||
      seq < 1 || typeof active !== 'boolean') return null;
  return {listener:digest('browser:'+browser),slot:digest('tab:'+browser+':'+tab),seq,active};
}

function audience(tabs) {
  const listeners = new Set();
  for (const tab of Object.values(tabs)) if (tab.active) listeners.add(tab.listener);
  return listeners.size;
}

// Only aggregates are public. Keep the record in the same conditional write
// as the tab leases, so a short peak cannot be lost between two requests.
export async function handleListeners(request, storeFactory, clock=Date.now) {
  const {method,headers} = request;
  if (!['GET','OPTIONS','POST'].includes(method)) return reply(405);
  if ((method !== 'GET' || headers.has('origin')) && headers.get('origin') !== origin) return reply(403);
  if (method === 'OPTIONS') return reply(204);
  let update;
  if (method === 'POST') {
    try { update = await parse(request); } catch { return reply(400); }
    if (!update) return reply(400);
  }
  try {
    const store = storeFactory();
    for (let attempt=0;attempt<9;attempt++) {
      const row = await store.getWithMetadata(key,{type:'json'});
      if (row && (!row.etag || !row.data || typeof row.data !== 'object' || Array.isArray(row.data))) return reply(503);
      // Old rows contain only 43-character tab hashes. The reserved peak key
      // is never a tab and must survive expiry of the last listener.
      const {peak:previous = null, ...tabs} = row?.data ?? {};
      if (previous !== null && (!Number.isSafeInteger(previous.count) || previous.count < 1 ||
          !Number.isSafeInteger(previous.at) || previous.at <= 0)) return reply(503);
      const now = clock();
      let changed = false;
      for (const [slot,entry] of Object.entries(tabs)) {
        if (entry.until <= now) { delete tabs[slot]; changed = true; }
      }
      // A stop may be the first event following the upgrade.
      const initial = previous === null && update && !update.active ? audience(tabs) : 0;
      if (update) {
        const {slot,listener,seq,active} = update;
        if (!Object.hasOwn(tabs,slot) || tabs[slot].seq < seq) {
          // A short-lived stop marker prevents an older in-flight ping from undoing a pause.
          tabs[slot] = {listener,seq,active,until:now+ttl};
          changed = true;
        }
      }
      const count = audience(tabs);
      const observed = Math.max(count,initial);
      const peak = observed > (previous?.count ?? 0) ? {count:observed,at:now} : previous;
      if (!changed && peak === previous) return reply(200,count,peak);
      const guard = row ? {onlyIfMatch:row.etag} : {onlyIfNew:true};
      if (peak) tabs.peak = peak;
      const result = await store.setJSON(key,tabs,guard);
      if (result.modified) return reply(200,count,peak);
      await sleep(12 + Math.random()*Math.min(260,12*2**attempt));
    }
  } catch {
    // Don't report a false zero during an outage.
  }
  return reply(503);
}
