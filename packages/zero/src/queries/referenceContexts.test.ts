import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import {
  REFERENCE_CONTEXTS_PER_POST_MAX,
  referenceContextQueries,
} from "#queries/referenceContexts";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  orgId: REINTERSECT_ORG_ID,
};

const WEB_REF = "web:https://example.com/launch-notes";

const seedResource = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef: WEB_REF,
      url: "https://example.com/launch-notes",
      title: "Launch notes",
      description: "",
      state: "ready",
      details: { _tag: "web" },
    },
  });
});

interface SeedContextOptions {
  postId: string;
  hostKey: string;
  status?: "pending" | "ready" | "skipped" | "failed";
  updatedAt: Date;
}

const seedContext = ({ hostKey, postId, status = "ready", updatedAt }: SeedContextOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.referenceContext.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        postId,
        hostKey,
        provider: "Web",
        externalRef: WEB_REF,
        status,
        line: status === "ready" ? `Why ${hostKey} matters` : null,
        updatedAt,
      },
    });
  });

const at = (minute: number) => new Date(Date.UTC(2026, 8, 20, 12, minute));

const forPost = (postId: string) =>
  runZQL(referenceContextQueries.forPost.fn({ args: { postId }, ctx }));

describe("referenceContexts.forPost", () => {
  it.effect(
    "returns the ready lines of a post newest first, capped, through a post leg pinned by its id",
    () =>
      Effect.gen(function* () {
        yield* seedResource;
        yield* Effect.forEach(
          Array.from({ length: 10 }, (_, index) => index),
          (index) =>
            seedContext({
              postId: DECISION_DEMO_POST_ID,
              hostKey: `reply-${index}`,
              updatedAt: at(index),
            }),
          { discard: true },
        );
        yield* seedContext({
          postId: DECISION_DEMO_POST_ID,
          hostKey: "pending-host",
          status: "pending",
          updatedAt: at(30),
        });
        yield* seedContext({
          postId: DECISION_DEMO_POST_ID,
          hostKey: "skipped-host",
          status: "skipped",
          updatedAt: at(31),
        });
        yield* seedContext({
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          hostKey: "other-post",
          updatedAt: at(40),
        });

        const rows = yield* forPost(DECISION_DEMO_POST_ID);

        expect(rows).toHaveLength(REFERENCE_CONTEXTS_PER_POST_MAX);
        expect(rows.map(({ hostKey }) => hostKey)).toStrictEqual(
          Array.from(
            { length: REFERENCE_CONTEXTS_PER_POST_MAX },
            (_, index) => `reply-${9 - index}`,
          ),
        );
        expect(
          rows.every(
            ({ status, postId }) => status === "ready" && postId === DECISION_DEMO_POST_ID,
          ),
        ).toBe(true);
        expect(
          (yield* forPost(ALL_HANDS_LAUNCH_RETRO_POST_ID)).map(({ hostKey }) => hostKey),
        ).toStrictEqual(["other-post"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "gives nothing for a post in a circle the member cannot open",
    () =>
      Effect.gen(function* () {
        yield* seedResource;
        yield* seedContext({
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          hostKey: "private-post",
          updatedAt: at(0),
        });

        expect(yield* forPost(FABIA_ONLY_MENTION_VISUAL_POST_ID)).toStrictEqual([]);
        expect(yield* forPost("missing-post")).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
