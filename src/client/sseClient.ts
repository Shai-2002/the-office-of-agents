import type { AgentEvent } from '@/contract/events';
import { project } from '@/client/projector';

let currentController: AbortController | null = null;

export async function startMission(
  mission: string,
  onDone?: () => void,
  opts?: { drill?: boolean }
): Promise<void> {
  // A second mission cancels the first.
  if (currentController) currentController.abort();
  const controller = new AbortController();
  currentController = controller;

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (currentController === controller) currentController = null;
    onDone?.();
  };

  try {
    const res = await fetch('/api/mission', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mission, drill: opts?.drill ?? false }),
      signal: controller.signal
    });

    if (!res.ok || !res.body) {
      finish();
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let sep: number;
      while ((sep = buffer.indexOf('\n\n')) !== -1) {
        const chunk = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);

        for (const line of chunk.split('\n')) {
          const trimmed = line.replace(/\r$/, '');
          if (trimmed.startsWith(': ') || trimmed === ':') continue; // ping comment
          if (!trimmed.startsWith('data: ')) continue;
          const payload = trimmed.slice(6);
          if (!payload) continue;
          try {
            const event = JSON.parse(payload) as AgentEvent;
            project(event);
          } catch {
            /* skip malformed frame */
          }
        }
      }
    }

    finish();
  } catch {
    // Aborts and network errors both land here.
    finish();
  }
}
