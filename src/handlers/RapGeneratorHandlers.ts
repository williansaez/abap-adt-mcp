import { activateReferences } from '../lib/activation.js';
import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import { BaseHandler } from './BaseHandler';
import type { ToolDefinition } from '../types/tools';
import { parseRapGenValidation } from 'abap-adt-api/build/api/rapgenerator';
import { session_types } from 'abap-adt-api';
import { listLocks } from '../lib/lockLedger.js';

const GEN_ID = {
  type: 'string',
  description: 'Generator id as rapGenList returns it for the reference object. Common ids: smbc (Business Configuration Maintenance Object: singleton and entity CDS, BDEF with the transport handler, behavior pool, SRVD, SRVB, SMBC object), uiservice or ui-service (OData UI service), webapiservice or webapi-service (Web API service). The id spelling differs between releases.'
};
const REF_URI = {
  type: 'string',
  description: 'ADT URI of the reference object the generation starts from, typically a database table or CDS entity (e.g. /sap/bc/adt/ddic/tables/ztravel)'
};
const CONTENT = {
  type: 'string',
  description: 'JSON string of the generator content. Start from rapGenGetContent, change only the names you need and keep every key in the order the proposal has it (SAP rejects another order). Do not change the referenced table, sessionId or the ...Orgn fields.'
};
const FEED = '/sap/bc/adt/repository/generators';
const PKG_OPT = { type: 'string', optional: true, description: 'Target ABAP package, the one given to rapGenGetContent (default: content.metadata.package); sent to SAP as content.metadata.package' };
/** Ids the abap-adt-api fallback (fixed /businessservices/generators root) can serve when the feed is missing. */
const LEGACY_IDS = new Set(['uiservice', 'webapiservice']);

export interface GeneratorLink { href: string; type?: string }
export interface GeneratorEntry { id: string; title?: string; links: Record<string, GeneratorLink> }

const attr = (tag: string, name: string) => tag.match(new RegExp(`(?:^|\\s)(?:\\w+:)?${name}\\s*=\\s*"([^"]*)"`))?.[1];
// &amp; last, so "&amp;lt;" stays "&lt;" (no double unescaping)
const unescape = (v: string) => v.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** Endpoint key of a feed link rel: ".../repository/generator/content" -> content, ".../repository/generator" -> generator. */
export function linkKey(rel: string): string | undefined {
  const m = rel.match(/\/repository\/generator(?:\/([\w-]+))?\/?$/);
  return m ? (m[1] || 'generator') : undefined;
}

/** Parse the ADT generator feed (atom) into entries with their endpoint links keyed by linkKey. */
export function parseGeneratorFeed(body: string): GeneratorEntry[] {
  const out: GeneratorEntry[] = [];
  for (const e of String(body || '').match(/<(?:\w+:)?entry[\s>][\s\S]*?<\/(?:\w+:)?entry>/g) || []) {
    const rawId = e.match(/<(?:\w+:)?id>([\s\S]*?)<\/(?:\w+:)?id>/)?.[1]?.trim() || '';
    const id = rawId.split('/').filter(Boolean).pop() || '';
    const title = e.match(/<(?:\w+:)?title[^>]*>([\s\S]*?)<\/(?:\w+:)?title>/)?.[1]?.trim();
    const links: Record<string, GeneratorLink> = {};
    for (const tag of e.match(/<(?:\w+:)?link\b[^>]*>/g) || []) {
      const rel = attr(tag, 'rel'); const href = attr(tag, 'href');
      const key = rel && linkKey(rel);
      if (key && href && !links[key]) links[key] = { href: unescape(href), type: attr(tag, 'type') };
    }
    if (id) out.push({ id, title: title && unescape(title), links });
  }
  return out;
}

/**
 * Path of an endpoint, without SAP's query. A link counts only at its expected place
 * (<root>/<key>, the run at the root), so a mislabeled link cannot turn a preview into a run.
 */
