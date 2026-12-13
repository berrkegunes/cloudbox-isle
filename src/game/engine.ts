import { ToyAudio } from './audio';
import {
  EXPANSION_WINGS,
  GRID_DIM,
  ITEMS,
  ORDERS,
  STARTER_TILES,
  SYNERGY_MAP,
  matchSynergyPair,
} from './data';
import { SpriteMap } from './sprites';
import {
  ActiveSynergy,
  BoardPiece,
  ItemId,
  Lang,
  OrderDef,
  SaveState,
  SynergyDef,
  SynergyId,
  TimeOfDay,
  TraySlot,
  Villager,
} from './types';

const SAVE_KEY = 'cloudbox_isle_save_v2';

interface CloudPuff {
  x: number;
  y: number;
  scale: number;
  speed: number;
  layer: 'back' | 'front';
  opacity: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'circle' | 'spark' | 'smoke' | 'petal' | 'heart' | 'confetti';
  rot: number;
  vrot: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface StarDot {
  nx: number;
  ny: number;
  r: number;
  phase: number;
}

interface DragState {
  source: 'board' | 'tray';
  fromR?: number;
  fromC?: number;
  trayIndex?: number;
  itemId: ItemId;
  pieceUid?: string;
  pointerX: number;
  pointerY: number;
  hoverR: number | null;
  hoverC: number | null;
  overSell: boolean;
}

export interface HudCallbacks {
  onStateChange: () => void;
  onHighlightOrder: () => void;
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f;
}

function lerpColor(hexA: string, hexB: string, f: number): string {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, f));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, f));
  const bl = Math.round(lerp(a & 255, b & 255, f));
  return `rgb(${r},${g},${bl})`;
}

