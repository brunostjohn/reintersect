import { describe, expect, it } from "@effect/vitest";
import { STRUCTURING_CONTRACT_VERSION } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { writeCardTaskLogRows } from "#circleChat/cards/log";
import {
  createConversation,
  StructuringTestLayer,
  send,
  TEAM_ID,
} from "#circleChat/jobs/testFixtures";
import { writePlacementLogRows } from "./log.ts";
import { shadowRows } from "./logRows.ts";

const HIGH_RESOLUTION_LATENCY_MS = 4.501_791;

describe("structuring log writers", () => {
  it.effect(
    "store a high-resolution model latency as whole milliseconds",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const messageId = yield* send({ text: "who owns the launch checklist?" });
        const postId = yield* createConversation("Launch checklist");

        const [placement] = shadowRows(
          {
            teamId: TEAM_ID,
            requestKey: "structure-chat-place-latency",
            pass: "place",
            cards: [],
            targets: [{ messageId, filing: "pending" }],
          },
          { _tag: "Failed", pipeline: "cascade" },
        );

        yield* writePlacementLogRows([{ ...placement, latencyMs: HIGH_RESOLUTION_LATENCY_MS }]);
        yield* writeCardTaskLogRows([
          {
            id: "card-task-latency",
            teamId: TEAM_ID,
            postId,
            cardRevision: 1,
            task: "title",
            role: "primary",
            requestKey: "refresh-conversation-card-latency",
            provider: "openrouter",
            pipeline: "frontier",
            model: null,
            promptVersion: "test",
            rulesVersion: "test",
            contractVersion: STRUCTURING_CONTRACT_VERSION,
            input: "{}",
            firstOutput: null,
            firstProblems: [],
            output: null,
            problems: [],
            repaired: false,
            outcome: "logged",
            fallbackReason: null,
            latencyMs: HIGH_RESOLUTION_LATENCY_MS,
            costUsd: null,
          },
        ]);

        expect(
          yield* db.messagePlacementLog.findMany({
            where: { messageId },
            select: { latencyMs: true },
          }),
        ).toEqual([{ latencyMs: 5 }]);
        expect(
          yield* db.cardTaskLog.findMany({ where: { postId }, select: { latencyMs: true } }),
        ).toEqual([{ latencyMs: 5 }]);
      }).pipe(Effect.provide(StructuringTestLayer)),
    { timeout: 60_000 },
  );
});