export function endpointPath(entry: GeneratorEntry, key: string): string {
  const link = entry.links[key];
  if (!link) throw new McpError(ErrorCode.InvalidParams, `Generator ${entry.id} has no ${key} endpoint (links: ${Object.keys(entry.links).join(', ') || 'none'})`);
  const path = link.href.split('?')[0].replace(/\/$/, '');
  const ok = key === 'generator' ? !/\/(content|validation|preview|schema|configuration|uiconfig)$/.test(path) : path.endsWith(`/${key}`);
  if (!ok) throw new McpError(ErrorCode.InternalError, `Generator ${entry.id}: ${key} link ${path} is not at its expected path; refusing to use it`);
  return path;
}

/** Answer of a validation endpoint, in either format (7.58 StatusMessage XML or the JSON validationMessages of newer releases). */
export function parseValidation(body: string): any {
  const text = String(body || '').trim();
  if (text.startsWith('{') || text.startsWith('[')) {
    try { return JSON.parse(text); } catch { /* fall through */ }
  }
  // validationMessages XML of newer releases: one element per message, severity and text as attributes
  const messages = (text.match(/<[\w:]+\b[^>]*\bseverity\s*=\s*"[^"]*"[^>]*>/gi) || []).map(tag => ({
    severity: (attr(tag, 'severity') || '').toLowerCase(),
    shortText: unescape(attr(tag, 'shortText') || attr(tag, 'shorttext') || attr(tag, 'text') || ''),
    longText: unescape(attr(tag, 'longText') || attr(tag, 'longtext') || '') || undefined
  }));
  if (messages.length) {
    const severity = messages.some(m => /^(error|e|abort|a)$/.test(m.severity)) ? 'error' : messages.some(m => /^(warning|w)$/.test(m.severity)) ? 'warning' : 'ok';
    return { severity, messages };
  }
  const legacy = parseRapGenValidation(text);
  return legacy.shortText || !text ? legacy : { ...legacy, raw: text.slice(0, 4000) };
}

const isError = (v: any) => /^(error|e|abort|a)$/i.test(String(v?.severity || '')) || (Array.isArray(v?.validationMessages) && v.validationMessages.some((m: any) => /^(error|e)$/i.test(String(m.severity || ''))));

/** Preview answer: the object references, plus the raw body when it has none (unknown format). */
export function parsePreview(body: string): any {
  const text = String(body || '');
  const ref = (tag: string, operation?: string) => ({
    uri: unescape(attr(tag, 'uri') || ''), type: attr(tag, 'type') || '', name: unescape(attr(tag, 'name') || ''),
    // 7.58 carries the operation in adtcore:description, the massoperation tree in an "Operation" property
    operation: (operation || attr(tag, 'description') || '').toUpperCase()
  });
  // massoperation tree of newer releases: <object> holding its objectReference and an Operation property
  const blocks = text.match(/<(?:\w+:)?object\b[^>]*>[\s\S]*?<\/(?:\w+:)?object>/g) || [];
  const fromBlocks = blocks.flatMap(b => {
    const op = b.match(/<(?:\w+:)?property\b[^>]*\bkey\s*=\s*"Operation"[^>]*>([^<]*)</i)?.[1]?.trim();
    return (b.match(/<(?:\w+:)?objectReference\b[^>]*>/g) || []).map(tag => ref(tag, op));
  });
  const objects = fromBlocks.length ? fromBlocks : (text.match(/<(?:\w+:)?objectReference\b[^>]*>/g) || []).map(tag => ref(tag));
  const notCreate = objects.filter(o => o.operation && o.operation !== 'CREATE');
  return objects.length
    ? { objects, ...(notCreate.length ? { warning: `Not every object is new: ${notCreate.map(o => `${o.type} ${o.name} (${o.operation})`).join(', ')}` } : {}) }
    : { objects, raw: text.slice(0, 20000) };
}

const packageOf = (args: any, content: any): string | undefined => args.packageName || content?.metadata?.package || undefined;

