import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import { BaseHandler } from './BaseHandler.js';
import type { ToolDefinition } from '../types/tools.js';
import { ADTClient, session_types } from "abap-adt-api";
import { buildDeletionCheckXml, parseDeletionCheck } from '../lib/deletionCheck.js';

export class ObjectDeletionHandlers extends BaseHandler {
  getTools(): ToolDefinition[] {
    return [
      {
        name: 'deletionCheck',
        description: 'Read-only: asks SAP whether objects can be deleted, as the Eclipse Delete dialog does, and why not (a package that still holds objects or subpackages, the request locking it, references from other objects). Use it before deleteObject, or to understand a refusal such as PAK 51 when nodeContents shows nothing.',
        inputSchema: {
          type: 'object',
          properties: {
            objectUrls: { type: 'array', items: { type: 'string' }, description: 'Object URLs, e.g. /sap/bc/adt/packages/zpkg' }
          },
          required: ['objectUrls']
        }
      },
      {
        name: 'deleteObject',
        description: 'Deletes an ABAP object from the system',
        inputSchema: {
          type: 'object',
          properties: {
            objectUrl: { 
              type: 'string',
              description: 'URL of the object to delete'
            },
            lockHandle: { optional: true, 
              type: 'string',
              description: 'Lock handle for the object'
            },
            transport: { 
              type: 'string',
              description: 'Transport request number',
              optional: true
            }
          },
          required: ['objectUrl']
        }
      }
    ];
  }

  async handle(toolName: string, args: any): Promise<any> {
    switch (toolName) {
      case 'deleteObject':
        return this.handleDeleteObject(args);
      case 'deletionCheck':
        return this.handleDeletionCheck(args);
      default:
        throw new McpError(ErrorCode.MethodNotFound, `Unknown object deletion tool: ${toolName}`);
    }
  }

  async handleDeletionCheck(args: any): Promise<any> {
    const startTime = performance.now();
    try {
      const urls: string[] = (Array.isArray(args.objectUrls) ? args.objectUrls : [args.objectUrls]).map((u: any) => String(u || '').trim()).filter(Boolean);
      if (!urls.length) throw new McpError(ErrorCode.InvalidParams, 'objectUrls is required');
      const res = await this.adtclient.httpClient.request('/sap/bc/adt/deletion/check', {
        method: 'POST', body: buildDeletionCheckXml(urls),
        headers: { 'Content-Type': 'application/vnd.sap.adt.deletion.check.request.v1+xml', Accept: '*/*' }
      });
      const objects = parseDeletionCheck(res.body);
      this.trackRequest(startTime, true);
      // The raw answer goes along while the parser has only seen documented samples.
      return { content: [{ type: 'text', text: JSON.stringify({ status: 'success', objects, raw: String(res.body || '').slice(0, 20000) }) }] };
    } catch (error: any) {
      this.trackRequest(startTime, false);
      if (error instanceof McpError) throw error;
      throw this.adtFailure('Failed to run the deletion check', error);
    }
  }

  async handleDeleteObject(args: any): Promise<any> {
    const startTime = performance.now();
    try {
      // dropSession/logout reset the client to stateless; deletion requires a stateful session
      this.adtclient.stateful = session_types.stateful;
      const { withLock } = await import('../lib/lockLedger.js');
      const { result } = await withLock(this.adtclient, args.objectUrl, args.lockHandle,
        (handle) => this.adtclient.deleteObject(args.objectUrl, handle, args.transport),
        { keepOnSuccess: true });
      this.trackRequest(startTime, true);
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              status: 'success',
              result,
              message: 'Object deleted successfully'
            }, null, 2)
          }
        ]
      };
    } catch (error: any) {
      this.trackRequest(startTime, false);
      throw this.adtFailure(`Failed to delete object`, error);
    }
  }
}
