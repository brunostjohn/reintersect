import type { JSONContent } from "@tiptap/core";
import type { VisualReplyAudience } from "./types.ts";
import { PrismaService, READABLE_SHARE_PERMISSIONS } from "@reintersect/database";
import { parseReintersectReferenceUrl } from "@reintersect/effect/schema/externalReferences";
import { ExternalReferenceAttrsSchema, parseReferenceUrl } from "@reintersect/tiptap/isomorphic";
import { Effect, Match, Option, Schema } from "effect";
import { audienceCallWhere, audienceCircleWhere } from "./access.ts";
import { APP_ORIGINS } from "./prose.ts";

export interface ResolveCardOptions {
  readonly href: string;
  readonly audience: VisualReplyAudience;
}

const cardNode = (href: string) =>
  Option.map(
    Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(
      parseReferenceUrl(href, { appOrigins: APP_ORIGINS }),
    ),
    (attrs): JSONContent => ({ type: "referenceBlock", attrs }),
  );

type CardTarget = NonNullable<ReturnType<typeof parseReintersectReferenceUrl>>;

const exists = <E, R>(row: Effect.Effect<{ readonly id: string } | null, E, R>) =>
  Effect.map(row, (found) => found !== null);

const readableTarget = Effect.fn("circleAgent.visualReply.readableCard")(function* (
  target: CardTarget,
  audience: VisualReplyAudience,
) {
  const db = yield* PrismaService;

  const circleWhere = yield* audienceCircleWhere(audience);

  return yield* Match.value(target).pipe(
    Match.when({ kind: "post" }, ({ identifier }) =>
      exists(
        db.teamMessageBoardPost.findFirst({
          where: { id: identifier, team: circleWhere },
          select: { id: true },
        }),
      ),
    ),
    Match.when({ kind: "decision" }, ({ identifier, postId }) =>
      exists(
        db.teamMessageBoardPostDecision.findFirst({
          where: { id: identifier, postId, post: { team: circleWhere } },
          select: { id: true },
        }),
      ),
    ),
    Match.when({ kind: "call" }, ({ identifier }) =>
      exists(
        db.call.findFirst({
          where: {
            id: identifier,
            organizationId: audience.reader.orgId,
            ...audienceCallWhere(audience, circleWhere),
          },
          select: { id: true },
        }),
      ),
    ),
    Match.when({ kind: "agent" }, ({ identifier }) =>
      exists(
        db.memberAgentConversation.findFirst({
          where: {
            id: identifier,
            organizationId: audience.reader.orgId,
            deletedAt: null,
            parentId: null,
            sharedWithCircles: {
              some: { permission: { in: READABLE_SHARE_PERMISSIONS }, team: circleWhere },
            },
          },
          select: { id: true },
        }),
      ),
    ),
    Match.when({ kind: "message" }, () => Effect.succeed(false)),
    Match.when({ kind: "story" }, () => Effect.succeed(false)),
    Match.exhaustive,
  );
});

export const resolveCard = Effect.fn("circleAgent.visualReply.card")(function* ({
  href,
  audience,
}: ResolveCardOptions) {
  const target = Option.fromNullable(
    parseReintersectReferenceUrl(href, { extraOrigins: APP_ORIGINS }),
  );

  if (Option.isNone(target)) return Option.none<JSONContent>();

  const readable = yield* readableTarget(target.value, audience).pipe(
    Effect.catchTag("PrismaConnectionError", () => Effect.succeed(false)),
  );

  return readable ? cardNode(href) : Option.none<JSONContent>();
});
