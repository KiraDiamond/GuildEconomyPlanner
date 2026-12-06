import {resources, resourceLabel, treasuries, upgrades, emptyPlan, holding, claimFrom,
  readPlan, territoryEconomy, matchingTerritories, connectedAreas, queueEstimates} from './model.mjs';
import {territoryAtlas} from './atlas.mjs?v=claim-controls';
import terrainTiles from './data/terrain.json' with {type: 'json'};
import {makeCode, expandCode} from './portable.mjs';

const $ = (id) => document.getElementById(id);
const add = (id, event, handler) => $(id).addEventListener(event, handler);
const on = (id, handler) => add(id, 'click', handler);
const renderNumber = new Intl.NumberFormat('en');
const renderCompact = new Intl.NumberFormat('en', {notation: 'compact', maximumFractionDigits: 1});
const number = value => renderNumber.format(value);
const storageKey = 'guild-economy-planner:v1';
const treasuryCodes = ['VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH'];
const byName = new Intl.Collator('en', {sensitivity: 'base'});

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function button(label, action, className) {
  const control = node('button', label, className);
  control.type = 'button';
  control.addEventListener('click', action);
  return control;
}

function options(select, choices) {
  select.replaceChildren(...choices.map(([value, label]) => new Option(label, value)));
}

function notify(message) {
  $('status').textContent = message;
}

async function dataFile(name) {
  const response = await fetch(`data/${name}.json`);
  if (!response.ok) throw Error(`Could not load ${name}`);
  return response.json();
}

