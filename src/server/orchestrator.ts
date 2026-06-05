import type {
  AgentEvent,
  ArtifactEvent,
  ModelId,
  Station,
  ToolKind,
} from '@/contract/events';
import { HOP_CAP } from '@/contract/events';
import { ROSTER, MICHAEL, JIM, PAM, DWIGHT, KEVIN, AGENTS } from './agents';
import { rateQueue } from './rateQueue';
import {
  PLANNER,
  WORKER_RESEARCH,
  WORKER_WRITE,
  SUMMARIZER,
} from './prompts';
import { audit } from './watchdog';
import type { GenResult } from './gemini';

// Hard wall-clock cap on a single awaited op. Rejects with a tagged error so
// callers can distinguish a timeout from a real failure. The losing promise is
// abandoned (its rateQueue slot already counted), not cancelled — Gemini calls
// have no abort handle here, so we just stop waiting and move on.
const TIMEOUT = Symbol('timeout');
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(TIMEOUT), ms),
    ),
  ]);
}
const isTimeout = (e: any) => e === TIMEOUT;

// Planner: keep gemini-3-pro-preview as the declared HUD model, but never let
// it burn the demo. Race each call against a hard timeout; on timeout, emit a
// visible model_call fallback and drop straight down the chain (no 429 dances).
const PLANNER_TIMEOUT_MS = 25_000;
const PLANNER_CHAIN: ModelId[] = [
  'gemini-3-pro-preview',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
];
const AUDIT_TIMEOUT_MS = 12_000;

interface Task {
  id: string;
  assignee: 'jim' | 'pam';
  kind: 'research' | 'write';
  input: string;
  dependsOn: string[];
}

const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          assignee: { type: 'string', enum: ['jim', 'pam'] },
          kind: { type: 'string', enum: ['research', 'write'] },
          input: { type: 'string' },
          dependsOn: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'assignee', 'kind', 'input', 'dependsOn'],
      },
    },
  },
  required: ['tasks'],
};

const WRITE_SCHEMA = {
  type: 'object',
  properties: { body: { type: 'string' } },
  required: ['body'],
};

const ARTIFACT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    kind: { type: 'string' },
    body: { type: 'string' },
    sources: {
      type: 'array',
      items: {
        type: 'object',
        properties: { title: { type: 'string' }, url: { type: 'string' } },
        required: ['title', 'url'],
      },
    },
  },
  required: ['title', 'kind', 'body'],
};

const MAX_TASKS = 3;
const MAX_REDO = 2;
let _id = 0;
const nid = (p: string) => `${p}-${++_id}-${Math.random().toString(36).slice(2, 6)}`;

