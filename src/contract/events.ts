// THE SEAM — frozen contract between server (emitter) and client (projector).
// Additive changes only. Every workstream imports from here; nobody else edits it.

export type ModelId =
  | 'gemini-3-pro-preview'
  | 'gemini-2.5-pro'
  | 'gemini-2.5-flash'
  | 'gemini-2.5-flash-lite'
  | 'gemini-2.0-flash'
  | 'gemini-2.0-flash-lite';

export type Role = 'planner' | 'worker' | 'watchdog' | 'summarizer';

// Mirrors munder-difflin StatusKind so the scene needs zero new states.
export type AgentStatus =
  | 'idle' | 'thinking' | 'working' | 'waiting' | 'blocked' | 'success';

// Mirrors munder-difflin MessageAct exactly (envelope colors depend on it).
export type SpeechAct =
  | 'request' | 'inform' | 'propose' | 'query' | 'agree' | 'refuse' | 'done';

export type ToolKind = 'WebSearch' | 'Write' | 'Read' | 'TodoWrite';
export type Station = 'web' | 'desk' | 'shelf' | 'board' | 'terminal';
export type Verdict = 'GREEN' | 'YELLOW' | 'RED';

interface Base { seq: number; t: number; }

export interface AgentDecl {
  id: string;
  name: string;
  role: Role;
  character: string; // OfficeCharacterName from cast.ts, e.g. 'michael'
  accent: string;    // AccentColorName from design tokens, e.g. 'sky'
  model: ModelId;
  description: string;
}

export interface MissionStarted extends Base {
  type: 'mission_started';
  missionId: string;
  mission: string;
  roster: AgentDecl[];
}

export interface MissionEnded extends Base {
  type: 'mission_ended';
  status: 'complete' | 'partial' | 'needs_human' | 'error';
  reason?: string;
}

export interface AgentStateEvent extends Base {
  type: 'agent_state';
  agentId: string;
  status: AgentStatus;
  action?: string;    // thought bubble text, e.g. "search: SEBI algo rules"
  station?: Station;  // walk target
  carrying?: ToolKind;
  thought?: string;   // longer text for sidebar typewriter
}

export interface MessageEvent extends Base {
  type: 'message';
  id: string;
  conversation: string;
  inReplyTo?: string;
  from: string; // agentId | 'human'
  to: string;   // agentId | 'human'
  act: SpeechAct;
  subject: string;
  hops: number; // HOP_CAP = 12 enforced server-side
}

export interface ToolCallEvent extends Base {
  type: 'tool_call';
  agentId: string;
  tool: ToolKind;
  station: Station;
  input: string;
  status: 'start' | 'ok' | 'error';
  resultSummary?: string;
  ms?: number;
}

export interface VerdictEvent extends Base {
  type: 'verdict';
  taskId: string;
  auditedAgentId: string;
  watchdogId: string;
  verdict: Verdict;
  toolCallCount: number; // cited evidence, read from the event log
  evidence: string;
  retry: number;
}

export interface TokenEvent extends Base {
  type: 'token';
  agentId: string;
  model: ModelId;
  promptTokens: number;
  outputTokens: number;
  cumulativeTotal: number;
}

export interface ModelCallEvent extends Base {
  type: 'model_call';
  agentId: string;
  model: ModelId;
  role: Role;
  status: 'queued' | 'running' | 'done' | 'rate_limited' | 'fallback';
  fallbackFrom?: ModelId;
}

export interface ArtifactEvent extends Base {
  type: 'artifact';
  title: string;
  kind: 'brief' | 'report' | 'note';
  body: string; // markdown
  sources?: { title: string; url: string }[];
}

export type AgentEvent =
  | MissionStarted
  | MissionEnded
  | AgentStateEvent
  | MessageEvent
  | ToolCallEvent
  | VerdictEvent
  | TokenEvent
  | ModelCallEvent
  | ArtifactEvent;

export const HOP_CAP = 12;
