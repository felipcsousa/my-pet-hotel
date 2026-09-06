// textures.ts — chaves estáveis + garantia de texturas em cena.
// A arte real são os PNGs commitados em public/assets (gerados pelo pipeline
// tools/generate-art.mjs). Aqui NÃO há arte procedural: quem faltar recebe UM
// fallback genérico (retângulo arredondado com tint derivado de hash da chave)
// — degradado visível e honesto. As FX internas (sombra/anel/slot/sujeira/
// cadeado) não estão no manifest e são sempre geradas aqui.

import type Phaser from "phaser";
import {
  catAssets,
  collectPreloadList,
  type CatAnimation,
  type CatAnimPaths
} from "./assetManifest";

// ---------------------------------------------------------------------------
// Chaves
// ---------------------------------------------------------------------------

export function catFrameKey(variant: string, anim: CatAnimation, frame: number): string {
  return `cat_${variant}_${anim}_${frame}`;
}

export function catAnimKey(variant: string, anim: CatAnimation): string {
  return `anim_cat_${variant}_${anim}`;
}

export function furnitureKey(furnitureId: string): string {
  return `furniture_${furnitureId}`;
}

export function uiTextureKey(uiId: string): string {
  return `ui_${uiId}`;
}

/** Chaves das partes de cenário da sala (a moldura é desenhada com Graphics na RoomView). */
export const ROOM_TEX = {
  wall: "room_wall",
  floor: "room_floor",
  window: "room_window",
  door: "room_door"
} as const;

/** Chaves de FX internas usadas pelas views. */
export const FX_KEYS = {
  shadow: "fx_shadow",
  ring: "fx_ring",
  slot: "fx_slot",
  dirt: "fx_dirt",
  lock: "fx_lock",
  glow: "fx_glow",
  puff: "fx_puff"
} as const;

// ---------------------------------------------------------------------------
// Garantia de texturas
// ---------------------------------------------------------------------------

/** Garante UMA chave: se faltar, gera o fallback genérico (bloco colorido). */
export function ensureFallbackTexture(scene: Phaser.Scene, key: string): void {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({}, false);
  g.fillStyle(tintFromKey(key), 1);
  g.fillRoundedRect(4, 4, 56, 56, 10);
  g.lineStyle(3, 0x4a3728, 1);
  g.strokeRoundedRect(4, 4, 56, 56, 10);
  g.generateTexture(key, 64, 64);
  g.destroy();
}

/** Garante toda a lista de preload do manifest + texturas internas de FX. */
export function ensureGameTextures(scene: Phaser.Scene): void {
  ensureFxTextures(scene);
  for (const entry of collectPreloadList()) {
    ensureFallbackTexture(scene, entry.key);
  }
}

let pathToKeyCache: Map<string, string> | null = null;

function pathToKeyMap(): Map<string, string> {
  if (!pathToKeyCache) {
    pathToKeyCache = new Map<string, string>();
    for (const entry of collectPreloadList()) pathToKeyCache.set(entry.path, entry.key);
  }
  return pathToKeyCache;
}

/** Cria as animações stepped 6–8 FPS (ART §21-22, GRD §48/§50) — só com frames existentes. */
export function ensureCatAnimations(scene: Phaser.Scene): void {
  const keyMap = pathToKeyMap();
  const frameRates: Record<CatAnimation, number> = { idle: 6, sleep: 6, walk: 7, interact: 7 };
  for (const [variant, set] of Object.entries(catAssets) as Array<[string, CatAnimPaths]>) {
    for (const anim of Object.keys(frameRates) as CatAnimation[]) {
      const animKey = catAnimKey(variant, anim);
      if (scene.anims.exists(animKey)) continue;
      const frameKeys = set[anim]
        .map(path => keyMap.get(path))
        .filter((key): key is string => typeof key === "string" && scene.textures.exists(key));
      if (frameKeys.length === 0) continue;
      scene.anims.create({
        key: animKey,
        frames: frameKeys.map(key => ({ key })),
        frameRate: frameRates[anim],
        repeat: -1
      });
    }
  }
}

