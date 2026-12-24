// Decode the NAIP tiles (via ffmpeg) into 1 m mosaics and correct the exposure seam near lon -119.02.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CACHE, CONFIG, IMG, IT, toXZ } from './lib.mjs';

const tile = name => { const p = path.join(CACHE, name + '.png'); return fs.existsSync(p) ? p : path.join(CACHE, name + '.jpg'); };

function mosaic(kind) {
  const n = IMG / IT, out = Buffer.alloc(IMG * IMG * 3);
  for (let ty = 0; ty < IT; ty++) for (let tx = 0; tx < IT; tx++) {
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', tile(`${kind}_${tx}_${ty}`), '-vf', `scale=${n}:${n}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: n * n * 3 + 1024 });
    for (let r = 0; r < n; r++) raw.copy(out, ((ty * n + r) * IMG + tx * n) * 3, r * n * 3, (r + 1) * n * 3);
  }
  return out;
}

/** Column of the seam in each row band: strongest persistent brightness step within the search window. */
export function findSeam(rgb) {
  const guess = Math.round(toXZ(CONFIG.seam)[0] + IMG / 2);
  const x0 = Math.max(40, guess - 300), x1 = Math.min(IMG - 40, guess + 300);
  const step = new Float64Array(x1 - x0);
  for (let x = x0; x < x1; x++) {
    const d = [];
    for (let y = 0; y < IMG; y += 4) {
      let a = 0, b = 0;
      for (let k = 1; k <= 6; k++) for (let c = 0; c < 3; c++) { a += rgb[(y * IMG + x - k) * 3 + c]; b += rgb[(y * IMG + x + k - 1) * 3 + c]; }
      d.push((b - a) / 18);
    }
    d.sort((p, q) => p - q);
    step[x - x0] = d[d.length >> 1]; // median step over all rows
  }
  let best = 0; for (let i = 1; i < step.length; i++) if (Math.abs(step[i]) > Math.abs(step[best])) best = i;
  return { column: x0 + best, step: step[best] };
}

export function loadImagery() {
  const rgb = mosaic('rgb'), nir = mosaic('nir'); // nir = (NIR, R, G)
  if (!CONFIG.seam) return { rgb, nir, seam: null };
  const seam = findSeam(rgb);
  // Match mean and spread of each channel across the seam, from 300 m strips of similar ground, per 512 m band of rows.
  const BAND = 512, BANDS = IMG / BAND;
  for (const img of [rgb, nir]) for (let c = 0; c < 3; c++) {
    const fit = Array.from({ length: BANDS }, (_, band) => {
      const stat = (a, b) => {
        let s = 0, q = 0, n = 0;
        for (let y = band * BAND; y < (band + 1) * BAND; y += 2) for (let x = a; x < b; x += 2) { const v = img[(y * IMG + x) * 3 + c]; s += v; q += v * v; n++; }
        return [s / n, Math.sqrt(Math.max(1, q / n - (s / n) ** 2))];
      };
      const L = stat(seam.column - 300, seam.column - 2), R = stat(seam.column + 2, seam.column + 300);
      return { l: L[0], r: R[0], g: Math.min(1.12, Math.max(0.89, L[1] / R[1])) };
    });
    for (let y = 0; y < IMG; y++) {
      const t = Math.max(0, Math.min(BANDS - 1.001, y / BAND - 0.5)), k = t | 0, u = t - k, A = fit[k], B = fit[k + 1];
      const l = A.l + (B.l - A.l) * u, r = A.r + (B.r - A.r) * u, g = A.g + (B.g - A.g) * u;
      for (let x = seam.column; x < IMG; x++) {
        const i = (y * IMG + x) * 3 + c;
        img[i] = Math.max(0, Math.min(255, Math.round((img[i] - r) * g + l)));
      }
    }
  }
  return { rgb, nir, seam };
}

export function writePNG(file, buf, w, h) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', '-', '-frames:v', '1', file], { input: buf });
}
