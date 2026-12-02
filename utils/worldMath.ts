import {
  createDefaultProgress,
  FIGHTING_STYLES,
  FRUITS,
  getIslandsForSea,
  GUNS,
  RACES,
  SAVE_STORAGE_KEY,
  SWORDS,
} from '../data/worldData';
import {
  FightingStyleId,
  FruitId,
  GunId,
  IslandDef,
  PlayerProgress,
  RaceId,
  SeaId,
  SwordId,
} from '../types';

export const SEA_LEVEL = 0;

/**
 * Exact synchronized Gerstner-style wave height evaluated identically on CPU and GPU.
 */
export function getOceanHeight(x: number, z: number, time: number): number {
  const w1 = Math.sin(x * 0.065 + z * 0.032 + time * 1.45) * 0.34;
  const w2 = Math.cos(x * 0.042 - z * 0.075 + time * 1.85) * 0.22;
  const w3 = Math.sin((x + z) * 0.11 - time * 2.3) * 0.11;
  return w1 + w2 + w3;
}

export function getIslandTerrainHeightAt(
  x: number,
  z: number,
  island: IslandDef,
): number {
  const dx = x - island.x;
  const dz = z - island.z;
  const dist = Math.hypot(dx, dz);
  if (dist > island.radius + 8) return -10;

  const norm = dist / island.radius;
  if (norm >= 1.0) {
    // Underwater shelf dropping off cleanly
    const shelfT = Math.min(1, (dist - island.radius) / 8);
    return -0.6 - shelfT * 9.4;
  }

  // Smooth beach-to-peak analytical profile
  const beachCurve = Math.pow(Math.max(0, 1 - norm * norm), 0.72);
  let h = -0.6 + beachCurve * (island.peakHeight + 0.6);

  // Add gentle hills / temple terraces
  const ridge =
    Math.sin(dx * 0.14 + island.x) * Math.cos(dz * 0.14 + island.z) * 0.9;
  const centerFlatten = Math.min(1, dist / 14);
  h += ridge * centerFlatten * (1 - norm);

  // Central plaza plateau for Quest / Gacha NPCs
  if (dist < 14) {
    h = Math.max(h, island.peakHeight * 0.55);
  }

  // Harbor approach ramp toward dock
  const dockDx = x - island.dockX;
  const dockDz = z - island.dockZ;
  if (Math.abs(dockDx) < 5.5 && Math.abs(dockDz) < 12) {
    const dockSurface = 1.15;
    h = Math.max(h, dockSurface);
  }

  return h;
}

export interface SolidBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export function getIslandSolidBoxes(island: IslandDef): SolidBox[] {
  const boxes: SolidBox[] = [];
  // Wooden pier dock extending into ocean
  const dirZ = island.dockZ >= island.z ? 1 : -1;
  const pierCenterZ = island.dockZ + dirZ * 4.5;
  boxes.push({
    minX: island.dockX - 3.5,
    maxX: island.dockX + 3.5,
    minY: -1.5,
    maxY: 1.15,
    minZ: pierCenterZ - 6.5,
    maxZ: pierCenterZ + 6.5,
  });

  // Central plaza stone terrace / monument base
  const plazaY = island.peakHeight * 0.55;
  boxes.push({
    minX: island.x - 5.5,
    maxX: island.x + 5.5,
    minY: 0,
    maxY: plazaY + 0.45,
    minZ: island.z - 5.5,
    maxZ: island.z + 5.5,
  });

  // Landmark wall / temple pillar boxes
  boxes.push({
    minX: island.x - 16.5,
    maxX: island.x - 13.5,
    minY: 0,
    maxY: plazaY + 4.5,
    minZ: island.z - 16.5,
    maxZ: island.z - 13.5,
  });
  boxes.push({
    minX: island.x + 13.5,
    maxX: island.x + 16.5,
    minY: 0,
    maxY: plazaY + 4.5,
    minZ: island.z - 16.5,
    maxZ: island.z - 13.5,
  });

  return boxes;
}

export function sampleWorldGround(
  x: number,
  z: number,
  sea: SeaId,
): {
  height: number;
  nearestIsland: IslandDef;
  onLand: boolean;
  distToIsland: number;
} {
  const islands = getIslandsForSea(sea);
  let nearest = islands[0];
  let bestDist = Infinity;
  let maxGround = -10;

  for (let i = 0; i < islands.length; i++) {
    const isl = islands[i];
    const d = Math.hypot(x - isl.x, z - isl.z);
    if (d < bestDist) {
      bestDist = d;
      nearest = isl;
    }
    if (d <= isl.radius + 16) {
      const h = getIslandTerrainHeightAt(x, z, isl);
      if (h > maxGround) maxGround = h;
      const boxes = getIslandSolidBoxes(isl);
      for (let b = 0; b < boxes.length; b++) {
        const box = boxes[b];
        if (
          x >= box.minX - 0.35 &&
          x <= box.maxX + 0.35 &&
          z >= box.minZ - 0.35 &&
          z <= box.maxZ + 0.35
        ) {
          if (box.maxY > maxGround) maxGround = box.maxY;
        }
      }
    }
  }

  return {
    height: maxGround,
    nearestIsland: nearest,
    onLand: maxGround > -0.15,
    distToIsland: bestDist,
  };
}

