import { HashSet, Option } from "effect";
import { describe, expect, it } from "vitest";
import { MemberMatchDraft } from "./memberMatchDraft.svelte";
import { storyMember, storyPerson, suggesting } from "./peopleStoryFixtures";

const GRACE = storyMember({
  id: "m-grace",
  name: "Grace Brewster Hopper",
  email: "grace@acme.com",
});

const ALAN = storyMember({ id: "m-alan", name: "Alan Turing", email: "alan@acme.com" });

const PEOPLE = [
  storyPerson({ id: "ada", displayName: "Ada Lovelace", matchedMemberId: "m-ada" }),
  storyPerson({ id: "grace", displayName: "Grace Hopper", ...suggesting(GRACE) }),
  storyPerson({ id: "alan", displayName: "Alan Turing", ...suggesting(ALAN) }),
  storyPerson({ id: "katherine", displayName: "Katherine Johnson" }),
];

const pendingIds = (draft: MemberMatchDraft) => draft.pending.map(({ personId }) => personId);

describe("MemberMatchDraft", () => {
  it("reads each suggestion with the member's name, email and photo", () => {
    const draft = new MemberMatchDraft(() => PEOPLE);

    expect(draft.suggestedCount).toBe(2);
    expect(draft.pending).toEqual([
      {
        personId: "grace",
        memberId: "m-grace",
        name: "Grace Brewster Hopper",
        email: "grace@acme.com",
        imageUrl: null,
      },
      {
        personId: "alan",
        memberId: "m-alan",
        name: "Alan Turing",
        email: "alan@acme.com",
        imageUrl: null,
      },
    ]);
    expect(Option.isSome(draft.pendingFor("grace"))).toBe(true);
    expect(Option.isNone(draft.pendingFor("katherine"))).toBe(true);
  });

  it("ignores suggestions for people who are already here or whose member is missing", () => {
    const draft = new MemberMatchDraft(() => [
      storyPerson({
        id: "grace",
        displayName: "Grace Hopper",
        matchedMemberId: "m-grace",
        ...suggesting(GRACE),
      }),
      storyPerson({
        id: "alan",
        displayName: "Alan Turing",
        suggestedMemberId: "m-gone",
        suggestedMember: undefined,
      }),
    ]);

    expect(draft.suggestedCount).toBe(0);
    expect(draft.pending).toEqual([]);
  });

  it("accepts a suggestion as a pairing with that member", () => {
    const draft = new MemberMatchDraft(() => PEOPLE);

    draft.accept("grace");

    expect(draft.pairs).toEqual([{ personId: "grace", memberId: "m-grace" }]);
    expect(draft.memberOf("grace")).toEqual(
      Option.some({ memberId: "m-grace", name: "Grace Brewster Hopper" }),
    );
    expect(pendingIds(draft)).toEqual(["alan"]);
    expect(draft.isSuggested("grace")).toBe(true);
    expect(HashSet.has(draft.takenMemberIds, "m-grace")).toBe(true);
    expect(HashSet.has(draft.takenMemberIds, "m-ada")).toBe(true);
  });

  it("accepts every pending suggestion at once", () => {
    const draft = new MemberMatchDraft(() => PEOPLE);

    draft.acceptAll();

    expect(draft.pairs).toEqual([
      { personId: "grace", memberId: "m-grace" },
      { personId: "alan", memberId: "m-alan" },
    ]);
    expect(draft.pending).toEqual([]);
    expect(draft.dismissedSuggestionPersonIds).toEqual([]);
  });

  it("never pairs one member with two people when accepting everything", () => {
    const draft = new MemberMatchDraft(() => [
      storyPerson({ id: "grace", displayName: "Grace Hopper", ...suggesting(GRACE) }),
      storyPerson({ id: "amazing-grace", displayName: "Amazing Grace", ...suggesting(GRACE) }),
    ]);

    draft.acceptAll();

    expect(draft.pairs).toEqual([{ personId: "grace", memberId: "m-grace" }]);
    expect(draft.pending).toEqual([]);
  });

  it("hides a suggestion whose member is already paired with someone else", () => {
    const draft = new MemberMatchDraft(() => PEOPLE);

    draft.match("katherine", { memberId: "m-alan", name: "Alan Turing" });

    expect(pendingIds(draft)).toEqual(["grace"]);

    draft.reject("katherine");

    expect(pendingIds(draft)).toEqual(["grace", "alan"]);
    expect(draft.dismissedSuggestionPersonIds).toEqual([]);
  });

  it("dismisses a pending suggestion for the rest of the session", () => {
    const draft = new MemberMatchDraft(() => PEOPLE);

    draft.reject("alan");

    expect(pendingIds(draft)).toEqual(["grace"]);
    expect(draft.dismissedSuggestionPersonIds).toEqual(["alan"]);
    expect(draft.isSuggested("alan")).toBe(true);

    draft.accept("alan");

    expect(draft.pairs).toEqual([]);
  });

  it("dismisses an accepted suggestion when the pairing is cleared", () => {
    const draft = new MemberMatchDraft(() => PEOPLE);

    draft.accept("grace");
    draft.reject("grace");

    expect(draft.pairs).toEqual([]);
    expect(pendingIds(draft)).toEqual(["alan"]);
    expect(draft.dismissedSuggestionPersonIds).toEqual(["grace"]);
  });

  it("brings the suggestion back when a different pairing is cleared", () => {
    const draft = new MemberMatchDraft(() => PEOPLE);

    draft.match("grace", { memberId: "m-other", name: "Someone else" });

    expect(pendingIds(draft)).toEqual(["alan"]);

    draft.reject("grace");

    expect(pendingIds(draft)).toEqual(["grace", "alan"]);
    expect(draft.dismissedSuggestionPersonIds).toEqual([]);
  });

  it("stops reporting a dismissal once the person is paired after all", () => {
    const draft = new MemberMatchDraft(() => PEOPLE);

    draft.reject("grace");
    draft.match("grace", { memberId: "m-grace", name: "Grace Brewster Hopper" });

    expect(draft.dismissedSuggestionPersonIds).toEqual([]);
    expect(draft.pairs).toEqual([{ personId: "grace", memberId: "m-grace" }]);
  });

  it("follows suggestions that arrive and leave after the draft is made", () => {
    const source = $state({ people: [storyPerson({ id: "grace", displayName: "Grace Hopper" })] });
    const draft = new MemberMatchDraft(() => source.people);

    expect(draft.pending).toEqual([]);

    source.people = [
      storyPerson({ id: "grace", displayName: "Grace Hopper", ...suggesting(GRACE) }),
    ];

    expect(pendingIds(draft)).toEqual(["grace"]);

    draft.accept("grace");
    source.people = [
      storyPerson({ id: "grace", displayName: "Grace Hopper", matchedMemberId: "m-grace" }),
    ];

    expect(draft.pairs).toEqual([]);
    expect(draft.suggestedCount).toBe(0);
  });
});
