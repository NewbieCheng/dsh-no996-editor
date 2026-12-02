// art.js — every printed / cut-paper illustration in the set, drawn procedurally into canvases.
// Pure functions of their arguments + fixed seeds, so the textures are identical on every render.
import { canvas, paperFill, cutPath, label, FONT, stampDistress } from "./paper.js";
import { stream } from "./handmade.js";

export const C = {
  ink: "#1f1b17", cream: "#f3ebdd", sticker: "#fbf6ec",
  gray: "#b4b2ac", grayMid: "#9c9a95", grayDark: "#7d7b77",
  navy: "#22384f", gold: "#d9b460",
  world: "#2e7f7a", time: "#e0a13a", era: "#d8472e", style: "#2f55a4", sound: "#8e4b8a",
  yellow: "#f2c230", red: "#c9412f",
};
export const K = [C.world, C.time, C.era, C.style, C.sound];
export const K_LABEL = ["世界观·故事", "时间跨度", "时代背景", "画面风格", "节奏·声音"];
export const ERAS = ["1925", "1965", "1995", "2035"];
export const STYLE_NAMES = ["剪影", "网点", "像素", "霓虹"];
const STYLE_KEYS = ["silhouette", "halftone", "pixel", "neon"];

// ------------------------------------------------------------------ helpers
function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function poly(g, pts) { g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); }
function shadowed(g, fn, { blur = 10, dx = 4, dy = 5, a = 0.32 } = {}) {
  g.save(); g.shadowColor = `rgba(20,12,6,${a})`; g.shadowBlur = blur; g.shadowOffsetX = dx; g.shadowOffsetY = dy; fn(); g.restore();
}
// paint a path-builder as cut paper: flat fill + paper fibre texture clipped to it
function cutFill(g, build, color, seed = 1, { shadow = true } = {}) {
  g.beginPath(); build(g);
  if (shadow) shadowed(g, () => { g.fillStyle = color; g.fill(); });
  else { g.fillStyle = color; g.fill(); }
  g.save(); g.beginPath(); build(g); g.clip();
  const r = stream(seed);
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = r() < 0.5 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.05)";
    g.lineWidth = 0.8 + r();
    const x = r() * g.canvas.width, y = r() * g.canvas.height, a = r() * Math.PI, l = 6 + r() * 14;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  g.restore();
}
// white sticker margin around the union of several path builders (pop-up standee cut line)
function stickerMargin(g, builders, margin) {
  g.save();
  g.lineJoin = "round"; g.lineCap = "round";
  g.strokeStyle = C.sticker; g.fillStyle = C.sticker; g.lineWidth = margin * 2;
  shadowed(g, () => { for (const b of builders) { g.beginPath(); b(g); g.stroke(); g.fill(); } }, { blur: 6, dx: 0, dy: 2, a: 0.25 });
  g.restore();
}

