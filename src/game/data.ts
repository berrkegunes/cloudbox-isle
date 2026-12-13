import { ChainId, ExpansionWing, ItemDef, ItemId, Lang, OrderDef, SynergyDef, SynergyId } from './types';

export const GRID_DIM = 6; // 6x6 coordinate space; starter core is 4x4 at [1..4, 1..4]

export const STARTER_TILES: Array<[number, number]> = (() => {
  const list: Array<[number, number]> = [];
  for (let r = 1; r <= 4; r++) {
    for (let c = 1; c <= 4; c++) {
      list.push([r, c]);
    }
  }
  return list;
})();

/**
 * Progressive side-wing expansions unlocked one-by-one as the player completes Balloon Quests!
 * Grows organically to the right, left, upper garden, front pier, and outer sky balconies.
 */
export const EXPANSION_WINGS: ExpansionWing[] = [
  {
    id: 'east_terrace',
    name: { tr: 'Doğu Terası', en: 'East Terrace' },
    tiles: [
      [1, 5],
      [2, 5],
      [3, 5],
    ],
  },
  {
    id: 'west_wing',
    name: { tr: 'Batı Kanadı', en: 'West Wing' },
    tiles: [
      [2, 0],
      [3, 0],
      [4, 0],
    ],
  },
  {
    id: 'north_garden',
    name: { tr: 'Sakura Bahçesi', en: 'Sakura Garden' },
    tiles: [
      [0, 1],
      [0, 2],
      [0, 3],
    ],
  },
  {
    id: 'south_pier',
    name: { tr: 'Güney İskelesi', en: 'South Sky Pier' },
    tiles: [
      [5, 2],
      [5, 3],
      [5, 4],
    ],
  },
  {
    id: 'sky_balconies',
    name: { tr: 'Bulut Balkonları', en: 'Sky Balconies' },
    tiles: [
      [0, 4],
      [0, 5],
      [1, 0],
      [4, 5],
    ],
  },
  {
    id: 'grand_corners',
    name: { tr: 'Büyük Gökyüzü Adası', en: 'Grand Sky Isle' },
    tiles: [
      [0, 0],
      [5, 0],
      [5, 1],
      [5, 5],
    ],
  },
];

