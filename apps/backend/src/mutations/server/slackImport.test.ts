import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Array, Effect, Equal, Exit } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { slackImportServerMutators } from "#mutations/server/slackImport";

const seedImport = Effect.gen(function* () {
  const db = yield* PrismaService;

  const slackImport = yield* db.slackImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      source: "oauth",
      wizardStep: "circles",
    },
  });
  const channels = yield* Effect.forEach(["eng", "eng-alerts", "general", "random"], (name) =>
    db.slackImportChannel.create({
      data: { importId: slackImport.id, slackChannelId: `C_${name}`, name },
    }),
  );

  return { importId: slackImport.id, channelIds: channels.map(({ id }) => id) };
});

const confirmArgs = ({
  importId,
  channelIds,
}: {
  importId: string;
  channelIds: ReadonlyArray<string>;
}) => {
  const [eng = "", alerts = "", general = "", random = ""] = channelIds;

  return {
    importId,
    createdAt: Date.now(),
    groups: [
      {
        groupId: createId(),
        name: "Engineering",
        emoji: "🛠️",
        channelIds: Array.make(eng, alerts),
        target: {
          _tag: "create" as const,
          teamId: createId(),
          teamMemberId: createId(),
          slug: "slack-engineering",
          visibility: "public" as const,
        },
      },
      {
        groupId: createId(),
        name: "All Hands",
        emoji: "📣",
        channelIds: Array.make(general),
        target: { _tag: "existing" as const, teamId: ALL_HANDS_TEAM_ID },
      },
    ],
    folds: [],
    skippedChannelIds: [random],
  };
};

describe("[zero.server] slackImport.confirmCircles", () => {
  it.effect(
    "creates circles through the team mutator and captures the confirmation",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [engineering, allHands] = args.groups;

        const result = yield* runMutator(slackImportServerMutators.confirmCircles, {
          args,
          ctx: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.succeed(undefined))).toBe(true);

        const createdTeamId = engineering?.target.teamId ?? "";

        expect(yield* db.team.findUniqueOrThrow({ where: { id: createdTeamId } })).toMatchObject({
          slug: "slack-engineering",
          name: "Engineering",
          visibility: "public",
          orgId: REINTERSECT_ORG_ID,
        });

        const groups = yield* db.slackImportGroup.findMany({
          where: { importId: seeded.importId },
          orderBy: { position: "asc" },
        });

        expect(groups).toMatchObject([
          { id: engineering?.groupId, confirmed: true, teamId: createdTeamId, position: 0 },
          { id: allHands?.groupId, confirmed: true, teamId: ALL_HANDS_TEAM_ID, position: 1 },
        ]);

        const channels = yield* db.slackImportChannel.findMany({
          where: { importId: seeded.importId },
          orderBy: { name: "asc" },
        });

        expect(channels.map(({ name, decision }) => [name, decision])).toStrictEqual([
          ["eng", "merge"],
          ["eng-alerts", "merge"],
          ["general", "keep"],
          ["random", "skip"],
        ]);
        expect(
          yield* db.slackImport.findUniqueOrThrow({ where: { id: seeded.importId } }),
        ).toMatchObject({ wizardStep: "people" });

        const captures = yield* posthog.getCapturedEvents;
        const confirmed = captures.filter(
          ({ event }) => event === "slack_import_circles_confirmed",
        );

        expect(confirmed).toHaveLength(1);
        expect(confirmed[0]?.properties).toMatchObject({
          import_id: seeded.importId,
          kept: 1,
          merged: 2,
          skipped: 1,
          folded: 0,
          circles_created: 1,
        });
        expect(captures.some(({ event }) => event === "circle_created")).toBe(true);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "suffixes a create slug that a workspace circle already uses",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);
        const [engineering] = args.groups;

        yield* db.team.create({
          data: {
            name: "Engineering",
            slug: "slack-engineering",
            emoji: "🛠️",
            visibility: "public",
            orgId: REINTERSECT_ORG_ID,
          },
        });

        const result = yield* runMutator(slackImportServerMutators.confirmCircles, {
          args,
          ctx: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.succeed(undefined))).toBe(true);
        expect(
          yield* db.team.findUniqueOrThrow({ where: { id: engineering?.target.teamId ?? "" } }),
        ).toMatchObject({ slug: "slack-engineering-2", orgId: REINTERSECT_ORG_ID });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "rejects members who are not workspace admins before creating circles",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const seeded = yield* seedImport;
        const args = confirmArgs(seeded);

        const result = yield* runMutator(slackImportServerMutators.confirmCircles, {
          args,
          ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new NotAllowedException({
                message: "This import can't change its Circles anymore.",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* db.team.findFirst({ where: { slug: "slack-engineering" } })).toBeNull();
        expect(yield* posthog.getCapturedEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "passes folds to the client effect and captures the fold count",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const seeded = yield* seedImport;
        const incident = yield* db.slackImportChannel.create({
          data: {
            importId: seeded.importId,
            slackChannelId: "C_incident-7",
            name: "incident-7",
            isArchived: true,
          },
        });
        const args = confirmArgs(seeded);
        const [engineering] = args.groups;

        const result = yield* runMutator(slackImportServerMutators.confirmCircles, {
          args: {
            ...args,
            folds: [{ channelId: incident.id, groupId: engineering?.groupId ?? "" }],
          },
          ctx: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.succeed(undefined))).toBe(true);
        expect(
          yield* db.slackImportChannel.findUniqueOrThrow({ where: { id: incident.id } }),
        ).toMatchObject({ groupId: engineering?.groupId, decision: "fold", skipReason: null });

        const captures = yield* posthog.getCapturedEvents;
        const confirmed = captures.filter(
          ({ event }) => event === "slack_import_circles_confirmed",
        );

        expect(confirmed).toHaveLength(1);
        expect(confirmed[0]?.properties).toMatchObject({
          import_id: seeded.importId,
          kept: 1,
          merged: 2,
          skipped: 1,
          folded: 1,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
