#!/usr/bin/env node

import { config } from 'dotenv';
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { startHttpServer, readHttpOptions, HttpHandle } from './lib/httpTransport.js';
import crypto from 'crypto';
import os from 'os';
import fs from 'fs';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
  McpError,
  ErrorCode
} from "@modelcontextprotocol/sdk/types.js";
import { ADTClient, session_types, isAdtException } from "abap-adt-api";
import path from 'path';
import { makeBearerFetcher, BearerFetcher } from './lib/oauth.js';
import https from 'https';
import { CookieHttpClient } from './lib/cookieHttpClient.js';
import { RfcHttpClient, nwRfcConnector, rfcLogonParams, logonTicketOf } from './lib/rfc/rfcHttpClient.js';
import { browserLogin } from './lib/browserLogin.js';
import { cleanLoginProfiles } from './lib/profileCleanup.js';
import { getSso2Cookies } from './lib/sso2TicketProvider.js';
import { readSystems, defaultDestination, SystemConfig, NoSystemsConfiguredError, systemsFilePath, configSource } from './lib/systems.js';
import { watchSystemsFile } from './lib/systemsWatch.js';
import { holdPolicies, policyHeld } from './lib/policyFloor.js';
import { startupMode } from './lib/startupMode.js';
import { applySettings, settingsFile, settingsState, outsideEnv } from './lib/settings.js';
import { startConsole, ConsoleHandle } from './console/server.js';
import { openBrowser } from './lib/openBrowser.js';
import { openAppWindow } from './lib/appWindow.js';
import { readLiveLock, writeLock, removeLock, stopProcess, killHungConsole, serverLockPath } from './lib/consoleLock.js';
import { runBridge, appPathFile } from './lib/bridge.js';
import { installShortcuts, uninstallShortcuts, uninstallApp, closeConsoleWindow, relaunchInstalled, binDir } from './lib/shortcuts.js';
import { spawn } from 'child_process';
import { assetFor, autoUpdater, bundleOf, clearStaged, download, install as installUpdate, latestVersion, newer, readStaged, restartConsole, stagedFile } from './lib/selfUpdate.js';
import { classifyAdtError } from './lib/adtErrorHints.js';
import { redactSecrets } from './lib/redact.js';
import { installProcessGuards } from './lib/processGuards.js';
import { TOOL_ROUTES, HandlerKey, toolAnnotations, resolveToolsets, ToolsetSelection, TOOLSETS } from './toolManifest.js';
import { buildSystemProfile, SystemProfile, isCloudUrl } from './lib/systemProfile.js';
import { dataAccess, evaluatePolicy, objectUrlOf, summarizePolicy } from './lib/policy.js';
import { reachedNames, adtLookup } from './lib/cdsBase.js';
import { refusalOfIrreversible } from './lib/confirm.js';
import { clearLedger, releaseAll } from './lib/lockLedger.js';
import { sourceCache } from './lib/sourceCache.js';
import { normalizeArgs } from './lib/argAliases.js';
import { TOOLSET_FEATURE } from './lib/systemProfile.js';
import { AuditLog, auditFilePath, summarizeArgs } from './lib/audit.js';
import { buildHttpsAgent, describeTls, enforceTlsVerification } from './lib/tls.js';
import { adtTraceCallback, traceState, traceIdle } from './lib/adtTrace.js';
import { listPrompts, getPrompt } from './prompts.js';
import { runSelfCheck } from './lib/selfCheck.js';
import { createReporter, withProgress, withHeartbeat, reportProgress, ProgressReporter } from './lib/progress.js';
import { AuthHandlers } from './handlers/AuthHandlers.js';
import { TransportHandlers } from './handlers/TransportHandlers.js';
import { ObjectHandlers } from './handlers/ObjectHandlers.js';
import { ClassHandlers } from './handlers/ClassHandlers.js';
import { CodeAnalysisHandlers } from './handlers/CodeAnalysisHandlers.js';
import { ObjectLockHandlers } from './handlers/ObjectLockHandlers.js';
import { ObjectSourceHandlers } from './handlers/ObjectSourceHandlers.js';
import { ObjectDeletionHandlers } from './handlers/ObjectDeletionHandlers.js';
import { ObjectManagementHandlers } from './handlers/ObjectManagementHandlers.js';
import { ObjectRegistrationHandlers } from './handlers/ObjectRegistrationHandlers.js';
import { NodeHandlers } from './handlers/NodeHandlers.js';
import { DiscoveryHandlers } from './handlers/DiscoveryHandlers.js';
import { UnitTestHandlers } from './handlers/UnitTestHandlers.js';
import { PrettyPrinterHandlers } from './handlers/PrettyPrinterHandlers.js';
import { GitHandlers } from './handlers/GitHandlers.js';
import { DdicHandlers } from './handlers/DdicHandlers.js';
import { ServiceBindingHandlers } from './handlers/ServiceBindingHandlers.js';
import { QueryHandlers } from './handlers/QueryHandlers.js';
import { FeedHandlers } from './handlers/FeedHandlers.js';
import { DebugHandlers } from './handlers/DebugHandlers.js';
import { RenameHandlers } from './handlers/RenameHandlers.js';
import { AtcHandlers } from './handlers/AtcHandlers.js';
import { TraceHandlers } from './handlers/TraceHandlers.js';
import { RefactorHandlers } from './handlers/RefactorHandlers.js';
import { RevisionHandlers } from './handlers/RevisionHandlers.js';
import { RapGeneratorHandlers } from './handlers/RapGeneratorHandlers.js';
import { NavigationHandlers } from './handlers/NavigationHandlers.js';
import { TextElementHandlers } from './handlers/TextElementHandlers.js';
import { SearchHandlers } from './handlers/SearchHandlers.js';
import { CloudHandlers } from './handlers/CloudHandlers.js';
import { SnippetHandlers } from './handlers/SnippetHandlers.js';
import { IamHandlers } from './handlers/IamHandlers.js';
import { JsonObjectHandlers } from './handlers/JsonObjectHandlers.js';
import { LogpointHandlers } from './handlers/LogpointHandlers.js';
import { createTwoFilesPatch } from 'diff';
import { sdkStatus, sdkMissingAdvice } from './lib/rfc/nwrfc.js';
import { requestTimeoutMs, watchForResume } from './lib/connectionHealth.js';
import { httpStatusOf } from './lib/adtErrorHints.js';
import { identityHeaders, maxCallsPerMinute, overCallLimit, trustLimits } from './lib/limits.js';
import { expectMismatch, SYSTEM_INFORMATION_ACCEPT, SYSTEM_INFORMATION_PATH } from './lib/expect.js';

/** RFC SDK state of a destination for listSystems and healthcheck: found, or what to do. */
function rfcSdkSummary(sdkPath?: string): { found: boolean; libraryPath?: string; missing?: string } {
  const st = sdkStatus(sdkPath);
  return st.found
    ? { found: true, libraryPath: st.libraryPath }
    : { found: false, missing: `SAP NetWeaver RFC SDK not found (looked for ${st.lookedFor.join(' and ')}, from ${st.source}). ${sdkMissingAdvice(st)}` };
}

// Single source of truth for the version announced to MCP hosts (dist/ sits one level below package.json).
const PACKAGE_VERSION: string = require("../package.json").version;
/** Stand-in used only to enumerate tool schemas when no system is configured yet; never connected. */
const SCHEMA_ONLY_SYSTEM: SystemConfig = { name: 'schema', url: 'https://localhost', authType: 'basic', user: 'schema', password: 'schema' };

// quiet: dotenv 17 logs "injected env (N) from .env" to stdout by default, and
// stdout is the JSON-RPC channel in stdio mode. One stray line breaks the host.
config({ path: path.resolve(__dirname, '../.env'), quiet: true });

/**
 * Before anything opens a connection: certificate verification is the default and
 * cannot be switched off for the whole process. Reported once from the
 * constructor, where stderr is already redacted.
 */
const tlsBypassRemoved = enforceTlsVerification();

/**
 * Every diagnostic this process prints goes through the same redaction as tool
 * results and the audit log. Startup and error diagnostics echo upstream error
 * text (a JSON parse error can quote the file it failed on), so nothing may
 * reach stderr unredacted.
 */
const rawConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  rawConsoleError(...args.map(a => typeof a === 'string' ? redactSecrets(a) : (a instanceof Error ? redactSecrets(a.stack || a.message) : a)));
};

/** All per-domain handlers, one set bound to a single system's ADTClient. */
interface HandlerSet {
  auth: AuthHandlers;
  transport: TransportHandlers;
  object: ObjectHandlers;
  class: ClassHandlers;
  codeAnalysis: CodeAnalysisHandlers;
  objectLock: ObjectLockHandlers;
  objectSource: ObjectSourceHandlers;
  objectDeletion: ObjectDeletionHandlers;
  objectManagement: ObjectManagementHandlers;
  objectRegistration: ObjectRegistrationHandlers;
  node: NodeHandlers;
  discovery: DiscoveryHandlers;
  unitTest: UnitTestHandlers;
  prettyPrinter: PrettyPrinterHandlers;
  git: GitHandlers;
  ddic: DdicHandlers;
  serviceBinding: ServiceBindingHandlers;
  query: QueryHandlers;
  feed: FeedHandlers;
  debug: DebugHandlers;
  rename: RenameHandlers;
  atc: AtcHandlers;
  trace: TraceHandlers;
  refactor: RefactorHandlers;
  revision: RevisionHandlers;
  rapGenerator: RapGeneratorHandlers;
  navigation: NavigationHandlers;
  textElements: TextElementHandlers;
  search: SearchHandlers;
  cloud: CloudHandlers;
  snippet: SnippetHandlers;
  iam: IamHandlers;
  jsonObject: JsonObjectHandlers;
  logpoint: LogpointHandlers;
}

/** A live, per-destination connection: its client, handlers and login state. */
type AuditRecordLike = { errorKind?: string; gate?: string; message?: string };

