import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  agentChatStoryGate,
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  type StoryGate,
} from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Exit, Layer } from "effect";
import { StoryAccess } from "#collab/auth/access";
import { signatureHash } from "#collab/room";
import { StoryNotFoundError } from "#collab/types";

const TEST_LAYER = StoryAccess.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const SALT = "story-access-salt";

const BRUNO = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };
const FABIA = { memberId: FABIA_MEMBER_ID, userId: FABIA_USER_ID, orgId: REINTERSECT_ORG_ID };
const AUSTIN = { memberId: AUSTIN_MEMBER_ID, userId: AUSTIN_USER_ID, orgId: REINTERSECT_ORG_ID };

interface SeedStoryOptions {
  readonly audience: {
    readonly audienceKind: "workspace" | "circle";
    readonly audienceTeamId?: string;
  };
  readonly gates: ReadonlyArray<StoryGate> | null;
}

const seedStory = Effect.fn("test.seedStory")(function* ({ audience, gates }: SeedStoryOptions) {
  const db = yield* PrismaService;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      createdByKind: "agent",
      ...audience,
      ...(gates === null
        ? {}
        : {
            doc: {
              create: {
                secretSalt: SALT,
                lensVersion: 1,
                schemaFingerprint: "fingerprint",
                gates: { createMany: { data: gates.map((gate) => ({ gate })) } },
              },
            },
          }),
    },
    select: { id: true },
  });

  return story.id;
});

const seedBrunoChat = Effect.gen(function* () {
  const db = yield* PrismaService;

  const chat = yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
    },
    select: { id: true },
  });

  return chat.id;
});

const notFound = (storyId: string) => Exit.fail(new StoryNotFoundError({ storyId }));

