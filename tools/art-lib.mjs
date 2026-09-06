// art-lib.mjs — shared helpers for the Cat Hotel art pipeline (Cozy Sticker Storybook)
// See docs/ART.md for the art direction this library implements.
import sharp from 'sharp';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ASSETS = path.join(ROOT, 'public', 'assets');
export const TMP = path.join(ROOT, 'tools', 'tmp');

// --- Image model (9router) -------------------------------------------------
// cx/gpt-5.5-image via /v1/images/generations (never /v1/images/edits, never chat/completions).
// NEVER send "size" — the backend rejects it.
// Credentials come from the environment (see tools/.env.example):
//   export ART_API_KEY="sk-..."            # required to call the model
//   export ART_ENDPOINT="http://localhost:20128"  # optional, default below
const API_KEY = process.env.ART_API_KEY;
const ENDPOINT_BASE = process.env.ART_ENDPOINT ?? 'http://localhost:20128';
const ENDPOINT = `${ENDPOINT_BASE.replace(/\/$/, '')}/v1/images/generations`;
export const MODEL = 'cx/gpt-5.5-image';

let callCount = 0;
export function getCallCount() { return callCount; }

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Clear failure (with export instructions) when a model call is attempted without a key. */
function requireApiKey() {
  if (API_KEY) return;
  throw new Error(
    'ART_API_KEY is not set. Export it before generating art:\n' +
    '  export ART_API_KEY="sk-..."   (see tools/.env.example)'
  );
}

export async function ensureDir(p) {
  await fsp.mkdir(path.dirname(p), { recursive: true });
}

export async function fileExists(p) {
  try { await fsp.access(p); return true; } catch { return false; }
}

// Style blocks — the "bible" (docs/ART.md §4-18) condensed into prompt text.
export const STYLE = {
  base:
    "Cozy storybook sticker illustration from a children's book: soft rounded shapes, " +
    "slightly chunky cute proportions, thick soft DARK WARM BROWN outline (#4a3728) around every shape, " +
    "warm slightly desaturated flat colors, very few interior details, big readable eyes, " +
    "hand-drawn paper-cutout sticker feel with a small artisanal imperfection. " +
    "NOT 3D, not photorealistic, no gradients, no heavy pure-black outlines, no neon colors, " +
    "not overly polished generic mobile-game vector art.",
  bg:
    'The background must be a solid flat pure magenta (#FF00FF) filling the whole canvas behind the subject; ' +
    'the subject must not touch the canvas edges; no drop shadows, no shadows touching the subject; ' +
    'the artwork itself must not contain magenta or hot pink colors; ' +
    'no text, no letters, no numbers, no labels, no watermarks, no frame borders.',
};