// ------------------------------------------------------------------ table (walnut)
export function drawTable(size = 2048) {
  const c = canvas(size, size), g = c.getContext("2d"), r = stream(4242);
  g.fillStyle = "#5c4433"; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 340; i++) {
    const y0 = r() * size, k = 1 + Math.floor(r() * 3), amp = 3 + r() * 16, ph = r() * 6.283;
    const k2 = k * 3 + 1, amp2 = amp * 0.3;
    const dark = r() < 0.6;
    g.strokeStyle = dark ? `rgba(38,24,14,${0.06 + r() * 0.16})` : `rgba(150,112,78,${0.05 + r() * 0.12})`;
    g.lineWidth = 1 + r() * (dark ? 5 : 3);
    for (const off of [-size, 0, size]) {
      g.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const y = y0 + off + Math.sin((x / size) * 6.283 * k + ph) * amp + Math.sin((x / size) * 6.283 * k2 + ph * 1.7) * amp2;
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(20,12,6,${r() * 0.12})`; g.fillRect(r() * size, r() * size, 1 + r() * 2, 1); }
  return c;
}

// ------------------------------------------------------------------ cloth cover + inner pages
export function drawCover(w = 2048, h = 980, withTitle = true) {
  const c = canvas(w, h), g = c.getContext("2d"), r = stream(77);
  g.fillStyle = C.navy; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.03})`; g.fillRect(0, y, w, 1); }
  for (let x = 0; x < w; x += 3) { g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.04})`; g.fillRect(x, 0, 1, h); }
  if (withTitle) {
    g.strokeStyle = C.gold; g.lineWidth = 5; g.strokeRect(90, 90, w - 180, h - 180);
    g.lineWidth = 2; g.strokeRect(112, 112, w - 224, h - 224);
    label(g, "视频生成提示词", w / 2, h / 2 - 20, { font: FONT.serif(900, 190), color: C.gold, spacing: 18 });
    g.fillStyle = C.gold;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(w / 2 + (i - 2) * 64, h / 2 + 150, 11, 0, 6.283); g.fillStyle = K[i]; g.fill(); }
    stampDistress(g, 0, 0, w, h, 9, 0.12);
  }
  return c;
}
export function drawPaperSheet(w, h, color, seed) {
  const c = canvas(w, h), g = c.getContext("2d");
  paperFill(g, w, h, color, { seed, fibres: 1.2 });
  return c;
}

// ------------------------------------------------------------------ OMNI machine (corrugated cardboard)
function cardboard(g, w, h, seed, base = "#a3a19b") {
  const r = stream(seed);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 11) { g.fillStyle = `rgba(0,0,0,${0.035 + r() * 0.03})`; g.fillRect(x, 0, 4, h); }
  paperFill(g, w, h, "rgba(0,0,0,0)", { seed: seed + 1, fibres: 0.7, mottle: 0.07, speck: 1.5 });
}
export function drawOmniFront(w = 1024, h = 800) {
  const c = canvas(w, h), g = c.getContext("2d");
  cardboard(g, w, h, 31);
  label(g, "OMNI", w / 2, 250, { font: FONT.type(250), color: "#23201d", spacing: 26 });
  stampDistress(g, 120, 120, w - 240, 260, 8, 0.5);
  label(g, "AI VIDEO MODEL", w / 2, 410, { font: FONT.type(54), color: "#3a3632", spacing: 10 });
  // output slot
  g.fillStyle = "#171411"; g.beginPath(); rr(g, 170, 560, w - 340, 70, 14); g.fill();
  g.fillStyle = "rgba(255,255,255,0.12)"; g.fillRect(185, 634, w - 370, 5);
  // rivets
  g.fillStyle = "#6e6b66";
  for (const [x, y] of [[50, 50], [w - 50, 50], [50, h - 50], [w - 50, h - 50]]) { g.beginPath(); g.arc(x, y, 14, 0, 6.283); g.fill(); }
  return c;
}
export function drawOmniTop(w = 1024, h = 740) {
  const c = canvas(w, h), g = c.getContext("2d");
  cardboard(g, w, h, 41);
  g.fillStyle = "#171411"; g.beginPath(); rr(g, 104, h / 2 - 34, w - 208, 68, 12); g.fill();
  label(g, "PROMPT IN", w / 2, h / 2 + 120, { font: FONT.type(64), color: "#3a3632", spacing: 8 });
  return c;
}
export function drawOmniSide(w = 740, h = 800) {
  const c = canvas(w, h), g = c.getContext("2d");
  cardboard(g, w, h, 51);
  return c;
}
export function drawDial(w = 256) {
  const c = canvas(w, w), g = c.getContext("2d");
  g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 6, 0, 6.283); g.fillStyle = C.cream; g.fill();
  g.lineWidth = 8; g.strokeStyle = "#2a2622"; g.stroke();
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * (0.8 + (1.4 * i) / 8);
    g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * 80, w / 2 + Math.sin(a) * 80); g.lineTo(w / 2 + Math.cos(a) * 104, w / 2 + Math.sin(a) * 104);
    g.lineWidth = 6; g.stroke();
  }
  return c;
}

// ------------------------------------------------------------------ prompt sheet · average page · stamp · tags
export function drawPromptSheet(w = 900, h = 560) {
  const c = canvas(w, h), g = c.getContext("2d");
  cutPath(g, [[8, 8], [w - 8, 8], [w - 8, h - 8], [8, h - 8]], { seed: 21, wobble: 1.4 });
  g.save(); g.clip(); paperFill(g, w, h, "#f6f0e4", { seed: 22 }); g.restore();
  label(g, "一句话提示词", 60, 80, { font: FONT.serif(500, 50), color: "#6d655c", align: "left" });
  g.strokeStyle = "rgba(109,101,92,0.35)"; g.lineWidth = 3; g.beginPath(); g.moveTo(60, 120); g.lineTo(w - 60, 120); g.stroke();
  label(g, "海边，女孩，电影感", w / 2 + 6, 300, { font: FONT.hand(92), color: "#1f1b17" });
  g.strokeStyle = "#4b4640"; g.lineWidth = 4; g.lineCap = "round";
  g.beginPath(); g.moveTo(110, 392); g.bezierCurveTo(300, 408, 560, 380, 790, 398); g.stroke();
  return c;
}
// the "average" output: a flat, grey, generic picture of exactly the same prompt
export function drawAveragePage(w = 768, h = 540, seed = 61) {
  const c = canvas(w, h), g = c.getContext("2d");
  cutPath(g, [[6, 6], [w - 6, 6], [w - 6, h - 6], [6, h - 6]], { seed, wobble: 0.9 });
  g.save(); g.clip(); paperFill(g, w, h, "#bdbbb5", { seed: seed + 1, fibres: 0.8, mottle: 0.03 });
  const px = 64, py = 54, pw = w - 128, ph = 300;
  g.fillStyle = "#a9a7a1"; g.fillRect(px, py, pw, ph);
  g.fillStyle = "#9d9b96"; g.fillRect(px, py + ph * 0.58, pw, ph * 0.42);
  g.fillStyle = "#b3b1ab"; g.beginPath(); g.arc(px + pw * 0.72, py + ph * 0.3, 34, 0, 6.283); g.fill();
  g.fillStyle = "#8f8d88";
  const gx = px + pw * 0.36, gy = py + ph * 0.88;
  g.beginPath(); g.arc(gx, gy - 118, 16, 0, 6.283); g.fill();
  g.beginPath(); poly(g, [[gx - 22, gy - 100], [gx + 22, gy - 100], [gx + 30, gy - 30], [gx - 30, gy - 30]]); g.fill();
  g.fillRect(gx - 16, gy - 30, 10, 30); g.fillRect(gx + 6, gy - 30, 10, 30);
  g.fillStyle = "#a3a19b";
  for (let i = 0; i < 3; i++) g.fillRect(px, py + ph + 40 + i * 42, pw * (0.9 - i * 0.22), 18);
  g.restore();
  return c;
}
export function drawStampMark(w = 512) {
  const c = canvas(w, w), g = c.getContext("2d");
  g.strokeStyle = "#c8302a"; g.lineCap = "round"; g.lineWidth = 34;
  g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 40, 0, 6.283); g.stroke();
  g.lineWidth = 52;
  g.beginPath(); g.moveTo(w * 0.3, w * 0.3); g.lineTo(w * 0.7, w * 0.7); g.moveTo(w * 0.7, w * 0.3); g.lineTo(w * 0.3, w * 0.7); g.stroke();
  stampDistress(g, 0, 0, w, w, 12, 0.9);
  return c;
}
export function drawAvgTag(w = 640, h = 260) {
  const c = canvas(w, h), g = c.getContext("2d");
  const pts = [[70, 10], [w - 10, 10], [w - 10, h - 10], [70, h - 10], [10, h / 2]];
  cutPath(g, pts, { seed: 71, wobble: 1.2 });
  g.save(); g.clip(); paperFill(g, w, h, "#e9e4da", { seed: 72 }); g.restore();
  g.beginPath(); g.arc(62, h / 2, 16, 0, 6.283); g.fillStyle = "#5a5550"; g.fill();
  label(g, "平均水平", w / 2 + 34, h / 2 + 4, { font: FONT.serif(900, 112), color: "#3b3834", spacing: 6 });
  return c;
}
export function drawNeq(w = 512) {
  const c = canvas(w, w), g = c.getContext("2d");
  const bars = [(g) => rr(g, 70, 150, 372, 70, 20), (g) => rr(g, 70, 292, 372, 70, 20), (g) => poly(g, [[300, 50], [360, 70], [212, 462], [152, 442]])];
  stickerMargin(g, bars, 18);
  for (const b of bars) cutFill(g, b, C.era, 91, { shadow: false });
  return c;
}
export function drawCheck(w = 256) {
  const c = canvas(w, w), g = c.getContext("2d");
  const b = (g) => poly(g, [[34, 128], [78, 90], [112, 138], [196, 34], [236, 76], [112, 214]]);
  stickerMargin(g, [b], 14);
  cutFill(g, b, C.era, 93, { shadow: false });
  return c;
}

// ------------------------------------------------------------------ dialogue: tent cards, bubbles, tally
export function drawTentCard(which, w = 768, h = 480) {
  const c = canvas(w, h), g = c.getContext("2d");
  cutPath(g, [[6, 6], [w - 6, 6], [w - 6, h - 6], [6, h - 6]], { seed: which === "me" ? 101 : 102, wobble: 1 });
  g.save(); g.clip(); paperFill(g, w, h, "#f5efe3", { seed: 103 });
  g.fillStyle = which === "me" ? C.yellow : "#5b6ee1"; g.fillRect(0, h - 36, w, 36);
  g.restore();
  if (which === "me") label(g, "我", w / 2, h / 2 - 10, { font: FONT.hand(300), color: C.ink });
  else {
    label(g, "Gemini", w / 2 + 40, h / 2 - 6, { font: FONT.type(150), color: "#2b2d52" });
    g.save(); g.translate(118, h / 2 - 16); g.fillStyle = "#5b6ee1";
    g.beginPath(); for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; g.quadraticCurveTo(Math.cos(a + Math.PI / 4) * 10, Math.sin(a + Math.PI / 4) * 10, Math.cos(a + Math.PI / 2) * 62, Math.sin(a + Math.PI / 2) * 62); }
    g.closePath(); g.fill(); g.restore();
  }
  return c;
}
const ICONS = [
  (g, s) => { // globe
    g.beginPath(); g.arc(0, 0, s, 0, 6.283); g.stroke();
    g.beginPath(); g.ellipse(0, 0, s * 0.45, s, 0, 0, 6.283); g.stroke();
    g.beginPath(); g.moveTo(-s, 0); g.lineTo(s, 0); g.moveTo(-s * 0.86, -s * 0.5); g.lineTo(s * 0.86, -s * 0.5); g.moveTo(-s * 0.86, s * 0.5); g.lineTo(s * 0.86, s * 0.5); g.stroke();
  },
  (g, s) => { // hourglass
    g.beginPath(); g.moveTo(-s * 0.7, -s); g.lineTo(s * 0.7, -s); g.lineTo(-s * 0.7, s); g.lineTo(s * 0.7, s); g.closePath(); g.stroke();
    g.beginPath(); poly(g, [[-s * 0.35, s * 0.72], [s * 0.35, s * 0.72], [0, s * 0.3]]); g.fill();
  },
  (g, s) => { // calendar page with year tick marks
    g.beginPath(); rr(g, -s, -s * 0.85, s * 2, s * 1.85, s * 0.18); g.stroke();
    g.beginPath(); g.moveTo(-s, -s * 0.4); g.lineTo(s, -s * 0.4); g.stroke();
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { g.beginPath(); g.arc(-s * 0.55 + i * s * 0.55, s * 0.05 + j * s * 0.5, s * 0.12, 0, 6.283); g.fill(); }
  },
  (g, s) => { // brush
    g.save(); g.rotate(-0.7);
    g.beginPath(); rr(g, -s * 0.16, -s * 1.1, s * 0.32, s * 1.25, s * 0.1); g.stroke();
    g.beginPath(); g.moveTo(-s * 0.28, s * 0.2); g.quadraticCurveTo(-s * 0.3, s * 0.9, 0, s * 1.15); g.quadraticCurveTo(s * 0.3, s * 0.9, s * 0.28, s * 0.2); g.closePath(); g.fill();
    g.restore();
  },
  (g, s) => { // note + wave
    g.beginPath(); g.ellipse(-s * 0.45, s * 0.6, s * 0.3, s * 0.22, -0.4, 0, 6.283); g.fill();
    g.beginPath(); g.moveTo(-s * 0.18, s * 0.55); g.lineTo(-s * 0.18, -s * 0.9); g.quadraticCurveTo(s * 0.3, -s * 0.6, s * 0.3, -s * 0.2); g.stroke();
    g.beginPath(); for (let i = 0; i <= 12; i++) { const x = s * 0.3 + i * s * 0.07, y = s * 0.3 + Math.sin(i * 1.3) * s * 0.25 * (1 - i / 14); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke();
  },
];
export function drawIcon(g, k, x, y, s, color) {
  g.save(); g.translate(x, y); g.strokeStyle = color; g.fillStyle = color; g.lineWidth = Math.max(4, s * 0.14); g.lineCap = "round"; g.lineJoin = "round";
  ICONS[k](g, s); g.restore();
}
export function drawBubble(k, side, w = 512, h = 420) {
  const c = canvas(w, h), g = c.getContext("2d");
  const tailX = side === "me" ? 150 : w - 150, tailTip = side === "me" ? 80 : w - 80;
  const body = (g) => { g.ellipse(w / 2, 175, 220, 150, 0, 0, 6.283); };
  const tail = (g) => poly(g, [[tailX - 40, 290], [tailX + 40, 290], [tailTip, 400]]);
  stickerMargin(g, [body, tail], 14);
  cutFill(g, (g) => { body(g); }, K[k], 110 + k, { shadow: false });
  cutFill(g, tail, K[k], 120 + k, { shadow: false });
  drawIcon(g, k, w / 2, 175, 72, C.sticker);
  return c;
}
// the chinese tally 正 drawn stroke by stroke in graphite (n = 0..5)
export function drawTally(n, w = 512) {
  const c = canvas(w, w), g = c.getContext("2d"), r = stream(131);
  const S = [[[110, 110], [400, 110]], [[255, 110], [255, 410]], [[255, 250], [380, 250]], [[140, 250], [140, 410]], [[90, 410], [420, 410]]];
  g.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const [[x0, y0], [x1, y1]] = S[i];
    for (let k = 0; k < 5; k++) {
      g.strokeStyle = `rgba(52,50,56,${0.28 + r() * 0.3})`; g.lineWidth = 7 + r() * 7;
      g.beginPath(); g.moveTo(x0 + (r() - 0.5) * 8, y0 + (r() - 0.5) * 8);
      g.quadraticCurveTo((x0 + x1) / 2 + (r() - 0.5) * 16, (y0 + y1) / 2 + (r() - 0.5) * 16, x1 + (r() - 0.5) * 8, y1 + (r() - 0.5) * 8); g.stroke();
    }
  }
  return c;
}

// ------------------------------------------------------------------ tabs & tags
export function drawTab(k, w = 128, h = 512) {
  const c = canvas(w, h), g = c.getContext("2d");
  paperFill(g, w, h, K[k], { seed: 140 + k, fibres: 1, mottle: 0.06 });
  g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(0, 0, 10, h);
  return c;
}
export function drawTag(k, w = 768, h = 300) {
  const c = canvas(w, h), g = c.getContext("2d");
  cutPath(g, [[10, 10], [w - 10, 10], [w - 10, h - 10], [10, h - 10]], { seed: 150 + k, wobble: 1.3 });
  g.save(); g.clip(); paperFill(g, w, h, "#f6f0e4", { seed: 160 + k }); g.fillStyle = K[k]; g.fillRect(0, 0, w, 26); g.restore();
  drawIcon(g, k, 108, h / 2 + 12, 56, K[k]);
  label(g, K_LABEL[k], w / 2 + 70, h / 2 + 14, { font: FONT.serif(900, k === 0 || k === 4 ? 104 : 116), color: K[k] });
  return c;
}

// ------------------------------------------------------------------ world backdrop (cut-paper dusk seascape)
export function drawWorld(w = 2048, h = 960) {
  const c = canvas(w, h), g = c.getContext("2d"), r = stream(201);
  const sky = g.createLinearGradient(0, 0, 0, 620);
  sky.addColorStop(0, "#1c4552"); sky.addColorStop(0.55, "#3f7f86"); sky.addColorStop(0.86, "#e9b286"); sky.addColorStop(1, "#f4c79a");
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  paperFill(g, w, h, "rgba(0,0,0,0)", { seed: 202, fibres: 0.8, mottle: 0.05 });
  for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(250,240,215,${0.4 + r() * 0.5})`; const x = r() * w, y = r() * 330, s = 2 + r() * 4; g.fillRect(x, y, s, s); }
  // moon
  cutFill(g, (g) => g.arc(560, 250, 170, 0, 6.283), "#f6ead0", 203);
  g.fillStyle = "rgba(190,170,130,0.22)";
  for (const [x, y, s] of [[510, 210, 34], [620, 300, 22], [590, 190, 14], [500, 310, 18]]) { g.beginPath(); g.arc(x, y, s, 0, 6.283); g.fill(); }
  // far + near mountains
  cutFill(g, (g) => poly(g, [[0, 600], [0, 470], [180, 420], [330, 470], [520, 400], [700, 480], [900, 430], [1080, 500], [1250, 452], [1420, 520], [1560, 480], [1700, 520], [1700, 600]]), "#5f8791", 204);
  cutFill(g, (g) => poly(g, [[0, 610], [0, 520], [150, 500], [300, 540], [460, 505], [640, 560], [820, 520], [980, 575], [1100, 560], [1150, 610]]), "#40636e", 205);
  // sea
  cutFill(g, (g) => g.rect(0, 600, w, h - 600), "#21405a", 206, { shadow: false });
  g.strokeStyle = "rgba(160,200,215,0.35)"; g.lineWidth = 5; g.lineCap = "round";
  for (let i = 0; i < 26; i++) { const y = 630 + r() * 300, x = r() * w, l = 60 + r() * 160; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 8, x + l, y); g.stroke(); }
  // moon glitter on water
  g.fillStyle = "rgba(246,234,208,0.55)";
  for (let i = 0; i < 12; i++) { const y = 625 + i * 22, hw = 90 - i * 5 + r() * 20; g.fillRect(560 - hw / 2 + (r() - 0.5) * 30, y, hw, 6); }
  // town on the left shore
  const houses = [[40, 90, 110, "#c9412f"], [150, 70, 90, "#e0a13a"], [230, 100, 130, "#2e7f7a"], [345, 80, 96, "#c9412f"], [440, 110, 84, "#8e4b8a"], [560, 76, 104, "#e0a13a"]];
  for (const [x, hw, hh, roof] of houses) {
    const base = 612;
    cutFill(g, (g) => g.rect(x, base - hh, hw, hh), "#efe3cc", 210 + x);
    cutFill(g, (g) => poly(g, [[x - 10, base - hh], [x + hw / 2, base - hh - 46], [x + hw + 10, base - hh]]), roof, 220 + x);
    g.fillStyle = "#ffd36b";
    for (let wy = base - hh + 22; wy < base - 20; wy += 34) for (let wx = x + 14; wx < x + hw - 18; wx += 30) if (r() < 0.75) g.fillRect(wx, wy, 14, 16);
  }
  // cliff + lighthouse on the right
  cutFill(g, (g) => poly(g, [[1480, 960], [1480, 600], [1560, 520], [1640, 470], [1780, 450], [1900, 470], [2048, 440], [2048, 960]]), "#3a3942", 230);
  cutFill(g, (g) => poly(g, [[1560, 525], [1640, 470], [1780, 450], [1900, 470], [2048, 440], [2048, 480], [1900, 500], [1780, 485], [1640, 500], [1570, 545]]), "#5b7d4c", 231);
  const lx = 1770;
  cutFill(g, (g) => poly(g, [[lx - 58, 460], [lx + 58, 460], [lx + 38, 180], [lx - 38, 180]]), "#f4efe6", 232);
  g.save(); g.beginPath(); poly(g, [[lx - 58, 460], [lx + 58, 460], [lx + 38, 180], [lx - 38, 180]]); g.clip();
  g.fillStyle = C.red; for (let y = 200; y < 460; y += 90) g.fillRect(lx - 70, y, 140, 40); g.restore();
  cutFill(g, (g) => g.rect(lx - 46, 132, 92, 50), "#ffd36b", 233);
  g.fillStyle = "rgba(255,211,107,0.35)"; g.beginPath(); g.arc(lx, 156, 70, 0, 6.283); g.fill();
  cutFill(g, (g) => poly(g, [[lx - 56, 134], [lx, 88], [lx + 56, 134]]), "#8f2e24", 234);
  cutFill(g, (g) => g.rect(lx - 60, 180, 120, 12), "#2a2622", 235);
  return c;
}
// mid-layer standees: waves and dunes (scalloped cut-paper strips)
export function drawWaves(w = 2048, h = 260) {
  const c = canvas(w, h), g = c.getContext("2d");
  const top = (g) => { g.moveTo(0, h); g.lineTo(0, 96); for (let x = 0; x < w; x += 256) { g.bezierCurveTo(x + 40, 30, x + 150, 20, x + 180, 70); g.bezierCurveTo(x + 196, 96, x + 226, 104, x + 256, 96); } g.lineTo(w, h); g.closePath(); };
  cutFill(g, top, "#2b6f7a", 240);
  g.save(); g.beginPath(); top(g); g.clip();
  g.strokeStyle = "#8cc7c2"; g.lineWidth = 14; g.lineCap = "round";
  g.beginPath(); for (let x = 0; x < w; x += 256) { g.moveTo(x + 24, 84); g.bezierCurveTo(x + 60, 42, x + 140, 36, x + 172, 72); } g.stroke();
  g.fillStyle = "#1f5563"; g.fillRect(0, 170, w, h);
  g.restore();
  return c;
}
export function drawDunes(w = 2048, h = 190) {
  const c = canvas(w, h), g = c.getContext("2d"), r = stream(250);
  const top = (g) => { g.moveTo(0, h); g.lineTo(0, 80); g.bezierCurveTo(300, 20, 520, 100, 820, 60); g.bezierCurveTo(1100, 24, 1400, 110, 1700, 50); g.bezierCurveTo(1850, 24, 1960, 60, w, 40); g.lineTo(w, h); g.closePath(); };
  cutFill(g, top, "#dcb67e", 251);
  g.strokeStyle = "#5f8d4a"; g.lineWidth = 7; g.lineCap = "round";
  for (let i = 0; i < 26; i++) {
    const x = r() * w, y = 70 + r() * 40;
    for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(x, y + 30); g.quadraticCurveTo(x + k * 6, y + 10, x + k * 16, y - 18 - r() * 16); g.stroke(); }
  }
  return c;
}
export function drawBeam(w = 1024, h = 256) {
  const c = canvas(w, h), g = c.getContext("2d");
  const gr = g.createLinearGradient(0, 0, w, 0);
  gr.addColorStop(0, "rgba(255,226,140,0.85)"); gr.addColorStop(1, "rgba(255,226,140,0)");
  g.fillStyle = gr; g.beginPath(); poly(g, [[0, h / 2 - 10], [w, 0], [w, h], [0, h / 2 + 10]]); g.fill();
  return c;
}

