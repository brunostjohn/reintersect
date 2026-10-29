import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleMembershipClientMutators } from "@reintersect/zero/mutations";
import { Array, Effect } from "effect";
import { vi } from "vitest";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { aiShareServerMutators } from "#mutations/server/ai/share";
import { storyJobs } from "#mutations/server/stories/testFixtures";
import { teamServerMutators } from "#mutations/server/team";
import { teamMemberServerMutators } from "#mutations/server/teamMember";

vi.mock("#circleChat/flag", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#circleChat/flag")>();
  const effect = await import("effect");

  return { ...actual, circleChatEnabled: () => effect.Effect.succeed(true) };
});

const bruno = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const fabia = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const regateScopes = Effect.map(storyJobs("regate-story-sources"), (jobs) =>
  Array.map(jobs, ({ payload }) => payload),
);

const refilteredMembers = Effect.map(storyJobs("refilter-story-briefs"), (jobs) =>
  Array.map(jobs, ({ payload }) => payload),
);

const circleRegate = (teamId: string) => ({
  organizationId: REINTERSECT_ORG_ID,
  scope: { _tag: "circle", teamId },
});

const chatRegate = (agentConversationId: string) => ({
  organizationId: REINTERSECT_ORG_ID,
  scope: { _tag: "agentChat", agentConversationId },
});

const refilterOf = (memberId: string) => ({ organizationId: REINTERSECT_ORG_ID, memberId });

const createPublicCircle = Effect.gen(function* () {
  const id = createId();

  yield* runMutator(teamServerMutators.create, {
    args: {
      createdAt: Date.now(),
      id,
      teamMemberId: createId(),
      slug: `refilter-${id}`,
      name: "Open room",
      emoji: "🚪",
      visibility: "public",
    },
    ctx: bruno,
  });

  return id;
});

const seedSharedChat = Effect.gen(function* () {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.memberAgentConversation.create({
    data: { id, memberId: BRUNO_MEMBER_ID, organizationId: REINTERSECT_ORG_ID, title: "Plan" },
  });
  yield* runMutator(aiShareServerMutators.addMemberShare, {
    args: { id: createId(), conversationId: id, memberId: FABIA_MEMBER_ID },
    ctx: bruno,
  });

  return id;
});

describe("[zero.server] circle membership story triggers", () => {
  it.effect(
    "re-checks story coverage when someone joins a circle, without refiltering briefs",
    Effect.fn(
      function* () {
        yield* runMutator(teamMemberServerMutators.add, {
          args: {
            createdAt: Date.now(),
            id: createId(),
            teamSlug: "bruno-only",
            memberId: FABIA_MEMBER_ID,
          },
          ctx: bruno,
        });

        expect(yield* regateScopes).toMatchObject([circleRegate(BRUNO_TEAM_ID)]);
        expect(yield* refilteredMembers).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "re-checks story coverage once for a batch of new members",
    Effect.fn(
      function* () {
        yield* runMutator(teamMemberServerMutators.batchAdd, {
          args: {
            createdAt: Date.now(),
            slug: "bruno-only",
            members: [
              { id: createId(), memberId: FABIA_MEMBER_ID, role: "member" },
              { id: createId(), memberId: AUSTIN_MEMBER_ID, role: "member" },
            ],
          },
          ctx: bruno,
        });

        expect(yield* regateScopes).toMatchObject([circleRegate(BRUNO_TEAM_ID)]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "re-checks coverage and refilters the removed member's briefs when they lose a private circle",
    Effect.fn(
      function* () {
        yield* runMutator(teamMemberServerMutators.remove, {
          args: { teamSlug: "all-hands", memberId: FABIA_MEMBER_ID },
          ctx: bruno,
        });

        expect(yield* regateScopes).toMatchObject([circleRegate(ALL_HANDS_TEAM_ID)]);
        expect(yield* refilteredMembers).toStrictEqual([refilterOf(FABIA_MEMBER_ID)]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "re-checks coverage and refilters the leaver's briefs when they leave a private circle",
    Effect.fn(
      function* () {
        yield* runMutator(teamMemberServerMutators.leave, {
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: fabia,
        });

        expect(yield* regateScopes).toMatchObject([circleRegate(ALL_HANDS_TEAM_ID)]);
        expect(yield* refilteredMembers).toStrictEqual([refilterOf(FABIA_MEMBER_ID)]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "never refilters briefs when someone leaves a public circle",
    Effect.fn(
      function* () {
        const teamId = yield* createPublicCircle;

        yield* runMutator(circleMembershipClientMutators.join, {
          args: { teamId },
          ctx: fabia,
        });
        yield* runMutator(teamMemberServerMutators.leave, {
          args: { teamId },
          ctx: fabia,
        });

        expect(yield* regateScopes).toMatchObject([circleRegate(teamId)]);
        expect(yield* refilteredMembers).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] agent chat share story triggers", () => {
  it.effect(
    "re-checks coverage and refilters the member's briefs when a chat is unshared from them",
    Effect.fn(
      function* () {
        const conversationId = yield* seedSharedChat;

        yield* runMutator(aiShareServerMutators.removeMemberShare, {
          args: { conversationId, memberId: FABIA_MEMBER_ID },
          ctx: bruno,
        });

        expect(yield* regateScopes).toMatchObject([chatRegate(conversationId)]);
        expect(yield* refilteredMembers).toStrictEqual([refilterOf(FABIA_MEMBER_ID)]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "re-checks coverage and refilters the leaver's briefs when they leave a shared chat",
    Effect.fn(
      function* () {
        const conversationId = yield* seedSharedChat;

        yield* runMutator(aiShareServerMutators.leaveSharedConversation, {
          args: { conversationId },
          ctx: fabia,
        });

        expect(yield* regateScopes).toMatchObject([chatRegate(conversationId)]);
        expect(yield* refilteredMembers).toStrictEqual([refilterOf(FABIA_MEMBER_ID)]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
