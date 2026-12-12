const { recipes, pages } = cookbook;
const $ = selector => document.querySelector(selector);
const spread = $('#spread'), dialog = $('dialog'), search = $('input');
const compact = matchMedia('(max-width: 850px), (orientation: portrait)');
const namespace = 'couple-recipes:' + location.pathname;
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(namespace + key)) ?? fallback; }
  catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(namespace + key, JSON.stringify(value)); } catch {}
}
const saved = new Set(read('saved', []));
const done = new Set();
let current = -1; // The illustrated cover is always the first screen.
const motion = $('#motion');
motion.value = read('motion', 'auto');
motion.onchange = () => store('motion', motion.value);
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
let page = Math.min(pages, Math.max(1, Number(read('page', 1)) || 1));
let print = false, cooking = false, favorites = false, wakeLock;
const escapeText = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const photo = r => '<img alt="" src="' + (r.image || 'tomato.svg') + '">';
const pad = n => String(n).padStart(2, '0');
const sprig = `<svg class="sprig" viewBox="0 0 80 30" aria-hidden="true">
  <path d="M4 26Q32 8 69 10M24 16Q21 4 10 4q2 9 14 12Zm12-4Q33 1 23 2q4 9 13 10Zm13-2Q52 1 63 2q-4 8-14 8Zm10 0q10-4 18 4-9 3-18-4ZM27 16Q17 27 10 28q3-8 17-12Zm16-5q-1 10-13 14 0-9 13-14Zm9-1q12 3 12 13-10-3-12-13Z"/>
</svg>`;

function task(key, html) {
  if (!cooking) return html;
  return `<button class="task" data-key="${key}" aria-pressed="${done.has(key)}">${icon('check')}<span>${html}</span></button>`;
}

function recipeHTML(r) {
  const savedHere = saved.has(r.id);
  const detail = r.times.map(([label, value]) => {
    const symbol = { Prep: 'clock', Serves: 'plate', Chill: 'clock' }[label] || 'pot';
    return `<span>${icon(symbol)}${label} <b>${escapeText(value)}</b></span>`;
  }).join('');
  const ingredients = r.ingredients.map(([amount, item], i) =>
    '<li>' + task(current + '-i' + i, `<b>${escapeText(amount)}</b> ${escapeText(item)}`) + '</li>').join('');
  const steps = r.steps.map((step, i) =>
    '<li>' + task(current + '-s' + i, escapeText(step)) + '</li>').join('');
  return `<section class="picture leaf">
    ${photo(r)}
    <aside>${sprig}<p>${escapeText(r.note)}</p></aside>
  </section>
  <article class="leaf">
    <div class="text" tabindex="0">
      <button class="ribbon" aria-pressed="${savedHere}" aria-label="${savedHere ? 'Remove from saved' : 'Save recipe'}" title="${savedHere ? 'Remove from saved' : 'Save recipe'}">${icon('save')}</button>
      <div class="category">${escapeText(r.category)}</div>
      <h1>${escapeText(r.title)}</h1>
      <div class="times">${detail}</div>
      <h2>Ingredients</h2><ul>${ingredients}</ul>
      <div class="method-title">
        <h2>Method</h2>
        ${r.steps.length ? `<button class="start-guide">${icon('steps')}<span>${savedStep(r) ? 'Resume steps' : 'Step by step'}</span></button>` : ''}
      </div>
      <ol>${steps}</ol>
      <p class="note">${escapeText(r.note)}</p>
    </div>
  </article>`;
}

function printStart(n) {
  return compact.matches || n === 1 ? n : n - n % 2;
}
function printEnd(n) {
  return Math.min(pages, printStart(n) + (!compact.matches && n > 1 ? 1 : 0));
}
spread.addEventListener('error', event => {
  const image = event.target;
  if (image.matches('img[data-page]')) {
    image.hidden = true;
    image.nextElementSibling.hidden = false;
  }
}, true);
window.addEventListener('online', () => { if (print) render(); });
function pageHTML(n) {
  return `<div class="leaf"><img data-page src="page-${n}.jpg" alt="PDF page ${n}"><button class="retry" hidden>Page ${n} unavailable. Tap to retry.</button></div>`;
}

