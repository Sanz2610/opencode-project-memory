'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const notes=require('./skills/memo-recall/notes.cjs');
const access=require('./skills/memo-recall/access.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'memo-learning-'));
process.env.LOCALAPPDATA=tmp;
const tools=['pnpm','yarn','npm','bun','sqlite','postgresql','mysql','mariadb',
  'jest','vitest','mocha','pytest','prettier','biome'];
const scopes=['ci','frontend','backend','windows','linux'];
const alternatives=['yarn','npm','bun','pnpm','mysql','mysql','sqlite','sqlite',
  'vitest','jest','pytest','mocha','biome','prettier'];
let cases=0,invalid=0,wrongScope=0;
try {
  for(const [i,tool] of tools.entries()) for(const scope of scopes) {
    const root=path.join(tmp,tool+'-'+scope);
    fs.mkdirSync(root);
    const {home}=notes.inProject(root,{op:'where'});
    access.write(home,{version:1,manual:false,review:true,providers:['fixture'],learn:['fixture']});
    const cache=new Map();
    const find=q=>notes.inProject(root,{op:'find',mode:'hints',q},cache,'fixture').notes;
    const review=args=>notes.review(root,args);
    const capture=q=>notes.learn(root,'fixture',q,()=>true);
    const en=`From now on use ${tool} for ${scope}`;
    const vi=`Từ nay dùng ${tool} cho ${scope}`;
    for(const q of [en,vi]) {
      assert.ok(notes.canLearn(q));
      for(const bad of [`"${q}"`,`${q}?`,`Example: ${q}`,`Ví dụ: ${q}`,`${q} unless disabled`,
        `${q} nếu có thể`,`Do not ${q}`,`${q} lần này`,`${q} only today`,`${q}\nexcept staging`]) {
        assert.equal(capture(bad),undefined,bad);
        invalid++;
      }
    }
    assert.equal(review({op:'list'}).total,0);
    assert.equal(capture(cases%2?vi:en),'saved');
    assert.equal(capture(cases%2?en:vi),'skipped');
    const [{id,rev}]=review({op:'list'}).notes;
    assert.deepEqual(find(`${tool} ${scope}`),[]);
    review({op:'confirm',id,rev});
    assert.equal(find(`${tool} ${scope}`)[0]?.id,id);
    for(const other of scopes.filter(s=>s!==scope)) {
      assert.deepEqual(find(`${tool} ${other}`),[]);
      wrongScope++;
    }
    assert.deepEqual(find(`${alternatives[i]} ${scope}`),[]);
    const old=review({op:'get',id});
    assert.match(fs.readFileSync(path.join(home,id+'.md'),'utf8'),/ \| reviewed-format:1\n/);
    for(const sentence of [`${scope} now uses ${alternatives[i]} instead of ${tool}?`,
      `Ví dụ: ${scope} giờ chuyển sang ${alternatives[i]} thay cho ${tool}.`,
      `${scope} now uses ${alternatives[i]} instead of ${tool} only today`]) {
      assert.equal(capture(sentence),undefined);
      assert.equal(review({op:'get',id}).rev,old.rev);
    }
    const changedScope=scope==='ci'?'frontend':'ci';
    assert.throws(()=>review({op:'save',kind:'decision',id,rev:old.rev,
      text:`Always use ${tool} for ${changedScope}`}),/scope changed/);
    assert.equal(review({op:'get',id}).rev,old.rev);
    assert.equal(capture(`Từ nay dùng ${alternatives[i]} cho ${scope}`),'skipped');
    assert.deepEqual(find(`${tool} ${scope}`),[]);
    assert.equal(review({op:'get',id}).needsReview,true);
    assert.throws(()=>review({op:'confirm',id,rev:old.rev}),/revision/);
    const held=review({op:'get',id});
    review({op:'archive',id,rev:held.rev});
    review({op:'restore',id,rev:held.rev});
    assert.deepEqual(find(`${tool} ${scope}`),[]);
    cases++;
  }
  for(const [i,tool] of tools.entries()) for(const scope of scopes) {
    const id=`choice-${tool}-${scope}`,root=path.join(tmp,id);
    fs.mkdirSync(root);
    const {home}=notes.inProject(root,{op:'where'});
    access.write(home,{version:1,manual:false,review:true,providers:['fixture'],learn:['fixture']});
    const review=args=>notes.review(root,{...args,id});
    const cache=new Map();
    const hints=()=>notes.inProject(root,{op:'find',mode:'hints',q:`${tool} ${scope}`},cache,'fixture').notes;
    review({op:'save',kind:'decision',text:`This project uses ${tool} for ${scope}.`});
    const next=alternatives[i];
    const excluded=scope==='windows'?'linux':'windows';
    for(const ignored of [`Always use ${tool} for ${scope} except on ${excluded}?`,
      `Ví dụ: Từ nay dùng ${tool} cho ${scope} trừ ${excluded}.`,
      `Always use ${tool} for ${excluded} except on ${scope}.`,
      `Always use ${tool} for ${scope} except on ${excluded} today.`]) {
      notes.learn(root,'fixture',ignored,()=>true);
      assert.equal(hints()[0]?.id,id,ignored);
    }
    let lastHold;
    for(const q of [`${scope} đã chuyển từ ${tool} sang ${next} rồi ông.`,`${scope} switched from ${tool} to ${next}.`,
      `${scope} không còn dùng ${tool} nữa.`,`${scope} no longer uses ${tool}.`,`Always use ${next} for ${scope}`,
      `We stopped using ${tool} for ${scope}.`,`We no longer use ${tool} for ${scope}.`,
      `Ngừng dùng ${tool} cho ${scope} nhé.`,`Không còn dùng ${tool} cho ${scope} nữa.`,
      `For ${scope}, use ${next} instead of ${tool}.`,
      `Switch ${scope} from ${tool} to ${next}.`,`${scope} dùng ${next} thay vì ${tool}.`,
      `Always use ${tool} for ${scope} except on ${excluded}.`,
      `Từ nay dùng ${tool} cho ${scope}, trừ ${excluded}.`]) {
      assert.equal(hints()[0]?.id,id,q);
      const before=review({op:'get'});
      notes.learn(root,'fixture',q,()=>true);
      assert.deepEqual(hints(),[],q);
      assert.throws(()=>review({op:'confirm',rev:before.rev}),/revision/);
      const paused=review({op:'get'});
      assert.ok(paused.needsReview);
      if(lastHold) assert.throws(()=>review({op:'confirm',rev:lastHold}),/revision/);
      lastHold=paused.rev;
      review({op:'confirm',rev:paused.rev});
    }
  }
  console.log({cases,invalid,wrongScope});
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
