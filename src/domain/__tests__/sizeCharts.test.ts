import {
  MAX_CHART_ROWS,
  MAX_CUSTOM_CHARTS,
  emptySizeChartRow,
  parseStoredSizeCharts,
  toSizeChartForm,
  upsertSizeChart,
  validateSizeChartForm,
} from '../sizeCharts';
import type { CustomSizeChart, SizeChartFormRow } from '../sizeCharts';

function row(size: string, ranges: Partial<SizeChartFormRow['ranges']> = {}): SizeChartFormRow {
  return { size, ranges: { ...emptySizeChartRow().ranges, ...ranges } };
}

const CHART: CustomSizeChart = {
  id: 'c1',
  name: 'My shop',
  unit: 'cm',
  rows: [{ size: '36', bust: { min: 80, max: 84 } }, { size: '38', bust: { min: 84, max: 88 }, hips: { min: 92, max: 96.5 } }],
};

describe('validateSizeChartForm', () => {
  it('returns a clean chart and ignores blank rows', () => {
    const result = validateSizeChartForm({
      name: ' My shop ',
      unit: 'cm',
      rows: [
        row(' 36 ', { bust: { min: '80', max: '84' } }),
        emptySizeChartRow(),
        row('38', { bust: { min: '84', max: '88' }, hips: { min: '92', max: '96,5' } }),
      ],
    });
    const { id: _id, ...draft } = CHART;
    expect(result).toEqual({ ok: true, chart: draft });
    expect(validateSizeChartForm(toSizeChartForm(CHART))).toEqual(result);
  });

  it('collects every problem with its position', () => {
    const result = validateSizeChartForm({
      name: ' ',
      unit: 'cm',
      rows: [
        row('', { bust: { min: '84', max: '80' } }),
        row('38', { bust: { min: '84', max: '' }, waist: { min: 'x', max: '70' }, hips: { min: '36', max: '38' } }),
        row('40'),
        row('a much too long label', { bust: { min: '90', max: '94' } }),
      ],
    });
    expect(result).toEqual({
      ok: false,
      errors: {
        name: { code: 'required' },
        '0.size': { code: 'required' },
        '0.bust': { code: 'min_above_max' },
        '1.bust': { code: 'required' },
        '1.waist': { code: 'not_a_number' },
        '1.hips': { code: 'out_of_range', min: 50, max: 220 },
        '2': { code: 'no_ranges' },
        '3.size': { code: 'too_long', max: 12 },
      },
    });
  });

  it('needs at least one row and limits the number of rows', () => {
    expect(validateSizeChartForm({ name: 'A', unit: 'in', rows: [emptySizeChartRow()] })).toEqual({
      ok: false,
      errors: { rows: { code: 'no_rows' } },
    });
    const rows = Array.from({ length: MAX_CHART_ROWS + 1 }, (_, i) => row(String(i), { bust: { min: '30', max: '31' } }));
    expect(validateSizeChartForm({ name: 'A', unit: 'in', rows })).toMatchObject({ errors: { rows: { code: 'too_many_rows' } } });
  });
});

describe('parseStoredSizeCharts', () => {
  it('round-trips valid charts', () => {
    expect(parseStoredSizeCharts(JSON.parse(JSON.stringify([CHART])))).toEqual([CHART]);
  });

  it.each([
    ['no list', null],
    ['no id', [{ ...CHART, id: '' }]],
    ['no name', [{ ...CHART, name: undefined }]],
    ['unknown unit', [{ ...CHART, unit: 'mm' }]],
    ['no rows', [{ ...CHART, rows: [] }]],
    ['a row without ranges', [{ ...CHART, rows: [...CHART.rows, { size: '40' }] }]],
    ['a reversed range', [{ ...CHART, rows: [{ size: '36', bust: { min: 84, max: 80 } }] }]],
    ['a NaN range', [{ ...CHART, rows: [{ size: '36', bust: { min: null, max: 80 } }] }]],
  ])('drops charts with %s', (_name, raw) => {
    expect(parseStoredSizeCharts(raw)).toEqual([]);
  });
});

describe('upsertSizeChart', () => {
  it('adds up to the limit, but can still replace', () => {
    let charts: CustomSizeChart[] = [];
    for (let i = 0; i < MAX_CUSTOM_CHARTS; i++) charts = upsertSizeChart(charts, { ...CHART, id: String(i) }) ?? [];
    expect(charts).toHaveLength(MAX_CUSTOM_CHARTS);
    expect(upsertSizeChart(charts, { ...CHART, id: 'extra' })).toBeNull();
    expect(upsertSizeChart(charts, { ...CHART, id: '3', name: 'New' })?.[3].name).toBe('New');
  });
});
