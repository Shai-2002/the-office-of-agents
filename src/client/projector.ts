import type { AgentEvent } from '@/contract/events';
import { useStore } from '@/store/store';
import { useHud } from '@/client/useHud';

export function project(e: AgentEvent): void {
  const store = useStore.getState();

  switch (e.type) {
    case 'mission_started': {
      for (const decl of e.roster) {
        store.addAgent({
          id: decl.id,
          name: decl.name,
          character: decl.character as any,
          accent: decl.accent as any,
          description: decl.description,
          model: decl.model,
          status: 'idle',
          action: '',
          progress: 0
        });
      }
      break;
    }

    case 'agent_state': {
      store.updateAgent(e.agentId, {
        status: e.status,
        action: e.action ?? '',
        currentStation: e.station as any,
        carrying: e.carrying as any,
        recentAssistantText: e.thought ?? e.action,
        recentTextTs: Date.now()
      });
      break;
    }

    case 'message': {
      window.dispatchEvent(
        new CustomEvent('cth:message', {
          detail: { from: e.from, to: e.to, act: e.act }
        })
      );
      break;
    }

    case 'tool_call': {
      if (e.status === 'start') {
        store.updateAgent(e.agentId, {
          carrying: e.tool as any,
          currentStation: e.station as any
        });
      }
      break;
    }

    case 'verdict': {
      if (e.verdict === 'RED') {
        store.updateAgent(e.auditedAgentId, { status: 'blocked' });
      }
      break;
    }

    default:
      break;
  }

  useHud.getState().ingest(e);
}