// ------------------------------------------------------------------ the girl in the yellow raincoat
// shape(role, build) paints one part; (x, y) = between the feet, s = scale (1 → ~200 px tall)
function girlParts(shape, x, y, s, facing = 1) {
  const f = facing;
  shape("boots", (g) => { rr(g, x - 26 * s, y - 24 * s, 22 * s, 24 * s, 6 * s); rr(g, x + 4 * s, y - 24 * s, 22 * s, 24 * s, 6 * s); });
  shape("legs", (g) => { g.rect(x - 22 * s, y - 62 * s, 15 * s, 40 * s); g.rect(x + 7 * s, y - 62 * s, 15 * s, 40 * s); });
  shape("coat", (g) => poly(g, [[x - 26 * s, y - 150 * s], [x + 26 * s, y - 150 * s], [x + 44 * s, y - 56 * s], [x - 44 * s, y - 56 * s]]));
  shape("coat", (g) => { rr(g, x - 44 * s, y - 146 * s, 16 * s, 62 * s, 8 * s); rr(g, x + 28 * s, y - 146 * s, 16 * s, 62 * s, 8 * s); });
  shape("skin", (g) => g.arc(x + 4 * f * s, y - 178 * s, 27 * s, 0, 6.283));
  const hx = x + 4 * f * s, hy = y - 178 * s;
  shape("hair", (g) => {
    g.moveTo(hx - 31 * s, hy + 14 * s);
    g.bezierCurveTo(hx - 37 * s, hy - 46 * s, hx + 37 * s, hy - 46 * s, hx + 31 * s, hy + 14 * s);
    g.lineTo(hx + 22 * s, hy + 14 * s); g.lineTo(hx + 20 * s, hy - 9 * s); g.lineTo(hx - 20 * s, hy - 9 * s); g.lineTo(hx - 22 * s, hy + 14 * s); g.closePath();
  });
  shape("scarf", (g) => rr(g, x - 24 * s, y - 154 * s, 48 * s, 12 * s, 5 * s));
}

