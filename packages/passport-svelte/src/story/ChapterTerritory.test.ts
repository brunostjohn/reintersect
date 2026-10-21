import { m } from "@reintersect/copy/messages";
import { render, screen } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import { makePublicPassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { toScene } from "#model/scene.ts";
import { passportVoice } from "#voice.ts";
import ChapterTerritory from "./ChapterTerritory.svelte";

const SCENE = toScene(makePublicPassportFixture(PASSPORT_FIXTURES.typical, false));

const IDS = SCENE.chapters.territory?.ids ?? [];

const renderTerritory = () =>
  render(ChapterTerritory, {
    scene: SCENE,
    ids: IDS,
    elapsedMs: 60_000,
    reducedMotion: true,
    voice: passportVoice("public", "Mira"),
  });

describe("ChapterTerritory", () => {
  it("draws each unnamed territory as its count and bar alone", () => {
    renderTerritory();

    expect(IDS.length).toBeGreaterThan(0);
    for (const id of IDS) {
      const world = SCENE.world.territories.find((territory) => territory.id === id);
      const count = m.passport_public_count({
        count: world?.mine ?? 0,
        total: world?.total ?? 0,
        name: "Mira",
      });

      for (const line of screen.getAllByText(count)) {
        const row = line.parentElement?.parentElement;

        expect(row?.textContent?.trim()).toBe(count);
        expect(row?.children).toHaveLength(2);
      }
    }
  });

  it("titles the chapter and its numeral with the sharer's name in public", () => {
    renderTerritory();

    expect(screen.getByRole("heading", { name: "Mira's territory" })).not.toBeNull();
    expect(screen.getByText("Things in Mira's territory")).not.toBeNull();
  });
});
