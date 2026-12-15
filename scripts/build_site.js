'use strict';
/** Generate GitHub Pages files using the same renderers as client-side navigation. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const site = path.join(root, 'docs');
const context = vm.createContext({URL});
for (const file of ['page-content.js', 'content.js', 'routes.js', 'main-pages.js', 'project.js', 'narrative.js']) {
  vm.runInContext(fs.readFileSync(path.join(site, file), 'utf8'), context, {filename: file});
}
const run = code => vm.runInContext(code, context);
const template = fs.readFileSync(path.join(__dirname, 'site-shell.html'), 'utf8');
const routes = run("['all', ...SITE.sectionOrder].map(pageId => ({pageId, path: routeFor(pageId)})).concat(TOPICS.map(topic => ({topic, path: topicPath(topic.id)})))");
const outputs = new Map();
for (const route of routes) {
  context.route = route;
  const metadata = run('routeMetadata(route)');
  let browse = '', reader = '', readerAttrs = 'hidden';
  if (route.topic) {
    context.article = JSON.parse(fs.readFileSync(path.join(site, route.topic.articleFile), 'utf8'));
    reader = run('narrativeMarkup(route.topic, narrativeSectionsMarkup(narrativeSections(article, route.topic.id)))');
    readerAttrs = run('`data-topic-id="${esc(route.topic.id)}" data-article-version="${esc(route.topic.articleVersion)}"`');
  } else {
    browse = run('`<section class="index-hero" id="page-intro" aria-labelledby="page-title">${mainHero(route.pageId)}</section><section class="page-collection" id="page-collection" aria-labelledby="collection-title"${pageCollection(route.pageId) ? "" : " hidden"}>${pageCollection(route.pageId)}</section>`');
  }
  // The hidden browse shell is needed when navigating from an article to a section.
  if (!browse) browse = '<section class="index-hero" id="page-intro" aria-labelledby="page-title"></section><section class="page-collection" id="page-collection" aria-labelledby="collection-title"></section>';
  context.active = route.topic?.section || route.pageId;
  const values = {
    TITLE: metadata.title, DESCRIPTION: metadata.description, CANONICAL: metadata.canonical,
    NAV: run("['all', ...SITE.sectionOrder].map(id => `<a href=\"${routeFor(id)}\" data-section=\"${id}\"${id === active ? ' aria-current=\"page\"' : ''}>${esc(MAIN_PAGES[id].name)}</a>`).join('')"),
    BROWSE_ATTRS: route.topic ? 'hidden' : `data-page="${route.pageId}"`, BROWSE: browse,
    READER_ATTRS: readerAttrs, READER_CLASS: route.topic ? ' story-reader' : '', READER: reader,
    PROGRESS_ATTRS: route.topic ? '' : 'hidden'
  };
  for (const key of ['TITLE', 'DESCRIPTION', 'CANONICAL']) {
    context.value = values[key]; values[key] = run('esc(value)');
  }
  let pageTemplate = template;
  // Refresh homepage assets for this promotion without changing other page layouts.
  if (route.pageId === 'all') {
    pageTemplate = pageTemplate.replace(/\/(page-content\.js|main-pages\.(?:js|css))\?v=[^"]+/g,
      (_, asset) => '/' + asset + '?v=20261022-section-promos1');
    pageTemplate = pageTemplate.replace(/\/main-pages\.css\?v=[^"]+/, '/main-pages.css?v=20261022-section-promos1');
  }
  // Refresh shared catalogue, Maker selection and link validation on every entry
  // point so client-side navigation can reach the new guide from existing pages.
  pageTemplate = pageTemplate.replace(/\/(content\.js|page-content\.js|project\.js)\?v=[^"]+/g,
    (_, asset) => '/' + asset + '?v=20261126-case-1');
  // Keep the Markets article and shared reader synchronized across entry points.
  pageTemplate = pageTemplate.replace(/\/(content\.js|page-content\.js|(?:main-pages|narrative)\.(?:js|css))\?v=[^"]+/g,
    (_, asset) => '/' + asset + '?v=20261126-cash-article1');
  pageTemplate = pageTemplate.replace(/\/content\.js\?v=[^"]+/, '/content.js?v=20261126-case-1');
  if (route.pageId === 'all' && !route.topic) {
    const featureStyle = `<style>
#browse-page:not([data-page="all"]) #westfield-feature{display:none}
#westfield-feature{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:center;font:15px/1.5 "Segoe UI",Arial,sans-serif}
#westfield-feature h2{font:30px/1.2 Consolas,monospace;letter-spacing:-1px}
#westfield-feature p{font-size:15px;max-width:512px}
#westfield-feature p a{text-decoration:underline;text-underline-offset:3px}
#westfield-feature .cta{display:inline-block}
#westfield-feature small{display:block;font-size:12px}
#westfield-feature svg{display:block;width:100%;height:auto}
#westfield-feature a:focus-visible{outline:2px solid black;outline-offset:3px}
@media(max-width:800px){#westfield-feature{grid-template-columns:1fr}}
@media(prefers-reduced-motion:reduce){#westfield-feature #feature-train{transform:translateX(175px)}}
#westfield-feature{background:#ff873b;color:#101114;padding:24px 30px;gap:18px;border:0}
#westfield-feature .tag{color:inherit;font:bold 11px/1.3 Consolas,monospace;letter-spacing:1.5px}
#westfield-feature h2{font-weight:bold;margin:7px 0 10px}
#westfield-feature span,#westfield-feature p,#westfield-feature p a,#westfield-feature small{color:inherit}
#westfield-feature p{margin:7px 0;line-height:1.45}
#westfield-feature .cta{background:#101114;color:#fff;padding:9px 15px;border:0;border-radius:4px;font:bold 15px/1.4 "Segoe UI",Arial,sans-serif;letter-spacing:0;margin-top:6px}
#westfield-feature .cta:hover{background:#303136}
#westfield-feature p a:hover{text-decoration-thickness:2px}
#westfield-feature small{margin-top:10px}
#westfield-feature figure{padding:0;margin:0}
@media(max-width:800px){#westfield-feature{padding:21px 18px;gap:5px}#westfield-feature figure{width:min(100%,430px);margin:auto}#westfield-feature h2{font-size:clamp(19px,6vw,26px)}}

</style>`;
    const feature = `<article id="westfield-feature" aria-label="Featured project"><div><div class=tag>FEATURED PROJECT</div><h2>Westfield <span>⇄</span> New York</h2><p>When my train was late, I couldn’t always find what I needed on the <a href="https://www.njtransit.com/">NJ Transit website</a>. So I built this page to check delays and connections in one place.</p><p>It’s still a work in progress, but it’s working well for me.</p><a class=cta href="/trains/">Check the trains →</a><small>Data from <a href="https://www.njtransit.com/" style="text-decoration:underline">NJ TRANSIT</a> · <a style="text-decoration:underline" href="https://www.njtransit.com/dv-to">DepartureVision ↗</a> · Independent project by Ronu.one</small></div>
<figure><a href="/trains/" aria-label="Open Westfield Trains"><svg viewBox="0 0 500 205" role=img aria-label="Illustration of the route from Westfield through Newark to New York Penn">
<g fill="none" stroke="#603214" stroke-width="1.4" stroke-linejoin="round"><path d="M10 131h9v-19l19-16 19 16v19h8V99h5V85l6-12 6 12v14h6v32h14v-17l16-12 16 12v17h94v-18h7V94h18v37h6V83h7v-9h9v9h6v48h9V96h13v35h26v-21h20v21h8V86h12v45h6V65h5v-9h8v9h5v66h5V82h14v49h8V60h5V47h4V32h3V17v15h3v15h4v13h5v71h6V77h12v54h6V51h6V41l8-8v98h12"/><path stroke="#80421c" d="M26 131v-15h23v15m57 0v-12h23v12m111-31h8m-8 6h8m-8 6h8m185-46v47m-6-46v47m-6-46v47m-39-38v42M16 138h469"/></g>
<path id="rail" d="M38 149H462" stroke="#141416" stroke-width="3"/><g stroke="#141416" fill="#ffb277" stroke-width="2.5"><circle cx="38" cy="149" r="6"/><circle cx="85" cy="149" r="3.5"/><circle cx="132" cy="149" r="3.5"/><circle cx="179" cy="149" r="3.5"/><circle cx="226" cy="149" r="3.5"/><circle cx="273" cy="149" r="6"/><circle cx="367" cy="149" r="3.5"/><circle cx="462" cy="149" r="6"/></g>
<g fill="#141416" font-family="Consolas,monospace" font-size="15"><text x="6" y="182">Westfield</text><text x="273" y="182" text-anchor="middle">Newark Penn</text><text x="496" y="182" text-anchor="end">New York Penn</text></g>
<g id="feature-train"><animateMotion dur="11s" repeatCount="indefinite" path="M55 0 H272 H272 H442 H442 H272 H272 H55 H55" keyPoints="0;.28;.28;.5;.5;.72;.72;1;1" keyTimes="0;.24;.30;.46;.51;.68;.74;.95;1" calcMode="linear"/><path fill="#141416" stroke="#141416" stroke-width="2" d="M-45 133v-17q0-4 4-4h67q6 0 10 6l9 12q2 4-3 4h-87z"/><path stroke="#ff873b" stroke-width="3" d="M-44 129h86"/><path fill="#fff2d9" d="M-40 117h9v7h-9zm13 0h9v7h-9zm13 0h9v7h-9zm13 0h9v7h-9zm13 0h9v7h-9zm14 0h6l6 7H25z"/><g fill="#bbb"><circle cx="-35" cy="136" r="3"/><circle cx="31" cy="136" r="3"/></g></g></svg></a></figure></article>`;
    pageTemplate = pageTemplate.replace('</head>', featureStyle + '\n</head>');
    values.BROWSE = values.BROWSE.replace('<section class="page-collection"', feature + '\n<section class="page-collection"');
  }
  const html = pageTemplate.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw new Error('Unknown template slot: ' + key);
    return values[key];
  });
  outputs.set(path.join(site, route.path, 'index.html'), html);
}
outputs.set(path.join(site, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  routes.map(route => route.path).map(route => `  <url><loc>https://ronu.one${route}</loc></url>`).join('\n') + '\n</urlset>\n');
const check = process.argv.includes('--check');
let stale = false;
for (const [file, content] of outputs) {
  if (check) {
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== content.replace(/\r\n/g, '\n')) {
      console.error('Regenerate ' + path.relative(root, file)); stale = true;
    }
  } else {
    fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, content);
  }
}
if (stale) process.exitCode = 1;
else console.log(`${check ? 'Verified' : 'Generated'} ${routes.length} static pages and sitemap.xml.`);
