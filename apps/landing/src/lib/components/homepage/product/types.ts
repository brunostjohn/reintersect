import type { ReactionEmoji } from "./reaction-palettes";

export type DemoView = "compose" | "source" | "conversation" | "agent" | "github";
export type DemoAgentPhase =
  | "request"
  | "starting"
  | "reading"
  | "inspecting"
  | "working"
  | "complete";
export type DemoDecisionPhase =
  | "none"
  | "gathering"
  | "extracting"
  | "composing"
  | "published"
  | "updating";
export type DemoAgentReveal =
  | "assistant"
  | "openingChain"
  | "read"
  | "repository"
  | "file"
  | "leo"
  | "sam"
  | "reaction"
  | "response"
  | "responseChain"
  | "edit"
  | "testFile"
  | "command"
  | "terminal"
  | "result"
  | "download"
  | "pullRequest";

export type DemoPersonId = "example-maya" | "example-leo" | "example-sam";

export interface DemoPerson {
  id: DemoPersonId;
  name: string;
}

export interface DemoReaction {
  emoji: ReactionEmoji;
  count: number;
}

export interface DemoReply {
  id: string;
  author: DemoPerson;
  timestamp: string;
  text: string;
  reactions: readonly DemoReaction[];
}

export interface DemoPane {
  from: string;
  target: string;
  fromPosition: number;
  position: number;
  travel: number;
  centre?: boolean;
}

export interface DemoCursor {
  from: string;
  target: string;
  trackTarget?: boolean;
  travel: number;
  press: number;
  opacity: number;
}

export interface DemoFocus {
  target: string | null;
  spotlight: boolean;
  opacity: number;
  cameraProgress: number;
  key: string;
  ready: boolean;
}

export interface DemoState {
  elapsedMs: number;
  view: DemoView;
  replyCount: number;
  replyCountProgress: number;
  decision: boolean;
  decisionContext: boolean;
  citation: "engineering" | "design" | null;
  agentPhase: DemoAgentPhase;
  highlightReply: string | null;
  relatedProgress: number;
  replyReveals: readonly number[];
  subreplyProgress: number;
  typingProgress: number;
  clarificationProgress: number;
  clarificationRingAlpha: number;
  clarificationSeenProgress: number;
  decisionInsertionProgress: number;
  pendingEntranceProgress: number;
  decisionPhase: DemoDecisionPhase;
  decisionProgress: number;
  actionsProgress: number;
  contextProgress: number;
  decisionMenuProgress: number;
  updateProgress: number;
  updatedDecisionProgress: number;
  updatedRingAlpha: number;
  updatedNoteSurface: number;
  agentCardProgress: number;
  agentElapsedMs: number;
  agentTokenElapsed: {
    opening: number;
    response: number;
    result: number;
  };
  agentReveals: Record<DemoAgentReveal, number>;
  agentScroll: number;
  statusProgress: number;
  citationProgress: number;
  focus: DemoFocus;
  pane: DemoPane;
  layers: Record<DemoView, number>;
}

export type DemoAction =
  | "compose"
  | "source"
  | "post"
  | "decide"
  | "execute"
  | "open-agent"
  | "return"
  | "toggle-related"
  | "toggle-context"
  | "close-citation"
  | "cite-engineering"
  | "cite-design"
  | "goto-engineering"
  | "goto-design";

export interface DemoProps {
  state: DemoState;
  onAction: (action: DemoAction) => void;
  compact?: boolean;
  active?: boolean;
}
