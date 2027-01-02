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
  if (!local(project)) throw Error('Project changed.');
  if (action==='available') {
    const grants=access.read(home);
    return {available:!!(grants?.manual || grants?.review || grants?.globalReview || grants?.providers.length)};
  }
  if (action!=='status' && expected!==project) throw Error('Project changed.');
  const dirs=[home,path.join(os.homedir(),'.config','opencode')];
  const flag=name=>dirs.some(dir=>fs.existsSync(path.join(dir,name)));
  function status() {
    const policy=access.read(home)??null;
    const count=access(home).review ? fs.readdirSync(home).filter(name=>name.endsWith('.md')).length : undefined;
    return {project,policy,count,capacity:notes.capacity(home),
      invalid:!policy && fs.existsSync(path.join(home,'access.json')),
      mode:flag('memo.off')?'off':flag('memo.readonly')?'read-only':'normal'};
  }
  if (action==='status') return status();
  if(request.global===true) {
    if(!['list','get','save','confirm','archive','restore'].includes(action)) throw Error('Invalid global action.');
    const globalCall=args=>notes.globalReview(project,args);
    const view={...status(),global:true,capacity:100};
    if(action==='get') return {...view,note:globalCall({op:'get',id,archived}),archived,page};
    if(action==='save') globalCall({op:'save',kind:'preference',id,text:request.text,rev});
    else if(action!=='list') globalCall({op:action,id,rev});
    return {...view,list:globalCall({op:'list',archived,page}),archived,page};
  }
  if (['suggestions','dismiss'].includes(action)) {
    if(action==='dismiss') notes.suggestions(home,provider,'dismiss',[request.code]);
    const suggestions=notes.suggestions(home,provider,'list').map(item=>({
      ...item,related:notes.review(project,{op:'related',suggestionCode:item.code}),
    }));
    return {...status(),suggestions};
  }
  if (action==='resize') {
    access.resize(home,request.count);
    return status();
  }
  if (['trust','remove','manual','lock','learn','review','suggest','globalRecall','globalReview'].includes(action)) {
    if (policy===undefined) throw Error('Refresh required.');
    const next={version:1,manual:policy?.manual??false,providers:policy?.providers??[]};
    if (action==='lock') {
      next.providers=[];
      next.manual=false;
    } else {
      if (status().invalid) throw Error('Reset invalid policy first.');
      let learn=policy?.learn??[];
      let suggest=policy?.suggest??[];
      let global=policy?.global??[];
      if(policy?.globalReview) next.globalReview=true;
      if(policy?.review) next.review=true;
      if(action==='review') next.review=!next.review;
      else if (action==='manual') next.manual=!next.manual;
      else if(action==='globalReview') next.globalReview=!next.globalReview;
      else if (action==='learn' || action==='suggest' || action==='globalRecall') {
        if (!access.validID(provider) || !next.providers.includes(provider)) throw Error('Untrusted provider.');
        const toggle=list=>list.includes(provider)?list.filter(id=>id!==provider):[...list,provider];
        if(action==='learn') learn=toggle(learn);
        else if(action==='suggest') suggest=toggle(suggest);
        else global=toggle(global);
      }
      else {
        if (!access.validID(provider)) throw Error('Invalid provider.');
        next.providers=next.providers.filter(x=>x!==provider);
        if (action==='trust') next.providers.push(provider);
        if (action==='remove') learn=learn.filter(id=>id!==provider);
        if (action==='remove') suggest=suggest.filter(id=>id!==provider);
        if (action==='remove') global=global.filter(id=>id!==provider);
      }
      if (learn.length) next.learn=learn;
      if (suggest.length) next.suggest=suggest;
      if (global.length) next.global=global;
    }
    access.write(home,next,policy);
    return status();
  }
  const call=args=>notes.review(project,args);
  if(action==='copyPreference') {
    const source=call({op:'get',id});
    if(source.kind!=='preference' || source.rev!==rev) throw Error('Preference revision mismatch.');
    notes.globalReview(project,{op:'save',kind:'preference',id,text:source.text});
    return {...status(),global:true,capacity:100,list:notes.globalReview(project,{op:'list'}),archived:false,page:1};
  }
  if(action==='approveDraft') {
    const draft=call({op:'get',id});
    if(archived || !id.startsWith('learned-') || draft.confirmed || draft.needsReview ||
       draft.rev!==rev || draft.text!==request.preview) throw Error('revision mismatch');
    call({op:'confirm',id,rev});
    return {...status(),list:call({op:'list',page}),archived:false,page};
  }
  if (action==='get') return {...status(),note:call({op:'get',id,archived}),archived,page};
  if (action==='save') {
    call({op:'save',id,rev,kind:request.kind,text:request.text,suggestionCode:request.code});
    if(request.code) notes.suggestions(home,provider,'dismiss',[request.code]);
  }
  else if(action==='acceptReplacement') {
    if(archived || typeof request.replacement!=='string') throw Error('Proposal revision mismatch.');
    call({op:'confirm',id,rev,replacement:request.replacement});
  }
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
      /Learned scope changed/.test(e.message)?'The text must match the tool group and scope. Use a new note for a different rule.':
      /sensitive/.test(e.message)?'Possible sensitive data. Omit it.':
      /Duplicate of|Possible conflict/.test(e.message)?'Duplicate or conflicting note. Review existing rules.':
      /active notes maximum/.test(e.message)?'Storage full. Archive a note or increase capacity.':
      /Invalid note id|Expected one line|reserved id/.test(e.message)?'Check the note ID, kind and 420-character limit.':
      'Action failed. Refresh and check the project and permissions.';
    process.stdout.write(JSON.stringify({error:reason}));
  }
};
if (require.main===module) module.exports.main();
