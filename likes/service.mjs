import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import station from '../docs/station.json' with {type: 'json'};

const origin = 'https://serrybalka.github.io';
const tracks = station.tracks.map(t => t.src);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const key = 'votes-v1';

// Per-track digest. Neither the browser token nor an IP address is stored.
// The caller only receives totals and its own likes.
function voter(track, id) {
  return createHash('sha256').update('pd-wave:v1:' + track + ':' + id).digest('base64url');
}

function view(state, id) {
  const counts = {}, mine = [];
  for (const track of tracks) {
    const votes = state.votes[track] || {};
    counts[track] = Object.keys(votes).length;
    if (id && Object.hasOwn(votes, voter(track, id))) mine.push(track);
  }
  return {version: state.version, counts, mine};
}

function reply(code, body) {
  return new Response(body ? JSON.stringify(body) : null, {status:code,headers:{
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '3600',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Vary': 'Origin'
  }});
}

async function parse(request) {
  if (Number(request.headers.get('content-length')) > 320) return null;
  const type = request.headers.get('content-type')?.split(';')[0].trim();
  if (type !== 'text/plain' && type !== 'application/json') return null;
  const raw = await request.text();
  if (raw.length > 320) return null;
  const value = JSON.parse(raw);
  if (!value || typeof value.id !== 'string' || !uuid.test(value.id)) return null;
  const keys = Object.keys(value);
  if (keys.length === 1) return value;
  if (keys.length !== 3 || !tracks.includes(value.track) || typeof value.liked !== 'boolean') return null;
  return value;
}

export async function handle(request, storeFactory) {
  const {method,headers} = request;
  if (method !== 'GET' && headers.get('origin') !== origin) return reply(403);
  if (method === 'OPTIONS') return reply(204);
  if (method !== 'GET' && method !== 'POST') return reply(405);
  let input = {};
  if (method === 'POST') {
    try { input = await parse(request); } catch { return reply(400); }
    if (!input) return reply(400);
  }
  const {id,track,liked} = input;
  try {
    const store = storeFactory();
    // A single atomic version covers both membership and counts. A concurrent
    // change invalidates our ETag, then the operation is rebased on fresh data.
    for (let attempt=0; attempt<9; attempt++) {
      const row = await store.getWithMetadata(key,{type:'json'});
      const state = row ? row.data : {version:0,votes:{}};
      if (!track) return reply(200,view(state,id));
      const digest = voter(track,id);
      const votes = state.votes[track] ??= {};
      if (Object.hasOwn(votes,digest) === liked) return reply(200,view(state,id));
      if (liked) votes[digest] = 1;
      else delete votes[digest];
      state.version++;
      const guard = row ? {onlyIfMatch:row.etag} : {onlyIfNew:true};
      if (row && !row.etag) return reply(503);
      const result = await store.setJSON(key,state,guard);
      if (result.modified) return reply(200,view(state,id));
      await sleep(12 + Math.random()*Math.min(260, 12 * 2**attempt));
    }
  } catch {
    // Don't log request data or return fake zeroes on an unavailable store.
  }
  return reply(503);
}
