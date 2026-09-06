// generate-art.mjs — orchestrator for the Cat Hotel art pipeline.
// Usage: node tools/generate-art.mjs [cats|cats:master|cats:variants|cats:strips|furniture|rooms|ui|all]
// Idempotent: skips any asset whose output files already exist on disk.
// Every action is recorded in tools/art-log.json.
import fsp from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  ROOT, ASSETS, TMP, STYLE,
  fileExists, ensureDir, produceImage, normalizeFrame, sliceStrip, stripClusters,
  callImageModel, chromaKey, qaTransparentPng, writeSvgPng, getCallCount,
  catFallbackSvg, objectFallbackSvg, roomFallbackSvg, uiFallbackSvg, CAT_FALLBACK_COLORS,
} from './art-lib.mjs';

const NO_STICKER_BORDER = 'No white die-cut sticker border around the cat — clean silhouette edges only.';

// Masters live OUTSIDE public/ on purpose: the game never loads them (only the
// pipeline uses them as style references), so they must not ship in the build.
const MASTERS = path.join(ROOT, 'tools', 'masters');
const LOG_PATH = path.join(ROOT, 'tools', 'art-log.json');
const MAX_CALLS = 95;
const CATS_DIR = path.join(ASSETS, 'cats');
const FURN_DIR = path.join(ASSETS, 'furniture');
const ROOMS_DIR = path.join(ASSETS, 'rooms');
const UI_DIR = path.join(ASSETS, 'ui');

// --- logging -----------------------------------------------------------------
let logEntries = [];
try { logEntries = JSON.parse(await fsp.readFile(LOG_PATH, 'utf8')).entries ?? []; } catch { /* fresh */ }

function summarize() {
  const total = logEntries.length;
  const ok = logEntries.filter((e) => e.status === 'ok').length;
  const fb = logEntries.filter((e) => e.status === 'fallback').length;
  const failed = logEntries.filter((e) => e.status === 'failed').length;
  return { total, ok, fallback: fb, failed };
}

async function record(entry) {
  logEntries.push({ at: new Date().toISOString(), ...entry });
  // Merge-on-write so parallel runs (e.g. strips + furniture) don't clobber each other.
  let merged = logEntries;
  try {
    const onDisk = JSON.parse(await fsp.readFile(LOG_PATH, 'utf8'));
    const known = new Set(logEntries.map((e) => e.at + e.asset));
    const foreign = (onDisk.entries ?? []).filter((e) => !known.has(e.at + e.asset));
    merged = [...foreign, ...logEntries];
  } catch { /* first write */ }
  await fsp.writeFile(
    LOG_PATH,
    JSON.stringify({ updatedAt: new Date().toISOString(), modelCallsThisSession: getCallCount(), summary: summarize(), entries: merged }, null, 2)
  );
}

const warn = (msg) => console.warn('  [warn]', msg);

async function withinBudget() {
  if (getCallCount() < MAX_CALLS) return true;
  warn(`model call budget (${MAX_CALLS}) exhausted — switching to fallbacks`);
  return false;
}

// --- CATS --------------------------------------------------------------------
// VERDADE DUPLA: os ids de CAT_VARIANTS espelham CAT_VARIANT_IDS em src/types/game.ts
// (derivado p/ CatVisualId e reexportado por src/game/assetManifest.ts) — mudou um ⇒ mudar o outro.
const CAT_VARIANTS = [
  { id: 'orange-tabby', fur: null },
  { id: 'gray', fur: 'solid soft blue-gray fur with a lighter gray chest and muzzle, no stripes' },
  { id: 'black', fur: 'solid soft warm charcoal-black fur (not pure black), with bright amber-yellow eyes that stay clearly visible against the dark fur' },
  { id: 'white', fur: 'solid soft warm white fur with pale pink inner ears and clear blue eyes' },
  { id: 'cream', fur: 'soft warm cream fur with slightly darker cream stripes on the head and tail and a lighter cream chest' },
  { id: 'tuxedo', fur: 'a tuxedo pattern: mostly charcoal-black body with a large white chest and belly, white paws like little socks, and a white muzzle running up in a blaze between the eyes' },
  { id: 'calico', fur: 'a calico pattern: soft white base fur with large rounded warm-orange patches and soft gray-brown patches, one orange patch covering one ear and its eye' },
  { id: 'brown-tabby', fur: 'warm brown tabby fur with darker brown mackerel stripes, and a cream-colored chest, muzzle and paws' },
];
// VERDADE DUPLA: espelha CAT_ANIM_FRAME_COUNTS em src/game/assetManifest.ts — mudou um ⇒ mudar o outro.
const CAT_ANIMS = { idle: 2, walk: 4, sleep: 2, interact: 4 };

