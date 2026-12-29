'use strict';
// Local operator control. Never accept grants via a note, prompt or project file.
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const validID=id=>typeof id==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(id);
function valid(policy) {
  return policy && Object.keys(policy).sort().join() === 'manual,providers,version' &&
    policy.version===1 && typeof policy.manual==='boolean' &&
    Array.isArray(policy.providers) && policy.providers.every(validID);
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
  return {manual:policy?.manual===true,auto:!!(validID(provider) && policy?.providers.includes(provider))};
}
module.exports=access;
if (require.main===module) {
  const [action,...args]=process.argv.slice(2);
  const {home,project}=require('./notes.cjs').inProject(process.cwd(),{op:'where'});
  if (action==='status' && !args.length) {
    console.log({project,policy:read(home) || 'locked or invalid'});
  } else {
    const providers=args.filter(x=>x!=='--manual');
    const policy={version:1,providers,manual:args.includes('--manual')};
    const json=JSON.stringify(policy,null,2);
    if (!valid(policy) || json.length>4096 ||
        !((action==='lock' && !args.length)||(action==='set' && args.length))) {
      throw Error('Usage: status | lock | set [providerID ...] [--manual]');
    }
    fs.mkdirSync(home,{recursive:true});
    const dest=path.join(home,'access.json');
    const s=fs.lstatSync(dest,{throwIfNoEntry:false});
    if (s && (!s.isFile() || s.nlink!==1)) throw Error('Unsafe policy file.');
    const temp=path.join(home,randomUUID()+'.tmp');
    fs.writeFileSync(temp,json,{flag:'wx',mode:0o600});
    try { fs.renameSync(temp,dest); } finally {fs.rmSync(temp,{force:true});}
    console.log({project,policy});
  }
}
