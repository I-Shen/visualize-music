import type { Palette, StyleId } from '../types';

interface BokehDot {
  x: number;
  y: number;
  r: number;
  spd: number;
  phase: number;
}

interface GalaxyPoint {
  r: number;
  a: number;
  y: number;
  size: number;
}

export interface CameraState {
  rotX: number;
  rotY: number;
  zoom: number;
}

export interface RenderParams {
  styleId: StyleId;
  palette: Palette;
  activeEnergy: number;
  freqBins: Float32Array;
  isPlaying: boolean;
  currentTime: number;
  secNow: number;
  dt: number;
  camera: CameraState;
}

interface ProjectedPoint {
  sx: number;
  sy: number;
  scale: number;
}

export class VisualizerEngine {
  private bokehList: BokehDot[] = [];
  private galaxyPts: GalaxyPoint[] = [];

  // Adaptive FPS Guard (PRD Pengaman #3)
  private lowPower = false;
  private lowFpsSeconds = 0;
  private highFpsSeconds = 0;

  constructor() {
    for (let b = 0; b < 26; b++) {
      this.bokehList.push({
        x: Math.random(),
        y: Math.random() * 0.72,
        r: 1.5 + Math.random() * 3.5,
        spd: 0.012 + Math.random() * 0.025,
        phase: Math.random() * Math.PI * 2,
      });
    }

    for (let g = 0; g < 240; g++) {
      const arm = g % 3;
      const rad = 16 + (g / 240) * 160;
      const ang = g * 0.15 + arm * ((Math.PI * 2) / 3);
      this.galaxyPts.push({
        r: rad,
        a: ang,
        y: (Math.random() - 0.5) * 40,
        size: 1.3 + Math.random() * 2.3,
      });
    }
  }

  private updateFpsGuard(dt: number): void {
    if (dt <= 0) return;
    const fps = 1 / dt;
    if (fps < 35) {
      this.lowFpsSeconds += dt;
      this.highFpsSeconds = 0;
      if (this.lowFpsSeconds >= 2.0) {
        this.lowPower = true;
      }
    } else if (fps >= 50) {
      this.highFpsSeconds += dt;
      this.lowFpsSeconds = 0;
      if (this.highFpsSeconds >= 3.0) {
        this.lowPower = false;
      }
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    cw: number,
    ch: number,
    params: RenderParams
  ): void {
    this.updateFpsGuard(params.dt);

    const isLandscape = cw > 520;
    const fy = isLandscape ? ch * 0.36 : ch * 0.34;
    const { palette, activeEnergy, secNow, styleId, isPlaying, currentTime } =
      params;

    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, cw, ch);

    const aura1 = ctx.createRadialGradient(
      cw * 0.45,
      fy,
      8,
      cw * 0.48,
      fy,
      Math.max(cw, ch) * 0.65
    );
    aura1.addColorStop(0, palette.primary + '38');
    aura1.addColorStop(0.55, palette.secondary + '18');
    aura1.addColorStop(1, 'transparent');
    ctx.fillStyle = aura1;
    ctx.fillRect(0, 0, cw, ch);

    // Ambient Bokeh
    const bokehCount = this.lowPower ? 12 : this.bokehList.length;
    for (let k = 0; k < bokehCount; k++) {
      const bk = this.bokehList[k];
      const by = (((bk.y - secNow * bk.spd) % 0.72) + 0.72) % 0.72;
      const bx = bk.x + Math.sin(secNow * 0.8 + bk.phase) * 0.03;
      ctx.beginPath();
      ctx.arc(
        bx * cw,
        by * ch,
        bk.r * (0.8 + activeEnergy * 0.35),
        0,
        Math.PI * 2
      );
      ctx.fillStyle =
        k % 2 === 0 ? palette.primary + '44' : palette.secondary + '44';
      ctx.fill();
    }

    if (styleId === 'bars2d') {
      this.drawBars2D(ctx, cw, ch, fy, isLandscape, params);
    } else if (styleId === 'ring2d') {
      this.drawRing2D(ctx, cw, ch, fy, isLandscape, params);
    } else if (styleId === 'wave2d') {
      this.drawWave2D(ctx, cw, fy, params);
    } else if (styleId === 'sphere3d') {
      this.drawSphere3D(ctx, cw, fy, isLandscape, params);
    } else if (styleId === 'terrain3d') {
      this.drawTerrain3D(
        ctx,
        cw,
        fy,
        isLandscape,
        isPlaying ? currentTime : secNow * 0.35,
        params
      );
    } else if (styleId === 'galaxy3d') {
      this.drawGalaxy3D(ctx, cw, fy, isLandscape, params);
    } else if (styleId === 'tunnel3d') {
      this.drawTunnel3D(
        ctx,
        cw,
        fy,
        isLandscape,
        isPlaying ? currentTime : secNow * 0.4,
        params
      );
    }
  }

