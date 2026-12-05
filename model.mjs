export const resources = ['emerald', 'ore', 'wood', 'fish', 'crop'];
export const resourceLabel = {emerald: 'Emeralds', ore: 'Ore', wood: 'Wood', fish: 'Fish', crop: 'Crops'};
export const treasuries = ['VLow', 'Low', 'Med', 'High', 'VHigh'];
const treasuryBonus = [0, 0.1, 0.2, 0.25, 0.3];
const coreUpkeep = [0, 100, 300, 600, 1200, 2400, 4800, 8400, 12000, 15600, 19200, 22800];
const speed = [1, 4 / 3, 2, 4];
const storage = [1, 2, 4, 8, 15, 34, 80];
const towers = {
  Power: {label: 'Tower Damage', max: 11, resource: 'ore', upkeep: coreUpkeep},
  Tempo: {label: 'Tower Attack Speed', max: 11, resource: 'crop', upkeep: coreUpkeep},
  Vitality: {label: 'Tower Health', max: 11, resource: 'wood', upkeep: coreUpkeep},
  Guard: {label: 'Tower Defence', max: 11, resource: 'fish', upkeep: coreUpkeep},
};
export const upgrades = {...towers,
  Minions: {label: 'Stronger Minions', max: 4, resource: 'wood'},
  Targets: {label: 'Tower Multi-Attacks', max: 1, resource: 'fish'},
  Aura: {label: 'Tower Aura', max: 3, resource: 'crop'},
  Volley: {label: 'Tower Volley', max: 3, resource: 'ore'},
  GatherXP: {label: 'Gathering Experience', max: 8, resource: 'wood'},
  CombatXP: {label: 'Mob Experience', max: 8, resource: 'fish'},
  MobPower: {label: 'Mob Damage', max: 8, resource: 'crop'},
  PlayerPower: {label: 'PvP Damage', max: 8, resource: 'ore'},
  GuildXP: {label: 'XP Seeking', max: 9, resource: 'emerald'},
  Tomes: {label: 'Tome Seeking', max: 3, resource: 'fish'},
  EmeraldDrops: {label: 'Emerald Seeking', max: 5, resource: 'wood'},
  Stock: {label: 'Larger Resource Storage', max: 6, resource: 'emerald'},
  Vault: {label: 'Larger Emerald Storage', max: 6, resource: 'wood'},
  ResourceYield: {label: 'Efficient Resources', max: 6, resource: 'emerald'},
  EmeraldYield: {label: 'Efficient Emeralds', max: 3, resource: 'ore'},
  ResourceSpeed: {label: 'Resource Rate', max: 3, resource: 'emerald'},
  EmeraldSpeed: {label: 'Emerald Rate', max: 3, resource: 'crop'},
};

export function emptyPlan() {
  return {version: 1, headquarters: null, holdings: {}, transfers: {}};
}

export function holding(treasury = 0) {
  return {treasury, levels: {}, extra: {}};
}

