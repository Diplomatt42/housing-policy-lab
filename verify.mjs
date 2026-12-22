// No installs, credentials, remote calls or writes.
import {spawnSync} from 'node:child_process';
import {readdirSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const cwd = fileURLToPath(new URL('.',import.meta.url));
for (const args of [
  ['--test',...readdirSync(cwd+'tests').filter(n=>n.endsWith('.test.mjs')).sort().map(n=>'tests/'+n)],
  ['audit/replay-51.mjs','--check'],
  ['dinner-ui/build.mjs','--check'],
  ['dinner-ui/build.mjs','--fork-b','--check']
]) {
  const run = spawnSync(process.execPath,args,{cwd,stdio:'inherit'});
  if (run.error) throw run.error;
  assert.equal(run.status,0,args.join(' '));
}
for (const [dir,digest] of [['national','020b9023568062843e693e3db92a6365fdadd2178f096cd2133e800b05a73417'],['state','1ae599ab930a5b530b43665788155cadfa5c4db21f414fcc5c0e42bcbe4d2cb3']]) {
  assert.equal(createHash('sha256').update(readFileSync(cwd+dir+'/index.html')).digest('hex'),digest);
}
console.log('Verified both standalone pages against the release hashes.');
