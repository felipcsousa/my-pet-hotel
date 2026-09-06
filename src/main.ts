// Cat Hotel — entry point.
// GameApp (src/app) é a fachada: cria a simulação, a UI DOM e a cena Phaser.

import { GameApp } from "./app/GameApp";

// Falha de boot visível (em vez de tela vazia silenciosa).
function showBootError(error: unknown): void {
  console.error("[Cat Hotel] falha no boot:", error);
  document.body.insertAdjacentHTML(
    "beforeend",
    `<pre style="position:fixed;inset:auto 16px 16px 16px;z-index:999;background:#fdf6e7;color:#4a3728;
      border:2px solid #c06b45;border-radius:12px;padding:12px;white-space:pre-wrap;max-height:40vh;overflow:auto;">
${error instanceof Error ? error.stack : String(error)}</pre>`
  );
}

try {
  const app = new GameApp();
  app.start().catch(showBootError);
  // HMR precisa da referência para o teardown
  (window as unknown as { __catHotel?: GameApp }).__catHotel = app;
} catch (error) {
  showBootError(error);
}

// Hot Module Replacement do Vite: recarrega limpo o app inteiro.
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    (window as unknown as { __catHotel?: { stop(): void } }).__catHotel?.stop();
  });
}
