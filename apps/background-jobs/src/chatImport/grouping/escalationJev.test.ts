import type { DraftCircle, EscalationCandidate } from "@reintersect/chat-import/grouping";
import { describe, expect, it } from "@effect/vitest";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Clock, Effect, Fiber, Layer, Ref, TestClock } from "effect";
import { CHAT_IMPORT_GROUPING_JEV_REQUESTS_PER_SECOND } from "#chatImport/grouping/config";
import { classifyWithJev } from "#chatImport/grouping/escalationJev";

const CANDIDATES = 3 * CHAT_IMPORT_GROUPING_JEV_REQUESTS_PER_SECOND;

const CIRCLES: ReadonlyArray<DraftCircle> = [
  {
    key: "k1",
    name: "Payments",
    emoji: "💳",
    description: "Billing and payments work",
    kind: "team",
    communityIds: [],
  },
];

const ANSWER = {
  model: "jev-test",
  answers: {
    circle: {
      type: "choice",
      choice: "k1",
      confidence: 0.9,
      probabilities: { k1: 0.9, k2: 0.1 },
    },
    kind: { type: "choice", choice: "team", confidence: 0.7, probabilities: { team: 0.7 } },
    important: { type: "noul", noul: 0.6 },
  },
  usage: { input_tokens: 40, output_tokens: 3 },
};

const candidate = (index: number): EscalationCandidate => ({
  index,
  sourceChannelId: `C${index}`,
  name: `billing-${index}`,
  topic: "",
  purpose: "",
  memberCount: 4,
  candidateCircleKeys: ["k1"],
});

const recordingJev = (sentAt: Ref.Ref<ReadonlyArray<number>>) =>
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: () =>
        Clock.currentTimeMillis.pipe(
          Effect.flatMap((now) => Ref.update(sentAt, Array.append(now))),
          Effect.as(ANSWER as never),
        ),
    }),
  );

describe("classifyWithJev", () => {
  it.effect("starts at most the configured number of Jev requests in any second", () =>
    Effect.gen(function* () {
      const sentAt = yield* Ref.make<ReadonlyArray<number>>([]);

      const fiber = yield* classifyWithJev({
        providerLabel: "Slack",
        workspaceName: "Acme",
        circles: CIRCLES,
        candidates: Array.makeBy(CANDIDATES, candidate),
        model: "jev-test",
      }).pipe(Effect.provide(recordingJev(sentAt)), Effect.fork);

      yield* TestClock.adjust("5 seconds");

      const result = yield* Fiber.join(fiber);
      const starts = yield* Ref.get(sentAt);

      const windowed = Array.zip(
        starts,
        Array.drop(starts, CHAT_IMPORT_GROUPING_JEV_REQUESTS_PER_SECOND),
      );

      expect(result.answers).toHaveLength(CANDIDATES);
      expect(result.fallbacks).toEqual([]);
      expect(starts).toHaveLength(CANDIDATES);
      expect(Array.every(windowed, ([first, later]) => later - first >= 1000)).toBe(true);
      expect(Array.dedupe(starts)).toEqual([0, 1000, 2000]);
    }),
  );
});
