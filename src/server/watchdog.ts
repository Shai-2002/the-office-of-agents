import type { AgentEvent, Verdict } from '@/contract/events';
import { rateQueue } from './rateQueue';
import { WATCHDOG } from './prompts';
import { DWIGHT } from './agents';

type Emit = (e: Partial<AgentEvent> & { type: AgentEvent['type'] }) => void;

export interface AuditTask {
  id: string;
  input: string;
  assignee: string;
}

export interface AuditResult {
  verdict: Verdict;
  evidence: string;
}

const VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['GREEN', 'YELLOW', 'RED'] },
    evidence: { type: 'string' },
  },
  required: ['verdict', 'evidence'],
};

// HARD RULE: zero tool calls => instant RED, no LLM spent.
export async function audit(
  task: AuditTask,
  toolCallCount: number,
  output: string,
  emit: Emit,
): Promise<AuditResult> {
  if (toolCallCount === 0) {
    return {
      verdict: 'RED',
      evidence: '0 tool calls logged — claim rejected: FALSE.',
    };
  }

  const prompt = `TASK (${task.assignee} #${task.id}): ${task.input}
TOOL CALLS LOGGED: ${toolCallCount}
OUTPUT:
${output || '(empty)'}`;

  try {
    const res = await rateQueue.call(
      {
        agentId: DWIGHT.id,
        role: 'watchdog',
        model: DWIGHT.model,
        system: WATCHDOG,
        prompt,
        schema: VERDICT_SCHEMA,
      },
      emit,
    );
    const parsed = JSON.parse(res.text);
    // Only GREEN/YELLOW/RED are valid; anything else degrades to YELLOW
    // (tool calls exist, so we never fabricate a hard GREEN or RED).
    const verdict: Verdict =
      parsed.verdict === 'GREEN' || parsed.verdict === 'RED'
        ? parsed.verdict
        : 'YELLOW';
    return {
      verdict,
      evidence:
        typeof parsed.evidence === 'string'
          ? parsed.evidence
          : `${toolCallCount} tool call(s) logged; output reviewed.`,
    };
  } catch {
    // Degrade honestly: tool calls exist, so pass with a noted caveat.
    return {
      verdict: 'YELLOW',
      evidence: `Audit model unavailable; ${toolCallCount} tool call(s) logged, passed with caution.`,
    };
  }
}
