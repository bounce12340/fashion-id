import { STANDARD_US_CHART, formatSizeRange, recommendSize, resolveChart, scoreSize } from '../sizing';
import type { SizeChart } from '../sizing';

describe('recommendSize', () => {
  it('picks the size whose ranges contain every measurement', () => {
    const result = recommendSize({ bust: 36, waist: 28, hips: 38, unit: 'in' });
    expect(result?.size).toBe('M');
    expect(result?.outOfChart).toBeNull();
    expect(result?.fits.map((f) => [f.dimension, f.status])).toEqual([
      ['bust', 'within'],
      ['waist', 'within'],
      ['hips', 'within'],
    ]);
  });

  it('judges metric profiles in centimetres', () => {
    // 91.5cm / 71cm / 96.5cm ≈ 36.0in / 28.0in / 38.0in
    const result = recommendSize({ bust: 91.5, waist: 71, hips: 96.5, unit: 'cm' });
    expect(result?.size).toBe('M');
    expect(result?.fits[0]).toMatchObject({ value: 91.5, range: { min: 90, max: 95 } });
  });

  it.each([
    [{ bust: 91, waist: 71, hips: 96, unit: 'cm' }, 'M'],
    [{ bust: 33.5, waist: 25.5, hips: 35.5, unit: 'in' }, 'XS'],
  ] as const)('leaves no gap between sizes (regression: %j matched no range at all)', (body, size) => {
    const result = recommendSize(body);
    expect(result?.size).toBe(size);
    expect(result?.fits.map((f) => f.status)).toEqual(['within', 'within', 'within']);
  });

  it('every value inside the chart is within at least one displayed range', () => {
    for (const unit of ['in', 'cm'] as const) {
      const rows = resolveChart(STANDARD_US_CHART, unit);
      for (const dimension of ['bust', 'waist', 'hips'] as const) {
        const ranges = rows.flatMap((row) => row[dimension] ?? []);
        for (let i = ranges[0].min * 10; i <= ranges[ranges.length - 1].max * 10; i++) {
          expect({ value: i / 10, ok: ranges.some((r) => i / 10 >= r.min && i / 10 <= r.max) }).toEqual({ value: i / 10, ok: true });
        }
      }
    }
  });

  it('reports every dimension, not just bust', () => {
    // Bust and waist are M, hips are well above the M range.
    const result = recommendSize({ bust: 36, waist: 28, hips: 41, unit: 'in' });
    expect(result?.size).toBe('M');
    const hips = result?.fits.find((f) => f.dimension === 'hips');
    expect(hips).toMatchObject({ status: 'above', range: { min: 37.5, max: 39.5 }, position: 1 });
    const bust = result?.fits.find((f) => f.dimension === 'bust');
    expect(bust).toMatchObject({ status: 'within', position: 0.25 });
  });

  it('flags measurements below the chart', () => {
    const result = recommendSize({ bust: 30, waist: 24, hips: 34, unit: 'in' });
    expect(result?.size).toBe('XS');
    expect(result?.outOfChart).toBe('below');
    expect(result?.fits[0]).toMatchObject({ dimension: 'bust', status: 'below', position: 0 });
  });

  it('clamps to the largest size beyond the chart and says so', () => {
    expect(recommendSize({ bust: 50, waist: 44, hips: 52, unit: 'in' })).toMatchObject({ size: 'XL', outOfChart: 'above' });
  });

  it('lets the larger overshoot decide when measurements leave the chart on both sides', () => {
    expect(recommendSize({ bust: 31, waist: 30, hips: 50, unit: 'in' })?.outOfChart).toBe('above');
    expect(recommendSize({ bust: 25, waist: 30, hips: 46, unit: 'in' })?.outOfChart).toBe('below');
  });

  it('prefers the smaller size on an exact tie', () => {
    const chart: SizeChart = {
      unit: 'in',
      rows: [
        { size: 'A', bust: { min: 30, max: 32 } },
        { size: 'B', bust: { min: 34, max: 36 } },
      ],
    };
    expect(recommendSize({ bust: 33, waist: 28, hips: 38, unit: 'in' }, chart)?.size).toBe('A');
  });

  it('ignores dimensions a chart does not define', () => {
    const chart: SizeChart = {
      unit: 'in',
      rows: [
        { size: 'S', bust: { min: 32, max: 35 } },
        { size: 'M', bust: { min: 36, max: 39 } },
      ],
    };
    const result = recommendSize({ bust: 37, waist: 99, hips: 99, unit: 'in' }, chart);
    expect(result?.size).toBe('M');
    expect(result?.outOfChart).toBeNull();
    expect(result?.fits).toHaveLength(1);
  });

  it('accepts a chart in another unit than the profile', () => {
    const chart: SizeChart = {
      unit: 'cm',
      rows: [
        { size: '36', waist: { min: 64, max: 68 } },
        { size: '38', waist: { min: 68, max: 72 } },
      ],
    };
    expect(recommendSize({ bust: 36, waist: 28, hips: 38, unit: 'in' }, chart)).toMatchObject({
      size: '38',
      fits: [{ dimension: 'waist', status: 'within', range: { min: 26.8, max: 28.3 } }],
    });
  });

  it('returns null for missing or invalid measurements and for an empty chart', () => {
    expect(recommendSize({ bust: 0, waist: 28, hips: 38, unit: 'in' })).toBeNull();
    expect(recommendSize({ bust: Number.NaN, waist: 28, hips: 38, unit: 'in' })).toBeNull();
    expect(recommendSize({ bust: 36, waist: 28, hips: 38, unit: 'in' }, { unit: 'in', rows: [] })).toBeNull();
    expect(recommendSize({ bust: 36, waist: 28, hips: 38, unit: 'in' }, { unit: 'in', rows: [{ size: 'S' }] })).toBeNull();
  });
});

