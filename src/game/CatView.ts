// CatView — sprite + animações + tweens de viagem + FX procedurais.
// NÃO decide nada de gameplay (GRD §94): apenas apresenta o CatState atual.
// Posição só muda por tween, iniciado quando actionPhase entra em "traveling".
// Foundation v0.2: os waypoints da viagem vêm da SIMULAÇÃO
// (CatMovementState.route → resolvedor da cena); a view só acrescenta o
// prefixo da posição atual e distribui o tempo restante entre os trechos.

import Phaser from "phaser";
import type { CatActionPhase, CatState, RoutePoint } from "../types/game";
import { audio } from "../audio/AudioService";
import { spawnCrumbs, spawnDust, spawnHeart, spawnZzz } from "./Effects";
import type { CatAnimation } from "./assetManifest";
import {
  catAnimKey,
  catFrameKey,
  ensureFallbackTexture,
  FX_KEYS,
  uiTextureKey
} from "./textures";

const CAT_DISPLAY_HEIGHT = 112; // ART §19-20: gatos ~100-200 px em gameplay

// Hit box de clique (px do mundo, ancorada no pé do container — o container
// fica na pata do gato): x ±48, do chão até -120 acima. GameScene só itera.
const CAT_HIT_HALF_WIDTH = 48;
const CAT_HIT_TOP = -120;
const CAT_HIT_BOTTOM = 10;

// FX procedurais (ART §24) — timing de apresentação, não tuning de gameplay.
const BREATH_DURATION_MS = 900;
const BREATH_SCALE = 1.02;
const STRESS_ICON_OFFSET_Y = 18;
const STRESS_SHAKE_DX = 2;
const STRESS_SHAKE_MS = 50;
const STRESS_SHAKE_REPEATS = 5;
const HEAD_TILT_DEGREES = 7;
const EAR_TWITCH_DEGREES = 4;
const TICK_MS = 500;
const ZZZ_TICKS = 4;
const CRUMBS_TICKS = 5;
const HAPPY_CHECK_TICKS = 2;
const HAPPY_CHANCE = 0.4;
const EAR_TWITCH_MIN_TICKS = 10;
const EAR_TWITCH_MAX_TICKS = 22;
// Correção de chegada: se a sim vira a fase com o gato longe do ponto, ele
// "escapa" até lá num tween curto — nunca um teleporte instantâneo.
const SNAP_THRESHOLD_PX = 64;
const SCAMPER_MIN_MS = 140;
const SCAMPER_MAX_MS = 480;
const SCAMPER_PX_PER_MS = 900 / 1000;

/** Plano de viagem resolvido pela cena: pontos intermediários + destino final. */
export interface CatTravelPlan {
  /** Waypoints na ordem de caminhada, SEM a posição atual do gato. */
  via: RoutePoint[];
  /** Ponto de chegada (interação/nav point) — usado no snap de chegada. */
  destination: RoutePoint;
}

/** Resolve o plano de viagem do estado do gato (null = não há para onde ir). */
export type CatTravelResolver = (state: CatState) => CatTravelPlan | null;

export class CatView extends Phaser.GameObjects.Container {
  readonly catId: string;

  private currentState: CatState | null = null;
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly stressIcon: Phaser.GameObjects.Image;
  private readonly tickTimer: Phaser.Time.TimerEvent;
  private readonly resolver: CatTravelResolver;
  private readonly getSpeed: () => number;

  private baseScale = 1;
  private lastPhase: CatActionPhase | null = null;
  private travelTween: Phaser.Tweens.Tween | null = null;
  /** Rota em andamento + duração FIXA de cada trecho (ms de parede). Os valores
      são agendados UMA vez no início da rota: reler o timer restante da sim a
      cada trecho comprimia os trechos finais e o gato "acelerava" no fim. */
  private routePoints: RoutePoint[] = [];
  private legDurationsMs: number[] = [];
  private routeLeg = 0;
  private destination: RoutePoint | null = null;
  /** Assinatura do alvo de viagem — muda quando a sim re-decide no meio do caminho. */
  private routeKey: string | null = null;
  private breathTween: Phaser.Tweens.Tween | null = null;
  private shaking = false;
  private tickCount = 0;
  private lastStepAt = 0;

