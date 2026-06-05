'use client';

import { useHud, ROLE_MODELS } from '@/client/useHud';
import type { AgentEvent } from '@/contract/events';

const MONO = "var(--cth-font-mono, var(--font-mono, 'IBM Plex Mono', ui-monospace, monospace))";
const INK = 'var(--cth-ink-900, var(--ink-900, #2a2a2a))';
const INK_500 = 'var(--cth-ink-500, var(--ink-500, #6b6657))';
const CREAM = 'var(--cth-cream-50, var(--cream-50, #fbf7ec))';
const CREAM_100 = 'var(--cth-cream-100, var(--cream-100, #f5efe0))';
const CREAM_200 = 'var(--cth-cream-200, var(--cream-200, #efe7d3))';
const PAPER = 'var(--cth-paper-100, var(--paper-100, #ffffff))';
const CORAL = 'var(--cth-coral, var(--coral, #e8705f))';
const CORAL_LIGHT = 'var(--cth-coral-light, var(--coral-light, #f9dcd6))';
const MINT = 'var(--cth-mint, var(--mint, #8fd9b6))';
const LEMON = 'var(--cth-lemon, var(--lemon, #f2d57e))';
const SKY = 'var(--cth-sky, var(--sky, #8ec5e8))';
const LILAC = 'var(--cth-lilac, var(--lilac, #c4a8e0))';

const STATUS_COLOR: Record<string, string> = {
  queued: INK_500,
  running: SKY,
  done: MINT,
  rate_limited: LEMON,
  fallback: CORAL,
};

function Panel({
  title,
  children,
  accent,
}: {
  title: string;
  children: React.ReactNode;
  accent?: string;
}) {
  return (
    <div
      style={{
        background: PAPER,
        border: `2px solid ${INK}`,
        marginBottom: 12,
      }}
    >
      <div
        style={{
          fontFamily: MONO,
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: 1.5,
          textTransform: 'uppercase',
          color: INK,
          background: accent ?? CREAM_200,
          borderBottom: `2px solid ${INK}`,
          padding: '5px 10px',
        }}
      >
        {title}
      </div>
      <div style={{ padding: 10 }}>{children}</div>
    </div>
  );
}

function Dot({ color }: { color: string }) {
  return (
    <span
      style={{
        display: 'inline-block',
        width: 9,
        height: 9,
        background: color,
        border: `1.5px solid ${INK}`,
        marginRight: 7,
        verticalAlign: 'middle',
      }}
    />
  );
}

// One terse line per raw event for the honesty feed.
function eventLine(e: AgentEvent): { tag: string; text: string; color?: string } {
  switch (e.type) {
    case 'mission_started':
      return { tag: 'MISSION', text: `started · ${e.roster.length} agents`, color: MINT };
    case 'mission_ended':
      return {
        tag: 'MISSION',
        text: `ended · ${e.status}${e.reason ? ' · ' + e.reason : ''}`,
        color: e.status === 'complete' ? MINT : CORAL,
      };
    case 'agent_state':
      return {
        tag: 'STATE',
        text: `${e.agentId} → ${e.status}${e.action ? ' · ' + e.action : ''}`,
      };
    case 'message':
      return {
        tag: 'MSG',
        text: `${e.from}→${e.to} [${e.act}] ${e.subject} (hop ${e.hops})`,
        color: SKY,
      };
    case 'tool_call':
      return {
        tag: 'TOOL',
        text: `${e.agentId} ${e.tool}@${e.station} ${e.status}${
          e.resultSummary ? ' · ' + e.resultSummary : ''
        }`,
        color: LILAC,
      };
    case 'verdict':
      return {
        tag: 'AUDIT',
        text: `${e.watchdogId} judged ${e.auditedAgentId}: ${e.verdict}`,
        color: e.verdict === 'RED' ? CORAL : e.verdict === 'YELLOW' ? LEMON : MINT,
      };
    case 'token':
      return {
        tag: 'TOKEN',
        text: `${e.agentId} +${e.promptTokens + e.outputTokens} (${e.cumulativeTotal} total)`,
      };
    case 'model_call':
      return {
        tag: 'MODEL',
        text: `${e.agentId} ${e.model} ${e.status}${
          e.fallbackFrom ? ' ← ' + e.fallbackFrom : ''
        }`,
        color: STATUS_COLOR[e.status],
      };
    case 'artifact':
      return { tag: 'ARTIFACT', text: `${e.kind}: ${e.title}`, color: MINT };
    default:
      return { tag: 'EVENT', text: '' };
  }
}