// Keep the previous pages mounted until the CSS turn has finished. Both
// halves use one timeline, so a slow frame cannot expose a missing page.
function turn(old, direction, before) {
  if (!old.length || !direction) return;
  const incoming = [...spread.children];
  const layer = document.createElement('div');
  layer.className = 'turn-layer';
  layer.inert = true;
  layer.setAttribute('aria-hidden', 'true');
  layer.append(...old);
  spread.append(layer);
  const oldText = layer.querySelector('.text');
  if (oldText) oldText.scrollTop = before.text;
  const forward = direction > 0;
  layer.classList.add(forward ? 'forward' : 'backward');
  let landing;
  if (before.closed) layer.classList.add('opening');
  if (before.closed || spread.classList.contains('single')) {
    // A centered square cover and the open book have different dimensions.
    const now = spread.getBoundingClientRect();
    Object.assign(layer.style, {
      width: before.box.width + 'px', height: before.box.height + 'px',
      left: before.box.left - now.left + 'px', top: before.box.top - now.top + 'px'
    });
  }
  if (!spread.classList.contains('single')) layer.style.setProperty('--offset', -before.scroll + 'px');
  if (motion.value === 'fade') {
    layer.classList.add('dissolve');
  } else if (before.closed || compact.matches || cooking || incoming.length === 1) {
    layer.classList.add('one-page');
  } else {
    // The outgoing page lifts to the spine as the incoming page unfolds.
    layer.classList.add('two-page');
    old[forward ? 1 : 0].classList.add('lifting');
    landing = incoming[forward ? 0 : 1];
    landing.classList.add('landing', forward ? 'forward' : 'backward');
  }
  // Commit the starting positions before playback. In particular, WebKit
  // may still be decoding the next photo when the new spread is inserted.
  spread.classList.add('preparing');
  let fallback;
  function finish() {
    clearTimeout(fallback);
    layer.remove();
    landing?.classList.remove('landing', 'forward', 'backward');
  }
  layer.addEventListener('animationend', e => {
    if (e.target === layer || e.animationName === 'lift') finish();
  });
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!layer.isConnected) return;
    spread.classList.remove('preparing');
    fallback = setTimeout(finish, 1600);
  }));
}

function render(direction = 0) {
  spread.classList.remove('preparing');
  for (const leaf of spread.querySelectorAll(':scope > .landing')) {
    leaf.classList.remove('landing', 'forward', 'backward');
  }
  const old = [...spread.querySelectorAll(':scope > .leaf')];
  const before = {
    text: spread.querySelector('.text')?.scrollTop || 0, scroll: window.scrollY,
    closed: spread.classList.contains('single'), box: spread.getBoundingClientRect()
  };
  const cover = !print && current === -1;
  if (cover && cooking) { cooking = false; wake(); }
  document.body.classList.toggle('cover', cover);
  document.body.classList.toggle('print', print);
  document.body.classList.toggle('cooking', cooking);
  $('#cook').hidden = print || cover;
  $('#pdf').hidden = !print;
  $('#cook').setAttribute('aria-pressed', cooking);
  $('#cook span').textContent = cooking ? 'Exit cook mode' : 'Cook mode';
  $('#edition span').textContent = print ? 'Recipes' : 'View PDF';
  $('#edition').setAttribute('aria-label', $('#edition span').textContent);
  $('#edition use').setAttribute('href', print ? '#close' : '#book');
  const start = printStart(page), end = printEnd(page);
  $('#strip').setAttribute('aria-label', print ? 'Jump to page' : 'Jump to recipe');
  spread.classList.toggle('single', cover || (print && start === end));
  $('#opening').hidden = !cover;
  $('#strip').hidden = $('#counter').hidden = cover;
  $('#prev').hidden = $('#next').hidden = cover;
  const lastId = read('recipe', '');
  const last = recipes.findIndex(r => r.id === lastId);
  $('#resume').hidden = last < 0;
  if (last >= 0) {
    $('#resume').textContent = 'Resume · ' + recipes[last].title;
    $('#resume').dataset.index = last;
  }
  if (cover) {
    spread.innerHTML = '<button class="cover-art leaf" data-index="0" aria-label="Open cookbook"><img src="page-1.jpg" alt="Our Couple Recipes"></button>';
  } else {
    spread.innerHTML = print ? pageHTML(start) + (end > start ? pageHTML(end) : '') : recipeHTML(recipes[current]);
  }
  window.scrollTo(0, 0);
  turn(old, direction, before);
  $('#prev').disabled = print ? start === 1 : current === -1;
  $('#next').disabled = print ? end === pages : current === recipes.length - 1;
  for (const [id, name] of [['prev', 'Previous'], ['next', 'Next']]) {
    $('#' + id).setAttribute('aria-label', name + (print ? ' page' : ' recipe'));
  }
  if (cover) {
    $('#strip').replaceChildren();
    $('#counter').textContent = '';
    return;
  }
  if (!print && current === 0) $('#prev').setAttribute('aria-label', 'Back to cover');
  const position = print ? (start === end ? start : start + '–' + end) : pad(current + 1);
  $('#counter').innerHTML = `<b>${position}</b> / ${pad(print ? pages : recipes.length)}`;
  const strip = $('#strip');
  if (print) {
    strip.innerHTML = `<input type="range" min="1" max="${pages}" value="${start}" aria-label="PDF page">`;
  } else {
    strip.innerHTML = recipes.map((r, i) =>
      `<button data-index="${i}" aria-current="${i === current}" aria-label="${escapeText(r.title)}" title="${escapeText(r.title)}">${photo(r)}</button>`).join('');
    const active = strip.querySelector('[aria-current="true"]');
    strip.scrollLeft = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
  }
  if (!print) store('recipe', recipes[current].id);
  else store('page', page);
}

