import type { PublicLinkKind } from "@reintersect/effect/types";
import type { SessionCtx } from "@reintersect/zero/helpers";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PublicLinksDisabledError } from "@reintersect/effect/errors";
import { Composio } from "@reintersect/effect/services";
import { PASSPORT_SHARE_NAMES, PosthogTest, passportShareFixture } from "@reintersect/effect/test";
import {
  PublicDecisionPayloadSchema,
  PublicPassportPayloadSchema,
  PublicPostPayloadSchema,
} from "@reintersect/effect/types";
import { Effect, Equal, Exit, Layer, Option, Schema } from "effect";
import { vi } from "vitest";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  seedDecision,
} from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { publicLinkServerMutators } from "#mutations/server/publicLinks";
import { writeCachedPassport } from "#passport/cache";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(false) };
});

const SHARE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  KeyValueStore.layerMemory,
  Layer.succeed(Composio, {} as unknown as Composio),
);

interface ShareOptions {
  readonly ctx: SessionCtx;
  readonly kind: PublicLinkKind;
  readonly sourceId: string;
  readonly includePeople?: boolean;
}

const share = ({ ctx, kind, sourceId, includePeople }: ShareOptions) => {
  const args = {
    id: createId(),
    kind,
    sourceId,
    includeReplies: true,
    includePeople,
    token: createId(),
  };

  return runInServerTransaction(publicLinkServerMutators.create.effect({ args, ctx })).pipe(
    Effect.as(args),
  );
};

const readLink = Effect.fn("test.readLink")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.publicLink.findUnique({ where: { id }, include: { snapshot: true } });
});

const capturedProperties = Effect.fn("test.capturedProperties")(function* (event: string) {
  const posthog = yield* PosthogTest;

  return (yield* posthog.getCapturedEvents)
    .filter((captured) => captured.event === event)
    .map(({ properties }) => properties);
});

const revalidatedLinks = Effect.gen(function* () {
  const jobs = yield* BackgroundJobsTest;

  return (yield* jobs.getScheduledJobs)
    .filter(({ jobId }) => jobId === "revalidate-public-links")
    .map(({ payload }) => payload);
});

