import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { builder } from "#builder";
import { postQueries } from "#queries/posts";

const SUMMER_PLANNING_POST_ID = "mentions-all-hands-summer-planning";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  orgId: REINTERSECT_ORG_ID,
};

interface SeedResourceOptions {
  postId: string;
  externalRef: string;
  createdAt: Date;
  boundBy?: "post" | "related";
  reason?: string;
  score?: number;
  dismissedAt?: Date;
}

const seedResource = (options: SeedResourceOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { postId, externalRef, createdAt } = options;

    yield* db.connectorResource.upsert({
      where: { organizationId_externalRef: { organizationId: REINTERSECT_ORG_ID, externalRef } },
      create: {
        organizationId: REINTERSECT_ORG_ID,
        provider: "Linear",
        externalRef,
        url: `https://linear.app/reintersect/issue/${externalRef}`,
        title: `Issue ${externalRef}`,
        description: "",
        state: "In Progress",
        details: { _tag: "linear", identifier: externalRef },
      },
      update: {},
    });

    return yield* db.postResource.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        postId,
        provider: "Linear",
        externalRef,
        boundBy: options.boundBy ?? "post",
        reason: options.reason ?? null,
        score: options.score ?? null,
        dismissedAt: options.dismissedAt ?? null,
        createdAt,
      },
    });
  });

interface SeedLinkOptions {
  fromPostId: string;
  toPostId: string;
  createdAt: Date;
  kind?: "mention" | "memory" | "similar";
  reason?: string;
  score?: number;
  dismissedAt?: Date;
}

const seedLink = (options: SeedLinkOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.postLink.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        fromPostId: options.fromPostId,
        toPostId: options.toPostId,
        kind: options.kind ?? "mention",
        source: options.kind === undefined ? "post" : null,
        reason: options.reason ?? null,
        score: options.score ?? null,
        dismissedAt: options.dismissedAt ?? null,
        createdAt: options.createdAt,
      },
    });
  });

type Session = typeof ctx;

const thisPost = (postId: string, session: Session = ctx) =>
  runZQL(postQueries.thisPost.fn({ args: { postId }, ctx: session }));

const ledger = (postId: string, session: Session = ctx) =>
  thisPost(postId, session).pipe(
    Effect.map((post) => ({
      mentionedIn: post?.mentionedIn ?? [],
      mentions: post?.mentions ?? [],
      resources: post?.resources ?? [],
    })),
  );

