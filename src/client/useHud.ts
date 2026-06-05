import { create } from 'zustand';
import type {
  AgentEvent,
  VerdictEvent,
  ArtifactEvent,
  Role,
  ModelId,
} from '@/contract/events';
import {
  loadHistory,
  saveEntry,
  clearHistory,
  type MissionHistoryEntry,
} from '@/client/missionHistory';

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
  // Current run's mission prompt + end reason — kept so we can persist a complete
  // history entry the instant mission_ended arrives.
  mission: string;
  endReason?: string;
  // Per-browser ring buffer of finished missions (newest first). Hydrated from
  // localStorage on the client only — see hydrateHistory().
  history: MissionHistoryEntry[];
  ingest: (e: AgentEvent) => void;
  // Client-only: pull persisted history into the store (call inside an effect).
  hydrateHistory: () => void;
  // Re-show a past artifact for viewing. Honest: it only surfaces an artifact this
  // browser genuinely produced earlier; it does NOT touch the event stream.
  restoreArtifact: (entry: MissionHistoryEntry) => void;
  // Wipe persisted + in-memory history.
  clearMissionHistory: () => void;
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
  mission: '',
  endReason: undefined,
  history: [],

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
          next.mission = e.mission ?? '';
          next.endReason = undefined;
          break;
        }

        case 'mission_ended': {
          next.missionStatus = e.status;
          next.endReason = e.reason;

          // Persist a complete history entry from the real run that just ended.
          // tokensTotal/artifact come from the accumulated state of this run.
          const art = state.artifact;
          const entry: MissionHistoryEntry = {
            mission: state.mission,
            endedStatus: e.status,
            endedReason: e.reason,
            artifactTitle: art?.title,
            artifactKind: art?.kind,
            artifactBody: art?.body,
            sources: art?.sources,
            tokensTotal: state.tokensTotal,
            timestampMs: Date.now(),
          };
          try {
            next.history = saveEntry(entry);
          } catch {
            // Persistence is best-effort; keep the prior in-memory list.
            next.history = state.history;
          }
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

  hydrateHistory: () => {
    // localStorage is touched here only — safe to call from a client effect.
    const loaded = loadHistory();
    if (loaded.length) set({ history: loaded });
  },

  restoreArtifact: (entry: MissionHistoryEntry) => {
    if (!entry) return;
    // Rebuild a viewable ArtifactEvent shape from the stored fields. seq/t are
    // synthetic and never enter the event stream — this is a local view-only
    // restore of an artifact this browser already produced.
    const restored: ArtifactEvent = {
      type: 'artifact',
      seq: -1,
      t: entry.timestampMs,
      title: entry.artifactTitle ?? entry.mission ?? 'Saved artifact',
      kind: entry.artifactKind ?? 'note',
      body: entry.artifactBody ?? '_No artifact body was captured for this mission._',
      sources: entry.sources,
    };
    set({ artifact: restored });
  },

  clearMissionHistory: () => {
    set({ history: clearHistory() });
  },
}));

// Canonical role -> model mapping for the routing table.
export const ROLE_MODELS: { role: Role; label: string; model: ModelId }[] = [
  { role: 'planner', label: 'planner', model: 'gemini-3-pro-preview' },
  { role: 'worker', label: 'workers', model: 'gemini-2.5-flash' },
  { role: 'watchdog', label: 'watchdog', model: 'gemini-2.0-flash' },
  { role: 'summarizer', label: 'summarizer', model: 'gemini-2.5-flash-lite' },
];
