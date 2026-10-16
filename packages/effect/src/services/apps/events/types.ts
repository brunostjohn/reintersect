import type {
  ConversationChangeSource,
  ConversationPhase,
} from "@reintersect/database/generatedClient";
import type { Option } from "effect";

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
