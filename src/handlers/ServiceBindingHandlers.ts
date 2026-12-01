import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import { BaseHandler } from './BaseHandler.js';
import type { ToolDefinition } from '../types/tools.js';
import { ADTClient, ServiceBinding, parseServiceBinding, servicePreviewUrl } from "abap-adt-api";

const V4_GROUP_ACCEPT = 'application/vnd.sap.adt.businessservices.odatav4.v2+xml, application/xml;q=0.8';
const FEAP_V4 = '/sap/bc/adt/businessservices/odatav4/feap';

export interface V4ServiceGroup {
    name: string;
    published: boolean;
    services: { serviceUrl: string; serviceName: string; serviceVersion: string; collections: { name: string; isRoot: boolean; isLeading: boolean }[] }[];
}

const xattr = (tag: string, name: string) => tag.match(new RegExp(`(?:^|\\s)(?:[\\w-]+:)?${name}\\s*=\\s*"([^"]*)"`))?.[1] ?? '';

/** Parse an ADT OData V4 service group (GET /sap/bc/adt/businessservices/odatav4/<binding>). */
export function parseV4ServiceGroup(xml: string): V4ServiceGroup {
    const root = String(xml).match(/<(?:\w+:)?serviceGroup\b[^>]*>/)?.[0] || '';
    const services = (String(xml).match(/<(?:\w+:)?services\b[\s\S]*?<\/(?:\w+:)?services>/g) || []).map(block => {
        const head = block.match(/<(?:\w+:)?services\b[^>]*>/)?.[0] || '';
        const info = block.match(/<(?:\w+:)?serviceInformation\b[^>]*>/)?.[0] || '';
        return {
            serviceUrl: xattr(head, 'serviceUrl'),
            serviceName: xattr(info, 'name') || xattr(head, 'serviceId'),
            serviceVersion: xattr(info, 'version') || xattr(head, 'serviceVersion'),
            collections: (block.match(/<(?:\w+:)?collection\b[^>]*>/g) || []).map(c => ({
                name: xattr(c, 'name'), isRoot: xattr(c, 'isRoot') === 'true', isLeading: xattr(c, 'isLeading') === 'true'
            }))
        };
    });
    return { name: xattr(root, 'name'), published: xattr(root, 'published') === 'true', services };
}

/**
 * Fiori Elements preview of an OData V4 entity set, as ADT's "Preview" opens it. feapParams holds seven
 * fields joined by "##" (service URL, entity set, navigation property, target entity set, service name,
 * service version, binding), every character shifted by +20 code points.
 */
export function feapV4Url(baseUrl: string, fields: { serviceUrl: string; entitySet: string; serviceName: string; serviceVersion: string; binding: string }, client?: string): string {
    const plain = [fields.serviceUrl, fields.entitySet, '', '', fields.serviceName, fields.serviceVersion, fields.binding].join('##');
    const shifted = Array.from(plain).map(c => String.fromCharCode(c.charCodeAt(0) + 20)).join('');
    const origin = String(baseUrl || '').replace(/(https?:\/\/[^/]+).*/, '$1');
    return `${origin}${FEAP_V4}?feapParams=${encodeURIComponent(shifted)}${client ? `&sap-client=${encodeURIComponent(client)}` : ''}`;
}