  constructor(
    scene: Phaser.Scene,
    state: CatState,
    spawn: { x: number; y: number },
    resolver: CatTravelResolver,
    /** Speed atual da sim (1×/2×): converte segundos-sim restantes em ms de parede. */
    getSpeed: () => number
  ) {
    super(scene, spawn.x, spawn.y);
    this.catId = state.id;
    this.resolver = resolver;
    this.getSpeed = getSpeed;

    ensureFallbackTexture(scene, catFrameKey(state.visualId, "idle", 1));
    ensureFallbackTexture(scene, FX_KEYS.shadow);

    // sombra de contato sob os pés: ancora o gato no chão do diorama
    this.shadow = scene.add
      .image(0, -2, FX_KEYS.shadow)
      .setAlpha(0.5)
      .setDisplaySize(CAT_DISPLAY_HEIGHT * 0.82, 15);
    this.sprite = scene.add.sprite(0, 0, catFrameKey(state.visualId, "idle", 1)).setOrigin(0.5, 1);
    this.baseScale = CAT_DISPLAY_HEIGHT / this.sprite.height;
    this.sprite.setScale(this.baseScale);

    ensureFallbackTexture(scene, uiTextureKey("icon-stress"));
    // nuvenzinha de stress sobre a cabeça: o asset é grande — exibimos a ~44px
    this.stressIcon = scene.add
      .image(0, -CAT_DISPLAY_HEIGHT - STRESS_ICON_OFFSET_Y, uiTextureKey("icon-stress"))
      .setVisible(false)
      .setDisplaySize(46, 34);

    this.add([this.shadow, this.sprite, this.stressIcon]);
    scene.add.existing(this);
    this.setDepth(this.y + 0.5);

    this.tickTimer = scene.time.addEvent({ delay: TICK_MS, loop: true, callback: this.onTick, callbackScope: this });

    this.updateFromState(state);
  }

  // ---------------------------------------------------------------------------
  // Hit test de clique (GameScene itera as views; a geometria vive aqui)
  // ---------------------------------------------------------------------------

  /** Distância do ponto ao centro vertical da hit box — null se o clique errou o gato. */
  hitDistance(worldX: number, worldY: number): number | null {
    if (Math.abs(worldX - this.x) > CAT_HIT_HALF_WIDTH) return null;
    const dy = worldY - this.y;
    if (dy < CAT_HIT_TOP || dy > CAT_HIT_BOTTOM) return null;
    return Math.abs(dy - (CAT_HIT_TOP + CAT_HIT_BOTTOM) / 2);
  }

  // ---------------------------------------------------------------------------
  // Sincronização com a simulação
  // ---------------------------------------------------------------------------

  updateFromState(state: CatState): void {
    this.currentState = state;
    if (state.actionPhase !== this.lastPhase) {
      this.onPhaseChanged(state);
      this.lastPhase = state.actionPhase;
    } else if (state.actionPhase === "traveling") {
      // Viagem em curso: re-sincroniza se a sim trocou o alvo sem mudar a fase
      // (interrupção por necessidade crítica → cancelAction + re-decisão no
      // mesmo passo) ou se o tween se perdeu. Sem isso o gato andava para o
      // alvo ANTIGO e "piscava" para o novo na chegada.
      const key = travelKeyOf(state);
      if (key !== this.routeKey || this.travelTween === null) {
        this.startTravel(state, key, false);
      }
    }
    this.refreshAnimation(state);
    this.refreshAmbientFx(state);
    this.setDepth(this.y + 0.5);
  }

