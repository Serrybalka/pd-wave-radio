import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,webcrypto} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {handleListeners} from './listeners.mjs';

const origin='https://serrybalka.github.io';
const url='https://pd-wave-likes.netlify.app/api/listeners';
function fixture() {
  let row=null,now=1_000_000;
  const store={
    async getWithMetadata(key) { assert.equal(key,'active-v1'); return structuredClone(row); },
    async setJSON(key,data,guard) {
      if (row ? guard.onlyIfMatch!==row.etag : !guard.onlyIfNew) return {modified:false};
      row={data:structuredClone(data),etag:randomUUID()};
      return {modified:true};
    }
  };
  async function send(body,from=origin) {
    return handleListeners(new Request(url,{method:body?'POST':'GET',headers:{origin:from},
      body:body&&JSON.stringify(body)}),()=>store,()=>now);
  }
  async function snapshot(body) {
    const response=await send(body);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('access-control-allow-origin'),origin);
    assert.ok(response.headers.get('cache-control').includes('no-store'));
    const data=await response.json();
    assert.deepEqual(Object.keys(data),['count','peak']);
    if (data.peak) {
      assert.deepEqual(Object.keys(data.peak),['count','at']);
      assert(data.peak.count >= data.count);
    }
    return data;
  }
  const count=async body=>(await snapshot(body)).count;
  return {send,count,snapshot,advance:n=>now+=n,data:()=>row?.data,
    restore:data=>{row={data:structuredClone(data),etag:randomUUID()}}};
}
const ping=(browser=randomUUID(),tab=randomUUID())=>({browser,tab,seq:1,active:true});

test('one listener per browser, each tab closes independently, stale requests cannot rejoin',async()=>{
  const db=fixture(),a=ping(),b=ping(a.browser),c=ping();
  assert.equal(await db.count(),0);
  assert.equal(await db.count(a),1);
  assert.equal(await db.count(b),1);
  assert.equal(await db.count(c),2);
  assert.equal(await db.count({...a,seq:3,active:false}),2);
  assert.equal(await db.count({...b,seq:2,active:false}),1);
  assert.equal(await db.count({...a,seq:2}),1);
  assert.equal(await db.count({...a,seq:4}),2);
  const stored=JSON.stringify(db.data());
  for(const id of [a.browser,a.tab,b.tab,c.browser,c.tab]) assert(!stored.includes(id));
});
test('lease expires on server time, periodic heartbeat renews it, stale records are cleaned',async()=>{
  const db=fixture(),a=ping();
  await db.count(a); await db.count(ping());
  db.advance(60_000);assert.equal(await db.count({...a,seq:2}),2);
  db.advance(15_000);assert.equal(await db.count(),1);
  db.advance(60_000);assert.equal(await db.count(),0);
  assert.deepEqual(db.data(),{peak:{count:2,at:1_000_000}});
});
test('only a strictly higher live total replaces the peak and its first server timestamp',async()=>{
  const db=fixture(),a=ping(),b=ping(),c=ping();
  assert.deepEqual(await db.snapshot(),{count:0,peak:null});
  assert.deepEqual(await db.snapshot(a),{count:1,peak:{count:1,at:1_000_000}});
  db.advance(1000);
  const top={count:2,at:1_001_000};
  assert.deepEqual((await db.snapshot(b)).peak,top);
  db.advance(500);
  assert.deepEqual((await db.snapshot(ping(a.browser))).peak,top);
  assert.deepEqual(await db.snapshot({...b,active:false,seq:2}),{count:1,peak:top});
  db.advance(900);
  assert.deepEqual(await db.snapshot({...b,seq:3}),{count:2,peak:top});
  db.advance(250);
  const next={count:3,at:1_002_650};
  assert.deepEqual(await db.snapshot(c),{count:3,peak:next});
  db.advance(90_000);
  assert.deepEqual(await db.snapshot(),{count:0,peak:next});
  const restarted=fixture(); restarted.restore(db.data());
  assert.deepEqual(await restarted.snapshot(ping()),{count:1,peak:next});
  assert.equal((await db.send({...a,peak:{count:99,at:1}})).status,400);
});
test('existing leases migrate on a read or a stop, ignoring expired listeners',async()=>{
  const source=fixture(),a=ping(),b=ping();
  await source.count(a);
  await source.count(b);
  const {peak,...legacy}=source.data();
  const db=fixture();db.restore(legacy);
  assert.deepEqual(await db.snapshot(),{count:2,peak:{count:2,at:1_000_000}});
  db.restore(legacy);
  assert.deepEqual(await db.snapshot({...b,active:false,seq:2}),{count:1,peak:{count:2,at:1_000_000}});
  db.restore(legacy);db.advance(76_000);
  assert.deepEqual(await db.snapshot(),{count:0,peak:null});
});
test('simultaneous writes, early stop, invalid inputs, foreign sites and storage errors',async()=>{
  const db=fixture(),a=ping();
  await db.count({...a,seq:2,active:false});
  assert.equal(await db.count(a),0);
  await Promise.all(Array.from({length:12},()=>db.count(ping())));
  assert.equal(await db.count(),12);
  assert.deepEqual((await db.snapshot()).peak,{count:12,at:1_000_000});
  for(const bad of [{},{...a,count:91},{...a,seq:-1},{...a,active:1},{...a,tab:'invalid'}])
    assert.equal((await db.send(bad)).status,400);
  assert.equal((await db.send(a,'https://example.com')).status,403);
  assert.equal((await handleListeners(new Request(url),()=>null)).status,503);
  assert.equal(await db.count(),12);
});

