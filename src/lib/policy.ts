/**
 * Per-destination security policy, enforced by the server before a tool call
 * reaches SAP, independently of what the MCP host approves.
 *
 * Configured in systems.json under each destination:
 *   "policy": {
 *     "readOnly": true,                       // only read-only tools (plus login/logout/dropSession)
 *     "deniedTools": ["transportRelease", "toolset:git"],   // names, globs, or toolset:<name>
 *     "allowDataPreview": true,               // tableContents may read table and CDS rows (off unless stated)
 *     "allowFreeSql": true,                   // runQuery and tableContents with sqlQuery (off unless stated; implies allowDataPreview)
 *     "deniedTables": ["PA*", "HR*", "USR02"],
 *     "allowedTables": ["T00*", "Z*"],        // tableContents and runQuery read only these (closed list)
 *     "allowedPackages": ["Z*", "$*"],        // writes only inside these packages (closed mode)
 *     "allowedTransports": ["DEVK9*"],        // writes/releases only with these transports; no new ones
 *     "allowedExportPackages": ["Z*", "$*"]   // exportPackageSources only copies these packages to disk
 *   }
 * MCP_READ_ONLY=1 in the environment makes every destination readOnly.
 *
 * Reading business data is the one capability that is closed without a policy:
 * a destination that states neither allowDataPreview nor allowFreeSql refuses
 * tableContents and runQuery. MCP_ALLOW_DATA_PREVIEW=1 and MCP_ALLOW_FREE_SQL=1
 * set the default for destinations that do not state the key (src/lib/systems.ts);
 * a destination that states false stays closed.
 */

import { READ_ONLY_TOOLS, TOOLSETS, TOOL_ROUTES } from '../toolManifest.js';

/** Tool name -> toolset name, built once from the manifest. */
let toolsetIndex: Map<string, string> | undefined;
function toolsetOfTool(toolName: string): string | undefined {
  if (!toolsetIndex) {
    toolsetIndex = new Map();
    for (const [toolset, def] of Object.entries(TOOLSETS)) {
      for (const handler of def.handlers) for (const t of TOOL_ROUTES[handler] || []) toolsetIndex.set(t, toolset);
    }
  }
  return toolsetIndex.get(toolName);
}

/**
 * deniedTools entry match: a tool name or glob (`transportRelease`, `rapGen*`),
 * or `toolset:<name>` for every tool of a toolset (`toolset:git`). The abapGit
 * tools are not all git-prefixed (pushRepo, stageRepo, checkRepo, remoteRepoInfo,
 * switchRepoBranch), so `git*` alone leaves the push path open; `toolset:git`
 * closes it.
 */
function deniedToolMatches(patterns: string[] | undefined, toolName: string): boolean {
  if (!patterns?.length) return false;
  const toolset = toolsetOfTool(toolName);
  return patterns.some(p => {
    const m = /^toolset:(.+)$/i.exec(p.trim());
    if (m) return !!toolset && globMatch(m[1], toolset);
    return globMatch(p, toolName);
  });
}

export interface SystemPolicy {
  readOnly?: boolean;
  deniedTools?: string[];
  allowDataPreview?: boolean;
  allowFreeSql?: boolean;
  deniedTables?: string[];
  allowedTables?: string[];
  allowedPackages?: string[];
  allowedTransports?: string[];
  allowedExportPackages?: string[];
}

export type PolicyGate = 'readOnly' | 'deniedTools' | 'allowDataPreview' | 'allowFreeSql' | 'deniedTables' | 'allowedTables' | 'allowedPackages' | 'allowedTransports' | 'allowedExportPackages';

export interface PolicyDecision {
  allowed: boolean;
  gate?: PolicyGate;
  reason?: string;
}

/** Tools that never mutate SAP state and stay usable on a read-only destination (exportPackageSources only writes locally). */
const ALWAYS_ALLOWED = new Set(['login', 'logout', 'dropSession', 'listSystems', 'healthcheck', 'systemProfile', 'exportPackageSources']);

/** Write tools whose target package cannot be determined from their arguments: refused in closed allowedPackages mode. */
const UNRESOLVABLE_WRITES = new Set(['gitPullRepo', 'rapGenGenerate', 'rapGenRun', 'transportAddObjects', 'transportRemoveObjects', 'publishServiceBinding', 'unPublishServiceBinding', 'rapGenPublishService']);

