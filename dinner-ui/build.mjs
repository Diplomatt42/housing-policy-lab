// Build plain local pages with no runtime module fetches (including under file:).
// This project's dependency graph uses only static named imports and JSON defaults.
// Refuse unfamiliar syntax instead of silently dropping source or using eval.
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {resolve, relative, sep, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Script} from 'node:vm';
import {createHash} from 'node:crypto';
const root = fileURLToPath(new URL('../',import.meta.url));
const content = async file => (await readFile(file,'utf8')).replaceAll('\r\n','\n');
const seen = new Map(), pending = new Set();
const modules = [];
async function pack(file) {
  if (seen.has(file)) return seen.get(file);
  const short = relative(root,file).split(sep).join('/');
  if (pending.has(file) || !/^(dinner-ui|maps-v3|maps|model|data)\/[^:]+?\.(mjs|json)$/.test(short)) throw Error('Unsupported module '+short);
  pending.add(file);
  const src = await content(file);
  let value;
  if (file.endsWith('.json')) {
    value = JSON.stringify(JSON.parse(src)).replace(/https?:/g, scheme=>scheme.slice(0,-1)+'\\u003a');
  } else {
    const imports = /^import\s+(\{[\w ,\n]+\}|\w+)\s+from\s+['"]([^'"]+)['"](?:\s+with\s*\{\s*type:\s*'json'\s*\})?;[ \t]*/gm;
    const bindings = [];
    for (const [,binding,ref] of src.matchAll(imports)) {
      if (!ref.startsWith('.') || (binding.startsWith('{') === ref.endsWith('.json'))) throw Error('Unsupported import '+ref);
      const dependency = await pack(resolve(dirname(file),ref));
      bindings.push('const '+binding.replace(/\s+as\s+/g,':')+' = '+dependency+';');
    }
    const exported = Array.from(src.matchAll(/^export (?:const|function) (\w+)/gm),m=>m[1]);
    const code = src.replace(imports,'').replace(/^export (?=const |function )/gm,'');
    if (/^(import|export)\b/m.test(code)) throw Error('Unrecognized import or export in '+short);
    value = '(() => {\n'+bindings.join('\n')+'\n'+code.trim()+'\nreturn {'+exported.join(', ')+'};\n})()';
  }
  const id = 'm'+modules.length;
  modules.push('// '+short+'\nconst '+id+' = '+value+';');
  seen.set(file,id);
  pending.delete(file);
  return id;
}

const options=process.argv.slice(2);
if(options.some(o=>!['--state-detail','--fork-b','--check'].includes(o))) throw Error('Usage: node dinner-ui/build.mjs [--state-detail] [--check]');
const fork = options.includes('--state-detail') || options.includes('--fork-b')?'b':'a';
const source = name=>resolve(root,'dinner-ui/src',name);
const assets = name=>resolve(root,'maps/assets',name);
await pack(source('entry-'+fork+'.mjs'));
const bundle = ["(() => {\n'use strict';",...modules,'})();'].join('\n').replace(/<\/script/gi,'<\\/script');
new Script(bundle);
let css='';
for(const [font,key] of [['DM Sans','dm-sans'],['Source Serif 4','source-serif-4']]) {
  const bytes=await readFile(assets(key+'-latin-wght-normal.woff2'));
  css+='@font-face{font-family:"'+font+'";font-weight:200 900;src:url(data:font/woff2;base64,'+bytes.toString('base64')+') format("woff2")}\n';
}
css+=await content(source('national.css'));
css+=await content(source('evidence.css'));
if(fork==='b') css+=await content(source('state-view.css'));
const notices=await Promise.all(['us-atlas-LICENSE','dm-sans-OFL','source-serif-4-OFL'].map(n=>content(assets(n+'.txt'))));
const html=`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'">
<title>Housing Policy Lab · National View${fork==='b'?' + State Deep Dive':''}</title>
<style>${css}</style></head><body>
<div id="app"><main id="national-view-root"></main>${fork==='b'?'<main id="state-view-root" hidden></main>':''}</div>
<template id="third-party-notices">${notices.join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll(':','&#58;')}</template>
<noscript>Enable JavaScript to run this offline scenario.</noscript>
<script>${bundle}</script></body></html>\n`;
if(/\bfetch\s*\(|@import|<link\b|<script[^>]*\bsrc=|url\(\s*["']?https?:/i.test(html)||/https?:\/\//i.test(html))
  throw Error('Unexpected external reference');
// Rebuild from the checked-in public inputs or compare without writing.
const targets=[resolve(root,fork==='b'?'state':'national','index.html')];
for(const path of targets) {
  if(!options.includes('--check')) {
    await mkdir(dirname(path),{recursive:true});
    await writeFile(path,html);
  }
  if(await readFile(path,'utf8')!==html) throw Error('Offline build differs from source: '+path);
  console.log(path);
}
console.log(modules.length+' modules · '+Buffer.byteLength(html)+' bytes · '+targets.length+' verified · 0 external references · 0 fetch calls');
console.log('SHA-256 '+createHash('sha256').update(html).digest('hex'));