/**
 * Swept capsule-vs-OBB/heightfield horizontal slide + 0.85 stair step-up.
 */
export function resolveActorWorldCollision(
  pos: {x: number; y: number; z: number},
  radius: number,
  sea: SeaId,
): {groundY: number; hitWall: boolean} {
  const islands = getIslandsForSea(sea);
  let hitWall = false;

  // Resolve against solid boxes (allow step-up <= 0.85 units)
  for (let i = 0; i < islands.length; i++) {
    const isl = islands[i];
    if (Math.hypot(pos.x - isl.x, pos.z - isl.z) > isl.radius + 20) continue;
    const boxes = getIslandSolidBoxes(isl);
    for (let b = 0; b < boxes.length; b++) {
      const box = boxes[b];
      const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        if (box.maxY - pos.y <= 0.85 && box.maxY >= pos.y - 0.5) {
          // Smooth step-up onto dock plank or terrace
          pos.y = Math.max(pos.y, box.maxY);
        } else if (pos.y < box.maxY - 0.2 && pos.y + 1.8 > box.minY) {
          // Push horizontally out of tall wall
          const d = Math.sqrt(distSq);
          if (d > 1e-5) {
            const push = radius - d;
            pos.x += (dx / d) * push;
            pos.z += (dz / d) * push;
          } else {
            pos.z = box.maxZ + radius;
          }
          hitWall = true;
        }
      }
    }
  }

  // Keep player inside generous sea boundary (+/- 750)
  const MAX_SEA_BOUND = 750;
  if (pos.x < -MAX_SEA_BOUND) pos.x = -MAX_SEA_BOUND;
  if (pos.x > MAX_SEA_BOUND) pos.x = MAX_SEA_BOUND;
  if (pos.z < -MAX_SEA_BOUND) pos.z = -MAX_SEA_BOUND;
  if (pos.z > MAX_SEA_BOUND) pos.z = MAX_SEA_BOUND;

  const ground = sampleWorldGround(pos.x, pos.z, sea);
  return {groundY: ground.height, hitWall};
}

export function getSafeDockSpawn(island: IslandDef): {x: number; y: number; z: number} {
  const dirZ = island.dockZ >= island.z ? 1 : -1;
  const x = island.dockX;
  const z = island.dockZ + dirZ * 3.0;
  return {x, y: 1.2, z};
}

export function getBoatWaterSpawn(island: IslandDef): {x: number; y: number; z: number} {
  const dirZ = island.dockZ >= island.z ? 1 : -1;
  const x = island.dockX + 7.5;
  const z = island.dockZ + dirZ * 10.5;
  return {x, y: 0, z};
}

