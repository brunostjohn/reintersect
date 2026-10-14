import type { Prisma } from "@reintersect/database";
import type {
  ConnectorResourceRecord,
  ExternalReferenceDetails,
  ReferenceContextReason,
  ReferenceKind,
} from "@reintersect/effect/schema";
import type { Option } from "effect";
import type { ReferenceContextDecisionInput } from "#referenceContext/pipeline";

export interface ReferenceContextPromptMemory {
  readonly key: string;
  readonly recordedOn: string;
  readonly text: string;
}

export interface ReferenceContextPromptDecision {
  readonly key: string;
  readonly outcome: string;
  readonly settledOn: string;
  readonly title: string;
}

export interface ReferenceContextPromptOptions {
  readonly circleName: string;
  readonly decisions: ReadonlyArray<ReferenceContextPromptDecision>;
  readonly facts: ReadonlyArray<string>;
  readonly kindLabel: string;
  readonly memories: ReadonlyArray<ReferenceContextPromptMemory>;
  readonly setting: ReferenceContextSetting;
  readonly sourceLabel: string;
  readonly text: string | null;
  readonly title: string;
  readonly today: string;
  readonly transcript: string;
}

export type ReferenceContextInvariantReason = Extract<
  ReferenceContextReason,
  `invariant_${string}`
>;

export interface CheckContextLineOptions {
  readonly line: string;
  readonly title: string;
}

export type QuoteSource = "model" | "fallback";

export interface GroundedQuote {
  readonly source: QuoteSource;
  readonly text: string;
}

export interface GroundedQuoteOptions {
  readonly line: string;
  readonly quote: string | null;
  readonly source: string;
  readonly thread: string;
}

export interface ContextLineCheck {
  readonly failed: (options: CheckContextLineOptions) => boolean;
  readonly reason: ReferenceContextInvariantReason;
}

export interface QuoteWindow {
  readonly score: number;
  readonly shared: number;
  readonly text: string;
}

export type ReferenceContextBodySource = "firecrawl" | "readability" | "pdf";

export interface ReferenceContextBody {
  readonly source: ReferenceContextBodySource;
  readonly text: string;
}

export interface ReferenceContextLinkedRecord {
  readonly sharedWithTeamIds: ReadonlyArray<string>;
  readonly teamId: string | null;
}

export interface ReferenceContextRecordInput {
  readonly body: Option.Option<ReferenceContextBody>;
  readonly details: ExternalReferenceDetails | undefined;
  readonly host: { readonly connected: boolean; readonly teamId: string };
  readonly linked?: ReferenceContextLinkedRecord;
  readonly nodeTitle: string | null;
  readonly record: ConnectorResourceRecord;
}

export interface ReferenceContextContent {
  readonly facts: ReadonlyArray<string>;
  readonly quotable: boolean;
  readonly text: string | null;
}

export interface ReferenceContextProjection extends ReferenceContextContent {
  readonly kind: ReferenceKind;
  readonly kindLabel: string;
  readonly sourceLabel: string;
  readonly title: string;
}

export type ReferenceContextSetting = "conversation" | "chat";

interface ReferenceContextHostTeam {
  readonly id: string;
  readonly name: string;
  readonly orgId: string;
}

interface ReferenceContextHostAuthor {
  readonly authorMemberId: string;
  readonly authorUserId: string;
  readonly team: ReferenceContextHostTeam;
}

interface ReferenceContextPostHostRow extends ReferenceContextHostAuthor {
  readonly kind: "post";
  readonly commentId: null;
  readonly postId: string;
}

interface ReferenceContextReplyHostRow extends ReferenceContextHostAuthor {
  readonly kind: "reply";
  readonly commentId: string;
  readonly postId: string;
}

interface ReferenceContextChatHostRow extends ReferenceContextHostAuthor {
  readonly kind: "chat";
  readonly commentId: string;
  readonly postId: null;
}

export type ReferenceContextHostRow =
  | ReferenceContextPostHostRow
  | ReferenceContextReplyHostRow
  | ReferenceContextChatHostRow;

export interface LoadedReferenceContext extends ReferenceContextDecisionInput {
  readonly discordContent: boolean;
  readonly transcriptMessageIds: ReadonlyArray<string>;
  readonly where: Prisma.ReferenceContextWhereUniqueInput;
}