export const ITEMS: Record<ItemId, ItemDef> = {
  // === CHAIN 1: BAKERY & CAFÉ ===
  bakery_1: {
    id: 'bakery_1',
    chain: 'bakery',
    level: 1,
    nextId: 'bakery_2',
    name: { tr: 'Küçük Kulübe', en: 'Cozy Cottage' },
    sprite: 'bakery_1',
    incomePerMin: 6,
    sellValue: 8,
    scale: 1.02,
    yOffset: 4,
    hasWarmGlow: true,
    emoji: '🏠',
  },
  bakery_2: {
    id: 'bakery_2',
    chain: 'bakery',
    level: 2,
    nextId: 'bakery_3',
    name: { tr: 'Taş Fırın', en: 'Stone Bakery' },
    sprite: 'bakery_2',
    incomePerMin: 16,
    sellValue: 22,
    scale: 1.12,
    yOffset: 4,
    hasChimney: true,
    hasWarmGlow: true,
    emoji: '🥖',
  },
  bakery_3: {
    id: 'bakery_3',
    chain: 'bakery',
    level: 3,
    nextId: 'bakery_4',
    name: { tr: 'Sıcak Çay Evi', en: 'Warm Tea House' },
    sprite: 'bakery_3',
    incomePerMin: 38,
    sellValue: 52,
    scale: 1.16,
    yOffset: 4,
    hasChimney: true,
    hasWarmGlow: true,
    emoji: '🍵',
  },
  bakery_4: {
    id: 'bakery_4',
    chain: 'bakery',
    level: 4,
    name: { tr: 'Gökyüzü Pastanesi', en: 'Sky Patisserie' },
    sprite: 'bakery_4',
    incomePerMin: 90,
    sellValue: 130,
    scale: 1.24,
    yOffset: 5,
    hasWarmGlow: true,
    emoji: '🍰',
  },

  // === CHAIN 2: GRAIN & WINDMILL ===
  grain_1: {
    id: 'grain_1',
    chain: 'grain',
    level: 1,
    nextId: 'grain_2',
    name: { tr: 'Buğday Demeti', en: 'Wheat Sheaf' },
    sprite: 'grain_1',
    incomePerMin: 5,
    sellValue: 8,
    scale: 0.86,
    yOffset: 2,
    sways: true,
    emoji: '🌾',
  },
  grain_2: {
    id: 'grain_2',
    chain: 'grain',
    level: 2,
    nextId: 'grain_3',
    name: { tr: 'Rüzgâr Değirmeni', en: 'Wooden Windmill' },
    sprite: 'grain_2',
    incomePerMin: 15,
    sellValue: 20,
    scale: 1.16,
    yOffset: 4,
    emoji: '🌬️',
  },
  grain_3: {
    id: 'grain_3',
    chain: 'grain',
    level: 3,
    nextId: 'grain_4',
    name: { tr: 'Altın Tahıl Silosu', en: 'Golden Grain Silo' },
    sprite: 'grain_3',
    incomePerMin: 36,
    sellValue: 48,
    scale: 1.12,
    yOffset: 4,
    hasWarmGlow: true,
    emoji: '🏛️',
  },
  grain_4: {
    id: 'grain_4',
    chain: 'grain',
    level: 4,
    name: { tr: 'Güneş Yel Değirmeni', en: 'Sun Windmill Palace' },
    sprite: 'grain_4',
    incomePerMin: 86,
    sellValue: 120,
    scale: 1.24,
    yOffset: 4,
    hasWarmGlow: true,
    emoji: '☀️',
  },

  // === CHAIN 3: NATURE & BOTANY ===
  nature_1: {
    id: 'nature_1',
    chain: 'nature',
    level: 1,
    nextId: 'nature_2',
    name: { tr: 'Yeşil Fide', en: 'Mint Seedling' },
    sprite: 'nature_1',
    incomePerMin: 5,
    sellValue: 8,
    scale: 0.8,
    yOffset: 0,
    sways: true,
    emoji: '🌱',
  },
  nature_2: {
    id: 'nature_2',
    chain: 'nature',
    level: 2,
    nextId: 'nature_3',
    name: { tr: 'Çiçekli Çalı', en: 'Flowering Bush' },
    sprite: 'nature_2',
    incomePerMin: 14,
    sellValue: 20,
    scale: 0.92,
    yOffset: 2,
    sways: true,
    emoji: '🌼',
  },
  nature_3: {
    id: 'nature_3',
    chain: 'nature',
    level: 3,
    nextId: 'nature_4',
    name: { tr: 'Kiraz Ağacı', en: 'Sakura Tree' },
    sprite: 'nature_3',
    incomePerMin: 34,
    sellValue: 48,
    scale: 1.18,
    yOffset: 3,
    sways: true,
    emoji: '🌸',
  },
  nature_4: {
    id: 'nature_4',
    chain: 'nature',
    level: 4,
    name: { tr: 'Büyülü Sakura', en: 'Sakura Spirit Tree' },
    sprite: 'nature_4',
    incomePerMin: 84,
    sellValue: 120,
    scale: 1.28,
    yOffset: 4,
    hasWarmGlow: true,
    sways: true,
    emoji: '🏮',
  },

  // === CHAIN 4: LIGHT & HARBOR ===
  harbor_1: {
    id: 'harbor_1',
    chain: 'harbor',
    level: 1,
    nextId: 'harbor_2',
    name: { tr: 'Ahşap Fener', en: 'Lantern Post' },
    sprite: 'harbor_1',
    incomePerMin: 6,
    sellValue: 8,
    scale: 0.92,
    yOffset: 2,
    hasWarmGlow: true,
    emoji: '🕯️',
  },
  harbor_2: {
    id: 'harbor_2',
    chain: 'harbor',
    level: 2,
    nextId: 'harbor_3',
    name: { tr: 'Çiçekli Bank', en: 'Park Bench' },
    sprite: 'harbor_2',
    incomePerMin: 15,
    sellValue: 22,
    scale: 1.02,
    yOffset: 2,
    hasWarmGlow: true,
    emoji: '🪑',
  },
  harbor_3: {
    id: 'harbor_3',
    chain: 'harbor',
    level: 3,
    nextId: 'harbor_4',
    name: { tr: 'Bulut İskelesi', en: 'Cloud Pier' },
    sprite: 'harbor_3',
    incomePerMin: 36,
    sellValue: 50,
    scale: 1.14,
    yOffset: 6,
    hasWarmGlow: true,
    emoji: '⚓',
  },
  harbor_4: {
    id: 'harbor_4',
    chain: 'harbor',
    level: 4,
    name: { tr: 'Yıldız Feneri', en: 'Starlight Lighthouse' },
    sprite: 'harbor_4',
    incomePerMin: 92,
    sellValue: 135,
    scale: 1.28,
    yOffset: 4,
    hasWarmGlow: true,
    emoji: '🗼',
  },
};

