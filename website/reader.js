const { recipes, pages } = cookbook;
const $ = selector => document.querySelector(selector);
const spread = $('#spread'), dialog = $('dialog'), search = $('input');
const compact = matchMedia('(max-width: 850px), (orientation: portrait)');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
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
let current = Math.max(0, recipes.findIndex(r => r.id === read('recipe', '')));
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
      <h2>Method</h2><ol>${steps}</ol>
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

// Animate each side independently. No nested 3D layers or timed page swaps:
// the old stationary page stays underneath until the incoming page lands.
function turn(old, direction, oldScroll) {
  if (!old.length || !direction) return;
  const incoming = [...spread.children];
  const single = compact.matches || cooking || old.length !== 2 || incoming.length !== 2;
  const forward = direction > 0;
  if (!spread.animate) return;
  if (reduceMotion.matches || (print && old.length !== incoming.length)) {
    spread.animate([{opacity: .78}, {opacity: 1}], {duration: 150});
    return;
  }
  const overlay = document.createElement('div');
  overlay.className = 'turn-layer';
  overlay.inert = true;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.append(...old);
  spread.append(overlay);
  const oldText = overlay.querySelector('.text');
  if (oldText) oldText.scrollTop = oldScroll.text;

  const animations = [];
  function play(element, frames, duration) {
    const animation = element.animate(frames, {duration, fill: 'both', easing: 'ease-in-out'});
    animations.push(animation);
  }

  if (single) {
    // Keep the sheet opaque and inside the book. A moving paper edge reveals
    // the new page without stretching a long, scrollable recipe.
    overlay.classList.add('one-page');
    overlay.style.setProperty('--offset', -oldScroll.window + 'px');
    const edge = document.createElement('div');
    edge.className = 'turn-edge';
    overlay.append(edge);
    if (!forward) edge.classList.add('from-left');
    play(overlay, [
      {clipPath: 'inset(0 0 0 0)'},
      {clipPath: forward ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)'}
    ], 390);
    play(edge, [
      {transform: 'translateX(0)', opacity: 0},
      {opacity: 1, offset: .22},
      {opacity: 1, offset: .78},
      {transform: forward ? 'translateX(-100%)' : 'translateX(100%)', opacity: 0}
    ], 390);
  } else {
    const front = old[forward ? 1 : 0];
    const back = incoming[forward ? 0 : 1];
    const side = forward ? 1 : -1;
    front.style.transformOrigin = forward ? 'left center' : 'right center';
    back.style.transformOrigin = forward ? 'right center' : 'left center';
    front.classList.add('turning');
    back.classList.add('turning');
    // Each face stops at the spine. WebKit never has to paint a backface.
    const face = angle => 'perspective(2000px) rotateY(' + angle + 'deg)';
    const shade = '0 6px 22px #392a1433';
    play(front, [
      {transform: face(0), boxShadow: 'none'},
      {transform: face(-side * 90), boxShadow: shade, offset: .5, visibility: 'hidden'},
      {transform: face(-side * 90), visibility: 'hidden'}
    ], 520);
    play(back, [
      {transform: face(side * 90), visibility: 'hidden'},
      {transform: face(side * 90), visibility: 'hidden', boxShadow: shade, offset: .5},
      {transform: face(0), boxShadow: 'none'}
    ], 520);
  }

  function finish() {
    overlay.remove();
    for (const leaf of incoming) {
      leaf.classList.remove('turning');
      leaf.style.removeProperty('transform-origin');
    }
    for (const animation of animations) animation.cancel();
  }
  Promise.all(animations.map(a => a.finished)).then(finish, finish);
}

function render(direction = 0) {
  const old = [...spread.querySelectorAll(':scope > .leaf')];
  const oldScroll = {text: spread.querySelector('.text')?.scrollTop || 0, window: window.scrollY};
  document.body.classList.toggle('print', print);
  document.body.classList.toggle('cooking', cooking);
  $('#cook').hidden = print;
  $('#pdf').hidden = !print;
  $('#cook').setAttribute('aria-pressed', cooking);
  $('#cook span').textContent = cooking ? 'Exit cook mode' : 'Cook mode';
  $('#edition span').textContent = print ? 'Recipes' : 'View PDF';
  $('#edition').setAttribute('aria-label', $('#edition span').textContent);
  $('#edition use').setAttribute('href', print ? '#close' : '#book');
  const start = printStart(page), end = printEnd(page);
  $('#strip').setAttribute('aria-label', print ? 'Jump to page' : 'Jump to recipe');
  spread.classList.toggle('single', print && start === end);
  spread.innerHTML = print ? pageHTML(start) + (end > start ? pageHTML(end) : '') : recipeHTML(recipes[current]);
  turn(old, direction, oldScroll);
  $('#prev').disabled = print ? start === 1 : current === 0;
  $('#next').disabled = print ? end === pages : current === recipes.length - 1;
  for (const [id, name] of [['prev', 'Previous'], ['next', 'Next']]) {
    $('#' + id).setAttribute('aria-label', name + (print ? ' page' : ' recipe'));
  }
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
  store('recipe', recipes[current].id);
  store('page', page);
  window.scrollTo(0, 0);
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
async function wake() {
  if (!cooking && wakeLock) await wakeLock.release();
  if (cooking && document.visibilityState === 'visible' && navigator.wakeLock) {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      if (!cooking) await wakeLock.release();
    } catch { /* Screen wake is optional and can be blocked by power saving. */ }
  }
}
document.addEventListener('visibilitychange', wake);
$('#cook').onclick = () => { cooking = !cooking; wake(); render(); };
$('#edition').onclick = () => { print = !print; cooking = false; wake(); render(); };
$('#home').onclick = () => choose(0);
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
  if (dialog.open || e.target.matches('input') || e.metaKey || e.altKey || e.ctrlKey) return;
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
