import { buildOutfits, outfitTotal, sortOutfitsByStyle } from '../catalog';
import type { CatalogItem } from '../catalog';
import { generateFashionId, isFashionId } from '../fashionId';
import {
  applyProfileEdit,
  countPhotos,
  createProfile,
  hasValidMeasurements,
  parseStoredProfile,
  serializeProfileForExport,
  toDraft,
  withPhoto,
} from '../profile';
import type { ProfileDraft } from '../types';
import { fileExtension, imageExtension, isHttpsUrl, isImageFileUrl } from '../url';

const DRAFT: ProfileDraft = {
  firstName: 'Ava',
  unit: 'in',
  bust: 36,
  waist: 28,
  hips: 38,
  height: 65,
  bodyRatio: 'equal',
  styleTags: ['Casual', 'Bold'],
};

describe('fashionId', () => {
  it('generates FID-XXXXXX from the unambiguous alphabet', () => {
    for (let i = 0; i < 200; i++) expect(isFashionId(generateFashionId())).toBe(true);
    expect(generateFashionId(() => 0)).toBe('FID-AAAAAA');
    expect(generateFashionId(() => 0.999999)).toBe('FID-999999');
    expect(generateFashionId(() => 1)).toBe('FID-999999');
  });

  it('rejects look-alike characters and wrong shapes', () => {
    expect(isFashionId('FID-ABC0O1')).toBe(false);
    expect(isFashionId('FID-ABCDE')).toBe(false);
    expect(isFashionId('fid-ABCDEF')).toBe(false);
  });
});

describe('profile lifecycle', () => {
  const original = createProfile(DRAFT, 'FID-ABCDEF', { front: 'file:///docs/profile-photos/front-1.jpg' });

  it('creates a profile from a draft', () => {
    expect(original).toMatchObject({ fashionId: 'FID-ABCDEF', firstName: 'Ava', bust: 36 });
    expect(countPhotos(original)).toBe(1);
  });

  it('editing keeps the same Fashion ID and photos (regression: edit used to regenerate both)', () => {
    const edited = applyProfileEdit(original, { ...DRAFT, firstName: ' Ava B ', unit: 'cm', bust: 92, styleTags: ['Formal'] });
    expect(edited.fashionId).toBe(original.fashionId);
    expect(edited.photos).toEqual(original.photos);
    expect(edited).toMatchObject({ firstName: 'Ava B', unit: 'cm', bust: 92, styleTags: ['Formal'] });
    expect(original.bust).toBe(36); // not mutated
  });

  it('round-trips through toDraft', () => {
    expect(applyProfileEdit(original, toDraft(original))).toEqual(original);
  });

  it('sets and removes photos immutably', () => {
    const withSide = withPhoto(original, 'side', 'file:///docs/profile-photos/side-2.jpg');
    expect(countPhotos(withSide)).toBe(2);
    expect(countPhotos(withPhoto(withSide, 'front', null))).toBe(1);
    expect(countPhotos(original)).toBe(1);
  });

  it('exports JSON without photo paths', () => {
    const exported = JSON.parse(serializeProfileForExport(original, new Date('2026-01-02T03:04:05Z')));
    expect(exported.exportedAt).toBe('2026-01-02T03:04:05.000Z');
    expect(exported.profile.fashionId).toBe('FID-ABCDEF');
    expect(exported.photos).toEqual(['front']);
    expect(JSON.stringify(exported)).not.toContain('file://');
  });
});

