import type { PromiseActAnswer } from "#circleChat/types";
import { describe, expect, it } from "@effect/vitest";
import { actOver } from "@reintersect/chat-structuring/status";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Effect, Layer, Ref } from "effect";
import { chatMessage, minutesAfter } from "#circleChat/testFixtures";
import { gatePromiseLines } from "./gate.ts";

const FABIA_DM = chatMessage({
  id: "w9mzdnw53shbtqfpbqn8tqbh",
  authorId: "fabia",
  text: "im also going to send u the materials u need for the friday call tmrw! hope they help!",
  createdAt: minutesAfter(1),
});

const THANKS = chatMessage({
  id: "thanks",
  text: "thanks, that helps",
  createdAt: minutesAfter(2),
});

const SORTED = chatMessage({
  id: "sorted",
  authorId: "kai",
  text: "leave the slides with me",
  createdAt: minutesAfter(3),
});

const EARLIER = chatMessage({ id: "earlier", text: "I'll check it", createdAt: minutesAfter(0) });

const messages = [EARLIER, FABIA_DM, THANKS, SORTED];

const yes = (noul: number) => ({ type: "noul", noul });

const jevSaying = (asked: Ref.Ref<number>, commits: number) =>
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: () =>
        Ref.update(asked, (count) => count + 1).pipe(
          Effect.as({
            model: "jev-test",
            answers: { commits: yes(commits), changes: yes(0.02), done: yes(0.01) },
            usage: { input_tokens: 200, output_tokens: 3 },
          }),
        ) as never,
    }),
  );

const gate = (structured: ReadonlyArray<PromiseActAnswer>) =>
  gatePromiseLines({
    source: "dm",
    acted: actOver(messages),
    isNew: ({ id }) => id !== EARLIER.id,
    structured,
    open: [],
    people: { fabia: "Fabia", kai: "Kai", maya: "Maya" },
    timeZones: {},
  });

const decided = (decisions: ReadonlyArray<{ readonly messageId: string; readonly via: string }>) =>
  Array.map(decisions, ({ messageId, via }) => [messageId, via]);

describe("gatePromiseLines", () => {
  it.effect("lets the informal promise through on its cue and decides only new lines", () =>
    Effect.gen(function* () {
      const { acted, decisions } = yield* gate([]);

      expect(decided(decisions)).toEqual([
        [FABIA_DM.id, "rules"],
        [THANKS.id, "jevUnavailable"],
        [SORTED.id, "jevUnavailable"],
      ]);
      expect(Array.map(acted, ({ acts }) => acts.includes("commitment"))).toEqual([
        true,
        true,
        false,
        false,
      ]);
    }),
  );

  it.effect("takes a confident structuring act over Jev, and never lets none hide a cue", () =>
    Effect.gen(function* () {
      const asked = yield* Ref.make(0);
      const { decisions } = yield* gate([
        { messageId: FABIA_DM.id, act: "none", confidence: 0.9 },
        { messageId: SORTED.id, act: "commitment", confidence: 0.8 },
        { messageId: THANKS.id, act: "commitment", confidence: 0.3 },
      ]).pipe(Effect.provide(jevSaying(asked, 0.1)));

      expect(
        Array.map(decisions, ({ messageId, via, flagged }) => [messageId, via, flagged]),
      ).toEqual([
        [FABIA_DM.id, "rules", true],
        [THANKS.id, "jev", false],
        [SORTED.id, "structuring", true],
      ]);
      expect(yield* Ref.get(asked)).toBe(1);
    }),
  );

  it.effect("asks Jev about a line with no cue and flags it when Jev hears a commitment", () =>
    Effect.gen(function* () {
      const asked = yield* Ref.make(0);
      const { acted, decisions } = yield* gate([]).pipe(Effect.provide(jevSaying(asked, 0.82)));

      expect(decided(decisions)).toEqual([
        [FABIA_DM.id, "rules"],
        [THANKS.id, "jev"],
        [SORTED.id, "jev"],
      ]);
      expect(yield* Ref.get(asked)).toBe(2);
      expect(Array.every(Array.drop(acted, 1), ({ acts }) => acts.includes("commitment"))).toBe(
        true,
      );
    }),
  );
});
