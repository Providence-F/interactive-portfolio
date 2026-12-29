import { cssColor, getP3Context2D } from '../../lib/displayP3';
import { MASCOT_PLATE_SVG_PATH } from './svgExtrude';

/**
 * 1:1 Verbatim Port of teki.gg's Animated Mascot Vector Rig (`nD`, `nG`, `oU`, `nF`, `o0`, `o1`, `nV`, `nN`)
 * + Verbatim Carved Inset Relief (`insetShadow` from `01e_apply_depth.txt`: `90°, distance 19px, softness 16px, opacity 0.17`)!
 * - Static triangle plate (`drawStaticMascotPlate`) drawn ONCE (`#E0E0E0` fog + `15px` white rim + `#9a9a9a` shadow).
 * - Dynamic vector mark (`drawLiveMascotMark`) renders all 10 wind-swaying & cursor-fluffing hair strands,
 *   foldable bunny ear, exact anime cat-eye lashes + iris + wink + blink + idle glances + head-pat smile +
 *   dizzy spirals & 3 depth-sorted orbiting stars, WITH live carved inset relief shadow!
 */

// --- 1. VERBATIM SVG PATH SAMPLING & MORPH HELPERS (`oP`, `oF`, `oL`, `oB`, `oD`, `oz`) ---

type Pt = [number, number];
interface Ribbon {
  top: Pt[];
  bottom: Pt[];
}

function parseSvgPath(d: string): { commands: string[]; points: Float64Array } {
  const commands: string[] = [];
  const nums: number[] = [];
  let count = 0;
  for (const tok of d.match(/[MLCZ]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []) {
    if (/^[MLCZ]$/i.test(tok)) {
      if (commands.length) commands.push(String(count));
      commands.push(tok);
      count = 0;
    } else {
      nums.push(Number(tok));
      if (nums.length % 2 === 0) count++;
    }
  }
  commands.push(String(count));
  return { commands, points: Float64Array.from(nums) };
}

function flattenPath({ commands, points }: { commands: string[]; points: Float64Array }, steps = 12): Pt[] {
  const out: Pt[] = [];
  let idx = 0;
  const next = (): Pt => [points[idx++], points[idx++]];
  for (let i = 0; i < commands.length; i += 2) {
    const cmd = commands[i];
    const n = Number(commands[i + 1]);
    if (cmd === 'M' || cmd === 'L') {
      for (let k = 0; k < n; k++) out.push(next());
    } else if (cmd === 'C') {
      for (let k = 0; k < n; k += 3) {
        const p0 = out[out.length - 1];
        const [p1, p2, p3] = [next(), next(), next()];
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          const u = 1 - t;
          out.push([
            u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
            u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
          ]);
        }
      }
    }
  }
  return out;
}

function resamplePolyline(pts: Pt[], count: number): Pt[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const total = cum[cum.length - 1] || 1;
  const out: Pt[] = [];
  let seg = 1;
  for (let i = 0; i < count; i++) {
    const target = (total * i) / (count - 1);
    while (seg < pts.length - 1 && cum[seg] < target) seg++;
    const span = cum[seg] - cum[seg - 1] || 1;
    const t = Math.min(Math.max((target - cum[seg - 1]) / span, 0), 1);
    const a = pts[seg - 1];
    const b = pts[seg];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

function splitRibbon(pts: Pt[], count: number): Ribbon {
  let minI = 0;
  let maxI = 0;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][0] < pts[minI][0]) minI = i;
    if (pts[i][0] > pts[maxI][0]) maxI = i;
  }
  const walk = (from: number, to: number): Pt[] => {
    const res: Pt[] = [];
    for (let i = from; ; i = (i + 1) % pts.length) {
      res.push(pts[i]);
      if (i === to) return res;
    }
  };
  const a = walk(minI, maxI);
  const b = walk(maxI, minI).reverse();
  const avgY = (arr: Pt[]) => arr.reduce((s, [, y]) => s + y, 0) / Math.max(arr.length, 1);
  const [top, bottom] = avgY(a) <= avgY(b) ? [a, b] : [b, a];
  return { top: resamplePolyline(top, count), bottom: resamplePolyline(bottom, count) };
}

const makeRibbon = (d: string, count: number): Ribbon => splitRibbon(flattenPath(parseSvgPath(d)), count);

function evalProfileY(curve: Pt[], x: number): number {
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [x0, y0] = curve[i - 1];
    const [x1, y1] = curve[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0 || 1);
  }
  return curve[curve.length - 1][1];
}

const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// --- 2. VERBATIM MASCOT GEOMETRY & HAIR STRANDS (`oO`, `oU`, `oI`, `oj`, `o_`, `o1`, `nw`, `nx`, `ny`) ---

const RIGHT_EAR_PATH =
  'M230.781 200.664C233.295 178.587 236.894 156.416 242.404 134.863C243.699 129.794 245.037 124.588 247.05 119.761C248.422 116.474 251.616 115.04 254.896 116.684C257.282 117.911 259.322 120.165 261.158 122.194C261.374 122.433 261.588 122.669 261.798 122.899C263.89 125.187 265.817 127.691 267.712 130.153L267.728 130.174C267.915 130.416 268.101 130.658 268.287 130.899C276.483 142.24 283.446 154.546 288.239 167.68C290.954 175.12 290.166 180.437 287.586 187.792C285.231 194.515 282.184 200.771 279.035 207.144L279.142 207.176C284.456 210.517 285.594 225.451 285.499 232.5L289.5 251L265 251L245.004 237Z';

const FOLDED_EAR_PATH =
  'M1.36 70.3067C-9.6262 3.109 49.5578 0 49.5578 0C67.7601 3.7284 98.8019 31.2769 92.7773 53.0477C82.5158 55.2722 56.7106 47.6829 40.4951 31.7568C40.5531 41.4648 56.5599 51.1782 56.5599 51.1782L50.2658 77.0568L2.7986 80.9999L1.36 70.3067Z';

const FOLDED_EAR_MAT: [number, number, number, number, number, number] = [0.955, 0.2967, -0.2967, 0.955, 246.8577, 134];

const CHIN_PATH =
  'M149.771 350.268C177.307 383.895 245.219 385.702 275.769 356.227C282.784 352.008 292.846 336.318 297 329L288 315C285.6 327.8 278.539 338.176 275.309 341.764C247.014 373.429 195.534 375.483 163.011 348.859C147.93 336.514 144.792 323.464 143.041 305.222L134.5 319.5C135.3 321.9 145.014 341.012 149.771 350.268Z';

const LEFT_EAR_HEAD_PATH =
  'M163.01 243C147.419 243 150.19 217.748 153.524 205.121C151.048 200.673 148.871 195.383 146.989 190.714C141.548 177.213 142.991 171.746 148.869 158.843C154.734 145.97 162.241 133.538 171.673 122.883C174.003 120.251 176.661 117.343 179.966 116.101C181.402 115.969 183.228 115.968 184.366 116.929C186.878 119.049 188.399 124.744 189.43 128.603C189.603 129.248 189.761 129.841 189.908 130.358C196.356 153 199.458 175.529 202.642 198.66L202.781 199.668L202.908 200.59C213.646 198.286 220.026 198.36 230.781 200.664L236 200.5L250 238.5L245.004 237C224.169 239 178.601 243 163.01 243Z';

