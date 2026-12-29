/**
 * 1:1 Verbatim Port of `teki.gg` `module 532` (`figureAt`) & `module 19580` (`drawFigure`) from `1hgx7fe7_wcp5.js`:
 * - Exact polar upper/lower limb interpolation, distinct near/far leg lengths, smoothstep vertical rise,
 *   exact knee cross-product selector, and exact `farArm` polar swing!
 * - Exact `19580` `drawFigure`: `lineCap = "butt"` on ALL limbs, `LIMB + 116 = 270` plate halo with 58px end
 *   extensions + 6-vertex miter bevel patch, head & briefcase `fill` FIRST then sharp `miter` 58px plate stroke SECOND!
 * - Matches `/signs/work-ahead-walker.svg` to the exact sub-pixel at `phase = 0` -> 0-jump static-to-walk transition!
 */

export const WALKER_VIEWBOX_W = 1213;
export const WALKER_VIEWBOX_H = 1547;
export const WALKER_HEAD = { x: 790.186, y: 191, radius: 162 };
export const WALKER_LIMB = 154;
export const WALKER_OUTLINE = 244;

export const WALKER_BRIEFCASE_PATH =
  'M487.64 837.244L445.731 925.831L520.378 961.146L389.633 1237.52L38.6152 1071.46L169.36 795.086L244.007 830.4L285.916 741.812L487.64 837.244ZM328.978 870.598L330.689 866.982L362.47 882.017L360.76 885.633L328.978 870.598Z';

type Pt2 = [number, number];

const FRONT_ARM_REST: [Pt2, Pt2, Pt2] = [
  [725.686, 413.5],
  [475.686, 586.5],
  [371.186, 813.5],
];
const NEAR_LEG_REST: [Pt2, Pt2, Pt2] = [
  [675.186, 813.5],
  [849.686, 1065.5],
  [993.686, 1415],
];
const FAR_LEG_REST: [Pt2, Pt2, Pt2] = [
  [677, 856.5],
  [611.5, 1179],
  [429.5, 1387.5],
];
const FAR_ARM_REST: [Pt2, Pt2, Pt2] = [
  [724, 455],
  [996.5, 706.5],
  [1138, 706.5],
];

interface Seg {
  angle: number;
  length: number;
}
interface LimbDef {
  root: Pt2;
  upper: Seg;
  lower: Seg;
}

const makeSeg = ([x0, y0]: Pt2, [x1, y1]: Pt2): Seg => ({
  angle: Math.atan2(y1 - y0, x1 - x0),
  length: Math.hypot(x1 - x0, y1 - y0),
});

const makeLimb = ([a, b, c]: [Pt2, Pt2, Pt2]): LimbDef => ({
  root: a,
  upper: makeSeg(a, b),
  lower: makeSeg(b, c),
});

const blendSeg = (a: Seg, b: Seg, t: number, extraAngle = 0): Seg => ({
  angle: a.angle + Math.atan2(Math.sin(b.angle - a.angle), Math.cos(b.angle - a.angle)) * t + extraAngle,
  length: a.length + (b.length - a.length) * t,
});

function evalLimb(from: LimbDef, to: LimbDef, t: number, lowerExtra: number, upperExtra = 0): [Pt2, Pt2, Pt2] {
  const up = blendSeg(from.upper, to.upper, t, upperExtra);
  const lo = blendSeg(from.lower, to.lower, t, lowerExtra + upperExtra);
  const [rx, ry] = from.root;
  const mid: Pt2 = [rx + Math.cos(up.angle) * up.length, ry + Math.sin(up.angle) * up.length];
  const end: Pt2 = [mid[0] + Math.cos(lo.angle) * lo.length, mid[1] + Math.sin(lo.angle) * lo.length];
  return [from.root, mid, end];
}

const GROUND_MAX_Y = Math.max(NEAR_LEG_REST[2][1], FAR_LEG_REST[2][1]); // 1415
const dist2 = ([x0, y0]: Pt2, [x1, y1]: Pt2) => Math.hypot(x1 - x0, y1 - y0);
const NEAR_THIGH = dist2(NEAR_LEG_REST[0], NEAR_LEG_REST[1]);
const NEAR_SHIN = dist2(NEAR_LEG_REST[1], NEAR_LEG_REST[2]);
const FAR_SCALE = (GROUND_MAX_Y - FAR_LEG_REST[0][1]) / (GROUND_MAX_Y - NEAR_LEG_REST[0][1]);
const NEAR_LEG_LEN = { thigh: NEAR_THIGH, shin: NEAR_SHIN };
const FAR_LEG_LEN = { thigh: NEAR_THIGH * FAR_SCALE, shin: NEAR_SHIN * FAR_SCALE };

