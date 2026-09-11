import type {
  DemoAgentReveal,
  DemoFocus,
  DemoPane,
  DemoState,
  DemoView,
} from "$lib/components/homepage/product/types";

export const AGENT_REVEALS: readonly DemoAgentReveal[] = [
  "assistant",
  "openingChain",
  "read",
  "repository",
  "file",
  "leo",
  "sam",
  "reaction",
  "response",
  "responseChain",
  "edit",
  "testFile",
  "command",
  "terminal",
  "result",
  "download",
  "pullRequest",
];

export const EMPTY_FOCUS: DemoFocus = {
  target: null,
  spotlight: false,
  opacity: 0,
  cameraProgress: 0,
  key: "",
  ready: false,
};

const emptyLayers = (): Record<DemoView, number> => ({
  compose: 0,
  source: 0,
  conversation: 1,
  agent: 0,
  github: 0,
});

export const emptyAgentReveals = (): Record<DemoAgentReveal, number> => ({
  assistant: 0,
  openingChain: 0,
  read: 0,
  repository: 0,
  file: 0,
  leo: 0,
  sam: 0,
  reaction: 0,
  response: 0,
  responseChain: 0,
  edit: 0,
  testFile: 0,
  command: 0,
  terminal: 0,
  result: 0,
  download: 0,
  pullRequest: 0,
});

export const completeAgentReveals = (): Record<DemoAgentReveal, number> =>
  Object.fromEntries(AGENT_REVEALS.map((id) => [id, 1])) as Record<DemoAgentReveal, number>;

export const conversationPane = (target = "document-top", position = 0, travel = 0): DemoPane => ({
  from: "document-top",
  target,
  fromPosition: 0,
  position,
  travel,
});

export const createState = (elapsedMs: number, overrides: Partial<DemoState> = {}): DemoState => ({
  elapsedMs,
  view: "conversation",
  replyCount: 0,
  replyCountProgress: 1,
  decision: false,
  decisionContext: false,
  citation: null,
  agentPhase: "request",
  highlightReply: null,
  relatedProgress: 0,
  replyReveals: [0, 0, 0, 0],
  subreplyProgress: 0,
  typingProgress: 0,
  clarificationProgress: 0,
  clarificationRingAlpha: 0,
  clarificationSeenProgress: 0,
  decisionInsertionProgress: 0,
  pendingEntranceProgress: 0,
  decisionPhase: "none",
  decisionProgress: 0,
  actionsProgress: 1,
  contextProgress: 0,
  decisionMenuProgress: 0,
  updateProgress: 0,
  updatedDecisionProgress: 0,
  updatedRingAlpha: 0,
  updatedNoteSurface: 1,
  agentCardProgress: 0,
  agentElapsedMs: 0,
  agentTokenElapsed: { opening: 0, response: 0, result: 0 },
  agentReveals: emptyAgentReveals(),
  agentScroll: 0,
  statusProgress: 0,
  citationProgress: 0,
  focus: EMPTY_FOCUS,
  pane: conversationPane(),
  layers: emptyLayers(),
  ...overrides,
});
