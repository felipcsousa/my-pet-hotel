// icons.ts — ícones SVG inline da UI (ART §39-43: flat, arredondados, contorno
// marrom semelhante aos assets, poucos detalhes). Inline SVG evita depender do
// pipeline de arte para ícones de HUD/navegação e herda `currentColor`.

const INK = "#5a4432";

function svg(inner: string, view = "0 0 24 24"): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" width="1em" height="1em" ` +
    `fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round" ` +
    `stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
  );
}

/** Ícones prontos para innerHTML. Decorativos: os containers carregam aria. */
export const icons = {
  coin: svg(
    `<circle cx="12" cy="12" r="8.2" fill="#e8b64c"/>` +
      `<circle cx="12" cy="12" r="4.6" fill="#f6d98a" stroke-width="1.4"/>` +
      `<path d="M12 9.8v4.4" stroke-width="1.6"/>`
  ),

  star: svg(
    `<path d="M12 3.6l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6-5.1-2.8-5.1 2.8 1.1-5.6-4.2-3.9 5.7-.7z" ` +
      `fill="#e8b64c" stroke-width="1.6"/>`
  ),

  sun: svg(
    `<circle cx="12" cy="12" r="4.4" fill="#f2c14e" stroke-width="1.6"/>` +
      `<path d="M12 3.2v2.2M12 18.6v2.2M3.2 12h2.2M18.6 12h2.2M5.8 5.8l1.5 1.5M16.7 16.7l1.5 1.5M18.2 5.8l-1.5 1.5M7.3 16.7l-1.5 1.5" stroke-width="1.8"/>`
  ),

  clock: svg(
    `<circle cx="12" cy="12" r="8.4" fill="#fdf3dd" stroke-width="1.8"/>` +
      `<path d="M12 7.4V12l3 2.2" stroke-width="1.8"/>`
  ),

  pause: svg(
    `<rect x="7" y="5.5" width="3.4" height="13" rx="1.4" fill="currentColor" stroke="none"/>` +
      `<rect x="13.6" y="5.5" width="3.4" height="13" rx="1.4" fill="currentColor" stroke="none"/>`
  ),

  play: svg(`<path d="M8.4 5.6l10 6.4-10 6.4z" fill="currentColor" stroke="none"/>`),

  fast: svg(
    `<path d="M4.6 6.2l7 5.8-7 5.8z" fill="currentColor" stroke="none"/>` +
      `<path d="M12.6 6.2l7 5.8-7 5.8z" fill="currentColor" stroke="none"/>`
  ),

  soundOn: svg(
    `<path d="M4.5 9.6v4.8h3.2l4.4 3.6V6L7.7 9.6z" fill="currentColor" stroke-width="1.4"/>` +
      `<path d="M15.4 9.2a4 4 0 010 5.6M17.8 7a7.2 7.2 0 010 10" stroke-width="1.8"/>`
  ),

  soundOff: svg(
    `<path d="M4.5 9.6v4.8h3.2l4.4 3.6V6L7.7 9.6z" fill="currentColor" stroke-width="1.4"/>` +
      `<path d="M15.6 9.8l5 4.4M20.6 9.8l-5 4.4" stroke-width="1.8"/>`
  ),

  gear: svg(
    `<path d="M4 7.2h9M17.5 7.2H20" stroke-width="1.9"/>` +
      `<circle cx="15.2" cy="7.2" r="2.3" fill="#fdf3dd" stroke-width="1.7"/>` +
      `<path d="M4 16.8h2.5M11 16.8h9" stroke-width="1.9"/>` +
      `<circle cx="8.8" cy="16.8" r="2.3" fill="#fdf3dd" stroke-width="1.7"/>`
  ),

  paw: svg(
    `<ellipse cx="7.2" cy="9.4" rx="1.9" ry="2.5" fill="currentColor" stroke="none" transform="rotate(-14 7.2 9.4)"/>` +
      `<ellipse cx="12" cy="7.6" rx="1.9" ry="2.5" fill="currentColor" stroke="none"/>` +
      `<ellipse cx="16.8" cy="9.4" rx="1.9" ry="2.5" fill="currentColor" stroke="none" transform="rotate(14 16.8 9.4)"/>` +
      `<path d="M12 11.2c3 0 5.6 2.3 5.6 4.9 0 1.9-1.5 3.1-3.4 3.1-1 0-1.6-.4-2.2-.4s-1.2.4-2.2.4c-1.9 0-3.4-1.2-3.4-3.1 0-2.6 2.6-4.9 5.6-4.9z" fill="currentColor" stroke="none"/>`
  ),

  cat: svg(
    `<path d="M5.2 10.2L4.4 4.8l4 2.2a7.4 7.4 0 017.2 0l4-2.2-.8 5.4a7 7 0 11-13.6 0z" ` +
      `fill="currentColor" stroke="none"/>` +
      `<circle cx="9.4" cy="11.6" r="1.1" fill="#fdf3dd" stroke="none"/>` +
      `<circle cx="14.6" cy="11.6" r="1.1" fill="#fdf3dd" stroke="none"/>`
  ),

  hammer: svg(
    `<path d="M13.2 6.8l4 4L8.6 19.4a1.9 1.9 0 01-2.7-2.7z" fill="currentColor" stroke="none"/>` +
      `<path d="M11.4 4.2l3.2-1.4 5 5-1.4 3.2-2.4-.4-4-4z" fill="currentColor" stroke="none"/>`
  ),

  hotel: svg(
    `<path d="M4.5 20V6.8a1.6 1.6 0 011.6-1.6h7.8a1.6 1.6 0 011.6 1.6V20" fill="currentColor" stroke-width="1.5"/>` +
      `<path d="M15.5 10.4h2.4a1.6 1.6 0 011.6 1.6V20" fill="currentColor" stroke-width="1.5"/>` +
      `<path d="M3 20h18" stroke-width="1.8"/>` +
      `<path d="M7.5 8.6h2M12 8.6h2M7.5 12.4h2M12 12.4h2M7.5 16.2h2M12 16.2h2" stroke="#fdf3dd" stroke-width="1.4"/>`
  ),

  leaf: svg(
    `<path d="M19.5 4.5c.6 7.8-3.4 12.9-9.3 12.9-2.3 0-4-.9-4.9-2.3C4 12 6.8 8.6 11 7.3c3.2-1 6.2-1.6 8.5-2.8z" ` +
      `fill="#9dbb7a" stroke-width="1.6"/>` +
      `<path d="M5.6 19.6C8.4 14.6 12 10.8 17 8.2" stroke-width="1.6"/>`
  ),

  x: svg(
    `<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke-width="2.6"/>`
  ),

  sparkle: svg(
    `<path d="M12 4.2l1.7 4.6 4.6 1.7-4.6 1.7L12 16.8l-1.7-4.6-4.6-1.7 4.6-1.7z" ` +
      `fill="#e8b64c" stroke-width="1.5"/>` +
      `<path d="M18.4 15.4l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8z" fill="#e8b64c" stroke-width="1.2"/>`
  ),

  broom: svg(
    `<path d="M13.8 3.6l6.6 6.6-2.4 2.4-6.6-6.6z" fill="#c98d5f" stroke-width="1.5"/>` +
      `<path d="M11.6 8.2L4 15.8c-1 1-1 3.4 0 4.4s3.4 1 4.4 0l7.6-7.6z" fill="#e8b64c" stroke-width="1.5"/>` +
      `<path d="M6.2 16.2l1.6 1.6M8.4 14l1.6 1.6" stroke-width="1.5"/>`
  )
} as const;

export type IconName = keyof typeof icons;