interface Destination {
  system: SystemConfig;
  adtClient: ADTClient;
  cookieClient?: CookieHttpClient;
  /** Set when the destination uses transport "rfc" (lib/rfc). */
  rfcClient?: RfcHttpClient;
  bearerFetcher?: BearerFetcher;
  httpsAgent: https.Agent;
  handlers: HandlerSet;
  loggedIn: boolean;
  /** In-flight SSO login, shared by concurrent callers so only one login runs. */
  loginInFlight?: Promise<void>;
  profile?: Promise<SystemProfile>;
  /** objectUrl -> package (DEVCLASS), filled lazily for allowedPackages checks. */
  packageCache: Map<string, string>;
  /** The system that answered was compared with the entry's `expect` and matched. */
  expectOk?: boolean;
  /** Serializes tool calls per destination: one stateful ADT session is not concurrency-safe. */
  queue: Promise<unknown>;
}

/** Tools after which the objectUrl -> package memo of a destination is stale. */
const PACKAGE_CACHE_INVALIDATORS = new Set(['changePackageExecute', 'deleteObject', 'createObject', 'renameExecute', 'gitPullRepo', 'rapGenGenerate']);

/** Human-readable tool title from its camelCase name (getObjectSource -> Get Object Source). */
function titleFromName(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\b(Atc|Adt|Ddic|Rap|Cds|Api|Sql|Http|Url|Odata|Amdp|Abap)\b/gi, (m) => m.toUpperCase())
    .replace(/^./, (c) => c.toUpperCase());
}

/** Example values for the parameters agents most often get wrong (URL vs name, which URL). */
const PARAM_EXAMPLES: Record<string, any[]> = {
  objectUrl: ['/sap/bc/adt/oo/classes/zcl_order_service', '/sap/bc/adt/programs/programs/zreport', '/sap/bc/adt/ddic/ddl/sources/zi_product'],
  objectSourceUrl: ['/sap/bc/adt/oo/classes/zcl_order_service/source/main', '/sap/bc/adt/programs/programs/zreport/source/main'],
  objSourceUrl: ['/sap/bc/adt/oo/classes/zcl_order_service', '/sap/bc/adt/programs/programs/zreport'],
  classUrl: ['ZCL_ORDER_SERVICE', '/sap/bc/adt/oo/classes/zcl_order_service'],
  domainUrl: ['/sap/bc/adt/ddic/domains/zdom_status'],
  dataElementUrl: ['/sap/bc/adt/ddic/dataelements/zde_status'],
  packageName: ['$TMP', 'ZFIN'],
  parentName: ['$TMP', 'ZFIN'],
  parentPath: ['/sap/bc/adt/packages/$tmp', '/sap/bc/adt/packages/zfin'],
  transport: ['DEVK900123'],
  transportNumber: ['DEVK900123'],
  objtype: ['CLAS/OC', 'INTF/OI', 'PROG/P', 'DDLS/DF', 'DEVC/K'],
  objType: ['CLAS/OC', 'PROG/P', 'DDLS/DF', 'TABL/DT'],
  methodName: ['GET_DATA', 'IF_OO_ADT_CLASSRUN~MAIN'],
  ddicEntityName: ['T000', 'I_PRODUCT'],
  sqlQuery: ["SELECT matnr, mtart FROM mara WHERE mtart = 'FERT'"],
};

// Compile-time check: every handler key in the manifest exists in HandlerSet.
const _handlerSetCheck: Record<HandlerKey, unknown> = {} as HandlerSet;
void _handlerSetCheck;

export class AbapAdtServer extends Server {
  private static warnedOnce = false;
  private systems: Map<string, SystemConfig>;
  private defaultDest?: string;
  /** Set when no system is configured: only listSystems and healthcheck are offered, both carrying this text. */
  private setupNeeded?: string;
  private pool = new Map<string, Destination>();
  private toolToHandlerKey = new Map<string, keyof HandlerSet>();
  private toolSchemas?: Map<string, any>;
  private schemaHandlers: HandlerSet;
  private toolsets: ToolsetSelection;
  private audit = new AuditLog(auditFilePath());
  private requestTimeoutMs = requestTimeoutMs();
  /** The identity header the open connections were built with. */
  private identity = JSON.stringify(identityHeaders(PACKAGE_VERSION));
  private stopResumeWatch?: () => void;
  private stopSystemsWatch?: () => void;
  private stopSettingsWatch?: () => void;
  private home = os.homedir();
  private reloading: Promise<unknown> = Promise.resolve();
  private console?: Promise<ConsoleHandle>;

  constructor() {
    super(
      { name: "abap-adt-mcp", version: PACKAGE_VERSION },
      {
        capabilities: { tools: { listChanged: true }, prompts: {} },
        instructions: [
          'ABAP ADT MCP server. Every tool accepts an optional `destination` parameter selecting the target SAP system; call listSystems first to see the configured destinations.',
          '',
          'Creating a new object: pick objtype (e.g. CLAS/OC; creatableTypeDetails lists the options) -> validateNewObject (check name/package) -> resolveTransport (if package is not $TMP) -> createObject -> setObjectSource with activate=true -> unitTestRun.',
          '',
          'Editing an existing object: searchObject / findObjectPath -> getObjectSource -> resolveTransport (for non-local packages) -> editObjectSource (replacements or line range), setMethodSource (one method) or setObjectSource (whole source), with activate=true -> unitTestRun -> objectDiff to review what changed. Never resend a whole source to change a few lines. Write tools lock and unlock by themselves; call lock/unLock only to hold a lock across several writes, and listLocks/forceUnlock if a write left an object locked. syntaxCheckCode before writing catches errors early. Class includes (implementations, testclasses, definitions) are read with getObjectSource on the URL from classIncludes, without /source/main.',
          '',
          'Always run unit tests after adding tests or changing source code. Unit tests belong in the testclass include (createTestInclude). Use $TMP for local throwaway development; transportable packages require a transport request (resolveTransport picks it for you).',
          '',
          'ABAP Cloud: apiReleaseState(names or source) checks SAP objects against the official cloudification repository before you use them; runSnippet executes throwaway ABAP in $TMP and returns the console output.',
          '',
          'Finding code: sourceTextSearch (server index) or grepPackage (client grep with context) locate usages of tables, messages, methods or literals; read whole sources only for the hits. Data: reading table data is closed on a destination until its policy opens it (listSystems shows dataAccess; a policy refusal is final, report it to the user). Where open: runQuery for SQL over tables and CDS views (statements are wrapped to the 255-character line limit of the data preview), tableContents when the preview refuses a table, getDataElementProperties/getDomainProperties for the internal format of a key (leading zeros, conversion exits).',
          '',
          'Errors carry kind/hint/nextTools: follow the hint instead of retrying blindly. systemProfile(destination) tells which toolsets the backend supports (S/4HANA Cloud lacks some); dumps/dumpDetails are the root-cause path when the debugger toolset is unavailable on a destination.',
        ].join('\n'),
      }
    );

    try {
      this.systems = holdPolicies(readSystems());
    } catch (e) {
      if (!(e instanceof NoSystemsConfiguredError)) throw e;
      this.systems = new Map();
      this.setupNeeded = e.message;
      if (!AbapAdtServer.warnedOnce) console.error(`[abap-adt-mcp] ${e.message}`);
    }
    this.defaultDest = defaultDestination(this.systems);

    // Surface TLS-verification bypasses loudly: they silently apply to every request.
    if (!AbapAdtServer.warnedOnce) {
    AbapAdtServer.warnedOnce = true;
    if (tlsBypassRemoved) {
      console.error('[abap-adt-mcp] WARNING: NODE_TLS_REJECT_UNAUTHORIZED=0 was ignored. It disables TLS certificate verification for every connection of this process, including destinations that never asked for it, the OAuth token request and the cloudification repository download. Set "insecureTls": true on the one destination that needs it.');
    }
    const insecure = [...this.systems.entries()].filter(([, s]) => s.insecureTls).map(([name]) => name);
    if (insecure.length > 0) {
      console.error(`[abap-adt-mcp] WARNING: TLS certificate verification disabled (insecureTls) for destination(s): ${insecure.join(', ')}`);
    }
    }

    for (const key of Object.keys(TOOL_ROUTES) as (keyof HandlerSet)[]) {
      for (const tool of TOOL_ROUTES[key]) this.toolToHandlerKey.set(tool, key);
    }

    this.toolsets = resolveToolsets();

    // Handlers used only to enumerate tool schemas (never connected).
    const firstSystem = [...this.systems.values()][0] ?? SCHEMA_ONLY_SYSTEM;
    this.schemaHandlers = this.buildHandlers(this.makeClient(firstSystem).adtClient);
    if (this.toolsets.active.length < Object.keys(TOOLSETS).length) {
      console.error(`[abap-adt-mcp] Active toolsets: ${this.toolsets.active.join(', ')} (${this.getToolCatalog().length} tools). Change with MCP_TOOLSETS / MCP_DISABLED_TOOLSETS.`);
    }

    this.setupToolHandlers();

    // After sleep or hibernate every pooled socket may be dead without anyone
    // having noticed: drop them all, which also ends a request that was in
    // flight, so no call (and no queue behind it) waits forever.
    this.stopResumeWatch = watchForResume((gapMs) => this.dropConnections(`the process was suspended for about ${Math.round(gapMs / 1000)} s (sleep or hibernate)`));

    // Saving the systems file (by hand or from the console) applies without a restart.
    if (configSource() === 'file') {
      this.stopSystemsWatch = watchSystemsFile(systemsFilePath(), () => { void this.reloadSystems(); });
    }
    // So does saving the console's Settings screen.
    this.stopSettingsWatch = watchSystemsFile(settingsFile(this.home), () => { void this.reloadSettings(); });
  }

