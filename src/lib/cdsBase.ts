/**
 * What a CDS view reads. With deniedTables on a destination, a view over a
 * denied table would hand out the same rows under another name, so the policy
 * follows every name a query reads down to its tables: FROM and JOIN sources,
 * the target of a projection, and the associations whose fields the view (or
 * the query) reaches through a path. Closed: whatever cannot be followed
 * (a table function, a custom entity, a DDIC view, a failed read) is refused.
 */
export type DataSource = { kind: 'table' } | { kind: 'ddl'; source: string } | { kind: 'unknown'; why: string };
export type SourceLookup = (name: string) => Promise<DataSource>;

const NAME = '([A-Za-z_/][\\w/]*)';
const CARD = '(?:(?:exact\\s+)?(?:one|many)\\s+to\\s+(?:exact\\s+)?(?:one|many)\\s+)?';
// `source` names a view only inside hierarchy( ... ); elsewhere it is an ordinary field name.
const ALWAYS = [new RegExp(`\\b(?:from|join)[\\s(]+${NAME}`, 'gi'), new RegExp(`\\bprojection\\s+on\\s+${NAME}`, 'gi'), new RegExp(`\\bhierarchy\\s*\\([\\s\\S]*?\\bsource\\s+${NAME}`, 'gi')];
const ASSOCIATION = new RegExp(`\\b(?:association|composition)\\b(?:\\s*\\[[^\\]]*\\])?\\s+(?:of|to)\\s+${CARD}(?:parent\\s+)?${NAME}(?:\\s+as\\s+(\\w+))?`, 'gi');
const REDIRECT = new RegExp(`\\bredirected\\s+to\\s+(?:composition\\s+child\\s+|parent\\s+)?${NAME}`, 'gi');
const escapeRe = (s: string) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
const DEFINES = (name: string) => new RegExp(`\\b(?:view(?:\\s+entity)?|hierarchy|function|entity)\\s+${escapeRe(name)}(?![\\w/])`, 'i');

/** A DDL source without its comments, with every string literal emptied (one pass: a comment mark inside a literal is text, and the reverse). */
const bare = (ddl: string) => String(ddl || '').replace(/'[^'\n]*'|\/\*[\s\S]*?\*\/|(?:\/\/|--).*$/gm, (m) => (m[0] === "'" ? "''" : ' '));

/**
 * The names one DDL source reads, or why they cannot be told. An association counts when the view
 * reads through it or exposes it: a view on top, or a path in the query, reads the exposed ones.
 */
export function ddlReads(ddl: string): { names: string[] } | { unresolved: string } {
  const text = bare(ddl);
  const implemented = /\bdefine\s+(?:root\s+)?(table\s+function|custom\s+entity)\b/i.exec(text);
  if (implemented) return { unresolved: `it is a ${implemented[1].toLowerCase().replace(/\s+/g, ' ')}, implemented in ABAP` };
  const names = new Set<string>();
  for (const re of ALWAYS) for (const m of text.matchAll(re)) names.add(m[1].toUpperCase());
  // Associations are declared before the element list; a name in or after the list reads or exposes them.
  const elements = text.slice(Math.max(0, text.indexOf('{')));
  for (const m of text.matchAll(ASSOCIATION)) {
    if (new RegExp(`(?<![\\w/])${escapeRe(m[2] || m[1])}(?![\\w/])`, 'i').test(elements)) names.add(m[1].toUpperCase());
  }
  for (const m of text.matchAll(REDIRECT)) names.add(m[1].toUpperCase());
  // shortcut: a view extension (extend view) in another DDL source is not read, upgrade when ADT names the extensions of a view
  return names.size ? { names: [...names] } : { unresolved: 'its DDL source names no table or view' };
}

const MAX_DEPTH = 10;
const MAX_LOOKUPS = 150;

/** Every name reached from `roots` (views and tables alike, the roots included), or why the walk stopped. */
export async function reachedNames(roots: string[], lookup: SourceLookup): Promise<{ names: string[] } | { unresolved: string }> {
  const seen = new Set<string>();
  let level = [...new Set(roots.map((r) => r.toUpperCase()))];
  for (let depth = 0; level.length; depth++) {
    if (depth > MAX_DEPTH) return { unresolved: `the views under ${roots.join(', ')} are nested deeper than ${MAX_DEPTH} levels` };
    const next: string[] = [];
    for (const name of level) {
      if (seen.has(name)) continue;
      if (seen.size >= MAX_LOOKUPS) return { unresolved: `${roots.join(', ')} reads more than ${MAX_LOOKUPS} views and tables` };
      seen.add(name);
      const found = await lookup(name);
      if (found.kind === 'unknown') return { unresolved: `${name}: ${found.why}` };
      if (found.kind === 'table') continue;
      if (!DEFINES(name).test(bare(found.source))) return { unresolved: `${name}: the DDL source of that name defines another entity` };
      const reads = ddlReads(found.source);
      if ('unresolved' in reads) return { unresolved: `${name}: ${reads.unresolved}` };
      next.push(...reads.names);
    }
    level = next;
  }
  return { names: [...seen] };
}

/**
 * Tells a table from a CDS view by asking the repository search, then reads the view's DDL source.
 * Nothing is cached: the agent can rewrite a view between two queries.
 */
export function adtLookup(client: { searchObject(query: string, type?: string, max?: number): Promise<any[]>; getObjectSource(url: string, options?: { version?: 'active' }): Promise<string> }): SourceLookup {
  return async (name) => {
    try {
      const hits = (await client.searchObject(name, undefined, 20)).filter((h) => String(h['adtcore:name']).toUpperCase() === name);
      const of = (prefix: string) => hits.find((h) => String(h['adtcore:type']).toUpperCase().startsWith(prefix));
      const ddl = of('DDLS') || of('STOB');
      if (ddl) {
        const uri = of('DDLS')?.['adtcore:uri'] || `/sap/bc/adt/ddic/ddl/sources/${encodeURIComponent(name.toLowerCase())}`;
        return { kind: 'ddl', source: await client.getObjectSource(`${uri}/source/main`, { version: 'active' }) };
      }
      if (of('TABL')) return { kind: 'table' };
      if (of('VIEW')) return { kind: 'unknown', why: 'it is a dictionary view; query the CDS view or its tables by name' };
      return { kind: 'unknown', why: 'the repository search found no table or CDS view with this name' };
    } catch (e: any) {
      return { kind: 'unknown', why: `SAP did not answer the lookup (${String(e?.message || e).slice(0, 120)})` };
    }
  };
}
