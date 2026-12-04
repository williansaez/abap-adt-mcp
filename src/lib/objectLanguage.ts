/**
 * Language of a new object.
 *
 * abap-adt-api writes adtcore:language and adtcore:masterLanguage into the
 * creation request and falls back to "EN" when the caller names none. Its
 * positional createObject(...) cannot carry a language at all, so every object
 * used to be created with English as its original language, whatever language
 * the session was logged on in.
 *
 * Order: the language of the call, then the logon language of the destination
 * (`language` in systems.json, SAP_LANGUAGE), then nothing, which leaves the
 * library's "EN".
 */
const LANGUAGE_KEY = /^[A-Za-z0-9]{2}$/;

// BCP47 tags whose SAP key is not the upper-case primary subtag (SAP Note 73606, as listed by the ABAP file formats).
const REGIONAL: Record<string, string> = Object.fromEntries(('zh-sg:3C zh-hant:ZF nl-be:1D en-gb:6N en-au:1E en-bz:2E en-ca:3E en-hk:5E en-in:6E en-id:7E en-ie:8E en-jm:9E en-my:0E en-nz:1N'
  + ' en-ph:2N en-sg:3N en-za:4N en-tt:5N en-zw:7N fr-be:1F fr-cm:2F fr-ca:3F fr-cg:4F fr-ci:5F fr-ht:6F fr-lu:7F fr-ml:8F fr-mc:9F fr-ma:1H fr-re:2H fr-sn:3H fr-ch:4H'
  + ' de-at:1G de-li:2G de-lu:3G de-ch:4G it-ch:1I ms-bn:1M sr-cyrl:SR sr-latn:SH wen:SB dsb:DS hsb:HS es-ar:1S es-bo:2S es-cl:3S es-co:0S es-cr:4S es-do:5S es-ec:6S es-sv:7S'
  + ' es-gt:8S es-hn:9S es-mx:1X es-ni:2X es-pa:3X es-py:4X es-pe:5X es-pr:6X es-uy:7X es-ve:8X').split(' ').map(e => e.split(':') as [string, string]));

/**
 * SAP language key of a two-character key (EN, 6N) or a BCP47 tag as the JSON file formats write it
 * (en, en-GB, zh-Hant). A regional tag SAP has no key for falls back to its language (pt-BR -> PT).
 */
export function sapLanguageKey(tag: string): string | undefined {
  const t = String(tag).trim();
  if (LANGUAGE_KEY.test(t)) return t.toUpperCase();
  const known = REGIONAL[t.toLowerCase()];
  if (known) return known;
  const primary = t.match(/^([A-Za-z]{2})-[A-Za-z0-9-]+$/)?.[1];
  return primary?.toUpperCase();
}

export class InvalidLanguageError extends Error {}

function fromCall(name: 'language' | 'masterLanguage', value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const key = String(value).trim();
  // The library copies the value into an XML attribute as it is.
  const sap = sapLanguageKey(key);
  if (!sap) throw new InvalidLanguageError(`${name} must be an SAP language key such as EN, DE or PT, or a language tag such as en-GB (got "${key.slice(0, 20)}")`);
  return sap;
}

export function creationLanguage(adtclient: { language?: unknown }, args: { language?: unknown; masterLanguage?: unknown }): { language?: string; masterLanguage?: string } {
  const masterLanguage = fromCall('masterLanguage', args?.masterLanguage);
  let language = fromCall('language', args?.language);
  if (!language) {
    const logon = String(adtclient?.language ?? '').trim();
    if (LANGUAGE_KEY.test(logon)) language = logon.toUpperCase();
  }
  return { ...(language ? { language } : {}), ...(masterLanguage ? { masterLanguage } : {}) };
}
