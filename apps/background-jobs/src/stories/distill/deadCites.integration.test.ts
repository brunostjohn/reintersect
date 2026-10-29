import type { StoryEvidenceEntry } from "#stories/write/types";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { codingSessionSourceKey, memberStoryGate } from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { DateTime, Effect, HashSet } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { loadDeadCites } from "./deadCites.ts";

const STORY_ID = "dead-cites-coding";

const GATE = memberStoryGate(BRUNO_MEMBER_ID);

const AT = new Date("2026-10-20T09:00:00.000Z");

const anchor = (key: string, sessionId: string): StoryEvidenceEntry => ({
  key,
  kind: "codingSession",
  provenance: { kind: "coding_session", ref: sessionId, quote: null, gate: GATE },
  gate: GATE,
  at: DateTime.unsafeFromDate(AT),
  authorMemberId: BRUNO_MEMBER_ID,
  sourceKey: codingSessionSourceKey(sessionId),
  excerpt: "Coding session in reintersect/reintersect.",
  phase: null,
});

const seedSource = (sessionId: string, state: "active" | "removed") =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySource.create({
      data: {
        storyId: STORY_ID,
        organizationId: REINTERSECT_ORG_ID,
        kind: "codingSession",
        sourceKey: codingSessionSourceKey(sessionId),
        codingSessionId: sessionId,
        ...gateColumns(GATE),
        assignedBy: "machine",
        assignedRule: "cluster",
        state,
        occurredAt: AT,
        lastActivityAt: AT,
      },
    }),
  );

describe("loadDeadCites", () => {
  it.effect(
    "marks a coding session citation dead once its source is no longer active",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.story.create({
          data: {
            id: STORY_ID,
            organizationId: REINTERSECT_ORG_ID,
            audienceKind: "member",
            audienceMemberId: BRUNO_MEMBER_ID,
            createdByKind: "agent",
            title: "Digest fix",
          },
        });
        yield* Effect.forEach(["dead-cites-live", "dead-cites-removed"], (id) =>
          db.agentCodingSession.create({
            data: {
              id,
              organizationId: REINTERSECT_ORG_ID,
              memberId: BRUNO_MEMBER_ID,
              host: "claudeCode",
              hostSessionId: id,
              lastEventAt: AT,
            },
          }),
        );
        yield* seedSource("dead-cites-live", "active");
        yield* seedSource("dead-cites-removed", "removed");

        const dead = yield* loadDeadCites({
          organizationId: REINTERSECT_ORG_ID,
          storyId: STORY_ID,
          evidence: new Map([
            ["a1", anchor("a1", "dead-cites-live")],
            ["a2", anchor("a2", "dead-cites-removed")],
          ]),
        });

        expect(HashSet.toValues(dead)).toStrictEqual(["a2"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