// ------------------------------------------------------------------ era shots (the four 镜头) in five looks
// scene description shared by every look; `shape(role, build)` is supplied by the look
function shotScene(shape, era, W, H) {
  const hz = H * 0.58;
  shape("sun", (g) => g.arc(W * 0.83, H * 0.23, H * 0.085, 0, 6.283));
  if (era === 0) { // 1925 steamship + gas lamp
    shape("smoke", (g) => { for (let i = 0; i < 5; i++) g.arc(W * 0.64 - i * 30, hz - 70 - i * 16, 14 + i * 5, 0, 6.283); });
    shape("el", (g) => { poly(g, [[W * 0.6, hz - 12], [W * 0.84, hz - 12], [W * 0.815, hz + 10], [W * 0.625, hz + 10]]); g.rect(W * 0.66, hz - 34, W * 0.12, 22); });
    shape("el2", (g) => { g.rect(W * 0.675, hz - 70, 20, 36); g.rect(W * 0.73, hz - 64, 20, 30); });
    shape("el", (g) => { g.rect(W * 0.12 - 6, H * 0.28, 12, H * 0.56); g.rect(W * 0.12 - 22, H * 0.28 - 8, 44, 10); });
    shape("win", (g) => rr(g, W * 0.12 - 16, H * 0.28 - 44, 32, 36, 8));
  } else if (era === 1) { // 1965 rocket + hut with TV antenna
    shape("smoke", (g) => { g.moveTo(W * 0.62, hz); g.quadraticCurveTo(W * 0.66, hz - 120, W * 0.745, H * 0.3); g.lineTo(W * 0.765, H * 0.32); g.quadraticCurveTo(W * 0.68, hz - 110, W * 0.645, hz); g.closePath(); });
    shape("el", (g) => { g.save(); g.translate(W * 0.77, H * 0.24); g.rotate(0.45); rr(g, -14, -52, 28, 78, 12); g.restore(); });
    shape("el2", (g) => { g.save(); g.translate(W * 0.77, H * 0.24); g.rotate(0.45); poly(g, [[-14, -48], [0, -78], [14, -48]]); poly(g, [[-14, 10], [-30, 32], [-14, 26]]); poly(g, [[14, 10], [30, 32], [14, 26]]); g.restore(); });
    shape("el", (g) => { g.rect(W * 0.05, hz + 12, W * 0.16, H * 0.18); poly(g, [[W * 0.04, hz + 14], [W * 0.13, hz - 30], [W * 0.22, hz + 14]]); });
    shape("line", (g) => { g.moveTo(W * 0.13, hz - 30); g.lineTo(W * 0.13, hz - 90); g.moveTo(W * 0.09, hz - 80); g.lineTo(W * 0.17, hz - 80); g.moveTo(W * 0.1, hz - 64); g.lineTo(W * 0.16, hz - 64); });
    shape("win", (g) => g.rect(W * 0.1, hz + 40, 26, 22));
  } else if (era === 2) { // 1995 skyline across the bay + boombox
    const b = [[0.5, 70], [0.56, 110], [0.61, 84], [0.66, 150], [0.72, 96], [0.77, 128], [0.83, 76], [0.88, 118], [0.94, 90]];
    shape("el", (g) => { for (const [x, hh] of b) g.rect(W * x, hz - hh, W * 0.05, hh); });
    shape("win", (g) => { for (const [x, hh] of b) for (let yy = hz - hh + 10; yy < hz - 10; yy += 18) { g.rect(W * x + 6, yy, 8, 8); g.rect(W * x + 22, yy, 8, 8); } });
    shape("el2", (g) => rr(g, W * 0.39, H * 0.8, W * 0.12, H * 0.09, 6));
    shape("line", (g) => { g.moveTo(W * 0.41, H * 0.845); g.arc(W * 0.41, H * 0.845, 11, 0, 6.283); g.moveTo(W * 0.49 + 11, H * 0.845); g.arc(W * 0.49, H * 0.845, 11, 0, 6.283); });
  } else { // 2035 floating turbines + drone + maglev
    for (const x of [0.58, 0.72, 0.86]) {
      shape("el", (g) => { g.rect(W * x - 4, hz - 150, 8, 150); g.ellipse(W * x, hz + 6, 26, 8, 0, 0, 6.283); });
      shape("line", (g) => { for (let k = 0; k < 3; k++) { const a = -1.2 + k * 2.094; g.moveTo(W * x, hz - 150); g.lineTo(W * x + Math.cos(a) * 62, hz - 150 + Math.sin(a) * 62); } });
    }
    shape("el2", (g) => { rr(g, W * 0.2, H * 0.14, 64, 16, 6); for (const dx of [-8, 72]) g.ellipse(W * 0.2 + dx, H * 0.12, 22, 5, 0, 0, 6.283); });
    shape("el", (g) => { g.rect(0, hz - 32, W * 0.5, 5); rr(g, W * 0.18, hz - 50, W * 0.22, 18, 9); });
  }
  // sea waves + shore + the girl (same story in every shot)
  shape("wave", (g) => { for (let i = 0; i < 3; i++) { const y = hz + 34 + i * 30; for (let x = 20 + i * 40; x < W - 60; x += 150) { g.moveTo(x, y); g.quadraticCurveTo(x + 30, y - 10, x + 60, y); } } });
  shape("sand", (g) => poly(g, [[0, H * 0.8], [W * 0.3, H * 0.76], [W * 0.56, H * 0.84], [W, H * 0.9], [W, H], [0, H]]));
  girlParts(shape, W * 0.3, H * 0.9, H / 850, 1);
}

