import { Colors } from '@/theme/colors';

/** WCAG 2 的相對亮度與對比。 */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

it.each([
  ['medGray', 'ivory'],
  ['medGray', 'white'],
  ['medGray', 'lightGray'],
  ['goldText', 'ivory'],
  ['goldText', 'white'],
  ['error', 'ivory'],
  ['error', 'white'],
  ['gold', 'black'],
  ['black', 'gold'],
  ['mutedOnBlack', 'black'],
] as const)('%s 文字在 %s 背景上看得清楚', (text, background) => {
  expect(contrast(Colors[text], Colors[background])).toBeGreaterThanOrEqual(4.5);
});
