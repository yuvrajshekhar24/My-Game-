// tslint:disable
/* eslint-disable */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type Position3D = [number, number, number];

export interface Entity3D {
  id: string | number;
  type?: string;
  position: Vec3 | Position3D;
  rotation?: Vec3 | Position3D;
  scale?: Vec3 | Position3D;
  velocity?: Vec3;
  active?: boolean;
  [key: string]: any;
}

export interface Particle {
  id: string | number;
  position: Vec3 | Position3D;
  velocity?: Vec3 | Position3D;
  life: number;
  maxLife: number;
  color?: string;
  size?: number;
  [key: string]: any;
}

export type FactionId = 'corsair' | 'warden';
export type SeaId = 1 | 2 | 3;
export type GraphicsPreset = 'ultra' | 'balanced' | 'mobile';
export type HotbarSlot = 1 | 2 | 3 | 4;
export type SkillKey = 'Z' | 'X' | 'C' | 'V' | 'F';

export type FruitId =
  | 'chop'
  | 'bomb'
  | 'smoke'
  | 'flame'
  | 'ice'
  | 'sand'
  | 'dark'
  | 'light'
  | 'magma'
  | 'quake'
  | 'buddha'
  | 'rumble'
  | 'dough'
  | 'control'
  | 'dragon'
  | 'kitsune';

export type FruitRarity = 'Common' | 'Uncommon' | 'Rare' | 'Legendary' | 'Mythical';
export type FruitCategory = 'Natural' | 'Elemental' | 'Beast';

export interface FruitSkillDef {
  key: SkillKey;
  name: string;
  masteryReq: number;
  cooldown: number;
  energyCost: number;
  damageMult: number;
  range: number;
  radius: number;
  kind: 'projectile' | 'aoe' | 'dash' | 'transform' | 'flight' | 'dome' | 'beam';
  desc: string;
}

export interface FruitDef {
  id: FruitId;
  name: string;
  rarity: FruitRarity;
  category: FruitCategory;
  color: string;
  glowColor: string;
  awakensV2: boolean;
  hasM1: boolean;
  m1Name?: string;
  waterWalk?: boolean;
  swordImmune?: boolean;
  skills: Record<SkillKey, FruitSkillDef>;
}

export type FightingStyleId =
  | 'combat'
  | 'dark_step'
  | 'electric'
  | 'water_kung_fu'
  | 'dragon_breath'
  | 'godhuman';

export type SwordId =
  | 'cutlass'
  | 'katana'
  | 'dual_katana'
  | 'triple_katana'
  | 'pipe'
  | 'bisento'
  | 'saber'
  | 'rengoku'
  | 'cursed_dual';

export type GunId =
  | 'slingshot'
  | 'flintlock'
  | 'refined_flintlock'
  | 'kabucha'
  | 'soul_harp';

export type RaceId =
  | 'human'
  | 'reefkin'
  | 'skyborn'
  | 'swiftfoot'
  | 'mechkin'
  | 'shadekin';

export type BoatId =
  | 'dinghy'
  | 'sloop'
  | 'brigantine'
  | 'galleon'
  | 'miracle_gold';

export type NpcRole =
  | 'quest'
  | 'boat'
  | 'fruit_gacha'
  | 'ability_teacher'
  | 'instinct_teacher'
  | 'sword_dealer'
  | 'style_teacher'
  | 'gun_dealer'
  | 'tailor'
  | 'home_spawn'
  | 'raid_scientist'
  | 'sea_gate';

export interface QuestDef {
  id: string;
  title: string;
  minLevel: number;
  targetEnemyId: string;
  targetName: string;
  targetCount: number;
  rewardExp: number;
  rewardBeli: number;
  isBoss?: boolean;
}

export interface EnemyArchetype {
  id: string;
  name: string;
  level: number;
  maxHp: number;
  damage: number;
  exp: number;
  beli: number;
  isBoss?: boolean;
  usesHaki?: boolean;
  swordImmune?: boolean;
  factionTag?: FactionId | 'neutral';
  clothesColor: string;
  pantsColor: string;
  skinColor: string;
  scale?: number;
  dropAccessory?: string;
  dropSword?: SwordId;
  dropChance?: number;
}

