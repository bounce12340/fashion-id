import { STANDARD_US_CHART, formatSizeRange, recommendSize, scoreSize } from '../sizing';
import type { SizeChart } from '../sizing';

describe('recommendSize', () => {
  it('picks the size whose ranges contain every measurement', () => {
    const result = recommendSize({ bust: 36, waist: 28, hips: 38, unit: 'in' });
    expect(result?.size).toBe('M');
    expect(result?.fits.map((f) => [f.dimension, f.status])).toEqual([
      ['bust', 'within'],
      ['waist', 'within'],
      ['hips', 'within'],
    ]);
  });

  it('converts metric profiles before scoring', () => {
    // 91.5cm / 71cm / 96.5cm ≈ 36.0in / 28.0in / 38.0in
    expect(recommendSize({ bust: 91.5, waist: 71, hips: 96.5, unit: 'cm' })?.size).toBe('M');
  });

  it('reports every dimension, not just bust', () => {
    // Bust and waist are M, hips are well above the M range.
    const result = recommendSize({ bust: 36, waist: 28, hips: 41, unit: 'in' });
    expect(result?.size).toBe('M');
    const hips = result?.fits.find((f) => f.dimension === 'hips');
    expect(hips).toMatchObject({ status: 'above', range: { min: 38, max: 39 }, position: 1 });
    const bust = result?.fits.find((f) => f.dimension === 'bust');
    expect(bust).toMatchObject({ status: 'within', position: 0 });
  });

  it('flags measurements below the recommended range', () => {
    const result = recommendSize({ bust: 30, waist: 24, hips: 34, unit: 'in' });
    expect(result?.size).toBe('XS');
    expect(result?.fits[0]).toMatchObject({ dimension: 'bust', status: 'below', position: 0 });
  });

  it('clamps to the largest size for measurements beyond the chart', () => {
    expect(recommendSize({ bust: 50, waist: 44, hips: 52, unit: 'in' })?.size).toBe('XL');
  });

  it('prefers the smaller size on an exact tie', () => {
    const chart: SizeChart = [
      { size: 'A', bust: { min: 30, max: 32 } },
      { size: 'B', bust: { min: 34, max: 36 } },
    ];
    expect(recommendSize({ bust: 33, waist: 28, hips: 38, unit: 'in' }, chart)?.size).toBe('A');
  });

  it('ignores dimensions a chart does not define', () => {
    const chart: SizeChart = [
      { size: 'S', bust: { min: 32, max: 35 } },
      { size: 'M', bust: { min: 36, max: 39 } },
    ];
    const result = recommendSize({ bust: 37, waist: 99, hips: 99, unit: 'in' }, chart);
    expect(result?.size).toBe('M');
    expect(result?.fits).toHaveLength(1);
  });

  it('returns null for missing or invalid measurements and for an empty chart', () => {
    expect(recommendSize({ bust: 0, waist: 28, hips: 38, unit: 'in' })).toBeNull();
    expect(recommendSize({ bust: Number.NaN, waist: 28, hips: 38, unit: 'in' })).toBeNull();
    expect(recommendSize({ bust: 36, waist: 28, hips: 38, unit: 'in' }, [])).toBeNull();
  });
});

describe('scoreSize', () => {
  it('gives +3 per dimension in range and subtracts the distance otherwise', () => {
    const m = STANDARD_US_CHART[2];
    expect(scoreSize({ bust: 36, waist: 28, hips: 38 }, m)).toBe(9);
    expect(scoreSize({ bust: 36, waist: 28, hips: 41 }, m)).toBe(3 + 3 - 2);
    expect(scoreSize({ bust: 34, waist: 28, hips: 38 }, m)).toBe(-2 + 3 + 3);
  });
});

describe('formatSizeRange', () => {
  it('shows inches as-is and converts to whole centimetres', () => {
    expect(formatSizeRange({ min: 34, max: 35 }, 'in')).toBe('34–35"');
    expect(formatSizeRange({ min: 34, max: 35 }, 'cm')).toBe('86–89 cm');
  });
});