function move(by) {
  if ($(by > 0 ? '#next' : '#prev').disabled) return;
  if (print) page = by > 0 ? printEnd(page) + 1 : printStart(page) - 1;
  else current += by;
  render(by);
}

function choose(i) {
  const direction = print ? 0 : Math.sign(i - current);
  print = false;
  current = i;
  dialog.close();
  render(direction);
}

function results() {
  const normalize = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const q = normalize(search.value.trim());
  $('#results').innerHTML = recipes.map((r, i) => {
    if (favorites && !saved.has(r.id)) return '';
    if (!normalize([r.title, r.category, ...r.ingredients.flat()].join(' ')).includes(q)) return '';
    return `<button data-index="${i}">${photo(r)}<span>${escapeText(r.title)}<small>${escapeText(r.category)}</small></span>${icon(saved.has(r.id) ? 'save' : 'arrow')}</button>`;
  }).join('') || (favorites && !saved.size ? 'Tap the ribbon on a recipe to save it here.' : 'No matching recipes.');
}
function index(onlySaved) {
  favorites = onlySaved;
  search.value = '';
  $('#heading').textContent = favorites ? 'Saved recipes' : 'Recipe index';
  results();
  dialog.showModal();
  $('#results').scrollTop = 0;
}
// A guide is independent of the book's page number and the Cook mode checklist.
const guide = $('#guide');
let step = 0;
function savedStep(recipe) {
  const saved = read('step:' + recipe.id, null);
  return saved && recipe.steps[saved.index] === saved.text ? saved.index : 0;
}

function showStep() {
  const r = recipes[current];
  const last = step === r.steps.length - 1;
  $('#step-number').textContent = 'Step ' + (step + 1) + ' of ' + r.steps.length;
  $('#instruction').textContent = r.steps[step];
  $('#guide-progress').style.setProperty('--progress', (step + 1) / r.steps.length * 100 + '%');
  $('#step-back').disabled = step === 0;
  $('#step-next').innerHTML = last ? 'Finish ' + icon('check') : 'Next step ' + icon('arrow');
  $('#guide-body').scrollTop = 0;
  store('step:' + r.id, {index: step, text: r.steps[step]});
}

function startGuide() {
  const r = recipes[current];
  step = savedStep(r);
  $('#guide-dish').innerHTML = photo(r) + '<h2 id="guide-title">' + escapeText(r.title) + '</h2>';
  $('#guide-details').open = false;
  $('#guide-ingredients').innerHTML = r.ingredients.map(([amount, item]) =>
    '<li><b>' + escapeText(amount) + '</b> ' + escapeText(item) + '</li>').join('');
  showStep();
  guide.showModal();
  wake();
}

function changeStep(by) {
  const next = step + by;
  if (next < 0 || next >= recipes[current].steps.length) return;
  step = next;
  showStep();
}
$('#step-back').onclick = () => changeStep(-1);
$('#step-next').onclick = () => {
  const recipe = recipes[current];
  if (step + 1 < recipe.steps.length) return changeStep(1);
  store('step:' + recipe.id, null);
  guide.close();
};
$('#leave-guide').onclick = () => guide.close();
guide.onclose = () => {
  const button = spread.querySelector('.start-guide span');
  if (button) button.textContent = savedStep(recipes[current]) ? 'Resume steps' : 'Step by step';
  wake();
};
guide.onkeydown = event => {
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    changeStep(event.key === 'ArrowRight' ? 1 : -1);
  }
};

function setTheme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  $('#theme').setAttribute('aria-pressed', dark);
  $('#theme').title = dark ? 'Switch to light mode' : 'Switch to dark mode';
  $('#theme use').setAttribute('href', dark ? '#sun' : '#moon');
  $('meta[name="theme-color"]').content = dark ? '#23231f' : '#faf8f0';
}
setTheme(document.documentElement.classList.contains('dark'));
$('#theme').onclick = () => {
  const dark = !document.documentElement.classList.contains('dark');
  setTheme(dark);
  try { localStorage.setItem('couple-recipes:theme', dark ? 'dark' : 'light'); } catch {}
};

