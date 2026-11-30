/**
 * Transport request creation through /sap/bc/adt/cts/transportrequests, the endpoint Eclipse ADT uses.
 * The older /sap/bc/adt/cts/transports path (abap-adt-api createTransport) derives the target and a CTS
 * project from the package and fails on S/4HANA Cloud (target groups such as /ABC_ATO/, no CTS project)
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

/** One entry of a request's or task's object list, as transportDetails lists it. */
export interface TransportObjectEntry { pgmid: string; type: string; name: string; position: string }

/**
 * Body of the organizer's "Delete" on an object list line (useraction removeobject), as Eclipse ADT
 * sends it. SAP identifies the entry by tm:position: without it the call answers 200 and removes
 * nothing, so the caller re-reads the list to confirm.
 */
export function buildRemoveObjectXml(number: string, o: TransportObjectEntry): string {
  return '<?xml version="1.0" encoding="ASCII"?>'
    + `<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="${xmlAttr(number)}" tm:useraction="removeobject">`
    + `<tm:request><tm:abap_object tm:pgmid="${xmlAttr(o.pgmid)}" tm:type="${xmlAttr(o.type)}" tm:name="${xmlAttr(o.name)}" tm:position="${xmlAttr(o.position)}"/></tm:request>`
    + '</tm:root>';
}

type Http = { request: (url: string, opts: any) => Promise<{ body: string; headers?: any }> };
const ORGANIZER = 'application/vnd.sap.adt.transportorganizer.v1+xml';

export async function removeTransportObject(h: Http, number: string, o: TransportObjectEntry): Promise<void> {
  await h.request(`/sap/bc/adt/cts/transportrequests/${encodeURIComponent(number)}`, {
    method: 'PUT', body: buildRemoveObjectXml(number, o), headers: { 'Content-Type': 'text/plain', Accept: ORGANIZER }
  });
}

/**
 * Body of the organizer's "Add object" (useraction addobject). Records an entry in a task's object list
 * without locking the object, which is how a deletion of an object that no longer exists goes back into
 * a request. SAP refuses it on an Unclassified task (SCTS_ADT_MSG 009 / TK127) until changetasktype runs.
 */
export function buildAddObjectXml(number: string, o: { pgmid: string; type: string; name: string }): string {
  return '<?xml version="1.0" encoding="ASCII"?>'
    + `<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="${xmlAttr(number)}" tm:useraction="addobject">`
    + `<tm:request><tm:abap_object tm:pgmid="${xmlAttr(o.pgmid)}" tm:type="${xmlAttr(o.type)}" tm:name="${xmlAttr(o.name)}"/></tm:request>`
    + '</tm:root>';
}

export async function addTransportObject(h: Http, number: string, o: { pgmid: string; type: string; name: string }): Promise<void> {
  await h.request(`/sap/bc/adt/cts/transportrequests/${encodeURIComponent(number)}`, {
    method: 'PUT', body: buildAddObjectXml(number, o), headers: { 'Content-Type': 'text/plain', Accept: ORGANIZER }
  });
}

/** Give a task a type (S = Development/Correction, R = Repair). The type goes on a tm:task child, not on the root. */
export function buildChangeTaskTypeXml(task: string, type: string): string {
  return '<?xml version="1.0" encoding="ASCII"?>'
    + `<tm:root xmlns:tm="http://www.sap.com/cts/adt/tm" tm:number="${xmlAttr(task)}" tm:useraction="changetasktype">`
    + `<tm:task tm:number="${xmlAttr(task)}" tm:type="${xmlAttr(type)}"/>`
    + '</tm:root>';
}

export async function changeTaskType(h: Http, task: string, type: string): Promise<void> {
  await h.request(`/sap/bc/adt/cts/transportrequests/${encodeURIComponent(task)}`, {
    method: 'PUT', body: buildChangeTaskTypeXml(task, type), headers: { 'Content-Type': 'text/plain', Accept: ORGANIZER }
  });
}

/** Sort and compress a task's object list (duplicate entries become one); no body, answers 200. */
export async function sortAndCompressTransport(h: Http, number: string): Promise<void> {
  await h.request(`/sap/bc/adt/cts/transportrequests/${encodeURIComponent(number)}/sortandcompress`, {
    method: 'POST', headers: { Accept: ORGANIZER }
  });
}
