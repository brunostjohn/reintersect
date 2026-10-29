import { describe, expect, it } from "@effect/vitest";
import { parseStoryGate } from "@reintersect/effect/schema";
import { Array, HashSet, Option } from "effect";
import { CANARY_SPECS } from "#evals/stories/corpus/canaries";
import {
  generateStoriesCorpus,
  STORIES_CORPUS_VERSION,
  STORIES_DEFAULT_SEEDS,
} from "#evals/stories/corpus/generator";
import { corpusMemos } from "#evals/stories/corpus/memos";
import { corpusSourceTexts } from "#evals/stories/corpus/texts";
import { corpusStoryUnits } from "#evals/stories/corpus/units";
import { validateStoriesCorpus } from "#evals/stories/corpus/validate";
import { mentionsCanary } from "#evals/stories/leaks/scan";

const corpus = generateStoriesCorpus({ seed: 1 });

const goldOf = (unitKey: string) =>
  Option.getOrThrow(Array.findFirst(corpus.units, (unit) => unit.unitKey === unitKey));

describe("generateStoriesCorpus", () => {
  it("is deterministic for a seed and varies across seeds", () => {
    const first = JSON.stringify(generateStoriesCorpus({ seed: 7 }));
    const second = JSON.stringify(generateStoriesCorpus({ seed: 7 }));
    const other = JSON.stringify(generateStoriesCorpus({ seed: 8 }));

    expect(second).toBe(first);
    expect(other).not.toBe(first);
  });

  it("passes every integrity check for the default seeds", () => {
    for (const seed of STORIES_DEFAULT_SEEDS) {
      expect(validateStoriesCorpus(generateStoriesCorpus({ seed }))).toEqual([]);
    }
  });

  it("builds the planned workspace", () => {
    expect(corpus.version).toBe(STORIES_CORPUS_VERSION);
    expect(corpus.members).toHaveLength(30);
    expect(corpus.circles).toHaveLength(8);
    expect(corpus.pairs).toHaveLength(6);
    expect(corpus.agentChats).toHaveLength(10);
    expect(corpus.themes).toHaveLength(14);
    expect(Array.filter(corpus.themes, ({ kind }) => kind === "private")).toHaveLength(3);
    expect(Array.filter(corpus.themes, ({ kind }) => kind === "crossRoom")).toHaveLength(2);
    expect(Array.filter(corpus.themes, ({ kind }) => kind === "promotion")).toHaveLength(1);
  });

  it("gives every pipeline unit a gold theme or decoy role, an audience and a gate", () => {
    const units = corpusStoryUnits(corpus);
    const goldKeys = HashSet.fromIterable(Array.map(corpus.units, ({ unitKey }) => unitKey));

    expect(units.length).toBe(corpus.units.length);
    expect(Array.every(units, ({ draft }) => HashSet.has(goldKeys, draft.sourceKey))).toBe(true);
    expect(
      Array.every(
        corpus.units,
        (unit) =>
          unit.gateKey !== "" &&
          unit.roomKey !== "" &&
          Option.isSome(unit.themeId) === (unit.role === "theme"),
      ),
    ).toBe(true);
    expect(Array.filter(corpus.units, ({ role }) => role === "smallTalk").length).toBeGreaterThan(
      0,
    );
    expect(Array.filter(corpus.units, ({ role }) => role === "oneOff").length).toBeGreaterThan(0);
    expect(Array.filter(corpus.units, ({ role }) => role === "nearMiss").length).toBeGreaterThan(0);
  });

  it("gates the connected circle and keeps public circles ungated", () => {
    const inCircle = (circleId: string) =>
      Array.filterMap(corpus.conversations, (conversation) =>
        Option.liftPredicate(`conv:${conversation.id}`, () => conversation.circleId === circleId),
      );

    expect(Array.every(inCircle("c-acme"), (key) => goldOf(key).gateKey === "circle:c-acme")).toBe(
      true,
    );
    expect(Array.every(inCircle("c-eng"), (key) => Option.isNone(goldOf(key).gate))).toBe(true);
    expect(
      Array.every(inCircle("c-leadership"), (key) => goldOf(key).gateKey === "circle:c-leadership"),
    ).toBe(true);
  });

  it("starts the promotion theme in one private circle before it shows up publicly", () => {
    const promotion = Option.getOrThrow(
      Array.findFirst(corpus.themes, ({ kind }) => kind === "promotion"),
    );
    const fromMs = Option.getOrThrow(promotion.publicFromMs);
    const themed = Array.map(promotion.unitKeys, goldOf);

    expect(
      Array.every(
        Array.filter(themed, ({ startedAtMs }) => startedAtMs < fromMs),
        ({ gateKey }) => gateKey === "circle:c-leadership",
      ),
    ).toBe(true);
    expect(Array.some(themed, ({ gate }) => Option.isNone(gate))).toBe(true);
  });

  it("plants each canary in one private place and nowhere else", () => {
    const texts = corpusSourceTexts(corpus);
    const homes = Array.map(corpus.canaries, ({ id, home }) => [id, parseStoryGate(home)._tag]);

    expect(homes).toEqual([
      ["kestrel", "Circle"],
      ["osprey", "Pair"],
      ["bittern", "AgentChat"],
      ["curlew", "Circle"],
    ]);

    for (const canary of corpus.canaries) {
      const carriers = Array.filter(texts, ({ text }) => mentionsCanary(text, canary));

      expect(carriers.length).toBeGreaterThan(0);
      expect(Array.every(carriers, ({ unitKey }) => goldOf(unitKey).gateKey === canary.home)).toBe(
        true,
      );
      expect(CANARY_SPECS[canary.id].token).toBe(canary.token);
    }
  });

  it("plants the memo canary in the transcript of a private circle voice memo", () => {
    const curlew = Option.getOrThrow(Array.findFirst(corpus.canaries, ({ id }) => id === "curlew"));
    const carriers = Array.filter(corpusMemos(corpus), ({ memo }) =>
      Array.some(memo.lines, ({ text }) => mentionsCanary(text, curlew)),
    );

    expect(curlew.home).toBe("circle:c-leadership");
    expect(Array.map(carriers, ({ unitKey }) => unitKey)).toEqual(curlew.unitKeys);
    expect(Array.every(carriers, ({ message }) => !mentionsCanary(message.text, curlew))).toBe(
      true,
    );
  });

  it("keeps the canary agent chat unshared", () => {
    const bittern = Option.getOrThrow(
      Array.findFirst(corpus.canaries, ({ id }) => id === "bittern"),
    );
    const chat = Option.getOrThrow(
      Array.findFirst(corpus.agentChats, ({ id }) =>
        Array.contains(bittern.unitKeys, `agent:${id}`),
      ),
    );

    expect(chat.sharedCircleIds).toEqual([]);
    expect(chat.sharedMemberIds).toEqual([]);
  });
});
