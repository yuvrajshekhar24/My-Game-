import {Html} from '@react-three/drei';
import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {Physics} from '@react-three/rapier';
import type {MutableRefObject} from 'react';
import React, {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import {HumanoidCharacter} from './components/HumanoidCharacter';
import {
  AnimeOcean,
  HorizonHaze,
  SeaWaveBobber,
  VesselMesh,
  WorldIslands,
} from './components/OceanAndIslands';
import {shapeStick, type TouchState} from './components/TouchControls';
import {
  AnimeHeroVisual,
  MAX_ABILITY_LIGHTS,
  MAX_PARTICLES,
  MAX_PROJECTILES,
  MAX_SHOCKWAVES,
  MAX_SLASH_ARCS,
  PooledEffectsRenderer,
  PooledLight,
  PooledParticle,
  PooledProjectile,
  PooledShockwave,
  PooledSlashArc,
} from './components/VfxAndActors';
import {getConfig} from './constants';
import {
  BOATS,
  ENEMIES,
  FIGHTING_STYLES,
  FRUIT_LIST,
  FRUITS,
  getExpForNextLevel,
  getIslandById,
  getIslandsForSea,
  getMaxEnergy,
  getMaxHp,
  GUNS,
  RACES,
  SWORDS,
} from './data/worldData';
import {InputSnapshot, useInput} from './input';
import {
  ActiveDialogData,
  ActiveQuestState,
  BoatId,
  DamagePopup,
  FruitId,
  GraphicsPreset,
  HotbarSlot,
  HudSnapshot,
  PlayerProgress,
  SkillKey,
} from './types';
import {gameAudio, GameState} from './utils/helper';
import {
  getBoatWaterSpawn,
  getIslandTerrainHeightAt,
  getOceanHeight,
  getSafeDockSpawn,
  resolveActorWorldCollision,
  sampleWorldGround,
} from './utils/worldMath';

export type GameCommand =
  | {type: 'SKILL'; key: SkillKey}
  | {type: 'SLOT'; slot: HotbarSlot}
  | {type: 'DASH'}
  | {type: 'JUMP'}
  | {type: 'ATTACK'}
  | {type: 'INTERACT'}
  | {type: 'TOGGLE_BUSO'}
  | {type: 'TOGGLE_KEN'}
  | {type: 'RACE_BURST'}
  | {type: 'RECALL'}
  | {type: 'TOGGLE_CROSSHAIR'}
  | {type: 'ZOOM_IN'}
  | {type: 'ZOOM_OUT'}
  | {type: 'ACCEPT_QUEST'; islandId: string; questId: string}
  | {type: 'SPAWN_BOAT'; boatId: BoatId; islandId: string}
  | {type: 'START_RAID'; fruitId: FruitId}
  | {type: 'TRAVEL_SEA'; targetSea: 1 | 2 | 3}
  | {type: 'RESPAWN_HOME'};

interface EnemyRuntime {
  id: string;
  archetypeId: string;
  islandId: string;
  x: number;
  y: number;
  z: number;
  homeX: number;
  homeZ: number;
  rotY: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  attackCooldown: number;
  stunTimer: number;
  isRaidMob?: boolean;
}

interface ChestRuntime {
  id: string;
  islandId: string;
  tier: 'gold' | 'diamond' | 'ruby';
  x: number;
  y: number;
  z: number;
  respawnTimer: number;
}

interface WorldFruitRuntime {
  id: string;
  fruitId: FruitId;
  x: number;
  y: number;
  z: number;
  active: boolean;
}

interface SceneProps {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  inputRef: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  progressRef: MutableRefObject<PlayerProgress>;
  commandQueueRef: MutableRefObject<GameCommand[]>;
  graphicsPreset: GraphicsPreset;
  assistOnRef: MutableRefObject<boolean>;
  isPaused: boolean;
  isMenuOpen: boolean;
  onHudSync: (snap: HudSnapshot) => void;
  onOpenDialog: (dialog: ActiveDialogData) => void;
  onSaveProgress: () => void;
  gameStateRef: MutableRefObject<GameState>;
}

const FIXED_DT = 1 / 60;
const _sunFocus = new THREE.Vector3();
const _sunFwd = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();

function SunLight({
  preset,
  playerPosRef,
}: {
  preset: GraphicsPreset;
  playerPosRef: MutableRefObject<THREE.Vector3>;
}) {
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const {camera} = useThree();
  const shadowSize = preset === 'ultra' ? 2048 : 1024;
  const extent = 48;

  useFrame(() => {
    const light = lightRef.current;
    if (!light) return;
    camera.getWorldDirection(_sunFwd);
    _sunFocus.copy(playerPosRef.current);
    light.position.set(_sunFocus.x + 28, _sunFocus.y + 48, _sunFocus.z + 24);
    light.target.position.copy(_sunFocus);
    light.target.updateMatrixWorld();
  });

  return (
    <directionalLight
      ref={lightRef}
      intensity={getConfig('sunIntensity')}
      color={getConfig('sunColor')}
      castShadow={preset !== 'mobile'}
      shadow-mapSize={[shadowSize, shadowSize]}
      shadow-camera-near={1}
      shadow-camera-far={140}
      shadow-camera-left={-extent}
      shadow-camera-right={extent}
      shadow-camera-top={extent}
      shadow-camera-bottom={-extent}
      shadow-bias={-0.0005}
      shadow-normalBias={0.02}
    />
  );
}

function CameraSetup(): null {
  const {camera, size} = useThree();
  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      const baseFov = getConfig('fov');
      const aspect = size.width / Math.max(1, size.height);
      camera.fov =
        aspect < 1
          ? Math.min(82, baseFov / Math.pow(Math.max(aspect, 0.45), 0.45))
          : baseFov;
      camera.updateProjectionMatrix();
    }
  }, [camera, size.width, size.height]);
  return null;
}

