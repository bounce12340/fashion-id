import {
  convertUnit,
  formatMeasurement,
  fromInches,
  measurementRange,
  parseMeasurement,
  toInches,
  validateMeasurement,
  validateProfileForm,
} from '../measurements';
import type { ProfileFormInput } from '../measurements';

const VALID: ProfileFormInput = {
  firstName: '  Ava ',
  unit: 'in',
  bodyRatio: 'equal',
  styleTags: ['Casual'],
  measurements: { bust: '36', waist: '28.5', hips: '38', height: '65', shoulderWidth: '', armLength: '' },
};

describe('unit conversion', () => {
  it('converts cm <-> inches', () => {
    expect(toInches(91.44, 'cm')).toBeCloseTo(36);
    expect(toInches(36, 'in')).toBe(36);
    expect(fromInches(36, 'cm')).toBeCloseTo(91.44);
    expect(convertUnit(10, 'in', 'cm')).toBeCloseTo(25.4);
    expect(convertUnit(10, 'cm', 'cm')).toBe(10);
  });

  it('formats with at most one decimal', () => {
    expect(formatMeasurement(36, 'in')).toBe('36 in');
    expect(formatMeasurement(91.44, 'cm')).toBe('91.4 cm');
  });
});

describe('parseMeasurement', () => {
  it.each([
    ['36', 36],
    [' 36.5 ', 36.5],
    ['36,5', 36.5],
    ['９１．５', 91.5],
  ])('parses %p', (raw, expected) => {
    expect(parseMeasurement(raw)).toBe(expected);
  });

  it.each(['', 'abc', '36in', '3 6', '-5', '1e3', '36.', '.5', '1.2.3', 'NaN', 'Infinity'])('rejects %p', (raw) => {
    expect(parseMeasurement(raw)).toBeNull();
  });
});

describe('validateMeasurement', () => {
  it('requires the core measurements but not the optional ones', () => {
    expect(validateMeasurement('bust', '  ', 'in')).toEqual({ ok: false, error: { code: 'required' } });
    expect(validateMeasurement('armLength', '', 'in')).toEqual({ ok: true, value: undefined });
    expect(validateMeasurement('height', '', 'in')).toEqual({ ok: true, value: undefined });
  });

  it('rejects non-numeric input instead of producing NaN', () => {
    expect(validateMeasurement('waist', 'twenty', 'in')).toEqual({ ok: false, error: { code: 'not_a_number' } });
  });

  it('applies per-unit sanity ranges', () => {
    const inches = measurementRange('bust', 'in');
    const cm = measurementRange('bust', 'cm');
    expect(cm).toEqual({ min: 50, max: 200 });
    expect(inches).toEqual({ min: 20, max: 78 });

    // 91 is a normal bust in cm but impossible in inches (the classic wrong-unit mistake).
    expect(validateMeasurement('bust', '91', 'cm')).toEqual({ ok: true, value: 91 });
    expect(validateMeasurement('bust', '91', 'in')).toEqual({
      ok: false,
      error: { code: 'out_of_range', min: 20, max: 78 },
    });
    expect(validateMeasurement('height', '0', 'cm')).toMatchObject({ ok: false, error: { code: 'out_of_range' } });
  });
});

describe('validateProfileForm', () => {
  it('returns a clean draft with finite numbers', () => {
    const result = validateProfileForm(VALID);
    expect(result).toEqual({
      ok: true,
      draft: {
        firstName: 'Ava',
        unit: 'in',
        bust: 36,
        waist: 28.5,
        hips: 38,
        height: 65,
        shoulderWidth: undefined,
        armLength: undefined,
        bodyRatio: 'equal',
        styleTags: ['Casual'],
      },
    });
  });

  it('keeps valid optional measurements', () => {
    const result = validateProfileForm({ ...VALID, measurements: { ...VALID.measurements, shoulderWidth: '15' } });
    expect(result.ok && result.draft.shoulderWidth).toBe(15);
  });

  it('accepts a form without height', () => {
    const result = validateProfileForm({ ...VALID, measurements: { ...VALID.measurements, height: '' } });
    expect(result.ok && result.draft.height).toBeUndefined();
    expect(result.ok).toBe(true);
  });

  it('collects every field error', () => {
    const result = validateProfileForm({
      ...VALID,
      firstName: '   ',
      styleTags: [],
      measurements: { bust: 'abc', waist: '', hips: '500', height: '65', shoulderWidth: 'x', armLength: '' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual({
      firstName: { code: 'required' },
      styleTags: { code: 'required' },
      bust: { code: 'not_a_number' },
      waist: { code: 'required' },
      hips: { code: 'out_of_range', min: 20, max: 86 },
      shoulderWidth: { code: 'not_a_number' },
    });
  });
});
