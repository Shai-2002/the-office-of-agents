'use client';

import dynamic from 'next/dynamic';
import { Component, type ReactNode } from 'react';
import MissionBar from '@/components/MissionBar';
import Hud from '@/components/Hud';
import ArtifactCard from '@/components/ArtifactCard';
import IntroOverlay, { IntroReopenButton } from '@/components/IntroOverlay';

const INK = 'var(--cth-ink-900, var(--ink-900, #2a2a2a))';
const INK_500 = 'var(--cth-ink-500, var(--ink-500, #6b6657))';
const CREAM = 'var(--cth-cream-50, var(--cream-50, #fbf7ec))';
const CREAM_100 = 'var(--cth-cream-100, var(--cream-100, #f5efe0))';
const CREAM_200 = 'var(--cth-cream-200, var(--cream-200, #efe7d3))';
const MONO = "var(--cth-font-mono, var(--font-mono, 'IBM Plex Mono', ui-monospace, monospace))";

const OfficeFloor = dynamic(
  () => import('@/scene/office/OfficeFloor').then((m) => m.OfficeFloor),
  {
    ssr: false,
    loading: () => (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: MONO,
          fontSize: 13,
          color: INK_500,
          background: CREAM_100,
        }}
      >
        booting the office…
      </div>
    ),
  }
);

// If the Pixi scene throws, fall back to a full-width event feed instead of a
// white page — the raw stream is the honesty proof and works without the floor.
class SceneBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

export default function Page() {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100vw',
        height: '100vh',
        background: CREAM,
        fontFamily: MONO,
      }}
    >
      <MissionBar />

      <main style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {/* Left 65% — Pixi floor, with crash fallback to the event feed. */}
        <section
          style={{
            flexBasis: '65%',
            minWidth: 0,
            borderRight: `2px solid ${INK}`,
            position: 'relative',
            background: CREAM_100,
          }}
        >
          <SceneBoundary
            fallback={
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  overflowY: 'auto',
                  padding: 16,
                  boxSizing: 'border-box',
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: 1.5,
                    color: INK_500,
                    marginBottom: 10,
                  }}
                >
                  scene offline · showing the raw event stream
                </div>
                <Hud />
              </div>
            }
          >
            <OfficeFloor />
          </SceneBoundary>
        </section>

        {/* Right 35% — HUD + artifact, scrollable. */}
        <aside
          style={{
            flexBasis: '35%',
            minWidth: 320,
            overflowY: 'auto',
            padding: 14,
            boxSizing: 'border-box',
            background: CREAM_200,
          }}
        >
          <ArtifactCard />
          <Hud />
        </aside>
      </main>

      <footer
        style={{
          borderTop: `2px solid ${INK}`,
          padding: '6px 16px',
          fontSize: 11,
          color: INK_500,
          background: CREAM_100,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        Powered by Google Gemini · gemini-3-pro-preview / 2.5-flash / 2.0-flash / flash-lite ·
        nothing on this floor is scripted
      </footer>

      {/* First-visit intro + always-available '?' reopen (both fixed-position,
          so they don't affect the floor/HUD flex layout above). */}
      <IntroOverlay />
      <IntroReopenButton />
    </div>
  );
}
