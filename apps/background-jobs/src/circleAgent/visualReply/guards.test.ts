import { describe, expect, it } from "@effect/vitest";
import { Effect, Option, Ref } from "effect";
import { guardVisualReply, visualReplyIssues } from "./guards.ts";

const CARD = '<Card href="https://app.reintersect.com/circles/acme/conversation/post_1" />';

const STATS = '<Stats summary="Numbers"><Stat label="Open" value={3} /></Stats>';

interface FakeOutcome {
  readonly recorded: Option.Option<string>;
  readonly pending: Option.Option<string>;
  readonly slowCalls: ReadonlyArray<string>;
}

const OPEN: FakeOutcome = { recorded: Option.none(), pending: Option.none(), slowCalls: [] };

const RECORDED = { recorded: true, message: "Recorded." };

describe("visualReplyIssues", () => {
  it("accepts prose before the first card, quote or block", () => {
    expect(visualReplyIssues(`The error rate tripled after the deploy.\n\n${STATS}`)).toEqual([]);
    expect(visualReplyIssues("Plain answer with no blocks.")).toEqual([]);
    expect(
      visualReplyIssues(`<Mention type="person" id="m1" label="Theo" />, this is it.\n${CARD}`),
    ).toEqual([]);
  });

  it("flags a message that opens with a block, a heading or a list", () => {
    expect(visualReplyIssues(`${STATS}\n\nThat is the error rate.`)).toEqual(["lead"]);
    expect(visualReplyIssues(`## Error rate\n\n${STATS}`)).toEqual(["lead"]);
    expect(visualReplyIssues(`- one\n- two\n\n${CARD}`)).toEqual(["lead"]);
  });

  it("flags more than three cards and more than two blocks", () => {
    expect(visualReplyIssues(`Here they are.\n${CARD}${CARD}${CARD}${CARD}`)).toEqual(["cards"]);
    expect(visualReplyIssues(`Here they are.\n${STATS}${STATS}${STATS}`)).toEqual(["blocks"]);
    expect(visualReplyIssues(`${CARD}${CARD}${CARD}${CARD}${STATS}${STATS}${STATS}`)).toEqual([
      "lead",
      "cards",
      "blocks",
    ]);
  });
});

describe("guardVisualReply", () => {
  const guarded = (state: Ref.Ref<FakeOutcome>, message: string) =>
    guardVisualReply({ message, state, pending: message, reply: Effect.succeed(RECORDED) });

  it.effect("refuses once with guidance, then accepts the same mistake", () =>
    Effect.gen(function* () {
      const state = yield* Ref.make(OPEN);

      const first = yield* guarded(state, STATS);
      const second = yield* guarded(state, STATS);

      expect(first.recorded).toBe(false);
      expect(first.message).toContain("Open with one or two sentences");
      expect(first.message).not.toMatch(/[–—]/u);
      expect(Option.getOrNull((yield* Ref.get(state)).pending)).toBe(STATS);
      expect(second).toEqual(RECORDED);
    }),
  );

  it.effect("passes a prose-first message straight to the reply", () =>
    Effect.gen(function* () {
      const state = yield* Ref.make(OPEN);

      expect(yield* guarded(state, `Numbers are up.\n${STATS}`)).toEqual(RECORDED);
      expect(Option.isNone((yield* Ref.get(state)).pending)).toBe(true);
    }),
  );

  it.effect("leaves an ended or handed-off turn to the reply", () =>
    Effect.gen(function* () {
      const ended = yield* Ref.make<FakeOutcome>({ ...OPEN, recorded: Option.some("Reply") });
      const slow = yield* Ref.make<FakeOutcome>({ ...OPEN, slowCalls: ["slow"] });

      expect(yield* guarded(ended, STATS)).toEqual(RECORDED);
      expect(yield* guarded(slow, STATS)).toEqual(RECORDED);
    }),
  );

  it.effect("asks for fewer cards and blocks in one refusal", () =>
    Effect.gen(function* () {
      const state = yield* Ref.make(OPEN);

      const refused = yield* guarded(
        state,
        `Here.\n${CARD}${CARD}${CARD}${CARD}${STATS}${STATS}${STATS}`,
      );

      expect(refused.recorded).toBe(false);
      expect(refused.message).toContain("at most 3 cards");
      expect(refused.message).toContain("at most 2 blocks");
    }),
  );
});
