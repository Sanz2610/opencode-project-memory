'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const install=require('./install.cjs');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'opencode-install-'));
const dest=path.join(temp,'Mô phỏng Windows','.config','opencode');
function run(exe,args){execFileSync(exe,args,{cwd:__dirname,stdio:'inherit',timeout:45000});}
try {
  fs.mkdirSync(dest,{recursive:true});
  const canary=path.join(dest,'opencode.json');
  fs.writeFileSync(canary,'untouched');
  const different=path.join(dest,'commands','recall.md');
  fs.mkdirSync(path.dirname(different));
  fs.writeFileSync(different,'custom');
  assert.throws(()=>install(dest),/conflicting/);
  assert.ok(!fs.existsSync(path.join(dest,'skills')));
  assert.equal(fs.readFileSync(different,'utf8'),'custom');
  fs.unlinkSync(different);
  assert.match(install(dest),/12 files/);
  assert.match(install(dest),/0 files/);
  fs.writeFileSync(different,'older version');
  assert.throws(()=>install(dest,'uninstall'),/conflicting/);
  const backup=install(dest,'update').split('backup: ')[1];
  assert.equal(fs.readFileSync(path.join(backup,'commands','recall.md'),'utf8'),'older version');
  install(dest,'check');
  run(process.execPath,['auto-test.mjs',dest]);
  run('powershell.exe',['-NoProfile','-NonInteractive','-File','standalone-test.ps1','-Skills',path.join(dest,'skills')]);
  install(dest,'uninstall');
  assert.equal(fs.existsSync(different),false);
  assert.equal(fs.readFileSync(canary,'utf8'),'untouched');
  assert.match(install(dest),/12 files/);
  console.log('PASS: isolated install, conflicts, reinstall, update, backup, uninstall, user configuration preserved.');
} finally {fs.rmSync(temp,{recursive:true,force:true});}
