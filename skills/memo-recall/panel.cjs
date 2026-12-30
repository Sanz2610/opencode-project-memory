'use strict';
// One local Desktop action per process. No listener, model, or session API.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const access=require('./access.cjs');
const notes=require('./notes.cjs');

function dispatch(request) {
  const {directory,project:expected,policy,action,provider,id,rev,archived=false,page=1}=request;
  const local=s=>typeof s==='string' && /^[a-z]:[\\/]/i.test(s) && !/[\p{Cc}\p{Cf}]/u.test(s);
  if (!local(directory)) throw Error('Local folder required.');
  const {home,project}=notes.inProject(directory,{op:'where'});
  if (!local(project) || (action!=='status' && expected!==project)) throw Error('Project changed.');
  const dirs=[home,path.join(os.homedir(),'.config','opencode')];
  const flag=name=>dirs.some(dir=>fs.existsSync(path.join(dir,name)));
  function status() {
    const policy=access.read(home)??null;
    const count=policy?.manual ? fs.readdirSync(home).filter(name=>name.endsWith('.md')).length : undefined;
    return {project,policy,count,capacity:notes.capacity(home),
      invalid:!policy && fs.existsSync(path.join(home,'access.json')),
      mode:flag('memo.off')?'off':flag('memo.readonly')?'read-only':'normal'};
  }
  if (action==='status') return status();
  if (action==='resize') {
    access.resize(home,request.count);
    return status();
  }
  if (['trust','remove','manual','lock','learn'].includes(action)) {
    if (policy===undefined) throw Error('Refresh required.');
    const next={version:1,manual:policy?.manual??false,providers:policy?.providers??[]};
    if (action==='lock') {
      next.providers=[];
      next.manual=false;
    } else {
      if (status().invalid) throw Error('Reset invalid policy first.');
      let learn=policy?.learn??[];
      if (action==='manual') next.manual=!next.manual;
      else if (action==='learn') {
        if (!access.validID(provider) || !next.providers.includes(provider)) throw Error('Untrusted provider.');
        learn=learn.includes(provider)?learn.filter(id=>id!==provider):[...learn,provider];
      }
      else {
        if (!access.validID(provider)) throw Error('Invalid provider.');
        next.providers=next.providers.filter(x=>x!==provider);
        if (action==='trust') next.providers.push(provider);
        if (action==='remove') learn=learn.filter(id=>id!==provider);
      }
      if (learn.length) next.learn=learn;
    }
    access.write(home,next,policy);
    return status();
  }
  // Note actions use the same manual gate and revision checks as the CLI.
  const call=args=>notes(args,project);
  if (action==='get') return {...status(),note:call({op:'get',id,archived}),archived,page};
  if (action==='save') call({op:'save',id,rev,kind:request.kind,text:request.text});
  else if (['confirm','archive','restore'].includes(action)) call({op:action,id,rev});
  else if (action!=='list') throw Error('Unknown action.');
  const list=call({op:'list',archived,page});
  return {...status(),list,archived,page};
}
module.exports=dispatch;
module.exports.main=function() {
  try {
    const input=fs.readFileSync(0,'utf8');
    if (input.length>16384) throw Error('Input too large.');
    process.stdout.write(JSON.stringify(dispatch(JSON.parse(input))));
  } catch (e) {
    const reason=/revision mismatch|Policy changed/.test(e.message)?'Changed elsewhere. Refresh before retrying.':
      /sensitive/.test(e.message)?'Possible sensitive data. Omit it.':
      /Duplicate of|Possible conflict/.test(e.message)?'Duplicate or conflicting note. Review existing rules.':
      /active notes maximum/.test(e.message)?'Storage full. Archive a note or increase capacity.':
      /Invalid note id|Expected one line|reserved id/.test(e.message)?'Check the note ID, kind and 420-character limit.':
      'Action failed. Refresh and check the project and permissions.';
    process.stdout.write(JSON.stringify({error:reason}));
  }
};
if (require.main===module) module.exports.main();
