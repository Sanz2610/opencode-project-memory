'use strict';
// Deterministic synthetic cases. Never read the real store.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const notes = require('./skills/memo-recall/notes.cjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'memo-bench-'));
process.env.LOCALAPPDATA = tmp;
try {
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
} finally {
  fs.rmSync(tmp,{recursive:true,force:true});
}