export default function Hud() {
  const tokensTotal = useHud((s) => s.tokensTotal);
  const perModel = useHud((s) => s.perModel);
  const hops = useHud((s) => s.hops);
  const verdicts = useHud((s) => s.verdicts);
  const events = useHud((s) => s.events);

  const feed = events.slice(-30).reverse();
  const recentVerdicts = verdicts.slice(-6).reverse();

  return (
    <div style={{ fontFamily: MONO, color: INK }}>
      {/* Token burn + hops */}
      <Panel title="Token Burn" accent={LEMON}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
          <span
            style={{
              fontSize: 38,
              fontWeight: 700,
              lineHeight: 1,
              fontVariantNumeric: 'tabular-nums',
              letterSpacing: -1,
            }}
          >
            {tokensTotal.toLocaleString()}
          </span>
          <span style={{ fontSize: 11, color: INK_500, textTransform: 'uppercase' }}>
            tokens
          </span>
          <span
            style={{
              marginLeft: 'auto',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            {hops} <span style={{ fontSize: 10, color: INK_500 }}>HOPS</span>
          </span>
        </div>
      </Panel>

      {/* Model routing table */}
      <Panel title="Model Routing">
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <tbody>
            {ROLE_MODELS.map(({ role, label, model }) => {
              const entry = perModel[model];
              const status = entry?.status ?? 'queued';
              const color = STATUS_COLOR[status] ?? INK_500;
              return (
                <tr key={role} style={{ borderTop: `1px solid ${CREAM_200}` }}>
                  <td style={{ padding: '4px 0', fontWeight: 700, width: 86 }}>{label}</td>
                  <td style={{ padding: '4px 6px', color: INK_500 }}>{model}</td>
                  <td style={{ padding: '4px 0', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <Dot color={color} />
                    <span style={{ fontSize: 10, textTransform: 'uppercase', color }}>
                      {status}
                    </span>
                    {entry && entry.calls > 0 && (
                      <span style={{ fontSize: 10, color: INK_500, marginLeft: 6 }}>
                        {entry.calls}×
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>

      {/* Verdicts */}
      <Panel title="Watchdog Verdicts" accent={CORAL_LIGHT}>
        {recentVerdicts.length === 0 ? (
          <div style={{ fontSize: 12, color: INK_500 }}>No audits yet.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {recentVerdicts.map((v) => {
              const red = v.verdict === 'RED';
              const yellow = v.verdict === 'YELLOW';
              return (
                <div
                  key={`${v.taskId}-${v.seq}`}
                  style={{
                    fontSize: 12,
                    padding: '6px 8px',
                    background: red ? CORAL_LIGHT : CREAM_100,
                    border: `2px solid ${red ? CORAL : INK}`,
                    color: red ? CORAL : INK,
                  }}
                >
                  <strong
                    style={{
                      color: red ? CORAL : yellow ? INK : INK,
                      letterSpacing: 1,
                    }}
                  >
                    {v.verdict}
                  </strong>{' '}
                  <span style={{ color: INK_500 }}>
                    {v.watchdogId} · {v.toolCallCount} calls cited
                  </span>
                  <div style={{ marginTop: 2, color: red ? CORAL : INK }}>{v.evidence}</div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      {/* Raw event feed — the honesty proof + fallback */}
      <Panel title="Raw Event Stream">
        <div
          style={{
            maxHeight: 260,
            overflowY: 'auto',
            background: CREAM,
            border: `1.5px solid ${INK}`,
            padding: 6,
            fontSize: 11,
            lineHeight: 1.5,
          }}
        >
          {feed.length === 0 ? (
            <div style={{ color: INK_500 }}>Awaiting the event stream…</div>
          ) : (
            feed.map((e, i) => {
              const line = eventLine(e);
              return (
                <div
                  key={`${e.seq}-${i}`}
                  style={{
                    display: 'flex',
                    gap: 6,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  <span style={{ color: INK_500, width: 34, flexShrink: 0 }}>
                    {String(e.seq).padStart(3, '0')}
                  </span>
                  <span
                    style={{
                      fontWeight: 700,
                      width: 62,
                      flexShrink: 0,
                      color: line.color ?? INK,
                    }}
                  >
                    {line.tag}
                  </span>
                  <span
                    style={{
                      color: INK,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {line.text}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </Panel>
    </div>
  );
}
