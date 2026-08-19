import type { RedisClientService, WebPush } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  observeRedisPublications,
  RedisTestLayer,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { PostDecidedNotification } from "#notifications/postDecided";

const POST_ID = "post-1";
const DECISION_ID = "decision-1";
const RESOLVER_ID = "member-1";

interface RunnablePostDecidedNotification {
  run: (
    payload: { postId: string; decisionId: string },
    context: { actorId?: string },
  ) => Effect.Effect<void, unknown, PrismaService | RedisClientService | WebPush>;
}

const notification = PostDecidedNotification as unknown as RunnablePostDecidedNotification;

describe("PostDecidedNotification", () => {
  it.effect("does not fan out when the decision belongs to another post", () => {
    const findFirstOrThrow = vi.fn(() => Effect.fail({ _tag: "DecisionPostMismatch" as const }));
    const createManyAndReturn = vi.fn();
    const prismaLayer = Layer.succeed(PrismaService, {
      teamMessageBoardPostSubscriber: {
        findMany: () => Effect.succeed([{ teamMember: { memberId: RESOLVER_ID } }]),
      },
      teamMessageBoardPostDecision: { findFirstOrThrow },
      notification: { createManyAndReturn },
    } as never);

    return Effect.gen(function* () {
      const { result, publications } = yield* observeRedisPublications({
        operation: notification
          .run({ postId: POST_ID, decisionId: DECISION_ID }, { actorId: RESOLVER_ID })
          .pipe(Effect.exit),
      });

      expect(Exit.isFailure(result)).toBe(true);
      expect(findFirstOrThrow).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: DECISION_ID, postId: POST_ID } }),
      );
      expect(createManyAndReturn).not.toHaveBeenCalled();
      expect(publications).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.mergeAll(RedisTestLayer, WebPushTestLayer, prismaLayer)));
  });
});
