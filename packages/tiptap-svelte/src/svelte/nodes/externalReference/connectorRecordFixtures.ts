import type {
  ExternalReferenceDetails,
  LinearCycleDetails,
  LinearProjectDetails,
  ReintersectReferenceDetails,
  WebReferenceDetails,
} from "@reintersect/effect/schema";
import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
import type { ConnectorResourceRow } from "./connectorRow";
import type { ReferenceContextRowFixture } from "./referenceContextFixtures";
import type {
  ReferenceDataAdapter,
  ReintersectCallData,
  ReintersectCallMomentData,
  ReintersectCircleReferenceData,
  ReintersectConversationData,
  ReintersectDecisionData,
  ReintersectMessageData,
  ReintersectPersonData,
  ReintersectPostData,
  ReintersectStoryData,
  ReintersectStoryWaitingPersonData,
} from "./types";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import {
  connectorResourceLabel,
  connectorResourceProviderOfTarget,
  connectorResourceRefDetails,
  externalRefOfTarget,
  snapshotOfReferenceDetails,
} from "@reintersect/effect/schema";
import { screenStudioMediaUrl } from "#svelte/nodes/referenceBlock/embed/poster.ts";
import { FIXTURE_SELF_MEMBER_ID } from "./reintersectTargetFixtures";
import { referenceTargetOfAttrs } from "./targets";
import { faviconSrc, linkImageUrl } from "./webImages";

export const LINEAR_PROJECT_DETAILS: LinearProjectDetails = {
  provider: "linear",
  kind: "project",
  id: "9f2a1c",
  name: "Mobile reliability",
  url: "https://linear.app/acme/project/mobile-reliability-9f2a1c",
  description: "Keep the composer usable on flaky connections.",
  state: "started",
  progress: 0.42,
  lead: "Jordan Lee",
  startDate: "2026-09-01",
  targetDate: "2026-10-15",
  teams: ["Product"],
  issueCount: 18,
};

export const LINEAR_CYCLE_DETAILS: LinearCycleDetails = {
  provider: "linear",
  kind: "cycle",
  id: "REI-12",
  name: "Cycle 12",
  number: 12,
  url: "https://linear.app/acme/team/REI/cycle/12",
  startsAt: "2026-09-01T00:00:00.000Z",
  endsAt: "2026-09-15T00:00:00.000Z",
  progress: 0.6,
  team: "Reintersect",
  issueCounts: { total: 20, completed: 12 },
};

export const WEB_DETAILS_HERO: WebReferenceDetails = {
  provider: "web",
  kind: "page",
  identifier: "https://example.com/articles/links",
  url: "https://example.com/articles/links",
  title: "How links become cards",
  description: "A short tour of how a pasted link turns into a card with a title and an image.",
  webPageId: "web_page_hero",
  host: "example.com",
  siteName: "Example Journal",
  ogType: "article",
  publishedAt: "2026-09-20T09:00:00.000Z",
  author: "Ada Lovelace",
  lang: "en",
  contentType: "text/html",
  canonicalUrl: "https://example.com/articles/links",
  finalUrl: "https://example.com/articles/links",
  image: { key: "links/images/hero", width: 1200, height: 630 },
  favicon: { id: "favicon_example", key: "links/favicons/example.com" },
  crawlStatus: "ready",
  failure: null,
  fetchedAt: "2026-09-21T09:00:00.000Z",
};

export const WEB_DETAILS_THUMB: WebReferenceDetails = {
  ...WEB_DETAILS_HERO,
  identifier: "https://example.com/people/grace",
  url: "https://example.com/people/grace",
  title: "Grace Hopper",
  description: "Rear admiral, compiler pioneer and the person who found the first bug.",
  webPageId: "web_page_thumb",
  ogType: "profile",
  canonicalUrl: "https://example.com/people/grace",
  finalUrl: "https://example.com/people/grace",
  image: { key: "links/images/thumb", width: 400, height: 400 },
};

export const WEB_DETAILS_NO_IMAGE: WebReferenceDetails = {
  ...WEB_DETAILS_HERO,
  identifier: "https://example.com/notes/plain",
  url: "https://example.com/notes/plain",
  title: "Plain notes",
  description: "A page with words and nothing else.",
  webPageId: "web_page_plain",
  canonicalUrl: "https://example.com/notes/plain",
  finalUrl: "https://example.com/notes/plain",
  image: null,
};