function catMasterPrompt() {
  return (
    `${STYLE.base} ` +
    'One single adult cat, FULL BODY, strict SIDE VIEW facing right, standing on short legs, nothing cropped. ' +
    'Proportions: the head is about 40% of the total height (big round head), compact small body, short legs, ' +
    'big round expressive green eyes, tiny pink-brown nose, long expressive tail curling up. ' +
    'Fur: orange tabby — warm muted orange with a few darker orange stripes on the back, head and tail, ' +
    'lighter cream chest and belly. Small artisanal imperfection, flat colors, minimal shading. ' +
    `${NO_STICKER_BORDER} ${STYLE.bg}`
  );
}

function catVariantPrompt(fur) {
  return (
    `Redraw the EXACT same cute sticker cat character from the reference image, changing ONLY the fur. ` +
    `Copy all of these traits exactly from the reference: BIG ROUND HEAD about 40-45% of the total height; ` +
    `huge round green eyes with white shine looking at the viewer; tiny triangle nose; compact chubby body; very short legs; ` +
    `long expressive tail curling up; dark warm brown outline; ` +
    `flat warm colors, children's storybook sticker technique. ` +
    `The body stays in strict side view facing right, same pose, same size and position in the canvas as the reference. ` +
    `Do NOT make the cat realistic, do NOT slim it down, do NOT lengthen the legs, do NOT shrink the head or the eyes. ` +
    `ONLY the fur changes: ${fur}. ` +
    `${NO_STICKER_BORDER} ${STYLE.bg}`
  );
}

function stripPrompt(anim, n) {
  const poses = {
    idle: 'frame 1: standing still and relaxed; frame 2: the exact same standing pose but breathing softly — chest raised a tiny bit',
    walk: 'a side-view walk cycle facing right: frame 1 front and back legs apart in mid-stride; frame 2 legs gathered closer under the body; frame 3 the opposite diagonal mid-stride; frame 4 legs gathered again. Keep the body level at the same height in every frame, tail waving gently differently in each frame',
    sleep: 'the cat curled up in a round ball, sleeping with eyes closed: frame 1 curled up resting; frame 2 the identical curl but breathing — body subtly rounder and head tilted a tiny bit',
    interact: 'the cat sitting and playing, facing right: frame 1 sitting with one front paw raised; frame 2 the paw reaching higher with an ear perked; frame 3 a playful sitting pounce with both front paws up; frame 4 sitting back with happy closed curved eyes',
  };
  return (
    `Using the EXACT same cat as the reference image (identical design, fur colors, proportions, outline and illustration style), ` +
    `draw a sprite sheet of exactly ${n} frames showing: ${poses[anim]}. ` +
    `Layout: exactly ${n} frames in ONE single horizontal row, evenly spaced, all frames identical size with equal gaps between them, flat side view. ` +
    `${STYLE.bg} No grid lines.`
  );
}

const qaStrip = (n) => async (p) => {
  const base = await qaTransparentPng(p, { minFill: 0.04 });
  if (!base.ok) return base;
  const clusters = await stripClusters(p);
  if (clusters.length !== n) {
    return { ok: false, reason: `expected ${n} frames, found ${clusters.length} content clusters (bad layout)` };
  }
  return { ok: true };
};

