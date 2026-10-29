import type { StoryPhase } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Clock, Effect, Exit } from "effect";
import {
  BRUNO_CTX,
  createServerTestLayer,
  MockConfigProvider,
  sandboxBrunoCtx,
  seedStory,
} from "#__test__/index";
import { storyLifecycleServerMutators } from "#mutations/server/stories/lifecycle";
import {
  runStoryMutation,
  storyEvents,
  storyJobs,
  storyLabelsOf,
} from "#mutations/server/stories/testFixtures";
import { seedStoryLink } from "#publicLinks/storyLinkFixtures";

interface SetPhaseOptions {
  readonly storyId: string;
  readonly phase: StoryPhase;
  readonly waitingOnMemberId?: string;
}

const setPhase = ({ storyId, phase, waitingOnMemberId }: SetPhaseOptions) =>
  Effect.flatMap(Clock.currentTimeMillis, (at) =>
    storyLifecycleServerMutators.setPhase.effect({
      args: { storyId, phase, waitingOnMemberId, changeId: createId(), at },
      ctx: BRUNO_CTX,
    }),
  );

describe("[zero.server] stories.setPhase", () => {
  it.live(
    "labels the person's status, captures the phase it moved from, and skips an unchanged repeat",
    Effect.fn(
      function* () {
        const story = yield* seedStory({ phase: "discussing" });

        expect(
          yield* runStoryMutation(
            setPhase({ storyId: story.id, phase: "waiting", waitingOnMemberId: FABIA_MEMBER_ID }),
          ),
        ).toStrictEqual(Exit.void);
        expect(
          yield* runStoryMutation(
            setPhase({ storyId: story.id, phase: "waiting", waitingOnMemberId: FABIA_MEMBER_ID }),
          ),
        ).toStrictEqual(Exit.void);

        const { steers, corrections } = yield* storyLabelsOf(story.id);

        expect(corrections).toMatchObject([
          {
            kind: "statusSet",
            payload: {
              phase: "waiting",
              fromPhase: "discussing",
              waitingOnMemberId: FABIA_MEMBER_ID,
            },
          },
        ]);
        expect(steers).toMatchObject([
          { kind: "statusSet", beforeText: "discussing", afterText: "waiting", gateKey: "story" },
        ]);
        expect(yield* storyEvents("story_phase_set")).toMatchObject([
          { story_id: story.id, phase: "waiting", from_phase: "discussing" },
        ]);
        expect(yield* storyJobs("sync-story-to-meilisearch")).toMatchObject([
          { payload: { storyId: story.id } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "refuses waiting on someone outside the workspace and labels nothing",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const outsider = yield* sandboxBrunoCtx;

        expect(
          yield* runStoryMutation(
            setPhase({ storyId: story.id, phase: "waiting", waitingOnMemberId: outsider.memberId }),
          ),
        ).toStrictEqual(
          Exit.fail(
            new InvalidArgumentException({
              message: "That person isn't in this workspace.",
              argumentName: "waitingOnMemberId",
            }),
          ),
        );
        expect(yield* storyLabelsOf(story.id)).toStrictEqual({ steers: [], corrections: [] });
        expect(yield* storyEvents("story_phase_set")).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "asks for a story brief after the third phase a person sets, and never for a repeat",
    Effect.fn(
      function* () {
        const story = yield* seedStory({ phase: "discussing" });

        yield* runStoryMutation(setPhase({ storyId: story.id, phase: "doing" }));
        yield* runStoryMutation(setPhase({ storyId: story.id, phase: "doing" }));
        yield* runStoryMutation(setPhase({ storyId: story.id, phase: "done" }));

        expect(yield* storyJobs("write-story-brief")).toStrictEqual([]);

        yield* runStoryMutation(setPhase({ storyId: story.id, phase: "discussing" }));

        expect(yield* storyJobs("write-story-brief")).toMatchObject([
          { payload: { organizationId: BRUNO_CTX.orgId, trigger: "phaseChanges" } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] stories.dismiss and stories.restore", () => {
  it.live(
    "labels each change once and captures it as a correction",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const args = { storyId: story.id };

        yield* runStoryMutation(
          storyLifecycleServerMutators.dismiss.effect({ args, ctx: BRUNO_CTX }),
        );
        yield* runStoryMutation(
          storyLifecycleServerMutators.dismiss.effect({ args, ctx: BRUNO_CTX }),
        );
        yield* runStoryMutation(
          storyLifecycleServerMutators.restore.effect({ args, ctx: BRUNO_CTX }),
        );

        const { steers, corrections } = yield* storyLabelsOf(story.id);

        expect(corrections.map(({ kind }) => kind).sort()).toStrictEqual(["dismiss", "restore"]);
        expect(steers.map(({ kind }) => kind).sort()).toStrictEqual(["dismiss", "restore"]);
        expect(yield* storyEvents("story_corrected")).toMatchObject([
          { story_id: story.id, kind: "dismiss" },
          { story_id: story.id, kind: "restore" },
        ]);
        expect(yield* storyJobs("remove-notifications")).toMatchObject([
          { payload: { deleteKey: `story::${story.id}` } },
        ]);
        expect(yield* storyJobs("sync-story-to-meilisearch")).toMatchObject([
          { payload: { storyId: story.id } },
          { payload: { storyId: story.id } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "refreshes a shared story's public page when it's dismissed and again when it's restored",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const { token } = yield* seedStoryLink({ storyId: story.id });
        const args = { storyId: story.id };

        yield* runStoryMutation(
          storyLifecycleServerMutators.dismiss.effect({ args, ctx: BRUNO_CTX }),
        );
        yield* runStoryMutation(
          storyLifecycleServerMutators.restore.effect({ args, ctx: BRUNO_CTX }),
        );

        expect(yield* storyJobs("revalidate-public-links")).toMatchObject([
          { payload: { links: [{ kind: "story", token }] } },
          { payload: { links: [{ kind: "story", token }] } },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] stories.requestUpdate", () => {
  it.live(
    "asks the writer for a manual update once per cooldown",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const story = yield* seedStory();
        const request = storyLifecycleServerMutators.requestUpdate.effect({
          args: { storyId: story.id },
          ctx: BRUNO_CTX,
        });

        yield* runStoryMutation(request);
        yield* runStoryMutation(request);

        expect(yield* storyJobs("write-story")).toMatchObject([
          { payload: { storyId: story.id, reason: "manual", urgency: "urgent" } },
        ]);
        expect(yield* storyEvents("story_update_requested")).toMatchObject([
          { story_id: story.id },
        ]);
        expect(
          (yield* db.story.findUniqueOrThrow({ where: { id: story.id } })).updateRequestedAt,
        ).not.toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});
