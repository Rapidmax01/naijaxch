/**
 * Pure geometry for the compare (multi-line, rebased-%) chart — no React, fully
 * unit-testable. Every line shares one %-domain (which always includes 0% so
 * the baseline is visible) and one x-axis (index over the shared date array).
 * Pixel coordinates are presentational, so plain float math is fine here.
 */

export interface Pt {
  x: number;
  y: number;
}

export interface CompareLineInput {
  key: string;
  values: (number | null)[];
}

export interface CompareLinePath {
  key: string;
  /** SVG path `d` (breaks at nulls). */
  d: string;
  /** Per-index pixel coordinate, `null` where the value is null (for crosshair dots). */
  coords: (Pt | null)[];
}

export interface CompareGeometry {
  lines: CompareLinePath[];
  /** x pixel for each date index (for scrub snapping). */
  xs: number[];
  /** y pixel of the 0% reference line; `null` when no baseline is drawn (₦ view). */
  zeroY: number | null;
  min: number;
  max: number;
}

export interface Dims {
  width: number;
  height: number;
  padding?: number;
}

export interface CompareGeometryOpts {
  /**
   * Force 0 into the domain and expose its pixel row as `zeroY` (the % view's
   * baseline). Omit/false for the absolute-₦ view, which auto-fits to the data.
   */
  zeroBaseline?: boolean;
  /**
   * Value-axis scale (default linear). Log is ignored unless the domain is > 0,
   * so it only ever applies to the absolute-₦ view (the % view spans negatives).
   */
  scale?: 'linear' | 'log';
}

export function buildCompareGeometry(
  count: number,
  lines: CompareLineInput[],
  dims: Dims,
  opts: CompareGeometryOpts = {},
): CompareGeometry {
  const pad = dims.padding ?? 8;
  const innerW = Math.max(1, dims.width - pad * 2);
  const innerH = Math.max(1, dims.height - pad * 2);
  const zeroBaseline = opts.zeroBaseline ?? false;

  if (count === 0) {
    return { lines: lines.map((l) => ({ key: l.key, d: '', coords: [] })), xs: [], zeroY: null, min: 0, max: 0 };
  }

  const domainValues: number[] = zeroBaseline ? [0] : []; // keep 0% in view for the % baseline
  for (const l of lines) for (const v of l.values) if (v != null) domainValues.push(v);
  if (domainValues.length === 0) domainValues.push(0);
  const min = Math.min(...domainValues);
  const max = Math.max(...domainValues);

  // Log only for a strictly-positive domain (the ₦ view); the % view keeps 0 in
  // range, which forces min ≤ 0 and disables log automatically.
  const useLog = (opts.scale ?? 'linear') === 'log' && min > 0;
  const tv = (v: number) => (useLog ? Math.log10(v <= 0 ? min : v) : v);
  const tMin = tv(min);
  const tSpan = tv(max) - tMin || 1;

  const xAt = (i: number) => (count === 1 ? pad + innerW / 2 : pad + (i / (count - 1)) * innerW);
  const yAt = (v: number) => pad + innerH - ((tv(v) - tMin) / tSpan) * innerH;

  const xs = Array.from({ length: count }, (_, i) => xAt(i));

  const linePaths: CompareLinePath[] = lines.map((l) => {
    let d = '';
    let move = true;
    const coords: (Pt | null)[] = l.values.map((v, i) => {
      if (v == null) {
        move = true;
        return null;
      }
      const x = xAt(i);
      const y = yAt(v);
      d += `${d ? ' ' : ''}${move ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
      move = false;
      return { x, y };
    });
    return { key: l.key, d, coords };
  });

  return { lines: linePaths, xs, zeroY: zeroBaseline ? yAt(0) : null, min, max };
}

/** Index of the date-axis position nearest a pointer x (for scrub snapping). */
export function nearestDateIndex(xs: number[], x: number): number {
  if (xs.length === 0) return -1;
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < xs.length; i++) {
    const d = Math.abs(xs[i]! - x);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}
