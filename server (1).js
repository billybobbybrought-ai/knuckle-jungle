const http=require('http'),fs=require('fs'),path=require('path'),{WebSocketServer}=require('ws'),crypto=require('crypto');
// Set OWNER_CODE in Render (Environment) to the code shown at the top of your game menu
const OWNER=String(process.env.OWNER_CODE||'').trim().toUpperCase();
const hash=v=>crypto.createHash('sha256').update(v).digest('hex').slice(0,8).toUpperCase();
const roles=new Map(),bans=new Map(); // code -> role, code -> hashed IP
const roleOf=c=>OWNER&&c===OWNER?'owner':roles.get(c)||'';
const isCode=c=>typeof c==='string'&&/^[0-9A-F]{8}$/.test(c);
const banned=s=>roleOf(s.code)!=='owner'&&(bans.has(s.code)||[...bans.values()].includes(s.ip));
function refresh(){for(const s of wss.clients)if(s.code&&roleOf(s.code)!=='owner')send(s,{t:'you',code:s.code,role:roleOf(s.code)});}
function tellOwners(){for(const s of wss.clients)if(s.code&&roleOf(s.code)==='owner')send(s,{t:'lists',roles:[...roles],bans:[...bans]});}
function enforce(){for(const s of wss.clients)if(s.code&&banned(s))s.close(4003,'banned');}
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
  s.ip=hash(OWNER+String(q.headers['cf-connecting-ip']||q.headers['x-forwarded-for']||q.socket.remoteAddress).split(',')[0]);
  s.on('message',m=>{let d;try{d=JSON.parse(m);}catch{return;}
    if(!d||typeof d!=='object')return;
    if(typeof d.hello==='string'){if(s.code)return;s.code=hash(d.hello);if(banned(s))return s.close(4003,'banned');
      console.log('JOIN',name,s.code,'players in room:',room.size);
      return send(s,{t:'you',code:s.code,role:roleOf(s.code)});}
    if(!s.code)return;
    if(typeof d.voiceOn==='boolean'){s.voice=d.voiceOn;return;}
    if(typeof d.voice==='string'){const now=Date.now();if(now-(s.vt||0)>1000){s.vt=now;s.vn=0;}
      if(!s.voice||d.voice.length>3000||++s.vn>40)return;
      for(const[k,o]of room)if(k!==id&&o.voice&&o.bufferedAmount<32000)send(o,{t:'v',id,a:d.voice});return;}
    const me=roleOf(s.code);
    if(d.sync){if(me!=='owner')return;
      for(const[c,r]of[].concat(d.sync.roles||[]).slice(0,100))if(isCode(c)&&(r==='mod'||r==='tester'))roles.set(c,r);
      for(const[c,ip]of[].concat(d.sync.bans||[]).slice(0,200))if(isCode(c)&&isCode(ip))bans.set(c,ip);
      enforce();refresh();return tellOwners();}
    if(d.admin){const{act,id:to,role}=d.admin;if(me!=='owner'&&me!=='mod')return;
      if(act==='unban'){if(me==='owner'){bans.clear();tellOwners();}return;}
      const t=room.get(to);if(!t||!t.code||t===s)return;const their=roleOf(t.code);
      if(their==='owner'||(me==='mod'&&their==='mod'))return;
      console.log('ADMIN',JSON.stringify({time:new Date().toISOString(),by:s.code,act,role,target:t.code}));
      if(act==='kick')t.close(4001,'kicked');
      else if(act==='ban'){bans.set(t.code,t.ip);roles.delete(t.code);enforce();tellOwners();}
      else if(act==='tokens'&&me==='owner')send(t,{t:'tokens',n:100});
      else if(act==='role'&&me==='owner'){if(role==='mod'||role==='tester')roles.set(t.code,role);else roles.delete(t.code);send(t,{t:'you',code:t.code,role:roleOf(t.code)});tellOwners();}
      return;}
    if(d.report){const now=Date.now();if(now-(s.reported||0)<5000)return;s.reported=now;
      console.log('REPORT',JSON.stringify({time:new Date(now).toISOString(),room:name,from:id,about:d.report}));return;}
    s.last=d;s.count=(s.count||0)+1;
    for(const[k,o]of room)if(k!==id)send(o,{t:'p',id,d,role:me,code:s.code});});
  s.on('close',()=>{room.delete(id);for(const o of room.values())send(o,{t:'leave',id});if(!room.size)rooms.delete(name);});
});
setInterval(()=>{for(const s of wss.clients){if(!s.alive){s.terminate();continue;}s.alive=false;s.ping();}},15000);
// Every 15 seconds, log what each player is sending
setInterval(()=>{for(const[name,room]of rooms)for(const s of room.values()){if(!s.code)continue;const d=s.last||{},v=Array.isArray(d.v)?d.v:[];
  console.log('STATUS',name,s.code,'map='+d.m,'x='+v[0],'z='+v[2],'updates='+(s.count||0));s.count=0;}},15000);
server.listen(process.env.PORT||3000,()=>console.log('Knuckle Jungle running'));
