/**
 * Repository objects of the ADT server-driven editor: application job catalog entries and templates,
 * number range objects, application log objects, change documents, business configuration objects
 * and the other types Eclipse edits as a form over a JSON source (ABAP file formats).
 *
 * They share one protocol, so one set of tools serves every type the system exposes:
 *   create   POST <collection>?corrNr=        blueSource envelope (blues v2 XML)
 *   content  <object>/source/main             JSON, schema at <object>/schema and <collection>/$schema
 *   actions  POST <object>/actions/<name>     actionInput with the JSON, answer carries the new JSON
 * Seen on an S/4HANA Cloud tenant; the collection of a type comes from ADT discovery, never from its name.
 */

export const BLUES_V2 = 'application/vnd.sap.adt.blues.v2+xml';
export const BLUES_ACCEPT = `${BLUES_V2}, application/vnd.sap.adt.blues.v1+xml;q=0.9, application/xml;q=0.5`;
export const NEW_SCHEMA_REL = 'http://www.sap.com/adt/categories/objects/new/schema/additional';
export const ACTION_REL = 'http://www.sap.com/adt/relations/objecttypeactions/';
export const ACTION_INPUT = 'application/vnd.sap.adt.serverdriven.actions.model.input.v1+xml';
export const ACTION_RESULT = 'application/vnd.sap.adt.serverdriven.actions.model.result.v1+xml';
export const SERVERDRIVEN_JSON = 'application/vnd.sap.adt.serverdriven.schema.v1+json; framework=newObjectTypes.v1, application/json;q=0.5';

const TYPE = /^[A-Z0-9]{4}(\/[A-Z0-9]{1,4})?$/;
const NAME = /^[A-Z0-9_/]{1,40}$/;
const PACKAGE = /^[$A-Z0-9_/]{1,30}$/;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function jsonObjectType(raw: unknown): string {
  const t = String(raw || '').trim().toUpperCase();
  if (!TYPE.test(t)) throw new Error(`type must be an object type such as SAJC, SAJT or NROB/NRO (got "${raw}")`);
  return t;
}

export function jsonObjectName(raw: unknown): string {
  const n = String(raw || '').trim().toUpperCase();
  if (!NAME.test(n)) throw new Error(`name must be 1 to 40 characters A-Z, 0-9, _ or / (got "${raw}")`);
  return n;
}

export function packageName(raw: unknown): string {
  const p = String(raw || '').trim().toUpperCase();
  if (!PACKAGE.test(p)) throw new Error(`packageName must be a package name (got "${raw}")`);
  return p;
}

export interface DiscoveryLike {
  collection: Array<{ href: string; title?: string; templateLinks: Array<{ rel: string; template: string; title?: string; type?: string }> }>;
}

export interface JsonCollection {
  type: string;
  title?: string;
  collectionUrl: string;
  /** <collection>/$new/schema when the creation wizard of the type asks for more than name and package. */
  newSchemaUrl?: string;
}

/**
 * The collection of a type, from the link relation ADT publishes for its objects:
 * http://www.sap.com/wbobj/<area>/<type>/properties (SAJC -> .../applicationjobs/sajc/properties).
 * A type with a subtype is published under both spellings across types, so NROB/NRO matches nrobnro and nrob.
 */
export function findJsonCollection(discovery: DiscoveryLike[], rawType: unknown): JsonCollection | undefined {
  const type = jsonObjectType(rawType);
  const keys = [type.replace('/', '').toLowerCase(), type.split('/')[0].toLowerCase()];
  for (const key of keys) {
    const rel = new RegExp(`/wbobj/[^/]+/${key}/properties$`, 'i');
    for (const d of discovery) {
      for (const c of d.collection || []) {
        if (!(c.templateLinks || []).some(l => rel.test(l.rel))) continue;
        const extra = c.templateLinks.find(l => l.rel === NEW_SCHEMA_REL);
        return { type, title: c.title, collectionUrl: c.href, ...(extra ? { newSchemaUrl: extra.template.replace(/\{.*$/, '') } : {}) };
      }
    }
  }
  return undefined;
}

export const jsonObjectUrl = (collectionUrl: string, name: string) => `${collectionUrl}/${encodeURIComponent(name.toLowerCase())}`;

export interface BlueCreateOptions {
  type: string;
  name: string;
  description: string;
  packageName: string;
  language?: string;
  responsible?: string;
}

/** Creation body: the adtcore header and the package. The content is written afterwards, as JSON. */
export function blueCreateBody(o: BlueCreateOptions): string {
  const lang = (o.language || 'EN').toUpperCase();
  return `<?xml version="1.0" encoding="UTF-8"?>`
    + `<blue:blueSource xmlns:blue="http://www.sap.com/wbobj/blue" xmlns:adtcore="http://www.sap.com/adt/core"`
    + ` adtcore:description="${esc(o.description)}" adtcore:language="${esc(lang)}" adtcore:name="${esc(o.name)}" adtcore:type="${esc(o.type)}"`
    + ` adtcore:masterLanguage="${esc(lang)}"${o.responsible ? ` adtcore:responsible="${esc(o.responsible)}"` : ''}>`
    + `<adtcore:packageRef adtcore:name="${esc(o.packageName)}"/></blue:blueSource>`;
}

/** Names of the actions an object offers, from the links of its blueSource document. */
export function objectActions(objectXml: string): Array<{ name: string; url: string; title?: string }> {
  const out: Array<{ name: string; url: string; title?: string }> = [];
  for (const m of String(objectXml || '').matchAll(/<atom:link\b[^>]*>/g)) {
    const rel = m[0].match(/\brel="([^"]*)"/)?.[1] ?? '';
    if (!rel.startsWith(ACTION_REL)) continue;
    const href = m[0].match(/\bhref="([^"]*)"/)?.[1];
    if (!href) continue;
    const title = m[0].match(/\btitle="([^"]*)"/)?.[1];
    out.push({ name: rel.slice(ACTION_REL.length), url: unesc(href), ...(title ? { title: unesc(title) } : {}) });
  }
  return out;
}

/** Input of an action: the JSON the editor holds, and which version of the object it belongs to. */
export function actionInputBody(json: string, version: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>`
    + `<actions:actionInput xmlns:actions="http://www.sap.com/adt/actions" xmlns:genericui="http://www.sap.com/adt/genericui" xmlns:adtcore="http://www.sap.com/adt/core">`
    + `<genericui:modelInstance><genericui:source><adtcore:content adtcore:type="application/json">${esc(json)}</adtcore:content></genericui:source>`
    + `<genericui:context><genericui:contextEntry key="model_version" value="${esc(version)}"/></genericui:context></genericui:modelInstance>`
    + `</actions:actionInput>`;
}

export interface ActionResult {
  status: string;
  message?: string;
  /** The JSON the action returns for the editor, when it changes the content. Not saved by the action. */
  content?: string;
}

export function parseActionResult(xml: string): ActionResult {
  const text = String(xml || '');
  const status = text.match(/<(?:[\w.-]+:)?actionResult\b[^>]*\bstatus="([^"]*)"/)?.[1] ?? 'OK';
  const message = text.match(/<(?:[\w.-]+:)?shortText(?:\s[^>]*)?>([^<]*)</)?.[1];
  const content = text.match(/<(?:[\w.-]+:)?content\b([^>]*)>([^<]*)</);
  const out: ActionResult = { status, ...(message ? { message: unesc(message) } : {}) };
  if (content && content[2].trim()) {
    out.content = /\bencoding="base64"/.test(content[1]) ? Buffer.from(content[2].trim(), 'base64').toString('utf8') : unesc(content[2]);
  }
  return out;
}
