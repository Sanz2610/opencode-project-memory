'use strict';
// Two processes try to replace the same revision after a writer has crashed.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fork, spawnSync } = require('node:child_process');
const notes = require('./skills/memo-recall/notes.cjs');
const assert = require('node:assert/strict');
const save = (text, rev) => notes({op:'save', id:'race', kind:'lesson', text, rev});
if (process.send && process.argv[2] === 'worker') {
  process.on('message', rev => {
    try {
      save('writer '+process.pid, rev);
      process.send('ok');
    } catch (e) {
      process.send(e.code || e.message);
    }
  });
} else {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'memo-race-'));
  process.env.LOCALAPPDATA = temp;
  require('node:child_process').execFileSync(process.execPath,[require.resolve('./skills/memo-recall/access.cjs'),'set','--manual']);
  const workers = [fork(__filename,['worker']), fork(__filename,['worker'])];
  async function main() {
    const {home} = notes({op:'where'});
    const lock = path.join(home,'.writing');
    const stopped = spawnSync(process.execPath,['-e','']);
    assert.equal(stopped.status,0);
    let {rev} = save('initial');
    for (let i=0; i<25; ++i) {
      fs.mkdirSync(lock);
      fs.writeFileSync(path.join(lock, stopped.pid+'-'+require('node:crypto').randomUUID()),'');
      const results = await Promise.all(workers.map(worker => new Promise(resolve => {
        worker.once('message',resolve);
        worker.send(rev);
      })));
      assert.equal(results.filter(r=>r==='ok').length,1,JSON.stringify(results));
      assert.equal(fs.existsSync(lock),false);
      rev = notes({op:'get',id:'race'}).rev;
      // Ensure a fresh revision even if the same process wins twice.
      rev = save('round '+i,rev).rev;
    }
    console.log('PASS: 25 concurrent recovery rounds, one successful update per round.');
  }
  main().finally(()=>{
    workers.forEach(worker=>worker.kill());
    fs.rmSync(temp,{recursive:true,force:true});
  });
}
