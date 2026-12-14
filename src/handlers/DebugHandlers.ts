import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import { BaseHandler } from './BaseHandler.js';
import type { ToolDefinition } from '../types/tools.js';
import { SAFE_OUTPUT_CHARS, shrinkToFit } from '../lib/responseSizing.js';

/** The variables container of a watchpoint, as debuggerChildVariables expects it (SAP dumps on "@WATCHPOINTS.<id>"). */
function withValuesParent(watchpoints: any): any {
    const list = Array.isArray(watchpoints) ? watchpoints : [];
    return list.map((w: any) => (w && w.id !== undefined ? { ...w, valuesParent: `@WATCHPOINTS./sap/bc/adt/debugger/watchpoints/${w.id}` } : w));
}

export class DebugHandlers extends BaseHandler {
    getTools(): ToolDefinition[] {
        return [
            {
                name: 'debuggerListeners',
                description: 'Retrieves a list of debugger listeners.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        debuggingMode: {
                            type: 'string',
                            description: 'The debugging mode.'
                        },
                        terminalId: {
                            type: 'string',
                            description: 'The terminal ID.'
                        },
                        ideId: {
                            type: 'string',
                            description: 'The IDE ID.'
                        },
                        user: {
                            type: 'string',
                            description: 'The user.'
                        },
                        checkConflict: {
                            type: 'boolean',
                            description: 'Whether to check for conflicts.',
                            optional: true
                        }
                    },
                    required: ['debuggingMode', 'terminalId', 'ideId', 'user']
                }
            },
            {
                name: 'debuggerListen',
                description: 'Listens for debugging events.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        debuggingMode: {
                            type: 'string',
                            description: 'The debugging mode.'
                        },
                        terminalId: {
                            type: 'string',
                            description: 'The terminal ID.'
                        },
                        ideId: {
                            type: 'string',
                            description: 'The IDE ID.'
                        },
                        user: {
                            type: 'string',
                            description: 'The user.'
                        },
                        checkConflict: {
                            type: 'boolean',
                            description: 'Whether to check for conflicts.',
                            optional: true
                        },
                        isNotifiedOnConflict: {
                            type: 'boolean',
                            description: 'Whether to be notified on conflict.',
                            optional: true
                        }
                    },
                    required: ['debuggingMode', 'terminalId', 'ideId', 'user']
                }
            },
            {
                name: 'debuggerDeleteListener',
                description: 'Stops a debug listener.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        debuggingMode: {
                            type: 'string',
                            description: 'The debugging mode.'
                        },
                        terminalId: {
                            type: 'string',
                            description: 'The terminal ID.'
                        },
                        ideId: {
                            type: 'string',
                            description: 'The IDE ID.'
                        },
                        user: {
                            type: 'string',
                            description: 'The user.'
                        }
                    },
                    required: ['debuggingMode', 'terminalId', 'ideId', 'user']
                }
            },
            {
                name: 'debuggerSetBreakpoints',
                description: 'Sets breakpoints.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        debuggingMode: {
                            type: 'string',
                            description: 'The debugging mode.'
                        },
                        terminalId: {
                            type: 'string',
                            description: 'The terminal ID.'
                        },
                        ideId: {
                            type: 'string',
                            description: 'The IDE ID.'
                        },
                        clientId: {
                            type: 'string',
                            description: 'The client ID.'
                        },
                        breakpoints: {
                            type: 'array',
                            items: { anyOf: [{ type: 'string' }, { type: 'object' }] },
                            description: 'An array of breakpoints.'
                        },
                        user: {
                            type: 'string',
                            description: 'The user.'
                        },
                        scope: {
                            type: 'string',
                            description: 'The debugger scope.',
                            optional: true
                        },
                        systemDebugging: {
                            type: 'boolean',
                            description: 'Whether to enable system debugging.',
                            optional: true
                        },
                        deactivated: {
                            type: 'boolean',
                            description: 'Whether to deactivate the breakpoints.',
                            optional: true
                        },
                        syncScupeUrl: {
                            type: 'string',
                            description: 'The URL for scope synchronization.',
                            optional: true
                        }
                    },
                    required: ['debuggingMode', 'terminalId', 'ideId', 'clientId', 'breakpoints', 'user']
                }
            },
            {
                name: 'debuggerDeleteBreakpoints',
                description: 'Deletes breakpoints.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        breakpoint: {
                            type: 'object',
                            description: 'The breakpoint to delete.'
                        },
                        debuggingMode: {
                            type: 'string',
                            description: 'The debugging mode.'
                        },
                        terminalId: {
                            type: 'string',
                            description: 'The terminal ID.'
                        },
                        ideId: {
                            type: 'string',
                            description: 'The IDE ID.'
                        },
                        requestUser: {
                            type: 'string',
                            description: 'The requesting user.'
                        },
                        scope: {
                            type: 'string',
                            description: 'The debugger scope.',
                            optional: true
                        }
                    },
                    required: ['breakpoint', 'debuggingMode', 'terminalId', 'ideId', 'requestUser']
                }
            },
            {
                name: 'debuggerAttach',
                description: 'Attaches the debugger.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        debuggingMode: {
                            type: 'string',
                            description: 'The debugging mode.'
                        },
                        debuggeeId: {
                            type: 'string',
                            description: 'The ID of the debuggee.'
                        },
                        user: {
                            type: 'string',
                            description: 'The user.'
                        },
                        dynproDebugging: {
                            type: 'boolean',
                            description: 'Whether to enable Dynpro debugging.',
                            optional: true
                        }
                    },
                    required: ['debuggingMode', 'debuggeeId', 'user']
                }
            },
            {
                name: 'debuggerSaveSettings',
                description: 'Saves debugger settings.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        settings: {
                            type: 'string',
                            description: 'The debugger settings.'
                        }
                    },
                    required: ['settings']
                }
            },
            {
                name: 'debuggerStackTrace',
                description: 'Retrieves the debugger stack trace.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        semanticURIs: {
                            type: 'boolean',
                            description: 'Whether to use semantic URIs.',
                            optional: true
                        }
                    }
                }
            },
            {
                name: 'debuggerVariables',
                description: 'Retrieves debugger variables. If an inspected parent is a large internal table, use startIndex/maxItems to page through the returned variable list instead of retrieving it all at once.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        parents: {
                            type: 'array',
                            items: { type: 'string' },
                            description: 'An array of parent variable names.'
                        },
                        startIndex: {
                            type: 'number',
                            description: '0-based index of the variable list to start from (default 0). Use with maxItems to page through a large result.',
                            optional: true
                        },
                        maxItems: {
                            type: 'number',
                            description: 'Maximum number of variables to return from startIndex. Omit to return the rest.',
                            optional: true
                        }
                    },
                    required: ['parents']
                }
            },
            {
                name: 'debuggerChildVariables',
                description: 'Retrieves child variables of a debugger variable. If the parent is a large structure/table, use startIndex/maxItems to page through the returned child rows instead of retrieving them all at once.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        parent: {
                            type: 'array',
                            items: { type: 'string' },
                            description: 'The parent variable name.',
                            optional: true
                        },
                        startIndex: {
                            type: 'number',
                            description: '0-based index of the child variable list to start from (default 0). Use with maxItems to page through a large result.',
                            optional: true
                        },
                        maxItems: {
                            type: 'number',
                            description: 'Maximum number of child variables to return from startIndex. Omit to return the rest.',
                            optional: true
                        }
                    }
                }
            },
            {
                name: 'debuggerStep',
                description: 'Performs a debugger step.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        steptype: {
                            type: 'string',
                            enum: ['stepInto', 'stepOver', 'stepReturn', 'stepContinue', 'stepRunToLine', 'stepJumpToLine', 'terminateDebuggee', 'detachDebugger'],
                            description: 'The type of step to perform. stepRunToLine/stepJumpToLine also need "url" (source URL with #start=line).'
                        },
                        url: {
                            type: 'string',
                            description: 'The URL for step types "stepRunToLine" or "stepJumpToLine".',
                            optional: true
                        }
                    },
                    required: ['steptype']
                }
            },
            {
                name: 'debuggerGoToStack',
                description: 'Navigates to a specific stack entry in the debugger.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        urlOrPosition: {
                            type: 'string',
                            description: 'The URL or position of the stack entry.'
                        }
                    },
                    required: ['urlOrPosition']
                }
            },
            {
                name: 'debuggerSetVariableValue',
                description: 'Sets the value of a debugger variable.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        variableName: {
                            type: 'string',
                            description: 'The name of the variable.'
                        },
                        value: {
                            type: 'string',
                            description: 'The new value of the variable.'
                        }
                    },
                    required: ['variableName', 'value']
                }
            },
            {
                name: 'debuggerCreateWatchpoint',
                description: 'Creates a watchpoint in the attached debug session (after debuggerAttach): the debuggee stops at the next statement that changes the variable, or, with a condition, when the condition becomes true. Then call debuggerStep stepContinue; when it stops, debuggerStackTrace shows where. Read the recent and current value with debuggerChildVariables, parent [valuesParent] from this result (the form is "@WATCHPOINTS./sap/bc/adt/debugger/watchpoints/<id>"; "@WATCHPOINTS.<id>" makes SAP dump and ends the debug session). Watchpoints live only in the current debug session (not for background jobs, which never stop).',
                inputSchema: {
                    type: 'object',
                    properties: {
                        variableName: {
                            type: 'string',
                            description: 'Variable to watch, as the debugger names it, e.g. LV_X, LS_HEAD-STATUS, LT_ITEMS, MO_OBJ->MV_ATTR'
                        },
                        condition: {
                            type: 'string',
                            description: "Optional ABAP condition; stop only when it is true, e.g. LV_X = 'B' or LINES( LT_ITEMS ) > 2",
                            optional: true
                        },
                        active: {
                            type: 'boolean',
                            description: 'Create it active (default true)',
                            optional: true
                        }
                    },
                    required: ['variableName']
                }
            },
            {
                name: 'debuggerChangeWatchpoint',
                description: 'Changes the condition of a watchpoint or (de)activates it, in the attached debug session. id is the watchpoint id (or URI) from debuggerCreateWatchpoint. A new condition replaces the watchpoint: SAP returns a new id, use it (and its valuesParent) from then on; (de)activating keeps the id.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        id: { type: 'string', description: 'Watchpoint id or URI from debuggerCreateWatchpoint' },
                        condition: { type: 'string', description: 'New condition (empty string clears it)', optional: true },
                        active: { type: 'boolean', description: 'Activate (true) or deactivate (false)', optional: true }
                    },
                    required: ['id']
                }
            },
            {
                name: 'debuggerDeleteWatchpoint',
                description: 'Deletes a watchpoint from the attached debug session. SAP also answers success for an id that does not exist, so after a condition change pass the new id.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        id: { type: 'string', description: 'Watchpoint id or URI from debuggerCreateWatchpoint' }
                    },
                    required: ['id']
                }
            }
        ];
    }

    async handle(toolName: string, args: any): Promise<any> {
        switch (toolName) {
            case 'debuggerListeners':
                return this.handleDebuggerListeners(args);
            case 'debuggerListen':
                return this.handleDebuggerListen(args);
            case 'debuggerDeleteListener':
                return this.handleDebuggerDeleteListener(args);
            case 'debuggerSetBreakpoints':
                return this.handleDebuggerSetBreakpoints(args);
            case 'debuggerDeleteBreakpoints':
                return this.handleDebuggerDeleteBreakpoints(args);
            case 'debuggerAttach':
                return this.handleDebuggerAttach(args);
            case 'debuggerSaveSettings':
                return this.handleDebuggerSaveSettings(args);
            case 'debuggerStackTrace':
                return this.handleDebuggerStackTrace(args);
            case 'debuggerVariables':
                return this.handleDebuggerVariables(args);
            case 'debuggerChildVariables':
                return this.handleDebuggerChildVariables(args);
            case 'debuggerStep':
                return this.handleDebuggerStep(args);
            case 'debuggerGoToStack':
                return this.handleDebuggerGoToStack(args);
            case 'debuggerSetVariableValue':
                return this.handleDebuggerSetVariableValue(args);
            case 'debuggerCreateWatchpoint':
                return this.handleWatchpoint('create', args);
            case 'debuggerChangeWatchpoint':
                return this.handleWatchpoint('change', args);
            case 'debuggerDeleteWatchpoint':
                return this.handleWatchpoint('delete', args);
            default:
                throw new McpError(ErrorCode.MethodNotFound, `Unknown debug tool: ${toolName}`);
        }
    }

    async handleDebuggerListeners(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerListeners(
                args.debuggingMode,
                args.terminalId,
                args.ideId,
                args.user,
                args.checkConflict
            );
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
            throw this.adtFailure(`Failed to get debugger listeners`, error);
        }
    }

    async handleDebuggerListen(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerListen(
                args.debuggingMode,
                args.terminalId,
                args.ideId,
                args.user,
                args.checkConflict,
                args.isNotifiedOnConflict
            );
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
            throw this.adtFailure(`Failed to start debugger listener`, error);
        }
    }

    async handleDebuggerDeleteListener(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerDeleteListener(
                args.debuggingMode,
                args.terminalId,
                args.ideId,
                args.user
            );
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
            throw this.adtFailure(`Failed to delete debugger listener`, error);
        }
    }

    async handleDebuggerSetBreakpoints(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerSetBreakpoints(
                args.debuggingMode,
                args.terminalId,
                args.ideId,
                args.clientId,
                args.breakpoints,
                args.user,
                args.scope,
                args.systemDebugging,
                args.deactivated,
                args.syncScupeUrl
            );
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
            throw this.adtFailure(`Failed to set breakpoints`, error);
        }
    }

    async handleDebuggerDeleteBreakpoints(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerDeleteBreakpoints(
                args.breakpoint,
                args.debuggingMode,
                args.terminalId,
                args.ideId,
                args.requestUser,
                args.scope
            );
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
            throw this.adtFailure(`Failed to delete breakpoints`, error);
        }
    }

    async handleDebuggerAttach(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerAttach(
                args.debuggingMode,
                args.debuggeeId,
                args.user,
                args.dynproDebugging
            );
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
            throw this.adtFailure(`Failed to attach debugger`, error);
        }
    }

    async handleDebuggerSaveSettings(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerSaveSettings(args.settings);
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
            throw this.adtFailure(`Failed to save debugger settings`, error);
        }
    }

    async handleDebuggerStackTrace(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerStackTrace(args.semanticURIs);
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
            throw this.adtFailure(`Failed to get stack trace`, error);
        }
    }

    async handleDebuggerVariables(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerVariables(args.parents);
            this.trackRequest(startTime, true);

            const requestedPaging = args.startIndex !== undefined || args.maxItems !== undefined;

            if (!requestedPaging) {
                const text = JSON.stringify({ status: 'success', result });
                if (text.length <= SAFE_OUTPUT_CHARS) {
                    return { content: [{ type: 'text', text }] };
                }
            }

            const allItems: any[] = Array.isArray(result) ? result : [];
            const totalItems = allItems.length;
            const startIndex = Math.max(0, Number(args.startIndex) || 0);
            const initialMaxItems = args.maxItems !== undefined
                ? Math.max(0, Number(args.maxItems))
                : totalItems - startIndex;

            const text = shrinkToFit(initialMaxItems, (count, capped) => {
                const endIndex = Math.min(startIndex + count, totalItems);
                const payload: any = {
                    status: 'success',
                    result: allItems.slice(startIndex, endIndex),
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
            throw this.adtFailure(`Failed to get variables`, error);
        }
    }

    async handleDebuggerChildVariables(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerChildVariables(args.parent);
            this.trackRequest(startTime, true);

            const requestedPaging = args.startIndex !== undefined || args.maxItems !== undefined;

            if (!requestedPaging) {
                const text = JSON.stringify({ status: 'success', result });
                if (text.length <= SAFE_OUTPUT_CHARS) {
                    return { content: [{ type: 'text', text }] };
                }
            }

            // variables scales with the inspected structure/table size; hierarchies
            // is the parallel parent/child linkage list returned alongside it, so
            // it is sliced in lockstep with the same index range.
            const allVariables: any[] = Array.isArray(result?.variables) ? result.variables : [];
            const allHierarchies: any[] = Array.isArray(result?.hierarchies) ? result.hierarchies : [];
            const totalItems = allVariables.length;
            const startIndex = Math.max(0, Number(args.startIndex) || 0);
            const initialMaxItems = args.maxItems !== undefined
                ? Math.max(0, Number(args.maxItems))
                : totalItems - startIndex;

            const text = shrinkToFit(initialMaxItems, (count, capped) => {
                const endIndex = Math.min(startIndex + count, totalItems);
                const pagedResult = {
                    ...result,
                    variables: allVariables.slice(startIndex, endIndex),
                    hierarchies: allHierarchies.slice(startIndex, endIndex)
                };
                const payload: any = {
                    status: 'success',
                    result: pagedResult,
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
            throw this.adtFailure(`Failed to get child variables`, error);
        }
    }

    async handleDebuggerStep(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerStep(args.steptype, args.url);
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
            throw this.adtFailure(`Failed to perform debug step`, error);
        }
    }

    async handleDebuggerGoToStack(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerGoToStack(args.urlOrPosition);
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
            throw this.adtFailure(`Failed to go to stack position`, error);
        }
    }

    async handleDebuggerSetVariableValue(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.debuggerSetVariableValue(args.variableName, args.value);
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
            throw this.adtFailure(`Failed to set variable value`, error);
        }
    }

    /** Watchpoint ids come back as URIs (/sap/bc/adt/debugger/watchpoints/<id>); the API wants the bare id. */
    private watchpointId(value: any): string {
        const id = String(value || '').trim();
        if (!id) throw new McpError(ErrorCode.InvalidParams, 'id is required');
        const bare = id.replace(/^@WATCHPOINTS\./, '').replace(/^.*\/debugger\/watchpoints\//, '');
        try { return decodeURIComponent(bare); } catch { return bare; }
    }

    async handleWatchpoint(action: 'create' | 'change' | 'delete', args: any): Promise<any> {
        const startTime = performance.now();
        try {
            let result: any;
            if (action === 'create') {
                const variableName = String(args.variableName || '').trim();
                if (!variableName) throw new McpError(ErrorCode.InvalidParams, 'variableName is required');
                const watchpoints = withValuesParent(await this.adtclient.debuggerCreateWatchpoint(variableName.toUpperCase(), args.condition ?? '', args.active ?? true));
                result = {
                    watchpoints,
                    next: 'debuggerStep stepContinue: the debuggee stops where the value changes (or the condition becomes true); debuggerDeleteWatchpoint when done.',
                };
            } else if (action === 'change') {
                result = { watchpoints: withValuesParent(await this.adtclient.debuggerChangeWatchpoint(this.watchpointId(args.id), args.condition, args.active)) };
            } else {
                const id = this.watchpointId(args.id);
                await this.adtclient.debuggerDeleteWatchpoint(id);
                result = { deleted: id };
            }
            this.trackRequest(startTime, true);
            return { content: [{ type: 'text', text: JSON.stringify({ status: 'success', ...result }) }] };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            if (error instanceof McpError) throw error;
            throw this.adtFailure(`Failed to ${action} watchpoint`, error);
        }
    }
}