const LIMB_FRONT_ARM = makeLimb(FRONT_ARM_REST);
const LIMB_NEAR_LEG = makeLimb(NEAR_LEG_REST);
const LIMB_FAR_ARM = makeLimb(FAR_ARM_REST);
const LIMB_FAR_LEG = makeLimb(FAR_LEG_REST);

function extendEnd([x0, y0]: Pt2, [x1, y1]: Pt2, extra: number): Pt2 {
  const d = Math.hypot(x1 - x0, y1 - y0) || 1;
  return [x1 + ((x1 - x0) / d) * extra, y1 + ((y1 - y0) / d) * extra];
}

function solveVerbatimLegIk(root: Pt2, target: Pt2, { thigh, shin }: { thigh: number; shin: number }): [Pt2, Pt2, Pt2] {
  const r = Math.min(Math.max(dist2(root, target), Math.abs(thigh - shin) + 0.001), thigh + shin - 0.001);
  const baseAng = Math.atan2(target[1] - root[1], target[0] - root[0]);
  const end: Pt2 = [root[0] + Math.cos(baseAng) * r, root[1] + Math.sin(baseAng) * r];
  const bend = Math.acos(Math.max(-1, Math.min(1, (thigh * thigh + r * r - shin * shin) / (2 * thigh * r))));
  const pt = (ang: number): Pt2 => [root[0] + Math.cos(ang) * thigh, root[1] + Math.sin(ang) * thigh];
  const u = pt(baseAng + bend);
  const d = pt(baseAng - bend);
  const cross = (p: Pt2) => (p[0] - root[0]) * (end[1] - root[1]) - (p[1] - root[1]) * (end[0] - root[0]);
  return [root, cross(u) > cross(d) ? u : d, end];
}

export interface WalkStyle {
  stride: number;
  armSwing: number;
  carry: number;
  lift: number;
}

export const DEFAULT_WALK_STYLE: WalkStyle = {
  stride: 1,
  armSwing: 0.58,
  carry: 31,
  lift: 100,
};

export interface WalkerPose {
  farArm: Pt2[];
  farLeg: Pt2[];
  body: Pt2[]; // [frontHand, frontElbow, shoulder, hip, nearKnee, nearFoot]
  outlineBody: Pt2[];
  outlineFarArm: Pt2[];
  outlineFarLeg: Pt2[];
  rise: number;
  briefcaseOffset: Pt2;
  headY: number;
}

/**
 * 1:1 Verbatim `module 532` `figureAt(phase, style)` from `1hgx7fe7_wcp5.js`!
 */
