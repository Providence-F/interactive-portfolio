import { ProjectCardType } from '../../config/portfolio';

export function isAnimatedCard(card: ProjectCardType): boolean {
  if (card.type !== 'component') return false;
  return (
    card.variant === 'cyfrin-v3-hero' ||
    card.variant === 'kyodo-chat' ||
    card.variant === 'kyodo-spinner' ||
    card.variant === 'blank-interactive'
  );
}

export function drawProjectCardTexture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  card: ProjectCardType,
  time = 0
) {
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  if (card.type !== 'component') {
    ctx.fillStyle = '#F4F4F5';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    return;
  }

  const rrect = (x: number, y: number, rw: number, rh: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, rw, rh, r);
  };

  const v = card.variant;
  switch (v) {
    case 'cyfrin-v3-hero': {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#E4E4E7';
      ctx.lineWidth = 2;
      rrect(2, 2, w - 4, h - 4, 42);
      ctx.stroke();

      const words = ['finance', 'treasuries', 'networks'];
      const word = words[Math.floor(time / 2.2) % words.length];
      ctx.fillStyle = '#111111';
      ctx.font = '500 38px Inter, sans-serif';
      ctx.fillText('The Web3', 44, 88);
      ctx.fillStyle = '#A1A1AA';
      ctx.fillText('security', 238, 88);

      ctx.fillStyle = '#111111';
      ctx.fillText('and risk', 44, 134);
      ctx.fillStyle = '#A1A1AA';
      ctx.fillText('partner for', 198, 134);

      ctx.fillStyle = '#111111';
      ctx.fillText('on-chain', 44, 182);
      ctx.fillStyle = '#F4F4F5';
      rrect(210, 148, 224, 46, 10);
      ctx.fill();
      ctx.fillStyle = '#2563EB';
      rrect(226, 163, 16, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#111111';
      ctx.font = '600 34px Inter, sans-serif';
      ctx.fillText(word, 254, 182);

      ctx.fillStyle = '#8E8E93';
      ctx.font = '400 19px Inter, sans-serif';
      ctx.fillText('Audits, formal verification & risk advisory for institutions.', 44, 232);

      ctx.fillStyle = '#2563EB';
      rrect(44, 266, 194, 46, 23);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '500 18px Inter, sans-serif';
      ctx.fillText('Talk to an expert', 70, 295);

      ctx.strokeStyle = '#E4E4E7';
      ctx.lineWidth = 2;
      rrect(250, 266, 158, 46, 23);
      ctx.stroke();
      ctx.fillStyle = '#52525B';
      ctx.fillText('View services', 274, 295);

      ctx.strokeStyle = '#F4F4F5';
      ctx.beginPath();
      ctx.moveTo(44, 354);
      ctx.lineTo(w - 44, 354);
      ctx.stroke();
      [
        ['$100B+', 'Value secured'],
        ['6,500+', 'Vulnerabilities'],
        ['350+', 'Protocols'],
      ].forEach(([n, l], i) => {
        ctx.fillStyle = '#111111';
        ctx.font = '600 24px Inter, sans-serif';
        ctx.fillText(n, 44 + i * 220, 396);
        ctx.fillStyle = '#A1A1AA';
        ctx.font = '400 16px Inter, sans-serif';
        ctx.fillText(l, 44 + i * 220, 422);
      });
      break;
    }

    case 'cyfrin-v3-blue': {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      const grad = ctx.createLinearGradient(w * 0.48, 0, w, h);
      grad.addColorStop(0, '#2563EB');
      grad.addColorStop(1, '#1D4ED8');
      ctx.fillStyle = grad;
      ctx.fillRect(w * 0.48, 0, w * 0.52, h);

      ctx.fillStyle = '#111111';
      ctx.font = '600 24px Inter, sans-serif';
      ctx.fillText('Cyfrin', 40, 64);
      ctx.font = '500 28px Inter, sans-serif';
      ctx.fillText('The Web3 security', 40, 178);
      ctx.fillText('and risk partner for', 40, 216);
      ctx.fillText('on-chain treasuries', 40, 254);

      const cx = w * 0.74;
      const cy = h * 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 134, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, 134, 54, 0.25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, 54, 134, -0.2, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'kyodo-purple-icon': {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      const s = 376;
      const sx = (w - s) / 2;
      const sy = (h - s) / 2;
      const g = ctx.createLinearGradient(sx, sy, sx + s, sy + s);
      g.addColorStop(0, '#A855F7');
      g.addColorStop(1, '#7E22CE');
      ctx.fillStyle = g;
      rrect(sx, sy, s, s, 88);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 20;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(w * 0.27, h * 0.44);
      ctx.quadraticCurveTo(w * 0.25, h * 0.24, w * 0.45, h * 0.36);
      ctx.lineTo(w * 0.55, h * 0.36);
      ctx.quadraticCurveTo(w * 0.75, h * 0.24, w * 0.73, h * 0.44);
      ctx.quadraticCurveTo(w * 0.81, h * 0.74, w * 0.5, h * 0.74);
      ctx.quadraticCurveTo(w * 0.19, h * 0.74, w * 0.27, h * 0.44);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.41, h * 0.54, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.59, h * 0.54, 28, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'kyodo-red-icon': {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createLinearGradient(80, 60, w - 80, h - 60);
      g.addColorStop(0, '#FF2E54');
      g.addColorStop(1, '#FF6B00');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(w * 0.25, h * 0.44);
      ctx.lineTo(w * 0.2, h * 0.16);
      ctx.lineTo(w * 0.43, h * 0.32);
      ctx.lineTo(w * 0.57, h * 0.32);
      ctx.lineTo(w * 0.8, h * 0.16);
      ctx.lineTo(w * 0.75, h * 0.44);
      ctx.quadraticCurveTo(w * 0.82, h * 0.82, w * 0.5, h * 0.84);
      ctx.quadraticCurveTo(w * 0.18, h * 0.82, w * 0.25, h * 0.44);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(w * 0.4, h * 0.57, 28, 40, 0, 0, Math.PI * 2);
      ctx.ellipse(w * 0.6, h * 0.57, 28, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7F1D1D';
      ctx.beginPath();
      ctx.arc(w * 0.41, h * 0.59, 14, 0, Math.PI * 2);
      ctx.arc(w * 0.61, h * 0.59, 14, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'kyodo-labs': {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#5B0505');
      g.addColorStop(0.55, '#8B0C0C');
      g.addColorStop(1, '#290404');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const glow = ctx.createRadialGradient(w * 0.72, h * 0.52, 10, w * 0.72, h * 0.52, 220);
      glow.addColorStop(0, 'rgba(251,191,36,0.55)');
      glow.addColorStop(1, 'rgba(251,191,36,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 82px Inter, sans-serif';
      ctx.fillText('kyodo', 48, 286);
      ctx.fillText('labs', 48, 366);
      break;
    }

    case 'kyodo-chat': {
      ctx.fillStyle = '#131316';
      ctx.fillRect(0, 0, w, h);
      const activeRow = Math.floor(time / 1.4) % 3;
      const rows = [
        ['charadremurr!', '@lokiloki', '#C084FC'],
        ['golbat', '@golbat', '#38BDF8'],
        ['crabe', '@crabe', '#FB923C'],
      ];
      ctx.fillStyle = '#1E1E22';
      rrect(40, 46, w - 80, 260, 32);
      ctx.fill();
      rows.forEach(([name, handle, col], i) => {
        if (i === activeRow) {
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          rrect(56, 62 + i * 78, w - 112, 66, 18);
          ctx.fill();
        }
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(96, 95 + i * 78, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#E4E4E7';
        ctx.font = '500 24px Inter, sans-serif';
        ctx.fillText(name, 134, 104 + i * 78);
        ctx.fillStyle = '#71717A';
        ctx.font = '400 20px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(handle, w - 76, 104 + i * 78);
        ctx.textAlign = 'left';
      });
      ctx.fillStyle = '#232328';
      rrect(40, h - 116, w - 80, 74, 37);
      ctx.fill();
      ctx.fillStyle = '#E4E4E7';
      ctx.font = '500 26px "JetBrains Mono", monospace';
      ctx.fillText('Hey ', 82, h - 70);
      ctx.fillStyle = '#38BDF8';
      ctx.fillText('@', 148, h - 70);
      ctx.fillStyle = '#0EA5E9';
      ctx.beginPath();
      ctx.arc(w - 84, h - 79, 26, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'battlechain-bridge': {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#0055FF');
      g.addColorStop(1, '#0036CC');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#BFDBFE';
      ctx.font = '600 28px Inter, sans-serif';
      ctx.fillText('BATTLECHAIN', 220, h * 0.44);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 76px Inter, sans-serif';
      ctx.fillText('BRIDGE', 218, h * 0.62);
      break;
    }

    case 'cygent-hero': {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(17,17,17,0.08)';
      for (let y = 20; y < h; y += 24) {
        for (let x = 20; x < w; x += 24) {
          ctx.beginPath();
          ctx.arc(x, y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = '#111111';
      ctx.font = '600 50px Inter, sans-serif';
      ctx.fillText('AI ⚡ powered', w / 2, h * 0.45);
      ctx.fillText('smart contract auditing', w / 2, h * 0.6);
      ctx.textAlign = 'left';
      break;
    }

    case 'blank-web':
    case 'blank-interactive':
    case 'blank-motion':
    case 'blank-icon': {
      const dark = v === 'blank-interactive';
      ctx.fillStyle = dark ? '#141416' : '#FAFAFB';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = dark ? '#27272A' : '#E4E4E7';
      ctx.lineWidth = 3;
      rrect(4, 4, w - 8, h - 8, 42);
      ctx.stroke();
      ctx.fillStyle = dark ? '#71717A' : '#A1A1AA';
      ctx.font = '600 20px "JetBrains Mono", monospace';
      ctx.fillText(v.toUpperCase().replace('-', ' · '), 44, 78);
      ctx.fillStyle = dark ? '#F4F4F5' : '#18181B';
      ctx.font = '500 32px Inter, sans-serif';
      ctx.fillText('Drop image, video or component', 44, h * 0.54);
      break;
    }

    default: {
      const dark = v.includes('dark') || v.includes('metrics') || v.includes('emblem') || v.includes('code') || v.includes('circles') || v.includes('severity') || v.includes('jinxxy-brand');
      ctx.fillStyle = dark ? '#13141a' : '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = dark ? '#27272A' : '#E4E4E7';
      ctx.lineWidth = 2;
      rrect(2, 2, w - 4, h - 4, 42);
      ctx.stroke();
      ctx.fillStyle = dark ? '#A78BFA' : '#2563EB';
      ctx.font = '600 18px "JetBrains Mono", monospace';
      ctx.fillText(v.toUpperCase().replace(/-/g, ' · '), 44, 80);
      ctx.fillStyle = dark ? '#FFFFFF' : '#111111';
      ctx.font = '600 36px Inter, sans-serif';
      ctx.fillText(v.split('-').map((s) => s[0].toUpperCase() + s.slice(1)).join(' '), 44, h * 0.54);
      break;
    }
  }
  ctx.restore();
}
