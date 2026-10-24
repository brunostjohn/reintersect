import type { PrismaService } from "@reintersect/database";
import type { BlockUiDocument } from "@reintersect/tiptap/isomorphic/blockUi";
import type { JSONContent } from "@tiptap/core";
import type { Effect, Option, Record } from "effect";
import type { Audience } from "#ai/tools/audience";
import type {
  CircleAgentReplyRoom,
  CircleAgentRosterMember,
  CircleAgentUsableEmoji,
} from "#circleAgent/contextTypes";
import type { ReintersectSearchSubject } from "#services/reintersectSearch/types";

export type VisualBlockTagName = "Chart" | "Stats" | "Facts" | "Callout" | "Steps" | "Items";

export type VisualTagName = "Card" | "Quote" | VisualBlockTagName;

export type TagAttrs = Record.ReadonlyRecord<string, string>;

export interface VisualTag {
  readonly name: VisualTagName;
  readonly attrs: TagAttrs;
  readonly inner: string;
  readonly index: number;
  readonly length: number;
}

export interface TagChild {
  readonly attrs: TagAttrs;
  readonly inner: string;
}

export interface VisualReplyAudience {
  readonly reader: ReintersectSearchSubject;
  readonly scope: Audience;
}

export interface VisualReplyTarget {
  readonly organizationId: string;
  readonly circleId: string;
  readonly postId: string;
  readonly reader: ReintersectSearchSubject;
  readonly creatorMemberId: Option.Option<string>;
}

export interface VisualReplyRoom extends CircleAgentReplyRoom {
  readonly visuals?: VisualReplyTarget;
}

export interface BlockDraft {
  readonly blockType: string;
  readonly title: string;
  readonly summary: Option.Option<string>;
  readonly tree: unknown;
  readonly fallback: ReadonlyArray<JSONContent>;
}

export interface PendingAgentBlock {
  readonly blockId: string;
  readonly blockType: string;
  readonly title: string;
  readonly summary: string;
  readonly tree: BlockUiDocument;
  readonly fallback: ReadonlyArray<JSONContent>;
}

export interface CompiledVisualReply {
  readonly document: JSONContent;
  readonly pendingBlocks: ReadonlyArray<PendingAgentBlock>;
}

export interface VisualCompileScope {
  readonly organizationId: string;
  readonly audience: Effect.Effect<Option.Option<VisualReplyAudience>, never, PrismaService>;
}

export interface CompileReplyMarkdownOptions {
  readonly markdown: string;
  readonly room: CircleAgentReplyRoom;
  readonly scope: Option.Option<VisualCompileScope>;
}

export interface CompileVisualReplyOptions {
  readonly markdown: string;
  readonly audience: VisualReplyAudience;
  readonly roster: ReadonlyArray<CircleAgentRosterMember>;
  readonly organizationId: string;
  readonly usableEmoji?: ReadonlyArray<CircleAgentUsableEmoji>;
  readonly askerMemberId?: string;
}

export interface PlaceAgentBlocksOptions {
  readonly content: JSONContent;
  readonly pendingBlocks: ReadonlyArray<PendingAgentBlock>;
  readonly organizationId: string;
  readonly circleId: string;
  readonly creatorMemberId: Option.Option<string>;
}

export type VisualReplyIssue = "lead" | "cards" | "blocks";
