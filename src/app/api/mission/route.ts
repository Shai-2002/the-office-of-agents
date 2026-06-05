import { runMission } from '@/server/orchestrator';

export const maxDuration = 300;
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let mission = '';
  let drill = false;
  try {
    const body = await request.json();
    mission = typeof body?.mission === 'string' ? body.mission.trim() : '';
    drill = body?.drill === true;
  } catch {
    mission = '';
  }
  // Drill mode runs a scripted (but fully real) short mission to demo the
  // watchdog gate; it does not need a user mission string.
  if (!drill && !mission) {
    return new Response(JSON.stringify({ error: 'mission is required' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  // Mission is untrusted user data: bound its size before it ever reaches
  // a prompt. It is only ever interpolated as data into user prompts, never
  // into a system instruction.
  if (!drill && mission.length >= 2000) {
    return new Response(
      JSON.stringify({ error: 'mission must be under 2000 characters' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } },
    );
  }

  const encoder = new TextEncoder();
  const signal = request.signal;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const safeClose = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      const send = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          safeClose();
        }
      };

      const heartbeat = setInterval(() => send(': ping\n\n'), 15000);

      const onAbort = () => safeClose();
      signal?.addEventListener('abort', onAbort);

      try {
        for await (const e of runMission(mission, drill)) {
          if (closed || signal?.aborted) break;
          // Wire payload must be contract-exact: strip the internal-only
          // __taskId bookkeeping field that the orchestrator attaches to
          // tool_call events for ground-truth counting.
          const { __taskId, ...wire } = e as any;
          send('data: ' + JSON.stringify(wire) + '\n\n');
        }
      } catch (err: any) {
        send(
          'data: ' +
            JSON.stringify({
              seq: -1,
              t: Date.now(),
              type: 'mission_ended',
              status: 'error',
              reason: String(err?.message ?? err ?? 'stream error'),
            }) +
            '\n\n',
        );
      } finally {
        signal?.removeEventListener('abort', onAbort);
        safeClose();
      }
    },
    cancel() {
      /* client disconnected; loop guarded by signal.aborted */
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
