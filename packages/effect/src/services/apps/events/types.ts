import type {
  ConversationChangeSource,
  ConversationPhase,
} from "@reintersect/database/generatedClient";
import { type Option, Schema } from "effect";

export const AppConversationBaselineSchema = Schema.Struct({
  title: Schema.String,
  line: Schema.NullOr(Schema.String),
  phase: Schema.String,
  label: Schema.NullOr(Schema.String),
  waitingOn: Schema.Array(Schema.String),
});

export type AppConversationBaseline = typeof AppConversationBaselineSchema.Type;

export interface AppConversationWaitingOn {
  readonly memberId: string;
  readonly name: string;
}

export interface AppConversationAgreement {
  readonly statement: string;
  readonly messageId: string | null;
  readonly sourceMessageIds: ReadonlyArray<string>;
}

export interface AppConversationSnapshot {
  readonly postId: string;
  readonly teamId: string;
  readonly title: string;
  readonly titleSource: ConversationChangeSource;
  readonly line: string | null;
  readonly phase: ConversationPhase;
  readonly phaseSource: ConversationChangeSource;
  readonly label: string | null;
  readonly waitingOn: ReadonlyArray<AppConversationWaitingOn>;
  readonly agreement: Option.Option<AppConversationAgreement>;
  readonly revision: number;
  readonly merged: boolean;
}
