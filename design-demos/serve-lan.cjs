'use strict';
/* Serves this folder on the local network: node serve-lan.cjs [port] */
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const ROOT=__dirname,PORT=process.argv[2]===undefined?8080:Number(process.argv[2]);
if(!Number.isInteger(PORT)||PORT<0||PORT>65535){console.error('Choose a port from 0 to 65535. Example: npm run start:lan -- 8081');process.exit(1)}
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.json':'application/json','.svg':'image/svg+xml'};
function printUrls(port){
  console.log(`Local: http://localhost:${port}/roki.html`);
  for(const [name,addresses] of Object.entries(os.networkInterfaces()))for(const l of addresses||[])if(l.family==='IPv4'&&!l.internal)console.log(`${name}: http://${l.address}:${port}/roki.html   http://${l.address}:${port}/supplier.html`);
}
/* An older copy may already be running. Verify its actual app page rather than stopping an unknown process. */
function isOurDemo(port){return new Promise(resolve=>{
  const request=http.get({hostname:'127.0.0.1',port,path:'/roki.html'},response=>{
    const chunks=[];let size=0;
    response.on('data',chunk=>{size+=chunk.length;if(size>512*1024){request.destroy();resolve(false)}else chunks.push(chunk)});
    response.on('end',()=>resolve(response.statusCode===200&&Buffer.concat(chunks).equals(fs.readFileSync(path.join(ROOT,'roki.html')))));
    response.on('error',()=>resolve(false));
  });
  request.setTimeout(2000,()=>{request.destroy();resolve(false)});
  request.on('error',()=>resolve(false));
})}
const server=http.createServer((req,res)=>{
  const rel=decodeURIComponent(new URL(req.url,'http://x').pathname).replace(/^\/+/,'')||'roki.html',file=path.resolve(ROOT,rel);
  if(rel==='favicon.ico'){res.writeHead(204).end();return}
  if(!file.startsWith(ROOT+path.sep)){res.writeHead(403).end();return}
  fs.readFile(file,(e,d)=>{if(e){res.writeHead(404).end('Not found');return}res.writeHead(200,{'Content-Type':TYPES[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(d)});
});
server.on('error',async error=>{
  if(error.code==='EADDRINUSE'){
    if(await isOurDemo(PORT)){
      console.log(`WEBPARK demo is already running on port ${PORT}. Open the links below; no second server is needed.`);
      printUrls(PORT);
    }else{
      console.error(`Port ${PORT} is used by another program. That program has been left running.`);
      console.error(`Use a different port: npm run start:lan -- ${PORT===8081?8082:8081}`);
      process.exitCode=1;
    }
  }else{console.error(`Cannot start WEBPARK demo: ${error.message}`);process.exitCode=1}
});
server.listen(PORT,'0.0.0.0',()=>{
  console.log(`WEBPARK demo is running on port ${server.address().port}. Keep this process running while testing.`);
  printUrls(server.address().port);
});
