import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Ref, Schema } from "effect";
import {
  HIDDEN_BLOCK,
  linkParagraph,
  linkProse,
  linkText,
  revalidatedLinks,
  seedSharedStory,
  sharedPayload,
  ungatedRead,
} from "#publicLinks/storyLinkFixtures";
import { StoredStoryPayloadSchema } from "#publicLinks/storyPayload";
import { refreshStoryPublicLinks } from "#publicLinks/storyRefresh";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const RefreshTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), BackgroundJobsTestLayer);

const REFRESH_TEST_TIMEOUT = 30_000;

const SHARED = sharedPayload([
  linkProse("person", linkParagraph("person", linkText("Kestrel budget is 40k."))),
  linkProse("kept", linkParagraph("kept", linkText("We ship Friday."))),
]);

interface CapturedEvent {
  readonly event: string;
  readonly properties: unknown;
}

const recordingAnalytics = Effect.gen(function* () {
  const captured = yield* Ref.make<ReadonlyArray<CapturedEvent>>([]);

  const layer = Layer.succeed(AnalyticsService, {
    forAgent: () => ({
      capture: (event: string, properties: unknown) =>
        Ref.update(captured, Array.append({ event, properties })),
    }),
  } as never);

  return { layer, events: Ref.get(captured) };
});

const storedPayloadOf = Effect.fn("test.storedPayloadOf")(function* (storyId: string) {
  const db = yield* PrismaService;

  const snapshot = yield* db.publicLinkSnapshot.findFirstOrThrow({
    where: { publicLink: { storyId } },
    select: { token: true, payload: true },
  });

  return {
    token: snapshot.token,
    raw: JSON.stringify(snapshot.payload),
    stored: yield* Schema.decodeUnknown(StoredStoryPayloadSchema)(snapshot.payload),
  };
});

describe("refreshStoryPublicLinks", () => {
  it.effect(
    "removes a person's paragraph made private from the stored copy and refreshes the caches",
    () =>
      Effect.gen(function* () {
        const { storyId, token } = yield* seedSharedStory(SHARED);

        yield* refreshStoryPublicLinks({
          organizationId: REINTERSECT_ORG_ID,
          storyId,
          readUngated: Effect.succeed(
            ungatedRead(HIDDEN_BLOCK, linkParagraph("kept", linkText("We ship Friday."))),
          ),
        });

        const after = yield* storedPayloadOf(storyId);

        expect(Array.map(after.stored.blocks, ({ id }) => id)).toStrictEqual(["kept"]);
        expect(after.raw).not.toContain("Kestrel");
        expect(after.token).toBe(token);
        expect(yield* revalidatedLinks).toStrictEqual([[{ kind: "story", token }]]);
      }).pipe(Effect.provide(RefreshTestLayer)),
    REFRESH_TEST_TIMEOUT,
  );

  it.effect(
    "rewrites nothing when nothing became private and still refreshes the caches",
    () =>
      Effect.gen(function* () {
        const { storyId, token } = yield* seedSharedStory(SHARED);
        const before = yield* storedPayloadOf(storyId);

        yield* refreshStoryPublicLinks({
          organizationId: REINTERSECT_ORG_ID,
          storyId,
          readUngated: Effect.succeed(
            ungatedRead(
              linkParagraph("person", linkText("Kestrel budget is 40k.")),
              linkParagraph("kept", linkText("We ship Friday.")),
            ),
          ),
        });

        expect((yield* storedPayloadOf(storyId)).raw).toBe(before.raw);
        expect(yield* revalidatedLinks).toStrictEqual([[{ kind: "story", token }]]);
      }).pipe(Effect.provide(RefreshTestLayer)),
    REFRESH_TEST_TIMEOUT,
  );

  it.effect(
    "stops the link when the ungated story can't be read, so nothing private stays public",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const analytics = yield* recordingAnalytics;

        const { storyId, token, linkId } = yield* seedSharedStory(SHARED);

        yield* refreshStoryPublicLinks({
          organizationId: REINTERSECT_ORG_ID,
          storyId,
          readUngated: Effect.fail("story owner unavailable"),
        }).pipe(Effect.provide(analytics.layer));

        expect(yield* db.publicLink.count({ where: { storyId } })).toBe(0);
        expect(yield* revalidatedLinks).toStrictEqual([[{ kind: "story", token }]]);
        expect(yield* analytics.events).toStrictEqual([
          {
            event: "public_link_stopped",
            properties: {
              link_kind: "story",
              link_shape: "outcome",
              target_link_id: linkId,
              target_source_id: storyId,
              stopped_by: "refresh_failed",
              $insert_id: `public_link_stopped:${linkId}`,
            },
          },
        ]);
      }).pipe(Effect.provide(RefreshTestLayer)),
    REFRESH_TEST_TIMEOUT,
  );

  it.effect(
    "never reads a story that has no public link",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const reads = yield* Ref.make(0);
        const story = yield* db.story.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            createdByKind: "agent",
            title: "Unshared",
            audienceKind: "workspace",
          },
        });

        yield* refreshStoryPublicLinks({
          organizationId: REINTERSECT_ORG_ID,
          storyId: story.id,
          readUngated: Effect.as(
            Ref.update(reads, (count) => count + 1),
            ungatedRead(),
          ),
        });

        expect(yield* Ref.get(reads)).toBe(0);
        expect(yield* revalidatedLinks).toStrictEqual([]);
      }).pipe(Effect.provide(RefreshTestLayer)),
    REFRESH_TEST_TIMEOUT,
  );
});
