import { type Prisma, PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Option, pipe } from "effect";
import { Audience, readableCircleWhere, sharedRepliesOnly, ToolAudience } from "#ai/tools/audience";
import { withSafeToolFailure } from "#ai/tools/lib";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import { CONNECT_SHARED_POST_WHERE, CONNECT_SHARED_REPLY_WHERE } from "#services/connectedCircles";
import { CircleReadInputError, CircleUnavailableError } from "./types";

const CIRCLE_SELECT = { id: true, name: true, slug: true, kind: true } as const;

const LIVE_CONVERSATION = {
  mergedIntoPostId: null,
} satisfies Prisma.TeamMessageBoardPostWhereInput;

export const entryVisibilityWhere = (sharedOnly: boolean): Prisma.CircleStreamEntryWhereInput =>
  sharedOnly
    ? {
        OR: [
          { kind: "message", message: { is: CONNECT_SHARED_REPLY_WHERE } },
          {
            kind: "conversation",
            post: { is: { AND: [LIVE_CONVERSATION, CONNECT_SHARED_POST_WHERE] } },
          },
        ],
      }
    : {
        OR: [
          { kind: "message", message: { is: PUBLISHED_COMMENT } },
          { kind: "conversation", post: { is: LIVE_CONVERSATION } },
          { kind: "call" },
        ],
      };

export const readableChat = Effect.gen(function* () {
  const currentUser = yield* CurrentUser;

  const circleWhere = yield* readableCircleWhere(currentUser);
  const sharedOnly = yield* sharedRepliesOnly;

  return { circleWhere, sharedOnly };
});

export const currentCircleId = Effect.map(ToolAudience, (audience) =>
  pipe(
    Option.liftPredicate(audience, Audience.$is("Circle")),
    Option.map(({ circleId }) => circleId),
  ),
);

export const circleUnavailable = (guidance: string) =>
  new CircleUnavailableError({ guidance, message: guidance });

export const circleReadInput = (guidance: string) =>
  new CircleReadInputError({ guidance, message: guidance });

export const CIRCLE_UNAVAILABLE_GUIDANCE =
  "That circle was not found or is not available here. Use a circle id from GetCircles or a SearchReintersect result.";

export interface FindReadableCircleOptions {
  readonly circleId: string;
  readonly circleWhere: Prisma.TeamWhereInput;
}

export const findReadableCircle = Effect.fn("ai.circleChat.findReadableCircle")(function* ({
  circleId,
  circleWhere,
}: FindReadableCircleOptions) {
  const db = yield* PrismaService;

  const circle = yield* withSafeToolFailure(
    db.team.findFirst({ where: { AND: [{ id: circleId }, circleWhere] }, select: CIRCLE_SELECT }),
  );

  return yield* Option.match(Option.fromNullable(circle), {
    onNone: () => Effect.fail(circleUnavailable(CIRCLE_UNAVAILABLE_GUIDANCE)),
    onSome: Effect.succeed,
  });
});

export interface FindCircleOrCurrentOptions {
  readonly circleId: Option.Option<string>;
  readonly circleWhere: Prisma.TeamWhereInput;
  readonly missing: string;
}

export const findCircleOrCurrent = Effect.fn("ai.circleChat.findCircleOrCurrent")(function* ({
  circleId,
  circleWhere,
  missing,
}: FindCircleOrCurrentOptions) {
  const chosen = yield* Option.match(circleId, {
    onNone: () => currentCircleId,
    onSome: (id) => Effect.succeed(Option.some(id)),
  });

  return yield* Option.match(chosen, {
    onNone: () => Effect.fail(circleReadInput(missing)),
    onSome: (id) => findReadableCircle({ circleId: id, circleWhere }),
  });
});