async function start() {
  const [world, presets, ffa] = await Promise.all(['world', 'presets', 'ffa'].map(dataFile));
  notify('');
  const areas = connectedAreas(world, ffa);
  const worldNames = Object.keys(world).sort(byName.compare);
  let plan = emptyPlan();
  let view = 'claim';
  const picked = new Set();
  let mapFocus = null;
  let liveGuilds = null;
  let reportedTreasury = new Map();
  let treasuryRequest = 0;
  let shareGeneration = 0;
  let confirmation = null;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) plan = readPlan(JSON.parse(saved), world);
  } catch {
    notify('The saved plan could not be read.');
  }

  const atlas = territoryAtlas($('atlas'), world, terrainTiles, inspect, name => {
    if (Object.hasOwn(plan.holdings, name)) editor([name]);
    else addTerritory(name);
  });
  $('territory-options').replaceChildren(...worldNames.map(name => new Option(name)));

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(plan));
    } catch {
      notify('This browser could not save your plan. Export a file to keep a copy.');
    }
  }

  function replacePlan(next, message) {
    plan = next;
    picked.clear();
    $('claim-search').value = '';
    notify(message);
    persist();
    showView('claim');
  }

  function hasPlan() {
    return Object.keys(plan.holdings).length > 0 || Object.values(plan.transfers).some(Boolean);
  }

  function showView(name) {
    view = name;
    for (const control of document.querySelectorAll('[data-view]')) {
      $(control.dataset.view + '-view').hidden = name !== control.dataset.view;
      control.setAttribute('aria-pressed', String(name === control.dataset.view));
    }
    render();
  }

  function economy(name) {
    return territoryEconomy(world[name], plan.holdings[name], name === plan.headquarters);
  }

  function claimTotals() {
    const values = Object.fromEntries(resources.map(id => [id, {produced: 0, upkeep: 0, unknown: false}]));
    for (const name of Object.keys(plan.holdings)) {
      for (const [id, metrics] of Object.entries(economy(name))) {
        values[id].produced += metrics.produced;
        values[id].upkeep += metrics.upkeep;
        values[id].unknown ||= metrics.unknown;
      }
    }
    return values;
  }

  function renderClaim() {
    const names = Object.keys(plan.holdings);
    $('claim-meta').textContent = `${names.length} ${names.length === 1 ? 'territory' : 'territories'} · ${plan.headquarters ? `HQ ${plan.headquarters}` : 'Choose a territory to start'}`;
    $('metrics').replaceChildren(...Object.entries(claimTotals()).map(([id, value]) => {
      const item = node('article', undefined, 'metric');
      const net = value.produced - value.upkeep + (plan.transfers[id] ?? 0);
      item.append(node('h2', resourceLabel[id]), node('strong', `${net > 0 ? '+' : ''}${number(net)} / hr`,
        value.unknown ? 'uncertain' : net < 0 ? 'negative' : 'positive'),
      node('small', value.unknown ? 'Bonus upkeep needed' : `${number(value.produced)} produced · ${number(value.upkeep)} upkeep`));
      return item;
    }));

    const visible = matchingTerritories(plan, world, $('search-mode').value, $('claim-search').value).sort(byName.compare);
    $('results-count').textContent = `${visible.length} of ${names.length} territories`;
    $('empty-claim').hidden = names.length > 0;
    $('territory-rows').replaceChildren(...visible.map(name => {
      const card = node('article', undefined, 'territory-card');
      const check = node('input');
      check.type = 'checkbox';
      check.checked = picked.has(name);
      check.setAttribute('aria-label', `Select ${name}`);
      check.addEventListener('change', () => {
        if (check.checked) picked.add(name); else picked.delete(name);
        updateSelection(visible);
      });
      const header = node('header', undefined, 'territory-heading');
      const title = node('h3', name, 'territory-name');
      if (name === plan.headquarters) title.append(node('span', 'HQ', 'hq'));
      header.append(title, check);
      const claimData = plan.holdings[name];
      const production = Object.entries(economy(name)).filter(([, value]) => value.produced > 0)
        .map(([id, value]) => {
          const line = node('li');
          line.append(node('span', resourceLabel[id]), node('strong', `+${number(value.produced)} / hr`));
          return line;
        });
      const buffs = Object.entries(claimData.levels).filter(([, level]) => level > 0);
      const yields = node('ul', undefined, 'territory-yields');
      yields.append(...production);
      const action = node('div', undefined, 'territory-actions');
      const edit = button('Edit', () => editor([name]), 'table-edit');
      edit.setAttribute('aria-label', `Edit ${name}`);
      card.addEventListener('dblclick', event => {
        if (!event.target.closest('button, input')) editor([name]);
      });
      action.append(node('span', `${treasuries[claimData.treasury]} treasury`), edit);
      card.append(header, yields);
      if (buffs.length) card.append(node('p', buffs.map(([id, level]) => `${upgrades[id].label} ${level}`).join(' · '), 'territory-buffs'));
      card.append(action);
      return card;
    }));
    updateSelection(visible);
  }

  function updateSelection(visible) {
    const matching = visible.filter(name => picked.has(name)).length;
    $('select-visible').checked = visible.length > 0 && matching === visible.length;
    $('select-visible').indeterminate = matching > 0 && matching < visible.length;
    $('select-visible').disabled = visible.length === 0;
    $('batch').hidden = picked.size === 0;
    $('selected-count').textContent = `${picked.size} selected`;
  }

  function renderFfa() {
    const tax = $('tax').valueAsNumber;
    const costs = Number.isFinite(tax) && $('tax').validity.valid ? queueEstimates(world, plan, ffa, tax) : new Map();
    const owned = Object.keys(plan.holdings).length;
    $('ffa-meta').textContent = plan.headquarters ? `From ${plan.headquarters} · ${owned} owned` : 'A guild with no territories queues for free.';
    const expanded = new Set([...$('ffa-areas').querySelectorAll('details[open]')].map(item => item.dataset.area));
    $('ffa-areas').replaceChildren(...areas.map(area => {
      const card = node('article', undefined, 'area-card');
      const members = area.members.filter(name => !Object.hasOwn(plan.holdings, name));
      const prices = members.filter(name => costs.has(name)).map(name => costs.get(name));
      const values = node('dl');
      const minimum = Math.min(...prices);
      const maximum = Math.max(...prices);
      const compact = value => renderCompact.format(value);
      const range = prices.length === 0 ? '—' : minimum === maximum ? number(minimum) :
        compact(minimum) === compact(maximum) ? `${number(minimum)}–${number(maximum)}` : `${compact(minimum)}–${compact(maximum)}`;
      for (const [key, value] of [['Emeralds per territory', range], ['Total to queue', prices.length || members.length === 0 ? number(prices.reduce((sum, cost) => sum + cost, 0)) : '—']]) {
        const metric = node('div');
        metric.append(node('dt', key), node('dd', value));
        values.append(metric);
      }
      const detail = node('details');
      detail.dataset.area = area.name;
      detail.open = expanded.has(area.name);
      const memberList = node('ul');
      for (const name of area.members) {
        const row = node('li');
        const cost = Object.hasOwn(plan.holdings, name) ? 'Owned' : costs.has(name) ? `${number(costs.get(name))} emeralds` : 'Unavailable';
        row.append(node('span', name), node('span', cost));
        memberList.append(row);
      }
      detail.append(node('summary', `${area.members.length} territories · ${prices.length} to queue`), memberList);
      card.append(node('h2', `${area.name} FFA`), values, detail);
      return card;
    }));
  }

  function inspect(name) {
    mapFocus = name;
    $('atlas-search').value = name;
    renderAtlas();
  }

  function renderAtlas() {
    const terrainVisible = $('atlas-terrain').checked;
    $('terrain-credit').hidden = !terrainVisible;
    atlas.draw(plan, $('atlas-scope').value, mapFocus, terrainVisible);
    if (!mapFocus) return;
    const territory = world[mapFocus];
    $('atlas-detail').replaceChildren(node('h2', mapFocus),
      node('p', Object.entries(territory.output).map(([id, output]) => `${number(output)} ${resourceLabel[id]}/hr`).join(' · '), 'hint'),
      node('p', `${territory.links.length} connections`),
      ...territory.links.map(name => button(name, () => inspect(name), 'table-edit')),
      node('p'), Object.hasOwn(plan.holdings, mapFocus) ? button('Edit territory', () => editor([mapFocus]), 'primary') :
        button('Add to claim', () => addTerritory(mapFocus), 'primary'));
  }

  function render() {
    if (view === 'atlas') renderAtlas();
    else if (view === 'ffa') renderFfa();
    else renderClaim();
  }

  function addTerritory(name) {
    if (Object.hasOwn(plan.holdings, name)) return;
    plan.holdings[name] = holding();
    plan.headquarters ??= name;
    persist();
    render();
    notify(`${name} added.`);
  }

  const territoryInput = query => worldNames.find(name => name.toLowerCase() === query.trim().toLowerCase());
  on('add-open', () => {
    $('add-name').value = '';
    $('add-error').textContent = '';
    $('add-dialog').showModal();
  });
  on('add-apply', () => {
    const name = territoryInput($('add-name').value);
    if (!name || Object.hasOwn(plan.holdings, name)) {
      $('add-error').textContent = name ? 'This territory is already in the claim.' : 'Choose a territory from the world list.';
      return;
    }
    $('add-dialog').close();
    addTerritory(name);
  });
  add('add-name', 'keydown', event => { if (event.key === 'Enter') $('add-apply').click(); });
  add('atlas-search', 'change', () => {
    const name = territoryInput($('atlas-search').value);
    if (name) inspect(name);
  });
  add('atlas-scope', 'change', () => { atlas.reset(); renderAtlas(); });
  add('atlas-terrain', 'change', renderAtlas);
  on('zoom-in', () => atlas.zoom(1.4));
  on('zoom-out', () => atlas.zoom(1 / 1.4));
  on('zoom-reset', atlas.reset);
  add('tax', 'input', renderFfa);
  add('claim-search', 'input', renderClaim);
  add('search-mode', 'change', renderClaim);
  add('claim-search', 'dblclick', () => {
    const mode = $('search-mode');
    mode.selectedIndex = (mode.selectedIndex + 1) % mode.length;
    $('claim-search').select();
    renderClaim();
  });
  add('select-visible', 'change', () => {
    for (const name of matchingTerritories(plan, world, $('search-mode').value, $('claim-search').value)) {
      if ($('select-visible').checked) picked.add(name); else picked.delete(name);
    }
    renderClaim();
  });
  on('selection-clear', () => { picked.clear(); renderClaim(); });
  on('batch-edit', () => editor([...picked]));
  on('batch-remove', () => {
    const remove = [...picked];
    ask('Remove selected territories?', `This removes ${remove.length} ${remove.length === 1 ? 'territory' : 'territories'} and their settings.`, 'Remove', () => {
      for (const name of remove) delete plan.holdings[name];
      if (!Object.hasOwn(plan.holdings, plan.headquarters)) plan.headquarters = Object.keys(plan.holdings)[0] ?? null;
      picked.clear();
      persist();
      render();
    });
  });

  function radio(group, value, label) {
    const wrapper = node('label');
    const input = node('input');
    Object.assign(input, {type: 'radio', name: group, value});
    wrapper.append(input, label);
    return wrapper;
  }
  $('preset-options').append(...Object.keys(presets).map(name => radio('claim', name, name)));
  $('treasury-options').append(...treasuries.map((label, value) => radio('treasury', value, label)));
  const presetForm = $('preset-form');
  on('preset-open', () => {
    presetForm.reset();
    $('preset-apply').disabled = true;
    $('preset-warning').hidden = !hasPlan();
    $('preset-dialog').showModal();
  });
  presetForm.addEventListener('change', () => {
    $('preset-apply').disabled = !presetForm.elements.claim.value || !presetForm.elements.treasury.value;
  });
  on('preset-apply', () => {
    const name = presetForm.elements.claim.value;
    const tier = Number(presetForm.elements.treasury.value);
    const next = claimFrom(presets[name], tier);
    next.transfers = plan.transfers;
    $('preset-dialog').close();
    replacePlan(next, `${name} loaded with ${treasuries[tier]} treasury.`);
  });

  function inputField(label, name, value, config = {}) {
    const wrapper = node('label', undefined, 'input-label');
    const input = node('input');
    Object.assign(input, {type: 'number', name, step: '1', value: value ?? '', ...config});
    wrapper.append(node('span', label), input);
    return wrapper;
  }

  function showEconomyPreview(next, name) {
    const table = node('table');
    const head = node('tr');
    for (const label of ['Resource', 'Production / hr', 'Known upkeep / hr', 'Capacity']) head.append(node('th', label));
    const thead = node('thead');
    thead.append(head);
    const tbody = node('tbody');
    for (const [key, value] of Object.entries(territoryEconomy(world[name], next, plan.headquarters === name))) {
      const row = node('tr');
      row.append(node('td', resourceLabel[key]), node('td', number(value.produced)),
        node('td', value.unknown ? `${number(value.upkeep)} + unknown` : number(value.upkeep)), node('td', number(value.capacity)));
      tbody.append(row);
    }
    table.append(thead, tbody);
    $('editor-summary').replaceChildren(table);
  }

  let editing = [];
  const editForm = $('edit-form');
  function editor(names) {
    editing = names;
    const only = names.length === 1;
    $('edit-title').textContent = only ? names[0] : `Edit ${names.length} territories`;
    $('hq-apply').hidden = !only || names[0] === plan.headquarters;
    $('editor-summary').hidden = !only;
    options($('edit-treasury'), [...(only ? [] : [['', 'Keep each treasury']]), ...treasuries.map((label, value) => [value, label])]);
    if (only) $('edit-treasury').value = String(plan.holdings[names[0]].treasury);
    $('upgrade-fields').replaceChildren(...Object.entries(upgrades).map(([id, value]) =>
      inputField(value.label, `level.${id}`, only ? plan.holdings[names[0]].levels[id] ?? 0 : '',
        {min: '0', max: String(value.max), placeholder: 'Keep level'})));
    $('upkeep-fields').replaceChildren(...resources.map(key => inputField(resourceLabel[key], `extra.${key}`,
      only ? plan.holdings[names[0]].extra[key] : '', {min: '0', max: '1000000000', placeholder: only ? 'Unknown' : 'Keep value'})));
    if (only) showEconomyPreview(plan.holdings[names[0]], names[0]);
    $('edit-dialog').showModal();
  }

  function editHolding(config) {
    const next = {treasury: config.treasury, levels: {...config.levels}, extra: {...config.extra}};
    const form = new FormData(editForm);
    if (form.get('treasury') !== '') next.treasury = Number(form.get('treasury'));
    for (const [key, value] of form) {
      const [type, id] = key.split('.');
      if (type === 'level' && value !== '') {
        if (value === '0') delete next.levels[id]; else next.levels[id] = Number(value);
      } else if (type === 'extra') {
        if (value !== '') next.extra[id] = Number(value);
        else if (editing.length === 1) delete next.extra[id];
      }
    }
    return next;
  }
  editForm.addEventListener('input', () => {
    if (editing.length === 1 && editForm.checkValidity()) showEconomyPreview(editHolding(plan.holdings[editing[0]]), editing[0]);
  });
  on('edit-apply', () => {
    if (!editForm.reportValidity()) return;
    for (const name of editing) plan.holdings[name] = editHolding(plan.holdings[name]);
    $('edit-dialog').close();
    persist();
    render();
  });
  on('hq-apply', () => {
    plan.headquarters = editing[0];
    $('edit-dialog').close();
    persist();
    render();
    notify(`${plan.headquarters} is now your HQ.`);
  });
  on('reset-upgrades', () => {
    for (const field of editForm.querySelectorAll('[name^="level."]')) field.value = '0';
    if (editing.length === 1 && editForm.checkValidity()) showEconomyPreview(editHolding(plan.holdings[editing[0]]), editing[0]);
  });

  on('transfers-open', () => {
    $('transfer-fields').replaceChildren(...resources.map(id => inputField(resourceLabel[id], id, plan.transfers[id] ?? 0,
      {min: '-1000000000', max: '1000000000'})));
    $('transfers-dialog').showModal();
  });
  on('transfers-apply', () => {
    const form = $('transfers-form');
    if (!form.reportValidity()) return;
    plan.transfers = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, Number(value)]));
    $('transfers-dialog').close();
    persist();
    render();
  });

  function ask(title, message, label, action) {
    confirmation = action;
    $('confirm-title').textContent = title;
    $('confirm-text').textContent = message;
    $('confirm-apply').textContent = label;
    if (!$('confirm-dialog').open) $('confirm-dialog').showModal();
  }
  on('confirm-apply', () => {
    const action = confirmation;
    confirmation = null;
    $('confirm-dialog').close();
    action?.();
  });

  function review(next, label, refresh = false) {
    if (hasPlan()) ask('Replace the current plan?', `${label} will replace the claim and economy currently saved in this browser.`,
      'Load plan', () => {
        replacePlan(next, `${label} loaded.`);
        if (refresh) location.reload();
      });
    else replacePlan(next, `${label} loaded.`);
  }

  function loadGuilds(refresh = false) {
    if (refresh) liveGuilds = null;
    liveGuilds ??= fetch('https://wynnmap.zatzou.com/api/v3/terr/state', {signal: AbortSignal.timeout(8000)})
      .then(response => {
        if (!response.ok) throw Error('Could not load guilds');
        return response.json();
      }).then(({terrs}) => {
        const guilds = new Map();
        const tiers = new Map();
        for (const [name, territory] of Object.entries(terrs)) {
          const guild = territory.guild;
          if (!Object.hasOwn(world, name)) continue;
          const tier = treasuryCodes.indexOf(territory.treasury);
          if (tier >= 0) tiers.set(name, tier);
          if (!guild?.prefix) continue;
          if (!guilds.has(guild.prefix)) guilds.set(guild.prefix, {name: guild.name, holdings: [], hq: null});
          const entry = guilds.get(guild.prefix);
          entry.holdings.push([name, holding(Math.max(0, tier))]);
          if (territory.hq) entry.hq = name;
        }
        reportedTreasury = tiers;
        return guilds;
      }).catch(error => { liveGuilds = null; throw error; });
    return liveGuilds;
  }

  function treasuryTargets() {
    return $('treasury-scope').value === 'selected' ? [...picked] : Object.keys(plan.holdings);
  }

  function applyTreasury(changes) {
    for (const [name, tier] of changes) plan.holdings[name].treasury = tier;
    $('treasury-dialog').close();
    notify(`Treasury updated for ${changes.length} ${changes.length === 1 ? 'territory' : 'territories'}.`);
    persist();
    render();
  }

  on('treasury-open', () => {
    if (Object.keys(plan.holdings).length === 0) {
      notify('Add territories before setting treasury.');
      return;
    }
    const scopes = [['all', 'Entire claim']];
    if (picked.size > 0) scopes.push(['selected', `Selected (${picked.size})`]);
    options($('treasury-scope'), scopes);
    if (picked.size > 0) $('treasury-scope').value = 'selected';
    options($('treasury-level'), treasuries.map((label, tier) => [tier, label]));
    treasuryRequest++;
    $('treasury-live').disabled = false;
    $('treasury-status').textContent = '';
    $('treasury-dialog').showModal();
  });
  on('treasury-apply', () => applyTreasury(treasuryTargets().map(name => [name, Number($('treasury-level').value)])));
  on('treasury-live', async () => {
    const request = ++treasuryRequest;
    const targets = treasuryTargets();
    $('treasury-live').disabled = true;
    $('treasury-status').textContent = 'Loading reported treasury tiers…';
    try {
      await loadGuilds(true);
      if (request !== treasuryRequest || !$('treasury-dialog').open) return;
      const changes = targets.filter(name => Object.hasOwn(plan.holdings, name) && reportedTreasury.has(name))
        .map(name => [name, reportedTreasury.get(name)]);
      if (changes.length > 0) applyTreasury(changes);
      else $('treasury-status').textContent = 'The live feed did not report treasury for these territories.';
    } catch {
      if (request === treasuryRequest) $('treasury-status').textContent = 'The live treasury feed is unavailable. You can still set a tier manually.';
    } finally {
      if (request === treasuryRequest) $('treasury-live').disabled = false;
    }
  });

  on('guild-open', async () => {
    $('guild-name').value = '';
    $('guild-status').textContent = 'Loading current territory ownership…';
    $('guild-apply').disabled = true;
    $('guild-dialog').showModal();
    try {
      const guilds = await loadGuilds();
      $('guild-options').replaceChildren(...[...guilds].map(([tag, guild]) => new Option(`${tag} · ${guild.name}`)));
      $('guild-apply').disabled = false;
      $('guild-status').textContent = 'Loads current territories and reported treasury tiers.';
    } catch {
      $('guild-status').textContent = 'Live guild data is unavailable. You can still load a preset.';
    }
  });
  on('guild-apply', async () => {
    const guilds = await loadGuilds();
    const query = $('guild-name').value.toLowerCase().trim();
    const match = [...guilds].find(([tag, guild]) => [tag, guild.name, `${tag} · ${guild.name}`].some(x => x.toLowerCase() === query));
    if (!match) { $('guild-status').textContent = 'Choose a guild with territories from the suggestions.'; return; }
    const guild = match[1];
    $('guild-dialog').close();
    review({...emptyPlan(), headquarters: guild.hq ?? guild.holdings[0][0], holdings: Object.fromEntries(guild.holdings)}, guild.name);
  });

  on('export', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], {type: 'application/json'}));
    const link = node('a');
    link.href = url;
    link.download = 'guild-economy-plan.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  on('import', () => $('import-input').click());
  add('import-input', 'change', async () => {
    const file = $('import-input').files[0];
    $('import-input').value = '';
    if (!file) return;
    try {
      if (file.size > 512_000) throw Error('Plan file is too large');
      review(readPlan(JSON.parse(await file.text()), world), 'Imported plan');
    } catch {
      notify('This file could not be read as a Guild Economy Planner export.');
    }
  });

  on('share', async () => {
    const generation = ++shareGeneration;
    $('share-link').value = '';
    $('copy').disabled = true;
    $('share-feedback').textContent = '';
    $('share-dialog').showModal();
    try {
      const link = new URL(location.pathname, location.origin);
      link.hash = `plan=${await makeCode(plan)}`;
      if (generation !== shareGeneration || !$('share-dialog').open) return;
      $('share-link').value = link.href;
      $('copy').disabled = false;
      $('share-link').focus();
      $('share-link').select();
    } catch {
      $('share-feedback').textContent = 'Could not create a link. Export a file to share this plan.';
    }
  });
  on('copy', async () => {
    try {
      await navigator.clipboard.writeText($('share-link').value);
      $('share-feedback').textContent = 'Link copied.';
    } catch {
      $('share-link').select();
      $('share-feedback').textContent = 'Copy the selected link above.';
    }
  });

  async function openLink() {
    const url = new URL(location.href);
    const code = new URLSearchParams(url.hash.slice(1)).get('plan');
    if (!code) return;
    try {
      const incoming = readPlan(await expandCode(code), world);
      if (location.href === url.href) review(incoming, 'Shared plan', true);
    } catch {
      if (location.href === url.href) notify('This share link could not be read.');
    } finally {
      if (location.href === url.href) {
        url.hash = '';
        history.replaceState(history.state, '', url);
      }
    }
  }

  for (const control of document.querySelectorAll('[data-view]')) control.addEventListener('click', () => showView(control.dataset.view));
  for (const control of document.querySelectorAll('[data-close]')) control.addEventListener('click', () => control.closest('dialog').close());
  window.addEventListener('hashchange', openLink);
  render();
  for (const control of document.querySelectorAll('.masthead button')) control.disabled = false;
  openLink();
}

start().catch(error => {
  console.error(error);
  notify('The territory catalog could not be loaded. Refresh the page to try again.');
});
