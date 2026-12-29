/**
 * 1:1 Verbatim port of teki.gg's Lisse continuous-curvature squircle path generator (module 11133).
 * Used for the WebGL cylinder gallery 9-slice corner mask (`radius: 24, smoothing: 0.6`) and contained icon mask.
 */

function degToRad(deg: number) {
  return (deg * Math.PI) / 180;
}

function fmt(val: number): string {
  const scaled = 1e4 * val;
  const rounded = Math.round(scaled);
  const diff = scaled - rounded;
  if (diff > 0.4999999 || diff < -0.4999999 || !Number.isSafeInteger(rounded)) return val.toFixed(4);
  const neg = val < 0;
  const abs = neg ? -rounded : rounded;
  const frac = abs % 1e4;
  return (neg ? '-' : '') + (abs - frac) / 1e4 + '.' + (frac < 10 ? '000' : frac < 100 ? '00' : frac < 1000 ? '0' : '') + frac;
}

function negStr(val: number, s: string): string {
  if (val === 0 || Number.isNaN(val)) return s;
  return s.charCodeAt(0) === 45 ? s.slice(1) : '-' + s;
}

function squircleCornerParams(cornerRadius: number, smoothing: number, budget: number) {
  if (cornerRadius <= 0) {
    return { a: 0, b: 0, c: 0, d: 0, p: 0, arcSectionLength: 0, cornerRadius: 0 };
  }
  let s = smoothing;
  let p = (1 + s) * cornerRadius;
  const angleTheta = 90 * (1 - s);
  const arcSectionLength = Math.sin(degToRad(angleTheta / 2)) * cornerRadius * Math.sqrt(2);
  const cPrime = cornerRadius * Math.tan(degToRad((90 - angleTheta) / 4));
  const angleBeta = 45 * s;
  const c = cPrime * Math.cos(degToRad(angleBeta));
  const d = c * Math.tan(degToRad(angleBeta));
  let b = (p - arcSectionLength - c - d) / 3;
  let a = 2 * b;
  if (p > budget) {
    const avail = budget - d - arcSectionLength - c;
    b = Math.min(b, avail - avail / 6);
    a = avail - b;
    p = Math.min(p, budget);
  }
  return { a, b, c, d, p, arcSectionLength, cornerRadius };
}

export function generateSquirclePath(width: number, height: number, { radius, smoothing = 0.6 }: { radius: number; smoothing?: number }): string {
  if (width <= 0 || height <= 0) return 'M 0 0 H 0 V 0 H 0 Z';
  if (radius <= 0) return `M 0 0 H ${width} V ${height} H 0 Z`;

  const budget = Math.min(width, height) / 2;
  const r = Math.min(radius, budget);
  const raw = squircleCornerParams(r, smoothing, budget);
  if (raw.cornerRadius <= 0) return `M 0 0 H ${width} V ${height} H 0 Z`;

  const ab = raw.a + raw.b;
  const abc = ab + raw.c;
  const bc = raw.b + raw.c;

  const l = {
    a: fmt(raw.a),
    an: negStr(raw.a, fmt(raw.a)),
    ab: fmt(ab),
    abn: negStr(ab, fmt(ab)),
    abc: fmt(abc),
    abcn: negStr(abc, fmt(abc)),
    c: fmt(raw.c),
    cn: negStr(raw.c, fmt(raw.c)),
    bc: fmt(bc),
    bcn: negStr(bc, fmt(bc)),
    d: fmt(raw.d),
    dn: negStr(raw.d, fmt(raw.d)),
    r: fmt(raw.cornerRadius),
    arc: fmt(raw.arcSectionLength),
    arcn: '-' + fmt(raw.arcSectionLength),
  };

  const pStr = fmt(raw.p);
  const tr = `c ${l.a} 0 ${l.ab} 0 ${l.abc} ${l.d} a ${l.r} ${l.r} 0 0 1 ${l.arc} ${l.arc} c ${l.d} ${l.c} ${l.d} ${l.bc} ${l.d} ${l.abc}`;
  const br = `c 0 ${l.a} 0 ${l.ab} ${l.dn} ${l.abc} a ${l.r} ${l.r} 0 0 1 ${l.arcn} ${l.arc} c ${l.cn} ${l.d} ${l.bcn} ${l.d} ${l.abcn} ${l.d}`;
  const bl = `c ${l.an} 0 ${l.abn} 0 ${l.abcn} ${l.dn} a ${l.r} ${l.r} 0 0 1 ${l.arcn} ${l.arcn} c ${l.dn} ${l.cn} ${l.dn} ${l.bcn} ${l.dn} ${l.abcn}`;
  const tl = `c 0 ${l.an} 0 ${l.abn} ${l.d} ${l.abcn} a ${l.r} ${l.r} 0 0 1 ${l.arc} ${l.arcn} c ${l.c} ${l.dn} ${l.bc} ${l.dn} ${l.abc} ${l.dn}`;

  return `M ${pStr} 0 L ${fmt(width - raw.p)} 0 ${tr} L ${fmt(width)} ${pStr} L ${fmt(width)} ${fmt(height - raw.p)} ${br} L ${fmt(width - raw.p)} ${fmt(height)} L ${pStr} ${fmt(height)} ${bl} L 0 ${fmt(height - raw.p)} L 0 ${pStr} ${tl} Z`;
}
