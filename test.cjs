'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const notes = require('./skills/memo-recall/notes.cjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'memo-test-'));
const original = process.cwd();
const storage = path.join(tmp, 'store');
try {
  process.env.LOCALAPPDATA = storage;
  const cwd = path.join(tmp, 'two projects');
  for (const name of ['Một', 'other']) fs.mkdirSync(path.join(cwd, name), {recursive:true});
  process.chdir(cwd);
  const call = args => notes({root:'Một', ...args});
  const save = (id, text, rev) => call({op:'save',id,kind:'lesson',text,rev});
  const get = id => call({op:'get',id});
  assert.equal(call({}).total, 0);
  assert.equal(fs.existsSync(storage), false);
  assert.throws(() => call({root:'..'}));
  assert.throws(() => call({root:'absent'}), /inaccessible/);
  delete process.env.LOCALAPPDATA;
  assert.throws(() => call({}), /LOCALAPPDATA/);
  process.env.LOCALAPPDATA = storage;
  for (const id of ['../abc','nul','a/b','x.y','CON','a b','checkpoint']) {
    assert.throws(() => save(id, 'test'));
  }
  for (const body of ['','\n','token=example','foo@example.com','password: test','x'.repeat(421),
    'CCCD 001208001234','SĐT 0912345678','mật khẩu là demo','password is demo',
    'https://intranet.corp/private','https://example.invalid/?signature=demo','Basic ZXhhbXBsZTpkZW1v']) {
    assert.throws(() => save('bad',body));
  }
  const first = save('build','Đóng gói bằng Node.');
  assert.equal(notes({}).total,0);
  assert.equal(call({root:'other'}).total,0);
  assert.equal(call({q:'dong goi'}).notes[0].id,'build');
  assert.equal(call({q:'missing'}).notes.length,0);
  assert.equal(get('build').text,'Đóng gói bằng Node.');
  assert.throws(() => save('build','different'));
  const second = save('build','Chạy test trước.',first.rev);
  assert.throws(()=>call({op:'archive',id:'build',rev:second.rev,quarantine:true}),/normal archive/);
  assert.throws(() => save('build','stale',first.rev));
  assert.throws(() => call({op:'archive',id:'build',rev:first.rev}));
  call({op:'archive',id:'build',rev:second.rev});
  assert.equal(call({}).total,0);
  assert.equal(call({op:'list',archived:true}).total,1);
  assert.throws(() => save('build','duplicate'));
  call({op:'restore',id:'build',rev:second.rev});
  assert.equal(get('build').text,'Chạy test trước.');
  const checkpoint = {op:'save',kind:'checkpoint',id:'checkpoint'};
  const cp = call({...checkpoint,text:'A'});
  call({...checkpoint,text:'B',rev:cp.rev});
  for(let i=0;i<38;i++) save('topic-'+i,'x'.repeat(420));
  assert.throws(() => save('overflow','extra'));
  const rows = call({});
  assert.equal(rows.notes[0].text,'B');
  assert.equal(rows.total,40);
  assert.equal(rows.notes.length,3);
  assert.equal(rows.preview,undefined);
  const hits = call({q:'topic'});
  assert.equal(hits.preview.length,5);
  assert.equal(hits.preview[0].id,call({q:'topic',page:2}).notes[0].id);
  assert.equal(hits.preview[0].snippet,'x'.repeat(64)+'…');
  const seen = new Set();
  let next = 1;
  do {
    const result = call({q:'topic',page:next});
    assert.equal(result.matched,38);
    for (const n of result.notes) {
      assert.ok(!seen.has(n.id));
      seen.add(n.id);
    }
    next = result.nextPage;
  } while (next);
  assert.equal(seen.size,38);
  assert.equal(call({q:'missing'}).matched,0);
  assert.equal(call({q:'missing'}).nextPage,null);
  assert.equal(call({q:'topic',page:99}).notes.length,0);
  assert.equal(call({page:2}).notes.some(n=>n.id==='checkpoint'),false);
  const page = call({op:'list',page:2});
  assert.equal(page.notes.length,8);
  assert.equal('text' in page.notes[0],false);
  const home = call({op:'where'}).home;
  fs.writeFileSync(path.join(home,'topic-0.md'),'corrupt');
  assert.equal(call({}).skipped,1);
  assert.throws(() => get('topic-0'));
  const issue = call({op:'list'}).issues[0];
  assert.equal(issue.id,'topic-0');
  assert.throws(()=>call({op:'archive',...issue}));
  assert.throws(()=>call({op:'archive',...issue,quarantine:true,rev:'wrong'}));
  call({op:'archive',...issue,quarantine:true});
  assert.equal(fs.readFileSync(path.join(home,'archive','topic-0.md'),'utf8'),'corrupt');
  assert.equal(call({}).total,39);
  const lock = path.join(home,'.writing');
  fs.mkdirSync(lock);
  const mark = pid=>path.join(lock,pid+'-'+require('node:crypto').randomUUID());
  const active = mark(process.pid);
  fs.writeFileSync(active,'');
  assert.throws(()=>save('new','new'),/busy/);
  fs.unlinkSync(active);
  assert.throws(()=>save('new','new'),/owner unknown/);
  const exited = require('node:child_process').spawnSync(process.execPath,['-e','']);
  assert.equal(exited.status,0);
  fs.writeFileSync(mark(exited.pid),'');
  save('new','new');
  assert.equal(fs.existsSync(lock),false);
  const add = (id,text)=>notes({op:'save',id,text,kind:'lesson'});
  add('aa','C++');
  add('bb','C#');
  add('cc','C');
  assert.deepEqual(notes({q:'C++'}).notes.map(n=>n.id),['aa']);
  assert.deepEqual(notes({q:'C#'}).notes.map(n=>n.id),['bb']);
  add('zz','deployment');
  assert.equal(notes({q:'deploy'}).prefixOnly,true);
  add('dd','deploy');
  assert.equal(notes({q:'deploy'}).matched,1);
  for (const id of ['one','two','three','four','five','six','seven','eight','nine','keyword']) {
    add(id,'x'.repeat(250)+' keyword cuối');
  }
  const result = notes({q:'keyword'});
  assert.equal(result.notes[0].id,'keyword');
  assert.ok(result.preview.every(v=>v.snippet.includes('keyword')));
  const scan = notes({q:'keyword',mode:'scan'});
  assert.equal(scan.notes.length,8);
  assert.equal(scan.preview,undefined);
  assert.equal(notes({q:'keyword',mode:'scan',page:scan.nextPage}).notes.length,2);
  assert.deepEqual(fs.readdirSync(path.join(cwd,'Một')),[]);
  console.log('PASS: isolated scope, validation, Vietnamese, search, revision conflicts, archive/restore, checkpoint, limits, malformed file.');
} finally {
  process.chdir(original);
  fs.rmSync(tmp,{recursive:true,force:true});
}
