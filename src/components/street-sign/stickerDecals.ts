import * as THREE from 'three';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { DisplayP3ColorSpace } from '../../lib/displayP3';
import { pubUrl } from '../../lib/assetUrl';
import { createStickerMaterial, SharedIntroWindowUniforms, StickerPeelConfig, StickerPeelPhysical } from './celShaders';

/**
 * 1:1 Verbatim Port of teki.gg's `13740` Sticker Placement Table + `hV` Surface Projection + Geodesic UV Unfolding!
 * - Zero hand-guessed coordinates! Every single visible sticker shoots a ray from `(x, y, ±100)` along `(0, 0, ∓1)`
 *   onto the exact target 3D mesh (`pole`, `mascot`, `socials`, `workAhead`, `status`), wraps cleanly via `DecalGeometry`
 *   with geodesic UV unfolding across cylindrical surfaces, and attaches directly as a child of the hit mesh!
 * - Uses `tex.flipY = false` matching teki.gg's pre-baked `/stickers/baked/*.webp` textures!
 * - Runs exact `hP` wind schedule: sleeps 13 seconds (0 GPU wind overhead!), then blows ONE smooth 2s breeze gust!
 */

export interface ExactStickerSpec {
  id: string;
  back: boolean;
  outline: boolean;
  x: number;
  y: number;
  size: number;
  rotation: number;
  peel: StickerPeelConfig;
  hasPaper?: boolean;
}

// Exact verbatim 15 visible stickers from module `13740` (`0g8jsu-g_f_-q.js`)
export const EXACT_13740_STICKERS: ExactStickerSpec[] = [
  { id: 'sticker-01', back: false, outline: true, x: -0.14, y: 6.52, size: 0.39, rotation: -14, peel: { amount: 0, direction: 45, lift: 40, curl: 0.12 } },
  { id: 'sticker-02', back: true, outline: true, x: 0.11, y: 3.05, size: 0.43, rotation: 12, peel: { amount: 0, direction: 45, lift: 40, curl: 0.12 } },
  { id: 'sticker-06', back: true, outline: true, x: 0.08, y: 3.74, size: 0.48, rotation: 84, peel: { amount: 0, direction: 45, lift: 40, curl: 0.12 } },
  { id: 'sticker-07', back: false, outline: true, x: -1.89, y: 3.65, size: 0.28, rotation: 21, peel: { amount: 0, direction: 45, lift: 40, curl: 0.12 } },
  { id: 'sticker-08', back: false, outline: true, x: 1.43, y: 3.65, size: 0.2, rotation: -64, peel: { amount: 0, direction: 45, lift: 40, curl: 0.12 } },
  { id: 'sticker-09', back: false, outline: true, x: 0.86, y: 3.32, size: 0.19, rotation: -81, peel: { amount: 0, direction: 45, lift: 40, curl: 0.12 } },
  { id: 'sticker-12', back: false, outline: true, x: 0.07, y: 1.1, size: 0.92, rotation: 79, peel: { amount: 0, direction: 45, lift: 40, curl: 0.12 } },
  { id: 'sticker-14', back: false, outline: true, x: 0.41, y: 3.38, size: 0.29, rotation: -39, peel: { amount: 0, direction: 45, lift: 40, curl: 0.12 } },
  { id: 'sticker-15', back: false, outline: true, x: 0.12, y: 6.11, size: 0.47, rotation: 9, peel: { amount: 0.22, direction: 120, lift: 145, curl: 0.1 } },
  { id: 'sticker-16', back: false, outline: true, x: -0.02, y: 4.14, size: 0.54, rotation: 20, peel: { amount: 0, direction: 10, lift: 42, curl: 0.12 } },
  { id: 'sticker-17', back: false, outline: true, x: -0.38, y: 3.67, size: 0.41, rotation: -19, peel: { amount: 0.35, direction: -47, lift: 121, curl: 0.07 } },
  { id: 'sticker-18', back: false, outline: true, x: -0.13, y: 5.72, size: 0.69, rotation: -37, peel: { amount: 0.23, direction: -19, lift: 180, curl: 0.06 } },
  { id: 'sticker-19', back: false, outline: false, x: 0, y: 2.16, size: 1.46, rotation: 27, peel: { amount: 0, direction: 45, lift: 40, curl: 0.12 }, hasPaper: true },
  { id: 'sticker-20', back: false, outline: true, x: -0.09, y: 2.37, size: 0.38, rotation: 14, peel: { amount: 0.37, direction: 6, lift: 137, curl: 0.09 } },
  { id: 'sticker-21', back: false, outline: true, x: -0.08, y: 1.58, size: 0.39, rotation: -16, peel: { amount: 0.28, direction: 52, lift: 127, curl: 0.06 } },
];