export interface NpcDef {
  id: string;
  name: string;
  role: NpcRole;
  offsetX: number;
  offsetZ: number;
  shopStyle?: FightingStyleId;
  shopSword?: SwordId;
  shopGun?: GunId;
  color: string;
}

export interface IslandDef {
  id: string;
  sea: SeaId;
  name: string;
  minLevel: number;
  maxLevel: number;
  x: number;
  z: number;
  radius: number;
  peakHeight: number;
  biome: 'tropical' | 'jungle' | 'fortress' | 'desert' | 'snow' | 'sky' | 'volcano' | 'coral' | 'haunted';
  groundColor: string;
  sandColor: string;
  accentColor: string;
  dockX: number;
  dockZ: number;
  quests: QuestDef[];
  npcs: NpcDef[];
  enemySpawns: Array<{
    archetypeId: string;
    offsetX: number;
    offsetZ: number;
  }>;
  chestOffsets: Array<{
    offsetX: number;
    offsetZ: number;
    tier: 'gold' | 'diamond' | 'ruby';
  }>;
}

export interface ActiveQuestState {
  questId: string;
  islandId: string;
  title: string;
  targetEnemyId: string;
  targetName: string;
  progress: number;
  required: number;
  rewardExp: number;
  rewardBeli: number;
}

export interface PlayerStats {
  melee: number;
  defense: number;
  sword: number;
  gun: number;
  fruit: number;
}

export interface PlayerProgress {
  faction: FactionId;
  race: RaceId;
  sea: SeaId;
  level: number;
  exp: number;
  beli: number;
  fragments: number;
  bountyOrHonor: number;
  statPoints: number;
  stats: PlayerStats;
  equippedSlot: HotbarSlot;
  fightingStyle: FightingStyleId;
  unlockedStyles: FightingStyleId[];
  equippedSword: SwordId;
  unlockedSwords: SwordId[];
  equippedGun: GunId;
  unlockedGuns: GunId[];
  activeFruit: FruitId | null;
  storedFruits: FruitId[];
  fruitMastery: Partial<Record<FruitId, number>>;
  awakenedFruits: FruitId[];
  accessories: string[];
  equippedAccessory: string | null;
  unlockedAirJump: boolean;
  unlockedFlashStep: boolean;
  unlockedBusoHaki: boolean;
  busoStage: number;
  busoHits: number;
  busoActive: boolean;
  unlockedKenHaki: boolean;
  kenActive: boolean;
  homeIslandId: string;
  redeemedCodes: string[];
  doubleExpSeconds: number;
  bossesDefeated: number;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  level: number;
  exp: number;
  expNeeded: number;
  beli: number;
  fragments: number;
  bountyOrHonor: number;
  faction: FactionId;
  sea: SeaId;
  islandName: string;
  nearestIslandName: string;
  compassAngleDeg: number;
  questTargetAngleDeg: number;
  activeQuest: ActiveQuestState | null;
  equippedSlot: HotbarSlot;
  activeFruit: FruitId | null;
  fruitMastery: number;
  awakened: boolean;
  busoActive: boolean;
  kenActive: boolean;
  kenDodges: number;
  kenMaxDodges: number;
  isTransformed: boolean;
  transformKind: 'none' | 'buddha' | 'dragon' | 'kitsune';
  dragonFury: number;
  kitsuneTails: number;
  controlRoomActive: boolean;
  isSailing: boolean;
  boatName: string | null;
  boatHp: number;
  boatMaxHp: number;
  boatSpeedKnots: number;
  isSwimming: boolean;
  recallProgress: number;
  airJumpsLeft: number;
  cooldowns: Record<SkillKey | 'DASH' | 'RACE', number>;
  nearbyPrompt: string | null;
  nearbyNpcId: string | null;
  nearbyNpcIslandId: string | null;
  raidActive: boolean;
  raidWave: number;
  raidEnemiesLeft: number;
  seaBeastActive: boolean;
  seaBeastHp: number;
  seaBeastMaxHp: number;
  spawnedFruitAlert: string | null;
  toastMessage: string | null;
  toastTone: 'info' | 'gold' | 'danger' | 'cyan';
  speedLines: boolean;
  crosshairMode: boolean;
  zoomDist: number;
}

export interface ActiveDialogData {
  npcId: string;
  islandId: string;
  name: string;
  role: NpcRole;
}

export interface DamagePopup {
  id: number;
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}
