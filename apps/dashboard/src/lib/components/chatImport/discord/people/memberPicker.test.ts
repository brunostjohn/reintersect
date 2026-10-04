import { Array, HashSet } from "effect";
import { describe, expect, it } from "vitest";
import { STORY_WORKSPACE_MEMBERS } from "./discordPeopleStoryFixtures";
import { memberPickerOptions, searchMemberOptions } from "./memberPicker";

const names = (options: readonly { readonly name: string }[]) =>
  Array.map(options, ({ name }) => name);

describe("memberPickerOptions", () => {
  it("lists members by name and leaves out the ones already paired", () => {
    const options = memberPickerOptions(
      [...STORY_WORKSPACE_MEMBERS].reverse(),
      HashSet.make("m-ada", "m-tim"),
    );

    expect(names(options)).toEqual([
      "Alan Turing",
      "Grace Brewster Hopper",
      "Joan Clarke",
      "Margaret Hamilton",
    ]);
    expect(options[0]).toEqual({
      id: "m-alan",
      name: "Alan Turing",
      email: "alan@hopperlabs.dev",
      imageUrl: null,
    });
  });

  it("skips members whose account has not synced", () => {
    expect(memberPickerOptions([{ id: "m-ghost", user: undefined }], HashSet.empty())).toEqual([]);
  });
});

describe("searchMemberOptions", () => {
  const options = memberPickerOptions(STORY_WORKSPACE_MEMBERS, HashSet.empty());

  it("matches every word against the name or email", () => {
    expect(names(searchMemberOptions(options, "  "))).toHaveLength(6);
    expect(names(searchMemberOptions(options, "GRACE hopper"))).toEqual(["Grace Brewster Hopper"]);
    expect(names(searchMemberOptions(options, "joan@"))).toEqual(["Joan Clarke"]);
    expect(searchMemberOptions(options, "grace joan")).toEqual([]);
  });
});