// Installed windows don't need installation instructions. Safari uses its
// Share menu, while browsers with an install prompt can launch it directly.
const standalone = matchMedia('(display-mode: standalone)');
let promptToInstall;
function installVisibility() {
  $('#install').hidden = !window.isSecureContext || location.protocol === 'file:' ||
    standalone.matches || navigator.standalone === true;
}
installVisibility();
standalone.onchange = installVisibility;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  promptToInstall = event;
});
window.addEventListener('appinstalled', () => {
  $('#install').hidden = true;
  promptToInstall = null;
});
$('#install').onclick = async () => {
  if (promptToInstall) {
    const prompt = promptToInstall;
    promptToInstall = null;
    try { await prompt.prompt(); return; } catch { /* Fall back to menu instructions. */ }
  }
  $('#install-help').showModal();
};
$('#close-help').onclick = () => $('#install-help').close();

async function wake() {
  const keepAwake = cooking || guide.open;
  if (!keepAwake && wakeLock && !wakeLock.released) await wakeLock.release();
  if (keepAwake && (!wakeLock || wakeLock.released) && document.visibilityState === 'visible' && navigator.wakeLock) {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      if (!cooking && !guide.open) await wakeLock.release();
    } catch { /* Screen wake is optional and can be blocked by power saving. */ }
  }
}
document.addEventListener('visibilitychange', wake);
$('#cook').onclick = () => { cooking = !cooking; wake(); render(); };
$('#edition').onclick = () => { print = !print; cooking = false; wake(); render(); };
$('#home').onclick = () => choose(-1);
$('#prev').onclick = () => move(-1);
$('#next').onclick = () => move(1);
$('#browse').onclick = () => index(false);
$('#saved').onclick = () => index(true);
$('#dismiss').onclick = () => dialog.close();
search.oninput = results;
$('#strip').onchange = e => {
  const previous = printStart(page);
  page = Number(e.target.value);
  render(Math.sign(printStart(page) - previous));
  $('#strip input').focus({preventScroll: true});
};
document.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  if (button.matches('.start-guide')) startGuide();
  if (button.matches('.retry')) render();
  if (button.hasAttribute('data-index')) choose(Number(button.dataset.index));
  if (button.matches('.ribbon, .task')) {
    const ribbon = button.matches('.ribbon');
    const set = ribbon ? saved : done;
    const key = ribbon ? recipes[current].id : button.dataset.key;
    if (set.has(key)) set.delete(key);
    else set.add(key);
    button.setAttribute('aria-pressed', set.has(key));
    if (ribbon) {
      store('saved', [...saved]);
      button.title = set.has(key) ? 'Remove from saved' : 'Save recipe';
      button.setAttribute('aria-label', button.title);
    }
  }
});
document.addEventListener('keydown', e => {
  if ($('dialog[open]') || e.target.matches('input, select') || e.metaKey || e.altKey || e.ctrlKey) return;
  if (e.key === 'ArrowRight') move(1);
  if (e.key === 'ArrowLeft') move(-1);
});
// Leave vertical scrolling and pinch zoom to the browser. Capture only a
// deliberate horizontal gesture, before a scrollable iPad pane takes over.
let swipe;
function cancelSwipe() { swipe = null; }
spread.addEventListener('touchstart', e => {
  cancelSwipe();
  if (e.touches.length !== 1 || window.visualViewport?.scale > 1.05) return;
  const {clientX: x, clientY: y} = e.touches[0];
  swipe = {x, y, horizontal: false};
}, {passive: true});
spread.addEventListener('touchmove', e => {
  if (!swipe || e.touches.length !== 1) return cancelSwipe();
  const dx = Math.abs(e.touches[0].clientX - swipe.x);
  const dy = Math.abs(e.touches[0].clientY - swipe.y);
  if (!swipe.horizontal && Math.max(dx, dy) >= 10) {
    if (dy >= dx) return cancelSwipe();
    swipe.horizontal = dx > dy * 1.25;
  }
  if (swipe.horizontal && e.cancelable) e.preventDefault();
}, {passive: false});
spread.addEventListener('touchcancel', cancelSwipe);
spread.addEventListener('touchend', e => {
  const start = swipe;
  cancelSwipe();
  if (!start || e.touches.length || window.visualViewport?.scale > 1.05) return;
  const dx = e.changedTouches[0].clientX - start.x;
  const dy = e.changedTouches[0].clientY - start.y;
  const threshold = Math.min(54, spread.clientWidth * .12);
  if (Math.abs(dx) > threshold && Math.abs(dx) > Math.abs(dy) * 1.35) {
    if (e.cancelable) e.preventDefault();
    move(dx < 0 ? 1 : -1);
  }
}, {passive: false});
compact.onchange = () => { cancelSwipe(); render(); };
render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.oncontrollerchange = () => {
    if (controlled) $('#update').hidden = false;
  };
  $('#update').onclick = () => location.reload();
  navigator.serviceWorker.register('./sw.js', {updateViaCache: 'none'}).then(reg => {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) reg.update().catch(() => {});
    });
  }).catch(() => {});
}