const FACE_CUTOUT_PATH =
  'M189.147 263.284L243.153 263.252L245.679 263.25L256.706 263.244L289.677 263.224C292.482 264.384 296.554 270.939 297.839 273.762C299.615 277.594 300.469 281.784 300.333 285.999C300.007 296.117 294.23 305.196 286.952 311.942C286.043 322.217 282.251 333.995 275.309 341.764C247.014 373.429 195.535 375.483 163.012 348.858C147.93 336.514 144.792 323.464 143.041 305.222L142.523 294.004C142.496 293.122 142.462 292.258 142.428 291.399C142.368 289.888 142.308 288.39 142.293 286.823C142.293 286.823 142.293 279.5 142.521 278C144.318 266.174 171 263.295 171 263.295L189.147 263.284Z';

const FACE_CHEEK_GAP_PATH =
  'M153.5 288C125.9 302.4 125.667 323.333 129 332C133.801 307.6 150 298.833 157.499 297.5L153.5 288Z';

interface HairStrand {
  d: string;
  root: Pt;
  tip: Pt;
  front: boolean;
  gap?: string;
}

const HAIR_STRANDS: HairStrand[] = [
  { d: 'M154 374.5C118 363.7 104.998 309.5 117.499 283.5C130 257.5 143 254.5 143 288.5C143 322.5 149.833 360 154 374.5Z', root: [130, 286], tip: [154, 374.5], front: false },
  { d: 'M160.501 232.5C89.3006 264.1 93.001 325.5 106 346C107.5 334 120.501 307.2 138.501 294C156.501 280.8 160.667 247.5 160.501 232.5Z', root: [158, 236], tip: [106, 346], front: false },
  { d: 'M177 236C150.6 237.6 117.667 254.333 104.5 262.5C116.1 213.3 151.667 203 168 204C182 214 203.4 234.4 177 236Z', root: [172, 220], tip: [104.5, 262.5], front: false },
  { d: 'M273 373C281 349 275 323 271 313C278.667 302.167 298.6 280.7 305 301.5C313 327.5 301.5 356 273 373Z', root: [288, 307], tip: [273, 373], front: false },
  { d: 'M287 308.5C309 309.7 315.833 337 316.5 350.5C348.1 308.1 312.333 275.5 290.5 264.5C280.167 278.667 265 307.3 287 308.5Z', root: [289, 282], tip: [316.5, 350.5], front: false },
  { d: 'M289 288C328.6 299.2 342.167 274 344 260C314.4 276 295 241 281.5 218L273.5 242L289 288Z', root: [279, 258], tip: [344, 260], front: false },
  { d: 'M321.5 253.5C315 235.5 292.1 200.4 252.5 204C203 208.5 315.5 256 321.5 253.5Z', root: [256, 207], tip: [321.5, 253.5], front: false },
  { d: 'M290 294.5C265.2 278.9 248.333 251 243 239C237.667 233.167 234.5 225 264.5 239C294.5 253 294 281.833 290 294.5Z', root: [254, 239], tip: [290, 294.5], front: true },
  { d: 'M199 310.5C215.8 283.7 210.667 229.333 206 205.5L260.5 217.5C254.1 271.1 215.5 304.5 199 310.5Z', root: [233, 212], tip: [199, 310.5], front: true },
  {
    d: 'M227 226C205.8 264.8 156.333 280 138.5 281C154.5 265 156.5 239.667 155.5 229C188.167 211.833 248.2 187.2 227 226Z',
    root: [224, 226],
    tip: [138.5, 281],
    front: true,
    gap: 'M155.5 245.827C145.9 261.427 133.5 277.328 120 287.828C151 289.48 162.333 261.328 162 258.828L165.5 242.828C168.833 236.328 165.1 230.227 155.5 245.827Z',
  },
];

const BROWS_AND_STARS = [
  'M180.248 276.836C180.879 277.186 181.433 277.495 181.852 277.72C186.047 280.018 190.296 282.215 194.596 284.312C195.165 284.59 195.704 284.848 196.212 285.091L196.329 285.146L196.559 285.256L200.439 287.181C201.71 287.811 201.938 289.528 200.876 290.469L196.329 294.5C187.764 299.956 180.849 292.926 176.11 286.21C174.551 283.999 170.976 277.146 171.566 274.513C171.974 273.856 172.221 273.733 172.82 273.433C172.917 273.385 173.025 273.33 173.142 273.27C174.286 273.592 176.724 274.889 178.848 276.059L179.103 276.2L179.131 276.216L179.331 276.326C179.649 276.503 179.957 276.674 180.248 276.836Z',
  'M239.323 302.081C245.63 300.194 250.849 294.426 254.894 288.973C256.398 286.944 257.304 284.542 257.642 282.039L257.667 281.857C257.886 280.238 256.175 279.05 254.728 279.81C249.565 282.52 244.34 285.114 239.057 287.591C235.502 289.234 231.926 290.759 228.324 292.285C226.707 292.972 226.96 294.882 227.893 296.017C229.026 297.391 230.496 298.585 231.881 299.701C233.836 301.032 236.858 302.82 239.323 302.081Z',
  'M172.293 327.202C174.318 327.132 174.692 329.059 175.048 330.893C175.131 331.321 175.213 331.743 175.314 332.134C175.833 334.127 177.629 334.737 179.255 335.29C180.568 335.736 181.771 336.145 182.103 337.212C181.88 338.415 180.583 338.818 179.196 339.249C178.15 339.574 177.052 339.915 176.329 340.627C175.303 341.639 175.042 342.896 174.79 344.111C174.556 345.238 174.33 346.328 173.507 347.153C171.592 347.191 171.229 345.45 170.865 343.705C170.748 343.148 170.632 342.59 170.465 342.09C169.865 340.293 168.232 339.763 166.712 339.269C165.412 338.846 164.194 338.45 163.775 337.312C164.039 336.032 165.253 335.69 166.562 335.322C167.491 335.061 168.468 334.787 169.187 334.153C170.404 333.08 170.77 331.569 171.114 330.145C171.385 329.025 171.643 327.959 172.293 327.202Z',
  'M259.575 325.505C261.446 325.447 261.797 326.761 261.991 328.211C262.543 332.341 263.947 332.839 267.077 333.949C267.419 334.07 267.781 334.198 268.165 334.339C268.675 334.526 269.048 334.964 269.247 335.542C269.09 336.778 267.897 337.128 266.586 337.512C265.631 337.792 264.614 338.09 263.888 338.761C262.717 339.842 262.396 341.279 262.095 342.628C261.834 343.801 261.587 344.906 260.811 345.653C258.959 345.793 258.615 344.16 258.239 342.371C257.891 340.717 257.515 338.931 255.893 338.294C255.632 338.191 255.315 338.085 254.972 337.972C254.969 337.971 254.966 337.97 254.962 337.969C254.917 337.954 254.87 337.938 254.824 337.923C253.368 337.444 251.504 336.83 251.132 335.791C251.262 334.495 252.532 334.094 253.913 333.657C254.918 333.34 255.981 333.004 256.707 332.291C257.783 331.236 258.075 329.894 258.359 328.59C258.605 327.464 258.844 326.366 259.575 325.505Z',
];

