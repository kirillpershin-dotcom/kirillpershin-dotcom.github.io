import {build} from "esbuild";
import {createHash} from "node:crypto";
import {cp,mkdir,readFile,writeFile,readdir,rm} from "node:fs/promises";
await rm("dist",{recursive:true,force:true});
await mkdir("dist",{recursive:true});
const {existsSync}=await import("node:fs");
if(existsSync("public")) await cp("public","dist",{recursive:true});
else for(const name of ["index.html","manifest.webmanifest","mark.svg","style.css","pdfjs","fonts","icons","model-worker-loader.js"])
  await cp("../"+name,"dist/"+name,{recursive:true});
await build({entryPoints:["src/app.js","src/model-worker.js"],outdir:"dist",bundle:true,format:"esm",target:"safari18",minify:true,legalComments:"eof",splitting:false,plugins:[{name:"safari-opfs-records",setup(b){b.onLoad({filter:/web-runtime\/lib\/index\.js$/},async({path})=>{
  let contents=await readFile(path,"utf8");
  const before="const writable = yield handle.createWritable();\n                try {\n                    yield writable.write(new TextEncoder().encode(JSON.stringify(record)));";
  if(!contents.includes(before))throw Error("OPFS metadata patch no longer matches runtime");
  contents=contents.replace(before,`const sync = yield this.openSyncAccessHandle(handle, "readwrite");
                if(sync !== undefined){
                    try { sync.truncate(0); sync.write(new TextEncoder().encode(JSON.stringify(record)),{at:0}); sync.flush(); }
                    finally { sync.close(); }
                    return;
                }
                const writable = yield handle.createWritable();
                try {
                    yield writable.write(new TextEncoder().encode(JSON.stringify(record)));`);
  return {contents,loader:"js"};
});}}],entryNames:"[name]"});
await cp("src/pdf-reader.js","dist/pdf-reader.js");
await cp("dist/model-worker.js","dist/model-runtime.js");
await cp(existsSync("public/model-worker-loader.js")?"public/model-worker-loader.js":"../model-worker-loader.js","dist/model-worker.js");
await cp("src/network-fetch.js","dist/network-fetch.js");
const app=(await readFile("dist/app.js","utf8")).replace('new URL("./model-worker.js", import.meta.url)','new URL("./model-worker.js", import.meta.url)');
await writeFile("dist/app.js",app);
const files=(await readdir("dist",{recursive:true,withFileTypes:true})).filter(f=>f.isFile()).map(f=>f.parentPath.slice(5)+"/"+f.name).map(p=>"./"+p.replace(/^\//,""));
const core=files;
core.push("./");
const version=createHash("sha256").update(await readFile("dist/app.js")).update(await readFile("dist/model-worker.js")).update(await readFile("dist/model-runtime.js")).digest("hex").slice(0,12);
await writeFile("dist/sw.js",`const CACHE="folio-local-${version}";
const FILES=${JSON.stringify(core)};
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));
self.addEventListener("fetch",event=>{
 const url=new URL(event.request.url),scope=new URL(self.registration.scope);
 if(event.request.method!=="GET"||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  const key=event.request.mode==="navigate"?new Request(scope.href):event.request;
  try{
   const response=await fetch(key);
   if(response.ok)await cache.put(key,response.clone());
   return response;
  }catch(error){const saved=await cache.match(key);if(saved)return saved;throw error;}
 })());
});`);
await writeFile("dist/.nojekyll","");
console.log("Built Folio local",core.length,"offline assets");