describe("posts.thisPost ledger", () => {
  it.effect(
    "carries the post's own bindings in creation order with their records",
    () =>
      Effect.gen(function* () {
        const newest = yield* seedResource({
          postId: DECISION_DEMO_POST_ID,
          externalRef: "linear:issue:PLT-2",
          createdAt: new Date("2026-06-21T11:40:00.000Z"),
        });
        const oldest = yield* seedResource({
          postId: DECISION_DEMO_POST_ID,
          externalRef: "linear:issue:PLT-1",
          createdAt: new Date("2026-06-20T11:40:00.000Z"),
        });
        yield* seedResource({
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          externalRef: "linear:issue:PLT-3",
          createdAt: new Date("2026-06-19T11:40:00.000Z"),
        });

        const { resources } = yield* ledger(DECISION_DEMO_POST_ID);

        expect(resources.map(({ id }) => id)).toStrictEqual([oldest.id, newest.id]);
        expect(resources[0]).toMatchObject({
          postId: DECISION_DEMO_POST_ID,
          provider: "Linear",
          externalRef: "linear:issue:PLT-1",
          boundBy: "post",
        });
        expect(resources[0]?.resource).toMatchObject({
          externalRef: "linear:issue:PLT-1",
          url: "https://linear.app/reintersect/issue/linear:issue:PLT-1",
          title: "Issue linear:issue:PLT-1",
          state: "In Progress",
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves out a restricted record until the member's own resolve was granted",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const binding = yield* seedResource({
          postId: DECISION_DEMO_POST_ID,
          externalRef: "linear:issue:PLT-9",
          createdAt: new Date("2026-06-21T11:40:00.000Z"),
        });
        const record = yield* db.connectorResource.update({
          where: {
            organizationId_externalRef: {
              organizationId: REINTERSECT_ORG_ID,
              externalRef: "linear:issue:PLT-9",
            },
          },
          data: { restricted: true },
        });

        expect((yield* ledger(DECISION_DEMO_POST_ID)).resources).toStrictEqual([]);

        yield* db.connectorResourceMemberAccess.create({
          data: {
            connectorResourceId: record.id,
            memberId: BRUNO_MEMBER_ID,
            granted: true,
            checkedAt: new Date(),
          },
        });

        expect((yield* ledger(DECISION_DEMO_POST_ID)).resources.map(({ id }) => id)).toStrictEqual([
          binding.id,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "carries the stored related bindings and leaves a dismissed one out",
    () =>
      Effect.gen(function* () {
        const related = yield* seedResource({
          postId: DECISION_DEMO_POST_ID,
          externalRef: "linear:issue:PLT-9",
          createdAt: new Date("2026-06-22T11:40:00.000Z"),
          boundBy: "related",
          reason: "Decided the digest window this conversation asks about",
          score: 0.62,
        });
        yield* seedResource({
          postId: DECISION_DEMO_POST_ID,
          externalRef: "linear:issue:PLT-10",
          createdAt: new Date("2026-06-23T11:40:00.000Z"),
          boundBy: "related",
          dismissedAt: new Date("2026-06-24T11:40:00.000Z"),
        });

        const { resources } = yield* ledger(DECISION_DEMO_POST_ID);

        expect(resources.map(({ id }) => id)).toStrictEqual([related.id]);
        expect(resources[0]).toMatchObject({
          boundBy: "related",
          reason: "Decided the digest window this conversation asks about",
          score: 0.62,
        });
        expect(resources[0]?.resource).toMatchObject({ title: "Issue linear:issue:PLT-9" });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "carries the links out of and into the post newest first with the far circle",
    () =>
      Effect.gen(function* () {
        yield* seedLink({
          fromPostId: DECISION_DEMO_POST_ID,
          toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          createdAt: new Date("2026-06-21T09:00:00.000Z"),
        });
        yield* seedLink({
          fromPostId: DECISION_DEMO_POST_ID,
          toPostId: SUMMER_PLANNING_POST_ID,
          createdAt: new Date("2026-06-24T09:00:00.000Z"),
          kind: "similar",
          reason: "Shares the planning thread",
          score: 0.71,
        });
        yield* seedLink({
          fromPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          toPostId: DECISION_DEMO_POST_ID,
          createdAt: new Date("2026-06-22T09:00:00.000Z"),
        });

        const { mentionedIn, mentions } = yield* ledger(DECISION_DEMO_POST_ID);

        expect(mentions.map(({ toPost }) => toPost?.id)).toStrictEqual([
          SUMMER_PLANNING_POST_ID,
          ALL_HANDS_LAUNCH_RETRO_POST_ID,
        ]);
        expect(mentions[0]).toMatchObject({
          fromPostId: DECISION_DEMO_POST_ID,
          kind: "similar",
          reason: "Shares the planning thread",
          score: 0.71,
        });
        expect(mentions[1]).toMatchObject({
          kind: "mention",
          source: "post",
          toPost: { team: { id: ALL_HANDS_TEAM_ID, name: "All Hands" } },
        });
        expect(mentionedIn.map(({ fromPost }) => fromPost?.id)).toStrictEqual([
          ALL_HANDS_LAUNCH_RETRO_POST_ID,
        ]);
        expect(mentionedIn[0]).toMatchObject({
          toPostId: DECISION_DEMO_POST_ID,
          fromPost: { team: { name: "All Hands" } },
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves out a link whose far post the reader cannot open and a dismissed one",
    () =>
      Effect.gen(function* () {
        yield* seedLink({
          fromPostId: DECISION_DEMO_POST_ID,
          toPostId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          createdAt: new Date("2026-06-21T09:00:00.000Z"),
        });
        yield* seedLink({
          fromPostId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          toPostId: DECISION_DEMO_POST_ID,
          createdAt: new Date("2026-06-21T09:00:00.000Z"),
          kind: "memory",
          score: 0.8,
        });
        yield* seedLink({
          fromPostId: DECISION_DEMO_POST_ID,
          toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          createdAt: new Date("2026-06-22T09:00:00.000Z"),
          dismissedAt: new Date("2026-06-23T09:00:00.000Z"),
        });
        yield* seedLink({
          fromPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          toPostId: DECISION_DEMO_POST_ID,
          createdAt: new Date("2026-06-22T09:00:00.000Z"),
          dismissedAt: new Date("2026-06-23T09:00:00.000Z"),
        });

        const { mentionedIn, mentions } = yield* ledger(DECISION_DEMO_POST_ID);

        expect(mentions).toStrictEqual([]);
        expect(mentionedIn).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "gives a reader without access to the post nothing at all",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedResource({
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          externalRef: "linear:issue:PLT-30",
          createdAt: new Date("2026-06-21T11:40:00.000Z"),
        });
        yield* seedLink({
          fromPostId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          createdAt: new Date("2026-06-21T09:00:00.000Z"),
        });
        const sandboxMember = yield* db.member.findFirstOrThrow({
          where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
        });

        expect(yield* thisPost(FABIA_ONLY_MENTION_VISUAL_POST_ID)).toBeUndefined();
        expect(yield* thisPost("missing-post")).toBeUndefined();
        expect(
          yield* thisPost(DECISION_DEMO_POST_ID, {
            ...ctx,
            memberId: sandboxMember.id,
            orgId: SANDBOX_ORG_ID,
          }),
        ).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const boundPostResources = (externalRef: string) =>
  runZQL(
    builder.connectorResource
      .where("organizationId", "=", REINTERSECT_ORG_ID)
      .where("externalRef", "=", externalRef)
      .related("postResources", (q) => q.orderBy("createdAt", "asc"))
      .one(),
  );

describe("connectorResource.postResources", () => {
  it.effect("carries the bindings of that record and no other record's", () =>
    Effect.gen(function* () {
      const boundToDecisionDemo = yield* seedResource({
        postId: DECISION_DEMO_POST_ID,
        externalRef: "linear:issue:PLT-21",
        createdAt: new Date("2026-06-25T11:40:00.000Z"),
      });
      const boundToLaunchRetro = yield* seedResource({
        postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        externalRef: "linear:issue:PLT-21",
        createdAt: new Date("2026-06-26T11:40:00.000Z"),
      });
      yield* seedResource({
        postId: DECISION_DEMO_POST_ID,
        externalRef: "linear:issue:PLT-22",
        createdAt: new Date("2026-06-27T11:40:00.000Z"),
      });

      const record = yield* boundPostResources("linear:issue:PLT-21");

      expect(record?.postResources.map(({ id }) => id)).toStrictEqual([
        boundToDecisionDemo.id,
        boundToLaunchRetro.id,
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
