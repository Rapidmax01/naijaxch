/**
 * Pure SVG geometry for the trend chart — no React, fully unit-testable.
 * Pixel coordinates are presentational, so plain float math is fine here
 * (money math stays in src/series with decimal.js).
 */

import type { PricePoint } from '@/series/types';

export interface Pt {
  x: number;
  y: number;
}

/** A named overlay series (e.g. a moving average) aligned to the points. */
export interface OverlayInput {
  key: string;
  values: (number | null)[];
}

export interface OverlayPath {
  key: string;
  d: string;
}

/** An upper/lower envelope (e.g. Bollinger Bands) aligned to the points. */
export interface BandInput {
  key: string;
  upper: (number | null)[];
  lower: (number | null)[];
}

export interface BandPath {
  key: string;
  /** Filled area between upper and lower. */
  fill: string;
}

/** A single candlestick in pixel space. */
export interface Candle {
  x: number;
  halfWidth: number;
  openY: number;
  closeY: number;
  highY: number;
  lowY: number;
  up: boolean;
}

/** A value-axis gridline: the (rounded-for-display) value and its pixel row. */
export interface AxisTick {
  value: number;
  y: number;
}

export interface ChartGeometry {
  /** SVG path `d` for the line. */
  line: string;
  /** SVG path `d` for the area fill (line closed to the bottom). */
  area: string;
  /** Per-point pixel coordinates (parallel to the input points). */
  coords: Pt[];
  /** Pixel y for the reference line (window's first adjClose). */
  baselineY: number;
  /** SVG paths for each overlay series (gaps where the value is null). */
  overlays: OverlayPath[];
  /** Filled envelope paths (e.g. Bollinger Bands). */
  bands: BandPath[];
  /** Candlestick geometry (only when `candles` is requested). */
  candles: Candle[];
  /** Evenly-spaced value-axis gridlines (empty for a flat/empty series). */
  ticks: AxisTick[];
  /** Map a domain value to its pixel row using the same (linear/log) scale. */
  projectY: (value: number) => number;
  min: number;
  max: number;
}

/** Value-axis scale. Log only applies to strictly-positive price domains. */
export type AxisScale = 'linear' | 'log';

export interface ChartDims {
  width: number;
  height: number;
  /** Inner padding so the stroke/dot isn't clipped at edges. */
  padding?: number;
  /** Value-axis scale (default linear). Log is ignored unless the domain is > 0. */
  scale?: AxisScale;
}

/** How many value-axis gridlines to emit (interval count = TICK_STEPS). */
const TICK_STEPS = 4;

/**
 * Map adjClose (and any overlay series) to SVG coordinates over a shared
 * y-domain, so overlay lines align with the price line and aren't clipped.
 */
