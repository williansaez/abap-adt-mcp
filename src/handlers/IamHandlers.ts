import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import { session_types } from 'abap-adt-api';
import { BaseHandler } from './BaseHandler.js';
import type { ToolDefinition } from '../types/tools.js';
import { withLock } from '../lib/lockLedger.js';
import {
    BLUES_XML, checkIamContent, iamCollectionUrl, iamCreateBody, iamName, iamObjectUrl, iamType,
    nextAssignmentName, serviceElement, xmlLeaf, xmlLeaves
} from '../lib/iam.js';

const TYPE_PROP = { type: 'string', enum: ['SIA6', 'SIA1', 'SIA7'], description: 'SIA6 = IAM App, SIA1 = Business Catalog, SIA7 = assignment of an IAM App to a Business Catalog' };
const PUBLISH_ACCEPT = 'application/vnd.sap.adt.iam.publishing+xml, application/xml;q=0.9, */*;q=0.8';
const UNVERIFIED = 'Write format inferred from the ADT read format (blues XML), not yet confirmed live: report the SAP answer as is if it fails.';

/** S/4HANA Cloud IAM Apps (SIA6) and Business Catalogs (SIA1): create, write, publish locally, read the publishing state. */
export class IamHandlers extends BaseHandler {
    getTools(): ToolDefinition[] {
        return [
            {
                name: 'iamServiceDetail',
                description: 'Read how an IAM App (SIA6) refers to a service, as Eclipse does in the IAM App editor: the internal service name (srvcName hash), type and description. Returns serviceXml, the <sia6:service> element to put inside <sia6:services> of the app content before setIamObjectContent. For an OData V4 service binding use serviceType G4BA and the binding name.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        appName: { type: 'string', description: 'IAM App name (SIA6)' },
                        serviceName: { type: 'string', description: 'Service name, e.g. the OData V4 service binding ZUI_ABC_O4' },
                        serviceType: { type: 'string', description: 'G4BA (OData V4, default), IWSV (OData V2), HTTP, INA1 or SQL1', optional: true }
                    },
                    required: ['appName', 'serviceName']
                }
            },
            {
                name: 'iamPublishStatus',
                description: 'Read the local publishing state of an IAM App (SIA6) or Business Catalog (SIA1): publishStatus and, for a catalog, published (p = published), its scope status and the IAM Apps assigned to it (with the SIA7 assignment IDs). The full object XML is read with getObjectSource on /sap/bc/adt/aps/cloud/iam/<sia6|sia1>/<name>.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        type: { type: 'string', enum: ['SIA6', 'SIA1'], description: 'SIA6 = IAM App, SIA1 = Business Catalog' },
                        name: { type: 'string', description: 'Object name' }
                    },
                    required: ['type', 'name']
                }
            },
            {
                name: 'createIamObject',
                description: `Create an IAM App (SIA6, appType MBC for a Business Configuration maintenance by default), a Business Catalog (SIA1) or the assignment of an app to a catalog (SIA7). For SIA7 pass businessCatalogId and appId; the name defaults to the next free <CATALOG>_NNNN. Then fill the app with setIamObjectContent (services, authorizations) and publish with publishIamObject. ${UNVERIFIED}`,
                inputSchema: {
                    type: 'object',
                    properties: {
                        type: TYPE_PROP,
                        name: { type: 'string', description: 'Object name (for SIA7 optional, default <CATALOG>_NNNN)', optional: true },
                        description: { type: 'string', description: 'Description', optional: true },
                        packageName: { type: 'string', description: 'Package, e.g. ZPKG' },
                        transport: { type: 'string', description: 'Transport request for transportable packages (resolveTransport)', optional: true },
                        appType: { type: 'string', description: 'SIA6 only: MBC (Business Configurations App, default), EXT (External App) or UI5A (UI Adaptation App)', optional: true },
                        businessCatalogId: { type: 'string', description: 'SIA7 only: the Business Catalog', optional: true },
                        appId: { type: 'string', description: 'SIA7 only: the IAM App', optional: true }
                    },
                    required: ['type', 'packageName']
                }
            },
            {
                name: 'setIamObjectContent',
                description: `Write the whole XML of an IAM App (SIA6), Business Catalog (SIA1) or assignment (SIA7). Read it first with getObjectSource on /sap/bc/adt/aps/cloud/iam/<type>/<name>, change it and pass it back. For a Business Configuration app: add the iamServiceDetail serviceXml inside <sia6:services> and, in <commonAuthorization:auths>, S_TABU_NAM with ACTVT 02 and 03 and TABLE = the CDS entity. Locks and unlocks by itself unless lockHandle is given or a lock is recorded. Replaces the stored content. ${UNVERIFIED}`,
                inputSchema: {
                    type: 'object',
                    properties: {
                        type: TYPE_PROP,
                        name: { type: 'string', description: 'Object name' },
                        content: { type: 'string', description: 'Full object XML (root <sia6:sia6>, <sia1:sia1> or <sia7:sia7>)' },
                        lockHandle: { type: 'string', description: 'Lock handle from the lock tool (optional)', optional: true },
                        transport: { type: 'string', description: 'Transport request for transportable packages', optional: true }
                    },
                    required: ['type', 'name', 'content']
                }
            },
            {
                name: 'publishIamObject',
                description: `Publish an IAM App (SIA6) or Business Catalog (SIA1) locally, as "Publish Locally" in Eclipse, so it can be used in business roles of this system. Check the result with iamPublishStatus. ${UNVERIFIED}`,
                inputSchema: {
                    type: 'object',
                    properties: {
                        type: { type: 'string', enum: ['SIA6', 'SIA1'], description: 'SIA6 = IAM App, SIA1 = Business Catalog' },
                        name: { type: 'string', description: 'Object name' }
                    },
                    required: ['type', 'name']
                }
            }
        ];
    }

    async handle(toolName: string, args: any): Promise<any> {
        const startTime = performance.now();
        try {
            let result: any;
            switch (toolName) {
                case 'iamServiceDetail': result = await this.serviceDetail(args); break;
                case 'iamPublishStatus': result = await this.publishStatus(args); break;
                case 'createIamObject': result = await this.create(args); break;
                case 'setIamObjectContent': result = await this.setContent(args); break;
                case 'publishIamObject': result = await this.publish(args); break;
                default: throw new McpError(ErrorCode.MethodNotFound, `Unknown IAM tool: ${toolName}`);
            }
            this.trackRequest(startTime, true);
            return { content: [{ type: 'text', text: JSON.stringify({ status: 'success', ...result }) }] };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            if (error instanceof McpError) throw error;
            if (error instanceof Error && !(error as any).response && !(error as any).err && /must be|content is for/.test(error.message)) {
                throw new McpError(ErrorCode.InvalidParams, error.message);
            }
            throw this.adtFailure(`${toolName} failed`, error);
        }
    }

    private get http() { return this.adtclient.httpClient; }

    private async serviceDetail(args: any) {
        const appName = iamName(args.appName, 'appName');
        const serviceName = String(args.serviceName || '').trim().toUpperCase();
        if (!serviceName) throw new Error('serviceName must be given');
        const res = await this.http.request(`${iamCollectionUrl('SIA6')}/service/detail`, {
            qs: { serviceName, serviceType: String(args.serviceType || 'G4BA').toUpperCase(), appName },
            headers: { Accept: 'application/vnd.sap.adt.iam.servicedetail+xml, application/xml;q=0.9, */*;q=0.8' }
        });
        const xml = String(res.body);
        const srvcName = xmlLeaf(xml, 'srvcName');
        if (!srvcName) throw new McpError(ErrorCode.InvalidRequest, `SAP returned no internal service name for ${serviceName}: check the name and serviceType (the service binding must exist and be active).`);
        return {
            serviceName, srvcName, srvcType: xmlLeaf(xml, 'srvcType'), relServiceType: xmlLeaf(xml, 'relServiceType'),
            description: xmlLeaf(xml, 'srvcDescription'), serviceXml: serviceElement(xml)
        };
    }

    private async publishStatus(args: any) {
        const type = iamType(args.type);
        if (type === 'SIA7') throw new Error('type must be SIA6 or SIA1');
        const name = iamName(args.name);
        const url = iamObjectUrl(type, name);
        const res = await this.http.request(url, { headers: { Accept: `${BLUES_XML}, application/xml;q=0.9` } });
        const publishStatus = xmlLeaf(String(res.body), 'publishStatus') ?? '';
        // A freshly created SIA6 already reads "p", so the field only tells the state of a catalog.
        const out: any = type === 'SIA1' ? { type, name, url, publishStatus, published: publishStatus === 'p' } : { type, name, url, publishStatus };
        if (type === 'SIA1') {
            out.scopeStatus = xmlLeaf(String(res.body), 'scopeStatusText');
            const apps = await this.http.request(`${iamCollectionUrl('SIA1')}/$bucapps`, { qs: { name }, headers: { Accept: 'application/vnd.sap.adt.iam.bucapps+xml, application/xml;q=0.9' } });
            const ids = xmlLeaves(String(apps.body), 'businessCatalogAppAssignmentID');
            const appIds = xmlLeaves(String(apps.body), 'appID');
            out.apps = ids.map((assignment, i) => ({ assignment, appId: appIds[i] }));
        }
        return out;
    }

    private async create(args: any) {
        const type = iamType(args.type);
        const packageName = String(args.packageName || '').trim().toUpperCase();
        if (!/^[$A-Z0-9_/]{1,30}$/.test(packageName)) throw new Error(`packageName must be a package name (got "${args.packageName}")`);
        let name: string;
        let businessCatalogId: string | undefined;
        let appId: string | undefined;
        if (type === 'SIA7') {
            businessCatalogId = iamName(args.businessCatalogId, 'businessCatalogId');
            appId = iamName(args.appId, 'appId');
            if (args.name) name = iamName(args.name);
            else {
                const apps = await this.http.request(`${iamCollectionUrl('SIA1')}/$bucapps`, { qs: { name: businessCatalogId }, headers: { Accept: 'application/vnd.sap.adt.iam.bucapps+xml, application/xml;q=0.9' } });
                name = nextAssignmentName(businessCatalogId, xmlLeaves(String(apps.body), 'businessCatalogAppAssignmentID'));
            }
        } else {
            name = iamName(args.name);
        }
        const body = iamCreateBody({
            type, name, packageName, businessCatalogId, appId, appType: args.appType ? String(args.appType).toUpperCase() : undefined,
            description: String(args.description || name)
        });
        this.adtclient.stateful = session_types.stateful;
        await this.http.request(iamCollectionUrl(type), {
            method: 'POST', body,
            headers: { 'Content-Type': BLUES_XML, Accept: `${BLUES_XML}, application/xml;q=0.9` },
            qs: args.transport ? { corrNr: String(args.transport) } : {}
        });
        return { created: true, type, name, url: iamObjectUrl(type, name), next: type === 'SIA6' ? 'iamServiceDetail -> setIamObjectContent -> publishIamObject' : type === 'SIA1' ? 'createIamObject type SIA7 -> publishIamObject' : 'publishIamObject on the catalog' };
    }

    private async setContent(args: any) {
        const type = iamType(args.type);
        const name = iamName(args.name);
        const content = String(args.content || '');
        checkIamContent(content, type, name);
        const url = iamObjectUrl(type, name);
        const { lockMode, unlockError } = await withLock(this.adtclient, url, args.lockHandle, (lockHandle) => {
            const qs: Record<string, string> = { lockHandle };
            if (args.transport) qs.corrNr = String(args.transport);
            return this.http.request(url, { method: 'PUT', body: content, qs, headers: { 'Content-Type': BLUES_XML, Accept: `${BLUES_XML}, application/xml;q=0.9` } });
        });
        return { updated: true, type, name, url, lockMode, ...(unlockError ? { unlockError } : {}) };
    }

    private async publish(args: any) {
        const type = iamType(args.type);
        if (type === 'SIA7') throw new Error('type must be SIA6 or SIA1 (publish the catalog to publish its assignments)');
        const name = iamName(args.name);
        const path = type === 'SIA1' ? `${iamCollectionUrl('SIA1')}/$publish` : `${iamCollectionUrl('SIA6')}/publish`;
        // Parameter names from SAP's own ExceptionParameterNotFound answers on a live tenant (not the discovery template's "name").
        const qs = type === 'SIA1' ? { businessCatalogID: name } : { application: name };
        const res = await this.http.request(path, { method: 'POST', qs, headers: { Accept: PUBLISH_ACCEPT } });
        const body = String(res.body || '');
        return { requested: true, type, name, publishStatus: xmlLeaf(body, 'publishStatus'), response: body.slice(0, 2000), next: 'iamPublishStatus' };
    }
}

