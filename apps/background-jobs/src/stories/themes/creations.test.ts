import type { CascadeUnit } from "#stories/assign/types";
import type { StoryCreationCandidate, StoryUnitMeta } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Option } from "effect";
import {
  creationFrom,
  creationTitleKey,
  mergeCreations,
  STORY_LARGE_UNIT_REPLIES,
  STORY_STRONG_THEME_CONFIDENCE,
} from "./creations.ts";

const AT = new Date("2026-10-01T09:00:00.000Z");

const NEXT_WEEK = new Date("2026-10-08T09:00:00.000Z");

const unit = (unitKey: string): CascadeUnit => ({
  unitKey,
  kind: "conversation",
  sourceId: unitKey,
  gate: Option.none(),
  eligible: true,
  embedding: Option.none(),
  startedAt: AT,
  lastActivityAt: AT,
  memberships: [],
  triggers: [],
});

const candidate = (title: string, confidence: number, unitCount: number) =>
  ({
    title,
    emoji: null,
    confidence,
    units: Array.makeBy(unitCount, (index) => unit(`conv:${title}-${index}`)),
  }) satisfies StoryCreationCandidate;

const OFFICE = candidate("Office move", 0.8, 3);

describe("creationTitleKey", () => {
  it("trims, case-folds, collapses whitespace and ignores a leading emoji", () => {
    expect(creationTitleKey("  🤝  Fernhill   Pilot ")).toBe("fernhill pilot");
    expect(creationTitleKey("Fernhill pilot")).toBe("fernhill pilot");
    expect(creationTitleKey("Fernhill pilot 🤝")).toBe("fernhill pilot 🤝");
  });
});

describe("mergeCreations", () => {
  it("merges creations whose titles match into one with every unit", () => {
    const merged = mergeCreations([
      { ...candidate("Fernhill pilot", 0.9, 3), emoji: "🤝" },
      { ...candidate(" fernhill   PILOT ", 0.95, 2), emoji: "🚀" },
      { ...candidate("🤝 Fernhill pilot", 0.7, 1), emoji: "🤝" },
      OFFICE,
    ]);

    expect(merged).toHaveLength(2);
    expect(Array.findFirst(merged, ({ title }) => title === "Fernhill pilot")).toStrictEqual(
      Option.some({
        title: "Fernhill pilot",
        emoji: "🤝",
        confidence: 0.9,
        units: [
          unit("conv:Fernhill pilot-0"),
          unit("conv:Fernhill pilot-1"),
          unit("conv:Fernhill pilot-2"),
          unit("conv: fernhill   PILOT -0"),
          unit("conv: fernhill   PILOT -1"),
          unit("conv:🤝 Fernhill pilot-0"),
        ],
      }),
    );
    expect(Array.findFirst(merged, ({ title }) => title === "Office move")).toStrictEqual(
      Option.some(OFFICE),
    );
  });

  it("takes the title, emoji and confidence of the most confident part when sizes tie", () => {
    const [merged] = mergeCreations([
      { ...candidate("Fernhill pilot", 0.8, 2), emoji: "🤝" },
      { ...candidate("fernhill pilot", 0.9, 2), emoji: "🚀" },
    ]);

    expect(merged).toMatchObject({ title: "fernhill pilot", emoji: "🚀", confidence: 0.9 });
    expect(merged.units).toHaveLength(4);
  });

  it("keeps a unit two parts share once", () => {
    const [merged] = mergeCreations([
      candidate("Fernhill pilot", 0.8, 2),
      { ...candidate("fernhill pilot", 0.7, 1), units: [unit("conv:Fernhill pilot-0")] },
    ]);

    expect(Array.map(merged.units, ({ unitKey }) => unitKey)).toStrictEqual([
      "conv:Fernhill pilot-0",
      "conv:Fernhill pilot-1",
    ]);
  });

  it("keeps every distinct theme, with no cap on how many a run creates", () => {
    const merged = mergeCreations(
      Array.makeBy(20, (index) => candidate(`Theme number ${index + 1}`, 0.8, 3)),
    );

    expect(merged).toHaveLength(20);
  });
});

const meta = (overrides: Partial<StoryUnitMeta> = {}): StoryUnitMeta => ({
  kind: "conversation",
  hasDecision: false,
  replyCount: 3,
  assigned: false,
  startedAt: AT,
  lastActivityAt: AT,
  ...overrides,
});

interface CreateOptions {
  readonly confidence: number;
  readonly metas: ReadonlyArray<StoryUnitMeta>;
}

const create = ({ confidence, metas }: CreateOptions) => {
  const units = Array.map(metas, (_, index) => unit(`conv:${index + 1}`));

  return Option.map(
    creationFrom({
      meta: HashMap.fromIterable(
        Array.zip(
          Array.map(units, ({ unitKey }) => unitKey),
          metas,
        ),
      ),
      title: "Improving search",
      emoji: "🔎",
      confidence,
      units,
    }),
    (creation) => creation.units.length,
  );
};

describe("creationFrom", () => {
  it("creates a story from kept units that still pass the candidate test", () => {
    expect(
      create({ confidence: 0.72, metas: [meta(), meta(), meta({ lastActivityAt: NEXT_WEEK })] }),
    ).toStrictEqual(Option.some(3));
  });

  it("drops two plain units the judge was only fairly sure about", () => {
    expect(create({ confidence: 0.84, metas: [meta(), meta()] })).toStrictEqual(Option.none());
  });

  it("keeps two units once the judge is very sure", () => {
    expect(STORY_STRONG_THEME_CONFIDENCE).toBe(0.85);
    expect(create({ confidence: 0.85, metas: [meta(), meta()] })).toStrictEqual(Option.some(2));
  });

  it("keeps two units when one of them is a large thread", () => {
    expect(STORY_LARGE_UNIT_REPLIES).toBe(150);
    expect(create({ confidence: 0.72, metas: [meta({ replyCount: 150 }), meta()] })).toStrictEqual(
      Option.some(2),
    );
    expect(create({ confidence: 0.72, metas: [meta({ replyCount: 149 }), meta()] })).toStrictEqual(
      Option.none(),
    );
  });

  it("keeps a single unit only when it carries a Decision", () => {
    expect(create({ confidence: 0.72, metas: [meta({ hasDecision: true })] })).toStrictEqual(
      Option.some(1),
    );
    expect(create({ confidence: 0.97, metas: [meta()] })).toStrictEqual(Option.none());
    expect(create({ confidence: 0.97, metas: [meta({ replyCount: 218 })] })).toStrictEqual(
      Option.none(),
    );
  });

  it("creates nothing from no units", () => {
    expect(create({ confidence: 0.97, metas: [] })).toStrictEqual(Option.none());
  });
});