const PLEASED_BROWS = [
  'M178.233 282.11C178.9 281.835 179.486 281.592 179.924 281.404C184.331 279.549 188.695 277.588 193.012 275.525C193.583 275.253 194.12 274.991 194.626 274.744L194.742 274.688L194.971 274.576L198.891 272.735C200.176 272.132 201.662 273.02 201.739 274.437L202.066 280.505C201.012 290.605 191.207 291.647 183 291.181C180.299 291.027 172.709 289.563 171.014 287.464C170.754 286.736 170.811 286.466 170.948 285.811C170.971 285.705 170.996 285.586 171.021 285.456C171.985 284.761 174.517 283.659 176.754 282.724L177.023 282.612L177.053 282.599L177.264 282.511C177.6 282.372 177.925 282.238 178.233 282.11Z',
  'M233.92 294.01C240.396 295.197 247.667 292.432 253.748 289.413C256.01 288.29 257.908 286.562 259.348 284.487L259.453 284.335C260.384 282.993 259.399 281.157 257.766 281.176C251.935 281.243 246.102 281.178 240.27 280.983C236.357 280.83 232.478 280.563 228.576 280.286C226.824 280.162 226.181 281.979 226.496 283.414C226.88 285.152 227.647 286.884 228.374 288.508C229.51 290.582 231.388 293.548 233.92 294.01Z',
];

const SMILE_MOUTH_D =
  'M202.944 333.815C202.271 334.261 201.921 335.003 201.906 335.808C201.891 336.612 202.222 337.426 202.815 338.056C203.409 338.686 204.2 339.067 205.005 339.1C205.808 339.133 206.571 338.83 207.056 338.185C207.326 337.827 207.599 337.472 207.875 337.12C210.027 334.375 212.359 331.82 214.871 329.456L212.422 329.685C216.216 332.113 219.862 334.774 223.358 337.668C223.701 337.952 224.043 338.238 224.383 338.527C224.995 339.046 225.802 339.201 226.584 339.023C227.367 338.843 228.068 338.334 228.527 337.617C228.985 336.901 229.154 336.05 228.989 335.264C228.824 334.479 228.345 333.811 227.617 333.473C227.213 333.285 226.81 333.095 226.409 332.902C222.316 330.94 218.373 328.744 214.578 326.315C213.851 325.85 212.758 325.952 212.129 326.544C209.618 328.907 206.927 331.08 204.056 333.063C203.688 333.317 203.318 333.568 202.944 333.815Z';

const IRIS_PATH_D =
  'M14 0A14 18 0 1 1-14 0A14 18 0 1 1 14 0ZM0.304 8.392C4.972 7.259 4.793 -4.526 0.422 -5.5C-4.049 -4.737 -4.191 7.142 0.304 8.392Z';

// Exact eye geometry & morph ribbons (`nw`, `nx`, `ny`, `nM`, `nT`, `nA`)
const EYE_TOP_PROF: Pt[] = [
  [4.1, 45.2], [10, 40.3], [16.8, 35], [24, 30.2], [31.6, 26.4], [42, 21],
  [53.1, 15.5], [65, 14.3], [77.5, 13.8], [91.5, 16.8], [99.3, 18.2], [110, 20],
];
const EYE_SIDE_PROF: Pt[] = [[91.3, 19], [90, 28], [88, 36], [84.8, 44.2], [82.4, 51.4]];
const EYE_BOT_PROF: Pt[] = [
  [-2, 45], [4.5, 46.5], [9, 51], [15.1, 56.6], [25.1, 58.4], [39.1, 57.3],
  [53.2, 56], [67.2, 53.8], [79.6, 52], [84, 51.5], [112, 50],
];
const mapEyePt = ([x, y]: Pt): Pt => [224.4 + 0.57 * x, 295.36 + 0.57 * y];
const EYE_MIRROR_CENTER = { x: 207.3 + 224.4, y: 291.8 - 295.36 };
const EYE_REST_CENTERS: Pt[] = [[185.5, 313], [428.8 - 185.5, 316]]; // oN
const EYE_PIVOTS: Pt[] = [[178, 309], [252, 311]]; // oG

let rigCompiled = false;
let OPEN_LASH_RIBBON: Ribbon;
let LIFT_LASH_RIBBON: Ribbon;
let DROP_LASH_RIBBON: Ribbon;
let SHUT_LASH_RIBBON: Ribbon;
let PLEASED_LASH_RIBBONS: [Ribbon, Ribbon];
let OPEN_TOP_PTS: Pt[];
let OPEN_BOT_PTS: Pt[];
let OPEN_TOP_DY: number[];
let OPEN_SHUT_Y: number[];
let BROW_PAIRS: { from: Ribbon; to: Ribbon }[];
let BROW_DEFAULT_PATHS: Path2D[];
let SMILE_RIBBON: Ribbon;
let SMILE_CENTER: Pt;

let PATH_CACHE: Map<string, Path2D> | null = null;
let EAR_CLIP_PATH: Path2D;
let SPIRAL_PATH: Path2D;
let DIZZY_STAR_PATH: Path2D;

function getPath(d: string): Path2D {
  if (!PATH_CACHE) PATH_CACHE = new Map();
  let p = PATH_CACHE.get(d);
  if (!p) {
    p = new Path2D(d);
    PATH_CACHE.set(d, p);
  }
  return p;
}

