'use strict';
// Read data only; never interpret user input as JavaScript or PowerShell.
const notes = require('./notes.cjs');
try {
  const input = require('node:fs').readFileSync(0, 'utf8').replace(/^\uFEFF/, '');
  const request = JSON.parse(input);
  if (!request || typeof request.op !== 'string') throw new TypeError();
  console.log(JSON.stringify(notes(request)));
} catch (err) {
  console.error(err instanceof SyntaxError || err instanceof TypeError ? 'Invalid JSON request.' : err.message);
  process.exitCode = 1;
}
