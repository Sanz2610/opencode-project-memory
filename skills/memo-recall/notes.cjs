'use strict';
// Local Markdown notes, no dependency or subprocess. All requests are plain data.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 24);
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const kinds = ['decision', 'lesson', 'preference', 'checkpoint'];
function capacity(home) {
  const file=path.join(home,'capacity.txt');
  const s=inspect(file);
  if (!s) return 100;
  check(s.isFile() && s.nlink===1 && s.size<=16,'Invalid capacity file.');
  const value=fs.readFileSync(file,'utf8').trim();
  check(['40','100','200'].includes(value),'Invalid capacity.');
  return Number(value);
}
const today = () => new Date().toISOString().slice(0, 10);
const fold = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
const token = /[\p{L}\p{M}\p{N}]+(?:\+\+|#)?/gu;
const words = s => (s.match(token) || []).map(fold).filter(Boolean);
const prefix = (t, word) => t.length >= 4 && /^[a-z]+$/.test(t) && word.startsWith(t);
const shortTech = new Set('api aws bun c# c++ cli css deno dns git html http java json jwt node npm php pnpm rest ruby rust sql ssh tsx vite vue wasm yaml yarn'.split(' '));
// Rank only automatic hints; interactive searches still cover old notes.
function selectHints(rows, terms, global=false) {
  const now = Date.now();
  const ranked = [];
  // Index both sides once, including old rules that are not themselves eligible.
  const conflicts = new Set();
  const values = new Map();
  for (const row of rows) {
    if (row.kind==='checkpoint') continue;
    for(const [key,value] of ruleParts(row.text)) {
      if (values.has(key) && values.get(key)!==value) conflicts.add(key);
      values.set(key,value);
    }
  }
  for (const {id,kind,date,text,confirmed} of rows) {
    if (kind==='checkpoint' || (conflicts.size && ruleParts(text).some(([key])=>conflicts.has(key)))) continue;
    if(id.startsWith('learned-') && (!confirmed || explicitRule(text)?.id!==id)) continue;
    if(/^choice-[a-z]+-(ci|frontend|backend|linux|windows|project)$/.test(id) &&
        observation(text)!==id.slice(7).replace('-',':')) continue;
    if(id.startsWith('learned-') || /^choice-[a-z]+-(ci|frontend|backend|linux|windows|project)$/.test(id)) {
      const scopes=['ci','frontend','backend','windows','linux'];
      const scope=id.split('-').at(-1);
      if(scopes.includes(scope) && (!terms.includes(scope) || scopes.some(t=>t!==scope && terms.includes(t)))) continue;
      const tokens=words(text);
      const group=Object.keys(choices).find(k=>choices[k].some(t=>tokens.includes(t)));
      if(!group || (!choices[group].some(t=>terms.includes(t) && tokens.includes(t)) &&
          !group.split('-').every(t=>terms.includes(t)))) continue;
      if(choices[group].some(t=>terms.includes(t) && !tokens.includes(t))) continue;
    }
    const age = Math.floor((now-Date.parse(date))/86400000);
    if (age < 0) continue;
    const ids = id.split('-');
    const body = new Set(words(text));
    const hits = terms.filter(t=>ids.includes(t)||body.has(t));
    const direct = ids.every(t=>terms.includes(t));
    const strong = direct || hits.length>=2;
    if(global && (kind!=='preference' || !confirmed || age>=90 || !strong ||
        !hits.some(t=>ids.includes(t) && (t.length>=5 || shortTech.has(t))))) continue;
    const half = kind==='lesson'?45:90;
    if (!strong && (age>=half*2 || !hits.some(t=>ids.includes(t)||t.length>=5||shortTech.has(t)))) continue;
    const rank = hits.length*4 + Number(direct)*2 + 2**(-age/half);
    ranked.push({id,date,text,rank,strong,hits,direct,trust:confirmed && age<90 && hits.length>0});
  }
  // Prefer a distinguishing term over boilerplate shared by most candidates.
  // Keep the bonus below a direct ID match or one extra matching term.
  if(!global && ranked.length>=3) {
    const frequency=new Map();
    for(const r of ranked) for(const t of r.hits) frequency.set(t,(frequency.get(t)||0)+1);
    for(const r of ranked) if(r.strong) {
      const specific=r.hits.filter(t=>frequency.get(t)*2<=ranked.length);
      if(specific.length) r.rank+=1/Math.min(...specific.map(t=>frequency.get(t)));
      else r.generic=!r.direct && !r.trust;
    }
  }
  ranked.sort((a,b)=>b.rank-a.rank||a.id.localeCompare(b.id));
  const exact=ranked.find(r=>r.id===terms.join('-'));
  const trusted=ranked.find(r=>r.trust && (r.strong || !ranked[0].strong));
  const first=trusted || exact || ranked[0];
  if (!first) return [];
  if(global && ranked[1]?.rank===first.rank) return [];
  // Do not choose an arbitrary subset of a tied group based on filename.
  if (!trusted && !exact && ranked[first.strong?2:1]?.rank===first.rank) return [];
  const rest=ranked.filter(r=>r.strong && r.text!==first.text && (!r.generic || first.generic));
  const second=exact===first ? undefined : exact ||
    (rest[0]?.rank===rest[1]?.rank && !rest[0]?.trust ? undefined : rest[0]);
  return [first,global?undefined:second].filter(Boolean).map(({id,date,text,trust})=>
    ({id,date,text,...(trust?{confirmed:true}:{})}));
}

// Flag only simple, explicit contradictions. Leave interpretation to the user.
function ruleParts(text) {
  const assignment=/^([\w.-]+)\s*=\s*([^\s=]+)$/.exec(text.trim());
  const negative = /^(?:never|do not|don['’]?t|đừng|không)\s+/iu;
  const rule=text.trim().replace(/[.!]$/,'').toLowerCase();
  const parts=[['rule:'+rule.replace(negative,''),negative.test(rule)]];
  if (assignment) parts.push(['setting:'+assignment[1],assignment[2]]);
  return parts;
}
function opposed(a,b) {
  const other=ruleParts(b);
  return ruleParts(a).some(([x,l])=>other.some(([y,r])=>x===y && l!==r));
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
  check(![text,id].some(isPrivate), 'Possible sensitive data; omit it.');
}
function isPrivate(value) {
  if(typeof value!=='string' || value.length>16000) return true;
  const clean=value.normalize('NFKC').replace(/\p{Cf}/gu,'');
  // Backstop only. Do not pass sensitive material to the tool in the first place.
  const sensitive = /-----BEGIN .*PRIVATE KEY|(?:password|passwd|pwd|secret|token|api[-_ ]?key|mật khẩu|authorization)["']?\s*[:=]|bearer\s+\S+|(?:sk-|gh[pousr]_|github_pat_|AKIA|xox[baprs]-)[\w-]{8,}|eyJ[\w-]+\.[\w-]+\.|[^\s@]@[^\s@]+\.[^\s@]+|:\/\/[^/\s]+:[^/\s]+@/i;
  const extra = /(?:password|passwd|mật khẩu|api[-_ ]?key|secret|access[-_ ]?token)\s+(?:is|là)\s+\S|basic\s+[\w+/]{12,}={0,2}|[?&](?:sig|signature|x-amz-signature)=|https?:\/\/(?:[^/\s]+\.(?:internal|corp|local)|localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)|(?:cccd|cmnd|căn cước)\D{0,10}\d(?:[ .-]?\d){8,11}\b|(?<!\d)(?:0|\+?84)[35789](?:[ .-]?\d){8}(?!\d)/iu;
  const personal=/\b(?:rieng tu|giu kin|dung chia se|bao mat noi bo|keep (?:this )?private|strictly confidential|off the record|(?:never|do not|don't) share this)\b/;
  const grouped=/\b(?:otp|pin|passcode|verification code|ma xac thuc|ma otp)\D{0,12}\d(?:[ -]?\d){3,7}\b|\b(?:lien he|phone|tel|so dien thoai|sdt)\D{0,12}\+?\d(?:[ .-]?\d){8,14}\b/;
  const fields=/<\/?private\b|(?:password|passwd|mat khau|api[-_ ]?key|(?:access[_ -]?)?token|secret|authorization|cookie|session[_ -]?id)\s*(?:[:=]|\bis\b|la\b)\s*\S|\b\d(?:[ -]?\d){12,18}\b/;
  const plain=fold(clean);
  const cloud=/\b(?:aws[_ -]?(?:secret[_ -]?access[_ -]?key|access[_ -]?key[_ -]?id|session[_ -]?token)|secret[_ -]?access[_ -]?key|client[_ -]?secret|private[_ -]?key)["']?\s*[:=]/;
  return sensitive.test(clean) || extra.test(clean) || personal.test(plain) || grouped.test(plain) || fields.test(plain) || cloud.test(plain);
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

// Pilot: recognize the entire instruction, never a substring of a longer prompt.
// A fixed vocabulary keeps free-form prompt data out of durable memory.
const choices = {
  'package-manager':['pnpm','yarn','npm','bun'],
  'database':['sqlite','postgresql','mysql','mariadb'],
  'test-runner':['jest','vitest','mocha','pytest'],
  'formatter':['prettier','biome'],
};
function explicitRule(raw) {
  if(typeof raw!=='string' || raw.length>128 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(raw)) return;
  const s=raw.normalize('NFC').trim().toLowerCase().replace(/ +/g,' ');
  const match=/^(?:từ nay|từ giờ|về sau),? (?:dùng|sử dụng) ([a-z]+)(?: (?:cho|trong) (ci|frontend|backend|windows|linux))?(?: nha| nhé)?[.!]?$/.exec(s) ||
    /^(?:from now on,? use|always use|remember: always use) ([a-z]+)(?: (?:for|in|on) (ci|frontend|backend|windows|linux))?[.!]?$/.exec(s);
  if(!match) return;
  const [,tool,scope]=match;
  const group=Object.keys(choices).find(k=>choices[k].includes(tool));
  if(!group) return;
  return {id:`learned-${group}-${scope||'project'}`,kind:'decision',text:s,group,tool,scope};
}
// A cancellation can suspend a learned choice, never create or replace one.
function withdrawal(raw) {
  if(typeof raw!=='string' || raw.length>128 || /[\p{Cc}\p{Cf}]/u.test(raw)) return;
  const s=raw.normalize('NFC').trim().toLowerCase();
  // A named exception invalidates the unconditional version. Never infer
  // the replacement or broaden this to quoted, hypothetical or temporary text.
  const exception=/^(.+?),? (?:except(?: on| for| in)?|trừ(?: trên| khi chạy trên)?|ngoại trừ) (ci|frontend|backend|windows|linux)[.!]?$/.exec(s);
  if(exception) {
    const rule=explicitRule(exception[1]);
    if(!rule || rule.scope===exception[2]) return;
    return {...rule,retract:true,exception:true};
  }
  const switchFrom=/^(ci|frontend|backend|linux|windows) (?:(?:giờ |đã )?(?:chuyển|đổi) từ ([a-z]+) (?:sang|qua) ([a-z]+)(?: rồi)?(?: ông)?|(?:has )?(?:switched|moved|migrated) from ([a-z]+) to ([a-z]+))[.!]?$/.exec(s);
  if(switchFrom) {
    const [,scope,oldVI,nextVI,oldEN,nextEN]=switchFrom;
    return withdrawal(`${scope} now uses ${nextVI||nextEN} instead of ${oldVI||oldEN}`);
  }
  const retired=/^(ci|frontend|backend|linux|windows) (?:(?:giờ |đã )?(?:không còn (?:dùng|sử dụng)|bỏ) ([a-z]+)(?: nữa| rồi)?|no longer uses ([a-z]+))[.!]?$/.exec(s);
  if(retired) return withdrawal(`stop using ${retired[2]||retired[3]} for ${retired[1]}`);
  const replacement=/^for (ci|frontend|backend|linux|windows),? use ([a-z]+) instead of ([a-z]+)[.!]?$/.exec(s);
  if(replacement) return withdrawal(`${replacement[1]} now uses ${replacement[2]} instead of ${replacement[3]}`);
  const stopped=/^(?:we (?:stopped using|no longer use|have stopped using)|(?:ngừng|ngưng|không còn) (?:dùng|sử dụng)) ([a-z]+)(?: (?:cho|trong|for|in|on) (ci|frontend|backend|windows|linux))?(?: nữa)?(?: nhé| nha)?[.!]?$/.exec(s);
  if(stopped) return withdrawal(`stop using ${stopped[1]}${stopped[2]?' for '+stopped[2]:''}`);
  const imperative=/^switch (ci|frontend|backend|linux|windows) from ([a-z]+) to ([a-z]+)[.!]?$/.exec(s);
  if(imperative) return withdrawal(`${imperative[1]} now uses ${imperative[3]} instead of ${imperative[2]}`);
  const changed=/^(ci|frontend|backend|linux|windows) (?:(?:giờ |đã )?(?:chuyển sang|dùng) ([a-z]+) thay (?:(?:cho|vì) )?([a-z]+)(?: rồi)?(?: ông)?|now uses ([a-z]+) instead of ([a-z]+))[.!]?$/.exec(s);
  if(changed) {
    const [,scope,nextVI,oldVI,nextEN,oldEN]=changed;
    const old=oldVI||oldEN,next=nextVI||nextEN;
    const rule=explicitRule(`always use ${old} for ${scope}`);
    if(rule && old!==next && choices[rule.group].includes(next)) return {...rule,retract:true,scope,replacement:next};
    return;
  }
  const m=/^(?:(?:từ nay |từ giờ |tôi |tui |mình )?(?:không (?:(?:muốn|thích) )?(?:sử dụng|dùng)|đừng dùng|bỏ)|stop using|(?:i |we )?(?:do not|don['’]t|never) (?:want to )?use) ([a-z]+)(?: (?:cho|trong|for|in|on) (ci|frontend|backend|windows|linux))?(?: nữa| anymore)?[.!…]*$/u.exec(raw.normalize('NFC').trim().toLowerCase());
  if(!m) return;
  const rule=explicitRule(`always use ${m[1]}${m[2]?' for '+m[2]:''}`);
  if(rule) return {...rule,retract:true,scope:m[2]};
}
const learning=Symbol('explicit learning'),review=Symbol('local review');
// Only direct project statements. Never infer a choice from a file, assistant,
// tool result, quote, or the model's compaction summary.
function observation(raw) {
  if(typeof raw!=='string' || raw.length>120 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(raw)) return;
  const s=raw.trim().normalize('NFC').toLowerCase();
  const m=/^(?:(?:this project|our project|this repo) uses|(?:dự án này|repo này) (?:dùng|sử dụng)) ([a-z]+)(?: (?:for|cho) (ci|backend|frontend|windows|linux))?\.?$/.exec(s);
  if(!m) return;
  const rule=explicitRule(`always use ${m[1]}${m[2]?' for '+m[2]:''}`);
  if(rule) return `${m[1]}:${m[2]||'project'}`;
}
function suggestion(code) {
  if(typeof code!=='string') return;
  const [tool,scope]=code.split(':');
  const text=`This project uses ${tool}${scope==='project'?'':' for '+scope}.`;
  if(code && observation(text)===code) return {code,text};
}
// One bounded queue per project/provider. Never included in search or recall.
function suggestions(home,provider,action,items=[],writable) {
  const access=require('./access.cjs');
  check(access.validID(provider),'Invalid provider.');
  const file=path.join(home,'suggest-'+hash(provider)+'.json');
  function read() {
    const stat=inspect(file);
    if(!stat) return [];
    check(stat.isFile() && stat.nlink===1 && stat.size<4096,'Invalid queue.');
    const rows=JSON.parse(fs.readFileSync(file,'utf8'));
    check(Array.isArray(rows) && rows.length<=8,'Invalid queue.');
    return rows.filter(r=>suggestion(r.code) && Number.isSafeInteger(r.at) && r.at<=Date.now() && Date.now()-r.at<7*86400000);
  }
  if(action==='list') {
    check(access(home).review,'Review locked.');
    return read().map(r=>suggestion(r.code));
  }
  return module.exports.locked(home,()=>{
    const rights=access(home,provider);
    const rows=read();
    if(action==='stage') {
      check(rights.suggest && writable(),'Learning disabled.');
      for(const code of items) {
        if(rows.length<8 && suggestion(code) && !rows.some(r=>r.code===code)) rows.push({code,at:Date.now()});
      }
    } else {
      check(action==='dismiss' && rights.review,'Review locked.');
      const idx=rows.findIndex(r=>r.code===items[0]);
      if(idx<0) return;
      rows.splice(idx,1);
    }
    const tmp=path.join(home,randomUUID()+'.tmp');
    fs.writeFileSync(tmp,JSON.stringify(rows),{flag:'wx',mode:0o600});
    try {fs.renameSync(tmp,file);} finally {fs.rmSync(tmp,{force:true});}
  });
}
const globalStore=Symbol('global preferences');
function run({ op = 'find', root = '.', q = '', id, kind, text, rev, page = 1, suggestionCode, replacement,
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
  const projectHome = path.join(base, key);
  const global=automatic?.store===globalStore;
  const home = global ? path.join(base,'global-preferences') : projectHome;
  const bin = path.join(home, 'archive');
  const folder = archived ? bin : home;
  const scope = rel || '.';
  for (const p of [base, home, bin]) inspect(p);
  if (op === 'where' && automatic) return { project, home };
  const permissions=()=>require('./access.cjs')(projectHome,automatic?.provider);
  const rights=permissions();
  const capturing=automatic?.intent===learning;
  const reviewing=automatic?.intent===review;
  if(global) {
    check(reviewing ? rights.globalReview && ['list','get','save','confirm','archive','restore'].includes(op)
      : rights.global && op==='find' && mode==='hints','Global memory locked.');
    check(!suggestionCode && !replacement && !/^(learned-|choice-|checkpoint$)/.test(id) &&
      (op!=='save' || kind==='preference'),'Invalid global preference.');
  } else check(capturing ? rights.learn : reviewing ? rights.review : automatic ? rights.auto : rights.manual,
    automatic ? 'Project memory locked. Check dashboard permissions.' : 'Manual access locked by preference. Automatic recall is separate. Do not request broader access or retry.');
  if (op === 'where') return { project, home };
  const limit=mode==='hints' ? capacity(home) : undefined;
  function file(dir, name) {
    check(typeof name === 'string' && name.length <= 48 && slug.test(name) &&
      !/^(con|prn|aux|nul|com\d|lpt\d)$/.test(name), 'Invalid note id.');
    return path.join(dir, name + '.md');
  }
  const hold=name=>path.join(home,`.review-${name}`);
  function read(dir, name, metadataOnly = false) {
    const note=readFile(dir,name,metadataOnly);
    // Holds are independent of Markdown timestamps and must survive a warm cache.
    const marker=(name.startsWith('learned-') || name.startsWith('choice-')) && inspect(hold(name));
    if(marker) {
      check(marker.isFile() && marker.nlink===1 && marker.size<=100,'Invalid review marker.');
      const generation=fs.readFileSync(hold(name),'utf8');
      const held={...note,confirmed:false,needsReview:true,rev:hash(note.rev+':held:'+generation)};
      if(reviewing && !metadataOnly && name.startsWith('learned-')) {
        const rule=explicitRule(note.text);
        const proposal=/^[a-f0-9-]{36}:([a-f0-9]{24}):([a-z]+)$/.exec(generation);
        const next=proposal?.[1]===note.rev?proposal[2]:undefined;
        if(rule?.id===name && next && choices[rule.group].includes(next) && next!==rule.tool) {
          held.previous=rule.tool;
          held.replacement=next;
          held.proposal=`Always use ${next}${rule.scope?' for '+rule.scope:''}.`;
        }
      }
      return held;
    }
    return note;
  }
  function readFile(dir, name, metadataOnly = false) {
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
    const m = /^# (\w+) \| (\d{4}-\d\d-\d\d)(?: \| confirmed:([a-f0-9]{24}))?(?: \| reviewed-format:1)?\n\n([^\n]+)\n?$/.exec(raw.replace(/\r\n/g, '\n'));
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
  function related(group,exclude) {
    for(const name of names(home)) {
      if(name===exclude+'.md') continue;
      let other;
      try { other=read(home,name.slice(0,-3)); } catch { return 'unreadable note'; }
      if(other.kind==='checkpoint') continue;
      const tokens=words(other.id+' '+other.text);
      if(choices[group].some(tool=>tokens.includes(tool))) return other.id;
    }
  }
  if(reviewing && op==='related') {
    check(suggestion(suggestionCode),'Invalid suggestion.');
    return related(module.exports.choiceGroup(suggestionCode));
  }
  const pendingRule=note=>note.needsReview || (note.id.startsWith('learned-') && !note.confirmed);
  if (op === 'get') {
    const note=read(folder,id);
    check(reviewing || !pendingRule(note),'Pending rule. Review locally first.');
    return {scope,...note};
  }
  if (op === 'list' || op === 'find') {
    check(!archived || op === 'list', 'Archives require list or get.');
    check(Number.isSafeInteger(page) && page > 0, 'Invalid page.');
    check(typeof q === 'string' && q.length <= 160, 'Keep search terms short.');
    const all = names(folder);
    if(reviewing && op==='list' && !archived) {
      const priority=new Set();
      for(const file of all) if(file.startsWith('learned-') || file.startsWith('choice-')) {
        try {if(pendingRule(read(folder,file.slice(0,-3)))) priority.add(file);}
        catch { /* normal listing reports malformed notes */ }
      }
      all.sort((a,b)=>Number(priority.has(b))-Number(priority.has(a)));
    }
    if (hintsCache && mode==='hints') {
      const livePaths = new Set(all.map(n=>path.join(folder,n)));
      for (const p of hintsCache.keys()) if (!livePaths.has(p)) hintsCache.delete(p);
      while (hintsCache.size>limit) hintsCache.delete(hintsCache.keys().next().value);
    }
    const terms = [...new Set(words(q))];
    check(!q.trim() || terms.length, 'Use at least one letter or digit.');
    check(['brief','scan','hints'].includes(mode), 'Invalid search mode.');
    const rows = [];
    const partial = [];
    const issues = [];
    let skipped = 0;
    let reviewStatus;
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
        if(reviewing && !archived && !note.confirmed && !note.needsReview && note.kind==='decision' && note.id.startsWith('learned-')) {
          const rule=explicitRule(body);
          if(rule?.id===note.id && !related(rule.group,note.id)) meta.preview=body;
        }
        rows.push(meta);
        continue;
      }
      if (pendingRule(note)) {
        if(automatic?.provider && mode==='hints') {
          const group=note.id.startsWith('learned-') ? explicitRule(body)?.group : module.exports.choiceGroup(observation(body)||'');
          const scope=note.id.split('-').at(-1);
          if(group && (scope==='project'||terms.includes(scope)) &&
             (group.split('-').every(t=>terms.includes(t)) || choices[group].some(t=>terms.includes(t)))) {
            if(note.needsReview) reviewStatus='paused';
            else reviewStatus??='pending';
          }
        }
        continue;
      }
      if (mode==='hints') {rows.push(note); continue;}
      const tokens = new Set(words(`${note.id} ${note.kind} ${body}`));
      const score = terms.length ? terms.filter(t => tokens.has(t)).length : Number(note.id === 'checkpoint');
      if (!q.trim() || score) rows.push({ ...note, score });
      else if (terms.some(t => [...tokens].some(w => prefix(t,w)))) partial.push({...note,score:0});
    }
    if (op === 'list') return { scope, total: all.length, skipped, notes: rows, issues };
    if (mode==='hints') {
      const result={scope, skipped, notes:selectHints(rows,terms,global),...(reviewStatus?{reviewStatus}:{})};
      if(!global && rights.global && !result.notes.length && !skipped && !reviewStatus &&
          !rows.some(n=>words(n.id+' '+n.text).some(w=>terms.includes(w)))) result.allowFallback=true;
      return result;
    }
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
    const currentAccess=permissions();
    check(global ? currentAccess.globalReview : capturing ? currentAccess.learn && automatic.writable() : reviewing ? currentAccess.review : currentAccess.manual,'Project memory locked.');
    if(capturing) {
      const scopes=automatic.scope?[automatic.scope,'project']:automatic.exception?['project']:['ci','frontend','backend','windows','linux','project'];
      let conflict=false;
      for(const scope of scopes) {
        const targets=[`learned-${automatic.group}-${scope}`,...choices[automatic.group].map(t=>`choice-${t}-${scope}`)];
        for(const target of targets) {
          if(!inspect(file(home,target))) continue;
          const existing=read(home,target);
          const tool=target.startsWith('learned-')?explicitRule(existing.text)?.tool:observation(existing.text)?.split(':')[0];
          if(!tool || !choices[automatic.group].includes(tool)) continue;
          if(!automatic.exception && (automatic.retract ? tool!==automatic.tool : tool===automatic.tool)) {
            if(!existing.needsReview) continue;
          }
          conflict=true;
          // Only a same-scope, explicit replacement can be accepted. A new
          // withdrawal, exception or ambiguous correction clears any proposal.
          const next=automatic.retract?automatic.replacement:automatic.tool;
          const propose=target===id && tool!==next && !automatic.exception && choices[automatic.group].includes(next);
          const data=randomUUID()+(propose?':'+readFile(home,target).rev+':'+next:'');
          const tmp=path.join(home,randomUUID()+'.tmp');
          fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600});
          try {fs.renameSync(tmp,hold(target));} finally {fs.rmSync(tmp,{force:true});}
        }
      }
      if(automatic.retract || conflict) return {skipped:true,paused:conflict};
    }
    if(reviewing && op==='save' && suggestionCode) {
      check(suggestion(suggestionCode) && !related(module.exports.choiceGroup(suggestionCode)), 'Possible conflict. Review existing notes first.');
    }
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
    if(capturing && (current || inspect(cold))) return {skipped:true};
    check(capturing || reviewing || (!id.startsWith('learned-') && !current?.needsReview),'Review learned rules locally.');
    check(current ? current.rev === rev : op === 'save' && rev === undefined,
      'Missing note or revision mismatch. Read current note before changing it.');
    if (op==='confirm') {
      check(current.kind!=='checkpoint' && text===undefined && kind===undefined, 'Confirm only an unchanged durable note.');
      ({kind,text}=current);
      if(replacement!==undefined) {
        check(reviewing && current.needsReview && current.proposal && replacement===current.replacement,'Proposal revision mismatch.');
        text=current.proposal;
      }
    }
    if (op==='restore') ({kind,text}=current);
    if(op==='confirm' && reviewing && id.startsWith('learned-') && !current.confirmed) {
      const rule=explicitRule(text);
      check(rule && !related(rule.group,id),'Possible conflict. Review existing notes first.');
    }
    if(op!=='archive' && id.startsWith('learned-')) {
      check(kind==='decision' && explicitRule(text)?.id===id,'Learned scope changed. Archive this note and create a new one.');
    }
    if(op!=='archive' && /^choice-[a-z]+-(ci|frontend|backend|linux|windows|project)$/.test(id)) {
      check(observation(text)===id.slice(7).replace('-',':'),'Learned scope changed. Use a new note ID.');
    }
    if (op!=='archive' && kind!=='checkpoint') {
      for (const name of names(home)) {
        if (name===id+'.md') continue;
        let other;
        try { other=read(home,name.slice(0,-3)); } catch { if(capturing) return {skipped:true}; continue; }
        if (other.kind==='checkpoint') continue;
        if(capturing) {
          const tokens=words(other.id+' '+other.text);
          if(choices[automatic.group].some(tool=>tokens.includes(tool))) return {skipped:true};
        }
        check(other.kind!==kind || other.text.trim().normalize('NFC')!==text.trim().normalize('NFC'), `Duplicate of ${other.id}. Review the existing note.`);
        check(!opposed(other.text,text), `Possible conflict with ${other.id}. Review before changing the rule.`);
      }
    }
    if (op==='confirm' && current.confirmed && current.date===today()) return {scope,id,op,rev,unchanged:true};
    if (!inspect(live)) {
      const max=capacity(home);
      check(names(home).length < max, `${max} active notes maximum; review before adding.`);
    }
    if (op === 'save' || op==='confirm') {
      check(!inspect(cold), 'ID archived. Restore it or choose a different ID.');
      const date=today();
      const stamp=op==='confirm' ? ` | confirmed:${hash([id,kind,date,text.trim()].join('\n'))}` : '';
      // Older readers cannot enforce holds or scope; make them skip these notes.
      const format=id.startsWith('learned-') || /^choice-[a-z]+-(ci|frontend|backend|linux|windows|project)$/.test(id) ? ' | reviewed-format:1' : '';
      const data = `# ${kind} | ${date}${stamp}${format}\n\n${text.trim()}\n`;
      const tmp = path.join(home, randomUUID() + '.tmp');
      fs.writeFileSync(tmp, data, { flag: 'wx', mode: 0o600 });
      try { fs.renameSync(tmp, live); }
      finally { fs.rmSync(tmp, { force: true }); }
      if(current?.needsReview && (op==='confirm' || id.startsWith('learned-'))) fs.unlinkSync(hold(id));
      return { scope, id, op, rev: read(home,id).rev };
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
module.exports.isPrivate=isPrivate;
module.exports.observation=observation;
module.exports.choiceGroup=code=>Object.keys(choices).find(group=>choices[group].includes(code.split(':')[0]));
module.exports.suggestions=suggestions;
module.exports.review=(project,args)=>run({...args,root:'.'},project,undefined,{intent:review});
module.exports.globalReview=(project,args)=>run({...args,root:'.'},project,undefined,{intent:review,store:globalStore});
module.exports.globalHints=(project,q,provider)=>run({op:'find',mode:'hints',q},project,undefined,{provider,store:globalStore});
module.exports.canLearn=raw=>!!(explicitRule(raw)||withdrawal(raw));
const choiceTerms=new Set(['ci','frontend','backend','windows','linux',...Object.values(choices).flat()]);
module.exports.hasChoiceTerm=term=>choiceTerms.has(term);
module.exports.rejectsChoice=raw=>!!withdrawal(raw) ||
  /\b(?:thay vi|switch (?:ci|frontend|backend|linux|windows)|(?:switch(?:ed|ing)?|migrat(?:ed|ing|e)|mov(?:ed|ing|e)|doi|chuyen) (?:from|to|tu|sang|qua))\b/.test(fold(raw)) ||
  /\b(?:khong (?:muon |thich |con )?(?:su )?dung|dung dung|ngung (?:su )?dung|stop(?:ped)? using|no longer use[sd]?|(?:do not|don['’]t|never) (?:want to )?use|instead of|thay cho|except|unless|ngoai tru|tru khi|chuyen tu|switched from)\b/.test(fold(raw));
module.exports.learn=(directory,provider,raw,writable,detail=false)=>{
  const rule=explicitRule(raw)||withdrawal(raw);
  if(!rule) return;
  const result=run({...rule,op:'save'},directory,undefined,{provider,intent:learning,group:rule.group,tool:rule.tool,retract:rule.retract,scope:rule.scope,exception:rule.exception,replacement:rule.replacement,writable});
  if(detail && result.paused) return 'paused';
  return result.skipped ? 'skipped' : 'saved';
};
module.exports.capacity = capacity;
module.exports.locked = (home,fn)=>{
  for (const dir of [path.dirname(home),home]) inspect(dir);
  fs.mkdirSync(home,{recursive:true});
  const release=acquire(path.join(home,'.writing'));
  try { return fn(); } finally { release(); }
};
// Used only by the local server plugin. Never change the server's process.cwd().
module.exports.inProject = (directory, request, hintsCache, provider) => {
  check(path.isAbsolute(directory) && ['where','get','find'].includes(request.op), 'Read-only project lookup.');
  return run({...request, root:'.', archived:false}, directory,hintsCache,{provider});
};
