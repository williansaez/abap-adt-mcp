import { sapLanguageKey, creationLanguage, InvalidLanguageError } from '../objectLanguage';

describe('sapLanguageKey', () => {
  it('keeps SAP keys, including the ones with a digit', () => {
    expect([sapLanguageKey('en'), sapLanguageKey('PT'), sapLanguageKey('6n')]).toEqual(['EN', 'PT', '6N']);
  });

  it('maps the language tags of the JSON file formats', () => {
    expect([sapLanguageKey('en-GB'), sapLanguageKey('zh-Hant'), sapLanguageKey('sr-Latn'), sapLanguageKey('hsb')]).toEqual(['6N', 'ZF', 'SH', 'HS']);
  });

  it('falls back to the language of a regional tag SAP has no key for', () => {
    expect([sapLanguageKey('pt-BR'), sapLanguageKey('en-US')]).toEqual(['PT', 'EN']);
  });

  it('has no key for anything else', () => {
    expect([sapLanguageKey('english'), sapLanguageKey('e'), sapLanguageKey('EN"/>')]).toEqual([undefined, undefined, undefined]);
  });

  it('is what creationLanguage accepts from a call', () => {
    expect(creationLanguage({}, { language: 'en-GB' })).toEqual({ language: '6N' });
    expect(() => creationLanguage({}, { language: 'english' })).toThrow(InvalidLanguageError);
  });
});
