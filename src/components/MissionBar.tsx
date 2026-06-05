'use client';

import { useEffect, useRef, useState } from 'react';
import { startMission } from '@/client/sseClient';
import { useHud } from '@/client/useHud';
import { INTRO_EVENTS } from '@/components/IntroOverlay';

const MONO = "var(--cth-font-mono, var(--font-mono, 'IBM Plex Mono', ui-monospace, monospace))";
const INK = 'var(--cth-ink-900, var(--ink-900, #1A1320))';
const INK_500 = 'var(--cth-ink-500, var(--ink-500, #6B5878))';
const CREAM = 'var(--cth-cream-50, var(--cream-50, #FFFDF5))';
const CREAM_200 = 'var(--cth-cream-200, var(--cream-200, #F4E9C7))';
const PAPER = 'var(--cth-paper-100, var(--paper-100, #FCFAF0))';
const ACCENT = 'var(--cth-mint, var(--mint, #6BCF7F))';
const CORAL = 'var(--cth-coral, var(--coral, #FF6B6B))';

const PRESETS = [
  'Top 3 AI agent frameworks of 2026 → one-page brief',
  'Will a bubble-tea shop survive in Chennai? → brief',
  'Vercel vs Google Cloud Run for indie hackers → brief',
];

// The drill is a real run through the real pipeline — just labeled, with a
// mission string the server recognises so it can demonstrate the audit reject.
const DRILL_MISSION = 'AUDIT DRILL: prove the watchdog rejects unfounded work';

export default function MissionBar() {
  const missionStatus = useHud((s) => s.missionStatus);
  const running = missionStatus === 'running';
  const [value, setValue] = useState('');
  // What is actually in flight (mission text + whether it's the drill).
  const [active, setActive] = useState<{ label: string; drill: boolean } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  function run(mission: string, drill = false) {
    const text = mission.trim();
    if (!text || running) return;
    setActive({ label: drill ? 'AUDIT DRILL' : text, drill });
    setElapsed(0);
    startMission(text, undefined, { drill });
  }

  function submit() {
    run(value, false);
  }

  // Listen for the intro overlay's buttons.
  useEffect(() => {
    const focus = () => inputRef.current?.focus();
    const drill = () => run(DRILL_MISSION, true);
    window.addEventListener(INTRO_EVENTS.focusMission, focus);
    window.addEventListener(INTRO_EVENTS.runDrill, drill);
    return () => {
      window.removeEventListener(INTRO_EVENTS.focusMission, focus);
      window.removeEventListener(INTRO_EVENTS.runDrill, drill);
    };
    // run closes over `running`; re-bind so the guard stays correct.
  }, [running]);

  // Elapsed-seconds ticker, live only while running.
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [running]);

  // Once a run is no longer in flight, drop the live label and bring the preset
  // chips back. mission_ended sets missionStatus to a terminal value
  // (complete/partial/needs_human/error), never back to 'idle' — so keying off
  // !running is what actually restores the idle UI.
  useEffect(() => {
    if (!running && active) setActive(null);
  }, [running, active]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '12px 16px',
        background: CREAM_200,
        borderBottom: `2px solid ${INK}`,
        fontFamily: MONO,
      }}
    >
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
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
          ref={inputRef}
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
        <button
          onClick={() => run(DRILL_MISSION, true)}
          disabled={running}
          title="Run the honesty check through the real pipeline"
          style={{
            fontFamily: MONO,
            fontSize: 14,
            fontWeight: 800,
            padding: '8px 14px',
            color: INK,
            background: running ? CREAM : CORAL,
            border: `2px solid ${INK}`,
            borderRadius: 0,
            boxShadow: running ? 'none' : `3px 3px 0 ${INK}`,
            cursor: running ? 'default' : 'pointer',
            textTransform: 'uppercase',
            letterSpacing: 1,
            whiteSpace: 'nowrap',
          }}
        >
          ⚠ Audit Drill
        </button>
      </div>

      {running && active ? (
        // Live status: what's in flight + elapsed ticker.
        <div
          style={{
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            fontSize: 12,
            color: INK_500,
            minWidth: 0,
          }}
        >
          <span
            style={{
              flex: '0 0 auto',
              fontWeight: 800,
              fontSize: 11,
              letterSpacing: 1,
              textTransform: 'uppercase',
              padding: '2px 8px',
              color: INK,
              background: active.drill ? CORAL : ACCENT,
              border: `2px solid ${INK}`,
            }}
          >
            {active.drill ? '⚠ Audit Drill' : '● Running'}
          </span>
          <span
            style={{
              flex: 1,
              minWidth: 0,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              color: INK,
            }}
            title={active.label}
          >
            {active.label}
          </span>
          <span style={{ flex: '0 0 auto', fontWeight: 700, color: INK }}>
            {elapsed}s
          </span>
        </div>
      ) : (
        // Idle: one-click preset missions.
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: 1.5,
              color: INK_500,
            }}
          >
            try:
          </span>
          {PRESETS.map((p) => (
            <button
              key={p}
              onClick={() => {
                setValue(p);
                run(p, false);
              }}
              disabled={running}
              style={{
                fontFamily: MONO,
                fontSize: 12,
                fontWeight: 600,
                padding: '4px 10px',
                color: INK,
                background: PAPER,
                border: `2px solid ${INK}`,
                borderRadius: 0,
                boxShadow: `2px 2px 0 ${INK}`,
                cursor: running ? 'default' : 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