async function runCatMaster() {
  const out = path.join(MASTERS, 'cat-master.png');
  if (await fileExists(out)) { console.log('cats: master exists, skip'); return true; }
  if (!(await withinBudget())) return false;
  console.log('cats: generating MASTER orange tabby...');
  const res = await produceImage({
    prompt: catMasterPrompt(),
    rawOut: path.join(TMP, 'raw-cat-master.png'),
    outPath: out,
    qa: (p) => qaTransparentPng(p, { minFill: 0.12 }),
    tries: 3,
    log: { warn },
  });
  await record({ category: 'cats', asset: 'cat-master', status: res.ok ? 'ok' : 'failed', attempts: res.attempts, error: res.error, output: out });
  console.log(`cats: master ${res.ok ? 'OK' : 'FAILED'} (${res.attempts} attempts)`);
  return res.ok;
}

async function runCatVariants() {
  const rawMaster = path.join(TMP, 'raw-cat-master.png');
  const ref = (await fileExists(rawMaster)) ? [rawMaster] : [path.join(MASTERS, 'cat-master.png')];
  for (const v of CAT_VARIANTS) {
    if (v.fur === null) continue; // master IS orange-tabby
    const out = path.join(MASTERS, `cat-${v.id}.png`);
    if (await fileExists(out)) { console.log(`cats: variant ${v.id} exists, skip`); continue; }
    if (!(await withinBudget())) {
      await writeSvgPng(catFallbackSvg(CAT_FALLBACK_COLORS[v.id], 'idle', 1), out);
      await record({ category: 'cats', asset: `variant:${v.id}`, status: 'fallback', reason: 'budget' });
      continue;
    }
    console.log(`cats: generating variant ${v.id}...`);
    const res = await produceImage({
      prompt: catVariantPrompt(v.fur),
      refImages: ref,
      rawOut: path.join(TMP, `raw-cat-${v.id}.png`),
      outPath: out,
      qa: (p) => qaTransparentPng(p, { minFill: 0.12 }),
      tries: 2,
      log: { warn },
    });
    await record({ category: 'cats', asset: `variant:${v.id}`, status: res.ok ? 'ok' : 'failed', attempts: res.attempts, error: res.error, output: out });
    console.log(`cats: variant ${v.id} ${res.ok ? 'OK' : 'FAILED'}`);
  }
}

async function catStripFallback(variant, anim, n) {
  const colors = CAT_FALLBACK_COLORS[variant];
  for (let f = 1; f <= n; f++) {
    const out = path.join(CATS_DIR, variant, `${anim}_${f}.png`);
    await writeSvgPng(catFallbackSvg(colors, anim, f), out);
  }
}