function finiteNum(val: unknown, fallback: number, min = 0, max = 1e9): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function validateSaveData(raw: unknown): PlayerProgress {
  const def = createDefaultProgress();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Record<string, unknown>;

  const faction = r.faction === 'warden' ? 'warden' : 'corsair';
  const race: RaceId =
    typeof r.race === 'string' && r.race in RACES ? (r.race as RaceId) : def.race;
  const sea: SeaId = r.sea === 2 ? 2 : r.sea === 3 ? 3 : 1;

  const level = Math.floor(finiteNum(r.level, 1, 1, 2550));
  const exp = Math.floor(finiteNum(r.exp, 0, 0, 1e12));
  const beli = Math.floor(finiteNum(r.beli, 500, 0, 1e12));
  const fragments = Math.floor(finiteNum(r.fragments, 0, 0, 1e9));
  const bountyOrHonor = Math.floor(finiteNum(r.bountyOrHonor, 0, 0, 1e12));
  const statPoints = Math.floor(finiteNum(r.statPoints, 3, 0, 20000));

  const rawStats = (r.stats && typeof r.stats === 'object' ? r.stats : {}) as Record<string, unknown>;
  const stats = {
    melee: Math.floor(finiteNum(rawStats.melee, 1, 1, 2550)),
    defense: Math.floor(finiteNum(rawStats.defense, 1, 1, 2550)),
    sword: Math.floor(finiteNum(rawStats.sword, 1, 1, 2550)),
    gun: Math.floor(finiteNum(rawStats.gun, 1, 1, 2550)),
    fruit: Math.floor(finiteNum(rawStats.fruit, 1, 1, 2550)),
  };

  const activeFruit: FruitId | null =
    typeof r.activeFruit === 'string' && r.activeFruit in FRUITS
      ? (r.activeFruit as FruitId)
      : null;

  const storedFruits: FruitId[] = Array.isArray(r.storedFruits)
    ? r.storedFruits.filter((f): f is FruitId => typeof f === 'string' && f in FRUITS)
    : [];

  const unlockedStyles: FightingStyleId[] = Array.isArray(r.unlockedStyles)
    ? r.unlockedStyles.filter((s): s is FightingStyleId => typeof s === 'string' && s in FIGHTING_STYLES)
    : ['combat'];
  if (!unlockedStyles.includes('combat')) unlockedStyles.unshift('combat');

  const fightingStyle: FightingStyleId =
    typeof r.fightingStyle === 'string' && unlockedStyles.includes(r.fightingStyle as FightingStyleId)
      ? (r.fightingStyle as FightingStyleId)
      : 'combat';

  const unlockedSwords: SwordId[] = Array.isArray(r.unlockedSwords)
    ? r.unlockedSwords.filter((s): s is SwordId => typeof s === 'string' && s in SWORDS)
    : ['cutlass'];
  if (!unlockedSwords.includes('cutlass')) unlockedSwords.unshift('cutlass');

  const equippedSword: SwordId =
    typeof r.equippedSword === 'string' && unlockedSwords.includes(r.equippedSword as SwordId)
      ? (r.equippedSword as SwordId)
      : 'cutlass';

  const unlockedGuns: GunId[] = Array.isArray(r.unlockedGuns)
    ? r.unlockedGuns.filter((g): g is GunId => typeof g === 'string' && g in GUNS)
    : ['slingshot'];
  if (!unlockedGuns.includes('slingshot')) unlockedGuns.unshift('slingshot');

  const equippedGun: GunId =
    typeof r.equippedGun === 'string' && unlockedGuns.includes(r.equippedGun as GunId)
      ? (r.equippedGun as GunId)
      : 'slingshot';

  const fruitMastery: Partial<Record<FruitId, number>> = {};
  if (r.fruitMastery && typeof r.fruitMastery === 'object') {
    for (const [k, v] of Object.entries(r.fruitMastery as Record<string, unknown>)) {
      if (k in FRUITS) {
        fruitMastery[k as FruitId] = Math.floor(finiteNum(v, 1, 1, 300));
      }
    }
  }

  const awakenedFruits: FruitId[] = Array.isArray(r.awakenedFruits)
    ? r.awakenedFruits.filter((f): f is FruitId => typeof f === 'string' && f in FRUITS)
    : [];

  return {
    ...def,
    faction,
    race,
    sea,
    level,
    exp,
    beli,
    fragments,
    bountyOrHonor,
    statPoints,
    stats,
    equippedSlot: r.equippedSlot === 2 || r.equippedSlot === 3 || r.equippedSlot === 4 ? r.equippedSlot : 1,
    fightingStyle,
    unlockedStyles,
    equippedSword,
    unlockedSwords,
    equippedGun,
    unlockedGuns,
    activeFruit,
    storedFruits,
    fruitMastery,
    awakenedFruits,
    accessories: Array.isArray(r.accessories) ? r.accessories.filter((a): a is string => typeof a === 'string') : [],
    equippedAccessory: typeof r.equippedAccessory === 'string' ? r.equippedAccessory : null,
    unlockedAirJump: Boolean(r.unlockedAirJump) || level >= 10,
    unlockedFlashStep: Boolean(r.unlockedFlashStep),
    unlockedBusoHaki: Boolean(r.unlockedBusoHaki),
    busoStage: Math.floor(finiteNum(r.busoStage, 1, 1, 5)),
    busoHits: Math.floor(finiteNum(r.busoHits, 0, 0, 1e8)),
    busoActive: Boolean(r.busoActive),
    unlockedKenHaki: Boolean(r.unlockedKenHaki),
    kenActive: Boolean(r.kenActive),
    homeIslandId: typeof r.homeIslandId === 'string' ? r.homeIslandId : 'starter_port',
    redeemedCodes: Array.isArray(r.redeemedCodes) ? r.redeemedCodes.filter((c): c is string => typeof c === 'string') : [],
    doubleExpSeconds: Math.floor(finiteNum(r.doubleExpSeconds, 0, 0, 86400)),
    bossesDefeated: Math.floor(finiteNum(r.bossesDefeated, 0, 0, 1e6)),
  };
}

export function loadSavedProgress(): PlayerProgress | null {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    return validateSaveData(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveProgressToStorage(progress: PlayerProgress): void {
  try {
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore quota errors
  }
}