export function figureAt(phase: number, style: WalkStyle = DEFAULT_WALK_STYLE): WalkerPose {
  const a = 2 * Math.PI * phase;
  const u = (1 + Math.cos(a)) / 2;
  const d = (1 - u) * style.stride;
  const carryRad = -((1 - u) * style.carry * Math.PI) / 180;
  const M = Math.sin(a);

  const rawNear = evalLimb(LIMB_NEAR_LEG, LIMB_FAR_LEG, d, 0);
  const rawFar = evalLimb(LIMB_FAR_LEG, LIMB_NEAR_LEG, d, 0);

  const footTarget = ([, , end]: [Pt2, Pt2, Pt2], liftSign: number): Pt2 => [
    end[0],
    GROUND_MAX_Y - style.lift * Math.max(0, liftSign),
  ];

  const reachLimit = ({ thigh, shin }: { thigh: number; shin: number }, liftSign: number) => {
    const raw = Math.max(0, liftSign) / 0.2;
    const sm = raw <= 0 ? 0 : raw >= 1 ? 1 : raw * raw * (3 - 2 * raw);
    return (thigh + shin) * (0.99 + 0.01 * sm) - sm;
  };

  const hipRiseFor = ([hip, , foot]: [Pt2, Pt2, Pt2], tgt: Pt2, maxR: number) =>
    tgt[1] - Math.sqrt(Math.max(maxR * maxR - (foot[0] - hip[0]) ** 2, 0)) - hip[1];

  const rise = Math.max(
    hipRiseFor(rawNear, footTarget(rawNear, -M), reachLimit(NEAR_LEG_LEN, -M)),
    hipRiseFor(rawFar, footTarget(rawFar, M), reachLimit(FAR_LEG_LEN, M))
  );

  const shiftY = (p: Pt2): Pt2 => [p[0], p[1] + rise];

  const nearArm = evalLimb(LIMB_FRONT_ARM, LIMB_FRONT_ARM, 0, 0, carryRad).map(shiftY) as [Pt2, Pt2, Pt2];
  const nearLeg = solveVerbatimLegIk(shiftY(rawNear[0]), footTarget(rawNear, -M), NEAR_LEG_LEN);

  const farArm = evalLimb(LIMB_FAR_ARM, LIMB_FRONT_ARM, (1 - u) * style.armSwing, 0).map(shiftY) as [Pt2, Pt2, Pt2];
  const farLeg = solveVerbatimLegIk(shiftY(rawFar[0]), footTarget(rawFar, M), FAR_LEG_LEN);

  const [O, B, R] = nearArm;
  const [F, D, C] = nearLeg;
  const body: Pt2[] = [R, B, O, F, D, C];
  const outlineBody: Pt2[] = [extendEnd(B, R, 45), ...body.slice(1, -1), extendEnd(D, C, 45)];
  const outlineFarArm: Pt2[] = [farArm[0], farArm[1], extendEnd(farArm[1], farArm[2], 45)];
  const outlineFarLeg: Pt2[] = [farLeg[0], farLeg[1], extendEnd(farLeg[1], farLeg[2], 45)];

  return {
    farArm,
    farLeg,
    body,
    outlineBody,
    outlineFarArm,
    outlineFarLeg,
    rise,
    briefcaseOffset: [R[0] - FRONT_ARM_REST[2][0], R[1] - FRONT_ARM_REST[2][1]],
    headY: WALKER_HEAD.y + rise,
  };
}

export function pointsToSvgPath(pts: Pt2[]): string {
  return pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
}

let cachedBriefcasePath2D: Path2D | null = null;

