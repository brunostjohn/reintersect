import type {
  ChatMessage,
  ConversationCard,
  ConversationEvent,
  People,
  StatusSet,
} from "@reintersect/chat-structuring/contract";
import type {
  ActedMessage,
  AgreementClear,
  ReactionEvidence,
  SettledAskMark,
  TimedReaction,
} from "@reintersect/chat-structuring/status";
import type {
  ConversationChangeSource,
  ConversationPhase,
} from "@reintersect/effect/schema/circleChat";
import type { Array, Option } from "effect";
import type { OpenExternalWait } from "#circleChat/cards/externalWaits";
import type { DerivedAsks } from "#circleChat/load/cards";
import type { CircleScope, CircleSkipReason, StructuringMessage } from "#circleChat/types";

export type CardTaskKind = "title" | "line" | "status" | "settled";

export type CardTaskOutcome =
  | "applied"
  | "logged"
  | "skipped_person"
  | "stale"
  | "failed"
  | "unavailable"
  | "overridden";

export interface CardState {
  readonly titleText: string;
  readonly titleSource: ConversationChangeSource;
  readonly phase: ConversationPhase;
  readonly phaseSource: ConversationChangeSource;
  readonly phaseChangedAtMs: number;
  readonly circleStatusId: string | null;
  readonly revision: number;
  readonly agreedMessageId: string | null;
  readonly agreedAtMs: number | null;
  readonly lastMessageAtMs: number;
  readonly createdAtMs: number;
  readonly decided: boolean;
  readonly waitingOn: ReadonlyArray<string>;
  readonly waitingOnRoom: boolean;
}

export type CarriedRoom = "none" | "held" | "heard";

export type InferredBy = "rules" | "status" | "settled";

export interface ActedAsks extends Pick<DerivedAsks, "waitingOn" | "evidence" | "roomAsks"> {
  readonly acted: ReadonlyArray<ActedMessage>;
}

export interface CardContext {
  readonly circle: CircleScope;
  readonly state: CardState;
  readonly agreementCleared: Option.Option<AgreementClear>;
  readonly heardSinceMs: number;
  readonly card: ConversationCard;
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly reactions: ReadonlyArray<ReactionEvidence>;
  readonly timedReactions: ReadonlyArray<TimedReaction>;
  readonly lastSettledAsk: Option.Option<SettledAskMark>;
  readonly lastStatusHeardMs: Option.Option<number>;
  readonly openQuestionsChanged: boolean;
  readonly engagedChanged: boolean;
  readonly rows: ReadonlyArray<StructuringMessage>;
  readonly asks: DerivedAsks;
  readonly people: People;
  readonly circleStatuses: Option.Option<StatusSet>;
  readonly statusSet: StatusSet;
  readonly events: ReadonlyArray<ConversationEvent>;
  readonly privacy: boolean;
  readonly externalWaits: ReadonlyArray<OpenExternalWait>;
}

export type ResolvableCard = Pick<
  CardContext,
  "state" | "messages" | "reactions" | "statusSet" | "heardSinceMs" | "agreementCleared"
> & { readonly asks: ActedAsks };

export interface LineMark {
  readonly heardThroughMs: number;
  readonly atMs: number;
}

export interface TitleBaseline {
  readonly messageCount: number;
  readonly atMs: number;
}

export type CardRefreshResult =
  | { readonly _tag: "Skipped"; readonly reason: CardRefreshSkipReason }
  | {
      readonly _tag: "Refreshed";
      readonly revision: number;
      readonly applied: boolean;
      readonly phaseChanged: boolean;
      readonly deferredAskAtMs: Option.Option<number>;
      readonly lineRetryAtMs: Option.Option<number>;
    };

export type CardRefreshSkipReason = CircleSkipReason | "missing_card" | "no_messages" | "busy";

export type CardStateResult =
  | { readonly _tag: "Skipped"; readonly reason: CardRefreshSkipReason }
  | {
      readonly _tag: "Refreshed";
      readonly revision: number;
      readonly applied: boolean;
      readonly phaseChanged: boolean;
      readonly modelled: boolean;
      readonly deferredAskAtMs: Option.Option<number>;
    };

export type CardDescribeResult =
  | { readonly _tag: "Skipped"; readonly reason: CardRefreshSkipReason | "unchanged" }
  | {
      readonly _tag: "Described";
      readonly revision: number;
      readonly applied: boolean;
      readonly titled: boolean;
      readonly lineRetryAtMs: Option.Option<number>;
    };

export interface RunCardRefreshOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly requestKey: string;
}
