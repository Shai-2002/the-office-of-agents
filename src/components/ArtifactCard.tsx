'use client';

import { useHud } from '@/client/useHud';

const MONO = "var(--cth-font-mono, var(--font-mono, 'IBM Plex Mono', ui-monospace, monospace))";
const INK = 'var(--cth-ink-900, var(--ink-900, #2a2a2a))';
const INK_500 = 'var(--cth-ink-500, var(--ink-500, #6b6657))';
const CREAM_100 = 'var(--cth-cream-100, var(--cream-100, #f5efe0))';
const CREAM_200 = 'var(--cth-cream-200, var(--cream-200, #efe7d3))';
const PAPER = 'var(--cth-paper-100, var(--paper-100, #ffffff))';
const SKY = 'var(--cth-sky, var(--sky, #8ec5e8))';
const MINT = 'var(--cth-mint, var(--mint, #8fd9b6))';
const LILAC = 'var(--cth-lilac, var(--lilac, #c4a8e0))';

const KIND_COLOR: Record<string, string> = {
  brief: MINT,
  report: SKY,
  note: LILAC,
};

// Render inline **bold** and `code` to plain JSX without any deps.
function inline(text: string, keyBase: string) {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**')) {
      out.push(
        <strong key={`${keyBase}-b${i}`} style={{ color: INK }}>
          {tok.slice(2, -2)}
        </strong>
      );
    } else {
      out.push(
        <code
          key={`${keyBase}-c${i}`}
          style={{ background: CREAM_200, padding: '0 3px', fontFamily: MONO }}
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    last = m.index + tok.length;
    i++;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// Minimal markdown: headers (#/##/###), bullets (-/*), ordered (1.), paragraphs.
function renderMarkdown(body: string): React.ReactNode[] {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let para: string[] = [];
  let bullets: string[] = [];
  let ordered: string[] = [];
  let key = 0;

  const flushPara = () => {
    if (para.length) {
      const txt = para.join(' ');
      blocks.push(
        <p key={`p${key++}`} style={{ margin: '0 0 8px', lineHeight: 1.5, color: INK }}>
          {inline(txt, `p${key}`)}
        </p>
      );
      para = [];
    }
  };
  const flushBullets = () => {
    if (bullets.length) {
      blocks.push(
        <ul key={`u${key++}`} style={{ margin: '0 0 8px', paddingLeft: 18, lineHeight: 1.5 }}>
          {bullets.map((b, i) => (
            <li key={i}>{inline(b, `u${key}-${i}`)}</li>
          ))}
        </ul>
      );
      bullets = [];
    }
  };
  const flushOrdered = () => {
    if (ordered.length) {
      blocks.push(
        <ol key={`o${key++}`} style={{ margin: '0 0 8px', paddingLeft: 20, lineHeight: 1.5 }}>
          {ordered.map((b, i) => (
            <li key={i}>{inline(b, `o${key}-${i}`)}</li>
          ))}
        </ol>
      );
      ordered = [];
    }
  };
  const flushAll = () => {
    flushPara();
    flushBullets();
    flushOrdered();
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();

    if (trimmed === '') {
      flushAll();
      continue;
    }

    const h = /^(#{1,3})\s+(.*)$/.exec(trimmed);
    if (h) {
      flushAll();
      const level = h[1].length;
      const size = level === 1 ? 18 : level === 2 ? 15 : 13;
      blocks.push(
        <div
          key={`h${key++}`}
          style={{
            fontSize: size,
            fontWeight: 700,
            margin: '10px 0 6px',
            color: INK,
            letterSpacing: 0.3,
          }}
        >
          {inline(h[2], `h${key}`)}
        </div>
      );
      continue;
    }

    const ol = /^\d+[.)]\s+(.*)$/.exec(trimmed);
    if (ol) {
      flushPara();
      flushBullets();
      ordered.push(ol[1]);
      continue;
    }

    const ul = /^[-*]\s+(.*)$/.exec(trimmed);
    if (ul) {
      flushPara();
      flushOrdered();
      bullets.push(ul[1]);
      continue;
    }

    flushBullets();
    flushOrdered();
    para.push(trimmed);
  }
  flushAll();
  return blocks;
}

export default function ArtifactCard() {
  const artifact = useHud((s) => s.artifact);
  if (!artifact) return null;

  const kindColor = KIND_COLOR[artifact.kind] ?? CREAM_200;

  return (
    <div
      style={{
        fontFamily: MONO,
        background: PAPER,
        border: `2px solid ${INK}`,
        marginBottom: 12,
        color: INK,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 10px',
          background: CREAM_100,
          borderBottom: `2px solid ${INK}`,
        }}
      >
        <span style={{ fontSize: 14, fontWeight: 700, flex: 1 }}>{artifact.title}</span>
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: 1,
            padding: '2px 7px',
            background: kindColor,
            border: `2px solid ${INK}`,
            whiteSpace: 'nowrap',
          }}
        >
          {artifact.kind}
        </span>
      </div>

      <div style={{ padding: '10px 12px', fontSize: 13 }}>{renderMarkdown(artifact.body)}</div>

      {artifact.sources && artifact.sources.length > 0 && (
        <div
          style={{
            padding: '8px 12px',
            borderTop: `2px solid ${INK}`,
            background: CREAM_100,
          }}
        >
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: 1,
              color: INK_500,
              marginBottom: 5,
            }}
          >
            Sources
          </div>
          <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12, lineHeight: 1.6 }}>
            {artifact.sources.map((s, i) => (
              <li key={i}>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: INK, textDecorationColor: SKY }}
                >
                  {s.title || s.url}
                </a>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
