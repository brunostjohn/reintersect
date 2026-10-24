import type { CircleTaskLogOutcome } from "@reintersect/database/generatedClient";
import type { ProactiveBudgetOptions } from "./budgets.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { sharedConversationIds } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { mentionableMembers, proactiveBudget } from "./budgets.ts";
import {
  hoursAgo,
  PROACTIVE_NOW,
  seedConversation,
  seedProactive,
  seedReply,
} from "./testFixtures.ts";

const testLayer = createAllDbsLayer({ seed: true });

const budget = (overrides: Partial<ProactiveBudgetOptions> = {}) =>
  proactiveBudget({
    organizationId: REINTERSECT_ORG_ID,
    teamId: ALL_HANDS_TEAM_ID,
    postId: Option.none(),
    level: "low",
    lane: "ambient",
    stage: "detection",
    nowMs: PROACTIVE_NOW,
    mentionedMemberIds: [],
    ...overrides,
  });

const refused = (reason: string) => ({ allowed: false, reason });

const ALLOWED = { allowed: true };

interface TurnLogFixture {
  readonly teamId: string;
  readonly outcomes: ReadonlyArray<CircleTaskLogOutcome>;
  readonly at?: Date;
}

const seedTurnLogs = Effect.fn("test.budgets.turnLogs")(function* ({
  teamId,
  outcomes,
  at = hoursAgo(1),
}: TurnLogFixture) {
  const db = yield* PrismaService;

  yield* db.circleTaskLog.createMany({
    data: Array.map(outcomes, (outcome) => ({
      teamId,
      task: "ambient" as const,
      role: "primary" as const,
      pass: "ambient",
      requestKey: createId(),
      provider: "jev",
      pipeline: "ambient",
      promptName: "ambient",
      promptVersion: "test",
      rulesVersion: "test",
      contractVersion: "test",
      privacy: false,
      output: { verdict: "scheduled" },
      outcome,
      createdAt: at,
    })),
  });
});

const seedOpening = Effect.fn("test.budgets.opening")(function* (at: Date) {
  const source = yield* seedConversation(FRENS_TEAM_ID);
  const shared = yield* seedConversation(FRENS_TEAM_ID);

  yield* seedProactive({
    at,
    teamId: FRENS_TEAM_ID,
    postId: shared,
    relatedPostId: source,
    kind: "overlap",
    messageId: sharedConversationIds(shared).openerMessageId,
  });
  yield* seedProactive({
    at,
    teamId: FRENS_TEAM_ID,
    postId: source,
    relatedPostId: shared,
    kind: "overlap",
  });
});

