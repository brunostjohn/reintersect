import type { EmojiColourMap } from "@reintersect/effect/emojiColours";
import type { ConnectChatProvider } from "@reintersect/effect/schema/connect";
import type {
  ConnectViewAuthorSchema,
  ConnectViewCallRecapSchema,
  ConnectViewCircleSchema,
  ConnectViewConversationPageSchema,
  ConnectViewConversationSchema,
  ConnectViewConversationSummarySchema,
  ConnectViewDecisionSchema,
  ConnectViewGateSchema,
  ConnectViewOpenedSchema,
  ConnectViewReactionSchema,
  ConnectViewReplyPageSchema,
  ConnectViewResourcesSchema,
} from "@reintersect/effect/schema/connectView";
import type { CreateInfiniteQueryResult, InfiniteData } from "@tanstack/svelte-query";
import type { Schema } from "effect";
import type { Action } from "svelte/action";

export type ViewAuthor = Schema.Schema.Encoded<typeof ConnectViewAuthorSchema>;

export type ViewCircle = Schema.Schema.Encoded<typeof ConnectViewCircleSchema>;

export type ViewConversationSummary = Schema.Schema.Encoded<
  typeof ConnectViewConversationSummarySchema
>;

export type ViewConversation = Schema.Schema.Encoded<typeof ConnectViewConversationSchema>;

export type ViewConversationPage = Schema.Schema.Encoded<typeof ConnectViewConversationPageSchema>;

export type ViewReplyPage = Schema.Schema.Encoded<typeof ConnectViewReplyPageSchema>;

export type ViewReplyRow = ViewReplyPage["items"][number];

export type ViewReply = Extract<ViewReplyRow, { readonly kind: "reply" }>;

export type ViewEventRow = Extract<ViewReplyRow, { readonly kind: "event" }>;

export type ViewCallEventKind = "callStarted" | "callEnded" | "callMoved";

export type ViewCallEventRow = Extract<ViewEventRow, { readonly eventKind: ViewCallEventKind }>;

export type ViewResources = Schema.Schema.Encoded<typeof ConnectViewResourcesSchema>;

export type ViewFileResource = ViewResources["files"][string];

export type ViewVideoResource = ViewResources["videos"][string];

export type ViewCustomEmojiResource = ViewResources["customEmoji"][string];

export type ViewMentionResource = ViewResources["mentions"][string];

export type ViewQuoteResource = ViewResources["quotes"][string];

export type ViewDecisionResource = ViewResources["decisions"][string];

export type ViewTextReactionGroup = ViewResources["textReactions"][string][number];

export type ViewChatContext = NonNullable<ViewResources["chat"]>[string];

export type ViewReference = ViewResources["references"][string];

export type ViewWebPreview = NonNullable<ViewReference["preview"]>;

export type ViewScreenStudioMedia = ViewResources["screenStudio"][string];

export type ViewCall = ViewResources["calls"][string];

export type ViewCallPerson = ViewCall["people"][number];

export type ViewCallSummary = NonNullable<ViewCall["summary"]>;

export type ViewCallRecap = Schema.Schema.Encoded<typeof ConnectViewCallRecapSchema>;

export type ViewerCallCardState =
  | "scheduled"
  | "live"
  | "live_empty"
  | "ended"
  | "ended_summary"
  | "cancelled"
  | "detached";

export type ViewerCallRsvpKey = "going" | "maybe" | "declined" | "pending";

export interface ViewerCallRsvpGroup {
  readonly key: ViewerCallRsvpKey;
  readonly label: string;
  readonly people: ReadonlyArray<ViewCallPerson>;
}

export type ViewDecision = Schema.Schema.Encoded<typeof ConnectViewDecisionSchema>;

export type ViewReaction = Schema.Schema.Encoded<typeof ConnectViewReactionSchema>;

export type ViewerReactionColour =
  | { readonly _tag: "unicode"; readonly emoji: string }
  | { readonly _tag: "custom"; readonly colourMap: EmojiColourMap | null };

export type ViewOpened = Schema.Schema.Encoded<typeof ConnectViewOpenedSchema>;

export interface ViewerLink {
  readonly connectionId: string;
  readonly key: string;
}

export interface ViewerEndpoint {
  readonly apiUrl: string;
  readonly fetch: typeof globalThis.fetch;
}

export type ViewerQueryFailure = "invalid" | "signIn" | "notMember" | "missing" | "failed";

export type ViewGate = Schema.Schema.Encoded<typeof ConnectViewGateSchema>;

export type ViewerGateOutcome =
  | { readonly kind: "signIn" }
  | { readonly kind: "notMember"; readonly displayName: string | null }
  | { readonly kind: "pending" }
  | { readonly kind: "failed" };

export interface ViewerSignedIn {
  readonly displayName: string;
  readonly provider: ConnectChatProvider;
  readonly signOutAction: string;
}

export interface ViewerStartForm {
  readonly action: string;
  readonly enhance: Action<HTMLFormElement>;
}

export interface ViewerStartLink {
  readonly href: string;
  readonly onclick?: () => void;
}

export interface ViewerIndexPageParam {
  readonly around?: string;
  readonly cursor?: string;
  readonly direction?: "older" | "newer";
}

export interface ViewerReplyPageParam {
  readonly around?: string;
  readonly cursor?: string;
  readonly direction?: "forward" | "backward";
}

export type ViewerPagesQuery<TPage> = CreateInfiniteQueryResult<InfiniteData<TPage>, unknown>;

export interface ViewerPaging {
  readonly isFetchingPreviousPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly isFetchPreviousPageError: boolean;
  readonly isFetchNextPageError: boolean;
  readonly fetchPreviousPage: (options: { cancelRefetch: boolean }) => Promise<unknown>;
  readonly fetchNextPage: (options: { cancelRefetch: boolean }) => Promise<unknown>;
}

export interface ViewerRun<TRow> {
  readonly rows: ReadonlyArray<TRow>;
  readonly provenStart: boolean;
  readonly provenEnd: boolean;
}

export type ViewerNeighbour<TRow> = TRow | null | undefined;

export type ViewerEdgeState = "idle" | "fetching" | "failed";

export interface ViewerAnchor {
  readonly id: string;
  readonly offset: number;
}

export type ViewerListTarget =
  | { readonly key: string; readonly placement: "center" }
  | { readonly key: string; readonly placement: "offset"; readonly offset: number };

export type ViewerHashTarget =
  | { readonly kind: "reply"; readonly replyId: string }
  | { readonly kind: "decision" };

export type ViewerFetchStatus = "fetching" | "paused" | "idle";

export type ViewerQueryStatus = "pending" | "error" | "success";

export interface ViewerResourceSource {
  readonly pages: ReadonlyArray<ViewResources>;
  readonly status: ViewerQueryStatus;
  readonly fetchStatus: ViewerFetchStatus;
  readonly error: unknown;
  readonly refetch: () => void;
}

export interface ViewerContentOptions {
  readonly backendUrl: () => string;
  readonly circle: () => ViewCircle | undefined;
  readonly homeHref: () => string;
  readonly sources: () => ReadonlyArray<ViewerResourceSource>;
  readonly navigate: (path: string) => Promise<void>;
  readonly onError?: (error: unknown) => void;
}

export type FaceStackSize = "xs" | "sm" | "md";

export interface FaceStackFace {
  readonly class: string;
  readonly sizes: string;
}
