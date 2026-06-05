# The Office of Agents

**Real Gemini agents doing real work on a pixel office floor. Four models routed by task, a watchdog that catches lying agents, nothing scripted.**

`Next.js 14` · `Gemini API` · `SSE event stream` · `PixiJS` · built at a Google AI hackathon

---

## Try it

**Live:** https://office-of-agents-aws2fu4jx-shais-projects-be083a1f.vercel.app

Give the office a mission — e.g. *"Research the 2026 SEBI rules on AI trading and produce a one-page brief"* — and watch the agents walk to the web station, search, think in bubbles, hand work to each other, and ship an artifact. Every pixel of motion is a real server event.

There's also an **audit drill**: a mission can be run through the watchdog with the honesty check forced on, so you can watch the watchdog stamp a **`RED`** verdict in real time. It's not a fake demo — it exercises the exact same generic rule that runs on every real mission (see below).

## The honesty law

The floor and the HUD render **only real events from the real pipeline.** There is no client-side scripting, no canned animation, no "for the demo" path. The scene is a *pure projection* of the server's event stream:

> server emits `AgentEvent`s → SSE → projector → Zustand store → PixiJS floor

If a walk, a thought bubble, a tool trip, or a verdict shows up on screen, the server actually emitted it. Kill the stream and the floor goes quiet — because there's nothing else driving it.

## The watchdog

The headline mechanism. After a worker claims a task is done, a **watchdog agent** reads the actual event log for that task and renders a verdict — `GREEN` / `YELLOW` / `RED` — citing the number of tool calls it found as evidence.

The hard rule, in `src/server/watchdog.ts`:

> **Zero tool calls logged ⇒ instant `RED`. No LLM is even consulted.**

An agent cannot claim it "researched" something and produce nothing in the event log. The watchdog catches the lie from the log itself, not from the agent's word. When tool calls *do* exist, the model reviews the work and can only return `GREEN`/`YELLOW`/`RED` — anything malformed degrades to `YELLOW`, so the watchdog never fabricates a hard pass or fail.

## Model routing

Four Gemini models, each picked for what the role actually needs — reasoning at the top, cheap-and-fast at the edges:

| Role | Model | Why |
|------|-------|-----|
| **Planner** | `gemini-3-pro-preview` | Decomposes the mission, builds the roster, assigns tasks — the heaviest reasoning step. |
| **Workers** | `gemini-2.5-flash` + Google Search grounding | Do the legwork: search, read, write. Fast, grounded, parallel. |
| **Watchdog** | `gemini-2.0-flash` | Cheap, fast auditor — reviews the event log and stamps a verdict. |
| **Summarizer** | `gemini-2.5-flash-lite` | Folds the work into the final artifact at the lowest cost. |

The model assigned to every call is itself a contract field (`ModelId` in `src/contract/events.ts`) and surfaces live in the HUD — so you can see *which* model is thinking, and watch a fallback if a model gets rate-limited.

## Architecture

```
POST /api/mission ──(SSE)──▶ sseClient ──▶ projector ──▶ Zustand store ──▶ PixiJS office floor
                                                              │
                                                              └──▶ HUD + artifact card
```

- **`src/contract/events.ts`** is the seam — a frozen, additive-only `AgentEvent` union that both the server emitter and the client projector import. Server and client never share anything else.
- **Store is truth. The scene is a pure projection.** The projector translates events into store state; PixiJS reads store state and draws. The floor holds no source-of-truth of its own.
- The office floor is ported from **munder-difflin**, so the agent states (`idle`/`thinking`/`working`/`waiting`/`blocked`/`success`) and message envelope colors mapped straight onto an existing pixel scene with zero new states.

## Run it locally

```bash
cp .env.example .env.local   # paste your Google AI Studio key into GEMINI_API_KEY
npm i
npm run dev
```

Get a key at [Google AI Studio](https://aistudio.google.com/apikey).

## Build story

Built in **~40 minutes by a parallel agent fleet** at a Google AI hackathon — multiple coding agents working concurrently against the frozen `events.ts` contract, each owning a slice of the stack (server orchestration, the projector, the Pixi floor, the HUD, meta polish) and integrated at the seam.

## Attribution

- Office scene adapted from **munder-difflin** (MIT).
- Tileset art by **LimeZu** (free version, **non-commercial use only**) — see [`public/tilesets/LIMEZUASSETS-LICENSE.txt`](public/tilesets/LIMEZUASSETS-LICENSE.txt).
- Agents powered by **Google Gemini** via Google AI Studio.
