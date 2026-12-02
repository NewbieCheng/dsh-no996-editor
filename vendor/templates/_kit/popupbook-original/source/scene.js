// scene.js — the pop-up book set. Builds every paper object once, then poses the whole world as a pure
// function of held-frame time (TIME cadence in handmade.js). All timing constants live in timeline.js.
import * as THREE from "three";
import { makeClock, createPost, srnd, rnd } from "./handmade.js";
import { toTexture, FONT, setMaxAniso } from "./paper.js";
import * as A from "./art.js";
import { T, SHOTS } from "./timeline.js";

const W = 1920, H = 1080, HP = Math.PI / 2, DEG = Math.PI / 180;

// ---------------------------------------------------------------- renderer + handmade variables
const cnv = document.getElementById("stage");
const renderer = new THREE.WebGLRenderer({ canvas: cnv, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
setMaxAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

function readVars() {
  let v = {};
  try { v = (window.__hyperframes && window.__hyperframes.getVariables && window.__hyperframes.getVariables()) || {}; } catch (e) { v = {}; }
  const num = (x, d) => (x === undefined || x === null || x === "" || Number.isNaN(Number(x)) ? d : Number(x));
  return { fps: num(v.fps, 12), jitter: num(v.jitter, 1), boil: num(v.boil, 1), matter: num(v.matter, 1), flicker: num(v.flicker, 1) };
}
const VARS = readVars();
const frameAt = makeClock(VARS.fps);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x120c08);
scene.fog = new THREE.Fog(0x120c08, 22, 46);
const camera = new THREE.PerspectiveCamera(28, W / H, 0.5, 90);
const post = createPost(renderer, W, H);

// ---------------------------------------------------------------- math
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, u) => a + (b - a) * u;
const E = {
  lin: (u) => u,
  out: (u) => 1 - Math.pow(1 - u, 3),
  in: (u) => u * u * u,
  inOut: (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
  sine: (u) => -(Math.cos(Math.PI * u) - 1) / 2,
  back: (u) => 1 + 2.7 * Math.pow(u - 1, 3) + 1.7 * Math.pow(u - 1, 2),
};
// keyframe track: [[t, value, ease?], …] — holds outside/between, eases across; value = number | number[]
function tr(keys) {
  const isArr = Array.isArray(keys[0][1]);
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (t < keys[i][0]) {
        const [t0, v0] = keys[i - 1], [t1, v1, e] = keys[i];
        const u = t1 > t0 ? (e || E.inOut)((t - t0) / (t1 - t0)) : 1;
        return isArr ? v0.map((a, k) => a + (v1[k] - a) * u) : v0 + (v1 - v0) * u;
      }
    }
    return keys[keys.length - 1][1];
  };
}
const within = (t, a, b) => t >= a && t < b;

// ---------------------------------------------------------------- materials + meshes
function tex(c, o) { return toTexture(c, o); }
function paperMat(map, { alpha = false, side = THREE.DoubleSide, rough = 0.92, color = 0xffffff } = {}) {
  return new THREE.MeshStandardMaterial({ map, color, roughness: rough, metalness: 0, side, alphaTest: alpha ? 0.5 : 0 });
}
function geoPlane(w, h, anchor = "center") {
  const g = new THREE.PlaneGeometry(w, h);
  if (anchor === "bottom") g.translate(0, h / 2, 0);
  else if (anchor === "top") g.translate(0, -h / 2, 0);
  else if (anchor === "leftBottom") g.translate(w / 2, h / 2, 0);
  else if (anchor === "left") g.translate(w / 2, 0, 0);
  return g;
}
function flatGeo(w, h) { return new THREE.PlaneGeometry(w, h).rotateX(-HP); }
function mk(geo, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
}
const group = (parent) => { const g = new THREE.Group(); (parent || scene).add(g); return g; };

// stop-motion jitter (SPACE): each held frame the animator's hand leaves a slightly different pose
function jit(o, id, fr, amt, rotAmt) {
  const j = VARS.jitter;
  if (j <= 0 || amt <= 0) return;
  o.position.x += srnd(id, fr, 1) * amt * j;
  o.position.z += srnd(id, fr, 2) * amt * j;
  o.position.y += srnd(id, fr, 3) * amt * 0.3 * j;
  const ra = (rotAmt == null ? amt * 0.9 : rotAmt) * j;
  o.rotation.y += srnd(id, fr, 4) * ra;
  o.rotation.z += srnd(id, fr, 5) * ra * 0.6;
}

// ---------------------------------------------------------------- set dimensions
const BW = 6.4, BD = 3.0, FLOOR_Y = 0.062, PIV_Y = 0.085;
const L = 1.3, PH = L * 860 / 1024, PIC_W = L * 908 / 1024, PIC_H = PH * 525 / 860;
const PIC_X = L * (58 + 454) / 1024, PIC_Y = PH - PH * (176 + 262.5) / 860;
const ACC_X0 = -2.55, ACC_Z0 = 1.45, ALPHA_OPEN = 12 * DEG, ALPHA_SHUT = 88 * DEG;
const OMNI = { x: -8.4, z: 0.9, w: 2.3, h: 1.75, d: 1.65 };
const TAB_X = [-2.6, -1.3, 0, 1.3, 2.6], TAB_LEN = 1.0, FAN = 0.19, TAB_Z = 2.45, PULL = 0.25, TAG_TILT = -0.45;

function chain(alpha) {
  const pts = [[ACC_X0, 0]], yaws = [];
  for (let i = 0; i < 4; i++) {
    const s = i % 2 === 0 ? 1 : -1, [x, z] = pts[i];
    pts.push([x + L * Math.cos(alpha), z + s * L * Math.sin(alpha)]);
    yaws.push(-s * alpha);
  }
  return { pts, yaws };
}
const OPEN_CHAIN = chain(ALPHA_OPEN);
const PANEL_CX = [0, 1, 2, 3].map((i) => (OPEN_CHAIN.pts[i][0] + OPEN_CHAIN.pts[i + 1][0]) / 2);

// ---------------------------------------------------------------- world objects (filled in build())
const O = {};

