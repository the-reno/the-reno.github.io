import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const base=new URL('../../docs/job-tracker/',import.meta.url);
const asset=name=>readFile(new URL('app/'+name,base),'utf8').then(s=>s.replace(/\r\n/g,'\n'));
const hash=s=>"'sha256-"+createHash('sha256').update(s).digest('base64')+"'";
const template=await asset('index.html'),css=await asset('tracker.css');
const tags=[...template.matchAll(/  <script defer src="([\w.-]+)"><\/script>\n/g)];
const scripts=await Promise.all(tags.map(m=>asset(m[1])));
if(!tags.length||scripts.some(s=>/<\/script/i.test(s)))throw Error('Invalid script sources');
let page=template.replace(/  <script defer src="[\w.-]+"><\/script>\n/g,'')
  .replace('<link rel="stylesheet" href="tracker.css">',()=>'<style>'+css+'</style>')
  .replace("script-src 'self'","script-src "+scripts.map(hash).join(' '))
  .replace("style-src 'self'","style-src "+hash(css));
page=page.replace('</body>',()=>scripts.map(s=>'<script>'+s+'</script>').join('\n')+'\n</body>');
await writeFile(new URL('index.html',base),page);
