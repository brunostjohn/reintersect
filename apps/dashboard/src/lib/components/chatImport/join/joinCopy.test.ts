import type { DiscordJoinInfo, DiscordJoinMatch, DiscordJoinSignInProblem } from "./types";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  joinHeading,
  matchCopy,
  matchFailureLine,
  signInCopy,
  signInProblemLine,
  waitingHeadline,
} from "./joinCopy";

const INVITE: DiscordJoinInfo = {
  active: true,
  workspace: { name: "Acme", logoUrl: Option.none() },
  server: { name: "Acme HQ", iconUrl: Option.none() },
  admin: { name: "Maya", imageUrl: Option.none() },
};

const match = (messageCount: number, circles: number): DiscordJoinMatch => ({
  _tag: "match",
  person: { displayName: "Jordan", avatarUrl: Option.none() },
  messageCount,
  circles: Array.take(
    Array.makeBy(10, (index) => ({ name: `Circle ${index}`, emoji: "🛠️" })),
    circles,
  ),
});

describe("joinHeading", () => {
  it("names the admin and the server", () => {
    expect(joinHeading(INVITE)).toBe("Maya moved Acme HQ to Reintersect");
  });

  it("falls back to the server kind when Discord sent no name", () => {
    expect(joinHeading({ ...INVITE, server: { name: "", iconUrl: Option.none() } })).toBe(
      "Maya moved your Discord server to Reintersect",
    );
  });
});

describe("waitingHeadline", () => {
  it("counts messages and circles together", () => {
    expect(waitingHeadline(INVITE, match(1204, 3))).toBe(
      "Your 1,204 messages and 3 circles are waiting",
    );
    expect(waitingHeadline(INVITE, match(1, 1))).toBe("Your 1 message and 1 circle are waiting");
  });

  it("drops whichever count is empty", () => {
    expect(waitingHeadline(INVITE, match(214, 0))).toBe("Your 214 messages are waiting");
    expect(waitingHeadline(INVITE, match(0, 2))).toBe("Your 2 circles are waiting");
    expect(waitingHeadline(INVITE, match(0, 0))).toBe("Acme is waiting for you");
  });
});

describe("problem lines", () => {
  it("tells a waitlisted visitor who to ask", () => {
    expect(signInProblemLine("waitlistRequired", INVITE)).toBe(
      "You're not on Maya's list yet. Ask Maya to add you.",
    );
  });

  it("explains why Discord could not be attached to the signed-in account", () => {
    expect(signInProblemLine("emailMismatch", INVITE)).toBe(
      "Your Discord email doesn't match the account you're signed in with. Use a different account to continue with Discord.",
    );
    expect(signInProblemLine("discordTaken", INVITE)).toBe(
      "This Discord account is already linked to another Reintersect account. Use a different account to sign in with it.",
    );
  });

  it("names the workspace when joining fails", () => {
    expect(matchFailureLine("failed", INVITE)).toBe("Couldn't join Acme. Try again.");
    expect(matchFailureLine("unpaid", INVITE)).toContain("Ask Maya to check billing.");
  });
});

describe("matchCopy", () => {
  const claimView = (kind: "match" | "memberMatch", failure: "unpaid" | "failed") =>
    kind === "match"
      ? { kind, invite: INVITE, match: match(3, 1), claiming: false, failure: Option.some(failure) }
      : {
          kind,
          invite: INVITE,
          match: match(3, 1),
          organizationId: "org-acme",
          claiming: false,
          failure: Option.some(failure),
        };

  it("joins a newcomer to the workspace and their circles", () => {
    expect(matchCopy(claimView("match", "failed"))).toEqual({
      headline: "Your 3 messages and 1 circle are waiting",
      circles: match(3, 1).circles,
      action: Option.some({ label: "Join Acme", busyLabel: "Joining Acme…" }),
      failure: Option.some("Couldn't join Acme. Try again."),
    });
  });

  it("brings a member's messages over without promising circles", () => {
    expect(matchCopy(claimView("memberMatch", "failed"))).toEqual({
      headline: "Your 3 messages are waiting",
      circles: [],
      action: Option.some({
        label: "Bring my messages over",
        busyLabel: "Bringing your messages over…",
      }),
      failure: Option.some("Couldn't bring your messages over. Try again."),
    });
  });

  it("drops the action when billing blocks it", () => {
    const blocked = matchCopy(claimView("match", "unpaid"));

    expect(blocked.action).toEqual(Option.none());
    expect(Option.getOrNull(blocked.failure)).toContain("Ask Maya to check billing.");
    expect(matchCopy(claimView("memberMatch", "unpaid")).action).toEqual(Option.none());
  });
});

describe("signInCopy", () => {
  const signIn = (
    remedy: "discord" | "emailCode" | "differentAccount",
    problem: Option.Option<DiscordJoinSignInProblem> = Option.none(),
  ) => ({
    kind: "signIn" as const,
    invite: INVITE,
    problem,
    remedy,
    starting: false,
    signedIn: false,
  });

  it("describes the step the primary button takes", () => {
    expect(signInCopy(signIn("discord")).description).toBe(
      "Continue with Discord so we can find your messages and circles in Acme.",
    );
    expect(signInCopy(signIn("emailCode")).description).toBe(
      "Sign in with an email code to find your messages and circles in Acme.",
    );
    expect(signInCopy(signIn("differentAccount")).description).toBe(
      "Switch to the account that uses this Discord to find your messages and circles in Acme.",
    );
    expect(signInCopy(signIn("discord", Option.some("waitlistRequired"))).description).toBe(
      "Once Maya adds you, continue with Discord to find your messages and circles in Acme.",
    );
  });

  it("asks a member to link Discord or switch accounts", () => {
    const member = (remedy: "discord" | "differentAccount") => ({
      kind: "memberNoDiscord" as const,
      invite: INVITE,
      organizationId: "org-acme",
      problem: Option.none(),
      remedy,
      linking: false,
    });

    expect(signInCopy(member("discord"))).toEqual({
      heading: "You're already in Acme",
      description: "Link your Discord account to bring your messages over.",
      discordLabel: "Link Discord",
    });
    expect(signInCopy(member("differentAccount")).description).toBe(
      "Switch to the account that uses this Discord to bring your messages over.",
    );
  });
});
