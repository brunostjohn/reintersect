import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, HashMap, Layer, Option } from "effect";
import { vi } from "vitest";
import { INDEXABLE_CALL_WHERE } from "#jobs/meilisearch/callTranscriptDocuments";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { callRecapTargets, rawMessageId } from "./conversationAccess";

const SUBJECT = { memberId: "member-1", orgId: "org-1", userId: "user-1" };

const accessLayer = (calls: ReadonlyArray<unknown>) => {
  const findCalls = vi.fn(() => Effect.succeed(calls));
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, SUBJECT),
    Layer.succeed(PrismaService, { call: { findMany: findCalls } } as never),
  );

  return { findCalls, layer };
};

describe("callRecapTargets", () => {
  it.effect("resolves only indexable calls in the member's active Circles", () => {
    const { findCalls, layer } = accessLayer([
      { id: "call-1", postId: "post-1", team: { slug: "launch" } },
    ]);

    return callRecapTargets(["call-1", "call-2"]).pipe(
      Effect.tap((targets) =>
        Effect.sync(() => {
          expect(findCalls).toHaveBeenCalledWith({
            where: {
              ...INDEXABLE_CALL_WHERE,
              id: { in: ["call-1", "call-2"] },
              organizationId: SUBJECT.orgId,
              team: activeCircleWhere(SUBJECT),
            },
            select: { id: true, postId: true, team: { select: { slug: true } } },
          });
          expect(HashMap.get(targets, "call-1")).toStrictEqual(
            Option.some({ postId: "post-1", teamSlug: "launch" }),
          );
          expect(HashMap.has(targets, "call-2")).toBe(false);
        }),
      ),
      Effect.provide(layer),
    );
  });

  it.effect("skips the lookup when there are no call hits", () => {
    const { findCalls, layer } = accessLayer([]);

    return callRecapTargets([]).pipe(
      Effect.tap((targets) =>
        Effect.sync(() => {
          expect(HashMap.size(targets)).toBe(0);
          expect(findCalls).not.toHaveBeenCalled();
        }),
      ),
      Effect.provide(layer),
    );
  });
});

describe("rawMessageId", () => {
  it("strips the agent message document prefixes", () => {
    expect(rawMessageId("agent_message-1")).toBe("message-1");
    expect(rawMessageId("reply_reply-1")).toBe("reply-1");
    expect(rawMessageId("message-1")).toBe("message-1");
  });
});