/**
 * The proposal of some generators (smbc) has no metadata, and the run does not take the package in its
 * query, so without metadata.package SAP creates the objects with no target package (the service binding
 * step then fails with SDDIC_ADT_SRVB 029 "PUT operation failed"). metadata goes first: SAP's parser is
 * order-sensitive.
 */
export function withMetadata(content: any, packageName: string, masterLanguage: string): any {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return content;
  const { metadata, ...rest } = content;
  const meta = metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : {};
  return { metadata: { ...meta, package: packageName, masterLanguage: meta.masterLanguage || masterLanguage }, ...rest };
}

/** Keys in the schema's property order (unknown keys after), missing array properties as [], recursively. */
/** Set content values by dot path ("a.b[0].c"); missing objects on the way are created. */
export function setPaths(content: any, values: Record<string, unknown>): any {
  const out = JSON.parse(JSON.stringify(content));
  for (const [path, value] of Object.entries(values)) {
    const parts = path.split('.').flatMap(seg => seg.split(/\[(\d+)\]/).filter(Boolean).map(p => (/^\d+$/.test(p) ? Number(p) : p)));
    if (!parts.length || parts.some((p) => p === '__proto__' || p === 'prototype' || p === 'constructor')) throw new McpError(ErrorCode.InvalidParams, `Invalid override path "${path}"`);
    let node = out;
    for (const p of parts.slice(0, -1)) {
      if (node[p] === undefined) node[p] = {};
      node = node[p];
      if (node === null || typeof node !== 'object') throw new McpError(ErrorCode.InvalidParams, `Override path "${path}": "${p}" is not an object`);
    }
    node[parts[parts.length - 1]] = value;
  }
  return out;
}

export function orderBySchema(value: any, schema: any): any {
  if (Array.isArray(value)) return schema?.items ? value.map(v => orderBySchema(v, schema.items)) : value;
  if (!value || typeof value !== 'object' || !schema?.properties) return value;
  const out: any = {};
  for (const [key, sub] of Object.entries<any>(schema.properties)) {
    if (key in value) out[key] = orderBySchema(value[key], sub);
    else if (sub?.type === 'array') out[key] = [];
  }
  for (const key of Object.keys(value)) if (!(key in out)) out[key] = value[key];
  return out;
}

const asJson = (body: string) => { try { return JSON.parse(body); } catch { return body; } };

/**
 * RAP repository-object generation (tables -> CDS views, behavior definitions,
 * service definitions/bindings), mirroring SAP's official ADT MCP Server
 * abap_generators-* toolset. Wraps the rapGen* API of abap-adt-api.
 */
