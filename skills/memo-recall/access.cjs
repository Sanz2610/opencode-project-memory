'use strict';
// Local operator control. Never accept grants via a note, prompt or project file.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const validID=id=>typeof id==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(id);
function valid(policy) {
  return policy && Object.keys(policy).every(k=>['version','providers','manual','learn','review','suggest','global','globalReview'].includes(k)) &&
    (policy.globalReview===undefined || typeof policy.globalReview==='boolean') &&
    policy.version===1 && typeof policy.manual==='boolean' &&
    (policy.review===undefined || typeof policy.review==='boolean') &&
    Array.isArray(policy.providers) && policy.providers.every(validID) &&
    [policy.learn,policy.suggest,policy.global].every(list=>list===undefined ||
      (Array.isArray(list) && list.every(id=>policy.providers.includes(id))));
}
function read(home) {
  try {
    for(const dir of [path.dirname(home),home]) if (!fs.lstatSync(dir).isDirectory()) return;
    const name=path.join(home,'access.json');
    const s=fs.lstatSync(name);
    if (!s.isFile() || s.nlink!==1 || s.size>4096) return;
    const policy=JSON.parse(fs.readFileSync(name,'utf8'));
    if (valid(policy)) return policy;
  } catch { /* absent, unreadable, malformed: deny */ }
}
function access(home,provider) {
  const policy=read(home);
  const auto=!!(validID(provider) && policy?.providers.includes(provider));
  return {manual:policy?.manual===true,review:policy?.review===true || policy?.manual===true,
    global:auto && !!policy.global?.includes(provider),globalReview:policy?.globalReview===true,
    auto,learn:auto && !!policy.learn?.includes(provider),suggest:auto && !!policy.suggest?.includes(provider)};
}
module.exports=access;
access.read=read;
access.validID=validID;
function replace(home,file,data) {
  fs.mkdirSync(home,{recursive:true});
  const dest=path.join(home,file);
  const s=fs.lstatSync(dest,{throwIfNoEntry:false});
  if (s && (!s.isFile() || s.nlink!==1)) throw Error('Unsafe settings file.');
  const temp=path.join(home,randomUUID()+'.tmp');
  fs.writeFileSync(temp,data,{flag:'wx',mode:0o600});
  try { fs.renameSync(temp,dest); } finally {fs.rmSync(temp,{force:true});}
}
access.write=function(home,policy,expected) {
  if (!valid(policy)) throw Error('Invalid policy.');
  const json=JSON.stringify(policy,null,2);
  if (json.length>4096) throw Error('Policy too large.');
  return require('./notes.cjs').locked(home,()=>{
    if (expected!==undefined && JSON.stringify(read(home)??null)!==JSON.stringify(expected))
      throw Error('Policy changed. Refresh and retry.');
    replace(home,'access.json',json);
  });
};
access.resize=function(home,count) {
  if (![40,100,200].includes(count)) throw Error('Expected 40, 100 or 200.');
  require('./notes.cjs').locked(home,()=>replace(home,'capacity.txt',String(count)));
};
if (require.main===module) {
  const [action,...args]=process.argv.slice(2);
  const notes=require('./notes.cjs');
  const {home,project}=notes.inProject(process.cwd(),{op:'where'});
  if (action==='status' && !args.length) {
    console.log({project,policy:read(home) || 'locked or invalid',capacity:notes.capacity(home)});
  } else if (action==='capacity' && args.length===1) {
    access.resize(home,Number(args[0]));
    console.log({project,capacity:notes.capacity(home)});
  } else {
    const providers=args.filter(x=>x!=='--manual');
    const policy={version:1,providers,manual:args.includes('--manual')};
    const json=JSON.stringify(policy,null,2);
    if (!valid(policy) || json.length>4096 ||
        !((action==='lock' && !args.length)||(action==='set' && args.length))) {
      throw Error('Usage: status | lock | capacity 40|100|200 | set [providerID ...] [--manual]');
    }
    access.write(home,policy);
    console.log({project,policy});
  }
}
