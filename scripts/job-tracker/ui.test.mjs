import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const root=new URL('../../docs/job-tracker/',import.meta.url);
const html=await readFile(new URL('index.html',root),'utf8'),context=vm.createContext({Intl,Date,crypto,URL});
for(const f of ['model.js','wire.js'])vm.runInContext(await readFile(new URL('app/'+f,root),'utf8'),context);
const {M,W}=vm.runInContext('({M:TrackerModel,W:TrackerWire})',context);
const sample=M.sampleWorkspace('alex');assert.equal(sample.positions.length,12);
assert.ok(!('connection' in sample)&&!('messages' in sample));assert.equal(sample.theme,'dark');
const r=sample.positions[0];r.requisition='REQ-8';r.fitNotes='Review';sample.applications[0].resumeName='Example.pdf';
const round=W.read(W.write(sample),{theme:'white'}),p=round.positions[0];
assert.equal(p.requisition,'REQ-8');assert.equal(p.fitNotes,'Review');assert.equal(round.applications[0].resumeName,'Example.pdf');
assert.equal(round.applications[0].history.length,sample.applications[0].history.length);
assert.equal(round.theme,'white');const next=M.saveCompany(round,{name:'Test company'}).record.id;assert.ok(Number(next)>0);
assert.equal(M.filteredPositions(round,{...round.prefs,stages:M.stages.slice(1)}).some(p=>M.stageOf(round,p.id)==='Mapped'),false);
assert.deepEqual([...html.matchAll(/data-view="([^"]+)"/g)].map(m=>m[1]),['dashboard','network','profile']);
Object.assign(context,{location:new URL('https://jobs.ronu.one/'),document:{addEventListener(){}}});
vm.runInContext(await readFile(new URL('app/tracker.js',root),'utf8'),context);
for(const [query,expected] of [['','welcome'],['?view=signup','signup'],['?view=signin','signin'],['?view=dashboard','dashboard'],['?view=dc','network'],['?view=profile','profile']]){
  context.location=new URL(query||'/', 'https://jobs.ronu.one/');
  assert.equal(vm.runInContext('routeView()',context),expected);
}
assert.match(html,/<a[^>]+href="\?view=dashboard"[^>]*>Explore demo<\/a>/);
for(const mode of ['signin','signup'])assert.ok(html.includes('href="https://jobs.ronu.one/?view='+mode+'"'));
assert.match(html,/<template id="access-template">[\s\S]*?<form id="access-form" method="post"/);
for(const [,type,s] of html.matchAll(/<(script|style)>([\s\S]+?)<\/\1>/g))assert.ok(html.includes("'sha256-"+createHash('sha256').update(s).digest('base64')+"'"),type+' CSP hash');
assert.ok(!html.includes('data-view="chat"')&&!html.includes('/api/v1/'));
console.log('Passed: shared record mapping, stable IDs, history, appearances, active navigation and production asset hashes.');