export class RapGeneratorHandlers extends BaseHandler {
  getTools(): ToolDefinition[] {
    return [
      {
        name: 'rapGenList',
        description: 'List the ADT generators ("Generate ABAP Repository Objects" in Eclipse) offered for a reference object, such as a database table, with their ids and endpoints. Use the id as genId in the other rapGen* tools; smbc is the Business Configuration Maintenance Object generator.',
        inputSchema: {
          type: 'object',
          properties: {
            refObjectUri: REF_URI,
            all: { type: 'boolean', optional: true, description: 'Also list generators that do not apply to this reference object (fetchAllGenerators)' }
          },
          required: ['refObjectUri']
        }
      },
      {
        name: 'rapGenIsAvailable',
        description: 'Check whether RAP repository-object generators are available on this system. Call before the other rapGen* tools.',
        inputSchema: {
          type: 'object',
          properties: {
            genId: { ...GEN_ID, optional: true }
          }
        }
      },
      {
        name: 'rapGenGetSchema',
        description: 'Get the JSON schema describing the input content of a RAP generator. Use it to build the content for rapGenValidateContent / rapGenPreview / rapGenGenerate.',
        inputSchema: {
          type: 'object',
          properties: {
            genId: GEN_ID,
            refObjectUri: REF_URI,
            packageName: { type: 'string', description: 'Target ABAP package' }
          },
          required: ['genId', 'refObjectUri', 'packageName']
        }
      },
      {
        name: 'rapGenGetContent',
        description: 'Get the proposed default generator content (names of every object the generator creates) for a reference object. Adjust names only and pass it, key order unchanged, to rapGenValidateContent / rapGenPreview / rapGenGenerate.',
        inputSchema: {
          type: 'object',
          properties: {
            genId: GEN_ID,
            refObjectUri: REF_URI,
            packageName: { type: 'string', description: 'Target ABAP package' }
          },
          required: ['genId', 'refObjectUri', 'packageName']
        }
      },
      {
        name: 'rapGenValidateInitial',
        description: 'Validate that generation can start from the given reference object and package (run before rapGenGetContent).',
        inputSchema: {
          type: 'object',
          properties: {
            genId: GEN_ID,
            refObjectUri: REF_URI,
            packageName: { type: 'string', description: 'Target ABAP package' }
          },
          required: ['genId', 'refObjectUri', 'packageName']
        }
      },
      {
        name: 'rapGenValidateContent',
        description: 'Validate a full generator content (names, package, conflicts) BEFORE generating. Recommended flow: rapGenGetContent -> adjust -> rapGenValidateContent -> rapGenPreview -> rapGenGenerate.',
        inputSchema: {
          type: 'object',
          properties: {
            genId: GEN_ID,
            refObjectUri: REF_URI,
            content: CONTENT,
            packageName: PKG_OPT
          },
          required: ['genId', 'refObjectUri', 'content']
        }
      },
      {
        name: 'rapGenPreview',
        description: 'Preview the repository objects a generation would create, without creating anything. Every object should be a new one (operation CREATE).',
        inputSchema: {
          type: 'object',
          properties: {
            genId: GEN_ID,
            refObjectUri: REF_URI,
            content: CONTENT,
            packageName: PKG_OPT
          },
          required: ['genId', 'refObjectUri', 'content']
        }
      },
      {
        name: 'rapGenGenerate',
        description: 'Generate the repository objects on the system. Writes: run rapGenValidateContent and rapGenPreview with the same content first and check the preview lists only new objects. Pass the transport request explicitly (SAP may pick another open request otherwise); pass an empty string only for a local package. Activate the generated objects afterwards with activateObjects.',
        inputSchema: {
          type: 'object',
          properties: {
            genId: GEN_ID,
            refObjectUri: REF_URI,
            transport: { type: 'string', description: 'Transport request number (see createTransport)' },
            content: CONTENT,
            packageName: { type: 'string', description: 'Target ABAP package, the one given to rapGenGetContent (required unless content.metadata.package is set)', optional: true }
          },
          required: ['genId', 'refObjectUri', 'transport', 'content']
        }
      },
      {
        name: 'rapGenRun',
        description: 'Run a whole generation in one call, as the Eclipse wizard does from start to Finish: initial validation, the proposed content (with your name overrides), content validation, preview, generation, activation of the generated objects and publishing of the service binding. Stops at the first step that fails and reports which one; nothing is generated when a validation or the preview fails. Use dryRun=true first to see the content and the planned objects without writing. For finer control use the single rapGen* tools.',
        inputSchema: {
          type: 'object',
          properties: {
            genId: GEN_ID,
            refObjectUri: REF_URI,
            packageName: { type: 'string', description: 'Target ABAP package' },
            transport: { type: 'string', description: 'Transport request number (see createTransport); empty string only for a local package. Not needed with dryRun.', optional: true },
            overrides: { type: 'string', description: 'JSON object of content path -> value applied to the proposal, e.g. {"businessConfiguration.name": "ZPARAM_MBC"}. Paths use dots and [n]; see rapGenGetContent for the names.', optional: true },
            dryRun: { type: 'boolean', description: 'Stop after the preview: return the content and the planned objects, write nothing (default false)', optional: true },
            activate: { type: 'boolean', description: 'Activate the generated objects (default true)', optional: true },
            publish: { type: 'boolean', description: 'Publish the generated service binding (default true)', optional: true }
          },
          required: ['genId', 'refObjectUri', 'packageName']
        }
      },
      {
        name: 'rapGenPublishService',
        description: 'Publish a generated service binding so its OData service becomes callable (alternative to publishServiceBinding for rapGen-created bindings).',
        inputSchema: {
          type: 'object',
          properties: {
            srvbName: { type: 'string', description: 'Name of the service binding to publish' }
          },
          required: ['srvbName']
        }
      }
    ];
  }

