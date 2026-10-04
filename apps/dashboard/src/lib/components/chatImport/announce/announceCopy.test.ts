import { describe, expect, it } from "vitest";
import { defaultAnnouncement } from "./announceCopy";

describe("defaultAnnouncement", () => {
  it("points to the invite only when some went out", () => {
    expect(defaultAnnouncement({ invitedCount: 14, emailDomain: null })).toBe(
      "Hi everyone, we're moving from Slack to Reintersect. From now on we'll talk there, and our channels are already set up as circles. Check your work email for your invite, or sign in with it at the link below.",
    );
    expect(defaultAnnouncement({ invitedCount: 0, emailDomain: null })).toBe(
      "Hi everyone, we're moving from Slack to Reintersect. From now on we'll talk there, and our channels are already set up as circles. Sign in with your work email at the link below.",
    );
  });

  it("names the claimed domain people can sign in with", () => {
    expect(defaultAnnouncement({ invitedCount: 14, emailDomain: "acme.com" })).toBe(
      "Hi everyone, we're moving from Slack to Reintersect. From now on we'll talk there, and our channels are already set up as circles. Check your work email for your invite, or sign in with your @acme.com email at the link below.",
    );
    expect(defaultAnnouncement({ invitedCount: 0, emailDomain: "acme.com" })).toBe(
      "Hi everyone, we're moving from Slack to Reintersect. From now on we'll talk there, and our channels are already set up as circles. Sign in with your @acme.com email at the link below.",
    );
  });
});