async function build() {
  await Promise.all([
    document.fonts.load(FONT.serif(900, 64)), document.fonts.load(FONT.serif(500, 64)),
    document.fonts.load(FONT.hand(64)), document.fonts.load(FONT.type(64)),
  ]).catch(() => null);

  // ----- lights: a warm key spot (practical pool of light), cool rim, soft fill
  const key = new THREE.SpotLight(0xffe1bb, 3.1, 0, 0.66, 0.85, 0);
  key.position.set(-7.5, 12.5, 10.5);
  key.target.position.set(-1.2, 0, 1.4);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.camera.near = 4; key.shadow.camera.far = 40;
  key.shadow.bias = -0.00018; key.shadow.normalBias = 0.012; key.shadow.radius = 3;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xdfe4f5, 0.5);
  rim.position.set(6, 7, -9);
  const bounce = new THREE.DirectionalLight(0xffd4a8, 0.42); // warm card bounce from camera-right
  bounce.position.set(9, 4, 7);
  scene.add(rim, bounce);
  const fill = new THREE.HemisphereLight(0xffeedd, 0x2c2019, 0.62);
  scene.add(fill);
  O.key = key; O.keyBase = key.intensity;

  // ----- table
  const tableTex = tex(A.drawTable(2048), { repeat: [7, 7] });
  const table = mk(new THREE.PlaneGeometry(56, 56).rotateX(-HP), new THREE.MeshStandardMaterial({ map: tableTex, roughness: 0.78, metalness: 0 }), { cast: false });
  table.position.set(-2, 0, 0);
  scene.add(table);

  // ----- the book
  const navyTex = tex(A.drawCover(1024, 512, false), { repeat: [3, 2] });
  const navy = new THREE.MeshStandardMaterial({ map: navyTex, roughness: 0.85 });
  const creamTex = tex(A.drawPaperSheet(2048, 960, "#f4ede0", 801));
  const book = group();
  O.book = book;
  const bottomBoard = mk(new THREE.BoxGeometry(6.6, 0.05, 3.18), navy);
  bottomBoard.position.set(0, 0.025, 1.52);
  const floorPage = mk(flatGeo(BW, BD), paperMat(creamTex));
  floorPage.position.set(0, FLOOR_Y, 1.5);
  const spine = mk(new THREE.BoxGeometry(6.6, 0.12, 0.09), navy);
  spine.position.set(0, 0.06, -0.035);
  const block = mk(new THREE.BoxGeometry(6.3, 0.022, 2.96), new THREE.MeshStandardMaterial({ color: 0xefe6d6, roughness: 0.95 }));
  block.position.set(0, 0.066, 1.5);
  book.add(bottomBoard, floorPage, spine, block);
  O.block = block;

  const cover = group(book);
  cover.position.set(0, PIV_Y, 0);
  const bf = group(cover); // backdrop frame: +y up the page, +z out of its inner face (see notes in timeline.js)
  bf.rotation.x = HP;
  const backPage = mk(geoPlane(BW, BD, "bottom"), paperMat(creamTex));
  backPage.position.z = 0.003;
  const topBoard = mk(new THREE.BoxGeometry(6.6, 3.18, 0.05).translate(0, 1.52, 0), navy);
  topBoard.position.z = -0.03;
  const titleTex = tex(A.drawCover(2048, 980, true));
  const title = mk(new THREE.PlaneGeometry(6.4, 3.06).rotateX(Math.PI), new THREE.MeshStandardMaterial({ map: titleTex, roughness: 0.6, metalness: 0.05 }), { cast: false });
  title.position.set(0, 1.52, -0.057);
  bf.add(backPage, topBoard, title);
  O.cover = cover; O.bf = bf;

  // world scroll (unrolls down the backdrop) + its roller + lighthouse beam
  const worldTex = tex(A.drawWorld());
  const scrollMesh = mk(geoPlane(BW + 0.03, BD + 0.02, "top"), paperMat(worldTex), { cast: false });
  scrollMesh.position.set(0, BD + 0.01, 0.008);
  const roller = mk(new THREE.CylinderGeometry(0.075, 0.075, 6.5, 24).rotateZ(HP), paperMat(tex(A.drawPaperSheet(512, 256, "#efe6d4", 802))));
  const beam = new THREE.Mesh(geoPlane(2.0, 0.5, "left"), new THREE.MeshBasicMaterial({ map: tex(A.drawBeam()), transparent: true, depthWrite: false, opacity: 0.85, side: THREE.DoubleSide }));
  beam.position.set(-3.2 + BW * (1770 / 2048), BD * (1 - 156 / 960), 0.02);
  bf.add(scrollMesh, roller, beam);
  O.scroll = scrollMesh; O.worldTex = worldTex; O.roller = roller; O.beam = beam;

  // the five constraint pages that stack into the book (B2), then vanish inside it
  O.pages = A.K.map((col, i) => {
    const d = 2.9 - i * 0.17;
    const m = mk(flatGeo(6.2, d), paperMat(tex(A.drawPaperSheet(1024, 480, col, 820 + i))));
    m.userData.z = 0.05 + d / 2;
    book.add(m);
    return m;
  });

  // ----- stage layers (standees rise about their bottom edge)
  const standee = (w, h, map, parent = book) => {
    const pivot = group(parent);
    const m = mk(geoPlane(w, h, "bottom"), paperMat(map, { alpha: true }));
    pivot.add(m);
    return pivot;
  };
  O.waves = standee(BW, BW * 260 / 2048, tex(A.drawWaves()));
  O.waves.position.set(0, FLOOR_Y, 0.28);
  O.dunes = standee(BW, BW * 190 / 2048, tex(A.drawDunes()));
  O.dunes.position.set(0, FLOOR_Y, 0.62);
  O.girl = standee(0.54, 1.08, tex(A.drawGirlStandee()));

  // accordion of four film-frame panels (the 镜头)
  const acc = group(book);
  acc.position.set(0, FLOOR_Y, ACC_Z0);
  O.acc = acc;
  O.panels = [];
  const flipGeoCache = [];
  for (let i = 0; i < 4; i++) {
    const hinge = group(acc);
    const body = group(hinge); // punch (edit-rhythm) offsets live here
    const frame = mk(geoPlane(L, PH, "leftBottom"), paperMat(tex(A.drawPanelFrame(i)), { alpha: true }));
    body.add(frame);
    const eraTex = tex(A.drawShot(i, "ink"));
    const styleTex = tex(A.drawShot(i, A.shotLook(i)));
    const card = mk(geoPlane(PIC_W, PIC_H), paperMat(eraTex), { cast: false });
    card.position.set(PIC_X, PIC_Y, 0.006);
    body.add(card);
    const slats = [];
    const SW = PIC_W / 6;
    for (let k = 0; k < 6; k++) {
      const s = group(body);
      s.position.set(PIC_X - PIC_W / 2 + SW * (k + 0.5), PIC_Y, 0.008);
      const mkFace = (map, back) => {
        const g = new THREE.PlaneGeometry(SW, PIC_H);
        const uv = g.attributes.uv;
        for (let q = 0; q < uv.count; q++) uv.setX(q, (k + uv.getX(q)) / 6);
        if (back) g.rotateY(Math.PI);
        flipGeoCache.push(g);
        return mk(g, new THREE.MeshStandardMaterial({ map, roughness: 0.9, side: THREE.FrontSide }), { cast: false });
      };
      s.add(mkFace(eraTex, false), mkFace(styleTex, true));
      slats.push(s);
    }
    const styleLabel = mk(geoPlane(0.62, 0.186, "bottom"), paperMat(tex(A.drawStyleLabel(i)), { alpha: true }));
    styleLabel.position.set(PIC_X, PH - 0.02, 0.012);
    body.add(styleLabel);
    O.panels.push({ hinge, body, frame, card, slats, styleLabel });
  }

  // era props in front of each panel
  O.props = [0, 1, 2, 3].map((i) => {
    const p = standee(0.9, 0.72, tex(A.drawProp(i)));
    p.position.set(PANEL_CX[i], FLOOR_Y, 2.3 + (i % 2 ? -0.06 : 0.04));
    return p;
  });

  // sound: gramophone horn + waveform, and the edit-rhythm playhead flag
  const horn = group(book);
  horn.position.set(-2.92, FLOOR_Y, 2.72);
  const hornBase = mk(new THREE.BoxGeometry(0.34, 0.12, 0.3), new THREE.MeshStandardMaterial({ color: 0x4a3222, roughness: 0.8 }));
  hornBase.position.y = 0.06;
  const cone = mk(new THREE.CylinderGeometry(0.3, 0.035, 0.62, 28, 1, true), paperMat(tex(A.drawHornPaper())));
  cone.position.set(0.1, 0.42, 0.03);
  cone.rotation.set(0.35, 0, -0.62);
  const neck = mk(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 10), new THREE.MeshStandardMaterial({ color: 0xd9b460, roughness: 0.4, metalness: 0.6 }));
  neck.position.set(-0.02, 0.2, 0);
  horn.add(hornBase, cone, neck);
  O.horn = horn;
  O.wave = standee(0.95, 0.3, tex(A.drawWaveform()));
  O.wave.position.set(-2.72, FLOOR_Y + 0.72, 2.84);
  const flag = group(book);
  const stick = mk(new THREE.CylinderGeometry(0.016, 0.016, 0.46, 8), new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.6 }));
  stick.position.y = 0.23;
  const pennant = mk(geoPlane(0.36, 0.36, "leftBottom"), paperMat(tex(A.drawFlag()), { alpha: true }));
  pennant.position.set(0.016, 0.16, 0);
  flag.add(stick, pennant);
  O.flag = flag;

  // ----- pull-tabs + tags (the five constraints)
  const tagChecks = tex(A.drawCheck());
  O.tabs = A.K.map((col, i) => {
    const pivot = group(book);
    const slide = group(pivot);
    const strip = mk(new THREE.PlaneGeometry(0.34, TAB_LEN).rotateX(-HP).translate(0, 0, TAB_LEN / 2), paperMat(tex(A.drawTab(i))));
    slide.add(strip);
    const tagPivot = group(slide);
    tagPivot.position.z = TAB_LEN - 0.02;
    const tag = mk(geoPlane(1.08, 0.42, "bottom"), paperMat(tex(A.drawTag(i)), { alpha: true }));
    tagPivot.add(tag);
    const check = mk(geoPlane(0.26, 0.26), paperMat(tagChecks, { alpha: true }), { cast: false });
    check.position.set(0.45, 0.39, 0.012);
    tagPivot.add(check);
    return { pivot, slide, tagPivot, check };
  });

  // ----- OMNI: a cardboard machine that turns one line into one grey page
  const omni = group();
  omni.position.set(OMNI.x, 0, OMNI.z);
  const side = new THREE.MeshStandardMaterial({ map: tex(A.drawOmniSide()), roughness: 0.95 });
  const omniMats = [side, side, new THREE.MeshStandardMaterial({ map: tex(A.drawOmniTop()), roughness: 0.95 }), side, new THREE.MeshStandardMaterial({ map: tex(A.drawOmniFront()), roughness: 0.95 }), side];
  const box = mk(new THREE.BoxGeometry(OMNI.w, OMNI.h, OMNI.d).translate(0, OMNI.h / 2, 0), omniMats);
  const gauge = group(omni);
  gauge.position.set(OMNI.w / 2 + 0.004, 1.36, -0.32);
  gauge.rotation.y = HP;
  const dial = mk(new THREE.CircleGeometry(0.2, 40), paperMat(tex(A.drawDial())), { cast: false });
  const needle = mk(new THREE.BoxGeometry(0.02, 0.16, 0.01).translate(0, 0.07, 0), new THREE.MeshStandardMaterial({ color: 0xc8302a }), { cast: false });
  needle.position.z = 0.006;
  gauge.add(dial, needle);
  const crank = group(omni);
  crank.position.set(OMNI.w / 2 + 0.02, 0.9, 0.1);
  const brass = new THREE.MeshStandardMaterial({ color: 0xb89048, roughness: 0.45, metalness: 0.6 });
  const axle = mk(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 12).rotateZ(HP).translate(0.07, 0, 0), brass);
  const arm = mk(new THREE.BoxGeometry(0.05, 0.42, 0.06).translate(0, 0.18, 0), brass);
  arm.position.x = 0.15;
  const knob = mk(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 12).rotateZ(HP), new THREE.MeshStandardMaterial({ color: 0x7a2c20, roughness: 0.6 }));
  knob.position.set(0.23, 0.38, 0);
  const crankArm = group(crank);
  crankArm.add(arm, knob);
  crank.add(axle);
  omni.add(box);
  O.omni = omni; O.needle = needle; O.crankArm = crankArm;

  // prompt sheet (one line) · the grey average page · the rubber stamp
  O.sheet = mk(new THREE.PlaneGeometry(1.7, 1.06), paperMat(tex(A.drawPromptSheet())));
  scene.add(O.sheet);
  const avgTex = tex(A.drawAveragePage());
  O.grayPage = mk(flatGeo(1.5, 1.055), paperMat(avgTex));
  scene.add(O.grayPage);
  O.mark = mk(flatGeo(0.56, 0.56), paperMat(tex(A.drawStampMark()), { alpha: true }), { cast: false });
  O.mark.position.set(-8.02, 0.0085, 2.7);
  O.mark.rotation.y = -0.18;
  scene.add(O.mark);
  const stamp = group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a6a3c, roughness: 0.7 });
  const rubber = mk(new THREE.BoxGeometry(0.56, 0.035, 0.56), new THREE.MeshStandardMaterial({ color: 0xb82a24, roughness: 0.8 }));
  rubber.position.y = 0.0175;
  const sBase = mk(new THREE.BoxGeometry(0.62, 0.14, 0.62), wood);
  sBase.position.y = 0.105;
  const handle = mk(new THREE.CylinderGeometry(0.09, 0.12, 0.5, 18), wood);
  handle.position.y = 0.425;
  const sKnob = mk(new THREE.SphereGeometry(0.15, 20, 14), wood);
  sKnob.position.y = 0.72;
  stamp.add(rubber, sBase, handle, sKnob);
  O.stamp = stamp;

  // ----- dialogue: tent cards "我" / "Gemini", speech bubbles, the 正 tally
  const tent = (which, x, yaw) => {
    const pivot = group();
    pivot.position.set(x, 0, 2.95);
    pivot.rotation.y = yaw;
    const leaf = group(pivot);
    leaf.add(mk(geoPlane(1.25, 0.78, "bottom"), paperMat(tex(A.drawTentCard(which)))));
    return { pivot, leaf };
  };
  O.cardMe = tent("me", -4.35, 0.3);
  O.cardGem = tent("gemini", 4.35, -0.3);
  O.bubbles = [0, 1, 2, 3, 4].map((k) => {
    const me = k % 2 === 0, row = Math.floor(k / 2);
    const m = mk(geoPlane(1.3, 1.07), paperMat(tex(A.drawBubble(k, me ? "me" : "gemini")), { alpha: true }));
    m.userData.home = [me ? -3.9 + (row % 2) * 0.2 : 3.9 - row * 0.14, 1.65 + row * 0.84, 2.62 - row * 0.05];
    m.userData.yaw = me ? 0.24 : -0.24;
    m.userData.roll = srnd(k, 77) * 0.1;
    scene.add(m);
    return m;
  });
  O.tallyTex = [0, 1, 2, 3, 4, 5].map((n) => tex(A.drawTally(n)));
  O.tally = mk(flatGeo(0.8, 0.8), paperMat(O.tallyTex[0], { alpha: true }), { cast: false });
  O.tally.position.set(0, 0.003, 4.2);
  scene.add(O.tally);

  // ----- "平均水平" card and the ≠ sign
  O.avgCard = standee(1.9, 1.9 * 260 / 640, tex(A.drawAvgTag()), scene);
  O.avgCard.position.set(-8.4, 0, 2.05);
  O.neq = standee(1.0, 1.0, tex(A.drawNeq()), scene);
  O.neq.position.set(-5.5, 0, 3.05);

  // ----- the flood: identical grey pages
  const floodMat = paperMat(tex(A.drawAveragePage(768, 540, 64)));
  const floodGeo = flatGeo(1.5, 1.055);
  O.flood = [];
  for (let i = 0; i < T.spitCount; i++) {
    const m = mk(floodGeo, floodMat);
    scene.add(m);
    const t0 = T.spit + i * T.spitStep, dur = 0.42 + rnd(i, 3) * 0.14, tLand = t0 + dur;
    let x, z, onBook = false;
    if (t0 > T.coverDown + 0.14 && rnd(i, 9) < 0.55) {
      onBook = true; x = -2.55 + rnd(i, 5) * 5.1; z = 0.4 + rnd(i, 7) * 2.35;
    } else {
      for (let k = 0; k < 24; k++) {
        x = -10.9 + rnd(i, 11, k) * 16.4; z = -1.2 + rnd(i, 13, k) * 6.0;
        const inBook = Math.abs(x) < 3.6 && z > -0.4 && z < 3.3 && tLand < T.coverDown + 0.44;
        const inOmni = x > OMNI.x - 1.5 && x < OMNI.x + 1.5 && z > -0.1 && z < 1.95;
        const inBookBody = Math.abs(x) < 3.5 && z > -0.3 && z < 3.25;
        const crossesBackdrop = x > -3.6 && z < 0.4; // would fly through the standing backdrop
        if (!inBook && !inOmni && !inBookBody && !crossesBackdrop) break;
      }
    }
    const yRest = onBook ? 0.134 + i * 0.0022 : 0.005 + i * 0.0022;
    const yaw = rnd(i, 17) * Math.PI * 2;
    const out = onBook ? [Math.sign(x || 1) * (3.9 + rnd(i, 19) * 1.7), z + srnd(i, 23) * 0.9] : null;
    O.flood.push({ m, t0, dur, tLand, x, z, onBook, yRest, yaw, out, peak: 1.1 + rnd(i, 29) * 1.2, spin: [srnd(i, 31) * 7, srnd(i, 37) * 5] });
  }

  // lock the materials so every first frame is fully compiled before seeking
  renderer.compile(scene, camera);
}