const LOOKS = {
  ink: {
    bg(g, W, H) { paperFill(g, W, H, "#f2eadb", { seed: 300, fibres: 0.8 }); g.fillStyle = "rgba(170,190,200,0.28)"; g.fillRect(0, H * 0.58, W, H * 0.42); },
    fill: { sun: "#f3e3b8", smoke: "#e7e1d6", el: "#e9e2d4", el2: "#d6d0c4", win: "#f2c230", sand: "#eadcbf", boots: "#c9412f", legs: "#5a6270", coat: "#f2c230", skin: "#f3dcc5", hair: "#2a2622", scarf: "#c9412f" },
    stroke: "#2a2622", lw: 3.2, strokeOnly: { wave: 1, line: 1 },
  },
  silhouette: {
    bg(g, W, H) {
      const s = g.createLinearGradient(0, 0, 0, H * 0.58); s.addColorStop(0, "#f2c989"); s.addColorStop(1, "#dd7b46");
      g.fillStyle = s; g.fillRect(0, 0, W, H); g.fillStyle = "#2a1c15"; g.fillRect(0, H * 0.58, W, H);
      g.fillStyle = "rgba(240,170,110,0.35)"; for (let i = 0; i < 6; i++) g.fillRect(W * 0.55, H * 0.6 + i * 14, W * 0.3 - i * 12, 4);
    },
    fill: { sun: "#fff0cf" }, other: "#140e0b", strokeOnly: { wave: 1, line: 1 }, stroke: "#140e0b", lw: 3,
  },
  halftone: {
    bg(g, W, H) {
      g.fillStyle = "#5cc6ea"; g.fillRect(0, 0, W, H * 0.58); g.fillStyle = "#2462c4"; g.fillRect(0, H * 0.58, W, H);
      for (let y = 6; y < H; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < W; x += 16) {
        g.fillStyle = y < H * 0.58 ? "#3ea7d6" : "#1a4c9e"; g.beginPath(); g.arc(x, y, 4.6, 0, 6.283); g.fill();
      }
    },
    fill: { sun: "#ef3b2d", smoke: "#ffffff", el: "#ffffff", el2: "#ef3b2d", win: "#ffe34a", sand: "#ffd23f", boots: "#ef3b2d", legs: "#1b2a6b", coat: "#ffe34a", skin: "#ffd9b8", hair: "#141414", scarf: "#ef3b2d" },
    stroke: "#111111", lw: 6, strokeOnly: { wave: 1, line: 1 },
  },
  pixel: {
    bg(g, W, H) { g.fillStyle = "#5c94fc"; g.fillRect(0, 0, W, H * 0.58); g.fillStyle = "#0058f8"; g.fillRect(0, H * 0.58, W, H); },
    fill: { sun: "#fcfcfc", smoke: "#bcbcbc", el: "#fcfcfc", el2: "#e40058", win: "#f8b800", sand: "#f8b800", boots: "#e40058", legs: "#0000bc", coat: "#fcfc00", skin: "#fcbcb0", hair: "#000000", scarf: "#e40058", wave: "#3cbcfc", line: "#000000" },
    lw: 10, strokeOnly: { wave: 1, line: 1 },
    palette: ["#5c94fc", "#0058f8", "#fcfcfc", "#bcbcbc", "#e40058", "#f8b800", "#0000bc", "#fcfc00", "#fcbcb0", "#000000", "#3cbcfc"],
  },
  neon: {
    bg(g, W, H) { const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, "#150f33"); s.addColorStop(0.58, "#2a1450"); s.addColorStop(0.581, "#0c0a22"); s.addColorStop(1, "#07061a"); g.fillStyle = s; g.fillRect(0, 0, W, H); },
    glow: { sun: "#ff4fb0", smoke: "#8a7dff", el: "#5ff2ff", el2: "#ff4fb0", win: "#ffe14d", sand: "#ff9a3d", boots: "#ff4fb0", legs: "#5ff2ff", coat: "#ffe14d", skin: "#ffd6e8", hair: "#b28cff", scarf: "#ff4fb0", wave: "#5ff2ff", line: "#5ff2ff" },
    lw: 4,
  },
};

