import type { Prisma } from "@reintersect/database";
import type { Option } from "effect";

export type ChainRowKind = Prisma.ChatArchiveMessageModel["kind"];

export type ChainChannelKind = Prisma.ChatImportChannelModel["kind"];

export interface ChainRow {
  readonly id: string;
  readonly sourceMessageId: string;
  readonly sourceThreadId: string | null;
  readonly replyToSourceMessageId: string | null;
  readonly kind: ChainRowKind;
  readonly createdAt: Date;
  readonly human: boolean;
  readonly promoted: boolean;
  readonly chainThreadId: string | null;
  readonly checked: boolean;
}

export interface ReplyChain {
  readonly root: ChainRow;
  readonly members: ReadonlyArray<ChainRow>;
  readonly threadStarter: Option.Option<ChainRow>;
  readonly chainThreadId: string;
}

export interface ChainChannel {
  readonly sourceChannelId: string;
  readonly name: string;
  readonly kind: ChainChannelKind;
  readonly categoryName: string | null;
}

export interface ChainMessageDetail {
  readonly author: string;
  readonly text: string;
  readonly attachments: number;
}

export interface ReplyChainVerdictAnswers {
  readonly conversation: number;
  readonly smallTalk: number;
  readonly substance: number;
}

export interface ReplyChainVerdict {
  readonly answers: ReplyChainVerdictAnswers;
  readonly accepted: boolean;
  readonly model: string;
  readonly inputTokens: number;
  readonly latencyMs: number;
}

export interface ReplyChainOutcome {
  readonly candidates: number;
  readonly accepted: number;
  readonly attachedToThreads: number;
  readonly failed: number;
}
