/**
 * Objects of the ADT server-driven editor (application jobs, number ranges, business configuration, ...)
 * publish the JSON Schema of their content next to the object. Checking a source against it before the
 * write names the field and the rule, where SAP answers a bare 400.
 */
import Ajv2020 from 'ajv/dist/2020';

export const SCHEMA_ACCEPT = 'application/vnd.sap.adt.serverdriven.schema.v1+json; framework=objectTypes.v1, application/json;q=0.5';

/** /sap/bc/adt/x/y/zobj/source/main -> /sap/bc/adt/x/y/zobj/schema */
export const schemaUrlOf = (sourceUrl: string) => `${String(sourceUrl).replace(/[?#].*$/, '').replace(/\/source\/main$/, '')}/schema`;

/** Violations as "path: rule", empty when the data fits. A schema Ajv cannot compile is no verdict: []. */
export function schemaViolations(schema: unknown, data: unknown): string[] {
  if (!schema || typeof schema !== 'object') return [];
  let validate;
  try {
    // strict off: the ABAP file formats add their own keywords (enumTitles, enumDescriptions).
    validate = new Ajv2020({ strict: false, allErrors: true }).compile(schema as object);
  } catch {
    return [];
  }
  if (validate(data)) return [];
  const seen = new Set<string>();
  for (const e of validate.errors ?? []) {
    const extra = e.params && typeof e.params === 'object'
      ? (e.params as any).additionalProperty ?? (Array.isArray((e.params as any).allowedValues) ? (e.params as any).allowedValues.join(', ') : undefined)
      : undefined;
    seen.add(`${e.instancePath || '/'}: ${e.message}${extra !== undefined ? ` (${extra})` : ''}`);
  }
  return [...seen];
}

type Http = { request(url: string, opts: any): Promise<{ body: string }> };

/**
 * Throws when the source breaks the schema SAP publishes for the object. An object without a published
 * schema, or an answer that is not a schema, passes: the check only ever adds a clearer refusal.
 * MCP_JSON_SCHEMA_CHECK=off switches it off, for a schema that is stricter than the backend.
 */
export async function checkAgainstPublishedSchema(http: Http, sourceUrl: string, data: unknown, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  if (/^(off|0|false|no)$/i.test(String(env.MCP_JSON_SCHEMA_CHECK || ''))) return;
  let schema: unknown;
  try {
    schema = JSON.parse(String((await http.request(schemaUrlOf(sourceUrl), { headers: { Accept: SCHEMA_ACCEPT } })).body));
  } catch {
    return;
  }
  const found = schemaViolations(schema, data);
  if (!found.length) return;
  const shown = found.slice(0, 12);
  throw new Error(`The JSON does not fit the schema of this object type (${schemaUrlOf(sourceUrl)}):\n- ${shown.join('\n- ')}`
    + (found.length > shown.length ? `\n(${found.length - shown.length} more)` : ''));
}
