'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process');
const assert=require('node:assert/strict');
const exe=path.resolve(process.argv[2]);
const fail=process.argv[3]==='--invalid-summary';
const burst=process.argv[3]==='--burst';
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'memo-v2-'));
const root=path.join(tmp,'work'),dest=path.join(tmp,'.config/opencode');
fs.mkdirSync(root);
const env={USERPROFILE:tmp,HOME:tmp,APPDATA:tmp,LOCALAPPDATA:tmp,XDG_CONFIG_HOME:path.join(tmp,'.config'),XDG_DATA_HOME:path.join(tmp,'data'),XDG_CACHE_HOME:path.join(tmp,'cache'),XDG_STATE_HOME:path.join(tmp,'state'),TEMP:tmp,TMP:tmp,PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,FIXTURE_KEY:'dummy'};
Object.assign(process.env,env);
require('./install.cjs')(dest);
const notes=require('./skills/memo-recall/notes.cjs');
const {home}=notes.inProject(root,{op:'where'});
require('./skills/memo-recall/access.cjs').write(home,{version:1,manual:false,providers:['fixture'],review:true,learn:['fixture'],suggest:['fixture']});
const plugin=path.join(dest,'plugins/project-memory/index.js');
fs.appendFileSync(plugin,`\nfunction trace(x){fs.appendFileSync(${JSON.stringify(path.join(tmp,'events'))},JSON.stringify(x)+'\\n')}`);
fs.writeFileSync(plugin,fs.readFileSync(plugin,'utf8').replace('if(ctx.event?.subscribe)',`trace('ready');
  let step=0;
  for(const name of ['prompt','context','compaction']) await ctx.session.hook(name,e=>{
    trace([name,e.model?.providerID,!!e.messageID,e.messages?.filter(m=>m.role==='user').map(m=>[!!m.id,m.content?.length,m.content?.[0]?.type,!!m.content?.[0]?.synthetic])]);
    if(${burst} && name==='prompt' && e.prompt.text.startsWith('Từ nay')) void (async()=>{
      for(const text of ['Always use biome for frontend','Check the build.']) await ctx.session.prompt({sessionID:e.sessionID,text});
    })().catch(()=>trace('queue failed'));
    if(!${burst} && name==='context') void (async()=>{
      const sessionID=e.sessionID;
      const text=['This project uses Vitest for CI.', 'Dự án này dùng vitest cho CI.'][step++];
      if(text) return ctx.session.prompt({sessionID,text});
      if(step!==3) return;
      await ctx.session.compact({sessionID});
      await ctx.session.prompt({sessionID,text:'Finish the fixture.'});
    })().catch(err=>trace(String(err).slice(0,120)));
  });
  if(ctx.event?.subscribe)`).replace('const id=event.data?.sessionID;',`trace([event.type,!!event.location?.directory,event.data?.model?.providerID,event.data?.error]);const id=event.data?.sessionID;`));
let calls=0;
const server=http.createServer(async(req,res)=>{
  let input='';for await(const c of req)input+=c;calls++;
  const content=input.includes('## Objective') ? '## Objective\n- Test\n## Requirements\n- Test\n## Decisions\n- None\n## Work State\n### Completed\n- Test\n### Active\n- None\n### Blocked\n- None\n## Next Move\n1. Test\n## Relevant Files\n- None\n## Important Context\n- None' : 'Acknowledged.';
  res.writeHead(200,{'Content-Type':'text/event-stream'});
  for(const [delta,finish_reason] of [[{role:'assistant',content:fail?'Acknowledged.':content},null],[{},'stop']]) res.write('data: '+JSON.stringify({id:'demo',object:'chat.completion.chunk',created:1700000000,model:'demo',choices:[{index:0,delta,finish_reason}]})+'\n\n');
  res.end('data: [DONE]\n\n');
});
server.listen(0,'127.0.0.1',async()=>{
  try {
    fs.writeFileSync(path.join(dest,'opencode.json'),JSON.stringify({model:'fixture/demo',providers:{fixture:{env:['FIXTURE_KEY'],package:'@opencode/ai/providers/openai-compatible',settings:{baseURL:`http://127.0.0.1:${server.address().port}/v1`},models:{demo:{modelID:'demo'}}}}}));
    const run=(text)=>new Promise((resolve,reject)=>{const child=cp.execFile(exe,['run','--standalone','-m','fixture/demo',text],{cwd:root,env,timeout:45000},(e,o,s)=>{if(e)console.log(s.slice(-350));e?reject(e):resolve()});child.stdin.end()});
    await run('Từ nay dùng pnpm cho CI');
    const rows=notes.review(root,{op:'list'}).notes;
    if(burst) {
      assert.deepEqual(rows.map(n=>n.id).sort(),['learned-formatter-frontend','learned-package-manager-ci']);
      assert.ok(rows.every(n=>!n.confirmed));
      console.log('PASS: queued prompts');return;
    }
    assert.deepEqual(rows.map(n=>n.id),['learned-package-manager-ci']);
    assert.ok(!rows[0].confirmed);
    assert.deepEqual(notes.suggestions(home,'fixture','list').map(n=>n.code),fail?[]:['vitest:ci']);
    assert.ok(fs.readFileSync(path.join(tmp,'events'),'utf8').includes(fail?'session.compaction.failed':'session.compaction.ended'));
    console.log('PASS: standalone host',fail?'failed summary':'applied summary');
  } catch (error) {console.error(error.message.slice(0,250));process.exitCode=1} finally {
    console.log('requests',calls,fs.existsSync(path.join(tmp,'events'))?fs.readFileSync(path.join(tmp,'events'),'utf8').slice(-850):'no hooks');
    server.close();fs.rmSync(tmp,{recursive:true,force:true,maxRetries:12});
  }
});
