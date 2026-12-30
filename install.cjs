'use strict';
// Install only the listed code. Never touch a vault, a provider config or credentials.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const files = [
  'skills/memo-recall/access.cjs','skills/memo-recall/notes.cjs','skills/memo-recall/cli.cjs',
  ...['memo-recall','memo-save','memo-review'].map(id=>`skills/${id}/SKILL.md`),
  ...['checkpoint','memo-review','recall','remember'].map(id=>`commands/${id}.md`),
  'skills/memo-recall/panel.cjs',
  'plugins/project-memory-panel/init.js','plugins/project-memory-panel/plugin.toml',
  ...['drafts.cjs','index.js','package.json'].map(f=>`plugins/project-memory/${f}`)
];
const stat = name=>fs.lstatSync(name,{throwIfNoEntry:false});
function install(target, action='install') {
  if(process.env.MEMO_TEST_ROOT || process.env.MEMO_TEST_OWNER) {
    if(require.main===module) throw Error('Installer CLI disabled in test profiles.');
    require('./test-profile.cjs').target(target);
  }
  if (!['install','check','update','uninstall'].includes(action)) throw Error('Expected install, check, update or uninstall');
  if (Number(process.versions.node.split('.')[0])<22) throw Error('Use Node.js 22 or newer.');
  if (!path.isAbsolute(target) || path.resolve(target)===__dirname) throw Error('Use a separate absolute installation directory.');
  const changes=[];
  const bad=[];
  for (const rel of files) {
    const src=path.join(__dirname,rel), dst=path.join(target,rel);
    for(const root of [target,__dirname]) {
      let dir=root;
      for (const part of [''].concat(rel.split('/').slice(0,-1))) {
        dir=path.join(dir,part);
        const st=stat(dir);
        if (st && (!st.isDirectory() || st.isSymbolicLink())) throw Error(`Unsafe directory: ${dir}`);
      }
    }
    if (!stat(src)?.isFile()) throw Error(`Missing distribution file: ${rel}`);
    const st=stat(dst);
    if (st && (!st.isFile() || st.nlink!==1)) throw Error(`Unsafe target: ${rel}`);
    const same=st && fs.readFileSync(src).equals(fs.readFileSync(dst));
    if ((st && !same && action!=='update') || (!st && action==='check')) bad.push(rel);
    if (action==='uninstall' ? same : !same) changes.push({src,dst,rel,exists:!!st});
  }
  if (bad.length) throw Error(`Missing or conflicting files: ${bad.join(', ')}. Inspect differences first.`);
  if (action==='check') return `Verified ${files.length} files`;
  const backup=path.join(target,'memory-backups',randomUUID());
  const completed=[];
  if (action==='uninstall') changes.reverse();
  try {
    for(const entry of changes) {
      const {src,dst,rel,exists}=entry;
      if (exists) {
        const b=path.join(backup,rel);
        if (stat(path.dirname(backup))?.isSymbolicLink()) throw Error('Linked backup folder');
        fs.mkdirSync(path.dirname(b),{recursive:true});
        fs.copyFileSync(dst,b,fs.constants.COPYFILE_EXCL);
      }
      fs.mkdirSync(path.dirname(dst),{recursive:true});
      if (action==='uninstall') fs.unlinkSync(dst);
      else {
        const tmp=dst+'.'+randomUUID()+'.tmp';
        try {
          fs.copyFileSync(src,tmp,fs.constants.COPYFILE_EXCL);
          if (exists) fs.renameSync(tmp,dst);
          else fs.copyFileSync(tmp,dst,fs.constants.COPYFILE_EXCL);
        } finally {fs.rmSync(tmp,{force:true});}
      }
      completed.push(entry);
    }
    if (action!=='uninstall') install(target,'check');
  } catch(err) {
    for(const {exists,dst,rel} of completed.reverse()) {
      if (exists) fs.copyFileSync(path.join(backup,rel),dst);
      else fs.rmSync(dst,{force:true});
    }
    throw err;
  }
  return `${action}: ${changes.length} files changed`+(stat(backup)?`; backup: ${backup}`:'');
}
if (require.main===module) {
  try {
    if (process.platform!=='win32') throw Error('This release supports Windows only.');
    if (process.argv.length>3) throw Error('Expected one action');
    console.log(install(path.join(os.homedir(),'.config','opencode'),process.argv[2]));
  } catch(e) { console.error(e.message); process.exitCode=1; }
}
module.exports=install;