  async handle(toolName: string, args: any): Promise<any> {
    switch (toolName) {
      case 'rapGenList':
        return this.run(async () => (await this.feed(args.refObjectUri, !!args.all)).map(e => ({ id: e.id, title: e.title, endpoints: Object.keys(e.links) })), 'list generators');
      case 'rapGenIsAvailable':
        return this.run(() => this.adtclient.rapGenIsAvailable(args.genId), 'check generator availability');
      case 'rapGenGetSchema':
        return this.run(() => this.viaFeed(args, 'schema',
          (e) => this.explained(e, args, () => this.get(e, 'schema', { referencedObject: args.refObjectUri, package: args.packageName }).then(asJson)),
          () => this.adtclient.rapGenGetSchema(args.genId, args.refObjectUri, args.packageName)), 'get generator schema');
      case 'rapGenGetContent':
        return this.run(() => this.viaFeed(args, 'content',
          (e) => this.explained(e, args, () => this.get(e, 'content', { referencedObject: args.refObjectUri, package: args.packageName }).then(asJson)),
          () => this.adtclient.rapGenGetContent(args.genId, args.refObjectUri, args.packageName)), 'get generator content proposal');
      case 'rapGenValidateInitial':
        return this.run(() => this.viaFeed(args, 'validation',
          (e) => this.get(e, 'validation', { referencedObject: args.refObjectUri, package: args.packageName, checks: 'package,referencedobject,authorization' }).then(parseValidation),
          () => this.adtclient.rapGenValidateInitial(args.genId, args.refObjectUri, args.packageName, args.checks)), 'validate generation start');
      case 'rapGenValidateContent': {
        const content = this.parseContent(args.content);
        return this.run(() => this.viaFeed(args, 'validation',
          async (e) => this.post(e, 'validation', { referencedObject: args.refObjectUri }, await this.input(e, args, content)).then(parseValidation),
          () => this.adtclient.rapGenValidateContent(args.genId, args.refObjectUri, content)), 'validate generator content');
      }
      case 'rapGenPreview': {
        const content = this.parseContent(args.content);
        return this.run(() => this.viaFeed(args, 'preview',
          async (e) => this.post(e, 'preview', { referencedObject: args.refObjectUri }, await this.input(e, args, content)).then(parsePreview),
          () => this.adtclient.rapGenPreview(args.genId, args.refObjectUri, content)), 'preview generation');
      }
      case 'rapGenGenerate': {
        const content = this.parseContent(args.content);
        return this.run(() => this.viaFeed(args, 'generator',
          async (e) => {
            if (!packageOf(args, content)) throw new McpError(ErrorCode.InvalidParams, 'rapGenGenerate needs the target package: pass packageName (the same one given to rapGenGetContent)');
            // as Eclipse does: no run while the generator's own validation reports an error
            const input = await this.input(e, args, content);
            const validation = parseValidation(await this.post(e, 'validation', { referencedObject: args.refObjectUri }, input));
            if (isError(validation)) throw new McpError(ErrorCode.InvalidParams, `Generator ${e.id} validation failed, nothing generated: ${JSON.stringify(validation)}`);
            // the run answer names only part of what it creates (seen: the SMBC object alone), so plan with the preview first
            const planned = parsePreview(await this.post(e, 'preview', { referencedObject: args.refObjectUri }, input));
            if (planned.warning) throw new McpError(ErrorCode.InvalidParams, `Generator ${e.id}: ${planned.warning}. Nothing generated; rename those objects or remove them first.`);
            const answer = parsePreview(await this.post(e, 'generator', { referencedObject: args.refObjectUri, corrNr: args.transport ?? '' }, input, true));
            // Eclipse publishes the binding at the end of the wizard; the run does not (seen with smbc)
            const bindings = planned.objects.filter((o: any) => /^SRVB\b/.test(o.type)).map((o: any) => o.name);
            return {
              planned: planned.objects,
              answer: answer.objects,
              note: 'SAP answers the run with part of the objects only; "planned" is the preview taken right before the run. Check with inactiveObjects and the transport task (transportDetails); SAP also records G4BA, SCO2 and SUSH objects there.',
              ...(bindings.length ? { nextStep: `The service binding ${bindings.join(', ')} is generated unpublished. Publish it with publishServiceBinding (name, version from bindingDetails, usually 0001); a Business Configuration app does not list it before that.` } : {})
            };
          },
          () => this.adtclient.rapGenGenerate(args.genId, args.refObjectUri, args.transport, content)), 'generate objects');
      }
      case 'rapGenRun':
        return this.run(() => this.runAll(args), 'run the generator');
      case 'rapGenPublishService':
        return this.run(() => this.adtclient.rapGenPublishService(args.srvbName), 'publish service binding');
      default:
        throw new McpError(ErrorCode.MethodNotFound, `Unknown RAP generator tool: ${toolName}`);
    }
  }

