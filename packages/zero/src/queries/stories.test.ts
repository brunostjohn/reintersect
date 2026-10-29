import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import {
  circleStoryGate,
  memberStoryGate,
  pairStoryGate,
  STORY_PHASE_RANK,
  STORY_UNGATED_KEY,
  type StoryPhase,
  type StoryRevisionReason,
} from "@reintersect/effect/schema";
import { Array, Effect } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  grantMemberShare,
  queryJoins,
  queryRelations,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { STORY_REACTIONS_LIMIT, storyQueries } from "#queries/stories";

type Ctx = typeof BRUNO_CTX;

const BASE_TIME = Date.UTC(2026, 9, 1, 9);

const PAGE = { dir: "forward", limit: 50, start: null } as const;

const LIST_TOP = { ...PAGE, dir: "backward" } as const;

const minuteAt = (minute: number) => new Date(BASE_TIME + minute * 60_000);

interface RowGate {
  readonly gateKind: "story" | "circle" | "pair" | "agentChat" | "member";
  readonly gateKey: string;
  readonly gateTeamId?: string;
  readonly gatePairAId?: string;
  readonly gatePairBId?: string;
  readonly gateMemberId?: string;
}

const UNGATED = { gateKind: "story", gateKey: STORY_UNGATED_KEY } satisfies RowGate;

const circleGate = (teamId: string) =>
  ({ gateKind: "circle", gateKey: circleStoryGate(teamId), gateTeamId: teamId }) satisfies RowGate;

const pairGate = (memberA: string, memberB: string) =>
  ({
    gateKind: "pair",
    gateKey: pairStoryGate(memberA, memberB),
    gatePairAId: memberA,
    gatePairBId: memberB,
  }) satisfies RowGate;

const memberGate = (memberId: string) =>
  ({
    gateKind: "member",
    gateKey: memberStoryGate(memberId),
    gateMemberId: memberId,
  }) satisfies RowGate;

interface SeedStoryOptions {
  readonly organizationId?: string;
  readonly audienceKind?: "workspace" | "circle" | "pair" | "agentChat" | "member";
  readonly audienceTeamId?: string;
  readonly audiencePairAId?: string;
  readonly audiencePairBId?: string;
  readonly audienceAgentConversationId?: string;
  readonly audienceMemberId?: string;
  readonly dismissedAt?: Date;
  readonly mergedIntoStoryId?: string;
  readonly archivedAt?: Date;
  readonly phase?: StoryPhase;
  readonly phaseRank?: number;
  readonly title?: string;
  readonly minute?: number;
}

const seedStory = Effect.fn("test.seedStory")(function* ({
  audienceKind = "workspace",
  minute = 0,
  title = `Story ${minute}`,
  ...story
}: SeedStoryOptions = {}) {
  const db = yield* PrismaService;

  return yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind,
      createdByKind: "agent",
      title,
      lastActivityAt: minuteAt(minute),
      ...story,
    },
  });
});

interface SeedGatedRowOptions {
  readonly storyId: string;
  readonly gate?: RowGate;
  readonly minute?: number;
}

interface SeedSourceOptions extends SeedGatedRowOptions {
  readonly postId?: string;
  readonly organizationId?: string;
}

const seedSource = Effect.fn("test.seedSource")(function* ({
  storyId,
  gate = UNGATED,
  minute = 0,
  postId,
  organizationId = REINTERSECT_ORG_ID,
}: SeedSourceOptions) {
  const db = yield* PrismaService;

  return yield* db.storySource.create({
    data: {
      storyId,
      organizationId,
      kind: "conversation",
      sourceKey: createId(),
      assignedBy: "machine",
      assignedRule: "similar",
      occurredAt: minuteAt(minute),
      lastActivityAt: minuteAt(minute),
      postId,
      ...gate,
    },
  });
});

interface SeedRevisionOptions extends SeedGatedRowOptions {
  readonly reason?: StoryRevisionReason;
}

const seedRevision = Effect.fn("test.seedRevision")(function* ({
  storyId,
  gate = UNGATED,
  minute = 0,
  reason = "scheduled",
}: SeedRevisionOptions) {
  const db = yield* PrismaService;

  return yield* db.storyRevision.create({
    data: {
      storyId,
      actorKind: "agent",
      reason,
      summary: "Updated where it stands",
      at: minuteAt(minute),
      ...gate,
    },
  });
});