/**
 * Exact geodesic UV unfolder ported verbatim from `hV` in `3_ifbp_bopq9q.js`:
 * Walks adjacent clipped triangles from the seed triangle closest to the ray hit point
 * so stickers wrap seamlessly around cylinders (like the pole!) without planar stretching!
 */
function unfoldGeodesicUVs(
  geo: THREE.BufferGeometry,
  hitPoint: THREE.Vector3,
  frameMatrix: THREE.Matrix4,
  width: number,
  height: number
) {
  const posAttr = geo.getAttribute('position');
  const o = posAttr.array as Float32Array;
  const n = posAttr.count;
  if (n < 3) return;

  // Weld coincident vertices (`1e-5`)
  const ids = new Int32Array(n);
  const map = new Map<string, number>();
  let found = 0;
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(o[3 * i] * 1e5)},${Math.round(o[3 * i + 1] * 1e5)},${Math.round(o[3 * i + 2] * 1e5)}`;
    let id = map.get(k);
    if (id === undefined) {
      id = found++;
      map.set(k, id);
    }
    ids[i] = id;
  }

  const triCount = Math.floor(n / 3);
  const edgeKey = (a: number, b: number) => (ids[a] < ids[b] ? `${ids[a]}_${ids[b]}` : `${ids[b]}_${ids[a]}`);
  const adj = new Map<string, number[]>();
  for (let t = 0; t < triCount; t++) {
    for (let e = 0; e < 3; e++) {
      const k = edgeKey(3 * t + e, 3 * t + ((e + 1) % 3));
      const list = adj.get(k);
      if (list) list.push(t);
      else adj.set(k, [t]);
    }
  }

  // Find seed triangle closest to hitPoint
  let seed = 0;
  let bestDist = Infinity;
  for (let t = 0; t < triCount; t++) {
    const r = 9 * t;
    const cx = (o[r] + o[r + 3] + o[r + 6]) / 3 - hitPoint.x;
    const cy = (o[r + 1] + o[r + 4] + o[r + 7]) / 3 - hitPoint.y;
    const cz = (o[r + 2] + o[r + 5] + o[r + 8]) / 3 - hitPoint.z;
    const d2 = cx * cx + cy * cy + cz * cz;
    if (d2 < bestDist) {
      bestDist = d2;
      seed = t;
    }
  }

  const m = new Float64Array(2 * n);
  const invFrame = frameMatrix.clone().invert();
  const tmpV = new THREE.Vector3();
  for (let v = 3 * seed; v < 3 * seed + 3; v++) {
    tmpV.fromArray(o, 3 * v).applyMatrix4(invFrame);
    m[2 * v] = tmpV.x;
    m[2 * v + 1] = tmpV.y;
  }

  const visited = new Uint8Array(triCount);
  visited[seed] = 1;
  const queue = [seed];

  for (let qi = 0; qi < queue.length; qi++) {
    const t = queue[qi];
    for (let e = 0; e < 3; e++) {
      const r = 3 * t + e;
      const i = 3 * t + ((e + 1) % 3);
      const a = 3 * t + ((e + 2) % 3);
      const neighbors = adj.get(edgeKey(r, i));
      if (!neighbors) continue;
      for (const nt of neighbors) {
        if (visited[nt]) continue;
        let vt = -1;
        let vn = -1;
        let vs = -1;
        for (let k = 3 * nt + 2; k >= 3 * nt; k--) {
          if (ids[k] === ids[r]) vt = k;
          if (ids[k] === ids[i]) vn = k;
        }
        for (let k = 3 * nt + 2; k >= 3 * nt; k--) {
          if (k !== vt && k !== vn) vs = k;
        }
        if (vt < 0 || vn < 0 || vs < 0) continue;

        const ux = o[3 * vt], uy = o[3 * vt + 1], uz = o[3 * vt + 2];
        let fx = o[3 * vn] - ux, fy = o[3 * vn + 1] - uy, fz = o[3 * vn + 2] - uz;
        const g = Math.sqrt(fx * fx + fy * fy + fz * fz);
        if (g === 0) continue;
        fx /= g; fy /= g; fz /= g;

        const vx = o[3 * vs] - ux, vy = o[3 * vs + 1] - uy, vz = o[3 * vs + 2] - uz;
        const M = vx * fx + vy * fy + vz * fz;
        const cx = vx - fx * M, cy = vy - fy * M, cz = vz - fz * M;
        const T = Math.sqrt(cx * cx + cy * cy + cz * cz);

        const A = m[2 * r], R = m[2 * r + 1];
        const E = m[2 * i], P = m[2 * i + 1];
        let F = E - A, L = P - R;
        const B = 1 / (Math.sqrt(F * F + L * L) || 1);
        F *= B; L *= B;

        const D = m[2 * a] - A;
        const zSign = F * (m[2 * a + 1] - R) - L * D >= 0 ? -1 : 1;

        m[2 * vt] = A;
        m[2 * vt + 1] = R;
        m[2 * vn] = E;
        m[2 * vn + 1] = P;
        m[2 * vs] = A + F * M - T * zSign * L;
        m[2 * vs + 1] = R + L * M + T * zSign * F;
        visited[nt] = 1;
        queue.push(nt);
      }
    }
  }

  const uvs = new Float32Array(2 * n);
  for (let i = 0; i < n; i++) {
    const ok = visited[Math.floor(i / 3)];
    uvs[2 * i] = ok ? m[2 * i] / width + 0.5 : -1;
    uvs[2 * i + 1] = ok ? m[2 * i + 1] / height + 0.5 : -1;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

export interface AttachedSticker {
  id: string;
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  groupKey: 'pole' | 'mascot' | 'socials' | 'work' | 'traffic';
}

async function loadTex(url: string, maxAniso: number): Promise<THREE.Texture | null> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    let source: ImageBitmap | HTMLImageElement;
    if (typeof createImageBitmap === 'function') {
      source = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } else {
      source = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = URL.createObjectURL(blob);
      });
    }
    const tex = new THREE.Texture(source);
    tex.flipY = false; // CRITICAL: teki.gg `/stickers/baked/*.webp` are baked with flipY=false!
    tex.colorSpace = DisplayP3ColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(4, maxAniso);
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

/**
 * Exact `hA`/`b` pixel-hull extent projection along `uDirection` in physical world units (`uSize`),
 * matching teki.gg's `hb` shader coordinates (`(vUv - 0.5) * uSize`).
 */
