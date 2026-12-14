import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import { BaseHandler } from './BaseHandler.js';
import type { ToolDefinition } from '../types/tools.js';
import { SAFE_OUTPUT_CHARS, shrinkToFit } from '../lib/responseSizing.js';

const TRACE_PARAMETER_DEFAULTS = {
    allMiscAbapStatements: false, allProceduralUnits: true, allInternalTableEvents: false, allDynproEvents: false,
    description: 'MCP trace', aggregate: true, explicitOnOff: false, withRfcTracing: true, allSystemKernelEvents: false,
    sqlTrace: true, allDbEvents: true, maxSizeForTraceFile: 30720, maxTimeForTracing: 1800,
};

/** MCP clients send these arguments as JSON text; abap-adt-api needs objects (it read fields of a string before). */
function jsonArg(value: any, name: string): Record<string, any> {
    if (value && typeof value === 'object') return value;
    if (typeof value !== 'string' || !value.trim()) return {};
    try {
        const parsed = JSON.parse(value);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch { /* reported below */ }
    throw new McpError(ErrorCode.InvalidParams, `${name} must be a JSON object`);
}

export function traceParameters(value: any) {
    return { ...TRACE_PARAMETER_DEFAULTS, ...jsonArg(value, 'parameters') };
}

export function traceConfig(value: any, client: { username?: string; client?: string }) {
    const c = jsonArg(value, 'config');
    if (!c.parametersId) throw new McpError(ErrorCode.InvalidParams, 'config.parametersId is required: call tracesSetParameters first and pass the URI it returns');
    const processType = String(c.processType || 'ANY').toUpperCase();
    const objectType = String(c.objectType || 'ANY').toUpperCase();
    // SSO/OAuth sessions carry a placeholder user name: a trace for it would never record anything.
    const traceUser = String(c.traceUser || client.username || '').toUpperCase();
    if (!traceUser || ['SSO', 'SSO2', 'OAUTH', 'BROWSER'].includes(traceUser)) throw new McpError(ErrorCode.InvalidParams, 'config.traceUser is required: this session has no SAP user name of its own (pass the SAP user to trace)');
    const expires = c.expires ? new Date(c.expires) : new Date(Date.now() + 3600_000);
    if (isNaN(expires.getTime())) throw new McpError(ErrorCode.InvalidParams, 'config.expires must be an ISO date/time');
    return {
        ...c,
        processType, objectType,
        traceUser,
        traceClient: String(c.traceClient || client.client || ''),
        description: c.description || `MCP ${processType} ${objectType}`,
        maximalExecutions: Number(c.maximalExecutions) || 1,
        expires: expires.toISOString(),
        server: c.server || '*',
    } as any;
}

export class TraceHandlers extends BaseHandler {
    getTools(): ToolDefinition[] {
        return [
            {
                name: 'tracesList',
                description: 'Retrieves a list of traces.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        user: {
                            type: 'string',
                            description: 'The user.',
                            optional: true
                        }
                    }
                }
            },
            {
                name: 'tracesListRequests',
                description: 'Retrieves a list of trace requests.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        user: {
                            type: 'string',
                            description: 'The user.',
                            optional: true
                        }
                    }
                }
            },
            {
                name: 'tracesHitList',
                description: 'Retrieves the hit list for a trace. For a large hit list, use startIndex/maxItems to page through the entries instead of retrieving them all at once.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        id: {
                            type: 'string',
                            description: 'The ID of the trace.'
                        },
                        withSystemEvents: {
                            type: 'boolean',
                            description: 'Whether to include system events.',
                            optional: true
                        },
                        startIndex: {
                            type: 'number',
                            description: '0-based index of the hit list entry to start from (default 0). Use with maxItems to page through a large hit list.',
                            optional: true
                        },
                        maxItems: {
                            type: 'number',
                            description: 'Maximum number of hit list entries to return from startIndex. Omit to return the rest.',
                            optional: true
                        }
                    },
                    required: ['id']
                }
            },
            {
                name: 'tracesDbAccess',
                description: 'Retrieves database access information for a trace. For many DB accesses, use startIndex/maxItems to page through the access list instead of retrieving it all at once.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        id: {
                            type: 'string',
                            description: 'The ID of the trace.'
                        },
                        withSystemEvents: {
                            type: 'boolean',
                            description: 'Whether to include system events.',
                            optional: true
                        },
                        startIndex: {
                            type: 'number',
                            description: '0-based index of the DB access entry to start from (default 0). Use with maxItems to page through a large access list.',
                            optional: true
                        },
                        maxItems: {
                            type: 'number',
                            description: 'Maximum number of DB access entries to return from startIndex. Omit to return the rest.',
                            optional: true
                        }
                    },
                    required: ['id']
                }
            },
            {
                name: 'tracesStatements',
                description: 'Retrieves statements for a trace. For many statements, use startIndex/maxItems to page through the statement list instead of retrieving it all at once.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        id: {
                            type: 'string',
                            description: 'The ID of the trace.'
                        },
                        options: {
                            type: 'string',
                            description: 'Options for retrieving statements.',
                            optional: true
                        },
                        startIndex: {
                            type: 'number',
                            description: '0-based index of the statement to start from (default 0). Use with maxItems to page through a large statement list.',
                            optional: true
                        },
                        maxItems: {
                            type: 'number',
                            description: 'Maximum number of statements to return from startIndex. Omit to return the rest.',
                            optional: true
                        }
                    },
                    required: ['id']
                }
            },
            {
                name: 'tracesSetParameters',
                description: 'Sets trace parameters.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        parameters: {
                            type: 'string',
                            description: 'JSON object (string or object) with the SAT trace parameters; omitted keys use defaults: {"description":"MCP trace","allProceduralUnits":true,"sqlTrace":true,"allDbEvents":true,"allMiscAbapStatements":false,"allInternalTableEvents":false,"allDynproEvents":false,"aggregate":true,"explicitOnOff":false,"withRfcTracing":true,"allSystemKernelEvents":false,"maxSizeForTraceFile":30720,"maxTimeForTracing":1800}. Returns the parametersId (URI) for tracesCreateConfiguration.'
                        }
                    },
                    required: ['parameters']
                }
            },
            {
                name: 'tracesCreateConfiguration',
                description: 'Creates a trace configuration.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        config: {
                            type: 'string',
                            description: 'JSON object (string or object): {"parametersId": "<URI from tracesSetParameters>", "processType": "BATCH"|"DIALOG"|"HTTP"|"RFC"|"SHARED_OBJECTS_AREA"|"ANY", "objectType": "REPORT"|"TRANSACTION"|"URL"|"FUNCTION_MODULE"|"SHARED_OBJECTS_AREA"|"ANY", "traceUser": "<SAP user, default logged-on user>", "traceClient": "<default connected client>", "description": "...", "maximalExecutions": 1, "expires": "<ISO time, default now+1h>", "server": "*"}. Allowed pairs: BATCH→REPORT, DIALOG→TRANSACTION|REPORT, HTTP→URL, RFC→FUNCTION_MODULE, ANY→any. A background job is traced with processType BATCH + objectType REPORT; read the result with tracesList / tracesHitList / tracesDbAccess, then tracesDeleteConfiguration.'
                        }
                    },
                    required: ['config']
                }
            },
            {
                name: 'tracesDeleteConfiguration',
                description: 'Deletes a trace configuration.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        id: {
                            type: 'string',
                            description: 'The ID of the trace configuration.'
                        }
                    },
                    required: ['id']
                }
            },
            {
                name: 'tracesDelete',
                description: 'Deletes a trace.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        id: {
                            type: 'string',
                            description: 'The ID of the trace.'
                        }
                    },
                    required: ['id']
                }
            }
        ];
    }

    async handle(toolName: string, args: any): Promise<any> {
        switch (toolName) {
            case 'tracesList':
                return this.handleTracesList(args);
            case 'tracesListRequests':
                return this.handleTracesListRequests(args);
            case 'tracesHitList':
                return this.handleTracesHitList(args);
            case 'tracesDbAccess':
                return this.handleTracesDbAccess(args);
            case 'tracesStatements':
                return this.handleTracesStatements(args);
            case 'tracesSetParameters':
                return this.handleTracesSetParameters(args);
            case 'tracesCreateConfiguration':
                return this.handleTracesCreateConfiguration(args);
            case 'tracesDeleteConfiguration':
                return this.handleTracesDeleteConfiguration(args);
            case 'tracesDelete':
                return this.handleTracesDelete(args);
            default:
                throw new McpError(ErrorCode.MethodNotFound, `Unknown trace tool: ${toolName}`);
        }
    }

    async handleTracesList(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const traces = await this.adtclient.tracesList(args.user);
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            traces
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to get traces list`, error);
        }
    }

    async handleTracesListRequests(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const requests = await this.adtclient.tracesListRequests(args.user);
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            requests
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            throw this.adtFailure(`Failed to get trace requests`, error);
        }
    }

    async handleTracesHitList(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            // Resolves to TraceHitList: { parentLink, entries: HitListEntry[] }.
            // `entries` is the array that scales with how much code the trace
            // profiled - page over it while keeping parentLink intact.
            const hitList = await this.adtclient.tracesHitList(args.id, args.withSystemEvents);
            this.trackRequest(startTime, true);

            const requestedPaging = args.startIndex !== undefined || args.maxItems !== undefined;

            if (!requestedPaging) {
                const text = JSON.stringify({ status: 'success', hitList });
                if (text.length <= SAFE_OUTPUT_CHARS) {
                    return { content: [{ type: 'text', text }] };
                }
            }

            const allEntries: any[] = Array.isArray(hitList?.entries) ? hitList.entries : [];
            const totalItems = allEntries.length;
            const startIndex = Math.max(0, Number(args.startIndex) || 0);
            const initialMaxItems = args.maxItems !== undefined
                ? Math.max(0, Number(args.maxItems))
                : totalItems - startIndex;

            const text = shrinkToFit(initialMaxItems, (count, capped) => {
                const endIndex = Math.min(startIndex + count, totalItems);
                const pagedHitList = { ...hitList, entries: allEntries.slice(startIndex, endIndex) };
                const payload: any = {
                    status: 'success',
                    hitList: pagedHitList,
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
            throw this.adtFailure(`Failed to get trace hit list`, error);
        }
    }

    async handleTracesDbAccess(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            // Resolves to TraceDBAccessResponse: { parentLink, dbaccesses: Dbaccess[],
            // tables: Table[] }. `dbaccesses` is the array that scales with the
            // trace's profiled DB calls (the main results array); `tables` is
            // the bounded set of distinct tables referenced and is left as-is.
            const dbAccess = await this.adtclient.tracesDbAccess(args.id, args.withSystemEvents);
            this.trackRequest(startTime, true);

            const requestedPaging = args.startIndex !== undefined || args.maxItems !== undefined;

            if (!requestedPaging) {
                const text = JSON.stringify({ status: 'success', dbAccess });
                if (text.length <= SAFE_OUTPUT_CHARS) {
                    return { content: [{ type: 'text', text }] };
                }
            }

            const allAccesses: any[] = Array.isArray(dbAccess?.dbaccesses) ? dbAccess.dbaccesses : [];
            const totalItems = allAccesses.length;
            const startIndex = Math.max(0, Number(args.startIndex) || 0);
            const initialMaxItems = args.maxItems !== undefined
                ? Math.max(0, Number(args.maxItems))
                : totalItems - startIndex;

            const text = shrinkToFit(initialMaxItems, (count, capped) => {
                const endIndex = Math.min(startIndex + count, totalItems);
                const pagedDbAccess = { ...dbAccess, dbaccesses: allAccesses.slice(startIndex, endIndex) };
                const payload: any = {
                    status: 'success',
                    dbAccess: pagedDbAccess,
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
            throw this.adtFailure(`Failed to get trace DB access`, error);
        }
    }

    async handleTracesStatements(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            // Resolves to TraceStatementResponse: { withDetails, withSysEvents,
            // count, parentLink, statements: TraceStatement[] }. `statements`
            // is the array that scales with the trace's profiled statements.
            const statements = await this.adtclient.tracesStatements(args.id, args.options);
            this.trackRequest(startTime, true);

            const requestedPaging = args.startIndex !== undefined || args.maxItems !== undefined;

            if (!requestedPaging) {
                const text = JSON.stringify({ status: 'success', statements });
                if (text.length <= SAFE_OUTPUT_CHARS) {
                    return { content: [{ type: 'text', text }] };
                }
            }

            const allStatements: any[] = Array.isArray(statements?.statements) ? statements.statements : [];
            const totalItems = allStatements.length;
            const startIndex = Math.max(0, Number(args.startIndex) || 0);
            const initialMaxItems = args.maxItems !== undefined
                ? Math.max(0, Number(args.maxItems))
                : totalItems - startIndex;

            const text = shrinkToFit(initialMaxItems, (count, capped) => {
                const endIndex = Math.min(startIndex + count, totalItems);
                const pagedStatements = { ...statements, statements: allStatements.slice(startIndex, endIndex) };
                const payload: any = {
                    status: 'success',
                    statements: pagedStatements,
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
            throw this.adtFailure(`Failed to get trace statements`, error);
        }
    }

    async handleTracesSetParameters(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.tracesSetParameters(traceParameters(args.parameters));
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
            if (error instanceof McpError) throw error;
            throw this.adtFailure(`Failed to set trace parameters`, error);
        }
    }

    async handleTracesCreateConfiguration(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.tracesCreateConfiguration(traceConfig(args.config, this.adtclient as any));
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
            if (error instanceof McpError) throw error;
            throw this.adtFailure(`Failed to create trace configuration`, error);
        }
    }

    async handleTracesDeleteConfiguration(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.tracesDeleteConfiguration(args.id);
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
            throw this.adtFailure(`Failed to delete trace configuration`, error);
        }
    }

    async handleTracesDelete(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.tracesDelete(args.id);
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
            throw this.adtFailure(`Failed to delete trace`, error);
        }
    }
}
