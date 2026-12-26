const http=require('http'),fs=require('fs'),path=require('path'),{WebSocketServer}=require('ws');
const PUB=path.join(__dirname,'public'),MAX=12,rooms=new Map();
const TYPES={'.html':'text/html; charset=utf-8','.webmanifest':'application/manifest+json','.png':'image/png','.json':'application/json'};
const server=http.createServer((q,r)=>{
  let p=q.url.split('?')[0];if(p==='/')p='/index.html';
  const f=path.join(PUB,path.normalize(p));
  if(!f.startsWith(PUB+path.sep)){r.writeHead(403);return r.end();}
  fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);return r.end('Not found');}
    r.writeHead(200,{'Content-Type':TYPES[path.extname(f)]||'application/octet-stream'});r.end(d);});
});
const wss=new WebSocketServer({server,maxPayload:4096});
let next=0;
const send=(s,o)=>s.readyState===1&&s.send(JSON.stringify(o));
wss.on('connection',(s,q)=>{
  const name=new URL(q.url,'http://x').searchParams.get('room')||'';
  if(!/^[\w-]{1,40}$/.test(name))return s.close();
  const room=rooms.get(name)||new Map();
  if(room.size>=MAX)return s.close(4000,'full');
  rooms.set(name,room);
  const id='p'+String(++next).padStart(9,'0');
  send(s,{t:'hi',id,peers:[...room.keys()]});
  for(const o of room.values())send(o,{t:'join',id});
  room.set(id,s);s.alive=true;s.on('pong',()=>s.alive=true);s.on('error',()=>{});
  s.on('message',m=>{let d;try{d=JSON.parse(m);}catch{return;}
    if(!d||typeof d!=='object')return;
    for(const[k,o]of room)if(k!==id)send(o,{t:'p',id,d});});
  s.on('close',()=>{room.delete(id);for(const o of room.values())send(o,{t:'leave',id});if(!room.size)rooms.delete(name);});
});
setInterval(()=>{for(const s of wss.clients){if(!s.alive){s.terminate();continue;}s.alive=false;s.ping();}},15000);
server.listen(process.env.PORT||3000,()=>console.log('Knuckle Jungle running'));
