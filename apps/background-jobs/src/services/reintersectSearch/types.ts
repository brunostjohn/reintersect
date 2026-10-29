import type { StoryPhase } from "@reintersect/effect/schema";
import type {
  AssetPartKindSchema,
  AssetSource,
  FilePreviewKind,
  ImportedMessageKind,
  ImportedMessageProvider,
} from "@reintersect/effect/types";
import type { Effect } from "effect";
import { Context, Schema } from "effect";

export const ReintersectSearchKind = Schema.Literal(
  "appObject",
  "call",
  "circle",
  "conversation",
  "decision",
  "directMessage",
  "file",
  "importedMessage",
  "person",
  "reply",
  "story",
);
export type ReintersectSearchKind = Schema.Schema.Type<typeof ReintersectSearchKind>;

export type StorySearchReach = "reader" | "ungated";

export class InvalidReintersectSearchCursorError extends Schema.TaggedError<InvalidReintersectSearchCursorError>()(
  "InvalidReintersectSearchCursorError",
  {
    cursor: Schema.String,
    message: Schema.String,
  },
) {}

export interface ReintersectSearchInput {
  readonly circleIds?: ReadonlyArray<string>;
  readonly cursor?: string;
  readonly includeDirectMessages?: boolean;
  readonly kinds?: ReadonlyArray<ReintersectSearchKind>;
  readonly limit?: number;
  readonly query: string;
}

export type DirectMessagePair = readonly [string, string];

export class DirectMessageReadUnrecordedError extends Schema.TaggedError<DirectMessageReadUnrecordedError>()(
  "DirectMessageReadUnrecordedError",
  { message: Schema.String },
) {}

export interface DirectMessageReachValue {
  readonly askerMemberId: string;
  readonly recordPairs: (
    pairs: ReadonlyArray<DirectMessagePair>,
  ) => Effect.Effect<void, DirectMessageReadUnrecordedError>;
}

export class DirectMessageReach extends Context.Tag(
  "@reintersect/background-jobs/ReintersectSearch/DirectMessageReach",
)<DirectMessageReach, DirectMessageReachValue>() {}

export interface ReintersectSearchSubject {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
  readonly grantCircleId?: string;
  readonly grantCircleIds?: ReadonlyArray<string>;
}

export interface ReintersectSearchCircleContext {
  readonly emoji: string;
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

export interface ReintersectSearchCircle extends ReintersectSearchCircleContext {
  readonly description: string | null;
}

export interface ReintersectSearchAppInstall {
  readonly appId: string;
  readonly appName: string;
  readonly installId: string;
}

export interface ReintersectAppObjectSearchResult {
  readonly kind: "appObject";
  readonly appId: string;
  readonly appName: string;
  readonly excerpt: string;
  readonly externalId: string;
  readonly id: string;
  readonly objectKind: string;
  readonly subtitle: string | null;
  readonly title: string;
  readonly url: string;
}

export interface ReintersectCallSearchResult {
  readonly kind: "call";
  readonly circle: ReintersectSearchCircleContext;
  readonly conversationId: string;
  readonly excerpt: string;
  readonly heldAt: Date;
  readonly id: string;
  readonly segmentSeq?: number;
  readonly title: string;
  readonly url: string;
}

export interface ReintersectChatMessageSearchResult {
  readonly kind: "chatMessage";
  readonly authorName: string;
  readonly circle: ReintersectSearchCircleContext;
  readonly conversationId?: string;
  readonly conversationTitle?: string;
  readonly createdAt: Date;
  readonly excerpt: string;
  readonly link: string;
  readonly messageId: string;
}

export interface ReintersectCircleSearchResult {
  readonly kind: "circle";
  readonly description: string | null;
  readonly emoji: string;
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly url: string;
}

export interface ReintersectConversationSearchResult {
  readonly kind: "conversation";
  readonly authorName: string;
  readonly circle: ReintersectSearchCircleContext;
  readonly createdAt: Date;
  readonly excerpt: string;
  readonly id: string;
  readonly title: string;
  readonly url: string;
}

export interface ReintersectDecisionSearchResult {
  readonly kind: "decision";
  readonly circle: ReintersectSearchCircleContext;
  readonly conversationId: string;
  readonly decidedAt: Date;
  readonly excerpt: string;
  readonly id: string;
  readonly title: string;
  readonly url: string;
}

export interface ReintersectDirectMessageSearchResult {
  readonly kind: "directMessage";
  readonly authorName: string;
  readonly createdAt: Date;
  readonly excerpt: string;
  readonly id: string;
  readonly url: string;
}

export interface ReintersectFilePartMatch {
  readonly excerpt: string;
  readonly kind: typeof AssetPartKindSchema.Type;
  readonly label: string;
  readonly number: number;
  readonly startMs?: number;
}

export interface ReintersectFileSearchResult {
  readonly kind: "file";
  readonly caption: string | null;
  readonly circle?: ReintersectSearchCircleContext;
  readonly conversationId?: string;
  readonly conversationTitle?: string | null;
  readonly excerpt: string;
  readonly fileName: string;
  readonly id: string;
  readonly mediaCategory: FilePreviewKind;
  readonly messageId?: string;
  readonly part?: ReintersectFilePartMatch;
  readonly source: AssetSource;
  readonly url: string;
}

export interface ReintersectPersonSearchResult {
  readonly kind: "person";
  readonly id: string;
  readonly name: string;
  readonly subtitle: string | null;
  readonly url: string;
}

export interface ReintersectReplySearchResult {
  readonly kind: "reply";
  readonly authorName: string;
  readonly circle: ReintersectSearchCircleContext;
  readonly conversationId: string;
  readonly conversationTitle: string;
  readonly createdAt: Date;
  readonly excerpt: string;
  readonly id: string;
  readonly url: string;
}

export interface ReintersectImportedMessageSearchResult {
  readonly kind: "importedMessage";
  readonly provider: ImportedMessageProvider;
  readonly authorName: string;
  readonly channelName: string;
  readonly circle: ReintersectSearchCircleContext;
  readonly conversationId?: string;
  readonly createdAt: Date;
  readonly excerpt: string;
  readonly id: string;
  readonly messageKind: ImportedMessageKind;
  readonly replyCount: number;
  readonly url: string;
}

export interface ReintersectStorySearchResult {
  readonly kind: "story";
  readonly storyId: string;
  readonly emoji: string | null;
  readonly excerpt: string;
  readonly phase: StoryPhase;
  readonly title: string;
  readonly url: string;
  readonly whereStands: string | null;
}

export type ReintersectSearchResult =
  | ReintersectAppObjectSearchResult
  | ReintersectCallSearchResult
  | ReintersectChatMessageSearchResult
  | ReintersectCircleSearchResult
  | ReintersectConversationSearchResult
  | ReintersectDecisionSearchResult
  | ReintersectDirectMessageSearchResult
  | ReintersectFileSearchResult
  | ReintersectPersonSearchResult
  | ReintersectImportedMessageSearchResult
  | ReintersectReplySearchResult
  | ReintersectStorySearchResult;

export interface ReintersectSearchPage {
  readonly hasMore: boolean;
  readonly nextCursor?: string;
  readonly results: ReadonlyArray<ReintersectSearchResult>;
}

export interface SearchReintersectOptions {
  readonly input: ReintersectSearchInput;
  readonly subject: ReintersectSearchSubject;
}
