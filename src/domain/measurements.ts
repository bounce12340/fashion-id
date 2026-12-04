import type { BodyRatio, ProfileDraft, StyleTag, Unit } from './types';

export const CM_PER_INCH = 2.54;

export function toInches(value: number, unit: Unit): number {
  return unit === 'cm' ? value / CM_PER_INCH : value;
}

export function fromInches(valueIn: number, unit: Unit): number {
  return unit === 'cm' ? valueIn * CM_PER_INCH : valueIn;
}

export function convertUnit(value: number, from: Unit, to: Unit): number {
  return from === to ? value : fromInches(toInches(value, from), to);
}

export function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** "36in", "91.5cm" — at most one decimal. */
export function formatMeasurement(value: number, unit: Unit): string {
  return `${roundTo(value)}${unit}`;
}

export const MEASUREMENT_FIELDS = ['bust', 'waist', 'hips', 'height', 'shoulderWidth', 'armLength'] as const;
export type MeasurementField = (typeof MEASUREMENT_FIELDS)[number];

export const REQUIRED_MEASUREMENTS: readonly MeasurementField[] = ['bust', 'waist', 'hips', 'height'];

export interface NumericRange {
  min: number;
  max: number;
}

/** Sanity ranges for an adult body, defined in cm (source of truth). */
const RANGES_CM: Record<MeasurementField, NumericRange> = {
  bust: { min: 50, max: 200 },
  waist: { min: 40, max: 200 },
  hips: { min: 50, max: 220 },
  height: { min: 100, max: 250 },
  shoulderWidth: { min: 20, max: 80 },
  armLength: { min: 30, max: 110 },
};

/** Placeholder examples shown in the form. */
export const MEASUREMENT_EXAMPLES: Record<MeasurementField, Record<Unit, number>> = {
  bust: { in: 36, cm: 91 },
  waist: { in: 28, cm: 71 },
  hips: { in: 38, cm: 96 },
  height: { in: 65, cm: 165 },
  shoulderWidth: { in: 15, cm: 38 },
  armLength: { in: 23, cm: 58 },
};

/** Allowed range in the given unit (whole numbers, always inside the cm range). */
export function measurementRange(field: MeasurementField, unit: Unit): NumericRange {
  const range = RANGES_CM[field];
  if (unit === 'cm') return range;
  return { min: Math.ceil(range.min / CM_PER_INCH), max: Math.floor(range.max / CM_PER_INCH) };
}

/**
 * Parses user input into a number. Accepts "36", "36.5", "36,5" and full-width digits
 * (common with CJK keyboards). Returns null for anything that is not a plain positive decimal.
 */
export function parseMeasurement(raw: string): number | null {
  const text = raw
    .trim()
    .replace(/[０-９．，]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

export type MeasurementError =
  | { code: 'required' }
  | { code: 'not_a_number' }
  | { code: 'out_of_range'; min: number; max: number };

export type MeasurementResult = { ok: true; value: number | undefined } | { ok: false; error: MeasurementError };

export function validateMeasurement(field: MeasurementField, raw: string, unit: Unit): MeasurementResult {
  if (raw.trim() === '') {
    return REQUIRED_MEASUREMENTS.includes(field)
      ? { ok: false, error: { code: 'required' } }
      : { ok: true, value: undefined };
  }
  const value = parseMeasurement(raw);
  if (value === null) return { ok: false, error: { code: 'not_a_number' } };
  const { min, max } = measurementRange(field, unit);
  if (value < min || value > max) return { ok: false, error: { code: 'out_of_range', min, max } };
  return { ok: true, value };
}

export const MAX_NAME_LENGTH = 40;

export interface ProfileFormInput {
  firstName: string;
  unit: Unit;
  bodyRatio: BodyRatio;
  styleTags: StyleTag[];
  measurements: Record<MeasurementField, string>;
}

export type ProfileFormField = MeasurementField | 'firstName' | 'styleTags';
export type ProfileFormErrors = Partial<Record<ProfileFormField, MeasurementError>>;
export type ProfileFormResult = { ok: true; draft: ProfileDraft } | { ok: false; errors: ProfileFormErrors };

/** Validates the whole measurements form. On success the draft only contains finite, in-range numbers. */
export function validateProfileForm(input: ProfileFormInput): ProfileFormResult {
  const errors: ProfileFormErrors = {};
  const values: Partial<Record<MeasurementField, number>> = {};

  const firstName = input.firstName.trim().slice(0, MAX_NAME_LENGTH);
  if (!firstName) errors.firstName = { code: 'required' };
  if (input.styleTags.length === 0) errors.styleTags = { code: 'required' };

  for (const field of MEASUREMENT_FIELDS) {
    const result = validateMeasurement(field, input.measurements[field], input.unit);
    if (!result.ok) errors[field] = result.error;
    else if (result.value !== undefined) values[field] = result.value;
  }

  const { bust, waist, hips, height } = values;
  if (
    Object.keys(errors).length > 0 ||
    bust === undefined ||
    waist === undefined ||
    hips === undefined ||
    height === undefined
  ) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    draft: {
      firstName,
      unit: input.unit,
      bust,
      waist,
      hips,
      height,
      shoulderWidth: values.shoulderWidth,
      armLength: values.armLength,
      bodyRatio: input.bodyRatio,
      styleTags: [...input.styleTags],
    },
  };
}
