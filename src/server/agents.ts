import type { AgentDecl } from '@/contract/events';

export const ROSTER: AgentDecl[] = [
  {
    id: 'michael',
    name: 'Michael',
    role: 'planner',
    character: 'michael',
    accent: 'lemon',
    model: 'gemini-3-pro-preview',
    description: "World's best boss",
  },
  {
    id: 'jim',
    name: 'Jim',
    role: 'worker',
    character: 'jim',
    accent: 'sky',
    model: 'gemini-2.5-flash',
    description: 'Salesman, prankster',
  },
  {
    id: 'pam',
    name: 'Pam',
    role: 'worker',
    character: 'pam',
    accent: 'peach',
    model: 'gemini-2.5-flash',
    description: 'Receptionist, artist',
  },
  {
    id: 'dwight',
    name: 'Dwight',
    role: 'watchdog',
    character: 'dwight',
    accent: 'coral',
    model: 'gemini-2.0-flash',
    description: 'Assistant (to the) RM',
  },
  {
    id: 'kevin',
    name: 'Kevin',
    role: 'summarizer',
    character: 'kevin',
    accent: 'mint',
    model: 'gemini-2.5-flash-lite',
    description: 'Accounting',
  },
];

export const AGENTS: Record<string, AgentDecl> = Object.fromEntries(
  ROSTER.map((a) => [a.id, a]),
);

export const MICHAEL = AGENTS.michael;
export const JIM = AGENTS.jim;
export const PAM = AGENTS.pam;
export const DWIGHT = AGENTS.dwight;
export const KEVIN = AGENTS.kevin;
