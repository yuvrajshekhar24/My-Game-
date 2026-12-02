// tslint:disable
/* eslint-disable */
import {
  Anchor,
  Compass,
  Crosshair,
  Gamepad,
  Info,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCw,
  Settings,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  FloatingStick,
  TapButton,
  createTouchState,
  useTouchMode,
  useTouchReset,
} from './components/TouchControls';
import {getConfig} from './constants';
import {
  BOATS,
  FIGHTING_STYLES,
  FRUIT_LIST,
  FRUITS,
  GUNS,
  PROMO_CODES,
  RACES,
  SAVE_STORAGE_KEY,
  SWORDS,
  createDefaultProgress,
  getExpForNextLevel,
  getIslandById,
  getMaxEnergy,
  getMaxHp,
} from './data/worldData';
import {Game, GameCommand} from './Game';
import {createInitialInputSnapshot, type InputSnapshot} from './input';
import {
  ActiveDialogData,
  BoatId,
  FactionId,
  FruitId,
  GraphicsPreset,
  HotbarSlot,
  HudSnapshot,
  PlayerProgress,
  SkillKey,
} from './types';
import BackgroundMusic from './utils/BackgroundMusic';
import {gameAudio, GameState, MenuOverlay, Overlay, useIsMobile} from './utils/helper';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
  useRpc,
} from './utils/usePlayground';
import {loadSavedProgress, saveProgressToStorage} from './utils/worldMath';

interface CustomWindow extends Window {
  canHandleBackKey?: boolean;
}

const INITIAL_HUD: HudSnapshot = {
  hp: 105,
  maxHp: 105,
  energy: 105,
  maxEnergy: 105,
  level: 1,
  exp: 0,
  expNeeded: 179,
  beli: 500,
  fragments: 0,
  bountyOrHonor: 0,
  faction: 'corsair',
  sea: 1,
  islandName: 'Starter Port Island',
  nearestIslandName: 'Starter Port Island',
  compassAngleDeg: 0,
  questTargetAngleDeg: 0,
  activeQuest: null,
  equippedSlot: 1,
  activeFruit: null,
  fruitMastery: 0,
  awakened: false,
  busoActive: false,
  kenActive: false,
  kenDodges: 0,
  kenMaxDodges: 8,
  isTransformed: false,
  transformKind: 'none',
  dragonFury: 0,
  kitsuneTails: 0,
  controlRoomActive: false,
  isSailing: false,
  boatName: null,
  boatHp: 500,
  boatMaxHp: 500,
  boatSpeedKnots: 0,
  isSwimming: false,
  recallProgress: 0,
  airJumpsLeft: 6,
  cooldowns: {Z: 0, X: 0, C: 0, V: 0, F: 0, DASH: 0, RACE: 0},
  nearbyPrompt: null,
  nearbyNpcId: null,
  nearbyNpcIslandId: null,
  raidActive: false,
  raidWave: 0,
  raidEnemiesLeft: 0,
  seaBeastActive: false,
  seaBeastHp: 0,
  seaBeastMaxHp: 0,
  spawnedFruitAlert: null,
  toastMessage: null,
  toastTone: 'info',
  speedLines: false,
  crosshairMode: false,
  zoomDist: 11,
};

