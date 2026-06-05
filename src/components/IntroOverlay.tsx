'use client';

import { useEffect, useState } from 'react';

const MONO = "var(--cth-font-mono, var(--font-mono, 'IBM Plex Mono', ui-monospace, monospace))";
const INK = 'var(--cth-ink-900, var(--ink-900, #1A1320))';
const INK_500 = 'var(--cth-ink-500, var(--ink-500, #6B5878))';
const CREAM = 'var(--cth-cream-50, var(--cream-50, #FFFDF5))';
const CREAM_100 = 'var(--cth-cream-100, var(--cream-100, #FFF8E7))';
const CREAM_200 = 'var(--cth-cream-200, var(--cream-200, #F4E9C7))';
const PAPER = 'var(--cth-paper-100, var(--paper-100, #FCFAF0))';
const MINT = 'var(--cth-mint, var(--mint, #6BCF7F))';
const CORAL = 'var(--cth-coral, var(--coral, #FF6B6B))';
const LEMON = 'var(--cth-lemon, var(--lemon, #FFD93D))';
const SKY = 'var(--cth-sky, var(--sky, #4ECDC4))';

const STORAGE_KEY = 'oa-intro-seen';
const OPEN_EVENT = 'oa:intro-open';
const FOCUS_MISSION_EVENT = 'oa:focus-mission';
const RUN_DRILL_EVENT = 'oa:run-drill';

/** Fire from anywhere to reopen the intro (the '?' button dispatches this). */
export function openIntro() {
  window.dispatchEvent(new CustomEvent(OPEN_EVENT));
}

export default function IntroOverlay() {
  // Default closed; an effect decides whether to open on first visit so SSR
  // and first client paint agree (no localStorage read during render).
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      /* private mode / blocked storage — just show it */
    }
    if (!seen) setOpen(true);

    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, reopen);
    return () => window.removeEventListener(OPEN_EVENT, reopen);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  function dismiss() {
    setOpen(false);
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      /* ignore */
    }
  }

  function runMission() {
    dismiss();
    // Let the overlay unmount, then hand focus to the mission input.
    setTimeout(() => window.dispatchEvent(new CustomEvent(FOCUS_MISSION_EVENT)), 0);
  }

  function runDrill() {
    dismiss();
    setTimeout(() => window.dispatchEvent(new CustomEvent(RUN_DRILL_EVENT)), 0);
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="The Office of Agents — introduction"
      onClick={dismiss}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: 'rgba(26, 19, 32, 0.55)',
        fontFamily: MONO,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          width: 'min(560px, 100%)',
          maxHeight: '90vh',
          overflowY: 'auto',
          boxSizing: 'border-box',
          padding: '22px 24px 24px',
          background: CREAM_100,
          border: `2px solid ${INK}`,
          borderRadius: 0,
          boxShadow: `6px 6px 0 ${INK}`,
          color: INK,
        }}
      >
        {/* dismiss ('esc / x') */}
        <button
          onClick={dismiss}
          aria-label="Close intro (esc)"
          style={{
            position: 'absolute',
            top: 10,
            right: 10,
            fontFamily: MONO,
            fontSize: 12,
            fontWeight: 700,
            padding: '3px 8px',
            color: INK,
            background: CREAM_200,
            border: `2px solid ${INK}`,
            borderRadius: 0,
            cursor: 'pointer',
            letterSpacing: 0.5,
          }}
        >
          esc / x
        </button>

        <div
          style={{
            fontSize: 10,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: 2,
            color: INK_500,
            marginBottom: 6,
          }}
        >
          ▸ live multi-agent demo
        </div>
        <h1
          style={{
            margin: '0 0 16px',
            fontSize: 24,
            fontWeight: 800,
            letterSpacing: 1,
            textTransform: 'uppercase',
            lineHeight: 1.1,
          }}
        >
          The Office of Agents
        </h1>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20 }}>
          <Line accent={MINT}>
            Real Gemini agents work your mission on this floor. Nothing is scripted: every
            animation is a live event from the model pipeline.
          </Line>
          <Line accent={SKY}>
            Four Gemini models, routed by task: 3-pro plans, 2.5-flash researches with Google
            Search, 2.0-flash audits, flash-lite delivers.
          </Line>
          <Line accent={CORAL}>
            Dwight the watchdog rejects any agent that claims work with zero logged tool calls.
            Catch him doing it: run the Audit Drill.
          </Line>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button
            onClick={runMission}
            style={{
              flex: '1 1 200px',
              fontFamily: MONO,
              fontSize: 14,
              fontWeight: 800,
              padding: '11px 16px',
              color: INK,
              background: MINT,
              border: `2px solid ${INK}`,
              borderRadius: 0,
              boxShadow: `3px 3px 0 ${INK}`,
              cursor: 'pointer',
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}
          >
            ▶ Run a mission
          </button>
          <button
            onClick={runDrill}
            style={{
              flex: '1 1 200px',
              fontFamily: MONO,
              fontSize: 14,
              fontWeight: 800,
              padding: '11px 16px',
              color: INK,
              background: CORAL,
              border: `2px solid ${INK}`,
              borderRadius: 0,
              boxShadow: `3px 3px 0 ${INK}`,
              cursor: 'pointer',
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}
          >
            ⚠ Run audit drill
          </button>
        </div>

        <div
          style={{
            marginTop: 14,
            fontSize: 11,
            color: INK_500,
            lineHeight: 1.5,
          }}
        >
          The drill runs through the real pipeline and is labeled <strong>AUDIT DRILL</strong>{' '}
          everywhere — it is a controlled demo of the honesty check, not a fake.
        </div>
      </div>
    </div>
  );
}

function Line({ accent, children }: { accent: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
      <span
        aria-hidden
        style={{
          flex: '0 0 auto',
          marginTop: 3,
          width: 10,
          height: 10,
          background: accent,
          border: `2px solid ${INK}`,
        }}
      />
      <span style={{ fontSize: 13.5, lineHeight: 1.5, color: INK }}>{children}</span>
    </div>
  );
}

/** Floating '?' button (bottom-right) that reopens the intro. */
export function IntroReopenButton() {
  return (
    <button
      onClick={openIntro}
      aria-label="Show intro / how this works"
      title="How this works"
      style={{
        position: 'fixed',
        right: 16,
        bottom: 16,
        zIndex: 900,
        width: 38,
        height: 38,
        fontFamily: MONO,
        fontSize: 18,
        fontWeight: 800,
        color: INK,
        background: LEMON,
        border: `2px solid ${INK}`,
        borderRadius: 0,
        boxShadow: `3px 3px 0 ${INK}`,
        cursor: 'pointer',
        lineHeight: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      ?
    </button>
  );
}

// Event names exported so MissionBar can listen without importing component internals.
export const INTRO_EVENTS = {
  open: OPEN_EVENT,
  focusMission: FOCUS_MISSION_EVENT,
  runDrill: RUN_DRILL_EVENT,
} as const;
