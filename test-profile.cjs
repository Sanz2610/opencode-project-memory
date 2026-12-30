'use strict';
// Test-only. Never installed with the plugin. One owned profile per process.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const marker='.memo-test-owner';
let owned;
function requireSafe(ok) { if(!ok) throw Error('Test profile isolation check failed.'); }
function paths(root,store) {
  return {HOME:root,USERPROFILE:root,LOCALAPPDATA:store,APPDATA:root,TEMP:root,TMP:root,TMPDIR:root,
    XDG_CONFIG_HOME:path.join(root,'.config'),XDG_DATA_HOME:path.join(root,'data'),
    XDG_CACHE_HOME:path.join(root,'cache'),XDG_STATE_HOME:path.join(root,'state'),XDG_RUNTIME_DIR:root,
    ...(process.platform==='win32'?{HOMEDRIVE:path.parse(root).root.slice(0,-1),HOMEPATH:root.slice(2)}:{})};
}
function verify(root,token) {
  requireSafe(typeof root==='string' && path.isAbsolute(root) && /^memo-fixture-[a-zA-Z0-9]+$/.test(path.basename(root)) &&
    typeof token==='string' && token.length===36 && fs.lstatSync(root).isDirectory() && fs.realpathSync(root)===root);
  const file=path.join(root,marker),s=fs.lstatSync(file);
  requireSafe(s.isFile() && s.nlink===1 && s.size===36 && fs.readFileSync(file,'utf8')===token);
}
function check(root,token,store=root) {
  verify(root,token);
  requireSafe(store===root || store===path.join(root,'store'));
  for(const [key,value] of Object.entries(paths(root,store))) requireSafe(process.env[key]===value);
  requireSafe(path.relative(root,os.homedir())==='' && path.relative(root,os.tmpdir())==='');
  requireSafe(process.env.MEMO_TEST_ROOT===root && process.env.MEMO_TEST_OWNER===token);
}
function create(separateStore=false) {
  requireSafe(!owned);
  const parent=fs.realpathSync(os.tmpdir());
  const root=fs.mkdtempSync(path.join(parent,'memo-fixture-'));
  const token=randomUUID(),store=separateStore?path.join(root,'store'):root;
  fs.writeFileSync(path.join(root,marker),token,{flag:'wx',mode:0o600});
  owned={root,token,store};
  for(const key of Object.keys(process.env)) if(/^(?:OPENCODE_|XDG_|NODE_OPTIONS$|NODE_PATH$|BUN_OPTIONS$)/i.test(key)) delete process.env[key];
  Object.assign(process.env,paths(root,store),{MEMO_TEST_ROOT:root,MEMO_TEST_OWNER:token});
  check(root,token,store);
  process.once('exit',()=>{if(owned) cleanup(root);});
  return root;
}
function worker() {
  requireSafe(!!process.send);
  check(process.env.MEMO_TEST_ROOT,process.env.MEMO_TEST_OWNER);
}
function cleanup(root) {
  requireSafe(owned && root===owned.root);
  verify(root,owned.token);
  const rel=path.relative(root,process.cwd());
  if(!/^(?:\.\.)(?:[\\/]|$)/.test(rel) && !path.isAbsolute(rel)) process.chdir(path.dirname(root));
  fs.rmSync(root,{recursive:true,force:true,maxRetries:12});
  owned=undefined;
}
function assertReady(){requireSafe(!!owned);check(owned.root,owned.token,owned.store);}
function env() {
  assertReady();
  const result={...paths(owned.root,owned.store),MEMO_TEST_ROOT:owned.root,MEMO_TEST_OWNER:owned.token};
  for(const key of ['SystemRoot','ComSpec','WINDIR','PATH','PATHEXT','SystemDrive','PROCESSOR_ARCHITECTURE','LANG']) {
    if(process.env[key]) result[key]=process.env[key];
  }
  return result;
}
function target(dir) {
  const root=process.env.MEMO_TEST_ROOT;
  check(root,process.env.MEMO_TEST_OWNER);
  const rel=path.relative(root,dir);
  requireSafe(rel && !path.isAbsolute(rel) && !/^\.\.(?:[\\/]|$)/.test(rel));
  let cursor=root;
  for(const part of rel.split(path.sep)) {
    cursor=path.join(cursor,part);
    const stat=fs.lstatSync(cursor,{throwIfNoEntry:false});
    if(!stat) break;
    requireSafe(stat.isDirectory() && path.relative(cursor,fs.realpathSync(cursor))==='');
  }
}
module.exports={create,cleanup,worker,assertReady,env,target};
// Use this entry point for ad hoc synthetic probes. stdin is a Node script.
if(require.main===module) {
  const root=create();
  try {
    const probe=fs.readFileSync(0,'utf8');
    requireSafe(!!probe.trim());
    const flag=process.allowedNodeEnvironmentFlags.has('--permission')?'--permission':'--experimental-permission';
    const child=require('node:child_process').spawnSync(process.execPath,[flag,`--allow-fs-read=${__dirname}`,`--allow-fs-read=${root}`,`--allow-fs-write=${root}`,'-'],{
      input:probe,cwd:root,env:{...env(),MEMO_TEST_SOURCE:__dirname},stdio:['pipe','inherit','inherit'],timeout:90000});
    if(child.error) throw child.error;
    process.exitCode=child.status??1;
  } finally {cleanup(root);}
}
