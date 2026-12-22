import fs from 'node:fs';
import path from 'node:path';
import opentype from 'opentype.js';

const ROOT = '/Users/sn_legends/Documents/rent prj';
const WORK = path.join(ROOT, 'tmp/custom-icons/drendor-brand');
const OUT = path.join(ROOT, 'brand/drendor-logos');

const fontBuf = fs.readFileSync(path.join(WORK, 'Unbounded-Bold.ttf'));
const font = opentype.parse(
  fontBuf.buffer.slice(fontBuf.byteOffset, fontBuf.byteOffset + fontBuf.byteLength)
);

// Brand tokens (from web/src/styles/soar-red.css)
const C = {
  obsidian: '#080708',
  alabaster: '#f5f2ef',
  paper: '#f4f1ec',
  crimsonDeep: '#4c0519',
  crimsonDark: '#881337',
  crimsonMid: '#be123c',
  crimson: '#e11d48',
  crimsonBright: '#ff385c',
  crimsonLight: '#ff6b86',
  roseHighlight: '#ffe4e6',
  white: '#ffffff',
};

// Utility: clean 4-point concave spark star centered at (cx, cy)
function sparkPath(cx, cy, rOuter, rInner = rOuter * 0.23) {
  const k = rInner;
  const o = rOuter;
  return [
    `M ${fmt(cx)} ${fmt(cy - o)}`,
    `C ${fmt(cx + k * 0.35)} ${fmt(cy - k * 1.15)} ${fmt(cx + k * 1.15)} ${fmt(cy - k * 0.35)} ${fmt(cx + o)} ${fmt(cy)}`,
    `C ${fmt(cx + k * 1.15)} ${fmt(cy + k * 0.35)} ${fmt(cx + k * 0.35)} ${fmt(cy + k * 1.15)} ${fmt(cx)} ${fmt(cy + o)}`,
    `C ${fmt(cx - k * 0.35)} ${fmt(cy + k * 1.15)} ${fmt(cx - k * 1.15)} ${fmt(cy + k * 0.35)} ${fmt(cx - o)} ${fmt(cy)}`,
    `C ${fmt(cx - k * 1.15)} ${fmt(cy - k * 0.35)} ${fmt(cx - k * 0.35)} ${fmt(cy - k * 1.15)} ${fmt(cx)} ${fmt(cy - o)} Z`,
  ].join(' ');
}

function fmt(n) {
  return Number(n.toFixed(2));
}

// Extract per-glyph outlined paths for "drendor" with tight optical kerning
function buildWordmarkGlyphs(fontSize = 188, tracking = -4) {
  const text = 'drendor';
  const glyphs = [];
  let x = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const g = font.charToGlyph(ch);
    const p = g.getPath(x, 0, fontSize);
    const bb = p.getBoundingBox();
    glyphs.push({ ch, index: i, d: p.toPathData(2), bb, x });
    let adv = (g.advanceWidth * fontSize) / font.unitsPerEm;
    // Optical pair adjustments for sleek Unbounded display rhythm
    const next = text[i + 1] || '';
    if (ch === 'd' && next === 'r') adv -= fontSize * 0.015;
    if (ch === 'r' && next === 'e') adv -= fontSize * 0.032;
    if (ch === 'o' && next === 'r') adv -= fontSize * 0.012;
    x += adv + tracking;
  }
  const minX = Math.min(...glyphs.map((g) => g.bb.x1));
  const maxX = Math.max(...glyphs.map((g) => g.bb.x2));
  const minY = Math.min(...glyphs.map((g) => g.bb.y1));
  const maxY = Math.max(...glyphs.map((g) => g.bb.y2));
  return {
    glyphs,
    width: maxX - minX,
    height: maxY - minY,
    minX,
    maxX,
    minY,
    maxY,
  };
}

// Build circular arc-placed outlined uppercase lettering (zero <text> font dependency)
function buildArcLetters({ text, cx, cy, radius, fontSize, isBottom = false, trackingDeg = 1.6 }) {
  const items = [];
  let totalDeg = 0;
  const degPerPx = 180 / (Math.PI * radius);

  for (let i = 0; i < text.length; i++) {
    const g = font.charToGlyph(text[i]);
    const p = g.getPath(0, 0, fontSize);
    const bb = p.getBoundingBox();
    const advPx = (g.advanceWidth * fontSize) / font.unitsPerEm;
    const widthDeg = advPx * degPerPx;
    items.push({ ch: text[i], d: p.toPathData(2), bb, advPx, widthDeg });
    totalDeg += widthDeg + (i < text.length - 1 ? trackingDeg : 0);
  }

  const out = [];
  if (!isBottom) {
    // Top arc centered at -90 deg (12 o'clock), sweeping clockwise left -> right
    let angle = -90 - totalDeg / 2;
    for (const item of items) {
      const midAngle = angle + item.widthDeg / 2;
      const rad = (midAngle * Math.PI) / 180;
      const gx = cx + radius * Math.cos(rad);
      const gy = cy + radius * Math.sin(rad);
      const rot = midAngle + 90;
      const midX = (item.bb.x1 + item.bb.x2) / 2;
      const midY = (item.bb.y1 + item.bb.y2) / 2;
      out.push(
        `<g transform="translate(${fmt(gx)} ${fmt(gy)}) rotate(${fmt(rot)}) translate(${fmt(-midX)} ${fmt(-midY)})"><path d="${item.d}"/></g>`
      );
      angle += item.widthDeg + trackingDeg;
    }
  } else {
    // Bottom arc centered at +90 deg (6 o'clock), readable left -> right (counter-clockwise)
    let angle = 90 + totalDeg / 2;
    for (const item of items) {
      const midAngle = angle - item.widthDeg / 2;
      const rad = (midAngle * Math.PI) / 180;
      const gx = cx + radius * Math.cos(rad);
      const gy = cy + radius * Math.sin(rad);
      const rot = midAngle - 90;
      const midX = (item.bb.x1 + item.bb.x2) / 2;
      const midY = (item.bb.y1 + item.bb.y2) / 2;
      out.push(
        `<g transform="translate(${fmt(gx)} ${fmt(gy)}) rotate(${fmt(rot)}) translate(${fmt(-midX)} ${fmt(-midY)})"><path d="${item.d}"/></g>`
      );
      angle -= item.widthDeg + trackingDeg;
    }
  }
  return out.join('\n    ');
}

// ============================================================================
// MASTER SYMBOL: Drendor Twisted Möbius Ribbon "D" (1024x1024 local coords)
// Faithful vector sculpture modeled on approved Concepts #4 & #8
// ============================================================================