export function drawShot(era, look, W = 900, H = 520) {
  const L = LOOKS[look];
  const c = canvas(W, H), g = c.getContext("2d");
  const pix = look === "pixel" ? 10 : 1;
  const d = pix > 1 ? canvas(W / pix, H / pix) : c;
  const gd = d.getContext("2d");
  if (pix > 1) gd.scale(1 / pix, 1 / pix);
  L.bg(gd, W, H);
  const shape = (role, build) => {
    gd.beginPath(); build(gd);
    gd.lineJoin = "round"; gd.lineCap = "round";
    if (L.glow) {
      const col = L.glow[role] || "#5ff2ff";
      gd.save(); gd.shadowColor = col; gd.shadowBlur = 18; gd.strokeStyle = col; gd.lineWidth = L.lw;
      if (role === "coat" || role === "sun") { gd.fillStyle = col + "33"; gd.fill(); }
      gd.stroke(); gd.shadowBlur = 6; gd.lineWidth = L.lw * 0.5; gd.strokeStyle = "#ffffff"; gd.globalAlpha = 0.55; gd.stroke(); gd.restore();
      return;
    }
    const fill = (L.fill && L.fill[role]) || L.other;
    if (L.strokeOnly && L.strokeOnly[role]) {
      gd.strokeStyle = (L.fill && L.fill[role]) || L.stroke || "#2a2622"; gd.lineWidth = L.lw; gd.stroke(); return;
    }
    if (fill) { gd.fillStyle = fill; gd.fill(); }
    if (L.stroke && look !== "silhouette") { gd.strokeStyle = L.stroke; gd.lineWidth = L.lw; gd.stroke(); }
  };
  shotScene(shape, era, W, H);
  if (pix > 1) {
    // quantise to the console palette, then blow up with hard pixels
    const id = gd.getImageData(0, 0, d.width, d.height), px = id.data;
    const pal = L.palette.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
    for (let i = 0; i < px.length; i += 4) {
      let best = 0, bd = 1e9;
      for (let k = 0; k < pal.length; k++) { const dr = px[i] - pal[k][0], dg = px[i + 1] - pal[k][1], db = px[i + 2] - pal[k][2]; const dd = dr * dr + dg * dg + db * db; if (dd < bd) { bd = dd; best = k; } }
      px[i] = pal[best][0]; px[i + 1] = pal[best][1]; px[i + 2] = pal[best][2]; px[i + 3] = 255;
    }
    gd.putImageData(id, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(d, 0, 0, W, H);
  }
  return c;
}
export const shotLook = (i) => STYLE_KEYS[i];

// ------------------------------------------------------------------ film-frame panel (accordion page)
export function drawPanelFrame(i, w = 1024, h = 860) {
  const c = canvas(w, h), g = c.getContext("2d");
  paperFill(g, w, h, "#f4ede0", { seed: 400 + i, fibres: 1 });
  g.fillStyle = "#2a2622";
  g.save(); g.globalCompositeOperation = "destination-out";
  for (let k = 0; k < 11; k++) { g.beginPath(); rr(g, 34 + k * 88, 14, 42, 30, 7); g.fill(); g.beginPath(); rr(g, 34 + k * 88, h - 44, 42, 30, 7); g.fill(); }
  g.restore();
  label(g, `镜头 ${i + 1}`, 60, 112, { font: FONT.serif(900, 78), color: "#2a2622", align: "left" });
  label(g, ERAS[i], w - 56, 116, { font: FONT.type(128), color: C.era, align: "right" });
  g.strokeStyle = "#2a2622"; g.lineWidth = 6; g.strokeRect(58, 176, 908, 525);
  return c;
}
export function drawStyleLabel(i, w = 440, h = 132) {
  const c = canvas(w, h), g = c.getContext("2d");
  cutPath(g, [[6, 6], [w - 6, 6], [w - 6, h - 6], [6, h - 6]], { seed: 430 + i, wobble: 1 });
  g.save(); g.clip(); paperFill(g, w, h, C.style, { seed: 440 + i, fibres: 0.8 }); g.restore();
  label(g, STYLE_NAMES[i], w / 2, h / 2 + 4, { font: FONT.serif(900, 84), color: "#f6f0e4", spacing: 12 });
  return c;
}

// ------------------------------------------------------------------ era props (pop-up standees)
export function drawProp(i, w = 640, h = 512) {
  const c = canvas(w, h), g = c.getContext("2d");
  const parts = [];
  const P = (color, build, seed) => parts.push({ color, build, seed });
  if (i === 0) { // steam locomotive
    P("#2d2c33", (g) => { rr(g, 120, 190, 330, 150, 26); g.rect(410, 130, 130, 210); }, 501);
    P("#c9412f", (g) => { g.rect(150, 120, 60, 80); g.rect(118, 330, 440, 30); }, 502);
    P("#d9b460", (g) => { g.rect(120, 240, 330, 16); g.arc(135, 265, 30, 0, 6.283); }, 503);
    P("#1b1a1f", (g) => { for (const x of [190, 290, 390, 490]) g.arc(x, 390, 46, 0, 6.283); }, 504);
    P("#e7e1d6", (g) => { g.arc(190, 90, 34, 0, 6.283); g.arc(240, 60, 44, 0, 6.283); g.arc(310, 44, 38, 0, 6.283); }, 505);
    P("#ffd36b", (g) => g.rect(440, 160, 70, 60), 506);
  } else if (i === 1) { // rocket
    P("#e7e1d6", (g) => { rr(g, 256, 110, 128, 280, 50); }, 511);
    P("#c9412f", (g) => { poly(g, [[256, 150], [320, 20], [384, 150]]); poly(g, [[256, 300], [190, 420], [256, 390]]); poly(g, [[384, 300], [450, 420], [384, 390]]); }, 512);
    P("#2f55a4", (g) => g.arc(320, 210, 34, 0, 6.283), 513);
    P("#f2a33a", (g) => poly(g, [[270, 390], [320, 500], [370, 390]]), 514);
  } else if (i === 2) { // CRT computer
    P("#e3dccb", (g) => { rr(g, 150, 60, 340, 290, 24); g.rect(250, 350, 140, 40); rr(g, 120, 390, 400, 70, 10); }, 521);
    P("#20352f", (g) => rr(g, 190, 100, 260, 200, 30), 522);
    P("#6cf08f", (g) => { g.rect(220, 140, 120, 16); g.rect(220, 180, 170, 16); g.rect(220, 220, 90, 16); }, 523);
    P("#8f887a", (g) => { for (let k = 0; k < 8; k++) g.rect(150 + k * 44, 405, 30, 14); }, 524);
  } else { // drone on a wire stalk
    P("#2a2622", (g) => g.rect(316, 230, 8, 280), 531);
    P("#e7e1d6", (g) => { rr(g, 230, 170, 180, 60, 24); g.rect(110, 150, 420, 14); }, 532);
    P("#5ff2ff", (g) => { g.ellipse(120, 140, 70, 14, 0, 0, 6.283); g.ellipse(520, 140, 70, 14, 0, 0, 6.283); }, 533);
    P("#d8472e", (g) => g.arc(320, 200, 16, 0, 6.283), 534);
  }
  stickerMargin(g, parts.map((p) => p.build), 16);
  for (const p of parts) cutFill(g, p.build, p.color, p.seed, { shadow: false });
  return c;
}

// girl standee (big) with sticker margin
export function drawGirlStandee(w = 512, h = 1024) {
  const c = canvas(w, h), g = c.getContext("2d");
  const parts = [];
  const colors = { boots: "#c9412f", legs: "#2b3a55", coat: C.yellow, skin: "#f3d6bd", hair: "#1c1b1f", scarf: "#c9412f" };
  girlParts((role, build) => parts.push({ role, build }), w / 2, h - 40, 4.6, 1);
  stickerMargin(g, parts.map((p) => p.build), 18);
  parts.forEach((p, k) => cutFill(g, p.build, colors[p.role], 600 + k, { shadow: false }));
  // face + buttons
  const s = 4.6, hx = w / 2 + 4 * s, hy = h - 40 - 178 * s;
  g.fillStyle = "#1c1b1f"; g.beginPath(); g.arc(hx - 5 * s, hy + 3 * s, 9, 0, 6.283); g.arc(hx + 12 * s, hy + 3 * s, 9, 0, 6.283); g.fill();
  g.fillStyle = "rgba(220,90,80,0.45)"; g.beginPath(); g.arc(hx - 13 * s, hy + 12 * s, 13, 0, 6.283); g.arc(hx + 20 * s, hy + 12 * s, 13, 0, 6.283); g.fill();
  g.fillStyle = "#8a5a12"; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(w / 2, h - 40 - (130 - k * 26) * 4.6, 8, 0, 6.283); g.fill(); }
  return c;
}

