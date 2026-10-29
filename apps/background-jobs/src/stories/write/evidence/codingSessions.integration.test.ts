import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryEvidenceSourceRow } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { codingSessionSourceKey, memberStoryGate } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, DateTime, Effect, Option } from "effect";
import { ASSIGN_TEST_TIMEOUT } from "#stories/assign/testFixtures";
import { StoryPass } from "#stories/write/types";
import { codingSessionExcerpt } from "./codingSessions.ts";
import { gatherEvidence } from "./index.ts";

const STORY_ID = "coding-evidence-story";

const GATE = memberStoryGate(BRUNO_MEMBER_ID);

const LAST_EVENT_AT = new Date("2026-10-21T15:30:00.000Z");

const source = (sessionId: string): StoryEvidenceSourceRow => ({
  storyId: STORY_ID,
  kind: "codingSession",
  sourceKey: codingSessionSourceKey(sessionId),
  state: "active",
  gateKey: GATE,
  postId: null,
  callId: null,
  decisionId: null,
  agentConversationId: null,
  codingSessionId: sessionId,
  dmFirstMessageId: null,
  createdAt: new Date(0),
  stateChangedAt: null,
});

const seedSession = Effect.gen(function* () {
  const db = yield* PrismaService;

  const sessionId = createId();

  yield* db.agentCodingSession.create({
    data: {
      id: sessionId,
      organizationId: REINTERSECT_ORG_ID,
      memberId: BRUNO_MEMBER_ID,
      host: "claudeCode",
      hostSessionId: sessionId,
      repositoryFullName: "reintersect/reintersect",
      branch: "bruno/digest-fix",
      lastEventAt: LAST_EVENT_AT,
    },
  });
  yield* db.agentCodingSessionEvent.createMany({
    data: [
      {
        sessionId,
        seq: 0,
        role: "person",
        text: "<system-reminder>\nYou are operating in a git worktree.\n</system-reminder>",
        observedAt: LAST_EVENT_AT,
      },
      {
        sessionId,
        seq: 1,
        role: "person",
        text: "<system-reminder>\nPlan mode is on.\n</system-reminder>\nFix the digest window",
        observedAt: LAST_EVENT_AT,
      },
      { sessionId, seq: 2, role: "agent", text: "Looking at it", observedAt: LAST_EVENT_AT },
      { sessionId, seq: 3, role: "evidence", text: "ran pnpm test", observedAt: LAST_EVENT_AT },
      {
        sessionId,
        seq: 4,
        role: "person",
        text: "This session is being continued from a previous conversation that ran out of context.",
        observedAt: LAST_EVENT_AT,
      },
      {
        sessionId,
        seq: 5,
        role: "person",
        text: "<command-name>/ship</command-name>\n<command-args>Ship it</command-args>",
        observedAt: LAST_EVENT_AT,
      },
      {
        sessionId,
        seq: 6,
        role: "agent",
        text: "**Done.** The digest now waits 20 minutes.",
        observedAt: LAST_EVENT_AT,
      },
    ],
  });

  return sessionId;
});

const gather = (sessionId: string, covered: (gate: StoryGate | null) => boolean) =>
  gatherEvidence({
    organizationId: REINTERSECT_ORG_ID,
    storyId: STORY_ID,
    pass: StoryPass.Audience(),
    covered,
    since: Option.none(),
    sources: [source(sessionId)],
  });

describe("codingSessionExcerpt", () => {
  it("names the repository and branch, the first prompts and the last answer", () => {
    expect(
      codingSessionExcerpt({
        repository: Option.some("reintersect/reintersect"),
        branch: Option.some("bruno/digest-fix"),
        prompts: ["Fix the digest window", "Ship it?"],
        answer: Option.some("**Done.** The digest now waits 20 minutes."),
      }),
    ).toBe(
      "Coding session in reintersect/reintersect on branch bruno/digest-fix. Asked: Fix the digest window. Asked: Ship it? The agent answered: Done. The digest now waits 20 minutes.",
    );
  });

  it("leaves out what the session doesn't have and stays empty with nothing said", () => {
    expect(
      codingSessionExcerpt({
        repository: Option.none(),
        branch: Option.some("main"),
        prompts: ["Fix the digest window"],
        answer: Option.none(),
      }),
    ).toBe("Coding session on branch main. Asked: Fix the digest window.");
    expect(
      codingSessionExcerpt({
        repository: Option.some("reintersect/reintersect"),
        branch: Option.some("main"),
        prompts: [],
        answer: Option.none(),
      }),
    ).toBe("");
    expect(
      codingSessionExcerpt({
        repository: Option.none(),
        branch: Option.none(),
        prompts: ["  "],
        answer: Option.none(),
      }),
    ).toBe("");
  });
});

describe("loadCodingSessionEvidence", () => {
  it.effect(
    "cites a coding session's cleaned prompts under its member gate, only for a pass that covers it",
    () =>
      Effect.gen(function* () {
        const sessionId = yield* seedSession;

        const covered = yield* gather(sessionId, (gate) => gate === GATE);
        const hidden = yield* gather(sessionId, (gate) => gate === null);

        expect(
          Array.map(covered, ({ at, ...entry }) => ({ ...entry, at: DateTime.toEpochMillis(at) })),
        ).toStrictEqual([
          {
            key: "e1",
            kind: "codingSession",
            provenance: { kind: "coding_session", ref: sessionId, quote: null, gate: GATE },
            gate: GATE,
            at: LAST_EVENT_AT.getTime(),
            authorMemberId: BRUNO_MEMBER_ID,
            sourceKey: codingSessionSourceKey(sessionId),
            excerpt:
              "Coding session in reintersect/reintersect on branch bruno/digest-fix. Asked: Fix the digest window. Asked: Ship it. The agent answered: Done. The digest now waits 20 minutes.",
            phase: null,
          },
        ]);
        expect(hidden).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "cites nothing for a session whose prompts were all written by the harness",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const sessionId = createId();

        yield* db.agentCodingSession.create({
          data: {
            id: sessionId,
            organizationId: REINTERSECT_ORG_ID,
            memberId: BRUNO_MEMBER_ID,
            host: "claudeCode",
            hostSessionId: sessionId,
            repositoryFullName: "reintersect/reintersect",
            branch: "dev",
            lastEventAt: LAST_EVENT_AT,
          },
        });
        yield* db.agentCodingSessionEvent.create({
          data: {
            sessionId,
            seq: 0,
            role: "person",
            text: "<system-reminder>\nYou are operating in a git worktree.\n</system-reminder>",
            observedAt: LAST_EVENT_AT,
          },
        });

        expect(yield* gather(sessionId, () => true)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );

  it.effect(
    "skips a session that hasn't moved since the last pass",
    () =>
      Effect.gen(function* () {
        const sessionId = yield* seedSession;

        const entries = yield* gatherEvidence({
          organizationId: REINTERSECT_ORG_ID,
          storyId: STORY_ID,
          pass: StoryPass.Audience(),
          covered: () => true,
          since: Option.some(DateTime.unsafeFromDate(LAST_EVENT_AT)),
          sources: [source(sessionId)],
        });

        expect(Array.map(entries, ({ kind }) => kind)).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );
});