  /**
   * Apply the settings file without a restart: read-only, audit, toolsets, the
   * request time limit, and the folders (those are read at each use). Serialized
   * with reloadSystems, since read-only changes the policy of every system.
   */
  reloadSettings(): Promise<void> {
    const run = this.reloading.then(async () => {
      applySettings(process.env, this.home, (m) => console.error(`[abap-adt-mcp] ${m}`));
      this.audit = new AuditLog(auditFilePath());
      const before = this.toolsets.active.join(',');
      this.toolsets = resolveToolsets();
      this.toolSchemas = undefined;
      const timeout = requestTimeoutMs();
      const identity = JSON.stringify(identityHeaders(PACKAGE_VERSION));
      if (timeout !== this.requestTimeoutMs || identity !== this.identity) {
        this.requestTimeoutMs = timeout;
        this.identity = identity;
        // A connection keeps the limit it was built with: each destination closes when its calls in
        // flight end, and its next call connects with the new limit.
        const open = [...this.pool.entries()];
        this.pool.clear();
        for (const [name, dest] of open) {
          await dest.queue.catch(() => undefined);
          await this.closeDestination(name, dest);
        }
      }
      await this.applySystems();
      console.error('[abap-adt-mcp] settings applied');
      if (before !== this.toolsets.active.join(',')) {
        try { await this.sendToolListChanged(); } catch { /* no client connected yet */ }
      }
    });
    this.reloading = run.catch(() => undefined);
    return run;
  }

  /**
   * Re-read the systems file and apply it: destinations that changed or
   * disappeared are closed once their calls in flight end; the others keep
   * their sessions. An invalid file leaves the running configuration as it is.
   * Calls are serialized so two quick saves apply in order.
   */
  reloadSystems(): Promise<{ added: string[]; changed: string[]; removed: string[]; error?: string }> {
    const run = this.reloading.then(() => this.applySystems());
    this.reloading = run.catch(() => undefined);
    return run;
  }

  private async applySystems(): Promise<{ added: string[]; changed: string[]; removed: string[]; error?: string }> {
    let next: Map<string, SystemConfig>;
    let setup: string | undefined;
    try {
      // A reload tightens policy at once and never loosens it (src/lib/policyFloor.ts).
      next = holdPolicies(readSystems());
      for (const name of next.keys()) {
        const kept = policyHeld(name);
        if (kept.length) console.error(`[abap-adt-mcp] ${name}: the systems file asks for a looser policy (${kept.join(', ')}); it applies after a restart of this server, or after saving in a console you opened yourself`);
      }
    } catch (e: any) {
      // No file, or a file with no entries: back to setup mode, like a fresh start.
      if (e instanceof NoSystemsConfiguredError || /systems map is empty/.test(String(e?.message))) {
        next = new Map();
        setup = e instanceof NoSystemsConfiguredError ? e.message : new NoSystemsConfiguredError(systemsFilePath()).message;
      } else {
        const error = String(e?.message || e);
        console.error(`[abap-adt-mcp] systems file not applied, the previous configuration stays: ${error}`);
        return { added: [], changed: [], removed: [], error };
      }
    }
    // Which system is the default is not part of a connection: moving it must not drop sessions or locks.
    const conn = (c?: SystemConfig) => { if (!c) return c; const { default: _d, ...rest } = c as any; return rest; };
    const same = (a?: SystemConfig, b?: SystemConfig) => JSON.stringify(conn(a)) === JSON.stringify(conn(b));
    const added = [...next.keys()].filter((n) => !this.systems.has(n));
    const removed = [...this.systems.keys()].filter((n) => !next.has(n));
    const changed = [...next.keys()].filter((n) => this.systems.has(n) && !same(this.systems.get(n), next.get(n)));
    const namesChanged = added.length > 0 || removed.length > 0 || Boolean(this.setupNeeded) !== Boolean(setup);

    // New calls get the new configuration at once: the old destination objects
    // leave the pool now, and each closes when the calls already queued on it end
    // (every SAP call of a destination runs through its queue).
    const stale = [...changed, ...removed];
    const retired = stale.flatMap((name) => {
      const dest = this.pool.get(name);
      this.pool.delete(name);
      return dest ? [[name, dest] as const] : [];
    });
    this.systems = next;
    this.setupNeeded = setup;
    this.defaultDest = defaultDestination(this.systems);
    this.toolSchemas = undefined;
    for (const [name, dest] of retired) {
      await dest.queue.catch(() => undefined);
      await this.closeDestination(name, dest);
    }
    if (added.length || stale.length) {
      console.error(`[abap-adt-mcp] systems file applied: ${[added.length ? `added ${added.join(', ')}` : '', changed.length ? `changed ${changed.join(', ')}` : '', removed.length ? `removed ${removed.join(', ')}` : ''].filter(Boolean).join('; ')}`);
    }
    if (namesChanged) {
      try { await this.sendToolListChanged(); } catch { /* no client connected yet */ }
    }
    return { added, changed, removed };
  }

  // --- connection / destination management -------------------------------

  private makeClient(sys: SystemConfig): { adtClient: ADTClient; cookieClient?: CookieHttpClient; rfcClient?: RfcHttpClient; bearerFetcher?: BearerFetcher; httpsAgent: https.Agent } {
    const client = sys.client || '';
    const language = sys.language || '';
    let adtClient: ADTClient;
    let cookieClient: CookieHttpClient | undefined;
    let bearerFetcher: BearerFetcher | undefined;

    const agent = buildHttpsAgent(sys.tls, sys.insecureTls);
    const debugCallback = adtTraceCallback(sys.name);
    // shortcut: the RFC transport carries no HTTP request, so the identity header goes on HTTP destinations only.
    const identity = identityHeaders(PACKAGE_VERSION);
    const options = { httpsAgent: agent, debugCallback, timeout: this.requestTimeoutMs, headers: identity };
    if (sys.transport === 'rfc') {
      // ADT over SADT_REST_RFC_ENDPOINT (SAP_BASIS below 7.51). The SDK binding
      // loads on the first request only; the agent is unused but kept so
      // close() treats every destination alike. For sso/sso2 the MYSAPSSO2
      // ticket is handed over by ensureLogin.
      const rfcClient = new RfcHttpClient({
        destination: sys.name,
        connector: nwRfcConnector(sys.rfc?.sdkPath),
        logonParams: async () => rfcLogonParams(sys),
        sessions: sys.rfc?.sessions ?? 'split',
        onSessionLost: (reason) => {
          clearLedger(adtClient);
          console.error(`[abap-adt-mcp] ${reason}`);
        },
      });
      adtClient = new ADTClient(rfcClient, sys.user || 'rfc', '', client, language, { debugCallback });
      adtClient.stateful = session_types.stateful;
      return { adtClient, rfcClient, httpsAgent: agent };
    }
    if (sys.authType === 'sso' || sys.authType === 'sso2') {
      cookieClient = new CookieHttpClient(sys.url, [], !!sys.insecureTls, client || undefined, agent, this.requestTimeoutMs);
      cookieClient.extraHeaders = identity;
      adtClient = new ADTClient(cookieClient as any, sys.user || sys.authType, '', client, language, { debugCallback });
    } else if (sys.authType === 'oauth') {
      bearerFetcher = makeBearerFetcher(sys.oauth!);
      adtClient = new ADTClient(sys.url, sys.oauth!.clientId || 'oauth', bearerFetcher, client, language, options);
    } else {
      adtClient = new ADTClient(sys.url, sys.user || '', sys.password || '', client, language, options);
    }
    adtClient.stateful = session_types.stateful;
    return { adtClient, cookieClient, bearerFetcher, httpsAgent: agent };
  }

  private buildHandlers(adtClient: ADTClient, system?: SystemConfig): HandlerSet {
    return {
      auth: new AuthHandlers(adtClient),
      transport: new TransportHandlers(adtClient, !!system && isCloudUrl(system.url)),
      object: new ObjectHandlers(adtClient),
      class: new ClassHandlers(adtClient),
      codeAnalysis: new CodeAnalysisHandlers(adtClient),
      objectLock: new ObjectLockHandlers(adtClient),
      objectSource: new ObjectSourceHandlers(adtClient),
      objectDeletion: new ObjectDeletionHandlers(adtClient),
      objectManagement: new ObjectManagementHandlers(adtClient),
      objectRegistration: new ObjectRegistrationHandlers(adtClient),
      node: new NodeHandlers(adtClient),
      discovery: new DiscoveryHandlers(adtClient),
      unitTest: new UnitTestHandlers(adtClient),
      prettyPrinter: new PrettyPrinterHandlers(adtClient),
      git: new GitHandlers(adtClient, { user: system?.gitUser, password: system?.gitPassword }),
      ddic: new DdicHandlers(adtClient),
      serviceBinding: new ServiceBindingHandlers(adtClient),
      query: new QueryHandlers(adtClient),
      feed: new FeedHandlers(adtClient),
      debug: new DebugHandlers(adtClient),
      rename: new RenameHandlers(adtClient),
      atc: new AtcHandlers(adtClient),
      trace: new TraceHandlers(adtClient),
      refactor: new RefactorHandlers(adtClient),
      revision: new RevisionHandlers(adtClient),
      rapGenerator: new RapGeneratorHandlers(adtClient),
      navigation: new NavigationHandlers(adtClient),
      textElements: new TextElementHandlers(adtClient),
      search: new SearchHandlers(adtClient),
      cloud: new CloudHandlers(adtClient),
      snippet: new SnippetHandlers(adtClient),
      iam: new IamHandlers(adtClient),
      jsonObject: new JsonObjectHandlers(adtClient),
      logpoint: new LogpointHandlers(adtClient),
    };
  }

  private getDestination(name: string): Destination {
    let dest = this.pool.get(name);
    if (!dest) {
      const system = this.systems.get(name)!;
      const { adtClient, cookieClient, rfcClient, bearerFetcher, httpsAgent } = this.makeClient(system);
      dest = { system, adtClient, cookieClient, rfcClient, bearerFetcher, httpsAgent, handlers: this.buildHandlers(adtClient, system), loggedIn: false, packageCache: new Map(), queue: Promise.resolve() };
      this.pool.set(name, dest);
    }
    return dest;
  }