export const WEB_DETAILS_FAILED: WebReferenceDetails = {
  ...WEB_DETAILS_HERO,
  identifier: "https://unreachable.example.org/launch",
  url: "https://unreachable.example.org/launch",
  title: "unreachable.example.org",
  description: null,
  webPageId: "web_page_failed",
  host: "unreachable.example.org",
  siteName: null,
  ogType: null,
  publishedAt: null,
  author: null,
  lang: null,
  contentType: null,
  canonicalUrl: null,
  finalUrl: null,
  image: null,
  favicon: null,
  crawlStatus: "failed",
  failure: "unreachable",
};

export const REINTERSECT_CONVERSATION_DETAILS: ReintersectReferenceDetails = {
  provider: "reintersect",
  kind: "post",
  access: "full",
  identifier: "post_1",
  url: "https://app.reintersect.com/circles/product/conversation/post_1",
  title: "Reference primitive",
  description: "Where the build plan for links, chips and blocks lives.",
  circleId: "circle_1",
  circleName: "Product",
  circleSlug: "product",
  circleEmoji: null,
  authorMemberId: "member-ada",
  authorName: "Ada Lovelace",
  replyCount: 4,
  createdAt: "2026-09-24T09:00:00.000Z",
  lastActivityAt: "2026-09-24T15:30:00.000Z",
  decision: null,
};

export const REINTERSECT_DECISION_DETAILS: ReintersectReferenceDetails = {
  provider: "reintersect",
  kind: "decision",
  access: "full",
  identifier: "decision_1",
  url: "https://app.reintersect.com/circles/product/conversation/post_1#decision-decision_1",
  title: "Ship the reference primitive",
  description: "Chips, blocks and links share one record.",
  postId: "post_1",
  circleId: "circle_1",
  status: "current",
  outcome: "Ship chips first, blocks behind the paste menu.",
  ownerMemberIds: ["member-ada"],
  ownerNames: ["Ada Lovelace"],
  resolvedByName: "Grace Hopper",
  decidedAt: "2026-09-24T12:00:00.000Z",
};

export const REINTERSECT_AGENT_CHAT_DETAILS: ReintersectReferenceDetails = {
  provider: "reintersect",
  kind: "agent",
  access: "full",
  identifier: "conversation_1",
  url: "https://app.reintersect.com/agents/conversation_1",
  title: "Plan the link cards",
  description: null,
  summary: "Worked through hero and thumbnail layouts for web cards.",
  lastActivityAt: "2026-09-24T16:00:00.000Z",
  ownerMemberId: "member-ada",
  messageCount: 12,
};

const REINTERSECT_CALL_RECAP =
  "https://app.reintersect.com/circles/product/conversation/post_1/call/call_1/summary";

export const REINTERSECT_CALL_MOMENT_DETAILS: ReintersectReferenceDetails = {
  provider: "reintersect",
  kind: "call",
  access: "full",
  identifier: "call_1",
  url: `${REINTERSECT_CALL_RECAP}?segment=12`,
  title: "Pricing review",
  description: null,
  postId: "post_1",
  circleId: "circle_1",
};

export const REINTERSECT_CALL_MESSAGE_DETAILS: ReintersectReferenceDetails = {
  ...REINTERSECT_CALL_MOMENT_DETAILS,
  url: `${REINTERSECT_CALL_RECAP}?pane=chat&message=msg_1`,
};

export const REINTERSECT_CALL_DATA: ReintersectCallData = {
  id: "call_1",
  postId: "post_1",
  teamId: "circle_1",
  status: "ended",
  title: "Pricing review",
  postTitle: null,
  startedAt: Date.parse("2026-09-24T09:00:00.000Z"),
  scheduledFor: null,
  durationSeconds: 1860,
  summary: { headline: "Northwind holds $18 a seat if the pilot starts in October" },
  liveHeadline: null,
  recapTranscriptVersion: 1,
  href: "/circles/product/conversation/post_1/call/call_1/summary",
  circle: { emoji: "✨", name: "Product", href: "/circles/product" },
};