describe('parseStoredProfile', () => {
  it('round-trips a saved profile', () => {
    const profile = createProfile(DRAFT, 'FID-ABCDEF', { back: 'back-1.jpg' });
    expect(parseStoredProfile(JSON.parse(JSON.stringify(profile)))).toEqual({
      ...profile,
      shoulderWidth: undefined,
      armLength: undefined,
    });
  });

  it('migrates the legacy shape and repairs NaN measurements', () => {
    // JSON.stringify(NaN) === 'null', which is what old builds wrote for non-numeric input.
    const legacy = {
      fashionId: 'FID-OLD234',
      firstName: 'Legacy',
      bust: null,
      waist: 28,
      hips: 'abc',
      height: 65,
      bodyRatio: 'nonsense',
      styleTags: ['Casual', 'Hacker'],
      unit: 'cm',
      frontPhoto: 'file:///cache/ImagePicker/a.jpg',
      weight: 60,
    };
    const parsed = parseStoredProfile(legacy);
    expect(parsed).toMatchObject({
      fashionId: 'FID-OLD234',
      bust: 0,
      waist: 28,
      hips: 0,
      bodyRatio: 'equal',
      styleTags: ['Casual'],
      unit: 'cm',
      photos: { front: 'file:///cache/ImagePicker/a.jpg' },
    });
    expect(parsed && hasValidMeasurements(parsed)).toBe(false);
  });

  it('treats height as optional', () => {
    const { height, ...withoutHeight } = createProfile(DRAFT, 'FID-ABCDEF');
    expect(parseStoredProfile({ ...withoutHeight, height })?.height).toBe(65);
    expect(parseStoredProfile(withoutHeight)?.height).toBeUndefined();
    expect(parseStoredProfile({ ...withoutHeight, height: 0 })?.height).toBeUndefined();
  });

  it.each([null, undefined, 'text', 42, [], {}, { fashionId: '' }, { fashionId: 7 }])('rejects %p', (raw) => {
    expect(parseStoredProfile(raw)).toBeNull();
  });
});

describe('url helpers', () => {
  it('accepts only full https URLs', () => {
    expect(isHttpsUrl(' https://www.zara.com/us/en/dress-p123.html?v1=2 ')).toBe(true);
    for (const bad of ['http://zara.com/x', 'zara.com/x', 'https://localhost', 'https://a b.com', 'file:///a.jpg', 'javascript:alert(1)', '']) {
      expect(isHttpsUrl(bad)).toBe(false);
    }
  });

  it('derives the extension and recognises image files', () => {
    expect(fileExtension('file:///a/b/photo.PNG?x=1')).toBe('png');
    expect(fileExtension('file:///a/b/photo')).toBeNull();
    expect(imageExtension('https://cdn.example.com/a/b.WebP?w=100')).toBe('webp');
    expect(imageExtension('https://cdn.example.com/a/b.heic')).toBeNull();
    expect(isImageFileUrl(' https://cdn.example.com/a.jpg#x ')).toBe(true);
    expect(isImageFileUrl('https://shop.example.com/product/123.html')).toBe(false);
    expect(isImageFileUrl('https://shop.example.com/p?img=a.jpg')).toBe(false);
  });
});

describe('catalog', () => {
  const item = (id: string, price: number): CatalogItem => ({
    id, name: id, brand: 'B', price, imageUrl: 'https://img.example.com/a.jpg', category: 'top', styleTags: [], affiliateUrl: 'https://shop.example.com',
  });

  it('resolves outfit items, dropping unknown ids and empty outfits', () => {
    const outfits = buildOutfits({
      items: [item('a', 10), item('b', 25)],
      outfits: [
        { id: 'o1', name: 'One', itemIds: ['a', 'missing', 'b'] },
        { id: 'o2', name: 'Empty', itemIds: ['missing'] },
      ],
    });
    expect(outfits).toHaveLength(1);
    expect(outfits[0].items.map((i) => i.id)).toEqual(['a', 'b']);
    expect(outfitTotal(outfits[0])).toBe(35);
  });

  it('sorts outfits by shared style tags and keeps the order of ties', () => {
    const outfit = (id: string, ...tags: CatalogItem['styleTags'][]) => ({
      id, name: id, items: tags.map((styleTags, i) => ({ ...item(`${id}${i}`, 1), styleTags })),
    });
    const outfits = [
      outfit('none', ['Formal']),
      outfit('one-a', ['Casual'], ['Casual']), // the same tag twice counts once
      outfit('two', ['Casual'], ['Bold', 'Romantic']),
      outfit('one-b', ['Bold']),
    ];
    const ids = (tags: CatalogItem['styleTags']) => sortOutfitsByStyle(outfits, tags).map((o) => o.id);
    expect(ids(['Casual', 'Bold'])).toEqual(['two', 'one-a', 'one-b', 'none']);
    expect(ids([])).toEqual(['none', 'one-a', 'two', 'one-b']);
    expect(outfits[0].id).toBe('none'); // not mutated
  });
});
