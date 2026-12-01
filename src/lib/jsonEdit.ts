/**
 * Objects kept in the JSON ABAP file format (TOBJ, SMBC, application job templates, ...):
 * syntax check before a write, and edits by property path instead of text anchors.
 */

/** Parse a JSON source; a syntax error names line and column instead of SAP's vague 400. */
export function parseJsonSource(text: string): any {
  try {
    return JSON.parse(text);
  } catch (e: any) {
    const msg = String(e?.message || e);
    const pos = Number(msg.match(/position (\d+)/)?.[1]);
    let where = '';
    if (Number.isFinite(pos)) {
      const before = text.slice(0, pos).split('\n');
      where = ` at line ${before.length}, column ${before[before.length - 1].length + 1}`;
    }
    throw new Error(`The source is not valid JSON${where}: ${msg}`);
  }
}

/** "header.description" or "fields[2].name" -> ['header', 'description'] / ['fields', 2, 'name'] */
export function jsonPath(path: string): Array<string | number> {
  const parts: Array<string | number> = [];
  for (const seg of String(path).split('.')) {
    const m = seg.match(/^([^[\]]*)((?:\[\d+\])*)$/);
    if (!m || (m[1] === '' && !m[2])) throw new Error(`Invalid JSON path "${path}"`);
    if (m[1]) parts.push(m[1]);
    if (parts.some((p) => p === '__proto__' || p === 'prototype' || p === 'constructor')) throw new Error(`Invalid JSON path "${path}": __proto__, prototype and constructor are not allowed`);
    for (const i of m[2].matchAll(/\[(\d+)\]/g)) parts.push(Number(i[1]));
  }
  return parts;
}

function parentOf(root: any, parts: Array<string | number>, path: string, create: boolean): any {
  let node = root;
  for (const p of parts.slice(0, -1)) {
    if (node[p] === undefined && create) node[p] = {};
    node = node[p];
    if (node === null || typeof node !== 'object') throw new Error(`JSON path "${path}": "${p}" is not an object or array`);
  }
  return node;
}

/**
 * Set and remove properties, then write the JSON back with the indentation the source used,
 * so only the changed lines differ. set creates missing objects on the way; remove of a path
 * that does not exist fails, so a typo is not silently ignored.
 */
export function applyJsonEdits(source: string, set: Record<string, unknown> = {}, remove: string[] = []): { text: string; changed: string[] } {
  const root = parseJsonSource(source);
  const changed: string[] = [];
  for (const [path, value] of Object.entries(set)) {
    const parts = jsonPath(path);
    parentOf(root, parts, path, true)[parts[parts.length - 1]] = value;
    changed.push(path);
  }
  for (const path of remove) {
    const parts = jsonPath(path);
    const parent = parentOf(root, parts, path, false);
    const key = parts[parts.length - 1];
    if (!(key in parent)) throw new Error(`JSON path "${path}" does not exist`);
    if (Array.isArray(parent) && typeof key === 'number') parent.splice(key, 1);
    else delete parent[key];
    changed.push(`-${path}`);
  }
  const indent = source.match(/\n([ \t]+)["{[]/)?.[1] ?? '  ';
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  let text = JSON.stringify(root, null, indent);
  if (eol !== '\n') text = text.replace(/\n/g, eol);
  if (/\r?\n$/.test(source)) text += eol;
  return { text, changed };
}
