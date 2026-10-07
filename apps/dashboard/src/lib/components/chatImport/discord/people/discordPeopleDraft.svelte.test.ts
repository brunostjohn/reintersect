import type { ChatImportPersonRow } from "$lib/components/chatImport/types";
import { HashSet, Option } from "effect";
import { describe, expect, it } from "vitest";
import { DiscordPeopleDraft } from "./discordPeopleDraft.svelte";
import {
  discordChannel,
  discordPerson,
  STORY_DISCORD_CHANNELS,
  STORY_DISCORD_PEOPLE,
  STORY_DISCORD_SUGGESTED,
} from "./discordPeopleStoryFixtures";

interface SeedOptions {
  readonly people?: readonly ChatImportPersonRow[];
  readonly channels?: typeof STORY_DISCORD_CHANNELS;
  readonly failed?: readonly string[];
}

const seededDraft = ({
  people = STORY_DISCORD_PEOPLE,
  channels = STORY_DISCORD_CHANNELS,
  failed = [],
}: SeedOptions = {}) => {
  const draft = new DiscordPeopleDraft({
    people: () => people,
    channels: () => channels,
    source: () => "oauth",
    failedIds: () => HashSet.fromIterable(failed),
  });

  draft.seed(people);

  return draft;
};

const statusOf = (draft: DiscordPeopleDraft, id: string) =>
  Option.match(draft.entryOf(id), {
    onNone: () => "missing",
    onSome: (entry) => draft.statusOf(entry),
  });

