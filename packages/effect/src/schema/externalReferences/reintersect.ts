import { Array, Option, Schema } from "effect";
import { LinkUrlSchema, parseLinkUrl } from "#links/index";
import {
  getAgentConversationPermalink,
  getCallPermalink,
  getCallRecapPermalink,
  getChatMessagePermalink,
  getCirclePermalink,
  getConversationPermalink,
  getPersonPermalink,
  getStoryPermalink,
  parsePermalinkPath,
} from "#schema/permalinkUrls";
import {
  formatDecisionPermalinkHash,
  parseDecisionPermalinkHash,
  parsePermalinkHash,
} from "#schema/replyPermalink";
import { callRecapAnchorParams, readCallRecapAnchor } from "./reintersectCall";

const REINTERSECT_APP_HOST = "app.reintersect.com";
const REINTERSECT_INTERNAL_DASHBOARD_HOST =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.dashboard-internal\.corp\.reintersect\.com$/u;
const REINTERSECT_LOCAL_HOSTS: ReadonlyArray<string> = ["localhost", "127.0.0.1"];

const REINTERSECT_INDEX_SEGMENT = "all";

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
  const unanchored = url.hash === "";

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
  if (location?.kind === "story")
    return {
      provider: "reintersect" as const,
      kind: "story" as const,
      identifier: location.storyId,
      url: getStoryPermalink({ origin: url.origin, storyId: location.storyId }),
    };
  if (unanchored && location?.kind === "person" && location.personId !== REINTERSECT_INDEX_SEGMENT)
    return {
      provider: "reintersect" as const,
      kind: "person" as const,
      identifier: location.personId,
      url: getPersonPermalink({ origin: url.origin, personId: location.personId }),
    };
  if (unanchored && location?.kind === "circle" && location.teamSlug !== REINTERSECT_INDEX_SEGMENT)
    return {
      provider: "reintersect" as const,
      kind: "circle" as const,
      identifier: location.teamSlug,
      url: getCirclePermalink({ origin: url.origin, teamSlug: location.teamSlug }),
    };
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

type ReintersectLocationTarget = NonNullable<ReturnType<typeof targetOfLocation>>;

type ReintersectMentionTarget = Extract<ReintersectLocationTarget, { kind: "person" | "circle" }>;

const linksAsReference = (
  target: ReintersectLocationTarget,
): target is Exclude<ReintersectLocationTarget, ReintersectMentionTarget> =>
  target.kind !== "person" && target.kind !== "circle";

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
      Option.filter(linksAsReference),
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

export const ReintersectReferenceIdSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(256),
);

const ReintersectTargetBaseFields = {
  provider: Schema.Literal("reintersect"),
  identifier: ReintersectReferenceIdSchema,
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
  postId: ReintersectReferenceIdSchema,
}).pipe(Schema.filter(matchesReintersectReferenceTarget));

export const ReintersectAgentReferenceTarget = Schema.Struct({
  ...ReintersectTargetBaseFields,
  kind: Schema.Literal("agent"),
}).pipe(Schema.filter(matchesReintersectReferenceTarget));

export const ReintersectCallReferenceTarget = Schema.Struct({
  ...ReintersectTargetBaseFields,
  kind: Schema.Literal("call"),
  postId: ReintersectReferenceIdSchema,
}).pipe(Schema.filter(matchesReintersectReferenceTarget));

export const ReintersectStoryReferenceTarget = Schema.Struct({
  ...ReintersectTargetBaseFields,
  kind: Schema.Literal("story"),
}).pipe(Schema.filter(matchesReintersectReferenceTarget));

export const ReintersectPersonReferenceTarget = Schema.Struct({
  ...ReintersectTargetBaseFields,
  kind: Schema.Literal("person"),
}).pipe(Schema.filter(matchesReintersectReferenceTarget));

export const ReintersectCircleReferenceTarget = Schema.Struct({
  ...ReintersectTargetBaseFields,
  kind: Schema.Literal("circle"),
}).pipe(Schema.filter(matchesReintersectReferenceTarget));

export const ReintersectReferenceTarget = Schema.Union(
  ReintersectPostReferenceTarget,
  ReintersectMessageReferenceTarget,
  ReintersectDecisionReferenceTarget,
  ReintersectAgentReferenceTarget,
  ReintersectCallReferenceTarget,
  ReintersectStoryReferenceTarget,
  ReintersectPersonReferenceTarget,
  ReintersectCircleReferenceTarget,
);

export type ReintersectReferenceTarget = typeof ReintersectReferenceTarget.Type;
