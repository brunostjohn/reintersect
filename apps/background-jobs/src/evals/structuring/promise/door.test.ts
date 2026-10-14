import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { PromiseExample } from "#evals/structuring/promise/types";
import { describe, expect, it } from "@effect/vitest";
import { TypeSafe } from "@reintersect/effect/services";
import { Array, Effect, Layer, Ref } from "effect";
import { openProductionDoor } from "#evals/structuring/promise/door";
import { promiseTargetsOf } from "#evals/structuring/promise/input";

const STARTED_AT_MS = Date.parse("2026-10-13T14:05:00.000Z");

const message = (id: string, authorId: string, text: string, minute: number): ChatMessage => ({
  id,
  authorId,
  authorKind: "member",
  createdAt: new Date(STARTED_AT_MS + minute * 60_000).toISOString(),
  text,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
});

const example = (id: string, source: PromiseExample["source"]): PromiseExample => ({
  id,
  set: "tuning",
  kind: "window",
  source,
  category: "acceptance",
  at: new Date(STARTED_AT_MS + 5 * 60_000).toISOString(),
  people: { ada: "Ada", kai: "Kai" },
  timeZones: {},
  messages: [
    message(`${id}/m0`, "ada", "can you send the budget sheet Friday?", 0),
    message(`${id}/m1`, "kai", "yep", 1),
  ],
  stored: [],
  gold: [],
  closed: [],
  decoyMessageIds: [],
  doorFlagged: [],
});

const yes = (noul: number) => ({ type: "noul", noul });

const jevHearingYes = (asked: Ref.Ref<number>) =>
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: () =>
        Ref.update(asked, (count) => count + 1).pipe(
          Effect.as({
            model: "jev-test",
            answers: { commits: yes(0.91), changes: yes(0.03), done: yes(0.02) },
            usage: { input_tokens: 180, output_tokens: 3 },
          }),
        ) as never,
    }),
  );

const targetIds = (opened: PromiseExample) =>
  Array.map(promiseTargetsOf(opened), ({ message: line }) => line.id);

describe("openProductionDoor", () => {
  it.effect("shows the model a bare yes that only Jev hears, and leaves calls to the cue", () =>
    Effect.gen(function* () {
      const asked = yield* Ref.make(0);
      const dm = example("budget", "dm");
      const call = example("budget-call", "call");

      expect(targetIds(dm)).toEqual([]);

      const [openedDm, openedCall] = yield* openProductionDoor([dm, call]).pipe(
        Effect.provide(jevHearingYes(asked)),
      );

      expect(openedDm?.doorFlagged).toContain("budget/m1");
      expect(targetIds(openedDm ?? dm)).toContain("budget/m1");
      expect(openedCall?.doorFlagged).toEqual([]);
      expect(yield* Ref.get(asked)).toBe(2);
    }),
  );
});