  private onPhaseChanged(state: CatState): void {
    switch (state.actionPhase) {
      case "traveling":
        this.stopBreathing();
        this.startTravel(state, travelKeyOf(state), true);
        break;
      case "interacting":
        this.stopTravelTween();
        this.arriveAtSpot(state);
        break;
      case "deciding":
        this.stopTravelTween();
        this.playHeadTilt();
        break;
      case "done":
        this.stopTravelTween();
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Viagem por trechos (waypoints da simulação): prefixo da posição atual →
  // rota da Navigation (porta → escadas → destino). O tempo restante da sim é
  // distribuído entre os trechos por comprimento, então o último trecho
  // termina junto com o timer da simulação.
  // ---------------------------------------------------------------------------

  private startTravel(state: CatState, key: string, phaseJustChanged: boolean): void {
    this.routeKey = key;
    const plan = this.resolver(state);
    if (!plan) {
      this.stopTravelTween();
      return;
    }
    this.destination = plan.destination;
    if (Phaser.Math.Distance.Between(this.x, this.y, plan.destination.x, plan.destination.y) < 1.5) {
      this.stopTravelTween(); // já está no ponto: aguarda a sim virar a fase
      return;
    }
    this.stopTravelTween();
    // Prefixo da posição atual: o gato caminha de onde está até o primeiro
    // waypoint da rota da simulação (porta/escada), que já evita paredes.
    this.routePoints = [{ x: this.x, y: this.y }, ...plan.via, plan.destination];
    // Agenda ALL trechos agora: tempo sim restante → ms de parede (÷ speed),
    // rateado pelo comprimento de cada trecho. Fixo até a rota terminar/re-rotear.
    const remainingWallS = Math.max(state.actionTimeRemaining, 0.05) / Math.max(this.getSpeed(), 1);
    const totalMs = remainingWallS * 1000;
    const lengths: number[] = [];
    let totalLength = 0;
    for (let i = 0; i < this.routePoints.length - 1; i++) {
      const len = Math.hypot(
        this.routePoints[i + 1].x - this.routePoints[i].x,
        this.routePoints[i + 1].y - this.routePoints[i].y
      );
      lengths.push(len);
      totalLength += len;
    }
    this.legDurationsMs = lengths.map(len =>
      totalLength > 0 ? (len / totalLength) * totalMs : 0
    );
    this.routeLeg = 0;
    if (phaseJustChanged) spawnDust(this.scene, this.x, this.y);
    this.startNextLeg();
  }

  private startNextLeg(): void {
    if (this.routePoints.length < 2) return;
    const points = this.routePoints;
    if (this.routeLeg >= points.length - 1) {
      this.travelTween = null;
      return;
    }
    const from = points[this.routeLeg];
    const to = points[this.routeLeg + 1];
    const durationMs = Math.max(this.legDurationsMs[this.routeLeg] ?? 30, 30);
    this.sprite.setFlipX(to.x < from.x);
    this.travelTween = this.scene.tweens.add({
      targets: this,
      x: to.x,
      y: to.y,
      duration: durationMs,
      ease: "Linear",
      onUpdate: () => {
        this.setDepth(this.y + 0.5);
        // passinhos: tick discreto a ~260ms enquanto caminha (sonografia)
        const now = this.scene.time.now;
        if (now - this.lastStepAt > 260) {
          this.lastStepAt = now;
          audio.playSfx("step");
        }
      },
      onComplete: () => {
        this.routeLeg += 1;
        if (
          this.routeLeg < points.length - 1 &&
          this.currentState?.actionPhase === "traveling"
        ) {
          this.startNextLeg();
        } else {
          this.travelTween = null;
          spawnDust(this.scene, this.x, this.y);
        }
      }
    });
  }

  private stopTravelTween(): void {
    if (this.travelTween) {
      this.travelTween.stop();
      this.travelTween = null;
    }
    this.routePoints = [];
    this.legDurationsMs = [];
    this.routeLeg = 0;
    this.destination = null;
  }

  /** Chegada na interação: snap curto quando perto; "escapa" quando longe. */
  private arriveAtSpot(state: CatState): void {
    this.routeKey = null;
    const plan = this.resolver(state);
    const dest = plan?.destination ?? this.destination;
    if (!dest) return;
    const dist = Phaser.Math.Distance.Between(this.x, this.y, dest.x, dest.y);
    if (dist <= SNAP_THRESHOLD_PX) {
      this.setPosition(dest.x, dest.y);
      this.setDepth(this.y + 0.5);
      return;
    }
    this.scene.tweens.add({
      targets: this,
      x: dest.x,
      y: dest.y,
      duration: Phaser.Math.Clamp(
        dist / SCAMPER_PX_PER_MS,
        SCAMPER_MIN_MS,
        SCAMPER_MAX_MS
      ),
      ease: "Sine.easeOut",
      onUpdate: () => this.setDepth(this.y + 0.5),
      onComplete: () => spawnDust(this.scene, this.x, this.y)
    });
  }

  private refreshAnimation(state: CatState): void {
    const animName = animationFor(state);
    const animKey = catAnimKey(state.visualId, animName);
    if (!this.scene.anims.exists(animKey)) return;
    this.sprite.play(animKey, true);
  }

  // ---------------------------------------------------------------------------
  // FX procedurais (ART §24, §43): respiração, bounce, shake, tilt, twitch
  // ---------------------------------------------------------------------------

  private refreshAmbientFx(state: CatState): void {
    const idleInteracting =
      state.actionPhase === "interacting" && state.currentAction === "idle";
    if (idleInteracting && this.breathTween === null) this.startBreathing();
    if (!idleInteracting) this.stopBreathing();

    const stressed = state.stress > 60;
    this.stressIcon.setVisible(stressed);
    if (stressed && !this.shaking && state.actionPhase !== "traveling") this.playStressShake();
    if (!stressed) this.resetShake();
  }

  private startBreathing(): void {
    this.breathTween = this.scene.tweens.add({
      targets: this.sprite,
      scaleY: this.baseScale * BREATH_SCALE,
      duration: BREATH_DURATION_MS,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut"
    });
  }

  private stopBreathing(): void {
    if (this.breathTween) {
      this.breathTween.stop();
      this.breathTween = null;
    }
    this.sprite.setScale(this.baseScale);
  }

  private playStressShake(): void {
    if (this.shaking || !this.currentState) return;
    this.shaking = true;
    const originX = this.x;
    this.scene.tweens.add({
      targets: this,
      x: originX + STRESS_SHAKE_DX,
      duration: STRESS_SHAKE_MS,
      yoyo: true,
      repeat: STRESS_SHAKE_REPEATS,
      ease: "Sine.easeInOut",
      onComplete: () => {
        this.setX(originX);
        this.shaking = false;
      }
    });
  }

  private resetShake(): void {
    this.shaking = false;
  }

  private playHeadTilt(): void {
    this.scene.tweens.add({
      targets: this.sprite,
      angle: HEAD_TILT_DEGREES,
      duration: 180,
      yoyo: true,
      ease: "Sine.easeInOut"
    });
  }

  private playEarTwitch(): void {
    this.scene.tweens.add({
      targets: this.sprite,
      angle: EAR_TWITCH_DEGREES,
      duration: 90,
      yoyo: true,
      ease: "Sine.easeOut"
    });
  }

  private playHappyBounce(): void {
    this.scene.tweens.add({
      targets: this,
      y: this.y - 10,
      duration: 130,
      yoyo: true,
      repeat: 1,
      ease: "Sine.easeOut",
      onUpdate: () => this.setDepth(this.y + 0.5)
    });
    spawnHeart(this.scene, this.x, this.y - CAT_DISPLAY_HEIGHT);
  }

  private onTick(): void {
    this.tickCount += 1;
    const state = this.currentState;
    if (!state) return;

    if (state.actionPhase === "interacting" && state.currentAction === "sleep" && this.tickCount % ZZZ_TICKS === 0) {
      spawnZzz(this.scene, this.x + 24, this.y - CAT_DISPLAY_HEIGHT * 0.7);
    }
    if (state.actionPhase === "interacting" && state.currentAction === "eat" && this.tickCount % CRUMBS_TICKS === 0) {
      spawnCrumbs(this.scene, this.x + 14, this.y - 6);
    }
    if (
      state.actionPhase === "interacting" &&
      state.satisfaction >= 75 &&
      this.tickCount % HAPPY_CHECK_TICKS === 0 &&
      Math.random() < HAPPY_CHANCE
    ) {
      this.playHappyBounce();
    }
    if (
      this.tickCount % (EAR_TWITCH_MIN_TICKS + Math.floor(Math.random() * (EAR_TWITCH_MAX_TICKS - EAR_TWITCH_MIN_TICKS))) === 0 &&
      state.actionPhase !== "traveling"
    ) {
      this.playEarTwitch();
    }
  }

  // ---------------------------------------------------------------------------

  override destroy(fromScene?: boolean): void {
    this.tickTimer.remove(false);
    if (this.scene) this.scene.tweens.killTweensOf([this, this.sprite]);
    super.destroy(fromScene);
  }
}

/** Que animação stepped tocar para o estado atual (GRD §48). */
function animationFor(state: CatState): CatAnimation {
  if (state.actionPhase === "traveling") return "walk";
  if (state.actionPhase === "interacting") {
    if (state.currentAction === "sleep") return "sleep";
    if (state.currentAction === "idle" || state.currentAction === "wander") return "idle";
    return "interact";
  }
  return "idle";
}

/** Assinatura do alvo de viagem: qualquer mudança de rota/alvo re-rotea. */
function travelKeyOf(state: CatState): string {
  if (state.movement) {
    return `${state.movement.fromRoomId}>${state.movement.toRoomId}#${state.movement.route.join(",")}`;
  }
  return `${state.currentRoomId}|${state.actionTargetId ?? "-"}|${state.navPointId ?? "-"}`;
}
