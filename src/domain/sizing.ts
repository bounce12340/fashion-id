import { fromInches, toInches } from './measurements';
import type { Unit } from './types';

export interface SizeRange {
  min: number;
  max: number;
}

export const FIT_DIMENSIONS = ['bust', 'waist', 'hips'] as const;
export type FitDimension = (typeof FIT_DIMENSIONS)[number];

/** One row of a size chart. Ranges are in inches. A missing dimension is ignored when scoring. */
export interface SizeChartRow {
  size: string;
  bust?: SizeRange;
  waist?: SizeRange;
  hips?: SizeRange;
}

/** Ordered from smallest to largest. */
export type SizeChart = readonly SizeChartRow[];

export const STANDARD_US_CHART: SizeChart = [
  { size: 'XS', bust: { min: 32, max: 33 }, waist: { min: 24, max: 25 }, hips: { min: 34, max: 35 } },
  { size: 'S', bust: { min: 34, max: 35 }, waist: { min: 26, max: 27 }, hips: { min: 36, max: 37 } },
  { size: 'M', bust: { min: 36, max: 37 }, waist: { min: 28, max: 29 }, hips: { min: 38, max: 39 } },
  { size: 'L', bust: { min: 38, max: 40 }, waist: { min: 30, max: 32 }, hips: { min: 40, max: 42 } },
  { size: 'XL', bust: { min: 41, max: 43 }, waist: { min: 33, max: 35 }, hips: { min: 43, max: 45 } },
];

export type FitStatus = 'below' | 'within' | 'above';

export interface DimensionFit {
  dimension: FitDimension;
  /** The body measurement in inches. */
  valueIn: number;
  /** The recommended size's range for this dimension, in inches. */
  range: SizeRange;
  status: FitStatus;
  /** 0..1 position of the value inside the range (clamped), for progress bars. */
  position: number;
}

export interface SizeRecommendation {
  size: string;
  /** One entry per dimension the chart defines for the recommended size. The UI turns these into translated notes. */
  fits: DimensionFit[];
}

export interface BodyInput {
  bust: number;
  waist: number;
  hips: number;
  unit: Unit;
}

const IN_RANGE_SCORE = 3;

function scoreDimension(value: number, range: SizeRange): number {
  if (value < range.min) return -(range.min - value);
  if (value > range.max) return -(value - range.max);
  return IN_RANGE_SCORE;
}

/** Higher is better: +3 per dimension inside its range, minus the distance (inches) outside it. */
export function scoreSize(bodyIn: Record<FitDimension, number>, row: SizeChartRow): number {
  let score = 0;
  for (const dimension of FIT_DIMENSIONS) {
    const range = row[dimension];
    if (range) score += scoreDimension(bodyIn[dimension], range);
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

/**
 * Picks the best-scoring size from the chart. Ties go to the smaller size (chart order).
 * Returns null when the body measurements are missing/invalid or the chart is empty.
 */
export function recommendSize(body: BodyInput, chart: SizeChart = STANDARD_US_CHART): SizeRecommendation | null {
  const bodyIn: Record<FitDimension, number> = {
    bust: toInches(body.bust, body.unit),
    waist: toInches(body.waist, body.unit),
    hips: toInches(body.hips, body.unit),
  };
  const valid = FIT_DIMENSIONS.every((d) => Number.isFinite(bodyIn[d]) && bodyIn[d] > 0);
  if (!valid || chart.length === 0) return null;

  let best = chart[0];
  let bestScore = scoreSize(bodyIn, best);
  for (const row of chart.slice(1)) {
    const score = scoreSize(bodyIn, row);
    if (score > bestScore) {
      best = row;
      bestScore = score;
    }
  }

  const fits: DimensionFit[] = [];
  for (const dimension of FIT_DIMENSIONS) {
    const range = best[dimension];
    if (!range) continue;
    const valueIn = bodyIn[dimension];
    fits.push({
      dimension,
      valueIn,
      range,
      status: fitStatus(valueIn, range),
      position: fitPosition(valueIn, range),
    });
  }
  return { size: best.size, fits };
}

/** Formats a chart range (stored in inches) in the user's unit: `34–35"` or `86–89 cm`. */
export function formatSizeRange(range: SizeRange, unit: Unit): string {
  if (unit === 'in') return `${range.min}–${range.max}"`;
  return `${Math.round(fromInches(range.min, unit))}–${Math.round(fromInches(range.max, unit))} cm`;
}