function buildRibbonPath(a: Ribbon, b: Ribbon, t: number): Path2D {
  const p = new Path2D();
  for (let i = 0; i < a.top.length; i++) {
    const x = a.top[i][0] + (b.top[i][0] - a.top[i][0]) * t;
    const y = a.top[i][1] + (b.top[i][1] - a.top[i][1]) * t;
    if (i === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  for (let i = a.bottom.length - 1; i >= 0; i--) {
    const x = a.bottom[i][0] + (b.bottom[i][0] - a.bottom[i][0]) * t;
    const y = a.bottom[i][1] + (b.bottom[i][1] - a.bottom[i][1]) * t;
    p.lineTo(x, y);
  }
  p.closePath();
  return p;
}

function ensureRigCompiled() {
  if (rigCompiled) return;
  rigCompiled = true;

  const baseLash = parseSvgPath(
    'M82.3932 51.3637C82.1706 51.9236 82.0736 52.546 82.1939 53.1459C82.3138 53.7454 82.635 54.2686 83.107 54.6153C83.5791 54.9619 84.1744 55.1118 84.7824 55.0468C85.3907 54.982 85.9556 54.7032 86.4232 54.3232C88.5647 52.5256 90.5136 50.512 92.3163 48.4282C101.07 37.496 108.018 26.7006 109.408 9.8437C109.408 5.9366 106.375 2.25215 102.54 1.50189C75.7318 -3.79923 48.6604 5.57833 27.6163 19.4764C19.9922 24.4067 12.8821 29.9696 6.34562 36.0246C4.40424 37.8221 2.55867 39.6206 0.69835 41.5196C0.254843 41.9742 0.00803947 42.6007 0.00106788 43.2492C-0.00525522 43.8984 0.228798 44.5166 0.662905 44.9797C1.09701 45.4427 1.69882 45.7161 2.34711 45.7517C2.99476 45.7865 3.6358 45.5806 4.11806 45.1673C6.07862 43.4854 8.0077 41.9013 10.017 40.3236C16.7836 35.0163 23.9805 30.2421 31.6023 26.4127C53.1294 15.4855 77.4624 13.814 99.276 18.1855L92.4082 9.8437C91.8068 18.8451 88.042 32.3995 84.7596 44.2023C84.0471 46.6085 83.2818 49.0257 82.3932 51.3637Z'
  );
  for (let i = 0; i < baseLash.points.length; i += 2) {
    const x = baseLash.points[i];
    const y = baseLash.points[i + 1];
    const a = 2.4 * Math.max(1 - x / 24, 0);
    if (a <= 0) continue;
    const isTop = y < evalProfileY(EYE_TOP_PROF, x) - 2.4;
    baseLash.points[i + 1] = y + (isTop ? -a : 0.35 * a);
  }

  const bendLid = ([x, y]: Pt, amt: number): Pt => {
    const yTop = evalProfileY(EYE_TOP_PROF, x);
    const yBot = evalProfileY(EYE_BOT_PROF, x);
    const w = y <= yTop ? 1 : y >= yBot ? 0 : (yBot - y) / Math.max(yBot - yTop, 0.001);
    return [x, y - w * amt * Math.sin(Math.PI * Math.min(Math.max(x / 100, 0), 1))];
  };

  const buildBentRibbon = (amt: number) => {
    const pts = new Float64Array(baseLash.points.length);
    for (let i = 0; i < baseLash.points.length; i += 2) {
      [pts[i], pts[i + 1]] = bendLid([baseLash.points[i], baseLash.points[i + 1]], amt);
    }
    return splitRibbon(flattenPath({ commands: baseLash.commands, points: pts }).map(mapEyePt), 60);
  };

  OPEN_LASH_RIBBON = splitRibbon(flattenPath(baseLash).map(mapEyePt), 60);
  LIFT_LASH_RIBBON = buildBentRibbon(1);
  DROP_LASH_RIBBON = buildBentRibbon(-1);

  SHUT_LASH_RIBBON = makeRibbon(
    'M259.163 302.533C265.249 301.748 273.737 303.062 279.498 304.989C284.151 306.547 277.66 313.677 275.569 314.525C273.555 314.972 270.681 314.512 268.559 314.173C257.945 312.495 248.596 313.847 238.713 316.351C233.399 317.912 228.763 319.959 223.769 322.272C221.372 323.08 220.063 320.496 221.74 318.883C231.944 309.066 245.099 303.675 259.163 302.533Z',
    60
  );

  const pleasedLeftRaw = flattenPath(
    parseSvgPath(
      'M170.01 292.348C164.275 290.166 155.714 289.465 149.663 289.996C144.774 290.427 149.425 298.873 151.26 300.186C153.114 301.09 156.016 301.313 158.159 301.477C168.872 302.319 177.648 305.814 186.675 310.553C191.479 313.309 195.511 316.381 199.828 319.793C201.97 321.139 203.845 318.931 202.591 316.971C194.957 305.046 183.421 296.737 170.01 292.348Z'
    )
  ).map(([x, y]): Pt => [EYE_MIRROR_CENTER.x - x, y - EYE_MIRROR_CENTER.y]);

  PLEASED_LASH_RIBBONS = [
    splitRibbon(pleasedLeftRaw, 60),
    makeRibbon(
      'M258.483 297.698C264.5 296.496 273.06 297.223 278.939 298.75C283.688 299.985 277.702 307.543 275.675 308.534C273.697 309.118 270.798 308.857 268.657 308.664C257.953 307.72 248.719 309.711 239.032 312.889C233.837 314.811 229.353 317.172 224.53 319.822C222.194 320.794 220.711 318.306 222.273 316.581C231.777 306.086 244.531 299.803 258.483 297.698Z',
      60
    ),
  ];

  OPEN_TOP_PTS = [...EYE_TOP_PROF.slice(0, 10), ...EYE_SIDE_PROF].map(mapEyePt);
  OPEN_BOT_PTS = [...EYE_BOT_PROF].reverse().slice(1, -1).map(mapEyePt);
  OPEN_TOP_DY = [...EYE_TOP_PROF.slice(0, 10), ...EYE_SIDE_PROF].map((pt, i) => mapEyePt(bendLid(pt, 1))[1] - OPEN_TOP_PTS[i][1]);
  OPEN_SHUT_Y = [...OPEN_TOP_PTS, ...OPEN_BOT_PTS].map(([x]) => evalProfileY(SHUT_LASH_RIBBON.bottom, x));

  BROW_PAIRS = [0, 1].map((i) => ({
    from: makeRibbon(BROWS_AND_STARS[i], 48),
    to: makeRibbon(PLEASED_BROWS[i], 48),
  }));
  BROW_DEFAULT_PATHS = BROW_PAIRS.map(({ from }) => buildRibbonPath(from, from, 0));

  SMILE_RIBBON = makeRibbon(SMILE_MOUTH_D, 48);
  const xs = SMILE_RIBBON.top.map(([x]) => x);
  const ysT = SMILE_RIBBON.top.map(([, y]) => y);
  const ysB = SMILE_RIBBON.bottom.map(([, y]) => y);
  SMILE_CENTER = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ysT) + Math.max(...ysB)) / 2];

  EAR_CLIP_PATH = new Path2D('M98 56H344V377H292V207H98Z');
  SPIRAL_PATH = new Path2D();
  for (let i = 0; i <= 64; i++) {
    const u = i / 64;
    const ang = u * 2.1 * Math.PI * 2;
    const x = Math.cos(ang) * 15.5 * u;
    const y = Math.sin(ang) * 15.5 * u;
    if (i === 0) SPIRAL_PATH.moveTo(x, y);
    else SPIRAL_PATH.lineTo(x, y);
  }
  DIZZY_STAR_PATH = new Path2D(
    'M0 -10C1.2 -3.4 3.4 -1.2 10 0C3.4 1.2 1.2 3.4 0 10C-1.2 3.4 -3.4 1.2 -10 0C-3.4 -1.2 -1.2 -3.4 0 -10Z'
  );
}

const eyeCache: Array<{ key: string; lash: Path2D; opening: Path2D } | null> = [null, null];

function getEyePaths(eyeIdx: 0 | 1, shut: number, raise: number, pleased: number): { lash: Path2D; opening: Path2D } {
  const sQ = Math.round(shut * 120) / 120;
  const rQ = Math.round(raise * 20) / 20;
  const pQ = Math.round(pleased * 100) / 100;
  const key = `${sQ}|${rQ}|${pQ}`;
  const cached = eyeCache[eyeIdx];
  if (cached && cached.key === key) return cached;

  const u = easeInOutCubic(Math.min(Math.max(sQ, 0), 1));
  const h = Math.min(Math.max(pQ, 0), 1);
  const bent = rQ >= 0 ? LIFT_LASH_RIBBON : DROP_LASH_RIBBON;
  const absR = Math.abs(rQ);
  const pl = PLEASED_LASH_RIBBONS[eyeIdx];

  const lash = new Path2D();
  for (let i = 0; i < OPEN_LASH_RIBBON.top.length; i++) {
    const ox = OPEN_LASH_RIBBON.top[i][0] + (bent.top[i][0] - OPEN_LASH_RIBBON.top[i][0]) * absR;
    const oy = OPEN_LASH_RIBBON.top[i][1] + (bent.top[i][1] - OPEN_LASH_RIBBON.top[i][1]) * absR;
    const sx = SHUT_LASH_RIBBON.top[i][0] + (pl.top[i][0] - SHUT_LASH_RIBBON.top[i][0]) * h;
    const sy = SHUT_LASH_RIBBON.top[i][1] + (pl.top[i][1] - SHUT_LASH_RIBBON.top[i][1]) * h;
    const x = ox + (sx - ox) * u;
    const y = oy + (sy - oy) * u;
    if (i === 0) lash.moveTo(x, y);
    else lash.lineTo(x, y);
  }
  for (let i = OPEN_LASH_RIBBON.bottom.length - 1; i >= 0; i--) {
    const ox = OPEN_LASH_RIBBON.bottom[i][0] + (bent.bottom[i][0] - OPEN_LASH_RIBBON.bottom[i][0]) * absR;
    const oy = OPEN_LASH_RIBBON.bottom[i][1] + (bent.bottom[i][1] - OPEN_LASH_RIBBON.bottom[i][1]) * absR;
    const sx = SHUT_LASH_RIBBON.bottom[i][0] + (pl.bottom[i][0] - SHUT_LASH_RIBBON.bottom[i][0]) * h;
    const sy = SHUT_LASH_RIBBON.bottom[i][1] + (pl.bottom[i][1] - SHUT_LASH_RIBBON.bottom[i][1]) * h;
    lash.lineTo(ox + (sx - ox) * u, oy + (sy - oy) * u);
  }
  lash.closePath();

  const opening = new Path2D();
  const nTop = OPEN_TOP_PTS.length;
  const total = nTop + OPEN_BOT_PTS.length;
  for (let i = 0; i < total; i++) {
    let x: number;
    let y: number;
    if (i < nTop) {
      x = OPEN_TOP_PTS[i][0];
      y = OPEN_TOP_PTS[i][1] + OPEN_TOP_DY[i] * rQ;
    } else {
      x = OPEN_BOT_PTS[i - nTop][0];
      y = OPEN_BOT_PTS[i - nTop][1];
    }
    const targetY =
      h > 0
        ? evalProfileY(SHUT_LASH_RIBBON.bottom, x) * (1 - h) + evalProfileY(pl.bottom, x) * h
        : OPEN_SHUT_Y[i];
    const fy = y + (targetY - y) * u;
    if (i === 0) opening.moveTo(x, fy);
    else opening.lineTo(x, fy);
  }
  opening.closePath();

  const res = { key, lash, opening };
  eyeCache[eyeIdx] = res;
  return res;
}

