'use strict';
// Competing topics, exact matches, ambiguity, capacity changes and cache bounds.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const notes=require('./skills/memo-recall/notes.cjs');
const access=require('./skills/memo-recall/access.cjs');
const profile=require('./test-profile.cjs'),tmp=profile.create();
try {
  const {home}=notes.inProject(tmp,{op:'where'});
  assert.equal(notes.capacity(home),100);
  access.write(home,{version:1,manual:true,providers:['fixture']});
  const run=args=>notes(args,tmp);
  const cache=new Map();
  const hints=q=>notes.inProject(tmp,{op:'find',q,mode:'hints'},cache,'fixture').notes;
  const date=new Date().toISOString().slice(0,10);
  const put=(id,text)=>fs.writeFileSync(path.join(home,id+'.md'),`# decision | ${date}\n\n${text}\n`);
  const add={op:'save',id:'extra',kind:'lesson',text:'Unique extra rule.'};
  let count=0;
  for (const n of [40,100,200]) {
    access.resize(home,n);
    while(count<n) {
      put('policy-'+count,`SQLite migration for module${count}. `+'Fixture text. '.repeat(16));
      count++;
    }
    assert.throws(()=>run(add),/maximum/);
    cache.clear();
    const start=performance.now();
    assert.deepEqual(hints('sqlite migration'),[]);
    const cold=Math.round(performance.now()-start);
    const times=[];
    let chars=0;
    for(let i=0;i<40;i++) {
      const t=performance.now();
      const result=hints(`sqlite migration module${i}`);
      times.push(performance.now()-t);
      assert.deepEqual(result.map(x=>x.id),['policy-'+i]);
      chars+=JSON.stringify(result).length;
    }
    assert.equal(cache.size,n);
    times.sort((a,b)=>a-b);
    console.log({n,cold,medianMs:+times[19].toFixed(1),p95Ms:+times[37].toFixed(1),meanChars:chars/40});
  }
  const first=run({op:'get',id:'policy-0'});
  access.resize(home,40);
  assert.equal(run({op:'list'}).total,200);
  run({...add,id:first.id,rev:first.rev,text:'SQLite migration for billing.'});
  assert.equal(hints('sqlite migration billing')[0].id,first.id);
  assert.equal(cache.size,40);
  const rev=run({op:'get',id:first.id}).rev;
  run({op:'archive',id:first.id,rev});
  assert.throws(()=>run({op:'restore',id:first.id,rev}),/maximum/);
  access.resize(home,200);
  run({op:'restore',id:first.id,rev});
  assert.throws(()=>access.resize(home,201));
  assert.equal(run({op:'list'}).total,200);
  put('policy-1','mode=production');
  put('policy-2','mode=staging');
  assert.deepEqual(hints('mode production'),[]);
  assert.deepEqual(hints('policy 199').map(x=>x.id),['policy-199']);
  put('policy-0','SQLite billing defaults.');
  // All candidates hit two terms; only one identifies the requested module.
  assert.deepEqual(hints('sqlite migration billing').map(x=>x.id),['policy-0']);
} finally { profile.cleanup(tmp); }
