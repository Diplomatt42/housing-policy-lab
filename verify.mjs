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
for (const [dir,digest] of [['national','bcb0ea5c1fc99f3ec10d12e74055c66242c6617a148b67f3d8d2bb56eac2c49e'],['state','8e155745c08b293a267d4cce78bef9a928d9cc8aadbf50027e10bda628d43a1f']]) {
  assert.equal(createHash('sha256').update(readFileSync(cwd+dir+'/index.html')).digest('hex'),digest);
}
console.log('Verified both standalone pages against the release hashes.');