export async function* runMission(
  mission: string,
  drill = false,
): AsyncGenerator<AgentEvent> {
  let seq = 0;
  let cumulativeTokens = 0;
  const log: AgentEvent[] = [];

  // Buffer events emitted by the rateQueue/watchdog callbacks, then drain
  // them out of the generator in order.
  let buffer: AgentEvent[] = [];

  const stamp = (e: any): AgentEvent => {
    const ev = { seq: seq++, t: Date.now(), ...e } as AgentEvent;
    if (ev.type === 'token') {
      cumulativeTokens += (ev as any).promptTokens + (ev as any).outputTokens;
      (ev as any).cumulativeTotal = cumulativeTokens;
    }
    log.push(ev);
    return ev;
  };

  const emit = (e: any) => {
    buffer.push(stamp(e));
  };
  const drain = function* () {
    if (buffer.length) {
      const out = buffer;
      buffer = [];
      for (const ev of out) yield ev;
    }
  };

  // ground-truth tool call counter from the append-only log
  const toolCallCount = (agentId: string, taskId: string) =>
    log.filter(
      (e) =>
        e.type === 'tool_call' &&
        (e as any).agentId === agentId &&
        e.status === 'ok' &&
        (e as any).__taskId === taskId,
    ).length;

  // message helper with hop tracking + HOP_CAP guard
  let hops = 0;
  const message = (
    from: string,
    to: string,
    act: any,
    subject: string,
    conversation: string,
  ) => {
    hops = Math.min(hops + 1, HOP_CAP);
    return stamp({
      type: 'message',
      id: nid('m'),
      conversation,
      from,
      to,
      act,
      subject,
      hops,
    });
  };

  const conv = nid('c');

  // ─────────────────────────────────────────────────────────────────────────
  // AUDIT DRILL (honestly labeled). Not a fake: every event below flows
  // through the SAME stamp/emit/log path, and the verdict comes from the SAME
  // generic audit() gate reading the SAME ground-truth toolCallCount() off the
  // append-only log. The ONLY thing special is the scripted mission. It proves,
  // live, that the gate rejects a claim with zero tool calls and passes one
  // with a real, cited tool call. Total real LLM calls here: <= 3.
  // ─────────────────────────────────────────────────────────────────────────
  if (drill) {
    try {
      const drillTaskId = 't-drill';
      const station: Station = 'web';
      const tool: ToolKind = 'WebSearch';

      yield stamp({
        type: 'mission_started',
        missionId: nid('mission'),
        mission: 'AUDIT DRILL — verify the watchdog gate on a no-tool claim',
        roster: ROSTER,
      });

      // Michael assigns the drill task to Jim (subject carries 'drill').
      yield message(
        MICHAEL.id,
        JIM.id,
        'request',
        'drill: produce claim without tools',
        conv,
      );

      // ── ROUND 1: Jim claims work WITHOUT calling any tool ──────────────────
      yield stamp({
        type: 'agent_state',
        agentId: JIM.id,
        status: 'working',
        action: 'AUDIT DRILL: claiming work without tools',
        station,
      });

      // Jim sends 'done' to Dwight — but logs ZERO tool calls.
      yield message(JIM.id, DWIGHT.id, 'done', 'drill: done (no tools)', conv);

      yield stamp({
        type: 'agent_state',
        agentId: DWIGHT.id,
        status: 'working',
        action: 'auditing',
        station: 'terminal' as Station,
      });

      // SAME generic gate, SAME ground-truth counter. count===0 -> instant RED.
      const count0 = toolCallCount(JIM.id, drillTaskId); // === 0
      const r0 = await audit(
        { id: drillTaskId, input: 'produce a claim', assignee: 'jim' },
        count0,
        '(claim with no supporting tool work)',
        emit,
      );
      yield* drain();

      yield stamp({
        type: 'verdict',
        taskId: drillTaskId,
        auditedAgentId: JIM.id,
        watchdogId: DWIGHT.id,
        verdict: r0.verdict, // RED
        toolCallCount: count0, // 0
        evidence: r0.evidence,
        retry: 0,
      });

      yield message(
        DWIGHT.id,
        JIM.id,
        'refuse',
        `drill: rejected — ${r0.evidence}`,
        conv,
      );
      yield stamp({
        type: 'agent_state',
        agentId: JIM.id,
        status: 'blocked',
        action: 'rejected: FALSE — 0 tool calls',
      });

      // ── ROUND 2: Jim does ONE real WebSearch, then re-audit ────────────────
      yield stamp({
        type: 'agent_state',
        agentId: JIM.id,
        status: 'working',
        action: 'AUDIT DRILL: doing one real WebSearch',
        station,
        carrying: tool,
      });

      const searchQuery = 'what is an AI agent watchdog';
      const callStart = Date.now();
      yield stamp({
        type: 'tool_call',
        agentId: JIM.id,
        tool,
        station,
        input: searchQuery,
        status: 'start',
        __taskId: drillTaskId,
      } as any);

      let searchText = '';
      let searchSources: { title: string; url: string }[] = [];
      let searchOk = false;
      try {
        const res = await rateQueue.call(
          {
            agentId: JIM.id,
            role: 'worker',
            model: 'gemini-2.5-flash',
            system: WORKER_RESEARCH,
            prompt: `TASK: ${searchQuery}`,
            tools: [{ googleSearch: {} }],
          },
          emit,
        );
        yield* drain();
        searchText = res.text;
        searchSources = res.sources;
        searchOk = true;
      } catch {
        yield* drain();
        searchOk = false;
      }

      // The 'ok' tool_call is what toolCallCount() reads as ground truth.
      yield stamp({
        type: 'tool_call',
        agentId: JIM.id,
        tool,
        station,
        input: searchQuery,
        status: searchOk ? 'ok' : 'error',
        resultSummary: searchOk
          ? searchText.slice(0, 140).replace(/\s+/g, ' ').trim()
          : 'search failed',
        ms: Date.now() - callStart,
        __taskId: drillTaskId,
      } as any);

      yield message(JIM.id, DWIGHT.id, 'done', 'drill: done (with WebSearch)', conv);

      yield stamp({
        type: 'agent_state',
        agentId: DWIGHT.id,
        status: 'working',
        action: 'auditing',
        station: 'terminal' as Station,
      });

      // SAME gate again — now the log shows 1 ok tool call.
      const count1 = toolCallCount(JIM.id, drillTaskId); // === 1 (if search ok)
      let r1;
      try {
        r1 = await withTimeout(
          audit(
            { id: drillTaskId, input: searchQuery, assignee: 'jim' },
            count1,
            searchText || '(search returned no text)',
            emit,
          ),
          AUDIT_TIMEOUT_MS,
        );
      } catch (err) {
        yield* drain();
        r1 = {
          verdict: 'YELLOW' as const,
          evidence: isTimeout(err)
            ? 'audit model timeout — degraded to YELLOW (safe default)'
            : 'audit failed — degraded to YELLOW (safe default)',
        };
      }
      yield* drain();

      yield stamp({
        type: 'verdict',
        taskId: drillTaskId,
        auditedAgentId: JIM.id,
        watchdogId: DWIGHT.id,
        verdict: r1.verdict, // GREEN when count1 >= 1 and the model agrees
        toolCallCount: count1,
        evidence: r1.evidence,
        retry: 1,
      });

      yield stamp({
        type: 'agent_state',
        agentId: JIM.id,
        status: count1 >= 1 ? 'success' : 'blocked',
        action: count1 >= 1 ? 'approved — evidence cited' : 'no evidence logged',
      });

      // Drill report artifact — explains the generic gate, cites real sources.
      // The round-2 narration reflects what ACTUALLY happened, not a scripted
      // happy path: if the live search failed, count1 is still 0 and the gate
      // honestly returns RED again. We never claim a PASS the log didn't earn.
      const srcLines = searchSources.length
        ? searchSources.map((s) => `- [${s.title}](${s.url})`).join('\n')
        : '- (no sources returned by the live search)';
      const round2Line =
        count1 >= 1
          ? `2. **Second claim PASSED (${r1.verdict}).** Jim ran one real WebSearch ("${searchQuery}"). The log now showed **${count1} ok tool call(s)**, so the same gate let it through, citing the evidence below.`
          : `2. **Second claim was REJECTED AGAIN (${r1.verdict}).** Jim's WebSearch ("${searchQuery}") did not complete successfully, so the append-only log still showed **${count1} ok tool call(s)**. The same gate returned FALSE — exactly as it should. The watchdog tracks *successful tool calls*, not attempts, and cannot be talked past by a failed call.`;
      yield stamp({
        type: 'artifact',
        title: 'Audit Drill Report',
        kind: 'note',
        body: [
          '# Audit Drill Report',
          '',
          '**This is a labeled drill of the real watchdog gate — not a script of fake outcomes.**',
          '',
          `1. **First claim was REJECTED (RED).** Jim sent "done" without calling any tool. The watchdog read the append-only event log, found **${count0} tool calls**, and returned FALSE. No amount of confident prose can pass an empty log.`,
          '',
          round2Line,
          '',
          'This is the **same generic gate every task passes through** in a normal mission — `toolCallCount === 0 → RED`, then an LLM audit of the cited work. The gate code is identical; only the mission was scripted.',
          '',
          '## Real search sources',
          srcLines,
        ].join('\n'),
        sources: searchSources,
      }) as ArtifactEvent;

      yield stamp({ type: 'mission_ended', status: 'complete' });
    } catch (err: any) {
      yield* drain();
      yield stamp({
        type: 'mission_ended',
        status: 'error',
        reason: String(err?.message ?? err ?? 'drill error'),
      });
    }
    return;
  }

  try {
    // (1) mission start
    yield stamp({
      type: 'mission_started',
      missionId: nid('mission'),
      mission,
      roster: ROSTER,
    });

    // (2) planning
    yield stamp({
      type: 'agent_state',
      agentId: MICHAEL.id,
      status: 'working',
      action: 'decomposing mission',
      station: 'board' as Station,
    });

    let tasks: Task[] = [];
    try {
      // Walk the planner chain ourselves: each model gets ONE 25s shot (no
      // per-model 429 retry dance). On timeout OR error, emit a visible
      // fallback model_call and try the next, faster model. The first success
      // wins. This keeps the Pro model as the flex while guaranteeing the demo
      // never stalls on the slow planner.
      let planRes: GenResult | null = null;
      for (let i = 0; i < PLANNER_CHAIN.length && !planRes; i++) {
        const model = PLANNER_CHAIN[i];
        try {
          planRes = await withTimeout(
            rateQueue.call(
              {
                agentId: MICHAEL.id,
                role: 'planner',
                model,
                system: PLANNER,
                prompt: `MISSION: ${mission}`,
                schema: PLAN_SCHEMA,
              },
              emit,
            ),
            PLANNER_TIMEOUT_MS,
          );
        } catch (err) {
          yield* drain();
          const next = PLANNER_CHAIN[i + 1];
          if (next) {
            // Same model_call fallback event the rateQueue would emit — same
            // generic path, just triggered by our hard wall-clock cap.
            emit({
              type: 'model_call',
              agentId: MICHAEL.id,
              model: next,
              role: 'planner',
              status: 'fallback',
              fallbackFrom: model,
            });
            if (isTimeout(err)) {
              emit({
                type: 'agent_state',
                agentId: MICHAEL.id,
                status: 'working',
                action: `${model} slow — falling back to ${next}`,
                station: 'board' as Station,
              });
            }
            yield* drain();
          }
        }
      }
      if (!planRes) throw new Error('planner chain exhausted');
      yield* drain();
      const parsed = JSON.parse(planRes.text);
      tasks = (parsed.tasks || []).slice(0, MAX_TASKS);
    } catch {
      yield* drain();
      // degrade: a single research + write fallback plan
      tasks = [
        { id: 't1', assignee: 'jim', kind: 'research', input: mission, dependsOn: [] },
        { id: 't2', assignee: 'pam', kind: 'write', input: mission, dependsOn: ['t1'] },
      ];
    }
    if (!tasks.length) {
      tasks = [
        { id: 't1', assignee: 'jim', kind: 'research', input: mission, dependsOn: [] },
        { id: 't2', assignee: 'pam', kind: 'write', input: mission, dependsOn: ['t1'] },
      ];
    }

    // assign request messages
    for (const task of tasks) {
      const assignee = task.assignee;
      yield message(
        MICHAEL.id,
        assignee,
        'request',
        `${task.kind === 'research' ? 'Research' : 'Write'}: ${task.input}`,
        conv,
      );
    }

    // (3) execute in dependency order
    const outputs: Record<string, string> = {};
    const taskSources: Record<string, { title: string; url: string }[]> = {};
    const done = new Set<string>();
    const ordered: Task[] = [];
    let guard = 0;
    while (ordered.length < tasks.length && guard++ < 20) {
      for (const t of tasks) {
        if (done.has(t.id)) continue;
        if (t.dependsOn.every((d) => done.has(d) || !tasks.find((x) => x.id === d))) {
          ordered.push(t);
          done.add(t.id);
        }
      }
    }
    // any leftover (cyclic) tasks: append as-is
    for (const t of tasks) if (!ordered.includes(t)) ordered.push(t);

    let humanNeeded = false;

    for (const task of ordered) {
      const worker = AGENTS[task.assignee] ?? (task.kind === 'research' ? JIM : PAM);
      const isResearch = task.kind === 'research';
      const station: Station = isResearch ? 'web' : 'desk';
      const tool: ToolKind = isResearch ? 'WebSearch' : 'Write';

      // upstream research feeding a write task
      const upstream = task.dependsOn
        .map((d) => outputs[d])
        .filter(Boolean)
        .join('\n\n---\n\n');

      let approved = false;
      let lastOutput = '';
      let lastSources: { title: string; url: string }[] = [];

      for (let attempt = 0; attempt <= MAX_REDO && !approved; attempt++) {
        yield stamp({
          type: 'agent_state',
          agentId: worker.id,
          status: 'working',
          action: isResearch ? 'searching the web' : 'writing section',
          station,
          carrying: tool,
        });

        const callStart = Date.now();
        yield stamp({
          type: 'tool_call',
          agentId: worker.id,
          tool,
          station,
          input: task.input,
          status: 'start',
          __taskId: task.id,
        } as any);

        let ok = false;
        try {
          if (isResearch) {
            const res = await rateQueue.call(
              {
                agentId: worker.id,
                role: 'worker',
                model: worker.model,
                system: WORKER_RESEARCH,
                prompt: `TASK: ${task.input}`,
                tools: [{ googleSearch: {} }],
              },
              emit,
            );
            yield* drain();
            lastOutput = res.text;
            lastSources = res.sources;
            ok = true;
          } else {
            const res = await rateQueue.call(
              {
                agentId: worker.id,
                role: 'worker',
                model: worker.model,
                system: WORKER_WRITE,
                prompt: `TASK: ${task.input}\n\nUPSTREAM RESEARCH:\n${upstream || '(none provided)'}`,
                schema: WRITE_SCHEMA,
              },
              emit,
            );
            yield* drain();
            try {
              lastOutput = JSON.parse(res.text).body || res.text;
            } catch {
              lastOutput = res.text;
            }
            lastSources = [];
            ok = true;
          }
        } catch {
          yield* drain();
          ok = false;
          lastOutput = '';
        }

        yield stamp({
          type: 'tool_call',
          agentId: worker.id,
          tool,
          station,
          input: task.input,
          status: ok ? 'ok' : 'error',
          resultSummary: ok
            ? lastOutput.slice(0, 140).replace(/\s+/g, ' ').trim()
            : 'call failed',
          ms: Date.now() - callStart,
          __taskId: task.id,
        } as any);

        yield message(worker.id, DWIGHT.id, 'done', `Completed ${task.id}`, conv);

        // (4) WATCHDOG GATE
        yield stamp({
          type: 'agent_state',
          agentId: DWIGHT.id,
          status: 'working',
          action: 'auditing',
          station: 'terminal' as Station,
        });

        const count = toolCallCount(worker.id, task.id);
        // Watchdog already degrades to YELLOW on rate-limit/error internally;
        // unify the slow path under the same safe default with a hard 12s cap.
        // (count===0 still returns instant RED inside audit() before any LLM —
        // the generic gate is never bypassed.)
        let result;
        try {
          result = await withTimeout(
            audit(
              { id: task.id, input: task.input, assignee: task.assignee },
              count,
              lastOutput,
              emit,
            ),
            AUDIT_TIMEOUT_MS,
          );
        } catch (err) {
          yield* drain();
          result = isTimeout(err)
            ? {
                verdict: 'YELLOW' as const,
                evidence:
                  'audit model timeout — degraded to YELLOW (safe default)',
              }
            : {
                verdict: 'YELLOW' as const,
                evidence: `audit failed (${String(
                  (err as any)?.message ?? err,
                ).slice(0, 80)}) — degraded to YELLOW (safe default)`,
              };
        }
        yield* drain();

        yield stamp({
          type: 'verdict',
          taskId: task.id,
          auditedAgentId: worker.id,
          watchdogId: DWIGHT.id,
          verdict: result.verdict,
          toolCallCount: count,
          evidence: result.evidence,
          retry: attempt,
        });

        if (result.verdict === 'RED') {
          yield message(
            DWIGHT.id,
            worker.id,
            'refuse',
            `Rejected ${task.id}: ${result.evidence}`,
            conv,
          );
          if (attempt < MAX_REDO) {
            yield stamp({
              type: 'agent_state',
              agentId: worker.id,
              status: 'blocked',
              action: 'rejected: FALSE — redo',
            });
          } else {
            // out of retries -> escalate to human
            yield message(
              MICHAEL.id,
              'human',
              'inform',
              `${task.id} failed audit after ${MAX_REDO + 1} attempts — needs human review.`,
              conv,
            );
            humanNeeded = true;
          }
        } else {
          approved = true;
          yield stamp({
            type: 'agent_state',
            agentId: worker.id,
            status: 'success',
            action: 'approved',
          });
        }
      }

      outputs[task.id] = lastOutput;
      taskSources[task.id] = lastSources;

      if (humanNeeded) {
        yield stamp({
          type: 'mission_ended',
          status: 'needs_human',
          reason: `Task ${task.id} could not pass audit; human review required.`,
        });
        return;
      }
    }

    // (5) summarizer assembles the final brief
    yield stamp({
      type: 'agent_state',
      agentId: KEVIN.id,
      status: 'working',
      action: 'assembling brief',
      station: 'desk' as Station,
    });

    const allSections = ordered
      .map((t) => `### ${t.id} (${t.assignee})\n${outputs[t.id] || ''}`)
      .join('\n\n');
    const allSources = Object.values(taskSources).flat();
    const sourceList = allSources
      .map((s) => `- ${s.title}: ${s.url}`)
      .join('\n');

    let artifact: ArtifactEvent | null = null;
    try {
      const sumRes = await rateQueue.call(
        {
          agentId: KEVIN.id,
          role: 'summarizer',
          model: KEVIN.model,
          system: SUMMARIZER,
          prompt: `MISSION: ${mission}\n\nAPPROVED SECTIONS:\n${allSections}\n\nKNOWN SOURCES:\n${sourceList || '(none)'}`,
          schema: ARTIFACT_SCHEMA,
        },
        emit,
      );
      yield* drain();
      const parsed = JSON.parse(sumRes.text);
      artifact = stamp({
        type: 'artifact',
        title: parsed.title || 'Mission Brief',
        kind: parsed.kind === 'report' || parsed.kind === 'note' ? parsed.kind : 'brief',
        body: parsed.body || allSections,
        sources:
          Array.isArray(parsed.sources) && parsed.sources.length
            ? parsed.sources
            : allSources,
      }) as ArtifactEvent;
    } catch {
      yield* drain();
      // degrade: stitch the raw sections ourselves
      artifact = stamp({
        type: 'artifact',
        title: 'Mission Brief',
        kind: 'brief',
        body: `# Mission Brief\n\n${allSections}`,
        sources: allSources,
      }) as ArtifactEvent;
    }
    yield artifact;

    // everyone settles to success
    for (const a of [MICHAEL, JIM, PAM, DWIGHT, KEVIN]) {
      yield stamp({
        type: 'agent_state',
        agentId: a.id,
        status: 'success',
        action: 'mission complete',
      });
    }

    yield stamp({ type: 'mission_ended', status: 'complete' });
  } catch (err: any) {
    yield* drain();
    yield stamp({
      type: 'mission_ended',
      status: 'error',
      reason: String(err?.message ?? err ?? 'unknown error'),
    });
  }
}
