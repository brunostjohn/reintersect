import { describe, expect, it } from "vitest";
import { midSentence } from "#agentTranscript/midSentence";

describe("midSentence", () => {
  it("lowercases the capital a model writes at the start of a sentence", () => {
    expect(midSentence("List my assigned Linear issues, limit 3")).toBe(
      "list my assigned Linear issues, limit 3",
    );
  });

  it("lowercases a one-letter opening word", () => {
    expect(midSentence("A quick check of the launch notes")).toBe(
      "a quick check of the launch notes",
    );
  });

  it.each([
    "GitHub pull requests waiting on me",
    "PostHog events from last week",
    "PR reviews assigned to me",
    "API keys for the workspace",
    "iOS crash reports",
  ])("keeps %s as written because its first word is a name or an acronym", (text) => {
    expect(midSentence(text)).toBe(text);
  });

  it("keeps the first person pronoun", () => {
    expect(midSentence("I want my open issues")).toBe("I want my open issues");
    expect(midSentence("I'm looking for the launch doc")).toBe("I'm looking for the launch doc");
  });

  it("keeps a first word that names a known app", () => {
    expect(midSentence("Linear issues assigned to me", ["linear"])).toBe(
      "Linear issues assigned to me",
    );
    expect(midSentence("Linear's open issues", ["linear"])).toBe("Linear's open issues");
  });

  it("matches app names without their separators or case", () => {
    expect(midSentence("Googlecalendar events for Friday", ["google_calendar"])).toBe(
      "Googlecalendar events for Friday",
    );
  });

  it("lowercases a verb that only begins an app name", () => {
    expect(midSentence("Post a message to the channel", ["posthog"])).toBe(
      "post a message to the channel",
    );
  });

  it("leaves text that already reads mid-sentence alone", () => {
    expect(midSentence("find the launch checklist")).toBe("find the launch checklist");
    expect(midSentence("3 most recent issues")).toBe("3 most recent issues");
    expect(midSentence("")).toBe("");
  });
});
