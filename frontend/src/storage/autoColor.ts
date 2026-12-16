import type { Palette } from '../types';

function toHexByte(n: number): string {
  const h = Math.max(0, Math.min(255, Math.round(n))).toString(16);
  return h.length < 2 ? '0' + h : h;
}

export function rgbToHex(r: number, g: number, b: number): string {
  return '#' + toHexByte(r) + toHexByte(g) + toHexByte(b);
}

/**
 * Contrast Clamp Latar Kustom (PRD Pengaman #7):
 * Membatasi kecerahan (luminance maksimal 16%) pada warna latar kustom
 * agar lirik putih & pendar neon selalu terbaca tajam.
 */
export function clampDarkStageHex(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#060813';
  let r = parseInt(clean.substring(0, 2), 16);
  let g = parseInt(clean.substring(2, 4), 16);
  let b = parseInt(clean.substring(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return '#060813';

  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum > 0.16) {
    const factor = 0.15 / lum;
    r = Math.round(r * factor);
    g = Math.round(g * factor);
    b = Math.round(b * factor);
  }
  return rgbToHex(r, g, b);
}

function boostNeonColor(r: number, g: number, b: number): string {
  const maxC = Math.max(r, g, b, 1);
  const scale = 235 / maxC;
  const nr = Math.min(255, Math.max(40, r * scale));
  const ng = Math.min(255, Math.max(40, g * scale));
  const nb = Math.min(255, Math.max(40, b * scale));
  return rgbToHex(nr, ng, nb);
}

/**
 * Ekstraksi warna dominan & sekunder dari URL thumbnail YouTube (Auto-Color).
 * Mengembalikan null bila CORS memblokir pembacaan piksel.
 */
export function extractPaletteFromThumbnail(
  thumbnailUrl: string
): Promise<Palette | null> {
  return new Promise((resolve) => {
    if (!thumbnailUrl) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 4000);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const size = 24;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        let bestSat = -1;
        let pR = 34,
          pG = 211,
          pB = 238;
        let secondSat = -1;
        let sR = 168,
          sG = 85,
          sB = 247;
        let avgR = 0,
          avgG = 0,
          avgB = 0,
          cnt = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          avgR += r;
          avgG += g;
          avgB += b;
          cnt++;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
          if (lum < 0.15 || lum > 0.92) continue;

          if (sat > bestSat) {
            bestSat = sat;
            pR = r;
            pG = g;
            pB = b;
          } else if (
            sat > secondSat &&
            Math.abs(r - pR) + Math.abs(g - pG) + Math.abs(b - pB) > 120
          ) {
            secondSat = sat;
            sR = r;
            sG = g;
            sB = b;
          }
        }

        if (bestSat < 0.15 || cnt === 0) {
          resolve(null);
          return;
        }

        const primary = boostNeonColor(pR, pG, pB);
        const secondary =
          secondSat > 0.12
            ? boostNeonColor(sR, sG, sB)
            : boostNeonColor(
                Math.min(255, pB + 40),
                Math.min(255, pR * 0.7 + 30),
                Math.min(255, pG + 60)
              );
        const bg = clampDarkStageHex(
          rgbToHex((avgR / cnt) * 0.18, (avgG / cnt) * 0.18, (avgB / cnt) * 0.24)
        );

        resolve({ name: 'Auto', primary, secondary, bg });
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };

    img.src = thumbnailUrl;
  });
}
