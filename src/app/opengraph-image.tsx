import { ImageResponse } from 'next/og';

// Next 14 app-dir convention: this file generates the OG/Twitter card image
// at /opengraph-image. Edge runtime, ImageResponse (Satori). No custom font
// fetch — system monospace keeps the build hermetic and the render fast.
export const runtime = 'edge';
export const alt = 'The Office of Agents — real Gemini agents, nothing scripted';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Token mirrors (kept literal — Satori can't read CSS vars).
const INK = '#1A1320';
const CREAM = '#FFF8E7';
const CREAM_DIM = '#A899B5';
const CORAL = '#FF6B6B';

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '72px 88px',
          backgroundColor: INK,
          fontFamily: 'monospace',
          // subtle scanline-ish texture via layered linear gradient
          backgroundImage:
            'linear-gradient(rgba(255,248,231,0.03) 1px, transparent 1px)',
          backgroundSize: '100% 4px',
        }}
      >
        {/* chunky cream frame, no border-radius */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            border: `6px solid ${CREAM}`,
            padding: '52px 60px',
          }}
        >
          {/* coral FALSE. stamp — the watchdog accent */}
          <div
            style={{
              display: 'flex',
              alignSelf: 'flex-start',
              backgroundColor: CORAL,
              color: INK,
              fontSize: 30,
              fontWeight: 700,
              letterSpacing: 6,
              padding: '8px 20px',
              marginBottom: 40,
              transform: 'rotate(-3deg)',
            }}
          >
            FALSE.
          </div>

          <div
            style={{
              display: 'flex',
              color: CREAM,
              fontSize: 78,
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: 2,
            }}
          >
            THE OFFICE OF AGENTS
          </div>

          <div
            style={{
              display: 'flex',
              color: CREAM_DIM,
              fontSize: 34,
              marginTop: 28,
              letterSpacing: 1,
            }}
          >
            real Gemini agents · nothing scripted
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