export default function App() {
  const {sdk, isReady} = usePlayground();
  const [exitChat] = useRpc<Record<string, unknown>, void>('ExitChat');
  const isMobile = useIsMobile();
  const sharedInputRef = useRef<InputSnapshot>(createInitialInputSnapshot());
  const touchRef = useRef(createTouchState());
  const showTouchControls = useTouchMode(touchRef);

  // Saved local RPG progress (optional Continue)
  const [savedSlot, setSavedSlot] = useState<PlayerProgress | null>(() =>
    loadSavedProgress(),
  );
  const progressRef = useRef<PlayerProgress>(
    savedSlot ? {...savedSlot} : createDefaultProgress(),
  );
  const commandQueueRef = useRef<GameCommand[]>([]);

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      onAutoStart: () => {
        if (gameStateRef.current.status === 'START') {
          initGame();
        }
      },
    });

  const startLevel = Math.min(initialLevel, getConfig('maxLevel'));
  const startScore = initialScore;
  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const [gameKey, setGameKey] = useState(0);
  const [selectedFaction, setSelectedFaction] = useState<FactionId>(
    progressRef.current.faction,
  );
  const [graphicsPreset, setGraphicsPreset] = useState<GraphicsPreset>('ultra');
  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isRpgMenuOpen, setIsRpgMenuOpen] = useState(false);
  const [rpgTab, setRpgTab] = useState<
    'stats' | 'fruits' | 'gear' | 'auras' | 'codes' | 'settings'
  >('stats');
  const [activeDialog, setActiveDialog] = useState<ActiveDialogData | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [musicMuted, setMusicMuted] = useState(false);
  const [assistOn, setAssistOn] = useState(false);
  const assistOnRef = useRef(assistOn);
  assistOnRef.current = assistOn;

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [, forceUiRefresh] = useState(0);

  useTouchReset(touchRef, gameState.status, showTouchControls, isGameMenuOpen);

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
    }
  }, [gameState.status]);

  useEffect(() => {
    const canHandleBackKey = ['PLAYING', 'PAUSED'].includes(gameState.status);
    (window as CustomWindow).canHandleBackKey = canHandleBackKey;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status]);

  // Esc & M hotkeys
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Escape') {
        if (isHowToPlayOpen) {
          setIsHowToPlayOpen(false);
          return;
        }
        if (activeDialog) {
          setActiveDialog(null);
          return;
        }
        if (isRpgMenuOpen) {
          setIsRpgMenuOpen(false);
          return;
        }
        if (gameStateRef.current.status === 'PLAYING') {
          setIsGameMenuOpen((prev) => !prev);
        } else if (gameStateRef.current.status === 'START') {
          exitChat({}).catch(() => {});
        }
      } else if (
        (e.key === 'm' || e.key === 'M') &&
        gameStateRef.current.status === 'PLAYING' &&
        !isGameMenuOpen &&
        !isHowToPlayOpen
      ) {
        const active = document.activeElement;
        if (active && active.tagName === 'INPUT') return;
        setActiveDialog(null);
        setIsRpgMenuOpen((prev) => !prev);
        gameAudio.playCrispClick();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDialog, exitChat, isHowToPlayOpen, isGameMenuOpen, isRpgMenuOpen]);

  const handleSaveProgress = useCallback(() => {
    saveProgressToStorage(progressRef.current);
    setSavedSlot({...progressRef.current});
  }, []);

  const startRun = useCallback(
    (level: number, score: number) => {
      levelStartScoreRef.current = score;
      prevLevelRef.current = level;
      runWonRef.current = false;
      Object.assign(sharedInputRef.current, createInitialInputSnapshot());
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setIsRpgMenuOpen(false);
      setActiveDialog(null);
      setGameState((prev) => ({
        ...prev,
        status: 'PLAYING',
        level,
        score,
      }));
      setGameKey((prev) => prev + 1);
      if (sdk) {
        sdk.startGame();
      }
    },
    [sdk],
  );

  const initGame = useCallback(() => {
    if (savedSlot) {
      progressRef.current = {...savedSlot};
    } else {
      const def = createDefaultProgress();
      def.faction = selectedFaction;
      progressRef.current = def;
    }
    if (persistenceEnabled && !runWonRef.current) {
      startRun(
        Math.max(gameStateRef.current.level, progressRef.current.level),
        levelStartScoreRef.current,
      );
    } else {
      startRun(progressRef.current.level, 0);
    }
  }, [persistenceEnabled, savedSlot, selectedFaction, startRun]);

  const startNewGame = useCallback(() => {
    const fresh = createDefaultProgress();
    fresh.faction = selectedFaction;
    progressRef.current = fresh;
    saveProgressToStorage(fresh);
    setSavedSlot(fresh);
    setConfirmReset(false);
    startRun(1, 0);
  }, [selectedFaction, startRun]);

  const resetGame = useCallback(() => {
    startNewGame();
  }, [startNewGame]);

  usePlaygroundGameLifecycle(gameState, sdk);

  // Win/Lose SFX stingers
  useEffect(() => {
    if (gameState.status === 'GAME_OVER') gameAudio.playDefeatMotif();
    if (gameState.status === 'VICTORY') gameAudio.playVictoryFanfare();
  }, [gameState.status]);

  // Auto-start when ?autoplay is in URL
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [initGame]);

  const pushCommand = useCallback((cmd: GameCommand) => {
    commandQueueRef.current.push(cmd);
  }, []);

  // Stat allocation helper
  const allocateStat = (
    statKey: keyof PlayerProgress['stats'],
    amount: number,
  ) => {
    const p = progressRef.current;
    const spend = Math.min(amount, p.statPoints, 2550 - p.stats[statKey]);
    if (spend <= 0) {
      gameAudio.playErrorBuzz();
      return;
    }
    p.stats[statKey] += spend;
    p.statPoints -= spend;
    handleSaveProgress();
    gameAudio.playConfirmSelect();
    forceUiRefresh((v) => v + 1);
  };

  const refundStats = (free = false) => {
    const p = progressRef.current;
    if (!free) {
      if (p.fragments < 2500) {
        gameAudio.playErrorBuzz();
        setPromoFeedback('Need 2,500 Awakening Fragments for Stat Refund!');
        return;
      }
      p.fragments -= 2500;
    }
    const spent =
      p.stats.melee -
      1 +
      (p.stats.defense - 1) +
      (p.stats.sword - 1) +
      (p.stats.gun - 1) +
      (p.stats.fruit - 1);
    p.stats = {melee: 1, defense: 1, sword: 1, gun: 1, fruit: 1};
    p.statPoints += spent;
    handleSaveProgress();
    gameAudio.playPowerupChime();
    forceUiRefresh((v) => v + 1);
  };

  const eatFruitFromBag = (fruitId: FruitId) => {
    const p = progressRef.current;
    const idx = p.storedFruits.indexOf(fruitId);
    if (idx === -1) return;
    p.storedFruits.splice(idx, 1);
    p.activeFruit = fruitId;
    if (!p.fruitMastery[fruitId]) p.fruitMastery[fruitId] = 1;
    p.equippedSlot = 3;
    handleSaveProgress();
    gameAudio.playPowerupChime();
    forceUiRefresh((v) => v + 1);
  };

  const redeemPromoCode = () => {
    const code = promoInput.trim().toUpperCase();
    const p = progressRef.current;
    if (!code || !(code in PROMO_CODES)) {
      setPromoFeedback('Invalid code. Try YUVRAJ2026, ONEFRUIT, or SUB2YUVRAJ.');
      gameAudio.playErrorBuzz();
      return;
    }
    if (p.redeemedCodes.includes(code)) {
      setPromoFeedback('Code already redeemed!');
      gameAudio.playErrorBuzz();
      return;
    }
    const reward = PROMO_CODES[code];
    p.redeemedCodes.push(code);
    p.beli += reward.beli;
    p.fragments += reward.fragments;
    p.doubleExpSeconds += reward.doubleExpSeconds;
    if (reward.statReset) {
      refundStats(true);
    } else {
      handleSaveProgress();
    }
    setPromoInput('');
    setPromoFeedback(`Redeemed ${code}: ${reward.label}`);
    gameAudio.playLevelUpStinger();
    forceUiRefresh((v) => v + 1);
  };

  const isMusicPlaying =
    ['PLAYING', 'PAUSED', 'LEVEL_COMPLETE'].includes(gameState.status) &&
    !isGameMenuOpen;

  const isAnyModalOpen =
    isGameMenuOpen || isHowToPlayOpen || isRpgMenuOpen || activeDialog !== null;

  const p = progressRef.current;
  const activeFruitDef = hud.activeFruit ? FRUITS[hud.activeFruit] : null;
  const expPct = Math.min(100, Math.round((hud.exp / Math.max(1, hud.expNeeded)) * 100));
  const hpPct = Math.min(100, Math.round((hud.hp / Math.max(1, hud.maxHp)) * 100));
  const enPct = Math.min(100, Math.round((hud.energy / Math.max(1, hud.maxEnergy)) * 100));

  const dialogIsland = useMemo(
    () => (activeDialog ? getIslandById(activeDialog.islandId) : null),
    [activeDialog],
  );
  const dialogNpc = useMemo(
    () =>
      dialogIsland && activeDialog
        ? dialogIsland.npcs.find((n) => n.id === activeDialog.npcId) ?? null
        : null,
    [activeDialog, dialogIsland],
  );

  return (
    <div className="fixed inset-0 overflow-hidden touch-none flex flex-col bg-slate-950 text-white font-sans select-none">
      <BackgroundMusic
        url={getConfig('backgroundMusicUrl')}
        isPlaying={isMusicPlaying}
        isMuted={musicMuted}
        volume={getConfig('defaultMusicVolume')}
      />

      {/* TOP COMPACT HEADER (<= 56px landscape, max 2 rows portrait, 0px overflow at 360px) */}
      {gameState.status === 'PLAYING' && (
        <header className="w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2 sm:px-3 py-1.5 bg-slate-950/85 border-b border-cyan-500/30 z-20 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 font-black text-[10px] sm:text-xs whitespace-nowrap">
              Lv.{hud.level}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-bold text-[10px] sm:text-xs whitespace-nowrap">
              Sea {hud.sea}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold text-[10px] sm:text-xs whitespace-nowrap">
              ${hud.beli.toLocaleString()}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-fuchsia-500/20 border border-fuchsia-400/40 text-fuchsia-300 font-bold text-[10px] sm:text-xs whitespace-nowrap max-[400px]:hidden">
              ƒ {hud.fragments.toLocaleString()}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-slate-200 font-semibold text-[10px] sm:text-xs whitespace-nowrap max-[400px]:hidden">
              {hud.islandName}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => pushCommand({type: 'RECALL'})}
              className="px-2 py-1 rounded bg-cyan-900/70 hover:bg-cyan-800 border border-cyan-400/40 text-cyan-200 font-bold text-[10px] sm:text-xs whitespace-nowrap">
              Dock {showTouchControls ? '' : '[R]'}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveDialog(null);
                setIsRpgMenuOpen((v) => !v);
                gameAudio.playCrispClick();
              }}
              className="px-2 py-1 rounded bg-amber-600/80 hover:bg-amber-500 border border-amber-300/60 text-white font-bold text-[10px] sm:text-xs whitespace-nowrap">
              RPG {showTouchControls ? '' : '[M]'}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsGameMenuOpen((v) => !v);
                gameAudio.playCrispClick();
              }}
              className="shrink-0 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-500 text-white font-black text-[10px] sm:text-xs whitespace-nowrap flex items-center gap-1">
              <Pause size={12} />
              Menu
            </button>
          </div>
        </header>
      )}

      {/* MAIN 3D VIEWPORT */}
      <div className="flex-1 w-full min-h-0 relative overflow-hidden">
        <Game
          key={gameKey}
          gameState={gameState}
          setGameState={setGameState}
          exitChat={exitChat}
          gameStateRef={gameStateRef}
          externalInputRef={sharedInputRef}
          touchRef={touchRef}
          progressRef={progressRef}
          commandQueueRef={commandQueueRef}
          graphicsPreset={graphicsPreset}
          assistOnRef={assistOnRef}
          isPaused={isAnyModalOpen}
          isMenuOpen={isAnyModalOpen}
          onHudSync={setHud}
          onOpenDialog={(dlg) => setActiveDialog(dlg)}
          onSaveProgress={handleSaveProgress}
        />

        {/* SPEED LINES OVERLAY DURING FLASH STEP / FLIGHT */}
        {gameState.status === 'PLAYING' && hud.speedLines && (
          <div
            className="absolute inset-0 pointer-events-none z-10 opacity-45"
            style={{
              background:
                'radial-gradient(circle at center, transparent 42%, rgba(56,189,248,0.45) 100%)',
            }}
          />
        )}

        {/* CENTER CROSSHAIR RETICLE WHEN CROSSHAIR MODE IS ACTIVE */}
        {gameState.status === 'PLAYING' && hud.crosshairMode && !isAnyModalOpen && (
          <div className="absolute inset-0 pointer-events-none z-20 flex items-center justify-center">
            <div className="relative w-8 h-8 flex items-center justify-center">
              <span className="absolute w-5 h-[2px] bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.9)]" />
              <span className="absolute h-5 w-[2px] bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.9)]" />
              <span className="w-2 h-2 rounded-full border-2 border-amber-300 bg-white/80" />
            </div>
          </div>
        )}

        {/* IN-WORLD HUD PANELS (PLAYING ONLY) */}
        {gameState.status === 'PLAYING' && (
          <>
            {/* Top-Right Island Compass, Zoom Out/In & Active Quest Tracker */}
            <div className="absolute top-2 right-2 z-10 pointer-events-none flex flex-col items-end gap-1.5 max-w-[190px] sm:max-w-[230px]">
              <div className="bg-slate-950/75 backdrop-blur-sm border border-cyan-400/35 rounded-lg px-2 py-1 flex items-center gap-2 shadow">
                <div
                  className="w-6 h-6 rounded-full bg-cyan-950 border border-cyan-400 flex items-center justify-center shrink-0"
                  style={{transform: `rotate(${hud.compassAngleDeg}deg)`}}>
                  <Compass size={14} className="text-amber-300" />
                </div>
                <div className="text-[10px] leading-tight min-w-0">
                  <div className="text-cyan-300 font-bold uppercase">Next Island</div>
                  <div className="text-white font-semibold truncate">
                    {hud.nearestIslandName}
                  </div>
                </div>
              </div>

              {/* Zoom In / Zoom Out System */}
              <div className="pointer-events-auto flex items-center gap-1 bg-slate-950/80 backdrop-blur-sm border border-cyan-400/40 rounded-lg px-1.5 py-0.5 shadow">
                <button
                  type="button"
                  title="Zoom In (+)"
                  onClick={() => pushCommand({type: 'ZOOM_IN'})}
                  className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-cyan-200 flex items-center justify-center">
                  <Plus size={12} />
                </button>
                <span className="text-[10px] font-black text-amber-300 px-1 min-w-[30px] text-center">
                  {hud.zoomDist}m
                </span>
                <button
                  type="button"
                  title="Zoom Out (-)"
                  onClick={() => pushCommand({type: 'ZOOM_OUT'})}
                  className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-cyan-200 flex items-center justify-center">
                  <Minus size={12} />
                </button>
              </div>

              {hud.activeQuest && (
                <div className="bg-slate-950/80 backdrop-blur-sm border border-amber-400/45 rounded-lg px-2 py-1 text-[10px] leading-tight shadow">
                  <div className="font-black text-amber-300">{hud.activeQuest.title}</div>
                  <div className="text-slate-200">
                    {hud.activeQuest.targetName}: {hud.activeQuest.progress} /{' '}
                    {hud.activeQuest.required}
                  </div>
                </div>
              )}

              {hud.seaBeastActive && (
                <div className="bg-rose-950/85 border border-rose-400 rounded-lg px-2 py-1 text-[10px] w-full">
                  <div className="font-black text-rose-300">SEA BEAST</div>
                  <div className="w-full h-1.5 bg-slate-900 rounded overflow-hidden mt-0.5">
                    <div
                      className="h-full bg-rose-500"
                      style={{
                        width: `${Math.round((hud.seaBeastHp / Math.max(1, hud.seaBeastMaxHp)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {hud.raidActive && (
                <div className="bg-indigo-950/85 border border-cyan-400 rounded-lg px-2 py-1 text-[10px]">
                  <div className="font-black text-cyan-300">
                    RAID WAVE {hud.raidWave}/3 ({hud.raidEnemiesLeft} left)
                  </div>
                </div>
              )}
            </div>

            {/* Top-Left Compact Vitality Bars (When Touch Active: top-left safe zone; Desktop: bottom-left) */}
            <div
              className={`absolute z-10 pointer-events-none flex flex-col gap-1 ${
                showTouchControls
                  ? 'top-2 left-2 w-44'
                  : 'bottom-3 left-3 w-60'
              }`}>
              <div className="bg-slate-950/80 backdrop-blur-sm border border-white/15 rounded-lg p-1.5 shadow-lg flex flex-col gap-1">
                {/* HP */}
                <div className="flex items-center justify-between text-[10px] font-bold">
                  <span className="text-emerald-300">HP</span>
                  <span>
                    {hud.hp} / {hud.maxHp}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-lime-400 transition-all"
                    style={{width: `${hpPct}%`}}
                  />
                </div>
                {/* Energy */}
                <div className="flex items-center justify-between text-[10px] font-bold">
                  <span className="text-cyan-300">ENERGY</span>
                  <span>
                    {hud.energy} / {hud.maxEnergy}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-sky-300 transition-all"
                    style={{width: `${enPct}%`}}
                  />
                </div>
                {/* EXP */}
                <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-0.5">
                  <div
                    className="h-full bg-amber-400"
                    style={{width: `${expPct}%`}}
                  />
                </div>
                {!showTouchControls && (
                  <div className="flex items-center justify-between text-[10px] text-slate-300 pt-0.5">
                    <span className="font-bold text-amber-300">
                      {hud.faction === 'corsair' ? 'Bounty' : 'Honor'}:{' '}
                      {hud.bountyOrHonor.toLocaleString()}
                    </span>
                    {hud.isSailing && (
                      <span className="text-cyan-300 font-bold">
                        {hud.boatSpeedKnots} kts
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Aura & Fruit Badges */}
              <div className="flex flex-wrap gap-1 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => pushCommand({type: 'TOGGLE_BUSO'})}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                    hud.busoActive
                      ? 'bg-purple-700/90 border-purple-300 text-white'
                      : 'bg-slate-900/75 border-slate-600 text-slate-300'
                  }`}>
                  Haki {showTouchControls ? '' : '[J]'}
                </button>
                <button
                  type="button"
                  onClick={() => pushCommand({type: 'TOGGLE_KEN'})}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                    hud.kenActive
                      ? 'bg-amber-600/90 border-amber-200 text-white'
                      : 'bg-slate-900/75 border-slate-600 text-slate-300'
                  }`}>
                  Instinct {hud.kenActive ? `(${hud.kenDodges})` : showTouchControls ? '' : '[K]'}
                </button>
                <button
                  type="button"
                  onClick={() => pushCommand({type: 'RACE_BURST'})}
                  className="px-1.5 py-0.5 rounded text-[10px] font-bold border bg-rose-900/80 border-rose-400/60 text-rose-100">
                  Race {hud.cooldowns.RACE > 0 ? `${Math.ceil(hud.cooldowns.RACE)}s` : showTouchControls ? '' : '[T]'}
                </button>
              </div>
            </div>

            {/* Center Prompt / Toast / Recall Progress */}
            <div className="absolute top-14 left-1/2 -translate-x-1/2 z-10 pointer-events-none flex flex-col items-center gap-1.5 max-w-[90vw]">
              {hud.toastMessage && (
                <div
                  className={`px-3 py-1 rounded-full border text-xs font-bold shadow-lg ${
                    hud.toastTone === 'gold'
                      ? 'bg-amber-950/90 border-amber-400 text-amber-200'
                      : hud.toastTone === 'danger'
                        ? 'bg-rose-950/90 border-rose-400 text-rose-200'
                        : hud.toastTone === 'cyan'
                          ? 'bg-cyan-950/90 border-cyan-400 text-cyan-200'
                          : 'bg-slate-900/90 border-slate-500 text-white'
                  }`}>
                  {hud.toastMessage}
                </div>
              )}
              {hud.spawnedFruitAlert && (
                <div className="px-2.5 py-0.5 rounded bg-fuchsia-950/90 border border-fuchsia-400 text-fuchsia-200 text-[10px] font-bold">
                  {hud.spawnedFruitAlert}
                </div>
              )}
              {hud.recallProgress > 0 && (
                <div className="px-3 py-1 rounded bg-cyan-950/90 border border-cyan-400 text-cyan-200 text-xs font-bold">
                  Recalling to Harbor... {Math.round(hud.recallProgress * 100)}%
                </div>
              )}
            </div>

            {/* Interact Floating Action Pill (positioned cleanly near bottom without blocking center) */}
            {hud.nearbyPrompt && (
              <div className="absolute left-1/2 -translate-x-1/2 bottom-16 z-20">
                <button
                  type="button"
                  onClick={() => pushCommand({type: 'INTERACT'})}
                  className="px-3 py-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] shadow-xl border border-white">
                  {hud.nearbyPrompt}
                </button>
              </div>
            )}

            {/* Mini Compact Skill Cards [Z/X/C/V/F] & Hotbar [1-4] at the VERY BOTTOM of the screen */}
            <div
              className="absolute left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-0.5 pointer-events-auto"
              style={{bottom: 'calc(4px + env(safe-area-inset-bottom, 0px))'}}>
              {/* Compact Skill Cards Z X C V F */}
              <div className="flex items-center gap-0.5">
                {(['Z', 'X', 'C', 'V', 'F'] as SkillKey[]).map((sk) => {
                  const cd = hud.cooldowns[sk];
                  const fruitSk = activeFruitDef && hud.equippedSlot === 3 ? activeFruitDef.skills[sk] : null;
                  const locked = fruitSk ? hud.fruitMastery < fruitSk.masteryReq : false;
                  return (
                    <button
                      key={sk}
                      type="button"
                      onClick={() => pushCommand({type: 'SKILL', key: sk})}
                      className={`relative w-7 h-7 sm:w-8 sm:h-8 rounded border flex flex-col items-center justify-center text-[9px] font-black shadow transition ${
                        locked
                          ? 'bg-slate-900/75 border-slate-700 text-slate-500'
                          : cd > 0
                            ? 'bg-slate-900/85 border-cyan-500/40 text-cyan-300'
                            : 'bg-slate-900/80 hover:bg-slate-800 border-amber-400/65 text-white'
                      }`}>
                      <span className="text-amber-300 leading-none">{sk}</span>
                      <span className="text-[7px] leading-none truncate max-w-[26px] text-slate-300 mt-0.5">
                        {fruitSk ? fruitSk.name.split(' ')[0] : sk === 'F' ? 'Dash' : 'Move'}
                      </span>
                      {cd > 0 && (
                        <div className="absolute inset-0 bg-slate-950/80 rounded flex items-center justify-center text-[9px] font-black text-cyan-300">
                          {cd.toFixed(0)}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Compact Weapon / Fruit Hotbar [1-4] */}
              <div className="flex items-center gap-0.5">
                {[
                  {slot: 1 as HotbarSlot, label: FIGHTING_STYLES[p.fightingStyle].name},
                  {slot: 2 as HotbarSlot, label: SWORDS[p.equippedSword].name},
                  {
                    slot: 3 as HotbarSlot,
                    label: activeFruitDef ? `${activeFruitDef.name}` : 'Fruit',
                  },
                  {slot: 4 as HotbarSlot, label: GUNS[p.equippedGun].name},
                ].map((item) => (
                  <button
                    key={item.slot}
                    type="button"
                    onClick={() => pushCommand({type: 'SLOT', slot: item.slot})}
                    className={`px-1.5 py-0.5 rounded border text-[9px] font-bold whitespace-nowrap transition ${
                      hud.equippedSlot === item.slot
                        ? 'bg-amber-500 text-slate-950 border-white shadow'
                        : 'bg-slate-900/80 text-slate-200 border-slate-600 hover:bg-slate-800'
                    }`}>
                    {showTouchControls ? '' : `[${item.slot}] `}
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* VERY DOWN RIGHT BOTTOM CROSSHAIR TOGGLE BUTTON (3P <-> Cross) */}
            <button
              type="button"
              title={
                hud.crosshairMode
                  ? 'Crosshair Aim ON (Tap to return to 3P)'
                  : '3rd-Person View (Tap for Crosshair Aim)'
              }
              onClick={() => pushCommand({type: 'TOGGLE_CROSSHAIR'})}
              className={`absolute right-2 z-30 w-10 h-10 rounded-full border-2 flex items-center justify-center font-black text-[11px] shadow-lg transition pointer-events-auto ${
                hud.crosshairMode
                  ? 'bg-rose-600/95 border-amber-300 text-white shadow-[0_0_12px_rgba(225,29,72,0.7)]'
                  : 'bg-slate-900/90 hover:bg-slate-800 border-cyan-400/75 text-cyan-200'
              }`}
              style={{bottom: 'calc(6px + env(safe-area-inset-bottom, 0px))'}}>
              {hud.crosshairMode ? <Crosshair size={18} /> : '3P'}
            </button>
          </>
        )}

        {/* MOBILE TWO-THUMB TOUCH CONTROLS (Compact at bottom corners, outside Canvas) */}
        {showTouchControls && gameState.status === 'PLAYING' && !isAnyModalOpen && (
          <div className="absolute inset-0 z-30 pointer-events-none">
            <FloatingStick
              touch={touchRef}
              radius={getConfig('stickRadiusPx')}
              axis="xy"
              className="left-8 w-[124px] h-[124px]"
              style={{bottom: 'calc(56px + env(safe-area-inset-bottom, 0px))'}}
            />
            <div
              className="absolute right-8 flex items-end gap-2"
              style={{bottom: 'calc(56px + env(safe-area-inset-bottom, 0px))'}}>
              <TapButton
                touch={touchRef}
                name="dash"
                className="w-11 h-11 rounded-full border-2 border-cyan-200 bg-cyan-600/80 text-white text-[10px] font-black shrink-0 flex items-center justify-center">
                DASH
              </TapButton>
              <TapButton
                touch={touchRef}
                name="jump"
                className="w-11 h-11 rounded-full border-2 border-amber-200 bg-amber-500/80 text-slate-950 text-[10px] font-black shrink-0 flex items-center justify-center">
                JUMP
              </TapButton>
              <TapButton
                touch={touchRef}
                name="attack"
                className="w-[52px] h-[52px] rounded-full border-2 border-rose-200 bg-rose-600/85 text-white text-[11px] font-black shrink-0 flex items-center justify-center">
                ATK
              </TapButton>
            </div>
          </div>
        )}
      </div>

      {/* TITLE SCREEN OVERLAY (Live 3D Panoramic Ocean Behind) */}
      {gameState.status === 'START' && !autoStartPending && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-950/90 backdrop-blur-md border-2 border-amber-400/60 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <div className="flex flex-col items-center text-center">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-full bg-gradient-to-br from-fuchsia-500 via-amber-400 to-rose-500 border-2 border-white flex items-center justify-center shadow [@media(max-height:450px)]:hidden">
                  <Sparkles size={16} className="text-white" />
                </span>
                <h1 className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black tracking-wide bg-gradient-to-r from-amber-300 via-yellow-200 to-rose-400 bg-clip-text text-transparent">
                  AETHER SEAS
                </h1>
              </div>
              <p className="text-xs text-cyan-300 font-bold tracking-widest uppercase [@media(max-height:450px)]:hidden">
                Three-Sea Anime Ocean Action RPG
              </p>
            </div>

            {/* Primary Play / Continue CTAs ALWAYS above secondary panels */}
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              {savedSlot ? (
                <button
                  onClick={initGame}
                  autoFocus
                  data-testid="start-button"
                  className="w-full min-h-[48px] bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm hover:brightness-110 transition flex items-center justify-center gap-2 shadow-lg">
                  <Play size={20} />
                  CONTINUE (Lv.{savedSlot.level} · Sea {savedSlot.sea})
                </button>
              ) : (
                <button
                  onClick={initGame}
                  autoFocus
                  data-testid="start-button"
                  className="w-full min-h-[48px] bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm hover:brightness-110 transition flex items-center justify-center gap-2 shadow-lg">
                  <Play size={20} />
                  SET SAIL
                </button>
              )}

              {savedSlot && (
                <button
                  type="button"
                  onClick={() => (confirmReset ? startNewGame() : setConfirmReset(true))}
                  className="w-full min-h-[48px] bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white px-4 py-2 rounded-xl font-bold text-sm transition">
                  {confirmReset ? 'CONFIRM NEW GAME?' : 'NEW GAME (RESET)'}
                </button>
              )}
            </div>

            {/* Faction Selector */}
            <div className="w-full grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedFaction('corsair');
                  gameAudio.playCrispClick();
                }}
                className={`p-2 rounded-xl border-2 text-left transition ${
                  selectedFaction === 'corsair'
                    ? 'bg-rose-950/90 border-amber-400 text-white'
                    : 'bg-slate-900/70 border-slate-700 text-slate-300'
                }`}>
                <div className="flex items-center gap-1.5 font-black text-xs text-rose-300">
                  <Swords size={14} /> CORSAIRS
                </div>
                <div className="text-[10px] text-slate-300 mt-0.5 line-clamp-2">
                  Bounty · +5% Melee/Fruit vs Wardens
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedFaction('warden');
                  gameAudio.playCrispClick();
                }}
                className={`p-2 rounded-xl border-2 text-left transition ${
                  selectedFaction === 'warden'
                    ? 'bg-blue-950/90 border-cyan-400 text-white'
                    : 'bg-slate-900/70 border-slate-700 text-slate-300'
                }`}>
                <div className="flex items-center gap-1.5 font-black text-xs text-cyan-300">
                  <Anchor size={14} /> SEA WARDENS
                </div>
                <div className="text-[10px] text-slate-300 mt-0.5 line-clamp-2">
                  Honor · +10% Boat Speed & -15% Cost
                </div>
              </button>
            </div>

            {/* Graphics Mode Switcher & How to Play */}
            <div className="w-full grid grid-cols-3 gap-1.5">
              {(['ultra', 'balanced', 'mobile'] as GraphicsPreset[]).map((gp) => (
                <button
                  key={gp}
                  type="button"
                  onClick={() => setGraphicsPreset(gp)}
                  className={`py-1.5 px-2 rounded-lg border text-[10px] font-bold uppercase ${
                    graphicsPreset === gp
                      ? 'bg-cyan-500 text-slate-950 border-white'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}>
                  {gp === 'ultra' ? 'Ultra HD' : gp === 'balanced' ? 'Balanced' : 'Smooth 60'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setIsHowToPlayOpen(true)}
              className="w-full min-h-[40px] bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-xl text-xs font-bold text-slate-200 flex items-center justify-center gap-1.5">
              <Info size={14} /> Controls & Guide
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* PAUSE / GAME MENU OVERLAY */}
      {isGameMenuOpen && !isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-slate-950 border-2 border-cyan-500/60 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2 className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black text-amber-300">
              GAME MENU
            </h2>

            {/* ONLY Resume is full-width */}
            <button
              type="button"
              autoFocus
              onClick={() => setIsGameMenuOpen(false)}
              className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl text-base sm:text-lg [@media(max-height:450px)]:text-sm flex items-center justify-center gap-2">
              <Play size={18} /> RESUME
            </button>

            <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsGameMenuOpen(false);
                  startRun(gameStateRef.current.level, levelStartScoreRef.current);
                }}
                className="min-h-[48px] px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl font-bold text-xs sm:text-sm text-white flex items-center justify-center gap-1.5">
                <RotateCw size={15} /> Try Level Again
              </button>
              <button
                type="button"
                onClick={() => {
                  handleSaveProgress();
                  setIsGameMenuOpen(false);
                  setIsHowToPlayOpen(false);
                  setIsRpgMenuOpen(false);
                  setGameState((prev) => ({...prev, status: 'START'}));
                }}
                className="min-h-[48px] px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl font-bold text-xs sm:text-sm text-rose-300">
                Quit to Menu
              </button>

              <button
                type="button"
                onClick={() => {
                  const muted = gameAudio.toggleMute();
                  setSfxMuted(muted);
                }}
                className="min-h-[48px] px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl font-bold text-xs sm:text-sm text-white flex items-center justify-center gap-1.5">
                {sfxMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                SFX: {sfxMuted ? 'Off' : 'On'}
              </button>
              <button
                type="button"
                onClick={() => setMusicMuted((m) => !m)}
                className="min-h-[48px] px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl font-bold text-xs sm:text-sm text-white flex items-center justify-center gap-1.5">
                {musicMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                Music: {musicMuted ? 'Off' : 'On'}
              </button>

              <button
                type="button"
                onClick={() => setAssistOn((a) => !a)}
                className="min-h-[48px] px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl font-bold text-xs sm:text-sm text-cyan-200 flex items-center justify-center gap-1.5">
                <Shield size={15} />
                Assist: {assistOn ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => setIsHowToPlayOpen(true)}
                className="min-h-[48px] px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-xl font-bold text-xs sm:text-sm text-amber-200 flex items-center justify-center gap-1.5">
                <Gamepad size={15} /> How to Play
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* HOW TO PLAY OVERLAY */}
      {isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={60}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col bg-slate-950 border-2 border-amber-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 shadow-2xl">
            <h2 className="text-2xl font-black text-amber-300 text-center">
              HOW TO PLAY
            </h2>
            <div className="text-xs text-slate-200 space-y-2 bg-slate-900 p-3 rounded-xl border border-slate-700">
              <p>
                <strong className="text-cyan-300">Move & Sail:</strong>{' '}
                {isMobile ? 'Left Thumbstick' : 'WASD / Arrow Keys'} moves on land or steers boats.
              </p>
              <p>
                <strong className="text-cyan-300">Camera:</strong> Drag screen (or Right-Click Drag) + Scroll Wheel to zoom. Left Alt toggles Shift-Lock.
              </p>
              <p>
                <strong className="text-cyan-300">Combat:</strong> Left Click / ATK for 4-hit combos. Keys [1-4] switch Style, Sword, One Fruit & Gun. Keys [Z/X/C/V/F] unleash special skills & flight!
              </p>
              <p>
                <strong className="text-cyan-300">Mobility & Auras:</strong> Spacebar jumps (6x Air Geppo at Lv.10+), Shift/Q performs Flash Step, [J] Enhancement Haki, [K] Observation Instinct, [T] Race Burst, [E] Interact/Board Boats, [R] Safe Dock Recall, [M] RPG Menu.
              </p>
            </div>
            <button
              type="button"
              autoFocus
              onClick={() => setIsHowToPlayOpen(false)}
              className="w-full min-h-[48px] bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl text-sm">
              CLOSE / BACK
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* FULL RPG MENU (M KEY / RPG BUTTON) */}
      {isRpgMenuOpen && gameState.status === 'PLAYING' && (
        <MenuOverlay tone="neutral" zIndex={45}>
          <div className="w-full max-w-lg max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col bg-slate-950 border-2 border-amber-400/80 rounded-2xl p-4 gap-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-black text-amber-300 flex items-center gap-2">
                <Trophy size={18} /> CORSAIR / WARDEN RPG MENU
              </h2>
              <button
                type="button"
                onClick={() => setIsRpgMenuOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold text-xs">
                Close
              </button>
            </div>

            {/* Tabs */}
            <div className="flex flex-wrap gap-1">
              {(
                [
                  {id: 'stats', label: 'Stats'},
                  {id: 'fruits', label: 'Fruits'},
                  {id: 'gear', label: 'Gear'},
                  {id: 'auras', label: 'Auras'},
                  {id: 'codes', label: 'Codes'},
                  {id: 'settings', label: 'Graphics'},
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRpgTab(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                    rpgTab === tab.id
                      ? 'bg-amber-400 text-slate-950 border-white'
                      : 'bg-slate-900 text-slate-300 border-slate-700'
                  }`}>
                  {tab.label}
                </button>
              ))}
            </div>

            {/* STATS TAB */}
            {rpgTab === 'stats' && (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between bg-slate-900 p-2 rounded-lg border border-slate-700">
                  <span className="font-bold text-amber-300">
                    Available Stat Points: {p.statPoints}
                  </span>
                  <button
                    type="button"
                    onClick={() => refundStats(false)}
                    className="px-2 py-1 rounded bg-fuchsia-700 hover:bg-fuchsia-600 text-white font-bold text-[11px]">
                    Refund (ƒ 2,500)
                  </button>
                </div>
                {(
                  [
                    {key: 'melee', label: 'Melee (Energy & Style)'},
                    {key: 'defense', label: 'Defense (Max Health)'},
                    {key: 'sword', label: 'Sword (Blade Damage)'},
                    {key: 'gun', label: 'Gun (Ranged Damage)'},
                    {key: 'fruit', label: 'One Fruit (Power)'},
                  ] as const
                ).map((st) => (
                  <div
                    key={st.key}
                    className="flex items-center justify-between bg-slate-900 p-2 rounded-lg border border-slate-800">
                    <div>
                      <div className="font-bold text-white">{st.label}</div>
                      <div className="text-cyan-300 font-black">
                        Lv. {p.stats[st.key]} / 2550
                      </div>
                    </div>
                    <div className="flex gap-1">
                      {[1, 10, 100].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => allocateStat(st.key, amt)}
                          className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px]">
                          +{amt}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* FRUITS TAB */}
            {rpgTab === 'fruits' && (
              <div className="space-y-2 text-xs">
                <div className="bg-slate-900 p-2 rounded-lg border border-slate-700">
                  <div className="font-bold text-cyan-300">
                    Active Fruit:{' '}
                    {p.activeFruit ? FRUITS[p.activeFruit].name : 'None'}
                    {p.activeFruit && p.awakenedFruits.includes(p.activeFruit)
                      ? ' (AWAKENED V2)'
                      : ''}
                  </div>
                  <div className="text-slate-300 mt-1">
                    Stored Fruits in Bag ({p.storedFruits.length}):
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {p.storedFruits.length === 0 && (
                      <span className="text-slate-500">
                        Roll at Fruit Gacha or find glowing fruits under island trees!
                      </span>
                    )}
                    {p.storedFruits.map((fid, idx) => (
                      <button
                        key={`${fid}_${idx}`}
                        type="button"
                        onClick={() => eatFruitFromBag(fid)}
                        className="px-2 py-1 rounded bg-fuchsia-700 hover:bg-fuchsia-600 text-white font-bold text-[11px]">
                        Eat {FRUITS[fid].name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto">
                  {FRUIT_LIST.map((f) => {
                    const mas = Math.floor(p.fruitMastery[f.id] ?? 0);
                    return (
                      <div
                        key={f.id}
                        className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                        <div className="font-black" style={{color: f.color}}>
                          {f.name} ({f.rarity})
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {f.category} · Mastery: {mas}/300
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* GEAR & RACE TAB */}
            {rpgTab === 'gear' && (
              <div className="space-y-2 text-xs">
                <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                  <div className="font-bold text-amber-300">
                    Race: {RACES[p.race].name} — {RACES[p.race].perk}
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {(Object.keys(RACES) as Array<keyof typeof RACES>).map((rk) => (
                      <button
                        key={rk}
                        type="button"
                        onClick={() => {
                          if (p.race === rk) return;
                          if (p.fragments >= 500 || p.beli >= 15000) {
                            if (p.fragments >= 500) p.fragments -= 500;
                            else p.beli -= 15000;
                            p.race = rk;
                            handleSaveProgress();
                            forceUiRefresh((v) => v + 1);
                            gameAudio.playPowerupChime();
                          } else {
                            gameAudio.playErrorBuzz();
                          }
                        }}
                        className={`px-2 py-1 rounded text-[10px] font-bold border ${
                          p.race === rk
                            ? 'bg-amber-400 text-slate-950 border-white'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}>
                        {RACES[rk].name}
                      </button>
                    ))}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1">
                    Switch race for $15,000 Beli or ƒ 500 Fragments.
                  </div>
                </div>

                <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                  <div className="font-bold text-cyan-300 mb-1">
                    Unlocked Fighting Styles
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {p.unlockedStyles.map((sid) => (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => {
                          p.fightingStyle = sid;
                          p.equippedSlot = 1;
                          handleSaveProgress();
                          forceUiRefresh((v) => v + 1);
                        }}
                        className={`px-2 py-1 rounded text-[11px] font-bold ${
                          p.fightingStyle === sid
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-800 text-white'
                        }`}>
                        {FIGHTING_STYLES[sid].name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                  <div className="font-bold text-cyan-300 mb-1">Unlocked Swords</div>
                  <div className="flex flex-wrap gap-1">
                    {p.unlockedSwords.map((sw) => (
                      <button
                        key={sw}
                        type="button"
                        onClick={() => {
                          p.equippedSword = sw;
                          p.equippedSlot = 2;
                          handleSaveProgress();
                          forceUiRefresh((v) => v + 1);
                        }}
                        className={`px-2 py-1 rounded text-[11px] font-bold ${
                          p.equippedSword === sw
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-800 text-white'
                        }`}>
                        {SWORDS[sw].name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                  <div className="font-bold text-cyan-300 mb-1">Unlocked Guns</div>
                  <div className="flex flex-wrap gap-1">
                    {p.unlockedGuns.map((gn) => (
                      <button
                        key={gn}
                        type="button"
                        onClick={() => {
                          p.equippedGun = gn;
                          p.equippedSlot = 4;
                          handleSaveProgress();
                          forceUiRefresh((v) => v + 1);
                        }}
                        className={`px-2 py-1 rounded text-[11px] font-bold ${
                          p.equippedGun === gn
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-800 text-white'
                        }`}>
                        {GUNS[gn].name}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* AURAS TAB */}
            {rpgTab === 'auras' && (
              <div className="space-y-2 text-xs">
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="font-bold text-purple-300">
                    Enhancement / Buso Haki (Stage {p.busoStage}/5)
                  </div>
                  <div className="text-slate-300">
                    Status: {p.unlockedBusoHaki ? 'Unlocked' : 'Locked (Buy on Frozen Glacier)'}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="font-bold text-amber-300">
                    Observation / Ken Haki (8 Instinct Dodges)
                  </div>
                  <div className="text-slate-300">
                    Status: {p.unlockedKenHaki ? 'Unlocked' : 'Locked (Buy in Skylands)'}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="font-bold text-cyan-300">
                    Air Geppo & Flash Step Mobility
                  </div>
                  <div className="text-slate-300">
                    Air Jump: {p.unlockedAirJump ? 'Unlocked (6x Mid-Air)' : 'Unlocks Lv.10 or Teacher'} · Flash Step:{' '}
                    {p.unlockedFlashStep ? 'Unlocked' : 'Unlocks Lv.5 or Teacher'}
                  </div>
                </div>
              </div>
            )}

            {/* PROMO CODES TAB */}
            {rpgTab === 'codes' && (
              <div className="space-y-2 text-xs">
                <div className="text-slate-300">
                  Enter promo code (try: <strong className="text-amber-300">YUVRAJ2026</strong>,{' '}
                  <strong className="text-amber-300">ONEFRUIT</strong>,{' '}
                  <strong className="text-amber-300">SUB2YUVRAJ</strong>):
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder="ENTER CODE"
                    className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-600 text-white font-bold uppercase"
                  />
                  <button
                    type="button"
                    onClick={redeemPromoCode}
                    className="px-4 py-2 rounded-lg bg-amber-400 text-slate-950 font-black">
                    Redeem
                  </button>
                </div>
                {promoFeedback && (
                  <div className="text-cyan-300 font-bold">{promoFeedback}</div>
                )}
              </div>
            )}

            {/* GRAPHICS SETTINGS TAB */}
            {rpgTab === 'settings' && (
              <div className="space-y-2 text-xs">
                <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                  <Settings size={14} /> Graphics Quality Preset
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['ultra', 'balanced', 'mobile'] as GraphicsPreset[]).map((gp) => (
                    <button
                      key={gp}
                      type="button"
                      onClick={() => setGraphicsPreset(gp)}
                      className={`py-2 px-2 rounded-lg border font-bold uppercase ${
                        graphicsPreset === gp
                          ? 'bg-cyan-500 text-slate-950 border-white'
                          : 'bg-slate-900 text-slate-300 border-slate-700'
                      }`}>
                      {gp === 'ultra' ? 'Ultra HD' : gp === 'balanced' ? 'Balanced' : 'Smooth 60'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </MenuOverlay>
      )}

      {/* NPC INTERACTION DIALOG */}
      {activeDialog && dialogIsland && gameState.status === 'PLAYING' && (
        <MenuOverlay tone="neutral" zIndex={50}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col bg-slate-950 border-2 border-cyan-400 rounded-2xl p-4 gap-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-amber-300">{activeDialog.name}</h3>
              <button
                type="button"
                onClick={() => setActiveDialog(null)}
                className="px-2.5 py-1 rounded bg-slate-800 text-slate-200 text-xs font-bold">
                Close
              </button>
            </div>

            {activeDialog.role === 'quest' && (
              <div className="space-y-2 text-xs">
                <p className="text-slate-300">
                  Select a mission on {dialogIsland.name}:
                </p>
                {dialogIsland.quests.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      pushCommand({
                        type: 'ACCEPT_QUEST',
                        islandId: dialogIsland.id,
                        questId: q.id,
                      });
                      setActiveDialog(null);
                    }}
                    className="w-full p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-400/50 text-left">
                    <div className="font-black text-amber-300">
                      {q.title} (Rec. Lv.{q.minLevel})
                    </div>
                    <div className="text-slate-300">
                      Defeat {q.targetCount}x {q.targetName} → +{q.rewardExp.toLocaleString()} EXP & $
                      {q.rewardBeli.toLocaleString()} Beli
                    </div>
                  </button>
                ))}
              </div>
            )}

            {activeDialog.role === 'boat' && (
              <div className="space-y-2 text-xs">
                <p className="text-slate-300">
                  Harbor Boat Dealer (Your Beli: ${p.beli.toLocaleString()}):
                </p>
                {(Object.keys(BOATS) as BoatId[]).map((bid) => {
                  const b = BOATS[bid];
                  const cost =
                    p.faction === 'warden' ? Math.floor(b.costBeli * 0.85) : b.costBeli;
                  return (
                    <button
                      key={bid}
                      type="button"
                      onClick={() => {
                        if (p.beli < cost) {
                          gameAudio.playErrorBuzz();
                          return;
                        }
                        p.beli -= cost;
                        handleSaveProgress();
                        pushCommand({
                          type: 'SPAWN_BOAT',
                          boatId: bid,
                          islandId: dialogIsland.id,
                        });
                        setActiveDialog(null);
                      }}
                      className="w-full p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-cyan-400/40 flex items-center justify-between">
                      <div className="text-left">
                        <div className="font-bold text-white">
                          {p.faction === 'warden' ? b.wardenName : b.name}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {b.speed} kts · {b.maxHp} HP {b.cannons ? '· Cannons' : ''}
                        </div>
                      </div>
                      <span className="font-black text-emerald-300">
                        {cost === 0 ? 'FREE' : `$${cost.toLocaleString()}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {activeDialog.role === 'fruit_gacha' && (
              <div className="space-y-3 text-xs">
                <p className="text-slate-200">
                  Roll a random mysterious One Fruit! Cost scales with level: $
                  {(25000 + p.level * 150).toLocaleString()} Beli (First roll Starter Discount: $250 Beli if you have no fruit!).
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const gachaCost =
                      !p.activeFruit && p.storedFruits.length === 0
                        ? 250
                        : 25000 + p.level * 150;
                    if (p.beli < gachaCost) {
                      gameAudio.playErrorBuzz();
                      return;
                    }
                    p.beli -= gachaCost;
                    const rolled =
                      FRUIT_LIST[Math.floor(Math.random() * FRUIT_LIST.length)];
                    p.storedFruits.push(rolled.id);
                    handleSaveProgress();
                    gameAudio.playLevelUpStinger();
                    setRpgTab('fruits');
                    setActiveDialog(null);
                    setIsRpgMenuOpen(true);
                  }}
                  className="w-full min-h-[48px] bg-gradient-to-r from-fuchsia-600 to-amber-500 text-white font-black rounded-xl">
                  ROLL ONE FRUIT ($
                  {(!p.activeFruit && p.storedFruits.length === 0
                    ? 250
                    : 25000 + p.level * 150
                  ).toLocaleString()}
                  )
                </button>
              </div>
            )}

            {activeDialog.role === 'home_spawn' && (
              <div className="space-y-2 text-xs">
                <p className="text-slate-300">
                  Set {dialogIsland.name} as your permanent Home Respawn point?
                </p>
                <button
                  type="button"
                  onClick={() => {
                    p.homeIslandId = dialogIsland.id;
                    handleSaveProgress();
                    gameAudio.playConfirmSelect();
                    setActiveDialog(null);
                  }}
                  className="w-full min-h-[48px] bg-emerald-500 text-slate-950 font-black rounded-xl">
                  SET HOME POINT HERE
                </button>
              </div>
            )}

            {activeDialog.role === 'ability_teacher' && (
              <div className="space-y-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    if (p.beli >= 10000 && !p.unlockedAirJump) {
                      p.beli -= 10000;
                      p.unlockedAirJump = true;
                      handleSaveProgress();
                      gameAudio.playPowerupChime();
                    }
                  }}
                  className="w-full p-2.5 rounded-xl bg-slate-900 border border-cyan-400/50 text-left font-bold">
                  Air Jump / Sky Geppo ($10,000) —{' '}
                  {p.unlockedAirJump ? 'OWNED' : 'BUY'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (p.beli >= 25000 && !p.unlockedBusoHaki) {
                      p.beli -= 25000;
                      p.unlockedBusoHaki = true;
                      p.busoActive = true;
                      handleSaveProgress();
                      gameAudio.playPowerupChime();
                    }
                  }}
                  className="w-full p-2.5 rounded-xl bg-slate-900 border border-purple-400/50 text-left font-bold">
                  Enhancement / Buso Haki ($25,000) —{' '}
                  {p.unlockedBusoHaki ? 'OWNED' : 'BUY'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (p.beli >= 100000 && !p.unlockedFlashStep) {
                      p.beli -= 100000;
                      p.unlockedFlashStep = true;
                      handleSaveProgress();
                      gameAudio.playPowerupChime();
                    }
                  }}
                  className="w-full p-2.5 rounded-xl bg-slate-900 border border-amber-400/50 text-left font-bold">
                  Flash Step / Soru ($100,000) —{' '}
                  {p.unlockedFlashStep ? 'OWNED' : 'BUY'}
                </button>
              </div>
            )}

            {activeDialog.role === 'instinct_teacher' && (
              <div className="space-y-2 text-xs">
                <p className="text-slate-300">
                  Learn Observation Haki (8 Instinct Dodges + Chest/Enemy Vision) for $75,000 Beli?
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (p.beli >= 75000 || p.unlockedKenHaki) {
                      if (!p.unlockedKenHaki) p.beli -= 75000;
                      p.unlockedKenHaki = true;
                      p.kenActive = true;
                      handleSaveProgress();
                      gameAudio.playPowerupChime();
                      setActiveDialog(null);
                    } else {
                      gameAudio.playErrorBuzz();
                    }
                  }}
                  className="w-full min-h-[48px] bg-amber-400 text-slate-950 font-black rounded-xl">
                  {p.unlockedKenHaki ? 'ALREADY LEARNED' : 'LEARN INSTINCT ($75,000)'}
                </button>
              </div>
            )}

            {(activeDialog.role === 'style_teacher' ||
              activeDialog.role === 'sword_dealer' ||
              activeDialog.role === 'gun_dealer') &&
              dialogNpc && (
                <div className="space-y-2 text-xs">
                  {dialogNpc.shopStyle && (
                    <button
                      type="button"
                      onClick={() => {
                        const st = FIGHTING_STYLES[dialogNpc.shopStyle!];
                        if (
                          p.beli >= st.costBeli &&
                          p.fragments >= st.costFragments
                        ) {
                          p.beli -= st.costBeli;
                          p.fragments -= st.costFragments;
                          if (!p.unlockedStyles.includes(dialogNpc.shopStyle!)) {
                            p.unlockedStyles.push(dialogNpc.shopStyle!);
                          }
                          p.fightingStyle = dialogNpc.shopStyle!;
                          p.equippedSlot = 1;
                          handleSaveProgress();
                          gameAudio.playPowerupChime();
                          setActiveDialog(null);
                        } else {
                          gameAudio.playErrorBuzz();
                        }
                      }}
                      className="w-full min-h-[48px] p-3 rounded-xl bg-amber-500 text-slate-950 font-black">
                      Learn {FIGHTING_STYLES[dialogNpc.shopStyle].name} ($
                      {FIGHTING_STYLES[dialogNpc.shopStyle].costBeli.toLocaleString()}{' '}
                      / ƒ {FIGHTING_STYLES[dialogNpc.shopStyle].costFragments})
                    </button>
                  )}
                  {dialogNpc.shopSword && (
                    <button
                      type="button"
                      onClick={() => {
                        const sw = SWORDS[dialogNpc.shopSword!];
                        if (p.beli >= sw.costBeli) {
                          p.beli -= sw.costBeli;
                          if (!p.unlockedSwords.includes(dialogNpc.shopSword!)) {
                            p.unlockedSwords.push(dialogNpc.shopSword!);
                          }
                          p.equippedSword = dialogNpc.shopSword!;
                          p.equippedSlot = 2;
                          handleSaveProgress();
                          gameAudio.playPowerupChime();
                          setActiveDialog(null);
                        } else {
                          gameAudio.playErrorBuzz();
                        }
                      }}
                      className="w-full min-h-[48px] p-3 rounded-xl bg-cyan-400 text-slate-950 font-black">
                      Buy {SWORDS[dialogNpc.shopSword].name} ($
                      {SWORDS[dialogNpc.shopSword].costBeli.toLocaleString()})
                    </button>
                  )}
                  {dialogNpc.shopGun && (
                    <button
                      type="button"
                      onClick={() => {
                        const gn = GUNS[dialogNpc.shopGun!];
                        if (
                          p.beli >= gn.costBeli &&
                          p.fragments >= gn.costFragments
                        ) {
                          p.beli -= gn.costBeli;
                          p.fragments -= gn.costFragments;
                          if (!p.unlockedGuns.includes(dialogNpc.shopGun!)) {
                            p.unlockedGuns.push(dialogNpc.shopGun!);
                          }
                          p.equippedGun = dialogNpc.shopGun!;
                          p.equippedSlot = 4;
                          handleSaveProgress();
                          gameAudio.playPowerupChime();
                          setActiveDialog(null);
                        } else {
                          gameAudio.playErrorBuzz();
                        }
                      }}
                      className="w-full min-h-[48px] p-3 rounded-xl bg-indigo-400 text-slate-950 font-black">
                      Buy {GUNS[dialogNpc.shopGun].name} ($
                      {GUNS[dialogNpc.shopGun].costBeli.toLocaleString()} / ƒ{' '}
                      {GUNS[dialogNpc.shopGun].costFragments})
                    </button>
                  )}
                </div>
              )}

            {activeDialog.role === 'tailor' && (
              <div className="space-y-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    if (p.beli >= 25000) {
                      p.beli -= 25000;
                      if (!p.accessories.includes('Shark Necklace')) {
                        p.accessories.push('Shark Necklace');
                      }
                      p.equippedAccessory = 'Shark Necklace';
                      handleSaveProgress();
                      gameAudio.playPowerupChime();
                      setActiveDialog(null);
                    } else {
                      gameAudio.playErrorBuzz();
                    }
                  }}
                  className="w-full min-h-[48px] bg-amber-400 text-slate-950 font-black rounded-xl">
                  Buy Shark Necklace ($25,000 — Zero Water Drain!)
                </button>
              </div>
            )}

            {activeDialog.role === 'raid_scientist' && (
              <div className="space-y-2 text-xs">
                <p className="text-slate-300">
                  Start an Awakening Raid ($50,000 Beli) to earn 1,000 Fragments and awaken V2 skills!
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['flame', 'ice', 'light', 'magma', 'buddha', 'rumble', 'dough'] as FruitId[]).map(
                    (rf) => (
                      <button
                        key={rf}
                        type="button"
                        onClick={() => {
                          if (p.beli < 50000) {
                            gameAudio.playErrorBuzz();
                            return;
                          }
                          p.beli -= 50000;
                          handleSaveProgress();
                          pushCommand({type: 'START_RAID', fruitId: rf});
                          setActiveDialog(null);
                        }}
                        className="py-2 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-400/50 font-bold text-cyan-200">
                        {FRUITS[rf].name} Raid
                      </button>
                    ),
                  )}
                </div>
              </div>
            )}

            {activeDialog.role === 'sea_gate' && (
              <div className="space-y-2 text-xs">
                <p className="text-slate-300">
                  Sea Gate Navigator: Sea 2 unlocks at Lv. 700, Sea 3 unlocks at Lv. 1,500.
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {([1, 2, 3] as const).map((targetSea) => {
                    const req = targetSea === 3 ? 1500 : targetSea === 2 ? 700 : 1;
                    const unlocked = p.level >= req;
                    return (
                      <button
                        key={targetSea}
                        type="button"
                        onClick={() => {
                          if (!unlocked) {
                            gameAudio.playErrorBuzz();
                            return;
                          }
                          pushCommand({type: 'TRAVEL_SEA', targetSea});
                          setActiveDialog(null);
                        }}
                        className={`py-2.5 rounded-xl font-black border ${
                          unlocked
                            ? 'bg-amber-400 text-slate-950 border-white'
                            : 'bg-slate-900 text-slate-500 border-slate-700'
                        }`}>
                        Sea {targetSea} (Lv.{req}+)
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </MenuOverlay>
      )}

      {/* GAME OVER & VICTORY OVERLAYS */}
      {gameState.status === 'GAME_OVER' && (
        <Overlay
          title="DEFEATED AT SEA"
          description={`Level ${p.level} · Score ${gameState.score.toLocaleString()}`}
          actionLabel="RESPAWN AT DOCK"
          onAction={initGame}
          icon={<RotateCw size={22} />}
          tone="danger"
        />
      )}

      {gameState.status === 'VICTORY' && (
        <Overlay
          title="SUPREME SEA CONQUEROR"
          description={`Defeated Abyssal Sovereign! Level ${p.level} · Score ${gameState.score.toLocaleString()}`}
          actionLabel="NEW ADVENTURE"
          onAction={resetGame}
          icon={<Trophy size={22} />}
          tone="victory"
        />
      )}
    </div>
  );
}
