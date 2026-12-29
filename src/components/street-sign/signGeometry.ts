import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cssColor, DisplayP3ColorSpace, getP3Context2D } from '../../lib/displayP3';

const SMOOTH_ANGLE = THREE.MathUtils.degToRad(50);

/** Verbatim `im(radius, bulge)` spherical cap parameters (`3d_visor_ip.js`) */
export function lensCapParams(radius: number, bulge: number) {
  const height = radius * Math.max(bulge, 0.02);
  const sphere = (radius * radius + height * height) / (2 * height);
  return { height, sphere };
}

/** Verbatim `ig` convex spherical lens dome (`48×16` segments for lamps, `14×7` for screws) */
export function makeConvexLensDome(radius: number, bulge = 0.57, segsW = 48, segsH = 16) {
  const { height, sphere } = lensCapParams(radius, bulge);
  const phiLen = Math.asin(Math.min(1, radius / sphere));
  const geo = new THREE.SphereGeometry(sphere, segsW, segsH, 0, Math.PI * 2, 0, phiLen);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, height - sphere);
  return geo;
}

/** Verbatim `3d_visor_ip.js` exact spherical-cap glint normal (`im(w, bulge)`!) */
export function computeLensGlintNormal(radius: number, bulge: number, gx = 0.44, gy = 0.5): THREE.Vector3 {
  const { sphere } = lensCapParams(radius, bulge);
  const mag = Math.hypot(gx, gy);
  const scale = (mag > 0.98 ? 0.98 / mag : 1) * radius;
  const x = gx * scale;
  const y = gy * scale;
  const z = Math.sqrt(Math.max(1e-6, sphere * sphere - x * x - y * y));
  return new THREE.Vector3(x, y, z).normalize();
}

/**
 * 1:1 Verbatim Port of `teki.gg` Thin `0.01` Traffic-Light Visor (`ip` in `3d_visor_ip.js` + `extrudeReshaped` in `0g8jsu-g_f_-q.js`):
 * - `rInner = 1.02 * R`, `rOuter = rInner + 0.01 * R` (`thickness = 0.01` — 5.5× sleeker than old 0.055 shell!)
 * - `coverage = 206°`, `length = 0.97 * R`, `roundness = 0.72`
 * - 96-segment outer/inner arc + 11-segment rounded semicircular tips at both ends (`g()`)
 * - 6-segment 3D bevel (`bevelSize = 0.9 * roundness * min(thickness * R / 2, length / 2)`)
 * - Smooth radial Z-taper `0.2 + 0.8 * sqrt(1 - (1 - t/u)²)` + welded `outlineOffset` via `toCreasedNormals(PI)`!
 * - Positioned with back flush at `z = 0`, front extending to `z = +length`!
 */
