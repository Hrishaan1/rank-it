import type { ImageMap, Item, RankList } from '../types';
import { STICKER_TINTS } from './data';
import { INK, PAPER_LIGHT, inkOn, loadImageEl, tiltFor, tintFor } from './util';

/**
 * Draws a tier list to a canvas and returns a PNG blob.
 * Everything is drawn by hand (no DOM screenshot) so the export is crisp and predictable:
 * warm paper, halftone dots, tape, a torn-off sheet, and white-border stickers.
 */

const W = 760;
const SCALE = 2;
const PAD = 30;
const SHEET_PAD_X = 18;
const SHEET_PAD_Y = 16;
const LABEL_W = 120;
const LABEL_GAP = 14;
const CELL_W = 116;
const CELL_H = 148;
const CELL_GAP = 14;
const CELL_ROW_GAP = 10;
const ROW_PAD = 14;
const CARD_RADIUS = 14;

const FONT_DISPLAY = '"Shrikhand", "Arial Black", "Helvetica Neue", sans-serif';
const FONT_BODY = '"Bricolage Grotesque", "Trebuchet MS", "Helvetica Neue", Arial, sans-serif';
const FONT_HAND = '"Caveat", "Bradley Hand", "Comic Sans MS", cursive';

const PAPER_BG = '#f2e7d3';
const PAPER_SHEET = '#fffaf0';
const CARD_BG = '#fffdf8';
const INK_SOFT = '#6b5b4c';
const TAPE_YELLOW = 'rgba(242, 165, 44, 0.82)';
const TAPE_PINK = 'rgba(224, 99, 142, 0.72)';

export type ExportResult = { blob: Blob; width: number; height: number };

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words: string[] = [];
  for (const word of text.split(/\s+/)) {
    if (!word) continue;
    if (ctx.measureText(word).width <= maxW) {
      words.push(word);
      continue;
    }
    // A single word wider than the box: hard-break it by characters.
    let chunk = '';
    for (const ch of word) {
      if (chunk && ctx.measureText(chunk + ch).width > maxW) {
        words.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    if (chunk) words.push(chunk);
  }
  const lines: string[] = [];
  let cur = '';
  let i = 0;
  while (i < words.length) {
    const test = cur ? `${cur} ${words[i]}` : words[i];
    if (!cur || ctx.measureText(test).width <= maxW) {
      cur = test;
      i += 1;
      continue;
    }
    if (lines.length === maxLines - 1) break;
    lines.push(cur);
    cur = '';
  }
  if (cur) lines.push(cur);
  if (i < words.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last.trimEnd()}…`;
  }
  return lines.length ? lines : [''];
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  weight: number | string,
  family: string,
  start: number,
  min: number,
): number {
  let size = start;
  ctx.font = `${weight} ${size}px ${family}`;
  while (size > min && ctx.measureText(text).width > maxW) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${family}`;
  }
  return size;
}

