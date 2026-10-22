import type { ActivitySession } from "@reintersect/database";
import type { Prisma } from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { verifyRecapToken } from "@reintersect/effect/calls";
import {
  ExternalReferenceNotFound,
  ExternalReferenceUnavailable,
  formatDecisionPermalinkHash,
  getAgentConversationPermalink,
  getCallRecapPermalink,
  getConversationPermalink,
  parsePublicLinkUrl,
  parsePublicRecapUrl,
} from "@reintersect/effect/schema";
import { appUrl, shareUrl } from "@reintersect/effect/utils";
import { Clock, Effect, Match, Option, Schema } from "effect";
import { resolveAndPersist } from "./integrationsReferences";

const unreadableShareLink = () =>
  new ExternalReferenceNotFound({ message: "This recap link isn't one you can open here" });

const unreadablePublicLink = () =>
  new ExternalReferenceNotFound({ message: "This link isn't one you can open here" });

const CALL_SELECT = {
  postId: true,
  timelineOriginMs: true,
  team: { select: { slug: true } },
} as const;

export interface ResolveCallShareLinkOptions {
  readonly session: ActivitySession;
  readonly url: string;
}

export const resolveCallShareLink = Effect.fn("integrations.resolveCallShareLink")(
  function* ({ session, url }: ResolveCallShareLinkOptions) {
    const db = yield* PrismaService;

    const link = yield* Option.match(
      Option.fromNullable(parsePublicRecapUrl(url, { extraOrigins: [shareUrl] })),
      { onNone: () => Effect.fail(unreadableShareLink()), onSome: Effect.succeed },
    );
    const nowMs = yield* Clock.currentTimeMillis;
    const { callId } = yield* verifyRecapToken({ token: link.token, nowMs }).pipe(
      Effect.catchTag("CallRecapUnavailableError", () => Effect.fail(unreadableShareLink())),
    );

    yield* Effect.annotateCurrentSpan("call.id", callId);

    const call = yield* db.call
      .findFirst({ where: { id: callId, organizationId: session.orgId }, select: CALL_SELECT })
      .pipe(
        Effect.flatMap((row) =>
          Option.match(
            Option.flatMap(Option.fromNullable(row), ({ postId, team, ...rest }) =>
              Option.map(
                Option.all({
                  postId: Option.fromNullable(postId),
                  team: Option.fromNullable(team),
                }),
                (scope) => ({ ...rest, ...scope }),
              ),
            ),
            {
              onNone: () => Effect.fail(unreadableShareLink()),
              onSome: Effect.succeed,
            },
          ),
        ),
      );
    const recapUrl = getCallRecapPermalink({
      origin: appUrl,
      callId,
      postId: call.postId,
      teamSlug: call.team.slug,
    });
    const { details } = yield* resolveAndPersist({
      session,
      target: {
        provider: "reintersect",
        kind: "call",
        identifier: callId,
        postId: call.postId,
        url: recapUrl,
      },
      trigger: "hover",
    });

    if (
      details.provider !== "reintersect" ||
      details.kind !== "call" ||
      details.access !== "full"
    ) {
      return yield* unreadableShareLink();
    }

    return {
      details: { ...details, url: recapUrl },
      timelineOriginMs: call.timelineOriginMs === null ? null : Number(call.timelineOriginMs),
    };
  },
  Effect.catchTag("PrismaConnectionError", () =>
    Effect.fail(new ExternalReferenceUnavailable({ message: "Unable to read this recap link" })),
  ),
);

const SHARED_POST_SELECT = {
  id: true,
  currentDecisionId: true,
  team: { select: { slug: true } },
} as const;

const SHARED_LINK_SELECT = {
  decisionId: true,
  agentConversationId: true,
  post: { select: SHARED_POST_SELECT },
} satisfies Prisma.PublicLinkSelect;

const ResolvableKind = Schema.Literal("post", "decision", "agentChat", "chatConversation");

export interface ResolvePublicLinkShareOptions {
  readonly session: ActivitySession;
  readonly url: string;
}

export const resolvePublicLinkShare = Effect.fn("integrations.resolvePublicLinkShare")(
  function* ({ session, url }: ResolvePublicLinkShareOptions) {
    const db = yield* PrismaService;

    const { kind, token } = yield* Option.match(
      Option.fromNullable(parsePublicLinkUrl(url, { extraOrigins: [shareUrl] })),
      { onNone: () => Effect.fail(unreadablePublicLink()), onSome: Effect.succeed },
    );

    if (!Schema.is(ResolvableKind)(kind)) return yield* unreadablePublicLink();

    const shared = yield* db.publicLink
      .findFirst({
        where: { token, kind, organizationId: session.orgId },
        select: SHARED_LINK_SELECT,
      })
      .pipe(
        Effect.flatMap((row) =>
          Option.match(Option.fromNullable(row), {
            onNone: () => Effect.fail(unreadablePublicLink()),
            onSome: Effect.succeed,
          }),
        ),
      );
    const sharedPost = Option.fromNullable(shared.post);
    const conversationUrl = Option.map(sharedPost, (post) =>
      getConversationPermalink({ origin: appUrl, postId: post.id, teamSlug: post.team.slug }),
    );
    const target = yield* Match.value(kind).pipe(
      Match.whenOr("post", "chatConversation", () =>
        Option.all({ post: sharedPost, postUrl: conversationUrl }).pipe(
          Option.map(({ post, postUrl }) => ({
            provider: "reintersect" as const,
            kind: "post" as const,
            identifier: post.id,
            url: postUrl,
          })),
        ),
      ),
      Match.when("decision", () =>
        Option.all({
          post: sharedPost,
          postUrl: conversationUrl,
          decisionId: Option.orElse(Option.fromNullable(shared.decisionId), () =>
            Option.flatMap(sharedPost, ({ currentDecisionId }) =>
              Option.fromNullable(currentDecisionId),
            ),
          ),
        }).pipe(
          Option.map(({ post, postUrl, decisionId }) => ({
            provider: "reintersect" as const,
            kind: "decision" as const,
            identifier: decisionId,
            postId: post.id,
            url: `${postUrl}${formatDecisionPermalinkHash(decisionId)}`,
          })),
        ),
      ),
      Match.when("agentChat", () =>
        Option.map(Option.fromNullable(shared.agentConversationId), (conversationId) => ({
          provider: "reintersect" as const,
          kind: "agent" as const,
          identifier: conversationId,
          url: getAgentConversationPermalink({ origin: appUrl, conversationId }),
        })),
      ),
      Match.exhaustive,
      Option.match({
        onNone: () => Effect.fail(unreadablePublicLink()),
        onSome: Effect.succeed,
      }),
    );

    yield* Effect.annotateCurrentSpan("reference.kind", target.kind);

    const { details } = yield* resolveAndPersist({ session, target, trigger: "hover" });

    if (
      details.provider !== "reintersect" ||
      (details.kind !== "post" && details.kind !== "decision" && details.kind !== "agent") ||
      details.access !== "full"
    ) {
      return yield* unreadablePublicLink();
    }

    return details;
  },
  Effect.catchTag("PrismaConnectionError", () =>
    Effect.fail(new ExternalReferenceUnavailable({ message: "Unable to read this link" })),
  ),
);
