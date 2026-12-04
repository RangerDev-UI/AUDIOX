import catalog from './catalog.mjs';
import {ingest,normalize} from './engine.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const HOUR=3600000;
export async function readProvider(env,now=Date.now(),fetcher=fetch){
  const target=new URL(env.PRICE_FEED_URL);
  if(target.protocol!=='https:'||target.username||target.password)throw Error('invalid configuration');
  const headers={Accept:'application/json'};
  if(env.PRICE_FEED_TOKEN)headers.Authorization=`Bearer ${env.PRICE_FEED_TOKEN}`;
  const r=await fetcher(target,{headers,redirect:'error',signal:AbortSignal.timeout(7000)});
  if(!r.ok||!r.body)throw Error('provider unavailable');
  const reader=r.body.getReader(), decoder=new TextDecoder();let total=0,body='';
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>500000){await reader.cancel();throw Error('feed too large')}body+=decoder.decode(value,{stream:true})}}finally{reader.releaseLock()}
  const result=ingest(catalog,JSON.parse(body+decoder.decode()),now);
  if(!result.accepted)throw Error('no valid offers');
  return result;
}
export async function sync(env,now=Date.now(),fetcher=fetch){
  if(!env.DB)throw Error('D1 not configured');
  const id=crypto.randomUUID();let status='ok',message='success',result=null;
  try{if(!env.PRICE_FEED_URL){status='unconfigured';message='Authorized feed not configured'}else result=await readProvider(env,now,fetcher)}catch{status='failed';message='Provider unavailable or invalid feed'}
  const db=env.DB, finished=Math.max(now,Date.now());
  const statements=[db.prepare('INSERT INTO sync_runs(id,started_at,finished_at,status,message,payload) VALUES(?,?,?,?,?,?)').bind(id,now,finished,status,message,result?JSON.stringify(result):null)];
  if(result){
    const rows=result.products.flatMap(p=>p.offers.map(o=>({id:p.id,...o,v:normalize(o.variant),c:normalize(o.channel),observedAt:new Date(o.observedAt).toISOString()})));
    statements.push(db.prepare(`INSERT OR IGNORE INTO price_history(product_id,shop,variant_key,channel_key,observed_at,price,stock,url,variant,channel)
      SELECT json_extract(value,'$.id'),json_extract(value,'$.shop'),json_extract(value,'$.v'),json_extract(value,'$.c'),json_extract(value,'$.observedAt'),json_extract(value,'$.price'),json_extract(value,'$.stock'),json_extract(value,'$.url'),json_extract(value,'$.variant'),json_extract(value,'$.channel') FROM json_each(?)`).bind(JSON.stringify(rows)));
  }
  // Keep 90 days of history and logs, plus the last successful snapshot even if older.
  statements.push(db.prepare('DELETE FROM price_history WHERE observed_at < ?').bind(new Date(now-90*24*HOUR).toISOString()));
  statements.push(db.prepare("DELETE FROM sync_runs WHERE started_at < ? AND id NOT IN (SELECT id FROM sync_runs WHERE status='ok' ORDER BY started_at DESC,id DESC LIMIT 1)").bind(now-90*24*HOUR));
  await db.batch(statements);
  return {status,accepted:result?.accepted??0};
}
export async function getPrices(env,now=Date.now()){
  if(!env.DB)return {schema:2,products:[],accepted:0,rejected:0,sync:{state:'unconfigured',lastAttempt:null,lastSuccess:null,nextExpected:null}};
  const row=await env.DB.prepare(`SELECT
    (SELECT status FROM sync_runs ORDER BY started_at DESC,id DESC LIMIT 1) AS status,
    (SELECT started_at FROM sync_runs ORDER BY started_at DESC,id DESC LIMIT 1) AS attempt,
    (SELECT started_at FROM sync_runs WHERE status='ok' ORDER BY started_at DESC,id DESC LIMIT 1) AS success,
    (SELECT payload FROM sync_runs WHERE status='ok' ORDER BY started_at DESC,id DESC LIMIT 1) AS payload`).first();
  const data=row?.payload?JSON.parse(row.payload):{schema:2,products:[],accepted:0,rejected:0};
  const state=!env.PRICE_FEED_URL?'unconfigured':!row?.status?'pending':row.status==='failed'?'failed':row.status==='unconfigured'?'pending':now-row.success>2*HOUR?'delayed':'ok';
  const iso=t=>t==null?null:new Date(t).toISOString();
  return {...data,sync:{state,lastAttempt:iso(row?.attempt),lastSuccess:iso(row?.success),nextExpected:iso((Math.floor(now/HOUR)+1)*HOUR)}};
}
export default {async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname!=='/api/prices')return env.ASSETS.fetch(request);
  if(request.method!=='GET')return reply({error:'Method not allowed'},405);
  try{return reply(await getPrices(env))}catch{return reply({error:'Database unavailable'},503)}
},async scheduled(controller,env){await sync(env,controller.scheduledTime)}};
