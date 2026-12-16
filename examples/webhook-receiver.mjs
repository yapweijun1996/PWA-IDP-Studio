// Local smoke receiver only. A production consumer should store event IDs durably.
import { createServer } from 'node:http';
import { verifyWebhook } from '../public/sdk/idp.mjs';

const secret=process.env.IDP_WEBHOOK_SECRET;
if(!secret || secret.trim().length<32) throw new Error('Set IDP_WEBHOOK_SECRET');
const seen=new Set();
createServer(async(req,res)=>{
  const reply=code=>{res.writeHead(code);res.end();};
  if(req.method!=='POST'||req.url!=='/events') return reply(404);
  try {
    let size=0;
    const chunks=[];
    for await(const chunk of req){
      size+=chunk.length;
      if(size>4096)return reply(413);
      chunks.push(chunk);
    }
    const body=Buffer.concat(chunks);
    if(!verifyWebhook(body,req.headers,secret))return reply(401);
    const {event_id,event}=JSON.parse(body);
    if(!event_id||!['job.done','job.failed','job.cancelled'].includes(event))return reply(400);
    if(!seen.has(event_id)){
      seen.add(event_id);
      console.log('Verified',event);
    }
    reply(204);
  } catch {reply(400);}
}).listen(9090,'127.0.0.1',()=>console.log('Listening on loopback port 9090'));