/** Tools whose target object (by URL) decides the package for allowedPackages. */
const OBJECT_URL_ARGS: Record<string, string> = {
  setObjectSource: 'objectSourceUrl',
  editObjectSource: 'objectSourceUrl',
  setMethodSource: 'classUrl',
  atcApplyQuickfix: 'objectSourceUrl',
  deleteObject: 'objectUrl',
  lock: 'objectUrl',
  activateByName: 'objectUrl',
  setDomainProperties: 'domainUrl',
  setDataElementProperties: 'dataElementUrl',
  setTextElements: 'objectUrl',
  changePackagePreview: 'objectUrl',
  jsonObjectAction: 'objectUrl',
};

/** Tools that take a transport request as argument. */
const TRANSPORT_ARGS: Record<string, string> = {
  setObjectSource: 'transport', editObjectSource: 'transport', setMethodSource: 'transport', createObject: 'transport', deleteObject: 'transport',
  atcApplyQuickfix: 'transport', gitPullRepo: 'transport', gitCreateRepo: 'transport', rapGenGenerate: 'transport', rapGenRun: 'transport',
  createTestInclude: 'transport', runSnippet: 'transport', setDomainProperties: 'transport', setDataElementProperties: 'transport',
  setTextElements: 'transport', changePackagePreview: 'transport', createIamObject: 'transport', setIamObjectContent: 'transport',
  createJsonObject: 'transport', jsonObjectAction: 'transport',
  transportRelease: 'transportNumber', transportDelete: 'transportNumber', transportSetOwner: 'transportNumber',
  transportAddUser: 'transportNumber', transportRemoveObjects: 'transportNumber', transportAddObjects: 'transportNumber', transportSortAndCompress: 'transportNumber',
};

export function parsePolicy(raw: any): SystemPolicy | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const list = (v: any): string[] | undefined => Array.isArray(v) ? v.map(String).filter(Boolean) : (typeof v === 'string' ? v.split(',').map(s => s.trim()).filter(Boolean) : undefined);
  const bool = (v: any): boolean | undefined => v === undefined ? undefined : (v === true || /^(1|true|yes)$/i.test(String(v)));
  const p: SystemPolicy = {
    readOnly: bool(raw.readOnly),
    deniedTools: list(raw.deniedTools),
    allowDataPreview: bool(raw.allowDataPreview),
    allowFreeSql: bool(raw.allowFreeSql),
    deniedTables: list(raw.deniedTables),
    allowedTables: list(raw.allowedTables),
    allowedPackages: list(raw.allowedPackages),
    allowedTransports: list(raw.allowedTransports),
    allowedExportPackages: list(raw.allowedExportPackages),
  };
  return Object.values(p).some(v => v !== undefined) ? p : undefined;
}

/** Case-insensitive glob: * matches any run, ? one char. */
export function globMatch(pattern: string, value: string): boolean {
  const re = new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
  return re.test(value);
}
const matchesAny = (patterns: string[] | undefined, value: string) => !!patterns && patterns.some(p => globMatch(p, value));

/** Object URL (without /source/main, includes, fragments) from any object-ish URL. */
export function objectUrlOf(url: string): string {
  const clean = String(url || '').replace(/[#?].*$/, '').replace(/\/$/, '');
  // A program include is an object of its own (/programs/includes/<name>);
  // only class includes (/oo/classes/<name>/includes/<part>) are cut back.
  if (/^\/sap\/bc\/adt\/programs\/includes\/[^/]+$/i.test(clean)) return clean;
  return clean
    .replace(/\/(source\/main|includes\/[^/]+|source\/[^/]+)$/i, '')
    .replace(/\/$/, '');
}

/** Table names referenced by a SELECT (FROM / JOIN targets, joins with aliases). */
export function tablesInSql(sql: string): string[] {
  const names = new Set<string>();
  const re = /\b(?:from|join)[\s(]+([A-Za-z_/][\w/]*)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(sql || '')))) names.add(m[1].toUpperCase());
  return [...names];
}