  /** rapGenRun: the wizard from start to Finish, stopping at the first failing step. */
  private async runAll(args: any): Promise<any> {
    const steps: Record<string, any> = {};
    const stop = (step: string, detail: any) => ({ completed: false, failedStep: step, detail, steps });
    const entries = await this.feed(args.refObjectUri);
    const e = entries.find(x => x.id === args.genId) || entries.find(x => x.id.replace(/-/g, '') === args.genId);
    if (!e) throw new McpError(ErrorCode.InvalidParams, `Generator ${args.genId} is not offered for ${args.refObjectUri}. Available: ${entries.map(x => x.id).join(', ') || 'none'} (older releases: use the single rapGen* tools)`);
    const base = { referencedObject: args.refObjectUri, package: args.packageName };

    const initial = parseValidation(await this.get(e, 'validation', { ...base, checks: 'package,referencedobject,authorization' }));
    steps.initialValidation = initial;
    if (isError(initial)) return stop('initialValidation', initial);

    let content = asJson(await this.explained(e, args, () => this.get(e, 'content', base)));
    if (args.overrides) {
      let overrides: Record<string, unknown>;
      try { overrides = typeof args.overrides === 'string' ? JSON.parse(args.overrides) : args.overrides; } catch { throw new McpError(ErrorCode.InvalidParams, 'overrides must be a JSON object of path -> value'); }
      content = setPaths(content, overrides);
    }
    steps.content = content;
    const input = await this.input(e, args, content);

    const validation = parseValidation(await this.post(e, 'validation', { referencedObject: args.refObjectUri }, input));
    steps.contentValidation = validation;
    if (isError(validation)) return stop('contentValidation', validation);

    const planned = parsePreview(await this.post(e, 'preview', { referencedObject: args.refObjectUri }, input));
    steps.preview = planned.objects;
    if (planned.warning) return stop('preview', planned.warning);
    if (args.dryRun) return { completed: true, dryRun: true, steps, next: 'Call rapGenRun again without dryRun (same overrides, with transport) to generate.' };
    if (args.transport === undefined) throw new McpError(ErrorCode.InvalidParams, 'rapGenRun needs transport to generate (empty string only for a local package)');

    const answer = parsePreview(await this.post(e, 'generator', { referencedObject: args.refObjectUri, corrNr: args.transport ?? '' }, input, true));
    steps.generated = answer.objects;

    const generated = planned.objects.filter((o: any) => o.uri);
    if (args.activate !== false && generated.length) {
      try {
        steps.activation = await activateReferences(this.adtclient.httpClient as any, generated.map((o: any) => ({ 'adtcore:uri': o.uri, 'adtcore:type': o.type, 'adtcore:name': o.name })));
        if (steps.activation?.success === false) return stop('activation', steps.activation);
      } catch (error: any) { return stop('activation', this.formatAdtError(error)); }
    }
    const bindings = planned.objects.filter((o: any) => /^SRVB\b/.test(o.type)).map((o: any) => o.name);
    if (args.publish !== false && args.activate !== false) {
      for (const name of bindings) {
        try { await this.adtclient.publishServiceBinding(name, '0001'); (steps.published ||= []).push(name); } catch (error: any) { return stop('publish', { binding: name, error: this.formatAdtError(error) }); }
      }
    }
    return {
      completed: true, steps, note: 'SAP also records G4BA, SCO2 and SUSH objects in the transport task; check with transportDetails.',
      ...(e.id === 'smbc' ? { nextStep: 'To list the maintenance in "Custom Business Configurations", create an IAM App (type MBC) with the binding\'s service and S_TABU_NAM for the table, a Business Catalog with the app assigned, and publish both (IAM tools createIamObject, setIamObjectContent, publishIamObject, where this server has them).' } : {})
    };
  }

