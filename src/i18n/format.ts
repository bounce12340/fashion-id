import type { MeasurementError } from '@/domain/measurements';
import type { SizeChartError } from '@/domain/sizeCharts';
import type { FitDimension, FitStatus } from '@/domain/sizing';
import type { GarmentCategory, ReportReason, TryOnErrorCode } from '@/domain/tryon';
import type { BodyRatio, PhotoSlot, StyleTag, Unit } from '@/domain/types';
import type { Language, Translations } from './translations';

type Key = keyof Translations;

/** Replaces `{name}` placeholders. Unknown placeholders are left untouched. */
export function format(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match,
  );
}

// Domain value -> translation key maps. `Record<Union, Key>` makes tsc fail if a value has no label.

const STYLE_TAG_KEYS: Record<StyleTag, Key> = {
  Casual: 'style_Casual',
  Minimalist: 'style_Minimalist',
  Bold: 'style_Bold',
  Romantic: 'style_Romantic',
  Formal: 'style_Formal',
  Streetwear: 'style_Streetwear',
};

const BODY_RATIO_KEYS: Record<BodyRatio, Key> = {
  longer_torso: 'meas_longerTorso',
  equal: 'meas_equal',
  longer_legs: 'meas_longerLegs',
};

const CATEGORY_KEYS: Record<GarmentCategory, Key> = {
  tops: 'tryon_catTops',
  bottoms: 'tryon_catBottoms',
  dresses: 'tryon_catDresses',
  outerwear: 'tryon_catOuterwear',
};

const PHOTO_SLOT_KEYS: Record<PhotoSlot, Key> = {
  front: 'photos_front',
  side: 'photos_side',
  back: 'photos_back',
};

const FIT_DIMENSION_KEYS: Record<FitDimension, Key> = {
  bust: 'size_bustHeader',
  waist: 'size_waistHeader',
  hips: 'size_hipsHeader',
};

const FIT_NOTE_KEYS: Record<FitStatus, Key> = {
  within: 'size_noteWithin',
  above: 'size_noteAbove',
  below: 'size_noteBelow',
};

const TRYON_ERROR_KEYS: Record<TryOnErrorCode, Key> = {
  not_configured: 'tryon_errNotConfigured',
  network: 'tryon_errNetwork',
  unconfirmed: 'tryon_errUnconfirmed',
  rate_limited: 'tryon_errRateLimited',
  daily_limit: 'tryon_errDailyLimit',
  busy: 'tryon_errBusy',
  image_too_large: 'tryon_errImageTooLarge',
  invalid_image: 'tryon_errInvalidImage',
  no_product_image: 'tryon_errNoProductImage',
  server: 'tryon_errServer',
  invalid_response: 'tryon_errServer',
  failed: 'tryon_errFailed',
  timeout: 'tryon_errTimeout',
  aborted: 'common_error',
};

const REPORT_REASON_KEYS: Record<ReportReason, Key> = {
  inappropriate: 'report_inappropriate',
  wrong_body: 'report_wrongBody',
  offensive: 'report_offensive',
  other: 'report_other',
};

const LOCALE_TAGS: Record<Language, string> = { en: 'en', zhTW: 'zh-TW', zhCN: 'zh-CN', ko: 'ko', ja: 'ja' };

export const styleTagLabel = (t: Translations, tag: StyleTag): string => t[STYLE_TAG_KEYS[tag]];
export const bodyRatioLabel = (t: Translations, ratio: BodyRatio): string => t[BODY_RATIO_KEYS[ratio]];
export const categoryLabel = (t: Translations, category: GarmentCategory): string => t[CATEGORY_KEYS[category]];
export const photoSlotLabel = (t: Translations, slot: PhotoSlot): string => t[PHOTO_SLOT_KEYS[slot]];
export const fitDimensionLabel = (t: Translations, dimension: FitDimension): string => t[FIT_DIMENSION_KEYS[dimension]];
export const fitNoteTemplate = (t: Translations, status: FitStatus): string => t[FIT_NOTE_KEYS[status]];
export const tryOnErrorMessage = (t: Translations, code: TryOnErrorCode): string => t[TRYON_ERROR_KEYS[code]];
export const reportReasonLabel = (t: Translations, reason: ReportReason): string => t[REPORT_REASON_KEYS[reason]];
export const unitLabel = (t: Translations, unit: Unit): string => (unit === 'in' ? t.unit_imperial : t.unit_metric);

export function measurementErrorMessage(t: Translations, error: MeasurementError, unit: Unit): string {
  switch (error.code) {
    case 'required':
      return t.meas_errRequired;
    case 'not_a_number':
      return t.meas_errNotNumber;
    case 'out_of_range':
      return format(t.meas_errRange, { min: error.min, max: error.max, unit });
  }
}

export function sizeChartErrorMessage(t: Translations, error: SizeChartError, unit: Unit): string {
  switch (error.code) {
    case 'too_long':
      return format(t.charts_errTooLong, { max: error.max });
    case 'min_above_max':
      return t.charts_errMinAboveMax;
    case 'no_rows':
      return t.charts_errNoRows;
    case 'too_many_rows':
      return format(t.charts_errTooManyRows, { max: error.max });
    case 'no_ranges':
      return t.charts_errNoRanges;
    default:
      return measurementErrorMessage(t, error, unit);
  }
}

/** Local date and time in the UI language, which can differ from the device language. */
export function formatDateTime(language: Language, epochMs: number): string {
  return new Date(epochMs).toLocaleString(LOCALE_TAGS[language], { dateStyle: 'medium', timeStyle: 'short' });
}
