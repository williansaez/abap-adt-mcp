/**
 * ADT deletion check (POST /sap/bc/adt/deletion/check), the call behind Eclipse's Delete dialog. Read only:
 * it says per object whether it can be deleted and why not (a package that still holds objects, a
 * locking request, references), which is what to read when deleteObject is refused.
 */
const esc = (v: string) => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!));

export function buildDeletionCheckXml(uris: string[]): string {
  return '<?xml version="1.0" encoding="UTF-8"?>'
    + '<del:checkRequest xmlns:del="http://www.sap.com/adt/deletion" xmlns:adtcore="http://www.sap.com/adt/core">'
    + uris.map(u => `<del:object adtcore:uri="${esc(u)}"/>`).join('')
    + '</del:checkRequest>';
}

const unesc = (v: string) => v.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const attrs = (tag: string) => Object.fromEntries([...tag.matchAll(/([\w-]+:)?([\w-]+)="([^"]*)"/g)].filter(m => m[1] !== 'xmlns:' && m[2] !== 'xmlns').map(m => [m[2], unesc(m[3])]));

/** One entry per del:object of the answer: its attributes, the locking request and every message text. */
export function parseDeletionCheck(xml: string): Array<Record<string, any>> {
  const out: Array<Record<string, any>> = [];
  for (const m of String(xml || '').matchAll(/<del:object\b([^>]*?)(\/>|>([\s\S]*?)<\/del:object>)/g)) {
    const body = m[3] || '';
    const entry: Record<string, any> = attrs(m[1]);
    const trkorr = /<del:trkorr>([^<]*)<\/del:trkorr>/.exec(body)?.[1];
    if (trkorr) entry.lockingTransport = trkorr.trim();
    const texts = [...body.matchAll(/<([\w-]+:)?(?:shortText|text|message|longText)\b[^>]*>([^<]+)</g)].map(t => unesc(t[2].trim())).filter(Boolean);
    const msgAttrs = [...body.matchAll(/<([\w-]+:)?message\b([^>]*)\/?>/g)].map(t => attrs(t[2])).filter(a => Object.keys(a).length);
    if (texts.length) entry.messages = [...new Set(texts)];
    if (msgAttrs.length) entry.messageDetails = msgAttrs;
    out.push(entry);
  }
  return out;
}