export function makeTaperedVisor(
  lensRadius: number,
  coverageDeg = 206,
  lengthFactor = 0.97,
  thicknessFactor = 0.01,
  roundness = 0.72
): THREE.BufferGeometry {
  const R = 1000; // Work in crisp pixel-like scale, then scale by `lensRadius / R` at end!
  const upp = lensRadius / R;
  const fullLen = lengthFactor * lensRadius;
  const thickW = thicknessFactor * lensRadius;
  const roundW = 0.9 * roundness * Math.min(thickW * 0.5, fullLen * 0.5);
  const h = roundW / upp;

  const rInner = 1.02 * R;
  const rOuter = rInner + R * thicknessFactor;
  const rMid = (rInner + rOuter) * 0.5;
  const rHalf = (rOuter - rInner) * 0.5;
  const halfCov = THREE.MathUtils.degToRad(Math.min(coverageDeg, 359)) * 0.5;
  const a0 = -Math.PI * 0.5 - halfCov;
  const a1 = -Math.PI * 0.5 + halfCov;
  const arcAngles = Array.from({ length: 97 }, (_, k) => a0 + ((a1 - a0) * k) / 96);
  const ptAt = (rad: number) => (ang: number) => new THREE.Vector2(Math.cos(ang) * rad, Math.sin(ang) * rad);

  const endCap = (ang: number, tanSign: number, flipDir: boolean) => {
    const radial = new THREE.Vector2(Math.cos(ang), Math.sin(ang));
    const tangent = new THREE.Vector2(-Math.sin(ang), Math.cos(ang)).multiplyScalar(tanSign);
    const center = ptAt(rMid)(ang);
    return Array.from({ length: 11 }, (_, k) => {
      const phi = (Math.PI * (k + 1)) / 12;
      const radOff = Math.cos(phi) * rHalf * (flipDir ? 1 : -1);
      return center
        .clone()
        .addScaledVector(radial, radOff)
        .addScaledVector(tangent, Math.sin(phi) * rHalf * roundness);
    });
  };

  const shape = new THREE.Shape([
    ...arcAngles.map(ptAt(rOuter)),
    ...(roundness > 0 ? endCap(a1, 1, true) : []),
    ...[...arcAngles].reverse().map(ptAt(rInner)),
    ...(roundness > 0 ? endCap(a0, -1, false) : []),
  ]);

  const depthUnits = fullLen / upp;
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, depthUnits - 2 * h),
    curveSegments: 16,
    bevelEnabled: h > 0,
    bevelSize: h,
    bevelThickness: h,
    bevelOffset: -h,
    bevelSegments: h > 0 ? 6 : 1,
  });
  raw.deleteAttribute('uv');
  raw.deleteAttribute('normal');
  raw.rotateX(Math.PI);
  raw.translate(0, 0, -h);

  // Verbatim `ip` radial Z-taper reshape (in local space where back is z = -depthUnits, front is z = 0)
  const taperSpan = 0.5 * halfCov * roundness;
  const pos = raw.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (taperSpan > 0) {
      const edgeAngle = Math.max(0, halfCov - Math.abs(Math.atan2(v.x, v.y)));
      if (edgeAngle < taperSpan) {
        const ratio = 0.2 + 0.8 * Math.sqrt(Math.max(0, 1 - Math.pow(1 - edgeAngle / taperSpan, 2)));
        v.z = (v.z + depthUnits) * ratio - depthUnits;
      }
    }
    // Shift forward by +depthUnits so back rim sits at z = 0 and front lip projects to z = +depthUnits!
    pos.setXYZ(i, v.x, v.y, v.z + depthUnits);
  }

  // Welded smooth `outlineOffset` via `toCreasedNormals(PI)`, solid normals via `toCreasedNormals(50°)`
  const offsetTmp = new THREE.BufferGeometry();
  offsetTmp.setAttribute('position', pos.clone());
  const smooth = toCreasedNormals(offsetTmp, Math.PI);
  offsetTmp.dispose();
  const creased = toCreasedNormals(raw, SMOOTH_ANGLE);
  raw.dispose();
  creased.setAttribute('outlineOffset', smooth.getAttribute('normal').clone());
  smooth.dispose();
  creased.scale(upp, upp, upp);
  return creased;
}

/** Verbatim `rH` smooth-cornered `LatheGeometry` collar (`48` radial × `8`-seg top/bottom fillets!) */
export function makeRoundedCollarGeo(radius: number, height: number, smoothing = 0.24): THREE.BufferGeometry {
  const fillet = Math.min(radius, height * 0.5) * Math.max(smoothing, 0.02);
  const halfH = height * 0.5;
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -halfH)];
  for (const [cy, a0] of [
    [-halfH + fillet, -Math.PI * 0.5],
    [halfH - fillet, 0],
  ] as const) {
    for (let i = 0; i <= 8; i++) {
      const a = a0 + (i / 8) * (Math.PI * 0.5);
      pts.push(new THREE.Vector2(radius - fillet + Math.cos(a) * fillet, cy + Math.sin(a) * fillet));
    }
  }
  pts.push(new THREE.Vector2(0, halfH));
  return new THREE.LatheGeometry(pts, 48);
}

/** Verbatim `r$` `CapsuleGeometry` arm / hanger rod (`8` cap segs × `24` radial segs!) */
export function makeCapsuleArmGeo(radius: number, length: number): THREE.BufferGeometry {
  return new THREE.CapsuleGeometry(radius, Math.max(0.001, length), 8, 24);
}

/** Exact verbatim `r1` U-shaped rounded-corner traffic-light bracket pipe (`160` tubular × `24` radial!) */
export function makeStatusBracketGeo(length: number, span: number, radius: number, bend: number) {
  const s = Math.sign(length) || 1;
  const o = Math.min(Math.max(bend, 1.5 * radius), 0.99 * Math.min(Math.abs(length), span * 0.5));
  const l = length - s * o;
  const path = new THREE.CurvePath<THREE.Vector3>();
  path.add(new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(l, 0, 0)));
  path.add(new THREE.QuadraticBezierCurve3(new THREE.Vector3(l, 0, 0), new THREE.Vector3(length, 0, 0), new THREE.Vector3(length, -o, 0)));
  path.add(new THREE.LineCurve3(new THREE.Vector3(length, -o, 0), new THREE.Vector3(length, -span + o, 0)));
  path.add(new THREE.QuadraticBezierCurve3(new THREE.Vector3(length, -span + o, 0), new THREE.Vector3(length, -span, 0), new THREE.Vector3(l, -span, 0)));
  path.add(new THREE.LineCurve3(new THREE.Vector3(l, -span, 0), new THREE.Vector3(0, -span, 0)));
  return new THREE.TubeGeometry(path, 160, radius, 24, false);
}