// ================================================================= tracks (poses as functions of time)
const TR = {};
function buildTracks() {
  const cc = T.coverClose, cd = T.coverDown, bu = T.burst;
  TR.cover = tr([
    [0, 2], [cc, 2], [cc + 0.36, 0, E.in], [cc + 0.44, 0.07, E.out], [cc + 0.54, 0, E.in],
    [T.bookOpen, 0], [T.bookOpen + 0.6, 1.07, E.out], [T.bookOpen + 0.82, 1],
    [cd, 1], [cd + 0.3, 0, E.in], [cd + 0.37, 0.05, E.out], [cd + 0.46, 0, E.in],
    [bu, 0], [bu + 0.34, 1.1, E.out], [bu + 0.56, 0.97], [bu + 0.72, 1],
  ]);
  TR.scroll = tr([[T.scroll[0], 0], [T.scroll[1], 1, E.out]]);
  const layer = (up, down, again, dur = 0.3) => tr([[up, 0], [up + dur, 1, E.back], [down, 1], [down + 0.17, 0, E.in], [again, 0], [again + dur, 1, E.back]]);
  TR.waves = layer(T.waves, T.layersDown + 0.14, bu + 0.22);
  TR.dunes = layer(T.dunes, T.layersDown + 0.1, bu + 0.26);
  TR.girlRise = layer(T.girl, T.layersDown + 0.02, bu + 0.4);
  TR.girlPos = tr([[T.girlHop[0], [0.95, 1.02]], [T.girlHop[1], [2.9, 2.72], E.lin]]);
  TR.accRise = tr([[T.accRise, 0], [T.accRise + 0.2, 1, E.out], [T.layersDown + 0.06, 1], [T.layersDown + 0.24, 0, E.in], [bu + 0.2, 0], [bu + 0.4, 1, E.back]]);
  TR.alpha = tr([[T.accOpen[0], ALPHA_SHUT], [T.accOpen[1], ALPHA_OPEN, E.inOut], [T.layersDown, ALPHA_OPEN], [T.layersDown + 0.16, ALPHA_SHUT, E.in], [bu + 0.3, ALPHA_SHUT], [bu + 0.62, ALPHA_OPEN, E.out]]);
  TR.props = [0, 1, 2, 3].map((i) => layer(T.eraIn + i * T.eraStep + 0.08, T.layersDown + 0.03 * i, bu + 0.5 + 0.06 * i));
  TR.eraCard = [0, 1, 2, 3].map((i) => { const t0 = T.eraIn + i * T.eraStep; return tr([[t0, 1.0], [t0 + 0.2, 0, E.in], [t0 + 0.25, 0.035, E.out], [t0 + 0.3, 0, E.in]]); });
  TR.slat = [0, 1, 2, 3].map((i) => [0, 1, 2, 3, 4, 5].map((k) => { const t0 = T.slats + i * T.slatStep + k * T.slatLag; return tr([[t0, 0], [t0 + T.slatDur, Math.PI, E.inOut]]); }));
  TR.styleLabel = [0, 1, 2, 3].map((i) => { const t0 = T.slats + i * T.slatStep + 0.32; return tr([[t0, 0], [t0 + 0.22, 1, E.back]]); });
  TR.horn = layer(T.horn, T.layersDown, bu + 0.6, 0.32);
  TR.wave = layer(T.wave, T.layersDown, bu + 0.72, 0.26);
  TR.tabs = [0, 1, 2, 3, 4].map((i) => {
    const o = T.tabsOut + i * T.tabStep, p = T.poke + i * T.pokeStep;
    return {
      slide: tr([[0, -1.05], [o, -1.05], [o + 0.28, 0, E.out], [T.pull[i], 0], [T.pull[i] + 0.22, PULL, E.out], [T.tabsIn, PULL], [T.tabsIn + 0.26, -1.05, E.in], [p, -1.05], [p + 0.26, 0.1, E.back]]),
      yaw: tr([[T.fan + i * 0.04, 0], [T.fan + i * 0.04 + 0.4, (i - 2) * FAN, E.back], [T.tabsIn, (i - 2) * FAN], [T.tabsIn + 0.2, 0], [p, 0], [p + 0.3, (i - 2) * FAN * 0.8, E.out]]),
      y: tr([[0, 0.1], [T.bookOpen, 0.1], [T.bookOpen + 0.15, 0.056], [T.tabsIn + 0.26, 0.056], [T.tabsIn + 0.3, 0.1]]),
      tilt: tr([[0, -HP], [T.tagsUp + i * T.tagStep, -HP], [T.tagsUp + i * T.tagStep + 0.26, TAG_TILT, E.back], [T.labelsDown, TAG_TILT], [T.labelsDown + 0.14, -HP, E.in], [p + 0.1, -HP], [p + 0.36, TAG_TILT, E.back]]),
      check: tr([[T.checks + i * T.checkStep, 0], [T.checks + i * T.checkStep + 0.2, 1, E.back]]),
    };
  });
  TR.pull = T.pull.map((tp) => tr([[tp, 0], [tp + 0.22, 1, E.out]]));
  // B1
  TR.sheetPos = tr([[T.sheetMove, [-6.6, 0.5, 2.6]], [T.sheetOver, [-7.35, 1.45, 2.1], E.out], [T.sheetAbove, [-8.4, 2.45, 0.9]], [T.sheetIn, [-8.4, 1.0, 0.9], E.in]]);
  TR.sheetRx = tr([[T.sheetMove, -0.78], [T.sheetOver, -0.42, E.out], [T.sheetAbove, 0]]);
  TR.sheetRy = tr([[T.sheetMove, -0.14], [T.sheetOver, -0.05], [T.sheetAbove, 0]]);
  TR.pagePos = tr([[T.pageOut, [-8.4, 0.45, 1.3]], [T.pageFlop, [-8.4, 0.45, 2.42], E.out], [T.pageLand, [-8.35, 0.004, 2.75], E.in]]);
  TR.pageTilt = tr([[T.pageFlop, 0], [T.pageFlop + 0.1, -0.3], [T.pageLand, 0, E.in]]);
  TR.stampPos = tr([[T.stampIn, [-7.5, 3.3, 3.5]], [T.stampHit, [-8.02, 0.009, 2.7], E.in], [T.stampOut, [-8.02, 0.009, 2.7]], [T.stampOut + 0.34, [-7.1, 3.4, 3.6], E.out]]);
  // B2
  TR.card = [T.cardUp[0], T.cardUp[1]].map((t0) => tr([[t0, 0], [t0 + 0.28, 1, E.back], [T.cardsDown, 1], [T.cardsDown + 0.24, 0, E.in]]));
  TR.bubblePop = T.bubble.map((t0) => tr([[t0, 0], [t0 + 0.24, 1, E.back]]));
  // B9 labels
  TR.avgCard = tr([[T.avgCard, 0], [T.avgCard + 0.3, 1, E.back], [T.labelsDown, 1], [T.labelsDown + 0.2, 0, E.in]]);
  TR.neq = tr([[T.neq, 0], [T.neq + 0.3, 1, E.back], [T.labelsDown + 0.05, 1], [T.labelsDown + 0.25, 0, E.in]]);
  TR.spot = tr([[T.spot[0], 0], [T.spot[1], 1]]);
  // edit-rhythm hits (two passes of the playhead)
  const hits = (t0) => { const out = []; let t = t0; for (const d of T.dwell) { out.push(t); t += d; } return out; };
  TR.hits = [...hits(T.play), ...hits(T.play2)];
  TR.hitEnd = [T.play + T.dwell.reduce((a, b) => a + b, 0), T.play2 + T.dwell.reduce((a, b) => a + b, 0)];
}