interface SeedMemberRowOptions extends SeedGatedRowOptions {
  readonly memberId: string;
}

const seedReaction = Effect.fn("test.seedReaction")(function* ({
  storyId,
  memberId,
  gate = UNGATED,
  minute = 0,
}: SeedMemberRowOptions) {
  const db = yield* PrismaService;

  return yield* db.storyReaction.create({
    data: {
      storyId,
      memberId,
      emoji: "👍",
      anchorKey: createId(),
      createdAt: minuteAt(minute),
      ...gate,
    },
  });
});

const seedRun = Effect.fn("test.seedRun")(function* ({
  storyId,
  memberId,
  gate = UNGATED,
  minute = 0,
}: SeedMemberRowOptions) {
  const db = yield* PrismaService;

  return yield* db.storyAgentRun.create({
    data: {
      storyId,
      memberId,
      kind: "prompt",
      instruction: "Add the launch date",
      createdAt: minuteAt(minute),
      ...gate,
    },
  });
});

const ids = (rows: ReadonlyArray<{ readonly id: string }>) => Array.map(rows, ({ id }) => id);

interface StoryListFilter {
  readonly view?: "live" | "dismissed";
  readonly q?: string;
  readonly phase?: StoryPhase;
}

const pageIds = (ctx: Ctx, filter: StoryListFilter = {}) =>
  runZQL(storyQueries.page.fn({ args: { ...LIST_TOP, ...filter }, ctx })).pipe(Effect.map(ids));

const storyById = (ctx: Ctx, storyId: string) =>
  runZQL(storyQueries.byId.fn({ args: { storyId }, ctx }));

const sourceIds = (ctx: Ctx, storyId: string) =>
  runZQL(storyQueries.sources.fn({ args: { storyId, ...PAGE }, ctx })).pipe(Effect.map(ids));

const revisionIds = (ctx: Ctx, storyId: string) =>
  runZQL(storyQueries.revisions.fn({ args: { storyId, ...PAGE }, ctx })).pipe(Effect.map(ids));

const reactionIds = (ctx: Ctx, storyId: string) =>
  runZQL(storyQueries.reactions.fn({ args: { storyId }, ctx })).pipe(Effect.map(ids));

const sandboxCtx = Effect.gen(function* () {
  const db = yield* PrismaService;
  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID };
});