// Shared ribbon paths in 1024x1024 coordinate space (centered ~212..838, 168..856)
const RIBBON_D = {
  // Sculpted cohesive inner-left Möbius twist band (thick, bold, zero thin hairlines at 32px)
  backFold:
    'M 278 214 C 216 254 206 346 254 432 C 296 508 344 584 352 670 C 360 742 396 804 468 830 C 384 844 302 818 264 748 C 228 682 232 586 202 486 C 174 392 178 286 238 220 C 252 206 266 206 278 214 Z',

  // Sweeping right D-bowl ribbon (from top-left crest around right arch into lower-left base)
  rightArch:
    'M 272 192 C 350 168 486 168 584 190 C 736 226 838 352 838 512 C 838 684 726 814 562 842 C 470 858 358 856 290 834 C 264 824 268 772 308 764 C 378 750 462 752 536 736 C 646 712 710 624 710 512 C 710 398 642 312 530 288 C 460 272 368 272 296 284 C 242 292 224 208 272 192 Z',

  // Inner caustic dark-ruby shadow ribbon hugging the inner edge of the right arch
  rightArchInnerShade:
    'M 332 278 C 406 266 486 266 552 284 C 662 314 728 402 728 512 C 728 628 656 720 538 746 C 468 760 396 758 332 766 C 404 740 470 738 530 722 C 626 696 686 616 686 512 C 686 408 628 330 534 304 C 472 286 402 286 332 278 Z',

  // Front pinched S-wave spine ribbon (loops from top-left over front, pinches gracefully, sweeps to bottom-left)
  frontSpine:
    'M 262 192 C 338 174 422 224 452 318 C 478 398 460 490 418 570 C 374 656 322 712 318 768 C 316 808 348 836 400 846 C 324 858 242 840 214 780 C 186 722 214 644 268 570 C 318 500 356 434 346 362 C 336 288 288 246 232 264 C 198 274 200 208 262 192 Z',

  // Specular highlights (razor-clean curved glass glints)
  specTopArch:
    'M 320 202 C 414 184 522 186 604 214 C 710 248 784 338 802 444 C 774 352 702 272 598 238 C 516 212 414 206 320 202 Z',
  specRightRim:
    'M 804 426 C 824 510 812 608 764 684 C 722 752 648 802 558 820 C 640 788 704 738 742 672 C 786 598 804 510 804 426 Z',
  specSpineCrest:
    'M 254 212 C 318 198 390 240 418 318 C 440 382 430 456 398 524 C 412 456 414 388 392 330 C 366 262 310 224 254 212 Z',
  specSpineLower:
    'M 278 588 C 234 652 214 720 236 770 C 254 808 296 828 342 832 C 304 816 272 794 260 760 C 244 714 260 652 278 588 Z',
  specInnerCounter:
    'M 420 296 C 482 288 548 302 602 336 C 546 314 484 304 420 296 Z',
};

function renderRibbonDColor(prefix = 'rd') {
  const defs = `
    <linearGradient id="${prefix}-arch" x1="20%" y1="8%" x2="88%" y2="92%">
      <stop offset="0%" stop-color="#ff6b86"/>
      <stop offset="22%" stop-color="#e11d48"/>
      <stop offset="56%" stop-color="#9f1239"/>
      <stop offset="82%" stop-color="#e11d48"/>
      <stop offset="100%" stop-color="#ff4769"/>
    </linearGradient>
    <linearGradient id="${prefix}-back" x1="15%" y1="15%" x2="75%" y2="90%">
      <stop offset="0%" stop-color="#9f1239"/>
      <stop offset="50%" stop-color="#4c0519"/>
      <stop offset="100%" stop-color="#be123c"/>
    </linearGradient>
    <linearGradient id="${prefix}-spine" x1="20%" y1="5%" x2="75%" y2="95%">
      <stop offset="0%" stop-color="#ff859d"/>
      <stop offset="24%" stop-color="#ff385c"/>
      <stop offset="58%" stop-color="#be123c"/>
      <stop offset="86%" stop-color="#e11d48"/>
      <stop offset="100%" stop-color="#ff6b86"/>
    </linearGradient>
    <linearGradient id="${prefix}-spec" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.92"/>
      <stop offset="55%" stop-color="#ffe4e6" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0.06"/>
    </linearGradient>
    <linearGradient id="${prefix}-spec2" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.82"/>
      <stop offset="60%" stop-color="#fda4af" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${prefix}-shade" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#3b0313" stop-opacity="0.62"/>
      <stop offset="50%" stop-color="#4c0519" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#2a020d" stop-opacity="0.58"/>
    </linearGradient>
    <filter id="${prefix}-shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="8" dy="10" stdDeviation="14" flood-color="#2a020d" flood-opacity="0.55"/>
    </filter>`;

  const body = `
    <g>
      <path d="${RIBBON_D.backFold}" fill="url(#${prefix}-back)"/>
      <path d="${RIBBON_D.rightArch}" fill="url(#${prefix}-arch)"/>
      <path d="${RIBBON_D.rightArchInnerShade}" fill="url(#${prefix}-shade)"/>
      <path d="${RIBBON_D.specTopArch}" fill="url(#${prefix}-spec)"/>
      <path d="${RIBBON_D.specRightRim}" fill="url(#${prefix}-spec2)"/>
      <path d="${RIBBON_D.specInnerCounter}" fill="#ffffff" fill-opacity="0.55"/>
      <path d="${RIBBON_D.frontSpine}" fill="url(#${prefix}-spine)" filter="url(#${prefix}-shadow)"/>
      <path d="${RIBBON_D.specSpineCrest}" fill="url(#${prefix}-spec)"/>
      <path d="${RIBBON_D.specSpineLower}" fill="url(#${prefix}-spec2)"/>
    </g>`;

  return { defs, body };
}

// Pure flat monochrome Ribbon D with TRUE transparent negative-space separation gaps
function renderRibbonDMono(fillColor, prefix = 'rdm') {
  const defs = `
    <mask id="${prefix}-arch-gap" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
      <rect x="0" y="0" width="1024" height="1024" fill="#ffffff"/>
      <path d="${RIBBON_D.frontSpine}" fill="#000000" stroke="#000000" stroke-width="32" stroke-linejoin="round" stroke-linecap="round"/>
    </mask>`;

  // Clean 2-band flat monochrome sculpture (zero tiny stray slivers at 16-36px!)
  const body = `
    <g fill="${fillColor}">
      <path d="${RIBBON_D.rightArch}" mask="url(#${prefix}-arch-gap)"/>
      <path d="${RIBBON_D.frontSpine}"/>
    </g>`;

  return { defs, body };
}

// ============================================================================
// 01 & 03-D: Standalone Twisted Ribbon D (1024x1024)
// ============================================================================
function svgRibbonD(mode) {
  if (mode === 'color') {
    const { defs, body } = renderRibbonDColor('d-col');
    return wrapSvg(1024, 1024, defs, body);
  }
  const fill = mode === 'mono-white' ? C.alabaster : mode === 'mono-black' ? C.obsidian : 'currentColor';
  const { defs, body } = renderRibbonDMono(fill, `d-${mode}`);
  return wrapSvg(1024, 1024, defs, body);
}

