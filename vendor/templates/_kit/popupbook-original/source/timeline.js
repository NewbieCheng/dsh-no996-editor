// timeline.js — the single source of timing truth, imported by the Three.js scene (browser) and the
// foley/music synth (Node). t = 0 is 00:02:04.500 in the source video; all values are seconds.

export const SOURCE_OFFSET = 124.5;
export const DURATION = 38.2;

// SRT cues #64–#79, relative time
export const CUES = [
  { n: 64, start: 0.0, end: 3.5, text: "我通常不会给Omni模型直接写提示词" },
  { n: 65, start: 3.8, end: 6.3, text: "而是反复和 Gemini 对话" },
  { n: 66, start: 6.3, end: 8.9, text: "产生一套视频生成提示词" },
  { n: 67, start: 8.9, end: 11.366, text: "例如我会从不同的角度进行约束" },
  { n: 68, start: 11.5, end: 14.033, text: "例如世界观和故事背景层面" },
  { n: 69, start: 14.1, end: 15.966, text: "这条片子的时间跨度" },
  { n: 70, start: 16.1, end: 19.0, text: "每个镜头都有哪些特殊的时代背景" },
  { n: 71, start: 19.166, end: 20.766, text: "不同的镜头分别应用" },
  { n: 72, start: 20.766, end: 22.166, text: "什么样的画面风格" },
  { n: 73, start: 22.3, end: 24.133, text: "同时剪辑节奏和声音" },
  { n: 74, start: 24.133, end: 25.833, text: "设计也会一同定义" },
  { n: 75, start: 26.1, end: 28.4, text: "跨模态的约束往往能让AI" },
  { n: 76, start: 28.4, end: 30.633, text: "产出不同于平均水平的内容" },
  { n: 77, start: 30.733, end: 32.8, text: "在内容不再稀缺的今天" },
  { n: 78, start: 32.933, end: 35.433, text: "足够多的约束意味着独特性" },
  { n: 79, start: 35.633, end: 38.2, text: "也能让一条视频脱颖而出" },
];

// every Chinese string drawn inside the 3D set (font subset source)
export const LABEL_TEXT =
  "一句话提示词海边，女孩，电影感平均水平我视频生成提示词世界观故事背景时间跨度时代背景画面风格剪辑节奏声音设计" +
  "镜头剪影网点像素霓虹约束一套独特正第轮年·、：“”";

// ---------------------------------------------------------------------------------------------
// Picture events (seconds). Each lands 0.1–0.3 s after the words that motivate it.
export const T = {
  // B1 · the direct path, rejected (cue 64)
  sheetMove: 0.42, sheetOver: 0.78, sheetAbove: 1.12, sheetIn: 1.52,
  omniRumble: [1.48, 2.32],
  pageOut: 1.86, pageFlop: 2.16, pageLand: 2.38,
  stampIn: 2.4, stampHit: 2.66, stampOut: 2.92,
  // B2 · dialogue with Gemini → one set of prompts (cues 65–66)
  cardUp: [3.95, 4.1],
  bubble: [4.4, 4.82, 5.24, 5.66, 6.08],
  bubbleFly: 6.42, flyStep: 0.12, flyDur: 0.3,
  coverClose: 7.36,
  tabsOut: 7.98, tabStep: 0.07,
  cardsDown: 8.25,
  // B3 · constraints from different angles (cue 67)
  bookOpen: 9.3,
  fan: 9.85,
  tagsUp: 10.02, tagStep: 0.1,
  // B4–B8 · the five constraints, one pull-tab each (cues 68–74)
  pull: [11.65, 14.25, 16.25, 19.3, 22.45],
  scroll: [11.85, 12.8],
  waves: 12.45, dunes: 12.62, girl: 12.95,
  beam: 13.3,
  accRise: 14.38, accOpen: [14.55, 15.4], girlHop: [14.5, 15.5],
  eraIn: 16.5, eraStep: 0.55,
  slats: 19.55, slatStep: 0.5, slatLag: 0.045, slatDur: 0.22,
  horn: 22.65, wave: 22.9,
  play: 23.2, play2: 26.35, dwell: [0.7, 0.35, 0.35, 0.9],
  checks: 24.75, checkStep: 0.14,
  // B9 · cross-modal vs the average (cues 75–76)
  avgCard: 28.6, neq: 29.25,
  // B10 · content is no longer scarce (cue 77)
  spit: 30.85, spitStep: 0.05, spitCount: 34,
  labelsDown: 30.78, layersDown: 31.08, tabsIn: 31.22, coverDown: 31.38,
  // B11 · enough constraints = uniqueness (cue 78)
  poke: 33.1, pokeStep: 0.42,
  tremble: [34.85, 35.74],
  // B12 · it stands out (cue 79)
  burst: 35.75,
  spot: [36.05, 36.85],
};

// Camera keys: target, distance, elevation°, azimuth°. Held between keys, eased (inOutSine) across them.
export const SHOTS = [
  { t: 0.0, tgt: [-8.05, 0.95, 2.05], dist: 8.8, elev: 25, azim: 16 },
  { t: 3.45, tgt: [-8.05, 0.95, 2.05], dist: 8.8, elev: 25, azim: 16 },
  { t: 4.3, tgt: [0, 0.95, 1.35], dist: 14.2, elev: 27, azim: 0 },
  { t: 8.2, tgt: [0, 0.95, 1.35], dist: 14.2, elev: 27, azim: 0 },
  { t: 9.4, tgt: [0, 1.0, 1.65], dist: 12.0, elev: 24.5, azim: -14 },
  { t: 11.2, tgt: [0, 1.0, 1.65], dist: 12.0, elev: 24.5, azim: 4 },
  { t: 16.15, tgt: [0, 1.0, 1.65], dist: 12.0, elev: 24.5, azim: 4 },
  { t: 17.1, tgt: [0, 0.72, 2.05], dist: 9.1, elev: 21, azim: 2 },
  { t: 22.2, tgt: [0, 0.72, 2.05], dist: 9.1, elev: 21, azim: 2 },
  { t: 23.0, tgt: [0, 0.92, 1.8], dist: 10.6, elev: 23, azim: 2 },
  { t: 25.9, tgt: [0, 0.92, 1.8], dist: 10.6, elev: 23, azim: 2 },
  { t: 27.35, tgt: [-3.6, 0.8, 1.9], dist: 18.4, elev: 27, azim: 3 },
  { t: 28.25, tgt: [-3.6, 0.8, 1.9], dist: 18.4, elev: 27, azim: 3 },
  { t: 29.0, tgt: [-4.7, 0.62, 2.45], dist: 13.6, elev: 25, azim: 4 },
  { t: 30.75, tgt: [-4.7, 0.62, 2.45], dist: 13.6, elev: 25, azim: 4 },
  { t: 31.7, tgt: [-3.3, 0.6, 1.8], dist: 19.2, elev: 32, azim: 2 },
  { t: 32.85, tgt: [-3.3, 0.6, 1.8], dist: 19.2, elev: 32, azim: 2 },
  { t: 34.0, tgt: [0.1, 0.45, 1.9], dist: 12.6, elev: 30, azim: 2 },
  { t: 35.9, tgt: [0.1, 0.45, 1.9], dist: 12.6, elev: 30, azim: 2 },
  { t: 37.9, tgt: [0, 1.02, 1.7], dist: 10.9, elev: 22.5, azim: 2 },
];
