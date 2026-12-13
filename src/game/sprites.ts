export const SPRITE_KEYS = [
  'bakery_1',
  'bakery_2',
  'bakery_3',
  'bakery_4',
  'grain_1',
  'grain_2',
  'grain_3',
  'grain_4',
  'nature_1',
  'nature_2',
  'nature_3',
  'nature_4',
  'harbor_1',
  'harbor_2',
  'harbor_3',
  'harbor_4',
  'hot_air_balloon',
  'cloud_crate',
  'villager_baker',
  'villager_gardener',
] as const;

export type SpriteKey = (typeof SPRITE_KEYS)[number];
export type SpriteMap = Partial<Record<string, HTMLImageElement>>;

export async function loadAllSprites(): Promise<SpriteMap> {
  const map: SpriteMap = {};
  await Promise.all(
    SPRITE_KEYS.map(
      (key) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.decoding = 'async';
          img.onload = () => {
            map[key] = img;
            resolve();
          };
          img.onerror = () => {
            console.warn(`[Cloudbox] Failed to load sprite: ${key}`);
            resolve();
          };
          img.src = `./sprites/${key}.png`;
        })
    )
  );
  return map;
}
