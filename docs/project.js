'use strict';
/** Structured Maker content, shared by static generation and client navigation. */
const projectBlockTypes = new Set(['project-intro', 'project-model', 'project-list', 'project-steps', 'project-gallery', 'project-links', 'nest-setup']);
const projectAsset = value => typeof value === 'string' && /^\/assets\/garage-door\/[a-z0-9/_.-]+(?:\?embed=1)?$/.test(value) && !value.includes('..');
const projectText = value => typeof value === 'string' && value.trim().length > 0;
function projectLink(value) {
  if (/^\/assets\/series-63\/index\.html(?:#(?:study-materials|references))?$/.test(value)) return true;
  if (projectAsset(value) || /^#(?:part-[1-9][0-9]*|article-opening)$/.test(value)) return true;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; } catch { return false; }
}
function validateProjectBlock(block) {
  const strings = values => Array.isArray(values) && values.length > 0 && values.length <= 40 && values.every(projectText);
  const links = values => Array.isArray(values) && values.length > 0 && values.length <= 20 && values.every(item => item && projectText(item.label) && projectLink(item.href) && (item.note === undefined || projectText(item.note)) && (item.meta === undefined || projectText(item.meta)) && (item.download === undefined || typeof item.download === 'boolean'));
  const picture = item => item && projectAsset(item.src) && projectText(item.alt) && projectText(item.caption) && Number.isInteger(item.width) && item.width > 0 && Number.isInteger(item.height) && item.height > 0;
  if (block.type === 'project-intro') {
    if (!strings(block.paragraphs) || !picture(block) || !links(block.links) || !projectText(block.unitNote) || !projectText(block.status) || !Array.isArray(block.facts) || block.facts.length > 6 || !block.facts.every(item => projectText(item.label) && projectText(item.value)) || !links(block.contents)) throw new Error('Invalid project introduction');
  } else if (block.type === 'project-model') {
    if (block.src !== '/assets/garage-door/viewer/index.html?embed=1' || !projectText(block.label) || !projectText(block.note)) throw new Error('Invalid project model');
  } else if (block.type === 'project-list') {
    if (!strings(block.items)) throw new Error('Invalid project list');
  } else if (block.type === 'project-steps') {
    if (!Array.isArray(block.items) || !block.items.length || block.items.length > 30 || !block.items.every(item => projectText(item.title) && projectText(item.summary) && strings(item.actions) && projectText(item.check) && picture(item) && projectText(item.manual) && Number.isInteger(item.manualPage) && item.manualPage >= 1 && item.manualPage <= 27 && (item.cuts === undefined || strings(item.cuts)))) throw new Error('Invalid project steps');
  } else if (block.type === 'nest-setup') {
    const {chat} = block;
    if (!chat || !projectText(chat.title) || !projectText(chat.intro) || !strings(chat.prompt) ||
        !projectText(chat.reference)) throw new Error('Invalid Nest chat guide');
    const ids = new Set();
    const action = row => {
      if (!row || !projectText(row.id) || !/^[a-z][a-z0-9-]*$/.test(row.id) || ids.has(row.id)) return false;
      ids.add(row.id);
      return projectText(row.label) && projectText(row.text) && (row.href === undefined || projectLink(row.href));
    };
    if (!projectText(block.intro) || !projectText(block.note) || !Array.isArray(block.items) || block.items.length !== 5 ||
        !block.items.every(item => item && projectText(item.label) && projectText(item.title) && projectText(item.check) &&
          Array.isArray(item.actions) && item.actions.length && item.actions.every(action))) throw new Error('Invalid Nest setup guide');
  } else if (block.type === 'project-gallery') {
    if (!Array.isArray(block.items) || !block.items.length || block.items.length > 8 || !block.items.every(item => picture(item) && projectText(item.title))) throw new Error('Invalid project drawings');
  } else if (block.type === 'project-links') {
    if (!links(block.items)) throw new Error('Invalid project links');
  } else throw new Error('Unknown project block');
}
function projectImage(item, className = '') {
  return `<figure class="project-figure ${className}"><a href="${esc(item.src)}" target="_blank" rel="noopener" aria-label="Open full-size drawing: ${esc(item.alt)}"><img src="${esc(item.src)}" alt="${esc(item.alt)}" width="${item.width}" height="${item.height}" loading="lazy" decoding="async"></a><figcaption>${esc(item.caption)} <a href="${esc(item.src)}" target="_blank" rel="noopener">Open full size ${arrow}</a></figcaption></figure>`;
}
function projectBlockMarkup(block) {
  if (block.type === 'nest-setup') return nestSetupMarkup(block);
  if (block.type === 'project-intro') return `<div class="project-intro"><div class="project-intro-copy">${block.paragraphs.map(text => `<p>${esc(text)}</p>`).join('')}<div class="project-actions">${block.links.map((item, i) => `<a class="project-button${i ? ' is-secondary' : ''}" href="${esc(item.href)}">${esc(item.label)} ${arrow}</a>`).join('')}</div></div><figure class="project-hero"><img src="${esc(block.src)}" alt="${esc(block.alt)}" width="1600" height="1100" fetchpriority="high"><figcaption>${esc(block.caption)}</figcaption></figure></div><dl class="project-facts">${block.facts.map(item => `<div><dt>${esc(item.label)}</dt><dd>${esc(item.value)}</dd></div>`).join('')}</dl><aside class="project-status"><strong>Before cutting</strong><p>${esc(block.status)}</p><p>${esc(block.unitNote)}</p></aside><nav class="project-contents" aria-label="On this project page"><span>On this page</span>${block.contents.map(item => `<a href="${esc(item.href)}">${esc(item.label)}</a>`).join('')}</nav>`;
  if (block.type === 'project-model') return `<div class="project-model"><div class="project-model-top"><p>${esc(block.note)}</p><a href="/assets/garage-door/viewer/index.html" target="_blank" rel="noopener">Open viewer ${arrow}</a></div><iframe class="project-model-frame" src="${esc(block.src)}" title="${esc(block.label)}" loading="lazy" referrerpolicy="no-referrer" allow="fullscreen" data-project-model></iframe><noscript><p>The model needs JavaScript. The cut list, drawings and all assembly instructions remain available below.</p></noscript></div>`;
  if (block.type === 'project-list') return `<ul class="project-list">${block.items.map(item => `<li>${esc(item)}</li>`).join('')}</ul>`;
  if (block.type === 'project-steps') return `<div class="project-steps"><div class="project-step-tools"><p>Open a step for its instructions and drawing.</p><button type="button" data-project-expand hidden>Expand all steps</button></div>${block.items.map((item, i) => `<details class="project-step"${i === 0 ? ' open' : ''}><summary><span class="project-step-number">${String(i + 1).padStart(2, '0')}</span><span><strong>${esc(item.title)}</strong><span class="project-step-summary">${esc(item.summary)}</span></span><span class="project-step-toggle" aria-hidden="true">+</span></summary><div class="project-step-body"><div class="project-step-copy">${item.cuts ? `<div class="project-step-cuts"><h3>Cuts and layout · cm</h3><ul>${item.cuts.map(text => `<li>${esc(text)}</li>`).join('')}</ul></div>` : ''}<ol>${item.actions.map(text => `<li>${esc(text)}</li>`).join('')}</ol><p class="project-step-check"><strong>Check</strong> ${esc(item.check)}</p><a class="project-manual-link" href="/assets/garage-door/garage-door-assembly-manual.pdf#page=${esc(item.manualPage)}" target="_blank" rel="noopener">${esc(item.manual)} ${arrow}</a></div>${projectImage(item, 'is-step')}</div></details>`).join('')}</div>`;
  if (block.type === 'project-gallery') return `<div class="project-gallery${block.items.length === 1 ? ' is-single' : ''}">${block.items.map(item => `<div class="project-drawing"><h3>${esc(item.title)}</h3>${projectImage(item)}</div>`).join('')}</div>`;
  if (block.type === 'project-links') return `<div class="project-link-list">${block.items.map(item => `<a href="${esc(item.href)}"${item.download ? ' download' : item.href.startsWith('https:') || item.href.includes('/viewer/') ? ' target="_blank" rel="noopener"' : ''}><span><strong>${esc(item.label)}</strong>${item.note ? `<span class="project-link-note">${esc(item.note)}</span>` : ''}</span><span class="project-link-end">${item.meta ? `<span>${esc(item.meta)}</span>` : ''}${arrow}</span></a>`).join('')}</div>`;
  throw new Error('Unrendered project block');
}

let projectController = null;
function stopProjectPage() {
  if (projectController) { projectController.abort(); projectController = null; }
}
function initProjectPage() {
  stopProjectPage();
  const article = document.querySelector('.project-article');
  if (!article) return;
  const controller = new AbortController(); projectController = controller;
  const {signal} = controller;
  const guide = article.querySelector('.nest-steps');
  if (guide) showNestStep(guide, guide.querySelector('.nest-stage'));
  const chat = article.querySelector('#setup-chatgpt');
  if (chat) initNestChat(chat, signal);
  const frame = article.querySelector('[data-project-model]');
  if (frame) {
    window.addEventListener('message', event => {
      if (event.origin !== location.origin || event.source !== frame.contentWindow || !event.data || event.data.type !== 'ronu:garage-door:resize' || event.data.version !== 1) return;
      const height = event.data.height;
      if (!Number.isFinite(height) || height < 400 || height > 5000) return;
      frame.style.height = Math.ceil(height) + 'px';
    }, {signal});
    // The iframe can finish before the parent reuses its prerendered page.
    const resize = () => {
      try { const main = frame.contentDocument?.querySelector('main'); if (main) frame.style.height = Math.ceil(main.getBoundingClientRect().height) + 'px'; } catch { /* Ordinary viewer link remains available. */ }
    };
    frame.addEventListener('load', resize, {signal}); resize();
  }
  const button = article.querySelector('[data-project-expand]');
  if (button) {
    const steps = [...article.querySelectorAll('.project-step')];
    const syncLabel = () => {button.textContent = steps.every(step => step.open) ? 'Collapse all steps' : 'Expand all steps';};
    button.hidden = false;
    steps.forEach(step => step.addEventListener('toggle', syncLabel, {signal}));
    syncLabel();
    button.addEventListener('click', () => {
      const open = steps.some(step => !step.open);
      steps.forEach(step => {step.open = open;});
      syncLabel();
    }, {signal});
  }
}

// Local illustrations only. The public article has no connection to the camera service.
function nestPanelMarkup() {
  const cameras = {door: 'Front door', garden: 'Garden', garage: 'Garage'};
  const events = [
    ['14:32', 'door', 'Motion'], ['12:10', 'garden', 'Manual'],
    ['09:41', 'garage', 'Motion'], ['08:16', 'garden', 'Motion']
  ];
  const image = key => `<img src="/assets/ronu-nest/${key}.svg" alt="" width="360" height="230">`;
  const choice = (group, key, label, className, checked = false) =>
    `<input type="radio" id="nest-${key}" name="nest-${group}" value="${key}"${checked ? ' checked' : ''}><label for="nest-${key}" class="nest-${className}">${label}</label>`;
  const views = Object.entries(cameras).map(([key, name]) =>
    choice('camera', key, image(key) + `<span>${name}</span>`, 'camera')).join('');
  const filters = ['All', 'Motion', 'Manual'].map(name =>
    choice('type', name.toLowerCase(), name, 'choice', name === 'All')).join('');
  const rows = events.map(([time, key, type]) =>
    `<li class="nest-event" data-cam="${key}" data-kind="${type.toLowerCase()}">
      <time datetime="${time}">${time}</time>${image(key)}<b>${cameras[key]}</b>
      <span class="nest-tag">${type}</span><span class="nest-duration">0:30</span>
    </li>`).join('');
  return `<aside class="nest-panel" aria-label="Ronu Nest dashboard">
    <div class="nest-brand"><img src="/assets/ronu-nest/logo.svg" alt="" width="29" height="29"><span>Ronu <b>Nest</b></span></div>
    <div class="nest-body">
      <fieldset>
        <legend class="sr-only">Cameras</legend>
        <div class="nest-title"><span>Cameras <span class="nest-count">${Object.keys(cameras).length}</span></span>
          ${choice('camera', 'all-cameras', 'All cameras', 'reset', true)}
        </div>
        <div class="nest-views">${views}</div>
      </fieldset>
      <div class="nest-title">Timeline</div>
      <div class="nest-history">
        <fieldset><legend class="sr-only">Recording type</legend><div class="nest-tabs">${filters}</div></fieldset>
        <div aria-live="polite" aria-atomic="true">
          <ul class="nest-stream" aria-label="Recordings">${rows}</ul>
          <div class="nest-empty">No recordings match these filters.</div>
        </div>
      </div>
    </div>
  </aside>`;
}

// The copy, download and GitHub file include the same public walkthrough.
function nestChatGuide(block) {
  const notes = block.items.map((step, i) => [
    `Step ${i + 1} - ${step.title}`,
    ...step.actions.map(action => `- ${action.label} - ${action.text}${action.href ? ' (' + action.href + ')' : ''}`),
    `[ ] ${step.check}`
  ].join('\n'));
  return [...block.chat.prompt, block.chat.reference, ...notes].join('\n\n');
}

function nestChatMarkup(block) {
  const path = 'the-reno/the-reno.github.io';
  const file = 'main/docs/assets/ronu-nest/chatgpt-guide.txt';
  const raw = `https://raw.githubusercontent.com/${path}/${file}`;
  const github = `https://github.com/${path}/blob/${file}`;
  // Keep the four questions available even in a chat without web access.
  const chat = new URL('https://chatgpt.com/');
  chat.searchParams.set('q', [
    `Read the public Ronu Nest guide on GitHub first and use it for my setup.\n${raw}\nIf you cannot open it, say so and use the instructions below.`,
    ...block.chat.prompt
  ].join('\n\n'));
  return `<aside id="setup-chatgpt" aria-labelledby="nest-chat-title">
    <h3 id="nest-chat-title">
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 3H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h3v4l5-4h8a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Z"/><path d="M7 9h10M7 13h6"/></svg>
      ${esc(block.chat.title)}
    </h3>
    <div class="nest-chat-intro">${esc(block.chat.intro)}</div>
    <div class="nest-chat-actions">
      <a class="project-button" href="${esc(chat.href)}" target="_blank" rel="noopener noreferrer">Start in ChatGPT ${arrow}</a>
      <button hidden type="button" class="project-button is-secondary" data-copy-prompt>
        <svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/></svg>Copy guide</button>
    </div>
    <div class="nest-chat-status" role="status"></div>
    <div class="nest-chat-links">
      <a href="${esc(github)}" target="_blank" rel="noopener noreferrer">Guide on GitHub ${arrow}</a>
      <a href="/assets/ronu-nest/chatgpt-guide.txt" download="Ronu-Nest-ChatGPT.txt">Download .txt ${arrow}</a>
    </div>
    <div hidden class="nest-chat-prompt" tabindex="0" role="region" aria-label="Setup guide">${esc(nestChatGuide(block))}</div>
  </aside>`;
}

function initNestChat(chat, signal) {
  const copy = chat.querySelector('[data-copy-prompt]');
  const prompt = chat.querySelector('.nest-chat-prompt');
  const status = chat.querySelector('.nest-chat-status');
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(prompt.textContent);
      if (signal.aborted) return;
      prompt.hidden = true;
      status.textContent = 'Guide copied. Paste it into a new chat and send.';
    } catch {
      if (signal.aborted) return;
      prompt.hidden = false;
      prompt.focus({preventScroll: true});
      window.getSelection()?.selectAllChildren(prompt);
      status.textContent = 'Copy the selected text, then paste it into ChatGPT.';
    }
  }, {signal});
}