async function runCatStrips() {
  for (const v of CAT_VARIANTS) {
    const rawVariant = path.join(TMP, `raw-cat-${v.id}.png`);
    const variantKeyed = path.join(MASTERS, `cat-${v.id}.png`);
    let ref = null;
    if (v.id === 'orange-tabby') ref = (await fileExists(path.join(TMP, 'raw-cat-master.png'))) ? [path.join(TMP, 'raw-cat-master.png')] : [variantKeyed];
    else ref = (await fileExists(rawVariant)) ? [rawVariant] : [variantKeyed];
    if (!(await fileExists(ref[0]))) { console.log(`cats: no reference for ${v.id}, using SVG fallback strips`); }

    for (const [anim, n] of Object.entries(CAT_ANIMS)) {
      const framePaths = [];
      for (let f = 1; f <= n; f++) framePaths.push(path.join(CATS_DIR, v.id, `${anim}_${f}.png`));
      if (await fileExists(framePaths[n - 1])) { console.log(`cats: ${v.id}/${anim} exists, skip`); continue; }

      const stripKeyed = path.join(TMP, `strip-${v.id}-${anim}.png`);
      let sliced = false;
      let stripReady = false;
      // Reuse a previously keyed strip (crash recovery) without a model call.
      if (await fileExists(stripKeyed)) {
        const recheck = await qaStrip(n)(stripKeyed);
        stripReady = recheck.ok;
      }
      if (!stripReady && (await fileExists(ref[0])) && (await withinBudget())) {
        console.log(`cats: generating strip ${v.id}/${anim} (x${n})...`);
        const res = await produceImage({
          prompt: stripPrompt(anim, n),
          refImages: ref,
          rawOut: path.join(TMP, `raw-strip-${v.id}-${anim}.png`),
          outPath: stripKeyed,
          qa: qaStrip(n),
          tries: 2,
          log: { warn },
        });
        await record({ category: 'cats', asset: `strip:${v.id}/${anim}`, status: res.ok ? 'ok' : 'failed', attempts: res.attempts, error: res.error });
        stripReady = res.ok;
      }
      if (stripReady) {
        const { outs } = await sliceStrip(stripKeyed, n, path.join(TMP, `slice-${v.id}-${anim}-%d.png`));
        for (let f = 0; f < n; f++) {
          await normalizeFrame(outs[f], framePaths[f], { size: 512 });
        }
        sliced = true;
        console.log(`cats: strip ${v.id}/${anim} sliced + normalized`);
      }
      if (!sliced) {
        console.log(`cats: SVG fallback for ${v.id}/${anim}`);
        await catStripFallback(v.id, anim, n);
        await record({ category: 'cats', asset: `strip:${v.id}/${anim}`, status: 'fallback' });
      }
    }
  }
}

// --- FURNITURE ---------------------------------------------------------------
const FURNITURE = [
  { id: 'bed-basic', master: true, desc: 'a cozy round cat bed: one thick soft rounded cushion with a raised padded rim, warm beige and brown tones, looks soft and comfortable' },
  { id: 'hideout-box', master: true, desc: 'a cardboard box cat hideout: a warm light-brown cardboard box with a round front entrance hole and one small round window hole on the side, slightly rounded corners, simple and readable' },
  { id: 'toy-ball', master: true, desc: 'a small ball-of-yarn cat toy: warm muted orange-red yarn wound in rounded strands with a little loose thread curling away' },
  { id: 'bed-cushion', ref: 'bed-basic', desc: 'a simple rectangular soft cushion cat bed with rounded corners, warm cream fabric with subtle piping and one small folded blanket at one end' },
  { id: 'bed-sofa', ref: 'bed-basic', desc: 'a miniature cat sofa bed with two rounded armrests and a soft backrest, muted warm teal upholstery with a cream seat cushion' },
  { id: 'bowl-simple', ref: 'toy-ball', desc: 'a simple ceramic cat food bowl seen from the side: rounded shape, warm terracotta color, filled with a small mound of brown kibble' },
  { id: 'bowl-premium', ref: 'toy-ball', desc: 'a fancy ceramic cat food bowl raised on a small wooden stand: cream ceramic with a painted little fish motif and a warm golden rim, a small mound of kibble inside' },
  { id: 'toy-feather', ref: 'toy-ball', desc: 'a cat feather wand toy lying at a slight angle: a short wooden stick with two or three soft feathers in muted teal, cream and warm yellow tied on with a small string' },
  { id: 'toy-mouse', ref: 'toy-ball', desc: 'a small plush mouse cat toy: soft gray fabric body, stitched round ears, a tiny thread tail and simple embroidered eyes' },
  { id: 'hideout-house', ref: 'hideout-box', desc: 'a small wooden cat house hideout shaped like a tiny cottage with one big round entrance, warm cream walls and a brown roof, cozy storybook look' },
  { id: 'scratcher-small', ref: 'hideout-box', desc: 'a low small cat scratcher lounge made of corrugated cardboard with rounded ends and a gentle curve, simple beige cardboard surface with a few corrugation lines' },
  { id: 'scratcher-tower', ref: 'hideout-box', desc: 'a cat scratching post tower: a short carpet-covered beige base, one sisal rope wrapped column, a small round platform on top with a tiny hanging pom-pom ball' },
  { id: 'decor-rug', ref: 'bed-basic', desc: 'a small oval area rug seen at a slight top-side dollhouse angle: muted warm brick-red with a simple cream border and a simple diamond motif, thin and flat' },
  { id: 'decor-plant', ref: 'bed-basic', desc: 'a potted plant: a small terracotta pot holding a rounded bushy plant with soft round warm-green leaves' },
  { id: 'decor-painting', ref: 'bed-basic', desc: 'a small wall picture: a rounded wooden frame containing a simple naive painting of a little fish, muted warm colors' },
];