export function buildGeometry(
  points: PricePoint[],
  dims: ChartDims,
  overlays: OverlayInput[] = [],
  candles = false,
  bands: BandInput[] = [],
): ChartGeometry {
  const pad = dims.padding ?? 8;
  const w = dims.width;
  const h = dims.height;
  const innerW = Math.max(1, w - pad * 2);
  const innerH = Math.max(1, h - pad * 2);

  if (points.length === 0) {
    return {
      line: '',
      area: '',
      coords: [],
      baselineY: h / 2,
      overlays: [],
      bands: [],
      candles: [],
      ticks: [],
      projectY: () => h / 2,
      min: 0,
      max: 0,
    };
  }

  // Domain spans the plotted price (close, or high/low when showing candles)
  // plus every non-null overlay/band value, so nothing is clipped.
  const domainValues: number[] = [];
  for (const p of points) {
    if (candles) domainValues.push(p.adjHigh, p.adjLow);
    else domainValues.push(p.adjClose);
  }
  for (const o of overlays) {
    for (const v of o.values) if (v != null) domainValues.push(v);
  }
  for (const b of bands) {
    for (const v of b.upper) if (v != null) domainValues.push(v);
    for (const v of b.lower) if (v != null) domainValues.push(v);
  }
  const min = Math.min(...domainValues);
  const max = Math.max(...domainValues);

  // Log scale is only meaningful for a strictly-positive domain (prices). It is
  // silently ignored otherwise so callers can offer the toggle unconditionally.
  const useLog = (dims.scale ?? 'linear') === 'log' && min > 0;
  const tv = (v: number) => (useLog ? Math.log10(v <= 0 ? min : v) : v);
  const tMin = tv(min);
  const tMax = tv(max);
  const tSpan = tMax - tMin || 1; // avoid /0 on a flat series

  const xAt = (i: number) =>
    points.length === 1 ? pad + innerW / 2 : pad + (i / (points.length - 1)) * innerW;
  const yAt = (v: number) => pad + innerH - ((tv(v) - tMin) / tSpan) * innerH;

  // Evenly-spaced gridlines in transformed space (so log ticks look even too).
  const ticks: AxisTick[] =
    max > min
      ? Array.from({ length: TICK_STEPS + 1 }, (_, i) => {
          const frac = i / TICK_STEPS;
          const value = useLog ? 10 ** (tMin + tSpan * frac) : min + (max - min) * frac;
          return { value, y: pad + innerH - frac * innerH };
        })
      : [];

  const coords: Pt[] = points.map((p, i) => ({ x: xAt(i), y: yAt(p.adjClose) }));

  const line = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(2)},${c.y.toFixed(2)}`)
    .join(' ');

  const first = coords[0]!;
  const last = coords[coords.length - 1]!;
  const area = `${line} L${last.x.toFixed(2)},${(h - pad).toFixed(2)} L${first.x.toFixed(
    2,
  )},${(h - pad).toFixed(2)} Z`;

  const baselineY = yAt(points[0]!.adjClose);

  const overlayPaths: OverlayPath[] = overlays.map((o) => {
    let d = '';
    let move = true;
    o.values.forEach((v, i) => {
      if (v == null) {
        move = true;
        return;
      }
      const cmd = move ? 'M' : 'L';
      d += `${d ? ' ' : ''}${cmd}${xAt(i).toFixed(2)},${yAt(v).toFixed(2)}`;
      move = false;
    });
    return { key: o.key, d };
  });

  // Bollinger-style fill: upper edge left→right, lower edge right→left, closed.
  // Built over the contiguous run of indices where both edges are defined.
  const bandPaths: BandPath[] = bands.map((b) => {
    const defined: number[] = [];
    for (let i = 0; i < points.length; i++) {
      if (b.upper[i] != null && b.lower[i] != null) defined.push(i);
    }
    if (defined.length === 0) return { key: b.key, fill: '' };
    const up = defined.map((i) => `${xAt(i).toFixed(2)},${yAt(b.upper[i]!).toFixed(2)}`);
    const lo = [...defined]
      .reverse()
      .map((i) => `${xAt(i).toFixed(2)},${yAt(b.lower[i]!).toFixed(2)}`);
    const fill = `M${up.join(' L')} L${lo.join(' L')} Z`;
    return { key: b.key, fill };
  });

  const candleGeom: Candle[] = candles
    ? points.map((p, i) => {
        const step = points.length > 1 ? innerW / (points.length - 1) : innerW;
        return {
          x: xAt(i),
          halfWidth: Math.max(0.6, Math.min(6, (step * 0.6) / 2)),
          openY: yAt(p.adjOpen),
          closeY: yAt(p.adjClose),
          highY: yAt(p.adjHigh),
          lowY: yAt(p.adjLow),
          up: p.adjClose >= p.adjOpen,
        };
      })
    : [];

  return {
    line,
    area,
    coords,
    baselineY,
    overlays: overlayPaths,
    bands: bandPaths,
    candles: candleGeom,
    ticks,
    projectY: yAt,
    min,
    max,
  };
}

/** A single volume bar in pixel space (aligned to the price chart's x-scale). */
export interface VolumeBar {
  x: number;
  halfWidth: number;
  topY: number;
  bottomY: number;
  up: boolean;
}

/** Volume bars scaled to the panel height; coloured by the day's direction. */
export function buildVolumeBars(points: PricePoint[], dims: ChartDims): VolumeBar[] {
  if (points.length === 0) return [];
  const pad = dims.padding ?? 8;
  const innerW = Math.max(1, dims.width - pad * 2);
  const innerH = Math.max(1, dims.height - pad * 2);
  const maxVol = Math.max(1, ...points.map((p) => p.volume));
  const baseY = dims.height - pad;
  const xAt = (i: number) =>
    points.length === 1 ? pad + innerW / 2 : pad + (i / (points.length - 1)) * innerW;
  const step = points.length > 1 ? innerW / (points.length - 1) : innerW;
  const halfWidth = Math.max(0.6, Math.min(6, (step * 0.6) / 2));

  return points.map((p, i) => {
    const h = (p.volume / maxVol) * innerH;
    return { x: xAt(i), halfWidth, topY: baseY - h, bottomY: baseY, up: p.adjClose >= p.adjOpen };
  });
}

/**
 * Oscillator sub-panel geometry (RSI / MACD). One or more lines, an optional
 * histogram, and horizontal guide levels — all mapped over a shared y-domain,
 * x-aligned to the price chart (same point count).
 */
export interface OscSpec {
  lines: { key: string; values: (number | null)[] }[];
  histogram?: (number | null)[];
  /** Fixed domain (e.g. [0,100] for RSI). Auto-fit from the data when omitted. */
  domain?: [number, number];
  /** Horizontal reference levels to draw (e.g. 30/70 for RSI, 0 for MACD). */
  guides?: number[];
}

export interface OscBar {
  x: number;
  halfWidth: number;
  zeroY: number;
  valueY: number;
  positive: boolean;
}

export interface OscGeometry {
  lines: { key: string; d: string }[];
  bars: OscBar[];
  guides: { level: number; y: number }[];
  min: number;
  max: number;
}

export function buildOscillator(dims: ChartDims, spec: OscSpec): OscGeometry {
  const pad = dims.padding ?? 8;
  const innerW = Math.max(1, dims.width - pad * 2);
  const innerH = Math.max(1, dims.height - pad * 2);
  const count = Math.max(0, ...spec.lines.map((l) => l.values.length), spec.histogram?.length ?? 0);
  if (count === 0) return { lines: [], bars: [], guides: [], min: 0, max: 0 };

  let min: number;
  let max: number;
  if (spec.domain) {
    [min, max] = spec.domain;
  } else {
    const vals: number[] = [];
    for (const l of spec.lines) for (const v of l.values) if (v != null) vals.push(v);
    if (spec.histogram) for (const v of spec.histogram) if (v != null) vals.push(v);
    if (spec.guides) vals.push(...spec.guides);
    if (spec.histogram) vals.push(0); // keep the zero line in view
    min = vals.length ? Math.min(...vals) : 0;
    max = vals.length ? Math.max(...vals) : 1;
    if (min === max) {
      min -= 1;
      max += 1;
    }
  }
  const span = max - min || 1;
  const xAt = (i: number) => (count === 1 ? pad + innerW / 2 : pad + (i / (count - 1)) * innerW);
  const yAt = (v: number) => pad + innerH - ((v - min) / span) * innerH;

  const lines = spec.lines.map((l) => {
    let d = '';
    let move = true;
    l.values.forEach((v, i) => {
      if (v == null) {
        move = true;
        return;
      }
      const cmd = move ? 'M' : 'L';
      d += `${d ? ' ' : ''}${cmd}${xAt(i).toFixed(2)},${yAt(v).toFixed(2)}`;
      move = false;
    });
    return { key: l.key, d };
  });

  const zeroY = yAt(Math.max(min, Math.min(max, 0)));
  const step = count > 1 ? innerW / (count - 1) : innerW;
  const halfWidth = Math.max(0.6, Math.min(6, (step * 0.6) / 2));
  const bars: OscBar[] = (spec.histogram ?? [])
    .map((v, i) =>
      v == null ? null : { x: xAt(i), halfWidth, zeroY, valueY: yAt(v), positive: v >= 0 },
    )
    .filter((b): b is OscBar => b !== null);

  const guides = (spec.guides ?? []).map((level) => ({ level, y: yAt(level) }));
  return { lines, bars, guides, min, max };
}

/** Index of the coordinate nearest a pointer x (for scrub snapping). */
export function nearestIndex(coords: Pt[], x: number): number {
  if (coords.length === 0) return -1;
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < coords.length; i++) {
    const d = Math.abs(coords[i]!.x - x);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}
