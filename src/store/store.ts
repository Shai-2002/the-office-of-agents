import { create } from 'zustand';
import type { AccentColorName } from '@/design/tokens';
import type { OfficeCharacterName } from '@/scene/office/cast';
import type { StatusKind } from '@/components/PixelBadge';

export type ToolKind =
  | 'Read' | 'Edit' | 'Write' | 'Bash' | 'WebFetch' | 'WebSearch'
  | 'Grep' | 'Glob' | 'TodoWrite' | 'MCP';

export type StationKind =
  | 'shelf' | 'terminal' | 'web' | 'board' | 'mailbox' | 'mcp' | 'desk';

export interface Agent {
  id: string;
  name: string;
  /** which Office character represents this agent on the floor */
  character: OfficeCharacterName;
  accent: AccentColorName;
  /** persistent short context — what is this agent for (shown on the floor) */
  description: string;
  status: StatusKind;
  action: string;
  progress: number;
  currentStation?: StationKind;
  carrying?: ToolKind;
  /** latest assistant message, streamed character-by-character in the sidebar */
  recentAssistantText?: string;
  /** epoch ms — used to drive the typewriter so identical strings still re-stream */
  recentTextTs?: number;
  /** the model this agent runs on */
  model?: string;
  /** the orchestrator ("god") agent — seated in Michael's room, runs the floor */
  isGod?: boolean;
  /** the built-in assistant agent (renders with a distinct card) */
  isAssistant?: boolean;
  /** short project/mission tag shown on the agent card */
  project?: string;
  /** most recent prompt handed to this agent — drives floor re-animation */
  lastPrompt?: string;
}

interface State {
  agents: Agent[];
  selectedId: string | null;
  addAgentOpen: boolean;
  select: (id: string) => void;
  updateAgent: (id: string, patch: Partial<Agent>) => void;
  addAgent: (agent: Agent) => void;
  setAddAgentOpen: (open: boolean) => void;
}

export const useStore = create<State>((set) => ({
  agents: [],
  selectedId: null,
  addAgentOpen: false,
  select: (id) => set({ selectedId: id }),
  setAddAgentOpen: (open) => set({ addAgentOpen: open }),
  updateAgent: (id, patch) =>
    set((s) => ({ agents: s.agents.map(a => a.id === id ? { ...a, ...patch } : a) })),
  addAgent: (agent) =>
    set((s) => {
      if (s.agents.some((a) => a.id === agent.id)) {
        return { agents: s.agents.map(a => a.id === agent.id ? { ...a, ...agent } : a) };
      }
      const agents = [...s.agents, agent];
      return { agents, selectedId: s.selectedId ?? agent.id };
    })
}));

export function selectedAgent(s: State): Agent | undefined {
  return s.agents.find(a => a.id === s.selectedId);
}