  /** Content as SAP's generators take it: metadata first, with the target package and master language. */
  /**
   * Content as Eclipse sends it: metadata first (target package, master language), keys in the order of
   * the generator's schema and missing arrays as [] (Eclipse's smbc body, captured on S/4HANA Cloud).
   */
  private async input(e: GeneratorEntry, args: any, content: any): Promise<any> {
    const pkg = packageOf(args, content);
    if (!pkg) return content;
    const withMeta = withMetadata(content, pkg, String((this.adtclient as any).language || 'EN').toUpperCase());
    if (!e.links.schema) return withMeta;
    let schema: any;
    try { schema = JSON.parse(await this.get(e, 'schema', { referencedObject: args.refObjectUri, package: pkg })); } catch { return withMeta; }
    return orderBySchema(withMeta, schema);
  }

  /**
   * Generator requests go stateless, as Eclipse sends them. In a stateful session that had already
   * served other requests SAP answered 404 to the smbc proposal, validation and preview, while a fresh
   * context answered 200 (S/4HANA Cloud, seen repeatedly). A stateless request on the stateful SSO
   * session ends its context, and with it any lock, so explicit locks must be released first.
   */
  private async stateless<T>(fn: (h: any) => Promise<T>): Promise<T> {
    const client: any = this.adtclient;
    let clone: any;
    try { clone = client.statelessClone; } catch { clone = undefined; }
    if (clone && clone !== client) return fn(clone.httpClient);
    const held = listLocks(client).map(l => l.objectUrl);
    if (held.length) throw new McpError(ErrorCode.InvalidParams, `Release the explicit locks first (unLock): generators run stateless, like Eclipse, which would end the session holding them. Locked: ${held.join(', ')}`);
    const previous = client.stateful;
    client.stateful = session_types.stateless;
    try { return await fn(client.httpClient); } finally { client.stateful = previous ?? session_types.stateful; }
  }

  /** Generators the system offers for a reference object, read from the ADT generator feed. */
  private async feed(refObjectUri: string, all = false): Promise<GeneratorEntry[]> {
    const qs: Record<string, string> = { referencedObject: refObjectUri };
    if (all) qs.fetchAllGenerators = 'true';
    const resp = await this.stateless<any>(h => h.request(FEED, { method: 'GET', qs, headers: { Accept: 'application/atom+xml;type=feed, application/atom+xml;q=0.9, */*;q=0.5' } }));
    return parseGeneratorFeed(resp.body);
  }

