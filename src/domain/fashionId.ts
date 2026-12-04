/** No 0/O/1/I to avoid look-alike characters when the ID is read aloud or typed. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ID_LENGTH = 6;
const PREFIX = 'FID-';

/** Generates e.g. "FID-K7P2QX". `random` is injectable so tests are deterministic. */
export function generateFashionId(random: () => number = Math.random): string {
  let result = PREFIX;
  for (let i = 0; i < ID_LENGTH; i++) {
    const index = Math.min(ALPHABET.length - 1, Math.floor(random() * ALPHABET.length));
    result += ALPHABET.charAt(index);
  }
  return result;
}

export function isFashionId(value: string): boolean {
  return new RegExp(`^${PREFIX}[${ALPHABET}]{${ID_LENGTH}}$`).test(value);
}
