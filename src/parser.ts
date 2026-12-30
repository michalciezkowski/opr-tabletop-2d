import type {
  FactionSide,
  GameScale,
  ModelToken,
  ParsedWeapon,
  TabletopUnit,
  TacticalRole,
} from './types.ts';

export function splitTopLevelComma(input: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  for (const ch of input) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

export function detectScaleFromRoster(rawText: string): GameScale | null {
  if (/\[(GFF|AOFS)\b/i.test(rawText) || /\bDemo Skirmish\b/i.test(rawText)) return 'skirmish';
  const ptsMatch = rawText.match(/\[(?:GF|AOF)\s+(\d+)\s*pts\]/i);
  if (ptsMatch && parseInt(ptsMatch[1], 10) <= 750) return 'skirmish';
  if (/\[(GF|AOF)\b/i.test(rawText)) return 'full';
  return null;
}

export function parseWeaponsLine(weaponsText: string, unitId: string): ParsedWeapon[] {
  if (!weaponsText.trim()) return [];
  const rawWeapons = splitTopLevelComma(weaponsText);
  return rawWeapons.map((raw, idx) => {
    let working = raw.trim();
    let count = 1;
    const countMatch = working.match(/^(\d+)\s*x\s+(.+)$/i);
    if (countMatch) {
      count = Math.max(1, parseInt(countMatch[1], 10));
      working = countMatch[2].trim();
    }

    const openIdx = working.indexOf('(');
    const closeIdx = working.lastIndexOf(')');
    const name = openIdx > 0 ? working.slice(0, openIdx).trim() : working;
    const inner = openIdx > 0 && closeIdx > openIdx ? working.slice(openIdx + 1, closeIdx) : '';
    const tokens = inner ? splitTopLevelComma(inner) : [];

    let range = 0;
    let attacks = 1;
    let ap = 0;
    let blast = 0;
    let deadly = 0;
    const rules: string[] = [];

    for (const tok of tokens) {
      const rangeMatch = tok.match(/^(\d+)"$/);
      if (rangeMatch) {
        range = parseInt(rangeMatch[1], 10);
        continue;
      }
      const attMatch = tok.match(/^A(\d+)$/i);
      if (attMatch) {
        attacks = parseInt(attMatch[1], 10);
        continue;
      }
      const apMatch = tok.match(/^AP\((\d+)\)$/i);
      if (apMatch) {
        ap = parseInt(apMatch[1], 10);
        continue;
      }
      const blastMatch = tok.match(/^Blast\((\d+)\)$/i);
      if (blastMatch) {
        blast = parseInt(blastMatch[1], 10);
        continue;
      }
      const deadlyMatch = tok.match(/^Deadly\((\d+)\)$/i);
      if (deadlyMatch) {
        deadly = parseInt(deadlyMatch[1], 10);
        continue;
      }
      rules.push(tok);
    }

    return {
      id: `${unitId}-w${idx}`,
      name,
      count,
      range,
      attacks,
      ap,
      blast,
      deadly,
      rules,
      raw,
    };
  });
}

function extractToughValue(rules: string[]): number {
  let maxTough = 1;
  for (const r of rules) {
    const m = r.match(/Tough\((\d+)\)/i);
    if (m) {
      maxTough = Math.max(maxTough, parseInt(m[1], 10));
    }
  }
  return maxTough;
}

function extractTransportCapacity(rules: string[]): number | null {
  for (const r of rules) {
    const m = r.match(/Transport\((\d+)\)/i);
    if (m) return parseInt(m[1], 10);
  }
  return null;
}

function inferBaseRadius(tough: number, modelCount: number): number {
  if (tough >= 12) return 1.4; // ~70mm vehicle / monster
  if (tough >= 6) return 1.05; // ~50-60mm walker / heavy
  if (tough >= 3 && modelCount === 1) return 0.78; // ~40mm hero / elite
  return 0.63; // 32mm standard infantry
}

function inferTacticalRole(
  weapons: ParsedWeapon[],
  rules: string[],
  tough: number,
  scale: GameScale,
): TacticalRole {
  const joined = rules.join(', ');
  const maxRange = weapons.reduce((acc, w) => Math.max(acc, w.range), 0);
  const heavyThreshold = scale === 'skirmish' ? 10 : 6;

  if (tough >= heavyThreshold) return 'heavy';
  if (/\b(Fast|Flying|Scout|Ambush|Strider)\b/i.test(joined) && maxRange <= 18) return 'flanker';
  if (maxRange >= 24 || (/\bRelentless\b/i.test(joined) && maxRange >= 18)) return 'fire_support';
  return 'objective';
}

function createFormationModels(
  unitId: string,
  unitName: string,
  modelCount: number,
  tough: number,
  centerX: number,
  centerY: number,
  tableW: number,
  tableH: number,
): ModelToken[] {
  const radius = inferBaseRadius(tough, modelCount);
  const spacing = radius * 2 + 0.25; // tight coherent formation (< 1" gap)
  const cols = Math.min(modelCount, Math.max(1, Math.ceil(Math.sqrt(modelCount * 1.6))));
  const rows = Math.ceil(modelCount / cols);

  const models: ModelToken[] = [];
  for (let i = 0; i < modelCount; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const offsetX = (col - (cols - 1) / 2) * spacing;
    const offsetY = (row - (rows - 1) / 2) * spacing;
    const x = Math.max(radius + 0.5, Math.min(tableW - radius - 0.5, centerX + offsetX));
    const y = Math.max(radius + 0.5, Math.min(tableH - radius - 0.5, centerY + offsetY));
    models.push({
      id: `${unitId}-m${i + 1}`,
      label: modelCount > 1 ? `${i + 1}` : unitName.slice(0, 2).toUpperCase(),
      x,
      y,
      startX: x,
      startY: y,
      radius,
      maxWounds: tough,
      wounds: 0,
      alive: true,
    });
  }
  return models;
}

const HEADER_REGEX =
  /^(?:(\d+)x\s+)?(.+?)\s+\[(\d+)\]\s+Q(\d)\+\s+D(\d)\+\s*\|\s*(\d+)pts\s*(?:\|\s*(.*))?$/i;

export function parseRosterToUnits(
  rawText: string,
  side: FactionSide,
  scale: GameScale,
  tableW: number,
  tableH: number,
): TabletopUnit[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim());

  interface RawParsedEntry {
    name: string;
    modelCount: number;
    quality: number;
    defense: number;
    points: number;
    rawRules: string;
    weaponsLine: string;
    copies: number;
    joinedHero?: RawParsedEntry;
  }

  const entries: RawParsedEntry[] = [];
  let current: RawParsedEntry | null = null;
  let pendingHeroToJoin: RawParsedEntry | null = null;

  const flushCurrent = () => {
    if (!current) return;
    if (pendingHeroToJoin) {
      current.joinedHero = pendingHeroToJoin;
      pendingHeroToJoin = null;
    }
    entries.push(current);
    current = null;
  };

  for (const line of lines) {
    if (/^\|?\s*Joined to:/i.test(line)) {
      if (current) {
        pendingHeroToJoin = current;
        current = null;
      }
      continue;
    }

    if (!line || line.startsWith('++') || /^\|/.test(line)) {
      flushCurrent();
      continue;
    }

    const match = line.match(HEADER_REGEX);
    if (match) {
      flushCurrent();
      current = {
        copies: match[1] ? Math.max(1, parseInt(match[1], 10)) : 1,
        name: match[2].trim(),
        modelCount: Math.max(1, parseInt(match[3], 10)),
        quality: parseInt(match[4], 10),
        defense: parseInt(match[5], 10),
        points: parseInt(match[6], 10),
        rawRules: (match[7] ?? '').trim(),
        weaponsLine: '',
      };
      continue;
    }

    if (current) {
      current.weaponsLine = current.weaponsLine ? `${current.weaponsLine}, ${line}` : line;
    }
  }
  flushCurrent();
  if (pendingHeroToJoin) {
    entries.push(pendingHeroToJoin);
  }

  const expanded: RawParsedEntry[] = [];
  for (const entry of entries) {
    for (let c = 0; c < entry.copies; c++) {
      expanded.push({
        ...entry,
        name: entry.copies > 1 ? `${entry.name} #${c + 1}` : entry.name,
        copies: 1,
      });
    }
  }

  const deployY = side === 'ai' ? 6 : tableH - 6;
  const count = Math.max(1, expanded.length);
  const marginX = 5;
  const usableW = Math.max(10, tableW - marginX * 2);

  return expanded.map((entry, idx) => {
    const unitId = `${side}-u${idx + 1}`;
    const hero = entry.joinedHero;
    const baseRules = splitTopLevelComma(entry.rawRules)
      .map((r) => r.replace(/^\d+\s*x\s+/i, '').trim())
      .filter(Boolean);
    const heroRules = hero
      ? splitTopLevelComma(hero.rawRules)
          .map((r) => r.replace(/^\d+\s*x\s+/i, '').trim())
          .filter(Boolean)
      : [];
    const cleanedRules = [...new Set([...baseRules, ...heroRules])];

    const baseTough = extractToughValue(baseRules);
    const heroTough = hero ? extractToughValue(heroRules) : 1;
    const totalModels = entry.modelCount + (hero ? hero.modelCount : 0);

    const combinedWeaponsLine = [entry.weaponsLine, hero?.weaponsLine].filter(Boolean).join(', ');
    const weapons = parseWeaponsLine(combinedWeaponsLine, unitId);
    // OPR v3.6: units with Impact(X) / Heavy Impact(X) and no melee weapon can still Charge & ram!
    if (weapons.every((w) => w.range > 0)) {
      const impactRule = cleanedRules.find((r) => /\b(Heavy )?Impact\(\d+\)/i.test(r));
      if (impactRule) {
        weapons.push({
          id: `${unitId}-w-impact`,
          name: `Taranowanie (${impactRule})`,
          count: totalModels,
          range: 0,
          attacks: 0,
          ap: 0,
          blast: 0,
          deadly: 0,
          rules: [impactRule],
          raw: `Taranowanie (${impactRule})`,
        });
      }
    }
    const unitTough = Math.max(baseTough, heroTough);
    const role = inferTacticalRole(weapons, cleanedRules, baseTough, scale);
    const centerX = count === 1 ? tableW / 2 : marginX + (usableW * idx) / (count - 1);

    const displayName = hero ? `${hero.name} + ${entry.name}` : entry.name;
    const models = createFormationModels(
      unitId,
      displayName,
      totalModels,
      baseTough,
      centerX,
      deployY,
      tableW,
      tableH,
    );

    // Put Joined Hero model(s) at the end of models array so squad casualties are removed first (OPR Hero rule)
    if (hero) {
      const heroStartIdx = entry.modelCount;
      const heroRadius = inferBaseRadius(heroTough, 1);
      for (let i = heroStartIdx; i < models.length; i++) {
        models[i].label = 'H';
        models[i].maxWounds = heroTough;
        models[i].radius = Math.max(models[i].radius, heroRadius);
      }
    }

    return {
      id: unitId,
      name: displayName,
      side,
      role,
      quality: entry.quality,
      defense: entry.defense,
      tough: unitTough,
      transportCapacity: extractTransportCapacity(cleanedRules),
      embarkedInId: null,
      points: entry.points + (hero ? hero.points : 0),
      rules: cleanedRules,
      rawRules: cleanedRules.join(', '),
      weapons,
      models,
      activity: 'ready',
      morale: 'normal',
      fatigued: false,
      currentAction: null,
      hasMoved: false,
      hasAttacked: false,
      usedWeaponIds: [],
      usedLimitedWeaponIds: [],
      attackKindUsed: null,
    };
  });
}

export function getUnitMaxMove(unit: TabletopUnit, action: 'advance' | 'rush' | 'charge'): number {
  if (unitHasRule(unit, /\bImmobile\b/i)) return 0;
  if (action !== 'advance' && unitHasRule(unit, /\bCumbersome\b/i)) return 0;

  let dist = action === 'advance' ? 6 : 12;
  if (unitHasRule(unit, /\bFast(\s+Aura)?\b/i)) dist += action === 'advance' ? 2 : 4;
  if (unitHasRule(unit, /\bSlow\b/i)) dist -= action === 'advance' ? 2 : 4;
  if (unitHasRule(unit, /\bAgile\b/i)) dist += action === 'advance' ? 1 : 2;
  if (unitHasRule(unit, /\bQuick\b(?!\s+(Shot|Throw))/i)) dist += 2;
  if (action === 'advance' && unitHasRule(unit, /\bRapid Advance(\s+Aura)?\b/i)) dist += 4;
  if (action === 'rush' && unitHasRule(unit, /\bRapid Rush(\s+Aura)?\b/i)) dist += 6;
  if (action === 'charge' && unitHasRule(unit, /\bRapid Charge(\s+Aura)?\b/i)) dist += 4;
  return Math.max(0, dist);
}

export function unitHasRule(unit: TabletopUnit, pattern: RegExp): boolean {
  return unit.rules.some((r) => pattern.test(r));
}
