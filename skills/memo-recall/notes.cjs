'use strict';
// Local Markdown notes, no dependency or subprocess. All requests are plain data.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 24);
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const kinds = ['decision', 'lesson', 'preference', 'checkpoint'];
const limit = 40;
const today = () => new Date().toISOString().slice(0, 10);
const fold = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
const token = /[\p{L}\p{M}\p{N}]+(?:\+\+|#)?/gu;
const words = s => (s.match(token) || []).map(fold).filter(Boolean);
const prefix = (t, word) => t.length >= 4 && /^[a-z]+$/.test(t) && word.startsWith(t);
const shortTech = new Set('api aws bun c# c++ cli css deno dns git html http java json jwt node npm php pnpm rest ruby rust sql ssh tsx vite vue wasm yaml yarn'.split(' '));
// Rank only automatic hints; interactive searches still cover old notes.
function selectHints(rows, terms) {
  const now = Date.now();
  const ranked = [];
  for (const {id,kind,date,text,confirmed} of rows) {
    if (kind==='checkpoint') continue;
    const age = Math.floor((now-Date.parse(date))/86400000);
    if (age < 0) continue;
    const ids = id.split('-');
    const body = new Set(words(text));
    const hits = terms.filter(t=>ids.includes(t)||body.has(t));
    const direct = ids.every(t=>terms.includes(t));
    const strong = direct || hits.length>=2;
    const half = kind==='lesson'?45:90;
    if (!strong && (age>=half*2 || !hits.some(t=>ids.includes(t)||t.length>=5||shortTech.has(t)))) continue;
    const rank = hits.length*4 + Number(direct)*2 + 2**(-age/half);
    ranked.push({id,date,text,rank,strong,trust:confirmed && age<90 && hits.length>0});
  }
  ranked.sort((a,b)=>b.rank-a.rank||a.id.localeCompare(b.id));
  const eligible = ranked.filter(r=>!rows.some(other=>other.kind!=='checkpoint' &&
    other.id!==r.id && opposed(other.text,r.text)));
  const exact=eligible.find(r=>r.id===terms.join('-'));
  const trusted=eligible.find(r=>r.trust);
  const first=trusted || exact || eligible[0];
  if (!first) return [];
  const second=exact===first ? undefined : eligible.find(r=>r.strong && r.text!==first.text);
  return [first,second].filter(Boolean).map(({id,date,text,trust})=>
    ({id,date,text,...(trust?{confirmed:true}:{})}));
}

// Flag only simple, explicit contradictions. Leave interpretation to the user.
function opposed(a,b) {
  const assignment = s => /^([\w.-]+)\s*=\s*([^\s=]+)$/.exec(s.trim());
  const x=assignment(a), y=assignment(b);
  if (x && y) return x[1]===y[1] && x[2]!==y[2];
  const negative = /^(?:never|do not|don['’]?t|đừng|không)\s+/iu;
  const rule = s=>s.trim().replace(/[.!]$/,'').toLowerCase();
  const l=rule(a),r=rule(b);
  return negative.test(l)!==negative.test(r) && l.replace(negative,'')===r.replace(negative,'');
}

function preview({id, text}, terms) {
  const matches = Array.from(text.matchAll(token));
  const hit = matches.find(m => terms.includes(fold(m[0]))) ||
    matches.find(m => terms.some(t => prefix(t, fold(m[0]))));
  const chars = Array.from(text);
  const pos = hit ? Array.from(text.slice(0, hit.index)).length : 0;
  const start = Math.max(0, Math.min(pos - 16, chars.length - 64));
  return { id, snippet: (start ? '…' : '') + chars.slice(start, start + 64).join('') +
    (start + 64 < chars.length ? '…' : '') };
}

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function validate(id, kind, text) {
  check(kinds.includes(kind) && (id === 'checkpoint') === (kind === 'checkpoint'),
    'Use decision, lesson, preference or checkpoint (reserved id checkpoint).');
  check(typeof text === 'string' && text.trim() && text.length <= 420 &&
    !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text), 'Expected one line, 1–420 characters.');
  // Backstop only. Do not pass sensitive material to the tool in the first place.
  const sensitive = /-----BEGIN .*PRIVATE KEY|(?:password|passwd|pwd|secret|token|api[-_ ]?key|mật khẩu|authorization)["']?\s*[:=]|bearer\s+\S+|(?:sk-|gh[pousr]_|github_pat_|AKIA|xox[baprs]-)[\w-]{8,}|eyJ[\w-]+\.[\w-]+\.|[^\s@]+@[^\s@]+\.[^\s@]+|:\/\/[^/\s]+:[^/\s]+@/i;
  const extra = /(?:password|passwd|mật khẩu|api[-_ ]?key|secret|access[-_ ]?token)\s+(?:is|là)\s+\S|basic\s+[\w+/]{12,}={0,2}|[?&](?:sig|signature|x-amz-signature)=|https?:\/\/(?:[^/\s]+\.(?:internal|corp|local)|localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)|(?:cccd|cmnd|căn cước)\D{0,10}\d(?:[ .-]?\d){8,11}\b|(?<!\d)(?:0|\+?84)[35789](?:[ .-]?\d){8}(?!\d)/iu;
  check(![text,id].some(v => sensitive.test(v) || extra.test(v) || /<\/?private\b/i.test(v)), 'Possible sensitive data; omit it.');
}

function inspect(p) {
  const stat = fs.lstatSync(p, { throwIfNoEntry: false });
  check(!stat?.isSymbolicLink(), 'Refusing a linked note or directory.');
  return stat;
}

const busy = 'Write lock busy or owner unknown. Check .writing before manual recovery.';
const transient = new Set(['EEXIST','ENOENT','EPERM','EACCES','EBUSY']);
// Only retry lock operations, never the actual write. Readers never wait.
function acquire(dir) {
  const wait = new Int32Array(new SharedArrayBuffer(4));
  const deadline = performance.now()+2500;
  for (let attempt=0; ; attempt++) {
    try { return tryAcquire(dir); }
    catch (e) {
      if (!transient.has(e.code) && e.message !== busy) throw e;
      if (performance.now()>=deadline) throw Object.assign(new Error(busy),{code:'MEMO_BUSY'});
      Atomics.wait(wait,0,0,Math.min(16,2**attempt)+Math.random()*5);
    }
  }
}
// A unique marker prevents competing recoveries from unlinking a new writer's lock.
function tryAcquire(dir) {
  const marker = path.join(dir, process.pid + '-' + randomUUID());
  try { fs.mkdirSync(dir); }
  catch (err) {
    if (err.code !== 'EEXIST') throw err;
    check(inspect(dir)?.isDirectory(), busy);
    const files = fs.readdirSync(dir);
    const owner = files.length === 1 && /^([1-9]\d{0,8})-[0-9a-f-]{36}$/.exec(files[0]);
    check(owner, busy);
    let dead = false;
    try { process.kill(Number(owner[1]), 0); }
    catch (e) { dead = e.code === 'ESRCH'; }
    check(dead, busy);
    // Only the contender that removes this exact marker may remove the directory.
    // A missing marker is a conflict, never a reason to continue recovery.
    try { fs.unlinkSync(path.join(dir, files[0])); }
    catch (e) { if (e.code === 'ENOENT') throw new Error(busy); throw e; }
    fs.rmdirSync(dir);
    fs.mkdirSync(dir);
  }
  try { fs.writeFileSync(marker, '', {flag:'wx'}); }
  catch (err) { fs.rmdirSync(dir); throw err; }
  return () => { fs.unlinkSync(marker); fs.rmdirSync(dir); };
}

function run({ op = 'find', root = '.', q = '', id, kind, text, rev, page = 1,
  archived = false, mode = 'brief', quarantine = false } = {}, directory = process.cwd(), hintsCache, automatic) {
  const cwd = fs.realpathSync(directory);
  check(typeof root === 'string' && !path.isAbsolute(root) && !root.includes(':'),
    'Use a relative project directory.');
  let project;
  try { project = fs.realpathSync(path.resolve(cwd, root)); }
  catch { throw new Error('Project directory missing or inaccessible.'); }
  const rel = path.relative(cwd, project);
  check(!path.isAbsolute(rel) && !/^\.\.(?:[\\/]|$)/.test(rel) && fs.statSync(project).isDirectory(),
    'Project must be the working directory or a child directory.');
  check(process.env.LOCALAPPDATA && path.isAbsolute(process.env.LOCALAPPDATA), 'Missing Windows LOCALAPPDATA.');
  const base = path.join(process.env.LOCALAPPDATA, 'OpenCodeNotes');
  const key = hash(process.platform === 'win32' ? project.toLowerCase() : project);
  const home = path.join(base, key);
  const bin = path.join(home, 'archive');
  const folder = archived ? bin : home;
  const scope = rel || '.';
  for (const p of [base, home, bin]) inspect(p);
  if (op === 'where' && automatic) return { project, home };
  const rights=require('./access.cjs')(home,automatic?.provider);
  check(automatic ? rights.auto : rights.manual, 'Project memory locked. Only the user can authorize access in a local terminal.');
  if (op === 'where') return { project, home };
  function file(dir, name) {
    check(typeof name === 'string' && name.length <= 48 && slug.test(name) &&
      !/^(con|prn|aux|nul|com\d|lpt\d)$/.test(name), 'Invalid note id.');
    return path.join(dir, name + '.md');
  }
  function read(dir, name, metadataOnly = false) {
    const p = file(dir, name);
    const cache = op==='find' && mode==='hints' && !archived && hintsCache;
    const stat = fs.lstatSync(p,{bigint:true});
    check(stat.isFile() && stat.nlink === 1n && stat.size <= 2048n, 'Missing or unsafe note.');
    const stamp = cache && `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
    if (cache) {
      const entry = cache.get(p);
      if (entry && entry.stamp===stamp && performance.now()<entry.expires) return entry.note;
      cache.delete(p);
    }
    const bytes = fs.readFileSync(p);
    const raw = bytes.toString('utf8');
    const rev = hash(bytes);
    if (metadataOnly) return {id:name, rev};
    const m = /^# (\w+) \| (\d{4}-\d\d-\d\d)(?: \| confirmed:([a-f0-9]{24}))?\n\n([^\n]+)\n?$/.exec(raw.replace(/\r\n/g, '\n'));
    check(m && Number.isFinite(Date.parse(m[2])) &&
      new Date(m[2]).toISOString().slice(0,10)===m[2], 'Malformed note.');
    validate(name, m[1], m[4]);
    const note = { id: name, rev, kind: m[1], date: m[2], text: m[4] };
    if (m[3] && m[3]===hash([name,m[1],m[2],m[4]].join('\n'))) note.confirmed=true;
    if (cache && cache.size<limit) cache.set(p,{stamp,note,expires:performance.now()+60000});
    return note;
  }
  function names(dir) {
    return inspect(dir) ? fs.readdirSync(dir).filter(n => n.endsWith('.md')).sort() : [];
  }
  if (op === 'get') return { scope, ...read(folder, id) };
  if (op === 'list' || op === 'find') {
    check(!archived || op === 'list', 'Archives require list or get.');
    check(Number.isSafeInteger(page) && page > 0, 'Invalid page.');
    check(typeof q === 'string' && q.length <= 160, 'Keep search terms short.');
    const all = names(folder);
    if (hintsCache && mode==='hints') {
      const livePaths = new Set(all.map(n=>path.join(folder,n)));
      for (const p of hintsCache.keys()) if (!livePaths.has(p)) hintsCache.delete(p);
    }
    const terms = [...new Set(words(q))];
    check(!q.trim() || terms.length, 'Use at least one letter or digit.');
    check(['brief','scan','hints'].includes(mode), 'Invalid search mode.');
    const rows = [];
    const partial = [];
    const issues = [];
    let skipped = 0;
    for (const n of op === 'list' ? all.slice((page - 1) * 8, page * 8) : all) {
      let note;
      try { note = read(folder, n.slice(0, -3)); }
      catch {
        skipped++;
        if (op === 'list') {
          const name = n.slice(0,-3);
          try {
            validate(name, name === 'checkpoint' ? 'checkpoint' : 'lesson', 'safe');
            issues.push(read(folder, name, true));
          } catch { issues.push({index:all.indexOf(n)+1, manual:true}); }
        }
        continue;
      }
      const { text: body, ...meta } = note;
      if (op === 'list') {
        rows.push(meta);
        continue;
      }
      if (mode==='hints') {rows.push(note); continue;}
      const tokens = new Set(words(`${note.id} ${note.kind} ${body}`));
      const score = terms.length ? terms.filter(t => tokens.has(t)).length : Number(note.id === 'checkpoint');
      if (!q.trim() || score) rows.push({ ...note, score });
      else if (terms.some(t => [...tokens].some(w => prefix(t,w)))) partial.push({...note,score:0});
    }
    if (op === 'list') return { scope, total: all.length, skipped, notes: rows, issues };
    if (mode==='hints') return {scope, skipped, notes:selectHints(rows,terms)};
    const fallback = !rows.length && partial.length > 0;
    if (fallback) rows.push(...partial);
    const key = q.trim().toLowerCase();
    rows.sort((a,b) => Number(b.id === key) - Number(a.id === key) ||
      b.score - a.score || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
    const size = mode === 'scan' ? 8 : 3;
    const end = page * size;
    const result = { scope, total: all.length, skipped, matched: rows.length,
      page, nextPage: end < rows.length ? page + 1 : null, notes: rows.slice(end - size, end) };
    if (fallback) result.prefixOnly = true;
    if (mode === 'scan') {
      result.notes = result.notes.map(({id, kind, date, text}) => ({id, kind, date, text}));
    } else if (terms.length && result.nextPage) {
      result.preview = rows.slice(end, end + 5).map(note => preview(note, terms));
    }
    return result;
  }

  check(['save', 'confirm', 'archive', 'restore'].includes(op) && !archived, 'Unknown operation or invalid archive flag.');
  const live = file(home, id);
  const cold = file(bin, id);
  if (op === 'save') validate(id, kind, text);
  if (op !== 'save') check(inspect(home), 'Project has no notes.');
  fs.mkdirSync(home, { recursive: true });
  const lock = path.join(home, '.writing');
  const release = acquire(lock);
  try {
    const src = op === 'restore' ? cold : live;
    check(!quarantine || (op === 'archive' && quarantine === true), 'Quarantine is archive-only.');
    let current;
    if (inspect(src)) {
      try { current = read(path.dirname(src), id); }
      catch (e) {
        if (!quarantine) throw e;
        current = read(path.dirname(src), id, true);
      }
      check(!quarantine || !current.kind, 'Use normal archive for a readable note.');
    }
    check(current ? current.rev === rev : op === 'save' && rev === undefined,
      'Missing note or revision mismatch. Read current note before changing it.');
    if (op==='confirm') {
      check(current.kind!=='checkpoint' && text===undefined && kind===undefined, 'Confirm only an unchanged durable note.');
      ({kind,text}=current);
    }
    if (op==='restore') ({kind,text}=current);
    if (op!=='archive' && kind!=='checkpoint') {
      for (const name of names(home)) {
        if (name===id+'.md') continue;
        let other;
        try { other=read(home,name.slice(0,-3)); } catch { continue; }
        if (other.kind==='checkpoint') continue;
        check(other.kind!==kind || other.text.trim().normalize('NFC')!==text.trim().normalize('NFC'), `Duplicate of ${other.id}. Review the existing note.`);
        check(!opposed(other.text,text), `Possible conflict with ${other.id}. Review before changing the rule.`);
      }
    }
    if (op==='confirm' && current.confirmed && current.date===today()) return {scope,id,op,rev,unchanged:true};
    if (!inspect(live)) check(names(home).length < limit, '40 active notes; review before adding.');
    if (op === 'save' || op==='confirm') {
      check(!inspect(cold), 'ID archived. Restore it or choose a different ID.');
      const date=today();
      const stamp=op==='confirm' ? ` | confirmed:${hash([id,kind,date,text.trim()].join('\n'))}` : '';
      const data = `# ${kind} | ${date}${stamp}\n\n${text.trim()}\n`;
      const tmp = path.join(home, randomUUID() + '.tmp');
      fs.writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 });
      try { fs.renameSync(tmp, live); }
      finally { fs.rmSync(tmp, { force: true }); }
      return { scope, id, op, rev: hash(data) };
    }
    const dest = op === 'restore' ? live : cold;
    check(!inspect(dest), 'Destination already exists.');
    if (op === 'archive') fs.mkdirSync(bin, { recursive: true });
    fs.renameSync(src, dest);
    return { scope, id, op };
  } finally {
    release();
  }
}
module.exports = run;
// Used only by the local server plugin. Never change the server's process.cwd().
module.exports.inProject = (directory, request, hintsCache, provider) => {
  check(path.isAbsolute(directory) && ['where','get','find'].includes(request.op), 'Read-only project lookup.');
  return run({...request, root:'.', archived:false}, directory,hintsCache,{provider});
};
