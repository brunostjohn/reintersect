import { describe, expect, it } from "vitest";
import {
  canBeAllowed,
  discordJoinUrl,
  failedPersonIds,
  isEmailAddress,
  matchesPersonSearch,
  recentPosterIds,
  reviewStatus,
} from "./discordPeople";
import {
  confirmPeopleLabel,
  discordPeopleHeading,
  discordPeopleSummary,
  discordReviewSummary,
} from "./discordPeopleCopy";
import { discordChannel, discordPerson } from "./discordPeopleStoryFixtures";

describe("recentPosterIds", () => {
  const channels = [
    discordChannel({ id: "general", name: "general", memberSourceIds: ["d-ada", "d-alan"] }),
    discordChannel({ id: "design", name: "design", memberSourceIds: ["d-alan", "d-grace"] }),
    discordChannel({ id: "mods", name: "mods", memberSourceIds: ["d-linus"], isPrivate: true }),
  ];

  it("collects the authors of public channels and ignores private viewers", () => {
    expect([...recentPosterIds(channels, "oauth")].sort()).toEqual(["d-ada", "d-alan", "d-grace"]);
  });

  it("counts every channel's authors for an export, whose private channels list authors too", () => {
    expect([...recentPosterIds(channels, "export")].sort()).toEqual([
      "d-ada",
      "d-alan",
      "d-grace",
      "d-linus",
    ]);
  });
});

describe("membership", () => {
  it("never allows excluded people or people already here", () => {
    expect(canBeAllowed(discordPerson({ id: "a", displayName: "A" }))).toBe(true);
    expect(
      canBeAllowed(discordPerson({ id: "b", displayName: "B", inviteDecision: "excluded" })),
    ).toBe(false);
    expect(canBeAllowed(discordPerson({ id: "c", displayName: "C", matchedMemberId: "m" }))).toBe(
      false,
    );
  });

  it("reads the confirmed outcome of each person", () => {
    const statuses = [
      discordPerson({ id: "a", displayName: "A", matchedMemberId: "m" }),
      discordPerson({
        id: "b",
        displayName: "B",
        inviteStatus: "failed",
        inviteDecision: "invite",
      }),
      discordPerson({
        id: "c",
        displayName: "C",
        inviteStatus: "invited",
        inviteDecision: "invite",
      }),
      discordPerson({ id: "d", displayName: "D", inviteDecision: "invite" }),
      discordPerson({ id: "e", displayName: "E" }),
    ].map(reviewStatus);

    expect(statuses).toEqual(["alreadyHere", "failed", "emailed", "canJoin", "notComing"]);
  });

  it("lists the people whose email invite failed", () => {
    expect(
      failedPersonIds([
        discordPerson({ id: "a", displayName: "A", inviteStatus: "failed" }),
        discordPerson({ id: "b", displayName: "B", inviteStatus: "invited" }),
      ]),
    ).toEqual(["a"]);
  });
});

describe("search and addresses", () => {
  it("matches the display name, username, real name and typed email", () => {
    const person = discordPerson({
      id: "a",
      displayName: "Grace Hopper",
      username: "amazing.grace",
    });

    expect(matchesPersonSearch({ person, email: "", needle: "" })).toBe(true);
    expect(matchesPersonSearch({ person, email: "", needle: "hopper" })).toBe(true);
    expect(matchesPersonSearch({ person, email: "", needle: "amazing" })).toBe(true);
    expect(matchesPersonSearch({ person, email: "g@navy.mil", needle: "navy" })).toBe(true);
    expect(matchesPersonSearch({ person, email: "", needle: "turing" })).toBe(false);
  });

  it("accepts only full email addresses", () => {
    expect(isEmailAddress(" grace@hopper.dev ")).toBe(true);
    expect(isEmailAddress("grace@hopper")).toBe(false);
    expect(isEmailAddress("grace hopper@dev.io")).toBe(false);
    expect(isEmailAddress("")).toBe(false);
  });

  it("builds the join link on the app origin", () => {
    expect(discordJoinUrl({ origin: "https://app.reintersect.com", token: "a/b c" })).toBe(
      "https://app.reintersect.com/auth/join/a%2Fb%20c",
    );
  });
});

describe("copy", () => {
  it("summarises who posted in the window and who else is in the server", () => {
    expect(discordPeopleSummary({ recent: 38, others: 1204, days: 90, source: "oauth" })).toBe(
      "38 people posted in the last 90 days. 1,204 others are in the server.",
    );
    expect(discordPeopleSummary({ recent: 1, others: 0, days: 30, source: "oauth" })).toBe(
      "1 person posted in the last 30 days.",
    );
    expect(discordPeopleSummary({ recent: 0, others: 12, days: 90, source: "export" })).toBe(
      "Nobody posted in the last 90 days. 12 people posted before that.",
    );
  });

  it("only points at the join link while it is on", () => {
    expect(discordPeopleHeading({ source: "oauth", reviewing: true }).description).toBe(
      "The people you picked join with their Discord account from this link.",
    );
    expect(
      discordPeopleHeading({ source: "oauth", reviewing: true, joinLinkOff: true }).description,
    ).toBe(
      "The people you picked can join with their Discord account once the join link is back on.",
    );
  });

  it("names the confirm action after the people who can join", () => {
    expect(confirmPeopleLabel(0)).toBe("Continue");
    expect(confirmPeopleLabel(38)).toBe("Let 38 people join");
  });

  it("summarises the confirmed outcome", () => {
    expect(discordReviewSummary({ canJoin: 5, emailed: 2, here: 1 })).toBe(
      "5 people can join with Discord. 2 also got an email invite. 1 is already here.",
    );
    expect(discordReviewSummary({ canJoin: 0, emailed: 0, here: 0 })).toBe(
      "Nobody else can join yet.",
    );
    expect(discordReviewSummary({ canJoin: 2, emailed: 0, here: 0, linkOff: true })).toBe(
      "2 people can join with Discord once the link is back on.",
    );
  });
});