export const REINTERSECT_CALL_MOMENT_DATA: ReintersectCallMomentData = { startMs: 872_000 };

export interface ConnectorRecordFixture extends ConnectorResourceRow {
  readonly id: string;
  readonly organizationId: string;
}

export interface ConnectorRecordOverrides {
  readonly organizationId?: string;
  readonly goneAt?: number | null;
  readonly syncedAt?: number | null;
  readonly title?: string;
}

const millisecondsOf = (value: Date | null) => (value === null ? null : value.getTime());

export const connectorRecordOf = (
  details: ExternalReferenceDetails,
  overrides: ConnectorRecordOverrides = {},
): ConnectorRecordFixture => {
  const target = referenceTargetOfAttrs({
    provider: details.provider,
    identifier: "",
    url: details.url ?? "",
    title: null,
  });
  if (!target) throw new Error(`Fixture details carry no addressable url: ${details.url}`);

  const snapshot = snapshotOfReferenceDetails(details);
  const externalRef = externalRefOfTarget(target);

  return {
    id: `record-${externalRef}`,
    organizationId: overrides.organizationId ?? "workspace-1",
    provider: connectorResourceProviderOfTarget(target.provider),
    externalRef,
    url: snapshot.url,
    title: overrides.title ?? snapshot.title,
    description: snapshot.description,
    state: snapshot.state,
    authorLogin: snapshot.authorLogin,
    authorName: snapshot.authorName,
    authorAvatarUrl: snapshot.authorAvatarUrl,
    externalCreatedAt: millisecondsOf(snapshot.externalCreatedAt),
    externalUpdatedAt: millisecondsOf(snapshot.externalUpdatedAt),
    details: snapshot.details,
    syncedAt: overrides.syncedAt === undefined ? Date.now() : overrides.syncedAt,
    goneAt: overrides.goneAt ?? null,
  };
};

export const placeholderRecordOf = (
  details: ExternalReferenceDetails,
  overrides: ConnectorRecordOverrides = {},
): ConnectorRecordFixture => {
  const record = connectorRecordOf(details, { ...overrides, syncedAt: null });

  return {
    ...record,
    title: overrides.title ?? connectorResourceLabel(record.externalRef),
    description: "",
    state: null,
    externalCreatedAt: null,
    externalUpdatedAt: null,
    details: connectorResourceRefDetails({
      provider: record.provider,
      externalRef: record.externalRef,
      url: record.url,
    }),
  };
};

export interface ReferenceMemberFixture {
  readonly id: string;
  readonly user: {
    readonly email: string;
    readonly firstName: string | null;
    readonly image: string | null;
    readonly lastName: string | null;
    readonly name: string | null;
  };
}

export interface ReintersectFixtureData {
  readonly post?: ReintersectPostData;
  readonly message?: ReintersectMessageData;
  readonly decision?: ReintersectDecisionData;
  readonly conversation?: ReintersectConversationData;
  readonly call?: ReintersectCallData;
  readonly callMoment?: ReintersectCallMomentData;
  readonly story?: ReintersectStoryData;
  readonly stories?: readonly ReintersectStoryData[];
  readonly people?: readonly ReintersectPersonData[];
  readonly waitingPeople?: readonly ReintersectStoryWaitingPersonData[];
  readonly circle?: ReintersectCircleReferenceData;
}

interface FixtureStoryOptions {
  readonly reintersect: ReintersectFixtureData | undefined;
  readonly storyId: string | undefined;
}

const fixtureStory = ({ reintersect, storyId }: FixtureStoryOptions) =>
  reintersect?.stories ? reintersect.stories.find(({ id }) => id === storyId) : reintersect?.story;

export interface ReferenceZeroState {
  readonly orgId: string;
  readonly row?: ConnectorRecordFixture | undefined;
  readonly rows?: readonly ConnectorRecordFixture[];
  readonly members?: readonly ReferenceMemberFixture[];
  readonly contexts?: readonly ReferenceContextRowFixture[];
  readonly reintersect?: ReintersectFixtureData;
  readonly complete?: boolean;
}

const REFERENCE_CONTEXTS_QUERY = "referenceContexts.forPost";

