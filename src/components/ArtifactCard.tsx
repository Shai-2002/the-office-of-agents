'use client';

import { useState } from 'react';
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

// Only http(s)/mailto links are clickable. Model output is untrusted, so a
// `javascript:`/`data:` URL must never become a live href (XSS guard). Returns
// undefined for anything unsafe so the source renders as plain text instead.
function safeHref(url: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  // Allow protocol-relative and root/relative paths.
  if (trimmed.startsWith('//') || trimmed.startsWith('/')) return trimmed;
  try {
    const proto = new URL(trimmed).protocol.toLowerCase();
    return proto === 'http:' || proto === 'https:' || proto === 'mailto:'
      ? trimmed
      : undefined;
  } catch {
    // No scheme at all (e.g. "sebi.gov.in/x") — treat as https.
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) return `https://${trimmed}`;
    return undefined;
  }
}

// Bare domain label for a source link, e.g. "https://www.sebi.gov.in/x" -> "sebi.gov.in".
// Defensive: never throws on malformed URLs; falls back to the raw string.
function domainLabel(url: string): string {
  if (!url) return '';
  try {
    const host = new URL(url).hostname;
    return host.replace(/^www\./, '');
  } catch {
    return url.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0] || url;
  }
}

// Filesystem-safe slug derived from the artifact title.
function slugify(title: string): string {
  const base = (title || 'artifact')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || 'artifact';
}

// Rebuild a plain-markdown document (body + a Sources section) for the .md download.
function toMarkdownDoc(
  title: string,
  body: string,
  sources?: { title: string; url: string }[]
): string {
  let out = `# ${title}\n\n${body}\n`;
  if (sources && sources.length > 0) {
    out += `\n## Sources\n\n`;
    sources.forEach((s, i) => {
      const label = s.title || s.url;
      const href = safeHref(s.url);
      // Only emit a markdown link for a safe scheme; otherwise plain text so the
      // exported file can never carry a javascript:/data: link.
      out += href ? `${i + 1}. [${label}](${href})\n` : `${i + 1}. ${label}\n`;
    });
  }
  return out;
}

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

// Shared style for the small pixel action buttons in the header.
const actionBtnStyle: React.CSSProperties = {
  fontFamily: MONO,
  fontSize: 10,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: 0.8,
  padding: '3px 7px',
  color: INK,
  background: PAPER,
  border: `2px solid ${INK}`,
  borderRadius: 0,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

export default function ArtifactCard() {
  const artifact = useHud((s) => s.artifact);
  const [copied, setCopied] = useState(false);

  if (!artifact) return null;

  const kindColor = KIND_COLOR[artifact.kind] ?? CREAM_200;
  const isRestored = artifact.seq === -1;

  const onCopy = async () => {
    const doc = toMarkdownDoc(artifact.title, artifact.body, artifact.sources);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(doc);
      } else {
        // Fallback for browsers without async clipboard access.
        const ta = document.createElement('textarea');
        ta.value = doc;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard blocked — leave the label unchanged rather than lie.
    }
  };

  const onSave = () => {
    try {
      const doc = toMarkdownDoc(artifact.title, artifact.body, artifact.sources);
      const blob = new Blob([doc], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slugify(artifact.title)}.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch {
      // Download blocked — no-op.
    }
  };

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
          flexWrap: 'wrap',
          gap: 8,
          padding: '8px 10px',
          background: CREAM_100,
          borderBottom: `2px solid ${INK}`,
        }}
      >
        <span style={{ fontSize: 14, fontWeight: 700, flex: 1, minWidth: 120 }}>
          {artifact.title}
        </span>

        <button type="button" onClick={onCopy} style={actionBtnStyle} title="Copy as markdown">
          {copied ? 'copied!' : '[COPY]'}
        </button>
        <button type="button" onClick={onSave} style={actionBtnStyle} title="Download as .md file">
          [SAVE .MD]
        </button>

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

      {isRestored && (
        <div
          style={{
            fontSize: 10,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: 1,
            color: INK_500,
            padding: '4px 12px',
            background: CREAM_200,
            borderBottom: `2px solid ${INK}`,
          }}
        >
          restored from past missions · saved on this device
        </div>
      )}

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
              marginBottom: 7,
            }}
          >
            Sources · {artifact.sources.length}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {artifact.sources.map((s, i) => {
              const domain = domainLabel(s.url);
              const href = safeHref(s.url);
              const rowStyle: React.CSSProperties = {
                display: 'flex',
                alignItems: 'baseline',
                gap: 8,
                fontSize: 12,
                lineHeight: 1.4,
                color: INK,
                textDecoration: 'none',
                padding: '5px 7px',
                background: PAPER,
                border: `2px solid ${INK}`,
              };
              // Untrusted URL with no safe scheme — render inert (no live href).
              const Row: React.ElementType = href ? 'a' : 'div';
              return (
                <Row
                  key={i}
                  {...(href ? { href, target: '_blank', rel: 'noopener noreferrer' } : {})}
                  style={rowStyle}
                >
                  <span
                    style={{
                      fontWeight: 700,
                      fontSize: 10,
                      flexShrink: 0,
                      padding: '1px 5px',
                      background: SKY,
                      border: `1.5px solid ${INK}`,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {i + 1}
                  </span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {s.title || s.url}
                  </span>
                  {domain && (
                    <span
                      style={{
                        fontSize: 10,
                        color: INK_500,
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      {domain}
                    </span>
                  )}
                </Row>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