function furniturePrompt(desc) {
  return (
    `${STYLE.base} ` +
    `One single object only, centered, seen entirely, in the same dollhouse side-view perspective: ${desc}. ` +
    `Instantly readable ("what is this?" in under one second), simple, minimal detail. ` +
    `${STYLE.bg}`
  );
}

function furnitureDerivePrompt(desc) {
  return (
    `Keep the same illustration style, the same dark warm brown outline color and thickness, the same warm desaturated palette ` +
    `and the same sticker storybook technique as the reference image, but REPLACE the object in the reference with a completely different object: ${desc}. ` +
    `One single new object only, centered, seen entirely, same approximate size in the canvas, same dollhouse side-view perspective. ` +
    `Do not keep any part of the old object. ` +
    `${STYLE.bg}`
  );
}

async function runFurniture() {
  const mastersReady = {};
  for (const item of FURNITURE) {
    const out = path.join(FURN_DIR, `${item.id}.png`);
    if (await fileExists(out)) { console.log(`furniture: ${item.id} exists, skip`); mastersReady[item.id] = true; continue; }
    if (!(await withinBudget())) {
      await writeSvgPng(objectFallbackSvg(item.id), out);
      await record({ category: 'furniture', asset: item.id, status: 'fallback', reason: 'budget' });
      continue;
    }
    const isMaster = Boolean(item.master);
    const ref = [];
    if (!isMaster && mastersReady[item.ref] !== false) {
      const rawRef = path.join(TMP, `raw-furn-${item.ref}.png`);
      if (await fileExists(rawRef)) ref.push(rawRef);
    }
    console.log(`furniture: generating ${item.id}${isMaster ? ' (MASTER)' : ''}...`);
    const res = await produceImage({
      prompt: isMaster ? furniturePrompt(item.desc) : (ref.length ? furnitureDerivePrompt(item.desc) : furniturePrompt(item.desc)),
      refImages: ref,
      rawOut: path.join(TMP, `raw-furn-${item.id}.png`),
      outPath: out,
      qa: (p) => qaTransparentPng(p, { minFill: 0.08 }),
      tries: 2,
      log: { warn },
    });
    mastersReady[item.id] = res.ok;
    if (!res.ok) {
      console.log(`furniture: SVG fallback for ${item.id}`);
      await writeSvgPng(objectFallbackSvg(item.id), out);
    }
    await record({ category: 'furniture', asset: item.id, status: res.ok ? 'ok' : 'fallback', attempts: res.attempts, error: res.error, output: out });
    console.log(`furniture: ${item.id} ${res.ok ? 'OK' : 'FALLBACK'}`);
  }
}

