/**
 * Transport request creation through /sap/bc/adt/cts/transportrequests, the endpoint Eclipse ADT uses.
 * The older /sap/bc/adt/cts/transports path (abap-adt-api createTransport) derives the target and a CTS
 * project from the package and fails on S/4HANA Cloud (target groups such as /XS4_ATO/, no CTS project)
 * with CTSPRJ070 "No project found" or a deserialization error. This path takes the target explicitly.
 */

// The body is declared ASCII (as Eclipse sends it), so anything outside ASCII goes as a character reference.
const xmlAttr = (v: string): string =>
  v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!))
    .replace(/[^\x20-\x7e]/g, c => `&#${c.codePointAt(0)};`);

export function buildNewRequestXml(opts: { text: string; target: string; owner?: string; type?: string }): string {
  const task = opts.owner ? `<tm:task tm:owner="${xmlAttr(opts.owner)}"/>` : '';
  return '<?xml version="1.0" encoding="ASCII"?>'
    + '<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:useraction="newrequest">'
    + `<tm:request tm:desc="${xmlAttr(opts.text)}" tm:type="${xmlAttr(opts.type || 'K')}" tm:target="${xmlAttr(opts.target)}" tm:cts_project="">`
    + task
    + '</tm:request></tm:root>';
}

/** Request number from the 201 answer: tm:number in the body, else the last segment of the Location header. */
export function parseNewRequestNumber(body: string, location?: string): string {
  const m = /tm:number="([^"]+)"/.exec(body || '');
  if (m) return m[1];
  const tail = String(location || '').split('/').pop() || '';
  return /^[A-Z0-9]{3}K\d{6}$/i.test(tail) ? tail.toUpperCase() : '';
}

export async function createRequestViaTransportRequests(
  h: { request: (url: string, opts: any) => Promise<{ body: string; headers?: any }> },
  opts: { text: string; target: string; owner?: string }
): Promise<string> {
  const res = await h.request('/sap/bc/adt/cts/transportrequests', {
    method: 'POST',
    body: buildNewRequestXml(opts),
    headers: { 'Content-Type': 'text/plain' }
  });
  const number = parseNewRequestNumber(res.body, res.headers?.location);
  if (!number) throw new Error('transportrequests answered without a request number');
  return number;
}