/** What a query for rows reads; `unclear` when a FROM or JOIN has no name the scan can read (a comment in between, an unknown form). */
function rowSources(toolName: string, a: any): { tables: string[]; unclear: boolean; path: boolean } {
  const tables: string[] = [];
  if (toolName === 'tableContents' && a.ddicEntityName) tables.push(String(a.ddicEntityName).toUpperCase());
  // Literals are emptied first: a FROM inside one is text, not a source.
  const sql = String(a.sqlQuery || '').replace(/'[^']*'|`[^`]*`/g, "''");
  tables.push(...tablesInSql(sql));
  const keywords = (sql.match(/\b(?:from|join)\b/gi) || []).length;
  const named = (sql.match(/\b(?:from|join)[\s(]+[A-Za-z_/][\w/]*/gi) || []).length;
  return { tables, unclear: keywords !== named || !tables.length, path: sql.includes('\\') };
}

export interface PolicyContext {
  /** Resolve the package (DEVCLASS) of an existing object; undefined when unknown. */
  resolvePackage: (objectUrl: string) => Promise<string | undefined>;
  /** Every view and table the named ones read (src/lib/cdsBase.ts); absent where the caller cannot ask SAP. */
  reachedNames?: (roots: string[]) => Promise<{ names: string[] } | { unresolved: string }>;
}

/** Tools that return table or CDS rows, the business data of the system. */
const DATA_TOOLS = new Set(['tableContents', 'runQuery', 'logpointLogs']);

export interface DataAccess {
  allowDataPreview: boolean;
  allowFreeSql: boolean;
}

/**
 * Effective data access of a destination. Both are off unless stated.
 * allowFreeSql: true implies allowDataPreview (SQL is a superset of reading a
 * named table); an explicit allowDataPreview: false closes both.
 */
export function dataAccess(policy: SystemPolicy | undefined): DataAccess {
  const preview = policy?.allowDataPreview ?? (policy?.allowFreeSql === true);
  return { allowDataPreview: preview, allowFreeSql: preview && policy?.allowFreeSql === true };
}

export function summarizePolicy(policy: SystemPolicy | undefined): Record<string, unknown> | undefined {
  if (!policy) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(policy)) if (v !== undefined) out[k] = v;
  return out;
}

/**
 * Decide whether `toolName(args)` may run on a destination with `policy`.
 * Gates run in order: readOnly, deniedTools, allowedExportPackages, allowFreeSql, allowDataPreview,
 * deniedTables, allowedTables, allowedPackages (closed: unknown package => denied),
 * allowedTransports. A destination without a policy passes every gate except
 * the two data gates, which are closed until the policy opens them.
 */