export class CloudboxEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public sprites: SpriteMap;
  public audio = new ToyAudio();
  private callbacks: HudCallbacks;

  // Game State
  public coins = 120;
  private coinFrac = 0;
  public stars = 0;
  public orderIndex = 0;
  public completedOrders = 0;
  public freeCapsules = 3;
  public capsuleCost = 20;
  public timeOfDay: TimeOfDay = 'day';
  public lang: Lang = 'tr';
  public unlockedWings = 0;
  public photoMode = false;
  public unreadDiscovery = false;

  public discoveredItems = new Set<ItemId>();
  public discoveredSynergies = new Set<SynergyId>();

  public unlocked: boolean[][] = [];
  private tileUnlockAnim: number[][] = [];
  public board: (BoardPiece | null)[][] = [];
  private tileDip: number[][] = [];
  public tray: (TraySlot | null)[] = [null, null, null];
  public activeSynergies: ActiveSynergy[] = [];

  // Visual / Camera state (smoothly zooms out as side wings unlock!)
  private width = 800;
  private height = 600;
  private dpr = 1;
  private tileW = 104;
  private targetTileW = 104;
  private tileH = 52;
  private originX = 400;
  private targetOriginX = 400;
  private originY = 220;
  private targetOriginY = 220;

  private elapsed = 0;
  private lastTs = 0;
  private rafId = 0;
  private freeCapsuleTimer = 0;
  private skyMix = { day: 1, sunset: 0, night: 0 };

  private clouds: CloudPuff[] = [];
  private starsBg: StarDot[] = [];
  private particles: Particle[] = [];
  private floats: FloatingText[] = [];
  private villagers: Villager[] = [];

  private balloonRect = { x: 0, y: 0, w: 0, h: 0 };
  private balloonLaunch = 0;

  public drag: DragState | null = null;
  private sellButtonEl: HTMLElement | null = null;

  constructor(canvas: HTMLCanvasElement, sprites: SpriteMap, callbacks: HudCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize 2D context');
    this.ctx = ctx;
    this.sprites = sprites;
    this.callbacks = callbacks;

    this.initSkyDecor();
    if (!this.loadGame()) {
      this.setupFreshIsland();
    }
    this.initVillagers();
    this.recomputeSynergies(false);

    this.resize(true);
    window.addEventListener('resize', () => this.resize(false));
    this.bindPointerEvents();
  }

  public setSellElement(el: HTMLElement | null): void {
    this.sellButtonEl = el;
  }

  public start(): void {
    this.lastTs = performance.now();
    const loop = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
  }

  private resetGridArrays(): void {
    this.unlocked = Array.from({ length: GRID_DIM }, () => Array.from({ length: GRID_DIM }, () => false));
    this.tileUnlockAnim = Array.from({ length: GRID_DIM }, () => Array.from({ length: GRID_DIM }, () => 0));
    this.board = Array.from({ length: GRID_DIM }, () => Array.from({ length: GRID_DIM }, () => null));
    this.tileDip = Array.from({ length: GRID_DIM }, () => Array.from({ length: GRID_DIM }, () => 0));
  }

  private applyUnlockedMask(wingsCount: number, animateWingIndex = -1): void {
    for (const [r, c] of STARTER_TILES) {
      this.unlocked[r][c] = true;
      this.tileUnlockAnim[r][c] = 1;
    }
    for (let i = 0; i < Math.min(wingsCount, EXPANSION_WINGS.length); i++) {
      for (const [r, c] of EXPANSION_WINGS[i].tiles) {
        this.unlocked[r][c] = true;
        this.tileUnlockAnim[r][c] = i === animateWingIndex ? 0.01 : 1;
      }
    }
  }

  public isUnlocked(r: number, c: number): boolean {
    return r >= 0 && r < GRID_DIM && c >= 0 && c < GRID_DIM && this.unlocked[r][c];
  }

  public getNextLockedWing() {
    if (this.unlockedWings >= EXPANSION_WINGS.length) return null;
    return EXPANSION_WINGS[this.unlockedWings];
  }

  private setupFreshIsland(): void {
    this.resetGridArrays();
    this.coins = 120;
    this.stars = 0;
    this.orderIndex = 0;
    this.completedOrders = 0;
    this.freeCapsules = 3;
    this.capsuleCost = 20;
    this.unlockedWings = 0;
    this.applyUnlockedMask(0);

    // Cozy 4x4 core is at [1..4, 1..4]: place starter pieces cleanly in center!
    this.placeNewPiece(2, 2, 'bakery_1', false);
    this.placeNewPiece(3, 2, 'bakery_1', false);
    this.placeNewPiece(2, 3, 'grain_2', false);
    this.placeNewPiece(1, 3, 'nature_2', false);
    this.placeNewPiece(3, 3, 'harbor_1', false);

    this.tray = [
      { uid: uid(), itemId: 'grain_1', isCrate: true },
      { uid: uid(), itemId: 'nature_1', isCrate: false },
      { uid: uid(), itemId: 'harbor_1', isCrate: false },
    ];
    this.saveGame();
  }

  private initSkyDecor(): void {
    this.clouds = [
      { x: 0.14, y: 0.18, scale: 1.05, speed: 0.008, layer: 'back', opacity: 0.85 },
      { x: 0.84, y: 0.15, scale: 1.25, speed: 0.006, layer: 'back', opacity: 0.8 },
      { x: 0.52, y: 0.27, scale: 0.82, speed: 0.011, layer: 'back', opacity: 0.72 },
      { x: 0.08, y: 0.72, scale: 1.35, speed: 0.012, layer: 'front', opacity: 0.8 },
      { x: 0.88, y: 0.76, scale: 1.45, speed: 0.009, layer: 'front', opacity: 0.82 },
    ];
    this.starsBg = Array.from({ length: 42 }, () => ({
      nx: Math.random(),
      ny: Math.random() * 0.62,
      r: 1 + Math.random() * 1.9,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  private initVillagers(): void {
    this.villagers = [
      {
        id: 'v1',
        sprite: 'villager_baker',
        r: 3.0,
        c: 2.5,
        targetR: 2.5,
        targetC: 2.6,
        progress: 0,
        pauseTimer: 1.1,
        hopPhase: 0,
        emote: '🥐',
        emoteTimer: 2.2,
        facingLeft: false,
      },
      {
        id: 'v2',
        sprite: 'villager_gardener',
        r: 1.8,
        c: 3.3,
        targetR: 3.2,
        targetC: 3.5,
        progress: 0,
        pauseTimer: 0.7,
        hopPhase: 1.4,
        emote: null,
        emoteTimer: 0,
        facingLeft: true,
      },
    ];
  }

  private getActiveBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    // Include unlocked tiles + preview of next locked wing so camera frames the whole silhouette gracefully!
    let minIsoX = Infinity;
    let maxIsoX = -Infinity;
    let minIsoY = Infinity;
    let maxIsoY = -Infinity;

    const consider = (r: number, c: number) => {
      // Diamond spans isoX = (c-r) +/- 1, isoY = (c+r) .. (c+r+2)
      const cx = c - r;
      const cy = c + r + 1;
      minIsoX = Math.min(minIsoX, cx - 1);
      maxIsoX = Math.max(maxIsoX, cx + 1);
      minIsoY = Math.min(minIsoY, cy - 1);
      maxIsoY = Math.max(maxIsoY, cy + 1);
    };

    for (let r = 0; r < GRID_DIM; r++) {
      for (let c = 0; c < GRID_DIM; c++) {
        if (this.unlocked[r][c]) consider(r, c);
      }
    }
    const nextWing = this.getNextLockedWing();
    if (nextWing) {
      for (const [r, c] of nextWing.tiles) consider(r, c);
    }

    return { minX: minIsoX, maxX: maxIsoX, minY: minIsoY, maxY: maxIsoY };
  }

  public resize(immediate = false): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    const bounds = this.getActiveBounds();
    const spanIsoX = Math.max(4, (bounds.maxX - bounds.minX) * 0.5);
    const spanIsoY = Math.max(4, (bounds.maxY - bounds.minY) * 0.5);

    const usableW = Math.min(this.width * 0.88, 760);
    const topReserve = this.photoMode ? 48 : 138;
    const botReserve = this.photoMode ? 52 : 122;
    const usableH = Math.max(250, this.height - topReserve - botReserve);

    const maxTileWByW = usableW / (spanIsoX + 0.7);
    const maxTileWByH = (usableH * 2) / (spanIsoY + 1.9);
    this.targetTileW = Math.max(54, Math.min(122, Math.min(maxTileWByW, maxTileWByH)));

    const centerIsoX = (bounds.minX + bounds.maxX) * 0.5;
    const centerIsoY = (bounds.minY + bounds.maxY) * 0.5;

    const viewCenterY = topReserve + usableH * 0.49;
    this.targetOriginX = this.width * 0.5 - centerIsoX * (this.targetTileW * 0.5);
    this.targetOriginY = viewCenterY - centerIsoY * (this.targetTileW * 0.25);

    if (immediate) {
      this.tileW = this.targetTileW;
      this.tileH = this.tileW * 0.5;
      this.originX = this.targetOriginX;
      this.originY = this.targetOriginY;
    }
  }

  private getIslandBobY(): number {
    return Math.sin(this.elapsed * 1.45) * 5.5;
  }

  public isoToScreen(r: number, c: number): { x: number; y: number } {
    const bob = this.getIslandBobY();
    return {
      x: this.originX + (c - r) * (this.tileW * 0.5),
      y: this.originY + (c + r) * (this.tileH * 0.5) + bob,
    };
  }

  public tileCenter(r: number, c: number): { x: number; y: number } {
    const bob = this.getIslandBobY();
    const dip = this.tileDip[r]?.[c] ?? 0;
    const pop = this.tileUnlockAnim[r]?.[c] ?? 1;
    const popLift = (1 - pop) * 34;
    return {
      x: this.originX + (c - r) * (this.tileW * 0.5),
      y: this.originY + (c + r + 1) * (this.tileH * 0.5) + bob + dip * 8 + popLift,
    };
  }

  public screenToTile(px: number, py: number, allowLocked = false): { r: number; c: number } | null {
    const bob = this.getIslandBobY();
    const dx = px - this.originX;
    const dy = py - this.originY - bob;
    const halfW = this.tileW * 0.5;
    const halfH = this.tileH * 0.5;
    const c = Math.floor((dx / halfW + dy / halfH) * 0.5);
    const r = Math.floor((dy / halfH - dx / halfW) * 0.5);
    if (r >= 0 && r < GRID_DIM && c >= 0 && c < GRID_DIM) {
      if (allowLocked || this.unlocked[r][c]) {
        return { r, c };
      }
    }
    return null;
  }

  private placeNewPiece(r: number, c: number, itemId: ItemId, animate = true): BoardPiece {
    const piece: BoardPiece = {
      uid: uid(),
      itemId,
      r,
      c,
      scaleX: animate ? 1.28 : 1,
      scaleY: animate ? 0.72 : 1,
      bounceY: animate ? -26 : 0,
      velScale: 0,
      phase: Math.random() * Math.PI * 2,
    };
    this.board[r][c] = piece;
    this.tileDip[r][c] = animate ? 1 : 0;

    if (!this.discoveredItems.has(itemId)) {
      this.discoveredItems.add(itemId);
      if (animate) this.unreadDiscovery = true;
    }
    return piece;
  }

  public getCurrentOrder(): OrderDef {
    return ORDERS[this.orderIndex % ORDERS.length];
  }

  public getRequirementProgress(order: OrderDef): Array<{ have: number; need: number; met: boolean }> {
    return order.reqs.map((req) => {
      let have = 0;
      if (req.type === 'item' && req.itemId) {
        for (let r = 0; r < GRID_DIM; r++) {
          for (let c = 0; c < GRID_DIM; c++) {
            if (this.unlocked[r][c] && this.board[r][c]?.itemId === req.itemId) have++;
          }
        }
      } else if (req.type === 'synergy' && req.synergyId) {
        for (const syn of this.activeSynergies) {
          if (syn.def.id === req.synergyId) have++;
        }
      }
      return { have, need: req.count, met: have >= req.count };
    });
  }

  public isOrderReady(): boolean {
    const order = this.getCurrentOrder();
    return this.getRequirementProgress(order).every((p) => p.met);
  }

  public getIncomePerMinute(): number {
    let total = 0;
    for (let r = 0; r < GRID_DIM; r++) {
      for (let c = 0; c < GRID_DIM; c++) {
        const piece = this.board[r][c];
        if (piece) total += ITEMS[piece.itemId].incomePerMin;
      }
    }
    for (const syn of this.activeSynergies) {
      total += syn.def.bonusIncomePerMin;
    }
    return total;
  }

  public claimCurrentOrder(): void {
    if (!this.isOrderReady()) return;
    const order = this.getCurrentOrder();
    this.coins += order.coinReward;
    this.stars += order.starReward;
    this.completedOrders++;
    this.orderIndex++;
    this.freeCapsules = Math.min(5, this.freeCapsules + 2);
    this.balloonLaunch = 1.6;
    this.audio.playOrderClaim();

    const bx = this.balloonRect.x + this.balloonRect.w * 0.5;
    const by = this.balloonRect.y + this.balloonRect.h * 0.45;
    this.spawnConfetti(bx, by, 32);
    this.spawnFloat(bx, by - 14, `+${order.coinReward} 🪙  +${order.starReward} ⭐`, '#ffd166', 1.15);

    // Unlock the next side wing on the island!
    if (this.unlockedWings < EXPANSION_WINGS.length) {
      const wingIdx = this.unlockedWings;
      const wing = EXPANSION_WINGS[wingIdx];
      this.unlockedWings++;
      this.applyUnlockedMask(this.unlockedWings, wingIdx);
      this.resize(false);

      // Burst cloud-poofs & sparkles on each newly popped side tile!
      let avgX = 0;
      let avgY = 0;
      for (const [tr, tc] of wing.tiles) {
        const pt = this.tileCenter(tr, tc);
        avgX += pt.x;
        avgY += pt.y;
        this.spawnSparkles(pt.x, pt.y - 10, '#fff7d6', 10);
        this.spawnConfetti(pt.x, pt.y - 12, 8);
      }
      avgX /= wing.tiles.length;
      avgY /= wing.tiles.length;
      this.spawnFloat(avgX, avgY - 26, `🏝️ +${wing.tiles.length}`, '#86efac', 1.3);
    }

    this.saveGame();
    this.callbacks.onStateChange();
  }

  public buyOrDropCapsule(): void {
    const emptyIdx = this.tray.findIndex((s) => s === null);
    if (emptyIdx === -1) {
      this.audio.playSoftBump();
      return;
    }

    if (this.freeCapsules > 0) {
      this.freeCapsules--;
    } else {
      if (this.coins < this.capsuleCost) {
        this.audio.playSoftBump();
        return;
      }
      this.coins -= this.capsuleCost;
      this.capsuleCost = Math.min(45, this.capsuleCost + 2);
    }

    const itemId = this.pickSmartStarterItem();
    this.tray[emptyIdx] = {
      uid: uid(),
      itemId,
      isCrate: true,
    };
    this.audio.playCratePop();
    this.saveGame();
    this.callbacks.onStateChange();
  }

  private pickSmartStarterItem(): ItemId {
    const starters: ItemId[] = ['bakery_1', 'grain_1', 'nature_1', 'harbor_1'];
    const order = this.getCurrentOrder();
    const boosted: ItemId[] = [...starters];

    for (const req of order.reqs) {
      if (req.type === 'item' && req.itemId) {
        const chain = ITEMS[req.itemId].chain;
        boosted.push(`${chain}_1` as ItemId, `${chain}_1` as ItemId);
      } else if (req.type === 'synergy' && req.synergyId) {
        const syn = SYNERGY_MAP[req.synergyId];
        if (syn) {
          const cA = ITEMS[syn.itemA[0]].chain;
          const cB = ITEMS[syn.itemB[0]].chain;
          boosted.push(`${cA}_1` as ItemId, `${cB}_1` as ItemId);
        }
      }
    }

    if (this.completedOrders >= 2 && Math.random() < 0.16) {
      const pick = boosted[Math.floor(Math.random() * boosted.length)];
      const next = ITEMS[pick].nextId;
      if (next) return next;
    }
    return boosted[Math.floor(Math.random() * boosted.length)];
  }

  public openTrayCrate(index: number): void {
    const slot = this.tray[index];
    if (!slot || !slot.isCrate) return;
    slot.isCrate = false;
    this.audio.playCratePop();
    this.saveGame();
    this.callbacks.onStateChange();
  }

  public startDragFromTray(index: number, clientX: number, clientY: number): void {
    const slot = this.tray[index];
    if (!slot) return;
    if (slot.isCrate) {
      this.openTrayCrate(index);
      return;
    }
    this.audio.playPickup();
    this.drag = {
      source: 'tray',
      trayIndex: index,
      itemId: slot.itemId,
      pointerX: clientX,
      pointerY: clientY,
      hoverR: null,
      hoverC: null,
      overSell: false,
    };
    this.updateDragHover(clientX, clientY);
  }

  public cycleTimeOfDay(): void {
    const order: TimeOfDay[] = ['day', 'sunset', 'night'];
    this.timeOfDay = order[(order.indexOf(this.timeOfDay) + 1) % order.length];
    this.audio.playPickup();
    this.saveGame();
    this.callbacks.onStateChange();
  }

  public toggleSound(): void {
    this.audio.enabled = !this.audio.enabled;
    if (this.audio.enabled) this.audio.playPickup();
    this.saveGame();
    this.callbacks.onStateChange();
  }

  public toggleLang(): void {
    this.lang = this.lang === 'tr' ? 'en' : 'tr';
    this.audio.playPickup();
    this.saveGame();
    this.callbacks.onStateChange();
  }

  public togglePhotoMode(on?: boolean): void {
    this.photoMode = on ?? !this.photoMode;
    this.audio.playPickup();
    this.resize(false);
    this.callbacks.onStateChange();
  }

  public resetIsland(): void {
    localStorage.removeItem(SAVE_KEY);
    this.discoveredItems.clear();
    this.discoveredSynergies.clear();
    this.setupFreshIsland();
    this.recomputeSynergies(false);
    this.resize(true);
    this.callbacks.onStateChange();
  }

  // === SYNERGY COMPUTATION ===
  private recomputeSynergies(announceNew: boolean): void {
    const found: ActiveSynergy[] = [];
    const seenPairs = new Set<string>();

    for (let r = 0; r < GRID_DIM; r++) {
      for (let c = 0; c < GRID_DIM; c++) {
        if (!this.unlocked[r][c]) continue;
        const a = this.board[r][c];
        if (!a) continue;
        for (const [dr, dc] of [
          [0, 1],
          [1, 0],
        ]) {
          const nr = r + dr;
          const nc = c + dc;
          if (!this.isUnlocked(nr, nc)) continue;
          const b = this.board[nr][nc];
          if (!b) continue;
          const syn = matchSynergyPair(a.itemId, b.itemId);
          if (syn) {
            const key = `${r},${c}-${nr},${nc}:${syn.id}`;
            if (!seenPairs.has(key)) {
              seenPairs.add(key);
              found.push({ def: syn, r1: r, c1: c, r2: nr, c2: nc, key });
            }
          }
        }
      }
    }

    const prevKeys = new Set(this.activeSynergies.map((s) => s.key));
    this.activeSynergies = found;

    if (announceNew) {
      let triggeredAny = false;
      for (const s of found) {
        if (!prevKeys.has(s.key)) {
          const isFirstDiscovery = !this.discoveredSynergies.has(s.def.id);
          const p1 = this.tileCenter(s.r1, s.c1);
          const p2 = this.tileCenter(s.r2, s.c2);
          const mx = (p1.x + p2.x) * 0.5;
          const my = (p1.y + p2.y) * 0.5 - 24;

          if (isFirstDiscovery) {
            this.discoveredSynergies.add(s.def.id);
            this.unreadDiscovery = true;
            this.coins += s.def.discoverReward;
            this.audio.playSynergy(true);
            this.spawnConfetti(mx, my, 26);
            this.spawnFloat(mx, my - 10, `✨ ${s.def.icon} +${s.def.discoverReward} 🪙`, '#ffe066', 1.2);
            triggeredAny = true;
          } else if (!triggeredAny) {
            this.audio.playSynergy(false);
            this.spawnSparkles(mx, my, s.def.color, 14);
            this.spawnFloat(mx, my, `✨ ${s.def.icon}`, s.def.color, 1.05);
            triggeredAny = true;
          }
        }
      }
    } else {
      for (const s of found) {
        this.discoveredSynergies.add(s.def.id);
      }
    }
  }

  private previewSynergiesAt(
    r: number,
    c: number,
    itemId: ItemId,
    ignoreR?: number,
    ignoreC?: number
  ): Array<{ nr: number; nc: number; syn: SynergyDef }> {
    const res: Array<{ nr: number; nc: number; syn: SynergyDef }> = [];
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const nr = r + dr;
      const nc = c + dc;
      if (!this.isUnlocked(nr, nc)) continue;
      if (nr === ignoreR && nc === ignoreC) continue;
      const nb = this.board[nr][nc];
      if (!nb) continue;
      const syn = matchSynergyPair(itemId, nb.itemId);
      if (syn) res.push({ nr, nc, syn });
    }
    return res;
  }

  // === POINTER / DRAG HANDLING ===
  private bindPointerEvents(): void {
    const onPointerDown = (e: PointerEvent) => {
      if (this.photoMode) return;
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      // Hot Air Balloon tap
      if (
        x >= this.balloonRect.x &&
        x <= this.balloonRect.x + this.balloonRect.w &&
        y >= this.balloonRect.y &&
        y <= this.balloonRect.y + this.balloonRect.h
      ) {
        if (this.isOrderReady()) {
          this.claimCurrentOrder();
        } else {
          this.audio.playPickup();
          this.spawnSparkles(x, y, '#ffd166', 8);
          this.callbacks.onHighlightOrder();
        }
        return;
      }

      // Check unlocked tile first
      const cell = this.screenToTile(x, y, false);
      if (cell) {
        const piece = this.board[cell.r][cell.c];
        if (piece) {
          this.audio.playPickup();
          this.drag = {
            source: 'board',
            fromR: cell.r,
            fromC: cell.c,
            itemId: piece.itemId,
            pieceUid: piece.uid,
            pointerX: e.clientX,
            pointerY: e.clientY,
            hoverR: cell.r,
            hoverC: cell.c,
            overSell: false,
          };
        }
        return;
      }

      // Check if player tapped the locked next side-wing preview -> pulse the Balloon Order!
      const lockedCell = this.screenToTile(x, y, true);
      const nextWing = this.getNextLockedWing();
      if (
        lockedCell &&
        nextWing &&
        nextWing.tiles.some(([tr, tc]) => tr === lockedCell.r && tc === lockedCell.c)
      ) {
        this.audio.playSoftBump();
        const pt = this.tileCenter(lockedCell.r, lockedCell.c);
        this.spawnFloat(pt.x, pt.y - 16, '🔒 🎈', '#fff9ef', 1.15);
        this.callbacks.onHighlightOrder();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!this.drag) return;
      this.drag.pointerX = e.clientX;
      this.drag.pointerY = e.clientY;
      this.updateDragHover(e.clientX, e.clientY);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!this.drag) return;
      this.updateDragHover(e.clientX, e.clientY);
      this.commitDrop();
      this.drag = null;
    };

    this.canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }

  private updateDragHover(clientX: number, clientY: number): void {
    if (!this.drag) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const cell = this.screenToTile(x, y, false);
    this.drag.hoverR = cell ? cell.r : null;
    this.drag.hoverC = cell ? cell.c : null;

    let overSell = false;
    if (this.sellButtonEl) {
      const sr = this.sellButtonEl.getBoundingClientRect();
      overSell =
        clientX >= sr.left - 12 &&
        clientX <= sr.right + 12 &&
        clientY >= sr.top - 12 &&
        clientY <= sr.bottom + 12;
      this.sellButtonEl.classList.toggle('drag-over', overSell);
    }
    this.drag.overSell = overSell;
  }

  private commitDrop(): void {
    const drag = this.drag;
    if (!drag) return;
    if (this.sellButtonEl) this.sellButtonEl.classList.remove('drag-over');

    if (drag.overSell) {
      const val = ITEMS[drag.itemId].sellValue;
      if (drag.source === 'board' && drag.fromR !== undefined && drag.fromC !== undefined) {
        this.board[drag.fromR][drag.fromC] = null;
      } else if (drag.source === 'tray' && drag.trayIndex !== undefined) {
        this.tray[drag.trayIndex] = null;
      }
      this.coins += val;
      this.audio.playCoin();
      const rect = this.canvas.getBoundingClientRect();
      this.spawnFloat(drag.pointerX - rect.left, drag.pointerY - rect.top - 20, `+${val} 🪙`, '#ffd166', 1.1);
      this.recomputeSynergies(false);
      this.saveGame();
      this.callbacks.onStateChange();
      return;
    }

    if (drag.hoverR === null || drag.hoverC === null) {
      this.audio.playSoftBump();
      return;
    }

    const r = drag.hoverR;
    const c = drag.hoverC;
    if (!this.isUnlocked(r, c)) {
      this.audio.playSoftBump();
      return;
    }

    if (drag.source === 'board' && drag.fromR === r && drag.fromC === c) {
      const piece = this.board[r][c];
      if (piece) {
        piece.scaleX = 1.18;
        piece.scaleY = 0.84;
        this.tileDip[r][c] = 0.65;
        this.audio.playPlace();
      }
      return;
    }

    const target = this.board[r][c];
    const dragDef = ITEMS[drag.itemId];

    // CASE 1: MERGE!
    if (target && target.itemId === drag.itemId && dragDef.nextId) {
      const nextId = dragDef.nextId;
      if (drag.source === 'board' && drag.fromR !== undefined && drag.fromC !== undefined) {
        this.board[drag.fromR][drag.fromC] = null;
      } else if (drag.source === 'tray' && drag.trayIndex !== undefined) {
        this.tray[drag.trayIndex] = null;
      }

      this.placeNewPiece(r, c, nextId, true);
      const nextDef = ITEMS[nextId];
      const mergeBonus = nextDef.level * 12;
      this.coins += mergeBonus;

      const pos = this.tileCenter(r, c);
      this.audio.playMerge(nextDef.level);
      this.spawnConfetti(pos.x, pos.y - 24, nextDef.level === 4 ? 32 : 18);
      this.spawnFloat(pos.x, pos.y - 34, `${nextDef.emoji} +${mergeBonus} 🪙`, '#ffd166', 1.1);

      this.recomputeSynergies(true);
      this.saveGame();
      this.callbacks.onStateChange();
      return;
    }

    // CASE 2: PLACE ON EMPTY TILE
    if (!target) {
      if (drag.source === 'board' && drag.fromR !== undefined && drag.fromC !== undefined) {
        const moving = this.board[drag.fromR][drag.fromC];
        this.board[drag.fromR][drag.fromC] = null;
        if (moving) {
          moving.r = r;
          moving.c = c;
          moving.scaleX = 1.22;
          moving.scaleY = 0.78;
          moving.bounceY = -14;
          this.board[r][c] = moving;
          this.tileDip[r][c] = 0.9;
        }
      } else if (drag.source === 'tray' && drag.trayIndex !== undefined) {
        this.tray[drag.trayIndex] = null;
        this.placeNewPiece(r, c, drag.itemId, true);
      }

      const pos = this.tileCenter(r, c);
      this.audio.playPlace();
      this.spawnSparkles(pos.x, pos.y, '#ffffff', 7);
      this.recomputeSynergies(true);
      this.saveGame();
      this.callbacks.onStateChange();
      return;
    }

    // CASE 3: SWAP two pieces on board
    if (drag.source === 'board' && drag.fromR !== undefined && drag.fromC !== undefined) {
      const moving = this.board[drag.fromR][drag.fromC];
      if (moving) {
        this.board[drag.fromR][drag.fromC] = target;
        target.r = drag.fromR;
        target.c = drag.fromC;
        target.scaleX = 1.16;
        target.scaleY = 0.85;
        this.tileDip[drag.fromR][drag.fromC] = 0.7;

        this.board[r][c] = moving;
        moving.r = r;
        moving.c = c;
        moving.scaleX = 1.2;
        moving.scaleY = 0.8;
        this.tileDip[r][c] = 0.85;

        this.audio.playPlace();
        this.recomputeSynergies(true);
        this.saveGame();
        this.callbacks.onStateChange();
        return;
      }
    }

    this.audio.playSoftBump();
  }

  // === UPDATE LOOP ===
  private update(dt: number): void {
    this.elapsed += dt;

    // Smooth camera framing as island grows outward to the sides!
    this.tileW = lerp(this.tileW, this.targetTileW, dt * 4.5);
    this.tileH = this.tileW * 0.5;
    this.originX = lerp(this.originX, this.targetOriginX, dt * 4.5);
    this.originY = lerp(this.originY, this.targetOriginY, dt * 4.5);

    // Smooth sky interpolation
    this.skyMix.day = lerp(this.skyMix.day, this.timeOfDay === 'day' ? 1 : 0, dt * 3.5);
    this.skyMix.sunset = lerp(this.skyMix.sunset, this.timeOfDay === 'sunset' ? 1 : 0, dt * 3.5);
    this.skyMix.night = lerp(this.skyMix.night, this.timeOfDay === 'night' ? 1 : 0, dt * 3.5);

    // Passive coin income
    const perSec = this.getIncomePerMinute() / 60;
    this.coinFrac += perSec * dt;
    if (this.coinFrac >= 1) {
      const add = Math.floor(this.coinFrac);
      this.coinFrac -= add;
      this.coins += add;
      this.callbacks.onStateChange();
    }

    // Free capsule gentle recharge
    if (this.freeCapsules < 3) {
      this.freeCapsuleTimer += dt;
      if (this.freeCapsuleTimer >= 28) {
        this.freeCapsuleTimer = 0;
        this.freeCapsules++;
        this.callbacks.onStateChange();
      }
    }

    if (this.balloonLaunch > 0) {
      this.balloonLaunch = Math.max(0, this.balloonLaunch - dt * 1.15);
    }

    for (const cl of this.clouds) {
      cl.x += cl.speed * dt;
      if (cl.x > 1.22) cl.x = -0.22;
    }

    // Tile springs, unlock pop-in, and ambient building particles
    for (let r = 0; r < GRID_DIM; r++) {
      for (let c = 0; c < GRID_DIM; c++) {
        if (this.unlocked[r][c] && this.tileUnlockAnim[r][c] < 1) {
          this.tileUnlockAnim[r][c] = Math.min(1, lerp(this.tileUnlockAnim[r][c], 1.02, dt * 6.5));
        }
        if (this.tileDip[r][c] > 0.001) {
          this.tileDip[r][c] = lerp(this.tileDip[r][c], 0, dt * 9);
        } else {
          this.tileDip[r][c] = 0;
        }
        const piece = this.board[r][c];
        if (piece) {
          piece.scaleX = lerp(piece.scaleX, 1, dt * 11);
          piece.scaleY = lerp(piece.scaleY, 1, dt * 11);
          piece.bounceY = lerp(piece.bounceY, 0, dt * 10);

          const def = ITEMS[piece.itemId];
          if (def.hasChimney && Math.random() < dt * 1.6) {
            const p = this.tileCenter(r, c);
            this.particles.push({
              x: p.x + this.tileW * 0.14,
              y: p.y - this.tileW * 0.68,
              vx: 5 + Math.random() * 8,
              vy: -18 - Math.random() * 14,
              size: 5 + Math.random() * 4,
              alpha: 0.72,
              life: 0,
              maxLife: 1.9 + Math.random() * 0.6,
              color: '#fffdf7',
              kind: 'smoke',
              rot: 0,
              vrot: 0,
            });
          }
          if ((piece.itemId === 'nature_3' || piece.itemId === 'nature_4') && Math.random() < dt * 1.4) {
            const p = this.tileCenter(r, c);
            this.particles.push({
              x: p.x + (Math.random() - 0.5) * this.tileW * 0.6,
              y: p.y - this.tileW * (0.55 + Math.random() * 0.3),
              vx: 10 + Math.random() * 12,
              vy: 14 + Math.random() * 10,
              size: 4 + Math.random() * 3,
              alpha: 0.9,
              life: 0,
              maxLife: 2.2,
              color: Math.random() < 0.5 ? '#ffb3c6' : '#ffe5ec',
              kind: 'petal',
              rot: Math.random() * Math.PI * 2,
              vrot: (Math.random() - 0.5) * 4,
            });
          }
        }
      }
    }

    // Active synergy ambient particles
    for (const syn of this.activeSynergies) {
      if (Math.random() < dt * 2.2) {
        const p1 = this.tileCenter(syn.r1, syn.c1);
        const p2 = this.tileCenter(syn.r2, syn.c2);
        const f = Math.random();
        const x = lerp(p1.x, p2.x, f) + (Math.random() - 0.5) * 14;
        const y = lerp(p1.y, p2.y, f) - 18 - Math.sin(f * Math.PI) * 18;
        const kind =
          syn.def.theme === 'croissant'
            ? 'heart'
            : syn.def.theme === 'petals'
              ? 'petal'
              : 'spark';
        this.particles.push({
          x,
          y,
          vx: (Math.random() - 0.5) * 10,
          vy: -20 - Math.random() * 16,
          size: kind === 'heart' ? 6 : 4.5,
          alpha: 0.95,
          life: 0,
          maxLife: 1.35 + Math.random() * 0.5,
          color: syn.def.color,
          kind,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 3,
        });
      }
    }

    // Villagers patrol unlocked tiles only
    const unlockedList: Array<[number, number]> = [];
    for (let r = 0; r < GRID_DIM; r++) {
      for (let c = 0; c < GRID_DIM; c++) {
        if (this.unlocked[r][c]) unlockedList.push([r, c]);
      }
    }

    for (const v of this.villagers) {
      if (v.emoteTimer > 0) {
        v.emoteTimer -= dt;
        if (v.emoteTimer <= 0) v.emote = null;
      }
      if (v.pauseTimer > 0) {
        v.pauseTimer -= dt;
        continue;
      }
      const dr = v.targetR - v.r;
      const dc = v.targetC - v.c;
      const dist = Math.hypot(dr, dc);
      if (dist < 0.06 && unlockedList.length > 0) {
        v.pauseTimer = 1.6 + Math.random() * 2.2;
        if (Math.random() < 0.65) {
          const emotes = v.sprite === 'villager_baker' ? ['🥐', '💛', '☕', '✨'] : ['🌸', '🌱', '🦋', '💛'];
          v.emote = emotes[Math.floor(Math.random() * emotes.length)];
          v.emoteTimer = 2.0;
        }
        const [tr, tc] = unlockedList[Math.floor(Math.random() * unlockedList.length)];
        v.targetR = tr + 0.3 + Math.random() * 0.4;
        v.targetC = tc + 0.3 + Math.random() * 0.4;
        const curX = v.c - v.r;
        const nextX = v.targetC - v.targetR;
        v.facingLeft = nextX < curX;
      } else {
        const speed = 0.42;
        v.r += (dr / dist) * speed * dt;
        v.c += (dc / dist) * speed * dt;
        v.hopPhase += dt * 11;
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      if (p.kind === 'confetti') {
        p.vy += 170 * dt;
        p.vx *= 0.985;
      } else if (p.kind === 'smoke') {
        p.size += dt * 5;
      } else if (p.kind === 'petal') {
        p.vx += Math.sin(this.elapsed * 4 + p.rot) * 14 * dt;
      }
    }

    for (let i = this.floats.length - 1; i >= 0; i--) {
      const fl = this.floats[i];
      fl.life += dt;
      if (fl.life >= fl.maxLife) {
        this.floats.splice(i, 1);
        continue;
      }
      fl.y += fl.vy * dt;
    }
  }

  private spawnSparkles(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 25 + Math.random() * 55;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 15,
        size: 4 + Math.random() * 4,
        alpha: 1,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.35,
        color,
        kind: 'spark',
        rot: Math.random() * Math.PI,
        vrot: 4,
      });
    }
  }

  private spawnConfetti(x: number, y: number, count: number): void {
    const colors = ['#ff7b72', '#ffd166', '#6bcb77', '#ff9eb5', '#7ec8e3', '#fff7e8'];
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.4;
      const spd = 75 + Math.random() * 140;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        size: 5 + Math.random() * 4,
        alpha: 1,
        life: 0,
        maxLife: 1.1 + Math.random() * 0.5,
        color: colors[i % colors.length],
        kind: 'confetti',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 11,
      });
    }
  }

  private spawnFloat(x: number, y: number, text: string, color: string, scale = 1): void {
    this.floats.push({
      x,
      y,
      vy: -34,
      text,
      color,
      life: 0,
      maxLife: 1.45,
      scale,
    });
  }

  // === RENDER PIPELINE ===
  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    this.drawSky(ctx);
    this.drawClouds(ctx, 'back');
    this.drawIslandShadow(ctx);
    this.drawOrganicFloatingIsland(ctx);
    this.drawNextLockedWingPreview(ctx);
    this.drawSynergyArcs(ctx);
    this.drawDepthSortedWorld(ctx);
    this.drawHotAirBalloon(ctx);
    this.drawParticles(ctx);
    this.drawClouds(ctx, 'front');
    this.drawDraggingPiece(ctx);
    this.drawFloatingTexts(ctx);

    ctx.restore();
  }

  private drawSky(ctx: CanvasRenderingContext2D): void {
    const { day, sunset, night } = this.skyMix;
    let topCol = '#5bb7e8';
    let midCol = '#a3ddf5';
    let botCol = '#fff1d9';

    if (sunset > 0.01) {
      topCol = lerpColor(topCol, '#53629e', sunset);
      midCol = lerpColor(midCol, '#e88d82', sunset);
      botCol = lerpColor(botCol, '#ffd8a8', sunset);
    }
    if (night > 0.01) {
      topCol = lerpColor(topCol, '#141e3c', night);
      midCol = lerpColor(midCol, '#243563', night);
      botCol = lerpColor(botCol, '#3e4e7d', night);
    }

    const grad = ctx.createLinearGradient(0, 0, 0, this.height);
    grad.addColorStop(0, topCol);
    grad.addColorStop(0.55, midCol);
    grad.addColorStop(1, botCol);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    if (day + sunset > 0.15) {
      const sunGrad = ctx.createRadialGradient(
        this.width * 0.14,
        this.height * 0.08,
        10,
        this.width * 0.14,
        this.height * 0.08,
        Math.max(this.width, this.height) * 0.65
      );
      sunGrad.addColorStop(0, `rgba(255, 245, 210, ${(0.32 * day + 0.26 * sunset).toFixed(3)})`);
      sunGrad.addColorStop(1, 'rgba(255, 245, 210, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (night > 0.08 || sunset > 0.3) {
      const starAlpha = Math.min(1, night * 1.15 + Math.max(0, sunset - 0.3) * 0.5);
      for (const s of this.starsBg) {
        const tw = 0.45 + 0.55 * Math.sin(this.elapsed * 2.4 + s.phase);
        ctx.fillStyle = `rgba(255, 248, 220, ${(starAlpha * tw).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.nx * this.width, s.ny * this.height, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (night > 0.25) {
        const mx = this.width * 0.84;
        const my = this.height * 0.17;
        ctx.save();
        ctx.globalAlpha = night * 0.92;
        ctx.fillStyle = '#fff3c4';
        ctx.shadowColor = '#ffd166';
        ctx.shadowBlur = 22;
        ctx.beginPath();
        ctx.arc(mx, my, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  private drawClouds(ctx: CanvasRenderingContext2D, layer: 'back' | 'front'): void {
    const nightTint = this.skyMix.night;
    const sunsetTint = this.skyMix.sunset;
    let bodyCol = '#ffffff';
    let shadeCol = '#e6eef8';
    if (sunsetTint > 0.05) {
      bodyCol = lerpColor(bodyCol, '#ffe3d8', sunsetTint);
      shadeCol = lerpColor(shadeCol, '#d9a4a8', sunsetTint);
    }
    if (nightTint > 0.05) {
      bodyCol = lerpColor(bodyCol, '#485b8a', nightTint);
      shadeCol = lerpColor(shadeCol, '#2e3c63', nightTint);
    }

    for (const cl of this.clouds) {
      if (cl.layer !== layer) continue;
      const cx = cl.x * this.width;
      const cy = cl.y * this.height + Math.sin(this.elapsed * 0.8 + cl.scale * 4) * 5;
      const s = cl.scale * Math.min(1.15, this.width / 460);

      ctx.save();
      ctx.globalAlpha = cl.opacity * (layer === 'front' ? 0.52 : 0.85);
      ctx.fillStyle = shadeCol;
      this.cloudPath(ctx, cx, cy + 7 * s, s);
      ctx.fill();
      ctx.fillStyle = bodyCol;
      this.cloudPath(ctx, cx, cy, s);
      ctx.fill();
      ctx.restore();
    }
  }

  private cloudPath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
    ctx.beginPath();
    ctx.arc(x - 36 * s, y + 6 * s, 26 * s, 0, Math.PI * 2);
    ctx.arc(x - 10 * s, y - 10 * s, 34 * s, 0, Math.PI * 2);
    ctx.arc(x + 24 * s, y - 2 * s, 29 * s, 0, Math.PI * 2);
    ctx.arc(x + 48 * s, y + 10 * s, 21 * s, 0, Math.PI * 2);
    ctx.arc(x + 6 * s, y + 12 * s, 26 * s, 0, Math.PI * 2);
  }

  private drawIslandShadow(ctx: CanvasRenderingContext2D): void {
    const center = this.isoToScreen(3.1, 3.1);
    const spread = 1.9 + this.unlockedWings * 0.14;
    ctx.save();
    ctx.fillStyle = `rgba(38, 56, 92, ${(0.13 + this.skyMix.night * 0.14).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(
      center.x,
      center.y + this.tileH * 2.2,
      this.tileW * spread,
      this.tileH * (spread * 0.72),
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();
  }

  /**
   * Renders any arbitrary connected island silhouette (4x4 core + unlocked side wings!)
   * as ONE cohesive, sculpted honey-wood & mossy-clay floating diorama box!
   */
  private drawOrganicFloatingIsland(ctx: CanvasRenderingContext2D): void {
    const rimH = this.tileH * 0.36;
    const cliffH = this.tileH * 1.05;
    const pad = 0.16;

    // Collect unlocked tiles in back-to-front isometric order
    const cells: Array<{ r: number; c: number }> = [];
    for (let r = 0; r < GRID_DIM; r++) {
      for (let c = 0; c < GRID_DIM; c++) {
        if (this.unlocked[r][c]) cells.push({ r, c });
      }
    }
    cells.sort((a, b) => a.r + a.c - (b.r + b.c));

    // PASS 1: Sculpted Wooden Rim + Organic Mossy Clay Cliff underneath exposed edges
    for (const { r, c } of cells) {
      const pop = this.tileUnlockAnim[r][c];
      const liftY = (1 - pop) * 34;

      const hasTop = this.isUnlocked(r - 1, c);
      const hasLeft = this.isUnlocked(r, c - 1);
      const hasRight = this.isUnlocked(r, c + 1);
      const hasBottom = this.isUnlocked(r + 1, c);

      const r0 = r - (hasTop ? 0.01 : pad);
      const r1 = r + 1 + (hasBottom ? 0.01 : pad);
      const c0 = c - (hasLeft ? 0.01 : pad);
      const c1 = c + 1 + (hasRight ? 0.01 : pad);

      const top = this.isoToScreen(r0, c0);
      const right = this.isoToScreen(r0, c1);
      const bottom = this.isoToScreen(r1, c1);
      const left = this.isoToScreen(r1, c0);

      top.y += liftY;
      right.y += liftY;
      bottom.y += liftY;
      left.y += liftY;

      ctx.save();
      ctx.globalAlpha = Math.min(1, pop * 1.4);

      // Carved wooden support foot under exposed outer front corners!
      if (!hasBottom && !hasRight) {
        const fw = this.tileW * 0.24;
        const fh = this.tileH * 0.45;
        ctx.fillStyle = '#824822';
        ctx.beginPath();
        ctx.roundRect(bottom.x - fw * 0.5, bottom.y + cliffH * 0.72, fw, fh, 8);
        ctx.fill();
        ctx.fillStyle = '#a46032';
        ctx.beginPath();
        ctx.roundRect(bottom.x - fw * 0.5 + 3, bottom.y + cliffH * 0.72, fw * 0.44, fh - 3, 6);
        ctx.fill();
      }

      // Front-left exposed cliff & wooden lip (when r+1 is empty)
      if (!hasBottom) {
        // Tapered earthy clay cliff face
        ctx.beginPath();
        ctx.moveTo(left.x, left.y + rimH * 0.65);
        ctx.lineTo(bottom.x, bottom.y + rimH * 0.65);
        ctx.lineTo(bottom.x, bottom.y + cliffH);
        ctx.lineTo(left.x + (hasLeft ? 0 : this.tileW * 0.08), left.y + cliffH * 0.94);
        ctx.closePath();
        const lg = ctx.createLinearGradient(left.x, left.y, bottom.x, bottom.y + cliffH);
        lg.addColorStop(0, '#9e724e');
        lg.addColorStop(1, '#714d31');
        ctx.fillStyle = lg;
        ctx.fill();

        // Organic scalloped clay moss drape along front-left rim
        this.drawOrganicMossEdge(ctx, left.x, left.y + rimH * 0.82, bottom.x, bottom.y + rimH * 0.82, true, r * 7 + c);

        // Honey-wood lip
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.lineTo(bottom.x, bottom.y);
        ctx.lineTo(bottom.x, bottom.y + rimH);
        ctx.lineTo(left.x, left.y + rimH);
        ctx.closePath();
        ctx.fillStyle = '#cf8646';
        ctx.fill();
      }

      // Front-right exposed cliff & wooden lip (when c+1 is empty)
      if (!hasRight) {
        ctx.beginPath();
        ctx.moveTo(bottom.x, bottom.y + rimH * 0.65);
        ctx.lineTo(right.x, right.y + rimH * 0.65);
        ctx.lineTo(right.x - (hasTop ? 0 : this.tileW * 0.08), right.y + cliffH * 0.94);
        ctx.lineTo(bottom.x, bottom.y + cliffH);
        ctx.closePath();
        const rg = ctx.createLinearGradient(bottom.x, bottom.y, right.x, right.y + cliffH);
        rg.addColorStop(0, '#7c5538');
        rg.addColorStop(1, '#583923');
        ctx.fillStyle = rg;
        ctx.fill();

        // Organic scalloped clay moss drape along front-right rim
        this.drawOrganicMossEdge(ctx, bottom.x, bottom.y + rimH * 0.82, right.x, right.y + rimH * 0.82, false, r * 11 + c);

        // Deeper honey-wood lip
        ctx.beginPath();
        ctx.moveTo(bottom.x, bottom.y);
        ctx.lineTo(right.x, right.y);
        ctx.lineTo(right.x, right.y + rimH);
        ctx.lineTo(bottom.x, bottom.y + rimH);
        ctx.closePath();
        ctx.fillStyle = '#ab6731';
        ctx.fill();
      }

      // Top honey-wood frame surface beneath the grass pillow
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(right.x, right.y);
      ctx.lineTo(bottom.x, bottom.y);
      ctx.lineTo(left.x, left.y);
      ctx.closePath();
      ctx.fillStyle = '#e5a35e';
      ctx.fill();

      // Sunlit wood rim highlight on exposed outer edges
      ctx.strokeStyle = '#f8d09b';
      ctx.lineWidth = 2;
      if (!hasTop) {
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(right.x, right.y);
        ctx.stroke();
      }
      if (!hasLeft) {
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(left.x, left.y);
        ctx.stroke();
      }

      ctx.restore();
    }

    // PASS 2: Pillowy Grass Cushions on top of every unlocked tile!
    const inset = 0.07;
    const lipH = Math.max(4.5, this.tileH * 0.15);
    for (const { r, c } of cells) {
      const pop = this.tileUnlockAnim[r][c];
      const liftY = (1 - pop) * 34;
      const dip = this.tileDip[r][c] * 8;

      const tPt = this.isoToScreen(r + inset, c + inset);
      const rPt = this.isoToScreen(r + inset, c + 1 - inset);
      const bPt = this.isoToScreen(r + 1 - inset, c + 1 - inset);
      const lPt = this.isoToScreen(r + 1 - inset, c + inset);

      const dy = dip + liftY;
      tPt.y += dy;
      rPt.y += dy;
      bPt.y += dy;
      lPt.y += dy;

      const isAlt = (r + c) % 2 === 0;
      let topFill = isAlt ? '#8ed968' : '#7ec95c';
      let sideL = isAlt ? '#65ad46' : '#589c3b';
      let sideR = isAlt ? '#529437' : '#47842f';

      if (this.skyMix.sunset > 0.05) {
        topFill = lerpColor(topFill, '#9ac25d', this.skyMix.sunset * 0.4);
      }
      if (this.skyMix.night > 0.05) {
        topFill = lerpColor(topFill, '#3b6b5c', this.skyMix.night * 0.55);
        sideL = lerpColor(sideL, '#2a4f46', this.skyMix.night * 0.55);
        sideR = lerpColor(sideR, '#1f3e38', this.skyMix.night * 0.55);
      }

      const isHovered = this.drag && this.drag.hoverR === r && this.drag.hoverC === c;
      let isMergeHover = false;
      let hasSynergyPreview = false;

      if (isHovered && this.drag) {
        const target = this.board[r][c];
        if (
          target &&
          !(this.drag.source === 'board' && this.drag.fromR === r && this.drag.fromC === c) &&
          target.itemId === this.drag.itemId &&
          ITEMS[this.drag.itemId].nextId
        ) {
          isMergeHover = true;
          topFill = '#ffe066';
        } else {
          topFill = '#b7f283';
          if (!target) {
            const syns = this.previewSynergiesAt(r, c, this.drag.itemId, this.drag.fromR, this.drag.fromC);
            hasSynergyPreview = syns.length > 0;
          }
        }
      }

      ctx.save();
      ctx.globalAlpha = Math.min(1, pop * 1.4);

      ctx.beginPath();
      ctx.moveTo(lPt.x, lPt.y);
      ctx.lineTo(bPt.x, bPt.y);
      ctx.lineTo(bPt.x, bPt.y + lipH);
      ctx.lineTo(lPt.x, lPt.y + lipH);
      ctx.closePath();
      ctx.fillStyle = sideL;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(bPt.x, bPt.y);
      ctx.lineTo(rPt.x, rPt.y);
      ctx.lineTo(rPt.x, rPt.y + lipH);
      ctx.lineTo(bPt.x, bPt.y + lipH);
      ctx.closePath();
      ctx.fillStyle = sideR;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(tPt.x, tPt.y);
      ctx.lineTo(rPt.x, rPt.y);
      ctx.lineTo(bPt.x, bPt.y);
      ctx.lineTo(lPt.x, lPt.y);
      ctx.closePath();
      ctx.fillStyle = topFill;
      ctx.fill();

      ctx.strokeStyle = isMergeHover
        ? '#fff8c4'
        : hasSynergyPreview
          ? '#ffd166'
          : 'rgba(255,255,255,0.28)';
      ctx.lineWidth = isMergeHover || hasSynergyPreview ? 2.6 : 1.1;
      ctx.stroke();

      // Cute stepping stones on empty tiles
      if (!this.board[r][c] && (r * 3 + c * 5) % 4 === 0) {
        const cx = (tPt.x + bPt.x) * 0.5;
        const cy = (tPt.y + bPt.y) * 0.5;
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        ctx.beginPath();
        ctx.ellipse(cx - 5, cy + 1, 5.5, 3, -0.2, 0, Math.PI * 2);
        ctx.ellipse(cx + 6, cy - 2, 4, 2.2, 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // PASS 3: Cute Hanging Rope Ladder & Swaying Lantern off front-left exposed tile!
    const ladderR = this.isUnlocked(5, 2) ? 5 : 4;
    const ladderC = 2;
    if (this.isUnlocked(ladderR, ladderC) && !this.isUnlocked(ladderR + 1, ladderC)) {
      const a = this.isoToScreen(ladderR + 1 + pad, ladderC + 0.3);
      const b = this.isoToScreen(ladderR + 1 + pad, ladderC + 0.85);
      const lx = (a.x + b.x) * 0.5;
      const ly = (a.y + b.y) * 0.5 + rimH * 0.3;
      const sway = Math.sin(this.elapsed * 1.9) * 3;
      ctx.save();
      ctx.strokeStyle = '#8b572a';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lx - 6.5, ly);
      ctx.lineTo(lx - 6.5 + sway, ly + cliffH * 1.05);
      ctx.moveTo(lx + 6.5, ly);
      ctx.lineTo(lx + 6.5 + sway, ly + cliffH * 1.05);
      ctx.stroke();
      ctx.strokeStyle = '#e5a45c';
      ctx.lineWidth = 3;
      for (let i = 1; i <= 5; i++) {
        const f = i / 5.4;
        const rx = lx + sway * f;
        const ry = ly + cliffH * 1.05 * f;
        ctx.beginPath();
        ctx.moveTo(rx - 8.5, ry);
        ctx.lineTo(rx + 8.5, ry);
        ctx.stroke();
      }
      // Swaying mini lantern
      const lanX = lx + 18 + sway * 0.65;
      const lanY = ly + cliffH * 0.62;
      ctx.strokeStyle = '#6e4522';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(lx + 18, ly + rimH * 0.45);
      ctx.lineTo(lanX, lanY - 5);
      ctx.stroke();

      const glowR = 14 + (this.skyMix.night * 16 + this.skyMix.sunset * 8);
      const lg = ctx.createRadialGradient(lanX, lanY, 2, lanX, lanY, glowR);
      lg.addColorStop(0, `rgba(255, 224, 120, ${(0.55 + this.skyMix.night * 0.4).toFixed(2)})`);
      lg.addColorStop(1, 'rgba(255, 200, 90, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lanX, lanY, glowR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffe07d';
      ctx.strokeStyle = '#8b572a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(lanX - 4, lanY - 5, 8, 10, 3);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawOrganicMossEdge(
    ctx: CanvasRenderingContext2D,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    bright: boolean,
    seed: number
  ): void {
    // Organic undulating clay moss wave instead of repetitive uniform circles!
    const deepMoss = bright ? '#5da341' : '#488232';
    const hiMoss = bright ? '#7dc55b' : '#5fa045';
    const pebbleCol = bright ? '#c4bdb0' : '#9c9589';

    // Tiny embedded clay stone pebble below moss
    if (seed % 2 === 0) {
      const px = lerp(ax, bx, 0.55);
      const py = lerp(ay, by, 0.55) + this.tileH * 0.36;
      ctx.fillStyle = pebbleCol;
      ctx.beginPath();
      ctx.ellipse(px, py, this.tileW * 0.085, this.tileH * 0.09, 0.18, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wavy draped moss ribbon
    const p1x = lerp(ax, bx, 0.25);
    const p1y = lerp(ay, by, 0.25) + this.tileH * (0.2 + 0.08 * Math.sin(seed));
    const p2x = lerp(ax, bx, 0.52);
    const p2y = lerp(ay, by, 0.52) + this.tileH * (0.26 + 0.07 * Math.cos(seed * 1.7));
    const p3x = lerp(ax, bx, 0.8);
    const p3y = lerp(ay, by, 0.8) + this.tileH * (0.18 + 0.08 * Math.sin(seed * 2.3));

    ctx.beginPath();
    ctx.moveTo(ax, ay - 2);
    ctx.lineTo(bx, by - 2);
    ctx.lineTo(bx, by + 5);
    ctx.quadraticCurveTo(p3x, p3y + 6, p2x, p2y);
    ctx.quadraticCurveTo(p1x, p1y + 5, ax, ay + 4);
    ctx.closePath();
    ctx.fillStyle = deepMoss;
    ctx.fill();

    // Soft highlight rim on top edge of moss
    ctx.beginPath();
    ctx.moveTo(ax, ay - 2);
    ctx.lineTo(bx, by - 2);
    ctx.lineTo(bx, by + 2);
    ctx.quadraticCurveTo(p2x, p2y - 4, ax, ay + 1);
    ctx.closePath();
    ctx.fillStyle = hiMoss;
    ctx.fill();
  }

  /**
   * Renders the NEXT unlockable side expansion wing softly veiled in translucent cloud tiles + a cute 🔒 icon!
   * Pure visual cue — zero text!
   */
  private drawNextLockedWingPreview(ctx: CanvasRenderingContext2D): void {
    if (this.photoMode) return;
    const nextWing = this.getNextLockedWing();
    if (!nextWing) return;

    const pulse = 0.72 + 0.28 * Math.sin(this.elapsed * 2.8);
    let avgX = 0;
    let avgY = 0;

    ctx.save();
    for (const [r, c] of nextWing.tiles) {
      const tPt = this.isoToScreen(r + 0.08, c + 0.08);
      const rPt = this.isoToScreen(r + 0.08, c + 0.92);
      const bPt = this.isoToScreen(r + 0.92, c + 0.92);
      const lPt = this.isoToScreen(r + 0.92, c + 0.08);
      const cx = (tPt.x + bPt.x) * 0.5;
      const cy = (tPt.y + bPt.y) * 0.5;
      avgX += cx;
      avgY += cy;

      // Soft translucent cloud-tile silhouette
      ctx.beginPath();
      ctx.moveTo(tPt.x, tPt.y);
      ctx.lineTo(rPt.x, rPt.y);
      ctx.lineTo(bPt.x, bPt.y);
      ctx.lineTo(lPt.x, lPt.y);
      ctx.closePath();
      ctx.fillStyle = `rgba(255, 252, 245, ${(0.24 * pulse).toFixed(3)})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 248, 224, ${(0.55 * pulse).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Tiny dreamy cloud puff sitting gently on each locked tile
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.52 * pulse).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(cx - 8, cy + 2, this.tileW * 0.13, 0, Math.PI * 2);
      ctx.arc(cx + 4, cy - 3, this.tileW * 0.16, 0, Math.PI * 2);
      ctx.arc(cx + 14, cy + 3, this.tileW * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }

    // Floating tactile lock emblem centered on the next side wing!
    avgX /= nextWing.tiles.length;
    avgY /= nextWing.tiles.length;
    const badgeY = avgY - 8 + Math.sin(this.elapsed * 2.5) * 3.5;

    ctx.fillStyle = 'rgba(255, 249, 239, 0.92)';
    ctx.strokeStyle = '#e5b887';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(avgX - 24, badgeY - 14, 48, 26, 13);
    ctx.fill();
    ctx.stroke();

    ctx.font = '800 13px Nunito, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#7c5c46';
    ctx.fillText(`🔒 +${nextWing.tiles.length}`, avgX, badgeY - 1);
    ctx.restore();
  }

  private drawSynergyArcs(ctx: CanvasRenderingContext2D): void {
    for (const syn of this.activeSynergies) {
      const p1 = this.tileCenter(syn.r1, syn.c1);
      const p2 = this.tileCenter(syn.r2, syn.c2);
      this.drawGlowArc(ctx, p1.x, p1.y - 6, p2.x, p2.y - 6, syn.def.color, false);
    }

    if (this.drag && this.drag.hoverR !== null && this.drag.hoverC !== null) {
      const r = this.drag.hoverR;
      const c = this.drag.hoverC;
      const target = this.board[r][c];
      let previewItem: ItemId | null = null;
      if (!target) {
        previewItem = this.drag.itemId;
      } else if (
        target.itemId === this.drag.itemId &&
        !(this.drag.source === 'board' && this.drag.fromR === r && this.drag.fromC === c) &&
        ITEMS[this.drag.itemId].nextId
      ) {
        previewItem = ITEMS[this.drag.itemId].nextId!;
      }
      if (previewItem) {
        const previews = this.previewSynergiesAt(r, c, previewItem, this.drag.fromR, this.drag.fromC);
        const p1 = this.tileCenter(r, c);
        for (const pr of previews) {
          const p2 = this.tileCenter(pr.nr, pr.nc);
          this.drawGlowArc(ctx, p1.x, p1.y - 8, p2.x, p2.y - 8, '#ffe066', true);
        }
      }
    }
  }

  private drawGlowArc(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    dashed: boolean
  ): void {
    const mx = (x1 + x2) * 0.5;
    const my = (y1 + y2) * 0.5 - 22;
    const pulse = 0.62 + 0.38 * Math.sin(this.elapsed * 4.2);

    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = dashed ? 0.92 : 0.65 * pulse;
    ctx.lineWidth = dashed ? 3.5 : 3;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    if (dashed) {
      ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = -this.elapsed * 26;
    }
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.stroke();

    const f = (this.elapsed * 0.65) % 1;
    const bx = (1 - f) * (1 - f) * x1 + 2 * (1 - f) * f * mx + f * f * x2;
    const by = (1 - f) * (1 - f) * y1 + 2 * (1 - f) * f * my + f * f * y2;
    ctx.fillStyle = '#fffdf0';
    ctx.beginPath();
    ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawDepthSortedWorld(ctx: CanvasRenderingContext2D): void {
    type DrawItem = { depth: number; draw: () => void };
    const list: DrawItem[] = [];

    for (let r = 0; r < GRID_DIM; r++) {
      for (let c = 0; c < GRID_DIM; c++) {
        if (!this.unlocked[r][c]) continue;
        const piece = this.board[r][c];
        if (!piece) continue;
        const isBeingDragged =
          this.drag &&
          this.drag.source === 'board' &&
          this.drag.fromR === r &&
          this.drag.fromC === c;
        list.push({
          depth: r + c + 0.5,
          draw: () => this.drawBoardPiece(ctx, piece, !!isBeingDragged),
        });
      }
    }

    for (const v of this.villagers) {
      list.push({
        depth: v.r + v.c + 0.55,
        draw: () => this.drawVillager(ctx, v),
      });
    }

    list.sort((a, b) => a.depth - b.depth);
    for (const item of list) item.draw();

    // Pure visual (ZERO text!) gentle curved merge cue on first launch!
    if (
      !this.photoMode &&
      this.completedOrders === 0 &&
      !this.drag &&
      this.board[2]?.[2]?.itemId === 'bakery_1' &&
      this.board[3]?.[2]?.itemId === 'bakery_1'
    ) {
      const a = this.tileCenter(3, 2);
      const b = this.tileCenter(2, 2);
      const f = (this.elapsed * 0.78) % 1;
      const mx = (a.x + b.x) * 0.5 - 12;
      const my = (a.y + b.y) * 0.5 - 48;
      const hx = (1 - f) * (1 - f) * a.x + 2 * (1 - f) * f * mx + f * f * b.x;
      const hy = (1 - f) * (1 - f) * (a.y - 22) + 2 * (1 - f) * f * my + f * f * (b.y - 22);

      ctx.save();
      ctx.strokeStyle = 'rgba(255, 232, 128, 0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - 22);
      ctx.quadraticCurveTo(mx, my, b.x, b.y - 22);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = '22px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👆', hx, hy + 4);
      ctx.restore();
    }
  }

  private drawBoardPiece(ctx: CanvasRenderingContext2D, piece: BoardPiece, ghosted: boolean): void {
    const def = ITEMS[piece.itemId];
    const img = this.sprites[def.sprite];
    const center = this.tileCenter(piece.r, piece.c);

    ctx.save();
    if (ghosted) ctx.globalAlpha = 0.28;

    ctx.fillStyle = 'rgba(34, 52, 28, 0.26)';
    ctx.beginPath();
    ctx.ellipse(center.x, center.y + 4, this.tileW * 0.34, this.tileH * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();

    if (def.hasWarmGlow && (this.skyMix.night > 0.08 || this.skyMix.sunset > 0.15)) {
      const intensity = this.skyMix.night * 0.55 + this.skyMix.sunset * 0.28;
      const glowR = this.tileW * (0.55 + 0.08 * Math.sin(this.elapsed * 3 + piece.phase));
      const g = ctx.createRadialGradient(
        center.x,
        center.y - this.tileH * 0.45,
        4,
        center.x,
        center.y - this.tileH * 0.45,
        glowR
      );
      g.addColorStop(0, `rgba(255, 214, 102, ${intensity.toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 200, 90, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(center.x, center.y - this.tileH * 0.45, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    const size = this.tileW * def.scale;
    const swayAngle = def.sways ? Math.sin(this.elapsed * 2.1 + piece.phase) * 0.032 : 0;

    ctx.translate(center.x, center.y + def.yOffset + piece.bounceY);
    ctx.rotate(swayAngle);
    ctx.scale(piece.scaleX, piece.scaleY);

    if (img && img.complete) {
      ctx.drawImage(img, -size * 0.5, -size * 0.86, size, size);
    } else {
      ctx.font = `${Math.round(size * 0.5)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(def.emoji, 0, -size * 0.15);
    }

    // Pure Icon Merge Pulse Halo (zero text!)
    if (
      this.drag &&
      !ghosted &&
      this.drag.hoverR === piece.r &&
      this.drag.hoverC === piece.c &&
      this.drag.itemId === piece.itemId &&
      def.nextId
    ) {
      const pulse = 1 + 0.12 * Math.sin(this.elapsed * 10);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#ff6b5b';
      ctx.strokeStyle = '#fff7e8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -size * 0.88, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✨', 0, -size * 0.88 + 1);
    }

    ctx.restore();
  }

  private drawVillager(ctx: CanvasRenderingContext2D, v: Villager): void {
    const img = this.sprites[v.sprite];
    const bob = this.getIslandBobY();
    const x = this.originX + (v.c - v.r) * (this.tileW * 0.5);
    const y = this.originY + (v.c + v.r) * (this.tileH * 0.5) + bob;
    const hop = v.pauseTimer > 0 ? 0 : Math.abs(Math.sin(v.hopPhase)) * 7;
    const size = this.tileW * 0.44;

    ctx.save();
    ctx.fillStyle = 'rgba(28, 42, 24, 0.25)';
    ctx.beginPath();
    ctx.ellipse(x, y + 2, size * 0.26, size * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(x, y - hop);
    if (v.facingLeft) ctx.scale(-1, 1);
    if (img && img.complete) {
      ctx.drawImage(img, -size * 0.5, -size * 0.92, size, size);
    }
    ctx.restore();

    if (v.emote) {
      ctx.save();
      const bx = x;
      const by = y - size * 1.05 - hop;
      ctx.fillStyle = 'rgba(255, 251, 242, 0.94)';
      ctx.strokeStyle = '#e5b887';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(bx, by, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(v.emote, bx, by + 1);
      ctx.restore();
    }
  }

  private drawHotAirBalloon(ctx: CanvasRenderingContext2D): void {
    const img = this.sprites['hot_air_balloon'];
    const ready = this.isOrderReady();
    const size = Math.max(74, Math.min(120, this.tileW * 1.15));

    const bounds = this.getActiveBounds();
    const leftEdgeX = this.originX + bounds.minX * (this.tileW * 0.5);
    const topEdgeY = this.originY + bounds.minY * (this.tileH * 0.5);

    const baseX = Math.max(size * 0.58, leftEdgeX - size * 0.18);
    const baseY = Math.max(132, topEdgeY + size * 0.18) + Math.sin(this.elapsed * 1.6 + 1) * 8;
    const launchOffset = this.balloonLaunch > 0 ? Math.sin(this.balloonLaunch * 1.9) * -68 : 0;

    const bx = baseX;
    const by = baseY + launchOffset;
    this.balloonRect = { x: bx - size * 0.5, y: by - size * 0.5, w: size, h: size };

    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(Math.sin(this.elapsed * 1.2) * 0.045);

    if (ready) {
      const pulse = 1 + 0.1 * Math.sin(this.elapsed * 6);
      const grad = ctx.createRadialGradient(0, -6, 8, 0, -6, size * 0.65 * pulse);
      grad.addColorStop(0, 'rgba(255, 224, 102, 0.82)');
      grad.addColorStop(1, 'rgba(255, 224, 102, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, -6, size * 0.65 * pulse, 0, Math.PI * 2);
      ctx.fill();
    }

    if (img && img.complete) {
      ctx.drawImage(img, -size * 0.5, -size * 0.5, size, size);
    }

    if (ready && !this.photoMode) {
      const pillY = -size * 0.54 + Math.sin(this.elapsed * 7) * 3;
      ctx.fillStyle = '#37b46a';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, pillY, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '900 14px Nunito, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('✓', 0, pillY + 1);
    }
    ctx.restore();
  }

  private drawDraggingPiece(ctx: CanvasRenderingContext2D): void {
    if (!this.drag) return;
    const def = ITEMS[this.drag.itemId];
    const img = this.sprites[def.sprite];
    const rect = this.canvas.getBoundingClientRect();
    const x = this.drag.pointerX - rect.left;
    const y = this.drag.pointerY - rect.top;
    const size = this.tileW * def.scale * 1.12;

    ctx.save();
    ctx.fillStyle = 'rgba(30, 38, 56, 0.24)';
    ctx.beginPath();
    ctx.ellipse(x, y + 18, size * 0.28, size * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(x, y - 16);
    ctx.rotate(Math.sin(this.elapsed * 9) * 0.04);
    if (img && img.complete) {
      ctx.drawImage(img, -size * 0.5, -size * 0.72, size, size);
    }

    // Pure Icon Synergy Sparkle Badge (zero text!)
    if (this.drag.hoverR !== null && this.drag.hoverC !== null) {
      const r = this.drag.hoverR;
      const c = this.drag.hoverC;
      const target = this.board[r][c];
      if (!target) {
        const syns = this.previewSynergiesAt(r, c, this.drag.itemId, this.drag.fromR, this.drag.fromC);
        if (syns.length > 0) {
          ctx.fillStyle = '#f59e0b';
          ctx.strokeStyle = '#fff7e8';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(0, -size * 0.72, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.font = '14px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(syns[0].syn.icon, 0, -size * 0.72 + 1);
        }
      }
    }
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const progress = p.life / p.maxLife;
      const alpha = p.alpha * (1 - progress);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);

      if (p.kind === 'smoke') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'petal') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'heart') {
        ctx.fillStyle = p.color;
        const s = p.size * 0.65;
        ctx.beginPath();
        ctx.moveTo(0, s);
        ctx.bezierCurveTo(-s * 1.5, -s * 0.4, -s * 0.7, -s * 1.5, 0, -s * 0.4);
        ctx.bezierCurveTo(s * 0.7, -s * 1.5, s * 1.5, -s * 0.4, 0, s);
        ctx.fill();
      } else if (p.kind === 'confetti') {
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.5, -p.size * 0.3, p.size, p.size * 0.6);
      } else {
        ctx.fillStyle = p.color;
        const s = p.size;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.quadraticCurveTo(0, 0, s, 0);
        ctx.quadraticCurveTo(0, 0, 0, s);
        ctx.quadraticCurveTo(0, 0, -s, 0);
        ctx.quadraticCurveTo(0, 0, 0, -s);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D): void {
    for (const fl of this.floats) {
      const f = fl.life / fl.maxLife;
      const alpha = f < 0.7 ? 1 : 1 - (f - 0.7) / 0.3;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = `900 ${Math.round(15 * fl.scale)}px Nunito, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(42, 28, 16, 0.72)';
      ctx.strokeText(fl.text, fl.x, fl.y);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x, fl.y);
      ctx.restore();
    }
  }

  // === SAVE / LOAD ===
  public saveGame(): void {
    const boardData: Array<{ r: number; c: number; itemId: ItemId }> = [];
    for (let r = 0; r < GRID_DIM; r++) {
      for (let c = 0; c < GRID_DIM; c++) {
        const piece = this.board[r][c];
        if (piece) boardData.push({ r, c, itemId: piece.itemId });
      }
    }
    const save: SaveState = {
      version: 2,
      coins: this.coins,
      stars: this.stars,
      orderIndex: this.orderIndex,
      completedOrders: this.completedOrders,
      freeCapsules: this.freeCapsules,
      capsuleCost: this.capsuleCost,
      timeOfDay: this.timeOfDay,
      lang: this.lang,
      soundOn: this.audio.enabled,
      unlockedWings: this.unlockedWings,
      discoveredItems: Array.from(this.discoveredItems),
      discoveredSynergies: Array.from(this.discoveredSynergies),
      board: boardData,
      tray: this.tray.map((s) => (s ? { itemId: s.itemId, isCrate: s.isCrate } : null)),
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch {
      // ignore
    }
  }

  private loadGame(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw) as SaveState;
      if (!data || data.version !== 2 || !Array.isArray(data.board)) return false;

      this.resetGridArrays();
      this.coins = data.coins ?? 120;
      this.stars = data.stars ?? 0;
      this.orderIndex = data.orderIndex ?? 0;
      this.completedOrders = data.completedOrders ?? 0;
      this.freeCapsules = data.freeCapsules ?? 3;
      this.capsuleCost = data.capsuleCost ?? 20;
      this.timeOfDay = data.timeOfDay ?? 'day';
      this.lang = data.lang ?? 'tr';
      this.audio.enabled = data.soundOn ?? true;
      this.unlockedWings = Math.max(0, Math.min(EXPANSION_WINGS.length, data.unlockedWings ?? 0));
      this.applyUnlockedMask(this.unlockedWings);

      this.discoveredItems = new Set(data.discoveredItems ?? []);
      this.discoveredSynergies = new Set(data.discoveredSynergies ?? []);

      for (const cell of data.board) {
        if (this.isUnlocked(cell.r, cell.c) && ITEMS[cell.itemId]) {
          this.placeNewPiece(cell.r, cell.c, cell.itemId, false);
        }
      }
      this.tray = [0, 1, 2].map((i) => {
        const s = data.tray?.[i];
        return s && ITEMS[s.itemId] ? { uid: uid(), itemId: s.itemId, isCrate: !!s.isCrate } : null;
      });
      return true;
    } catch {
      return false;
    }
  }
}
