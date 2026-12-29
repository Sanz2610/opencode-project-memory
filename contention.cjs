'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {fork}=require('node:child_process');
const assert=require('node:assert/strict');
const notes=require('./skills/memo-recall/notes.cjs');
if (process.send && process.argv[2]==='worker') {
  const id='writer-'+process.argv[3];
  let rev, retries=0;
  for (let i=0;i<300;i++) {
    try {
      const saved=notes({op:'save',id,kind:'lesson',text:id+' iteration '+i,rev});
      rev=saved.rev;
    } catch(e) {
      // Only a pre-write contention timeout is safe to retry automatically.
      if (e.code!=='MEMO_BUSY' || ++retries>12) throw e;
      i--;
    }
  }
  if (retries) console.log(id,'busy retries:',retries);
} else {
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'memo-contention-'));
  process.env.LOCALAPPDATA=tmp;
  require('node:child_process').execFileSync(process.execPath,[require.resolve('./skills/memo-recall/access.cjs'),'set','--manual']);
  async function run() {
    const jobs=Array.from({length:8},(_,i)=>new Promise(resolve=>{
      const child=fork(__filename,['worker',String(i)],{timeout:60000});
      child.once('exit',code=>resolve(code));
    }));
    const codes=await Promise.all(jobs);
    assert.deepEqual(codes,Array(8).fill(0));
    for(let i=0;i<8;i++) assert.equal(notes({op:'get',id:'writer-'+i}).text,'writer-'+i+' iteration 299');
    assert.equal(fs.readdirSync(notes({op:'where'}).home).length,9);
    console.log('PASS: 8 writers, 2400 updates and no remaining lock or temporary files.');
  }
  run().finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));
}
