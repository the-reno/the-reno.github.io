// Retired API URLs return a terminal response on every HTTP method.
export function onRequest(){
  return Response.json({error:'This API has been retired.'},{status:410,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
