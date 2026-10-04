import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { PeopleDraft } from "./peopleDraft.svelte";
import { STORY_PEOPLE_MIXED, STORY_PEOPLE_SUGGESTED, storyPerson } from "./peopleStoryFixtures";

const seededDraft = (people = STORY_PEOPLE_MIXED) => {
  const draft = new PeopleDraft(() => people);

  draft.seed(people);

  return draft;
};

describe("PeopleDraft", () => {
  it("seeds invitable members and leaves guests, members and missing emails out", () => {
    const draft = seededDraft();

    expect(draft.personIds).toEqual(["grace", "alan", "katherine", "radia"]);
    expect(draft.inviteCount).toBe(4);
    expect(draft.alreadyHereCount).toBe(1);
  });

  it("seeds each person only once", () => {
    const draft = seededDraft();

    draft.toggle("grace");
    draft.seed(STORY_PEOPLE_MIXED);

    expect(draft.isSelected("grace")).toBe(false);
  });

  it("seeds people as they arrive", () => {
    const draft = new PeopleDraft(() => STORY_PEOPLE_MIXED);

    draft.seed([]);
    draft.seed(STORY_PEOPLE_MIXED.slice(0, 3));
    draft.toggle("grace");
    draft.seed(STORY_PEOPLE_MIXED);

    expect(draft.personIds).toEqual(["alan", "katherine", "radia"]);
  });

  it("selects a person once their contact arrives in place", () => {
    const source = $state({
      people: [storyPerson({ id: "grace", displayName: "Grace Hopper", email: null })],
    });
    const draft = new PeopleDraft(() => source.people);

    draft.seed($state.snapshot(source.people));
    expect(draft.inviteCount).toBe(0);

    source.people.splice(0, 1, storyPerson({ id: "grace", displayName: "Grace Hopper" }));
    draft.seed($state.snapshot(source.people));

    expect(draft.personIds).toEqual(["grace"]);
  });

  it("filters by status and guest flag", () => {
    const draft = seededDraft();

    draft.setFilter("here");
    expect(draft.visible.map((entry) => entry.person.id)).toEqual(["ada"]);

    draft.setFilter("guests");
    expect(draft.visible.map((entry) => entry.person.id)).toEqual(["margaret"]);

    draft.setFilter("invite");
    expect(draft.visible.map((entry) => entry.person.id)).toEqual([
      "grace",
      "alan",
      "katherine",
      "margaret",
      "radia",
    ]);

    draft.setFilter("unknown");
    expect(draft.filter).toBe("invite");
  });

  it("searches names and emails", () => {
    const draft = seededDraft();

    draft.search = "  PARK ";
    expect(draft.visible.map((entry) => entry.person.id)).toEqual(["linus"]);

    draft.search = "radia@";
    expect(draft.visible.map((entry) => entry.person.id)).toEqual(["radia"]);
  });

  it("selects and clears every visible invitable person", () => {
    const draft = seededDraft();

    draft.setFilter("guests");
    expect(draft.allVisibleSelected).toBe(false);
    expect(draft.someVisibleSelected).toBe(false);

    draft.toggleAllVisible();
    expect(draft.isSelected("margaret")).toBe(true);
    expect(draft.allVisibleSelected).toBe(true);

    draft.setFilter("all");
    expect(draft.inviteCount).toBe(5);
    expect(draft.allVisibleSelected).toBe(true);

    draft.toggleAllVisible();
    expect(draft.inviteCount).toBe(0);
    expect(draft.someVisibleSelected).toBe(false);

    draft.toggleAllVisible();
    expect(draft.inviteCount).toBe(5);
    expect(draft.isSelected("ada")).toBe(false);
  });

  it("never reports all selected when nothing visible is selectable", () => {
    const draft = seededDraft();

    draft.setFilter("here");

    expect(draft.selectableVisibleCount).toBe(0);
    expect(draft.allVisibleSelected).toBe(false);
  });

  it("drops people who joined meanwhile from the invite", () => {
    const source = $state({ people: [storyPerson({ id: "grace", displayName: "Grace Hopper" })] });
    const draft = new PeopleDraft(() => source.people);

    draft.seed(source.people);
    expect(draft.inviteCount).toBe(1);

    source.people = [
      storyPerson({ id: "grace", displayName: "Grace Hopper", matchedMemberId: "m-grace" }),
    ];

    expect(draft.inviteCount).toBe(0);
    expect(draft.alreadyHereCount).toBe(1);
    expect(draft.personIds).toEqual([]);
  });

  it("never invites someone paired through an accepted suggestion", () => {
    const draft = seededDraft(STORY_PEOPLE_SUGGESTED);

    expect(draft.personIds).toEqual(["grace", "alan", "katherine", "radia"]);

    draft.matches.accept("grace");

    expect(draft.personIds).toEqual(["alan", "katherine", "radia"]);
    expect(draft.alreadyHereCount).toBe(1);
    expect(draft.hereCount).toBe(2);
    expect(draft.matches.pairs).toEqual([{ personId: "grace", memberId: "m-grace" }]);
    expect(Option.map(draft.entryOf("grace"), draft.statusOf)).toEqual(Option.some("alreadyHere"));
  });

  it("files accepted suggestions under already here and out of the invite filter", () => {
    const draft = seededDraft(STORY_PEOPLE_SUGGESTED);

    draft.matches.accept("alan");
    draft.setFilter("here");

    expect(draft.visible.map((entry) => entry.person.id)).toEqual(["ada", "alan"]);

    draft.setFilter("invite");

    expect(draft.visible.map((entry) => entry.person.id)).toEqual([
      "grace",
      "katherine",
      "margaret",
      "radia",
    ]);
  });

  it("keeps reviewed suggestions under the suggested filter", () => {
    const draft = seededDraft(STORY_PEOPLE_SUGGESTED);

    draft.setFilter("suggested");
    draft.matches.accept("grace");
    draft.matches.reject("alan");

    expect(draft.filter).toBe("suggested");
    expect(draft.visible.map((entry) => entry.person.id)).toEqual([
      "grace",
      "alan",
      "linus",
      "radia",
    ]);
    expect(draft.matches.pending.map(({ personId }) => personId)).toEqual(["linus", "radia"]);
    expect(draft.matches.dismissedSuggestionPersonIds).toEqual(["alan"]);
  });

  it("falls back to everyone when there is nothing to suggest", () => {
    const draft = seededDraft();

    draft.setFilter("suggested");

    expect(draft.filter).toBe("all");
    expect(draft.visible).toHaveLength(STORY_PEOPLE_MIXED.length);
  });
});