// --- 3. VERBATIM PHYSICS STATE (WIND HAIR, FLUFF, IDLE GLANCE, BLINK, HEAD-PAT, KNOCK DAZE) ---

const STRAND_SIGN = HAIR_STRANDS.map(({ root, tip }) => (tip[1] >= root[1] ? -1 : 1));
const STRAND_PHASE = HAIR_STRANDS.map(({ tip }) => 0.03 * tip[0]);
const STRAND_FREQ = HAIR_STRANDS.map((_, i) => 0.85 + ((0.618 * i) % 1) * 0.3);

export interface MascotRigState {
  lookX: number;
  lookY: number;
  near: number;
  eyeX: number;
  eyeY: number;
  rightEyeOpen: number;
  // Wind & hair physics (`hair: strength 2.2, speed 0.65, gust every 5.5s length 5.8s strength 3.6 speed 2.9`)
  windPhase: number;
  nextGustAt: number;
  strandAngles: Float64Array;
  fluffPos: Float64Array;
  fluffVel: Float64Array;
  knockStrands: Float64Array;
  knockStrandsVel: Float64Array;
  pointerLocalX: number;
  pointerLocalY: number;
  pointerSpeedX: number;
  // Idle eyes (`glance`, `bob`, `swell`, `tilt`)
  idleGlanceX: number;
  idleGlanceY: number;
  idleTargetX: number;
  idleTargetY: number;
  nextGlanceAt: number;
  // Blink (`9.4..11.8s`)
  nextBlinkAt: number;
  blinkStart: number;
  // Head pat (`rub >= 80, turns >= 2`, folding ear + pleased eyes + smile)
  patDist: number;
  patTurns: number;
  patLastDir: number;
  patLastX: number;
  pleased: number;
  pleasedUntil: number;
  earFold: number;
  // Lean & dizzy
  leanDeg: number;
  leanVel: number;
  dizzyActive: boolean;
  dizzyStart: number;
  dizzySwirl: number;
  dizzyOrbit: number;
  lastFingerprint: string;
}

export function createMascotRigState(now: number): MascotRigState {
  const n = HAIR_STRANDS.length;
  return {
    lookX: 0,
    lookY: 0,
    near: 0,
    eyeX: 0,
    eyeY: 0,
    rightEyeOpen: 0,
    windPhase: 0,
    nextGustAt: now + 2.5,
    strandAngles: new Float64Array(n),
    fluffPos: new Float64Array(n),
    fluffVel: new Float64Array(n),
    knockStrands: new Float64Array(n),
    knockStrandsVel: new Float64Array(n),
    pointerLocalX: -999,
    pointerLocalY: -999,
    pointerSpeedX: 0,
    idleGlanceX: 0,
    idleGlanceY: 0,
    idleTargetX: 0,
    idleTargetY: 0,
    nextGlanceAt: now + 1.5,
    nextBlinkAt: now + 9.4 + Math.random() * 2.4,
    blinkStart: -10,
    patDist: 0,
    patTurns: 0,
    patLastDir: 0,
    patLastX: 0,
    pleased: 0,
    pleasedUntil: -10,
    earFold: 0,
    leanDeg: 0,
    leanVel: 0,
    dizzyActive: false,
    dizzyStart: -10,
    dizzySwirl: 0,
    dizzyOrbit: 0,
    lastFingerprint: '',
  };
}

export function feedMascotPat(state: MascotRigState, localXNorm: number, localYNorm: number, now: number) {
  // Convert normalized mascot plate coords to 246×261 rig space (`x in [98..344], y in [116..377]`)
  const rx = 221 + localXNorm * 135;
  const ry = 246 - localYNorm * 135;
  const prevX = state.pointerLocalX;
  state.pointerLocalX = rx;
  state.pointerLocalY = ry;

  if (prevX > -500) {
    const vx = (rx - prevX) * 28;
    state.pointerSpeedX = state.pointerSpeedX * 0.5 + vx * 0.5;
  }

  // Exact `oK = { x: 145, y: 182, width: 150, height: 82 }` head-pat zone!
  if (rx >= 145 && rx <= 295 && ry >= 182 && ry <= 264) {
    const dx = localXNorm - state.patLastX;
    state.patLastX = localXNorm;
    if (Math.abs(dx) >= 0.008) {
      const dir = Math.sign(dx);
      state.patDist += Math.abs(dx) * 140;
      if (state.patLastDir !== 0 && dir !== state.patLastDir) state.patTurns += 1;
      state.patLastDir = dir;
      if (state.patDist >= 80 && state.patTurns >= 2) {
        state.pleasedUntil = now + 2.6;
        state.patDist = 0;
        state.patTurns = 0;
      }
    }
  }
}