// --- ROOMS -------------------------------------------------------------------
const ROOMS = [
  {
    id: 'wall', opaque: true, size: [512, 256],
    prompt:
      'Flat storybook illustration of a seamless horizontally tileable wall section for a cozy dollhouse room: ' +
      'one flat warm cream-beige wall color with a very subtle sparse pattern of tiny faint dots and a thin simple baseboard stripe near the bottom, ' +
      'quieter and less saturated than game characters, completely flat colors, no outlines, minimal. ' +
      'The pattern must fill the ENTIRE canvas edge to edge so it can tile horizontally; left and right edges must match seamlessly. ' +
      'No text, no watermarks, no frame borders, no vignette, no shadows.',
  },
  {
    id: 'floor', opaque: true, size: [512, 128],
    prompt:
      'Flat storybook illustration of a seamless horizontally tileable floor strip: light warm wooden planks seen from slightly above, ' +
      'soft muted warm oak tones, thin simple plank lines, a couple of small subtle knots, completely flat colors, quiet and simple, less saturated than game characters. ' +
      'The planks must fill the ENTIRE canvas edge to edge; left and right edges must match seamlessly so it tiles horizontally. ' +
      'No text, no watermarks, no frame borders, no vignette.',
  },
  {
    id: 'window', size: [512, 512],
    prompt:
      `${STYLE.base} One single storybook window: rounded warm wooden frame with four glass panes showing a soft pale blue sky, one simple little cloud and a small pale sun, ` +
      'cozy, simple, instantly readable. ' + STYLE.bg,
  },
  {
    id: 'door', size: [512, 512],
    prompt:
      `${STYLE.base} One single cute door for a cat hotel room: a rounded-top warm wood door with a tiny round window near the top and a small round wooden knob, ` +
      'simple, cozy, instantly readable. ' + STYLE.bg,
  },
];