export function claimFrom(territories, treasury, headquarters = territories[0]) {
  return {...emptyPlan(), headquarters: headquarters ?? null,
    holdings: Object.fromEntries(territories.map(name => [name, holding(treasury)]))};
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function readPlan(data, world) {
  if (!record(data) || data.version !== 1 || !record(data.holdings) || !record(data.transfers)) throw Error('Invalid planner file');
  const plan = emptyPlan();
  for (const [name, config] of Object.entries(data.holdings)) {
    if (!Object.hasOwn(world, name) || !record(config) || !Number.isInteger(config.treasury) ||
        config.treasury < 0 || config.treasury >= treasuries.length || !record(config.levels) || !record(config.extra)) {
      throw Error('Unknown territory or invalid territory settings');
    }
    const levels = Object.entries(config.levels);
    if (levels.some(([id, level]) => !Object.hasOwn(upgrades, id) || !Number.isInteger(level) ||
        level < 0 || level > upgrades[id].max)) throw Error('Invalid upgrade level');
    const extra = Object.entries(config.extra);
    if (extra.some(([id, amount]) => !resources.includes(id) || !Number.isSafeInteger(amount) || amount < 0)) throw Error('Invalid upkeep');
    plan.holdings[name] = {treasury: config.treasury, levels: Object.fromEntries(levels), extra: Object.fromEntries(extra)};
  }
  if (data.headquarters !== null && !Object.hasOwn(plan.holdings, data.headquarters)) throw Error('HQ is outside this claim');
  if (Object.entries(data.transfers).some(([id, amount]) => !resources.includes(id) || !Number.isSafeInteger(amount))) throw Error('Invalid transfer');
  return {...plan, headquarters: data.headquarters, transfers: {...data.transfers}};
}

export function territoryEconomy(territory, config, isHq = false) {
  const {levels, treasury, extra} = config;
  const baseline = 1 + treasuryBonus[treasury];
  const emeraldFactor = baseline * [1, 1.35, 2, 4][levels.EmeraldYield ?? 0] * speed[levels.EmeraldSpeed ?? 0];
  const resourceFactor = baseline * (1 + (levels.ResourceYield ?? 0) / 2) * speed[levels.ResourceSpeed ?? 0];
  const upkeep = Object.fromEntries(resources.map(key => [key, extra[key] ?? 0]));
  const unknown = new Set();
  for (const [key, level] of Object.entries(levels)) {
    if (level === 0) continue;
    const upgrade = upgrades[key];
    if (upgrade.upkeep) upkeep[upgrade.resource] += upgrade.upkeep[level];
    else if (!Object.hasOwn(extra, upgrade.resource)) unknown.add(upgrade.resource);
  }
  return Object.fromEntries(resources.map(key => {
    const emerald = key === 'emerald';
    const produced = Math.round((territory.output[key] ?? 0) * (emerald ? emeraldFactor : resourceFactor));
    const capacity = emerald ? (isHq ? 5000 : 1000) * storage[levels.Vault ?? 0] :
      (isHq ? 1500 : 300) * storage[levels.Stock ?? 0];
    return [key, {produced, upkeep: upkeep[key], capacity, unknown: unknown.has(key)}];
  }));
}

export function matchingTerritories(plan, world, mode, query) {
  const normalized = query.toLowerCase().trim();
  return Object.keys(plan.holdings).filter(name => {
    if (!normalized) return true;
    if (mode === 'resource') return resources.some(id => world[name].output[id] > 0 && resourceLabel[id].toLowerCase().includes(normalized));
    if (mode === 'buff') return Object.keys(plan.holdings[name].levels).some(id => plan.holdings[name].levels[id] > 0 &&
      upgrades[id].label.toLowerCase().includes(normalized));
    return name.toLowerCase().includes(normalized);
  });
}

export function connectedAreas(world, ffa) {
  const names = new Map([['Lutho', 'Lutho'], ['Troms Lake', 'Troms'], ['Nexus of Light', 'Nexus of Light'],
    ['Mycelial Expanse', 'Mycelial Expanse'], ['Big Mushroom Cave', 'Big Mushroom Cave']]);
  const unseen = new Set(ffa);
  const areas = [];
  while (unseen.size) {
    const start = unseen.values().next().value;
    const members = [start];
    unseen.delete(start);
    for (let cursor = 0; cursor < members.length; cursor++) {
      for (const next of world[members[cursor]].links) {
        if (unseen.delete(next)) members.push(next);
      }
    }
    areas.push({name: names.get(members.find(name => names.has(name))) ?? start, members});
  }
  return areas;
}

export function queueEstimates(world, plan, targets, tax) {
  const owned = new Set(Object.keys(plan.holdings));
  const base = [0, 200, 800, 2000, 4000][Math.min(4, owned.size)];
  if (base === 0) return new Map(targets.map(name => [name, 0]));
  const distance = new Map([[plan.headquarters, 0]]);
  const unvisited = new Set(Object.keys(world));
  while (unvisited.size) {
    let current;
    let best = Infinity;
    for (const name of unvisited) {
      const cost = distance.get(name) ?? Infinity;
      if (cost < best) { current = name; best = cost; }
    }
    if (current === undefined) break;
    unvisited.delete(current);
    const onwards = best + (owned.has(current) ? 0 : 1);
    for (const next of world[current].links) {
      if (unvisited.has(next) && onwards < (distance.get(next) ?? Infinity)) distance.set(next, onwards);
    }
  }
  return new Map(targets.filter(name => !owned.has(name) && distance.has(name))
      .map(name => [name, Math.round(base * (1 + tax / 100) ** distance.get(name))]));
}