describe("DiscordPeopleDraft", () => {
  it("picks the people who posted recently and anyone with a saved email", () => {
    const draft = seededDraft();

    expect(draft.allowPersonIds).toEqual([
      "alan",
      "grace",
      "katherine",
      "linus",
      "margaret",
      "radia",
    ]);
    expect(draft.emailInvites).toEqual([{ personId: "grace", email: "grace@hopper.dev" }]);
    expect(draft.recentCount).toBe(7);
    expect(draft.othersCount).toBe(4);
    expect(draft.hereCount).toBe(1);
  });

  it("names each status", () => {
    const draft = seededDraft();

    draft.toggle("margaret");

    expect(statusOf(draft, "ada")).toBe("alreadyHere");
    expect(statusOf(draft, "alan")).toBe("canJoin");
    expect(statusOf(draft, "grace")).toBe("emailed");
    expect(statusOf(draft, "margaret")).toBe("notComing");
  });

  it("seeds each person only once", () => {
    const draft = seededDraft();

    draft.toggle("alan");
    draft.seed(STORY_DISCORD_PEOPLE);

    expect(draft.isSelected("alan")).toBe(false);
  });

  it("splits the list into recent posters and everyone else", () => {
    const draft = seededDraft();

    expect(draft.visible.map(({ person }) => person.id)).toEqual([
      "ada",
      "alan",
      "grace",
      "katherine",
      "linus",
      "margaret",
      "radia",
    ]);

    draft.setFilter("others");

    expect(draft.visible.map(({ person }) => person.id)).toEqual([
      "barbara",
      "frances",
      "hedy",
      "jean",
    ]);
  });

  it("opens on everyone else when nobody posted recently", () => {
    const draft = seededDraft({ channels: [] });

    expect(draft.filter).toBe("others");
    expect(draft.allowPersonIds).toEqual(["grace"]);
  });

  it("counts search matches hiding behind the other filter", () => {
    const draft = seededDraft();

    draft.search = "hedy";

    expect(draft.visible).toEqual([]);
    expect(draft.elsewhereCount).toBe(1);
    expect(draft.otherFilter).toBe("others");
  });

  it("selects and clears everyone shown", () => {
    const draft = seededDraft();

    draft.setFilter("others");
    draft.toggleAllVisible();

    expect(draft.selectedCount).toBe(10);

    draft.toggleAllVisible();

    expect(draft.selectedCount).toBe(6);
  });

  it("lets a typed email bring someone along and sends it only while they are picked", () => {
    const draft = seededDraft();

    draft.setEmail("hedy", " hedy@lamarr.dev ");

    expect(draft.isSelected("hedy")).toBe(true);
    expect(draft.emailOf("hedy")).toBe("hedy@lamarr.dev");
    expect(draft.emailInvites).toContainEqual({ personId: "hedy", email: "hedy@lamarr.dev" });

    draft.toggle("hedy");

    expect(draft.emailInvites).not.toContainEqual({ personId: "hedy", email: "hedy@lamarr.dev" });
    expect(statusOf(draft, "hedy")).toBe("notComing");

    draft.toggle("hedy");
    draft.removeEmail("hedy");

    expect(draft.emailOf("hedy")).toBe("");
    expect(statusOf(draft, "hedy")).toBe("canJoin");
  });

  it("shows a failed invite until the email is typed again", () => {
    const draft = seededDraft({ failed: ["grace"] });

    expect(statusOf(draft, "grace")).toBe("failed");

    draft.setEmail("grace", "grace@navy.mil");

    expect(statusOf(draft, "grace")).toBe("emailed");
  });

  it("never allows excluded people", () => {
    const people = [discordPerson({ id: "eve", displayName: "Eve", inviteDecision: "excluded" })];
    const draft = seededDraft({
      people,
      channels: [discordChannel({ id: "general", name: "general", memberSourceIds: ["d-eve"] })],
    });

    expect(draft.allowPersonIds).toEqual([]);
    expect(draft.selectableVisibleCount).toBe(0);
  });

  it("pairs someone with a member instead of letting them join or emailing them", () => {
    const draft = seededDraft();

    draft.matches.match("grace", { memberId: "m-grace", name: "Grace Brewster Hopper" });

    expect(statusOf(draft, "grace")).toBe("alreadyHere");
    expect(draft.allowPersonIds).not.toContain("grace");
    expect(draft.emailInvites).toEqual([]);
    expect(draft.matches.pairs).toEqual([{ personId: "grace", memberId: "m-grace" }]);
    expect(draft.selectableVisibleCount).toBe(5);
    expect(HashSet.has(draft.matches.takenMemberIds, "m-grace")).toBe(true);
    expect(HashSet.has(draft.matches.takenMemberIds, "m-ada")).toBe(true);
    expect(Option.map(draft.entryOf("grace"), draft.memberNameOf)).toEqual(
      Option.some("Grace Brewster Hopper"),
    );
  });

  it("puts the person back as they were when the pairing is cleared", () => {
    const draft = seededDraft();

    draft.matches.match("grace", { memberId: "m-grace", name: "Grace Brewster Hopper" });
    draft.matches.reject("grace");

    expect(statusOf(draft, "grace")).toBe("emailed");
    expect(draft.allowPersonIds).toContain("grace");
    expect(draft.emailInvites).toEqual([{ personId: "grace", email: "grace@hopper.dev" }]);
    expect(draft.matches.pairs).toEqual([]);
    expect(HashSet.has(draft.matches.takenMemberIds, "m-grace")).toBe(false);
  });

  it("drops a pairing once the person is already here", () => {
    const draft = seededDraft();

    draft.matches.match("ada", { memberId: "m-other", name: "Someone else" });

    expect(draft.matches.pairs).toEqual([]);
    expect(Option.map(draft.entryOf("ada"), draft.memberNameOf)).toEqual(Option.some(""));
  });

  it("lists suggested people under their own filter and falls back when none are left", () => {
    const source = $state({ people: STORY_DISCORD_SUGGESTED });
    const draft = new DiscordPeopleDraft({
      people: () => source.people,
      channels: () => STORY_DISCORD_CHANNELS,
      source: () => "oauth",
      failedIds: () => HashSet.empty(),
    });

    draft.seed(source.people);
    draft.setFilter("suggested");

    expect(draft.filter).toBe("suggested");
    expect(draft.visible.map(({ person }) => person.id)).toEqual([
      "alan",
      "grace",
      "linus",
      "margaret",
      "barbara",
    ]);

    draft.matches.acceptAll();

    expect(draft.visible).toHaveLength(5);

    source.people = STORY_DISCORD_PEOPLE;

    expect(draft.filter).toBe("recent");
  });

  it("points search misses in the suggested filter at the home group", () => {
    const draft = seededDraft({ people: STORY_DISCORD_SUGGESTED });

    draft.setFilter("suggested");
    draft.search = "hedy";

    expect(draft.visible).toEqual([]);
    expect(draft.otherFilter).toBe("recent");
    expect(draft.elsewhereCount).toBe(0);

    draft.search = "katherine";

    expect(draft.elsewhereCount).toBe(1);
  });

  it("turns an accepted suggestion into a pairing that skips the join and the email", () => {
    const draft = seededDraft({ people: STORY_DISCORD_SUGGESTED });

    draft.matches.accept("grace");

    expect(statusOf(draft, "grace")).toBe("alreadyHere");
    expect(draft.allowPersonIds).not.toContain("grace");
    expect(draft.emailInvites).toEqual([]);
    expect(Option.map(draft.entryOf("grace"), draft.memberNameOf)).toEqual(
      Option.some("Grace Brewster Hopper"),
    );
  });

  it("leaves a rejected suggestion as it was and reports the dismissal", () => {
    const draft = seededDraft({ people: STORY_DISCORD_SUGGESTED });

    draft.matches.reject("alan");

    expect(statusOf(draft, "alan")).toBe("canJoin");
    expect(draft.allowPersonIds).toContain("alan");
    expect(draft.matches.dismissedSuggestionPersonIds).toEqual(["alan"]);
    expect(draft.matches.pairs).toEqual([]);
  });
});