/** Exact verbatim `ix` cable socket LatheGeometry */
export function makeCableSocketGeo() {
  return new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.016, -0.058),
      new THREE.Vector2(0.032, -0.058),
      new THREE.Vector2(0.039, -0.05),
      new THREE.Vector2(0.039, 0.016),
    ],
    16
  );
}

/** High-res Display-P3 `#904CFB` traffic module face (`status` has `faceStroke: false`, white outline comes from 3D `extrudeHull`!) */
export function createTrafficModuleFaceTex(maxAniso: number) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = getP3Context2D(c);
  ctx.fillStyle = cssColor('#904CFB');
  ctx.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = DisplayP3ColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** High-res Display-P3 `#904CFB` status housing plate front face */
export function createTrafficBaseFaceTex(maxAniso: number) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const ctx = getP3Context2D(c);
  ctx.fillStyle = cssColor('#904CFB');
  ctx.fillRect(0, 0, 512, 1024);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = DisplayP3ColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

export function cubicBezier(p1x: number, p1y: number, p2x: number, p2y: number, t: number) {
  const x = Math.max(0, Math.min(1, t));
  let u = x;
  for (let i = 0; i < 6; i++) {
    const xu = 3 * (1 - u) * (1 - u) * u * p1x + 3 * (1 - u) * u * u * p2x + u * u * u;
    const dxu = 3 * (1 - u) * (1 - u) * p1x + 6 * (1 - u) * u * (p2x - p1x) + 3 * u * u * (1 - p2x);
    if (Math.abs(dxu) < 1e-5) break;
    u = Math.max(0, Math.min(1, u - (xu - x) / dxu));
  }
  return 3 * (1 - u) * (1 - u) * u * p1y + 3 * (1 - u) * u * u * p2y + u * u * u;
}

export function expApproach(tau: number, dt: number) {
  return tau > 0 ? 1 - Math.exp(-(4.6 * dt) / tau) : 1;
}

/**
 * 1:1 Verbatim Port of teki.gg's CAD Blueprint Wireframe Generator (`ss` in `3_ifbp_bopq9q.js`)
 */