function measureStickerPeelExtent(
  source: ImageBitmap | HTMLImageElement | undefined,
  iw: number,
  ih: number,
  scale: number,
  directionDeg: number
): { minProj: number; maxProj: number } {
  const w = iw * scale;
  const h = ih * scale;
  const dirRad = THREE.MathUtils.degToRad(directionDeg);
  const nx = Math.cos(dirRad);
  const ny = Math.sin(dirRad);
  if (!source) {
    const half = 0.5 * (Math.abs(w * nx) + Math.abs(h * ny));
    return { minProj: -half, maxProj: half };
  }
  const sw = Math.min(128, iw);
  const sh = Math.max(1, Math.round((ih / Math.max(iw, 1)) * sw));
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    const half = 0.5 * (Math.abs(w * nx) + Math.abs(h * ny));
    return { minProj: -half, maxProj: half };
  }
  ctx.drawImage(source, 0, 0, sw, sh);
  const data = ctx.getImageData(0, 0, sw, sh).data;
  let minP = Infinity;
  let maxP = -Infinity;
  for (let y = 0; y < sh; y++) {
    const wy = ((y + 0.5) / sh - 0.5) * h;
    for (let x = 0; x < sw; x++) {
      if (data[(y * sw + x) * 4 + 3] < 24) continue;
      const wx = ((x + 0.5) / sw - 0.5) * w;
      const p = wx * nx + wy * ny;
      if (p < minP) minP = p;
      if (p > maxP) maxP = p;
    }
  }
  if (!Number.isFinite(minP)) {
    const half = 0.5 * (Math.abs(w * nx) + Math.abs(h * ny));
    return { minProj: -half, maxProj: half };
  }
  return { minProj: minP, maxProj: maxP };
}

/**
 * Attaches ALL 15 visible `13740` stickers via exact `hV` raycast + `DecalGeometry` + geodesic UV unfolding!
 */
