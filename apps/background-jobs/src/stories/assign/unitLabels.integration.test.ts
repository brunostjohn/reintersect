import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { codingSessionSourceKey, memberStoryGate } from "@reintersect/effect/schema";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, HashMap, Layer, Option } from "effect";
import {
  makeStoryTaskLogMemory,
  openRouterAnswer,
  scriptedOpenRouter,
} from "#stories/task/testFixtures";
import { BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { runAssignCascade } from "./cascade.ts";
import { loadSourceLabels } from "./labels.ts";
import {
  ASSIGN_AT,
  ASSIGN_TEST_TIMEOUT,
  basisVector,
  seedStory,
  seedUnits,
  tiltedVector,
} from "./testFixtures.ts";
import { CODING_SESSION_JUDGE_LINE_MAX_CHARS, loadJudgedUnitLabels } from "./unitLabels.ts";

const BRUNO_ROOM = memberStoryGate(BRUNO_MEMBER_ID);

const HELD_PROMPT = "rotate the stripe webhook secret before friday";

const JUDGED_PROMPT = "tune the digest batching window for mobile";

const BRANCH = "codex/heal-bot/stripe-webhook";

const seedSession = Effect.fn("test.assign.seedCodingSession")(function* (prompt: string) {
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
      branch: BRANCH,
      lastEventAt: ASSIGN_AT,
    },
  });
  yield* db.agentCodingSessionEvent.createMany({
    data: [
      {
        sessionId,
        seq: 0,
        role: "person",
        text: "<system-reminder>\nYou are operating in a git worktree.\n</system-reminder>",
        observedAt: ASSIGN_AT,
      },
      { sessionId, seq: 1, role: "person", text: prompt, observedAt: ASSIGN_AT },
      { sessionId, seq: 2, role: "agent", text: "Done.", observedAt: ASSIGN_AT },
    ],
  });

  return sessionId;
});

const codingRef = (id: string) => ({
  sourceKey: codingSessionSourceKey(id),
  kind: "codingSession" as const,
  id,
});

describe("loadJudgedUnitLabels", () => {
  it.effect(
    "gives a coding session its first prompt as the line, clipped, and leaves other labels alone",
    () =>
      Effect.gen(function* () {
        const short = yield* seedSession(JUDGED_PROMPT);
        const long = yield* seedSession("word ".repeat(60));

        const judged = yield* loadJudgedUnitLabels({
          organizationId: REINTERSECT_ORG_ID,
          refs: [codingRef(short), codingRef(long)],
        });
        const general = yield* loadSourceLabels({
          organizationId: REINTERSECT_ORG_ID,
          refs: [codingRef(short)],
        });
        const longLine = Option.getOrElse(
          Option.flatMap(HashMap.get(judged, codingSessionSourceKey(long)), ({ line }) => line),
          () => "",
        );

        expect(HashMap.get(judged, codingSessionSourceKey(short))).toStrictEqual(
          Option.some({
            title: "reintersect/reintersect",
            line: Option.some(JUDGED_PROMPT),
            place: Option.none(),
          }),
        );
        expect(Array.fromIterable(longLine)).toHaveLength(CODING_SESSION_JUDGE_LINE_MAX_CHARS);
        expect(longLine.endsWith("…")).toBe(true);
        expect(
          Option.flatMap(HashMap.get(general, codingSessionSourceKey(short)), ({ line }) => line),
        ).toStrictEqual(Option.some(BRANCH));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );
});

describe("assign judge input for coding sessions", () => {
  it.effect(
    "shows a coding session's prompt only to the judge deciding that session",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const held = yield* seedSession(HELD_PROMPT);
        const judged = yield* seedSession(JUDGED_PROMPT);

        yield* seedStory("builds");
        yield* db.storyThemeProfile.create({
          data: { storyId: "builds", centroid: basisVector(0), unitCount: 1 },
        });
        yield* db.storySource.create({
          data: {
            storyId: "builds",
            organizationId: REINTERSECT_ORG_ID,
            kind: "codingSession",
            sourceKey: codingSessionSourceKey(held),
            codingSessionId: held,
            ...gateColumns(BRUNO_ROOM),
            assignedBy: "machine",
            assignedRule: "cluster",
            score: 0.8,
            state: "active",
            occurredAt: ASSIGN_AT,
            lastActivityAt: ASSIGN_AT,
          },
        });
        yield* seedUnits([
          {
            sourceKey: codingSessionSourceKey(held),
            sourceId: held,
            kind: "codingSession",
            roomKey: BRUNO_ROOM,
            embedding: basisVector(0),
          },
          {
            sourceKey: codingSessionSourceKey(judged),
            sourceId: judged,
            kind: "codingSession",
            roomKey: BRUNO_ROOM,
            embedding: tiltedVector(0.9),
          },
        ]);

        const log = yield* makeStoryTaskLogMemory;
        const openRouter = scriptedOpenRouter(() =>
          openRouterAnswer({ story: null, confidence: 0.3, reason: "Different work." }, 0.1),
        );

        yield* runAssignCascade({
          organizationId: REINTERSECT_ORG_ID,
          roomKey: BRUNO_ROOM,
          unitKeys: [codingSessionSourceKey(judged)],
        }).pipe(
          Effect.provide(
            Layer.mergeAll(
              log.layer,
              openRouter.layer,
              AiObservabilityDisabled,
              BackgroundJobsTestLayer,
            ),
          ),
          Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        );

        const sent = JSON.stringify(openRouter.requests[0]?.messages);

        expect(openRouter.requests).toHaveLength(1);
        expect(sent).toContain(JUDGED_PROMPT);
        expect(sent).toContain("reintersect/reintersect");
        expect(sent).not.toContain(HELD_PROMPT);
        expect(sent).not.toContain(BRANCH);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ASSIGN_TEST_TIMEOUT,
  );
});
