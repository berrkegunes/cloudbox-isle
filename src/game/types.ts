export type ChainId = 'bakery' | 'grain' | 'nature' | 'harbor';

export type ItemId =
  | 'bakery_1'
  | 'bakery_2'
  | 'bakery_3'
  | 'bakery_4'
  | 'grain_1'
  | 'grain_2'
  | 'grain_3'
  | 'grain_4'
  | 'nature_1'
  | 'nature_2'
  | 'nature_3'
  | 'nature_4'
  | 'harbor_1'
  | 'harbor_2'
  | 'harbor_3'
  | 'harbor_4';

export type Lang = 'tr' | 'en';
export type TimeOfDay = 'day' | 'sunset' | 'night';

export interface LocalizedText {
  tr: string;
  en: string;
}

export interface ItemDef {
  id: ItemId;
  chain: ChainId;
  level: 1 | 2 | 3 | 4;
  nextId?: ItemId;
  name: LocalizedText;
  sprite: string;
  incomePerMin: number;
  sellValue: number;
  scale: number;
  yOffset: number;
  hasChimney?: boolean;
  hasWarmGlow?: boolean;
  sways?: boolean;
  emoji: string;
}

export type SynergyId =
  | 'warm_croissant'
  | 'sakura_tea'
  | 'royal_showcase'
  | 'night_harbor'
  | 'peaceful_park'
  | 'golden_harvest';

export type SynergyTheme = 'croissant' | 'petals' | 'rainbow' | 'amber' | 'butterflies' | 'gold';

export interface SynergyDef {
  id: SynergyId;
  name: LocalizedText;
  desc: LocalizedText;
  itemA: ItemId[];
  itemB: ItemId[];
  bonusIncomePerMin: number;
  discoverReward: number;
  theme: SynergyTheme;
  color: string;
  icon: string;
}

export interface ActiveSynergy {
  def: SynergyDef;
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  key: string;
}

export interface OrderRequirement {
  type: 'item' | 'synergy';
  itemId?: ItemId;
  synergyId?: SynergyId;
  count: number;
}

export interface OrderDef {
  id: string;
  title: LocalizedText;
  reqs: OrderRequirement[];
  coinReward: number;
  starReward: number;
  unlocksWingIndex?: number; // unlocks a side wing on the island!
}

export interface ExpansionWing {
  id: string;
  name: LocalizedText;
  tiles: Array<[number, number]>;
}

export interface BoardPiece {
  uid: string;
  itemId: ItemId;
  r: number;
  c: number;
  scaleX: number;
  scaleY: number;
  bounceY: number;
  velScale: number;
  phase: number;
}

export interface TraySlot {
  uid: string;
  itemId: ItemId;
  isCrate?: boolean;
}

export interface Villager {
  id: string;
  sprite: 'villager_baker' | 'villager_gardener';
  r: number;
  c: number;
  targetR: number;
  targetC: number;
  progress: number;
  pauseTimer: number;
  hopPhase: number;
  emote: string | null;
  emoteTimer: number;
  facingLeft: boolean;
}

export interface SaveState {
  version: number;
  coins: number;
  stars: number;
  orderIndex: number;
  completedOrders: number;
  freeCapsules: number;
  capsuleCost: number;
  timeOfDay: TimeOfDay;
  lang: Lang;
  soundOn: boolean;
  unlockedWings: number; // 0..EXPANSION_WINGS.length
  discoveredItems: ItemId[];
  discoveredSynergies: SynergyId[];
  board: Array<{ r: number; c: number; itemId: ItemId }>;
  tray: Array<{ itemId: ItemId; isCrate?: boolean } | null>;
}