// Convert a local image file into a (downscaled) PNG data URI for image references.
export async function imageToDataUri(p, maxSide = 768) {
  const buf = await sharp(p)
    .resize(maxSide, maxSide, { fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer();
  return `data:image/png;base64,${buf.toString('base64')}`;
}

// One model call (with the documented single retry on HTTP/network failure).
// Returns the decoded image Buffer. refImages[0] (local path) conditions the
// generation via the `image` field (design-consistency edit mode).
export async function callImageModel(prompt, refImages = [], { timeoutMs = 180000 } = {}) {
  requireApiKey();
  const body = { model: MODEL, prompt, n: 1 };
  if (refImages.length) body.image = await imageToDataUri(refImages[0]);

  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      callCount++;
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} ${txt.slice(0, 200)}`);
      }
      const json = await res.json();
      const d = json?.data?.[0];
      if (d?.b64_json) return Buffer.from(d.b64_json, 'base64');
      if (d?.url) {
        const imgRes = await fetch(d.url);
        if (!imgRes.ok) throw new Error(`failed to download result url: HTTP ${imgRes.status}`);
        return Buffer.from(await imgRes.arrayBuffer());
      }
      throw new Error('no image data in response');
    } catch (err) {
      lastErr = err;
      if (attempt === 0) await sleep(5000);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

// --- Chroma key: remove solid magenta (#FF00FF) background ------------------
// Tolerance by color distance + magenta-ness score, 1px alpha erosion, despill.
export async function chromaKey(inPath, outPath) {
  const { data, info } = await sharp(inPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels } = info;
  const n = w * h;

  const alpha = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * channels;
    const r = data[o], g = data[o + 1], b = data[o + 2];
    const dist = Math.sqrt((r - 255) ** 2 + g * g + (b - 255) ** 2);
    // Magenta-ness: both r and b must be high AND beat green by a margin.
    // Requires b > 140 so warm reds/pinks (particle-heart etc.) survive.
    const mag = Math.min(r, b) - g;
    const magKey = r > 140 && b > 140 ? (mag - 20) / 25 : 0;
    const key = Math.max((130 - dist) / 130, magKey);
    if (key >= 0.35) alpha[i] = 0;
    else if (key > 0) alpha[i] = Math.round((1 - key / 0.35) * 255);
    else alpha[i] = 255;
  }

  // 1px erosion of the alpha (min filter over 3x3 neighborhood).
  const eroded = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let a = 255;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) { a = 0; break; }
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) { a = 0; break; }
          const v = alpha[yy * w + xx];
          if (v < a) a = v;
        }
      }
      eroded[y * w + x] = a;
    }
  }

  const out = Buffer.from(data);
  for (let i = 0; i < n; i++) {
    const o = i * channels;
    // Respect native alpha (cx/gpt-5.5-image often returns real transparency):
    // final alpha is the minimum of the existing and the magenta-keyed alpha.
    const a = Math.min(data[o + 3], eroded[i]);
    out[o + 3] = a;
    if (a > 0) {
      const r = out[o], g = out[o + 1], b = out[o + 2];
      const spill = Math.min(r, b) - g; // magenta spill on semi-transparent edges
      if (spill > 0) {
        out[o] = Math.max(0, r - spill);
        out[o + 2] = Math.max(0, b - spill);
      }
    }
  }

  await sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toFile(outPath);
  return outPath;
}

// --- Normalize a single frame ------------------------------------------------
// trim -> scale to fit -> pad to a fixed square canvas, anchor bottom-center.
export async function normalizeFrame(inPath, outPath, { size = 512, fill = 0.9, maxUpscale = 2.5 } = {}) {
  await ensureDir(outPath);
  let img = sharp(inPath).ensureAlpha();
  try {
    img = img.trim({ threshold: 20 });
  } catch { /* older signature or nothing to trim */ }
  const trimmed = await img.png().toBuffer();
  const meta = await sharp(trimmed).metadata();
  const tw = meta.width || size;
  const th = meta.height || size;

  const target = size * fill;
  let scale = Math.min(target / tw, target / th);
  if (scale > maxUpscale) scale = maxUpscale;
  let nw = Math.max(1, Math.round(tw * scale));
  let nh = Math.max(1, Math.round(th * scale));
  if (nw > size) { const k = size / nw; nw = size; nh = Math.max(1, Math.round(nh * k)); }
  if (nh > size) { const k = size / nh; nh = size; nw = Math.max(1, Math.round(nw * k)); }

  const left = Math.floor((size - nw) / 2);
  const top = Math.max(0, size - nh); // baseline flush with the bottom edge
  await sharp(trimmed)
    .resize(nw, nh)
    .extend({ top, left, right: size - nw - left, bottom: 0, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(outPath);
  return outPath;
}

// --- Strip slicing -----------------------------------------------------------
// Count opaque pixels per column; find clear vertical gaps to locate frames.
export async function stripClusters(pngPath) {
  const { data, info } = await sharp(pngPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels } = info;
  const cols = new Uint32Array(w);
  for (let x = 0; x < w; x++) {
    let c = 0;
    for (let y = 0; y < h; y++) {
      if (data[(y * w + x) * channels + 3] > 32) c++;
    }
    cols[x] = c;
  }
  let maxCol = 0;
  for (let x = 0; x < w; x++) if (cols[x] > maxCol) maxCol = cols[x];
  const emptyThresh = Math.max(1, Math.floor(maxCol * 0.02));
  const clusters = [];
  let start = -1;
  for (let x = 0; x < w; x++) {
    const filled = cols[x] > emptyThresh;
    if (filled && start < 0) start = x;
    if (!filled && start >= 0) { clusters.push([start, x]); start = -1; }
  }
  if (start >= 0) clusters.push([start, w]);
  // merge noise: keep clusters wider than 3% of image
  return clusters.filter(([a, b]) => b - a > w * 0.03);
}

// Slice an animation strip into nFrames files named from outPattern ('%d' -> 1..n).
// Prefers gap detection (handles square canvases with uneven margins); falls
// back to equal-width slicing when the gaps don't line up with nFrames.
export async function sliceStrip(stripPath, nFrames, outPattern) {
  const meta = await sharp(stripPath).metadata();
  const all = await stripClusters(stripPath);
  const bounds = all.length === nFrames ? all : null;
  const fw = Math.floor(meta.width / nFrames);
  const outs = [];
  for (let i = 0; i < nFrames; i++) {
    const region = bounds
      ? { left: bounds[i][0], top: 0, width: bounds[i][1] - bounds[i][0], height: meta.height }
      : { left: i * fw, top: 0, width: fw, height: meta.height };
    const out = outPattern.replace(/%d/g, String(i + 1));
    await ensureDir(out);
    await sharp(stripPath).extract(region).png().toBuffer().then((b) => sharp(b).png().toFile(out));
    outs.push(out);
  }
  return { outs, mode: bounds ? 'gap-detect' : 'equal' };
}

// --- QA ----------------------------------------------------------------------
// Transparent PNG sanity: corners cleared, sane content bbox.
export async function qaTransparentPng(p, { minFill = 0.05, maxFill = 0.96 } = {}) {
  const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels } = info;
  const at = (x, y) => data[(y * w + x) * channels + 3];
  const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)];
  if (corners.some((a) => a > 40)) return { ok: false, reason: 'background not fully removed (corner alpha)' };
  let minX = w, minY = h, maxX = -1, maxY = -1, count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (at(x, y) > 32) {
        count++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return { ok: false, reason: 'image is fully transparent' };
  const bbox = ((maxX - minX + 1) * (maxY - minY + 1)) / (w * h);
  if (bbox < minFill) return { ok: false, reason: `content too small (bbox ${(bbox * 100).toFixed(1)}%)` };
  if (bbox > maxFill) return { ok: false, reason: 'content fills whole canvas (bg likely not removed)' };
  return { ok: true, bbox };
}

// --- High-level: generate + key + QA with retries ----------------------------
// Returns { ok, attempts, error } ; saves raw (magenta) to rawOut, keyed to outPath.
export async function produceImage({ prompt, refImages = [], rawOut, outPath, qa = qaTransparentPng, tries = 3, log }) {
  await ensureDir(rawOut);
  await ensureDir(outPath);
  let lastErr = null;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const buf = await callImageModel(prompt, refImages);
      await fsp.writeFile(rawOut, buf);
      await chromaKey(rawOut, outPath);
      const check = qa ? await qa(outPath) : { ok: true };
      if (check.ok) return { ok: true, attempts: attempt };
      lastErr = new Error(`QA failed: ${check.reason || 'unknown'}`);
      if (log) log.warn?.(`${outPath}: ${lastErr.message} (attempt ${attempt})`);
    } catch (err) {
      lastErr = err;
      if (log) log.warn?.(`${outPath}: ${err.message} (attempt ${attempt})`);
    }
  }
  return { ok: false, attempts: tries, error: String(lastErr?.message || lastErr) };
}

// --- SVG fallbacks (placeholders in the same sticker style) ------------------
const OUTLINE = '#4a3728';

export const CAT_FALLBACK_COLORS = {
  'orange-tabby': { base: '#e09a5f', belly: '#f3dcb8', patch: '#c67f42' },
  gray: { base: '#9aa0ab', belly: '#d4d8dd', patch: '#7f8792' },
  black: { base: '#4a4442', belly: '#6b625e', patch: '#3a3533' },
  white: { base: '#f4efe6', belly: '#fbf8f2', patch: '#e7dfd0' },
  cream: { base: '#ecd3a8', belly: '#f7ead0', patch: '#dcbe8c' },
  tuxedo: { base: '#474443', belly: '#f6f3ec', patch: '#383534' },
  calico: { base: '#f2ede2', belly: '#faf6ee', patch: '#dd9a55', patch2: '#8f8577' },
  'brown-tabby': { base: '#9c7a55', belly: '#e6d3b3', patch: '#7d5f3f' },
};

function catFace(hx, hy, r, c, { eyes = 'open' } = {}) {
  const eyeY = hy + 2;
  const eyesSvg = eyes === 'closed'
    ? `<path d="M ${hx - r * 0.45} ${eyeY} q ${r * 0.18} ${r * 0.14} ${r * 0.36} 0" stroke="${OUTLINE}" stroke-width="7" fill="none" stroke-linecap="round"/>
       <path d="M ${hx + r * 0.1} ${eyeY} q ${r * 0.18} ${r * 0.14} ${r * 0.36} 0" stroke="${OUTLINE}" stroke-width="7" fill="none" stroke-linecap="round"/>`
    : `<circle cx="${hx - r * 0.32}" cy="${eyeY}" r="${r * 0.22}" fill="#5d6b4f" stroke="${OUTLINE}" stroke-width="5"/>
       <circle cx="${hx + r * 0.28}" cy="${eyeY}" r="${r * 0.22}" fill="#5d6b4f" stroke="${OUTLINE}" stroke-width="5"/>
       <circle cx="${hx - r * 0.27}" cy="${eyeY - r * 0.07}" r="${r * 0.07}" fill="#fdfbf5"/>
       <circle cx="${hx + r * 0.33}" cy="${eyeY - r * 0.07}" r="${r * 0.07}" fill="#fdfbf5"/>`;
  return `
    <path d="M ${hx - r * 0.62} ${hy - r * 0.55} L ${hx - r * 0.28} ${hy - r * 0.95} L ${hx - r * 0.1} ${hy - r * 0.55} Z" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8" stroke-linejoin="round"/>
    <path d="M ${hx + r * 0.12} ${hy - r * 0.55} L ${hx + r * 0.32} ${hy - r * 0.95} L ${hx + r * 0.66} ${hy - r * 0.52} Z" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8" stroke-linejoin="round"/>
    <circle cx="${hx}" cy="${hy}" r="${r}" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8"/>
    ${c.patch ? `<path d="M ${hx + r * 0.15} ${hy - r * 0.9} a ${r * 0.55} ${r * 0.55} 0 0 1 ${r * 0.72} ${r * 0.6} l -${r * 0.72} 0 Z" fill="${c.patch}" opacity="0.9"/>` : ''}
    <ellipse cx="${hx}" cy="${hy + r * 0.55}" rx="${r * 0.42}" ry="${r * 0.32}" fill="${c.belly}"/>
    ${eyesSvg}
    <path d="M ${hx - 8} ${hy + r * 0.22} L ${hx + 8} ${hy + r * 0.22} L ${hx} ${hy + r * 0.34} Z" fill="#c98a7a" stroke="${OUTLINE}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M ${hx} ${hy + r * 0.36} q -${r * 0.12} ${r * 0.16} -${r * 0.26} ${r * 0.06} M ${hx} ${hy + r * 0.36} q ${r * 0.12} ${r * 0.16} ${r * 0.26} ${r * 0.06}" stroke="${OUTLINE}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
}

// Side-view sticker cat, 512 canvas, anchor bottom-center. anim: idle|walk|sleep|interact
export function catFallbackSvg(colors, anim, frame, size = 512) {
  const c = colors;
  let body = '';
  if (anim === 'sleep') {
    const breathe = frame === 2 ? 10 : 0;
    body = `
      <circle cx="256" cy="${360 - breathe}" r="${130 + breathe}" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8"/>
      <ellipse cx="256" cy="${392 - breathe}" rx="${86}" ry="${52 + breathe * 0.5}" fill="${c.belly}"/>
      ${c.patch ? `<circle cx="180" cy="${310 - breathe}" r="34" fill="${c.patch}"/>` : ''}
      ${c.patch2 ? `<circle cx="330" cy="415" r="28" fill="${c.patch2}"/>` : ''}
      <path d="M 150 380 q -40 -20 -18 -58 q 20 -34 60 -14" stroke="${OUTLINE}" stroke-width="8" fill="none" stroke-linecap="round"/>
      ${catFace(320, 320, 66, c, { eyes: 'closed' })}`;
  } else if (anim === 'interact') {
    const pawUp = [40, 70, 95, 20][frame - 1] ?? 40;
    body = `
      <path d="M 120 470 q -50 -40 -20 -90 q 26 -40 74 -18" stroke="${OUTLINE}" stroke-width="9" fill="${c.base}" stroke-linecap="round"/>
      <ellipse cx="270" cy="390" rx="118" ry="122" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8"/>
      <ellipse cx="272" cy="432" rx="66" ry="66" fill="${c.belly}"/>
      <rect x="176" y="440" width="46" height="66" rx="20" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8"/>
      <rect x="300" y="440" width="46" height="66" rx="20" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8"/>
      <rect x="352" y="${404 - pawUp}" width="42" height="70" rx="20" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8" transform="rotate(-24 ${373} ${440 - pawUp})"/>
      ${catFace(292, 232, 92, c, { eyes: frame === 4 ? 'closed' : 'open' })}`;
  } else {
    // idle / walk: standing cat, legs alternate on walk frames
    const legOff = anim === 'walk' ? [[-16, 16, 24, -24], [0, 0, 0, 0], [16, -16, -24, 24], [0, 0, 0, 0]][frame - 1] ?? [0, 0, 0, 0] : [0, 0, 0, 0];
    const bob = anim === 'walk' && (frame === 2 || frame === 4) ? -8 : 0;
    const breathe = anim === 'idle' && frame === 2 ? 4 : 0;
    body = `
      <path d="M 158 ${392 + bob} q -66 -10 -52 -72 q 12 -52 66 -40" stroke="${OUTLINE}" stroke-width="9" fill="${c.base}" stroke-linecap="round"/>
      <rect x="188" y="${434 + legOff[0] * 0.4 + bob}" width="42" height="${70 - legOff[0] * 0.4}" rx="19" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8"/>
      <rect x="252" y="${434 + legOff[1] * 0.4 + bob}" width="42" height="${70 - legOff[1] * 0.4}" rx="19" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8"/>
      <rect x="316" y="${434 + legOff[2] * 0.4 + bob}" width="42" height="${70 - legOff[2] * 0.4}" rx="19" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8"/>
      <rect x="374" y="${434 + legOff[3] * 0.4 + bob}" width="42" height="${70 - legOff[3] * 0.4}" rx="19" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8"/>
      <ellipse cx="290" cy="${380 + bob - breathe}" rx="132" ry="${96 + breathe}" fill="${c.base}" stroke="${OUTLINE}" stroke-width="8"/>
      <ellipse cx="296" cy="${416 + bob}" rx="80" ry="52" fill="${c.belly}"/>
      ${c.patch ? `<ellipse cx="222" cy="${330 + bob}" rx="46" ry="26" fill="${c.patch}"/><ellipse cx="386" cy="${336 + bob}" rx="30" ry="20" fill="${c.patch}"/>` : ''}
      ${catFace(392, 272 + bob, 88, c)}`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">${body}</svg>`;
  return Buffer.from(svg);
}

// Simple object placeholder per furniture id.
export function objectFallbackSvg(id, size = 512) {
  const S = (inner) => Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512"><g stroke="${OUTLINE}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round">${inner}</g></svg>`
  );
  const FILL = '#d9c6a5';
  switch (id) {
    case 'bowl-simple':
    case 'bowl-premium':
      return S(`<path d="M 116 250 A 140 96 0 0 0 396 250 L 380 330 Q 256 392 132 330 Z" fill="#c97f5a"/><ellipse cx="256" cy="250" rx="140" ry="34" fill="#8a5a3c"/>`);
    case 'bed-cushion':
    case 'bed-basic':
      return S(`<rect x="76" y="240" width="360" height="150" rx="70" fill="${FILL}"/><ellipse cx="256" cy="288" rx="140" ry="52" fill="#efe3cb"/>`);
    case 'bed-sofa':
      return S(`<rect x="76" y="200" width="360" height="180" rx="60" fill="#7f9e94"/><ellipse cx="256" cy="300" rx="130" ry="48" fill="#efe3cb"/><rect x="60" y="220" width="60" height="140" rx="30" fill="#7f9e94"/><rect x="392" y="220" width="60" height="140" rx="30" fill="#7f9e94"/>`);
    case 'toy-ball':
      return S(`<circle cx="256" cy="300" r="120" fill="#d97f5f"/><path d="M 150 260 q 100 -70 212 0 M 140 320 q 116 70 232 0" fill="none"/><path d="M 370 220 q 60 -30 40 -80" fill="none"/>`);
    case 'toy-feather':
      return S(`<line x1="120" y1="420" x2="320" y2="180" stroke="#8a5a3c" stroke-width="16"/><circle cx="330" cy="168" r="18" fill="#e0c25f"/><ellipse cx="368" cy="140" rx="26" ry="48" fill="#7f9e94" transform="rotate(24 368 140)"/><ellipse cx="330" cy="110" rx="26" ry="48" fill="#e8dcc0" transform="rotate(-8 330 110)"/>`);
    case 'toy-mouse':
      return S(`<ellipse cx="256" cy="320" rx="120" ry="80" fill="#9aa0ab"/><circle cx="352" cy="260" r="34" fill="#9aa0ab"/><circle cx="368" cy="216" r="22" fill="#c9cdd3"/><path d="M 136 320 q -60 -10 -56 -60" fill="none"/><circle cx="292" cy="308" r="8" fill="${OUTLINE}" stroke="none"/>`);
    case 'hideout-box':
    case 'hideout-house':
      return S(`<rect x="96" y="180" width="320" height="250" rx="24" fill="#c9a26e"/><circle cx="256" cy="330" r="62" fill="#7a5a38"/><rect x="96" y="150" width="320" height="44" rx="20" fill="#b58c58"/>`);
    case 'scratcher-small':
      return S(`<path d="M 100 360 q 156 -120 312 0 l 0 40 l -312 0 Z" fill="#c9a26e"/><path d="M 130 350 q 126 -90 252 0" fill="none"/>`);
    case 'scratcher-tower':
      return S(`<rect x="160" y="120" width="70" height="270" rx="30" fill="#c9a26e"/><rect x="120" y="380" width="260" height="52" rx="24" fill="#b58c58"/><ellipse cx="196" cy="112" rx="96" ry="30" fill="#efe3cb"/><circle cx="330" cy="170" r="24" fill="#d97f5f"/>`);
    case 'decor-rug':
      return S(`<ellipse cx="256" cy="330" rx="190" ry="80" fill="#b56a5a"/><ellipse cx="256" cy="330" rx="140" ry="54" fill="none" stroke="#efe3cb" stroke-width="8"/>`);
    case 'decor-plant':
      return S(`<path d="M 190 330 L 322 330 L 300 430 L 212 430 Z" fill="#c97f5a"/><circle cx="256" cy="240" r="70" fill="#7f9e70"/><circle cx="190" cy="280" r="46" fill="#93b184"/><circle cx="322" cy="280" r="46" fill="#93b184"/>`);
    case 'decor-painting':
      return S(`<rect x="120" y="140" width="272" height="212" rx="28" fill="#8a5a3c"/><rect x="150" y="168" width="212" height="156" rx="16" fill="#e8dcc0"/><path d="M 190 250 q 66 -60 132 0 q -66 44 -132 0 Z" fill="#7f9e94"/><circle cx="300" cy="236" r="8" fill="${OUTLINE}" stroke="none"/>`);
    default:
      return S(`<rect x="130" y="170" width="252" height="252" rx="48" fill="${FILL}"/>`);
  }
}

// Room module fallbacks. wall/floor are opaque tiles; the rest keyed-style shapes.
export function roomFallbackSvg(id) {
  const S = (inner, w = 512, h = 512) => Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`
  );
  if (id === 'wall') {
    let dots = '';
    for (let y = 40; y < 256; y += 64) for (let x = 40 + ((y / 64) % 2) * 32; x < 512; x += 64) {
      dots += `<circle cx="${x}" cy="${y}" r="4" fill="#e2cfae"/>`;
    }
    return S(`<rect width="512" height="256" fill="#f0e2c8"/><rect y="216" width="512" height="14" fill="#d9c19a"/>${dots}`, 512, 256);
  }
  if (id === 'floor') {
    let planks = '';
    for (let i = 0; i < 4; i++) planks += `<rect x="0" y="${i * 32}" width="512" height="30" fill="${i % 2 ? '#dcb98a' : '#e3c294'}"/><line x1="${(i * 128) % 512}" y1="${i * 32}" x2="${(i * 128) % 512}" y2="${i * 32 + 30}" stroke="#c9a26e" stroke-width="3"/>`;
    return S(planks, 512, 128);
  }
  if (id === 'window') {
    return S(`<g stroke="${OUTLINE}" stroke-width="12" stroke-linejoin="round"><rect x="106" y="76" width="300" height="340" rx="60" fill="#8a5a3c"/><rect x="136" y="106" width="240" height="280" rx="40" fill="#bcd6da"/><line x1="256" y1="110" x2="256" y2="382"/><line x1="140" y1="246" x2="372" y2="246"/><circle cx="200" cy="170" r="26" fill="#f4e6b8" stroke="none"/></g>`);
  }
  if (id === 'door') {
    return S(`<g stroke="${OUTLINE}" stroke-width="12" stroke-linejoin="round"><path d="M 136 470 L 136 190 Q 136 96 256 96 Q 376 96 376 190 L 376 470 Z" fill="#c99a62"/><circle cx="256" cy="230" r="46" fill="#bcd6da"/><circle cx="330" cy="380" r="14" fill="#8a5a3c"/></g>`);
  }
  return S(`<rect x="120" y="120" width="272" height="272" rx="48" fill="#d9c6a5" stroke="${OUTLINE}" stroke-width="10"/>`);
}

export function uiFallbackSvg(id, size) {
  const S = (inner) => Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 128 128"><g stroke="${OUTLINE}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">${inner}</g></svg>`
  );
  switch (id) {
    case 'particle-heart':
      return S(`<path d="M 64 104 C 20 74 16 44 36 32 C 52 22 64 36 64 44 C 64 36 76 22 92 32 C 112 44 108 74 64 104 Z" fill="#d96a6a"/>`);
    case 'particle-star':
      return S(`<path d="M 64 14 L 76 52 L 114 64 L 76 76 L 64 114 L 52 76 L 14 64 L 52 52 Z" fill="#e8c25f"/>`);
    case 'particle-dust':
      return S(`<circle cx="44" cy="78" r="18" fill="#cfc8bd"/><circle cx="76" cy="62" r="24" fill="#ddd6ca"/><circle cx="98" cy="88" r="14" fill="#cfc8bd"/>`);
    case 'particle-zzz':
      return S(`<path d="M 20 30 L 52 30 L 20 66 L 52 66" fill="none" stroke="#8f92c9" stroke-width="10"/><path d="M 62 58 L 84 58 L 62 82 L 84 82" fill="none" stroke="#8f92c9" stroke-width="8"/><path d="M 92 88 L 106 88 L 92 104 L 106 104" fill="none" stroke="#8f92c9" stroke-width="6"/>`);
    case 'particle-crumbs':
      return S(`<circle cx="44" cy="80" r="10" fill="#a97e4f"/><circle cx="72" cy="60" r="8" fill="#c99a62"/><circle cx="88" cy="86" r="7" fill="#a97e4f"/><circle cx="58" cy="98" r="6" fill="#8a5a3c"/>`);
    case 'icon-food':
      return S(`<path d="M 20 58 A 44 30 0 0 0 108 58 L 102 86 Q 64 106 26 86 Z" fill="#c97f5a"/><ellipse cx="64" cy="58" rx="44" ry="12" fill="#8a5a3c"/><circle cx="52" cy="52" r="5" fill="#a97e4f" stroke="none"/><circle cx="72" cy="54" r="5" fill="#a97e4f" stroke="none"/>`);
    case 'icon-energy':
      return S(`<path d="M 70 12 L 34 66 L 58 66 L 50 116 L 94 54 L 68 54 Z" fill="#e8c25f"/>`);
    case 'icon-fun':
      return S(`<circle cx="64" cy="64" r="40" fill="#d97f5f"/><path d="M 28 50 q 36 -24 72 0 M 26 76 q 38 24 76 0" fill="none"/><path d="M 100 34 q 20 -12 14 -28" fill="none"/>`);
    case 'icon-stress':
      return S(`<path d="M 34 78 Q 20 78 20 64 Q 20 52 34 52 Q 36 34 56 34 Q 74 34 78 48 Q 96 44 102 58 Q 108 74 92 78 Z" fill="#8f92c9"/><path d="M 46 90 l -8 14 M 68 92 l -8 14 M 90 90 l -8 14" stroke="#6c6fae"/>`);
    default:
      return S(`<circle cx="64" cy="64" r="40" fill="#d9c6a5"/>`);
  }
}

export async function writeSvgPng(buf, outPath, { size } = {}) {
  await ensureDir(outPath);
  let img = sharp(buf);
  if (size) img = img.resize(size, size);
  await img.png().toFile(outPath);
  return outPath;
}