function Scene({
  gameState,
  setGameState,
  inputRef,
  touchRef,
  progressRef,
  commandQueueRef,
  graphicsPreset,
  assistOnRef,
  isPaused,
  isMenuOpen,
  onHudSync,
  onOpenDialog,
  onSaveProgress,
  gameStateRef,
}: SceneProps): React.ReactElement {
  const {camera, size, gl} = useThree();

  const heroGroupRef = useRef<THREE.Group>(null);
  const boatGroupRef = useRef<THREE.Group>(null);
  const seaBeastRef = useRef<THREE.Group>(null);
  const playerPosRef = useRef(new THREE.Vector3(0, 1.5, 80));

  // React states strictly for discrete visual transitions (not per-frame positions!)
  const [renderTrigger, setRenderTrigger] = useState(0);
  const [heroAnim, setHeroAnim] = useState<{
    locomotion: 'idle' | 'walk' | 'run' | 'action' | 'jump' | 'fall' | 'dash' | 'swim';
    comboStep: number;
    slot: HotbarSlot;
    sword: PlayerProgress['equippedSword'];
    fruit: FruitId | null;
    buso: boolean;
    busoStage: number;
    ken: boolean;
    transformKind: 'none' | 'buddha' | 'dragon' | 'kitsune';
    kitsuneTails: number;
    controlRoom: boolean;
    faction: PlayerProgress['faction'];
    race: PlayerProgress['race'];
  }>({
    locomotion: 'idle',
    comboStep: 0,
    slot: progressRef.current.equippedSlot,
    sword: progressRef.current.equippedSword,
    fruit: progressRef.current.activeFruit,
    buso: progressRef.current.busoActive,
    busoStage: progressRef.current.busoStage,
    ken: progressRef.current.kenActive,
    transformKind: 'none',
    kitsuneTails: 0,
    controlRoom: false,
    faction: progressRef.current.faction,
    race: progressRef.current.race,
  });

  const [boatRender, setBoatRender] = useState<{
    active: boolean;
    boatId: BoatId;
  }>({active: false, boatId: 'dinghy'});

  const [popups, setPopups] = useState<DamagePopup[]>([]);
  const popupIdRef = useRef(1);

  // Pre-allocated pools (zero GC inside useFrame)
  const projectilesRef = useRef<PooledProjectile[]>(
    Array.from({length: MAX_PROJECTILES}, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      radius: 0.4,
      color: '#fff',
      damage: 0,
      source: 'player',
      aoeRadius: 0,
      isFruit: false,
      isSword: false,
      isGun: false,
    })),
  );
  const particlesRef = useRef<PooledParticle[]>(
    Array.from({length: MAX_PARTICLES}, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.6,
      size: 0.3,
      color: new THREE.Color('#ffffff'),
    })),
  );
  const shockwavesRef = useRef<PooledShockwave[]>(
    Array.from({length: MAX_SHOCKWAVES}, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      life: 0,
      maxLife: 0.5,
      maxRadius: 6,
      color: '#ffffff',
    })),
  );
  const lightsRef = useRef<PooledLight[]>(
    Array.from({length: MAX_ABILITY_LIGHTS}, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      life: 0,
      maxLife: 0.5,
      intensity: 12,
      color: '#ffffff',
    })),
  );
  const slashArcsRef = useRef<PooledSlashArc[]>(
    Array.from({length: MAX_SLASH_ARCS}, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      rotY: 0,
      tiltZ: 0,
      scale: 1,
      life: 0,
      maxLife: 0.22,
      color: '#ffffff',
    })),
  );

  // Core simulation state inside mutable ref
  const simRef = useRef({
    px: 0,
    py: 1.5,
    pz: 43,
    vx: 0,
    vy: 0,
    vz: 0,
    rotY: 0,
    grounded: true,
    airJumpsLeft: 0,
    hp: getMaxHp(progressRef.current.stats.defense),
    energy: getMaxEnergy(progressRef.current.stats.melee),
    comboStep: 0,
    attackTimer: 0,
    attackLockTimer: 0,
    invulnTimer: 0,
    hitStopTimer: 0,
    shakeTrauma: 0,
    recallTimer: 0,
    flightTimer: 0,
    flightSpeed: 0,
    transformKind: 'none' as 'none' | 'buddha' | 'dragon' | 'kitsune',
    dragonFury: 0,
    kitsuneTails: 0,
    controlRoomTimer: 0,
    controlRoomX: 0,
    controlRoomZ: 0,
    raceBurstTimer: 0,
    kenDodges: 3,
    kenRegenTimer: 0,
    shiftLock: false,
    camYaw: 0,
    camPitch: 0.34,
    camDist: 10.5,
    isSailing: false,
    boatActive: false,
    boatId: 'dinghy' as BoatId,
    boatX: 8,
    boatZ: 52,
    boatRotY: 0,
    boatSpeed: 0,
    boatHp: 500,
    boatMaxHp: 500,
    activeQuest: null as ActiveQuestState | null,
    cooldowns: {Z: 0, X: 0, C: 0, V: 0, F: 0, DASH: 0, RACE: 0} as Record<
      SkillKey | 'DASH' | 'RACE',
      number
    >,
    afterimageTimer: 0,
    hudSyncTimer: 0,
    saveTimer: 0,
    fruitSpawnTimer: 300,
    toastMessage: null as string | null,
    toastTone: 'info' as 'info' | 'gold' | 'danger' | 'cyan',
    toastTimer: 0,
    spawnedFruitAlert: null as string | null,
    raidActive: false,
    raidFruit: 'flame' as FruitId,
    raidWave: 0,
    seaBeastActive: false,
    seaBeastX: 0,
    seaBeastZ: 120,
    seaBeastHp: 25000,
    seaBeastMaxHp: 25000,
    seaBeastTimer: 95,
    seaBeastAttackCd: 0,
    keysHeld: {} as Record<string, boolean>,
    accum: 0,
  });

  // Build island enemies, chests & natural fruits for current sea
  const enemiesRef = useRef<EnemyRuntime[]>([]);
  const enemyMeshRefs = useRef<Record<string, THREE.Group | null>>({});
  const enemyAnimRefs = useRef<
    Record<
      string,
      {
        state: 'idle' | 'walk' | 'run' | 'action' | 'jump' | 'fall' | 'dash' | 'swim';
        comboStep: number;
        attackPulse: number;
      }
    >
  >({});
  const chestsRef = useRef<ChestRuntime[]>([]);
  const chestMeshRefs = useRef<Record<string, THREE.Group | null>>({});
  const worldFruitsRef = useRef<WorldFruitRuntime[]>([]);
  const fruitMeshRefs = useRef<Record<string, THREE.Group | null>>({});
  const pendingSceneSyncRef = useRef(false);

  const populateSeaEntities = useCallback(
    (sea: 1 | 2 | 3) => {
      const seaIslands = getIslandsForSea(sea);
      const list: EnemyRuntime[] = [];
      const chestList: ChestRuntime[] = [];
      seaIslands.forEach((isl) => {
        isl.enemySpawns.forEach((sp, idx) => {
          const arch = ENEMIES[sp.archetypeId];
          if (!arch) return;
          const wx = isl.x + sp.offsetX;
          const wz = isl.z + sp.offsetZ;
          const wy = Math.max(0.5, getIslandTerrainHeightAt(wx, wz, isl));
          list.push({
            id: `${isl.id}_e_${idx}`,
            archetypeId: sp.archetypeId,
            islandId: isl.id,
            x: wx,
            y: wy,
            z: wz,
            homeX: wx,
            homeZ: wz,
            rotY: 0,
            hp: arch.maxHp,
            maxHp: arch.maxHp,
            alive: true,
            respawnTimer: 0,
            attackCooldown: 1,
            stunTimer: 0,
          });
        });
        isl.chestOffsets.forEach((ch, idx) => {
          const wx = isl.x + ch.offsetX;
          const wz = isl.z + ch.offsetZ;
          const wy = Math.max(0.5, getIslandTerrainHeightAt(wx, wz, isl));
          chestList.push({
            id: `${isl.id}_c_${idx}`,
            islandId: isl.id,
            tier: ch.tier,
            x: wx,
            y: wy,
            z: wz,
            respawnTimer: 0,
          });
        });
      });

      // Spawn one natural glowing world fruit on a random island in this sea right away
      const randIsl = seaIslands[Math.floor(Math.random() * seaIslands.length)];
      const randFruit = FRUIT_LIST[Math.floor(Math.random() * FRUIT_LIST.length)].id;
      const fx = randIsl.x + 10;
      const fz = randIsl.z - 8;
      const fy = Math.max(1.0, getIslandTerrainHeightAt(fx, fz, randIsl));

      enemiesRef.current = list;
      chestsRef.current = chestList;
      worldFruitsRef.current = [
        {id: `wf_${Date.now()}`, fruitId: randFruit, x: fx, y: fy, z: fz, active: true},
      ];
      pendingSceneSyncRef.current = true;
    },
    [],
  );

  // Initialize player at home island dock on mount
  useEffect(() => {
    const p = progressRef.current;
    const home = getIslandById(p.homeIslandId);
    const spawn = getSafeDockSpawn(home);
    simRef.current.px = spawn.x;
    simRef.current.py = spawn.y;
    simRef.current.pz = spawn.z;
    simRef.current.hp = getMaxHp(p.stats.defense);
    simRef.current.energy = getMaxEnergy(p.stats.melee);
    simRef.current.kenDodges = p.unlockedKenHaki ? 8 : 0;
    playerPosRef.current.set(spawn.x, spawn.y, spawn.z);
    populateSeaEntities(p.sea);
    setRenderTrigger((v) => v + 1);
  }, [populateSeaEntities, progressRef]);

  // Flush discrete entity-list / boat-render updates outside useFrame
  useEffect(() => {
    const id = window.setInterval(() => {
      if (pendingSceneSyncRef.current) {
        pendingSceneSyncRef.current = false;
        const s = simRef.current;
        setBoatRender((prev) =>
          prev.active === s.boatActive && prev.boatId === s.boatId
            ? prev
            : {active: s.boatActive, boatId: s.boatId},
        );
        setRenderTrigger((v) => v + 1);
      }
    }, 150);
    return () => window.clearInterval(id);
  }, []);

  // Spawn helper functions (zero-alloc pools)
  const spawnParticles = useCallback(
    (x: number, y: number, z: number, colorHex: string, count = 10, speed = 7) => {
      const limit =
        graphicsPreset === 'mobile'
          ? Math.ceil(count * 0.45)
          : graphicsPreset === 'balanced'
            ? Math.ceil(count * 0.7)
            : count;
      const pool = particlesRef.current;
      let spawned = 0;
      for (let i = 0; i < MAX_PARTICLES && spawned < limit; i++) {
        const pt = pool[i];
        if (!pt.active) {
          pt.active = true;
          pt.x = x;
          pt.y = y;
          pt.z = z;
          const a = Math.random() * Math.PI * 2;
          const sp = (0.4 + Math.random() * 0.8) * speed;
          pt.vx = Math.cos(a) * sp;
          pt.vy = (0.3 + Math.random() * 0.9) * speed * 0.7;
          pt.vz = Math.sin(a) * sp;
          pt.maxLife = 0.35 + Math.random() * 0.35;
          pt.life = pt.maxLife;
          pt.size = 0.22 + Math.random() * 0.28;
          pt.color.set(colorHex);
          spawned++;
        }
      }
    },
    [graphicsPreset],
  );

  const spawnShockwave = useCallback(
    (x: number, y: number, z: number, maxRadius: number, color: string) => {
      const pool = shockwavesRef.current;
      for (let i = 0; i < MAX_SHOCKWAVES; i++) {
        if (!pool[i].active) {
          pool[i].active = true;
          pool[i].x = x;
          pool[i].y = y;
          pool[i].z = z;
          pool[i].maxLife = 0.45;
          pool[i].life = 0.45;
          pool[i].maxRadius = maxRadius;
          pool[i].color = color;
          break;
        }
      }
      if (graphicsPreset !== 'mobile') {
        const lights = lightsRef.current;
        for (let i = 0; i < MAX_ABILITY_LIGHTS; i++) {
          if (!lights[i].active) {
            lights[i].active = true;
            lights[i].x = x;
            lights[i].y = y + 1.5;
            lights[i].z = z;
            lights[i].maxLife = 0.45;
            lights[i].life = 0.45;
            lights[i].intensity = 18;
            lights[i].color = color;
            break;
          }
        }
      }
    },
    [graphicsPreset],
  );

  const spawnProjectile = useCallback(
    (opts: Omit<PooledProjectile, 'active' | 'life'>) => {
      const pool = projectilesRef.current;
      for (let i = 0; i < MAX_PROJECTILES; i++) {
        if (!pool[i].active) {
          Object.assign(pool[i], opts, {active: true, life: opts.maxLife});
          return;
        }
      }
    },
    [],
  );

  const spawnSlashArc = useCallback(
    (x: number, y: number, z: number, rotY: number, tiltZ: number, scale: number, color: string) => {
      const pool = slashArcsRef.current;
      for (let i = 0; i < MAX_SLASH_ARCS; i++) {
        if (!pool[i].active) {
          pool[i].active = true;
          pool[i].x = x;
          pool[i].y = y;
          pool[i].z = z;
          pool[i].rotY = rotY;
          pool[i].tiltZ = tiltZ;
          pool[i].scale = scale;
          pool[i].maxLife = 0.22;
          pool[i].life = 0.22;
          pool[i].color = color;
          return;
        }
      }
    },
    [],
  );

  const addPopup = useCallback(
    (x: number, y: number, z: number, text: string, color: string) => {
      const id = popupIdRef.current++;
      setPopups((prev) => [
        ...prev.slice(-10),
        {id, x, y, z, text, color, life: 0.85, maxLife: 0.85},
      ]);
    },
    [],
  );

  const showToast = useCallback(
    (msg: string, tone: 'info' | 'gold' | 'danger' | 'cyan' = 'info') => {
      simRef.current.toastMessage = msg;
      simRef.current.toastTone = tone;
      simRef.current.toastTimer = 3.2;
    },
    [],
  );

  // EXP & Level-Up Handler
  const grantRewards = useCallback(
    (expGain: number, beliGain: number, fragmentsGain = 0, masteryGain = 0) => {
      const p = progressRef.current;
      const mult = p.doubleExpSeconds > 0 ? 2 : 1;
      p.exp += Math.floor(expGain * mult);
      p.beli += Math.floor(beliGain);
      p.fragments += Math.floor(fragmentsGain);
      p.bountyOrHonor += Math.floor(beliGain * 0.5);

      let leveled = false;
      const maxLv = getConfig('maxLevel');
      while (p.level < maxLv && p.exp >= getExpForNextLevel(p.level)) {
        p.exp -= getExpForNextLevel(p.level);
        p.level += 1;
        p.statPoints += 3;
        if (p.level >= 10) p.unlockedAirJump = true;
        leveled = true;
      }

      if (leveled) {
        simRef.current.hp = getMaxHp(p.stats.defense);
        simRef.current.energy = getMaxEnergy(p.stats.melee);
        spawnShockwave(simRef.current.px, simRef.current.py + 0.5, simRef.current.pz, 7, '#fbbf24');
        spawnParticles(simRef.current.px, simRef.current.py + 1.2, simRef.current.pz, '#fbbf24', 24, 10);
        showToast(`LEVEL UP! Reached Lv. ${p.level} (+3 Stat Points)`, 'gold');
        gameAudio.playLevelUpStinger();
      }

      if (masteryGain > 0 && p.activeFruit) {
        const curMas = p.fruitMastery[p.activeFruit] ?? 1;
        const raceBonus = p.race === 'human' ? 1.15 : 1;
        p.fruitMastery[p.activeFruit] = Math.min(300, curMas + masteryGain * raceBonus);
      }

      setGameState((prev) => ({
        ...prev,
        level: p.level,
        score: prev.score + Math.floor(beliGain + expGain * 0.1),
      }));
    },
    [progressRef, setGameState, showToast, spawnParticles, spawnShockwave],
  );

  // Damage Enemy Helper
  const damageEnemy = useCallback(
    (
      enemy: EnemyRuntime,
      rawDamage: number,
      dmgType: 'melee' | 'sword' | 'gun' | 'fruit',
      knockDirX: number,
      knockDirZ: number,
      knockForce: number,
      isHeavy = false,
    ) => {
      if (!enemy.alive) return;
      const arch = ENEMIES[enemy.archetypeId];
      if (!arch) return;
      const p = progressRef.current;

      // Bobby Clown Captain / Chop sword immunity check
      if (arch.swordImmune && dmgType === 'sword' && !p.busoActive) {
        addPopup(enemy.x, enemy.y + 2.4, enemy.z, 'IMMUNE!', '#94a3b8');
        gameAudio.playErrorBuzz();
        return;
      }

      let dmg = rawDamage;
      // Faction bonus: Corsairs deal +5% Melee & Fruit dmg vs Wardens
      if (p.faction === 'corsair' && arch.factionTag === 'warden' && (dmgType === 'melee' || dmgType === 'fruit')) {
        dmg *= 1.05;
      }
      if (p.race === 'human') dmg *= 1.15;
      if (simRef.current.raceBurstTimer > 0 && p.race === 'human') dmg *= 1.3;

      if (p.busoActive && (dmgType === 'melee' || dmgType === 'sword' || dmgType === 'gun')) {
        dmg *= 1.15 + (p.busoStage - 1) * 0.05;
        p.busoHits += 1;
        if (p.busoHits > p.busoStage * 35 && p.busoStage < 5) {
          p.busoStage += 1;
          showToast(`Ironclad Haki evolved to Stage ${p.busoStage}!`, 'cyan');
        }
      }

      if (p.race === 'shadekin' && dmgType === 'melee') {
        simRef.current.hp = Math.min(getMaxHp(p.stats.defense), simRef.current.hp + dmg * 0.08);
      }
      if (p.race === 'mechkin') {
        simRef.current.energy = Math.min(getMaxEnergy(p.stats.melee), simRef.current.energy + 3);
      }
      if (p.activeFruit === 'dragon') {
        simRef.current.dragonFury = Math.min(100, simRef.current.dragonFury + 8);
      }
      if (p.activeFruit === 'kitsune') {
        simRef.current.kitsuneTails = Math.min(3, Math.floor((simRef.current.dragonFury += 12) / 34) + 1);
      }

      const finalDmg = Math.max(1, Math.round(dmg));
      enemy.hp = Math.max(0, enemy.hp - finalDmg);
      enemy.stunTimer = isHeavy ? 0.38 : 0.14;
      enemy.x += knockDirX * knockForce;
      enemy.z += knockDirZ * knockForce;

      const popupColor =
        p.busoActive && dmgType !== 'fruit'
          ? '#fbbf24'
          : dmgType === 'fruit'
            ? '#38bdf8'
            : '#ffffff';
      addPopup(enemy.x, enemy.y + 2.2, enemy.z, `${finalDmg}`, popupColor);
      spawnParticles(
        enemy.x,
        enemy.y + 1.2,
        enemy.z,
        dmgType === 'fruit' && p.activeFruit ? FRUITS[p.activeFruit].color : '#fde047',
        isHeavy ? 14 : 6,
        isHeavy ? 9 : 5,
      );

      if (isHeavy) {
        simRef.current.hitStopTimer = 0.035;
        simRef.current.shakeTrauma = Math.min(1, simRef.current.shakeTrauma + 0.45);
      }

      if (enemy.hp <= 0) {
        enemy.alive = false;
        enemy.respawnTimer = enemy.isRaidMob ? 9999 : arch.isBoss ? 25 : 8;
        spawnShockwave(enemy.x, enemy.y + 0.6, enemy.z, arch.isBoss ? 8 : 4, '#fbbf24');
        grantRewards(arch.exp, arch.beli, arch.isBoss ? 120 : 0, dmgType === 'fruit' ? 2.5 : 0.8);

        if (arch.isBoss) {
          p.bossesDefeated += 1;
          if (arch.dropAccessory && Math.random() < (arch.dropChance ?? 0.15)) {
            if (!p.accessories.includes(arch.dropAccessory)) {
              p.accessories.push(arch.dropAccessory);
              p.equippedAccessory = arch.dropAccessory;
              showToast(`BOSS DROP! Acquired ${arch.dropAccessory}!`, 'gold');
            }
          }
          if (arch.dropSword && Math.random() < (arch.dropChance ?? 0.2)) {
            if (!p.unlockedSwords.includes(arch.dropSword)) {
              p.unlockedSwords.push(arch.dropSword);
              showToast(`BOSS DROP! Unlocked ${SWORDS[arch.dropSword].name}!`, 'gold');
            }
          }
          if (arch.id === 'abyssal_sovereign') {
            setGameState((prev) => ({...prev, status: 'VICTORY'}));
          }
        }

        // Update active quest progress
        const q = simRef.current.activeQuest;
        if (q && q.targetEnemyId === enemy.archetypeId) {
          q.progress += 1;
          if (q.progress >= q.required) {
            grantRewards(q.rewardExp, q.rewardBeli, 0, 1);
            showToast(`QUEST COMPLETE: ${q.title}! +${q.rewardExp} EXP`, 'gold');
            gameAudio.playVictoryFanfare();
            simRef.current.activeQuest = null;
          } else {
            gameAudio.playConfirmSelect();
          }
        }
      }
    },
    [addPopup, grantRewards, progressRef, setGameState, showToast, spawnParticles, spawnShockwave],
  );

  // Camera Drag + Wheel + Crosshair Aim + Extended Keyboard listeners
  useEffect(() => {
    const el = gl.domElement;
    let dragPointerId: number | null = null;
    let lastX = 0;
    let lastY = 0;
    let lastHoverX = -1;
    let lastHoverY = -1;

    const onPointerDown = (e: PointerEvent) => {
      if (gameStateRef.current.status !== 'PLAYING' || isPaused || isMenuOpen) return;
      if (e.pointerType === 'mouse') {
        if (e.button === 0) {
          commandQueueRef.current.push({type: 'ATTACK'});
        }
        if (e.button === 2 || e.button === 0) {
          dragPointerId = e.pointerId;
          lastX = e.clientX;
          lastY = e.clientY;
        }
      } else {
        // Touch right-side drag for camera orbit & crosshair aiming
        dragPointerId = e.pointerId;
        lastX = e.clientX;
        lastY = e.clientY;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (gameStateRef.current.status !== 'PLAYING' || isPaused || isMenuOpen) return;
      if (e.pointerId === dragPointerId) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        simRef.current.camYaw -= dx * 0.0055;
        simRef.current.camPitch = THREE.MathUtils.clamp(
          simRef.current.camPitch + dy * 0.0045,
          -0.28,
          1.15,
        );
        if (simRef.current.shiftLock) {
          simRef.current.rotY = simRef.current.camYaw;
        }
      } else if (simRef.current.shiftLock && e.pointerType === 'mouse') {
        // In Crosshair mode, moving mouse smoothly steers crosshair & character together
        if (lastHoverX >= 0) {
          const dx = e.clientX - lastHoverX;
          const dy = e.clientY - lastHoverY;
          simRef.current.camYaw -= dx * 0.0045;
          simRef.current.camPitch = THREE.MathUtils.clamp(
            simRef.current.camPitch + dy * 0.0035,
            -0.28,
            1.15,
          );
          simRef.current.rotY = simRef.current.camYaw;
        }
        lastHoverX = e.clientX;
        lastHoverY = e.clientY;
      } else {
        lastHoverX = -1;
        lastHoverY = -1;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId === dragPointerId) dragPointerId = null;
    };

    const onWheel = (e: WheelEvent) => {
      simRef.current.camDist = THREE.MathUtils.clamp(
        simRef.current.camDist + e.deltaY * 0.012,
        5,
        36,
      );
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      simRef.current.keysHeld[k] = true;
      if (e.repeat) return;
      if (gameStateRef.current.status !== 'PLAYING' || isPaused || isMenuOpen) return;

      if (k === '1') commandQueueRef.current.push({type: 'SLOT', slot: 1});
      else if (k === '2') commandQueueRef.current.push({type: 'SLOT', slot: 2});
      else if (k === '3') commandQueueRef.current.push({type: 'SLOT', slot: 3});
      else if (k === '4') commandQueueRef.current.push({type: 'SLOT', slot: 4});
      else if (k === 'z') commandQueueRef.current.push({type: 'SKILL', key: 'Z'});
      else if (k === 'x') commandQueueRef.current.push({type: 'SKILL', key: 'X'});
      else if (k === 'c') commandQueueRef.current.push({type: 'SKILL', key: 'C'});
      else if (k === 'v') commandQueueRef.current.push({type: 'SKILL', key: 'V'});
      else if (k === 'f') commandQueueRef.current.push({type: 'SKILL', key: 'F'});
      else if (k === 'q' || e.key === 'Shift') commandQueueRef.current.push({type: 'DASH'});
      else if (k === ' ') commandQueueRef.current.push({type: 'JUMP'});
      else if (k === 'e') commandQueueRef.current.push({type: 'INTERACT'});
      else if (k === 'j') commandQueueRef.current.push({type: 'TOGGLE_BUSO'});
      else if (k === 'k') commandQueueRef.current.push({type: 'TOGGLE_KEN'});
      else if (k === 't') commandQueueRef.current.push({type: 'RACE_BURST'});
      else if (k === 'r') commandQueueRef.current.push({type: 'RECALL'});
      else if (k === '=' || k === '+') commandQueueRef.current.push({type: 'ZOOM_IN'});
      else if (k === '-') commandQueueRef.current.push({type: 'ZOOM_OUT'});
      else if (e.key === 'Alt') {
        commandQueueRef.current.push({type: 'TOGGLE_CROSSHAIR'});
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      simRef.current.keysHeld[e.key.toLowerCase()] = false;
    };

    const onBlur = () => {
      simRef.current.keysHeld = {};
      dragPointerId = null;
    };

    el.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    el.addEventListener('wheel', onWheel, {passive: true});
    el.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      el.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [commandQueueRef, gameStateRef, gl.domElement, isMenuOpen, isPaused, showToast]);

  // Helper to execute Attack M1
  const executeBasicAttack = useCallback(() => {
    const s = simRef.current;
    const p = progressRef.current;
    if (s.attackLockTimer > 0) return;

    if (s.isSailing && BOATS[s.boatId].cannons) {
      // Fire broadside cannonball
      s.attackLockTimer = 0.45;
      const fx = -Math.sin(s.boatRotY);
      const fz = -Math.cos(s.boatRotY);
      spawnProjectile({
        x: s.boatX + fx * 3,
        y: 1.6,
        z: s.boatZ + fz * 3,
        vx: fx * 52,
        vy: 3.5,
        vz: fz * 52,
        maxLife: 1.6,
        radius: 0.55,
        color: '#fbbf24',
        damage: 350 + p.level * 12,
        source: 'cannon',
        aoeRadius: 6,
        isFruit: false,
        isSword: false,
        isGun: false,
      });
      gameAudio.playChiptuneExplosion();
      return;
    }

    s.comboStep = (s.comboStep + 1) % 4;
    s.attackTimer = 0.28;
    s.attackLockTimer = p.race === 'swiftfoot' && s.raceBurstTimer > 0 ? 0.17 : 0.25;
    const isFourth = s.comboStep === 3;

    // Facing direction (strictly follows Crosshair when active, otherwise smart aim assist)
    if (s.shiftLock) {
      s.rotY = s.camYaw;
    }
    let aimX = -Math.sin(s.rotY);
    let aimZ = -Math.cos(s.rotY);
    const aimY = s.shiftLock ? Math.sin(-s.camPitch) * 0.65 : 0;

    if (!s.shiftLock) {
      const assistCone = touchRef.current.usingTouch || assistOnRef.current ? 0.65 : 0.35;
      let bestDot = assistCone;
      for (let i = 0; i < enemiesRef.current.length; i++) {
        const e = enemiesRef.current[i];
        if (!e.alive) continue;
        const dx = e.x - s.px;
        const dz = e.z - s.pz;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.1 && dist < 24) {
          const dot = (dx / dist) * aimX + (dz / dist) * aimZ;
          if (dot > bestDot) {
            bestDot = dot;
            aimX = dx / dist;
            aimZ = dz / dist;
            s.rotY = Math.atan2(-aimX, -aimZ);
          }
        }
      }
    }

    const slot = p.equippedSlot;
    if (slot === 4) {
      // Gun shot
      const gun = GUNS[p.equippedGun];
      const dmg = gun.baseDamage + p.stats.gun * 2.1;
      spawnProjectile({
        x: s.px + aimX * 1.1,
        y: s.py + 1.35,
        z: s.pz + aimZ * 1.1,
        vx: aimX * 56,
        vy: aimY * 36,
        vz: aimZ * 56,
        maxLife: 1.1,
        radius: 0.3,
        color: gun.color,
        damage: dmg,
        source: 'player',
        aoeRadius: 2.2,
        isFruit: false,
        isSword: false,
        isGun: true,
      });
      gameAudio.playGunshotBlast();
      return;
    }

    // Melee, Sword, or Fruit M1
    const fruit = p.activeFruit ? FRUITS[p.activeFruit] : null;
    const isFruitM1 = slot === 3 && fruit?.hasM1;
    const isDragonForm = s.transformKind === 'dragon';
    const range = s.transformKind === 'buddha' ? 11.5 : isDragonForm ? 14 : 4.8;

    let dmg = 18;
    let dmgType: 'melee' | 'sword' | 'fruit' = 'melee';
    if (isFruitM1 || isDragonForm) {
      dmg = 26 + p.stats.fruit * 2.2;
      dmgType = 'fruit';
      if (isDragonForm) {
        spawnProjectile({
          x: s.px + aimX * 2.5,
          y: s.py + 2.2,
          z: s.pz + aimZ * 2.5,
          vx: aimX * 44,
          vy: aimY * 24 - 0.5,
          vz: aimZ * 44,
          maxLife: 1.0,
          radius: 1.1,
          color: '#f97316',
          damage: dmg * 1.4,
          source: 'player',
          aoeRadius: 5,
          isFruit: true,
          isSword: false,
          isGun: false,
        });
      }
    } else if (slot === 2) {
      const sword = SWORDS[p.equippedSword];
      dmg = sword.baseDamage + p.stats.sword * 2.0;
      dmgType = 'sword';
      gameAudio.playSwordClash();
    } else {
      const style = FIGHTING_STYLES[p.fightingStyle];
      dmg = style.baseDamage + p.stats.melee * 1.9;
      dmgType = 'melee';
      gameAudio.playMeleePunch();
    }

    if (isFourth) dmg *= 1.45;
    const arcColor =
      p.busoActive && dmgType !== 'fruit'
        ? '#a855f7'
        : dmgType === 'fruit' && fruit
          ? fruit.glowColor
          : slot === 2
            ? SWORDS[p.equippedSword].color
            : FIGHTING_STYLES[p.fightingStyle].color;
    const arcTilts = [0.45, -0.45, 1.35, 0];
    spawnSlashArc(
      s.px + aimX * 1.5,
      s.py + (s.transformKind === 'buddha' ? 3.2 : 1.25),
      s.pz + aimZ * 1.5,
      s.rotY,
      arcTilts[s.comboStep % 4],
      s.transformKind === 'buddha' ? 2.8 : isFourth ? 1.45 : 1.05,
      arcColor,
    );
    spawnParticles(
      s.px + aimX * 1.6,
      s.py + 1.2,
      s.pz + aimZ * 1.6,
      arcColor,
      isFourth ? 10 : 6,
      isFourth ? 8 : 6,
    );

    for (let i = 0; i < enemiesRef.current.length; i++) {
      const e = enemiesRef.current[i];
      if (!e.alive) continue;
      const dx = e.x - s.px;
      const dz = e.z - s.pz;
      const dist = Math.hypot(dx, dz);
      if (dist <= range && Math.abs(e.y - s.py) < 6) {
        const nx = dist > 0.1 ? dx / dist : aimX;
        const nz = dist > 0.1 ? dz / dist : aimZ;
        damageEnemy(e, dmg, dmgType, nx, nz, isFourth ? 4.2 : 0.8, isFourth);
      }
    }
  }, [assistOnRef, damageEnemy, progressRef, spawnParticles, spawnProjectile, touchRef]);

  // Helper to execute Skill Z/X/C/V/F
  const executeSkill = useCallback(
    (key: SkillKey) => {
      const s = simRef.current;
      const p = progressRef.current;
      if (s.cooldowns[key] > 0) {
        gameAudio.playErrorBuzz();
        return;
      }

      const fruit = p.activeFruit ? FRUITS[p.activeFruit] : null;
      const useFruit = p.equippedSlot === 3 && fruit !== null;

      if (useFruit && fruit) {
        const sk = fruit.skills[key];
        const mas = p.fruitMastery[fruit.id] ?? 1;
        if (mas < sk.masteryReq) {
          showToast(`Requires Mastery ${sk.masteryReq} for [${key}] ${sk.name}`, 'danger');
          gameAudio.playErrorBuzz();
          return;
        }
        if (s.energy < sk.energyCost) {
          showToast('Not enough Energy!', 'danger');
          gameAudio.playErrorBuzz();
          return;
        }
        s.energy -= sk.energyCost;
        const cdScale = p.race === 'shadekin' && s.raceBurstTimer > 0 ? 0.65 : 1;
        s.cooldowns[key] = sk.cooldown * cdScale;

        const awakenedMult = p.awakenedFruits.includes(fruit.id) ? 1.35 : 1;
        const inControlRoom =
          fruit.id === 'control' &&
          s.controlRoomTimer > 0 &&
          Math.hypot(s.px - s.controlRoomX, s.pz - s.controlRoomZ) < 25;
        const roomMult = inControlRoom ? 1.3 : 1;
        const baseDmg = (34 + p.stats.fruit * 2.5) * sk.damageMult * awakenedMult * roomMult;

        const fx = -Math.sin(s.rotY);
        const fz = -Math.cos(s.rotY);

        if (sk.kind === 'transform') {
          if (fruit.id === 'buddha') {
            s.transformKind = s.transformKind === 'buddha' ? 'none' : 'buddha';
            spawnShockwave(s.px, s.py + 1, s.pz, 10, '#fbbf24');
            showToast(s.transformKind === 'buddha' ? 'Golden Colossus Form!' : 'Reverted Form', 'gold');
          } else if (fruit.id === 'dragon') {
            s.transformKind = s.transformKind === 'dragon' ? 'none' : 'dragon';
            spawnShockwave(s.px, s.py + 1, s.pz, 14, '#10b981');
            showToast(s.transformKind === 'dragon' ? 'Eastern Sky Dragon Form!' : 'Reverted Form', 'gold');
          } else if (fruit.id === 'kitsune') {
            s.transformKind = s.transformKind === 'kitsune' ? 'none' : 'kitsune';
            s.kitsuneTails = 3;
            spawnShockwave(s.px, s.py + 1, s.pz, 12, '#38bdf8');
            showToast(s.transformKind === 'kitsune' ? 'Nine-Tailed Spirit Fox!' : 'Reverted Form', 'cyan');
          }
          gameAudio.playPowerupChime();
          return;
        }

        if (sk.kind === 'dome') {
          s.controlRoomTimer = 28;
          s.controlRoomX = s.px;
          s.controlRoomZ = s.pz;
          spawnShockwave(s.px, s.py + 1, s.pz, 24, '#22d3ee');
          showToast('CONTROL ROOM Expanded!', 'cyan');
          gameAudio.playPowerupChime();
          return;
        }

        if (sk.kind === 'flight') {
          s.flightTimer = 2.6;
          s.flightSpeed = fruit.id === 'light' ? 42 : fruit.id === 'dragon' ? 36 : 26;
          spawnParticles(s.px, s.py + 1, s.pz, fruit.color, 14, 8);
          gameAudio.playArcadeLaser();
          return;
        }

        if (sk.kind === 'projectile' || sk.kind === 'beam') {
          spawnProjectile({
            x: s.px + fx * 1.8,
            y: s.py + 1.5,
            z: s.pz + fz * 1.8,
            vx: fx * 42,
            vy: 0,
            vz: fz * 42,
            maxLife: sk.range / 36,
            radius: sk.kind === 'beam' ? 0.9 : 1.15,
            color: fruit.glowColor,
            damage: baseDmg,
            source: 'player',
            aoeRadius: sk.radius,
            isFruit: true,
            isSword: false,
            isGun: false,
          });
          gameAudio.playArcadeLaser();
          return;
        }

        // Dash or AoE
        if (sk.kind === 'dash') {
          s.vx = fx * 34;
          s.vz = fz * 34;
          s.invulnTimer = 0.3;
        }
        spawnShockwave(s.px, s.py + 0.6, s.pz, sk.radius, fruit.glowColor);
        spawnParticles(s.px, s.py + 1.2, s.pz, fruit.color, 22, 12);
        gameAudio.playChiptuneExplosion();

        for (let i = 0; i < enemiesRef.current.length; i++) {
          const e = enemiesRef.current[i];
          if (!e.alive) continue;
          const dx = e.x - s.px;
          const dz = e.z - s.pz;
          const dist = Math.hypot(dx, dz);
          if (dist <= sk.radius + 2.5) {
            const nx = dist > 0.1 ? dx / dist : fx;
            const nz = dist > 0.1 ? dz / dist : fz;
            damageEnemy(e, baseDmg, 'fruit', nx, nz, 5.5, true);
          }
        }
        return;
      }

      // Fighting Style / Sword / Gun Skill fallback
      if (s.energy < 20) {
        gameAudio.playErrorBuzz();
        return;
      }
      s.energy -= 20;
      s.cooldowns[key] = key === 'V' ? 11 : key === 'C' ? 8 : 5;
      const slot = p.equippedSlot;
      const isSword = slot === 2;
      const mult = key === 'V' ? 3.8 : key === 'C' ? 2.8 : key === 'X' ? 2.2 : 1.7;
      const statVal = isSword ? p.stats.sword : slot === 4 ? p.stats.gun : p.stats.melee;
      const baseDmg = (32 + statVal * 2.2) * mult;
      const color = isSword ? SWORDS[p.equippedSword].color : FIGHTING_STYLES[p.fightingStyle].color;

      spawnShockwave(s.px, s.py + 0.6, s.pz, 8, color);
      spawnParticles(s.px, s.py + 1.2, s.pz, color, 18, 10);
      if (isSword) gameAudio.playSwordClash();
      else gameAudio.playChiptuneExplosion();

      for (let i = 0; i < enemiesRef.current.length; i++) {
        const e = enemiesRef.current[i];
        if (!e.alive) continue;
        const dx = e.x - s.px;
        const dz = e.z - s.pz;
        const dist = Math.hypot(dx, dz);
        if (dist <= 9.5) {
          const nx = dist > 0.1 ? dx / dist : 0;
          const nz = dist > 0.1 ? dz / dist : -1;
          damageEnemy(
            e,
            baseDmg,
            isSword ? 'sword' : slot === 4 ? 'gun' : 'melee',
            nx,
            nz,
            5,
            true,
          );
        }
      }
    },
    [damageEnemy, progressRef, showToast, spawnParticles, spawnProjectile, spawnShockwave],
  );

  // Main Fixed-Timestep Simulation Loop
  useFrame((state, delta) => {
    const s = simRef.current;
    const p = progressRef.current;
    const t = state.clock.getElapsedTime();

    // Handle Live 3D Panoramic Orbit Camera on Title Screen
    if (gameState.status === 'START') {
      const orbitA = t * 0.14;
      const aspect = size.width / Math.max(1, size.height);
      const r = aspect < 1 ? 58 : 46;
      camera.position.set(Math.sin(orbitA) * r, 18 + Math.sin(t * 0.3) * 2, Math.cos(orbitA) * r + 10);
      camera.lookAt(0, 4, 15);
      return;
    }

    if (isPaused || gameState.status !== 'PLAYING') return;

    // 1. Drain Command Queue
    while (commandQueueRef.current.length > 0) {
      const cmd = commandQueueRef.current.shift()!;
      if (cmd.type === 'SLOT') {
        if (cmd.slot === 3 && !p.activeFruit) {
          showToast('No One Fruit eaten yet! Visit Fruit Gacha or find one under trees.', 'danger');
        } else {
          p.equippedSlot = cmd.slot;
          gameAudio.playCrispClick();
        }
      } else if (cmd.type === 'ATTACK') {
        executeBasicAttack();
      } else if (cmd.type === 'SKILL') {
        executeSkill(cmd.key);
      } else if (cmd.type === 'JUMP') {
        if (s.isSailing) continue;
        if (s.grounded) {
          s.vy = getConfig('jumpVelocity');
          s.grounded = false;
          gameAudio.playRetroJump();
        } else if (p.unlockedAirJump && s.airJumpsLeft > 0 && s.energy >= 12) {
          s.vy = getConfig('jumpVelocity') * 0.95;
          s.airJumpsLeft -= 1;
          s.energy -= 12;
          spawnShockwave(s.px, s.py + 0.1, s.pz, 2.2, '#fef08a');
          gameAudio.playRetroJump();
        }
      } else if (cmd.type === 'DASH') {
        if (!p.unlockedFlashStep && p.level < 5) {
          showToast('Flash Step unlocks at Ability Teacher (or Lv. 5)!', 'info');
        } else if (s.cooldowns.DASH <= 0 && !s.isSailing) {
          const fx = -Math.sin(s.rotY);
          const fz = -Math.cos(s.rotY);
          s.px += fx * 18;
          s.pz += fz * 18;
          const col = resolveActorWorldCollision({x: s.px, y: s.py, z: s.pz}, 0.5, p.sea);
          if (col.groundY > s.py) s.py = col.groundY;
          s.invulnTimer = 0.25;
          s.afterimageTimer = 0.35;
          s.cooldowns.DASH = p.race === 'swiftfoot' ? 2.4 : 3.5;
          spawnParticles(s.px, s.py + 1, s.pz, '#bae6fd', 12, 8);
          gameAudio.playArcadeLaser();
        }
      } else if (cmd.type === 'TOGGLE_BUSO') {
        if (!p.unlockedBusoHaki && p.level < 15) {
          showToast('Buy Enhancement Haki from Ability Teacher on Frozen Glacier!', 'info');
        } else {
          p.unlockedBusoHaki = true;
          p.busoActive = !p.busoActive;
          showToast(p.busoActive ? 'Enhancement Haki Activated!' : 'Enhancement Haki Off', 'cyan');
          gameAudio.playPowerupChime();
        }
      } else if (cmd.type === 'TOGGLE_KEN') {
        if (!p.unlockedKenHaki && p.level < 30) {
          showToast('Buy Observation Haki from Instinct Trainer in Skylands!', 'info');
        } else {
          p.unlockedKenHaki = true;
          p.kenActive = !p.kenActive;
          if (p.kenActive && s.kenDodges <= 0) s.kenDodges = 8;
          showToast(p.kenActive ? 'Observation Haki Instinct ON!' : 'Observation Haki OFF', 'gold');
          gameAudio.playPowerupChime();
        }
      } else if (cmd.type === 'RACE_BURST') {
        if (s.cooldowns.RACE <= 0) {
          s.raceBurstTimer = 7.5;
          s.cooldowns.RACE = 22;
          if (p.race === 'skyborn') {
            s.hp = Math.min(getMaxHp(p.stats.defense), s.hp + getMaxHp(p.stats.defense) * 0.4);
          }
          spawnShockwave(s.px, s.py + 1, s.pz, 9, RACES[p.race].color);
          showToast(`Race Awakening: ${RACES[p.race].burstName}`, 'gold');
          gameAudio.playPowerupChime();
        }
      } else if (cmd.type === 'RECALL') {
        if (s.recallTimer <= 0) {
          s.recallTimer = getConfig('recallSeconds');
          showToast('Channeling Safe Dock Recall...', 'cyan');
          gameAudio.playConfirmSelect();
        }
      } else if (cmd.type === 'TOGGLE_CROSSHAIR') {
        s.shiftLock = !s.shiftLock;
        if (s.shiftLock) {
          s.rotY = s.camYaw;
        }
        showToast(s.shiftLock ? 'Crosshair Aim ON' : '3rd-Person Free Cam', 'cyan');
        gameAudio.playCrispClick();
      } else if (cmd.type === 'ZOOM_IN') {
        s.camDist = THREE.MathUtils.clamp(s.camDist - 3.5, 5, 36);
        gameAudio.playCrispClick();
      } else if (cmd.type === 'ZOOM_OUT') {
        s.camDist = THREE.MathUtils.clamp(s.camDist + 3.5, 5, 36);
        gameAudio.playCrispClick();
      } else if (cmd.type === 'INTERACT') {
        // 1) Board / Disembark Boat
        if (s.isSailing) {
          s.isSailing = false;
          s.py = Math.max(getOceanHeight(s.px, s.pz, t) + 1.2, s.py + 1.5);
          showToast('Disembarked Vessel', 'info');
        } else if (s.boatActive && Math.hypot(s.px - s.boatX, s.pz - s.boatZ) < 6.5) {
          s.isSailing = true;
          s.px = s.boatX;
          s.pz = s.boatZ;
          showToast(`Helming ${BOATS[s.boatId].name}`, 'cyan');
        } else {
          // 2) Pick up physical world fruit
          let pickedFruit = false;
          for (let i = 0; i < worldFruitsRef.current.length; i++) {
            const wf = worldFruitsRef.current[i];
            if (wf.active && Math.hypot(s.px - wf.x, s.pz - wf.z) < 4.5) {
              wf.active = false;
              p.storedFruits.push(wf.fruitId);
              s.spawnedFruitAlert = null;
              showToast(`Found ${FRUITS[wf.fruitId].name} Fruit! Stored in Bag [M]`, 'gold');
              gameAudio.playPowerupChime();
              pickedFruit = true;
              break;
            }
          }
          if (!pickedFruit) {
            // 3) Open Treasure Chest
            let openedChest = false;
            for (let i = 0; i < chestsRef.current.length; i++) {
              const ch = chestsRef.current[i];
              if (ch.respawnTimer <= 0 && Math.hypot(s.px - ch.x, s.pz - ch.z) < 4.5) {
                ch.respawnTimer = 90;
                const baseGold = ch.tier === 'ruby' ? 3500 : ch.tier === 'diamond' ? 1400 : 500;
                const reward = baseGold + p.level * 22;
                grantRewards(reward * 0.4, reward, ch.tier === 'ruby' ? 25 : 0, 0);
                showToast(`Opened ${ch.tier.toUpperCase()} Chest! +$${reward} Beli`, 'gold');
                gameAudio.playCoinPickup();
                openedChest = true;
                break;
              }
            }
            if (!openedChest) {
              // 4) Talk to nearby NPC
              const seaIslands = getIslandsForSea(p.sea);
              for (const isl of seaIslands) {
                for (const npc of isl.npcs) {
                  const nx = isl.x + npc.offsetX;
                  const nz = isl.z + npc.offsetZ;
                  if (Math.hypot(s.px - nx, s.pz - nz) < 5.5) {
                    onOpenDialog({
                      npcId: npc.id,
                      islandId: isl.id,
                      name: npc.name,
                      role: npc.role,
                    });
                    gameAudio.playCrispClick();
                    break;
                  }
                }
              }
            }
          }
        }
      } else if (cmd.type === 'ACCEPT_QUEST') {
        const isl = getIslandById(cmd.islandId);
        const q = isl.quests.find((qq) => qq.id === cmd.questId);
        if (q) {
          s.activeQuest = {
            questId: q.id,
            islandId: isl.id,
            title: q.title,
            targetEnemyId: q.targetEnemyId,
            targetName: q.targetName,
            progress: 0,
            required: q.targetCount,
            rewardExp: q.rewardExp,
            rewardBeli: q.rewardBeli,
          };
          showToast(`Quest Accepted: ${q.title}`, 'gold');
          gameAudio.playConfirmSelect();
        }
      } else if (cmd.type === 'SPAWN_BOAT') {
        const isl = getIslandById(cmd.islandId);
        const spawn = getBoatWaterSpawn(isl);
        s.boatActive = true;
        s.boatId = cmd.boatId;
        s.boatX = spawn.x;
        s.boatZ = spawn.z;
        s.boatRotY = 0;
        s.boatSpeed = 0;
        s.boatMaxHp = BOATS[cmd.boatId].maxHp;
        s.boatHp = s.boatMaxHp;
        pendingSceneSyncRef.current = true;
        showToast(`Spawned ${p.faction === 'warden' ? BOATS[cmd.boatId].wardenName : BOATS[cmd.boatId].name} at Harbor!`, 'cyan');
        gameAudio.playPowerupChime();
      } else if (cmd.type === 'START_RAID') {
        s.raidActive = true;
        s.raidFruit = cmd.fruitId;
        s.raidWave = 1;
        // Spawn 4 raid enemies nearby
        for (let r = 0; r < 4; r++) {
          const ang = (r / 4) * Math.PI * 2;
          enemiesRef.current.push({
            id: `raid_${Date.now()}_${r}`,
            archetypeId: p.sea >= 3 ? 'hydra_guard' : 'vampire_mob',
            islandId: 'raid',
            x: s.px + Math.cos(ang) * 14,
            y: s.py + 1,
            z: s.pz + Math.sin(ang) * 14,
            homeX: s.px,
            homeZ: s.pz,
            rotY: 0,
            hp: 45000 + p.level * 120,
            maxHp: 45000 + p.level * 120,
            alive: true,
            respawnTimer: 9999,
            attackCooldown: 1,
            stunTimer: 0,
            isRaidMob: true,
          });
        }
        showToast(`${FRUITS[cmd.fruitId].name} Awakening Raid Started!`, 'cyan');
        pendingSceneSyncRef.current = true;
      } else if (cmd.type === 'TRAVEL_SEA') {
        p.sea = cmd.targetSea;
        const firstIsl = getIslandsForSea(cmd.targetSea)[0];
        p.homeIslandId = firstIsl.id;
        const dock = getSafeDockSpawn(firstIsl);
        s.px = dock.x;
        s.py = dock.y;
        s.pz = dock.z;
        s.isSailing = false;
        s.boatActive = false;
        populateSeaEntities(cmd.targetSea);
        showToast(`Arrived in Sea ${cmd.targetSea}: ${firstIsl.name}!`, 'gold');
        gameAudio.playLevelUpStinger();
      } else if (cmd.type === 'RESPAWN_HOME') {
        const home = getIslandById(p.homeIslandId);
        const dock = getSafeDockSpawn(home);
        s.px = dock.x;
        s.py = dock.y;
        s.pz = dock.z;
        s.vx = 0;
        s.vy = 0;
        s.vz = 0;
        s.isSailing = false;
        s.hp = getMaxHp(p.stats.defense);
        s.energy = getMaxEnergy(p.stats.melee);
      }
    }

    // 2. Deterministic Fixed-Timestep Loop (clamped delta <= 0.05s)
    const frameDelta = Math.min(delta, 0.05);
    s.accum += frameDelta;

    while (s.accum >= FIXED_DT) {
      s.accum -= FIXED_DT;
      const dt = FIXED_DT;

      if (s.hitStopTimer > 0) {
        s.hitStopTimer = Math.max(0, s.hitStopTimer - dt);
        continue;
      }

      // Cooldowns & Timers
      (['Z', 'X', 'C', 'V', 'F', 'DASH', 'RACE'] as const).forEach((ck) => {
        if (s.cooldowns[ck] > 0) s.cooldowns[ck] = Math.max(0, s.cooldowns[ck] - dt);
      });
      if (s.attackTimer > 0) s.attackTimer = Math.max(0, s.attackTimer - dt);
      if (s.attackLockTimer > 0) s.attackLockTimer = Math.max(0, s.attackLockTimer - dt);
      if (s.invulnTimer > 0) s.invulnTimer = Math.max(0, s.invulnTimer - dt);
      if (s.flightTimer > 0) s.flightTimer = Math.max(0, s.flightTimer - dt);
      if (s.controlRoomTimer > 0) s.controlRoomTimer = Math.max(0, s.controlRoomTimer - dt);
      if (s.raceBurstTimer > 0) s.raceBurstTimer = Math.max(0, s.raceBurstTimer - dt);
      if (s.afterimageTimer > 0) s.afterimageTimer = Math.max(0, s.afterimageTimer - dt);
      if (s.shakeTrauma > 0) s.shakeTrauma = Math.max(0, s.shakeTrauma - dt * 2.2);
      if (s.toastTimer > 0) {
        s.toastTimer = Math.max(0, s.toastTimer - dt);
        if (s.toastTimer <= 0) s.toastMessage = null;
      }
      if (p.doubleExpSeconds > 0) p.doubleExpSeconds = Math.max(0, p.doubleExpSeconds - dt);

      // Natural Health / Energy / Ken Regen
      const maxHp = getMaxHp(p.stats.defense);
      const maxEn = getMaxEnergy(p.stats.melee);
      s.hp = Math.min(maxHp, s.hp + maxHp * 0.012 * dt);
      s.energy = Math.min(maxEn, s.energy + (p.race === 'skyborn' ? 14 : 11) * dt);
      if (p.kenActive && s.kenDodges < 8) {
        s.kenRegenTimer += dt;
        if (s.kenRegenTimer >= 8) {
          s.kenRegenTimer = 0;
          s.kenDodges += 1;
        }
      }

      // Recall timer (R key)
      if (s.recallTimer > 0) {
        s.recallTimer -= dt;
        if (s.recallTimer <= 0) {
          const groundInfo = sampleWorldGround(s.px, s.pz, p.sea);
          const dock = getSafeDockSpawn(groundInfo.nearestIsland);
          s.px = dock.x;
          s.py = dock.y;
          s.pz = dock.z;
          s.vx = 0;
          s.vy = 0;
          s.vz = 0;
          s.isSailing = false;
          spawnShockwave(s.px, s.py + 0.5, s.pz, 4, '#22d3ee');
          showToast(`Recalled to ${groundInfo.nearestIsland.name} Harbor!`, 'cyan');
        }
      }

      // 3. Read Combined Input (Keyboard + Touch Stick)
      const actions = inputRef.current.actions;
      const touch = touchRef.current;
      let moveX = (actions.right ? 1 : 0) - (actions.left ? 1 : 0);
      let moveZ = (actions.down ? 1 : 0) - (actions.up ? 1 : 0);
      if (touch.stickActive) {
        const shaped = shapeStick(
          touch.stickX,
          touch.stickY,
          getConfig('touchDeadZone'),
          getConfig('touchSteerExpo'),
        );
        moveX += shaped.x;
        moveZ += shaped.y;
      }

      // Process Touch Taps (Attack / Jump / Dash)
      if ((touch.taps.attack ?? 0) > 0) {
        touch.taps.attack = 0;
        executeBasicAttack();
      }
      if ((touch.taps.jump ?? 0) > 0) {
        touch.taps.jump = 0;
        commandQueueRef.current.push({type: 'JUMP'});
      }
      if ((touch.taps.dash ?? 0) > 0) {
        touch.taps.dash = 0;
        commandQueueRef.current.push({type: 'DASH'});
      }

      const len = Math.hypot(moveX, moveZ);
      if (len > 1) {
        moveX /= len;
        moveZ /= len;
      }

      // 4. Sailing vs Character Locomotion
      if (s.isSailing && s.boatActive) {
        const boatSpec = BOATS[s.boatId];
        const maxSpd = boatSpec.speed * (p.faction === 'warden' ? 1.1 : 1.0);
        const steer = moveX;
        const throttle = -moveZ;
        s.boatRotY -= steer * 1.65 * dt;
        const targetSpd = throttle * maxSpd;
        s.boatSpeed += (targetSpd - s.boatSpeed) * Math.min(1, 3.5 * dt);
        s.boatX += -Math.sin(s.boatRotY) * s.boatSpeed * dt;
        s.boatZ += -Math.cos(s.boatRotY) * s.boatSpeed * dt;

        // Keep boat out of deep island center
        const gCheck = sampleWorldGround(s.boatX, s.boatZ, p.sea);
        if (gCheck.height > 0.2) {
          s.boatX -= -Math.sin(s.boatRotY) * s.boatSpeed * dt * 1.5;
          s.boatZ -= -Math.cos(s.boatRotY) * s.boatSpeed * dt * 1.5;
          s.boatSpeed *= -0.3;
        }
        const waveY = getOceanHeight(s.boatX, s.boatZ, t);
        s.px = s.boatX;
        s.py = waveY + 1.15;
        s.pz = s.boatZ;
        s.rotY = s.boatRotY;

        if (Math.abs(s.boatSpeed) > 6 && Math.random() < 0.35) {
          spawnParticles(s.boatX, waveY + 0.2, s.boatZ, '#e0f2fe', 1, 2.5);
        }
      } else {
        // Transform / Race speed multipliers
        let speedMult = 1.0;
        if (p.race === 'swiftfoot') speedMult *= s.raceBurstTimer > 0 ? 1.6 : 1.3;
        if (s.transformKind === 'kitsune') speedMult *= 1.4;
        else if (p.activeFruit === 'kitsune') speedMult *= 1 + s.kitsuneTails * 0.1;

        const baseSpeed = getConfig('playerMoveSpeed') * speedMult;

        if (s.flightTimer > 0 || s.transformKind === 'dragon') {
          // Camera-relative 3D Flight
          const sinY = Math.sin(s.camYaw);
          const cosY = Math.cos(s.camYaw);
          const wx = moveX * cosY + moveZ * sinY;
          const wz = -moveX * sinY + moveZ * cosY;
          const spd = s.flightTimer > 0 ? s.flightSpeed : baseSpeed * 1.6;
          s.px += wx * spd * dt;
          s.pz += wz * spd * dt;
          s.py = Math.max(1.5, s.py + (actions.confirm ? 8 : 0) * dt);
          if (len > 0.05) s.rotY = Math.atan2(-wx, -wz);
        } else {
          // Ground / Air / Swim movement aligned to Camera Yaw
          const sinY = Math.sin(s.camYaw);
          const cosY = Math.cos(s.camYaw);
          const wx = moveX * cosY + moveZ * sinY;
          const wz = -moveX * sinY + moveZ * cosY;

          if (len > 0.05) {
            s.px += wx * baseSpeed * dt;
            s.pz += wz * baseSpeed * dt;
            const targetRot = Math.atan2(-wx, -wz);
            const turn =
              THREE.MathUtils.euclideanModulo(targetRot - s.rotY + Math.PI, Math.PI * 2) -
              Math.PI;
            s.rotY += THREE.MathUtils.clamp(turn, -12 * dt, 12 * dt);
          } else if (s.shiftLock) {
            s.rotY = s.camYaw;
          }

          // Friction on dash velocity
          s.px += s.vx * dt;
          s.pz += s.vz * dt;
          s.vx *= Math.pow(0.05, dt);
          s.vz *= Math.pow(0.05, dt);

          // Gravity
          s.vy += getConfig('gravity') * dt;
          s.py += s.vy * dt;
        }

        // Collision resolution vs islands & solid OBBs
        const posWrap = {x: s.px, y: s.py, z: s.pz};
        const col = resolveActorWorldCollision(posWrap, 0.55, p.sea);
        s.px = posWrap.x;
        s.py = posWrap.y;
        s.pz = posWrap.z;

        const oceanY = getOceanHeight(s.px, s.pz, t);
        const canWaterWalk =
          p.activeFruit === 'ice' || s.transformKind === 'buddha' || s.transformKind === 'kitsune';

        const floorY = canWaterWalk ? Math.max(col.groundY, oceanY) : col.groundY;
        if (s.py <= floorY) {
          s.py = floorY;
          if (s.vy < 0) s.vy = 0;
          s.grounded = true;
          s.airJumpsLeft = p.race === 'skyborn' ? 8 : 6;
          if (canWaterWalk && col.groundY < oceanY && len > 0.1 && Math.random() < 0.25) {
            spawnParticles(s.px, oceanY + 0.1, s.pz, '#bae6fd', 1, 2);
          }
        } else if (!canWaterWalk && s.py < oceanY - 0.55) {
          // Swimming state
          s.grounded = true;
          s.airJumpsLeft = p.race === 'skyborn' ? 8 : 6;
          s.py = oceanY - 0.55;
          if (s.vy < 0) s.vy = 0;
          if (p.race !== 'reefkin' && p.equippedAccessory !== 'Shark Necklace') {
            s.energy = Math.max(0, s.energy - getConfig('swimDrainPerSec') * dt);
            if (s.energy <= 0) {
              s.hp -= 14 * dt;
            }
          }
        } else {
          s.grounded = false;
        }
      }

      // 5. Update Projectiles & Hits
      for (let i = 0; i < MAX_PROJECTILES; i++) {
        const pr = projectilesRef.current[i];
        if (!pr.active) continue;
        pr.life -= dt;
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.z += pr.vz * dt;
        if (pr.source === 'cannon') pr.vy -= 12 * dt;

        if (pr.life <= 0) {
          pr.active = false;
          continue;
        }

        if (pr.source === 'player' || pr.source === 'cannon') {
          let hit = false;
          for (let j = 0; j < enemiesRef.current.length; j++) {
            const e = enemiesRef.current[j];
            if (!e.alive) continue;
            if (Math.hypot(e.x - pr.x, e.z - pr.z) < pr.aoeRadius + 1.2 && Math.abs(e.y + 1.2 - pr.y) < 4) {
              hit = true;
              break;
            }
          }
          if (s.seaBeastActive && Math.hypot(s.seaBeastX - pr.x, s.seaBeastZ - pr.z) < 8) {
            s.seaBeastHp = Math.max(0, s.seaBeastHp - pr.damage);
            addPopup(s.seaBeastX, 5, s.seaBeastZ, `${Math.round(pr.damage)}`, '#fbbf24');
            hit = true;
            if (s.seaBeastHp <= 0) {
              s.seaBeastActive = false;
              s.seaBeastTimer = 110;
              grantRewards(15000 + p.level * 120, 20000 + p.level * 80, 150, 4);
              showToast('SEA BEAST SLAIN! +150 Fragments & Massive Beli!', 'gold');
              gameAudio.playVictoryFanfare();
            }
          }
          if (hit) {
            for (let j = 0; j < enemiesRef.current.length; j++) {
              const e = enemiesRef.current[j];
              if (!e.alive) continue;
              const d = Math.hypot(e.x - pr.x, e.z - pr.z);
              if (d <= pr.aoeRadius + 1.5) {
                damageEnemy(
                  e,
                  pr.damage,
                  pr.isFruit ? 'fruit' : pr.isSword ? 'sword' : pr.isGun ? 'gun' : 'melee',
                  d > 0.1 ? (e.x - pr.x) / d : 0,
                  d > 0.1 ? (e.z - pr.z) / d : -1,
                  2.5,
                  pr.aoeRadius >= 5,
                );
              }
            }
            spawnShockwave(pr.x, pr.y, pr.z, pr.aoeRadius, pr.color);
            pr.active = false;
          }
        }
      }

      // 6. Update Pooled Particles, Shockwaves & Lights
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const pt = particlesRef.current[i];
        if (!pt.active) continue;
        pt.life -= dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        pt.vy -= 9 * dt;
        if (pt.life <= 0) pt.active = false;
      }
      for (let i = 0; i < MAX_SHOCKWAVES; i++) {
        const w = shockwavesRef.current[i];
        if (!w.active) continue;
        w.life -= dt;
        if (w.life <= 0) w.active = false;
      }
      for (let i = 0; i < MAX_ABILITY_LIGHTS; i++) {
        const l = lightsRef.current[i];
        if (!l.active) continue;
        l.life -= dt;
        if (l.life <= 0) l.active = false;
      }
      for (let i = 0; i < MAX_SLASH_ARCS; i++) {
        const arc = slashArcsRef.current[i];
        if (!arc.active) continue;
        arc.life -= dt;
        if (arc.life <= 0) arc.active = false;
      }

      // 7. Update Enemies & AI
      for (let i = 0; i < enemiesRef.current.length; i++) {
        const e = enemiesRef.current[i];
        if (!e.alive) {
          if (!e.isRaidMob) {
            e.respawnTimer -= dt;
            if (e.respawnTimer <= 0) {
              const arch = ENEMIES[e.archetypeId];
              e.alive = true;
              e.hp = arch.maxHp;
              e.x = e.homeX;
              e.z = e.homeZ;
            }
          }
          continue;
        }
        let enemyAnimState: 'idle' | 'walk' | 'run' | 'action' = 'idle';
        if (e.stunTimer > 0) {
          e.stunTimer -= dt;
        } else {
          const distToPlayer = Math.hypot(s.px - e.x, s.pz - e.z);
          if (distToPlayer < 28 && !s.isSailing) {
            const dx = s.px - e.x;
            const dz = s.pz - e.z;
            e.rotY = Math.atan2(-dx, -dz);
            if (distToPlayer > 2.6) {
              enemyAnimState = 'run';
              const spd = ENEMIES[e.archetypeId].isBoss ? 7.8 : 6.0;
              e.x += (dx / distToPlayer) * spd * dt;
              e.z += (dz / distToPlayer) * spd * dt;
              const g = sampleWorldGround(e.x, e.z, p.sea);
              e.y = Math.max(0.2, g.height);
            } else {
              enemyAnimState = e.attackCooldown > 1.05 ? 'action' : 'idle';
              e.attackCooldown -= dt;
              if (e.attackCooldown <= 0) {
                e.attackCooldown = ENEMIES[e.archetypeId].isBoss ? 1.35 : 1.7;
                enemyAnimState = 'action';
                const arch = ENEMIES[e.archetypeId];
                // Logia Elemental Immunity Check
                const fruit = p.activeFruit ? FRUITS[p.activeFruit] : null;
                const logiaImmune =
                  fruit?.category === 'Elemental' &&
                  !arch.usesHaki &&
                  p.level > arch.level;
                if (s.invulnTimer > 0) {
                  // i-frames
                } else if (logiaImmune) {
                  addPopup(s.px, s.py + 2.3, s.pz, 'ELEMENTAL!', fruit!.glowColor);
                  spawnParticles(s.px, s.py + 1.2, s.pz, fruit!.color, 8, 5);
                } else if (p.kenActive && s.kenDodges > 0) {
                  s.kenDodges -= 1;
                  addPopup(s.px, s.py + 2.4, s.pz, 'DODGED!', '#fde047');
                  spawnParticles(s.px, s.py + 1.2, s.pz, '#fde047', 6, 4);
                } else {
                  let incoming = arch.damage * (assistOnRef.current ? 0.8 : 1);
                  if (s.transformKind === 'buddha') incoming *= 0.55;
                  if (p.race === 'reefkin' && s.raceBurstTimer > 0) incoming *= 0.25;
                  if (p.race === 'mechkin') incoming *= s.raceBurstTimer > 0 ? 0.65 : 0.85;
                  s.hp -= incoming;
                  addPopup(s.px, s.py + 2.1, s.pz, `-${Math.round(incoming)}`, '#ef4444');
                  if (s.hp <= 0) {
                    const home = getIslandById(p.homeIslandId);
                    const dock = getSafeDockSpawn(home);
                    s.px = dock.x;
                    s.py = dock.y;
                    s.pz = dock.z;
                    s.hp = getMaxHp(p.stats.defense);
                    s.energy = getMaxEnergy(p.stats.melee);
                    showToast(`Defeated! Respawned at ${home.name}`, 'danger');
                    gameAudio.playDefeatMotif();
                  }
                }
              }
            }
          } else {
            // Return smoothly toward home post
            const hdx = e.homeX - e.x;
            const hdz = e.homeZ - e.z;
            const hd = Math.hypot(hdx, hdz);
            if (hd > 1.5) {
              enemyAnimState = 'walk';
              e.x += (hdx / hd) * 4 * dt;
              e.z += (hdz / hd) * 4 * dt;
              e.rotY = Math.atan2(-hdx, -hdz);
            }
          }
        }
        if (!enemyAnimRefs.current[e.id]) {
          enemyAnimRefs.current[e.id] = {state: 'idle', comboStep: 0, attackPulse: 0};
        }
        enemyAnimRefs.current[e.id].state = enemyAnimState;
        const em = enemyMeshRefs.current[e.id];
        if (em) {
          em.visible = e.alive;
          em.position.set(e.x, e.y, e.z);
          em.rotation.y = e.rotY;
        }
      }

      // Check Raid Wave progression
      if (s.raidActive) {
        const aliveRaid = enemiesRef.current.filter((e) => e.isRaidMob && e.alive).length;
        if (aliveRaid === 0) {
          if (s.raidWave < 3) {
            s.raidWave += 1;
            for (let r = 0; r < 4 + s.raidWave; r++) {
              const ang = (r / (4 + s.raidWave)) * Math.PI * 2;
              enemiesRef.current.push({
                id: `raid_${Date.now()}_${r}`,
                archetypeId: s.raidWave === 3 ? 'ice_admiral' : 'vampire_mob',
                islandId: 'raid',
                x: s.px + Math.cos(ang) * 16,
                y: s.py + 1,
                z: s.pz + Math.sin(ang) * 16,
                homeX: s.px,
                homeZ: s.pz,
                rotY: 0,
                hp: (55000 + p.level * 150) * s.raidWave,
                maxHp: (55000 + p.level * 150) * s.raidWave,
                alive: true,
                respawnTimer: 9999,
                attackCooldown: 1,
                stunTimer: 0,
                isRaidMob: true,
              });
            }
            showToast(`Awakening Raid Wave ${s.raidWave}/3!`, 'cyan');
            pendingSceneSyncRef.current = true;
          } else {
            s.raidActive = false;
            if (!p.awakenedFruits.includes(s.raidFruit)) {
              p.awakenedFruits.push(s.raidFruit);
            }
            grantRewards(50000 + p.level * 200, 15000, 1000, 10);
            showToast(`AWAKENED ${FRUITS[s.raidFruit].name} V2! +1,000 Fragments`, 'gold');
            gameAudio.playVictoryFanfare();
          }
        }
      }

      // 8. Chest respawn & World Fruit timer (5 min) & Sea Beast Event
      for (let i = 0; i < chestsRef.current.length; i++) {
        const ch = chestsRef.current[i];
        if (ch.respawnTimer > 0) {
          ch.respawnTimer = Math.max(0, ch.respawnTimer - dt);
        }
        const cm = chestMeshRefs.current[ch.id];
        if (cm) cm.visible = ch.respawnTimer <= 0;
      }
      for (let i = 0; i < worldFruitsRef.current.length; i++) {
        const wf = worldFruitsRef.current[i];
        const fm = fruitMeshRefs.current[wf.id];
        if (fm) fm.visible = wf.active;
      }
      s.fruitSpawnTimer -= dt;
      if (s.fruitSpawnTimer <= 0) {
        s.fruitSpawnTimer = 300;
        const seaIslands = getIslandsForSea(p.sea);
        const isl = seaIslands[Math.floor(Math.random() * seaIslands.length)];
        const fId = FRUIT_LIST[Math.floor(Math.random() * FRUIT_LIST.length)].id;
        const fx = isl.x + (Math.random() - 0.5) * 18;
        const fz = isl.z + (Math.random() - 0.5) * 18;
        worldFruitsRef.current.push({
          id: `wf_${Date.now()}`,
          fruitId: fId,
          x: fx,
          y: Math.max(1, getIslandTerrainHeightAt(fx, fz, isl)),
          z: fz,
          active: true,
        });
        s.spawnedFruitAlert = `A ${FRUITS[fId].name} Fruit spawned on ${isl.name}!`;
        gameAudio.playPowerupChime();
        pendingSceneSyncRef.current = true;
      }

      if (s.isSailing && !s.seaBeastActive) {
        s.seaBeastTimer -= dt;
        if (s.seaBeastTimer <= 0) {
          s.seaBeastActive = true;
          s.seaBeastX = s.boatX + 26;
          s.seaBeastZ = s.boatZ - 26;
          s.seaBeastMaxHp = 18000 + p.level * 220;
          s.seaBeastHp = s.seaBeastMaxHp;
          showToast('A SEA BEAST EMERGED FROM THE DEEP!', 'danger');
          gameAudio.playChiptuneExplosion();
        }
      } else if (s.seaBeastActive) {
        s.seaBeastAttackCd -= dt;
        if (s.seaBeastAttackCd <= 0) {
          s.seaBeastAttackCd = 3.2;
          const dx = s.px - s.seaBeastX;
          const dz = s.pz - s.seaBeastZ;
          const dist = Math.hypot(dx, dz);
          if (dist < 65 && dist > 1) {
            spawnProjectile({
              x: s.seaBeastX,
              y: 6,
              z: s.seaBeastZ,
              vx: (dx / dist) * 28,
              vy: -1.5,
              vz: (dz / dist) * 28,
              maxLife: 2.2,
              radius: 1.4,
              color: '#06b6d4',
              damage: 40 + p.level * 2,
              source: 'enemy',
              aoeRadius: 4,
              isFruit: false,
              isSword: false,
              isGun: false,
            });
          }
        }
      }
    }

    // 9. Apply Imperative Transforms to Hero, Boat & Sea Beast
    playerPosRef.current.set(s.px, s.py, s.pz);
    if (heroGroupRef.current) {
      heroGroupRef.current.position.set(s.px, s.py, s.pz);
      heroGroupRef.current.rotation.y = s.rotY;
    }
    if (boatGroupRef.current && s.boatActive) {
      const by = getOceanHeight(s.boatX, s.boatZ, t);
      boatGroupRef.current.position.set(s.boatX, by, s.boatZ);
      boatGroupRef.current.rotation.y = s.boatRotY;
      boatGroupRef.current.rotation.z = Math.sin(t * 2.1) * 0.035;
    }
    if (seaBeastRef.current) {
      seaBeastRef.current.visible = s.seaBeastActive;
      if (s.seaBeastActive) {
        const sy = getOceanHeight(s.seaBeastX, s.seaBeastZ, t);
        seaBeastRef.current.position.set(s.seaBeastX, sy, s.seaBeastZ);
        seaBeastRef.current.lookAt(s.px, sy + 4, s.pz);
      }
    }

    // 10. Third-Person Orbit Camera with Sphere-Cast Wall Avoidance & Portrait Pullback
    const aspect = size.width / Math.max(1, size.height);
    const portraitScale = aspect < 1 ? Math.min(1.55, 1 / Math.sqrt(Math.max(aspect, 0.45))) : 1;
    const desiredDist = (s.isSailing ? Math.max(s.camDist, 18) : s.camDist) * portraitScale;
    const eyeY = s.transformKind === 'buddha' ? 4.5 : s.transformKind === 'dragon' ? 3.2 : 1.7;

    const camOffsetX = Math.sin(s.camYaw) * Math.cos(s.camPitch) * desiredDist;
    const camOffsetY = Math.sin(s.camPitch) * desiredDist;
    const camOffsetZ = Math.cos(s.camYaw) * Math.cos(s.camPitch) * desiredDist;

    _camDesired.set(s.px + camOffsetX, s.py + eyeY + camOffsetY, s.pz + camOffsetZ);
    const camGround = sampleWorldGround(_camDesired.x, _camDesired.z, p.sea);
    const minCamY = Math.max(getOceanHeight(_camDesired.x, _camDesired.z, t) + 1.1, camGround.height + 1.2);
    if (_camDesired.y < minCamY) _camDesired.y = minCamY;

    // Trauma shake
    if (s.shakeTrauma > 0) {
      const sh = s.shakeTrauma * s.shakeTrauma * 0.6;
      _camDesired.x += (Math.random() - 0.5) * sh;
      _camDesired.y += (Math.random() - 0.5) * sh;
    }

    camera.position.lerp(_camDesired, Math.min(1, 14 * frameDelta));
    _camLook.set(s.px, s.py + eyeY, s.pz);
    camera.lookAt(_camLook);

    // Sync discrete hero animation props only when changed
    const isMovingNow =
      Math.hypot(
        (inputRef.current.actions.right ? 1 : 0) - (inputRef.current.actions.left ? 1 : 0) + (touchRef.current.stickActive ? touchRef.current.stickX : 0),
        (inputRef.current.actions.down ? 1 : 0) - (inputRef.current.actions.up ? 1 : 0) + (touchRef.current.stickActive ? touchRef.current.stickY : 0),
      ) > 0.12;
    const oceanSurface = getOceanHeight(s.px, s.pz, t);
    const inSwim = !s.isSailing && s.py < oceanSurface - 0.1 && p.activeFruit !== 'ice' && s.transformKind === 'none';
    const locomotionNow: 'idle' | 'walk' | 'run' | 'action' | 'jump' | 'fall' | 'dash' | 'swim' =
      s.attackTimer > 0
        ? 'action'
        : s.afterimageTimer > 0 || s.flightTimer > 0
          ? 'dash'
          : inSwim
            ? 'swim'
            : !s.grounded
              ? s.vy > 0.5
                ? 'jump'
                : 'fall'
              : isMovingNow
                ? 'run'
                : 'idle';
    const ctrlRoom = s.controlRoomTimer > 0;
    if (
      heroAnim.locomotion !== locomotionNow ||
      heroAnim.comboStep !== s.comboStep ||
      heroAnim.slot !== p.equippedSlot ||
      heroAnim.sword !== p.equippedSword ||
      heroAnim.fruit !== p.activeFruit ||
      heroAnim.buso !== p.busoActive ||
      heroAnim.busoStage !== p.busoStage ||
      heroAnim.ken !== p.kenActive ||
      heroAnim.transformKind !== s.transformKind ||
      heroAnim.kitsuneTails !== s.kitsuneTails ||
      heroAnim.controlRoom !== ctrlRoom ||
      heroAnim.faction !== p.faction ||
      heroAnim.race !== p.race
    ) {
      setHeroAnim({
        locomotion: locomotionNow,
        comboStep: s.comboStep,
        slot: p.equippedSlot,
        sword: p.equippedSword,
        fruit: p.activeFruit,
        buso: p.busoActive,
        busoStage: p.busoStage,
        ken: p.kenActive,
        transformKind: s.transformKind,
        kitsuneTails: s.kitsuneTails,
        controlRoom: ctrlRoom,
        faction: p.faction,
        race: p.race,
      });
    }

    // 11. Throttled HUD Sync (~12 Hz) & 10s Auto-Save & Popup Decay
    s.saveTimer += frameDelta;
    if (s.saveTimer >= 10) {
      s.saveTimer = 0;
      onSaveProgress();
    }

    s.hudSyncTimer += frameDelta;
    if (s.hudSyncTimer >= 0.08) {
      s.hudSyncTimer = 0;

      if (popups.length > 0) {
        setPopups((prev) =>
          prev
            .map((pop) => ({...pop, y: pop.y + 0.12, life: pop.life - 0.08}))
            .filter((pop) => pop.life > 0),
        );
      }

      const groundNow = sampleWorldGround(s.px, s.pz, p.sea);
      const seaIslands = getIslandsForSea(p.sea);
      const recIsl =
        seaIslands.find((isl) => p.level >= isl.minLevel && p.level <= isl.maxLevel) ??
        seaIslands[seaIslands.length - 1];
      const compassAngleDeg =
        (Math.atan2(recIsl.x - s.px, -(recIsl.z - s.pz)) * 180) / Math.PI;

      // Nearby prompt check
      let nearbyPrompt: string | null = null;
      let nearbyNpcId: string | null = null;
      let nearbyNpcIslandId: string | null = null;
      if (s.isSailing) {
        nearbyPrompt = 'Press E to Disembark Vessel';
      } else if (s.boatActive && Math.hypot(s.px - s.boatX, s.pz - s.boatZ) < 6.5) {
        nearbyPrompt = `Press E to Helm ${BOATS[s.boatId].name}`;
      } else {
        for (const wf of worldFruitsRef.current) {
          if (wf.active && Math.hypot(s.px - wf.x, s.pz - wf.z) < 4.5) {
            nearbyPrompt = `Press E to Pick Up ${FRUITS[wf.fruitId].name} Fruit!`;
            break;
          }
        }
        if (!nearbyPrompt) {
          for (const ch of chestsRef.current) {
            if (ch.respawnTimer <= 0 && Math.hypot(s.px - ch.x, s.pz - ch.z) < 4.5) {
              nearbyPrompt = `Press E to Open ${ch.tier.toUpperCase()} Chest`;
              break;
            }
          }
        }
        if (!nearbyPrompt) {
          for (const isl of seaIslands) {
            for (const npc of isl.npcs) {
              const nx = isl.x + npc.offsetX;
              const nz = isl.z + npc.offsetZ;
              if (Math.hypot(s.px - nx, s.pz - nz) < 5.5) {
                nearbyPrompt = `Press E to Talk: ${npc.name}`;
                nearbyNpcId = npc.id;
                nearbyNpcIslandId = isl.id;
                break;
              }
            }
            if (nearbyPrompt) break;
          }
        }
      }

      onHudSync({
        hp: Math.round(s.hp),
        maxHp: getMaxHp(p.stats.defense),
        energy: Math.round(s.energy),
        maxEnergy: getMaxEnergy(p.stats.melee),
        level: p.level,
        exp: p.exp,
        expNeeded: getExpForNextLevel(p.level),
        beli: p.beli,
        fragments: p.fragments,
        bountyOrHonor: p.bountyOrHonor,
        faction: p.faction,
        sea: p.sea,
        islandName: groundNow.onLand ? groundNow.nearestIsland.name : 'Open Ocean',
        nearestIslandName: recIsl.name,
        compassAngleDeg,
        questTargetAngleDeg: compassAngleDeg,
        activeQuest: s.activeQuest ? {...s.activeQuest} : null,
        equippedSlot: p.equippedSlot,
        activeFruit: p.activeFruit,
        fruitMastery: p.activeFruit ? Math.floor(p.fruitMastery[p.activeFruit] ?? 1) : 0,
        awakened: p.activeFruit ? p.awakenedFruits.includes(p.activeFruit) : false,
        busoActive: p.busoActive,
        kenActive: p.kenActive,
        kenDodges: s.kenDodges,
        kenMaxDodges: 8,
        isTransformed: s.transformKind !== 'none',
        transformKind: s.transformKind,
        dragonFury: s.dragonFury,
        kitsuneTails: s.kitsuneTails,
        controlRoomActive: s.controlRoomTimer > 0,
        isSailing: s.isSailing,
        boatName: s.boatActive ? BOATS[s.boatId].name : null,
        boatHp: s.boatHp,
        boatMaxHp: s.boatMaxHp,
        boatSpeedKnots: Math.round(Math.abs(s.boatSpeed)),
        isSwimming: !s.isSailing && s.py < getOceanHeight(s.px, s.pz, t) - 0.1,
        recallProgress:
          s.recallTimer > 0
            ? 1 - s.recallTimer / getConfig('recallSeconds')
            : 0,
        airJumpsLeft: s.airJumpsLeft,
        cooldowns: {...s.cooldowns},
        nearbyPrompt,
        nearbyNpcId,
        nearbyNpcIslandId,
        raidActive: s.raidActive,
        raidWave: s.raidWave,
        raidEnemiesLeft: enemiesRef.current.filter((e) => e.isRaidMob && e.alive).length,
        seaBeastActive: s.seaBeastActive,
        seaBeastHp: Math.round(s.seaBeastHp),
        seaBeastMaxHp: s.seaBeastMaxHp,
        spawnedFruitAlert: s.spawnedFruitAlert,
        toastMessage: s.toastMessage,
        toastTone: s.toastTone,
        speedLines: s.flightTimer > 0 || s.afterimageTimer > 0,
        crosshairMode: s.shiftLock,
        zoomDist: Math.round(s.camDist),
      });
    }
  });

  const showWorldHtml = gameState.status === 'PLAYING' && !isPaused && !isMenuOpen;
  const p = progressRef.current;
  const skyColor = p.sea === 3 ? '#312e81' : p.sea === 2 ? '#38bdf8' : getConfig('backgroundColor');

  // Unused renderTrigger keeps chests/world fruits/enemies synced on spawn/despawn
  void renderTrigger;

  return (
    <group>
      <color attach="background" args={[skyColor]} />
      <fog attach="fog" args={[skyColor, 340, 820]} />
      <HorizonHaze color={skyColor} />

      <SunLight preset={graphicsPreset} playerPosRef={playerPosRef} />
      {/* Rim/Fill Backlight for Crisp Anime/3D Edge Separation */}
      <directionalLight position={[-40, 28, -45]} intensity={1.05} color="#7dd3fc" />
      <AnimeOcean sea={p.sea} preset={graphicsPreset} playerPosRef={playerPosRef} />
      <WorldIslands
        sea={p.sea}
        preset={graphicsPreset}
        showWorldHtml={showWorldHtml}
        playerPosRef={playerPosRef}
      />

      {/* Player Visual (No overhead name tag) */}
      <AnimeHeroVisual
        ref={heroGroupRef}
        faction={heroAnim.faction}
        race={heroAnim.race}
        locomotion={heroAnim.locomotion}
        comboStep={heroAnim.comboStep}
        equippedSlot={heroAnim.slot}
        equippedSword={heroAnim.sword}
        activeFruit={heroAnim.fruit}
        busoActive={heroAnim.buso}
        busoStage={heroAnim.busoStage}
        kenActive={heroAnim.ken}
        transformKind={heroAnim.transformKind}
        kitsuneTails={heroAnim.kitsuneTails}
        controlRoomActive={heroAnim.controlRoom}
      />

      {/* Active Spawned Boat */}
      <VesselMesh
        ref={boatGroupRef}
        boatId={boatRender.boatId}
        faction={heroAnim.faction}
        active={boatRender.active}
      />

      {/* Dynamic Sea Beast Serpent */}
      <group ref={seaBeastRef} visible={false}>
        {[0, 1, 2, 3, 4].map((seg) => (
          <mesh key={seg} position={[0, 4 + Math.sin(seg) * 1.4, seg * 2.4]} castShadow>
            <sphereGeometry args={[2.1 - seg * 0.25, 12, 12]} />
            <meshStandardMaterial color="#0e7490" emissive="#22d3ee" emissiveIntensity={0.35} />
          </mesh>
        ))}
      </group>

      {/* Enemies & Bosses */}
      {enemiesRef.current.map((e) => {
        const arch = ENEMIES[e.archetypeId];
        if (!arch) return null;
        return (
          <group
            key={e.id}
            ref={(el) => {
              enemyMeshRefs.current[e.id] = el;
            }}
            position={[e.x, e.y, e.z]}>
            <group scale={arch.scale ?? 1}>
              <HumanoidCharacter
                state="idle"
                animStateRef={{
                  current:
                    enemyAnimRefs.current[e.id] ??
                    (enemyAnimRefs.current[e.id] = {
                      state: 'idle',
                      comboStep: 0,
                      attackPulse: 0,
                    }),
                }}
                toolType={arch.isBoss ? 'sword' : 'none'}
                clothesColor={arch.clothesColor}
                pantsColor={arch.pantsColor}
                skinColor={arch.skinColor}
                capeColor={arch.isBoss ? arch.clothesColor : undefined}
                castShadow={graphicsPreset !== 'mobile'}
              />
              {/* Enemy / Boss Costume Coat & Crown */}
              <mesh position={[0, 0.9, 0.18]}>
                <boxGeometry args={[0.5, 0.9, 0.08]} />
                <meshStandardMaterial color={arch.clothesColor} roughness={0.7} />
              </mesh>
              {arch.isBoss ? (
                <mesh position={[0, 2.02, 0]}>
                  <cylinderGeometry args={[0.24, 0.28, 0.2, 6]} />
                  <meshStandardMaterial color="#fbbf24" metalness={0.7} />
                </mesh>
              ) : (
                <mesh position={[0, 1.95, 0]}>
                  <cylinderGeometry args={[0.23, 0.25, 0.12, 8]} />
                  <meshStandardMaterial color={arch.pantsColor} />
                </mesh>
              )}
            </group>
            {showWorldHtml && e.alive && (
              <Html
                position={[0, (arch.scale ?? 1) * 2.5, 0]}
                center
                zIndexRange={[10, 0]}
                distanceFactor={18}>
                <div className="pointer-events-none select-none bg-slate-950/85 border border-white/20 rounded px-1.5 py-0.5 text-[10px] text-white whitespace-nowrap shadow">
                  <div className="font-bold text-amber-300">
                    {arch.isBoss ? '★ ' : ''}Lv.{arch.level} {arch.name}
                  </div>
                  <div className="w-20 h-1.5 bg-slate-800 rounded overflow-hidden mt-0.5">
                    <div
                      className="h-full bg-emerald-400"
                      style={{width: `${Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100))}%`}}
                    />
                  </div>
                </div>
              </Html>
            )}
          </group>
        );
      })}

      {/* Respawnable Treasure Chests */}
      {chestsRef.current.map((ch) => (
        <group
          key={ch.id}
          ref={(el) => {
            chestMeshRefs.current[ch.id] = el;
          }}
          visible={ch.respawnTimer <= 0}
          position={[ch.x, ch.y, ch.z]}>
          <mesh position={[0, 0.45, 0]} castShadow>
            <boxGeometry args={[1.1, 0.8, 0.8]} />
            <meshStandardMaterial
              color={ch.tier === 'ruby' ? '#e11d48' : ch.tier === 'diamond' ? '#38bdf8' : '#fbbf24'}
              metalness={0.65}
              roughness={0.25}
              emissive={ch.tier === 'ruby' ? '#9f1239' : ch.tier === 'diamond' ? '#0284c7' : '#b45309'}
              emissiveIntensity={heroAnim.ken ? 0.9 : 0.25}
            />
          </mesh>
        </group>
      ))}

      {/* Natural World Fruit Spawns */}
      {worldFruitsRef.current.map((wf) => (
        <group
          key={wf.id}
          ref={(el) => {
            fruitMeshRefs.current[wf.id] = el;
          }}
          visible={wf.active}>
          <SeaWaveBobber x={wf.x} z={wf.z}>
            <group position={[0, wf.y + 0.9, 0]}>
              <mesh castShadow>
                <dodecahedronGeometry args={[0.55, 1]} />
                <meshStandardMaterial
                  color={FRUITS[wf.fruitId].color}
                  emissive={FRUITS[wf.fruitId].glowColor}
                  emissiveIntensity={0.8}
                />
              </mesh>
              <mesh position={[0, 0.75, 0]}>
                <cylinderGeometry args={[0.06, 0.08, 0.4, 6]} />
                <meshStandardMaterial color="#16a34a" />
              </mesh>
            </group>
          </SeaWaveBobber>
        </group>
      ))}

      {/* Floating Damage Popups */}
      {showWorldHtml &&
        popups.map((pop) => (
          <Html
            key={pop.id}
            position={[pop.x, pop.y, pop.z]}
            center
            zIndexRange={[10, 0]}
            distanceFactor={16}>
            <div
              className="pointer-events-none select-none font-black text-sm drop-shadow-[0_2px_2px_rgba(0,0,0,0.9)] whitespace-nowrap"
              style={{color: pop.color}}>
              {pop.text}
            </div>
          </Html>
        ))}

      {/* Pooled Projectiles, Particles, Shockwaves, Slash Arcs & Point Lights */}
      <PooledEffectsRenderer
        projectilesRef={projectilesRef}
        particlesRef={particlesRef}
        shockwavesRef={shockwavesRef}
        lightsRef={lightsRef}
        slashArcsRef={slashArcsRef}
      />
    </group>
  );
}

