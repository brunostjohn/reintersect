import type { ActorIdentityKind } from "@reintersect/effect/clientUtils";
import type {
  ConnectorResourceProviderValue,
  ExternalReferenceDetails,
  ExternalReferenceTarget,
  GithubSearchFilter,
  GithubSearchResults,
  LinearIssueSearchFilter,
  LinearIssueSearchResults,
  ReintersectCallReferenceDetails,
  StoryPhase,
} from "@reintersect/effect/schema";
import type { EmbedProvider } from "@reintersect/effect/schema/embeds";
import type { CallRecapAnchor } from "@reintersect/effect/schema/externalReferences";
import type { ExternalReferenceAttrs, ReferenceDisplay } from "@reintersect/tiptap/isomorphic";
import type { CreateQueryOptions } from "@tanstack/svelte-query";
import type { FromAdapter } from "#svelte/adapters/reactiveQuery.ts";
import type { EmbedMediaUrls } from "#svelte/nodes/referenceBlock/embed/types.ts";
import type { ConnectorResourceRow } from "./connectorRow";
import type { ReferenceImageUrls } from "./webImages";

export type ExternalReferenceProvider = ExternalReferenceTarget["provider"];

export type ReferenceInsertSource = "paste_url" | "paste_identifier" | "paste_recap" | "search";

export type ReferenceInsertMethod =
  | "keyboard"
  | "pointer"
  | "typing"
  | "away"
  | "escape"
  | "outside"
  | "typed_through";

export interface ReferenceInsertedEvent {
  provider: ExternalReferenceProvider;
  source: ReferenceInsertSource;
  display: ReferenceDisplay;
  method?: ReferenceInsertMethod;
  url: string;
}

export interface ResolvedCallShare {
  readonly details: typeof ReintersectCallReferenceDetails.Type;
  readonly timelineOriginMs: number | null;
}

export interface ExternalReferenceAdapter {
  onReferenceInserted?: (event: ReferenceInsertedEvent) => void;
  onReferenceDisplayChanged?: (event: {
    provider: ExternalReferenceProvider;
    from: ReferenceDisplay;
    to: ReferenceDisplay;
    url: string;
  }) => void;
  onReferencePreviewOpened?: (event: {
    provider: ExternalReferenceProvider;
    surface: "chip";
  }) => void;
  onReferenceEmbedPlayed?: (event: { embed: EmbedProvider }) => void;
  settingsHref: (provider: ExternalReferenceProvider) => string | undefined;
  accountSettingsHref: (provider: ExternalReferenceProvider) => string | undefined;
  searchQueryOptions?: (
    query: string,
    filter?: LinearIssueSearchFilter,
  ) => CreateQueryOptions<typeof LinearIssueSearchResults.Type, Error>;
  searchGithubQueryOptions?: (
    query: string,
    filter?: GithubSearchFilter,
  ) => CreateQueryOptions<GithubSearchResults, Error>;
  resolve: (target: ExternalReferenceTarget) => Promise<ExternalReferenceDetails>;
  requestRefresh?: (target: ExternalReferenceTarget) => Promise<void>;
  scopeKey: (provider?: ExternalReferenceProvider) => string;
  appOrigins?: ReadonlyArray<string>;
  parseAppUrl?: (url: URL) => ExternalReferenceTarget | undefined;
  shareOrigins?: ReadonlyArray<string>;
  resolveCallShare?: (url: string) => Promise<ResolvedCallShare>;
  resolvePublicLinkShare?: (url: string) => Promise<ExternalReferenceDetails>;
}

export interface ReferenceFallback {
  readonly title: string;
  readonly description?: string;
  readonly siteName?: string;
  readonly publishedAt?: string;
}

export type ReferenceEditAction = "block" | "link" | "copy" | "remove";

export interface ExternalReferenceProps extends ExternalReferenceAttrs {
  label?: string;
  class?: string;
  editable?: boolean;
  onAction?: (action: ReferenceEditAction) => void;
}

export interface ConnectorResourceLookup {
  readonly provider: ConnectorResourceProviderValue;
  readonly externalRef: string;
  readonly url: string;
}

export interface ReintersectCircleData {
  readonly name: string;
  readonly emoji: string | null;
  readonly href: string | undefined;
}

export interface ReintersectAuthorData {
  readonly id: string;
  readonly kind: ActorIdentityKind;
  readonly name: string | undefined;
  readonly imageUrl: string | undefined;
  readonly imageSrcset: string | undefined;
  readonly href: string | undefined;
}

export interface ReintersectPostData {
  readonly id: string;
  readonly teamId?: string;
  readonly title: unknown;
  readonly aiGeneratedTitle?: string | null;
  readonly content: unknown;
  readonly createdAt: number;
  readonly replyCount: number;
  readonly currentDecisionId: string | null;
  readonly currentDecisionTitle?: string;
  readonly href: string | undefined;
  readonly circle: ReintersectCircleData | undefined;
  readonly author: ReintersectAuthorData | undefined;
}

export interface ReintersectMessageData {
  readonly id: string;
  readonly content: unknown;
  readonly createdAt: number;
  readonly href: string | undefined;
  readonly circle: ReintersectCircleData | undefined;
  readonly author: ReintersectAuthorData | undefined;
}

