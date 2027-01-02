'use strict';
// Exercise native panel callbacks against the installed Node helper in a fake profile.
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const vm=require('node:vm');
const install=require('./install.cjs');
const profile=require('./test-profile.cjs'),tmp=profile.create();
const dest=path.join(tmp,'.config','opencode');
const env=profile.env();
async function test() {
  install(dest);
  const gui=path.join(dest,'plugins/project-memory-panel');
  const spec=fs.readFileSync(path.join(gui,'plugin.toml'),'utf8');
  assert.match(spec,/^id = "project-memory-panel"/);
  assert.match(spec,/capabilities = \["process"\]/);
  const root=path.join(tmp,'Ứng dụng & test');
  fs.mkdirSync(root);
  let folder=root,providerId='alpha',server='local',panel,command,job,version=0,calls=0,reroute;
  const editors=[];
  let active=null,tab='closed';
  const opened=[];
  const services={
    Servers:{Current:()=>server},
    Sessions:{Routed:()=>active,RoutedChanged:{Connect:fn=>reroute=fn}},
    Layout:{PanelState:()=>tab,OpenPanel:(id,opts)=>{assert.equal(id,'memory');if(opts)opened.push({...opts});}},
    Composer:{Active:()=>true,Directory:()=>folder,Model:()=>({providerId})},
    Process:{RunAsync:async spec=>{
      calls++;
      assert.equal(spec.program,'node');
      assert.equal(spec.cwd,undefined);
      assert.doesNotMatch(spec.args.join(' '),/Ứng dụng|alpha|canary/);
      const stdout=execFileSync(process.execPath,Array.from(spec.args),{
        env:{...env,...spec.env},cwd:tmp,input:spec.stdin,encoding:'utf8',
      });
      return {ok:true,stdout};
    }},
  };
  const ctx={
    GetService:key=>services[key],
    CreateSignal:()=>({Fire:()=>version++,Version:()=>version}),
    CreateEditor:value=>{
      const editor={Text:()=>value,SetText:v=>{value=v;version++},Version:()=>version};
      editors.push(editor);
      return editor;
    },
    AddCommand:c=>command=c,AddPanel:p=>panel=p,
  };
  const ui={col:(_,items)=>items,row:(props,items)=>{
    if(items.some(item=>item.onPress) && items.some(item=>item.text && !item.onPress)){
      assert.equal(props.align,'center','Center labels beside controls');
      assert.equal(props.wrap,true,'Allow controls to wrap on narrow panels');
    }
    return items;
  },button:b=>b,text:text=>({text}),field:props=>{
    // Desktop rejects string sizes on fields, even though buttons accept them.
    if(props.size!==undefined) assert.equal(typeof props.size,'number','field size must be a number');
    return {field:props};
  }};
  const sandbox={module:{},task:{spawn:fn=>job=fn()},require:id=>{
    if(id==='@opencode/ui')return ui;
    assert.equal(id,'@opencode/plugin');
    return {defineWindow:fn=>fn};
  }};
  vm.runInNewContext(fs.readFileSync(path.join(gui,'init.js'),'utf8'),sandbox);
  sandbox.module.exports(ctx);
  command.run();
  assert.equal(panel.mobile.kind,'menu');
  const view={Handler:fn=>fn,Memo:(_id,_key,fn)=>fn()};
  const draw=()=>[panel.render(view,{active:true,sessionId:'s',directory:folder})].flat(Infinity);
  const button=text=>draw().find(el=>el.text===text && el.onPress);
  const click=async text=>{
    const b=button(text);
    assert.ok(b,'Missing button: '+text);
    job=null;
    b.onPress();
    await job;
  };
  const confirm=async text=>{await click(text);await click('Confirm')};
  const shows=text=>draw().some(el=>el.text?.includes(text));
  const focus=async (restored=false)=>{
    job=null;
    panel.onFocus({sessionId:'s',directory:folder,restored});
    await job;
  };
  await focus(true);
  assert.ok(!button('Load settings'));
  assert.equal(calls,1);
  assert.ok(!button('Browse notes'));
  assert.ok(!button('100'));
  assert.ok(!button('Lock all'));
  assert.ok(shows('Automatic recall · Off'));
  await click('Settings');
  assert.ok(button('100'));
  await click('Hide settings');
  assert.equal(calls,1);
  await click('Trust current provider');
  const stale=button('Confirm');
  providerId='beta';
  stale.onPress();
  assert.equal(calls,1);
  assert.ok(button('Load settings'));
  await click('Load settings');
  await confirm('Trust current provider');
  assert.ok(shows('Automatic recall · On'));
  assert.ok(!button('Trust current provider'));
  await click('Settings');
  assert.ok(button('Remove beta'));
  await click('Enable learning');
  assert.ok(button('Hide settings') && button('Enable suggestions'));
  await click('Cancel');
  assert.ok(button('Enable learning'));
  await confirm('Enable learning');
  assert.ok(button('Hide settings'));
  await click('Refresh');
  assert.ok(button('Hide settings'));
  assert.ok(button('Stop learning'));
  await confirm('Remove beta');
  await confirm('Trust current provider');
  assert.ok(button('Hide settings'));
  assert.ok(button('Enable learning'));
  await confirm('200');
  assert.ok(shows('limit 200'));
  assert.ok(button('Hide settings'));
  assert.ok(button('Remove beta'));
  const invoke=payload=>JSON.parse(execFileSync(process.execPath,[path.join(dest,'skills/memo-recall/panel.cjs')],
    {env,cwd:tmp,input:JSON.stringify({directory:root,...payload}),encoding:'utf8'}));
  const status=invoke({action:'status'});
  assert.equal(status.capacity,200);
  assert.equal(status.policy.manual,false);
  assert.equal(status.count,undefined);
  assert.deepEqual(status.policy.providers,['beta']);
  assert.ok(invoke({project:status.project,action:'list'}).error);
  assert.ok(invoke({project:status.project,action:'trust',provider:'other',policy:null}).error);
  assert.ok(invoke({project:tmp,action:'manual',policy:status.policy}).error);
  await confirm('Enable suggestions');
  assert.ok(button('Stop suggestions'));
  await confirm('Stop suggestions');
  assert.ok(button('Hide settings') && button('Enable suggestions'));
  await confirm('Enable suggestions');
  assert.ok(button('Hide settings') && button('Stop suggestions'));
  await confirm('Enable local review');
  assert.ok(button('Disable local review'));
  assert.equal(invoke({action:'status'}).policy.manual,false);
  await click('Suggestions');
  assert.ok(shows('No pending'));
  await click('Dashboard');
  assert.ok(shows('Notes · 0 / 200'));
  assert.ok(button('Browse notes'));
  await click('New note');
  editors[0].SetText('sample-rule');
  editors[1].SetText('secret=fictional-canary');
  await confirm('Save');
  assert.ok(shows('sensitive'));
  assert.equal(editors[1].Text(),'secret=fictional-canary');
  await focus();
  assert.equal(editors[0].Text(),'sample-rule');
  editors[1].SetText('Dữ liệu canary.');
  await confirm('Save');
  assert.ok(!shows('canary'));
  await click('sample-rule');
  assert.ok(shows('canary'));
  await focus();
  assert.ok(!shows('canary'));
  await click('Browse notes');
  await click('sample-rule');
  folder=tmp;
  reroute();
  assert.ok(!shows('canary'));
  folder=root;
  assert.ok(!shows('canary'));
  await click('Load settings');
  await click('Browse notes');
  await click('Edit');
  assert.equal(editors[1].Text(),'Dữ liệu canary.');
  const field=draw().find(el=>el.field?.editor===editors[1]).field;
  assert.ok(field.multiline && field.minH>=180 && field.w==='full');
  editors[1].SetText('x'.repeat(421));
  assert.ok(button('Save').disabled);
  editors[1].SetText('Updated\r\ncanary.');
  assert.ok(!button('Save').disabled);
  await click('Save');
  assert.ok(shows('Updated canary.'));
  await click('Confirm');
  assert.ok(shows('Saved · sample-rule'));
  await click('sample-rule');
  assert.ok(shows('Updated canary.'));
  await confirm('Reconfirm');
  await click('sample-rule');
  await confirm('Archive');
  await click('Archived');
  await click('sample-rule');
  await confirm('Restore');
  await click('Active');
  assert.ok(button('sample-rule'));
  await click('Dashboard');
  assert.ok(shows('Notes · 1 / 200'));
  assert.equal(invoke({action:'status'}).policy.manual,false);
  const cli=path.join(dest,'skills/memo-recall/cli.cjs');
  const blocked=require('node:child_process').spawnSync(process.execPath,[cli],
    {env,cwd:root,input:'{"op":"list","review":true}',encoding:'utf8'});
  assert.equal(blocked.status,1);
  assert.match(blocked.stderr,/locked/);
  execFileSync(process.execPath,['-e',`
    const notes=require(process.argv[1]);
    const {home}=notes.inProject(process.cwd(),{op:'where'});
    require('node:fs').writeFileSync(require('node:path').join(home,'legacy-tests.md'),
      '# decision | 2020-01-01\\n\\nUse Jest for CI.\\n');
    notes.suggestions(home,'beta','stage',['vitest:ci','pnpm:ci'],()=>true);
  `,path.join(dest,'skills/memo-recall/notes.cjs')],{cwd:root,env});
  await click('Suggestions');
  assert.ok(shows('vitest'));
  assert.ok(shows('Possible conflict: legacy-tests'));
  const conflict=invoke({action:'save',project:status.project,provider:'beta',code:'vitest:ci',
    kind:'decision',id:'choice-vitest-ci',text:'This project uses vitest for ci.'});
  assert.match(conflict.error,/conflict/);
  await click('Dismiss');
  assert.ok(!shows('vitest'));
  await click('Review');
  assert.equal(editors[0].Text(),'choice-pnpm-ci');
  await confirm('Save');
  assert.ok(button('choice-pnpm-ci'));
  await click('Dashboard');
  await click('Suggestions');
  assert.ok(shows('No pending'));
  await click('Dashboard');
  await click('Settings');
  await confirm('Enable learning');
  const capture=tool=>execFileSync(process.execPath,['-e',`
    const notes=require(process.argv[1]);
    notes.learn(process.cwd(),'beta','Always use '+process.argv[2]+' for backend',()=>true);
  `,path.join(dest,'skills/memo-recall/notes.cjs'),tool],{cwd:root,env});
  capture('mysql');
  await click('Browse notes');
  assert.ok(shows('pending'));
  assert.ok(shows('always use mysql for backend'));
  assert.ok(shows('all trusted providers'));
  assert.ok(button('Approve rule'));
  const pending=invoke({project:status.project,action:'list'}).list.notes.find(n=>n.preview);
  const quick={project:status.project,action:'approveDraft',...pending};
  const otherRule=invoke({project:status.project,action:'save',id:'temporary-conflict',kind:'decision',text:'Use PostgreSQL for backend.'});
  const conflictRev=otherRule.list.notes.find(n=>n.id==='temporary-conflict').rev;
  assert.ok(!otherRule.list.notes.find(n=>n.id===pending.id).preview);
  assert.match(invoke(quick).error,/conflict/i);
  invoke({project:status.project,action:'archive',id:'temporary-conflict',rev:conflictRev});
  assert.ok(!invoke({project:status.project,action:'get',id:pending.id}).note.confirmed);
  await click('learned-database-backend');
  assert.ok(shows('Pending approval'));
  await click('Back');
  await click('Approve rule');
  assert.match(invoke(quick).error,/Changed elsewhere/);
  assert.ok(shows('confirmed'));
  assert.ok(!button('Approve rule'));
  capture('sqlite');
  await click('Dashboard');
  await click('Browse notes');
  assert.ok(shows('conflict'));
  assert.ok(!button('Approve rule'));
  await click('learned-database-backend');
  assert.ok(shows('Conflicting instruction'));
  assert.ok(shows('Always use sqlite for backend.'));
  assert.ok(button('Keep mysql'));
  await confirm('Accept sqlite');
  await click('learned-database-backend');
  assert.ok(shows('Always use sqlite for backend.'));
  assert.ok(button('Reconfirm'));
  await confirm('Archive');
  await click('Dashboard');
  assert.ok(button('Hide settings'));
  await confirm('Enable manual access');
  assert.equal(invoke({action:'status'}).policy.manual,true);
  const route=async (id,opts={})=>{
    job=null;
    active={id,directory:root,serverId:'local',...opts};
    reroute(active);
    await job;
  };
  await route('configured');
  assert.deepEqual(opened,[{sessionId:'configured',background:true,mode:'append'}]);
  assert.deepEqual(invoke({action:'available'}),{available:true});
  await route('configured');
  await route('child',{parentId:'configured'});
  await route('remote',{serverId:'remote'});
  await route('empty',{directory:tmp});
  tab='listed';await route('listed');tab='closed';
  const delayed=route('switch-during-load');
  active={id:'another',directory:root,serverId:'local'};
  await delayed;
  assert.equal(opened.length,1);
  active=null;
  await focus(true);
  assert.ok(button('Settings'));
  await confirm('Lock all');
  assert.deepEqual(invoke({action:'available'}),{available:false});
  assert.ok(!shows('Notes · 1 / 200'));
  assert.ok(!button('Browse notes'));
  assert.ok(!button('Remove beta'));
  assert.ok(invoke({project:status.project,action:'get',id:'sample-rule'}).error);
  server='remote';
  const prior=calls;
  await focus();
  assert.equal(calls,prior);
  assert.ok(!button('Load settings'));
  panel.onClose();
  assert.ok(editors.every(ed=>ed.Text()===''));
  console.log('PASS: simulated Desktop controls, real isolated Node actions, project and provider switching, review and revocation.');
}
test().finally(()=>profile.cleanup(tmp));
