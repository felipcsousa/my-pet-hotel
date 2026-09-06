// Effects.ts — partículas leves de feedback (ART §43-44: extrema moderação).
// CONTRATO: todo spawn é tick-gated (TimerEvent do CatView, 500 ms) e cada
// partícula auto-destrói em ≤1.5 s via tween. NUNCA chamar por-frame
// (update/sync das views): acumularia uma imagem por frame.
// Cada efeito é 1-3 imagens com tween (flutuar + sumir); nada de emitters pesados.

import type Phaser from "phaser";
import { FX_KEYS, uiTextureKey } from "./textures";

export interface FloatOptions {
  driftX?: number;
  rise?: number;
  durationMs?: number;
  scale?: number;
  startAlpha?: number;
  tint?: number;
}

/** Sobe, deriva e some. Não faz nada se a textura não existir. */
export function spawnFloatingParticle(scene: Phaser.Scene, textureKey: string, x: number, y: number, opts: FloatOptions = {}): void {
  if (!scene.textures.exists(textureKey)) return;
  const img = scene.add
    .image(x, y, textureKey)
    .setDepth(2000)
    .setScale(opts.scale ?? 1)
    .setAlpha(opts.startAlpha ?? 0.95);
  if (opts.tint !== undefined) img.setTint(opts.tint);
  scene.tweens.add({
    targets: img,
    x: x + (opts.driftX ?? 10),
    y: y - (opts.rise ?? 42),
    alpha: 0,
    duration: opts.durationMs ?? 1100,
    ease: "Sine.easeOut",
    onComplete: () => img.destroy()
  });
}

export function spawnHeart(scene: Phaser.Scene, x: number, y: number): void {
  spawnFloatingParticle(scene, uiTextureKey("particle-heart"), x, y, {
    driftX: 8,
    rise: 46,
    durationMs: 1000
  });
}

export function spawnZzz(scene: Phaser.Scene, x: number, y: number): void {
  spawnFloatingParticle(scene, uiTextureKey("particle-zzz"), x, y, {
    driftX: 18,
    rise: 40,
    durationMs: 1500,
    scale: 1.1,
    startAlpha: 0.85
  });
}

export function spawnCrumbs(scene: Phaser.Scene, x: number, y: number): void {
  spawnFloatingParticle(scene, uiTextureKey("particle-crumbs"), x, y, {
    driftX: 4,
    rise: -8,
    durationMs: 500,
    startAlpha: 0.9
  });
}

/** Baforada de poeira nos pés (chegada/partida de viagem). Pequena, creme e
    rápida — poof grande/cinza lê como blob de render, não como efeito.
    Usa FX_KEYS.puff (gerada em código): o asset particle-dust do pipeline
    saiu como nuvem de tempestade com raios. */
export function spawnDust(scene: Phaser.Scene, x: number, y: number): void {
  const puff = { scale: 0.55, startAlpha: 0.7 };
  spawnFloatingParticle(scene, FX_KEYS.puff, x - 8, y - 2, {
    ...puff,
    driftX: -9,
    rise: 6,
    durationMs: 300
  });
  spawnFloatingParticle(scene, FX_KEYS.puff, x + 8, y - 2, {
    ...puff,
    driftX: 9,
    rise: 6,
    durationMs: 300
  });
}