describe("stories access", () => {
  it.effect(
    "shows a workspace story to every active member and to nobody outside the workspace",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const outsider = yield* sandboxCtx;

        expect(yield* pageIds(BRUNO_CTX)).toEqual([story.id]);
        expect(yield* pageIds(FABIA_CTX)).toEqual([story.id]);
        expect((yield* storyById(FABIA_CTX, story.id))?.id).toBe(story.id);
        expect(yield* pageIds(outsider)).toEqual([]);
        expect(yield* storyById(outsider, story.id)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps a private circle's story and circle-gated rows from people outside the circle",
    () =>
      Effect.gen(function* () {
        const circleStory = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
          minute: 1,
        });
        const story = yield* seedStory();
        const openSource = yield* seedSource({ storyId: story.id });
        const gatedSource = yield* seedSource({
          storyId: story.id,
          gate: circleGate(BRUNO_TEAM_ID),
          minute: 1,
        });
        const openRevision = yield* seedRevision({ storyId: story.id });
        const gatedRevision = yield* seedRevision({
          storyId: story.id,
          gate: circleGate(BRUNO_TEAM_ID),
          minute: 1,
        });
        const openReaction = yield* seedReaction({ storyId: story.id, memberId: FABIA_MEMBER_ID });
        const gatedReaction = yield* seedReaction({
          storyId: story.id,
          memberId: BRUNO_MEMBER_ID,
          gate: circleGate(BRUNO_TEAM_ID),
          minute: 1,
        });

        expect(yield* pageIds(BRUNO_CTX)).toEqual([circleStory.id, story.id]);
        expect(yield* pageIds(FABIA_CTX)).toEqual([story.id]);
        expect(yield* storyById(FABIA_CTX, circleStory.id)).toBeUndefined();
        expect(yield* sourceIds(BRUNO_CTX, story.id)).toEqual([openSource.id, gatedSource.id]);
        expect(yield* sourceIds(FABIA_CTX, story.id)).toEqual([openSource.id]);
        expect(yield* revisionIds(BRUNO_CTX, story.id)).toEqual([
          openRevision.id,
          gatedRevision.id,
        ]);
        expect(yield* revisionIds(FABIA_CTX, story.id)).toEqual([openRevision.id]);
        expect(yield* reactionIds(BRUNO_CTX, story.id)).toEqual([
          gatedReaction.id,
          openReaction.id,
        ]);
        expect(yield* reactionIds(FABIA_CTX, story.id)).toEqual([openReaction.id]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows a pair story and pair-gated rows only to the two people in the pair",
    () =>
      Effect.gen(function* () {
        const pairStory = yield* seedStory({
          audienceKind: "pair",
          audiencePairAId: BRUNO_MEMBER_ID,
          audiencePairBId: FABIA_MEMBER_ID,
          minute: 1,
        });
        const story = yield* seedStory();
        const gatedSource = yield* seedSource({
          storyId: story.id,
          gate: pairGate(BRUNO_MEMBER_ID, FABIA_MEMBER_ID),
        });

        expect(yield* pageIds(BRUNO_CTX)).toEqual([pairStory.id, story.id]);
        expect(yield* pageIds(FABIA_CTX)).toEqual([pairStory.id, story.id]);
        expect(yield* pageIds(AUSTIN_CTX)).toEqual([story.id]);
        expect(yield* sourceIds(FABIA_CTX, story.id)).toEqual([gatedSource.id]);
        expect(yield* sourceIds(AUSTIN_CTX, story.id)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows an agent chat story to the chat's owner and the people it's shared with",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: minuteAt(0),
        });

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        const story = yield* seedStory({
          audienceKind: "agentChat",
          audienceAgentConversationId: conversationId,
        });

        expect(yield* pageIds(BRUNO_CTX)).toEqual([story.id]);
        expect(yield* pageIds(FABIA_CTX)).toEqual([story.id]);
        expect(yield* pageIds(AUSTIN_CTX)).toEqual([]);
        expect(yield* storyById(AUSTIN_CTX, story.id)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows a member story and member-gated rows only to that member",
    () =>
      Effect.gen(function* () {
        const memberStory = yield* seedStory({
          audienceKind: "member",
          audienceMemberId: FABIA_MEMBER_ID,
          minute: 1,
        });
        const story = yield* seedStory();
        const gatedSource = yield* seedSource({
          storyId: story.id,
          gate: memberGate(FABIA_MEMBER_ID),
        });

        expect(yield* pageIds(FABIA_CTX)).toEqual([memberStory.id, story.id]);
        expect(yield* pageIds(BRUNO_CTX)).toEqual([story.id]);
        expect(yield* sourceIds(FABIA_CTX, story.id)).toEqual([gatedSource.id]);
        expect(yield* sourceIds(BRUNO_CTX, story.id)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "shows a deactivated member nothing, not even workspace or pair stories",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const story = yield* seedStory();

        yield* seedStory({
          audienceKind: "pair",
          audiencePairAId: BRUNO_MEMBER_ID,
          audiencePairBId: FABIA_MEMBER_ID,
          minute: 1,
        });
        yield* seedSource({ storyId: story.id });
        yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

        expect(yield* pageIds(FABIA_CTX)).toEqual([]);
        expect(yield* storyById(FABIA_CTX, story.id)).toBeUndefined();
        expect(yield* sourceIds(FABIA_CTX, story.id)).toEqual([]);
        expect(yield* pageIds(BRUNO_CTX)).toHaveLength(2);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps each workspace's stories to its own members when one person belongs to both",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const sandbox = yield* sandboxCtx;
        const story = yield* seedStory();
        const sandboxStory = yield* seedStory({ organizationId: SANDBOX_ORG_ID, minute: 1 });
        const source = yield* seedSource({ storyId: story.id });
        const sandboxSource = yield* seedSource({
          storyId: sandboxStory.id,
          organizationId: SANDBOX_ORG_ID,
          minute: 1,
        });

        expect(yield* pageIds(BRUNO_CTX)).toEqual([story.id]);
        expect(yield* pageIds(sandbox)).toEqual([sandboxStory.id]);
        expect(yield* storyById(BRUNO_CTX, sandboxStory.id)).toBeUndefined();
        expect((yield* storyById(sandbox, sandboxStory.id))?.id).toBe(sandboxStory.id);
        expect(yield* sourceIds(BRUNO_CTX, sandboxStory.id)).toEqual([]);
        expect(yield* sourceIds(sandbox, story.id)).toEqual([]);
        expect(yield* sourceIds(sandbox, sandboxStory.id)).toEqual([sandboxSource.id]);

        yield* db.member.update({ where: { id: sandbox.memberId }, data: { deactivated: true } });

        expect(yield* pageIds(sandbox)).toEqual([]);
        expect(yield* storyById(sandbox, sandboxStory.id)).toBeUndefined();
        expect(yield* sourceIds(sandbox, sandboxStory.id)).toEqual([]);
        expect(yield* pageIds(BRUNO_CTX)).toEqual([story.id]);
        expect(yield* sourceIds(BRUNO_CTX, story.id)).toEqual([source.id]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "splits the list into live and dismissed views",
    () =>
      Effect.gen(function* () {
        const live = yield* seedStory();
        const dismissed = yield* seedStory({ dismissedAt: minuteAt(1), minute: 1 });

        yield* seedStory({ mergedIntoStoryId: live.id, minute: 2 });
        yield* seedStory({ dismissedAt: minuteAt(3), mergedIntoStoryId: live.id, minute: 3 });
        yield* seedStory({ archivedAt: minuteAt(4), minute: 4 });

        const rowOf = (id: string, view?: "live" | "dismissed") =>
          runZQL(storyQueries.row.fn({ args: { id, view }, ctx: BRUNO_CTX }));

        expect(yield* pageIds(BRUNO_CTX)).toEqual([live.id]);
        expect(yield* pageIds(BRUNO_CTX, { view: "live" })).toEqual([live.id]);
        expect(yield* pageIds(BRUNO_CTX, { view: "dismissed" })).toEqual([dismissed.id]);
        expect((yield* rowOf(dismissed.id, "dismissed"))?.id).toBe(dismissed.id);
        expect(yield* rowOf(dismissed.id)).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "still opens dismissed and merged stories and their rows by id",
    () =>
      Effect.gen(function* () {
        const live = yield* seedStory();
        const dismissed = yield* seedStory({ dismissedAt: minuteAt(1), minute: 1 });
        const merged = yield* seedStory({ mergedIntoStoryId: live.id, minute: 2 });
        const mergedSource = yield* seedSource({ storyId: merged.id });

        expect((yield* storyById(FABIA_CTX, dismissed.id))?.dismissedAt).toBe(
          dismissed.dismissedAt?.getTime(),
        );
        expect((yield* storyById(FABIA_CTX, merged.id))?.mergedIntoStoryId).toBe(live.id);
        expect(
          (yield* runZQL(
            storyQueries.reference.fn({ args: { storyId: merged.id }, ctx: FABIA_CTX }),
          ))?.id,
        ).toBe(merged.id);
        expect(yield* sourceIds(FABIA_CTX, merged.id)).toEqual([mergedSource.id]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "reads the list top down: the phase that needs attention first, newest activity first",
    () =>
      Effect.gen(function* () {
        const earlierWaiting = yield* seedStory({
          phaseRank: STORY_PHASE_RANK.waiting,
          minute: 1,
        });
        const newerDiscussing = yield* seedStory({
          phaseRank: STORY_PHASE_RANK.discussing,
          minute: 9,
        });
        const laterWaiting = yield* seedStory({ phaseRank: STORY_PHASE_RANK.waiting, minute: 5 });
        const done = yield* seedStory({ phaseRank: STORY_PHASE_RANK.done, minute: 10 });

        expect(yield* pageIds(BRUNO_CTX)).toEqual([
          laterWaiting.id,
          earlierWaiting.id,
          newerDiscussing.id,
          done.id,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "filters the list and its rows to one phase, alone or with a search",
    () =>
      Effect.gen(function* () {
        const doingLaunch = yield* seedStory({
          phase: "doing",
          phaseRank: STORY_PHASE_RANK.doing,
          title: "Launch checklist",
        });
        const doingPricing = yield* seedStory({
          phase: "doing",
          phaseRank: STORY_PHASE_RANK.doing,
          title: "Pricing page",
          minute: 1,
        });
        const waiting = yield* seedStory({
          phase: "waiting",
          phaseRank: STORY_PHASE_RANK.waiting,
          title: "Launch review",
          minute: 2,
        });

        yield* seedStory({
          phase: "doing",
          phaseRank: STORY_PHASE_RANK.doing,
          dismissedAt: minuteAt(3),
          minute: 3,
        });

        const rowOf = (id: string, phase: StoryPhase) =>
          runZQL(storyQueries.row.fn({ args: { id, phase }, ctx: BRUNO_CTX }));

        expect(yield* pageIds(BRUNO_CTX, { phase: "doing" })).toEqual([
          doingPricing.id,
          doingLaunch.id,
        ]);
        expect(yield* pageIds(BRUNO_CTX, { phase: "waiting" })).toEqual([waiting.id]);
        expect(yield* pageIds(BRUNO_CTX, { phase: "done" })).toEqual([]);
        expect(yield* pageIds(BRUNO_CTX, { phase: "doing", q: "launch" })).toEqual([
          doingLaunch.id,
        ]);
        expect((yield* rowOf(doingLaunch.id, "doing"))?.id).toBe(doingLaunch.id);
        expect(yield* rowOf(waiting.id, "doing")).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "searches titles case-insensitively and matches % and _ literally",
    () =>
      Effect.gen(function* () {
        const percent = yield* seedStory({ title: "Launch at 100% capacity" });

        yield* seedStory({ title: "Launch at 1000 capacity", minute: 1 });

        const underscore = yield* seedStory({ title: "snake_case rollout", minute: 2 });

        yield* seedStory({ title: "snakeXcase rollout", minute: 3 });

        expect(yield* pageIds(BRUNO_CTX, { q: "100%" })).toEqual([percent.id]);
        expect(yield* pageIds(BRUNO_CTX, { q: "SNAKE_case" })).toEqual([underscore.id]);
        expect(yield* pageIds(BRUNO_CTX, { q: "rollout" })).toHaveLength(2);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "lists only live stories for a conversation, each with the story the pane line names",
    () =>
      Effect.gen(function* () {
        const live = yield* seedStory({ title: "Mobile app" });
        const dismissed = yield* seedStory({ dismissedAt: minuteAt(1), minute: 1 });
        const merged = yield* seedStory({ mergedIntoStoryId: live.id, minute: 2 });
        const liveSource = yield* seedSource({
          storyId: live.id,
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });

        yield* seedSource({ storyId: dismissed.id, postId: ALL_HANDS_LAUNCH_RETRO_POST_ID });
        yield* seedSource({ storyId: merged.id, postId: ALL_HANDS_LAUNCH_RETRO_POST_ID });

        const rows = yield* runZQL(
          storyQueries.forConversation.fn({
            args: { postId: ALL_HANDS_LAUNCH_RETRO_POST_ID },
            ctx: FABIA_CTX,
          }),
        );

        expect(ids(rows)).toEqual([liveSource.id]);
        expect(rows[0]?.story).toMatchObject({
          id: live.id,
          emoji: null,
          title: "Mobile app",
          titleSource: "machine",
          phase: "discussing",
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps agent prompt and steer revisions out of a story's history",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const scheduled = yield* seedRevision({ storyId: story.id });
        const edited = yield* seedRevision({ storyId: story.id, reason: "edit", minute: 3 });

        yield* seedRevision({ storyId: story.id, reason: "agentPrompt", minute: 1 });
        yield* seedRevision({ storyId: story.id, reason: "steer", minute: 2 });

        expect(yield* revisionIds(BRUNO_CTX, story.id)).toEqual([scheduled.id, edited.id]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "lists only the caller's own runs on a story",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();
        const brunoRun = yield* seedRun({ storyId: story.id, memberId: BRUNO_MEMBER_ID });
        const fabiaRun = yield* seedRun({
          storyId: story.id,
          memberId: FABIA_MEMBER_ID,
          minute: 1,
        });
        const myRunIds = (ctx: Ctx) =>
          runZQL(storyQueries.myRuns.fn({ args: { storyId: story.id, since: 0 }, ctx })).pipe(
            Effect.map(ids),
          );

        expect(yield* myRunIds(BRUNO_CTX)).toEqual([brunoRun.id]);
        expect(yield* myRunIds(FABIA_CTX)).toEqual([fabiaRun.id]);
        expect(yield* myRunIds(AUSTIN_CTX)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("stories bounds", () => {
  it("reads a story's newest reactions first, capped at the reactions limit", () => {
    const { ast } = asQueryInternals(
      storyQueries.reactions.fn({ args: { storyId: "story-1" }, ctx: BRUNO_CTX }),
    );

    expect(ast.orderBy).toStrictEqual([
      ["createdAt", "desc"],
      ["id", "desc"],
    ]);
    expect(ast.limit).toBe(STORY_REACTIONS_LIMIT);
  });
});

describe("stories join hints", () => {
  it("never makes a story a scalar destination and drives story-pinned gates from the row", () => {
    const joins = queryJoins(
      storyQueries.sources.fn({ args: { storyId: "story-1", ...PAGE }, ctx: BRUNO_CTX }),
    );
    const storyJoins = Array.filter(joins, ({ path }) => path.endsWith(">story"));
    const gateJoins = Array.filter(joins, ({ path }) =>
      ["storySource>gateTeam", "storySource>gateAgentConversation"].includes(path),
    );

    expect(Array.map(storyJoins, ({ flip, scalar }) => ({ flip, scalar }))).toEqual([
      { flip: false, scalar: undefined },
    ]);
    expect(Array.map(gateJoins, ({ flip, scalar }) => ({ flip, scalar }))).toEqual([
      { flip: false, scalar: undefined },
      { flip: false, scalar: undefined },
    ]);
  });

  it("relates a conversation source's story as a plain row beside its unflipped story gate", () => {
    const query = storyQueries.forConversation.fn({ args: { postId: "post-1" }, ctx: BRUNO_CTX });
    const storyGates = Array.filter(queryJoins(query), ({ path }) => path === "storySource>story");

    expect(queryRelations(query)).toEqual(["storySource.story"]);
    expect(Array.map(storyGates, ({ flip, scalar }) => ({ flip, scalar }))).toEqual([
      { flip: false, scalar: undefined },
    ]);
  });

  it("resolves the workspace check once as a scalar pinned to the session's workspace and member", () => {
    const joins = [
      ...queryJoins(storyQueries.page.fn({ args: LIST_TOP, ctx: BRUNO_CTX })),
      ...queryJoins(storyQueries.byId.fn({ args: { storyId: "story-1" }, ctx: BRUNO_CTX })),
      ...queryJoins(
        storyQueries.sources.fn({ args: { storyId: "story-1", ...PAGE }, ctx: BRUNO_CTX }),
      ),
    ];
    const workspaceGates = Array.filter(joins, ({ path }) => path.endsWith(">organization"));
    const memberGates = Array.filter(joins, ({ path }) => path.endsWith(">organization>members"));
    const sessionMemberGate = expect.objectContaining({
      scalar: true,
      pins: expect.arrayContaining(["id", "userId", "organizationId"]),
    });

    expect(Array.map(workspaceGates, ({ path, scalar, pins }) => ({ path, scalar, pins }))).toEqual(
      [
        { path: "story>organization", scalar: true, pins: ["id"] },
        { path: "story>organization", scalar: true, pins: ["id"] },
        { path: "storySource>story>organization", scalar: true, pins: ["id"] },
      ],
    );
    expect(memberGates).toEqual([sessionMemberGate, sessionMemberGate, sessionMemberGate]);
  });

  it("keeps the audience gates plain joins, since no literal pins a story's circle or chat", () => {
    const joins = [
      ...queryJoins(storyQueries.page.fn({ args: LIST_TOP, ctx: BRUNO_CTX })),
      ...queryJoins(storyQueries.byId.fn({ args: { storyId: "story-1" }, ctx: BRUNO_CTX })),
    ];
    const audienceGates = Array.filter(joins, ({ path }) =>
      [
        "story>audienceTeam",
        "story>audienceTeam>teamMembers",
        "story>audienceAgentConversation",
      ].includes(path),
    );

    expect(audienceGates).toHaveLength(6);
    expect(Array.filter(audienceGates, ({ scalar }) => scalar !== undefined)).toEqual([]);
  });
});
