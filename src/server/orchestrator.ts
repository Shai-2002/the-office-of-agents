import type {
  AgentEvent,
  ArtifactEvent,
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
      const planRes = await rateQueue.call(
        {
          agentId: MICHAEL.id,
          role: 'planner',
          model: MICHAEL.model,
          system: PLANNER,
          prompt: `MISSION: ${mission}`,
          schema: PLAN_SCHEMA,
        },
        emit,
      );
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
        const result = await audit(
          { id: task.id, input: task.input, assignee: task.assignee },
          count,
          lastOutput,
          emit,
        );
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