// ============================================================================
// 02: Wordmark "drendor" with diagonal cut on first 'd' + 4-point spark (1600x400)
// ============================================================================
function renderWordmarkBlock({ textFill, sparkFill, sparkGradId, prefix, targetX, targetBaselineY, fontSize = 192, includeSpark = true }) {
  const wm = buildWordmarkGlyphs(fontSize, -3.5);
  // First glyph 'd' diagonal flow cut coordinates (matching Concept #2!)
  const firstD = wm.glyphs[0];
  const dW = firstD.bb.x2 - firstD.bb.x1;
  const dH = firstD.bb.y2 - firstD.bb.y1;
  // Crisp 45° diagonal flow slash cleanly splitting bowl-stem junction
  const cutX1 = firstD.bb.x1 + dW * 0.52;
  const cutY1 = firstD.bb.y2 - dH * 0.17;
  const cutX2 = firstD.bb.x2 + dW * 0.06;
  const cutY2 = firstD.bb.y1 + dH * 0.37;
  const cutWidth = fontSize * 0.052;

  // Spark sits gracefully at top-right of last 'r'
  const lastR = wm.glyphs[wm.glyphs.length - 1];
  const spX = lastR.bb.x2 + fontSize * 0.135;
  const spY = lastR.bb.y1 - fontSize * 0.105;
  const spR = fontSize * 0.145;

  const shiftX = targetX - wm.minX;
  const shiftY = targetBaselineY;

  const defs = `
    <mask id="${prefix}-dcut" maskUnits="userSpaceOnUse" x="${fmt(firstD.bb.x1 - 40)}" y="${fmt(firstD.bb.y1 - 40)}" width="${fmt(dW + 80)}" height="${fmt(dH + 80)}">
      <rect x="${fmt(firstD.bb.x1 - 40)}" y="${fmt(firstD.bb.y1 - 40)}" width="${fmt(dW + 80)}" height="${fmt(dH + 80)}" fill="#ffffff"/>
      <line x1="${fmt(cutX1)}" y1="${fmt(cutY1)}" x2="${fmt(cutX2)}" y2="${fmt(cutY2)}" stroke="#000000" stroke-width="${fmt(cutWidth)}" stroke-linecap="square"/>
    </mask>${
      includeSpark && sparkGradId
        ? `
    <linearGradient id="${sparkGradId}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ff6b86"/>
      <stop offset="55%" stop-color="#ff385c"/>
      <stop offset="100%" stop-color="#e11d48"/>
    </linearGradient>`
        : ''
    }`;

  const glyphPaths = wm.glyphs
    .map((g, idx) =>
      idx === 0
        ? `<path d="${g.d}" mask="url(#${prefix}-dcut)"/>`
        : `<path d="${g.d}"/>`
    )
    .join('\n      ');

  const sparkEl = includeSpark
    ? `\n      <path d="${sparkPath(spX, spY, spR)}" fill="${sparkGradId ? `url(#${sparkGradId})` : sparkFill}"/>`
    : '';

  const body = `
    <g transform="translate(${fmt(shiftX)} ${fmt(shiftY)})">
      <g fill="${textFill}">
      ${glyphPaths}
      </g>${sparkEl}
    </g>`;

  return { defs, body, totalWidth: wm.width + (includeSpark ? fontSize * 0.28 : 0), wm };
}

function svgWordmark(mode) {
  const W = 1600;
  const H = 400;
  const fontSize = 216;
  const sample = buildWordmarkGlyphs(fontSize, -3.5);
  const fullW = sample.width + fontSize * 0.26;
  const startX = (W - fullW) / 2;
  const baselineY = H / 2 - (sample.minY + sample.maxY) / 2;

  const isColorDark = mode === 'color-dark';
  const isColorLight = mode === 'color-light';
  const textFill =
    isColorDark || mode === 'mono-white'
      ? C.alabaster
      : isColorLight || mode === 'mono-black'
      ? C.obsidian
      : 'currentColor';
  const sparkFill =
    mode === 'mono-white' ? C.alabaster : mode === 'mono-black' ? C.obsidian : 'currentColor';
  const sparkGradId = isColorDark || isColorLight ? `wm-sp-${mode}` : null;

  const { defs, body } = renderWordmarkBlock({
    textFill,
    sparkFill,
    sparkGradId,
    prefix: `wm-${mode}`,
    targetX: startX,
    targetBaselineY: baselineY,
    fontSize,
  });
  return wrapSvg(W, H, defs, body);
}

// ============================================================================
// 03-DR: Intertwined Sculptural "DR" Monogram (1024x1024)
// Faithful geometric liquid-glass ribbon monogram modeled on Concept #3 (v2)
// ============================================================================
const DR_PATHS = {
  // Bold rounded-shoulder D on the left (x: 156..592, y: 204..820)
  dBand:
    'M 188 204 L 368 204 C 522 204 610 318 610 512 C 610 706 522 820 368 820 L 188 820 C 166 820 156 808 156 786 L 156 238 C 156 216 166 204 188 204 Z M 266 306 L 266 718 L 364 718 C 454 718 502 644 502 512 C 502 380 454 306 364 306 Z',

  // Sweeping R bowl interlocking seamlessly from inner D loop to right crest (x: 416..840, y: 204..612)
  rBowl:
    'M 564 204 C 734 204 832 288 832 418 C 832 528 758 604 636 620 L 584 526 C 674 520 724 480 724 418 C 724 344 666 304 568 304 C 492 304 452 344 452 406 C 452 462 496 504 584 526 L 606 618 C 460 604 366 520 366 406 C 366 280 442 204 564 204 Z',

  // Dynamic sweeping R diagonal ribbon leg (blends tangentially from inner R curve down-right)
  rLeg:
    'M 452 404 C 454 468 508 504 606 534 C 706 564 772 648 844 792 C 854 812 844 824 820 824 L 742 824 C 722 824 710 814 698 792 C 638 686 584 634 494 608 C 404 582 364 510 366 410 C 368 366 450 364 452 404 Z',

  // Glass highlights for DR
  specDLeft: 'M 178 242 L 210 242 L 210 782 L 178 782 Z',
  specDTop:
    'M 212 220 L 368 220 C 472 220 546 286 576 392 C 542 308 468 248 368 248 L 212 248 Z',
  specRCrest:
    'M 578 220 C 700 220 792 284 810 388 C 778 308 696 250 578 250 Z',
  specRLeg:
    'M 412 468 C 436 520 502 544 592 568 C 680 592 742 664 814 794 C 742 684 676 616 584 590 C 492 564 426 534 412 468 Z',
};

function svgMonogramDR(mode) {
  if (mode === 'color') {
    const defs = `
      <linearGradient id="dr-d" x1="10%" y1="5%" x2="85%" y2="95%">
        <stop offset="0%" stop-color="#ff6b86"/>
        <stop offset="30%" stop-color="#e11d48"/>
        <stop offset="70%" stop-color="#9f1239"/>
        <stop offset="100%" stop-color="#ff385c"/>
      </linearGradient>
      <linearGradient id="dr-rbowl" x1="15%" y1="0%" x2="90%" y2="100%">
        <stop offset="0%" stop-color="#ff4769"/>
        <stop offset="45%" stop-color="#be123c"/>
        <stop offset="100%" stop-color="#6b0a26"/>
      </linearGradient>
      <linearGradient id="dr-rleg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ff859d"/>
        <stop offset="35%" stop-color="#ff385c"/>
        <stop offset="78%" stop-color="#e11d48"/>
        <stop offset="100%" stop-color="#9f1239"/>
      </linearGradient>
      <linearGradient id="dr-spec" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.82"/>
        <stop offset="65%" stop-color="#ffe4e6" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
      </linearGradient>
      <filter id="dr-sh" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="6" dy="10" stdDeviation="12" flood-color="#2a020d" flood-opacity="0.6"/>
      </filter>`;

    const body = `
      <g>
        <path d="${DR_PATHS.rBowl}" fill="url(#dr-rbowl)"/>
        <path d="${DR_PATHS.specRCrest}" fill="url(#dr-spec)"/>
        <path d="${DR_PATHS.dBand}" fill-rule="evenodd" fill="url(#dr-d)" filter="url(#dr-sh)"/>
        <path d="${DR_PATHS.specDLeft}" fill="url(#dr-spec)" opacity="0.55"/>
        <path d="${DR_PATHS.specDTop}" fill="url(#dr-spec)"/>
        <path d="${DR_PATHS.rLeg}" fill="url(#dr-rleg)" filter="url(#dr-sh)"/>
        <path d="${DR_PATHS.specRLeg}" fill="url(#dr-spec)"/>
      </g>`;
    return wrapSvg(1024, 1024, defs, body);
  }

  const fill = mode === 'mono-white' ? C.alabaster : mode === 'mono-black' ? C.obsidian : 'currentColor';
  const id = `drm-${mode}`;
  const defs = `
    <mask id="${id}-rbowl-gap" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
      <rect x="0" y="0" width="1024" height="1024" fill="#ffffff"/>
      <path d="${DR_PATHS.dBand}" fill-rule="evenodd" fill="#000000" stroke="#000000" stroke-width="32" stroke-linejoin="round"/>
      <path d="${DR_PATHS.rLeg}" fill="#000000" stroke="#000000" stroke-width="30" stroke-linejoin="round"/>
    </mask>
    <mask id="${id}-d-gap" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
      <rect x="0" y="0" width="1024" height="1024" fill="#ffffff"/>
      <path d="${DR_PATHS.rLeg}" fill="#000000" stroke="#000000" stroke-width="32" stroke-linejoin="round"/>
    </mask>`;
  const body = `
    <g fill="${fill}">
      <path d="${DR_PATHS.rBowl}" mask="url(#${id}-rbowl-gap)"/>
      <path d="${DR_PATHS.dBand}" fill-rule="evenodd" mask="url(#${id}-d-gap)"/>
      <path d="${DR_PATHS.rLeg}"/>
    </g>`;
  return wrapSvg(1024, 1024, defs, body);
}

// ============================================================================
// 04: Pictorial Symbol — Telegram Chat Crescent + 4-Point Node Spark (1024x1024)
// Directly inspired by v2 Concept #4 & Reference #1
// ============================================================================
const PICTORIAL_CRESCENT =
  'M 538 148 C 350 156 196 312 192 504 C 190 568 206 628 236 680 L 178 784 C 170 798 184 812 198 804 L 314 748 C 378 794 458 820 544 818 C 682 814 800 726 848 602 C 854 584 834 574 820 586 C 752 652 664 688 566 688 C 414 688 308 584 308 446 C 308 326 394 226 538 176 C 556 170 556 146 538 148 Z';

const PICTORIAL_SPEC_OUTER =
  'M 498 172 C 344 196 226 332 222 496 C 220 558 236 616 264 666 L 218 752 C 254 694 268 654 256 614 C 244 574 238 534 242 490 C 254 342 356 218 498 172 Z';

const PICTORIAL_SPEC_BOTTOM =
  'M 332 732 C 402 778 486 798 574 790 C 676 780 762 722 812 634 C 752 706 668 754 568 762 C 482 770 402 758 332 732 Z';

function svgPictorial(mode) {
  const starD = sparkPath(558, 464, 138, 32);
  if (mode === 'color-dark' || mode === 'color-light') {
    const starFill = mode === 'color-dark' ? C.alabaster : C.obsidian;
    const id = `pic-${mode}`;
    const defs = `
      <linearGradient id="${id}-cr" x1="15%" y1="10%" x2="88%" y2="88%">
        <stop offset="0%" stop-color="#ff6b86"/>
        <stop offset="28%" stop-color="#ff385c"/>
        <stop offset="65%" stop-color="#e11d48"/>
        <stop offset="100%" stop-color="#881337"/>
      </linearGradient>
      <linearGradient id="${id}-spec" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.9"/>
        <stop offset="55%" stop-color="#ffe4e6" stop-opacity="0.38"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
      </linearGradient>
      <filter id="${id}-glow" x="-40%" y="-40%" width="180%" height="180%">
        <feDropShadow dx="0" dy="0" stdDeviation="14" flood-color="#ff385c" flood-opacity="0.45"/>
      </filter>`;
    const body = `
      <g>
        <path d="${PICTORIAL_CRESCENT}" fill="url(#${id}-cr)"/>
        <path d="${PICTORIAL_SPEC_OUTER}" fill="url(#${id}-spec)"/>
        <path d="${PICTORIAL_SPEC_BOTTOM}" fill="url(#${id}-spec)" opacity="0.75"/>
        <path d="${starD}" fill="${starFill}" filter="url(#${id}-glow)"/>
      </g>`;
    return wrapSvg(1024, 1024, defs, body);
  }
  const fill = mode === 'mono-white' ? C.alabaster : mode === 'mono-black' ? C.obsidian : 'currentColor';
  const body = `
    <g fill="${fill}">
      <path d="${PICTORIAL_CRESCENT}"/>
      <path d="${starD}"/>
    </g>`;
  return wrapSvg(1024, 1024, '', body);
}

// ============================================================================
// 05: Abstract Mark — Woven Orbital Flow Infinity Knot (1024x1024)
// Mathematically exact over-under interlocking stadium ribbons (from v2 #5 & Ref #5)
// ============================================================================
function svgAbstract(mode) {
  // Two identical rounded-stadium orbital rings rotated +36 deg and -36 deg
  // Ring center (512, 512), outer rect: width 710, height 384, rx 192; stroke 84
  const rx = 192;
  const w = 680;
  const h = 368;
  const x0 = 512 - w / 2;
  const y0 = 512 - h / 2;
  const strokeW = 86;

  // For true alternating weave:
  // Ring A (+36°) goes OVER Ring B (-36°) at TOP (y < 512) and BOTTOM-RIGHT?
  // Wait: two crossed ovals intersect at 4 points: TOP (512, ~300), BOTTOM (512, ~724), LEFT (~290, 512), RIGHT (~734, 512)!
  // Let's make:
  // - TOP & BOTTOM crossings: Ring A (+36°) is OVER Ring B (-36°)
  // - LEFT & RIGHT crossings: Ring B (-36°) is OVER Ring A (+36°)
  // That produces a 100% genuine alternating topological knot!

  const ringShape = `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" fill="none" stroke-width="${strokeW}"/>`;
  const ringSpecOuter = `<rect x="${x0 - 24}" y="${y0 - 24}" width="${w + 48}" height="${h + 48}" rx="${rx + 24}" ry="${rx + 24}" fill="none" stroke-width="10"/>`;
  const ringSpecInner = `<rect x="${x0 + 24}" y="${y0 + 24}" width="${w - 48}" height="${h - 48}" rx="${rx - 24}" ry="${rx - 24}" fill="none" stroke-width="7"/>`;

  if (mode === 'color') {
    const defs = `
      <linearGradient id="ab-g1" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ff6b86"/>
        <stop offset="28%" stop-color="#e11d48"/>
        <stop offset="56%" stop-color="#881337"/>
        <stop offset="82%" stop-color="#ff385c"/>
        <stop offset="100%" stop-color="#fda4af"/>
      </linearGradient>
      <linearGradient id="ab-g2" x1="100%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#ff859d"/>
        <stop offset="30%" stop-color="#ff385c"/>
        <stop offset="62%" stop-color="#9f1239"/>
        <stop offset="88%" stop-color="#e11d48"/>
        <stop offset="100%" stop-color="#ff6b86"/>
      </linearGradient>
      <linearGradient id="ab-spec" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.85"/>
        <stop offset="50%" stop-color="#ffe4e6" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0.65"/>
      </linearGradient>
      <clipPath id="ab-clip-tb">
        <polygon points="180,0 844,0 512,512"/>
        <polygon points="512,512 844,1024 180,1024"/>
      </clipPath>
      <filter id="ab-sh" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#24020c" flood-opacity="0.72"/>
      </filter>`;

    const ringA = (extra = '') => `
      <g transform="rotate(36 512 512)" ${extra}>
        <rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" fill="none" stroke="url(#ab-g1)" stroke-width="${strokeW}"/>
        <rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" fill="none" stroke="#4c0519" stroke-opacity="0.38" stroke-width="32"/>
        <rect x="${x0 - 22}" y="${y0 - 22}" width="${w + 44}" height="${h + 44}" rx="${rx + 22}" ry="${rx + 22}" fill="none" stroke="url(#ab-spec)" stroke-width="9"/>
        <rect x="${x0 + 22}" y="${y0 + 22}" width="${w - 44}" height="${h - 44}" rx="${rx - 22}" ry="${rx - 22}" fill="none" stroke="#ffe4e6" stroke-opacity="0.4" stroke-width="6"/>
      </g>`;

    const ringB = () => `
      <g transform="rotate(-36 512 512)" filter="url(#ab-sh)">
        <rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" fill="none" stroke="url(#ab-g2)" stroke-width="${strokeW}"/>
        <rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" fill="none" stroke="#4c0519" stroke-opacity="0.34" stroke-width="30"/>
        <rect x="${x0 - 22}" y="${y0 - 22}" width="${w + 44}" height="${h + 44}" rx="${rx + 22}" ry="${rx + 22}" fill="none" stroke="url(#ab-spec)" stroke-width="9"/>
        <rect x="${x0 + 22}" y="${y0 + 22}" width="${w - 44}" height="${h - 44}" rx="${rx - 22}" ry="${rx - 22}" fill="none" stroke="#ffe4e6" stroke-opacity="0.4" stroke-width="6"/>
      </g>`;

    const body = `
      <g>
        ${ringA()}
        ${ringB()}
        <g clip-path="url(#ab-clip-tb)">
          ${ringA('filter="url(#ab-sh)"')}
        </g>
      </g>`;
    return wrapSvg(1024, 1024, defs, body);
  }

  // Monochrome alternating weave with crisp transparent crossing gaps!
  const stroke = mode === 'mono-white' ? C.alabaster : mode === 'mono-black' ? C.obsidian : 'currentColor';
  const id = `abm-${mode}`;
  const gapW = strokeW + 36;
  const defs = `
    <clipPath id="${id}-tb">
      <rect x="350" y="0" width="324" height="450"/>
      <rect x="350" y="574" width="324" height="450"/>
    </clipPath>
    <clipPath id="${id}-lr">
      <rect x="0" y="340" width="440" height="344"/>
      <rect x="584" y="340" width="440" height="344"/>
    </clipPath>
    <mask id="${id}-maskA" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
      <rect x="0" y="0" width="1024" height="1024" fill="#ffffff"/>
      <g clip-path="url(#${id}-lr)">
        <g transform="rotate(-36 512 512)">
          <rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" fill="none" stroke="#000000" stroke-width="${gapW}"/>
        </g>
      </g>
    </mask>
    <mask id="${id}-maskB" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
      <rect x="0" y="0" width="1024" height="1024" fill="#ffffff"/>
      <g clip-path="url(#${id}-tb)">
        <g transform="rotate(36 512 512)">
          <rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" fill="none" stroke="#000000" stroke-width="${gapW}"/>
        </g>
      </g>
    </mask>`;

  const body = `
    <g stroke="${stroke}">
      <g mask="url(#${id}-maskA)">
        <g transform="rotate(36 512 512)">${ringShape}</g>
      </g>
      <g mask="url(#${id}-maskB)">
        <g transform="rotate(-36 512 512)">${ringShape}</g>
      </g>
    </g>`;
  return wrapSvg(1024, 1024, defs, body);
}

// ============================================================================
// 06: Mascot — Drendor Cyber-Bot Sprite (1024x1024)
// Directly inspired by v2 Concept #6 (cyber-cat bot head + crimson halo & ears)
// ============================================================================
const MASCOT = {
  // Smooth cyber-bot helmet head + integrated cat-signal ears
  earLeft:
    'M 284 446 C 266 364 246 276 260 250 C 276 220 338 258 408 334 Z',
  earLeftInner:
    'M 298 410 C 286 356 276 300 284 286 C 292 272 332 298 378 346 Z',
  earRight:
    'M 740 446 C 758 364 778 276 764 250 C 748 220 686 258 616 334 Z',
  earRightInner:
    'M 726 410 C 738 356 748 300 740 286 C 732 272 692 298 646 346 Z',
  headShell:
    'M 512 316 C 674 316 766 404 766 544 C 766 672 674 748 512 748 C 350 748 258 672 258 544 C 258 404 350 316 512 316 Z',
  podLeft: 'M 258 494 C 234 504 230 578 258 606 Z',
  podRight: 'M 766 494 C 790 504 794 578 766 606 Z',
  visor:
    'M 418 424 L 606 424 C 676 424 710 472 710 544 C 710 632 646 690 512 690 C 378 690 314 632 314 544 C 314 472 348 424 418 424 Z',
  visorSheen:
    'M 346 462 C 382 432 440 426 512 426 C 584 426 642 434 678 462 C 638 446 582 440 512 440 C 442 440 386 446 346 462 Z',
  // Happy crescent left eye
  eyeLeft:
    'M 366 564 C 376 508 446 504 468 556 C 472 566 462 574 452 568 C 430 554 398 554 382 570 C 374 578 364 572 366 564 Z',
  // Confident winking crescent right eye
  eyeRight:
    'M 564 562 C 584 526 638 522 664 548 C 670 554 664 566 654 562 C 630 552 598 556 576 570 C 566 576 558 570 564 562 Z',
};

function svgMascot(mode) {
  if (mode === 'color') {
    const defs = `
      <linearGradient id="ms-halo" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ff6b86"/>
        <stop offset="50%" stop-color="#ff385c"/>
        <stop offset="100%" stop-color="#e11d48"/>
      </linearGradient>
      <linearGradient id="ms-shell" x1="50%" y1="0%" x2="50%" y2="100%">
        <stop offset="0%" stop-color="#3a3538"/>
        <stop offset="38%" stop-color="#1d1a1d"/>
        <stop offset="100%" stop-color="#0b090b"/>
      </linearGradient>
      <linearGradient id="ms-visor" x1="50%" y1="0%" x2="50%" y2="100%">
        <stop offset="0%" stop-color="#1c191c"/>
        <stop offset="45%" stop-color="#090809"/>
        <stop offset="100%" stop-color="#171417"/>
      </linearGradient>
      <linearGradient id="ms-ear" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#ff5c7c"/>
        <stop offset="100%" stop-color="#c80e32"/>
      </linearGradient>
      <filter id="ms-glow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="0" stdDeviation="16" flood-color="#ff385c" flood-opacity="0.52"/>
      </filter>
      <filter id="ms-eyeglow" x="-40%" y="-40%" width="180%" height="180%">
        <feDropShadow dx="0" dy="0" stdDeviation="8" flood-color="#ffffff" flood-opacity="0.55"/>
      </filter>`;

    const body = `
      <g>
        <circle cx="512" cy="512" r="392" fill="none" stroke="url(#ms-halo)" stroke-width="18" filter="url(#ms-glow)"/>
        <g transform="translate(512 512) scale(0.9) translate(-512 -512)">
          <path d="${MASCOT.podLeft}" fill="#e11d48"/>
          <path d="${MASCOT.podRight}" fill="#e11d48"/>
          <path d="${MASCOT.earLeft}" fill="url(#ms-shell)" stroke="#4c464a" stroke-width="4" stroke-linejoin="round"/>
          <path d="${MASCOT.earRight}" fill="url(#ms-shell)" stroke="#4c464a" stroke-width="4" stroke-linejoin="round"/>
          <path d="${MASCOT.earLeftInner}" fill="none" stroke="url(#ms-ear)" stroke-width="14" stroke-linejoin="round"/>
          <path d="${MASCOT.earRightInner}" fill="none" stroke="url(#ms-ear)" stroke-width="14" stroke-linejoin="round"/>
          <path d="${MASCOT.headShell}" fill="url(#ms-shell)" stroke="#4c464a" stroke-width="5"/>
          <path d="${MASCOT.visor}" fill="url(#ms-visor)" stroke="#3c373a" stroke-width="6"/>
          <path d="${MASCOT.visorSheen}" fill="#ffffff" fill-opacity="0.22"/>
          <path d="${MASCOT.eyeLeft}" fill="${C.alabaster}" filter="url(#ms-eyeglow)"/>
          <path d="${MASCOT.eyeRight}" fill="${C.alabaster}" filter="url(#ms-eyeglow)"/>
        </g>
      </g>`;
    return wrapSvg(1024, 1024, defs, body);
  }

  // Flat ultra-clean single-color vector mascot (works on any background with true transparent cutouts!)
  const fill = mode === 'mono-white' ? C.alabaster : mode === 'mono-black' ? C.obsidian : 'currentColor';
  const id = `msm-${mode}`;
  const defs = `
    <mask id="${id}-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024">
      <rect x="0" y="0" width="1024" height="1024" fill="#ffffff"/>
      <path d="${MASCOT.earLeftInner}" fill="#000000"/>
      <path d="${MASCOT.earRightInner}" fill="#000000"/>
      <path d="${MASCOT.visor}" fill="#000000"/>
    </mask>`;
  const body = `
    <g fill="${fill}">
      <circle cx="512" cy="512" r="392" fill="none" stroke="${fill}" stroke-width="20"/>
      <g transform="translate(512 512) scale(0.9) translate(-512 -512)">
        <g mask="url(#${id}-cut)">
          <path d="${MASCOT.podLeft}"/>
          <path d="${MASCOT.podRight}"/>
          <path d="${MASCOT.earLeft}"/>
          <path d="${MASCOT.earRight}"/>
          <path d="${MASCOT.headShell}"/>
        </g>
        <path d="${MASCOT.eyeLeft}"/>
        <path d="${MASCOT.eyeRight}"/>
      </g>
    </g>`;
  return wrapSvg(1024, 1024, defs, body);
}

// ============================================================================
// 07: Emblem — Swiss-Futuristic Circular Tech Seal DRENDOR / DRENDOR.COM (1024x1024)
// Directly inspired by v2 Concept #7
// ============================================================================
function svgEmblem(mode) {
  const isColorDark = mode === 'color-dark';
  const isColorLight = mode === 'color-light';
  const isMono = !isColorDark && !isColorLight;

  const ink =
    isColorDark || mode === 'mono-white'
      ? C.alabaster
      : isColorLight || mode === 'mono-black'
      ? C.obsidian
      : 'currentColor';
  const accent = isMono ? ink : C.crimsonBright;
  const tickColor = isMono ? ink : ink;

  // 72 precision bezel ticks around r=402..424
  const ticks = [];
  for (let i = 0; i < 72; i++) {
    const deg = i * 5;
    // Skip right behind the two horizontal diamond stars (deg near 0 or 180)
    const isMajor = deg % 30 === 0;
    const r1 = isMajor ? 396 : 408;
    const r2 = 426;
    const rad = (deg * Math.PI) / 180;
    const x1 = 512 + r1 * Math.cos(rad);
    const y1 = 512 + r1 * Math.sin(rad);
    const x2 = 512 + r2 * Math.cos(rad);
    const y2 = 512 + r2 * Math.sin(rad);
    ticks.push(
      `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${tickColor}" stroke-opacity="${isMajor ? (isMono ? '1' : '0.85') : isMono ? '0.65' : '0.42'}" stroke-width="${isMajor ? 4 : 2.2}" stroke-linecap="round"/>`
    );
  }

  // Curved outlined letters (100% vector <path>, zero <text>!)
  const topArc = buildArcLetters({
    text: 'DRENDOR',
    cx: 512,
    cy: 512,
    radius: 326,
    fontSize: 64,
    isBottom: false,
    trackingDeg: 2.6,
  });
  const bottomArc = buildArcLetters({
    text: 'DRENDOR.COM',
    cx: 512,
    cy: 512,
    radius: 332,
    fontSize: 52,
    isBottom: true,
    trackingDeg: 1.8,
  });

  // Left & right accent arcs + diamond stars
  const starL = sparkPath(180, 512, 28, 7);
  const starR = sparkPath(844, 512, 28, 7);

  // Center Ribbon D icon scaled cleanly inside r=244 inner ring
  const centerScale = 0.44;
  const centerOffset = 512 - 512 * centerScale;
  const innerIcon = isMono
    ? renderRibbonDMono(ink, `emb-d-${mode}`)
    : renderRibbonDColor(`emb-d-${mode}`);

  const defs = innerIcon.defs;
  const body = `
    <g>
      <circle cx="512" cy="512" r="462" fill="none" stroke="${ink}" stroke-width="7"/>
      <circle cx="512" cy="512" r="444" fill="none" stroke="${accent}" stroke-width="5"/>
      <circle cx="512" cy="512" r="244" fill="none" stroke="${ink}" stroke-width="5"/>
      ${ticks.join('\n      ')}
      <path d="M 190 454 A 328 328 0 0 1 224 358" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round"/>
      <path d="M 834 454 A 328 328 0 0 0 800 358" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round"/>
      <path d="M 190 570 A 328 328 0 0 0 228 672" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round"/>
      <path d="M 834 570 A 328 328 0 0 1 796 672" fill="none" stroke="${accent}" stroke-width="5" stroke-linecap="round"/>
      <path d="${starL}" fill="${ink}"/>
      <path d="${starR}" fill="${ink}"/>
      <g fill="${ink}">
        ${topArc}
        ${bottomArc}
      </g>
      <g transform="translate(${fmt(centerOffset)} ${fmt(centerOffset)}) scale(${centerScale})">
        ${innerIcon.body}
      </g>
    </g>`;

  return wrapSvg(1024, 1024, defs, body);
}

// ============================================================================
// 08: Combination Lockup — Exact Approved #8 Horizontal (1600x400) & Stacked (1024x1024)
// ============================================================================
function svgCombinationHorizontal(mode) {
  const W = 1600;
  const H = 400;
  const isColorDark = mode === 'color-dark';
  const isColorLight = mode === 'color-light';
  const isMono = !isColorDark && !isColorLight;

  const textFill =
    isColorDark || mode === 'mono-white'
      ? C.alabaster
      : isColorLight || mode === 'mono-black'
      ? C.obsidian
      : 'currentColor';

  // Icon scale: Ribbon D spans ~y:168..856 (688px tall). At scale 0.34 -> 234px tall!
  const iconScale = 0.345;
  const iconVisualW = 640 * iconScale; // ~221px
  const gap = 58;
  const fontSize = 188;
  const wmSample = buildWordmarkGlyphs(fontSize, -3.5);
  const wmW = wmSample.width;
  const totalW = iconVisualW + gap + wmW;
  const leftEdge = (W - totalW) / 2;

  // Align icon visual left (200 * scale) to leftEdge, vertical center (512 * scale) to H/2
  const iconTx = leftEdge - 200 * iconScale;
  const iconTy = H / 2 - 512 * iconScale;

  const wmStartX = leftEdge + iconVisualW + gap;
  const wmBaselineY = H / 2 - (wmSample.minY + wmSample.maxY) / 2 + 4;

  const icon = isMono
    ? renderRibbonDMono(textFill, `ch-d-${mode}`)
    : renderRibbonDColor(`ch-d-${mode}`);

  const wm = renderWordmarkBlock({
    textFill,
    sparkFill: textFill,
    sparkGradId: null,
    prefix: `ch-wm-${mode}`,
    targetX: wmStartX,
    targetBaselineY: wmBaselineY,
    fontSize,
    includeSpark: false,
  });

  const defs = `${icon.defs}\n${wm.defs}`;
  const body = `
    <g>
      <g transform="translate(${fmt(iconTx)} ${fmt(iconTy)}) scale(${iconScale})">
        ${icon.body}
      </g>
      ${wm.body}
    </g>`;

  return wrapSvg(W, H, defs, body);
}

function svgCombinationStacked(mode) {
  const W = 1024;
  const H = 1024;
  const isColorDark = mode === 'color-dark';
  const isColorLight = mode === 'color-light';
  const isMono = !isColorDark && !isColorLight;

  const textFill =
    isColorDark || mode === 'mono-white'
      ? C.alabaster
      : isColorLight || mode === 'mono-black'
      ? C.obsidian
      : 'currentColor';

  const iconScale = 0.56;
  const iconTx = W / 2 - 520 * iconScale;
  const iconTy = 365 - 512 * iconScale;

  const fontSize = 142;
  const wmSample = buildWordmarkGlyphs(fontSize, -2.5);
  const wmW = wmSample.width;
  const wmStartX = (W - wmW) / 2;
  const wmBaselineY = 772;

  const icon = isMono
    ? renderRibbonDMono(textFill, `cs-d-${mode}`)
    : renderRibbonDColor(`cs-d-${mode}`);

  const wm = renderWordmarkBlock({
    textFill,
    sparkFill: textFill,
    sparkGradId: null,
    prefix: `cs-wm-${mode}`,
    targetX: wmStartX,
    targetBaselineY: wmBaselineY,
    fontSize,
    includeSpark: false,
  });

  const defs = `${icon.defs}\n${wm.defs}`;
  const body = `
    <g>
      <g transform="translate(${fmt(iconTx)} ${fmt(iconTy)}) scale(${iconScale})">
        ${icon.body}
      </g>
      ${wm.body}
    </g>`;

  return wrapSvg(W, H, defs, body);
}

function wrapSvg(width, height, defs, body) {
  const defsBlock = defs && defs.trim() ? `\n  <defs>${defs}\n  </defs>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${defsBlock}\n  ${body.trim()}\n</svg>\n`;
}

// ============================================================================
// GENERATE ALL FILES
// ============================================================================
const dirs = ['color', 'mono-white', 'mono-black', 'current-color'];
for (const d of dirs) {
  fs.mkdirSync(path.join(OUT, d), { recursive: true });
}

const manifest = [];
function save(sub, filename, content, meta) {
  const full = path.join(OUT, sub, filename);
  fs.writeFileSync(full, content, 'utf8');
  manifest.push({ sub, filename, full, ...meta });
}

// 1. Monochrome Master Mark (01) + Color Ribbon D Monogram (03-d)
save('color', '03-monogram-d.svg', svgRibbonD('color'), { cat: '03-monogram-d', group: 'square', title: 'Буквенный (D)' });
save('mono-white', '01-monochrome-mark.svg', svgRibbonD('mono-white'), { cat: '01-monochrome', group: 'square', title: 'Одноцветный (знак)' });
save('mono-black', '01-monochrome-mark.svg', svgRibbonD('mono-black'), { cat: '01-monochrome', group: 'square', title: 'Одноцветный (знак)' });
save('current-color', '01-monochrome-mark.svg', svgRibbonD('currentColor'), { cat: '01-monochrome', group: 'square', title: 'Одноцветный (currentColor)' });

// 2. Wordmark (02)
save('color', '02-wordmark-dark.svg', svgWordmark('color-dark'), { cat: '02-wordmark', group: 'wide', title: 'Словесный (на тёмном)' });
save('color', '02-wordmark-light.svg', svgWordmark('color-light'), { cat: '02-wordmark', group: 'wide', title: 'Словесный (на светлом)' });
save('mono-white', '02-wordmark.svg', svgWordmark('mono-white'), { cat: '02-wordmark', group: 'wide', title: 'Словесный (ЧБ белый)' });
save('mono-black', '02-wordmark.svg', svgWordmark('mono-black'), { cat: '02-wordmark', group: 'wide', title: 'Словесный (ЧБ чёрный)' });
save('current-color', '02-wordmark.svg', svgWordmark('currentColor'), { cat: '02-wordmark', group: 'wide', title: 'Словесный (currentColor)' });

// 3. Monogram DR (03-dr)
save('color', '03-monogram-dr.svg', svgMonogramDR('color'), { cat: '03-monogram-dr', group: 'square', title: 'Монограмма (DR)' });
save('mono-white', '03-monogram-dr.svg', svgMonogramDR('mono-white'), { cat: '03-monogram-dr', group: 'square', title: 'Монограмма DR (ЧБ)' });
save('mono-black', '03-monogram-dr.svg', svgMonogramDR('mono-black'), { cat: '03-monogram-dr', group: 'square', title: 'Монограмма DR (ЧБ)' });
save('current-color', '03-monogram-dr.svg', svgMonogramDR('currentColor'), { cat: '03-monogram-dr', group: 'square', title: 'Монограмма DR (currentColor)' });

// 4. Pictorial Mark (04)
save('color', '04-pictorial-dark.svg', svgPictorial('color-dark'), { cat: '04-pictorial', group: 'square', title: 'Образный знак' });
save('color', '04-pictorial-light.svg', svgPictorial('color-light'), { cat: '04-pictorial', group: 'square', title: 'Образный (на светлом)' });
save('mono-white', '04-pictorial.svg', svgPictorial('mono-white'), { cat: '04-pictorial', group: 'square', title: 'Образный (ЧБ)' });
save('mono-black', '04-pictorial.svg', svgPictorial('mono-black'), { cat: '04-pictorial', group: 'square', title: 'Образный (ЧБ)' });
save('current-color', '04-pictorial.svg', svgPictorial('currentColor'), { cat: '04-pictorial', group: 'square', title: 'Образный (currentColor)' });

// 5. Abstract Mark (05)
save('color', '05-abstract.svg', svgAbstract('color'), { cat: '05-abstract', group: 'square', title: 'Абстрактный знак' });
save('mono-white', '05-abstract.svg', svgAbstract('mono-white'), { cat: '05-abstract', group: 'square', title: 'Абстрактный (ЧБ)' });
save('mono-black', '05-abstract.svg', svgAbstract('mono-black'), { cat: '05-abstract', group: 'square', title: 'Абстрактный (ЧБ)' });
save('current-color', '05-abstract.svg', svgAbstract('currentColor'), { cat: '05-abstract', group: 'square', title: 'Абстрактный (currentColor)' });

// 6. Mascot (06)
save('color', '06-mascot.svg', svgMascot('color'), { cat: '06-mascot', group: 'square', title: 'Персонаж (маскот)' });
save('mono-white', '06-mascot.svg', svgMascot('mono-white'), { cat: '06-mascot', group: 'square', title: 'Маскот (ЧБ)' });
save('mono-black', '06-mascot.svg', svgMascot('mono-black'), { cat: '06-mascot', group: 'square', title: 'Маскот (ЧБ)' });
save('current-color', '06-mascot.svg', svgMascot('currentColor'), { cat: '06-mascot', group: 'square', title: 'Маскот (currentColor)' });

// 7. Emblem (07)
save('color', '07-emblem-dark.svg', svgEmblem('color-dark'), { cat: '07-emblem', group: 'square', title: 'Эмблема (на тёмном)' });
save('color', '07-emblem-light.svg', svgEmblem('color-light'), { cat: '07-emblem', group: 'square', title: 'Эмблема (на светлом)' });
save('mono-white', '07-emblem.svg', svgEmblem('mono-white'), { cat: '07-emblem', group: 'square', title: 'Эмблема (ЧБ)' });
save('mono-black', '07-emblem.svg', svgEmblem('mono-black'), { cat: '07-emblem', group: 'square', title: 'Эмблема (ЧБ)' });
save('current-color', '07-emblem.svg', svgEmblem('currentColor'), { cat: '07-emblem', group: 'square', title: 'Эмблема (currentColor)' });

// 8. Combination Mark (08 horizontal + stacked)
save('color', '08-combination-dark.svg', svgCombinationHorizontal('color-dark'), { cat: '08-combination', group: 'wide', title: 'Комбинированный (на тёмном)' });
save('color', '08-combination-light.svg', svgCombinationHorizontal('color-light'), { cat: '08-combination', group: 'wide', title: 'Комбинированный (на светлом)' });
save('mono-white', '08-combination.svg', svgCombinationHorizontal('mono-white'), { cat: '08-combination', group: 'wide', title: 'Комбинированный (ЧБ)' });
save('mono-black', '08-combination.svg', svgCombinationHorizontal('mono-black'), { cat: '08-combination', group: 'wide', title: 'Комбинированный (ЧБ)' });
save('current-color', '08-combination.svg', svgCombinationHorizontal('currentColor'), { cat: '08-combination', group: 'wide', title: 'Комбинированный (currentColor)' });

save('color', '08-combination-stacked-dark.svg', svgCombinationStacked('color-dark'), { cat: '08-combination-stacked', group: 'square', title: 'Комбинированный вертикальный' });
save('color', '08-combination-stacked-light.svg', svgCombinationStacked('color-light'), { cat: '08-combination-stacked', group: 'square', title: 'Комбинированный вертикальный (светлый)' });
save('mono-white', '08-combination-stacked.svg', svgCombinationStacked('mono-white'), { cat: '08-combination-stacked', group: 'square', title: 'Комбинированный вертикальный (ЧБ)' });
save('mono-black', '08-combination-stacked.svg', svgCombinationStacked('mono-black'), { cat: '08-combination-stacked', group: 'square', title: 'Комбинированный вертикальный (ЧБ)' });

// Write HTML contact sheets for headless Chrome visual verification!
function embedSvg(rel) {
  return fs.readFileSync(path.join(OUT, rel), 'utf8');
}

const sheet1Html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #080708; color: #f5f2ef; font-family: -apple-system, BlinkMacSystemFont, sans-serif; padding: 36px; width: 1680px; }
  h1 { font-size: 28px; font-weight: 700; letter-spacing: -0.02em; margin-bottom: 6px; }
  .sub { color: #9b9498; font-size: 14px; margin-bottom: 26px; }
  .wide-row { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; }
  .card { border-radius: 20px; padding: 20px; display: flex; flex-direction: column; gap: 12px; border: 1px solid rgba(255,255,255,0.1); }
  .dark { background: #0d0b0d; }
  .light { background: #f4f1ec; color: #080708; border-color: rgba(8,7,8,0.12); }
  .lbl { font-size: 13px; font-weight: 600; opacity: 0.78; letter-spacing: 0.02em; display: flex; justify-content: space-between; }
  .stage { display: flex; align-items: center; justify-content: center; width: 100%; }
  .stage.wide svg { width: 100%; height: 155px; }
  .stage.sq svg { width: 280px; height: 280px; }
  .mini { display: flex; gap: 16px; align-items: center; justify-content: center; padding-top: 8px; border-top: 1px solid rgba(128,128,128,0.18); }
  .mini svg { width: 36px; height: 36px; }
  .mini span { font-size: 11px; opacity: 0.6; }
</style></head><body>
  <h1>DRENDOR — Brand SVG System (Color)</h1>
  <div class="sub">Obsidian #080708 × Signal Crimson #e11d48 / #ff385c × Alabaster #f5f2ef · 100% pure self-contained SVG vectors</div>
  <div class="wide-row">
    <div class="card dark"><div class="lbl"><span>08 · Комбинированный (Combination)</span><span>1600×400</span></div><div class="stage wide">${embedSvg('color/08-combination-dark.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>02 · Словесный (Wordmark)</span><span>1600×400</span></div><div class="stage wide">${embedSvg('color/02-wordmark-dark.svg')}</div></div>
  </div>
  <div class="grid">
    <div class="card dark"><div class="lbl"><span>03a · Монограмма D</span><span>1024×1024</span></div><div class="stage sq">${embedSvg('color/03-monogram-d.svg')}</div><div class="mini"><span>36px:</span>${embedSvg('color/03-monogram-d.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>03b · Монограмма DR</span><span>1024×1024</span></div><div class="stage sq">${embedSvg('color/03-monogram-dr.svg')}</div><div class="mini"><span>36px:</span>${embedSvg('color/03-monogram-dr.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>04 · Образный знак</span><span>1024×1024</span></div><div class="stage sq">${embedSvg('color/04-pictorial-dark.svg')}</div><div class="mini"><span>36px:</span>${embedSvg('color/04-pictorial-dark.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>05 · Абстрактный</span><span>1024×1024</span></div><div class="stage sq">${embedSvg('color/05-abstract.svg')}</div><div class="mini"><span>36px:</span>${embedSvg('color/05-abstract.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>06 · Персонаж (Маскот)</span><span>1024×1024</span></div><div class="stage sq">${embedSvg('color/06-mascot.svg')}</div><div class="mini"><span>36px:</span>${embedSvg('color/06-mascot.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>07 · Эмблема</span><span>1024×1024</span></div><div class="stage sq">${embedSvg('color/07-emblem-dark.svg')}</div><div class="mini"><span>36px:</span>${embedSvg('color/07-emblem-dark.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>08b · Вертикальный</span><span>1024×1024</span></div><div class="stage sq">${embedSvg('color/08-combination-stacked-dark.svg')}</div><div class="mini"><span>36px:</span>${embedSvg('color/08-combination-stacked-dark.svg')}</div></div>
    <div class="card light"><div class="lbl"><span>08c · Светлая тема</span><span>1024×1024</span></div><div class="stage sq">${embedSvg('color/08-combination-stacked-light.svg')}</div><div class="mini"><span>36px:</span>${embedSvg('color/03-monogram-d.svg')}</div></div>
  </div>
</body></html>`;

const sheet2Html = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #141214; color: #f5f2ef; font-family: -apple-system, BlinkMacSystemFont, sans-serif; padding: 36px; width: 1680px; }
  h1 { font-size: 28px; font-weight: 700; letter-spacing: -0.02em; margin-bottom: 6px; }
  .sub { color: #9b9498; font-size: 14px; margin-bottom: 24px; }
  .wide-row { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 18px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
  .card { border-radius: 20px; padding: 18px; display: flex; flex-direction: column; gap: 10px; border: 1px solid rgba(255,255,255,0.1); }
  .dark { background: #080708; color: #f5f2ef; }
  .light { background: #f4f1ec; color: #080708; border-color: rgba(8,7,8,0.12); }
  .lbl { font-size: 12px; font-weight: 600; opacity: 0.72; display: flex; justify-content: space-between; }
  .stage { display: flex; align-items: center; justify-content: center; width: 100%; }
  .stage.wide svg { width: 100%; height: 125px; }
  .stage.sq svg { width: 220px; height: 220px; }
</style></head><body>
  <h1>DRENDOR — Одноцветная / ЧБ линейка (Mono White & Mono Black)</h1>
  <div class="sub">100% single-color flat SVG vectors with true transparent cutouts · tested on Obsidian #080708 & Paper #f4f1ec</div>
  <div class="wide-row">
    <div class="card dark"><div class="lbl"><span>08 · Комбинированный (Mono White)</span><span>#f5f2ef</span></div><div class="stage wide">${embedSvg('mono-white/08-combination.svg')}</div></div>
    <div class="card light"><div class="lbl"><span>08 · Комбинированный (Mono Black)</span><span>#080708</span></div><div class="stage wide">${embedSvg('mono-black/08-combination.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>02 · Словесный (Mono White)</span><span>#f5f2ef</span></div><div class="stage wide">${embedSvg('mono-white/02-wordmark.svg')}</div></div>
    <div class="card light"><div class="lbl"><span>02 · Словесный (Mono Black)</span><span>#080708</span></div><div class="stage wide">${embedSvg('mono-black/02-wordmark.svg')}</div></div>
  </div>
  <div class="grid">
    <div class="card dark"><div class="lbl"><span>01 · Одноцветный знак</span><span>White</span></div><div class="stage sq">${embedSvg('mono-white/01-monochrome-mark.svg')}</div></div>
    <div class="card light"><div class="lbl"><span>01 · Одноцветный знак</span><span>Black</span></div><div class="stage sq">${embedSvg('mono-black/01-monochrome-mark.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>03 · Монограмма DR</span><span>White</span></div><div class="stage sq">${embedSvg('mono-white/03-monogram-dr.svg')}</div></div>
    <div class="card light"><div class="lbl"><span>03 · Монограмма DR</span><span>Black</span></div><div class="stage sq">${embedSvg('mono-black/03-monogram-dr.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>04 · Образный знак</span><span>White</span></div><div class="stage sq">${embedSvg('mono-white/04-pictorial.svg')}</div></div>
    <div class="card light"><div class="lbl"><span>04 · Образный знак</span><span>Black</span></div><div class="stage sq">${embedSvg('mono-black/04-pictorial.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>05 · Абстрактный</span><span>White</span></div><div class="stage sq">${embedSvg('mono-white/05-abstract.svg')}</div></div>
    <div class="card light"><div class="lbl"><span>05 · Абстрактный</span><span>Black</span></div><div class="stage sq">${embedSvg('mono-black/05-abstract.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>06 · Маскот</span><span>White</span></div><div class="stage sq">${embedSvg('mono-white/06-mascot.svg')}</div></div>
    <div class="card light"><div class="lbl"><span>06 · Маскот</span><span>Black</span></div><div class="stage sq">${embedSvg('mono-black/06-mascot.svg')}</div></div>
    <div class="card dark"><div class="lbl"><span>07 · Эмблема</span><span>White</span></div><div class="stage sq">${embedSvg('mono-white/07-emblem.svg')}</div></div>
    <div class="card light"><div class="lbl"><span>07 · Эмблема</span><span>Black</span></div><div class="stage sq">${embedSvg('mono-black/07-emblem.svg')}</div></div>
  </div>
</body></html>`;

fs.writeFileSync(path.join(WORK, 'sheet-color.html'), sheet1Html, 'utf8');
fs.writeFileSync(path.join(WORK, 'sheet-mono.html'), sheet2Html, 'utf8');
console.log(`Generated ${manifest.length} SVGs in ${OUT}`);