  /** Ensure a cookie-authenticated destination has a session. Browser SSO opens
   *  Chromium; SSO2 calls the configured local ticket provider. Over RFC the
   *  MYSAPSSO2 cookie becomes the logon ticket of the RFC connections. */
  private async ensureLogin(name: string, force: boolean): Promise<void> {
    const dest = this.getDestination(name);
    if (dest.system.authType !== 'sso' && dest.system.authType !== 'sso2') return;
    if (dest.loggedIn && !force) return;
    if (dest.loginInFlight && !force) return dest.loginInFlight;
    dest.loginInFlight = (async () => {
      const cookies = dest.system.authType === 'sso'
        ? await (async () => {
          reportProgress(`opening the browser for SSO login to ${name}; complete the login if a window appears`);
          return browserLogin(dest.system.url, dest.system.client);
        })()
        : await (async () => {
          reportProgress(`obtaining a short-lived SSO2 ticket for ${name} from the configured local provider`);
          return getSso2Cookies(dest.system.sso2!);
        })();
      if (dest.rfcClient) {
        const ticket = logonTicketOf(cookies);
        if (!ticket) {
          const byAddress = /^https?:\/\/(\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:]+\]|[^./:]+)(:\d+)?(\/|$)/i.test(dest.system.url);
          throw new Error(`Destination ${name} (transport rfc): the browser login yielded no logon ticket (no MYSAPSSO2 cookie after the ${dest.system.authType} login), so the RFC connection cannot log on with it. `
            + (byAddress
              ? `url names the system by IP address or short host name: SAP issues the ticket for its DNS domain (profile parameter login/ticket_only_to_host = 0, the default), and the browser refuses a cookie for that domain on an address. Put the full host name in url (an /etc/hosts entry if DNS does not resolve it), restart the host and log in again. `
              : '')
            + `Otherwise check login/create_sso2_ticket (1 or 2) and login/accept_sso2_ticket = 1 on the system, or use authType basic for this RFC destination.`);
        }
        // Reconnects with the new ticket; locks of the old connections are released with them.
        await dest.rfcClient.setLogonOverride({ MYSAPSSO2: ticket });
        clearLedger(dest.adtClient);
      } else {
        dest.cookieClient!.setCookies(cookies);
      }
      await dest.adtClient.login();
      dest.loggedIn = true;
    })().finally(() => { dest.loginInFlight = undefined; });
    return dest.loginInFlight;
  }

  /**
   * Close every socket of every HTTP destination. The agents stay usable: the
   * next request opens a fresh connection, and the stateful ADT session, kept
   * in cookies, survives. A request in flight on a closed socket fails as a
   * network error instead of hanging.
   */
  dropConnections(reason: string): void {
    const http = [...this.pool.entries()].filter(([, d]) => !d.rfcClient);
    if (!http.length) return;
    console.error(`[abap-adt-mcp] ${reason}: closing the connections of ${http.map(([n]) => n).join(', ')}; the next call reconnects`);
    for (const [, dest] of http) dest.httpsAgent.destroy();
  }

  /**
   * Release everything this server instance holds on SAP: explicit locks in
   * the ledgers, the stateful sessions and the keep-alive sockets. Called on
   * SIGINT/SIGTERM for stdio and when an HTTP MCP session closes or expires.
   */
  async close(): Promise<void> {
    this.stopResumeWatch?.();
    this.stopSystemsWatch?.();
    this.stopSettingsWatch?.();
    if (this.console) { const c = this.console; this.console = undefined; await c.then((h) => h.close(), () => undefined); }
    for (const [name, dest] of [...this.pool.entries()]) await this.closeDestination(name, dest);
    this.pool.clear();
    await super.close();
  }

  /** Release one destination: its locks, cache, stateful session, sockets and RFC client. */
  private async closeDestination(name: string, dest: Destination): Promise<void> {
    try {
      const { released, failed } = await releaseAll(dest.adtClient);
      if (released.length || failed.length) console.error(`[abap-adt-mcp] ${name}: released ${released.length} lock(s) on close${failed.length ? `, ${failed.length} failed` : ''}`);
    } catch (e: any) { console.error(`[abap-adt-mcp] ${name}: releasing locks on close failed: ${e?.message || e}`); }
    sourceCache.clear(dest.adtClient);
    if (dest.adtClient.loggedin) {
      try { await dest.adtClient.dropSession(); } catch { /* best effort */ }
    }
    dest.httpsAgent.destroy();
    if (dest.rfcClient) {
      try { await dest.rfcClient.close(); } catch { /* best effort */ }
    }
    dest.loggedIn = false;
    dest.expectOk = false;
  }

  // --- serialization helpers (unchanged) ---------------------------------

  private serializeResult(result: any) {
    try {
      if (result && Array.isArray(result.content)) {
        return result;
      }
      return {
        content: [{
          type: 'text',
          text: JSON.stringify(result, (key, value) =>
            typeof value === 'bigint' ? value.toString() : value
          )
        }]
      };
    } catch (error) {
      return this.handleError(new McpError(ErrorCode.InternalError, 'Failed to serialize result'));
    }
  }

  private handleError(error: unknown, destination?: string) {
    if (!(error instanceof Error)) {
      error = new Error(String(error));
    }
    const sys = destination ? this.systems.get(destination) : undefined;
    const cls = classifyAdtError(error, { destination, url: sys?.url, transport: sys?.transport === 'rfc' ? 'rfc' : 'http' });
    const extra = cls.kind === 'unknown' ? {} : { kind: cls.kind, httpStatus: cls.status, hint: cls.hint, nextTools: cls.nextTools };
    if (error instanceof McpError) {
      return {
        content: [{ type: 'text', text: JSON.stringify({ error: redactSecrets(error.message), code: error.code, ...extra }) }],
        isError: true
      };
    }
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({ error: redactSecrets((error as Error).message || 'Internal server error'), code: ErrorCode.InternalError, ...extra })
      }],
      isError: true
    };
  }

  /**
   * Re-establish the SAP session of a destination after it expired mid-flow:
   * Browser SSO re-runs the browser login (silent with a persistent profile),
   * SSO2 obtains a fresh ticket, OAuth drops the cached bearer, and basic logs
   * in again. The stateful flag is restored because dropSession resets it.
   */
  private async reauthenticate(name: string): Promise<void> {
    const dest = this.getDestination(name);
    dest.expectOk = false; // a new sign-in can end as another user
    if (dest.system.authType === 'sso' || dest.system.authType === 'sso2') {
      dest.loggedIn = false;
      await this.ensureLogin(name, true);
    } else {
      // Over RFC a dropSession would open a connection just to end it; the
      // failed logon is what brought us here.
      if (!dest.rfcClient) {
        try { await dest.adtClient.dropSession(); } catch { /* best effort */ }
      }
      if (dest.system.authType === 'oauth') {
        dest.bearerFetcher?.invalidate();
        (dest.adtClient.httpClient as any).bearer = undefined;
      }
      await dest.adtClient.login();
    }
    dest.adtClient.stateful = session_types.stateful;
    sourceCache.clear(dest.adtClient);
    // Handles from the dead session are invalid: forget them rather than reuse them.
    clearLedger(dest.adtClient);
  }

  /**
   * A new stateful session after the old one timed out (ICMENOSESSION). The
   * logon is still valid, so no browser login: drop the dead sap-contextid and
   * log in again with the credentials or cookies at hand. abap-adt-api ignores
   * the Set-Cookie of an error answer, which is how the dead cookie stayed and
   * every later call (dropSession included) kept failing with 400. Should the
   * logon have expired as well, the full re-authentication takes over.
   */
  private async renewSessionContext(name: string): Promise<void> {
    const dest = this.getDestination(name);
    if (dest.rfcClient) return this.reauthenticate(name);
    dest.cookieClient?.forgetCookies(/^sap-contextid$/i);
    try {
      // login() empties abap-adt-api's own cookie jar (dead sap-contextid
      // included) and fetches a new CSRF token; over the cookie client the SSO
      // cookies carry the logon.
      await dest.adtClient.login();
    } catch (e) {
      if (classifyAdtError(e).kind !== 'sessionExpired') throw e;
      return this.reauthenticate(name);
    }
    dest.adtClient.stateful = session_types.stateful;
    sourceCache.clear(dest.adtClient);
    // The locks lived in the session that ended.
    clearLedger(dest.adtClient);
  }

  // --- tool registration --------------------------------------------------

  /** Add a `destination` parameter to a tool's input schema. */
  private withDestination(tool: any) {
    const destNames = [...this.systems.keys()];
    const schema = tool.inputSchema || { type: 'object', properties: {} };
    const properties = {
      destination: {
        type: 'string',
        enum: destNames,
        description: this.defaultDest
          ? `Target ABAP system. Defaults to "${this.defaultDest}" if omitted.`
          : 'Target ABAP system (one of the configured destinations). Required.',
      },
      ...(schema.properties || {}),
    };
    const required = Array.isArray(schema.required) ? [...schema.required] : [];
    if (!this.defaultDest && !required.includes('destination')) required.unshift('destination');
    for (const [pname, def] of Object.entries<any>(properties)) {
      if (def && typeof def === 'object' && !def.examples && PARAM_EXAMPLES[pname]) def.examples = PARAM_EXAMPLES[pname];
    }
    const title = tool.title ?? titleFromName(tool.name);
    return {
      ...tool,
      title,
      annotations: { title, ...(tool.annotations ?? toolAnnotations(tool.name)) },
      inputSchema: { ...schema, type: schema.type || 'object', properties, required }
    };
  }

  private allDomainTools(): any[] {
    const h = this.schemaHandlers;
    const sets: HandlerSet[keyof HandlerSet][] = [
      h.auth, h.transport, h.object, h.class, h.codeAnalysis, h.objectLock, h.objectSource,
      h.objectDeletion, h.objectManagement, h.objectRegistration, h.node, h.discovery, h.unitTest,
      h.prettyPrinter, h.git, h.ddic, h.serviceBinding, h.query, h.feed, h.debug, h.rename, h.atc,
      h.trace, h.refactor, h.revision, h.rapGenerator, h.navigation, h.textElements, h.search, h.cloud, h.snippet, h.iam, h.logpoint, h.jsonObject,
    ];
    return sets.flatMap((s) => s.getTools());
  }

  /** The tools/list payload: domain tools of the active toolsets plus the server's own tools. */
  getToolCatalog(): any[] {
    const tools = this.allDomainTools()
      .filter((t) => this.toolsets.enabledTools.has(t.name))
      .map((t) => this.withDestination(t));
    tools.push({
      name: 'listSystems',
      title: 'List Systems',
      description: 'List the configured ABAP systems (destinations) this server can reach. Call this first to pick the destination to pass to all other tools.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { title: 'List Systems', ...toolAnnotations('listSystems') },
    });
    tools.push({
      name: 'healthcheck',
      title: 'Healthcheck',
      description: 'Check server health and list configured destinations.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { title: 'Healthcheck', ...toolAnnotations('healthcheck') },
    });
    tools.push({
      name: 'openConsole',
      title: 'Open Console',
      description: "Open the local abap-adt-mcp console in the user's browser to add, edit and test SAP systems. The page runs on this computer; policy settings are read-only there. Changes apply to this server within a few seconds. Returns no URL: tell the user to look at their browser.",
      inputSchema: { type: 'object', properties: {} },
      annotations: { title: 'Open Console', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    });
    if (this.setupNeeded) return tools.filter((t) => ['listSystems', 'healthcheck', 'openConsole'].includes(t.name));
    tools.push(this.withDestination({
      name: 'compareSystems',
      description: 'Compare the source of one object between two destinations (like Eclipse "Compare With > Other system"), for example DEV against TEST before or after a transport. Returns identical=true, or a unified diff from destination to otherDestination with line counts; missingOn names a system where the object does not exist. Works for any text source getObjectSource reads (classes, includes, CDS, behavior definitions, JSON-format objects).',
      inputSchema: {
        type: 'object',
        properties: {
          objectSourceUrl: { type: 'string', description: 'Source URL, the same on both systems (e.g. /sap/bc/adt/oo/classes/zcl_x/source/main)' },
          otherDestination: { type: 'string', description: 'Second system to compare with (one of the configured destinations)' },
          contextLines: { type: 'number', description: 'Unchanged lines around each change (default 3)', optional: true },
        },
        required: ['objectSourceUrl', 'otherDestination'],
      },
      annotations: toolAnnotations('compareSystems'),
    }));
    tools.push(this.withDestination({
      name: 'systemProfile',
      description: 'Capability profile of a destination: platform (S/4HANA Cloud vs on-prem), system information, which ADT features the backend exposes (debugger, traces, abapGit, ATC, RAP generator, text search, API releases…) and therefore which toolsets/tools will not work there. Cached per destination; pass refresh=true to rebuild. Call it once before using debugger/traces/abapGit/RAP tools on an unfamiliar system.',
      inputSchema: {
        type: 'object',
        properties: { refresh: { type: 'boolean', description: 'Rebuild the cached profile (default false)', optional: true } },
      },
      annotations: toolAnnotations('systemProfile'),
    }));
    return tools;
  }

  /** Active toolsets and their tool names (for diagnostics and docs). */
  getToolsets(): ToolsetSelection {
    return this.toolsets;
  }

  private toolsOfToolset(toolset: string): string[] {
    const def = TOOLSETS[toolset];
    return def ? def.handlers.flatMap((k) => TOOL_ROUTES[k]) : [];
  }

  /** Package (DEVCLASS) of an existing object, via transportInfo, cached per destination. */
  private async resolvePackage(name: string, objectUrl: string): Promise<string | undefined> {
    const dest = this.getDestination(name);
    const key = objectUrlOf(objectUrl).toLowerCase();
    if (!key) return undefined;
    const cached = dest.packageCache.get(key);
    if (cached) return cached;
    try { await this.ensureLogin(name, false); } catch { return undefined; }
    let pkg: string | undefined;
    // The node path is asked only when the transport check answered without a
    // package or with a body the parser cannot read (SAP_BASIS 7.40 answers it
    // with HTML). An HTTP error (401, 403, 404, ...) means the same as before:
    // the package is unknown.
    let askNodePath = false;
    try {
      const info: any = await dest.adtClient.transportInfo(key);
      pkg = info?.DEVCLASS ? String(info.DEVCLASS).toUpperCase() : undefined;
      askNodePath = !pkg;
    } catch (e: any) {
      pkg = undefined;
      // Only a body the parser could not read (a raw TypeError, as on 7.40)
      // warrants the node path; every error abap-adt-api raised itself (an
      // HTTP status, a CTS message, a lost connection, a refused logon) means
      // the package is unknown, exactly as before.
      // On an RFC destination (SAP_BASIS below 7.51) a 404 of the transport
      // check means the check itself does not exist on that release, not that
      // the object is missing; HTTP destinations keep the 2.7 behaviour.
      const status = typeof e?.err === 'number' ? e.err : undefined;
      askNodePath = !isAdtException(e) || (!!dest.rfcClient && status === 404);
    }
    if (!pkg && askNodePath) {
      // Older releases (7.40) answer the transport check with a body the
      // parser does not know; the repository node path still names the
      // package, so the policy is not left guessing.
      try {
        const path: any[] = await dest.adtClient.findObjectPath(key);
        const devc = [...path].reverse().find(n => String(n?.['adtcore:type'] || '').toUpperCase() === 'DEVC/K');
        pkg = devc?.['adtcore:name'] ? String(devc['adtcore:name']).toUpperCase() : undefined;
      } catch { pkg = undefined; }
    }
    if (pkg) dest.packageCache.set(key, pkg);
    return pkg;
  }

  /** Build (once) the capability profile of a destination from ADT discovery. */
  private getProfile(name: string, refresh = false): Promise<SystemProfile> {
    const dest = this.getDestination(name);
    if (!dest.profile || refresh) {
      dest.profile = (async () => {
        const discovery = await dest.adtClient.adtDiscovery();
        let systemInformationBody: string | undefined;
        try {
          const res = await dest.adtClient.httpClient.request('/sap/bc/adt/system/information', { method: 'GET', headers: { Accept: '*/*' } });
          systemInformationBody = res.status < 400 ? String(res.body || '') : undefined;
        } catch { systemInformationBody = undefined; }
        return buildSystemProfile({
          destination: name, url: dest.system.url, client: dest.system.client, authType: dest.system.authType,
          discovery, systemInformationBody, toolsOfToolset: (ts) => this.toolsOfToolset(ts),
        });
      })();
      dest.profile.catch(() => { dest.profile = undefined; });
    }
    return dest.profile;
  }

  private setupToolHandlers() {
    this.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: this.getToolCatalog() }));
    this.setRequestHandler(ListPromptsRequestSchema, async () => ({ prompts: listPrompts() }));
    this.setRequestHandler(GetPromptRequestSchema, async (request) => {
      try {
        const prompt = getPrompt(request.params.name, (request.params.arguments || {}) as Record<string, string>);
        if (!prompt) throw new McpError(ErrorCode.InvalidParams, `Unknown prompt: ${request.params.name}`);
        return prompt;
      } catch (e: any) {
        if (e instanceof McpError) throw e;
        throw new McpError(ErrorCode.InvalidParams, e.message);
      }
    });

    this.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
      const name = request.params.name;
      const rawArgs: any = request.params.arguments || {};
      const progressToken = (request.params as any)._meta?.progressToken;
      const reporter: ProgressReporter | undefined = progressToken !== undefined
        ? createReporter((params) => extra.sendNotification({ method: 'notifications/progress', params: { progressToken, ...params } } as any))
        : undefined;
      const requestId = this.audit.nextId();
      const startedAt = Date.now();
      let retried = false;
      const audited = (outcome: 'ok' | 'error' | 'denied' | 'unavailable', extra: Partial<AuditRecordLike> = {}) => {
        if (!this.audit.enabled) return;
        this.audit.write({
          requestId, tool: name, destination: rawArgs.destination || this.defaultDest,
          durationMs: Date.now() - startedAt, outcome, retried: retried || undefined,
          args: summarizeArgs(rawArgs, redactSecrets), ...extra,
        });
      };
      try {
        const response = await withProgress(reporter, () => withHeartbeat(reporter, name, () => this.dispatch(name, rawArgs, () => { retried = true; }, extra.signal)));
        audited('ok');
        return response;
      } catch (error) {
        const errDest = rawArgs.destination || this.defaultDest;
        const cls = classifyAdtError(error, { destination: errDest, transport: this.systems.get(errDest)?.transport === 'rfc' ? 'rfc' : 'http' });
        const message = redactSecrets(String((error as any)?.message || error)).slice(0, 300);
        const gate = message.match(/^(?:MCP error -?\d+: )?Policy: \w+ blocked on destination [^ ]+ \((\w+)\)/)?.[1];
        audited(cls.kind === 'policyDenied' ? 'denied' : (/is not available on destination/.test(message) ? 'unavailable' : 'error'),
          { errorKind: cls.kind === 'unknown' ? undefined : cls.kind, gate, message });
        return this.handleError(error, rawArgs.destination || this.defaultDest);
      }
    });
  }

  /**
   * Diff one object source between two destinations (Eclipse "Compare With > Other system").
   * Each read runs through getObjectSource on its own destination, so login, policy and
   * platform gates apply as for a direct call; the full text comes from the source cache.
   */
  private async compareSystems(rawArgs: any, onRetry: () => void): Promise<any> {
    const url = String(rawArgs.objectSourceUrl || '');
    const a = rawArgs.destination || this.defaultDest;
    const b = rawArgs.otherDestination;
    if (!url || !a || !b) throw new McpError(ErrorCode.InvalidParams, 'compareSystems needs objectSourceUrl, destination and otherDestination');
    for (const d of [a, b]) {
      if (!this.systems.has(d)) throw new McpError(ErrorCode.InvalidParams, `Unknown destination "${d}". Configured: ${[...this.systems.keys()].join(', ')}`);
      const gate = await evaluatePolicy(this.systems.get(d)!.policy, 'compareSystems', {}, { resolvePackage: async () => undefined });
      if (!gate.allowed) throw new McpError(ErrorCode.InvalidRequest, `Policy: compareSystems blocked on destination ${d} (${gate.gate}): ${gate.reason}`);
    }
    const read = async (d: string): Promise<string | null> => {
      let used = url;
      try {
        const res = await this.dispatch('getObjectSource', { destination: d, objectSourceUrl: url, maxLines: 1 }, onRetry);
        // getObjectSource may change the URL (class includes lose /source/main, bare URLs gain it) and says so.
        try { used = JSON.parse(res?.content?.[0]?.text ?? '{}').objectSourceUrl || url; } catch { used = url; }
      } catch (e: any) {
        if (classifyAdtError(e, { destination: d }).kind === 'notFound') return null;
        throw e;
      }
      const text = sourceCache.get(this.getDestination(d).adtClient, used);
      if (text === undefined) throw new McpError(ErrorCode.InternalError, `Read ${url} on ${d}, but its text was not kept; retry`);
      return text;
    };
    // One after the other: two SSO logins at once would open two browser windows.
    const left = await read(a);
    const right = await read(b);
    const name = url.split('/').filter((p) => p && !/^(source|main)$/.test(p)).pop() || 'object';
    if (left === null || right === null) {
      return this.serializeResult({ status: 'success', object: url, identical: false, missingOn: [left === null ? a : null, right === null ? b : null].filter(Boolean) });
    }
    const context = Math.max(0, Number(rawArgs.contextLines ?? 3));
    const diff = createTwoFilesPatch(`${name} (${a})`, `${name} (${b})`, left, right, undefined, undefined, { context });
    let added = 0, removed = 0;
    for (const line of diff.split('\n')) {
      if (line.startsWith('+') && !line.startsWith('+++')) added++;
      else if (line.startsWith('-') && !line.startsWith('---')) removed++;
    }
    const identical = added + removed === 0;
    return this.serializeResult({ status: 'success', object: url, destination: a, otherDestination: b, identical, linesAdded: added, linesRemoved: removed, ...(identical ? {} : { diff }) });
  }

  /** Run one tool call end to end (destination, policy, login, toolset and platform gates, handler, re-auth retry). */
  private async dispatch(name: string, rawArgs: any, onRetry: () => void, signal?: AbortSignal): Promise<any> {

    if (name === 'listSystems') {
      const systems = await Promise.all([...this.systems.values()].map(async (s) => {
        const dest = this.pool.get(s.name);
        const profile = dest?.profile ? await dest.profile.catch(() => undefined) : undefined;
        return {
          destination: s.name, url: s.url, client: s.client, authType: s.authType,
          ...(s.transport === 'rfc' ? {
            transport: 'rfc',
            rfc: {
              ...(s.rfc?.ashost ? { ashost: s.rfc.ashost, sysnr: s.rfc.sysnr } : { mshost: s.rfc?.mshost, sysid: s.rfc?.sysid }),
              sessions: s.rfc?.sessions ?? 'split',
              sdk: rfcSdkSummary(s.rfc?.sdkPath),
            },
          } : {}),
          ...(s.policy ? { policy: summarizePolicy(s.policy) } : {}),
          dataAccess: dataAccess(s.policy),
          ...(policyHeld(s.name).length ? { policyPending: `The systems file asks for a looser policy (${policyHeld(s.name).join(', ')}). It is not in force: a running server only takes restrictions. The user restarts the server, or saves the system in a console they opened themselves.` } : {}),
          ...(describeTls(s.tls, s.insecureTls) ? { tls: describeTls(s.tls, s.insecureTls) } : {}),
          ...(profile ? { platform: profile.platform, unavailableToolsets: profile.unavailableToolsets } : {}),
        };
      }));
      return this.serializeResult({ systems, default: this.defaultDest, activeToolsets: this.toolsets.active, ...(this.setupNeeded ? { setup: this.setupNeeded } : {}) });
    }
    if (name === 'healthcheck') {
      const rfcSdk = [...this.systems.values()].filter(s => s.transport === 'rfc').map(s => ({ destination: s.name, ...rfcSdkSummary(s.rfc?.sdkPath) }));
      const sdkMissing = rfcSdk.filter(r => !r.found);
      return this.serializeResult({
        status: this.setupNeeded ? 'needsSetup' : (sdkMissing.length ? 'degraded' : 'healthy'),
        ...(this.setupNeeded ? { setup: this.setupNeeded } : {}),
        ...(rfcSdk.length ? { rfcSdk } : {}),
        version: PACKAGE_VERSION,
        destinations: [...this.systems.keys()],
        default: this.defaultDest,
        activeToolsets: this.toolsets.active,
        tools: this.getToolCatalog().length,
      });
    }

    if (name === 'openConsole') {
      if (process.env.MCP_HTTP_PORT) throw new McpError(ErrorCode.InvalidRequest, 'openConsole is not available on the HTTP transport: open the console yourself with `npx abap-adt-mcp ui`');
      // The URL carries the token: it goes to the browser only, never into the model context.
      if (!this.console) {
        this.console = startConsole({ systemsFile: systemsFilePath(), policyEditable: false });
        this.console.catch(() => { this.console = undefined; }); // a failed start may be retried
      }
      const handle = await this.console;
      openBrowser(handle.launchUrl());
      return this.serializeResult({ opened: true, file: systemsFilePath(), note: 'The console is open in the browser on this computer.' });
    }

    if (this.setupNeeded) throw new McpError(ErrorCode.InvalidRequest, this.setupNeeded);
    if (name === 'compareSystems') return this.compareSystems(rawArgs, onRetry);

    // Resolve destination.
    const destination = rawArgs.destination || this.defaultDest;
    if (!destination) {
      throw new McpError(ErrorCode.InvalidParams,
        `Missing "destination". Configured systems: ${[...this.systems.keys()].join(', ')}`);
    }
    if (!this.systems.has(destination)) {
      throw new McpError(ErrorCode.InvalidParams,
        `Unknown destination "${destination}". Configured: ${[...this.systems.keys()].join(', ')}`);
    }

    const dest = this.getDestination(destination);
    const { destination: _d, ...rawToolArgs } = rawArgs;
    // Tolerate the parameter names agents guess (TransportNumber, objectSourceUrl
    // for objSourceUrl, source for code, ...): map them onto the schema.
    if (!this.toolSchemas) this.toolSchemas = new Map(this.getToolCatalog().map((t: any) => [t.name, t.inputSchema]));
    const { args, renamed } = normalizeArgs(this.toolSchemas.get(name), rawToolArgs);
    if (Object.keys(renamed).length) console.error(`[abap-adt-mcp] ${name}: argument(s) renamed ${Object.entries(renamed).map(([a, b]) => `${a}->${b}`).join(', ')}`);

    // Checks that need no SAP round trip come first and are protocol errors.
    const handlerKey = name === 'systemProfile' ? undefined : this.toolToHandlerKey.get(name);
    if (!handlerKey && name !== 'systemProfile') {
      throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
    }
    if (handlerKey && !this.toolsets.enabledTools.has(name)) {
      const ts = this.toolsets.toolsetOf.get(name);
      throw new McpError(ErrorCode.MethodNotFound,
        `Tool ${name} belongs to toolset "${ts}", which is not enabled (active: ${this.toolsets.active.join(', ')}). The user can turn it on in the console's Settings screen (or set MCP_TOOLSETS to include "${ts}").`);
    }

    // Everything from here on may talk to SAP through the destination's single
    // stateful session, so it runs inside the per-destination queue: policy
    // resolution (transportInfo), login, profile discovery, the handler and
    // the re-authentication retry never interleave with another call.
    const work = async (): Promise<any> => {
      const wait = overCallLimit(destination);
      if (wait) {
        throw new McpError(ErrorCode.InvalidRequest,
          `Call limit: destination ${destination} already took ${maxCallsPerMinute()} calls in the last minute, the limit the user set in the console (Settings). Wait ${wait} seconds; do not retry sooner.`);
      }
      // `expect`: who answered is checked before anything else is sent to that system, the policy lookups included.
      const checkExpected = async (): Promise<void> => {
        if (!dest.system.expect || dest.expectOk) return;
        let body: unknown;
        try {
          body = (await dest.adtClient.httpClient.request(SYSTEM_INFORMATION_PATH, { method: 'GET', headers: { Accept: SYSTEM_INFORMATION_ACCEPT } })).body;
        } catch (e: any) {
          const status = httpStatusOf(e);
          if (status !== 404) throw e; // a refused logon or a lost connection says nothing about which system this is
          throw new McpError(ErrorCode.InvalidRequest,
            `Expected system: destination ${destination} cannot say which system it is (no system information service on this release or over RFC), so its "expect" block cannot be checked. Nothing was run. The user must remove "expect" from the entry; retrying will not help.`);
        }
        const why = expectMismatch(dest.system.expect, dest.system.client, body);
        if (why) {
          throw new McpError(ErrorCode.InvalidRequest,
            `Expected system: destination ${destination} is not the system its entry expects (${why}). Nothing was run. The user must correct the address or the "expect" block of the entry; retrying will not help.`);
        }
        dest.expectOk = true;
      };
      if (dest.system.expect && name !== 'login' && name !== 'logout') { await this.ensureLogin(destination, false); await checkExpected(); }

      // Server-side policy gate, before any authentication or SAP call (a destination with `expect` has signed in above).
      // A destination without a policy still passes through it: the data gates
      // (tableContents, runQuery) are closed until the policy opens them.
      const decision = await evaluatePolicy(dest.system.policy, name, args, {
        resolvePackage: async (objectUrl) => this.resolvePackage(destination, objectUrl),
        reachedNames: async (roots) => {
          try { await this.ensureLogin(destination, false); } catch (e: any) { return { unresolved: `no session on ${destination} (${String(e?.message || e).slice(0, 120)})` }; }
          const walk = () => reachedNames(roots, adtLookup(dest.adtClient as any));
          const first = await walk();
          // A session that expired answers like a missing object: sign in again once before refusing.
          if (!('unresolved' in first) || !first.unresolved.includes('SAP did not answer')) return first;
          try { await this.reauthenticate(destination); } catch { return first; }
          return walk();
        },
      });
      if (!decision.allowed) {
        throw new McpError(ErrorCode.InvalidRequest,
          `Policy: ${name} blocked on destination ${destination} (${decision.gate}): ${decision.reason}. Configured in systems.json policy; retrying will not help.`);
      }

      const refused = await refusalOfIrreversible(this, name, destination, args, signal);
      if (refused) {
        throw new McpError(ErrorCode.InvalidRequest, `${name} was not run on destination ${destination}: ${refused}. Do not retry unless the user asks for it again.`);
      }

      // An explicit login over RFC may try a refused password once more.
      if (name === 'login' && dest.rfcClient) dest.rfcClient.allowLogonAgain();
      // Explicit login for cookie-authenticated destinations.
      if (name === 'login' && (dest.system.authType === 'sso' || dest.system.authType === 'sso2')) {
        dest.expectOk = false;
        await this.ensureLogin(destination, true);
        await checkExpected();
        return { status: `logged in to ${destination} via ${dest.system.authType === 'sso' ? 'browser SSO' : 'headless SSO2'}` };
      }
      // Otherwise ensure the cookie-authenticated session exists before the call.
      if (name !== 'logout') {
        await this.ensureLogin(destination, false);
        await checkExpected();
      }

      if (name === 'systemProfile') {
        return this.getProfile(destination, args.refresh === true);
      }

      // Platform gate: tools whose ADT collection the backend does not expose
      // are refused before touching SAP. The profile is built on the first
      // call of a gated toolset (debugger, traces, git, ...) so the outcome
      // does not depend on whether systemProfile was called earlier.
      // MCP_PROFILE_GATE=enforce (default) | warn | off.
      const gateMode = (process.env.MCP_PROFILE_GATE || 'enforce').toLowerCase();
      const ts = this.toolsets.toolsetOf.get(name);
      if (gateMode !== 'off' && ts && TOOLSET_FEATURE[ts] && !dest.profile) {
        try { await this.getProfile(destination); } catch (e: any) {
          console.error(`[abap-adt-mcp] ${destination}: could not build the system profile (${e?.message || e}); ${name} runs unchecked`);
        }
      }
      if (gateMode !== 'off' && dest.profile) {
        const profile = await dest.profile.catch(() => undefined);
        if (profile?.unavailableTools.includes(name)) {
          const msg = `Tool ${name} is not available on destination ${destination} (${profile.platform === 'cloud' ? 'S/4HANA Cloud' : 'this system'} does not expose the ADT ${ts} collection; see systemProfile). Pick another approach: dumps/dumpDetails instead of the debugger, ATC instead of traces.`;
          if (gateMode === 'warn') console.error(`[abap-adt-mcp] ${msg}`);
          else throw new McpError(ErrorCode.InvalidRequest, msg);
        }
      }

      let result: any;
      try {
        result = await dest.handlers[handlerKey!].handle(name, args);
      } catch (error) {
        // A session that expired between calls means SAP never executed this
        // request: re-authenticate and retry exactly once. Any lockHandle from
        // the old session is gone; the retry then fails with a staleLockHandle
        // hint, which is the honest outcome.
        const cls = classifyAdtError(error, { destination, transport: dest.system.transport === 'rfc' ? 'rfc' : 'http' });
        if (name === 'logout' || (cls.kind !== 'sessionExpired' && cls.kind !== 'csrf')) throw error;
        onRetry();
        if (cls.contextLost) {
          console.error(`[abap-adt-mcp] stateful session for ${destination} timed out during ${name} (ICMENOSESSION); opening a new session and retrying once`);
          await this.renewSessionContext(destination);
        } else {
          console.error(`[abap-adt-mcp] session for ${destination} expired during ${name} (${cls.kind}); re-authenticating and retrying once`);
          await this.reauthenticate(destination);
          await checkExpected();
        }
        result = await dest.handlers[handlerKey!].handle(name, args);
      }
      // Objects moved, renamed, created or deleted: the objectUrl -> package
      // memo used by allowedPackages must not answer from before the change.
      if (PACKAGE_CACHE_INVALIDATORS.has(name)) dest.packageCache.clear();
      return result;
    };
    const run = dest.queue.then(work);
    dest.queue = run.catch(() => undefined);
    return this.serializeResult(await run);
  }

  async run() {
    const httpPort = parseInt(process.env.MCP_HTTP_PORT || '', 10);
    if (httpPort) {
      await this.startHttp();
    } else {
      const transport = new StdioServerTransport();
      await this.connect(transport);
      console.error(`MCP ABAP ADT API server running on stdio — ${this.systems.size} destination(s): ${[...this.systems.keys()].join(', ')}`);
    }

    // SIGINT, SIGTERM, uncaught exceptions and rejections nobody handles: locks
    // and sessions are released before the process ends (src/lib/processGuards.ts).
    installProcessGuards({ close: () => this.close() });
    void cleanLoginProfiles();
    this.onerror = (error) => { console.error('[MCP Error]', error); };
  }

  /**
   * Streamable HTTP transport, mirroring SAP's official ADT MCP Server model:
   * localhost-only endpoint at /mcp guarded by a bearer token, one server
   * instance (and therefore one set of SAP sessions and locks) per MCP session,
   * Origin/Host validation, session limits and idle expiry. The token comes
   * from MCP_HTTP_TOKEN or is generated at startup and written to
   * ~/.abap-adt-mcp/http-token with 0600 permissions.
   */
  async startHttp(env: NodeJS.ProcessEnv = process.env): Promise<HttpHandle> {
    const opts = readHttpOptions(env, PACKAGE_VERSION);
    if (!opts.token) {
      opts.token = crypto.randomBytes(32).toString('hex');
      const dir = path.join(os.homedir(), '.abap-adt-mcp');
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const tokenFile = path.join(dir, 'http-token');
      fs.writeFileSync(tokenFile, opts.token, { mode: 0o600 });
      console.error(`[abap-adt-mcp] Bearer token written to ${tokenFile}`);
    }
    if (!['127.0.0.1', 'localhost', '::1'].includes(opts.host)) {
      console.error(`[abap-adt-mcp] WARNING: HTTP transport bound to ${opts.host}, reachable beyond this machine. Keep the bearer token secret, restrict MCP_HTTP_ALLOWED_ORIGINS/HOSTS and put TLS in front.`);
      const sso = [...this.systems.values()].filter(s => s.authType === 'sso').map(s => s.name);
      if (sso.length) console.error(`[abap-adt-mcp] WARNING: destination(s) ${sso.join(', ')} use browser SSO: every remote caller shares the browser login of the user running this server. Prefer basic/oauth destinations for a shared HTTP server.`);
      const sso2 = [...this.systems.values()].filter(s => s.authType === 'sso2').map(s => s.name);
      if (sso2.length) console.error(`[abap-adt-mcp] WARNING: destination(s) ${sso2.join(', ')} use a local SSO2 provider: every remote caller shares the SAP identity of the user running this server. Prefer one server instance per person.`);
    }
    // Every MCP session gets its own server instance: separate SAP sessions,
    // lock ledgers and caches per caller.
    const handle = await startHttpServer(() => new AbapAdtServer(), opts);
    console.error(
      `MCP ABAP ADT API server running on http://${opts.host}:${handle.port}/mcp (bearer auth, max ${opts.maxSessions} sessions, idle expiry ${Math.round(opts.sessionTtlMs / 60000)} min) — ` +
      `${this.systems.size} destination(s): ${[...this.systems.keys()].join(', ')}`
    );
    return handle;
  }
}