  /**
   * Endpoints come from the feed (their roots differ between releases). Without a feed
   * (older releases) the fixed-root abap-adt-api calls serve uiservice/webapiservice.
   */
  private async viaFeed(args: any, key: string, withFeed: (e: GeneratorEntry) => Promise<any>, legacy: () => Promise<any>): Promise<any> {
    let entries: GeneratorEntry[] | undefined;
    try { entries = await this.feed(args.refObjectUri); } catch (error: any) {
      if (!LEGACY_IDS.has(args.genId)) throw error;
    }
    const entry = entries?.find(e => e.id === args.genId) || entries?.find(e => e.id.replace(/-/g, '') === args.genId);
    if (entry) return withFeed(entry);
    if (LEGACY_IDS.has(args.genId) && !entries?.length) return legacy();
    throw new McpError(ErrorCode.InvalidParams, `Generator ${args.genId} is not offered for ${args.refObjectUri}. Available: ${entries?.map(e => e.id).join(', ') || 'none'} (see rapGenList)`);
  }

  /**
   * SAP answers a bare 404 for the proposal and schema when the reference object fails the generator's
   * initial checks (seen: a character key field without a domain). Ask the validation endpoint, as
   * Eclipse does on its first Next, and report its messages instead.
   */
  private async explained<T>(e: GeneratorEntry, args: any, fn: () => Promise<T>): Promise<T> {
    try { return await fn(); } catch (error: any) {
      let validation: any;
      try {
        validation = parseValidation(await this.get(e, 'validation', { referencedObject: args.refObjectUri, package: args.packageName, checks: 'package,referencedobject,authorization' }));
      } catch { throw error; }
      if (!isError(validation)) throw error;
      throw new McpError(ErrorCode.InvalidParams, `Generator ${e.id} rejects ${args.refObjectUri} in package ${args.packageName}: ${JSON.stringify(validation)}. Fix the reference object (or package), then call again.`);
    }
  }

  private async get(e: GeneratorEntry, key: string, qs: Record<string, any>): Promise<string> {
    const resp = await this.stateless<any>(h => h.request(endpointPath(e, key), { method: 'GET', qs: clean(qs), headers: { Accept: acceptFor(e.links[key]?.type, key) } }));
    return resp.body;
  }

  private async post(e: GeneratorEntry, key: string, qs: Record<string, any>, content: any, keepEmpty = false): Promise<string> {
    const contentType = e.links.content?.type || 'application/vnd.sap.adt.repository.generator.content.v1+json';
    const resp = await this.stateless<any>(h => h.request(endpointPath(e, key), {
      method: 'POST', qs: clean(qs, keepEmpty), body: JSON.stringify(content),
      headers: { 'Content-Type': contentType, Accept: acceptFor(e.links[key]?.type, key) }
    }));
    return resp.body;
  }

  private parseContent(content: any): any {
    if (typeof content !== 'string') return content;
    try {
      return JSON.parse(content);
    } catch {
      throw new McpError(ErrorCode.InvalidParams, 'content must be a JSON string matching the schema from rapGenGetSchema');
    }
  }

  private async run(fn: () => Promise<any>, action: string): Promise<any> {
    const startTime = performance.now();
    try {
      const result = await fn();
      this.trackRequest(startTime, true);
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ status: 'success', result })
        }]
      };
    } catch (error: any) {
      this.trackRequest(startTime, false);
      if (error instanceof McpError) throw error;
      throw this.adtFailure(`Failed to ${action}`, error);
    }
  }
}

/** SAP's error format next to the validation answer, as Eclipse accepts it. */
const STATUS_MESSAGE = 'application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.StatusMessage';

/**
 * Accept header for a feed link, as Eclipse sends it: the link's full media type, parameters included
 * ("...content.v1+json; framework=generators.v1"), plus StatusMessage for validation.
 */
export function acceptFor(type?: string, key?: string): string {
  if (!type) return 'application/json, application/xml;q=0.9, */*;q=0.8';
  return key === 'validation' ? `${type}, ${STATUS_MESSAGE}` : type;
}

/** Drop empty query values; corrNr stays even when empty (SAP expects it on the run). */
function clean(qs: Record<string, any>, keepEmpty = false): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(qs)) if (v !== undefined && v !== null && (v !== '' || (keepEmpty && k === 'corrNr'))) out[k] = String(v);
  return out;
}