export const CHAIN_ORDER: ChainId[] = ['bakery', 'grain', 'nature', 'harbor'];

export const CHAIN_ITEMS: Record<ChainId, ItemId[]> = {
  bakery: ['bakery_1', 'bakery_2', 'bakery_3', 'bakery_4'],
  grain: ['grain_1', 'grain_2', 'grain_3', 'grain_4'],
  nature: ['nature_1', 'nature_2', 'nature_3', 'nature_4'],
  harbor: ['harbor_1', 'harbor_2', 'harbor_3', 'harbor_4'],
};

export const CHAIN_NAMES: Record<ChainId, { tr: string; en: string; icon: string }> = {
  bakery: { tr: 'Fırın & Kafe', en: 'Bakery & Café', icon: '🥐' },
  grain: { tr: 'Tahıl & Değirmen', en: 'Grain & Mill', icon: '🌾' },
  nature: { tr: 'Doğa & Sakura', en: 'Nature & Sakura', icon: '🌸' },
  harbor: { tr: 'Işık & Liman', en: 'Light & Harbor', icon: '🏮' },
};

export const SYNERGIES: SynergyDef[] = [
  {
    id: 'warm_croissant',
    name: { tr: 'Sıcak Kruvasan', en: 'Warm Croissant' },
    desc: {
      tr: 'Rüzgâr Değirmeni + Taş Fırın yan yana',
      en: 'Windmill + Stone Bakery adjacent',
    },
    itemA: ['grain_2', 'grain_4'],
    itemB: ['bakery_2'],
    bonusIncomePerMin: 28,
    discoverReward: 50,
    theme: 'croissant',
    color: '#ffb74d',
    icon: '🥐',
  },
  {
    id: 'sakura_tea',
    name: { tr: 'Sakura Çayı', en: 'Sakura Tea' },
    desc: {
      tr: 'Kiraz Ağacı + Sıcak Çay Evi yan yana',
      en: 'Sakura Tree + Warm Tea House adjacent',
    },
    itemA: ['nature_3', 'nature_4'],
    itemB: ['bakery_3'],
    bonusIncomePerMin: 55,
    discoverReward: 85,
    theme: 'petals',
    color: '#ff8fb1',
    icon: '🍵',
  },
  {
    id: 'peaceful_park',
    name: { tr: 'Huzur Parkı', en: 'Peaceful Park' },
    desc: {
      tr: 'Çiçekli Çalı/Kiraz + Çiçekli Bank yan yana',
      en: 'Flowering Bush/Sakura + Park Bench adjacent',
    },
    itemA: ['nature_2', 'nature_3', 'nature_4'],
    itemB: ['harbor_2'],
    bonusIncomePerMin: 26,
    discoverReward: 45,
    theme: 'butterflies',
    color: '#7cd992',
    icon: '🦋',
  },
  {
    id: 'night_harbor',
    name: { tr: 'Yıldız Limanı', en: 'Starlight Harbor' },
    desc: {
      tr: 'Bulut İskelesi + Fener yan yana',
      en: 'Cloud Pier + Lantern/Lighthouse adjacent',
    },
    itemA: ['harbor_3'],
    itemB: ['harbor_1', 'harbor_4'],
    bonusIncomePerMin: 52,
    discoverReward: 80,
    theme: 'amber',
    color: '#ffd166',
    icon: '⚓',
  },
  {
    id: 'golden_harvest',
    name: { tr: 'Altın Hasat', en: 'Golden Harvest' },
    desc: {
      tr: 'Tahıl Silosu/Güneş Değirmeni + Pastane yan yana',
      en: 'Grain Silo/Sun Windmill + Sky Patisserie adjacent',
    },
    itemA: ['grain_3', 'grain_4'],
    itemB: ['bakery_4'],
    bonusIncomePerMin: 110,
    discoverReward: 140,
    theme: 'gold',
    color: '#ffca3a',
    icon: '🌟',
  },
  {
    id: 'royal_showcase',
    name: { tr: 'Kraliyet Vitrini', en: 'Royal Showcase' },
    desc: {
      tr: 'Gökyüzü Pastanesi + Büyülü Sakura yan yana',
      en: 'Sky Patisserie + Sakura Spirit Tree adjacent',
    },
    itemA: ['bakery_4'],
    itemB: ['nature_4'],
    bonusIncomePerMin: 145,
    discoverReward: 200,
    theme: 'rainbow',
    color: '#f48fb1',
    icon: '👑',
  },
];