/** Tint estável e distinto por chave (hash → matiz em HSV, S/V fixos e legíveis). */
function tintFromKey(key: string): number {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) % 1000003;
  const h = (hash % 360) / 360;
  const s = 0.42;
  const v = 0.76;
  const sector = Math.floor(h * 6);
  const f = h * 6 - sector;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  const rgb = [
    [v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]
  ][sector % 6];
  const [r, g, b] = rgb;
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
}

// ---------------------------------------------------------------------------
// FX internas (sombras, anel de seleção, marcadores de slot, sujeira, cadeado)
// ---------------------------------------------------------------------------

function ensureFxTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists(FX_KEYS.shadow)) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0x4a3728, 0.18);
    g.fillEllipse(36, 10, 64, 15);
    g.fillStyle(0x4a3728, 0.22);
    g.fillEllipse(36, 10, 44, 10);
    g.generateTexture(FX_KEYS.shadow, 72, 20);
    g.destroy();
  }
  if (!scene.textures.exists(FX_KEYS.ring)) {
    const g = scene.make.graphics({}, false);
    g.lineStyle(2, 0xf6d9a8, 0.5);
    g.strokeEllipse(52, 22, 102, 41);
    g.lineStyle(4, 0xe8a24d, 0.95);
    g.strokeEllipse(52, 22, 96, 36);
    g.generateTexture(FX_KEYS.ring, 104, 44);
    g.destroy();
  }
  if (!scene.textures.exists(FX_KEYS.slot)) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0xc98a4b, 0.12);
    g.fillRoundedRect(2, 2, 60, 48, 10);
    g.lineStyle(2.5, 0xc98a4b, 0.9);
    g.strokeRoundedRect(2, 2, 60, 48, 10);
    g.lineStyle(3, 0xc98a4b, 0.9);
    g.beginPath();
    g.moveTo(26, 26);
    g.lineTo(38, 26);
    g.moveTo(32, 20);
    g.lineTo(32, 32);
    g.strokePath();
    g.generateTexture(FX_KEYS.slot, 64, 52);
    g.destroy();
  }
  if (!scene.textures.exists(FX_KEYS.dirt)) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0x8a7355, 0.85);
    g.fillEllipse(8, 9, 10, 6);
    g.fillEllipse(15, 7, 8, 5);
    g.generateTexture(FX_KEYS.dirt, 22, 14);
    g.destroy();
  }
  if (!scene.textures.exists(FX_KEYS.lock)) {
    const g = scene.make.graphics({}, false);
    // argola: círculo completo contornado; a metade inferior é coberta pelo corpo.
    g.lineStyle(3.5, 0x6b5138, 1);
    g.strokeCircle(16, 14, 8);
    g.fillStyle(0xe8b93d, 1);
    g.fillRoundedRect(5, 13, 22, 17, 5);
    g.lineStyle(3, 0x6b5138, 1);
    g.strokeRoundedRect(5, 13, 22, 17, 5);
    g.fillStyle(0x6b5138, 1);
    g.fillCircle(16, 20, 2.5);
    g.fillRect(15, 20, 3, 6);
    g.generateTexture(FX_KEYS.lock, 32, 34);
    g.destroy();
  }
  if (!scene.textures.exists(FX_KEYS.glow)) {
    // disco radial quente para o brilho noturno das janelas (blend ADD)
    const g = scene.make.graphics({}, false);
    for (let r = 48; r > 0; r -= 4) {
      g.fillStyle(0xffdf9e, 0.11);
      g.fillCircle(50, 50, r);
    }
    g.fillStyle(0xffe9bd, 0.5);
    g.fillCircle(50, 50, 12);
    g.generateTexture(FX_KEYS.glow, 100, 100);
    g.destroy();
  }
  if (!scene.textures.exists(FX_KEYS.puff)) {
    // puff macio (poeira de passos / fumaça de chaminé) — NUNCA usar o asset
    // particle-dust do pipeline, que saiu como nuvem de tempestade com raios
    const g = scene.make.graphics({}, false);
    for (const [cx, cy, r] of [
      [22, 34, 14],
      [34, 26, 17],
      [46, 34, 13],
      [34, 38, 15]
    ] as const) {
      g.fillStyle(0xfff6e4, 0.55);
      g.fillCircle(cx, cy, r);
    }
    g.generateTexture(FX_KEYS.puff, 68, 56);
    g.destroy();
  }
}