  private project3D(
    x: number,
    y: number,
    z: number,
    cw: number,
    fy: number,
    isLandscape: boolean,
    camera: CameraState
  ): ProjectedPoint | null {
    const cosY = Math.cos(camera.rotY);
    const sinY = Math.sin(camera.rotY);
    const x1 = x * cosY - z * sinY;
    const z1 = z * cosY + x * sinY;

    const cosX = Math.cos(camera.rotX);
    const sinX = Math.sin(camera.rotX);
    const y2 = y * cosX - z1 * sinX;
    const z2 = z1 * cosX + y * sinX;

    const baseFov = isLandscape ? 245 : 300;
    const fov = baseFov * camera.zoom;
    const dist = 420 + z2;
    if (dist < 30) return null;
    const scale = fov / dist;
    return {
      sx: cw * 0.5 + x1 * scale,
      sy: fy + y2 * scale,
      scale,
    };
  }

  private drawRoundedBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
    ctx.fill();
  }

  private drawBars2D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    ch: number,
    cy: number,
    isLandscape: boolean,
    params: RenderParams
  ): void {
    const { palette, freqBins } = params;
    const count = 28;
    const totalW = Math.min(cw * 0.86, 460);
    const startX = (cw - totalW) * 0.5;
    const stepW = totalW / count;
    const barW = stepW * 0.64;
    const maxH = isLandscape ? ch * 0.24 : ch * 0.2;

    const barGrad = ctx.createLinearGradient(0, cy - maxH, 0, cy);
    barGrad.addColorStop(0, palette.secondary);
    barGrad.addColorStop(1, palette.primary);

    const glow = this.lowPower ? 0 : 16;
    ctx.shadowBlur = glow;
    ctx.shadowColor = palette.primary;

    for (let i = 0; i < count; i++) {
      const mirrorIdx =
        i < count / 2 ? (count / 2 - 1 - i) * 2 : (i - count / 2) * 2;
      const val = freqBins[Math.min(47, mirrorIdx)];
      const h = Math.max(6, val * maxH);
      const x = startX + i * stepW;

      ctx.fillStyle = barGrad;
      this.drawRoundedBar(ctx, x, cy - h, barW, h, 99);

      ctx.shadowBlur = 0;
      ctx.fillStyle = palette.primary + '40';
      this.drawRoundedBar(ctx, x, cy + 5, barW, Math.max(4, h * 0.45), 99);
      ctx.shadowBlur = glow;
    }

    ctx.fillStyle = '#ffffffaa';
    ctx.fillRect(startX, cy + 1, totalW, 1.5);
    ctx.shadowBlur = 0;
  }

  private drawRing2D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    ch: number,
    cy: number,
    isLandscape: boolean,
    params: RenderParams
  ): void {
    const { palette, activeEnergy, freqBins, secNow } = params;
    const cx = cw * 0.5;
    const baseR =
      Math.min(cw, ch) * (isLandscape ? 0.15 : 0.16) + activeEnergy * 10;

    ctx.beginPath();
    ctx.arc(cx, cy, baseR + 24 + activeEnergy * 24, 0, Math.PI * 2);
    ctx.strokeStyle = palette.secondary + '33';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const innerGrad = ctx.createRadialGradient(
      cx,
      cy,
      4,
      cx,
      cy,
      baseR * 0.85
    );
    innerGrad.addColorStop(0, palette.secondary + '88');
    innerGrad.addColorStop(1, palette.primary + '22');
    ctx.beginPath();
    ctx.arc(cx, cy, baseR * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = innerGrad;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.primary;
    ctx.stroke();

    const spokes = 48;
    ctx.shadowBlur = this.lowPower ? 0 : 14;
    ctx.shadowColor = palette.primary;
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.4;
    for (let i = 0; i < spokes; i++) {
      const ang = (i / spokes) * Math.PI * 2 + secNow * 0.25;
      const amp = freqBins[i] * (isLandscape ? 46 : 62);
      const r1 = baseR + 4;
      const r2 = r1 + 5 + amp;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
      ctx.strokeStyle = i % 2 === 0 ? palette.primary : palette.secondary;
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.shadowBlur = 0;
  }

  private drawWave2D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    cy: number,
    params: RenderParams
  ): void {
    const { palette, activeEnergy, isPlaying, currentTime, secNow } = params;
    const t = isPlaying ? currentTime : secNow * 0.4;
    const layers = [
      { color: palette.primary, amp: 76, freq: 0.017, speed: 4.8, width: 3.5 },
      {
        color: palette.secondary,
        amp: 58,
        freq: 0.023,
        speed: -3.6,
        width: 2.5,
      },
      { color: '#ffffffcc', amp: 36, freq: 0.031, speed: 6.2, width: 1.6 },
    ];
    ctx.shadowBlur = this.lowPower ? 0 : 16;
    ctx.shadowColor = palette.primary;
    for (let l = 0; l < layers.length; l++) {
      const lay = layers[l];
      ctx.beginPath();
      for (let x = 0; x <= cw; x += 6) {
        const env = Math.sin((x / cw) * Math.PI);
        const y =
          cy +
          Math.sin(x * lay.freq + t * lay.speed) *
            lay.amp *
            Math.max(0.18, activeEnergy) *
            env;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = lay.color;
      ctx.lineWidth = lay.width;
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }

  private drawSphere3D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    fy: number,
    isLandscape: boolean,
    params: RenderParams
  ): void {
    const { palette, activeEnergy, secNow: t, camera } = params;
    const latSteps = this.lowPower ? 9 : 12;
    const lonSteps = this.lowPower ? 16 : 22;
    const baseR = 104;
    ctx.lineWidth = 1.35;

    for (let i = 1; i < latSteps; i++) {
      const theta = (i / latSteps) * Math.PI;
      ctx.beginPath();
      let started = false;
      for (let j = 0; j <= lonSteps; j++) {
        const phi = (j / lonSteps) * Math.PI * 2;
        const deform =
          1 +
          activeEnergy *
            0.34 *
            Math.sin(theta * 4 + t * 4.2) *
            Math.cos(phi * 3 - t * 3.2);
        const r = baseR * deform;
        const p = this.project3D(
          r * Math.sin(theta) * Math.cos(phi),
          r * Math.cos(theta),
          r * Math.sin(theta) * Math.sin(phi),
          cw,
          fy,
          isLandscape,
          camera
        );
        if (p) {
          if (!started) {
            ctx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
          if (j % 4 === 0 && i % 2 === 0) {
            ctx.fillStyle = '#ffffffcc';
            ctx.fillRect(p.sx - 1.2, p.sy - 1.2, 2.4, 2.4);
          }
        }
      }
      ctx.strokeStyle = i % 2 === 0 ? palette.primary : palette.secondary;
      ctx.stroke();
    }
  }

  private drawTerrain3D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    fy: number,
    isLandscape: boolean,
    t: number,
    params: RenderParams
  ): void {
    const { palette, activeEnergy, freqBins, camera } = params;
    const sunR = 44 + activeEnergy * 10;
    const sunGrad = ctx.createLinearGradient(0, fy - 80, 0, fy + 10);
    sunGrad.addColorStop(0, palette.secondary);
    sunGrad.addColorStop(1, palette.primary);
    ctx.beginPath();
    ctx.arc(cw * 0.5, fy - 28, sunR, 0, Math.PI * 2);
    ctx.fillStyle = sunGrad;
    ctx.shadowBlur = this.lowPower ? 0 : 24;
    ctx.shadowColor = palette.secondary;
    ctx.fill();
    ctx.shadowBlur = 0;

    const cols = 15;
    const rows = this.lowPower ? 10 : 13;
    const spacing = 25;
    const scroll = (t * 2.5) % 1;

    ctx.lineWidth = 1.4;
    for (let rz = 0; rz < rows; rz++) {
      ctx.beginPath();
      let started = false;
      for (let cxIdx = 0; cxIdx < cols; cxIdx++) {
        const gx = (cxIdx - (cols - 1) * 0.5) * spacing;
        const gz = (rz - scroll - rows * 0.42) * spacing;
        const valley = Math.abs(cxIdx - (cols - 1) * 0.5) / (cols * 0.5);
        const binVal = freqBins[(cxIdx * 3) % 48];
        const gy = 62 - valley * binVal * 88 * (0.4 + activeEnergy * 0.7);
        const p = this.project3D(gx, gy, gz, cw, fy, isLandscape, camera);
        if (p) {
          if (!started) {
            ctx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
        }
      }
      ctx.strokeStyle = rz % 2 === 0 ? palette.primary : palette.secondary;
      ctx.stroke();
    }
  }

  private drawGalaxy3D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    fy: number,
    isLandscape: boolean,
    params: RenderParams
  ): void {
    const { palette, activeEnergy, secNow: t, camera } = params;
    const core = this.project3D(0, 0, 0, cw, fy, isLandscape, camera);
    if (core) {
      const cg = ctx.createRadialGradient(
        core.sx,
        core.sy,
        2,
        core.sx,
        core.sy,
        38 + activeEnergy * 22
      );
      cg.addColorStop(0, '#ffffff');
      cg.addColorStop(0.4, palette.primary + '88');
      cg.addColorStop(1, 'transparent');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(core.sx, core.sy, 42 + activeEnergy * 22, 0, Math.PI * 2);
      ctx.fill();
    }

    const step = this.lowPower ? 2 : 1;
    for (let i = 0; i < this.galaxyPts.length; i += step) {
      const gp = this.galaxyPts[i];
      const spin = gp.a + t * 0.55 + activeEnergy * 0.25;
      const pulseR = gp.r * (0.85 + activeEnergy * 0.36);
      const p = this.project3D(
        Math.cos(spin) * pulseR,
        gp.y * (0.7 + activeEnergy * 0.75) +
          Math.sin(spin * 2 + t * 3) * 9 * activeEnergy,
        Math.sin(spin) * pulseR,
        cw,
        fy,
        isLandscape,
        camera
      );
      if (p) {
        const rad = Math.max(
          1.1,
          gp.size * p.scale * (1 + activeEnergy * 0.55)
        );
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, rad, 0, Math.PI * 2);
        ctx.fillStyle = i % 3 === 0 ? palette.secondary : palette.primary;
        ctx.fill();
      }
    }
  }

  private drawTunnel3D(
    ctx: CanvasRenderingContext2D,
    cw: number,
    fy: number,
    isLandscape: boolean,
    t: number,
    params: RenderParams
  ): void {
    const { palette, activeEnergy, camera } = params;
    const rings = this.lowPower ? 8 : 11;
    const sides = 8;
    const flow = (t * 1.8) % 1;
    ctx.lineWidth = 1.9;

    let prevRingPts: (ProjectedPoint | null)[] | null = null;
    for (let r = 0; r < rings; r++) {
      const depthNorm = (r - flow) / rings;
      const z = -150 + depthNorm * 390;
      const radius = 78 + Math.sin(r * 0.8 + t * 4) * 22 * activeEnergy;
      const twist = r * 0.12 + t * 0.5;
      const currRingPts: (ProjectedPoint | null)[] = [];

      ctx.beginPath();
      let started = false;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2 + twist;
        const p = this.project3D(
          Math.cos(a) * radius,
          Math.sin(a) * radius,
          z,
          cw,
          fy,
          isLandscape,
          camera
        );
        currRingPts.push(p);
        if (p) {
          if (!started) {
            ctx.moveTo(p.sx, p.sy);
            started = true;
          } else {
            ctx.lineTo(p.sx, p.sy);
          }
        }
      }
      ctx.strokeStyle = r % 2 === 0 ? palette.primary : palette.secondary;
      ctx.stroke();

      if (prevRingPts) {
        ctx.strokeStyle = palette.primary + '35';
        ctx.lineWidth = 1;
        for (let k = 0; k < sides; k += 2) {
          const p1 = prevRingPts[k];
          const p2 = currRingPts[k];
          if (p1 && p2) {
            ctx.beginPath();
            ctx.moveTo(p1.sx, p1.sy);
            ctx.lineTo(p2.sx, p2.sy);
            ctx.stroke();
          }
        }
        ctx.lineWidth = 1.9;
      }
      prevRingPts = currRingPts;
    }
  }
}
