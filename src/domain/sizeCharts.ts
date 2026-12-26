import { measurementRange, parseMeasurement } from './measurements';
import type { MeasurementError } from './measurements';
import { FIT_DIMENSIONS } from './sizing';
import type { FitDimension, SizeChart, SizeChartRow, SizeRange } from './sizing';
import type { Unit } from './types';

/** Size charts typed in by the user (e.g. copied from a shop's size page). */

export const MAX_CUSTOM_CHARTS = 10;
export const MAX_CHART_ROWS = 20;
export const MAX_CHART_NAME_LENGTH = 40;
export const MAX_SIZE_LABEL_LENGTH = 12;

export interface CustomSizeChart extends SizeChart {
  id: string;
  name: string;
}

export type CustomSizeChartDraft = Omit<CustomSizeChart, 'id'>;

export interface SizeChartFormRow {
  size: string;
  /** Raw text. A dimension with both fields empty is simply not part of the chart. */
  ranges: Record<FitDimension, { min: string; max: string }>;
}

export interface SizeChartFormInput {
  name: string;
  unit: Unit;
  rows: SizeChartFormRow[];
}

export type SizeChartError =
  | MeasurementError
  | { code: 'too_long'; max: number }
  | { code: 'min_above_max' }
  | { code: 'no_rows' }
  | { code: 'too_many_rows'; max: number }
  /** The row has a size label but no measurement range. */
  | { code: 'no_ranges' };

/** `rows` = the table as a whole; `2.waist` = the waist range of the third row; `2` = that row as a whole. */
export type SizeChartErrorPath = 'name' | 'rows' | `${number}` | `${number}.size` | `${number}.${FitDimension}`;
export type SizeChartFormErrors = Partial<Record<SizeChartErrorPath, SizeChartError>>;
export type SizeChartFormResult =
  | { ok: true; chart: CustomSizeChartDraft }
  | { ok: false; errors: SizeChartFormErrors };

export function emptySizeChartRow(): SizeChartFormRow {
  return { size: '', ranges: { bust: { min: '', max: '' }, waist: { min: '', max: '' }, hips: { min: '', max: '' } } };
}

/** Pre-fills the form when an existing chart is edited. */
export function toSizeChartForm(chart: CustomSizeChartDraft): SizeChartFormInput {
  return {
    name: chart.name,
    unit: chart.unit,
    rows: chart.rows.map((row) => {
      const form = emptySizeChartRow();
      form.size = row.size;
      for (const dimension of FIT_DIMENSIONS) {
        const range = row[dimension];
        if (range) form.ranges[dimension] = { min: String(range.min), max: String(range.max) };
      }
      return form;
    }),
  };
}

function checkText(text: string, max: number): SizeChartError | null {
  if (text === '') return { code: 'required' };
  return text.length > max ? { code: 'too_long', max } : null;
}

function checkRange(range: SizeRange, dimension: FitDimension, unit: Unit): SizeChartError | null {
  const { min, max } = measurementRange(dimension, unit);
  if ([range.min, range.max].some((value) => !(value >= min && value <= max))) return { code: 'out_of_range', min, max };
  return range.min > range.max ? { code: 'min_above_max' } : null;
}

function isBlankRow(row: SizeChartFormRow): boolean {
  return (
    row.size.trim() === '' && FIT_DIMENSIONS.every((d) => row.ranges[d].min.trim() === '' && row.ranges[d].max.trim() === '')
  );
}

/** Validates the custom chart form. Completely blank rows are ignored. */
export function validateSizeChartForm(input: SizeChartFormInput): SizeChartFormResult {
  const errors: SizeChartFormErrors = {};
  const rows: SizeChartRow[] = [];

  const name = input.name.trim();
  const nameError = checkText(name, MAX_CHART_NAME_LENGTH);
  if (nameError) errors.name = nameError;

  input.rows.forEach((formRow, index) => {
    if (isBlankRow(formRow)) return;
    const row: SizeChartRow = { size: formRow.size.trim() };
    const sizeError = checkText(row.size, MAX_SIZE_LABEL_LENGTH);
    if (sizeError) errors[`${index}.size`] = sizeError;

    let filled = 0;
    for (const dimension of FIT_DIMENSIONS) {
      const raw = formRow.ranges[dimension];
      const texts = [raw.min.trim(), raw.max.trim()];
      if (texts.every((text) => text === '')) continue;
      filled += 1;
      const [min, max] = texts.map(parseMeasurement);
      let error: SizeChartError | null;
      if (texts.includes('')) error = { code: 'required' };
      else if (min === null || max === null) error = { code: 'not_a_number' };
      else {
        row[dimension] = { min, max };
        error = checkRange({ min, max }, dimension, input.unit);
      }
      if (error) errors[`${index}.${dimension}`] = error;
    }
    if (filled === 0) errors[`${index}`] = { code: 'no_ranges' };
    rows.push(row);
  });

  if (rows.length === 0) errors.rows = { code: 'no_rows' };
  if (rows.length > MAX_CHART_ROWS) errors.rows = { code: 'too_many_rows', max: MAX_CHART_ROWS };

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, chart: { name, unit: input.unit, rows } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseStoredRow(raw: unknown, unit: Unit): SizeChartRow | null {
  if (!isRecord(raw) || typeof raw.size !== 'string' || checkText(raw.size, MAX_SIZE_LABEL_LENGTH)) return null;
  const row: SizeChartRow = { size: raw.size };
  for (const dimension of FIT_DIMENSIONS) {
    const range = raw[dimension];
    if (range === undefined) continue;
    if (!isRecord(range) || typeof range.min !== 'number' || typeof range.max !== 'number') return null;
    const parsed: SizeRange = { min: range.min, max: range.max };
    if (checkRange(parsed, dimension, unit)) return null;
    row[dimension] = parsed;
  }
  return FIT_DIMENSIONS.some((d) => row[d]) ? row : null;
}

/** Defensive parser for storage. A chart with any invalid row is dropped: a partial chart would mislead. */
export function parseStoredSizeCharts(raw: unknown): CustomSizeChart[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((value: unknown): CustomSizeChart[] => {
      if (!isRecord(value) || typeof value.id !== 'string' || value.id === '') return [];
      if (typeof value.name !== 'string' || checkText(value.name, MAX_CHART_NAME_LENGTH)) return [];
      if ((value.unit !== 'in' && value.unit !== 'cm') || !Array.isArray(value.rows)) return [];
      const unit: Unit = value.unit;
      const rows = value.rows.map((row: unknown) => parseStoredRow(row, unit));
      if (rows.length === 0 || rows.length > MAX_CHART_ROWS || rows.some((row) => row === null)) return [];
      return [{ id: value.id, name: value.name, unit, rows: rows.filter((row) => row !== null) }];
    })
    .slice(0, MAX_CUSTOM_CHARTS);
}

/** Adds or replaces (same id) a chart. Returns null when the limit is reached. */
export function upsertSizeChart(charts: readonly CustomSizeChart[], chart: CustomSizeChart): CustomSizeChart[] | null {
  if (charts.some((existing) => existing.id === chart.id)) {
    return charts.map((existing) => (existing.id === chart.id ? chart : existing));
  }
  return charts.length >= MAX_CUSTOM_CHARTS ? null : [...charts, chart];
}
