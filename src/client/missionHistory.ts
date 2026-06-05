// Per-browser mission history — a small localStorage ring buffer so a reviewer
// can re-open the artifact of any of the last 10 missions this browser actually
// ran. Honesty note: every entry is captured from a REAL mission_ended in the
// real pipeline; nothing here fabricates pipeline events. Restoring an entry only
// re-shows an artifact that was genuinely produced earlier in this browser.

import type { MissionEnded, ArtifactEvent } from '@/contract/events';

const STORAGE_KEY = 'cth:mission-history:v1';
export const HISTORY_MAX = 10;

export interface MissionHistoryEntry {
  mission: string;
  endedStatus: MissionEnded['status'];
  endedReason?: string;
  artifactTitle?: string;
  artifactKind?: ArtifactEvent['kind'];
  artifactBody?: string;
  sources?: { title: string; url: string }[];
  tokensTotal: number;
  timestampMs: number;
}

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    // Some embeds throw on the mere access to window.localStorage.
    return false;
  }
}

// Defensive coercion — never trust what came out of localStorage.
function coerceEntry(raw: unknown): MissionHistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;

  const mission = typeof o.mission === 'string' ? o.mission : '';
  const status = o.endedStatus;
  const endedStatus: MissionEnded['status'] =
    status === 'complete' ||
    status === 'partial' ||
    status === 'needs_human' ||
    status === 'error'
      ? status
      : 'complete';

  let sources: { title: string; url: string }[] | undefined;
  if (Array.isArray(o.sources)) {
    sources = o.sources
      .filter((s) => s && typeof s === 'object')
      .map((s) => {
        const so = s as Record<string, unknown>;
        return {
          title: typeof so.title === 'string' ? so.title : '',
          url: typeof so.url === 'string' ? so.url : '',
        };
      })
      .filter((s) => s.url || s.title);
  }

  const kind = o.artifactKind;
  const artifactKind: ArtifactEvent['kind'] | undefined =
    kind === 'brief' || kind === 'report' || kind === 'note' ? kind : undefined;

  return {
    mission,
    endedStatus,
    endedReason: typeof o.endedReason === 'string' ? o.endedReason : undefined,
    artifactTitle: typeof o.artifactTitle === 'string' ? o.artifactTitle : undefined,
    artifactKind,
    artifactBody: typeof o.artifactBody === 'string' ? o.artifactBody : undefined,
    sources,
    tokensTotal: typeof o.tokensTotal === 'number' && isFinite(o.tokensTotal) ? o.tokensTotal : 0,
    timestampMs:
      typeof o.timestampMs === 'number' && isFinite(o.timestampMs) ? o.timestampMs : Date.now(),
  };
}

// Load the ring buffer, newest first. Always returns an array; never throws.
export function loadHistory(): MissionHistoryEntry[] {
  if (!hasLocalStorage()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: MissionHistoryEntry[] = [];
    for (const item of parsed) {
      const e = coerceEntry(item);
      if (e) out.push(e);
    }
    return out.slice(0, HISTORY_MAX);
  } catch {
    return [];
  }
}

// Write the whole buffer (already newest-first). Capped + best-effort.
export function writeHistory(entries: MissionHistoryEntry[]): void {
  if (!hasLocalStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, HISTORY_MAX)));
  } catch {
    // Quota / private-mode — silently give up; history is a nicety, not a contract.
  }
}

// Prepend one entry (newest first), cap to HISTORY_MAX, persist, and return the
// new in-memory list so the store can adopt it without a re-read.
export function saveEntry(entry: MissionHistoryEntry): MissionHistoryEntry[] {
  const next = [entry, ...loadHistory()].slice(0, HISTORY_MAX);
  writeHistory(next);
  return next;
}

// Wipe persisted history. Returns the (empty) list for symmetry with saveEntry.
export function clearHistory(): MissionHistoryEntry[] {
  if (hasLocalStorage()) {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return [];
}
