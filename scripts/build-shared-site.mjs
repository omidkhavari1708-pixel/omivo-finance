import { readFile, readdir, mkdir, writeFile, cp } from 'node:fs/promises';
import path from 'node:path';
const root = process.cwd();
const output = path.join(root, 'site-dist');
const files = {};
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
async function collect(directory) {
  for (const entry of await readdir(directory,{withFileTypes:true})) {
    const filename = path.join(directory,entry.name);
    if (entry.isDirectory()) await collect(filename);
    else files['/'+path.relative(path.join(root,'dist'),filename).split(path.sep).join('/')] = {type:types[path.extname(filename)]||'application/octet-stream',data:(await readFile(filename)).toString('base64')};
  }
}
await collect(path.join(root,'dist'));
let source = await readFile(path.join(root,'server/index.mjs'),'utf8');
source = source.replace('return env.ASSETS.fetch(request);',`return serveAsset(request);`);
source += `\nconst assets = ${JSON.stringify(files)};\nfunction serveAsset(request) {
  const url = new URL(request.url);
  if(url.pathname === '/' && !url.searchParams.has('mode')) return Response.redirect(url.origin + '/?mode=team',302);
  if(!['GET','HEAD'].includes(request.method)) return new Response('Method not allowed',{status:405});
  const asset = assets[url.pathname] || assets['/index.html'];
  const bytes = Uint8Array.from(atob(asset.data),character=>character.charCodeAt(0));
  return new Response(request.method==='HEAD'?null:bytes,{headers:{'Content-Type':asset.type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
}\n`;
await mkdir(path.join(output,'server'),{recursive:true});
await mkdir(path.join(output,'.openai'),{recursive:true});
await writeFile(path.join(output,'server/index.js'),source);
await cp(path.join(root,'.openai/hosting.json'),path.join(output,'.openai/hosting.json'));
await cp(path.join(root,'drizzle'),path.join(output,'drizzle'),{recursive:true});
console.log('Packaged shared ledger Worker with D1 migrations.');
