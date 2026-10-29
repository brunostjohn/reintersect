import { beforeEach, describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Array, Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { aiShareServerMutators } from "#mutations/server/ai/share";
import { FailingStorySchedulerLive, storyJobs } from "#mutations/server/stories/testFixtures";
import { teamServerMutators } from "#mutations/server/team";

const flag = vi.hoisted(() => ({ enabled: true }));

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(flag.enabled) };
});

beforeEach(() => {
  flag.enabled = true;
});

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const regateScopes = Effect.map(storyJobs("regate-story-sources"), (jobs) =>
  Array.map(jobs, ({ payload }) => payload),
);

const createPublicCircle = Effect.gen(function* () {
  const id = createId();

  yield* runMutator(teamServerMutators.create, {
    args: {
      createdAt: Date.now(),
      id,
      teamMemberId: createId(),
      slug: `regate-${id}`,
      name: "Launch room",
      emoji: "🚀",
      visibility: "public",
    },
    ctx: bruno,
  });

  return id;
});

const seedAgentChat = Effect.gen(function* () {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.memberAgentConversation.create({
    data: { id, memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID, title: "Plan" },
  });

  return id;
});

describe("[zero.server] story regate triggers", () => {
  it.effect(
    "narrows story text once a circle goes private",
    Effect.fn(
      function* () {
        const teamId = yield* createPublicCircle;

        yield* runMutator(teamServerMutators.transitionToPrivate, {
          args: { id: teamId },
          ctx: bruno,
        });

        expect(yield* regateScopes).toMatchObject([
          { organizationId: REINTERSECT_ORG_ID, scope: { _tag: "circle", teamId } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "narrows story text when a circle changes kind, and not when the kind stays",
    Effect.fn(
      function* () {
        const teamId = yield* createPublicCircle;

        yield* runMutator(teamServerMutators.setKind, {
          args: { teamId, kind: "chat" },
          ctx: bruno,
        });

        const unchanged = yield* regateScopes;

        yield* runMutator(teamServerMutators.setKind, {
          args: { teamId, kind: "posts" },
          ctx: bruno,
        });

        expect(unchanged).toStrictEqual([]);
        expect(yield* regateScopes).toMatchObject([
          { organizationId: REINTERSECT_ORG_ID, scope: { _tag: "circle", teamId } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "narrows story text when an agent chat leaves a circle, never when it joins one",
    Effect.fn(
      function* () {
        const conversationId = yield* seedAgentChat;

        yield* runMutator(aiShareServerMutators.addCircleShare, {
          args: { id: createId(), conversationId, teamId: FRENS_TEAM_ID },
          ctx: bruno,
        });

        const afterShare = yield* regateScopes;

        yield* runMutator(aiShareServerMutators.removeCircleShare, {
          args: { conversationId, teamId: FRENS_TEAM_ID },
          ctx: bruno,
        });

        expect(afterShare).toStrictEqual([]);
        expect(yield* regateScopes).toMatchObject([
          {
            organizationId: REINTERSECT_ORG_ID,
            scope: { _tag: "agentChat", agentConversationId: conversationId },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "still makes the circle private when the regate can't be scheduled",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const teamId = yield* createPublicCircle;

        const exit = yield* runMutator(teamServerMutators.transitionToPrivate, {
          args: { id: teamId },
          ctx: bruno,
        }).pipe(Effect.exit);
        const team = yield* db.team.findUniqueOrThrow({ where: { id: teamId } });

        expect(exit).toStrictEqual(Exit.succeed(undefined));
        expect(team.visibility).toBe("private");
        expect(yield* regateScopes).toStrictEqual([]);
      },
      Effect.provide(
        Layer.mergeAll(
          createServerTestLayer({ seed: true }),
          Layer.fresh(FailingStorySchedulerLive),
        ),
      ),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
