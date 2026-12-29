'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const hash = s => createHash('sha256').update(s).digest('hex').slice(0,24);
const day = 86400000;
const ttl = 14 * day;
const tag = 'local-project-memory:derived:1';
const filename = /^[a-f0-9]{24}\.(?:[a-f0-9]{24}\.)?[a-f0-9]{24}\.json$/;
const stat = file => fs.lstatSync(file, {throwIfNoEntry:false});

function safeName(name) {
  return typeof name === 'string' && name.length <= 115 &&
    /^(?:[\p{L}\p{N}_ -][\p{L}\p{N}_. -]*\/){0,7}[\p{L}\p{N}_-][\p{L}\p{N}_. -]*\.(?:[cm]?[jt]sx?|css|scss|html|vue|svelte|go|rs|py|java|kt|rb|php|cs|cpp|c|h|swift|dart|sql|md|toml|yml|yaml|json)$/iu.test(name) &&
    !/(?:secret|credential|password|private|token|api[_-]?key|auth\.json|node_modules|[0-9]{8}|[a-z0-9]{28})/i.test(name);
}

// Do not parse tool output, terminal commands, diffs or file bodies as instructions.
function edited(root, e) {
  const files = e.result?.metadata?.files;
  if (e.status !== 'completed' || !Array.isArray(files)) return [];
  const out = [];
  for (const change of files.slice(-16)) {
    if (!['added','modified'].includes(change?.status)) continue;
    const raw = change.file;
    if (typeof raw !== 'string' || raw.length > 512 || raw.startsWith('\\\\') || raw.startsWith('//')) continue;
    try {
      const full = path.resolve(root,raw);
      const rel = path.relative(root,full).split(path.sep).join('/');
      if (!safeName(rel) || !stat(full)?.isFile()) continue;
      if (path.relative(root,fs.realpathSync(full)).split(path.sep).join('/') === rel) out.push(rel);
    } catch { /* skipped unsafe or removed file */ }
  }
  return out;
}

function store(root, provider, clock = Date.now) {
  if (!provider) throw Error('Provider required for edit drafts.');
  const local = process.env.LOCALAPPDATA;
  if (!local || !path.isAbsolute(local)) throw Error('Local storage unavailable');
  const folder = path.join(local,'OpenCodeMemoryAuto');
  const project = hash(process.platform === 'win32' ? root.toLowerCase() : root);
  const prefix = `${project}.${hash(provider)}.`;
  const nameFor = id => `${prefix}${hash(id)}.json`;
  function ready(create = false) {
    if (create && !stat(folder)) fs.mkdirSync(folder,{recursive:true});
    const s = stat(folder);
    return !!s?.isDirectory() && !s.isSymbolicLink();
  }
  function read(name) {
    if (!filename.test(name)) return;
    try {
      const file = path.join(folder,name);
      const s = stat(file);
      if (!s?.isFile() || s.nlink !== 1 || s.size > 4096) return;
      const d = JSON.parse(fs.readFileSync(file,'utf8'));
      if (d.tag !== tag || d.name !== name || !Number.isSafeInteger(d.at) || d.at <= 0 ||
          d.at > clock() || !Array.isArray(d.files) || !d.files.length || d.files.length > 4 ||
          !d.files.every(safeName) || Object.keys(d).sort().join() !== 'at,files,name,tag') return;
      return d;
    } catch { return; }
  }
  function write(session, files) {
    if (!files.length || !files.every(safeName) || !ready(true)) return false;
    const name = nameFor(session);
    const target = path.join(folder,name);
    const previous = read(name);
    if (!previous && stat(target)) return false;
    const existing = previous && clock()-previous.at <= ttl ? previous.files : [];
    const recent = [...new Set([...files].reverse().concat(existing))].slice(0,4);
    const temp = path.join(folder,randomUUID()+'.tmp');
    try {
      fs.writeFileSync(temp,JSON.stringify({tag,name,at:clock(),files:recent}),{flag:'wx',mode:0o600});
      fs.renameSync(temp,target);
      return true;
    } finally { fs.rmSync(temp,{force:true}); }
  }
  function latest(session) {
    if (!ready()) return;
    const ownName=session && nameFor(session);
    let best, own, count = 0;
    for (const name of fs.readdirSync(folder)) {
      if (!name.startsWith(prefix)) continue;
      const d = read(name);
      if (!d || clock()-d.at > (session && name!==ownName ? day : ttl)) continue;
      d.files = d.files.filter(rel=>{
        try {
          const full = path.join(root,rel);
          return stat(full)?.isFile() && path.relative(root,fs.realpathSync(full)).split(path.sep).join('/') === rel;
        } catch { return false; }
      });
      if (!d.files.length) continue;
      count++;
      if (name === ownName) { own = d; break; }
      if (!best || best.at < d.at) best = d;
    }
    const draft = own || best;
    if (draft) return {edited:new Date(draft.at).toISOString(),files:draft.files,
      ...(own ? {sameSession:true} : session ? {crossSession:true,...(count>1?{multipleSessions:true}:{})} : {})};
  }
  // Delete only validated cache files, never Markdown, source files or Context Mode data.
  function sweep() {
    let removed = 0;
    if (!ready()) return removed;
    for (const name of fs.readdirSync(folder)) {
      try {
        if (!name.startsWith(project+'.') || !filename.test(name)) continue;
        const file = path.join(folder,name);
        const s = stat(file);
        if (!s?.isFile() || clock()-s.mtimeMs <= ttl) continue;
        const d = read(name);
        if (d && clock()-d.at > ttl && stat(file)?.mtimeMs === s.mtimeMs) {
          fs.unlinkSync(file);
          removed++;
        }
      } catch { /* a bad cache entry must not interrupt a session */ }
    }
    return removed;
  }
  return {write, latest, sweep};
}
module.exports = {store, edited, ttl, hash};
