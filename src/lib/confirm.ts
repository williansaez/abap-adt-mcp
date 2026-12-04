/**
 * Asks the person, through the application's own dialog (MCP elicitation),
 * before a call that SAP cannot undo. An application that does not declare
 * elicitation keeps its own approval prompt (the tools carry destructiveHint)
 * and the call goes on as before.
 */
// Tool -> the one argument that names what is destroyed. Only that value is shown: the rest of the arguments is the model's text.
const TARGET: Record<string, string> = { deleteObject: 'objectUrl', transportRelease: 'transportNumber', transportDelete: 'transportNumber' };

type Asker = {
  getClientCapabilities(): { elicitation?: unknown } | undefined;
  elicitInput(params: any, options?: any): Promise<{ action: string }>;
};

/** Undefined when the call may go on; otherwise why it may not. `signal`: the request was cancelled, the answer no longer counts. */
export async function refusalOfIrreversible(server: Asker, name: string, destination: string, args: any, signal?: AbortSignal): Promise<string | undefined> {
  const key = TARGET[name];
  if (!key || !server.getClientCapabilities()?.elicitation) return undefined;
  const target = String(args?.[key] ?? '').replace(/[\x00-\x1f]+/g, ' ').slice(0, 200);
  try {
    const answer = await server.elicitInput({
      mode: 'form',
      message: `Run ${name} on ${destination}? SAP cannot undo it.\n${key}: ${target}`,
      requestedSchema: { type: 'object', properties: {} },
    }, { timeout: 3 * 60_000, signal }); // the destination's other calls wait meanwhile
    if (signal?.aborted) return 'the request was cancelled before the answer';
    return answer.action === 'accept' ? undefined : 'the user did not confirm it';
  } catch (e: any) {
    return `the confirmation dialog did not answer (${String(e?.message || e).slice(0, 120)})`;
  }
}
