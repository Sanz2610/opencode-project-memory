'use strict';
// Deterministic synthetic cases. Never read the real store.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const notes = require('./skills/memo-recall/notes.cjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'memo-bench-'));
process.env.LOCALAPPDATA = tmp;
try {
  require('node:child_process').execFileSync(process.execPath,[require.resolve('./skills/memo-recall/access.cjs'),'set','test','--manual']);
  const save = (id, text) => notes({op:'save', kind:'lesson', id, text});
  for (let i=0; i<40; ++i) save('topic-'+i, 'Hãy kiểm tra '+ 'x'.repeat(320)+' khi build '+i);
  const first = notes({q:'build'});
  let page = 1, calls = 0, chars = 0;
  const seen = new Set();
  while (page) {
    const result = notes({q:'build',page,mode:'scan'});
    for (const item of result.notes) seen.add(item.id);
    chars += JSON.stringify(result).length;
    calls++;
    page = result.nextPage;
    if (calls>40) throw new Error('Paging loop');
  }
  console.log({firstChars:JSON.stringify(first).length,
    keywordInPreviews:first.preview.filter(x=>x.snippet.includes('build')).length,
    fullScan:{calls,chars,unique:seen.size}});
  const assert=require('node:assert/strict');
  const query={op:'find',mode:'hints',q:'build'};
  const cache=new Map();
  const expected=notes.inProject(process.cwd(),query,cache,'test');
  function measure(store) {
    const times=[];
    for(let i=0;i<30;i++) {
      const start=performance.now();
      const result=notes.inProject(process.cwd(),query,store,'test');
      times.push(performance.now()-start);
      assert.deepEqual(result,expected);
    }
    return Number(times.sort((a,b)=>a-b)[15].toFixed(2));
  }
  console.log({medianLookupMs:{uncached:measure(undefined),warm:measure(cache)},cachedNotes:cache.size});
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