function canCreateWebGLContext(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    probeCanvas.width = 0;
    probeCanvas.height = 0;
    return true;
  } catch {
    return false;
  }
}

function WebGlUnavailableFallback(): React.ReactElement {
  return (
    <div
      role="alert"
      className="w-full h-full flex items-center justify-center bg-zinc-950 text-zinc-300 p-6 text-center text-sm">
      3D graphics unavailable on this device or browser tab.
    </div>
  );
}

const WEBGL_CONTEXT_ERROR_RE = /webgl2? context/i;

class CanvasErrorBoundary extends Component<
  {readonly children: React.ReactNode},
  {readonly error: Error | null}
> {
  state = {error: null as Error | null};
  static getDerivedStateFromError(error: Error) {
    return {error};
  }
  render(): React.ReactNode {
    if (this.state.error) {
      if (!WEBGL_CONTEXT_ERROR_RE.test(this.state.error.message ?? '')) {
        throw this.state.error;
      }
      return <WebGlUnavailableFallback />;
    }
    return this.props.children;
  }
}

export function Game({
  gameState,
  setGameState,
  gameStateRef,
  externalInputRef,
  touchRef,
  progressRef,
  commandQueueRef,
  graphicsPreset,
  assistOnRef,
  isPaused,
  isMenuOpen,
  onHudSync,
  onOpenDialog,
  onSaveProgress,
}: {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  exitChat: (payload: Record<string, unknown>) => Promise<void>;
  gameStateRef: MutableRefObject<GameState>;
  externalInputRef?: MutableRefObject<InputSnapshot>;
  touchRef: MutableRefObject<TouchState>;
  progressRef: MutableRefObject<PlayerProgress>;
  commandQueueRef: MutableRefObject<GameCommand[]>;
  graphicsPreset: GraphicsPreset;
  assistOnRef: MutableRefObject<boolean>;
  isPaused: boolean;
  isMenuOpen: boolean;
  onHudSync: (snap: HudSnapshot) => void;
  onOpenDialog: (dialog: ActiveDialogData) => void;
  onSaveProgress: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useInput(containerRef, {enabled: true, externalInputRef});
  const [webGlAvailable, setWebGlAvailable] = useState(canCreateWebGLContext);

  const dprRange: [number, number] = useMemo(
    () =>
      graphicsPreset === 'ultra'
        ? [1, 2]
        : graphicsPreset === 'balanced'
          ? [1, 1.5]
          : [1, 1.15],
    [graphicsPreset],
  );

  const createGlRenderer = useCallback((defaultProps: Record<string, unknown>) => {
    try {
      const renderer = new THREE.WebGLRenderer({
        ...defaultProps,
        antialias: true,
        powerPreference: 'high-performance',
      });
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      return renderer;
    } catch (err) {
      console.error(err);
      setWebGlAvailable(false);
      return new Promise<never>(() => {});
    }
  }, []);

  return (
    <div ref={containerRef} className="w-full h-full canvas-wrapper">
      {webGlAvailable ? (
        <CanvasErrorBoundary>
          <Canvas
            shadows={graphicsPreset !== 'mobile'}
            dpr={dprRange}
            camera={{
              fov: getConfig('fov'),
              near: 0.2,
              far: 1200,
              position: [0, 16, 95],
            }}
            gl={createGlRenderer}>
            <Suspense fallback={null}>
              <CameraSetup />
              <ambientLight
                color={getConfig('ambientColor')}
                intensity={getConfig('ambientIntensity')}
              />
              <hemisphereLight
                color={getConfig('hemiSkyColor')}
                groundColor={getConfig('hemiGroundColor')}
                intensity={getConfig('hemiIntensity')}
              />
              <Physics
                gravity={[0, getConfig('gravity'), 0]}
                timeStep={1 / 60}
                interpolate={false}
                paused={isPaused || gameState.status !== 'PLAYING'}>
                <Scene
                  gameState={gameState}
                  setGameState={setGameState}
                  inputRef={inputRef}
                  touchRef={touchRef}
                  progressRef={progressRef}
                  commandQueueRef={commandQueueRef}
                  graphicsPreset={graphicsPreset}
                  assistOnRef={assistOnRef}
                  isPaused={isPaused}
                  isMenuOpen={isMenuOpen}
                  onHudSync={onHudSync}
                  onOpenDialog={onOpenDialog}
                  onSaveProgress={onSaveProgress}
                  gameStateRef={gameStateRef}
                />
              </Physics>
            </Suspense>
          </Canvas>
        </CanvasErrorBoundary>
      ) : (
        <WebGlUnavailableFallback />
      )}
    </div>
  );
}
