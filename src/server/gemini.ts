import { GoogleGenAI } from '@google/genai';
import type { ModelId } from '@/contract/events';

let _ai: GoogleGenAI | null = null;
function client(): GoogleGenAI {
  if (!_ai) _ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return _ai;
}

export interface GenSource {
  title: string;
  url: string;
}

export interface GenResult {
  text: string;
  sources: GenSource[];
  usage: { promptTokens: number; outputTokens: number };
}

export interface GenRequest {
  model: ModelId;
  system?: string;
  prompt: string;
  tools?: any[]; // e.g. [{ googleSearch: {} }]
  schema?: any; // responseSchema -> implies application/json
}

// Thin wrapper over generateContent. Throws on hard failure so callers
// (rateQueue) can catch, detect 429, and fall back. Never swallows here.
export async function generate(req: GenRequest): Promise<GenResult> {
  const config: any = {};
  if (req.system) config.systemInstruction = req.system;
  if (req.tools) config.tools = req.tools;
  if (req.schema) {
    config.responseMimeType = 'application/json';
    config.responseSchema = req.schema;
  }

  const resp = await client().models.generateContent({
    model: req.model,
    contents: req.prompt,
    config,
  });

  const text = resp.text ?? '';

  const sources: GenSource[] = [];
  const chunks =
    resp.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  for (const c of chunks) {
    const uri = c?.web?.uri;
    if (uri) sources.push({ url: uri, title: c?.web?.title || uri });
  }

  const um = resp.usageMetadata;
  return {
    text,
    sources,
    usage: {
      promptTokens: um?.promptTokenCount ?? 0,
      outputTokens: um?.candidatesTokenCount ?? 0,
    },
  };
}
