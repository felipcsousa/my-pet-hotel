// AmbientLife — vida ambiente do jardim (assinatura Stardew): borboletas de
// dia, vagalumes aditivos à noite, com voo semi-aleatório (retarget em cadeia).
// Contagem baixa por propósito (ART §44: partículas com moderação).

import Phaser from "phaser";
import { FX_KEYS } from "./textures";

interface Flyer {
  root: Phaser.GameObjects.Container | Phaser.GameObjects.Image;
  retarget: () => void;
}

export class AmbientLife {
  private readonly scene: Phaser.Scene;
  private readonly flyers: Flyer[] = [];
  private readonly butterflies: Phaser.GameObjects.Container[] = [];
  private readonly fireflies: Phaser.GameObjects.Image[] = [];
  private readonly fireflyRoots: Phaser.GameObjects.Container[] = [];
  private timer: Phaser.Time.TimerEvent;

  constructor(scene: Phaser.Scene, lawn: { width: number; height: number }) {
    this.scene = scene;
    const groundY = lawn.height + 30;
    const pickX = () => 40 + Math.random() * (lawn.width - 80);

    // borboletas: asinhas simétricas com flap (scaleX oscila)
    for (let i = 0; i < 3; i++) {
      const c = scene.add.container(0, 0);
      const wings = scene.add.graphics();
      const hue = [0xe9a4c4, 0xf2c14e, 0x9dbbda][i % 3];
      wings.fillStyle(hue, 0.95);
      wings.fillEllipse(-4, 0, 9, 7);
      wings.fillEllipse(4, 0, 9, 7);
      wings.fillStyle(0x4a3728, 1);
      wings.fillRect(-1, -3, 2, 7);
      c.add(wings);
      c.setDepth(-8);
      this.butterflies.push(c);
      this.flyers.push({
        root: c,
        retarget: () => {
          scene.tweens.add({
            targets: c,
            x: pickX(),
            y: groundY + 6 + Math.random() * 90 - Math.random() * 40,
            duration: 2800 + Math.random() * 2600,
            delay: Math.random() * 800,
            ease: "Sine.easeInOut",
            onComplete: () => this.retargetOf(c)
          });
        }
      });
    }

    // vagalumes: brilho QUENTE pulsante (núcleo + halo) que vaga à noite —
    // playtest Yuki: "bolas brancas" não vendem noite; âmbar com pulso vende
    for (let i = 0; i < 5; i++) {
      const halo = scene.add
        .image(0, 0, FX_KEYS.glow)
        .setDepth(-8)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(30, 30)
        .setTint(0xffd27a)
        .setAlpha(0);
      const core = scene.add
        .image(0, 0, FX_KEYS.glow)
        .setDepth(-8)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(10, 10)
        .setTint(0xfff3c4)
        .setAlpha(0);
      const root = scene.add.container(0, 0, [halo, core]);
      root.setDepth(-8);
      this.fireflies.push(halo);
      this.fireflyRoots.push(root);
      this.flyers.push({
        root,
        retarget: () => {
          scene.tweens.add({
            targets: root,
            x: pickX(),
            y: groundY + 4 + Math.random() * 70,
            duration: 4200 + Math.random() * 3200,
            delay: Math.random() * 600,
            ease: "Sine.easeInOut",
            onComplete: () => this.retargetOf(root)
          });
        }
      });
      // pulso do halo: acende/apaga com respiração (cada vagalume fora de fase)
      scene.tweens.add({
        targets: halo,
        alpha: 0.85,
        scale: 1.25,
        duration: 620 + Math.random() * 480,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
        onYoyo: () => {
          halo.setAlpha(0.08);
          core.setAlpha(0.1);
        },
        onRepeat: () => core.setAlpha(0.9)
      });
      scene.tweens.add({
        targets: core,
        alpha: 0.9,
        duration: 620 + Math.random() * 480,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut"
      });
    }

    // flap contínuo das borboletas
    for (const b of this.butterflies) {
      scene.tweens.add({
        targets: b,
        scaleX: 0.62,
        duration: 130,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut"
      });
    }

    for (const f of this.flyers) f.retarget();

    this.timer = scene.time.addEvent({
      delay: 900,
      loop: true,
      callback: () => {
        // segurança: se um voo morreu sem retarget, relança
        for (const f of this.flyers) {
          if (!this.scene.tweens.isTweening(f.root)) f.retarget();
        }
      }
    });
  }

  private retargetOf(root: Phaser.GameObjects.Container | Phaser.GameObjects.Image): void {
    const f = this.flyers.find(x => x.root === root);
    f?.retarget();
  }

  /** Dia: borboletas; noite: vagalumes. Crossfade suave. */
  setNight(k: number): void {
    const night = k >= 0.5;
    for (const b of this.butterflies) {
      b.setAlpha(night ? 0 : 1);
      b.setVisible(!night);
    }
    for (const f of this.fireflies) {
      f.setVisible(night);
      if (!night) f.setAlpha(0);
    }
    for (const root of this.fireflyRoots) root.setVisible(night);
  }

  destroy(): void {
    this.timer.remove(false);
  }
}
