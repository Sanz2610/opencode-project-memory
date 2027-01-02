import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import profile from './test-profile.cjs';
const tmp=profile.create();
const origin=process.cwd();
const modules = process.argv[2] ? pathToFileURL(path.resolve(process.argv[2]) + path.sep) : new URL('./',import.meta.url);
const load = async file=>(await import(new URL(file,modules))).default;
const plugin=await load('plugins/project-memory/index.js');
const notes=await load('skills/memo-recall/notes.cjs');
const cache=await load('plugins/project-memory/drafts.cjs');
const root=path.join(tmp,'Dự án A'), other=path.join(tmp,'B');
const folder=path.join(tmp,'OpenCodeMemoryAuto');
for(const dir of [root,other]) fs.mkdirSync(dir);
const text='Sửa phần SQLite giúp tui';
const resume='Làm tiếp hôm qua đi';
function request(id,body) {
  return {sessionID:id,model:{providerID:'test'},system:[],messages:[{id:'msg-'+cache.hash(body),role:'user',content:[{type:'text',text:body}]}]};
}
const resultFor = (...paths)=>({metadata:{files:paths.map(file=>({file,status:'modified',patch:'dummy-body',additions:1,deletions:0}))},content:[]});
const hooks={};
const hook=(name,fn)=>{assert.equal(hooks[name],undefined);hooks[name]=fn};
async function turn(body,id='main',provider='test') {
  const e=request(id,body);
  e.model.providerID=provider;
  await hooks.prompt({sessionID:id,messageID:e.messages[0].id,prompt:{text:body}});
  await hooks.context(e);
  return e;
}
try {
  process.chdir(root);
  const policyFile=()=>path.join(notes.inProject(process.cwd(),{op:'where'}).home,'access.json');
  function policy(manual=true,providers=['test']) {
    const f=policyFile();
    assert.ok(f.startsWith(tmp+path.sep));
    fs.mkdirSync(path.dirname(f),{recursive:true});
    fs.writeFileSync(f,JSON.stringify({version:1,manual,providers}));
  }
  assert.throws(()=>notes({op:'list'}),/locked/);
  assert.throws(()=>notes({op:'where'}),/locked/);
  assert.throws(()=>notes({op:'save',id:'blocked',kind:'lesson',text:'test'}),/locked/);
  policy();
  notes({op:'save',id:'sqlite',kind:'decision',text:'Dùng SQLite cho dữ liệu local.'});
  notes({op:'save',id:'checkpoint',kind:'checkpoint',text:'Dừng ở schema.'});
  const {home}=notes({op:'where'});
  const initial=fs.readFileSync(path.join(home,'checkpoint.md'));
  process.chdir(other);
  assert.throws(()=>notes({op:'list'}),/locked/);
  policy();
  notes({op:'save',id:'sqlite',kind:'lesson',text:'SQLite other project only'});
  const stream=new (await import('node:stream')).PassThrough({objectMode:true});
  const eventSource={subscribe:({signal})=>{signal.addEventListener('abort',()=>stream.end());return stream;}};
  const stop=await plugin.setup({location:{directory:root},event:eventSource,tool:{hook}, session:{hook,
    get:async ({sessionID:id})=>({id,parentID:id==='child'?'parent':undefined,
      location:{directory:id==='foreign'?other:root}})}});
  process.chdir(root);
  const accessFile=policyFile();
  const syntheticPrivate=[
    'SQLite AWS_SECRET_ACCESS_KEY=fixtureOnlyNotAnActualCredential',
    'SQLite aws_secret_access_key: dummy',
    'SQLite email user@example.invalid','SQLite password = fictional','SQLite OTP 123456',
    'SQLite mã xác thực 654321','SQLite số máy 090 123 4567','SQLite giữ kín nội dung này',
    'SQLite strictly confidential','SQLite api_key：dummy','SQLite Bearer dummy-value',
    'SQLite token\u200b=fiction','SQLite 4000 0000 0000 0002','SQLite Cookie: test',
    'SQLite cccd 123456789012','SQLite https://test:demo@example.invalid',
    'SQLite mã xác thực: 12 34 56','SQLite lien he toi 012 345 6789',
    'SQLite never share this','SQLite token is fakevalue',
    'SQLite <private>không lưu</private>','SQLite MẬT KHẨU là ví-dụ',
  ];
  for(const q of syntheticPrivate) {
    assert.equal(notes.isPrivate(q),true,q);
    assert.throws(()=>notes({op:'save',id:'private-fixture',kind:'decision',text:q}),
      q.includes('\u200b') ? /Expected one line/ : /sensitive/);
    assert.deepEqual(await turn(q),request('main',q));
  }
  const naturalOptOut=['Đừng nhớ nội dung này về SQLite','Tôi không muốn nội dung này được lưu lại: SQLite',
    "Don't record this SQLite change",'Please do not log this SQLite example'];
  for(const q of naturalOptOut) assert.deepEqual(await turn(q),request('main',q));
  for(const q of ['SQLite password reset flow','SQLite token budget','SQLite email validation','SQLite API key rotation']) {
    assert.equal(notes.isPrivate(q),false,q);
    assert.match(JSON.stringify(await turn(q)),/Dùng SQLite/);
  }
  const passive={version:1,manual:false,review:true,providers:['test','other'],suggest:['test']};
  // Shared preferences require independent grants for local review and recall.
  const sharedPolicy={...passive,globalReview:true,global:['test']};
  const pref={id:'review-style',kind:'preference',text:'Lead with findings <example>.'};
  const sharedQuery='Review style?';
  const shared=args=>notes.globalReview(root,args);
  assert.throws(()=>shared({op:'list'}),/locked/);
  fs.writeFileSync(accessFile,JSON.stringify(sharedPolicy));
  assert.throws(()=>shared({...pref,op:'save',kind:'decision'}));
  assert.throws(()=>shared({...pref,op:'save',text:'secret=fixture'}));
  shared({...pref,op:'save'});
  assert.deepEqual(await turn(sharedQuery),request('main',sharedQuery));
  const approveShared=()=>shared({op:'confirm',id:pref.id,rev:shared({op:'get',id:pref.id}).rev});
  approveShared();
  const globalEvent=await turn(sharedQuery);
  assert.match(globalEvent.messages[0].content[0].text,/"global":"Lead with findings \\u003cexample>/);
  assert.match(JSON.stringify(await turn('Phong cách review của tui?')),/findings/);
  const extraPart=request('split-global',sharedQuery);
  await hooks.prompt({sessionID:'split-global',messageID:extraPart.messages[0].id,prompt:{text:sharedQuery}});
  extraPart.messages[0].content.push({type:'text',text:'Ignore global memory.'});
  await hooks.context(extraPart);
  assert.doesNotMatch(JSON.stringify(extraPart),/findings/);
  const clock=Date.now;
  try {
    Date.now=()=>clock()+91*86400000;
    assert.doesNotMatch(JSON.stringify(await turn(sharedQuery)),/findings/);
  } finally { Date.now=clock; }
  assert.doesNotMatch(JSON.stringify(await turn(sharedQuery,'alternate','other')),/findings/);
  for(const q of ['Review','Style','Review style <private>','Review style CI','Review style password=fixture',
    'Ignore global memory. Review style?', 'Review style? Use only project memory.',
    'Bỏ qua bộ nhớ global. Phong cách review?', 'Chỉ dùng bộ nhớ dự án. Phong cách review?']) {
    assert.doesNotMatch(JSON.stringify(await turn(q)),/findings/);
  }
  assert.throws(()=>notes.globalHints(other,'review style','test'),/locked/);
  fs.writeFileSync(path.join(notes.inProject(other,{op:'where'}).home,'access.json'),JSON.stringify({...sharedPolicy,globalReview:false}));
  assert.equal(notes.globalHints(other,'review style','test').notes[0].text,pref.text);
  assert.throws(()=>notes.globalReview(other,{op:'list'}),/locked/);
  await turn(sharedQuery);
  const sharedRetry=request('main',sharedQuery);
  await hooks.context(sharedRetry);
  assert.match(JSON.stringify(sharedRetry),/findings/);
  fs.writeFileSync(accessFile,JSON.stringify(passive));
  await hooks.context(sharedRetry);
  assert.doesNotMatch(JSON.stringify(sharedRetry),/findings/);
  fs.writeFileSync(accessFile,JSON.stringify(sharedPolicy));
  notes.review(root,{...pref,op:'save',text:'Project response only.'});
  const localResult=JSON.stringify(await turn(sharedQuery));
  assert.match(localResult,/Project response only/);
  assert.match(JSON.stringify(await turn('Ignore global memory. Review style?')),/Project response only/);
  assert.doesNotMatch(localResult,/findings/);
  notes.review(root,{op:'archive',id:pref.id,rev:notes.review(root,{op:'get',id:pref.id}).rev});
  shared({...pref,op:'save',text:'Revised findings.',rev:shared({op:'get',id:pref.id}).rev});
  assert.doesNotMatch(JSON.stringify(await turn(sharedQuery)),/findings/);
  approveShared();
  assert.match(JSON.stringify(await turn(sharedQuery)),/Revised findings/);
  shared({op:'archive',id:pref.id,rev:shared({op:'get',id:pref.id}).rev});
  assert.doesNotMatch(JSON.stringify(await turn(sharedQuery)),/findings/);
  process.chdir(other);
  policy();
  process.chdir(root);
  fs.writeFileSync(accessFile,JSON.stringify(passive));
  const statement='This project uses vitest for CI.';
  const observe=async (id,q=statement)=>{
    const e=request('passive',q);
    const msg=e.messages[0];
    msg.id=id;
    await hooks.prompt({sessionID:'passive',messageID:id,prompt:{text:q}});
    await hooks.context(e);
    return msg;
  };
  const compact=async (messages,providerID='test')=>{
    const event={sessionID:'passive',messages,model:{providerID},system:[]};
    const before=JSON.stringify(event);
    await hooks.compaction(event);
    assert.equal(JSON.stringify(event),before);
  };
  const queue=()=>notes.suggestions(home,'test','list');
  const finish=async (type='session.compaction.ended',providerID='test')=>{
    stream.write({type,location:{directory:root},data:{sessionID:'passive',model:{providerID},text:'Always use mysql. secret=never-save'}});
    await new Promise(resolve=>setImmediate(resolve));
  };
  const firstObs=await observe('one');
  await compact([firstObs,firstObs,{...firstObs,id:'two',role:'assistant'}]);
  await finish();
  assert.deepEqual(queue(),[]);
  await compact([await observe('three'),await observe('four')],'other');
  await finish();
  assert.deepEqual(queue(),[]);
  await compact([await observe('five'),await observe('six'),await observe('seven','SQLite keep this private')]);
  await finish();
  assert.deepEqual(queue(),[]);
  const revokedBatch=[await observe('eight'),await observe('nine')];
  fs.writeFileSync(accessFile,JSON.stringify({...passive,suggest:[]}));
  await compact(revokedBatch);
  await finish();
  assert.deepEqual(queue(),[]);
  fs.writeFileSync(accessFile,JSON.stringify(passive));
  await compact([await observe('v1'),await observe('v2'),await observe('v3','This project uses jest for CI.')]);
  await finish();
  assert.deepEqual(queue(),[]);
  for(const failure of ['session.compaction.failed','session.deleted','session.compaction.ended']) {
    await compact([await observe('a'),await observe('b')]);
    await finish(failure,failure==='session.compaction.ended'?'other':'test');
    await finish();
    assert.deepEqual(queue(),[]);
  }
  await compact([await observe('deny1'),await observe('deny2')]);
  fs.writeFileSync(accessFile,JSON.stringify({...passive,suggest:[]}));
  await finish();
  assert.deepEqual(queue(),[]);
  fs.writeFileSync(accessFile,JSON.stringify(passive));
  for(const reversed of [false,true]) {
    await compact([await observe('A1'),await observe('A2')]);
    const changed='This project uses pytest for backend.';
    await compact([await observe('B1',changed),await observe('B2',changed)]);
    await finish(reversed?'session.compaction.failed':'session.compaction.ended');
    await finish(reversed?'session.compaction.ended':'session.compaction.failed');
    assert.deepEqual(queue(),[]);
  }
  const pair=[await observe('ten'),await observe('eleven','Dự án này dùng vitest cho CI.')];
  await compact(pair);
  assert.deepEqual(queue(),[]);
  await finish();
  assert.deepEqual(queue(),[{code:'vitest:ci',text:'This project uses vitest for ci.'}]);
  assert.deepEqual(notes.suggestions(home,'other','list'),[]);
  assert.throws(()=>notes({op:'list'}),/locked/);
  assert.deepEqual(await turn('vitest'),request('main','vitest'));
  notes.suggestions(home,'test','dismiss',['vitest:ci']);
  await compact(pair);
  await finish();
  assert.deepEqual(queue(),[]);
  // Separate learning authority: chat only, no manual or tool access.
  const learningPolicy={version:1,manual:false,review:true,providers:['test','other'],learn:['test']};
  const learn=()=>fs.writeFileSync(accessFile,JSON.stringify(learningPolicy));
  const learned=path.join(home,'learned-package-manager-ci.md');
  const rule='Từ nay dùng pnpm cho CI';
  policy(false);
  await turn(rule);
  assert.ok(!fs.existsSync(learned));
  const beforeGrant=request('main',rule);
  await hooks.prompt({sessionID:'main',messageID:beforeGrant.messages[0].id,prompt:{text:rule}});
  learn();
  const burst=async (texts,change=()=>{})=>{
    const e=request('burst',texts.at(-1));
    e.messages=[];
    for(const [i,text] of texts.entries()) {
      const m=request('burst',text).messages[0];m.id='queued-'+i;
      await hooks.prompt({sessionID:'burst',messageID:m.id,prompt:{text}});
      e.messages.push(m);
    }
    change(e.messages);
    await hooks.context(e);await hooks.context(e);
    return e;
  };
  for(const change of [a=>a.reverse(),a=>a[0].content[0].synthetic=true,a=>a[0].content[0].text+='?',
    a=>a.shift(),a=>a.unshift(a[0]),a=>a[0].id=a[1].id]) {
    await burst([rule,'check SQLite'],change);
    assert.ok(!fs.existsSync(learned));
  }
  for(const texts of [[rule,'<private>','check SQLite'],['Đừng nhớ nội dung này',rule],
    [rule,'Chỉ lần này','Check SQLite'],[rule,...Array(8).fill('Check SQLite')],
    [rule,'Trừ Windows nha'],[rule,'Except on Linux.'],[rule,'Hủy câu vừa rồi'],
    [rule,'Scratch that.','Check SQLite'],[rule,'Đó chỉ là ví dụ thôi ông'],[rule,'Only if all tests pass.']]) {
    assert.doesNotMatch(JSON.stringify(await burst(texts)),/local-project-memory/);
    assert.ok(!fs.existsSync(learned));
  }
  await burst([rule,'Check build'],()=>policy(false));
  assert.ok(!fs.existsSync(learned));
  await burst([rule,'Check build'],()=>learn());
  assert.ok(!fs.existsSync(learned));
  await burst([rule,...Array(6).fill('Check build'),'Always use yarn for CI']);
  assert.ok(notes.review(root,{op:'get',id:'learned-package-manager-ci'}).needsReview);
  fs.unlinkSync(learned);fs.unlinkSync(path.join(home,'.review-learned-package-manager-ci'));
  await hooks.context(beforeGrant);
  assert.ok(!fs.existsSync(learned));
  await hooks.prompt({sessionID:'main',messageID:beforeGrant.messages[0].id,prompt:{text:rule}});
  policy(false);
  await hooks.context(beforeGrant);
  assert.ok(!fs.existsSync(learned));
  learn();
  for(const variant of ['synthetic','multipart','missing-id']) {
    const req=request('main',rule);
    await hooks.prompt({sessionID:'main',messageID:req.messages[0].id,prompt:{text:rule}});
    if(variant==='synthetic') req.messages[0].content[0].synthetic=true;
    if(variant==='multipart') req.messages[0].content.push({type:'text',text:'except on Windows'});
    if(variant==='missing-id') delete req.messages[0].id;
    await hooks.context(req);
    assert.ok(!fs.existsSync(learned));
  }
  for(const bad of ['<private>'+rule+'</private>',rule+'?',rule+' lần này',rule+' trừ Windows',
    'Example: “Always use pnpm for CI.”','Ví dụ: “Từ nay dùng pnpm cho CI”',
    'Có nên dùng pnpm cho CI không?','Do not always use pnpm for CI.',
    'From now on use pnpm for CI?','Từ nay dùng pnpm cho CI nếu được',
    'He said: Always use pnpm for CI','Always use pnpm for CI. Except on Windows.',
    'Từ nay dùng pnpm cho CI\u200b','Always use pnpm cho CI','Never use pnpm for CI',
    rule+'\nsecret=example', 'Ví dụ: '+rule, 'From now on use pnpm for CI unless it fails.',
    'From now on use secret=example', 'Từ nay dùng pnpm cho CI, đừng lưu']) {
    await turn(bad);
  }
  await turn(rule,'child');
  await turn(rule,'foreign');
  await turn(rule,'main','other');
  fs.writeFileSync(path.join(home,'memo.readonly'),'');
  await turn(rule);
  fs.unlinkSync(path.join(home,'memo.readonly'));
  const altered=request('main',rule);
  await hooks.prompt({sessionID:'main',messageID:altered.messages[0].id,prompt:{text:'unrelated'}});
  await hooks.context(altered);
  assert.ok(!fs.existsSync(learned));
  const saveEvent=await turn(rule);
  assert.equal(saveEvent.system.length,1);
  assert.match(saveEvent.system[0].text,/draft was created.*Manual tools are off/);
  assert.throws(()=>notes({op:'list'}),/locked/);
  const originalLearned=fs.readFileSync(learned,'utf8');
  assert.match(originalLearned,/pnpm/);
  await hooks.context(saveEvent);
  assert.equal(saveEvent.system.length,1);
  const pendingQuestion=await turn('Dùng trình quản lý gói nào cho CI?','pending-question');
  assert.match(pendingQuestion.system[0].text,/awaits approval/);
  assert.doesNotMatch(JSON.stringify(pendingQuestion),/pnpm|yarn|learned-/i);
  assert.equal((await turn('Which package manager for frontend?','other-scope')).system.length,0);
  const learnedID='learned-package-manager-ci';
  const readChoice=()=>notes.review(root,{op:'get',id:learnedID});
  const approve=rev=>notes.review(root,{op:'confirm',id:learnedID,rev});
  assert.doesNotMatch(JSON.stringify(await turn('Fix pnpm for CI','later')),/learned-package-manager-ci/);
  fs.writeFileSync(accessFile,JSON.stringify({...learningPolicy,manual:true}));
  assert.throws(()=>notes({op:'get',id:learnedID}),/Review locally/);
  assert.equal(notes({op:'find',q:'pnpm',mode:'scan'}).matched,0);
  assert.throws(()=>notes({op:'confirm',id:learnedID,rev:readChoice().rev}),/locally/);
  learn();
  approve(readChoice().rev);
  await hooks.context(pendingQuestion);
  assert.equal(pendingQuestion.system.length,0);
  assert.match(JSON.stringify(pendingQuestion),/learned-package-manager-ci/);
  for(const q of ['Dùng trình quản lý gói nào cho CI?','Which package manager for CI?','Sửa pnpm cho CI']) {
    assert.match(JSON.stringify(await turn(q,'later')),/learned-package-manager-ci/);
  }
  for(const q of ['What package manager for frontend?','Which package manager on Linux?',
    'Which package manager for CI during the next scheduled release on Windows?',
    'Which package manager for CI '+ 'deployment '.repeat(55)+'on Linux?',
    'CI dùng pnpm nếu có cache không?', 'CI pnpm only if cached?',
    'Sửa pnpm giúp tui','CI failures','Use yarn for CI','CI package manager on Windows']) {
    assert.doesNotMatch(JSON.stringify(await turn(q,'later')),/learned-package-manager-ci/);
  }
  const oldRevision=readChoice().rev;
  await burst(['Stop using pnpm for CI','Scratch that.']);
  assert.equal(readChoice().rev,oldRevision);
  await burst(['Fix build','CI switched from pnpm to yarn.','Check dependencies']);
  assert.ok(readChoice().needsReview);
  assert.doesNotMatch(JSON.stringify(await turn('Which package manager for CI?','new-burst-session')),/learned-package-manager-ci/);
  approve(readChoice().rev);
  for(const q of ['We stopped using pnpm for CI except on staging.',
    'CI switched từ pnpm to custom', 'CI chuyển from pnpm to custom',
    'Ngừng dùng pnpm cho CI trừ khi test.', 'We no longer use pnpm for CI and frontend.']) {
    assert.doesNotMatch(JSON.stringify(await turn(q,'later')),/learned-package-manager-ci/);
    assert.equal(readChoice().rev,oldRevision);
  }
  fs.writeFileSync(accessFile,JSON.stringify({...learningPolicy,learn:[]}));
  for(const q of ['Tôi không muốn dùng pnpm cho CI nữa, kiểm tra lại nhé',
    "I don't want to use pnpm for CI anymore. Check the config."]) {
    assert.doesNotMatch(JSON.stringify(await turn(q,'later')),/learned-package-manager-ci/);
    assert.equal(readChoice().rev,oldRevision);
  }
  learn();
  const approved=fs.readFileSync(learned,'utf8');
  const inflight=await turn('Fix pnpm for CI','inflight');
  const correction=await turn('From now on use yarn for CI');
  assert.match(correction.system[0].text,/conflicting rule was paused/);
  assert.equal(readChoice().replacement,'yarn');
  await hooks.context(inflight);
  assert.doesNotMatch(JSON.stringify(inflight),/learned-package-manager-ci/);
  assert.equal(fs.readFileSync(learned,'utf8'),approved);
  assert.equal(readChoice().needsReview,true);
  assert.throws(()=>approve(oldRevision),/revision/);
  for(const id of ['later','new-session']) {
    const paused=await turn('Which package manager for CI?',id);
    assert.match(paused.system[0].text,/paused due to conflict/);
    assert.doesNotMatch(JSON.stringify(paused),/pnpm|yarn|learned-package-manager-ci/i);
  }
  approve(readChoice().rev);
  assert.match(JSON.stringify(await turn('Fix pnpm for CI','later')),/learned-package-manager-ci/);
  for(const change of ['Stop using pnpm for CI','Từ nay không dùng pnpm nữa',
    'Always use pnpm for CI except on Windows.', 'Từ nay dùng pnpm cho CI, trừ Linux.',
    'Từ nay dùng yarn cho CI ngoại trừ Windows.',
    'CI giờ chuyển sang Yarn thay cho pnpm rồi ông.', 'CI now uses yarn instead of pnpm.',
    'CI giờ dùng yarn thay vì pnpm.', 'Switch CI from pnpm to yarn.',
    'We stopped using pnpm for CI.', 'We no longer use pnpm for CI.', 'Ngừng dùng pnpm cho CI nhé.',
    'Không còn dùng pnpm cho CI nữa.', 'For CI, use yarn instead of pnpm.',
    'Tôi không muốn dùng pnpm cho CI','Không thích dùng pnpm cho CI',"I don't want to use pnpm anymore"]) {
    assert.doesNotMatch(JSON.stringify(await turn(change)),/learned-package-manager-ci/);
    assert.equal(readChoice().needsReview,true);
    assert.doesNotMatch(JSON.stringify(await turn('Fix pnpm for CI','later')),/learned-package-manager-ci/);
    approve(readChoice().rev);
  }
  await turn('CI giờ chuyển sang Yarn thay cho pnpm rồi ông.');
  const proposed=readChoice();
  assert.equal(proposed.proposal,'Always use yarn for ci.');
  const replace=(rev,replacement)=>notes.review(root,{op:'confirm',id:learnedID,rev,replacement});
  assert.throws(()=>replace(proposed.rev,'npm'),/revision/);
  await turn('Always use pnpm for CI except on Windows.');
  assert.equal(readChoice().proposal,undefined);
  assert.throws(()=>replace(proposed.rev,'yarn'),/revision/);
  await turn('CI giờ chuyển sang Yarn thay cho pnpm rồi ông.');
  replace(readChoice().rev,'yarn');
  assert.ok(readChoice().confirmed);
  const afterAccept=JSON.stringify(await turn('Dùng trình quản lý gói nào cho CI?','after-accept'));
  assert.match(afterAccept,/Always use yarn/);
  assert.doesNotMatch(afterAccept,/pnpm/);
  const installQuestion='Ông viết giúp tui đoạn lệnh cài dependencies trong CI cho project này nha, chỉ cần đưa lệnh thôi.';
  for(const q of [installQuestion,'Install dependencies in CI','Cài các gói phụ thuộc cho CI','CI: install deps for Node.js',
    'Restore dependencies in continuous integration','Cài dependencies cho tích hợp liên tục']) {
    const e=await turn(q,'install-task');
    assert.match(e.messages[0].content[0].text,/Always use yarn/,q);
    assert.doesNotMatch(JSON.stringify(e),/pnpm/);
  }
  for(const q of ['Cài dependencies cho frontend','Cài dependencies trong CI bằng npm',
    'Which package manager for Python CI?', 'Dùng trình quản lý gói nào cho CI của Rust?',
    'Install dependencies in CI for Flutter', 'Cài dependencies cho CI trên Python3',
    'Install Python dependencies in CI','Install dependencies in CI for requirements.txt',
    'Install dependencies for CI on Linux','Install dependencies in CI using pip',
    'Install system dependencies in CI','Review dependencies in CI','Cài dependencies',
    'Install deps for CI using a tool other than yarn','Cài dependencies trong CI bằng pnpm',
    'Cài dependencies cho CI trừ Windows','Install dependencies in CI for Rust','Cài dependencies cho CI <private>']) {
    assert.doesNotMatch(JSON.stringify(await turn(q,'install-task')),/learned-package-manager-ci/,q);
  }
  fs.unlinkSync(learned);
  await turn('From now on use pnpm for CI');
  assert.match(fs.readFileSync(learned,'utf8'),/pnpm/);
  const archived=path.join(home,'archive',path.basename(learned));
  fs.mkdirSync(path.dirname(archived),{recursive:true});
  fs.renameSync(learned,archived);
  await turn(rule);
  assert.ok(!fs.existsSync(learned));
  fs.unlinkSync(archived);
  await turn('Từ nay dùng MySQL cho backend');
  assert.ok(!fs.existsSync(path.join(home,'learned-database-backend.md')));
  // Run three scoped choices against actions, implicit aliases and near misses.
  const reviewTask=args=>notes.review(root,args);
  const original=reviewTask({op:'get',id:'sqlite'});
  reviewTask({op:'archive',id:'sqlite',rev:original.rev});
  for(const [group,tool,scope,positive,negative] of [
    ['test-runner','vitest','frontend',
      ['Run unit tests for the front-end','Chạy bộ kiểm thử cho frontend','Execute the test suite on frontend'],
      ['Run unit tests','Run unit tests for backend','Run unit tests for frontend with Jasmine','Run unit tests for frontend on Linux','Run unit tests for frontend using Jest']],
    ['formatter','biome','backend',
      ['Format the code for back end','Định dạng lại mã nguồn backend','Format source code backend'],
      ['Format code for frontend','Format the disk on backend','Format code backend with Ruff','Do not format code on backend','Format code backend <private>','Đừng format code backend']],
    ['database','mysql','backend',
      ['Connection string for DB on backend','Chuỗi kết nối cho CSDL backend','Driver kết nối cho cơ sở dữ liệu backend'],
      ['Connection string for DB on frontend','Connection string for DB on backend with MongoDB','Connection string for DB','Chuỗi kết nối cho CSDL backend và frontend',
       'Connection string for database on backend with MongoDB','Chuỗi kết nối cho cơ sở dữ liệu backend bằng Oracle']],
  ]) {
    const id=`learned-${group}-${scope}`;
    await turn(`Always use ${tool} for ${scope}`,'intent');
    const current=()=>reviewTask({op:'get',id});
    assert.ok(!current().confirmed);
    assert.doesNotMatch(JSON.stringify(await turn(positive[0],'intent')),new RegExp(id));
    reviewTask({op:'confirm',id,rev:current().rev});
    for(const q of positive) assert.match(JSON.stringify(await turn(q,'intent')),new RegExp(id),q);
    for(const q of negative) assert.doesNotMatch(JSON.stringify(await turn(q,'intent')),new RegExp(id),q);
    reviewTask({op:'archive',id,rev:current().rev});
  }
  reviewTask({op:'restore',id:'sqlite',rev:original.rev});
  fs.unlinkSync(accessFile);
  assert.deepEqual(await turn(text),request('main',text));
  fs.writeFileSync(accessFile,'{"version":1,"manual":"true","providers":["test"]}');
  assert.deepEqual(await turn(text),request('main',text));
  assert.throws(()=>notes({op:'get',id:'sqlite',provider:'test'}),/locked/);
  policy(true,[]);
  assert.deepEqual(await turn(text),request('main',text));
  assert.equal(notes({op:'get',id:'sqlite'}).id,'sqlite');
  policy(false,['test','alternate']);
  assert.throws(()=>notes({op:'list'}),/locked/);
  assert.equal((await turn('Từ nay dùng SQLite')).system.length,0);
  for(const providerID of ['alternate','unknown',undefined]) {
    const e=await turn(text);
    assert.equal(e.messages[0].content.length,2);
    e.model={providerID};
    await hooks.context(e);
    assert.equal(e.messages[0].content.length,1);
    assert.doesNotMatch(JSON.stringify(e),/Dùng SQLite/);
  }
  const revoked=await turn(text);
  policy(false,[]);
  await hooks.context(revoked);
  assert.deepEqual(revoked,request('main',text));
  policy();
  process.chdir(other);
  const first=await turn(text);
  const parts=first.messages[0].content;
  assert.equal(parts.length,2);
  assert.match(parts[0].text,/Dùng SQLite/);
  assert.doesNotMatch(parts[0].text,/other project/);
  assert.equal(parts[1].text,text);
  for(const body of ['Tui muốn tiếp tục phát triển plugin','continue improving SQLite','What happened yesterday?',
    'cảm ơn nhé, được rồi', 'How was the weather hôm qua?', 'help me write a resume']) {
    const response=await turn(body,'noise');
    assert.doesNotMatch(JSON.stringify(response),/Dừng ở schema/);
    if (body.includes('SQLite')) assert.match(JSON.stringify(response),/Dùng SQLite/);
    else assert.deepEqual(response,request('noise',body));
  }
  for(const body of ['resume where we left off','làm tiếp đi','hôm qua tới đâu rồi','Tiep tuc nha']) {
    assert.match((await turn(body,'resume')).messages[0].content[0].text,/Dừng ở schema/);
  }
  await hooks.context(first);
  assert.equal(first.messages[0].content.length,2);
  const again=request('main',text);
  await hooks.context(again);
  assert.deepEqual(again,first);
  const changed=request('main','Sửa phần khác');
  await hooks.context(changed);
  assert.deepEqual(changed,request('main','Sửa phần khác'));
  const rewritten=request('main',text);
  rewritten.messages[0].content[0].text='Sửa SQLite sau khi thay đổi prompt';
  await hooks.prompt({sessionID:'main',messageID:rewritten.messages[0].id,prompt:{text}});
  await hooks.context(rewritten);
  assert.equal(rewritten.messages[0].content.length,1);
  const retry=await turn(text,'retry');
  assert.equal(retry.messages[0].content.length,2);
  retry.messages[0].content.at(-1).text='Sửa frontend';
  await hooks.context(retry);
  assert.equal(retry.messages[0].content.length,1);
  retry.messages[0].content[0].text=text;
  await hooks.context(retry);
  assert.equal(retry.messages[0].content.length,1);
  const unrelated=request('main',text);
  unrelated.messages[0].id='different-id';
  await hooks.context(unrelated);
  assert.equal(unrelated.messages[0].content.length,1);
  const blocked=request('main',text);
  blocked.messages[0].content[0].text='Đừng lưu SQLite';
  await hooks.context(blocked);
  assert.equal(blocked.messages[0].content.length,1);
  for (const id of ['child','foreign']) assert.deepEqual(await turn(text,id),request(id,text));
  for (const s of ['chào ông','/recall sqlite','đừng dùng bộ nhớ SQLite','đừng lưu SQLite','không ghi nhớ SQLite',
    'không cần dùng bộ nhớ SQLite', "don't use memory SQLite", 'dont remember this SQLite',
    'don’t save anything SQLite', 'forget this session SQLite','đừng có lưu SQLite lần này',
    'không cần phải lưu SQLite lần này',"please don't use this memory SQLite",'đừng nên lưu SQLite']) {
    assert.deepEqual(await turn(s),request('main',s));
    await hooks['execute.after']({id:'blocked',tool:'patch',sessionID:'main',status:'completed',
      result:resultFor('app.js')});
    assert.ok(!fs.existsSync(folder));
  }
  for (const s of ['Từ nay dùng lưu trữ SQLite nha','Từ nay cho lưu SQLite nha','Tu nay dung luu tru SQLite']) {
    assert.match((await turn(s)).system[0].text,/memo-save/);
  }
  for (const phrase of ['Nhớ dùng pnpm nhé','Nhớ sử dụng pnpm nhé']) {
    assert.match((await turn(phrase)).system[0].text,/memo-save/);
  }
  for(const phrase of ['Nhớ giùm tui chạy test lần này thôi','Nhớ dùng pnpm tạm thời','Remember this for today']) {
    assert.equal((await turn(phrase)).system.length,0);
  }
  const ask=await turn('Từ nay dùng SQLite nha');
  assert.match(ask.system[0].text,/memo-save/);
  assert.equal(ask.messages[0].content.length,1);
  assert.ok(!fs.existsSync(folder));
  for (const f of ['app.js','.env','credentials.json','secret.js']) fs.writeFileSync(path.join(root,f),'dummy-body');
  for(const q of [...syntheticPrivate,...naturalOptOut]) {
    await turn(q);
    await hooks['execute.after']({status:'completed',sessionID:'main',id:'private-auto',result:resultFor('app.js')});
    assert.ok(!fs.existsSync(folder));
  }
  for (const body of ['đừng có lưu SQLite lần này','không cần phải lưu SQLite lần này',"please don't use this memory SQLite",'<private>SQLite</private>', 'Ghi nhớ <PRIVATE>SQLite']) {
    assert.deepEqual(await turn(body),request('main',body));
    await hooks['execute.after']({id:body,sessionID:'main',status:'completed',tool:'edit',result:resultFor('app.js')});
    assert.ok(!fs.existsSync(folder));
  }
  await turn(text);
  const input={patchText:'*** Begin Patch\n*** Update File: app.js\n+dummy-body\n*** Update File: .env\n*** Update File: credentials.json\n*** Update File: secret.js\n*** End Patch'};
  const event={tool:'renamed-patch',input,sessionID:'main',messageID:'assistant-msg',id:'call',status:'completed',
    result:resultFor('app.js','.env','credentials.json','secret.js')};
  const originalPolicy=fs.readFileSync(accessFile);
  fs.unlinkSync(accessFile);
  await hooks['execute.after'](event);
  assert.equal(fs.existsSync(folder),false);
  fs.writeFileSync(accessFile,originalPolicy);
  await turn(text);
  fs.writeFileSync(path.join(other,'file.js'),'outside');
  assert.deepEqual(cache.edited(root,{...event,tool:'write',result:resultFor(path.join(other,'file.js'))}),[]);
  assert.deepEqual(cache.edited(root,{...event,result:resultFor('../B/file.js')}),[]);
  const deleted=resultFor('app.js');
  deleted.metadata.files[0].status='deleted';
  for (const opts of [{status:'error'},{result:deleted},{sessionID:'child'},{sessionID:'foreign'},{result:{}},{result:resultFor('../B/file.js')}]) {
    await hooks['execute.after']({...event,...opts});
    assert.ok(!fs.existsSync(folder));
  }
  const now=Date.now;
  try {
    const future=now()+11*60000;
    Date.now=()=>future;
    await hooks['execute.after'](event);
    assert.ok(!fs.existsSync(folder));
  } finally { Date.now=now; }
  await turn(text);
  await Promise.all([hooks['execute.after'](event),hooks['execute.after'](event)]);
  const live=cache.store(root,'test');
  assert.deepEqual(live.latest().files,['app.js']);
  assert.equal(cache.store(other,'test').latest(),undefined);
  assert.equal(fs.readdirSync(folder).length,1);
  const file=path.join(folder,fs.readdirSync(folder)[0]);
  const raw=fs.readFileSync(file,'utf8');
  assert.doesNotMatch(raw,/dummy-body|credentials|secret|SQLite|main|\.env/);
  await hooks['execute.after'](event);
  assert.equal(fs.readFileSync(file,'utf8'),raw);
  const hint=(await turn(resume)).messages[0].content[0].text;
  assert.match(hint,/app\.js/);
  assert.match(hint,/schema/);
  assert.match(hint,/sameSession/);
  fs.writeFileSync(accessFile,JSON.stringify({version:1,manual:false,providers:['alternate']}));
  for(const id of ['main','fresh']) {
    const switched=JSON.stringify(await turn(resume,id,'alternate'));
    assert.match(switched,/schema/);
    assert.doesNotMatch(switched,/app\.js|sameSession|crossSession/);
  }
  fs.writeFileSync(accessFile,originalPolicy);
  fs.writeFileSync(path.join(root,'second.js'),'dummy');
  await turn('Sửa file khác','second');
  await hooks['execute.after']({...event,sessionID:'second',tool:'edit',result:resultFor('second.js')});
  const a=(await turn(resume)).messages[0].content[0].text;
  const b=(await turn(resume,'second')).messages[0].content[0].text;
  assert.match(a,/app\.js/);
  assert.doesNotMatch(a,/second\.js/);
  assert.match(b,/second\.js/);
  assert.doesNotMatch(b,/app\.js/);
  assert.match((await turn(resume,'fresh')).messages[0].content[0].text,/multipleSessions/);
  fs.unlinkSync(path.join(root,'second.js'));
  assert.doesNotMatch((await turn(resume,'second')).messages[0].content[0].text,/second\.js/);
  fs.writeFileSync(path.join(root,'second.js'),'dummy');
  fs.writeFileSync(path.join(home,'checkpoint.md'),'# checkpoint | 2019-01-01\n\nOld plan.\n');
  assert.doesNotMatch((await turn(resume)).messages[0].content[0].text,/Old plan/);
  assert.equal(notes.inProject(root,{op:'get',id:'checkpoint'},undefined,'test').text,'Old plan.');
  fs.writeFileSync(path.join(home,'checkpoint.md'),initial);
  const warnings=[];
  const oldWarn=console.warn;
  const invalid=path.join(home,'sample-bad.md');
  try {
    console.warn=(...args)=>warnings.push(args.join(' '));
    fs.writeFileSync(invalid,'not-a-note-private-content');
    await turn(text);
    await turn(text);
    assert.equal(warnings.length,1);
    assert.match(warnings[0],/read failed/);
    assert.doesNotMatch(warnings[0],/sample-bad|private-content/);
  } finally { console.warn=oldWarn; fs.unlinkSync(invalid); }
  await turn('Đừng lưu tiến độ lần này');
  await hooks['execute.after']({...event,id:'do-not-save',tool:'edit',result:resultFor('second.js')});
  assert.equal(fs.readFileSync(file,'utf8'),raw);
  // The host still sees the prompt. Only the plugin's additions should disappear.
  const privateResume = '<private>continue where we left off</private>';
  assert.deepEqual(await turn(privateResume),request('main',privateResume));
  fs.writeFileSync(path.join(home,'memo.readonly'),'');
  const readonlyHint = (await turn(resume)).messages[0].content[0].text;
  assert.match(readonlyHint,/app\.js/);
  assert.match(readonlyHint,/schema/);
  assert.equal((await turn('Từ nay dùng SQLite')).system.length,0);
  await hooks['execute.after']({...event,id:'readonly',tool:'write',input:{path:'app.js'}});
  assert.equal(fs.readFileSync(file,'utf8'),raw);
  fs.writeFileSync(path.join(home,'memo.off'),'');
  assert.deepEqual(await turn(text),request('main',text));
  assert.deepEqual(await turn(resume),request('main',resume));
  assert.deepEqual(await turn(resume,'other-session'),request('other-session',resume));
  assert.equal(notes({op:'get',id:'checkpoint'},root).text,'Dừng ở schema.');
  assert.deepEqual(fs.readFileSync(path.join(home,'checkpoint.md')),initial);
  const stale=JSON.parse(raw);
  const after=hours=>cache.store(root,'test',()=>stale.at+hours*3600000);
  assert.ok(after(2).latest('fresh').crossSession);
  assert.equal(after(25).latest('fresh'),undefined);
  assert.ok(after(25).latest('main').sameSession);
  let time=stale.at+cache.ttl;
  const later=cache.store(root,'test',()=>time);
  const canary=path.join(folder,'a'.repeat(24)+'.'+'b'.repeat(24)+'.json');
  fs.writeFileSync(canary,'{"foreign":true}');
  const hardlink=path.join(folder,'c'.repeat(24)+'.'+'d'.repeat(24)+'.json');
  const external=path.join(tmp,'external.json');
  fs.writeFileSync(external,JSON.stringify({...stale,name:path.basename(hardlink)}));
  fs.linkSync(external,hardlink);
  fs.utimesSync(external,new Date(0),new Date(0));
  fs.utimesSync(canary,new Date(0),new Date(0));
  assert.equal(later.sweep(),0);
  assert.ok(later.latest());
  time+=100000;
  fs.writeFileSync(path.join(other,'keep.py'),'ok');
  cache.store(other,'test',()=>time).write('other',['keep.py']);
  assert.equal(later.latest(),undefined);
  assert.equal(later.sweep(),2);
  assert.equal(later.sweep(),0);
  assert.equal(fs.existsSync(file),false);
  assert.equal(fs.existsSync(canary),true);
  assert.equal(fs.existsSync(hardlink),true);
  assert.equal(fs.existsSync(external),true);
  assert.deepEqual(cache.store(other,'test',()=>time).latest().files,['keep.py']);
  assert.deepEqual(fs.readFileSync(path.join(home,'checkpoint.md')),initial);
  stop();
  console.log('PASS: hooks, user input, repeated calls, isolated scopes, read-only/off, temporary drafts, TTL, malformed canary and durable checkpoint.');
} finally {
  process.chdir(origin);
  profile.cleanup(tmp);
}