describe("proactiveBudget", () => {
  it.effect(
    "allows a quiet circle",
    () =>
      Effect.gen(function* () {
        expect(yield* budget()).toEqual(ALLOWED);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "counts only detections from the last day that became turns toward circle turns",
    () =>
      Effect.gen(function* () {
        yield* seedTurnLogs({
          teamId: ALL_HANDS_TEAM_ID,
          outcomes: ["applied", "applied", "applied", "logged", "logged", "failed", "failed"],
        });
        yield* seedTurnLogs({ teamId: ALL_HANDS_TEAM_ID, outcomes: ["applied"], at: hoursAgo(30) });

        expect(yield* budget()).toEqual(ALLOWED);

        yield* seedTurnLogs({ teamId: ALL_HANDS_TEAM_ID, outcomes: ["applied"] });

        expect(yield* budget()).toEqual(refused("circle_turns"));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves turn caps out at commit, since the turn being committed already ran",
    () =>
      Effect.gen(function* () {
        yield* seedTurnLogs({
          teamId: ALL_HANDS_TEAM_ID,
          outcomes: Array.replicate("applied" as const, 4),
        });

        expect(yield* budget()).toEqual(refused("circle_turns"));
        expect(yield* budget({ stage: "commit" })).toEqual(ALLOWED);

        yield* seedProactive({ at: hoursAgo(1) });

        expect(yield* budget({ stage: "commit" })).toEqual(refused("spacing"));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a circle that has used its daily posts",
    () =>
      Effect.gen(function* () {
        yield* seedProactive({ at: hoursAgo(30) });
        yield* seedProactive({ at: hoursAgo(5) });

        expect(yield* budget()).toEqual(ALLOWED);

        yield* seedProactive({ at: hoursAgo(3) });

        expect(yield* budget()).toEqual(refused("circle_posts"));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the level's spacing between posts in one circle",
    () =>
      Effect.gen(function* () {
        yield* seedProactive({ at: hoursAgo(1) });

        expect(yield* budget()).toEqual(refused("spacing"));
        expect(yield* budget({ level: "medium" })).toEqual(ALLOWED);
        expect(yield* budget({ teamId: FRENS_TEAM_ID })).toEqual(ALLOWED);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "caps posts per conversation within the level's window",
    () =>
      Effect.gen(function* () {
        const busy = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const other = yield* seedConversation(ALL_HANDS_TEAM_ID);

        yield* seedProactive({ at: hoursAgo(3), postId: busy });

        expect(yield* budget({ level: "medium", postId: Option.some(busy) })).toEqual(
          refused("conversation"),
        );
        expect(yield* budget({ level: "medium", postId: Option.some(other) })).toEqual(ALLOWED);
        expect(yield* budget({ level: "high", postId: Option.some(busy) })).toEqual(ALLOWED);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses every circle once the workspace has posted its daily posts",
    () =>
      Effect.gen(function* () {
        yield* Effect.forEach(Array.range(1, 19), (hours) =>
          seedProactive({ at: hoursAgo(hours), teamId: FRENS_TEAM_ID }),
        );

        expect(yield* budget({ level: "high" })).toEqual(ALLOWED);

        yield* seedProactive({ at: hoursAgo(20), teamId: FRENS_TEAM_ID });

        expect(yield* budget({ level: "high" })).toEqual(refused("workspace_posts"));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses every circle once the workspace has used its daily turns",
    () =>
      Effect.gen(function* () {
        yield* seedTurnLogs({
          teamId: FRENS_TEAM_ID,
          outcomes: Array.replicate("applied" as const, 59),
        });

        expect(yield* budget({ level: "high" })).toEqual(ALLOWED);

        yield* seedTurnLogs({ teamId: FRENS_TEAM_ID, outcomes: ["applied"] });

        expect(yield* budget({ level: "high" })).toEqual(refused("workspace_turns"));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "counts overlap openers, not their pointer notes, and caps only the overlap lane",
    () =>
      Effect.gen(function* () {
        yield* seedOpening(hoursAgo(6));

        expect(yield* budget({ level: "high", lane: "overlap" })).toEqual(ALLOWED);

        yield* seedOpening(hoursAgo(4));

        expect(yield* budget({ level: "high", lane: "overlap" })).toEqual(
          refused("overlap_openings"),
        );
        expect(yield* budget({ level: "high", lane: "ambient" })).toEqual(ALLOWED);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps overlap pointer notes out of circle posts, spacing and the conversation cap",
    () =>
      Effect.gen(function* () {
        const source = yield* seedConversation(ALL_HANDS_TEAM_ID);

        yield* seedProactive({ at: hoursAgo(1), postId: source, kind: "overlap" });
        yield* seedProactive({ at: hoursAgo(3), postId: source, kind: "overlap" });

        expect(yield* budget({ postId: Option.some(source) })).toEqual(ALLOWED);

        const shared = yield* seedConversation(ALL_HANDS_TEAM_ID);

        yield* seedProactive({
          at: hoursAgo(1),
          postId: shared,
          relatedPostId: source,
          kind: "overlap",
          messageId: sharedConversationIds(shared).openerMessageId,
        });

        expect(yield* budget({ postId: Option.some(source) })).toEqual(refused("spacing"));
        expect(yield* budget({ level: "medium", postId: Option.some(source) })).toEqual(ALLOWED);
        expect(yield* budget({ level: "medium", postId: Option.some(shared) })).toEqual(
          refused("conversation"),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "counts an overlap opening once across the workspace, never its pointers",
    () =>
      Effect.gen(function* () {
        yield* Effect.forEach(Array.range(1, 18), (hours) =>
          seedProactive({ at: hoursAgo(hours), teamId: FRENS_TEAM_ID }),
        );
        yield* seedOpening(hoursAgo(20));

        expect(yield* budget({ level: "high" })).toEqual(ALLOWED);

        yield* seedProactive({ at: hoursAgo(21), teamId: FRENS_TEAM_ID });

        expect(yield* budget({ level: "high" })).toEqual(refused("workspace_posts"));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a post that mentions someone who can't be mentioned again",
    () =>
      Effect.gen(function* () {
        yield* seedProactive({
          at: hoursAgo(10),
          teamId: FRENS_TEAM_ID,
          mentionedMemberIds: [AUSTIN_MEMBER_ID],
        });
        yield* seedProactive({
          at: hoursAgo(8),
          teamId: FRENS_TEAM_ID,
          mentionedMemberIds: [AUSTIN_MEMBER_ID],
        });

        expect(
          yield* budget({ level: "high", mentionedMemberIds: [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID] }),
        ).toEqual(refused("person_mentions"));
        expect(yield* budget({ level: "high", mentionedMemberIds: [FABIA_MEMBER_ID] })).toEqual(
          ALLOWED,
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("mentionableMembers", () => {
  const mentionable = (memberIds: ReadonlyArray<string>, postId: Option.Option<string>) =>
    mentionableMembers({
      organizationId: REINTERSECT_ORG_ID,
      postId,
      nowMs: PROACTIVE_NOW,
      memberIds,
    });

  it.effect(
    "drops a person mentioned twice across the workspace in the last day",
    () =>
      Effect.gen(function* () {
        yield* seedProactive({ at: hoursAgo(4), mentionedMemberIds: [AUSTIN_MEMBER_ID] });
        yield* seedProactive({
          at: hoursAgo(2),
          teamId: FRENS_TEAM_ID,
          mentionedMemberIds: [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID],
        });
        yield* seedProactive({ at: hoursAgo(30), mentionedMemberIds: [BRUNO_MEMBER_ID] });

        expect(
          yield* mentionable(
            [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, FABIA_MEMBER_ID, FABIA_MEMBER_ID],
            Option.none(),
          ),
        ).toEqual({
          mentionable: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
          blocked: [AUSTIN_MEMBER_ID],
        });
        expect(yield* mentionable([], Option.none())).toEqual({ mentionable: [], blocked: [] });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "holds a person mentioned in this conversation within a week until they reply",
    () =>
      Effect.gen(function* () {
        const conversation = yield* seedConversation(ALL_HANDS_TEAM_ID);
        const elsewhere = yield* seedConversation(ALL_HANDS_TEAM_ID);

        yield* seedProactive({
          at: hoursAgo(72),
          postId: conversation,
          mentionedMemberIds: [FABIA_MEMBER_ID],
        });
        yield* seedProactive({
          at: hoursAgo(9 * 24),
          postId: conversation,
          mentionedMemberIds: [AUSTIN_MEMBER_ID],
        });
        yield* seedReply({ postId: conversation, memberId: FABIA_MEMBER_ID, at: hoursAgo(96) });

        expect(
          yield* mentionable([FABIA_MEMBER_ID, AUSTIN_MEMBER_ID], Option.some(conversation)),
        ).toEqual({ mentionable: [AUSTIN_MEMBER_ID], blocked: [FABIA_MEMBER_ID] });
        expect(yield* mentionable([FABIA_MEMBER_ID], Option.some(elsewhere))).toEqual({
          mentionable: [FABIA_MEMBER_ID],
          blocked: [],
        });

        yield* seedReply({ postId: conversation, memberId: FABIA_MEMBER_ID, at: hoursAgo(48) });

        expect(yield* mentionable([FABIA_MEMBER_ID], Option.some(conversation))).toEqual({
          mentionable: [FABIA_MEMBER_ID],
          blocked: [],
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
