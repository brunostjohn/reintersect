import type { PipelineRun } from "#circleChat/types";
import { describe, expect, it } from "@effect/vitest";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { linkActsOf, writeMessageActLog } from "#circleChat/actLog";
import { StructuringTestLayer, send, TEAM_ID } from "#circleChat/jobs/testFixtures";
import { NO_TRACE } from "#circleChat/place/plan";

const cascadeRun = (messageId: string): PipelineRun => ({
  pipeline: "cascade",
  call: {
    provider: "rules",
    model: Option.none(),
    promptVersion: Option.none(),
    costUsd: Option.none(),
    latencyMs: 0,
    fallbackReason: Option.none(),
  },
  result: { placements: [], escalated: [] },
  newConversations: [],
  failedIds: [],
  trace: {
    ...NO_TRACE,
    scored: new Map([
      [
        messageId,
        {
          messageId,
          acts: { messageId, acts: ["question"], addressedTo: ["kai"], confidence: 0.7 },
          candidates: [],
        },
      ],
    ]),
  },
});

describe("linkActsOf", () => {
  it("takes the acts the cascade tagged, whether it ran as the primary or the shadow", () => {
    const frontier: PipelineRun = { ...cascadeRun("m-1"), pipeline: "frontier", trace: NO_TRACE };

    expect(linkActsOf(frontier, Option.some({ _tag: "Ran", run: cascadeRun("m-2") }))).toEqual([
      { messageId: "m-2", acts: ["question"], addressedTo: ["kai"], confidence: 0.7 },
    ]);
    expect(linkActsOf(cascadeRun("m-1"), Option.none())).toHaveLength(1);
    expect(linkActsOf(frontier, Option.some({ _tag: "Failed", pipeline: "cascade" }))).toEqual([]);
  });
});

describe("writeMessageActLog", () => {
  it.effect(
    "keeps one row per message, rules version and path, updated by the latest tagging",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const messageId = yield* send({ text: "@Kai can you check the deploy?" });

        yield* writeMessageActLog({
          teamId: TEAM_ID,
          path: "link",
          acts: [{ messageId, acts: ["question"], addressedTo: [], confidence: 0.6 }],
        });
        yield* writeMessageActLog({
          teamId: TEAM_ID,
          path: "link",
          acts: [
            { messageId, acts: ["request"], addressedTo: ["kai"], confidence: 0.8 },
            { messageId: "deleted-message", acts: ["other"], addressedTo: [], confidence: 0.5 },
          ],
        });
        yield* writeMessageActLog({
          teamId: TEAM_ID,
          path: "status",
          acts: [{ messageId, acts: ["question"], addressedTo: ["kai"], confidence: null }],
        });

        expect(
          yield* db.messageActLog.findMany({
            where: { teamId: TEAM_ID },
            orderBy: { path: "asc" },
            select: {
              messageId: true,
              rulesVersion: true,
              path: true,
              acts: true,
              addressedTo: true,
              confidence: true,
            },
          }),
        ).toEqual([
          {
            messageId,
            rulesVersion: RULES_VERSION,
            path: "link",
            acts: ["request"],
            addressedTo: ["kai"],
            confidence: 0.8,
          },
          {
            messageId,
            rulesVersion: RULES_VERSION,
            path: "status",
            acts: ["question"],
            addressedTo: ["kai"],
            confidence: null,
          },
        ]);
      }).pipe(Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );
});