export interface ReintersectDecisionMemberData {
  readonly id: string;
  readonly name: string | undefined;
  readonly imageUrl: string | undefined;
}

export interface ReintersectDecisionParticipantData {
  readonly role: string;
  readonly memberId: string;
  readonly member: ReintersectDecisionMemberData | null;
}

export interface ReintersectDecisionPostData {
  readonly teamId?: string;
  readonly title: unknown;
  readonly aiGeneratedTitle?: string | null;
  readonly currentDecisionId: string | null;
  readonly circle: ReintersectCircleData | undefined;
}

export interface ReintersectDecisionData {
  readonly id: string;
  readonly postId: string;
  readonly titleText: string;
  readonly document: unknown;
  readonly createdAt: number;
  readonly href: string | undefined;
  readonly post: ReintersectDecisionPostData | undefined;
  readonly participants: readonly ReintersectDecisionParticipantData[];
}

export interface ReintersectConversationData {
  readonly title: string | null;
  readonly ownerName: string;
  readonly messageCount: number;
  readonly lastMessageAt: number | null;
  readonly href: string;
}

export interface ReintersectCallData {
  readonly id: string;
  readonly postId: string;
  readonly teamId: string;
  readonly status: string;
  readonly title: string | null;
  readonly postTitle: unknown;
  readonly postAiGeneratedTitle?: string | null;
  readonly startedAt: number | null;
  readonly scheduledFor: number | null;
  readonly durationSeconds: number | null;
  readonly summary: unknown;
  readonly liveHeadline: string | null;
  readonly recapTranscriptVersion: number;
  readonly href: string | undefined;
  readonly circle: ReintersectCircleData | undefined;
}

export interface ReintersectStoryData {
  readonly id: string;
  readonly emoji: string | null;
  readonly title: string;
  readonly phase: StoryPhase;
  readonly phaseSetByPerson: boolean;
  readonly whereStands: string | null;
  readonly lastActivityAt: number;
  readonly waitingOnMemberIds: readonly string[];
  readonly waitingOnPersonIds: readonly string[];
  readonly waitingOnProbablePersonIds: readonly string[];
  readonly waitingOnLabel: string | null;
  readonly dismissed: boolean;
  readonly archived: boolean;
  readonly mergedIntoStoryId: string | null;
  readonly href: string;
}

export interface ReintersectStoryWaitingPersonData {
  readonly id: string;
  readonly name: string;
}

export interface ReintersectStoryOutsidePerson {
  readonly personId: string;
  readonly name: string;
  readonly probable: boolean;
}

export interface ReintersectPersonData {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly subtitle: string | null;
  readonly imageUrl: string | undefined;
  readonly imageSrcset: string | undefined;
  readonly href: string;
}

export interface ReintersectCircleReferenceData {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly emoji: string | null;
  readonly description: string | null;
  readonly visibility: "public" | "private";
  readonly external: boolean;
  readonly href: string;
}

export interface ReintersectCallArgs {
  readonly callId: string;
  readonly anchor: CallRecapAnchor | undefined;
}

export interface ReintersectCallMomentArgs {
  readonly callId: string;
  readonly teamId: string;
  readonly transcriptVersion: number;
  readonly seq: number;
}

export interface ReintersectCallMomentData {
  readonly startMs: number;
}

export interface GranolaMemberData {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly imageUrl: string | undefined;
}

export interface ReferenceDataAdapter {
  readonly scope: string | undefined;
  readonly selfMemberId?: string | undefined;
  readonly useConnectorResource: FromAdapter<
    ConnectorResourceRow,
    ConnectorResourceLookup | undefined
  >;
  readonly useReintersectPost?: FromAdapter<
    ReintersectPostData,
    { readonly postId: string } | undefined
  >;
  readonly useReintersectMessage?: FromAdapter<
    ReintersectMessageData,
    { readonly messageId: string } | undefined
  >;
  readonly useReintersectDecision?: FromAdapter<
    ReintersectDecisionData,
    { readonly decisionId: string; readonly postId: string } | undefined
  >;
  readonly useReintersectConversation?: FromAdapter<
    ReintersectConversationData,
    { readonly conversationId: string } | undefined
  >;
  readonly useReintersectCall?: FromAdapter<ReintersectCallData, ReintersectCallArgs | undefined>;
  readonly useReintersectCallMoment?: FromAdapter<
    ReintersectCallMomentData,
    ReintersectCallMomentArgs | undefined
  >;
  readonly useReintersectStory?: FromAdapter<
    ReintersectStoryData,
    { readonly storyId: string } | undefined
  >;
  readonly useReintersectPerson?: FromAdapter<
    ReintersectPersonData,
    { readonly memberId: string } | undefined
  >;
  readonly useReintersectStoryWaitingPeople?: FromAdapter<
    readonly ReintersectStoryWaitingPersonData[],
    { readonly personIds: readonly string[] } | undefined
  >;
  readonly useReintersectCircle?: FromAdapter<
    ReintersectCircleReferenceData,
    { readonly circleSlug: string } | undefined
  >;
  readonly useGranolaMembers?: FromAdapter<
    readonly GranolaMemberData[],
    { readonly emails: readonly string[] } | undefined
  >;
  readonly imageUrls?: ReferenceImageUrls;
  readonly embedMedia?: EmbedMediaUrls;
}