export async function attachExact13740Stickers(
  root: THREE.Object3D,
  surfaceMeshes: { mesh: THREE.Mesh; groupKey: AttachedSticker['groupKey'] }[],
  maxAniso: number,
  sharedWindTime: { value: number },
  sharedWindStrength: { value: number },
  introWindows: SharedIntroWindowUniforms
): Promise<AttachedSticker[]> {
  const textures = await Promise.all(
    EXACT_13740_STICKERS.map((s) => loadTex(pubUrl(`/stickers/baked/${s.id}.webp`), maxAniso))
  );
  const paperTextures = await Promise.all(
    EXACT_13740_STICKERS.map((s) => (s.hasPaper ? loadTex(pubUrl(`/stickers/baked/${s.id}-paper.webp`), maxAniso) : Promise.resolve(null)))
  );

  // Temporarily zero root rotation so world-space raycasts align 1:1 with `13740` rest coordinates!
  const savedRootRot = root.rotation.clone();
  root.rotation.set(0, 0, 0);
  root.updateWorldMatrix(true, true);

  const meshList = surfaceMeshes.map((s) => s.mesh);
  const groupByMesh = new Map<THREE.Object3D, AttachedSticker['groupKey']>();
  for (const s of surfaceMeshes) groupByMesh.set(s.mesh, s.groupKey);

  const raycaster = new THREE.Raycaster();
  const helper = new THREE.Object3D();
  const rayOrig = new THREE.Vector3();
  const rayDir = new THREE.Vector3();
  const hitNormal = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const decalSize = new THREE.Vector3();
  const invTargetMat = new THREE.Matrix4();

  const attached: AttachedSticker[] = [];

  for (let idx = 0; idx < EXACT_13740_STICKERS.length; idx++) {
    const spec = EXACT_13740_STICKERS[idx];
    const tex = textures[idx];
    if (!tex) continue;

    const img = tex.image as (ImageBitmap | HTMLImageElement) | undefined;
    const iw = (img && 'naturalWidth' in img ? img.naturalWidth : img?.width) || 512;
    const ih = (img && 'naturalHeight' in img ? img.naturalHeight : img?.height) || 512;
    // Exact `hA` scaling: `o = size / 512`, `width = iw * o`, `height = ih * o`!
    const scale = spec.size / 512;
    const w = iw * scale;
    const h = ih * scale;

    const g = spec.back ? -1 : 1;
    rayOrig.set(spec.x, spec.y, 100 * g);
    rayDir.set(0, 0, -g);
    raycaster.set(rayOrig, rayDir);

    const hits = raycaster.intersectObjects(meshList, false);
    const hit = hits[0];
    if (!hit || !hit.face) continue;

    const targetMesh = hit.object as THREE.Mesh;
    const groupKey = groupByMesh.get(targetMesh) ?? 'pole';

    hitNormal.copy(hit.face.normal).transformDirection(targetMesh.matrixWorld).normalize();
    helper.position.copy(hit.point);
    helper.up.set(0, 1, 0);
    lookTarget.copy(hit.point).add(hitNormal);
    helper.lookAt(lookTarget);
    helper.rotateZ(THREE.MathUtils.degToRad(spec.rotation));
    helper.updateMatrix();

    // Projective box depth large enough to wrap curved pole cylinder cleanly
    const maxDim = Math.max(w, h);
    decalSize.set(w, h, groupKey === 'pole' ? Math.max(maxDim * 1.15, 0.55) : maxDim * 0.65);

    const decalGeo = new DecalGeometry(targetMesh, hit.point, helper.rotation, decalSize);
    if (decalGeo.attributes.position.count === 0) {
      decalGeo.dispose();
      continue;
    }

    // Exact geodesic UV unfolding (`hV`) so cylindrical pole stickers wrap cleanly without stretching!
    unfoldGeodesicUVs(decalGeo, hit.point, helper.matrix, w, h);

    // Move decal geometry into targetMesh's local space so it moves/rotates automatically with its parent sign/pole!
    invTargetMat.copy(targetMesh.matrixWorld).invert();
    decalGeo.applyMatrix4(invTargetMat);

    const extent =
      spec.peel.amount > 0
        ? measureStickerPeelExtent(img, iw, ih, scale, spec.peel.direction)
        : { minProj: -Math.max(w, h) * 0.5, maxProj: Math.max(w, h) * 0.5 };
    const phys: StickerPeelPhysical = {
      width: w,
      height: h,
      pixels: iw,
      minProj: extent.minProj,
      maxProj: extent.maxProj,
      rotationDeg: spec.rotation,
    };

    const mat = createStickerMaterial(tex, spec.peel, 2.39996 * idx, sharedWindTime, introWindows, phys, paperTextures[idx]);
    mat.uniforms.uStrength = sharedWindStrength; // Shared 13s-sleep / 2s-gust wind uniform!
    const decalMesh = new THREE.Mesh(decalGeo, mat);
    decalMesh.userData.sticker = true;
    decalMesh.userData.stickerId = spec.id;
    decalMesh.renderOrder = idx + 1;
    targetMesh.add(decalMesh);

    attached.push({ id: spec.id, mesh: decalMesh, material: mat, groupKey });
  }

  root.rotation.copy(savedRootRot);
  root.updateWorldMatrix(true, true);

  return attached;
}
