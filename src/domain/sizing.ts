import { convertUnit, roundTo, toInches } from './measurements';
import type { Unit } from './types';

export interface SizeRange {
  min: number;
  max: number;
}

export const FIT_DIMENSIONS = ['bust', 'waist', 'hips'] as const;
export type FitDimension = (typeof FIT_DIMENSIONS)[number];

/** One row of a size chart. A missing dimension is ignored when scoring. */
export interface SizeChartRow {
  size: string;
  bust?: SizeRange;
  waist?: SizeRange;
  hips?: SizeRange;
}

export interface SizeChart {
  /** Unit of every range in `rows`. */
  unit: Unit;
  /** Ordered from smallest to largest. */
  rows: readonly SizeChartRow[];
}

export const STANDARD_US_CHART: SizeChart = {
  unit: 'in',
  rows: [
    { size: 'XS', bust: { min: 32, max: 33 }, waist: { min: 24, max: 25 }, hips: { min: 34, max: 35 } },
    { size: 'S', bust: { min: 34, max: 35 }, waist: { min: 26, max: 27 }, hips: { min: 36, max: 37 } },
    { size: 'M', bust: { min: 36, max: 37 }, waist: { min: 28, max: 29 }, hips: { min: 38, max: 39 } },
    { size: 'L', bust: { min: 38, max: 40 }, waist: { min: 30, max: 32 }, hips: { min: 40, max: 42 } },
    { size: 'XL', bust: { min: 41, max: 43 }, waist: { min: 33, max: 35 }, hips: { min: 43, max: 45 } },
  ],
};

export type FitStatus = 'below' | 'within' | 'above';

export interface DimensionFit {
  dimension: FitDimension;
  /** The body measurement, in the user's unit. */
  value: number;
  /** The recommended size's range for this dimension, in the user's unit (as shown by `resolveChart`). */
  range: SizeRange;
  status: FitStatus;
  /** 0..1 position of the value inside the range (clamped), for progress bars. */
  position: number;
}

export interface SizeRecommendation {
  size: string;
  /** One entry per dimension the chart defines for the recommended size. The UI turns these into translated notes. */
  fits: DimensionFit[];
  /**
   * Set when a measurement is larger than the chart's largest size ('above') or smaller than its smallest
   * size ('below'); `size` is then only the closest one. If both happen, the larger overshoot decides.
   */
  outOfChart: 'above' | 'below' | null;
}

export interface BodyInput {
  bust: number;
  waist: number;
  hips: number;
  unit: Unit;
}

/** Whole centimetres after a conversion, otherwise one decimal: what the size table shows. */
function roundForUnit(value: number, from: Unit, to: Unit): number {
  return roundTo(convertUnit(value, from, to), from !== to && to === 'cm' ? 0 : 1);
}

/**
 * The chart as it is shown to, and judged for, a user measuring in `unit`.
 *
 * Charts list whole numbers ("34–35", then "36–37"), which leaves 35.8 in no size at all. Gaps between
 * neighbouring sizes are therefore split in the middle, so the ranges are continuous. Ranges are rounded
 * here, once, so a value is never judged against a different number than the one on screen.
 */
export function resolveChart(chart: SizeChart, unit: Unit): SizeChartRow[] {
  const resolved = chart.rows.map((row) => ({ ...row }));
  for (const dimension of FIT_DIMENSIONS) {
    const ranges = chart.rows
      .flatMap((row, index) => (row[dimension] ? [{ index, ...row[dimension] }] : []))
      .sort((a, b) => a.min - b.min || a.max - b.max);
    for (let i = 0; i < ranges.length - 1; i++) {
      const current = ranges[i];
      const next = ranges[i + 1];
      if (next.min > current.max) {
        const middle = (current.max + next.min) / 2;
        current.max = middle;
        next.min = middle;
      }
    }
    for (const { index, min, max } of ranges) {
      resolved[index][dimension] = {
        min: roundForUnit(min, chart.unit, unit),
        max: roundForUnit(max, chart.unit, unit),
      };
    }
  }
  return resolved;
}

const IN_RANGE_SCORE = 3;

/** Higher is better: +3 per dimension inside its range, minus the distance (inches) outside it. */
export function scoreSize(body: Record<FitDimension, number>, row: SizeChartRow, unit: Unit): number {
  let score = 0;
  for (const dimension of FIT_DIMENSIONS) {
    const range = row[dimension];
    if (!range) continue;
    const distance = Math.max(range.min - body[dimension], body[dimension] - range.max, 0);
    score += distance > 0 ? -toInches(distance, unit) : IN_RANGE_SCORE;
  }
  return score;
}

function fitStatus(value: number, range: SizeRange): FitStatus {
  if (value < range.min) return 'below';
  if (value > range.max) return 'above';
  return 'within';
}

function fitPosition(value: number, range: SizeRange): number {
  if (range.max <= range.min) return value >= range.max ? 1 : 0;
  return Math.max(0, Math.min(1, (value - range.min) / (range.max - range.min)));
}

function findOutOfChart(body: Record<FitDimension, number>, rows: readonly SizeChartRow[]): 'above' | 'below' | null {
  let result: 'above' | 'below' | null = null;
  let largest = 0;
  for (const dimension of FIT_DIMENSIONS) {
    const ranges = rows.flatMap((row) => row[dimension] ?? []);
    if (ranges.length === 0) continue;
    const above = body[dimension] - Math.max(...ranges.map((range) => range.max));
    const below = Math.min(...ranges.map((range) => range.min)) - body[dimension];
    if (above > largest) [result, largest] = ['above', above];
    if (below > largest) [result, largest] = ['below', below];
  }
  return result;
}

/**
 * Picks the best-scoring size from the chart. Ties go to the smaller size (chart order).
 * Returns null when the body measurements are missing/invalid or the chart has no ranges.
 */
export function recommendSize(body: BodyInput, chart: SizeChart = STANDARD_US_CHART): SizeRecommendation | null {
  // One decimal, like the measurement shown next to the range.
  const values: Record<FitDimension, number> = {
    bust: roundTo(body.bust),
    waist: roundTo(body.waist),
    hips: roundTo(body.hips),
  };
  const valid = FIT_DIMENSIONS.every((d) => Number.isFinite(values[d]) && values[d] > 0);
  const rows = resolveChart(chart, body.unit).filter((row) => FIT_DIMENSIONS.some((d) => row[d]));
  if (!valid || rows.length === 0) return null;

  let best = rows[0];
  let bestScore = scoreSize(values, best, body.unit);
  for (const row of rows.slice(1)) {
    const score = scoreSize(values, row, body.unit);
    if (score > bestScore) {
      best = row;
      bestScore = score;
    }
  }

  const fits = FIT_DIMENSIONS.flatMap((dimension): DimensionFit[] => {
    const range = best[dimension];
    if (!range) return [];
    const value = values[dimension];
    return [{ dimension, value, range, status: fitStatus(value, range), position: fitPosition(value, range) }];
  });
  return { size: best.size, fits, outOfChart: findOutOfChart(values, rows) };
}

/** Formats a range that is already in `unit` (see `resolveChart`): `33.5–35.5"` or `85–90 cm`. */
/** Without `unit`, only the numbers. */
export function formatSizeRange(range: SizeRange, unit?: Unit): string {
  const text = `${roundTo(range.min)}–${roundTo(range.max)}`;
  return unit ? `${text} ${unit}` : text;
}
