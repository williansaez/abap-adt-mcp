import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import { BaseHandler } from './BaseHandler.js';
import type { ToolDefinition } from '../types/tools.js';

const SESSION_PLACEHOLDERS = ['SSO', 'SSO2', 'OAUTH', 'BROWSER'];
const LOGPOINT_TYPES = ['SimpleVariable', 'StackTrace', 'SqlTrace', 'TableBufferTrace', 'UserDefined'] as const;

/**
 * Dynamic logpoints (ADT "Dynamic Logpoints", SDLP): log values at a source
 * line without changing the code. Works where the debugger cannot attach.
 */
export class LogpointHandlers extends BaseHandler {
    getTools(): ToolDefinition[] {
        return [
            {
                name: 'logpoints',
                description: 'List the dynamic logpoints of a user (default: the logged-on user), with location, definition, activation window, call count and last call. Use the returned location href with logpointLogs and logpointDelete.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        user: { type: 'string', description: 'SAP user whose logpoints to list (default: the logged-on user)', optional: true }
                    }
                }
            },
            {
                name: 'logpointCreate',
                description: 'Create a dynamic logpoint at a source line, so a running program logs values there without a code change (like Eclipse "Add Dynamic Logpoint"). Types: SimpleVariable (log the expression in subKey, e.g. "LV_BUKRS"), StackTrace, SqlTrace, TableBufferTrace, UserDefined (subKey = grouping key expression, fields = logged fields expression). It expires after activeHours (default 24); read the result with logpoints then logpointLogs.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        objectSourceUrl: { type: 'string', description: 'Source URL of the include that holds the line, e.g. /sap/bc/adt/oo/classes/zcl_x/source/main or a class include URL from classIncludes' },
                        line: { type: 'number', description: 'Line number (1-based) where the logpoint fires' },
                        type: { type: 'string', enum: [...LOGPOINT_TYPES], description: 'What to log (default SimpleVariable)', optional: true },
                        subKey: { type: 'string', description: 'SimpleVariable: the variable or expression to log. UserDefined: the key expression. Ignored for the trace types.', optional: true },
                        fields: { type: 'string', description: 'UserDefined only: the fields expression to log', optional: true },
                        condition: { type: 'string', description: 'Optional ABAP condition; the logpoint logs only when it is true', optional: true },
                        description: { type: 'string', description: 'Short description shown in the logpoint list', optional: true },
                        users: { type: 'string', description: 'Comma-separated SAP users whose sessions trigger the logpoint (default: all users)', optional: true },
                        activeHours: { type: 'number', description: 'Hours until the logpoint deactivates (default 24, max 168)', optional: true }
                    },
                    required: ['objectSourceUrl', 'line']
                }
            },
            {
                name: 'logpointLogs',
                description: 'Read what a dynamic logpoint recorded: the keys (one per distinct subKey value, with call count) and, for each key up to maxKeys, the logged fields and values.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        location: { type: 'string', description: 'Logpoint location href as returned by logpoints (links) or logpointCreate' },
                        maxKeys: { type: 'number', description: 'Maximum number of keys to read logs for (default 10)', optional: true }
                    },
                    required: ['location']
                }
            },
            {
                name: 'logpointDelete',
                description: 'Delete a dynamic logpoint and its logs.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        location: { type: 'string', description: 'Logpoint location href as returned by logpoints or logpointCreate' }
                    },
                    required: ['location']
                }
            }
        ];
    }

    async handle(toolName: string, args: any): Promise<any> {
        const startTime = performance.now();
        try {
            let result: any;
            switch (toolName) {
                case 'logpoints': {
                    const user = String(args.user || this.adtclient.username || '').toUpperCase();
                    // SSO sessions carry a placeholder name: SAP would answer an empty list for it.
                    if (!args.user && (!user || SESSION_PLACEHOLDERS.includes(user))) throw new McpError(ErrorCode.InvalidParams, 'user is required: this session has no SAP user name of its own (pass your SAP user)');
                    result = { status: 'success', logpoints: await this.adtclient.logpoints(user) };
                    break;
                }
                case 'logpointCreate':
                    result = await this.create(args);
                    break;
                case 'logpointLogs':
                    result = await this.logs(String(args.location), Math.max(1, Number(args.maxKeys) || 10));
                    break;
                case 'logpointDelete':
                    await this.adtclient.deleteLogpoint(String(args.location));
                    result = { status: 'success', deleted: args.location };
                    break;
                default:
                    throw new McpError(ErrorCode.MethodNotFound, `Unknown logpoint tool: ${toolName}`);
            }
            this.trackRequest(startTime, true);
            return { content: [{ type: 'text', text: JSON.stringify(result) }] };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            if (error instanceof McpError) throw error;
            throw this.adtFailure(`Failed to run ${toolName}`, error);
        }
    }

    private async create(args: any) {
        const line = Number(args.line);
        if (!Number.isInteger(line) || line < 1) throw new McpError(ErrorCode.InvalidParams, 'line must be a positive integer');
        const type = (args.type || 'SimpleVariable') as typeof LOGPOINT_TYPES[number];
        if (!LOGPOINT_TYPES.includes(type)) throw new McpError(ErrorCode.InvalidParams, `type must be one of ${LOGPOINT_TYPES.join(', ')}`);
        if ((type === 'SimpleVariable' || type === 'UserDefined') && !args.subKey) throw new McpError(ErrorCode.InvalidParams, `${type} needs subKey`);
        if (type === 'UserDefined' && !args.fields) throw new McpError(ErrorCode.InvalidParams, 'UserDefined needs fields');
        const hours = Math.min(168, Math.max(1, Number(args.activeHours) || 24));

        const sourceUrl = String(args.objectSourceUrl).split('#')[0];
        // Classes and executable programs are their own main program (SAP answers 404 on .../mainprograms for a program);
        // mainPrograms answers for program and function group includes.
        const cls = sourceUrl.match(/^(\/sap\/bc\/adt\/oo\/classes\/([^/]+))/);
        const prog = sourceUrl.match(/^(\/sap\/bc\/adt\/programs\/programs\/([^/]+))/);
        const mains: any[] = cls
            ? [{ 'adtcore:uri': cls[1], 'adtcore:type': 'CLAS/OC', 'adtcore:name': decodeURIComponent(cls[2]).toUpperCase() }]
            : prog
                ? [{ 'adtcore:uri': prog[1], 'adtcore:type': 'PROG/P', 'adtcore:name': decodeURIComponent(prog[2]).toUpperCase() }]
                : await this.adtclient.mainPrograms(sourceUrl);
        const main = mains?.[0];
        if (!main) throw new McpError(ErrorCode.InvalidRequest, `No main program found for ${sourceUrl}; pass the source URL of an include that belongs to a program, class or function group`);
        const includeName = sourceUrl.split('/').filter(Boolean).slice(-3).find((p: string) => !/^(source|main|includes)$/.test(p)) || '';

        // An empty list records every user's runtime values. Default to the logged-on user; SSO sessions carry a placeholder name, so those must say who.
        let users = String(args.users || '').split(',').map((u: string) => u.trim().toUpperCase()).filter(Boolean);
        if (!users.length) {
            const me = String((this.adtclient as any).username || '').toUpperCase();
            if (!me || SESSION_PLACEHOLDERS.includes(me)) throw new McpError(ErrorCode.InvalidParams, 'users is required: a logpoint without a user filter would record every user\'s values (pass your SAP user, comma separated for several)');
            users = [me];
        }
        const definition = this.adtclient.createLogPointDefinition({
            type, subKey: args.subKey, fields: args.fields, condition: args.condition, description: args.description,
        } as any);
        const location = await this.adtclient.createLogpoint({
            location: {
                // No type attribute: SAP's SADT_OBJECT_REFERENCE dumps (CX_ST_COND_CHECK_FAIL) on an empty adtcore:type.
                includePosition: { uri: `${sourceUrl}#start=${line},0`, name: includeName.toUpperCase() } as any,
                mainProgram: { uri: main['adtcore:uri'], type: main['adtcore:type'], name: main['adtcore:name'] },
            },
            definition,
            activation: {
                // SDLP_ADT_LOGPOINT requires the state attribute (dumps CX_ST_MATCH_ATTRIBUTE without it); 'A' = IF_DLP_DYNAMIC_LOGPOINT=>c_status_active.
                state: 'A',
                activeUntil: new Date(Date.now() + hours * 3600_000).toISOString(),
                users,
            },
        });
        return { status: 'success', location, mainProgram: main['adtcore:name'], activeHours: hours, next: 'Run the program, then logpointLogs with this location; logpointDelete when done.' };
    }

    private async logs(location: string, maxKeys: number) {
        // Logs sit in each server's shared memory until collected (Eclipse does this on refresh): without it fresh calls read as 0.
        let collectedServers: string[] | undefined;
        try { collectedServers = await this.adtclient.getLogServers(); } catch { /* reading what is already persisted still works */ }
        const keys = await this.adtclient.getLogKeys(location, maxKeys);
        const entries = [];
        for (const key of keys.slice(0, maxKeys)) {
            // SimpleVariable logs only the key (subKey value): such keys carry no log-fields link.
            const hasFields = (key.links || []).some((l: any) => String(l.rel || '').includes('/dlp/logfields'));
            const logs = hasFields ? await this.adtclient.getLogPointLogs(location, key) : { fields: [] as any[] };
            entries.push({ key: key.value, calls: key.calls, lastCall: key.lastCall, fields: logs.fields.map(f => ({ name: f.name, kind: f.kind, values: f.values.map((v: any) => v.value) })) });
        }
        return { status: 'success', location, collectedServers, keys: keys.length, entries };
    }
}