function rise(pivot, v) { pivot.rotation.set(-HP * (1 - v), 0, 0); pivot.visible = v > 0.004; }
function hitEnvelope(t) { let e = 0; for (const h of TR.hits) if (t >= h) e = Math.max(e, Math.exp(-(t - h) / 0.2)); return e; }

// ================================================================= pose the world at time t (held frame fr)
const _v = new THREE.Vector3();
function update(t, fr) {
  const a = TR.cover(t);
  let aT = a;
  if (within(t, T.tremble[0], T.tremble[1])) { const r = (t - T.tremble[0]) / (T.tremble[1] - T.tremble[0]); aT += Math.max(0, srnd(900, fr)) * 0.05 * r * r; }
  O.cover.position.set(0, PIV_Y, 0);
  O.cover.rotation.set(-aT * HP, 0, 0);
  jit(O.cover, 901, fr, a > 0.02 && a < 0.98 ? 0.004 : 0.0008, 0.002);
  O.block.visible = a < 0.45;
  const open = a > 0.55;

  // B2 · five constraint pages stack, then vanish inside the shut book
  O.pages.forEach((m, i) => {
    const arr = T.bubbleFly + i * T.flyStep + T.flyDur;
    m.visible = t >= arr && t < T.coverClose + 0.56;
    const u = clamp((t - arr) / 0.14, 0, 1);
    m.position.set(srnd(i, 41) * 0.04, lerp(0.62, 0.064 + i * 0.0017, E.in(u)), m.userData.z + srnd(i, 43) * 0.02);
    m.rotation.set(0, srnd(i, 47) * 0.02 * (1.4 - u), 0);
  });

  // world scroll + roller + lighthouse beam (children of the backdrop)
  const h = TR.scroll(t);
  O.scroll.visible = h > 0.002;
  O.scroll.scale.y = Math.max(0.002, h);
  O.worldTex.repeat.set(1, Math.max(0.002, h));
  O.worldTex.offset.set(0, 1 - Math.max(0.002, h));
  O.roller.visible = h > 0.002;
  O.roller.position.set(0, BD * (1 - h) + 0.02, 0.085);
  O.roller.rotation.x = (BD * h) / 0.075;
  O.beam.visible = h > 0.3 && t >= T.beam && a > 0.7;
  O.beam.scale.x = Math.cos(Math.max(0, t - T.beam) * 2.3) * (0.85 + 0.15 * srnd(902, fr));

  // stage layers
  rise(O.waves, TR.waves(t) * (open ? 1 : 0));
  rise(O.dunes, TR.dunes(t) * (open ? 1 : 0));
  const gp = TR.girlPos(t), hop = clamp((t - T.girlHop[0]) / (T.girlHop[1] - T.girlHop[0]), 0, 1);
  O.girl.position.set(gp[0], FLOOR_Y + 0.22 * Math.abs(Math.sin(hop * Math.PI * 3)) * (hop > 0 && hop < 1 ? 1 : 0), gp[1]);
  rise(O.girl, TR.girlRise(t) * (open ? 1 : 0));
  jit(O.girl, 903, fr, hop > 0 && hop < 1 ? 0.012 : 0.0015);

  // accordion (time span) — hinges on a zig-zag chain
  const accR = TR.accRise(t) * (open ? 1 : 0);
  O.acc.visible = t >= T.accRise && accR > 0.004;
  O.acc.rotation.x = -HP * (1 - accR);
  const ch = chain(TR.alpha(t));
  const env = hitEnvelope(t);
  O.panels.forEach((p, i) => {
    p.hinge.position.set(ch.pts[i][0], 0, ch.pts[i][1]);
    p.hinge.rotation.set(0, ch.yaws[i], 0);
    jit(p.hinge, 910 + i, fr, 0.002, 0.004);
    // edit rhythm: the panel the playhead lands on punches forward
    let punch = 0;
    TR.hits.forEach((ht, k) => { if (k % 4 === i && t >= ht) punch = Math.max(punch, Math.exp(-(t - ht) / 0.12) * (t - ht < 0.4 ? 1 : 0)); });
    p.body.position.z = 0.07 * punch;
    p.body.scale.setScalar(1 + 0.05 * punch);
    // era card slides in, then the slats take over (front = ink era art, back = restyled)
    const t0 = T.eraIn + i * T.eraStep;
    p.card.visible = within(t, t0, t0 + 0.3);
    p.card.position.y = PIC_Y + TR.eraCard[i](t);
    const showSlats = t >= t0 + 0.3;
    p.slats.forEach((s, k) => { s.visible = showSlats; s.rotation.y = TR.slat[i][k](t); });
    const sl = TR.styleLabel[i](t);
    p.styleLabel.visible = sl > 0.01;
    p.styleLabel.scale.setScalar(Math.max(0.001, sl));
  });

  // era props
  O.props.forEach((p, i) => { p.position.set(PANEL_CX[i], FLOOR_Y, 2.3 + (i % 2 ? -0.06 : 0.04)); rise(p, TR.props[i](t) * (open ? 1 : 0)); jit(p, 920 + i, fr, 0.0015); });

  // sound layer + playhead
  const hs = TR.horn(t) * (open ? 1 : 0);
  O.horn.visible = hs > 0.01;
  O.horn.position.set(-2.92, FLOOR_Y, 2.72);
  O.horn.rotation.set(0, 0, 0);
  O.horn.scale.setScalar(Math.max(0.001, hs));
  jit(O.horn, 930, fr, 0.0015);
  const ws = TR.wave(t) * (open ? 1 : 0);
  O.wave.position.set(-2.72, FLOOR_Y + 0.72, 2.84);
  rise(O.wave, ws > 0.01 ? 1 : 0);
  O.wave.scale.set(1, Math.max(0.001, ws * (0.55 + 0.5 * env + 0.1 * srnd(931, fr))), 1);
  const passIdx = TR.hitEnd.findIndex((end, k) => t >= [T.play, T.play2][k] - 0.3 && t < end + 0.25);
  O.flag.visible = passIdx >= 0 && open;
  if (O.flag.visible) {
    let j = 0, since = 1;
    TR.hits.forEach((ht, k) => { if (t >= ht) { j = k % 4; since = t - ht; } });
    const from = (j + 3) % 4, u = clamp(since / 0.12, 0, 1);
    const xa = PANEL_CX[from], xb = PANEL_CX[j];
    O.flag.position.set(lerp(xa, xb, E.out(u)) - 0.05, FLOOR_Y + PH + 0.26 + 0.22 * Math.sin(Math.PI * u), ACC_Z0 + 0.32);
    O.flag.rotation.set(0, 0, 0);
    jit(O.flag, 932, fr, 0.004);
  }

  // pull-tabs + tags
  O.tabs.forEach((tb, i) => {
    const Ti = TR.tabs[i];
    const s = Ti.slide(t);
    tb.pivot.visible = s > -1.0;
    tb.pivot.position.set(TAB_X[i], Ti.y(t), TAB_Z);
    tb.pivot.rotation.set(0, Ti.yaw(t), 0);
    tb.slide.position.set(0, 0, s);
    tb.slide.rotation.set(0, 0, 0);
    const tilt = Ti.tilt(t);
    tb.tagPivot.visible = tilt > -HP + 0.02;
    tb.tagPivot.rotation.x = tilt;
    const c = Ti.check(t);
    tb.check.visible = c > 0.01;
    tb.check.scale.setScalar(Math.max(0.001, c));
    const pulling = T.pull.some((tp) => within(t, tp - 0.02, tp + 0.3)) || within(t, T.poke + i * T.pokeStep, T.poke + i * T.pokeStep + 0.4);
    jit(tb.slide, 940 + i, fr, pulling ? 0.01 : 0.001, pulling ? 0.01 : 0.001);
  });

  // ----- B1 · OMNI, the one-line sheet, the grey page, the stamp
  const rumble = within(t, T.omniRumble[0], T.omniRumble[1]) || within(t, T.spit - 0.1, T.spit + T.spitCount * T.spitStep + 0.1);
  O.omni.position.set(OMNI.x, 0, OMNI.z);
  O.omni.rotation.set(0, 0, 0);
  O.omni.scale.set(1, 1, 1);
  if (rumble) {
    jit(O.omni, 950, fr, 0.022, 0.012);
    O.omni.scale.y = 1 + srnd(951, fr) * 0.018;
  } else jit(O.omni, 950, fr, 0.0008);
  O.needle.rotation.z = rumble ? -1.2 + srnd(952, fr) * 1.1 : -1.9;
  O.crankArm.rotation.x = rumble ? (fr % 8) * (Math.PI / 4) : 0;

  O.sheet.visible = t < T.sheetIn + 0.02;
  const sp = TR.sheetPos(t);
  O.sheet.position.set(sp[0], sp[1], sp[2]);
  O.sheet.rotation.set(TR.sheetRx(t), TR.sheetRy(t), 0);
  jit(O.sheet, 953, fr, within(t, T.sheetMove, T.sheetIn) ? 0.01 : 0.001);

  O.grayPage.visible = t >= T.pageOut;
  const pp = TR.pagePos(t);
  O.grayPage.position.set(pp[0], pp[1], pp[2]);
  O.grayPage.rotation.set(TR.pageTilt(t), -0.05, 0);
  jit(O.grayPage, 954, fr, within(t, T.pageOut, T.pageLand + 0.05) ? 0.01 : 0.0006);
  O.mark.visible = t >= T.stampHit + 0.02;

  O.stamp.visible = within(t, T.stampIn, T.stampOut + 0.36);
  const st = TR.stampPos(t);
  O.stamp.position.set(st[0], st[1], st[2]);
  O.stamp.scale.set(1, within(t, T.stampHit, T.stampHit + 0.1) ? 0.92 : 1, 1);
  O.stamp.rotation.set(0, -0.18, 0);
  jit(O.stamp, 955, fr, 0.008);

  // ----- B2 · dialogue
  [O.cardMe, O.cardGem].forEach((c, k) => {
    const v = TR.card[k](t);
    c.pivot.visible = v > 0.004;
    c.leaf.position.set(0, 0, 0);
    c.leaf.rotation.set(-HP * (1 - v) - 0.3 * v, 0, 0);
    jit(c.leaf, 960 + k, fr, 0.0015);
  });
  O.bubbles.forEach((b, k) => {
    const fly0 = T.bubbleFly + k * T.flyStep, arr = fly0 + T.flyDur;
    b.visible = t >= T.bubble[k] && t < arr;
    if (!b.visible) return;
    const pop = TR.bubblePop[k](t), u = clamp((t - fly0) / T.flyDur, 0, 1), eu = E.inOut(u);
    const [hx, hy, hz] = b.userData.home;
    b.position.set(lerp(hx, 0, eu), lerp(hy, 0.9, eu) + 0.8 * Math.sin(Math.PI * u), lerp(hz, 1.5, eu));
    b.rotation.set(0, b.userData.yaw * (1 - eu), b.userData.roll + u * 2.4);
    b.scale.setScalar(Math.max(0.001, pop * lerp(1, 0.3, eu)));
    jit(b, 965 + k, fr, 0.006);
  });
  const strokes = T.bubble.filter((tb) => t >= tb + 0.12).length;
  O.tally.material.map = O.tallyTex[strokes];
  O.tally.visible = within(t, T.bubble[0] + 0.1, T.cardsDown + 0.3);

  // ----- B9 · labels
  rise(O.avgCard, TR.avgCard(t) * 0.92);
  O.avgCard.rotation.y = 0.03;
  rise(O.neq, TR.neq(t));
  O.neq.rotation.y = 0.14;

  // ----- B10–B12 · the flood of identical grey pages
  O.flood.forEach((f, i) => {
    const m = f.m;
    m.visible = t >= f.t0;
    if (!m.visible) return;
    if (t < f.tLand) {
      const u = (t - f.t0) / f.dur;
      m.position.set(lerp(OMNI.x + srnd(i, 51) * 0.4, f.x, u), lerp(0.45, f.yRest, u) + f.peak * 4 * u * (1 - u), lerp(OMNI.z + OMNI.d / 2 + 0.1, f.z, u));
      m.rotation.set(f.spin[0] * (1 - u), lerp(0, f.yaw, u), f.spin[1] * (1 - u) * 0.6);
      jit(m, 1000 + i, fr, 0.02);
      return;
    }
    let x = f.x, y = f.yRest, z = f.z, rx = 0, rz = 0, yaw = f.yaw;
    if (f.onBook && t >= T.burst) {
      const u = clamp((t - T.burst - (i % 5) * 0.02) / 0.46, 0, 1);
      x = lerp(f.x, f.out[0], E.out(u)); z = lerp(f.z, f.out[1], E.out(u));
      y = lerp(f.yRest, 0.005 + (T.spitCount + i) * 0.0022, u) + 0.9 * Math.sin(Math.PI * u);
      rx = Math.sin(Math.PI * u) * srnd(i, 57) * 2.2; rz = Math.sin(Math.PI * u) * srnd(i, 59) * 1.4; yaw = f.yaw + u * srnd(i, 61) * 2;
    }
    m.position.set(x, y, z);
    m.rotation.set(rx, yaw, rz);
    if (f.onBook && within(t, T.tremble[0], T.burst)) {
      const r = clamp((t - T.tremble[0]) / (T.tremble[1] - T.tremble[0]), 0, 1);
      m.position.y += Math.max(0, srnd(i, fr, 63)) * 0.02 * r;
      m.rotation.x += srnd(i, fr, 65) * 0.03 * r;
    }
    jit(m, 1000 + i, fr, t < T.burst + 0.5 && t > T.burst ? 0.015 : 0.0006);
  });

  // ----- camera (stepped like a stop-motion rig) + light
  let k = 1;
  while (k < SHOTS.length - 1 && t >= SHOTS[k].t) k++;
  const s0 = SHOTS[k - 1], s1 = SHOTS[k];
  const u = E.sine(clamp((t - s0.t) / Math.max(1e-6, s1.t - s0.t), 0, 1));
  const tgt = s0.tgt.map((v, i) => lerp(v, s1.tgt[i], u));
  const dist = lerp(s0.dist, s1.dist, u), el = lerp(s0.elev, s1.elev, u) * DEG, az = lerp(s0.azim, s1.azim, u) * DEG;
  camera.position.set(tgt[0] + dist * Math.cos(el) * Math.sin(az), tgt[1] + dist * Math.sin(el), tgt[2] + dist * Math.cos(el) * Math.cos(az));
  camera.position.x += srnd(970, fr) * 0.006 * VARS.jitter;
  camera.position.y += srnd(971, fr) * 0.004 * VARS.jitter;
  camera.lookAt(tgt[0], tgt[1], tgt[2]);
  camera.updateMatrixWorld();

  const U = post.uniforms;
  U.focusDist.value = dist;
  U.focusRange.value = 5.5;
  U.maxBlur.value = 3.2;
  U.seed.value = fr % 113;
  U.boil.value = 0.55 * VARS.boil;
  U.grain.value = 0.034 * VARS.matter;
  U.flicker.value = 1 + srnd(972, fr) * 0.014 * VARS.flicker;
  O.key.intensity = O.keyBase * (1 + srnd(973, fr) * 0.02 * VARS.flicker);
  U.exposure.value = 1.0;
  U.vignette.value = 0.62;
  U.warmth.value = 0.35;
  const spot = TR.spot(t);
  if (spot > 0) {
    _v.set(0, 1.0, 1.4).project(camera);
    U.spot.value.set((_v.x + 1) / 2, (_v.y + 1) / 2, spot);
  } else U.spot.value.set(0.5, 0.5, 0);
}

// ================================================================= seek → render
let ready = false, lastFrame = -1;
function renderAt(time) {
  if (!ready) return;
  const { frame, t } = frameAt(Math.max(0, time));
  if (frame === lastFrame) return;
  lastFrame = frame;
  update(t, frame);
  post.render(scene, camera);
}

window.__hf = window.__hf || {};
window.__hf.buildReady = window.__hf.buildReady || {};
window.__hf.buildReady["popup-book"] = build().then(() => {
  buildTracks();
  ready = true;
  lastFrame = -1;
  renderAt(window.__hfThreeTime || 0);
});
window.addEventListener("hf-seek", (e) => renderAt(e.detail.time));