function traceExtendedPolyline(ctx: CanvasRenderingContext2D, pts: Pt2[], startExt = 0, endExt = 0) {
  ctx.beginPath();
  if (pts.length < 2) return;
  if (startExt > 0) {
    const p = extendEnd(pts[1], pts[0], startExt);
    ctx.moveTo(p[0], p[1]);
  } else {
    ctx.moveTo(pts[0][0], pts[0][1]);
  }
  for (let i = 1; i < pts.length - 1; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  if (endExt > 0) {
    const p = extendEnd(pts[pts.length - 2], pts[pts.length - 1], endExt);
    ctx.lineTo(p[0], p[1]);
  } else {
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
  }
}

/** Verbatim `19580` sharp-corner miter bevel fill patch (`1 / f > 2.09574`) */
function fillSharpMiterCaps(ctx: CanvasRenderingContext2D, pts: Pt2[], halfLimb: number) {
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const l0 = Math.hypot(prev[0] - curr[0], prev[1] - curr[1]);
    const l1 = Math.hypot(next[0] - curr[0], next[1] - curr[1]);
    if (l0 < 1e-6 || l1 < 1e-6) continue;
    const c = (prev[0] - curr[0]) / l0;
    const u = (prev[1] - curr[1]) / l0;
    const d = (next[0] - curr[0]) / l1;
    const h = (next[1] - curr[1]) / l1;
    const f = Math.hypot(c - d, u - h) / 2;
    if (f < 1e-6 || 1 / f <= 2.09574) continue;
    const g = c + d;
    const p = u + h;
    const m = Math.hypot(g, p);
    if (m < 1e-6) continue;
    const wx = -g / m;
    const wy = -p / m;
    const k = m / 2;
    let sx = -u;
    let sy = c;
    if (sx * wx + sy * wy < 0) {
      sx = -sx;
      sy = -sy;
    }
    let ex = -h;
    let ey = d;
    if (ex * wx + ey * wy < 0) {
      ex = -ex;
      ey = -ey;
    }
    const vx = curr[0] + halfLimb * sx;
    const vy = curr[1] + halfLimb * sy;
    const qx = curr[0] + halfLimb * ex;
    const qy = curr[1] + halfLimb * ey;
    const P = (58 * (1 - f)) / k;
    const Wx = vx + 58 * sx - P * c;
    const Wy = vy + 58 * sy - P * u;
    const Ox = qx + 58 * ex - P * d;
    const Oy = qy + 58 * ey - P * h;

    ctx.beginPath();
    ctx.moveTo(vx, vy);
    ctx.lineTo(vx + 58 * sx, vy + 58 * sy);
    ctx.lineTo(Wx, Wy);
    ctx.lineTo(Ox, Oy);
    ctx.lineTo(qx + 58 * ex, qy + 58 * ey);
    ctx.lineTo(qx, qy);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * 1:1 Verbatim `module 19580` (`drawFigure`) Canvas2D renderer!
 * Pass `outlineColor = null` to draw ONLY the dark `#2E2E2E` ink silhouette (for clean `#C27F00` depth shadows!).
 */
export function drawWalkerOnCanvas(
  ctx: CanvasRenderingContext2D,
  pose: WalkerPose,
  inkColor: string | null,
  outlineColor: string | null,
  opts?: { briefcase?: boolean; body?: boolean; inkShadow?: { color: string; dx: number; dy: number } }
) {
  const showBody = opts?.body ?? true;
  const showBag = opts?.briefcase ?? true;
  const inkShadow = opts?.inkShadow;
  const haloWidth = WALKER_LIMB + 116; // 270 (exact 19580!)

  const drawLimb = (pts: Pt2[], join: CanvasLineJoin, startExt: number, endExt: number) => {
    ctx.lineCap = 'butt';
    ctx.lineJoin = join;
    ctx.miterLimit = 2.09574;
    if (outlineColor) {
      traceExtendedPolyline(ctx, pts, startExt, endExt);
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = haloWidth;
      ctx.stroke();
      if (join === 'miter') {
        ctx.fillStyle = outlineColor;
        fillSharpMiterCaps(ctx, pts, WALKER_LIMB / 2);
      }
    }
    if (inkShadow && inkColor) {
      ctx.save();
      ctx.translate(inkShadow.dx, inkShadow.dy);
      traceExtendedPolyline(ctx, pts, 0, 0);
      ctx.strokeStyle = inkShadow.color;
      ctx.lineWidth = WALKER_LIMB;
      ctx.stroke();
      ctx.restore();
    }
    if (inkColor) {
      traceExtendedPolyline(ctx, pts, 0, 0);
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = WALKER_LIMB;
      ctx.stroke();
    }
  };

  if (showBody) {
    // 1. Far leg, 2. Far arm, 3. Body chain (exact 19580 order & butt caps!)
    drawLimb(pose.farLeg, 'round', 0, 58);
    drawLimb(pose.farArm, 'round', 0, 58);
    drawLimb(pose.body, 'miter', 58, 58);

    // 4. Head (fill FIRST, then 58px miter plate stroke!)
    ctx.beginPath();
    ctx.arc(WALKER_HEAD.x, pose.headY, WALKER_HEAD.radius, 0, Math.PI * 2);
    if (inkColor) {
      ctx.fillStyle = inkColor;
      ctx.fill();
    }
    if (outlineColor) {
      ctx.lineJoin = 'miter';
      ctx.miterLimit = 4;
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 58;
      ctx.stroke();
    }
  }

  // 5. Briefcase (fill `evenodd` FIRST, then 58px sharp `miter` plate stroke SECOND — exact 19580!)
  if (showBag) {
    if (!cachedBriefcasePath2D && typeof Path2D !== 'undefined') {
      cachedBriefcasePath2D = new Path2D(WALKER_BRIEFCASE_PATH);
    }
    if (cachedBriefcasePath2D) {
      ctx.save();
      ctx.translate(pose.briefcaseOffset[0], pose.briefcaseOffset[1]);
      if (inkColor) {
        ctx.fillStyle = inkColor;
        ctx.fill(cachedBriefcasePath2D, 'evenodd');
      }
      if (outlineColor) {
        ctx.lineJoin = 'miter';
        ctx.miterLimit = 4;
        ctx.strokeStyle = outlineColor;
        ctx.lineWidth = 58;
        ctx.stroke(cachedBriefcasePath2D);
      }
      ctx.restore();
    }
  }
}