describe("StoryAccess", () => {
  it.effect("signs each reader with exactly the story gates they pass", () =>
    Effect.gen(function* () {
      const access = yield* StoryAccess;

      const brunoChatId = yield* seedBrunoChat;
      const storyId = yield* seedStory({
        audience: { audienceKind: "workspace" },
        gates: [
          circleStoryGate(ALL_HANDS_TEAM_ID),
          circleStoryGate(FABIA_TEAM_ID),
          pairStoryGate(AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID),
          agentChatStoryGate(brunoChatId),
          memberStoryGate(BRUNO_MEMBER_ID),
          memberStoryGate(FABIA_MEMBER_ID),
        ],
      });

      const bruno = yield* access.signature({ session: BRUNO, storyId });
      const fabia = yield* access.signature({ session: FABIA, storyId });
      const austin = yield* access.signature({ session: AUSTIN, storyId });

      expect([...bruno.gates].sort()).toStrictEqual(
        [
          circleStoryGate(ALL_HANDS_TEAM_ID),
          pairStoryGate(AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID),
          agentChatStoryGate(brunoChatId),
          memberStoryGate(BRUNO_MEMBER_ID),
        ].sort(),
      );
      expect([...fabia.gates].sort()).toStrictEqual(
        [
          circleStoryGate(ALL_HANDS_TEAM_ID),
          circleStoryGate(FABIA_TEAM_ID),
          memberStoryGate(FABIA_MEMBER_ID),
        ].sort(),
      );
      expect([...austin.gates].sort()).toStrictEqual(
        [
          circleStoryGate(ALL_HANDS_TEAM_ID),
          pairStoryGate(AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID),
        ].sort(),
      );
      expect(bruno.sigHash).toBe(signatureHash({ salt: SALT, gates: bruno.gates }));
      expect(new Set([bruno.sigHash, fabia.sigHash, austin.sigHash]).size).toBe(3);
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("hides a circle story from members outside the circle, as if it didn't exist", () =>
    Effect.gen(function* () {
      const access = yield* StoryAccess;

      const storyId = yield* seedStory({
        audience: { audienceKind: "circle", audienceTeamId: FABIA_TEAM_ID },
        gates: [],
      });

      const opened = yield* access.canOpen({ session: FABIA, storyId });

      expect(opened.story).toMatchObject({ id: storyId, audienceKind: "circle" });
      expect(yield* Effect.exit(access.canOpen({ session: BRUNO, storyId }))).toStrictEqual(
        notFound(storyId),
      );
      expect(yield* Effect.exit(access.signature({ session: BRUNO, storyId }))).toStrictEqual(
        notFound(storyId),
      );
      expect(
        yield* Effect.exit(access.canOpen({ session: BRUNO, storyId: "missing-story" })),
      ).toStrictEqual(notFound("missing-story"));
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("hides a story absorbed into another from every reader, as if it didn't exist", () =>
    Effect.gen(function* () {
      const access = yield* StoryAccess;
      const db = yield* PrismaService;

      const storyId = yield* seedStory({ audience: { audienceKind: "workspace" }, gates: [] });
      const destinationId = yield* seedStory({
        audience: { audienceKind: "workspace" },
        gates: [],
      });

      yield* db.storyDoc.update({
        where: { storyId },
        data: { absorbedIntoStoryId: destinationId },
      });

      expect(yield* Effect.exit(access.canOpen({ session: BRUNO, storyId }))).toStrictEqual(
        notFound(storyId),
      );
      expect(yield* Effect.exit(access.signature({ session: FABIA, storyId }))).toStrictEqual(
        notFound(storyId),
      );
      const opened = yield* access.canOpen({ session: BRUNO, storyId: destinationId });

      expect(Object.keys(opened.story)).not.toContain("doc");
      expect(Object.keys(opened.story)).not.toContain("absorbedIntoStoryId");
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("opens a story whose collab doc doesn't exist yet but can't sign it", () =>
    Effect.gen(function* () {
      const access = yield* StoryAccess;

      const storyId = yield* seedStory({ audience: { audienceKind: "workspace" }, gates: null });

      expect((yield* access.canOpen({ session: BRUNO, storyId })).story.id).toBe(storyId);
      expect(yield* Effect.exit(access.signature({ session: BRUNO, storyId }))).toStrictEqual(
        notFound(storyId),
      );
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("serves the cached signature until the member is invalidated", () =>
    Effect.gen(function* () {
      const access = yield* StoryAccess;
      const db = yield* PrismaService;

      const storyId = yield* seedStory({
        audience: { audienceKind: "workspace" },
        gates: [circleStoryGate(FABIA_TEAM_ID)],
      });

      const before = yield* access.signature({ session: FABIA, storyId });

      yield* db.teamMember.updateMany({
        where: { teamId: FABIA_TEAM_ID, memberId: FABIA_MEMBER_ID },
        data: { disabled: true },
      });

      expect(yield* access.signature({ session: FABIA, storyId })).toStrictEqual(before);

      yield* access.invalidateMember(FABIA_MEMBER_ID);

      expect((yield* access.signature({ session: FABIA, storyId })).gates).toStrictEqual([]);
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("checks a gate the story doesn't use yet against current membership", () =>
    Effect.gen(function* () {
      const access = yield* StoryAccess;

      const frens = circleStoryGate(FRENS_TEAM_ID);
      const passes = yield* Effect.all({
        bruno: access.passesGate({ session: BRUNO, gate: frens }),
        fabia: access.passesGate({ session: FABIA, gate: frens }),
        brunoPair: access.passesGate({
          session: BRUNO,
          gate: pairStoryGate(AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID),
        }),
        brunoAsFabia: access.passesGate({ session: BRUNO, gate: memberStoryGate(FABIA_MEMBER_ID) }),
      });

      expect(passes).toStrictEqual({
        bruno: true,
        fabia: false,
        brunoPair: true,
        brunoAsFabia: false,
      });
    }).pipe(Effect.provide(TEST_LAYER)),
  );

  it.effect("refuses every story to a deactivated member once invalidated", () =>
    Effect.gen(function* () {
      const access = yield* StoryAccess;
      const db = yield* PrismaService;

      const storyId = yield* seedStory({ audience: { audienceKind: "workspace" }, gates: [] });

      yield* access.canOpen({ session: AUSTIN, storyId });

      yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });
      yield* access.invalidateAll;

      expect(yield* Effect.exit(access.canOpen({ session: AUSTIN, storyId }))).toStrictEqual(
        notFound(storyId),
      );
    }).pipe(Effect.provide(TEST_LAYER)),
  );
});
