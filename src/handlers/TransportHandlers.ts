import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import { BaseHandler } from './BaseHandler.js';
import type { ToolDefinition } from '../types/tools.js';
import { ADTClient } from "abap-adt-api";
import { createTwoFilesPatch } from 'diff';
import { SAFE_OUTPUT_CHARS, shrinkToFit } from '../lib/responseSizing.js';
import { findInUserTree, isEmptyTransportsOfUser, parseUserTreeWithoutTargets } from '../lib/transportTree740.js';
import { addTransportObject, changeTaskType, createRequestViaTransportRequests, removeTransportObject, sortAndCompressTransport, TransportObjectEntry } from '../lib/transportRequest.js';

export class TransportHandlers extends BaseHandler {
    /** cloud: an SAP cloud tenant, where a request without a known target goes to /<SID>_ATO/. */
    constructor(adtclient: ADTClient, private readonly cloud = false) {
        super(adtclient);
    }

    getTools(): ToolDefinition[] {
        return [
            {
                name: 'transportDetails',
                description: 'Get the contents of a transport request: tasks, owners, status and the full list of objects it records. Use transportInfo / userTransports to find transport numbers first.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        transportNumber: {
                            type: 'string',
                            description: 'Transport request number, e.g. DEVK900123 (TransportNumber and other spellings are accepted)'
                        }
                    },
                    required: ['transportNumber']
                }
            },
            {
                name: 'transportUnifiedDiff',
                description: 'Generate a unified diff of the source-code objects recorded on a transport request: for each object it compares the version predating the transport against the current source. Covers whole objects (R3TR CLAS/PROG/INTF/FUGR/DDLS/BDEF/DCLS/DDLX/SRVD) and sub-objects (LIMU CINC class includes such as the CCIMP of a RAP behavior pool, METH/CLSD/CPUB/CPRO/CPRI class parts, REPS includes, FUNC function modules). Messages (LIMU MESS), DDIC and customizing entries have no source history and are listed in skipped with the reason.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        transportNumber: {
                            type: 'string',
                            description: 'Transport request number, e.g. DEVK900123 (TransportNumber and other spellings are accepted)'
                        },
                        maxObjects: {
                            type: 'number',
                            description: 'Maximum number of objects to diff (default 20)',
                            optional: true
                        }
                    },
                    required: ['transportNumber']
                }
            },
            {
                name: 'transportInfo',
                description: 'Get transport information for an object source',
                inputSchema: {
                    type: 'object',
                    properties: {
                        objSourceUrl: {
                            type: 'string',
                            description: 'Object URL or its source URL, e.g. /sap/bc/adt/oo/classes/zcl_x (aliases accepted: objectUrl, objectSourceUrl, uri)'
                        },
                        devClass: {
                            type: 'string',
                            description: 'Development class',
                            optional: true
                        },
                        operation: {
                            type: 'string',
                            description: 'Transport operation',
                            optional: true
                        }
                    },
                    required: ['objSourceUrl']
                }
            },
            {
                name: 'resolveTransport',
                description: 'Decide which transport request to use for changing an object, in one call: (1) the transport that already records/locks the object, else (2) the newest modifiable transport of the current user for that package, else (3) none for local ($TMP / non-recording) packages, else (4) create one when createIfMissing=true. Returns {transport, needsTransport, reason, candidates}. Call before lock/setObjectSource/createObject instead of interpreting transportInfo yourself.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        objSourceUrl: { type: 'string', description: 'URL of the object (or its source URL) you are about to change' },
                        devClass: { type: 'string', description: 'Package name; required when the object does not exist yet (createObject)', optional: true },
                        preferTransport: { type: 'string', description: 'Use this transport if it is among the modifiable candidates', optional: true },
                        createIfMissing: { type: 'boolean', description: 'Create a new transport when the package needs one and no modifiable transport exists (default false)', optional: true },
                        requestText: { type: 'string', description: 'Description for the transport created when createIfMissing=true', optional: true }
                    },
                    required: ['objSourceUrl']
                }
            },
            {
                name: 'createTransport',
                description: 'Create a new transport request. Required before creating or changing objects in transportable (non-$TMP) packages; pass the returned transport number to createObject / setObjectSource. Use transportInfo to find existing transports for an object first.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        objSourceUrl: {
                            type: 'string',
                            description: 'Object URL or its source URL, e.g. /sap/bc/adt/oo/classes/zcl_x (aliases accepted: objectUrl, objectSourceUrl, uri)'
                        },
                        REQUEST_TEXT: {
                            type: 'string',
                            description: 'Description of the transport request (alias accepted: description)'
                        },
                        DEVCLASS: {
                            type: 'string',
                            description: 'The ABAP package, e.g. ZPACKAGE (alias accepted: packageName)'
                        },
                        transportLayer: {
                            type: 'string',
                            description: 'Transport layer',
                            optional: true
                        },
                        target: {
                            type: 'string',
                            description: 'Transport target, e.g. /ABC_ATO/ on S/4HANA Cloud. Usually left out: it is read from the package, and on S/4HANA Cloud it defaults to /<SID>_ATO/ when the package has no requests yet',
                            optional: true
                        }
                    },
                    required: ['objSourceUrl', 'REQUEST_TEXT', 'DEVCLASS']
                }
            },
            {
                name: 'hasTransportConfig',
                description: 'Check if transport configuration exists',
                inputSchema: {
                    type: 'object',
                    properties: {}
                }
            },
            {
                name: 'transportConfigurations',
                description: 'Retrieves transport configurations.',
                inputSchema: {
                    type: 'object',
                    properties: {}
                }
            },
            {
                name: 'getTransportConfiguration',
                description: 'Retrieves a specific transport configuration.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        url: {
                            type: 'string',
                            description: 'The URL of the transport configuration.'
                        }
                    },
                    required: ['url']
                }
            },
            {
                name: 'setTransportsConfig',
                description: 'Sets transport configurations.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        uri: {
                            type: 'string',
                            description: 'The URI for the transport configuration.'
                        },
                        etag: {
                            type: 'string',
                            description: 'The ETag for the transport configuration.'
                        },
                        config: {
                            type: 'string',
                            description: 'The transport configuration.'
                        }
                    },
                    required: ['uri', 'etag', 'config']
                }
            },
            {
                name: 'createTransportsConfig',
                description: 'Creates transport configurations.',
                inputSchema: {
                    type: 'object',
                    properties: {}
                }
            },
            {
                name: 'userTransports',
                description: 'Retrieves transports for a user. For large results (many transports/tasks), use startIndex/maxItems to page through the flattened list of transport requests instead of retrieving them all at once.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        user: {
                            type: 'string',
                            description: 'The user.'
                        },
                        targets: {
                            type: 'boolean',
                            description: 'Whether to include target systems.',
                            optional: true
                        },
                        startIndex: {
                            type: 'number',
                            description: '0-based index of the flattened transport-request list to start from (default 0). Use with maxItems to page through large result sets.',
                            optional: true
                        },
                        maxItems: {
                            type: 'number',
                            description: 'Maximum number of transport requests to return from startIndex. Omit to return the rest.',
                            optional: true
                        }
                    },
                    required: ['user']
                }
            },
            {
                name: 'transportsByConfig',
                description: 'Retrieves transports by configuration. For large results (many transports/tasks), use startIndex/maxItems to page through the flattened list of transport requests instead of retrieving them all at once.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        configUri: {
                            type: 'string',
                            description: 'The configuration URI.'
                        },
                        targets: {
                            type: 'boolean',
                            description: 'Whether to include target systems.',
                            optional: true
                        },
                        startIndex: {
                            type: 'number',
                            description: '0-based index of the flattened transport-request list to start from (default 0). Use with maxItems to page through large result sets.',
                            optional: true
                        },
                        maxItems: {
                            type: 'number',
                            description: 'Maximum number of transport requests to return from startIndex. Omit to return the rest.',
                            optional: true
                        }
                    },
                    required: ['configUri']
                }
            },
            {
                name: 'transportDelete',
                description: 'Deletes a transport.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        transportNumber: {
                            type: 'string',
                            description: 'The transport number.'
                        }
                    },
                    required: ['transportNumber']
                }
            },
            {
                name: 'transportRemoveObjects',
                description: 'Removes object entries from a modifiable request or task (the organizer\'s Delete on an object list line), whatever package the objects belong to. Give the request: entries are found on the request and all its tasks. Pick entries with objects (type and name, pgmid defaults to R3TR) or all=true. The object itself is not touched, only its entry in the request. Re-reads the list afterwards and reports what was removed and what is still there. Use it to empty a request before transportDelete, or to drop an object that must not travel.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        transportNumber: { type: 'string', description: 'Request or task number' },
                        objects: {
                            type: 'array',
                            description: 'Entries to remove, e.g. [{"type":"TABL","name":"ZTAB"}]',
                            items: { type: 'object', properties: { pgmid: { type: 'string' }, type: { type: 'string' }, name: { type: 'string' } }, required: ['type', 'name'] },
                            optional: true
                        },
                        all: { type: 'boolean', description: 'Remove every entry of the request and its tasks', optional: true }
                    },
                    required: ['transportNumber']
                }
            },
            {
                name: 'transportAddObjects',
                description: 'Records object entries in a modifiable request (the organizer\'s Add object), without locking or touching the objects. Use it to put back into a request the deletion of objects that no longer exist, whose entries were removed before the request was released (TADIR keeps them flagged as deleted, and the package then refuses deletion with PAK 51). Give the request or one of its tasks: entries go to the task given, else to the first task of the request. A request without a task needs one first (transportAddUser). An Unclassified task is given type Development/Correction first, as SAP requires. Entries already in the request are skipped. Re-reads the list afterwards and reports what was added and what is not there.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        transportNumber: { type: 'string', description: 'Request or task number' },
                        objects: {
                            type: 'array',
                            description: 'Entries to add, e.g. [{"type":"TABL","name":"ZTAB"}]',
                            items: { type: 'object', properties: { pgmid: { type: 'string' }, type: { type: 'string' }, name: { type: 'string' } }, required: ['type', 'name'] }
                        }
                    },
                    required: ['transportNumber', 'objects']
                }
            },
            {
                name: 'transportSortAndCompress',
                description: 'Sorts and compresses the object list of a modifiable task (duplicate entries of the same object become one). Needed when transportRemoveObjects reports "Object entry exists more than once".',
                inputSchema: {
                    type: 'object',
                    properties: { transportNumber: { type: 'string', description: 'Task number (a request works on some releases)' } },
                    required: ['transportNumber']
                }
            },
            {
                name: 'transportRelease',
                description: 'Releases a transport.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        transportNumber: {
                            type: 'string',
                            description: 'The transport number.'
                        },
                        ignoreLocks: {
                            type: 'boolean',
                            description: 'Whether to ignore locks.',
                            optional: true
                        },
                        IgnoreATC: {
                            type: 'boolean',
                            description: 'Whether to ignore ATC checks.',
                            optional: true
                        }
                    },
                    required: ['transportNumber']
                }
            },
            {
                name: 'transportSetOwner',
                description: 'Sets the owner of a transport.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        transportNumber: {
                            type: 'string',
                            description: 'The transport number.'
                        },
                        targetuser: {
                            type: 'string',
                            description: 'The target user.'
                        }
                    },
                    required: ['transportNumber', 'targetuser']
                }
            },
            {
                name: 'transportAddUser',
                description: 'Adds a user to a transport.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        transportNumber: {
                            type: 'string',
                            description: 'The transport number.'
                        },
                        user: {
                            type: 'string',
                            description: 'The user to add.'
                        }
                    },
                    required: ['transportNumber', 'user']
                }
            },
            {
                name: 'systemUsers',
                description: 'Retrieves a list of system users. For large results, use startIndex/maxItems to page through the user list instead of retrieving it all at once.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        startIndex: {
                            type: 'number',
                            description: '0-based index of the user list to start from (default 0). Use with maxItems to page through a large user list.',
                            optional: true
                        },
                        maxItems: {
                            type: 'number',
                            description: 'Maximum number of users to return from startIndex. Omit to return the rest.',
                            optional: true
                        }
                    }
                }
            },
            {
                name: 'transportReference',
                description: 'Retrieves a transport reference.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        pgmid: {
                            type: 'string',
                            description: 'The program ID.'
                        },
                        obj_wbtype: {
                            type: 'string',
                            description: 'The object type.'
                        },
                        obj_name: {
                            type: 'string',
                            description: 'The object name.'
                        },
                        tr_number: {
                            type: 'string',
                            description: 'The transport number.',
                            optional: true
                        }
                    },
                    required: ['pgmid', 'obj_wbtype', 'obj_name']
                }
            }
        ];
    }

    async handle(toolName: string, args: any): Promise<any> {
        switch (toolName) {
            case 'transportDetails':
                return this.handleTransportDetails(args);
            case 'transportUnifiedDiff':
                return this.handleTransportUnifiedDiff(args);
            case 'transportInfo':
                return this.handleTransportInfo(args);
            case 'createTransport':
                return this.handleCreateTransport(args);
            case 'resolveTransport':
                return this.handleResolveTransport(args);
            case 'hasTransportConfig':
                return this.handleHasTransportConfig(args);
            case 'transportConfigurations':
                return this.handleTransportConfigurations(args);
            case 'getTransportConfiguration':
                return this.handleGetTransportConfiguration(args);
            case 'setTransportsConfig':
                return this.handleSetTransportsConfig(args);
            case 'createTransportsConfig':
                return this.handleCreateTransportsConfig(args);
            case 'userTransports':
                return this.handleUserTransports(args);
            case 'transportsByConfig':
                return this.handleTransportsByConfig(args);
            case 'transportDelete':
                return this.handleTransportDelete(args);
            case 'transportRelease':
                return this.handleTransportRelease(args);
            case 'transportRemoveObjects':
                return this.handleTransportRemoveObjects(args);
            case 'transportAddObjects':
                return this.handleTransportAddObjects(args);
            case 'transportSortAndCompress':
                return this.handleTransportSortAndCompress(args);
            case 'transportSetOwner':
                return this.handleTransportSetOwner(args);
            case 'transportAddUser':
                return this.handleTransportAddUser(args);
            case 'systemUsers':
                return this.handleSystemUsers(args);
            case 'transportReference':
                return this.handleTransportReference(args);
            default:
                throw new McpError(ErrorCode.MethodNotFound, `Unknown transport tool: ${toolName}`);
        }
    }

    async handleTransportDetails(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const details = await this.transportDetailsAnyRelease(args.transportNumber);
            this.trackRequest(startTime, true);
            return {
                content: [{
                    type: 'text',
                    text: JSON.stringify({ status: 'success', details })
                }]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            if (error instanceof McpError) throw error;
            throw this.adtFailure(`Failed to get transport details`, error);
        }
    }

    // R3TR object types whose main source can be fetched and diffed as text.
    private static readonly DIFFABLE_TYPES: Record<string, string> = {
        CLAS: 'CLAS', PROG: 'PROG', INTF: 'INTF', FUGR: 'FUGR',
        DDLS: 'DDLS', BDEF: 'BDEF', DCLS: 'DCLS', DDLX: 'DDLX', SRVD: 'SRVD'
    };

    /** Class include suffix (E071 object name) -> ADT include name. */
    private static readonly CINC_INCLUDES: Record<string, 'definitions' | 'implementations' | 'testclasses' | 'macros'> = {
        CCDEF: 'definitions', CCIMP: 'implementations', CCAU: 'testclasses', CCMAC: 'macros'
    };

    /**
     * Map a transport object (pgmid/type/name) to what can be diffed: the
     * object to search for, its type filter and, for class includes, the
     * include whose revisions to compare. LIMU entries name sub-objects with
     * the 30-character padded parent name followed by the part.
     */
    static resolveDiffTarget(pgmid: string, type: string, name: string): { searchName: string; searchType?: string; include?: 'definitions' | 'implementations' | 'testclasses' | 'macros' | 'main'; label: string } | { skip: string } {
        const clean = String(name || '').trim();
        if (pgmid === 'R3TR') {
            if (TransportHandlers.DIFFABLE_TYPES[type]) return { searchName: clean, searchType: type, label: clean };
            return { skip: 'not a source object (DDIC, customizing or metadata); compare with getObjectSource or transportDetails' };
        }
        if (pgmid !== 'LIMU') return { skip: `${pgmid} entries are not source objects` };
        // LIMU names: parent (padded to 30 or separated by spaces/=) + part.
        const split = (): { parent: string; part: string } => {
            const m = clean.match(/^(\S+?)[\s=]+(\S+)$/);
            if (m) return { parent: m[1], part: m[2] };
            if (clean.length > 30) return { parent: clean.slice(0, 30).trim(), part: clean.slice(30).trim() };
            return { parent: clean, part: '' };
        };
        switch (type) {
            case 'CINC': {
                const { parent, part } = split();
                const include = TransportHandlers.CINC_INCLUDES[part.toUpperCase()];
                if (!include) return { skip: `class include ${part || '?'} of ${parent} is not a diffable include` };
                return { searchName: parent, searchType: 'CLAS', include, label: `${parent} (${part.toUpperCase()})` };
            }
            case 'METH': case 'CLSD': case 'CPUB': case 'CPRO': case 'CPRI': case 'CLSI': {
                const { parent, part } = split();
                return { searchName: parent, searchType: 'CLAS', include: 'main', label: part ? `${parent} (${type} ${part})` : parent };
            }
            case 'REPS': case 'REPO':
                return { searchName: clean, label: clean };
            case 'FUNC':
                return { searchName: clean, searchType: 'FUGR/FF', label: clean };
            case 'MESS': case 'MSAD':
                return { skip: 'messages have no source revisions; read the message class with getObjectSource(/sap/bc/adt/messageclass/<name>) to review texts' };
            default:
                return { skip: `LIMU ${type} has no diffable source` };
        }
    }

    async handleTransportUnifiedDiff(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const transportNumber: string = args.transportNumber;
            const maxObjects: number = args.maxObjects || 20;
            const details = await this.transportDetailsAnyRelease(transportNumber);

            // Collect objects from the request itself and all of its tasks.
            const seen = new Set<string>();
            const objects: any[] = [];
            const collect = (objs: any[] = []) => {
                for (const o of objs) {
                    const key = `${o['tm:pgmid']}|${o['tm:type']}|${o['tm:name']}`;
                    if (!seen.has(key)) { seen.add(key); objects.push(o); }
                }
            };
            collect((details as any).objects);
            for (const task of (details as any).tasks || []) collect(task.objects);

            const diffs: any[] = [];
            const skipped: any[] = [];
            let diffed = 0;
            const diffedKeys = new Set<string>();
            for (const obj of objects) {
                const type = obj['tm:type'];
                const name = obj['tm:name'];
                const target = TransportHandlers.resolveDiffTarget(obj['tm:pgmid'], type, name);
                if ('skip' in target) {
                    skipped.push({ pgmid: obj['tm:pgmid'], type, name, reason: target.skip });
                    continue;
                }
                // Several LIMU parts of the same class collapse into one diff of that include.
                const key = `${target.searchName}|${target.include || ''}`.toUpperCase();
                if (diffedKeys.has(key)) { skipped.push({ pgmid: obj['tm:pgmid'], type, name, reason: `covered by the diff of ${target.label}` }); continue; }
                if (diffed >= maxObjects) {
                    skipped.push({ pgmid: obj['tm:pgmid'], type, name, reason: `maxObjects (${maxObjects}) reached` });
                    continue;
                }
                diffed++;
                diffedKeys.add(key);
                try {
                    const d: any = await this.diffObjectAgainstTransport(target.searchType, target.searchName, transportNumber, target.include);
                    if (d.error === 'object not found via searchObject') {
                        diffed--;
                        skipped.push({ pgmid: obj['tm:pgmid'], type, name, reason: 'object no longer exists in the system (deleted after being recorded)' });
                        continue;
                    }
                    diffs.push({ pgmid: obj['tm:pgmid'], transportType: type, transportName: name, ...d });
                } catch (error: any) {
                    diffs.push({ pgmid: obj['tm:pgmid'], type, name, error: this.formatAdtError(error) });
                }
            }

            this.trackRequest(startTime, true);
            return {
                content: [{
                    type: 'text',
                    text: JSON.stringify({
                        status: 'success',
                        transport: transportNumber,
                        totalObjects: objects.length,
                        diffs,
                        skipped
                    })
                }]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            if (error instanceof McpError) throw error;
            throw this.adtFailure(`Failed to build transport diff`, error);
        }
    }

    /**
     * Diff one object: current source vs the newest revision that predates the
     * transport (identified by revisions tagged with the transport number).
     */
    private async diffObjectAgainstTransport(type: string | undefined, name: string, transportNumber: string, include?: 'definitions' | 'implementations' | 'testclasses' | 'macros' | 'main') {
        const search = await this.adtclient.searchObject(name, type as any, 5);
        const hit = (search || []).find(
            (r: any) => (r['adtcore:name'] || '').toUpperCase() === name.toUpperCase()
        ) || (search || [])[0];
        if (!hit) return { type, name, error: 'object not found via searchObject' };
        const uri = hit['adtcore:uri'];

        const revs = await this.adtclient.revisions(uri, include && include !== 'main' ? include : undefined);
        if (!revs || revs.length === 0) return { type, name, uri, error: 'no revisions available' };
        // Newest first, defensively.
        const sorted = [...revs].sort((a, b) => (a.date < b.date ? 1 : -1));

        // Baseline: first revision older than the newest one tagged with this transport.
        const inTransport = (r: any) =>
            (r.version || '').includes(transportNumber) || (r.versionTitle || '').includes(transportNumber);
        let baseline = null as any;
        const lastIdx = sorted.map(inTransport).lastIndexOf(true);
        if (lastIdx >= 0 && lastIdx + 1 < sorted.length) {
            baseline = sorted[lastIdx + 1];
        } else if (lastIdx < 0 && sorted.length > 1) {
            // Transport tag not found in revision metadata; fall back to previous revision.
            baseline = sorted[1];
        }

        const current = await this.adtclient.getObjectSource(sorted[0].uri);
        const previous = baseline ? await this.adtclient.getObjectSource(baseline.uri) : '';
        const patch = createTwoFilesPatch(
            `${name} (${baseline ? baseline.version || baseline.date : 'new object'})`,
            `${name} (current)`,
            previous,
            current
        );
        return {
            type,
            name,
            uri,
            ...(include ? { include } : {}),
            baselineRevision: baseline ? { version: baseline.version, date: baseline.date, title: baseline.versionTitle } : null,
            exactTransportMatch: lastIdx >= 0,
            diff: patch
        };
    }

    async handleTransportInfo(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const transportInfo = await this.adtclient.transportInfo(
                args.objSourceUrl,
                args.devClass,
                args.operation
            );
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            transportInfo
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to get transport info`, error);
        }
    }

    async handleCreateTransport(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const transportResult = await this.createRequest(
                args.objSourceUrl,
                args.REQUEST_TEXT,
                args.DEVCLASS,
                args.transportLayer,
                undefined,
                args.target
            );
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            transportNumber: transportResult,
                            message: 'Transport created successfully'
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to create transport`, error);
        }
    }

    /**
     * Creates a workbench request. A transport target group such as /ABC_ATO/ (S/4HANA Cloud) goes
     * straight to the Eclipse ADT path (/cts/transportrequests, explicit target): the classic
     * /cts/transports path creates the request there and then fails (CTSPRJ070, TK164), leaving an
     * empty request behind (issue #107). Any other system keeps the classic path, with the new one
     * as a retry when the classic call fails and a target is known.
     */
    private async createRequest(objSourceUrl: string, text: string, devClass?: string, transportLayer?: string, info?: any, explicitTarget?: string): Promise<string> {
        try {
            return await this.createRequestOnce(objSourceUrl, text, devClass, transportLayer, info, explicitTarget);
        } catch (e: any) {
            // SAP may create the request and then refuse to finish it because its enqueue stays in this
            // stateful session (TK 164 "Request ... is locked"): say which request was left behind.
            const nr = /\b([A-Z0-9]{3}K\d{6})\b/.exec(this.formatAdtError(e))?.[1];
            if (nr && /lock|bloque/i.test(this.formatAdtError(e)) && e && typeof e === 'object') {
                try { e.message = `${e.message} (request ${nr} was created but stays locked by this session: call dropSession to release the lock, then reuse ${nr} with transportDetails or remove it with transportDelete)`; } catch { /* read-only message */ }
            }
            throw e;
        }
    }

    private async createRequestOnce(objSourceUrl: string, text: string, devClass?: string, transportLayer?: string, info?: any, explicitTarget?: string): Promise<string> {
        const targetOf = async (): Promise<string> => {
            try {
                const ti: any = info ?? await this.adtclient.transportInfo(objSourceUrl, devClass);
                const own = String(ti?.TARSYSTEM || '').trim();
                if (own) return own;
                // Some systems only report the target on the package's existing requests.
                const tr = (Array.isArray(ti?.TRANSPORTS) ? ti.TRANSPORTS : []).find((t: any) => String(t?.TRFUNCTION || 'K').toUpperCase() === 'K' && t?.TARSYSTEM);
                return String(tr?.TARSYSTEM || '').trim();
            } catch { return ''; }
        };
        const viaRequests = async (target: string) => {
            const owner = await this.logonUser();
            return createRequestViaTransportRequests(this.adtclient.httpClient as any, { text, target, owner });
        };

        const explicit = String(explicitTarget || '').trim();
        let target = explicit || await targetOf();
        // A cloud package without requests reports no target; the classic path then fails with
        // CTSPRJ070. Cloud tenants route development to the /<SID>_ATO/ target group.
        if (!target && this.cloud) {
            const sid = (await this.systemInfo()).sid;
            if (sid) target = `/${sid}_ATO/`;
        }
        if (explicit || /^\/.+\/$/.test(target)) return viaRequests(target);
        try {
            return await this.adtclient.createTransport(objSourceUrl, text, devClass as string, transportLayer);
        } catch (first: any) {
            if (!target) throw first;
            try {
                return await viaRequests(target);
            } catch (second: any) {
                if (first && typeof first === 'object') {
                    try { first.message = `${first.message} (retry on /sap/bc/adt/cts/transportrequests also failed: ${second?.message || second})`; } catch { /* read-only message */ }
                }
                throw first;
            }
        }
    }

    /**
     * The SAP user of this session, owner of the new request's task (as Eclipse ADT sends it).
     * SSO/OAuth clients carry a placeholder name, so the session asks the system; unknown leaves the
     * request without a task, which the first save into it then creates.
     */
    private async logonUser(): Promise<string | undefined> {
        const u = String((this.adtclient as any).username || '').toUpperCase();
        if (u && !['SSO', 'SSO2', 'OAUTH', 'BROWSER'].includes(u)) return u;
        return (await this.systemInfo()).user;
    }

    /** Logon user and system ID from core/http/systeminformation (the call Eclipse ADT makes); empty when it fails. */
    private async systemInfo(): Promise<{ user?: string; sid?: string }> {
        try {
            const res = await this.adtclient.httpClient.request('/sap/bc/adt/core/http/systeminformation', { headers: { Accept: 'application/vnd.sap.adt.core.http.systeminformation.v1+json, application/json' } });
            const info = JSON.parse(String(res?.body || '{}'));
            const up = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().toUpperCase() : undefined);
            return { user: up(info.userName), sid: up(info.systemID) };
        } catch { return {}; }
    }

    async handleHasTransportConfig(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const hasConfig = await this.adtclient.hasTransportConfig();
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            hasConfig
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to check transport config`, error);
        }
    }

    async handleTransportConfigurations(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const configurations = await this.adtclient.transportConfigurations();
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            configurations
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to get transport configurations`, error);
        }
    }

    async handleGetTransportConfiguration(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            // Links returned by transportConfigurations can carry the echoed
            // sap-client query mid-path (".../configurations?sap-client=NNN/<id>"),
            // which lands the GET on the list endpoint. Strip it.
            const url = String(args.url).replace(/\?sap-client=[^/]*(?=\/)/, '');
            const configuration = await this.adtclient.getTransportConfiguration(url);
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            configuration
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to get transport configuration`, error);
        }
    }

    async handleSetTransportsConfig(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.setTransportsConfig(args.uri, args.etag, args.config);
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            result
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to set transports config`, error);
        }
    }

    async handleCreateTransportsConfig(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.createTransportsConfig();
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            result
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to create transports config`, error);
        }
    }

    /**
     * transportDetails that also reads SAP_BASIS 7.40, which ignores the number in
     * /transportrequests/<number> and sends the user's whole tree: the library then
     * finds no tm:request under tm:root and returns an empty object.
     */
    private async transportDetailsAnyRelease(transportNumber: string): Promise<any> {
        const details: any = await this.adtclient.transportDetails(transportNumber);
        if (details?.['tm:number']) return details;
        const raw = await this.adtclient.httpClient.request(`/sap/bc/adt/cts/transportrequests/${encodeURIComponent(transportNumber)}`, { headers: { Accept: 'application/vnd.sap.adt.transportorganizer.v1+xml' } });
        const found = findInUserTree(raw.body, transportNumber);
        if (found) return found;
        if (/<tm:(workbench|customizing)\b/.test(String(raw.body ?? ''))) {
            throw new McpError(ErrorCode.InvalidRequest, `${transportNumber} is not among the requests of the logged-on user. This system (SAP_BASIS 7.40 or older) answers only with the user's own request tree; read other users' requests in SE09/SE10.`);
        }
        return details;
    }

    async handleUserTransports(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            let transports: any = await this.adtclient.userTransports(args.user, args.targets);
            if (isEmptyTransportsOfUser(transports)) {
                // SAP_BASIS 7.40 sends the tree without tm:target levels, which the library reads as empty.
                const raw = await this.adtclient.httpClient.request('/sap/bc/adt/cts/transportrequests', { qs: { user: args.user, targets: args.targets ?? true } });
                const tree = parseUserTreeWithoutTargets(raw.body);
                if (!isEmptyTransportsOfUser(tree)) transports = tree;
            }
            this.trackRequest(startTime, true);
            return this.buildTransportsOfUserResponse(transports, args);
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to get user transports`, error);
        }
    }

    async handleTransportsByConfig(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const transports = await this.adtclient.transportsByConfig(args.configUri, args.targets);
            this.trackRequest(startTime, true);
            return this.buildTransportsOfUserResponse(transports, args);
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to get transports by config`, error);
        }
    }

    // Shared response shaping for userTransports/transportsByConfig, which both
    // return a TransportsOfUser ({ workbench: TransportTarget[], customizing:
    // TransportTarget[] }) - there is no single flat array field, the actual
    // volume is nested two levels down in each target's modifiable/released
    // TransportRequest[] lists. When the full structure is small it is
    // returned as-is (old shape); otherwise it is flattened into one list of
    // { category, targetName, targetDesc, listType, request } entries so it
    // can be paged/shrunk like the other handlers' top-level arrays.
    private buildTransportsOfUserResponse(result: any, args: any): any {
        const requestedPaging = args.startIndex !== undefined || args.maxItems !== undefined;

        if (!requestedPaging) {
            const text = JSON.stringify({ status: 'success', transports: result });
            if (text.length <= SAFE_OUTPUT_CHARS) {
                return { content: [{ type: 'text', text }] };
            }
        }

        const flattened: any[] = [];
        for (const category of ['workbench', 'customizing'] as const) {
            const targets = Array.isArray(result?.[category]) ? result[category] : [];
            for (const target of targets) {
                for (const listType of ['modifiable', 'released'] as const) {
                    const requests = Array.isArray(target?.[listType]) ? target[listType] : [];
                    for (const request of requests) {
                        flattened.push({
                            category,
                            targetName: target?.['tm:name'],
                            targetDesc: target?.['tm:desc'],
                            listType,
                            request
                        });
                    }
                }
            }
        }

        const totalItems = flattened.length;
        const startIndex = Math.max(0, Number(args.startIndex) || 0);
        const initialMaxItems = args.maxItems !== undefined
            ? Math.max(0, Number(args.maxItems))
            : totalItems - startIndex;

        const text = shrinkToFit(initialMaxItems, (count, capped) => {
            const endIndex = Math.min(startIndex + count, totalItems);
            const payload: any = {
                status: 'success',
                transports: flattened.slice(startIndex, endIndex),
                totalItems,
                startIndex,
                returnedItems: Math.max(0, endIndex - startIndex),
                hasMore: endIndex < totalItems
            };
            if (!requestedPaging) {
                payload.autoPaged = true;
            }
            if (capped) {
                payload.capped = true;
                payload.note = 'Requested/default range exceeded the safe response size and was shrunk to fit. Pass a smaller maxItems (or a later startIndex) to continue.';
            }
            return payload;
        });

        return { content: [{ type: 'text', text }] };
    }

    async handleTransportDelete(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.transportDelete(args.transportNumber);
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            result
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to delete transport`, error);
        }
    }

    /** Every object entry of a request and its tasks, with the number each one is addressed at. */
    private static objectEntries(details: any): Array<TransportObjectEntry & { owner: string }> {
        const list = (n: any) => (Array.isArray(n?.objects) ? n.objects : []).map((o: any) => ({
            owner: String(n['tm:number']), pgmid: String(o['tm:pgmid'] || ''), type: String(o['tm:type'] || ''),
            name: String(o['tm:name'] || ''), position: String(o['tm:position'] ?? '')
        }));
        return [details, ...(Array.isArray(details?.tasks) ? details.tasks : [])].flatMap(list);
    }

    async handleTransportRemoveObjects(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const number = String(args.transportNumber || '').trim().toUpperCase();
            const wanted: any[] = Array.isArray(args.objects) ? args.objects : [];
            if (!number) throw new McpError(ErrorCode.InvalidParams, 'transportNumber is required');
            if (args.all !== true && !wanted.length) throw new McpError(ErrorCode.InvalidParams, 'Pass objects (type and name) or all=true');
            const key = (p: string, t: string, n: string) => `${p}|${t}|${n}`.toUpperCase();
            const wantedKeys = new Set(wanted.map(o => key(String(o.pgmid || 'R3TR').trim(), String(o.type || '').trim(), String(o.name || '').trim())));
            // CORR entries (merge and release comments) are not objects: SAP refuses to delete them and drops them with the request.
            const picked = (e: TransportObjectEntry) => e.pgmid.toUpperCase() !== 'CORR' && (args.all === true || wantedKeys.has(key(e.pgmid, e.type, e.name.trim())));

            const before = TransportHandlers.objectEntries(await this.transportDetailsAnyRelease(number)).filter(picked);
            // Highest position first per task, so earlier positions do not shift under the next call.
            before.sort((a, b) => a.owner.localeCompare(b.owner) || Number(b.position) - Number(a.position));
            const failed: any[] = [];
            for (const e of before) {
                try { await removeTransportObject(this.adtclient.httpClient as any, e.owner, e); }
                catch (err: any) { failed.push({ task: e.owner, pgmid: e.pgmid, type: e.type, name: e.name, error: String(err?.message || err).slice(0, 300) }); }
            }
            // A 200 does not prove the entry went away: the list read afterwards does.
            const left = TransportHandlers.objectEntries(await this.transportDetailsAnyRelease(number)).filter(picked);
            const leftKeys = new Set(left.map(e => key(e.pgmid, e.type, e.name.trim())));
            const removed = before.filter(e => !leftKeys.has(key(e.pgmid, e.type, e.name.trim())));
            const found = new Set(before.map(e => key(e.pgmid, e.type, e.name.trim())));
            const notFound = args.all === true ? [] : wanted.filter(o => !found.has(key(String(o.pgmid || 'R3TR').trim(), String(o.type || '').trim(), String(o.name || '').trim())));
            const dup = failed.some(f => /more than once|sort and compress/i.test(f.error));
            this.trackRequest(startTime, true);
            return { content: [{ type: 'text', text: JSON.stringify({
                status: left.length || failed.length ? 'partial' : 'success',
                removed: removed.map(e => ({ task: e.owner, pgmid: e.pgmid, type: e.type, name: e.name.trim() })),
                stillInRequest: left.map(e => ({ task: e.owner, pgmid: e.pgmid, type: e.type, name: e.name.trim() })),
                notFound, failed,
                ...(dup ? { hint: 'An entry is listed more than once: call transportSortAndCompress on the task, then run this again.' } : {})
            }) }] };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            if (error instanceof McpError) throw error;
            throw this.adtFailure(`Failed to remove objects from transport`, error);
        }
    }

    async handleTransportAddObjects(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const number = String(args.transportNumber || '').trim().toUpperCase();
            const wanted = (Array.isArray(args.objects) ? args.objects : []).map((o: any) => ({
                pgmid: String(o?.pgmid || 'R3TR').trim().toUpperCase(), type: String(o?.type || '').trim().toUpperCase(), name: String(o?.name || '').trim().toUpperCase()
            }));
            if (!number) throw new McpError(ErrorCode.InvalidParams, 'transportNumber is required');
            if (!wanted.length || wanted.some((o: any) => !o.type || !o.name)) throw new McpError(ErrorCode.InvalidParams, 'Pass objects, each with type and name');
            const key = (o: { pgmid: string; type: string; name: string }) => `${o.pgmid}|${o.type}|${o.name.trim()}`.toUpperCase();
            const http = this.adtclient.httpClient as any;

            const details = await this.transportDetailsAnyRelease(number);
            const tasks: any[] = Array.isArray(details?.tasks) ? details.tasks : [];
            // A task number reads back as itself with no tasks. A request is addressed at a modifiable task of the
            // logged-on user; a released task, or one of a colleague, would refuse every entry.
            let task = number;
            if (tasks.length) {
                const user = (await this.logonUser().catch(() => undefined)) || '';
                const open = tasks.filter((t) => String(t['tm:status'] || '') === 'D');
                const mine = open.find((t) => String(t['tm:owner'] || '').toUpperCase() === user);
                task = String((mine || open[0] || tasks[0])['tm:number']);
            }
            const present = new Set(TransportHandlers.objectEntries(details).map(key));
            const alreadyInRequest = wanted.filter((o: any) => present.has(key(o)));
            const toAdd = wanted.filter((o: any) => !present.has(key(o)));

            const failed: any[] = [];
            let taskTypeChanged = false;
            for (const o of toAdd) {
                try { await addTransportObject(http, task, o); }
                catch (err: any) {
                    let msg = String(err?.message || err);
                    // Unclassified task: SAP allows objects only once the task is Development/Correction.
                    if (!taskTypeChanged && /TK127|only allowed in correction|Unclassified/i.test(msg)) {
                        try { await changeTaskType(http, task, 'S'); taskTypeChanged = true; await addTransportObject(http, task, o); continue; }
                        catch (err2: any) { msg = String(err2?.message || err2); }
                    }
                    failed.push({ ...o, error: msg.slice(0, 300) });
                }
            }
            // A 200 does not prove the entry landed: the list read afterwards does.
            const after = new Set(TransportHandlers.objectEntries(await this.transportDetailsAnyRelease(number)).map(key));
            const failedKeys = new Set(failed.map(key));
            const added = toAdd.filter((o: any) => after.has(key(o)));
            const notAdded = toAdd.filter((o: any) => !after.has(key(o)) && !failedKeys.has(key(o)));
            this.trackRequest(startTime, true);
            return { content: [{ type: 'text', text: JSON.stringify({
                status: notAdded.length || failed.length ? 'partial' : 'success',
                task, taskTypeChanged, added, alreadyInRequest, notAdded, failed,
                ...(!tasks.length && failed.length ? { hint: `If ${number} is a request without a task, create one with transportAddUser and run this again.` } : {})
            }) }] };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            if (error instanceof McpError) throw error;
            throw this.adtFailure(`Failed to add objects to transport`, error);
        }
    }

    async handleTransportSortAndCompress(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            await sortAndCompressTransport(this.adtclient.httpClient as any, String(args.transportNumber || '').trim().toUpperCase());
            this.trackRequest(startTime, true);
            return { content: [{ type: 'text', text: JSON.stringify({ status: 'success', message: 'Object list sorted and compressed' }) }] };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to sort and compress transport`, error);
        }
    }

    async handleTransportRelease(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.transportRelease(args.transportNumber, args.ignoreLocks, args.IgnoreATC);
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            result
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to release transport`, error);
        }
    }

    async handleTransportSetOwner(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.transportSetOwner(args.transportNumber, args.targetuser);
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            result
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to set transport owner`, error);
        }
    }

    async handleTransportAddUser(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.transportAddUser(args.transportNumber, args.user);
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            result
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to add user to transport`, error);
        }
    }

    async handleSystemUsers(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const users = await this.adtclient.systemUsers();
            this.trackRequest(startTime, true);

            const requestedPaging = args.startIndex !== undefined || args.maxItems !== undefined;

            if (!requestedPaging) {
                const text = JSON.stringify({ status: 'success', users });
                if (text.length <= SAFE_OUTPUT_CHARS) {
                    return { content: [{ type: 'text', text }] };
                }
            }

            const totalItems = users.length;
            const startIndex = Math.max(0, Number(args.startIndex) || 0);
            const initialMaxItems = args.maxItems !== undefined
                ? Math.max(0, Number(args.maxItems))
                : totalItems - startIndex;

            const text = shrinkToFit(initialMaxItems, (count, capped) => {
                const endIndex = Math.min(startIndex + count, totalItems);
                const payload: any = {
                    status: 'success',
                    users: users.slice(startIndex, endIndex),
                    totalItems,
                    startIndex,
                    returnedItems: Math.max(0, endIndex - startIndex),
                    hasMore: endIndex < totalItems
                };
                if (!requestedPaging) {
                    payload.autoPaged = true;
                }
                if (capped) {
                    payload.capped = true;
                    payload.note = 'Requested/default range exceeded the safe response size and was shrunk to fit. Pass a smaller maxItems (or a later startIndex) to continue.';
                }
                return payload;
            });

            return { content: [{ type: 'text', text }] };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to get system users`, error);
        }
    }

    async handleTransportReference(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const reference = await this.adtclient.transportReference(args.pgmid, args.obj_wbtype, args.obj_name, args.tr_number);
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            reference
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to get transport reference`, error);
        }
    }

    /**
     * Deterministic transport choice for a write: recorded lock > preferred
     * modifiable candidate > newest modifiable candidate > none for local
     * packages > create on request.
     */
    async handleResolveTransport(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const info: any = await this.adtclient.transportInfo(args.objSourceUrl, args.devClass);
            const messages: any[] = Array.isArray(info?.MESSAGES) ? info.MESSAGES : [];
            const errors = messages.filter(m => /^[EAX]$/i.test(String(m.SEVERITY || '')));
            const devClass = info?.DEVCLASS || args.devClass || undefined;
            const recording = String(info?.RECORDING || '').toUpperCase() === 'X';
            const local = String(info?.DLVUNIT || '').toUpperCase() === 'LOCAL' || /^\$/.test(String(devClass || '')) || (!recording && !info?.LOCKS);
            const modifiable = (t: any): boolean => /^[DL]$/i.test(String(t?.TRSTATUS || ''));
            const candidates: any[] = (Array.isArray(info?.TRANSPORTS) ? info.TRANSPORTS : [])
                .filter(modifiable)
                .map((t: any) => ({ transport: t.TRKORR, description: t.AS4TEXT, status: t.TRSTATUS, owner: t.AS4USER, target: t.TARSYSTEM, date: t.AS4DATE, time: t.AS4TIME }))
                .sort((a: any, b: any) => String(b.date + b.time).localeCompare(String(a.date + a.time)));

            const done = (payload: any) => {
                this.trackRequest(startTime, true);
                return { content: [{ type: 'text', text: JSON.stringify({ status: 'success', devClass, recording, candidates, messages, ...payload }) }] };
            };

            if (errors.length > 0) {
                throw new McpError(ErrorCode.InvalidRequest, `Transport check failed: ${errors.map(m => m.TEXT).join('; ')}`);
            }
            const lockTr = info?.LOCKS?.HEADER?.TRKORR;
            if (lockTr) {
                return done({
                    transport: lockTr, needsTransport: true,
                    reason: 'object is already recorded in this modifiable transport (transport lock); it must be used',
                    tasks: (info.LOCKS.TASKS || []).map((t: any) => t.TRKORR)
                });
            }
            if (local) {
                return done({ transport: null, needsTransport: false, reason: 'local (non-transportable) package: no transport request needed' });
            }
            if (args.preferTransport) {
                const hit = candidates.find(c => c.transport === String(args.preferTransport).toUpperCase());
                if (hit) return done({ transport: hit.transport, needsTransport: true, reason: 'preferred transport is modifiable and assigned to the current user' });
            }
            if (candidates.length > 0) {
                return done({ transport: candidates[0].transport, needsTransport: true, reason: 'newest modifiable transport of the current user for this package' + (args.preferTransport ? ' (preferTransport was not among the candidates)' : '') });
            }
            if (args.createIfMissing === true) {
                const text = args.requestText || `abap-adt-mcp: changes in ${devClass || 'package'}`;
                const created = await this.createRequest(args.objSourceUrl, text, devClass, undefined, info);
                return done({ transport: created, needsTransport: true, created: true, reason: 'no modifiable transport existed; a new one was created' });
            }
            return done({ transport: null, needsTransport: true, reason: 'transportable package but no modifiable transport for the current user: call createTransport or rerun with createIfMissing=true' });
        } catch (error: any) {
            this.trackRequest(startTime, false);
            if (error instanceof McpError) throw error;
            throw this.adtFailure(`Failed to resolve transport`, error);
        }
    }
}