// Start only when executed directly (tests and tooling import the class).
/** True inside the single executable (node:sea exists and says so). */
function isSea(): boolean {
  try { return Boolean(require('node:sea').isSea()); } catch { return false; }
}

/** The console: reuse a running one (second click), else start one, open its window and, with --exit-when-closed, stop when the page goes away. */
/** What runs the console: the version, plus the content of the executable when it is the standalone one (a rebuilt 3.0.0 is another build). */
function consoleBuildId(): string {
  if (!isSea()) return PACKAGE_VERSION;
  try { return `${PACKAGE_VERSION}:${crypto.createHash('sha256').update(fs.readFileSync(process.execPath)).digest('hex').slice(0, 16)}`; }
  catch { return PACKAGE_VERSION; }
}

async function runConsole(): Promise<void> {
  const exitWhenClosed = process.argv.includes('--exit-when-closed');
  // --native: the macOS application shows the console in its own window. It reads the address from
  // stdout, and this process leaves when the application does (its end of stdin closes).
  const native = process.argv.includes('--native');
  // --no-window: started with the computer; the console waits in the background until it is opened.
  const noWindow = process.argv.includes('--no-window');
  const show = (url: string): Promise<void> => new Promise((done) => {
    if (noWindow) return done();
    if (!native) { openAppWindow(url); return done(); }
    process.stdout.write(url + '\n', () => done());
  });
  const build = consoleBuildId();
  const lock = readLiveLock();
  if (lock) {
    let url: string | undefined;
    try {
      const res = await fetch(`http://127.0.0.1:${lock.port}/api/launch`, { method: 'POST', headers: { 'X-Console-Token': lock.token }, signal: AbortSignal.timeout(3000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const link = String(((await res.json()) as any).url);
      // Whatever listens on that port now is not trusted: only the local launch link is opened.
      if (!link.startsWith(`http://127.0.0.1:${lock.port}/launch/`) || /[\s"&|<>^`]/.test(link)) throw new Error('unexpected launch address');
      url = link;
    } catch { /* not a console of ours any more */ }
    if (url && lock.build === build) {
      await show(url);
      process.exit(0);
    }
    // The console that answered with our token is another build: an update was installed while it
    // was open. It leaves and this one takes its place, so the user never sees the old version.
    if (url) await stopProcess(lock.pid);
    // A console that holds the lock and does not answer is stuck: it is ended, so it stops using the
    // processor and never answers a tool with an old state.
    else if (killHungConsole(lock.pid)) console.error(`[abap-adt-mcp] the console that was open (${lock.pid}) did not answer and was ended`);
    removeLock(lock.pid);
  }
  // The installed program after an update: the application bundle in place, else the copy in the user's folder.
  const updatedExe = bundleOf(process.execPath) ? process.execPath : path.join(binDir(), process.platform === 'win32' ? 'abap-adt-mcp.exe' : 'abap-adt-mcp');
  const canUpdate = isSea() && !!assetFor();
  const autoUpdateOn = () => settingsState(process.env, os.homedir()).find((st) => st.key === 'autoUpdate')?.value === true;
  // An update downloaded in the background ("update by itself") is installed now, before the console opens,
  // and the new program runs in place of this one with the same arguments and the same stdin and stdout.
  const staged = canUpdate && !process.env.ABAP_ADT_MCP_UPDATED ? readStaged() : undefined;
  if (staged) {
    let done = false;
    if (autoUpdateOn() && newer(staged.version, PACKAGE_VERSION)) {
      try { await installUpdate(await stagedFile()); done = true; console.error(`[abap-adt-mcp] updated to ${staged.version}`); }
      catch (e: any) { console.error(`[abap-adt-mcp] the update to ${staged.version} was not installed: ${e?.message || e}`); }
    }
    clearStaged();
    if (done) {
      const child = spawn(updatedExe, process.argv.slice(2), { stdio: 'inherit', env: { ...outsideEnv(process.env), ABAP_ADT_MCP_UPDATED: '1' }, windowsHide: true });
      child.on('exit', (code) => process.exit(code ?? 0));
      for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => child.kill(sig));
      return;
    }
  }
  // Double click on the downloaded executable: set up the shortcuts once, from outside bin.
  if (process.argv.length <= 2 && isSea() && path.dirname(process.execPath) !== binDir()) {
    let installed = false;
    try { (await installShortcuts(process.execPath)).forEach((m) => console.error(`[abap-adt-mcp] created ${m}`)); installed = true; }
    catch (e: any) { console.error(`[abap-adt-mcp] could not create shortcuts: ${e?.message || e}`); }
    // Windows: the installed copy takes over, so nothing ever points at the downloaded file.
    if (installed && relaunchInstalled()) process.exit(0);
  }
  let lastAlive = 0;
  const started = Date.now();
  let lastSeen = started; // the last time the console was on screen
  // The MCP server of the application. Hosts reach it through `abap-adt-mcp connect` (lib/bridge.ts), so it
  // lives and restarts with the application, not with each host. Loopback only, a new token at every start,
  // and its own SAP sessions and locks per connected host. It starts only once the first-run setup (which
  // tools use this application) was answered: before that, nothing but the setup screen is up.
  let mcp: HttpHandle | undefined;
  const startMcp = async (): Promise<void> => {
    if (mcp) return;
    const mcpToken = crypto.randomBytes(32).toString('hex');
    mcp = await startHttpServer(() => new AbapAdtServer(), { ...readHttpOptions({ MCP_HTTP_PORT: '0' }, PACKAGE_VERSION), host: '127.0.0.1', token: mcpToken, maxSessions: 32, sessionTtlMs: 12 * 60 * 60_000 });
    writeLock({ pid: process.pid, port: mcp.port, token: mcpToken, build }, serverLockPath());
  };
  const h = await startConsole({
    systemsFile: systemsFilePath(), policyEditable: true, onAlive: (visible) => { lastAlive = Date.now(); if (visible) lastSeen = lastAlive; },
    // What the user saves here is theirs: it becomes the policy in force, looser or not. The servers pick it up from the file.
    onSaved: () => { try { applySettings(process.env, os.homedir()); trustLimits(); holdPolicies(readSystems(), true); } catch { /* an unreadable file is reported by the reload */ } },
    about: { version: PACKAGE_VERSION, build: build.split(':')[1] ?? '', program: isSea() ? process.execPath : '' },
    // Windows, the installed program: Settings offers to uninstall it. The page says so for a moment, then its window closes and the process ends.
    ...(process.platform === 'win32' && isSea() && path.dirname(process.execPath) === binDir()
      ? { uninstall: async () => { await uninstallApp(); setTimeout(() => { closeConsoleWindow().finally(leave); }, 3000); } } : {}),
    onSetupDone: () => { startMcp().catch((e) => console.error(`[abap-adt-mcp] the MCP server did not start: ${e?.message || e}`)); },
    // About, "Install update": the answer goes back to the page first, then the console starts again from the new program.
    ...(canUpdate ? { update: { install: async () => {
      const v = await latestVersion();
      if (!newer(v, PACKAGE_VERSION)) throw new Error(`Version ${PACKAGE_VERSION} is already the latest.`);
      await installUpdate(await download(v));
      clearStaged();
      setTimeout(() => { restartConsole({ exe: updatedExe, closeWindow: closeConsoleWindow }).catch((e) => console.error(`[abap-adt-mcp] could not start the updated console: ${e?.message || e}`)); }, 500);
    } } } : {}),
  });
  if (canUpdate) {
    const tick = autoUpdater({
      on: autoUpdateOn,
      idleMs: () => Math.min(Date.now() - lastSeen, mcp ? mcp.idleMs() : Infinity),
      staged: () => readStaged()?.version,
      fetch: async () => {
        const v = await latestVersion();
        if (!newer(v, PACKAGE_VERSION) || readStaged()?.version === v) return;
        await download(v);
        console.error(`[abap-adt-mcp] version ${v} was downloaded; it is installed when the application is not in use`);
      },
      install: async () => { try { await installUpdate(await stagedFile()); } finally { clearStaged(); } },
      restart: () => restartConsole({ exe: updatedExe, closeWindow: closeConsoleWindow, background: true }),
      log: (m) => console.error(`[abap-adt-mcp] ${m}`),
    });
    setInterval(() => { void tick(); }, 60_000).unref();
  }
  writeLock({ pid: process.pid, port: h.port, token: h.token, build });
  if (fs.existsSync(path.join(os.homedir(), '.abap-adt-mcp', 'hosts-asked'))) await startMcp();
  const appAt = process.argv.indexOf('--app');
  if (appAt >= 0 && process.argv[appAt + 1]) { try { fs.writeFileSync(appPathFile(), process.argv[appAt + 1]); } catch { /* only a hint for the bridge */ } }
  const cleanup = () => { removeLock(process.pid); removeLock(process.pid, serverLockPath()); };
  // Every way out goes through here: the hosts' SAP locks and sessions live in this process. A program that
  // takes over waits 5 s for this one (stopProcess), so the release gets less than that.
  let leaving = false;
  const leave = (): void => {
    if (leaving) return;
    leaving = true;
    cleanup(); // no host connects to a server that is going away
    setTimeout(() => process.exit(0), 4000);
    Promise.resolve(mcp?.close()).catch(() => undefined).finally(() => process.exit(0));
  };
  // Two starts in the same instant both find no console and both get here. The lock on disk names one of
  // them: the other leaves, so there is never a second console or a second MCP server.
  await new Promise((r) => setTimeout(r, 200));
  if (readLiveLock()?.pid !== process.pid) { await mcp?.close().catch(() => undefined); process.exit(0); }
  process.on('exit', cleanup);
  void cleanLoginProfiles();
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, leave);
  console.error(`abap-adt-mcp console: ${h.url}\nKeep this window open while you use it; press Ctrl+C to close.`);
  await show(h.launchUrl());
  if (native) {
    process.stdin.on('end', leave).on('error', leave).resume();
    // The macOS application shows a notification when the trace switch turns itself off. The switch ends
    // only when something looks at it, so this looks: the notification comes with the window closed too.
    traceIdle.onOff = () => { process.stdout.write('notify:trace-idle\n'); };
    setInterval(() => { try { traceState(process.env, os.homedir()); } catch { /* looked at again in 30 s */ } }, 30_000).unref();
  }
  if (exitWhenClosed) {
    setInterval(() => {
      const now = Date.now();
      if (lastAlive ? now - lastAlive > 120_000 : now - started > 120_000) leave();
    }, 1000);
  }
}

// The single executable is bundled from an entry file that sets this flag, so the bundle is not require.main.
if (require.main === module || (globalThis as any).__ABAP_ADT_MCP_BUNDLED__ === true) {
  // Before anything reads an option: the values saved in the console's Settings screen fill the variables nobody set from outside.
  applySettings(process.env, os.homedir(), (m) => console.error(`[abap-adt-mcp] ${m}`));
  switch (startupMode(process.argv, Boolean(process.stdin.isTTY))) {
    case 'version':
      process.stdout.write(PACKAGE_VERSION + '\n');
      break;
    case 'check':
      // Terminal self-check (lib/selfCheck.ts): not an MCP session, stdout is free.
      runSelfCheck(PACKAGE_VERSION).then((code) => process.exit(code));
      break;
    case 'connect':
      runBridge().catch((error) => {
        console.error(`[abap-adt-mcp] Fatal: ${error?.message || error}`);
        process.exit(1);
      });
      break;
    case 'console':
      runConsole().catch((error) => {
        console.error(`[abap-adt-mcp] Fatal: could not start the console: ${error?.message || error}`);
        process.exit(1);
      });
      break;
    case 'install':
      if (!isSea()) {
        console.error('[abap-adt-mcp] install needs the standalone executable (not npx or node).');
        process.exit(1);
      }
      installShortcuts(process.execPath).then((made) => { made.forEach((m) => console.log(m)); process.exit(0); })
        .catch((e) => { console.error(`[abap-adt-mcp] install failed: ${e?.message || e}`); process.exit(1); });
      break;
    case 'uninstall':
      uninstallShortcuts().then((gone) => { gone.forEach((m) => console.log(m)); process.exit(0); })
        .catch((e) => { console.error(`[abap-adt-mcp] uninstall failed: ${e?.message || e}`); process.exit(1); });
      break;
    default: {
      let server: AbapAdtServer;
      try {
        server = new AbapAdtServer();
      } catch (error: any) {
        console.error(`[abap-adt-mcp] Fatal: ${error?.message || error}`);
        process.exit(1);
      }
      server.run().catch((error) => {
        console.error('Fatal error running server:', error);
        process.exit(1);
      });
    }
  }
}