async function runRooms() {
  for (const room of ROOMS) {
    const out = path.join(ROOMS_DIR, `${room.id}.png`);
    if (await fileExists(out)) { console.log(`rooms: ${room.id} exists, skip`); continue; }
    if (!(await withinBudget())) {
      await writeSvgPng(roomFallbackSvg(room.id), out);
      await record({ category: 'rooms', asset: room.id, status: 'fallback', reason: 'budget' });
      continue;
    }
    console.log(`rooms: generating ${room.id}...`);
    let done = false, lastErr = null;
    for (let attempt = 1; attempt <= 2 && !done; attempt++) {
      try {
        const buf = await callImageModel(room.prompt);
        const rawPath = path.join(TMP, `raw-room-${room.id}.png`);
        await ensureDir(rawPath);
        await fsp.writeFile(rawPath, buf);
        if (room.opaque) {
          await sharp(rawPath).resize(room.size[0], room.size[1], { fit: 'cover' }).png().toFile(out);
        } else {
          const keyed = path.join(TMP, `keyed-room-${room.id}.png`);
          await chromaKey(rawPath, keyed);
          await normalizeFrame(keyed, out, { size: 512, fill: 0.95 });
        }
        done = true;
      } catch (err) {
        lastErr = err;
        warn(`rooms/${room.id}: ${err.message} (attempt ${attempt})`);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
    if (!done) {
      console.log(`rooms: SVG fallback for ${room.id}`);
      await writeSvgPng(roomFallbackSvg(room.id), out);
    }
    await record({ category: 'rooms', asset: room.id, status: done ? 'ok' : 'fallback', error: done ? undefined : String(lastErr?.message || lastErr), output: out });
    console.log(`rooms: ${room.id} ${done ? 'OK' : 'FALLBACK'}`);
  }
}

// --- UI ----------------------------------------------------------------------
const UI_ICONS = [
  { id: 'icon-food', desc: 'a cat food bowl with a small mound of kibble' },
  { id: 'icon-energy', desc: 'a warm golden lightning bolt' },
  { id: 'icon-fun', desc: 'a ball of yarn with a loose curling thread' },
  { id: 'icon-stress', desc: 'a small rounded storm cloud with two tiny zigzag tension sparks below it, muted purple-blue' },
];
const UI_PARTICLES = [
  { id: 'particle-heart', desc: 'a single plump rounded heart, warm soft red (not magenta)' },
  { id: 'particle-star', desc: 'a single rounded four-pointed sparkle star, warm soft yellow' },
  { id: 'particle-dust', desc: 'a small cluster of three soft overlapping round dust puffs, pale warm gray' },
  { id: 'particle-zzz', desc: 'three rounded letter Z shapes decreasing in size arranged diagonally, soft lavender-blue', allowText: true },
  { id: 'particle-crumbs', desc: 'a few small rounded food crumb bits scattered in a loose cluster, warm brown tones' },
];

function uiPrompt(desc, allowText) {
  return (
    `${STYLE.base} ` +
    `One single simple icon or glyph, centered: ${desc}. Flat rounded shapes, thick soft dark warm brown outline, minimal detail, high legibility at small size. ` +
    (allowText ? '' : 'No text, no letters, no numbers. ') +
    STYLE.bg
  );
}

async function runUi() {
  const items = [
    ...UI_ICONS.map((i) => ({ ...i, dir: UI_DIR, size: 256, fill: 0.8, fallback: () => uiFallbackSvg(i.id, 256) })),
    ...UI_PARTICLES.map((i) => ({ ...i, dir: path.join(UI_DIR), size: 128, fill: 0.85, fallback: () => uiFallbackSvg(i.id, 128) })),
  ];
  for (const item of items) {
    const out = path.join(item.dir, `${item.id}.png`);
    if (await fileExists(out)) { console.log(`ui: ${item.id} exists, skip`); continue; }
    if (!(await withinBudget())) {
      await writeSvgPng(item.fallback(), out);
      await record({ category: 'ui', asset: item.id, status: 'fallback', reason: 'budget' });
      continue;
    }
    console.log(`ui: generating ${item.id}...`);
    const res = await produceImage({
      prompt: uiPrompt(item.desc, item.allowText),
      rawOut: path.join(TMP, `raw-${item.id}.png`),
      outPath: path.join(TMP, `keyed-${item.id}.png`),
      qa: (p) => qaTransparentPng(p, { minFill: 0.04 }),
      tries: 2,
      log: { warn },
    });
    if (res.ok) {
      await normalizeFrame(path.join(TMP, `keyed-${item.id}.png`), out, { size: item.size, fill: item.fill });
      console.log(`ui: ${item.id} OK`);
    } else {
      console.log(`ui: SVG fallback for ${item.id}`);
      await writeSvgPng(item.fallback(), out);
    }
    await record({ category: 'ui', asset: item.id, status: res.ok ? 'ok' : 'fallback', attempts: res.attempts, error: res.error, output: out });
  }
}

// --- CLI ---------------------------------------------------------------------
const arg = (process.argv[2] || 'all').toLowerCase();

const RUNNERS = {
  'cats:master': async () => { await runCatMaster(); },
  'cats:variants': async () => { await runCatVariants(); },
  'cats:strips': async () => { await runCatStrips(); },
  cats: async () => {
    if (await runCatMaster()) { await runCatVariants(); await runCatStrips(); }
    else warn('cat master failed — variants/strips skipped (fallbacks via cats:strips re-run)');
  },
  furniture: runFurniture,
  rooms: runRooms,
  ui: runUi,
  all: async () => {
    await RUNNERS.cats();
    await runFurniture();
    await runRooms();
    await runUi();
  },
};

const runner = RUNNERS[arg];
if (!runner) {
  console.error('Usage: node tools/generate-art.mjs [cats|cats:master|cats:variants|cats:strips|furniture|rooms|ui|all]');
  process.exit(1);
}

console.log(`=== generate-art: ${arg} ===`);
const t0 = Date.now();
await runner();
const s = summarize();
console.log(`=== done in ${((Date.now() - t0) / 1000).toFixed(0)}s | entries: ${s.total} (ok ${s.ok}, fallback ${s.fallback}, failed ${s.failed}) | model calls this session: ${getCallCount()} ===`);
