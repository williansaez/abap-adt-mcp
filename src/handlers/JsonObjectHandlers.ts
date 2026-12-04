import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import { session_types } from 'abap-adt-api';
import { BaseHandler } from './BaseHandler.js';
import type { ToolDefinition } from '../types/tools.js';
import { withLock, recordLock, forgetLock } from '../lib/lockLedger.js';
import { applyJsonEdits, parseJsonSource } from '../lib/jsonEdit.js';
import { writeObjectSource } from '../lib/sourceWrite.js';
import { createOutsideStatefulContext } from '../lib/createFresh.js';
import { sapLanguageKey } from '../lib/objectLanguage.js';
import { SCHEMA_ACCEPT } from '../lib/jsonSchemaCheck.js';
import {
    ACTION_INPUT, ACTION_RESULT, BLUES_ACCEPT, BLUES_V2, SERVERDRIVEN_JSON, actionInputBody, blueCreateBody,
    findJsonCollection, jsonObjectName, jsonObjectType, jsonObjectUrl, objectActions, packageName, parseActionResult,
    type DiscoveryLike, type JsonCollection
} from '../lib/jsonObjects.js';

const TYPE_PROP = { type: 'string', description: 'Object type as searchObject and objectTypes name it, e.g. SAJC (Application Job Catalog Entry), SAJT (Application Job Template), NROB/NRO (Number Range Object), APLO/TYP (Application Log Object)' };
const INPUT_ERROR = /must be|not valid JSON|Invalid JSON path|JSON path|does not fit the schema|has no collection|offers no action/;

/**
 * Objects Eclipse edits in its generic form editor: one JSON source per object, with the schema,
 * the creation fields and the editor actions published by the system itself.
 */
export class JsonObjectHandlers extends BaseHandler {
    private discovery?: Promise<DiscoveryLike[]>;