export class ServiceBindingHandlers extends BaseHandler {
    getTools(): ToolDefinition[] {
        return [
            {
                name: 'publishServiceBinding',
                description: 'Publishes a service binding.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        name: {
                            type: 'string',
                            description: 'The name of the service binding.'
                        },
                        version: {
                            type: 'string',
                            description: 'The version of the service binding.'
                        }
                    },
                    required: ['name', 'version']
                }
            },
            {
                name: 'unPublishServiceBinding',
                description: 'Unpublishes a service binding.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        name: {
                            type: 'string',
                            description: 'The name of the service binding.'
                        },
                        version: {
                            type: 'string',
                            description: 'The version of the service binding.'
                        }
                    },
                    required: ['name', 'version']
                }
            },
            {
                name: 'fetchServiceDetails',
                description: 'Fetch the OData services of a service binding BY NAME: service URLs, entity sets, navigations and preview URLs. Resolves the binding internally, so no prior objectStructure call is needed (name-based equivalent of bindingDetails).',
                inputSchema: {
                    type: 'object',
                    properties: {
                        name: {
                            type: 'string',
                            description: 'Name of the service binding, e.g. ZUI_TRAVEL_O4'
                        },
                        index: {
                            type: 'number',
                            description: 'Index of the service to inspect when the binding has several (default 0)',
                            optional: true
                        }
                    },
                    required: ['name']
                }
            },
            {
                name: 'fioriPreviewUrl',
                description: 'Fiori Elements preview URLs of a service binding, the app ADT\'s "Preview" button opens in the browser, one per entity set (root entity sets first). Works for OData V4 UI bindings (RAP, Business Configuration); for OData V2 it returns the previewUrls of fetchServiceDetails. The binding must be published (publishServiceBinding) for the page to load. Read-only.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        name: { type: 'string', description: 'Service binding name, e.g. ZUI_TRAVEL_O4' },
                        entitySet: { type: 'string', optional: true, description: 'Only this entity set' },
                        index: { type: 'number', optional: true, description: 'Index of the service when the binding has several (default 0)' }
                    },
                    required: ['name']
                }
            },
            {
                name: 'bindingDetails',
                description: 'Retrieves details of a service binding from an already-parsed ServiceBinding object. If you only have the binding name, use fetchServiceDetails instead.',
                inputSchema: {
                    type: 'object',
                    properties: {
                        binding: {
                            type: 'object',
                            description: 'The service binding.'
                        },
                        index: {
                            type: 'number',
                            description: 'The index of the service binding.',
                            optional: true
                        }
                    },
                    required: ['binding']
                }
            }
        ];
    }

    async handle(toolName: string, args: any): Promise<any> {
        switch (toolName) {
            case 'publishServiceBinding':
                return this.handlePublishServiceBinding(args);
            case 'unPublishServiceBinding':
                return this.handleUnPublishServiceBinding(args);
            case 'fetchServiceDetails':
                return this.handleFetchServiceDetails(args);
            case 'bindingDetails':
                return this.handleBindingDetails(args);
            case 'fioriPreviewUrl':
                return this.handleFioriPreviewUrl(args);
            default:
                throw new McpError(ErrorCode.MethodNotFound, `Unknown service binding tool: ${toolName}`);
        }
    }

    async handlePublishServiceBinding(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.publishServiceBinding(args.name, args.version);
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
            throw this.adtFailure(`Failed to publish service binding`, error);
        }
    }

    async handleUnPublishServiceBinding(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const result = await this.adtclient.unPublishServiceBinding(args.name, args.version);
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
            throw this.adtFailure(`Failed to unpublish service binding`, error);
        }
    }

    async handleFetchServiceDetails(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            // Resolve the binding by name via search, fetch its XML and parse it.
            const search = await this.adtclient.searchObject(args.name, 'SRVB', 5);
            const hit = (search || []).find(
                (r: any) => (r['adtcore:name'] || '').toUpperCase() === String(args.name).toUpperCase()
            ) || (search || [])[0];
            if (!hit) {
                throw new McpError(ErrorCode.InvalidParams, `Service binding '${args.name}' not found (searchObject SRVB)`);
            }
            const resp = await this.adtclient.httpClient.request(hit['adtcore:uri'], {
                headers: {
                    Accept: 'application/vnd.sap.adt.businessservices.servicebinding.v4+xml, application/vnd.sap.adt.businessservices.servicebinding.v2+xml, application/xml'
                }
            });
            const binding: ServiceBinding = parseServiceBinding(resp.body as string);
            const bindingSummary = {
                name: binding.name,
                published: binding.published,
                type: binding.binding?.type,
                version: binding.binding?.version,
                services: binding.services
            };
            // bindingDetails indexes into the binding's service queries and throws
            // when the library cannot derive them (seen with OData V4 bindings) —
            // degrade to the binding summary instead of failing the whole call.
            let details: any;
            try {
                if (!binding.services || binding.services.length === 0) {
                    throw new Error('no service entries parsed from binding');
                }
                details = await this.adtclient.bindingDetails(binding, args.index);
            } catch (detailErr: any) {
                this.trackRequest(startTime, true);
                return {
                    content: [{
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            binding: bindingSummary,
                            details: null,
                            note: `Binding resolved but service details are unavailable (${detailErr.message}); this can happen with OData V4 bindings not fully supported by abap-adt-api`
                        })
                    }]
                };
            }
            // Enrich each service's entity sets with a ready-to-open preview URL.
            const services = (details.services || []).map((service: any) => ({
                ...service,
                previewUrls: (service.serviceInformation?.collection || []).map((c: any) => ({
                    collection: c.name,
                    url: servicePreviewUrl(service, c.name)
                }))
            }));
            this.trackRequest(startTime, true);
            return {
                content: [{
                    type: 'text',
                    text: JSON.stringify({
                        status: 'success',
                        binding: bindingSummary,
                        details: { ...details, services }
                    })
                }]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            if (error instanceof McpError) throw error;
            throw this.adtFailure(`Failed to fetch service details`, error);
        }
    }

    async handleBindingDetails(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            // bindingDetails needs a parsed ServiceBinding; resolve a plain
            // binding name the same way fetchServiceDetails does.
            let binding = args.binding;
            if (typeof binding === 'string') {
                const search = await this.adtclient.searchObject(binding, 'SRVB', 5);
                const hit = (search || []).find(
                    (r: any) => (r['adtcore:name'] || '').toUpperCase() === String(binding).toUpperCase()
                ) || (search || [])[0];
                if (!hit) {
                    throw new McpError(ErrorCode.InvalidParams, `Service binding '${binding}' not found (searchObject SRVB)`);
                }
                const resp = await this.adtclient.httpClient.request(hit['adtcore:uri'], {
                    headers: {
                        Accept: 'application/vnd.sap.adt.businessservices.servicebinding.v4+xml, application/vnd.sap.adt.businessservices.servicebinding.v2+xml, application/xml'
                    }
                });
                binding = parseServiceBinding(resp.body as string);
            }
            let details: any = null;
            let note: string | undefined;
            try {
                details = await this.adtclient.bindingDetails(binding, args.index);
            } catch (detailErr: any) {
                // abap-adt-api cannot derive service queries for some bindings
                // (seen with OData V4): degrade to the binding summary.
                note = `Binding resolved but service details are unavailable (${detailErr.message}); this can happen with OData V4 bindings not fully supported by abap-adt-api`;
            }
            this.trackRequest(startTime, true);
            return {
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify({
                            status: 'success',
                            binding: typeof args.binding === 'string' ? {
                                name: (binding as any).name,
                                published: (binding as any).published,
                                type: (binding as any).binding?.type,
                                version: (binding as any).binding?.version,
                                services: (binding as any).services
                            } : undefined,
                            details,
                            ...(note ? { note } : {})
                        })
                    }
                ]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            if (error instanceof McpError) throw error;
            throw this.adtFailure(`Failed to get binding details`, error);
        }
    }

    async handleFioriPreviewUrl(args: any): Promise<any> {
        const startTime = performance.now();
        try {
            const search = await this.adtclient.searchObject(args.name, 'SRVB', 5);
            const hit = (search || []).find((r: any) => (r['adtcore:name'] || '').toUpperCase() === String(args.name).toUpperCase());
            if (!hit) throw new McpError(ErrorCode.InvalidParams, `Service binding '${args.name}' not found (searchObject SRVB)`);
            const resp = await this.adtclient.httpClient.request(hit['adtcore:uri'], {
                headers: { Accept: 'application/vnd.sap.adt.businessservices.servicebinding.v4+xml, application/vnd.sap.adt.businessservices.servicebinding.v2+xml, application/xml' }
            });
            const binding: ServiceBinding = parseServiceBinding(resp.body as string);
            const service = binding.services?.[args.index ?? 0];
            if (!service) throw new McpError(ErrorCode.InvalidParams, `Service binding '${binding.name}' has no service at index ${args.index ?? 0}`);
            const wanted = (n: string) => !args.entitySet || n.toUpperCase() === String(args.entitySet).toUpperCase();
            let previews: { entitySet: string; isRoot?: boolean; url: string }[] = [];
            let published = binding.published;
            const odataVersion = String(binding.binding?.version || '').toUpperCase();
            if (odataVersion === 'V4') {
                const group = await this.adtclient.httpClient.request(`/sap/bc/adt/businessservices/odatav4/${encodeURIComponent(binding.name)}`, {
                    qs: { servicename: service.name, serviceversion: String(service.version).padStart(4, '0'), srvdname: service.serviceDefinition?.name },
                    headers: { Accept: V4_GROUP_ACCEPT }
                });
                const parsed = parseV4ServiceGroup(group.body as string);
                published = parsed.published || published;
                for (const s of parsed.services) {
                    for (const c of [...s.collections].sort((a, b) => Number(b.isRoot) - Number(a.isRoot))) {
                        if (!wanted(c.name)) continue;
                        previews.push({ entitySet: c.name, isRoot: c.isRoot, url: feapV4Url((this.adtclient as any).baseUrl, { serviceUrl: s.serviceUrl, entitySet: c.name, serviceName: s.serviceName, serviceVersion: s.serviceVersion, binding: parsed.name || binding.name }, (this.adtclient as any).client) });
                    }
                }
            } else {
                const details: any = await this.adtclient.bindingDetails(binding, args.index);
                for (const s of details.services || []) {
                    for (const c of s.serviceInformation?.collection || []) {
                        if (wanted(c.name)) previews.push({ entitySet: c.name, url: servicePreviewUrl(s, c.name) as string });
                    }
                }
            }
            this.trackRequest(startTime, true);
            return {
                content: [{
                    type: 'text',
                    text: JSON.stringify({
                        status: 'success',
                        binding: binding.name, odataVersion: binding.binding?.version, published,
                        previews,
                        ...(published ? {} : { note: 'The binding is not published; publish it (publishServiceBinding) before opening the preview.' }),
                        ...(previews.length ? {} : { note: args.entitySet ? `No entity set ${args.entitySet} in this service` : 'The service exposes no entity sets' })
                    })
                }]
            };
        } catch (error: any) {
            this.trackRequest(startTime, false);
            if (error instanceof McpError) throw error;
            throw this.adtFailure(`Failed to build the Fiori preview URL`, error);
        }
    }
}