// ------------------------------------------------------------------ sound: horn paper, waveform, playhead flag
export function drawHornPaper(w = 1024, h = 512) {
  const c = canvas(w, h), g = c.getContext("2d");
  paperFill(g, w, h, C.sound, { seed: 700, fibres: 1 });
  for (let x = 0; x < w; x += 64) { g.fillStyle = "rgba(255,255,255,0.12)"; g.fillRect(x, 0, 8, h); g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(x + 8, 0, 4, h); }
  return c;
}
export function drawWaveform(w = 1024, h = 320) {
  const c = canvas(w, h), g = c.getContext("2d"), r = stream(710);
  const bars = [];
  for (let k = 0; k < 22; k++) { const a = 0.25 + 0.75 * Math.abs(Math.sin(k * 0.9)) * (0.6 + r() * 0.4); bars.push([30 + k * 44, a]); }
  const build = (g) => { for (const [x, a] of bars) rr(g, x, h / 2 - (a * h) / 2 + 12, 26, a * h - 24, 13); };
  stickerMargin(g, [build], 10);
  cutFill(g, build, C.sound, 711, { shadow: false });
  return c;
}
export function drawFlag(w = 256, h = 256) {
  const c = canvas(w, h), g = c.getContext("2d");
  const b = (g) => poly(g, [[20, 30], [230, 90], [20, 150]]);
  stickerMargin(g, [b], 10);
  cutFill(g, b, C.era, 720, { shadow: false });
  return c;
}
