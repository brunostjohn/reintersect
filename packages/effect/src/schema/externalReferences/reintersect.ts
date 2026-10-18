import { Array, Option, Schema } from "effect";
import { LinkUrlSchema, parseLinkUrl } from "#links/index";
import {
  getAgentConversationPermalink,
  getCallPermalink,
  getCallRecapPermalink,
  getChatMessagePermalink,
  getConversationPermalink,
  parsePermalinkPath,
} from "#schema/permalinkUrls";
import {
  formatDecisionPermalinkHash,
  parseDecisionPermalinkHash,
  parsePermalinkHash,
} from "#schema/replyPermalink";
import { ExternalReferenceDisplayFields } from "./common";
import { callRecapAnchorParams, readCallRecapAnchor } from "./reintersectCall";

const REINTERSECT_APP_HOST = "app.reintersect.com";
const REINTERSECT_INTERNAL_DASHBOARD_HOST =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.dashboard-internal\.corp\.reintersect\.com$/u;
const REINTERSECT_LOCAL_HOSTS: ReadonlyArray<string> = ["localhost", "127.0.0.1"];

export interface ReintersectReferenceUrlOptions {
  readonly extraOrigins?: ReadonlyArray<string>;
}

const originOf = (value: string) => Option.map(parseLinkUrl(value), (url) => url.origin);

const isHostedAppUrl = (url: URL) =>
  url.protocol === "https:" &&
  url.port === "" &&
  (url.hostname === REINTERSECT_APP_HOST || REINTERSECT_INTERNAL_DASHBOARD_HOST.test(url.hostname));

const isLocalAppUrl = (url: URL) =>
  url.protocol === "http:" && REINTERSECT_LOCAL_HOSTS.includes(url.hostname);

export const isReintersectAppUrl = (url: URL, options: ReintersectReferenceUrlOptions = {}) =>
  isHostedAppUrl(url) ||
  isLocalAppUrl(url) ||
  Array.some(options.extraOrigins ?? [], (origin) => Option.contains(originOf(origin), url.origin));

interface ConversationTargetOptions {
  readonly url: URL;
  readonly postId: string;
  readonly teamSlug: string;
}

const conversationTarget = ({ postId, teamSlug, url }: ConversationTargetOptions) => {
  const permalink = getConversationPermalink({ origin: url.origin, postId, teamSlug });
  const decisionId = parseDecisionPermalinkHash(url.hash);

  if (!decisionId)
    return {
      provider: "reintersect" as const,
      kind: "post" as const,
      identifier: postId,
      url: permalink,
    };

  return {
    provider: "reintersect" as const,
    kind: "decision" as const,
    identifier: decisionId,
    postId,
    url: `${permalink}${formatDecisionPermalinkHash(decisionId)}`,
  };
};

interface CallTargetOptions {
  readonly url: URL;
  readonly callId: string;
  readonly postId: string;
  readonly teamSlug: string;
  readonly recap: boolean;
}

const callTarget = ({ callId, postId, recap, teamSlug, url }: CallTargetOptions) => {
  const path = { origin: url.origin, callId, postId, teamSlug };

  return {
    provider: "reintersect" as const,
    kind: "call" as const,
    identifier: callId,
    postId,
    url: recap
      ? getCallRecapPermalink({ ...path, ...callRecapAnchorParams(readCallRecapAnchor(url)) })
      : getCallPermalink(path),
  };
};

const targetOfLocation = (url: URL) => {
  const location = parsePermalinkPath(url.pathname);
  const anchor = parsePermalinkHash(url.hash);

  if (location?.kind === "circle" && anchor?.kind === "chatMessage")
    return {
      provider: "reintersect" as const,
      kind: "message" as const,
      identifier: anchor.messageId,
      url: getChatMessagePermalink({
        origin: url.origin,
        teamSlug: location.teamSlug,
        messageId: anchor.messageId,
      }),
    };

  if (location?.kind === "conversation")
    return conversationTarget({ url, postId: location.postId, teamSlug: location.teamSlug });
  if (location?.kind === "call" || location?.kind === "callRecap")
    return callTarget({ url, ...location, recap: location.kind === "callRecap" });
  if (location?.kind !== "agentConversation") return;

  return {
    provider: "reintersect" as const,
    kind: "agent" as const,
    identifier: location.conversationId,
    url: getAgentConversationPermalink({
      origin: url.origin,
      conversationId: location.conversationId,
    }),
  };
};

export const parseReintersectReferenceLocation = (value: string) =>
  Option.getOrUndefined(Option.map(parseLinkUrl(value), targetOfLocation));

export const parseReintersectReferenceUrl = (
  value: string,
  options: ReintersectReferenceUrlOptions = {},
) =>
  Option.getOrUndefined(
    parseLinkUrl(value).pipe(
      Option.filter((url) => isReintersectAppUrl(url, options)),
      Option.flatMap((url) => Option.fromNullable(targetOfLocation(url))),
    ),
  );

interface ReintersectReferenceTargetIdentity {
  readonly provider: string;
  readonly kind: string;
  readonly identifier: string;
  readonly url: string;
  readonly postId?: string;
}

const matchesReintersectReferenceTarget = (target: ReintersectReferenceTargetIdentity) => {
  const parsed = parseReintersectReferenceLocation(target.url);

  return (
    parsed !== undefined &&
    parsed.provider === target.provider &&
    parsed.kind === target.kind &&
    parsed.identifier === target.identifier &&
    parsed.url === target.url &&
    (!("postId" in parsed) || parsed.postId === target.postId)
  );
};

