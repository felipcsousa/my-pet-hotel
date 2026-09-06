// assetManifest.ts — single source of truth for every art asset path in the game.
// Pure TypeScript + data only: no Phaser import, no side effects (TDD §71 stable keys).
// Paths are relative to the Vite `public/` root, e.g. 'assets/cats/orange-tabby/idle_1.png'.

// Single source das variantes vive em types/game.ts (CatVisualId deriva dela).
// VERDADE DUPLA: espelha os ids de CAT_VARIANTS em tools/generate-art.mjs — mudou um ⇒ mudar o outro.
import { CAT_VARIANT_IDS, type CatVisualId } from '../types/game';
export { CAT_VARIANT_IDS };

export type CatVariant = CatVisualId;

export type CatAnimation = 'idle' | 'walk' | 'sleep' | 'interact';

export interface CatAnimPaths {
  idle: string[];
  walk: string[];
  sleep: string[];
  interact: string[];
}

// VERDADE DUPLA: espelha CAT_ANIMS em tools/generate-art.mjs — mudou um ⇒ mudar o outro.
const CAT_ANIM_FRAME_COUNTS: Record<CatAnimation, number> = {
  idle: 2,
  walk: 4,
  sleep: 2,
  interact: 4,
};

function buildCatAssets(): Record<CatVariant, CatAnimPaths> {
  const map = {} as Record<CatVariant, CatAnimPaths>;
  for (const variant of CAT_VARIANT_IDS) {
    const anims = {} as CatAnimPaths;
    for (const anim of Object.keys(CAT_ANIM_FRAME_COUNTS) as CatAnimation[]) {
      const frames: string[] = [];
      for (let f = 1; f <= CAT_ANIM_FRAME_COUNTS[anim]; f++) {
        frames.push(`assets/cats/${variant}/${anim}_${f}.png`);
      }
      anims[anim] = frames;
    }
    map[variant] = anims;
  }
  return map;
}

export const catAssets: Record<CatVariant, CatAnimPaths> = buildCatAssets();

export const FURNITURE_IDS = [
  'bowl-simple',
  'bowl-premium',
  'bed-cushion',
  'bed-basic',
  'bed-sofa',
  'toy-ball',
  'toy-feather',
  'toy-mouse',
  'hideout-box',
  'hideout-house',
  'scratcher-small',
  'scratcher-tower',
  'decor-rug',
  'decor-plant',
  'decor-painting',
] as const;

export type FurnitureId = (typeof FURNITURE_IDS)[number];

export const furnitureAssets: Record<FurnitureId, string> = Object.fromEntries(
  FURNITURE_IDS.map((id) => [id, `assets/furniture/${id}.png`])
) as Record<FurnitureId, string>;

// Partes de cenário da sala (a moldura é desenhada com Graphics na RoomView — não é asset).
export const ROOM_IDS = ['wall', 'floor', 'window', 'door'] as const;

// RoomPartId (evita colisão latente com o RoomId canônico de types/game.ts).
export type RoomPartId = (typeof ROOM_IDS)[number];

export const roomAssets: Record<RoomPartId, string> = Object.fromEntries(
  ROOM_IDS.map((id) => [id, `assets/rooms/${id}.png`])
) as Record<RoomPartId, string>;

export const UI_IDS = [
  'icon-food',
  'icon-energy',
  'icon-fun',
  'icon-stress',
  'particle-heart',
  'particle-star',
  'particle-dust',
  'particle-zzz',
  'particle-crumbs',
] as const;

export type UiId = (typeof UI_IDS)[number];

export const uiAssets: Record<UiId, string> = Object.fromEntries(
  UI_IDS.map((id) => [id, `assets/ui/${id}.png`])
) as Record<UiId, string>;

export interface PreloadEntry {
  key: string;
  path: string;
}

/**
 * Unique key -> path list covering every game asset, for the BootScene to load.
 * Keys are stable and namespaced: cat_<variant>_<anim>_<n>, furniture_<id>,
 * room_<id>, ui_<id>.
 */
export function collectPreloadList(): PreloadEntry[] {
  const list: PreloadEntry[] = [];
  const seen = new Set<string>();
  const push = (key: string, path: string) => {
    if (seen.has(key)) return;
    seen.add(key);
    list.push({ key, path });
  };

  for (const variant of CAT_VARIANT_IDS) {
    for (const anim of Object.keys(CAT_ANIM_FRAME_COUNTS) as CatAnimation[]) {
      catAssets[variant][anim].forEach((path, i) => {
        push(`cat_${variant}_${anim}_${i + 1}`, path);
      });
    }
  }
  for (const id of FURNITURE_IDS) push(`furniture_${id}`, furnitureAssets[id]);
  for (const id of ROOM_IDS) push(`room_${id}`, roomAssets[id]);
  for (const id of UI_IDS) push(`ui_${id}`, uiAssets[id]);

  return list;
}
