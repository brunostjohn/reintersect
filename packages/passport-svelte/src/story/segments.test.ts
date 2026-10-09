import type { PassportScene } from "#types.ts";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { toScene } from "#model/scene.ts";
import { buildSegments } from "./segments";
import { CHAPTER_MS } from "./timing";

const typical = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));

const thin = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));

const withChapters = (chapters: Partial<PassportScene["chapters"]>): PassportScene => ({
  ...typical,
  chapters: { ...typical.chapters, ...chapters },
});

describe("buildSegments", () => {
  it("orders the time-lapse and the three chapters and times them from CHAPTER_MS", () => {
    const segments = buildSegments(typical);

    expect(segments.map((segment) => segment.kind)).toEqual([
      "time_lapse",
      "people",
      "territory",
      "decisions",
    ]);
    expect(segments.map((segment) => segment.durationMs)).toEqual([
      CHAPTER_MS.time_lapse,
      CHAPTER_MS.people,
      CHAPTER_MS.territory,
      CHAPTER_MS.decisions,
    ]);
  });

  it("drops chapters without data", () => {
    expect(buildSegments(thin).map((segment) => segment.kind)).toEqual(["time_lapse", "decisions"]);
  });

  it("drops the people chapter with nobody listed and the territory chapter with no known ids", () => {
    const { people, territory } = typical.chapters;

    if (people === null || territory === null) throw new Error("typical has every chapter");

    const empty = withChapters({
      people: { ...people, people: [] },
      territory: { ...territory, ids: [Number.MAX_SAFE_INTEGER] },
    });

    expect(buildSegments(empty).map((segment) => segment.kind)).toEqual([
      "time_lapse",
      "decisions",
    ]);
  });

  it("resolves the chapter territories in chapter order", () => {
    const segment = buildSegments(typical).find((entry) => entry.kind === "territory");

    expect(segment?.kind === "territory" && segment.territories.map(({ id }) => id)).toEqual(
      typical.chapters.territory?.ids,
    );
  });
});
