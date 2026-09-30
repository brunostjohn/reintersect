import type { ActivitySession } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { verifyRecapToken } from "@reintersect/effect/calls";
import {
  ExternalReferenceNotFound,
  ExternalReferenceUnavailable,
  getCallRecapPermalink,
  parsePublicRecapUrl,
} from "@reintersect/effect/schema";
import { appUrl, shareUrl } from "@reintersect/effect/utils";
import { Clock, Effect, Option } from "effect";
import { resolveAndPersist } from "./integrationsReferences";

const unreadableShareLink = () =>
  new ExternalReferenceNotFound({ message: "This recap link isn't one you can open here" });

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
          Option.match(Option.fromNullable(row), {
            onNone: () => Effect.fail(unreadableShareLink()),
            onSome: Effect.succeed,
          }),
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
