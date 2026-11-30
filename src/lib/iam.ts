/**
 * S/4HANA Cloud IAM objects in ADT: IAM Apps (SIA6), Business Catalogs (SIA1)
 * and the catalog-to-app assignments (SIA7). They live under
 * /sap/bc/adt/aps/cloud/iam/<type>/<name> and are served as
 * application/vnd.sap.adt.blues.v1+xml (seen on a Public Cloud tenant).
 */

export const IAM_BASE = '/sap/bc/adt/aps/cloud/iam';
export const BLUES_XML = 'application/vnd.sap.adt.blues.v1+xml';
export const IAM_TYPES = ['SIA6', 'SIA1', 'SIA7'] as const;
export type IamType = typeof IAM_TYPES[number];

const NAME = /^[A-Z0-9_/]{1,40}$/;

export function iamType(raw: unknown): IamType {
  const t = String(raw || '').toUpperCase() as IamType;
  if (!IAM_TYPES.includes(t)) throw new Error(`type must be one of ${IAM_TYPES.join(', ')} (got "${raw}")`);
  return t;
}

export function iamName(raw: unknown, what = 'name'): string {
  const n = String(raw || '').trim().toUpperCase();
  if (!NAME.test(n)) throw new Error(`${what} must be 1 to 40 characters A-Z, 0-9, _ or / (got "${raw}")`);
  return n;
}

export const iamCollectionUrl = (type: IamType) => `${IAM_BASE}/${type.toLowerCase()}`;
export const iamObjectUrl = (type: IamType, name: string) => `${iamCollectionUrl(type)}/${encodeURIComponent(name.toLowerCase())}`;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface IamCreateOptions {
  type: IamType;
  name: string;
  description: string;
  packageName: string;
  language?: string;
  appType?: string;          // SIA6
  businessCatalogId?: string; // SIA7
  appId?: string;             // SIA7
}

/** Creation body: the root element of the type with adtcore header, package and the key fields of its content. */
export function iamCreateBody(o: IamCreateOptions): string {
  const ns = o.type.toLowerCase();
  const lang = (o.language || 'EN').toUpperCase();
  let content: string;
  if (o.type === 'SIA6') content = `<${ns}:appID>${esc(o.name)}</${ns}:appID><${ns}:appType>${esc(o.appType || 'MBC')}</${ns}:appType>`;
  else if (o.type === 'SIA1') content = `<${ns}:businessCatalogID>${esc(o.name)}</${ns}:businessCatalogID>`;
  else content = `<${ns}:businessCatalogAppAssignmentID>${esc(o.name)}</${ns}:businessCatalogAppAssignmentID>`
    + `<${ns}:businessCatalogID>${esc(o.businessCatalogId || '')}</${ns}:businessCatalogID><${ns}:appID>${esc(o.appId || '')}</${ns}:appID>`;
  return `<?xml version="1.0" encoding="UTF-8"?>`
    + `<${ns}:${ns} xmlns:${ns}="http://www.sap.com/iam/${ns}" xmlns:adtcore="http://www.sap.com/adt/core"`
    + ` adtcore:description="${esc(o.description)}" adtcore:name="${esc(o.name)}" adtcore:type="${o.type}"`
    + ` adtcore:language="${lang}" adtcore:masterLanguage="${lang}">`
    + `<adtcore:packageRef adtcore:name="${esc(o.packageName)}"/>`
    + `<${ns}:content>${content}</${ns}:content></${ns}:${ns}>`;
}

/** Text of the first leaf element with this local name (any namespace prefix). */
export function xmlLeaf(xml: string, local: string): string | undefined {
  const m = String(xml || '').match(new RegExp(`<(?:[\\w.-]+:)?${local}(?:\\s[^>]*)?>([^<]*)</(?:[\\w.-]+:)?${local}>`));
  return m ? m[1] : undefined;
}

/** All leaf values of a local name, in document order. */
export function xmlLeaves(xml: string, local: string): string[] {
  const re = new RegExp(`<(?:[\\w.-]+:)?${local}(?:\\s[^>]*)?>([^<]*)</(?:[\\w.-]+:)?${local}>`, 'g');
  return [...String(xml || '').matchAll(re)].map(m => m[1]);
}

/** Refuses content whose root element or adtcore:name is not the object being written. */
export function checkIamContent(xml: string, type: IamType, name: string): void {
  const ns = type.toLowerCase();
  const root = String(xml || '').replace(/^\s*(<\?xml[^>]*\?>\s*)?/, '');
  if (!new RegExp(`^<${ns}:${ns}[\\s>]`).test(root)) throw new Error(`content must be the <${ns}:${ns}> document of the object (read it first with getObjectSource on ${iamObjectUrl(type, name)})`);
  const n = root.match(/adtcore:name="([^"]*)"/)?.[1];
  if (!n || n.toUpperCase() !== name) throw new Error(`content is for "${n ?? '?'}", not for ${type} ${name}`);
}

/** Next free assignment name <CATALOG>_NNNN, from the IDs the catalog already has. */
export function nextAssignmentName(catalog: string, existing: string[]): string {
  const prefix = `${catalog}_`;
  const used = existing.map(e => e.toUpperCase()).filter(e => e.startsWith(prefix)).map(e => parseInt(e.slice(prefix.length), 10)).filter(Number.isFinite);
  return `${prefix}${String((used.length ? Math.max(...used) : 0) + 1).padStart(4, '0')}`;
}

/** The <sia6:service> element for the IAM App content, built from a service/detail answer. */
export function serviceElement(detailXml: string): string {
  // Leaf text is still XML-escaped as SAP sent it, so it goes back unchanged.
  const f = (k: string) => xmlLeaf(detailXml, k) ?? '';
  const leaf = (k: string) => { const v = f(k); return v ? `<sia6:${k}>${v}</sia6:${k}>` : `<sia6:${k}/>`; };
  return `<sia6:service>${['srvcType', 'srvcName', 'relServiceName', 'relServiceType', 'typeText', 'srvcDescription', 'uiadSource', 'transactionCodeSource'].map(leaf).join('')}</sia6:service>`;
}
