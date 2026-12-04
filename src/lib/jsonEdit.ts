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

export type JsonPathPart = string | number | { key: string; value: string };

/**
 * "header.description" -> ['header', 'description']; "fields[2].name" -> ['fields', 2, 'name'];
 * "parameters[name=S_DELIV].title" -> ['parameters', { key: 'name', value: 'S_DELIV' }, 'title'].
 * The lists of the ABAP file formats hold named items, so a selector survives a reordering that an index does not.
 */
export function jsonPath(path: string): JsonPathPart[] {
  const parts: JsonPathPart[] = [];
  const text = String(path);
  const bad = () => new Error(`Invalid JSON path "${path}"`);
  let i = 0;
  let expectKey = true;
  while (i < text.length) {
    if (text[i] === '[') {
      const end = text.indexOf(']', i);
      if (end < 0) throw bad();
      const inner = text.slice(i + 1, end);
      const eq = inner.indexOf('=');
      if (/^\d+$/.test(inner)) parts.push(Number(inner));
      else if (eq > 0) parts.push({ key: inner.slice(0, eq).trim(), value: inner.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2') });
      else throw bad();
      i = end + 1;
      expectKey = false;
    } else if (text[i] === '.') {
      if (expectKey) throw bad();
      expectKey = true;
      i++;
    } else {
      if (!expectKey) throw bad();
      let end = i;
      while (end < text.length && text[end] !== '.' && text[end] !== '[') end++;
      parts.push(text.slice(i, end));
      i = end;
      expectKey = false;
    }
  }
  if (!parts.length || expectKey) throw bad();
  // A path never reaches the prototype of an object, as a property or as the key of a selector.
  const unsafe = (name: string) => name === '__proto__' || name === 'prototype' || name === 'constructor';
  if (parts.some((p) => (typeof p === 'string' ? unsafe(p) : typeof p === 'object' && unsafe(p.key)))) {
    throw new Error(`Invalid JSON path "${path}": __proto__, prototype and constructor are not allowed`);
  }
  return parts;
}

const isSelector = (p: JsonPathPart): p is { key: string; value: string } => typeof p === 'object';
const label = (p: JsonPathPart) => isSelector(p) ? `[${p.key}=${p.value}]` : String(p);

/** Index of the list item a selector names, -1 when there is none. */
function selected(node: any, p: { key: string; value: string }, path: string): number {
  if (!Array.isArray(node)) throw new Error(`JSON path "${path}": ${label(p)} needs a list`);
  return node.findIndex(item => item !== null && typeof item === 'object' && String(item[p.key]) === p.value);
}

function parentOf(root: any, parts: JsonPathPart[], path: string, create: boolean): any {
  let node = root;
  for (let n = 0; n < parts.length - 1; n++) {
    const p = parts[n];
    let next: any;
    if (isSelector(p)) {
      let at = selected(node, p, path);
      if (at < 0) {
        if (!create) throw new Error(`JSON path "${path}": no item with ${p.key}=${p.value}`);
        at = node.push({ [p.key]: p.value }) - 1;
      }
      next = node[at];
    } else {
      // A selector that follows needs a list, anything else an object.
      if (node[p] === undefined && create) node[p] = isSelector(parts[n + 1]) ? [] : {};
      next = node[p];
    }
    if (next === null || typeof next !== 'object') throw new Error(`JSON path "${path}": "${label(p)}" is not an object or array`);
    node = next;
  }
  return node;
}

/**
 * Set and remove properties, then write the JSON back with the indentation the source used,
 * so only the changed lines differ. set creates missing objects (and named list items) on the way;
 * remove of a path that does not exist fails, so a typo is not silently ignored.
 */
export function applyJsonEdits(source: string, set: Record<string, unknown> = {}, remove: string[] = []): { text: string; changed: string[] } {
  const root = parseJsonSource(source);
  const changed: string[] = [];
  for (const [path, value] of Object.entries(set)) {
    const parts = jsonPath(path);
    const parent = parentOf(root, parts, path, true);
    const key = parts[parts.length - 1];
    if (isSelector(key)) {
      // The whole item: replaced where it is, appended when the list has none with that key.
      const at = selected(parent, key, path);
      if (at < 0) parent.push(value); else parent[at] = value;
    } else parent[key] = value;
    changed.push(path);
  }
  for (const path of remove) {
    const parts = jsonPath(path);
    const parent = parentOf(root, parts, path, false);
    const key = parts[parts.length - 1];
    if (isSelector(key)) {
      const at = selected(parent, key, path);
      if (at < 0) throw new Error(`JSON path "${path}" does not exist`);
      parent.splice(at, 1);
      changed.push(`-${path}`);
      continue;
    }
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
