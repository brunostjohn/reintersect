import { describe, expect, it } from "@effect/vitest";
import { storyCollabViewsPresenceKey } from "@reintersect/background-jobs";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  storyAccessibleWhere,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Exit, Layer } from "effect";
import { StoryAccess } from "#collab/auth/access";
import { storyComposing } from "#collab/auth/composing";
import { storyViewsPresenceKey } from "#collab/ownership/presence";
import { StoryNotFoundError } from "#collab/types";

const TEST_LAYER = StoryAccess.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const BRUNO = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

const FABIA = { memberId: FABIA_MEMBER_ID, userId: FABIA_USER_ID, orgId: REINTERSECT_ORG_ID };

const seedComposingStory = Effect.gen(function* () {
  const db = yield* PrismaService;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      createdByKind: "person",
      createdByMemberId: BRUNO_MEMBER_ID,
      composeState: "finding",
      composePrompt: "Everything about pricing",
      composeRequestedByMemberId: BRUNO_MEMBER_ID,
    },
    select: { id: true },
  });

  return story.id;
});

describe("collab access while a story is composing", () => {
  it.effect(
    "opens a composing story for its requester only, and for everyone once it's written",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const access = yield* StoryAccess;

        const storyId = yield* seedComposingStory;
        const opens = (session: typeof BRUNO) =>
          access.canOpen({ session, storyId }).pipe(Effect.asVoid, Effect.exit);
        const matches = (session: typeof BRUNO) =>
          db.story.count({ where: { AND: [{ id: storyId }, storyAccessibleWhere(session)] } });

        expect(yield* storyComposing(storyId)).toBe(true);
        expect(yield* opens(BRUNO)).toStrictEqual(Exit.void);
        expect(yield* opens(FABIA)).toStrictEqual(Exit.fail(new StoryNotFoundError({ storyId })));
        expect([yield* matches(BRUNO), yield* matches(FABIA)]).toStrictEqual([1, 0]);

        yield* db.story.update({
          where: { id: storyId },
          data: { composeState: null, composePrompt: null, composeRequestedByMemberId: null },
        });
        yield* access.invalidateStory(storyId);

        expect(yield* storyComposing(storyId)).toBe(false);
        expect(yield* opens(FABIA)).toStrictEqual(Exit.void);
        expect(yield* matches(FABIA)).toBe(1);
      }).pipe(Effect.provide(TEST_LAYER)),
    { timeout: 60_000 },
  );

  it("reads the same presence key the collab hosts write", () => {
    expect(storyCollabViewsPresenceKey("story-1")).toBe(storyViewsPresenceKey("story-1"));
  });
});
