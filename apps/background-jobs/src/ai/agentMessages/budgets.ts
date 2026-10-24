import type { AgentMessageBudget } from "./types.ts";

export const AGENT_MESSAGE_BUDGETS = {
  request: {},
  brief: {},
  opening: {},
  thread: { perMessage: 1500, count: 20 },
  chatWindow: { perMessage: 1200, count: 15 },
  readCircleChat: { perMessage: 1200 },
  readConversation: { perMessage: 4000 },
  readAppLog: { perMessage: 400 },
  direct: { perMessage: 2000, count: 30 },
  searchExcerpt: { perMessage: 600 },
  replyHint: { perMessage: 700 },
} as const satisfies Record<string, AgentMessageBudget>;

export const AGENT_MESSAGE_REPLY_EXCERPT_MAX_CHARS = 160;

export const AGENT_MESSAGE_LIVE_BLOCKS_MAX = 20;