export function stepMascotRig(state: MascotRigState, dt: number, now: number, knockAngularVel: number) {
  // 1. Verbatim wind + gust schedule (`strength: 2.2, speed: 0.65, gust: { every: 5.5, length: 5.8, strength: 3.6, speed: 2.9 }`)
  if (now >= state.nextGustAt + 5.8) {
    state.nextGustAt = now + 5.5 * (0.5 + Math.random());
  }
  let gustEnv = 0;
  if (now >= state.nextGustAt) {
    const h = (now - state.nextGustAt) / 5.8;
    const sm = (v: number) => v * v * (3 - 2 * v);
    gustEnv = h <= 0 || h >= 1 ? 0 : h < 0.25 ? sm(h / 0.25) : 1 - sm((h - 0.25) / 0.75);
  }
  state.windPhase += dt * 0.65 * (1 + (2.9 - 1) * gustEnv);
  const windStr = 2.2 * (1 + (3.6 - 1) * gustEnv);
  const w = 1.9 * state.windPhase;

  // Decay pointer brush speed
  state.pointerSpeedX *= Math.exp(-dt * 12);

  // 2. Step all 10 hair strands: ambient wind + cursor brush fluff (`es`) + knock inertia (`eu`)!
  for (let i = 0; i < HAIR_STRANDS.length; i++) {
    const windAng = windStr * (0.6 + 0.4 * Math.sin(w - STRAND_PHASE[i])) * STRAND_SIGN[i];

    // Cursor brush fluff near strand segment (`fluff.radius = 40`, `most = 14`, `period = 0.6`, `damping = 0.35`)
    let fluffTarget = 0;
    if (state.near > 0.05 && Math.abs(state.pointerSpeedX) > 2 && state.pointerLocalX > -500) {
      const { root, tip } = HAIR_STRANDS[i];
      const hx = tip[0] - root[0];
      const hy = tip[1] - root[1];
      const proj = Math.max(0, Math.min(1, ((state.pointerLocalX - root[0]) * hx + (state.pointerLocalY - root[1]) * hy) / (hx * hx + hy * hy || 1)));
      const d = Math.hypot(state.pointerLocalX - root[0] - proj * hx, state.pointerLocalY - root[1] - proj * hy) / 48;
      if (d < 1) {
        const falloff = (1 - d) * (1 - d) * (1 + 2 * d);
        fluffTarget = Math.max(-14, Math.min(14, state.pointerSpeedX * 0.09 * falloff)) * STRAND_SIGN[i];
      }
    }
    const fOm = (2 * Math.PI) / (0.6 * STRAND_FREQ[i]);
    const fAcc = fOm * fOm * (fluffTarget - state.fluffPos[i]) - 2 * 0.35 * fOm * state.fluffVel[i];
    state.fluffVel[i] += fAcc * dt;
    state.fluffPos[i] += state.fluffVel[i] * dt;

    // Knock bounce inertia per strand (`eu.strands`)
    const kTarget = Math.max(-11, Math.min(11, -1.9 * knockAngularVel));
    const kOm = (2 * Math.PI) / (0.32 + (i % 4) * 0.05);
    const kAcc = kOm * kOm * (kTarget - state.knockStrands[i]) - 2 * 0.32 * kOm * state.knockStrandsVel[i];
    state.knockStrandsVel[i] += kAcc * dt;
    state.knockStrands[i] = Math.max(-14.3, Math.min(14.3, state.knockStrands[i] + state.knockStrandsVel[i] * dt));

    state.strandAngles[i] = windAng + state.fluffPos[i] + state.knockStrands[i];
  }

  // 3. Eye follow + idle glances (`glance: 0.57`, `bob: 0.23`, `bobs: 5.8s`) + right-eye wink open
  const followAlpha = 1 - Math.exp(-dt / 0.16);
  const tx = state.near > 0.05 ? state.lookX : 0;
  const ty = state.near > 0.05 ? state.lookY : 0;
  state.eyeX += (tx - state.eyeX) * followAlpha;
  state.eyeY += (ty - state.eyeY) * followAlpha;

  if (now >= state.nextGlanceAt) {
    if (Math.random() < 0.4) {
      state.idleTargetX = 0;
      state.idleTargetY = 0;
    } else {
      state.idleTargetX = (Math.random() * 2 - 1) * 0.57;
      state.idleTargetY = (Math.random() * 2 - 1) * 0.57;
    }
    state.nextGlanceAt = now + 1.2 + Math.random() * 2.0;
  }
  const gAlpha = 1 - Math.exp(-dt / 0.09);
  state.idleGlanceX += (state.idleTargetX - state.idleGlanceX) * gAlpha;
  state.idleGlanceY += (state.idleTargetY - state.idleGlanceY) * gAlpha;

  const targetOpen = state.near > 0.1 ? 1 : 0;
  state.rightEyeOpen += (targetOpen - state.rightEyeOpen) * (1 - Math.exp(-dt / (targetOpen > 0.5 ? 0.12 : 0.08)));

  // 4. Blink (`9.4..11.8s`)
  if (now >= state.nextBlinkAt) {
    state.blinkStart = now;
    state.nextBlinkAt = now + 9.4 + Math.random() * 2.4;
  }

  // 5. Head-pat pleased & foldable bunny ear (`flip: 0.5s`)
  const patDecay = Math.exp(-dt / 0.6);
  state.patDist *= patDecay;
  if (state.patDist < 5) state.patTurns = 0;
  const isPleased = !state.dizzyActive && now < state.pleasedUntil;
  state.pleased += ((isPleased ? 1 : 0) - state.pleased) * (1 - Math.exp(-dt / 0.16));
  state.earFold = Math.max(0, Math.min(1, state.earFold + (isPleased ? 1 : -1) * (dt / 0.5)));

  // 6. Head lean & dizzy timers
  const targetLean = Math.max(-7, Math.min(7, -1.3 * knockAngularVel));
  const lOm = (2 * Math.PI) / 0.36;
  const lAcc = lOm * lOm * (targetLean - state.leanDeg) - 2 * 0.32 * lOm * state.leanVel;
  state.leanVel += lAcc * dt;
  state.leanDeg += state.leanVel * dt;

  if (state.dizzyActive) {
    const a = Math.max(0, now - state.dizzyStart);
    const u = Math.min(1, a / 2.7);
    state.dizzySwirl += (1.5 - 0.95 * u) * dt;
    state.dizzyOrbit += 0.72 * dt;
    if (a >= 2.7) state.dizzyActive = false;
  }
}

export function getMascotFaceFingerprint(state: MascotRigState, now: number): string {
  // 24fps during active cursor follow/pat/dizzy; 12fps gentle breeze at rest (0 unnecessary uploads!)
  const hz = state.near > 0.05 || state.dizzyActive || state.pleased > 0.01 ? 24 : 12;
  return `f_${hz}_${Math.floor(now * hz)}_${state.dizzyActive ? 1 : 0}_${Math.round(state.pleased * 20)}`;
}

// --- 4. STATIC TRIANGLE PLATE (`#E0E0E0` FOG + `15px` WHITE RIM + `#9A9A9A` SHADOW, DRAWN ONCE!) ---

let cachedPlatePath2D: Path2D | null = null;

export function drawStaticMascotPlate(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const sx = w / 1632;
  const sy = h / 1632;

  ctx.fillStyle = cssColor('#E0E0E0');
  ctx.fillRect(0, 0, w, h);

  if (!cachedPlatePath2D && typeof Path2D !== 'undefined') {
    cachedPlatePath2D = new Path2D(MASCOT_PLATE_SVG_PATH);
  }

  if (cachedPlatePath2D) {
    // Verbatim `applyDepth` (`strokeShadow: "#9a9a9a"`, 10px @ 126°, softness 2px) — ZERO fuzzy shadowBlur!
    const fg = document.createElement('canvas');
    fg.width = w;
    fg.height = h;
    const fgCtx = getP3Context2D(fg);
    fgCtx.scale(sx, sy);
    fgCtx.clip(cachedPlatePath2D);
    fgCtx.lineWidth = 30;
    fgCtx.strokeStyle = cssColor('#FFFFFF');
    fgCtx.lineJoin = 'round';
    fgCtx.stroke(cachedPlatePath2D);

    const ext = document.createElement('canvas');
    ext.width = w;
    ext.height = h;
    const extCtx = getP3Context2D(ext);
    const rad = (126 * Math.PI) / 180;
    const dirX = -Math.cos(rad);
    const dirY = Math.sin(rad);
    const distPx = 10 * sx;
    const steps = Math.max(1, Math.ceil(distPx));
    for (let i = 1; i <= steps; i++) {
      const d = (i / steps) * distPx;
      extCtx.drawImage(fg, dirX * d, dirY * d);
    }
    extCtx.globalCompositeOperation = 'source-in';
    extCtx.fillStyle = cssColor('#9A9A9A');
    extCtx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.scale(sx, sy);
    ctx.clip(cachedPlatePath2D);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = `blur(${(2 * sx).toFixed(2)}px)`;
    ctx.drawImage(ext, 0, 0);
    ctx.restore();

    ctx.drawImage(fg, 0, 0);
  }

  ctx.restore();
}

