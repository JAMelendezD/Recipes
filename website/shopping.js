// The recipe source contains English and French labels. Match only known
// plural spellings and equivalent units. Keep unknown measures separate.
const groceryAisles = [
  ['🥕 Produce', /shallot|onion|garlic|tomato|spinach|baby bella|portobello|mushroom|thyme|pomme|grenade|carrot|lemon|oignon|échalote|champignon|citron/],
  ['🥛 Dairy & eggs', /cheese|milk|butter|œuf|oeuf|eggs?|lait|beurre|fromage|crème/],
  ['🍗 Meat & fish', /chicken (breast|tender)|beef|pork|salmon|poulet|saumon/],
  ['🥖 Bakery & baking', /farine|sucre|levure|pâte|flour|sugar|yeast|bread|pastry/],
  ['🫙 Pantry', /stock|orzo|oil|huile|sel|salt|pasta|rice|broth|eau|water/],
  ['🛒 Other', /.*/]
];

function baseServings(recipe) {
  const count = Number(recipe.times.find(([label]) => label === 'Serves')?.[1]);
  return Number.isInteger(count) && count > 0 ? count : null;
}

function formatAmount(value) {
  const whole = Math.floor(value);
  for (const denominator of [1, 2, 3, 4, 6, 8, 12, 16]) {
    const part = (value - whole) * denominator;
    if (Math.abs(part - Math.round(part)) > 1e-7) continue;
    if (denominator === 1) return String(Math.round(value));
    return (whole ? whole + ' ' : '') + Math.round(part) + '/' + denominator;
  }
  return String(Number(value.toPrecision(4)));
}

function measure(raw) {
  const text = raw.trim().replace(',', '.');
  const match = text.match(/^(?:(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)|(\d*\.?\d+))\s*([a-zA-Zé. ]*)$/);
  if (!match || Number(match[3]) === 0) return null;
  const value = match[4] ? Number(match[4]) : Number(match[1] || 0) + match[2] / match[3];
  const unit = match[5].trim().toLowerCase().replace(/\.$/, '');
  const normalized = {cups:'cup', boxes:'box', tbsp:'tbsp', tablespoons:'tbsp', tablespoon:'tbsp',
    teaspoons:'tsp', teaspoon:'tsp', ounces:'oz', ounce:'oz', grams:'g', gram:'g'}[unit] || unit;
  const metric = {kg:['g', 1000], g:['g', 1], l:['ml', 1000], cl:['ml', 10], ml:['ml', 1]}[normalized];
  return metric ? [metric[0], value * metric[1]] : [normalized, value];
}

function formatMeasure(unit, value) {
  if (unit === 'g' && value >= 1000) return formatAmount(value / 1000) + ' kg';
  if (unit === 'ml' && value >= 1000) return formatAmount(value / 1000) + ' l';
  if (value > 1 && unit === 'cup') unit = 'cups';
  if (value > 1 && unit === 'box') unit = 'boxes';
  return [formatAmount(value), unit].filter(Boolean).join(' ');
}

function groceryRows(recipes, plan) {
  const items = new Map();
  for (const recipe of recipes) {
    const servings = plan.get(recipe.id);
    if (!servings) continue;
    const factor = servings / (baseServings(recipe) || 1);
    for (const [raw, ingredient] of recipe.ingredients) {
      const name = ingredient.trim().replace(/^./, c => c.toUpperCase()) || raw;
      const key = name.toLowerCase().normalize().replace(/\s+/g, ' ')
        .replace(/^(shallot|onion|garlic clove|egg|œuf|pomme)s$/, '$1');
      if (!items.has(key)) {
        const aisle = groceryAisles.findIndex(([, pattern]) => pattern.test(key));
        items.set(key, {name, aisle, totals: new Map(), notes: []});
      }
      const item = items.get(key);
      const parsed = ingredient && measure(raw);
      if (parsed) {
        const [unit, amount] = parsed;
        item.totals.set(unit, (item.totals.get(unit) || 0) + amount * factor);
      } else if (raw && ingredient) {
        item.notes.push(factor === 1 ? raw : raw + ' × ' + formatAmount(factor));
      } else {
        item.notes.push('as needed');
      }
    }
  }
  const rows = [];
  for (const [key, item] of items) {
    const amounts = Array.from(item.totals, ([unit, value]) => formatMeasure(unit, value));
    const amount = amounts.concat([...new Set(item.notes)]).join(' + ');
    rows.push({name: item.name, amount, aisle: item.aisle, id: JSON.stringify([key, amount])});
  }
  return rows.sort((a, b) => a.aisle - b.aisle || a.name.localeCompare(b.name));
}