export async function evaluatePolicy(
  policy: SystemPolicy | undefined, toolName: string, args: any, ctx: PolicyContext
): Promise<PolicyDecision> {
  if (!policy) policy = {};
  const a = args || {};
  const deny = (gate: PolicyGate, reason: string): PolicyDecision => ({ allowed: false, gate, reason });

  if (policy.readOnly && !READ_ONLY_TOOLS.has(toolName) && !ALWAYS_ALLOWED.has(toolName)) {
    return deny('readOnly', `${toolName} is a write tool and the destination is readOnly`);
  }
  if (deniedToolMatches(policy.deniedTools, toolName)) {
    return deny('deniedTools', `${toolName} is listed in deniedTools`);
  }
  // shortcut: only the package named in the call is checked; sub-packages of a recursive export follow their root. Resolve each sub-package if a root may hold packages outside the list.
  if (toolName === 'exportPackageSources' && policy.allowedExportPackages?.length && !matchesAny(policy.allowedExportPackages, String(a.packageName || ''))) {
    return deny('allowedExportPackages', `package ${String(a.packageName || '').toUpperCase()} is not in allowedExportPackages (${policy.allowedExportPackages.join(', ')})`);
  }
  if (DATA_TOOLS.has(toolName)) {
    const access = dataAccess(policy);
    const how = (key: 'allowDataPreview' | 'allowFreeSql', env: string) => policy!.allowDataPreview === false && key === 'allowFreeSql'
      ? 'its policy states "allowDataPreview": false, which closes SQL as well'
      : policy![key] === false
        ? `its policy states "${key}": false`
        : `nothing allows it yet. To allow it, set "${key}": true in the policy of this destination in systems.json (${env}=1 sets the default for destinations that do not state it) and restart the server`;
    if ((toolName === 'runQuery' || a.sqlQuery) && !access.allowFreeSql) {
      const what = toolName === 'runQuery' ? 'free SQL (runQuery) is off on this destination' : 'tableContents with sqlQuery counts as free SQL, which is off on this destination';
      const alternative = access.allowDataPreview ? '; tableContents without sqlQuery still reads a table by name' : '';
      return deny('allowFreeSql', `${what}: ${how('allowFreeSql', 'MCP_ALLOW_FREE_SQL')}${alternative}`);
    }
    if (!access.allowDataPreview) {
      return deny('allowDataPreview', `reading table data (${toolName}) is off on this destination: ${how('allowDataPreview', 'MCP_ALLOW_DATA_PREVIEW')}`);
    }
  }
  if (policy.deniedTables?.length) {
    const tables: string[] = [];
    if (toolName === 'tableContents' && a.ddicEntityName) tables.push(String(a.ddicEntityName).toUpperCase());
    if (a.sqlQuery) tables.push(...tablesInSql(String(a.sqlQuery)));
    // Best effort on code that is about to run or be written: SELECT/JOIN targets in the ABAP text.
    if (toolName === 'runSnippet' && a.code) tables.push(...tablesInSql(String(a.code)));
    if ((toolName === 'setObjectSource' || toolName === 'setMethodSource') && a.source) tables.push(...tablesInSql(String(a.source)));
    const hit = tables.find(t => matchesAny(policy.deniedTables, t));
    if (hit) return deny('deniedTables', `table ${hit} is in deniedTables`);
    // A CDS view over a denied table returns the same rows: follow what the two row tools read, down to the tables.
    if (toolName === 'tableContents' || toolName === 'runQuery') {
      const read = rowSources(toolName, a);
      if (read.unclear) return deny('deniedTables', `could not determine every table read by ${toolName}, and deniedTables is set`);
      const reached = ctx.reachedNames ? await ctx.reachedNames(read.tables) : { names: [] };
      if ('unresolved' in reached) return deny('deniedTables', `deniedTables is set and what this query reads could not be followed down to its tables (${reached.unresolved})`);
      const under = reached.names.find(t => matchesAny(policy.deniedTables, t));
      if (under) return deny('deniedTables', `${read.tables.join(', ')} reads ${under}, which is in deniedTables`);
    }
  }
  // Closed list for the two tools that return rows; code the model writes is left to deniedTables.
  if (policy.allowedTables?.length && (toolName === 'tableContents' || toolName === 'runQuery')) {
    const { tables, unclear, path } = rowSources(toolName, a);
    if (unclear) return deny('allowedTables', `could not determine every table read by ${toolName}, and allowedTables is closed`);
    // A path reads the target of an association, which the query does not name.
    if (path) return deny('allowedTables', `the query reads through an association path (\\_name), and allowedTables is closed: name the view in FROM or JOIN`);
    const miss = tables.find(t => !matchesAny(policy.allowedTables, t));
    if (miss) return deny('allowedTables', `table ${miss} is not in allowedTables (${policy.allowedTables.join(', ')})`);
  }
  if (policy.allowedPackages?.length) {
    let pkg: string | undefined;
    let where = '';
    if (toolName === 'createObject' && /^FUGR\/(FF|I)$/i.test(String(a.objtype || ''))) {
      // The parent of a function module or include is its group: the package is the one of the group.
      const groups = [a.parentName ? `/sap/bc/adt/functions/groups/${encodeURIComponent(String(a.parentName).toLowerCase())}` : '', a.parentPath ? objectUrlOf(String(a.parentPath)) : ''].filter(Boolean);
      if (!groups.length) return deny('allowedPackages', 'could not determine the function group of the object, and allowedPackages is closed');
      for (const g of new Set(groups.map((u) => u.toLowerCase()))) {
        const p = await ctx.resolvePackage(g);
        if (!p) return deny('allowedPackages', `could not determine the package of the function group ${g}, and allowedPackages is closed`);
        if (!matchesAny(policy.allowedPackages, p)) return deny('allowedPackages', `package ${p} (${g}) is not in allowedPackages`);
      }
    }
    else if (toolName === 'createObject') { pkg = a.parentName || String(a.parentPath || '').match(/\/packages\/([^/?#]+)/)?.[1]; where = 'parentName'; }
    else if (toolName === 'createIamObject' || toolName === 'createJsonObject') { pkg = a.packageName; where = 'packageName'; }
    else if ((toolName === 'setIamObjectContent' || toolName === 'publishIamObject') && a.type && a.name) {
      pkg = await ctx.resolvePackage(`/sap/bc/adt/aps/cloud/iam/${String(a.type).toLowerCase()}/${encodeURIComponent(String(a.name).toLowerCase())}`); where = 'object package';
    }
    else if (toolName === 'runSnippet') { pkg = a.packageName || '$TMP'; where = 'packageName'; }
    else if (toolName === 'activatePackage') { pkg = a.packageName; where = 'packageName'; }
    else if (toolName === 'activateObjects') {
      let objects: any[] = [];
      try { objects = typeof a.objects === 'string' ? JSON.parse(a.objects) : (a.objects || []); } catch { objects = []; }
      for (const o of objects) {
        const uri = o?.['adtcore:uri'] || o?.uri;
        const p = uri ? await ctx.resolvePackage(objectUrlOf(String(uri))) : undefined;
        if (!p) return deny('allowedPackages', `could not determine the package of ${uri || 'an object'} in activateObjects, and allowedPackages is closed`);
        if (!matchesAny(policy.allowedPackages, p)) return deny('allowedPackages', `package ${p} (${uri}) is not in allowedPackages`);
      }
    } else if (toolName === 'renameExecute' || toolName === 'extractMethodExecute') {
      let r: any = a.refactoring;
      try { r = typeof r === 'string' ? JSON.parse(r) : r; } catch { r = undefined; }
      const uri = r?.adtObjectUri?.uri || r?.adtObjectUri || r?.uri || (Array.isArray(r?.affectedObjects) ? r.affectedObjects[0]?.uri : r?.affectedObjects?.uri);
      pkg = uri ? await ctx.resolvePackage(objectUrlOf(String(uri))) : undefined; where = 'refactored object package';
    } else if (UNRESOLVABLE_WRITES.has(toolName)) {
      return deny('allowedPackages', `${toolName} cannot be checked against allowedPackages (target package not derivable from its arguments); allow it explicitly by removing allowedPackages or use a destination without that policy`);
    }
    else if (toolName === 'gitCreateRepo') { pkg = a.packageName; where = 'packageName'; }
    else if (toolName === 'createTestInclude' && a.clas) {
      pkg = await ctx.resolvePackage(`/sap/bc/adt/oo/classes/${encodeURIComponent(String(a.clas).toLowerCase())}`); where = 'class package';
    } else if (OBJECT_URL_ARGS[toolName] && a[OBJECT_URL_ARGS[toolName]]) {
      const raw = String(a[OBJECT_URL_ARGS[toolName]]);
      const url = raw.startsWith('/') ? objectUrlOf(raw) : `/sap/bc/adt/oo/classes/${encodeURIComponent(raw.toLowerCase())}`;
      pkg = await ctx.resolvePackage(url); where = 'object package';
    } else if (toolName === 'changePackageExecute' || toolName === 'changePackagePreview') {
      const target = a.newPackage || (typeof a.refactoring === 'string' ? (() => { try { return JSON.parse(a.refactoring).newPackage; } catch { return undefined; } })() : a.refactoring?.newPackage);
      if (target && !matchesAny(policy.allowedPackages, String(target))) return deny('allowedPackages', `target package ${target} is not in allowedPackages`);
    }
    if (where) {
      if (!pkg) return deny('allowedPackages', `could not determine the ${where} of the object, and allowedPackages is closed`);
      if (!matchesAny(policy.allowedPackages, String(pkg))) return deny('allowedPackages', `package ${String(pkg).toUpperCase()} is not in allowedPackages (${policy.allowedPackages.join(', ')})`);
    }
  }
  if (policy.allowedTransports?.length) {
    if (toolName === 'createTransport' || (toolName === 'resolveTransport' && a.createIfMissing === true)) {
      return deny('allowedTransports', 'creating transports is not allowed when allowedTransports is set; use one of the listed transports');
    }
    const argName = TRANSPORT_ARGS[toolName];
    const tr = argName ? a[argName] : undefined;
    if (tr && !matchesAny(policy.allowedTransports, String(tr))) {
      return deny('allowedTransports', `transport ${String(tr).toUpperCase()} is not in allowedTransports (${policy.allowedTransports.join(', ')})`);
    }
    // The refactoring execute tools carry the transport inside the proposal
    // returned by their preview step, not as a top-level argument. Closed mode:
    // a proposal without a transport is refused, like an unresolvable package.
    if (REFACTORING_EXECUTE_TOOLS.has(toolName)) {
      const found = refactoringTransports(a.refactoring);
      if (found.length === 0) {
        return deny('allowedTransports', `${toolName}: the refactoring proposal carries no transport and allowedTransports is set; run the preview with a transport from the list (${policy.allowedTransports.join(', ')})`);
      }
      const bad = found.find(t => !matchesAny(policy.allowedTransports, t));
      if (bad) return deny('allowedTransports', `transport ${bad.toUpperCase()} in the refactoring proposal is not in allowedTransports (${policy.allowedTransports.join(', ')})`);
    }
  }
  return { allowed: true };
}

const REFACTORING_EXECUTE_TOOLS = new Set(['renameExecute', 'extractMethodExecute', 'changePackageExecute']);

/** Transports named in a refactoring proposal (string or object): the proposal's own and those of its affected objects. */
export function refactoringTransports(refactoring: unknown): string[] {
  let r: any = refactoring;
  if (typeof r === 'string') { try { r = JSON.parse(r); } catch { return []; } }
  if (!r || typeof r !== 'object') return [];
  const out = new Set<string>();
  const add = (v: unknown) => { const s = String(v ?? '').trim(); if (s) out.add(s.toUpperCase()); };
  add(r.transport);
  for (const o of Array.isArray(r.affectedObjects) ? r.affectedObjects : []) add(o?.transport);
  return [...out];
}
