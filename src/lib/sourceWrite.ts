/**
 * Writes an object's source. abap-adt-api sends anything that is not XML as text/plain, which SAP
 * refuses for objects kept in the JSON ABAP file format (transport object definitions, Business
 * Configuration objects): 415 Unsupported Media Type. Those go back with the media type SAP itself
 * returns when the same resource is read.
 */
type Client = {
  setObjectSource(url: string, source: string, lockHandle: string, transport?: string): Promise<void>;
  httpClient: { request(url: string, opts: any): Promise<{ body: string; headers?: Record<string, any> }> };
};

import { parseJsonSource } from './jsonEdit.js';
import { checkAgainstPublishedSchema } from './jsonSchemaCheck.js';

export const isJsonSource = (source: string) => /^\s*[{[]/.test(source);

export async function writeObjectSource(client: Client, url: string, source: string, lockHandle: string, transport?: string): Promise<void> {
  if (!isJsonSource(source)) return client.setObjectSource(url, source, lockHandle, transport);
  const data = parseJsonSource(source);
  await checkAgainstPublishedSchema(client.httpClient, url, data);
  const read = await client.httpClient.request(url, { headers: { Accept: '*/*' } });
  const type = String(read.headers?.['content-type'] ?? read.headers?.['Content-Type'] ?? '') || 'application/json';
  const qs: Record<string, string> = { lockHandle };
  if (transport) qs.corrNr = transport;
  const put = () => client.httpClient.request(url, { method: 'PUT', body: source, headers: { 'Content-Type': type }, qs });
  try {
    await put();
  } catch (e: any) {
    // Server-driven objects want the parameter present even for a local object (seen on application job catalog entries).
    if (transport || !/Parameter corrNr could not be found/i.test(String(e?.message))) throw e;
    qs.corrNr = '';
    await put();
  }
}