const queryKind = (args: unknown, queryName: string | undefined) => {
  if (queryName === REFERENCE_CONTEXTS_QUERY) return "contexts";
  if (typeof args !== "object" || args === null) return "members";
  if ("externalRef" in args) return "record";

  return "provider" in args ? "search" : "members";
};

export const referenceZeroContext = (
  read: () => ReferenceZeroState,
  onQuery?: (args: unknown) => void,
) => ({
  clientID: "reference-fixture",
  get context() {
    return { memberId: FIXTURE_SELF_MEMBER_ID, orgId: read().orgId, userId: "user-fixture" };
  },
  current: { preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }) },
  destroyView: () => undefined,
  // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
  materialize: (
    _query: unknown,
    _refetch: unknown,
    _options: unknown,
    args: unknown,
    queryName?: string,
  ) => {
    const kind = queryKind(args, queryName);
    if (kind === "search") onQuery?.(args);

    return {
      get current() {
        const state = read();
        if (kind === "record") return state.row;
        if (kind === "contexts") return state.contexts ?? [];

        return kind === "search" ? (state.rows ?? []) : (state.members ?? []);
      },
      get details() {
        return { type: read().complete === false ? "unknown" : "complete" };
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    };
  },
});

export const REFERENCE_DATA_CONTEXT_KEY = Symbol.for("@reintersect/tiptap/reference-data-adapter");

export const FIXTURE_IMAGE_URLS = { linkImage: linkImageUrl, favicon: faviconSrc };

const fixtureQuery = <T>(read: () => T | undefined, settled: () => boolean): ReactiveQuery<T> => ({
  get current() {
    return read();
  },
  get status() {
    const value = read();

    if (!settled()) return value === undefined ? "loading" : "incomplete";

    return value === undefined ? "notFound" : "complete";
  },
  stale: false,
  error: undefined,
  details: { source: "static" },
});

const fixtureMember = ({ id, user }: ReferenceMemberFixture) => ({
  id,
  email: user.email,
  name: userDisplayName(user, ""),
  imageUrl: user.image ? `https://cdn.test/${user.image}` : undefined,
});

export const referenceFixtureData = (read: () => ReferenceZeroState): ReferenceDataAdapter => {
  const gated = <Args, T>(args: () => Args | undefined, value: () => T | undefined) =>
    fixtureQuery(
      () => (args() === undefined ? undefined : value()),
      () => args() !== undefined && read().complete !== false,
    );

  return {
    get scope() {
      return read().orgId;
    },
    selfMemberId: FIXTURE_SELF_MEMBER_ID,
    useConnectorResource: (args) => gated(args, () => read().row),
    useReintersectPost: (args) => gated(args, () => read().reintersect?.post),
    useReintersectMessage: (args) => gated(args, () => read().reintersect?.message),
    useReintersectDecision: (args) => gated(args, () => read().reintersect?.decision),
    useReintersectConversation: (args) => gated(args, () => read().reintersect?.conversation),
    useReintersectCall: (args) => gated(args, () => read().reintersect?.call),
    useReintersectCallMoment: (args) => gated(args, () => read().reintersect?.callMoment),
    useReintersectStory: (args) =>
      gated(args, () =>
        fixtureStory({ reintersect: read().reintersect, storyId: args()?.storyId }),
      ),
    useReintersectPerson: (args) =>
      gated(args, () => read().reintersect?.people?.find(({ id }) => id === args()?.memberId)),
    useReintersectStoryWaitingPeople: (args) =>
      gated(args, () =>
        (read().reintersect?.waitingPeople ?? []).filter(
          ({ id }) => args()?.personIds.includes(id) === true,
        ),
      ),
    useReintersectCircle: (args) => gated(args, () => read().reintersect?.circle),
    useGranolaMembers: (args) => gated(args, () => (read().members ?? []).map(fixtureMember)),
    imageUrls: FIXTURE_IMAGE_URLS,
    embedMedia: { screenStudio: screenStudioMediaUrl },
  };
};

export const referenceDataContext = (adapter: ReferenceDataAdapter) =>
  new Map<unknown, unknown>([[REFERENCE_DATA_CONTEXT_KEY, adapter]]);
