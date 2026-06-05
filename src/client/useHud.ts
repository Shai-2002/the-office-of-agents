import { create } from 'zustand';
import type {
  AgentEvent,
  VerdictEvent,
  ArtifactEvent,
  Role,
  ModelId,
} from '@/contract/events';

type ModelCallStatus = 'queued' | 'running' | 'done' | 'rate_limited' | 'fallback';

interface PerModelEntry {
  calls: number;
  tokens: number;
  status: ModelCallStatus;
}

export type MissionStatus =
  | 'idle'
  | 'running'
  | 'complete'
  | 'partial'
  | 'needs_human'
  | 'error';

interface HudState {
  events: AgentEvent[];
  tokensTotal: number;
  perModel: Record<string, PerModelEntry>;
  hops: number;
  verdicts: VerdictEvent[];
  artifact?: ArtifactEvent;
  missionStatus: MissionStatus;
  ingest: (e: AgentEvent) => void;
}

const EVENT_CAP = 200;

function emptyEntry(): PerModelEntry {
  return { calls: 0, tokens: 0, status: 'queued' };
}

export const useHud = create<HudState>((set) => ({
  events: [],
  tokensTotal: 0,
  perModel: {},
  hops: 0,
  verdicts: [],
  artifact: undefined,
  missionStatus: 'idle',

  ingest: (e: AgentEvent) =>
    set((state) => {
      const next: Partial<HudState> = {};

      // Append to capped event log (newest last).
      const events = state.events.concat(e);
      next.events =
        events.length > EVENT_CAP ? events.slice(events.length - EVENT_CAP) : events;

      switch (e.type) {
        case 'mission_started': {
          // Fresh run — reset all derived slices.
          next.tokensTotal = 0;
          next.perModel = {};
          next.hops = 0;
          next.verdicts = [];
          next.artifact = undefined;
          next.missionStatus = 'running';
          next.events = [e];
          break;
        }

        case 'mission_ended': {
          next.missionStatus = e.status;
          break;
        }

        case 'token': {
          next.tokensTotal = e.cumulativeTotal;
          const prev = state.perModel[e.model] ?? emptyEntry();
          next.perModel = {
            ...state.perModel,
            [e.model]: {
              ...prev,
              tokens: prev.tokens + e.promptTokens + e.outputTokens,
            },
          };
          break;
        }

        case 'model_call': {
          const prev = state.perModel[e.model] ?? emptyEntry();
          next.perModel = {
            ...state.perModel,
            [e.model]: {
              ...prev,
              status: e.status,
              calls: e.status === 'queued' ? prev.calls + 1 : prev.calls,
            },
          };
          break;
        }

        case 'message': {
          next.hops = Math.max(state.hops, e.hops);
          break;
        }

        case 'verdict': {
          next.verdicts = state.verdicts.concat(e);
          break;
        }

        case 'artifact': {
          next.artifact = e;
          break;
        }

        default:
          break;
      }

      return next;
    }),
}));

// Canonical role -> model mapping for the routing table.
export const ROLE_MODELS: { role: Role; label: string; model: ModelId }[] = [
  { role: 'planner', label: 'planner', model: 'gemini-3-pro-preview' },
  { role: 'worker', label: 'workers', model: 'gemini-2.5-flash' },
  { role: 'watchdog', label: 'watchdog', model: 'gemini-2.0-flash' },
  { role: 'summarizer', label: 'summarizer', model: 'gemini-2.5-flash-lite' },
];