    getTools(): ToolDefinition[] {
        return [
            {
                name: 'jsonObjectType',
                description: 'Describe an object type that is kept as JSON (the form editors of Eclipse: application job catalog entries and templates, number range objects, application log objects, change document objects, business configuration objects and more): its collection URL, the JSON Schema of the content with every field, limit and allowed value, and the fields the creation needs beyond name and package. Call it before createJsonObject or before editing such an object, instead of guessing property names. Fails when the system does not expose the type.',
                inputSchema: {
                    type: 'object',
                    properties: { type: TYPE_PROP },
                    required: ['type']
                }
            },
            {
                name: 'createJsonObject',
                description: 'Create an object that is kept as JSON (see jsonObjectType for the types) and, with set, fill its content in the same call: set maps property paths to values, as jsonSet of editObjectSource does (e.g. {"generalInformation.className": "ZCL_JOB"}). The content is checked against the schema of the type before it is written. The object is created inactive: run jsonObjectAction where the type has one (an application job catalog entry reads its parameters from the class with synchronize), then activateByName. Later changes go through editObjectSource with jsonSet on <url>/source/main.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        type: TYPE_PROP,
                        name: { type: 'string', description: 'Object name' },
                        description: { type: 'string', description: 'Description' },
                        packageName: { type: 'string', description: 'Package, e.g. ZPKG' },
                        set: { type: 'object', description: 'Content to set after the creation: property path -> value. List items are addressed by key, e.g. "parameters[name=P_DATE].title"', optional: true },
                        transport: { type: 'string', description: 'Transport request for transportable packages (resolveTransport)', optional: true },
                        language: { type: 'string', description: 'Original language, SAP key (EN) or language tag (en-GB). Default: the logon language', optional: true },
                        responsible: { type: 'string', description: 'Responsible user. Default: the user of the session', optional: true }
                    },
                    required: ['type', 'name', 'description', 'packageName']
                }
            },
            {
                name: 'jsonObjectAction',
                description: 'List or run the editor actions of an object that is kept as JSON, the buttons of its form in Eclipse. Without action it lists what the object offers. With action it sends the current content and returns the status, the message and the content the action proposes; an application job catalog entry offers synchronize, which reads the parameters of its class. The action itself saves nothing: pass apply=true to write the proposed content back (checked against the schema), or write it yourself with setObjectSource.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        objectUrl: { type: 'string', description: 'Object URL as searchObject returns it, e.g. /sap/bc/adt/applicationjob/catalogs/zjob_cat' },
                        action: { type: 'string', description: 'Action name from the list, e.g. synchronize', optional: true },
                        apply: { type: 'boolean', description: 'Write the content the action returns back to the object', optional: true },
                        transport: { type: 'string', description: 'Transport request, when apply writes an object of a transportable package', optional: true },
                        lockHandle: { type: 'string', description: 'Lock handle from the lock tool (optional)', optional: true }
                    },
                    required: ['objectUrl']
                }
            }
        ];
    }

    async handle(toolName: string, args: any): Promise<any> {
        const startTime = performance.now();
        try {
            let result: any;
            switch (toolName) {
                case 'jsonObjectType': result = await this.describe(args); break;
                case 'createJsonObject': result = await this.create(args); break;
                case 'jsonObjectAction': result = await this.action(args); break;
                default: throw new McpError(ErrorCode.MethodNotFound, `Unknown JSON object tool: ${toolName}`);
            }
            this.trackRequest(startTime, true);
            return { content: [{ type: 'text', text: JSON.stringify({ status: 'success', ...result }) }] };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            if (error instanceof McpError) throw error;
            if (error instanceof Error && !(error as any).response && !(error as any).err && INPUT_ERROR.test(error.message)) {
                throw new McpError(ErrorCode.InvalidParams, error.message);
            }
            throw this.adtFailure(`${toolName} failed`, error);
        }
    }

    private get http() { return this.adtclient.httpClient; }

    private async collection(rawType: unknown): Promise<JsonCollection> {
        const type = jsonObjectType(rawType);
        // One discovery per session: it is a large document and does not change while the server runs.
        this.discovery ??= this.adtclient.adtDiscovery() as Promise<DiscoveryLike[]>;
        let found: JsonCollection | undefined;
        try {
            found = findJsonCollection(await this.discovery, type);
        } catch (e) {
            this.discovery = undefined;
            throw e;
        }
        if (!found) throw new Error(`${type} has no collection in the ADT discovery of this system: the type is not available here, or it is not kept as JSON (objectTypes lists what the system knows)`);
        return found;
    }

    /** A JSON document of the server-driven framework, undefined when the system has none or answers something else. */
    private async json(url: string, accept = SERVERDRIVEN_JSON): Promise<any> {
        try {
            const body = String((await this.http.request(url, { headers: { Accept: accept } })).body || '').trim();
            return body ? JSON.parse(body) : undefined;
        } catch {
            return undefined;
        }
    }

    private async describe(args: any) {
        const c = await this.collection(args.type);
        const [schema, creationFields] = await Promise.all([
            this.json(`${c.collectionUrl}/$schema`, SCHEMA_ACCEPT),
            c.newSchemaUrl ? this.json(c.newSchemaUrl) : Promise.resolve(undefined)
        ]);
        return {
            type: c.type, title: c.title, collectionUrl: c.collectionUrl,
            objectUrl: `${c.collectionUrl}/<name>`, sourceUrl: `${c.collectionUrl}/<name>/source/main`,
            ...(creationFields?.properties ? { creationFields: creationFields.properties, creationRequired: creationFields.required ?? [] } : {}),
            ...(schema ? { schema } : { schemaNote: 'The system publishes no schema for this type: read an existing object with getObjectSource to see the shape.' })
        };
    }

    private async create(args: any) {
        const c = await this.collection(args.type);
        const name = jsonObjectName(args.name);
        const pkg = packageName(args.packageName);
        const set = args.set === undefined || args.set === null ? undefined : (typeof args.set === 'string' ? parseJsonSource(args.set) : args.set);
        if (set !== undefined && (typeof set !== 'object' || Array.isArray(set))) throw new Error('set must be an object of property path -> value');
        let language: string | undefined;
        if (args.language) {
            language = sapLanguageKey(String(args.language));
            if (!language) throw new Error(`language must be an SAP language key such as EN or a language tag such as en-GB (got "${String(args.language).slice(0, 20)}")`);
        } else if (/^[A-Za-z0-9]{2}$/.test(String((this.adtclient as any).language ?? ''))) {
            language = String((this.adtclient as any).language).toUpperCase();
        }
        const responsible = args.responsible ? jsonObjectName(args.responsible) : undefined;
        const body = blueCreateBody({ type: c.type, name, description: String(args.description || name), packageName: pkg, language, responsible });
        const transport = args.transport ? String(args.transport) : undefined;

        // Outside the stateful context: an entry created inside it activates there with an empty class name
        // ("Report or class  is invalid") although its content is right (src/lib/createFresh.ts).
        // The parameter must be present even for a local package ("Parameter corrNr could not be found" otherwise).
        const creation = await createOutsideStatefulContext(this.adtclient, () => this.http.request(c.collectionUrl, {
            method: 'POST', body, qs: { corrNr: transport ?? '' },
            headers: { 'Content-Type': BLUES_V2, Accept: BLUES_ACCEPT }
        }));
        this.adtclient.stateful = session_types.stateful;
        const url = jsonObjectUrl(c.collectionUrl, name);
        const sourceUrl = `${url}/source/main`;
        const out: any = { created: true, type: c.type, name, url, sourceUrl, ...(creation.note ? { note: `${creation.note} If the activation reports an empty class or program name, call dropSession and activate again.` } : {}) };
        const hasSet = !!set && Object.keys(set).length > 0;
        // Past this point the object exists: a failure reports that, so the caller edits instead of creating again.
        try {
            // A package that records changes puts the new object in a request of its own; only the lock names it,
            // and every later write needs it, so it is read even when there is no content to write.
            const lock = await this.adtclient.lock(url);
            recordLock(this.adtclient, url, lock.LOCK_HANDLE, undefined, true);
            if (transport || lock.CORRNR) out.transport = transport || lock.CORRNR;
            try {
                if (!hasSet) return { ...out, next: `editObjectSource with jsonSet on ${sourceUrl}${out.transport ? ` and transport ${out.transport}` : ''} (jsonObjectType ${c.type} lists the fields), then activateByName` };
                const current = String((await this.http.request(sourceUrl, { headers: { Accept: 'application/json' } })).body);
                const edited = applyJsonEdits(current, set);
                // A package that records changes puts the new object in a request of its own; the lock names it.
                await writeObjectSource(this.adtclient as any, sourceUrl, edited.text, lock.LOCK_HANDLE, out.transport);
                out.content = JSON.parse(edited.text);
                out.changed = edited.changed;
            } finally {
                try { await this.adtclient.unLock(url, lock.LOCK_HANDLE); } catch (e: any) { out.unlockError = String(e?.message || e); }
                forgetLock(this.adtclient, url);
            }
        } catch (e: any) {
            if (!hasSet) return { ...out, next: `editObjectSource with jsonSet on ${sourceUrl} (jsonObjectType ${c.type} lists the fields; resolveTransport names the request of the object), then activateByName` };
            return { ...out, contentWritten: false, contentError: this.formatAdtError(e), next: `The object exists with its initial content. Fix the values and write them with editObjectSource jsonSet on ${sourceUrl}${out.transport ? ` and transport ${out.transport}` : ''}; do not create it again.` };
        }
        return { ...out, next: `jsonObjectAction on ${url} if the type has an action to run, then activateByName` };
    }

    private async action(args: any) {
        const objectUrl = String(args.objectUrl || '').replace(/[?#].*$/, '').replace(/\/source\/main$/, '');
        if (!/^\/sap\/bc\/adt\/.+/.test(objectUrl)) throw new Error(`objectUrl must be an ADT object URL (got "${args.objectUrl}")`);
        const objectXml = String((await this.http.request(objectUrl, { headers: { Accept: BLUES_ACCEPT } })).body);
        const actions = objectActions(objectXml);
        if (!args.action) return { objectUrl, actions };
        const wanted = String(args.action).trim();
        const found = actions.find(a => a.name.toLowerCase() === wanted.toLowerCase());
        if (!found) throw new Error(`${objectUrl} offers no action "${wanted}"${actions.length ? ` (it offers: ${actions.map(a => a.name).join(', ')})` : ''}`);
        const version = objectXml.match(/adtcore:version="([^"]*)"/)?.[1] || 'inactive';
        const sourceUrl = `${objectUrl}/source/main`;
        const { result, lockMode, unlockError } = await withLock(this.adtclient, objectUrl, args.lockHandle, async (lockHandle) => {
            const current = String((await this.http.request(sourceUrl, { headers: { Accept: 'application/json' } })).body);
            const res = await this.http.request(found.url, {
                method: 'POST', body: actionInputBody(current, version), qs: { lockHandle },
                headers: { 'Content-Type': ACTION_INPUT, Accept: ACTION_RESULT }
            });
            const parsed = parseActionResult(String(res.body));
            let applied = false;
            if (args.apply && parsed.content && parsed.status !== 'ERROR' && parsed.content.trim() !== current.trim()) {
                await writeObjectSource(this.adtclient as any, sourceUrl, parsed.content, lockHandle, args.transport ? String(args.transport) : undefined);
                applied = true;
            }
            return { parsed, applied, unchanged: !!parsed.content && parsed.content.trim() === current.trim() };
        });
        const { parsed, applied, unchanged } = result;
        let content: any = parsed.content;
        try { if (content) content = JSON.parse(content); } catch { /* returned as text */ }
        return {
            objectUrl, action: found.name, actionStatus: parsed.status, ...(parsed.message ? { message: parsed.message } : {}),
            ...(content !== undefined ? { content } : {}), applied, ...(unchanged ? { unchanged: true } : {}),
            lockMode, ...(unlockError ? { unlockError } : {}),
            ...(parsed.content && !applied && !unchanged ? { next: `The action saved nothing. Call it with apply=true, or write the content with setObjectSource on ${sourceUrl}.` } : {})
        };
    }
}
