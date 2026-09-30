import { RECAP_SUMMARY_FIXTURES, recapCallFixture } from "@reintersect/recap-svelte/fixtures";
import { describe, expect, it } from "vitest";
import { DEBRIEF_STORY_FIXTURES } from "$lib/components/calls/recap/debrief/debriefFixtures";
import { followUpGuests, followUpMessage } from "./recapFollowUp";
import { recapMarkdown } from "./recapMarkdown";

const CALL = recapCallFixture({
  title: "Northwind pricing review",
  subtitle: null,
  summary: RECAP_SUMMARY_FIXTURES.assess,
});

const JOINED_AT = Date.UTC(2026, 8, 29, 15, 2);

const participant = (
  overrides: Partial<Parameters<typeof followUpGuests>[0]["participants"][number]>,
) => ({
  kind: "guest",
  guestName: null,
  guestEmail: null,
  inviteId: null,
  firstJoinedAt: JOINED_AT,
  ...overrides,
});

const invite = (id: string, email: string, cancelledAt: number | null = null) => ({
  id,
  email,
  cancelledAt,
});

const sectionOf = (message: string, title: string) =>
  message
    .split("\n\n")
    .find((block) => block.startsWith(title))
    ?.split("\n")
    .slice(1) ?? [];

describe("followUpGuests", () => {
  it("names invited guests from the participant who joined through the invite", () => {
    expect(
      followUpGuests({
        participants: [
          participant({ kind: "member", guestName: "Ada Lovelace" }),
          participant({ guestName: "Priya Shah", inviteId: "invite-1" }),
        ],
        invites: [
          invite("invite-1", "priya@northwind.test"),
          invite("invite-2", "ops@northwind.test"),
        ],
      }),
    ).toEqual([
      { name: "Priya Shah", email: "priya@northwind.test" },
      { name: null, email: "ops@northwind.test" },
    ]);
  });

  it("adds guests who joined from the share link and skips cancelled invites and duplicates", () => {
    expect(
      followUpGuests({
        participants: [
          participant({ guestName: "Sam Lee", guestEmail: "Sam@Northwind.test" }),
          participant({ guestName: "Walk-in" }),
          participant({ guestName: "Never came", inviteId: "invite-3", firstJoinedAt: null }),
        ],
        invites: [
          invite("invite-2", "sam@northwind.test"),
          invite("invite-3", "gone@northwind.test", Date.UTC(2026, 8, 1)),
        ],
      }),
    ).toEqual([
      { name: "Sam Lee", email: "Sam@Northwind.test" },
      { name: "Walk-in", email: null },
    ]);
  });
});

describe("followUpMessage", () => {
  const guests = [
    { name: "Priya Shah", email: "priya@northwind.test" },
    { name: null, email: "ops@northwind.test" },
    { name: "Walk-in", email: null },
  ];
  const message = followUpMessage({ call: CALL, counterpart: "Northwind", guests });

  it("asks for a follow-up email to the company, with who it goes to", () => {
    expect(message.startsWith("Draft a follow-up email to Northwind")).toBe(true);
    expect(message).toContain("Northwind pricing review");
    expect(sectionOf(message, "Who it goes to:")).toEqual([
      "- Priya Shah <priya@northwind.test>",
      "- ops@northwind.test",
      "- Walk-in",
    ]);
    expect(message).toContain("If Gmail is connected");
  });

  it("lists only the steps our side owns as what we promised", () => {
    const promised = sectionOf(message, "What we promised:");

    expect(promised).toHaveLength(1);
    expect(
      promised[0]?.startsWith("- Check the contract terms with legal. (Ada Lovelace, due "),
    ).toBe(true);
  });

  it("carries the recap as markdown, without the transcript", () => {
    expect(message.endsWith(recapMarkdown({ call: CALL, transcript: undefined }))).toBe(true);
  });

  it("leaves out an empty recipients or promises section", () => {
    const bare = followUpMessage({
      call: recapCallFixture({ summary: { ...RECAP_SUMMARY_FIXTURES.learn, nextSteps: [] } }),
      counterpart: "Northwind",
      guests: [],
    });

    expect(bare).not.toContain("Who it goes to:");
    expect(bare).not.toContain("What we promised:");
    expect(bare).toContain("If Gmail is connected");
  });

  it("never carries anything from the members-only debrief", () => {
    const { debrief } = DEBRIEF_STORY_FIXTURES.vendor;
    const lines = [
      debrief.lede?.text ?? "",
      ...debrief.annotations.map(({ text }) => text),
      ...debrief.carried.map(({ text }) => text),
    ];

    expect(lines.filter((line) => line !== "" && message.includes(line))).toEqual([]);
    expect(message).not.toMatch(/mem_/);
  });
});
