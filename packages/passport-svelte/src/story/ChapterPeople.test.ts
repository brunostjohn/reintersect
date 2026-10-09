import { render, screen } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import { makePublicPassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { toScene } from "#model/scene.ts";
import { passportVoice } from "#voice.ts";
import ChapterPeople from "./ChapterPeople.svelte";

const SETTLED_MS = 60_000;

const peopleOf = (showPeople: boolean) =>
  (
    toScene(makePublicPassportFixture(PASSPORT_FIXTURES.noPhoto, showPeople)).chapters.people
      ?.people ?? []
  ).slice(0, 5);

const renderPeople = (showPeople: boolean) =>
  render(ChapterPeople, {
    people: peopleOf(showPeople),
    elapsedMs: SETTLED_MS,
    reducedMotion: true,
    voice: passportVoice("public", "Mira"),
  });

describe("ChapterPeople", () => {
  it("shows names and initialled faces when people are shown", () => {
    const people = peopleOf(true);
    const { container } = renderPeople(true);

    expect(people.length).toBeGreaterThan(0);
    for (const person of people) expect(screen.getByText(person.name)).not.toBeNull();
    for (const row of container.querySelectorAll("li")) expect(row.children).toHaveLength(3);
    expect(container.querySelectorAll("[data-facehash-initial]").length).toBeGreaterThan(0);
  });

  it("titles the chapter with the sharer's name in public", () => {
    renderPeople(false);

    expect(screen.getByRole("heading", { name: "Mira's people" })).not.toBeNull();
  });

  it("keeps anonymous rows to a face with no initials and the stat line", () => {
    const people = peopleOf(false);
    const { container } = renderPeople(false);
    const rows = container.querySelectorAll("li");

    expect(people.every((person) => person.name === "" && person.avatar === null)).toBe(true);
    expect(rows).toHaveLength(people.length);
    expect(container.querySelectorAll("[data-facehash]")).toHaveLength(people.length);
    expect(container.querySelector("[data-facehash-initial]")).toBeNull();
    for (const row of rows) {
      expect(row.children).toHaveLength(2);
      expect(row.lastElementChild?.textContent?.trim()).toMatch(
        /^\d[\d,]* (conversation|decision|call|direct)/,
      );
    }
  });
});
