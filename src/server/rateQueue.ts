import type { AgentEvent, ModelId, Role } from '@/contract/events';
import { generate, GenRequest, GenResult } from './gemini';

type Emit = (e: Partial<AgentEvent> & { type: AgentEvent['type'] }) => void;

const RPM: Record<string, number> = {
  'gemini-3-pro-preview': 4,
  'gemini-2.5-pro': 4,
  'gemini-2.5-flash': 8,
  'gemini-2.5-flash-lite': 10,
  'gemini-2.0-flash': 8,
  'gemini-2.0-flash-lite': 10,
};

const FALLBACK_CHAIN: ModelId[] = [
  'gemini-3-pro-preview',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
];

const GLOBAL_MIN_GAP_MS = 1200;
const RATE_LIMIT_SLEEP_MS = 8000;
const MAX_RETRIES = 3;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function is429(err: any): boolean {
  const code = err?.status ?? err?.code ?? err?.response?.status;
  if (code === 429) return true;
  const msg = String(err?.message ?? err ?? '');
  return /429|RESOURCE_EXHAUSTED|rate.?limit|quota/i.test(msg);
}

export interface QueuedCall extends GenRequest {
  agentId: string;
  role: Role;
}

export class RateQueue {
  // per-model trailing-60s call timestamps
  private history: Record<string, number[]> = {};
  private lastDispatch = 0;

  private prune(model: string, now: number) {
    const arr = this.history[model] ?? [];
    this.history[model] = arr.filter((ts) => now - ts < 60_000);
  }

  // wait until this model is under its RPM cap and the global gap is honored
  private async waitForSlot(model: string) {
    // global min gap between any two dispatches
    while (true) {
      const now = Date.now();
      const sinceLast = now - this.lastDispatch;
      if (sinceLast < GLOBAL_MIN_GAP_MS) {
        await sleep(GLOBAL_MIN_GAP_MS - sinceLast);
        continue;
      }
      this.prune(model, now);
      const cap = RPM[model] ?? 5;
      const arr = this.history[model] ?? [];
      if (arr.length < cap) break;
      // oldest call falls out of the 60s window after this delay
      const wait = 60_000 - (now - arr[0]) + 50;
      await sleep(Math.max(wait, GLOBAL_MIN_GAP_MS));
    }
  }

  private record(model: string) {
    const now = Date.now();
    this.lastDispatch = now;
    (this.history[model] ??= []).push(now);
  }

  async call(req: QueuedCall, emit: Emit): Promise<GenResult> {
    let model = req.model;
    // Only models actually in the chain may fall back. Models outside the
    // chain (cheap watchdog/summarizer tiers) are terminal — they must never
    // "fall back" by upgrading into the expensive Pro tier.
    const inChain = FALLBACK_CHAIN.indexOf(model);
    let fallbackIdx = inChain;
    const nextModel = (): ModelId | undefined =>
      inChain < 0 ? undefined : FALLBACK_CHAIN[fallbackIdx + 1];

    emit({
      type: 'model_call',
      agentId: req.agentId,
      model,
      role: req.role,
      status: 'queued',
    });

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      await this.waitForSlot(model);
      this.record(model);

      emit({
        type: 'model_call',
        agentId: req.agentId,
        model,
        role: req.role,
        status: 'running',
      });

      try {
        const res = await generate({ ...req, model });

        emit({
          type: 'model_call',
          agentId: req.agentId,
          model,
          role: req.role,
          status: 'done',
        });
        emit({
          type: 'token',
          agentId: req.agentId,
          model,
          promptTokens: res.usage.promptTokens,
          outputTokens: res.usage.outputTokens,
        });
        return res;
      } catch (err) {
        if (is429(err)) {
          emit({
            type: 'model_call',
            agentId: req.agentId,
            model,
            role: req.role,
            status: 'rate_limited',
          });
          emit({
            type: 'agent_state',
            agentId: req.agentId,
            status: 'blocked',
            action: 'rate-limited',
          });
          await sleep(RATE_LIMIT_SLEEP_MS);

          // try same model again unless we've burned retries — then fall back
          if (attempt >= MAX_RETRIES - 1) {
            const from = model;
            const next = nextModel();
            if (next) {
              fallbackIdx += 1;
              model = next;
              emit({
                type: 'model_call',
                agentId: req.agentId,
                model,
                role: req.role,
                status: 'fallback',
                fallbackFrom: from,
              });
              attempt = -1; // restart attempt budget on the fallback model
            }
          }
          continue;
        }
        // Non-rate error: this is deterministic (bad request, auth, parse),
        // so retrying the same model is wasted cost. Fall back once if a
        // cheaper chain model exists, otherwise rethrow immediately.
        const from = model;
        const next = nextModel();
        if (next) {
          fallbackIdx += 1;
          model = next;
          emit({
            type: 'model_call',
            agentId: req.agentId,
            model,
            role: req.role,
            status: 'fallback',
            fallbackFrom: from,
          });
          attempt = -1;
          continue;
        }
        throw err;
      }
    }
    throw new Error(`rateQueue: exhausted retries for ${req.agentId}`);
  }
}

export const rateQueue = new RateQueue();