export function buildBlueprintWireGeometry(geo: THREE.BufferGeometry, spacingDeg = 20): THREE.BufferGeometry {
  let coords: Float32Array;
  if (geo instanceof THREE.TubeGeometry) {
    const rad = THREE.MathUtils.degToRad(Math.max(spacingDeg, 0.5));
    const { tubularSegments, radialSegments } = geo.parameters;
    const pos = geo.getAttribute('position');
    const idxAt = (t: number, r: number) => t * (radialSegments + 1) + r;
    const lines: number[] = [];
    const pushSeg = (a: number, b: number) => {
      lines.push(pos.getX(a), pos.getY(a), pos.getZ(a), pos.getX(b), pos.getY(b), pos.getZ(b));
    };
    for (let r = 0; r < radialSegments; r++) {
      for (let t = 0; t < tubularSegments; t++) pushSeg(idxAt(t, r), idxAt(t + 1, r));
    }
    const bends = Array.from({ length: tubularSegments }, (_, k) => geo.tangents[k].angleTo(geo.tangents[k + 1]));
    const isBending = (k: number) => (bends[k] ?? 0) > 1e-4;
    let acc = 0;
    for (let t = 0; t <= tubularSegments; t++) {
      acc += bends[t - 1] ?? 0;
      const isCap = t === 0 || t === tubularSegments;
      const trans = isBending(t - 1) !== isBending(t);
      if (isCap || trans || acc >= rad) {
        acc = 0;
        for (let r = 0; r < radialSegments; r++) pushSeg(idxAt(t, r), idxAt(t, r + 1));
      }
    }
    coords = new Float32Array(lines);
  } else if (geo instanceof THREE.SphereGeometry) {
    const { widthSegments, heightSegments } = geo.parameters;
    const pos = geo.getAttribute('position');
    const idxAt = (y: number, x: number) => y * (widthSegments + 1) + x;
    const lines: number[] = [];
    const pushSeg = (a: number, b: number) => {
      lines.push(pos.getX(a), pos.getY(a), pos.getZ(a), pos.getX(b), pos.getY(b), pos.getZ(b));
    };
    const latCount = Math.max(1, Math.round(90 / Math.max(spacingDeg, 0.5)));
    const latRows = new Set(Array.from({ length: latCount }, (_, k) => Math.round(((k + 1) * heightSegments) / latCount)));
    for (const row of latRows) {
      for (let x = 0; x < widthSegments; x++) pushSeg(idxAt(row, x), idxAt(row, x + 1));
    }
    const lonStep = Math.max(1, Math.round(spacingDeg / (360 / widthSegments)));
    for (let x = 0; x < widthSegments; x += lonStep) {
      for (let y = 0; y < heightSegments; y++) pushSeg(idxAt(y, x), idxAt(y + 1, x));
    }
    coords = new Float32Array(lines);
  } else {
    const rad = THREE.MathUtils.degToRad(Math.max(spacingDeg, 0.5));
    const pos = geo.getAttribute('position');
    const index = geo.getIndex();
    const vCount = pos.count;
    const triCount = ((index ? index.count : vCount) / 3) | 0;
    const welded = new Int32Array(vCount);
    const vMap = new Map<string, number>();
    const ux: number[] = [];
    const uy: number[] = [];
    const uz: number[] = [];
    for (let i = 0; i < vCount; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const key = `${Math.round(1e4 * x) || 0},${Math.round(1e4 * y) || 0},${Math.round(1e4 * z) || 0}`;
      let id = vMap.get(key);
      if (id === undefined) {
        id = ux.length;
        vMap.set(key, id);
        ux.push(x);
        uy.push(y);
        uz.push(z);
      }
      welded[i] = id;
    }

    const stride = ux.length + 1;
    const eMap = new Map<number, number>();
    const ea: number[] = [];
    const eb: number[] = [];
    const ec: number[] = [];
    const n1x: number[] = [];
    const n1y: number[] = [];
    const n1z: number[] = [];
    const n2x: number[] = [];
    const n2y: number[] = [];
    const n2z: number[] = [];

    const addEdge = (a: number, b: number, nx: number, ny: number, nz: number) => {
      const key = (a < b ? a : b) * stride + (a < b ? b : a);
      const idx = eMap.get(key);
      if (idx === undefined) {
        eMap.set(key, ea.length);
        ea.push(a);
        eb.push(b);
        ec.push(1);
        n1x.push(nx);
        n1y.push(ny);
        n1z.push(nz);
        n2x.push(0);
        n2y.push(0);
        n2z.push(0);
      } else {
        if (ec[idx] === 1) {
          n2x[idx] = nx;
          n2y[idx] = ny;
          n2z[idx] = nz;
        }
        ec[idx]++;
      }
    };

    for (let t = 0; t < triCount; t++) {
      const b0 = 3 * t;
      const i0 = index ? index.getX(b0) : b0;
      const i1 = index ? index.getX(b0 + 1) : b0 + 1;
      const i2 = index ? index.getX(b0 + 2) : b0 + 2;
      const x0 = pos.getX(i0), y0 = pos.getY(i0), z0 = pos.getZ(i0);
      const x1 = pos.getX(i1), y1 = pos.getY(i1), z1 = pos.getZ(i1);
      const x2 = pos.getX(i2), y2 = pos.getY(i2), z2 = pos.getZ(i2);
      const vx = x2 - x1, vy = y2 - y1, vz = z2 - z1;
      const wx = x0 - x1, wy = y0 - y1, wz = z0 - z1;
      const cx = vy * wz - vz * wy;
      const cy = vz * wx - vx * wz;
      const cz = vx * wy - vy * wx;
      const len = Math.hypot(cx, cy, cz);
      if (len < 2e-8) continue;
      const inv = 1 / len;
      const nx = cx * inv, ny = cy * inv, nz = cz * inv;
      const w0 = welded[i0], w1 = welded[i1], w2 = welded[i2];
      addEdge(w0, w1, nx, ny, nz);
      addEdge(w1, w2, nx, ny, nz);
      addEdge(w2, w0, nx, ny, nz);
    }

    const lines: number[] = [];
    const invRad = 1 / rad;
    for (let i = 0; i < ea.length; i++) {
      let keep = false;
      if (ec[i] < 2) {
        keep = true;
      } else {
        const dot = Math.max(-1, Math.min(1, n1x[i] * n2x[i] + n1y[i] * n2y[i] + n1z[i] * n2z[i]));
        const ang = Math.acos(dot);
        keep =
          ang >= rad ||
          (ang > 0.001 &&
            (Math.round(Math.asin(Math.max(-1, Math.min(1, n1y[i]))) * invRad) !==
              Math.round(Math.asin(Math.max(-1, Math.min(1, n2y[i]))) * invRad) ||
              Math.round(Math.atan2(n1x[i], n1z[i]) * invRad) !== Math.round(Math.atan2(n2x[i], n2z[i]) * invRad)));
      }
      if (keep) {
        const a = ea[i];
        const b = eb[i];
        lines.push(ux[a], uy[a], uz[a], ux[b], uy[b], uz[b]);
      }
    }
    coords = new Float32Array(lines);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(coords, 3));
  return out;
}