describe("[zero.server] publicLinks.create", () => {
  it.live(
    "swaps the placeholder for a share token, writes the snapshot under it and captures the share",
    Effect.fn(
      function* () {
        const args = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });
        const link = yield* readLink(args.id);
        const properties = yield* capturedProperties("public_link_created");

        expect(link?.token).not.toBe(args.token);
        expect(link?.token).toMatch(SHARE_TOKEN);
        expect(link?.snapshot?.token).toBe(link?.token);
        expect(
          yield* Schema.decodeUnknown(PublicPostPayloadSchema)(link?.snapshot?.payload),
        ).toMatchObject({ conversation: { id: ALL_HANDS_LAUNCH_RETRO_POST_ID } });
        expect(properties).toEqual([
          expect.objectContaining({
            link_kind: "post",
            target_link_id: args.id,
            target_source_id: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            include_replies: true,
          }),
        ]);
        expect(JSON.stringify(properties)).not.toContain(link?.token);
        expect(JSON.stringify(properties)).not.toContain(args.token);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "freezes the current decision for a decision link",
    Effect.fn(
      function* () {
        yield* seedDecision({ postId: ALL_HANDS_LAUNCH_RETRO_POST_ID, titleText: "Ship it" });

        const args = yield* share({
          ctx: AUSTIN_CTX,
          kind: "decision",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });
        const link = yield* readLink(args.id);

        expect(link?.snapshot?.token).toBe(link?.token);
        expect(
          yield* Schema.decodeUnknown(PublicDecisionPayloadSchema)(link?.snapshot?.payload),
        ).toMatchObject({ post: { title: expect.any(String) } });
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "keeps the first link when the source is shared again",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const first = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });
        const shared = yield* readLink(first.id);
        const second = yield* share({
          ctx: BRUNO_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });

        expect(yield* readLink(second.id)).toBeNull();
        expect((yield* readLink(first.id))?.token).toBe(shared?.token);
        expect(
          yield* db.publicLink.count({ where: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID } }),
        ).toBe(1);
        expect(yield* capturedProperties("public_link_created")).toHaveLength(1);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "refuses to create or update links while the workspace has them turned off",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const existing = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });
        const before = yield* readLink(existing.id);

        yield* db.organization.update({
          where: { id: REINTERSECT_ORG_ID },
          data: { publicLinksEnabled: false },
        });

        const created = yield* share({
          ctx: FABIA_CTX,
          kind: "post",
          sourceId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
        }).pipe(Effect.exit);
        const rotated = yield* runInServerTransaction(
          publicLinkServerMutators.rotate.effect({
            args: { id: existing.id, includeReplies: false, token: createId() },
            ctx: AUSTIN_CTX,
          }),
        ).pipe(Effect.exit);

        expect(Equal.equals(created, Exit.fail(new PublicLinksDisabledError()))).toBe(true);
        expect(Equal.equals(rotated, Exit.fail(new PublicLinksDisabledError()))).toBe(true);
        expect(
          yield* db.publicLink.count({ where: { postId: FABIA_ONLY_MENTION_VISUAL_POST_ID } }),
        ).toBe(0);
        expect((yield* readLink(existing.id))?.token).toBe(before?.token);
        expect(yield* capturedProperties("public_link_rotated")).toEqual([]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] publicLinks.rotate", () => {
  it.live(
    "re-snapshots under a new token, invalidates the old pages and makes the rotator the sharer",
    Effect.fn(
      function* () {
        const args = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });
        const before = yield* readLink(args.id);
        const placeholder = createId();

        yield* runInServerTransaction(
          publicLinkServerMutators.rotate.effect({
            args: { id: args.id, includeReplies: false, token: placeholder },
            ctx: BRUNO_CTX,
          }),
        );

        const after = yield* readLink(args.id);
        const properties = yield* capturedProperties("public_link_rotated");

        expect(before?.createdById).toBe(AUSTIN_MEMBER_ID);
        expect(after?.createdById).toBe(BRUNO_MEMBER_ID);
        expect(after?.token).toMatch(SHARE_TOKEN);
        expect(after?.token).not.toBe(before?.token);
        expect(after?.token).not.toBe(placeholder);
        expect(after?.snapshot?.token).toBe(after?.token);
        expect(after?.includeReplies).toBe(false);
        expect(yield* revalidatedLinks).toEqual([
          { links: [{ kind: "post", token: before?.token }] },
        ]);
        expect(properties).toEqual([
          expect.objectContaining({
            link_kind: "post",
            target_link_id: args.id,
            target_source_id: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            include_replies: false,
          }),
        ]);
        expect(JSON.stringify(properties)).not.toContain(after?.token);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] publicLinks.stop", () => {
  it.live(
    "lets an admin outside the circle stop a link and records it as an admin stop",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const args = yield* share({
          ctx: FABIA_CTX,
          kind: "post",
          sourceId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
        });
        const before = yield* readLink(args.id);

        yield* runInServerTransaction(
          publicLinkServerMutators.stop.effect({
            args: { id: args.id },
            ctx: AUSTIN_CTX,
          }),
        );

        expect(yield* readLink(args.id)).toBeNull();
        expect(
          yield* db.publicLinkSnapshot.findUnique({ where: { publicLinkId: args.id } }),
        ).toBeNull();
        expect(yield* revalidatedLinks).toEqual([
          { links: [{ kind: "post", token: before?.token }] },
        ]);
        expect(yield* capturedProperties("public_link_stopped")).toEqual([
          expect.objectContaining({
            link_kind: "post",
            target_link_id: args.id,
            target_source_id: FABIA_ONLY_MENTION_VISUAL_POST_ID,
            stopped_by: "admin",
          }),
        ]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "records a stop by someone who can read the source as a sharer stop",
    Effect.fn(
      function* () {
        const args = yield* share({
          ctx: AUSTIN_CTX,
          kind: "post",
          sourceId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });

        yield* runInServerTransaction(
          publicLinkServerMutators.stop.effect({
            args: { id: args.id },
            ctx: AUSTIN_CTX,
          }),
        );

        expect(yield* readLink(args.id)).toBeNull();
        expect(yield* capturedProperties("public_link_stopped")).toEqual([
          expect.objectContaining({ stopped_by: "sharer" }),
        ]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const bearerPassport = passportShareFixture({
  bearerMemberId: BRUNO_MEMBER_ID,
  memberId: AUSTIN_MEMBER_ID,
});

const cacheBrunoPassport = writeCachedPassport({
  subject: BRUNO_CTX,
  passport: Option.some(bearerPassport),
});

describe("[zero.server] publicLinks for a passport", () => {
  it.live(
    "freezes the bearer's scrubbed passport, records its node count and captures the share",
    Effect.fn(
      function* () {
        yield* cacheBrunoPassport;

        const args = yield* share({
          ctx: BRUNO_CTX,
          kind: "passport",
          sourceId: BRUNO_MEMBER_ID,
        });
        const link = yield* readLink(args.id);
        const payload = yield* Schema.decodeUnknown(PublicPassportPayloadSchema)(
          link?.snapshot?.payload,
        );
        const properties = yield* capturedProperties("public_link_created");

        expect(link).toMatchObject({
          kind: "passport",
          passportMemberId: BRUNO_MEMBER_ID,
          includePeople: false,
          sourceCountAtSnapshot: bearerPassport.nodes.length,
        });
        expect(link?.token).toMatch(SHARE_TOKEN);
        expect(link?.snapshot?.token).toBe(link?.token);
        expect(payload.showPeople).toBe(false);
        expect(JSON.stringify(link?.snapshot?.payload)).not.toContain(PASSPORT_SHARE_NAMES.entity);
        expect(JSON.stringify(link?.snapshot?.payload)).not.toContain(AUSTIN_MEMBER_ID);
        expect(properties).toEqual([
          expect.objectContaining({
            link_kind: "passport",
            target_link_id: args.id,
            target_source_id: BRUNO_MEMBER_ID,
            include_replies: false,
            include_people: false,
          }),
        ]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "re-snapshots with people when the bearer turns them on",
    Effect.fn(
      function* () {
        yield* cacheBrunoPassport;

        const args = yield* share({
          ctx: BRUNO_CTX,
          kind: "passport",
          sourceId: BRUNO_MEMBER_ID,
        });
        const before = yield* readLink(args.id);

        yield* runInServerTransaction(
          publicLinkServerMutators.rotate.effect({
            args: { id: args.id, includeReplies: false, includePeople: true, token: createId() },
            ctx: BRUNO_CTX,
          }),
        );

        const after = yield* readLink(args.id);
        const payload = yield* Schema.decodeUnknown(PublicPassportPayloadSchema)(
          after?.snapshot?.payload,
        );

        expect(after?.token).not.toBe(before?.token);
        expect(after?.includePeople).toBe(true);
        expect(payload.showPeople).toBe(true);
        expect(payload.passport.chapters.people?.[0]?.memberId).toBe(AUSTIN_MEMBER_ID);
        expect(yield* revalidatedLinks).toEqual([
          { links: [{ kind: "passport", token: before?.token }] },
        ]);
        expect(yield* capturedProperties("public_link_rotated")).toEqual([
          expect.objectContaining({ link_kind: "passport", include_people: true }),
        ]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "records the bearer's stop as a sharer stop and an admin's as an admin stop",
    Effect.fn(
      function* () {
        yield* cacheBrunoPassport;

        const own = yield* share({ ctx: BRUNO_CTX, kind: "passport", sourceId: BRUNO_MEMBER_ID });

        yield* runInServerTransaction(
          publicLinkServerMutators.stop.effect({ args: { id: own.id }, ctx: BRUNO_CTX }),
        );

        const again = yield* share({ ctx: BRUNO_CTX, kind: "passport", sourceId: BRUNO_MEMBER_ID });

        yield* runInServerTransaction(
          publicLinkServerMutators.stop.effect({ args: { id: again.id }, ctx: AUSTIN_CTX }),
        );

        expect(yield* readLink(own.id)).toBeNull();
        expect(yield* readLink(again.id)).toBeNull();
        expect(yield* capturedProperties("public_link_stopped")).toEqual([
          expect.objectContaining({ link_kind: "passport", stopped_by: "sharer" }),
          expect.objectContaining({ link_kind: "passport", stopped_by: "admin" }),
        ]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
