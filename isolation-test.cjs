'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const profile=require('./test-profile.cjs');
const root=profile.create();
try {
  const canary=path.join(root,'untouched');
  fs.mkdirSync(canary);
  const file=path.join(canary,'access.json');
  fs.writeFileSync(file,'untouched');
  const env=profile.env();
  for(const key of ['LOCALAPPDATA','APPDATA','HOME','USERPROFILE','XDG_CONFIG_HOME','MEMO_TEST_OWNER']) {
    try {
      process.env[key]=canary;
      assert.throws(()=>profile.env(),/isolation/);
    } finally { process.env[key]=env[key]; }
  }
  const install=require('./install.cjs');
  assert.throws(()=>install(root+'-other'),/isolation/);
  assert.throws(()=>profile.cleanup(canary),/isolation/);
  const link=path.join(root,'junction');
  fs.symlinkSync(canary,link,'junction');
  assert.throws(()=>install(path.join(link,'install')),/isolation/);
  fs.unlinkSync(link);
  const run=(script,args=[],input='')=>spawnSync(process.execPath,[path.join(__dirname,script),...args],{
    env:{...env,OPENCODE_CONFIG:file,PRIVATE_TEST_VALUE:'unrelated'},cwd:root,encoding:'utf8',input,timeout:20000});
  assert.match(run('install.cjs').stderr,/disabled in test profiles/);
  assert.match(run('race.cjs',['worker']).stderr,/isolation/);
  const result=run('test-profile.cjs',[],`
    const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
    assert.equal(process.env.OPENCODE_CONFIG,undefined);
    assert.equal(process.env.PRIVATE_TEST_VALUE,undefined);
    const notes=require(path.join(process.env.MEMO_TEST_SOURCE,'skills/memo-recall/notes.cjs'));
    const {home}=notes.inProject(process.cwd(),{op:'where'});
    assert.equal(path.dirname(home),path.join(process.cwd(),'OpenCodeNotes'));
    fs.writeFileSync('owned','test');
    assert.throws(()=>fs.writeFileSync(${JSON.stringify(file)},'changed'),{code:'ERR_ACCESS_DENIED'});
    assert.throws(()=>fs.readFileSync(${JSON.stringify(file)}),{code:'ERR_ACCESS_DENIED'});
    console.log(process.cwd());`);
  assert.equal(result.status,0,result.stderr);
  assert.ok(result.stdout.trim() && !fs.existsSync(result.stdout.trim()));
  assert.equal(fs.readFileSync(file,'utf8'),'untouched');
  console.log('PASS: profile drift, worker and installer guards, junctions, child permissions and cleanup.');
} finally {profile.cleanup(root);}
