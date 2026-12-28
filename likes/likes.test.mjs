import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {handle} from './service.mjs';
import station from '../docs/station.json' with {type:'json'};

const url = 'https://pd-wave-likes.netlify.app/api/likes';
const origin = 'https://serrybalka.github.io';
const [track,second] = station.tracks.map(t=>t.src);
const a=randomUUID(), b=randomUUID();

function memory() {
  let row = null;
  return {
    async getWithMetadata(){return structuredClone(row)},
    async setJSON(key, data, guard) {
      assert.equal(key, 'votes-v1');
      if (row ? guard.onlyIfMatch !== row.etag : !guard.onlyIfNew) return {modified:false};
      row = {data:structuredClone(data),etag:randomUUID()};
      return {modified:true};
    }
  };
}

function request(store,body,from=origin) {
  return handle(new Request(url,{method:body?'POST':'GET',headers:{origin:from},body:body && JSON.stringify(body)}),()=>store);
}

async function send(store,body) {
  const res=await request(store,body);
  assert.equal(res.status,200);
  assert.equal(res.headers.get('access-control-allow-origin'),origin);
  return res.json();
}

test('one visible total per actual track, no duplicate paths',async()=>{
  const {counts,mine}=await send(memory());
  assert.equal(Object.keys(counts).length,station.tracks.length);
  assert.ok(Object.values(counts).every(n=>n===0));
  assert.deepEqual(mine,[]);
});

test('retry, two listeners on the same origin, return, unlike, no personal data in public totals',async()=>{
  const db=memory(), like={id:a,track,liked:true};
  const first=await send(db,like);
  assert.equal(first.counts[track],1);
  assert.deepEqual(await send(db,like),first);
  assert.deepEqual((await send(db,{id:b})).mine,[]);
  assert.equal((await send(db,{id:b,track,liked:true})).counts[track],2);
  assert.deepEqual((await send(db,{id:a})).mine,[track]);
  await send(db,{...like,track:second});
  const pub=await send(db);
  assert.deepEqual(pub.mine,[]);
  assert.deepEqual(Object.keys(pub).sort(),['counts','mine','version']);
  assert.ok(!JSON.stringify(await db.getWithMetadata()).includes(a));
  for (let i=0;i<2;i++) assert.equal((await send(db,{...like,liked:false})).counts[track],1);
  assert.deepEqual((await send(db,{id:a})).mine,[second]);
  assert.deepEqual((await send(db,{id:b})).mine,[track]);
  assert.equal((await send(db,{id:b,track,liked:false})).counts[track],0);
});

test('concurrent retries and competing writes are atomic',async()=>{
  const db=memory(), ids=Array.from({length:16},()=>randomUUID());
  await Promise.all([...ids,...ids].map(id=>send(db,{id,track,liked:true})));
  const result=await send(db);
  assert.equal(result.counts[track],16);
  assert.equal(result.version,16);
});

test('reject invalid votes and cross-site changes, never fabricate zeroes on store failure',async()=>{
  const db=memory(), v={id:a,track,liked:true};
  for (const data of [{}, {id:'x'}, {...v,track:'unknown'}, {...v,liked:1}, {...v,count:333}, {...v,track:'__proto__'}])
    assert.equal((await request(db,data)).status,400);
  assert.equal((await request(db,v,'https://example.com')).status,403);
  assert.equal((await request(null,v)).status,503);
  assert.equal((await send(db)).version,0);
});