const ReintersectId = Schema.String.pipe(Schema.minLength(1), Schema.maxLength(256));

const ReintersectTargetBaseFields = {
  provider: Schema.Literal("reintersect"),
  identifier: ReintersectId,
  url: LinkUrlSchema,
};

export const ReintersectPostReferenceTarget = Schema.Struct({
  ...ReintersectTargetBaseFields,
  kind: Schema.Literal("post"),
}).pipe(Schema.filter(matchesReintersectReferenceTarget));

export const ReintersectMessageReferenceTarget = Schema.Struct({
  ...ReintersectTargetBaseFields,
  kind: Schema.Literal("message"),
}).pipe(Schema.filter(matchesReintersectReferenceTarget));

export const ReintersectDecisionReferenceTarget = Schema.Struct({
  ...ReintersectTargetBaseFields,
  kind: Schema.Literal("decision"),
  postId: ReintersectId,
}).pipe(Schema.filter(matchesReintersectReferenceTarget));

export const ReintersectAgentReferenceTarget = Schema.Struct({
  ...ReintersectTargetBaseFields,
  kind: Schema.Literal("agent"),
}).pipe(Schema.filter(matchesReintersectReferenceTarget));

export const ReintersectCallReferenceTarget = Schema.Struct({
  ...ReintersectTargetBaseFields,
  kind: Schema.Literal("call"),
  postId: ReintersectId,
}).pipe(Schema.filter(matchesReintersectReferenceTarget));

export const ReintersectReferenceTarget = Schema.Union(
  ReintersectPostReferenceTarget,
  ReintersectMessageReferenceTarget,
  ReintersectDecisionReferenceTarget,
  ReintersectAgentReferenceTarget,
  ReintersectCallReferenceTarget,
);

export type ReintersectReferenceTarget = typeof ReintersectReferenceTarget.Type;

const ReintersectBoundedText = Schema.String.pipe(Schema.maxLength(512));

const ReintersectCount = Schema.Number.pipe(Schema.finite(), Schema.int(), Schema.nonNegative());

const ReintersectDetailsBaseFields = {
  provider: Schema.Literal("reintersect"),
  ...ExternalReferenceDisplayFields,
};

export const ReintersectRestrictedReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("post", "message", "decision", "agent", "call"),
  access: Schema.Literal("restricted"),
});

export const ReintersectPostReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("post"),
  access: Schema.Literal("full"),
  circleId: ReintersectId,
  circleName: ReintersectBoundedText,
  circleSlug: ReintersectBoundedText,
  circleEmoji: Schema.NullOr(Schema.String.pipe(Schema.maxLength(64))),
  authorMemberId: Schema.NullOr(ReintersectId),
  authorName: Schema.NullOr(ReintersectBoundedText),
  replyCount: ReintersectCount,
  createdAt: Schema.String,
  lastActivityAt: Schema.NullOr(Schema.String),
  decision: Schema.NullOr(
    Schema.Struct({
      decisionId: ReintersectId,
      title: ReintersectBoundedText,
      decidedAt: Schema.optional(Schema.NullOr(Schema.String)),
    }),
  ),
});

export const ReintersectMessageReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("message"),
  access: Schema.Literal("full"),
  circleId: ReintersectId,
  circleName: ReintersectBoundedText,
  circleSlug: ReintersectBoundedText,
  circleEmoji: Schema.NullOr(Schema.String.pipe(Schema.maxLength(64))),
  authorMemberId: Schema.NullOr(ReintersectId),
  authorName: Schema.NullOr(ReintersectBoundedText),
  createdAt: Schema.String,
});

export const ReintersectDecisionReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("decision"),
  access: Schema.Literal("full"),
  postId: ReintersectId,
  circleId: ReintersectId,
  status: Schema.Literal("current", "superseded"),
  outcome: Schema.NullOr(Schema.String.pipe(Schema.maxLength(4000))),
  ownerMemberIds: Schema.Array(ReintersectId).pipe(Schema.maxItems(50)),
  ownerNames: Schema.Array(ReintersectBoundedText).pipe(Schema.maxItems(50)),
  resolvedByName: Schema.NullOr(ReintersectBoundedText),
  decidedAt: Schema.String,
});

export const ReintersectAgentReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("agent"),
  access: Schema.Literal("full"),
  summary: Schema.NullOr(Schema.String.pipe(Schema.maxLength(4000))),
  lastActivityAt: Schema.NullOr(Schema.String),
  ownerMemberId: ReintersectId,
  messageCount: ReintersectCount,
});

export const ReintersectCallReferenceDetails = Schema.Struct({
  ...ReintersectDetailsBaseFields,
  kind: Schema.Literal("call"),
  access: Schema.Literal("full"),
  postId: ReintersectId,
  circleId: ReintersectId,
});

export const ReintersectReferenceDetails = Schema.Union(
  ReintersectPostReferenceDetails,
  ReintersectMessageReferenceDetails,
  ReintersectDecisionReferenceDetails,
  ReintersectAgentReferenceDetails,
  ReintersectCallReferenceDetails,
  ReintersectRestrictedReferenceDetails,
);

export type ReintersectReferenceDetails = typeof ReintersectReferenceDetails.Type;