// --- 5. LIVE ANIMATED VECTOR MASCOT + VERBATIM CARVED INSET RELIEF (`s` in `01e_apply_depth.txt`) ---

// Pre-allocated offscreen scratch canvases for ZERO per-frame allocation!
// Upgraded from 1/4 to 1/2 resolution (`SHADOW_DOWNSCALE = 2`) for 4× sharper carved inset relief!
let shapeScratch: HTMLCanvasElement | null = null;
let shapeCtx: CanvasRenderingContext2D | null = null;
let shadowScratch: HTMLCanvasElement | null = null;
let shadowCtx: CanvasRenderingContext2D | null = null;
const SHADOW_DOWNSCALE = 4;

function rotateAround(ctx: CanvasRenderingContext2D, deg: number, cx: number, cy: number) {
  if (Math.abs(deg) < 1e-4) return;
  ctx.translate(cx, cy);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.translate(-cx, -cy);
}

function drawDizzyOrbitStars(ctx: CanvasRenderingContext2D, stars: number, orbit: number, inFront: boolean) {
  for (let i = 0; i < 3; i++) {
    const a = (orbit + i / 3) * Math.PI * 2;
    const s = Math.sin(a);
    if ((s >= 0) !== inFront) continue;
    const sc = stars * (1 + 0.28 * s);
    ctx.save();
    ctx.translate(219 + 92 * Math.cos(a), 206 + 25 * s);
    ctx.scale(sc, sc);
    if (inFront) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 8;
      ctx.stroke(DIZZY_STAR_PATH);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.fill(DIZZY_STAR_PATH);
    ctx.restore();
  }
}

