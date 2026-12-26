import { parseEnv } from '../env';

const EMPTY = { tryOnProxyUrl: undefined, privacyPolicyUrl: undefined, termsUrl: undefined, showOutfits: undefined };

describe('parseEnv', () => {
  it('turns everything off by default', () => {
    expect(parseEnv(EMPTY, true)).toEqual({ tryOnProxyUrl: null, privacyPolicyUrl: null, termsUrl: null, showOutfits: false });
    expect(parseEnv({ ...EMPTY, tryOnProxyUrl: ' ', privacyPolicyUrl: '' }, false).tryOnProxyUrl).toBeNull();
  });

  it('accepts an http proxy only outside production', () => {
    const raw = { ...EMPTY, tryOnProxyUrl: ' http://192.168.1.20:8787/ ' };
    expect(parseEnv(raw, false).tryOnProxyUrl).toBe('http://192.168.1.20:8787');
    expect(parseEnv(raw, true).tryOnProxyUrl).toBeNull();
    expect(parseEnv({ ...EMPTY, tryOnProxyUrl: 'https://proxy.example.com//' }, true).tryOnProxyUrl).toBe('https://proxy.example.com');
  });

  it('accepts only https links, unchanged', () => {
    const links = { ...EMPTY, privacyPolicyUrl: 'https://example.com/privacy/', termsUrl: 'http://example.com/terms' };
    expect(parseEnv(links, false)).toMatchObject({ privacyPolicyUrl: 'https://example.com/privacy/', termsUrl: null });
  });

  it('shows outfits only for "1"', () => {
    expect(parseEnv({ ...EMPTY, showOutfits: '1' }, true).showOutfits).toBe(true);
    expect(parseEnv({ ...EMPTY, showOutfits: 'false' }, true).showOutfits).toBe(false);
  });
});
