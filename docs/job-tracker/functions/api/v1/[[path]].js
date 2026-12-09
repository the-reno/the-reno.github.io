import {handle} from '../../../database/connector/api.js';
import {schema,files} from '../../../database/connector/resources.js';

const ready=new WeakMap();
async function initialize(db) {
  if (!ready.has(db)) {
    const migrate=async()=>{
      try {
        await db.prepare('SELECT 1 FROM api_activity LIMIT 1').first();
      } catch(err) {
        if(!/no such table: (?:main\.)?api_activity/i.test(String(err)))throw err;
        const statements=schema.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s));
        await db.batch(statements);
      }
    };
    ready.set(db,migrate().catch(e=>{ready.delete(db);throw e}));
  }
  return ready.get(db);
}

// The service binding takes over once jobs-api has been deployed separately.
// No retries across runtimes. Both paths use the same databases and session checks.
export async function onRequest({request,env}) {
  const url=new URL(request.url);
  if(url.origin!=='https://jobs.ronu.one')return new Response('Not found',{status:404});
  try {
    if(env.JOBS_API)return await env.JOBS_API.fetch(request);
    if(!env.DB||!env.JOBS_DB)throw new Error('Missing database');
    await initialize(env.DB);
    return await handle(request,env,files);
  } catch {
    return Response.json({error:'Connector unavailable.'},{status:503,headers:{'Cache-Control':'no-store'}});
  }
}