export function drawLiveMascotMark(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: MascotRigState,
  now: number
) {
  ensureRigCompiled();

  const sw = Math.max(16, Math.round(w / SHADOW_DOWNSCALE));
  const sh = Math.max(16, Math.round(h / SHADOW_DOWNSCALE));
  if (!shapeScratch || shapeScratch.width !== w || shapeScratch.height !== h) {
    shapeScratch = document.createElement('canvas');
    shapeScratch.width = w;
    shapeScratch.height = h;
    shapeCtx = shapeScratch.getContext('2d')!;
    shadowScratch = document.createElement('canvas');
    shadowScratch.width = sw;
    shadowScratch.height = sh;
    shadowCtx = shadowScratch.getContext('2d')!;
  }

  const sc = shapeCtx!;
  const shc = shadowCtx!;

  // 1. Render exact verbatim `nG` vector mascot in `#B0B0B0` (`mist`) onto `shapeScratch`
  //    In `teki.gg`, `nG` maps `[98..344] × [116..377]` (`246 × 261`) into `[0..86] × [0..91]`
  //    inside `box = { x: 409, y: 486, w: 831, h: 889 }` (padded slightly so hair sway & stars never clip!).
  sc.save();
  sc.setTransform(1, 0, 0, 1, 0, 0);
  sc.clearRect(0, 0, w, h);

  // Map `86 × 91` box with 10% safety padding around edges so swaying hair & orbiting stars never clip!
  const padX = w * 0.1;
  const padY = h * 0.1;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;
  sc.translate(padX, padY);
  sc.scale(innerW / 86, innerH / 91);

  const fillP = (p: Path2D, evenodd = false) => sc.fill(p, evenodd ? 'evenodd' : 'nonzero');
  const drawStrand = (idx: number) => {
    const { d, root } = HAIR_STRANDS[idx];
    sc.save();
    rotateAround(sc, state.strandAngles[idx], root[0], root[1]);
    fillP(getPath(d));
    sc.restore();
  };

  sc.fillStyle = '#B0B0B0';
  sc.strokeStyle = '#B0B0B0';

  const dizzyT = state.dizzyActive ? Math.max(0, now - state.dizzyStart) : 0;
  const starsAlpha = state.dizzyActive ? Math.min(1, dizzyT / 0.14) * Math.min(1, (2.7 - dizzyT) / 0.18) : 0;
  const woozy = state.dizzyActive ? Math.min(1, dizzyT / 0.12) * Math.min(1, (2.7 - dizzyT) / 0.18) : 0;
  const swirlScale = state.dizzyActive ? 1 - 0.75 * easeInOutCubic(Math.min(1, Math.max(0, (dizzyT - 2.55) / 0.15))) : 0;

  const breathLift = state.pleased * 7.6 * 0.5 * (1 + Math.sin(now * 2.2));
  sc.translate(0, (-91 * breathLift) / 261);
  rotateAround(sc, state.leanDeg, 43, 91);
  sc.scale(86 / 246, 91 / 261);
  sc.translate(-98, -116);

  // Orbiting stars BEHIND head
  if (starsAlpha > 0.01) drawDizzyOrbitStars(sc, starsAlpha, state.dizzyOrbit, false);

  // Chin & left ear/crown
  fillP(getPath(CHIN_PATH), true);
  fillP(getPath(LEFT_EAR_HEAD_PATH));

  // Right ear lower base
  sc.save();
  sc.beginPath();
  sc.rect(98, 206, 246, 261);
  sc.clip();
  fillP(getPath(RIGHT_EAR_PATH));
  sc.restore();

  // Right ear upper (foldable on head-pat!)
  const flipU = state.earFold < 0.5 ? 16 * Math.pow(state.earFold, 5) : 1 - Math.pow(-2 * state.earFold + 2, 5) / 2;
  const earTurn = (flipU < 0.5 ? 2 * flipU : 2 * flipU - 2) * 25;
  sc.save();
  sc.clip(EAR_CLIP_PATH);
  rotateAround(sc, earTurn, 229, 206);
  if (flipU >= 0.5) {
    sc.transform(...FOLDED_EAR_MAT);
    fillP(getPath(FOLDED_EAR_PATH));
  } else {
    fillP(getPath(RIGHT_EAR_PATH));
  }
  sc.restore();

  // Back hair strands (`!front`)
  for (let i = 0; i < HAIR_STRANDS.length; i++) {
    if (!HAIR_STRANDS[i].front) drawStrand(i);
  }

  // Face interior cutout (`destination-out` keeps face hollow matching the `#E0E0E0` plate!)
  sc.globalCompositeOperation = 'destination-out';
  fillP(getPath(FACE_CUTOUT_PATH));
  fillP(getPath(FACE_CHEEK_GAP_PATH));
  sc.globalCompositeOperation = 'source-over';

  // Front hair bangs (`front`, with cheek gap cutout!)
  for (let i = 0; i < HAIR_STRANDS.length; i++) {
    const st = HAIR_STRANDS[i];
    if (!st.front) continue;
    if (st.gap) {
      sc.save();
      rotateAround(sc, state.strandAngles[i], st.root[0], st.root[1]);
      sc.globalCompositeOperation = 'destination-out';
      fillP(getPath(st.gap));
      sc.globalCompositeOperation = 'source-over';
      sc.restore();
    }
    drawStrand(i);
  }

  // Brows & cheek stars (`oj`, morphing on pleased!)
  for (let i = 0; i < BROWS_AND_STARS.length; i++) {
    if (i < 2) {
      const bPath = state.pleased > 0.01 ? buildRibbonPath(BROW_PAIRS[i].from, BROW_PAIRS[i].to, easeInOutCubic(state.pleased)) : BROW_DEFAULT_PATHS[i];
      fillP(bPath);
    } else {
      fillP(getPath(BROWS_AND_STARS[i]));
    }
  }

  // Woozy wavy mouth (when dizzy)
  if (woozy > 0.01) {
    sc.save();
    sc.translate(SMILE_CENTER[0], SMILE_CENTER[1]);
    sc.globalAlpha = Math.min(Math.max(2.5 * woozy - 0.5, 0), 1);
    sc.lineWidth = 4.2;
    sc.lineCap = 'round';
    sc.lineJoin = 'round';
    sc.beginPath();
    for (let i = 0; i <= 24; i++) {
      const r = i / 12 - 1;
      const my = 2.7 * Math.sin(r * Math.PI * 1.6 + state.dizzyOrbit * Math.PI * 3);
      if (i === 0) sc.moveTo(r * 13 * woozy, my * woozy);
      else sc.lineTo(r * 13 * woozy, my * woozy);
    }
    sc.stroke();
    sc.restore();
  }

  // Pleased smile mouth (when patted!)
  if (state.pleased > 0.02 && !state.dizzyActive) {
    sc.save();
    sc.globalAlpha = state.pleased;
    sc.translate(SMILE_CENTER[0], SMILE_CENTER[1]);
    const s = 0.5 + 0.5 * easeInOutCubic(state.pleased);
    sc.scale(s, s);
    sc.translate(-SMILE_CENTER[0], -SMILE_CENTER[1]);
    fillP(getPath(SMILE_MOUTH_D));
    sc.restore();
  }

  // Blink envelope (`shut: 0.125, hold: 0.04, open: 0.445`)
  let blinkShut = 0;
  const bAge = now - state.blinkStart;
  if (bAge >= 0 && bAge < 0.61) {
    if (bAge < 0.125) blinkShut = Math.pow(bAge / 0.125, 3);
    else if (bAge < 0.165) blinkShut = 1;
    else blinkShut = 1 - easeInOutCubic((bAge - 0.165) / 0.445);
  }

  // Exact verbatim eyes (`eyes.place: { x: 1, y: 0, rightY: -3, spacing: 0.2, size: 0.94, iris: 1.04, angle: -0.5 }`)
  const nearBlend = easeInOutCubic(Math.min(1, Math.max(0, state.near)));
  const idleWeight = 1 - nearBlend;
  const idleBob = Math.cos((now / 5.8) * Math.PI * 2) * 0.23 * 6;
  const lookDx = state.eyeX * 9 * nearBlend + state.idleGlanceX * 9 * idleWeight;
  const lookDy = state.eyeY * 6 * nearBlend + (state.idleGlanceY * 6 + idleBob) * idleWeight + blinkShut * 0.31 * 6;
  const shiftX = lookDx * 0.11;
  const shiftY = lookDy * 0.11;
  const irisPath = getPath(IRIS_PATH_D);

  for (let eyeIdx = 0 as 0 | 1; eyeIdx < 2; eyeIdx = (eyeIdx + 1) as 0 | 1) {
    const [px, py] = EYE_PIVOTS[eyeIdx];
    const uSign = eyeIdx === 0 ? -1 : 1;

    if (swirlScale > 0.01) {
      sc.save();
      sc.translate(px + 1, py - 1);
      sc.scale(-uSign, swirlScale);
      sc.rotate(-state.dizzySwirl * Math.PI * 2);
      sc.lineWidth = 4.4;
      sc.lineCap = 'round';
      sc.lineJoin = 'round';
      sc.stroke(SPIRAL_PATH);
      sc.restore();
      continue;
    }

    const shutVal = Math.max(blinkShut, state.pleased, eyeIdx === 1 ? 1 - state.rightEyeOpen : 0);
    const lidRaise = (-lookDy / 6) * 4;
    const { lash, opening } = getEyePaths(eyeIdx, shutVal, lidRaise, state.pleased);

    sc.save();
    sc.translate(shiftX, shiftY);
    sc.translate(1 + (uSign * 0.2) / 2, eyeIdx === 1 ? -3 : 0);
    sc.translate(px, py);
    sc.rotate((-uSign * -0.5 * Math.PI) / 180);
    sc.scale(0.94, 0.94);
    sc.translate(-px, -py);

    sc.save();
    if (eyeIdx === 0) {
      sc.translate(EYE_MIRROR_CENTER.x, EYE_MIRROR_CENTER.y);
      sc.scale(-1, 1);
    }
    sc.clip(opening);
    if (eyeIdx === 0) {
      sc.scale(-1, 1);
      sc.translate(-EYE_MIRROR_CENTER.x, -EYE_MIRROR_CENTER.y);
    }
    sc.translate(EYE_REST_CENTERS[eyeIdx][0] + lookDx - shiftX, EYE_REST_CENTERS[eyeIdx][1] + lookDy - shiftY);
    sc.scale(1.04, 1.04);
    fillP(irisPath, true);
    sc.restore();

    if (eyeIdx === 0) {
      sc.translate(EYE_MIRROR_CENTER.x, EYE_MIRROR_CENTER.y);
      sc.scale(-1, 1);
    }
    fillP(lash);
    sc.restore();
  }

  // Orbiting stars IN FRONT of head
  if (starsAlpha > 0.01) drawDizzyOrbitStars(sc, starsAlpha, state.dizzyOrbit, true);
  sc.restore();

  // 2. Verbatim Carved Inset Shadow (`s` in `01e_apply_depth.txt`: angle 90°, distance 19, softness 16, opacity 0.17, #000000)!
  //    Computed on 1/4-res scratch canvas (16× less blur work, identical soft shadow when scaled back up!)
  const pxScale = innerW / 831;
  const distY = (19 * pxScale) / SHADOW_DOWNSCALE;
  const blurPx = (16 * pxScale) / SHADOW_DOWNSCALE;

  shc.save();
  shc.setTransform(1, 0, 0, 1, 0, 0);
  shc.globalCompositeOperation = 'source-over';
  shc.clearRect(0, 0, sw, sh);
  shc.fillStyle = '#000000';
  shc.fillRect(0, 0, sw, sh);
  shc.globalCompositeOperation = 'destination-out';
  shc.filter = `blur(${blurPx.toFixed(2)}px)`;
  shc.drawImage(shapeScratch, 0, distY, sw, sh);
  shc.filter = 'none';
  shc.globalCompositeOperation = 'destination-in';
  shc.drawImage(shapeScratch, 0, 0, sw, sh);
  shc.restore();

  // 3. Composite `#B0B0B0` mascot + exact `0.17` carved inset shadow cleanly onto target texture!
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(shapeScratch!, 0, 0);
  ctx.globalAlpha = 0.17;
  ctx.drawImage(shadowScratch!, 0, 0, w, h);
  ctx.restore();
}

/** Clean minimalist geometric emblem for Blank Template Mode (`Shift+T`) with matching carved inset relief */
export function drawMinimalTemplateMascot(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const cx = w * 0.5;
  const cy = h * 0.56;
  const r = Math.min(w, h) * 0.24;

  ctx.fillStyle = '#B0B0B0';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#B0B0B0';
  ctx.beginPath();
  ctx.arc(cx, cy - r * 1.18, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