function halftone(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  spacing = 15,
): void {
  ctx.save();
  ctx.fillStyle = color;
  for (let gy = -radius; gy <= radius; gy += spacing) {
    for (let gx = -radius; gx <= radius; gx += spacing) {
      const d = Math.hypot(gx, gy);
      if (d > radius) continue;
      const t = 1 - d / radius;
      const dot = 0.7 + t * 4.4;
      ctx.beginPath();
      ctx.arc(cx + gx, cy + gy, dot, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawTape(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, angle: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.fillStyle = color;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 2;
  for (let sx = -w / 2 + 6; sx < w / 2; sx += 11) {
    ctx.beginPath();
    ctx.moveTo(sx, -h / 2 + 3);
    ctx.lineTo(sx - 6, h / 2 - 3);
    ctx.stroke();
  }
  ctx.restore();
}

type Cell = { item: Item; img: HTMLImageElement | null };

function drawSticker(ctx: CanvasRenderingContext2D, cell: Cell, cx: number, cy: number): void {
  const { item, img } = cell;
  const isImage = img !== null;
  const cardH = isImage ? 146 : 116;
  const tilt = (tiltFor(item.id) * 1.15 * Math.PI) / 180;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);

  // Sticker body with a soft, warm drop shadow.
  ctx.save();
  ctx.shadowColor = 'rgba(33, 26, 21, 0.28)';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = CARD_BG;
  rr(ctx, -CELL_W / 2, -cardH / 2, CELL_W, cardH, CARD_RADIUS);
  ctx.fill();
  ctx.restore();

  if (img) {
    const inner = 100;
    const ix = -inner / 2;
    const iy = -cardH / 2 + 8;
    ctx.save();
    rr(ctx, ix, iy, inner, inner, 9);
    ctx.clip();
    ctx.drawImage(img, ix, iy, inner, inner);
    ctx.restore();
    // hairline around the photo
    ctx.strokeStyle = 'rgba(33, 26, 21, 0.16)';
    ctx.lineWidth = 1;
    rr(ctx, ix, iy, inner, inner, 9);
    ctx.stroke();

    // caption
    ctx.fillStyle = INK;
    ctx.font = `700 14px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = wrapLines(ctx, item.name, CELL_W - 14, 2);
    const lineH = 17;
    const blockH = lines.length * lineH;
    const capTop = iy + inner + 4;
    const capH = cardH / 2 - capTop - 4;
    const startY = capTop + (capH - blockH) / 2 + lineH / 2;
    lines.forEach((line, i) => ctx.fillText(line, 0, startY + i * lineH));
  } else {
    const inner = 100;
    const ix = -inner / 2;
    const iy = -(inner / 2);
    ctx.fillStyle = STICKER_TINTS[tintFor(item.id, STICKER_TINTS.length)];
    rr(ctx, ix, iy, inner, inner, 10);
    ctx.fill();

    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const len = item.name.length;
    const size = len <= 4 ? 23 : len <= 9 ? 19 : len <= 16 ? 16 : len <= 28 ? 14 : 12;
    ctx.font = `800 ${size}px ${FONT_BODY}`;
    const lines = wrapLines(ctx, item.name, inner - 14, 4);
    const lineH = Math.round(size * 1.08);
    const blockH = lines.length * lineH;
    const startY = (inner / 2 - blockH) / 2 + lineH / 2;
    lines.forEach((line, i) => ctx.fillText(line, 0, startY + i * lineH));
  }

  // Peeled corner: a small folded triangle at the bottom right.
  ctx.beginPath();
  ctx.moveTo(CELL_W / 2 - 20, cardH / 2);
  ctx.lineTo(CELL_W / 2, cardH / 2 - 20);
  ctx.lineTo(CELL_W / 2 - 5, cardH / 2);
  ctx.closePath();
  ctx.fillStyle = '#eadfc9';
  ctx.fill();
  ctx.strokeStyle = 'rgba(33, 26, 21, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.restore();
}

async function ensureFonts(): Promise<void> {
  if (!('fonts' in document)) return;
  const wanted = [
    `400 60px "Shrikhand"`,
    `700 16px "Bricolage Grotesque"`,
    `800 20px "Bricolage Grotesque"`,
    `600 28px "Caveat"`,
    `700 28px "Caveat"`,
  ];
  try {
    await Promise.all(wanted.map((f) => document.fonts.load(f, 'Rank It 123')));
  } catch {
    // Fonts are optional; the fallbacks still render.
  }
}

export async function renderListPng(list: RankList, images: ImageMap): Promise<ExportResult> {
  await ensureFonts();

  // Preload every photo that this list uses.
  const wanted = new Set<string>();
  for (const tier of list.tiers) for (const item of tier.items) if (item.imageId) wanted.add(item.imageId);
  for (const item of list.tray) if (item.imageId) wanted.add(item.imageId);
  const loaded = new Map<string, HTMLImageElement>();
  await Promise.all(
    [...wanted].map(async (id) => {
      const src = images[id];
      if (!src) return;
      try {
        loaded.set(id, await loadImageEl(src));
      } catch {
        // broken image: draw it as a text sticker instead
      }
    }),
  );

  // ---- layout pass -------------------------------------------------------
  const sheetX = PAD;
  const sheetW = W - PAD * 2;
  const innerX = sheetX + SHEET_PAD_X;
  const innerW = sheetW - SHEET_PAD_X * 2;
  const itemsX = innerX + LABEL_W + LABEL_GAP;
  const perRow = Math.max(1, Math.floor((innerW - LABEL_W - LABEL_GAP + CELL_GAP) / (CELL_W + CELL_GAP)));

  type Row =
    | { kind: 'tier'; label: string; color: string; cells: Cell[]; height: number }
    | { kind: 'tray'; label: string; color: string; cells: Cell[]; height: number };

  const toCell = (item: Item): Cell => ({ item, img: item.imageId ? loaded.get(item.imageId) ?? null : null });
  const rows: Row[] = list.tiers.map((tier) => {
    const cells = tier.items.map(toCell);
    const lines = Math.max(1, Math.ceil(cells.length / perRow));
    return {
      kind: 'tier' as const,
      label: tier.label || '—',
      color: tier.color,
      cells,
      height: Math.max(116 + ROW_PAD * 2, lines * CELL_H + (lines - 1) * CELL_ROW_GAP + ROW_PAD * 2),
    };
  });
  if (list.tray.length) {
    const cells = list.tray.map(toCell);
    const lines = Math.max(1, Math.ceil(cells.length / perRow));
    rows.push({
      kind: 'tray',
      label: 'TBD',
      color: '#eadcc3',
      cells,
      height: Math.max(116 + ROW_PAD * 2, lines * CELL_H + (lines - 1) * CELL_ROW_GAP + ROW_PAD * 2),
    });
  }
  const rowsH = rows.reduce((sum, r) => sum + r.height, 0);
  const sheetH = SHEET_PAD_Y * 2 + rowsH;

  // ---- header size depends on the title --------------------------------
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) throw new Error('Canvas is not available in this browser');
  let titleSize = 58;
  const titleMaxW = sheetW - 30;
  probe.font = `400 ${titleSize}px ${FONT_DISPLAY}`;
  let titleLines = wrapLines(probe, list.title || 'Untitled ranking', titleMaxW, 2);
  while (titleSize > 36 && (titleLines.length > 2 || (titleLines.length === 2 && titleSize > 46))) {
    titleSize -= 4;
    probe.font = `400 ${titleSize}px ${FONT_DISPLAY}`;
    titleLines = wrapLines(probe, list.title || 'Untitled ranking', titleMaxW, 2);
  }
  const titleLineH = Math.round(titleSize * 1.12);
  const headerTop = 46;
  const titleTop = headerTop + 26;
  const subY = titleTop + titleLines.length * titleLineH + 20;
  const sheetY = subY + 30;
  const footerH = 74;
  const H = Math.ceil(sheetY + sheetH + footerH + 6);

  // ---- draw --------------------------------------------------------------
  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser');
  ctx.scale(SCALE, SCALE);

  // Paper background
  ctx.fillStyle = PAPER_BG;
  ctx.fillRect(0, 0, W, H);

  // Paper fibers: tiny speckles, deterministic so exports look the same each time.
  let seed = 1234567;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 1400; i += 1) {
    const x = rand() * W;
    const y = rand() * H;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(33,26,21,0.05)' : 'rgba(255,255,255,0.22)';
    ctx.fillRect(x, y, 1.4, 1.4);
  }

  // Halftone corners
  halftone(ctx, W - 6, 10, 170, 'rgba(229, 81, 47, 0.42)');
  halftone(ctx, 4, H - 6, 150, 'rgba(32, 156, 139, 0.34)');

  // Title with a white die-cut outline and a hard shadow
  ctx.save();
  ctx.translate(PAD - 2, titleTop);
  ctx.rotate((-1.4 * Math.PI) / 180);
  ctx.font = `400 ${titleSize}px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  const drawTitle = (fill: string, stroke: string, dx: number, dy: number) => {
    titleLines.forEach((line, i) => {
      const y = i * titleLineH + dy;
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 11;
        ctx.strokeText(line, dx, y);
      }
      ctx.fillStyle = fill;
      ctx.fillText(line, dx, y);
    });
  };
  drawTitle('rgba(33, 26, 21, 0.34)', 'rgba(33, 26, 21, 0.34)', 5, 6);
  drawTitle(PAPER_LIGHT, PAPER_LIGHT, 0, 0);
  drawTitle(INK, '', 0, 0);
  ctx.restore();

  // "RANK IT" stamp, top right
  ctx.save();
  ctx.translate(W - PAD - 62, headerTop + 8);
  ctx.rotate((7 * Math.PI) / 180);
  ctx.strokeStyle = '#e5512f';
  ctx.lineWidth = 2.5;
  rr(ctx, -62, -17, 124, 34, 7);
  ctx.stroke();
  ctx.fillStyle = '#e5512f';
  ctx.font = `400 20px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RANK IT', 0, 1.5);
  ctx.restore();

  // Handwritten subtitle
  const dateLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  ctx.fillStyle = INK_SOFT;
  ctx.font = `600 27px ${FONT_HAND}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`my official ranking · ${dateLabel}`, PAD + 2, subY);

  // Sheet with hard shadow
  ctx.save();
  ctx.fillStyle = 'rgba(33, 26, 21, 0.16)';
  rr(ctx, sheetX + 7, sheetY + 8, sheetW, sheetH, 12);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = PAPER_SHEET;
  rr(ctx, sheetX, sheetY, sheetW, sheetH, 12);
  ctx.fill();

  // Dashed cut line inside the sheet
  ctx.save();
  ctx.strokeStyle = 'rgba(33, 26, 21, 0.32)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([7, 6]);
  rr(ctx, sheetX + 7, sheetY + 7, sheetW - 14, sheetH - 14, 8);
  ctx.stroke();
  ctx.restore();

  // Tape on the top corners
  drawTape(ctx, sheetX + 40, sheetY + 2, 116, 30, -17, TAPE_YELLOW);
  drawTape(ctx, sheetX + sheetW - 44, sheetY + 2, 104, 28, 15, TAPE_PINK);

  // Rows
  let rowTop = sheetY + SHEET_PAD_Y;
  rows.forEach((row, rowIndex) => {
    if (rowIndex > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(33, 26, 21, 0.24)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(innerX, rowTop);
      ctx.lineTo(innerX + innerW, rowTop);
      ctx.stroke();
      ctx.restore();
    }

    // Tier label block
    const lx = innerX;
    const ly = rowTop + ROW_PAD;
    const lw = LABEL_W;
    const lh = row.height - ROW_PAD * 2;
    ctx.save();
    ctx.translate(lx + lw / 2, ly + lh / 2);
    ctx.rotate((-1.2 * Math.PI) / 180);
    ctx.save();
    ctx.shadowColor = INK;
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = row.color;
    rr(ctx, -lw / 2, -lh / 2, lw, lh, 13);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    rr(ctx, -lw / 2, -lh / 2, lw, lh, 13);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (row.kind === 'tray') {
      ctx.fillStyle = INK;
      ctx.font = `800 24px ${FONT_BODY}`;
      ctx.fillText('TBD', 0, -12);
      ctx.font = `700 22px ${FONT_HAND}`;
      ctx.fillStyle = INK_SOFT;
      ctx.fillText('unranked', 0, 16);
    } else {
      const color = inkOn(row.color);
      ctx.fillStyle = color;
      const size = fitFontSize(ctx, row.label, lw - 18, 400, FONT_DISPLAY, 58, 16);
      ctx.font = `400 ${size}px ${FONT_DISPLAY}`;
      ctx.fillText(row.label, 0, 3);
    }
    ctx.restore();

    // Stickers
    row.cells.forEach((cell, index) => {
      const col = index % perRow;
      const line = Math.floor(index / perRow);
      const cx = itemsX + col * (CELL_W + CELL_GAP) + CELL_W / 2;
      const cy = rowTop + ROW_PAD + line * (CELL_H + CELL_ROW_GAP) + CELL_H / 2;
      drawSticker(ctx, cell, cx, cy);
    });

    if (!row.cells.length) {
      ctx.fillStyle = 'rgba(33, 26, 21, 0.34)';
      ctx.font = `700 24px ${FONT_HAND}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('empty tier', itemsX + 8, rowTop + row.height / 2);
    }

    rowTop += row.height;
  });

  // Footer
  ctx.fillStyle = INK_SOFT;
  ctx.font = `600 24px ${FONT_HAND}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('made with Rank It · sticker sheet tier lists', W / 2, sheetY + sheetH + 40);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not create the PNG');
  return { blob, width: canvas.width, height: canvas.height };
}
