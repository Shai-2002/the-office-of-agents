'use client';

import { useState } from 'react';
import { startMission } from '@/client/sseClient';
import { useHud } from '@/client/useHud';

const MONO = "var(--cth-font-mono, var(--font-mono, 'IBM Plex Mono', ui-monospace, monospace))";
const INK = 'var(--cth-ink-900, var(--ink-900, #2a2a2a))';
const CREAM = 'var(--cth-cream-50, var(--cream-50, #fbf7ec))';
const CREAM_200 = 'var(--cth-cream-200, var(--cream-200, #efe7d3))';
const PAPER = 'var(--cth-paper-100, var(--paper-100, #ffffff))';
const ACCENT = 'var(--cth-mint, var(--mint, #8fd9b6))';

export default function MissionBar() {
  const missionStatus = useHud((s) => s.missionStatus);
  const running = missionStatus === 'running';
  const [value, setValue] = useState('');

  function submit() {
    const mission = value.trim();
    if (!mission || running) return;
    startMission(mission);
  }

  return (
    <div
      style={{
        display: 'flex',
        gap: 12,
        alignItems: 'center',
        padding: '12px 16px',
        background: CREAM_200,
        borderBottom: `2px solid ${INK}`,
        fontFamily: MONO,
      }}
    >
      <span
        style={{
          fontWeight: 700,
          fontSize: 15,
          color: INK,
          letterSpacing: 0.5,
          whiteSpace: 'nowrap',
          textTransform: 'uppercase',
        }}
      >
        ▸ The Office of Agents
      </span>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
        }}
        disabled={running}
        placeholder="Give the office a mission… e.g. Research X and produce a one-page brief"
        style={{
          flex: 1,
          fontFamily: MONO,
          fontSize: 14,
          padding: '8px 10px',
          color: INK,
          background: running ? CREAM : PAPER,
          border: `2px solid ${INK}`,
          borderRadius: 0,
          outline: 'none',
          opacity: running ? 0.6 : 1,
        }}
      />
      <button
        onClick={submit}
        disabled={running}
        style={{
          fontFamily: MONO,
          fontSize: 14,
          fontWeight: 700,
          padding: '8px 18px',
          color: INK,
          background: running ? CREAM : ACCENT,
          border: `2px solid ${INK}`,
          borderRadius: 0,
          boxShadow: running ? 'none' : `3px 3px 0 ${INK}`,
          cursor: running ? 'default' : 'pointer',
          textTransform: 'uppercase',
          letterSpacing: 1,
          whiteSpace: 'nowrap',
        }}
      >
        {running ? 'RUNNING…' : 'START'}
      </button>
    </div>
  );
}
