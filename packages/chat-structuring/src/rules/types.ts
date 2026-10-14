import type { Option } from "effect";
import type { ChatMessage, ConversationCard } from "#contract/index";

export interface MessageLabel {
  readonly conversation: string;
  readonly confidence: number;
  readonly provisional: boolean;
}

export interface PaneAnchor {
  readonly _tag: "Pane";
  readonly conversation: string;
}

export interface RunCardAnchor {
  readonly _tag: "RunCard";
  readonly runId: string;
  readonly conversation: Option.Option<string>;
}

export interface CallCardAnchor {
  readonly _tag: "CallCard";
  readonly callId: string;
}

export type MessageAnchor = PaneAnchor | RunCardAnchor | CallCardAnchor;

export interface LabelledContext {
  readonly recent: ReadonlyArray<ChatMessage>;
  readonly labels: ReadonlyMap<string, MessageLabel>;
  readonly anchors: ReadonlyMap<string, MessageAnchor>;
}

export type Tier0Rule = "pinned" | "card" | "inlineReply" | "reference" | "greeting";

export interface PlacementBatch {
  readonly batchId: string;
  readonly position: Option.Option<number>;
  readonly inBatchRef: Option.Option<string>;
}

export interface Placement {
  readonly messageId: string;
  readonly conversation: string;
  readonly confidence: number;
  readonly provisional: boolean;
  readonly pinned: boolean;
  readonly overridable: boolean;
  readonly source: string;
  readonly batch: Option.Option<PlacementBatch>;
}

export interface Tier0Options {
  readonly message: ChatMessage;
  readonly liveCards: ReadonlyArray<ConversationCard>;
  readonly context: LabelledContext;
  readonly mode?: "all" | "firm";
}