const script=await readFile(new URL('../docs/listeners.js',import.meta.url),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function page(saved=new Map()){
  const calls=[],timers=new Map(),output={},label={title:'hint'},win=new EventTarget();
  const record={textContent:'—'},stamp={hidden:true};
  let time=1000000,fail=false,answer;
  const audio=Object.assign(new EventTarget(),{paused:true,ended:false,volume:.5,muted:false,currentTime:0,readyState:4});
  const document=Object.assign(new EventTarget(),{hidden:false,getElementById:id=>({stream:audio,listeners:output,audience:label,peak:record,'peak-time':stamp})[id]});
  const localStorage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
  const fetch=async(endpoint,options)=>{
    assert.equal(endpoint,url);
    const body=options.body?JSON.parse(options.body):null;
    calls.push({body,keepalive:options.keepalive});
    if(fail)throw Error('offline');
    return Response.json(answer ?? {count:body?.active?1:0});
  };
  vm.runInNewContext(script,{window:win,navigator:{},document,localStorage,fetch,AbortController,crypto:webcrypto,
    Date:class extends Date {static now(){return time}},setTimeout(fn,t){timers.set(fn,time+t);return fn},clearTimeout:fn=>timers.delete(fn)});
  return {calls,output,record,stamp,audio,document,win,offline:b=>fail=b,respond:value=>answer=value,
    async tick(n){
      time+=n;
      for(const [fn,t] of [...timers]) if(t<=time&&timers.delete(fn))fn();
      await flush();
    },
    async emit(name,props={}){Object.assign(audio,props);audio.dispatchEvent(new Event(name));await flush()}
  };
}
test('record UI uses Moscow time across midnight, keeps old record while offline and updates in place',async()=>{
  const p=page(),at=Date.parse('2026-12-31T20:59:50Z');
  p.respond({count:0,peak:null});await p.tick(1000);
  assert.equal(p.stamp.hidden,true);assert.equal(p.record.textContent,'—');
  p.respond({count:2,peak:{count:5,at}});await p.tick(30_000);
  assert.equal(p.stamp.hidden,false);assert.equal(p.record.textContent,'5');
  assert.equal(p.stamp.textContent,'31.12.2026 23:59 МСК');
  p.respond({count:5,peak:{count:5,at:at+20_000}});await p.tick(30_000);
  assert.equal(p.stamp.textContent,'31.12.2026 23:59 МСК');
  p.respond({count:6,peak:{count:6,at:at+40_000}});await p.tick(30_000);
  assert.equal(p.stamp.textContent,'01.01.2027 00:00 МСК');
  assert.equal(p.stamp.dateTime,'2026-12-31T21:00:30.000Z');
  p.offline(true);await p.tick(30_000);
  assert.equal(p.output.textContent,'—');assert.equal(p.record.textContent,'6');
  assert.equal(p.stamp.textContent,'01.01.2027 00:00 МСК');
});
test('only advancing unmuted audio counts, including background playback, mute, pause and exit',async()=>{
  const saved=new Map(),a=page(saved),b=page(saved);
  await a.tick(1000);assert.equal(a.calls[0].body,null);assert.equal(a.output.textContent,'0');
  await a.emit('timeupdate',{currentTime:1});
  await a.emit('timeupdate',{currentTime:2,paused:false,muted:true});
  assert.equal(a.calls.length,1);assert.equal(saved.size,0);
  await a.emit('timeupdate',{currentTime:3,muted:false});
  await b.emit('timeupdate',{currentTime:1,paused:false});
  assert.equal(a.output.textContent,'1');
  const first=a.calls.at(-1).body,other=b.calls[0].body;
  assert.equal(first.active,true);assert.equal(first.browser,other.browser);assert.notEqual(first.tab,other.tab);
  a.document.hidden=true;
  await a.tick(28500);await a.emit('timeupdate',{currentTime:31});await a.tick(1500);
  assert.equal(a.calls.at(-1).body.seq,2);
  await a.emit('volumechange',{muted:true});assert.equal(a.calls.at(-1).body.active,false);
  await a.emit('timeupdate',{muted:false,currentTime:32});
  await a.emit('pause',{paused:true});assert.equal(a.calls.at(-1).body.active,false);
  b.win.dispatchEvent(new Event('pagehide'));
  assert.equal(b.calls.at(-1).body.active,false);assert.equal(b.calls.at(-1).keepalive,true);
  assert.deepEqual([...saved.keys()],['pd-wave:presence:v1']);
});
test('short seek stays stable, stall expires, API failures show no invented count',async()=>{
  const a=page();
  await a.emit('timeupdate',{currentTime:1,paused:false});
  await a.emit('seeking',{seeking:true});await a.tick(500);
  await a.emit('timeupdate',{seeking:false,currentTime:12});await a.tick(2500);
  assert.equal(a.calls.length,1);
  await a.emit('waiting',{readyState:1});await a.tick(2000);assert.equal(a.output.textContent,'0');
  a.offline(true);await a.tick(30000);assert.equal(a.output.textContent,'—');
  a.offline(false);a.win.dispatchEvent(new Event('online'));await flush();assert.equal(a.output.textContent,'0');
});