export const SYNERGY_MAP: Record<SynergyId, SynergyDef> = SYNERGIES.reduce((acc, s) => {
  acc[s.id] = s;
  return acc;
}, {} as Record<SynergyId, SynergyDef>);

export const ORDERS: OrderDef[] = [
  {
    id: 'ord_1',
    title: { tr: 'İlk Fırın Kokusu', en: 'First Bakery Aroma' },
    reqs: [{ type: 'item', itemId: 'bakery_2', count: 1 }],
    coinReward: 65,
    starReward: 1,
    unlocksWingIndex: 0, // +3 East Terrace!
  },
  {
    id: 'ord_2',
    title: { tr: 'Sıcak Kruvasan', en: 'Warm Croissant' },
    reqs: [{ type: 'synergy', synergyId: 'warm_croissant', count: 1 }],
    coinReward: 95,
    starReward: 1,
    unlocksWingIndex: 1, // +3 West Wing!
  },
  {
    id: 'ord_3',
    title: { tr: 'Huzur Parkı', en: 'Peaceful Park' },
    reqs: [
      { type: 'synergy', synergyId: 'peaceful_park', count: 1 },
      { type: 'item', itemId: 'nature_3', count: 1 },
    ],
    coinReward: 130,
    starReward: 1,
    unlocksWingIndex: 2, // +3 Sakura Garden!
  },
  {
    id: 'ord_4',
    title: { tr: 'Sakura Çayı', en: 'Sakura Tea' },
    reqs: [{ type: 'synergy', synergyId: 'sakura_tea', count: 1 }],
    coinReward: 180,
    starReward: 1,
    unlocksWingIndex: 3, // +3 South Pier!
  },
  {
    id: 'ord_5',
    title: { tr: 'Yıldız Limanı', en: 'Starlight Harbor' },
    reqs: [
      { type: 'synergy', synergyId: 'night_harbor', count: 1 },
      { type: 'item', itemId: 'grain_3', count: 1 },
    ],
    coinReward: 260,
    starReward: 1,
    unlocksWingIndex: 4, // +4 Sky Balconies!
  },
  {
    id: 'ord_6',
    title: { tr: 'Gökyüzü Pastanesi', en: 'Sky Patisserie' },
    reqs: [{ type: 'item', itemId: 'bakery_4', count: 1 }],
    coinReward: 380,
    starReward: 1,
    unlocksWingIndex: 5, // +4 Grand Sky Isle!
  },
  {
    id: 'ord_7',
    title: { tr: 'Altın Hasat', en: 'Golden Harvest' },
    reqs: [{ type: 'synergy', synergyId: 'golden_harvest', count: 1 }],
    coinReward: 500,
    starReward: 1,
  },
  {
    id: 'ord_8',
    title: { tr: 'Kraliyet Vitrini', en: 'Royal Showcase' },
    reqs: [{ type: 'synergy', synergyId: 'royal_showcase', count: 1 }],
    coinReward: 750,
    starReward: 2,
  },
];

export const UI_STRINGS: Record<string, Record<Lang, string>> = {
  bookTitle: { tr: '📖 Keşif Defteri', en: '📖 Discovery Book' },
  tabSynergies: { tr: '✨ Sinerjiler', en: '✨ Synergies' },
  tabChains: { tr: '🧩 Zincirler', en: '🧩 Chains' },
  discovered: { tr: '✓', en: '✓' },
  perMin: { tr: '/dk', en: '/m' },
  resetIsle: { tr: '↺ Sıfırla', en: '↺ Reset' },
};

export function t(key: string, lang: Lang): string {
  return UI_STRINGS[key]?.[lang] ?? key;
}

export function matchSynergyPair(a: ItemId, b: ItemId): SynergyDef | null {
  for (const syn of SYNERGIES) {
    const ab = syn.itemA.includes(a) && syn.itemB.includes(b);
    const ba = syn.itemA.includes(b) && syn.itemB.includes(a);
    if (ab || ba) return syn;
  }
  return null;
}