(() => {
  const modal = $('#shopping'), choices = $('#choices'), list = $('#groceries');
  const make = $('#make-list'), download = $('#export-list'), copy = $('#copy-list');
  const clear = $('#clear-plan'), edit = $('#edit-plan');
  const savedPlan = read('groceries', {});
  const plan = new Map();
  for (const recipe of recipes) {
    const n = savedPlan[recipe.id];
    if (Number.isSafeInteger(n) && n > 0) plan.set(recipe.id, n);
  }
  const checked = new Set(read('collected', []));
  let rows = [], showingList = false, downloadURL;

  function updatePlan() {
    rows = groceryRows(recipes, plan);
    const valid = new Set(rows.map(item => item.id));
    for (const key of checked) if (!valid.has(key)) checked.delete(key);
    store('groceries', Object.fromEntries(plan));
    store('collected', [...checked]);
    const badge = $('#shop small');
    badge.hidden = !plan.size;
    badge.textContent = plan.size;
    clear.hidden = !plan.size || showingList;
    make.disabled = !rows.length;
    make.textContent = rows.length ? 'View list · ' + rows.length + (rows.length === 1 ? ' item' : ' items') : 'View list';
  }

  function servingLabel(base, selected) {
    if (selected) return (base ? 'Servings' : 'Batches') + ' · <u>Remove</u>';
    return base ? 'Serves ' + base : '1 batch';
  }
  function drawChoices() {
    choices.innerHTML = recipes.map((r, index) => {
      const n = plan.get(r.id), base = baseServings(r), title = escapeText(r.title);
      const units = base ? 'servings' : 'batches';
      return `<div class="choice" data-recipe="${index}">
        <button class="pick" aria-pressed="${!!n}" aria-label="${title}">
          ${photo(r)}<span>${title}<small>${servingLabel(base, n)}</small></span>
        </button>
        <button class="add" ${n ? 'hidden' : ''} aria-label="Add ${title}">+ Add</button>
        <div class="portions" ${n ? '' : 'hidden'}>
          <button class="less" aria-label="Decrease ${units} for ${title}">−</button>
          <input type="number" inputmode="numeric" min="1" step="1" value="${n || base || 1}" aria-label="${title} ${units}">
          <button class="more" aria-label="Increase ${units} for ${title}">+</button>
        </div>
      </div>`;
    }).join('');
  }

  function select(row, value) {
    const r = recipes[Number(row.dataset.recipe)];
    if (value) plan.set(r.id, value);
    else plan.delete(r.id);
    row.querySelector('.pick').setAttribute('aria-pressed', !!value);
    row.querySelector('.add').hidden = !!value;
    row.querySelector('.portions').hidden = !value;
    row.querySelector('input').value = value || baseServings(r) || 1;
    row.querySelector('small').innerHTML = servingLabel(baseServings(r), value);
    updatePlan();
  }

  choices.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    const row = button.closest('.choice'), r = recipes[Number(row.dataset.recipe)];
    const n = plan.get(r.id);
    if (button.matches('.more') && !Number.isSafeInteger(n + 1)) return;
    if (button.matches('.less')) select(row, n - 1);
    else if (button.matches('.more')) select(row, n + 1);
    else select(row, n ? 0 : baseServings(r) || 1);
  };
  choices.onchange = event => {
    const input = event.target, row = input.closest('.choice');
    const n = input.valueAsNumber;
    if (Number.isSafeInteger(n) && n > 0) select(row, n);
    else input.value = plan.get(recipes[Number(row.dataset.recipe)].id);
  };

  function groupTitle(item, i) {
    return rows[i - 1]?.aisle !== item.aisle ? groceryAisles[item.aisle][0] : '';
  }
  function drawList() {
    list.innerHTML = rows.map((item, i) => {
      const title = groupTitle(item, i);
      return (title ? '<h3>' + title + '</h3>' : '') +
        `<label class="grocery"><input type="checkbox" value="${i}" ${checked.has(item.id) ? 'checked' : ''}>
          <span>${escapeText(item.name)}</span><b>${escapeText(item.amount)}</b></label>`;
    }).join('');
    refreshDownload();
  }

  function listText() {
    const lines = ['Shopping list'];
    rows.forEach((item, i) => {
      const title = groupTitle(item, i);
      if (title) lines.push('', title);
      lines.push((checked.has(item.id) ? '☑ ' : '☐ ') + item.name + ' — ' + item.amount);
    });
    return lines.join('\n') + '\n';
  }
  function releaseDownload() {
    if (downloadURL) URL.revokeObjectURL(downloadURL);
    downloadURL = null;
    download.removeAttribute('href');
  }
  function refreshDownload() {
    $('#shop-info').textContent = checked.size + ' of ' + rows.length + ' collected';
    releaseDownload();
    downloadURL = URL.createObjectURL(new Blob([listText()], {type:'text/plain;charset=utf-8'}));
    download.href = downloadURL;
  }
  list.onchange = event => {
    const input = event.target, id = rows[Number(input.value)].id;
    if (input.checked) checked.add(id);
    else checked.delete(id);
    store('collected', [...checked]);
    refreshDownload();
  };

  function show(showList) {
    showingList = showList;
    choices.hidden = make.hidden = showList;
    list.hidden = download.hidden = edit.hidden = !showList;
    clear.hidden = !plan.size || showList;
    copy.hidden = !showList || !navigator.clipboard?.writeText;
    copy.textContent = 'Copy list';
    if (showList) drawList();
    else {
      $('#shop-info').textContent = 'Choose recipes and servings';
      drawChoices();
      releaseDownload();
    }
    (showList ? list : choices).scrollTop = 0;
  }
  make.onclick = () => show(true);
  edit.onclick = () => show(false);
  clear.onclick = () => {
    if (!confirm('Clear all recipes and checked groceries?')) return;
    plan.clear();
    updatePlan();
    show(false);
  };
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(listText());
      copy.textContent = 'Copied';
    } catch {
      copy.textContent = 'Use download';
    }
    setTimeout(() => { copy.textContent = 'Copy list'; }, 1800);
  };
  $('#shop').onclick = () => {
    show(showingList && rows.length > 0);
    modal.showModal();
  };
  $('#close-shop').onclick = () => modal.close();
  modal.onclose = releaseDownload;
  updatePlan();
  showingList = rows.length > 0;
})();