// Keep the whole guide readable in static HTML. In the browser, each step can
// be opened by any of its original action links, including old bookmarks.
function showNestStep(guide, stage) {
  const stages = [...guide.querySelectorAll('.nest-stage')];
  const links = guide.querySelectorAll('.nest-path a');
  stages.forEach((item, i) => {
    item.toggleAttribute('data-selected', item === stage);
    if (item === stage) links[i].setAttribute('aria-current', 'step');
    else links[i].removeAttribute('aria-current');
  });
  guide.toggleAttribute('data-guided', Boolean(stage));
}

function nestSetupMarkup(block) {
  const marks = [
    '<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-1a7 5 0 0 1 14 0v1"/>',
    '<path d="M6 18a4.5 4.5 0 0 1-.4-9A6.6 6.6 0 0 1 18 10a4 4 0 0 1 0 8Z"/>',
    '<rect x="5" y="10" width="14" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
    '<rect x="2" y="6" width="13" height="12" rx="2.5"/><path d="m15 10 6-3v10l-6-3"/>',
    '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m10 9 5 3-5 3Z"/>'
  ];
  const first = item => '#setup-' + item.actions[0].id;
  const path = block.items.map((item, i) =>
    `<a href="${first(item)}"><span><svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${marks[i]}</svg></span>${esc(item.label)}</a>`).join('');
  const stages = block.items.map((item, i) => {
    const actions = item.actions.map(action => {
      const label = action.href
        ? `<a href="${esc(action.href)}" target="_blank" rel="noopener noreferrer">${esc(action.label)} ${arrow}</a>`
        : `<strong>${esc(action.label)}</strong>`;
      return `<li id="setup-${action.id}">${label} ${esc(action.text)}</li>`;
    }).join('');
    const prev = block.items[i-1], next = block.items[i+1];
    return `<section class="nest-stage" aria-labelledby="nest-heading-${i}">
      <h3 id="nest-heading-${i}" tabindex="-1"><span>${String(i+1).padStart(2,'0')}</span> ${esc(item.title)}</h3>
      <ul>${actions}</ul>
      <p class="nest-check"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="m4 12 5 5 11-11"/></svg>${esc(item.check)}</p>
      <div class="nest-controls">${prev ? `<a href="${first(prev)}">${icon('back')} Back</a>` : ''}
        <a class="nest-show-all" href="#setup-all">View all</a>
        ${next ? `<a class="nest-next" href="${first(next)}">${esc(next.label)} ${arrow}</a>` : ''}</div>
    </section>`;
  }).join('');
  return `<div class="nest-intro">
    <p>${esc(block.intro)} <a class="nest-skip" href="${first(block.items[1])}">Skip to ${esc(block.items[1].label)} ${arrow}</a></p>
    <figure class="project-figure nest-workflow">
      <a href="/assets/ronu-nest/workflow.webp?v=2" target="_blank" rel="noopener">
        <img src="/assets/ronu-nest/workflow.webp?v=2" width="2172" height="724" loading="lazy" decoding="async" alt="Images from the Ring camera reach Ronu Nest through the Ring service.">
      </a>
    </figure>
    <p class="nest-note">${esc(block.note)}</p>
    ${nestChatMarkup(block)}
  </div>
  <div class="nest-steps" id="setup-all">
    <nav aria-label="Setup steps" class="nest-path">${path}</nav>
    ${stages}
  </div>`;
}