describe('resolveChart', () => {
  it('splits gaps in the middle and keeps the outer limits', () => {
    expect(resolveChart(STANDARD_US_CHART, 'in').map((row) => row.bust)).toEqual([
      { min: 32, max: 33.5 },
      { min: 33.5, max: 35.5 },
      { min: 35.5, max: 37.5 },
      { min: 37.5, max: 40.5 },
      { min: 40.5, max: 43 },
    ]);
    expect(STANDARD_US_CHART.rows[0].bust).toEqual({ min: 32, max: 33 }); // not mutated
  });

  it('leaves touching and overlapping ranges as entered', () => {
    const chart: SizeChart = {
      unit: 'cm',
      rows: [
        { size: '1', waist: { min: 60, max: 66 } },
        { size: '2', waist: { min: 64, max: 70 } },
        { size: '3', waist: { min: 70, max: 74 } },
      ],
    };
    expect(resolveChart(chart, 'cm')).toEqual(chart.rows);
  });
});

describe('scoreSize', () => {
  it('gives +3 per dimension in range and subtracts the distance in inches otherwise', () => {
    const m = STANDARD_US_CHART.rows[2];
    expect(scoreSize({ bust: 36, waist: 28, hips: 38 }, m, 'in')).toBe(9);
    expect(scoreSize({ bust: 36, waist: 28, hips: 41 }, m, 'in')).toBe(3 + 3 - 2);
    expect(scoreSize({ bust: 34, waist: 28, hips: 38 }, m, 'in')).toBe(-2 + 3 + 3);
    expect(scoreSize({ bust: 90, waist: 0, hips: 0 }, { size: 'S', bust: { min: 80, max: 84.92 } }, 'cm')).toBeCloseTo(-2);
  });
});

describe('formatSizeRange', () => {
  it('formats ranges that are already in the shown unit', () => {
    expect(formatSizeRange({ min: 33.5, max: 35.5 }, 'in')).toBe('33.5–35.5 in');
    expect(formatSizeRange({ min: 85, max: 90 }, 'cm')).toBe('85–90 cm');
    expect(formatSizeRange({ min: 85, max: 90 })).toBe('85–90');
  });
});
