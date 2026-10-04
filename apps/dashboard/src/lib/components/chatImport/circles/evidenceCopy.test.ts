import type { ChannelEvidence, ShownSkipReason } from "./types";
import { describe, expect, it } from "vitest";
import { destinationLabel, evidenceLine, reviewLine, skipReasonLabel } from "./evidenceCopy";
import { SOURCE_COPY } from "./sourceCopy";

const circleName = (key: string) => (key === "platform" ? "Platform" : "Design");

const slackLine = (evidence: ChannelEvidence) =>
  evidenceLine({ evidence, circleName, copy: SOURCE_COPY.slack });

const discordLine = (evidence: ChannelEvidence) =>
  evidenceLine({ evidence, circleName, copy: SOURCE_COPY.discord });

const slackReason = (reason: ShownSkipReason) =>
  skipReasonLabel({ reason, windowDays: 90, copy: SOURCE_COPY.slack });

describe("evidenceLine", () => {
  it("names the people a placed channel shares with its circle", () => {
    expect(slackLine({ kind: "sharedPeople", shared: 5, total: 6, circleKey: "platform" })).toBe(
      "Shares 5 of 6 people with Platform",
    );
  });

  it("points at the shared name prefix", () => {
    expect(slackLine({ kind: "namePrefix", prefix: "platform" })).toBe("Named like #platform-");
  });

  it("never leaves a placed channel without a reason", () => {
    expect(slackLine({ kind: "none" })).toBe("Closest match among your circles");
  });

  it("names the apps whose messages fill a feed", () => {
    expect(slackLine({ kind: "apps", names: [] })).toBe("Messages from apps");
    expect(slackLine({ kind: "apps", names: ["GitHub"] })).toBe("Messages from GitHub");
    expect(slackLine({ kind: "apps", names: ["GitHub", "Sentry"] })).toBe(
      "Messages from GitHub and Sentry",
    );
    expect(slackLine({ kind: "apps", names: ["GitHub", "Sentry", "Linear"] })).toBe(
      "Messages from GitHub, Sentry and 1 more app",
    );
    expect(slackLine({ kind: "apps", names: ["GitHub", "Sentry", "Linear", "Jira"] })).toBe(
      "Messages from GitHub, Sentry and 2 more apps",
    );
  });

  it("says when people write in a channel left out as a feed", () => {
    expect(slackLine({ kind: "people" })).toBe("People write here too");
  });

  it("dates the last message of an inactive channel", () => {
    const year = new Date().getFullYear();

    expect(slackLine({ kind: "lastMessage", at: Date.UTC(year, 2, 14, 12) })).toMatch(
      /^Last message .*14/,
    );
    expect(slackLine({ kind: "noMessagesSince", since: Date.UTC(2020, 2, 14, 12) })).toMatch(
      /^No messages since .*2020/,
    );
  });

  it("states the settled reasons plainly", () => {
    expect(slackLine({ kind: "archived" })).toBe("Archived in Slack");
    expect(slackLine({ kind: "empty" })).toBe("No one active");
    expect(slackLine({ kind: "user" })).toBe("Left out by you");
  });
});

describe("reviewLine", () => {
  const SHARED = { kind: "sharedPeople", shared: 5, total: 6, circleKey: "platform" } as const;
  const SHARED_ONE = { kind: "sharedPeople", shared: 1, total: 1, circleKey: "platform" } as const;
  const PREFIX = { kind: "namePrefix", prefix: "platform" } as const;
  const NONE = { kind: "none" } as const;

  it("says where a flagged channel is and why", () => {
    const line = (evidence: ChannelEvidence) =>
      reviewLine({ evidence, circle: "Platform", kind: "circle" });

    expect(line(SHARED)).toBe("In Platform because it shares 5 of its 6 people");
    expect(line(SHARED_ONE)).toBe("In Platform because it shares 1 of its 1 person");
    expect(line(PREFIX)).toBe("In Platform because it's named like #platform-");
    expect(line(NONE)).toBe("In Platform as its closest match");
  });

  it("says a flagged fold becomes one conversation and why", () => {
    const line = (evidence: ChannelEvidence) =>
      reviewLine({ evidence, circle: "Platform", kind: "fold" });

    expect(line(SHARED)).toBe("One conversation in Platform because it shares 5 of its 6 people");
    expect(line(SHARED_ONE)).toBe(
      "One conversation in Platform because it shares 1 of its 1 person",
    );
    expect(line(PREFIX)).toBe("One conversation in Platform because it's named like #platform-");
    expect(line(NONE)).toBe("One conversation in Platform as its closest match");
  });
});

describe("skipReasonLabel", () => {
  it("labels every reason a channel stays in Slack", () => {
    expect(slackReason("archived")).toBe("Archived in Slack");
    expect(slackReason("empty")).toBe("No one active");
    expect(slackReason("botFeed")).toBe("App feeds");
    expect(slackReason("inactive")).toBe("No messages in 90 days");
    expect(slackReason("user")).toBe("Left out by you");
  });
});

describe("destinationLabel", () => {
  it("labels each destination", () => {
    expect(
      destinationLabel({
        placement: { kind: "circle", key: "platform" },
        circle: "Platform",
        included: true,
        copy: SOURCE_COPY.slack,
      }),
    ).toBe("In Platform");
    expect(
      destinationLabel({
        placement: { kind: "fold", key: "platform" },
        circle: "Platform",
        included: true,
        copy: SOURCE_COPY.slack,
      }),
    ).toBe("One conversation in Platform");
    expect(
      destinationLabel({
        placement: { kind: "circle", key: "platform" },
        circle: "Platform",
        included: false,
        copy: SOURCE_COPY.slack,
      }),
    ).toBe("Stays in Slack with Platform");
    expect(
      destinationLabel({
        placement: { kind: "skipped", reason: "archived" },
        circle: "",
        included: false,
        copy: SOURCE_COPY.slack,
      }),
    ).toBe("Stays in Slack");
  });

  it("names Discord where the channel stays", () => {
    expect(
      destinationLabel({
        placement: { kind: "skipped", reason: "user" },
        circle: "",
        included: false,
        copy: SOURCE_COPY.discord,
      }),
    ).toBe("Stays in Discord");
    expect(
      destinationLabel({
        placement: { kind: "circle", key: "platform" },
        circle: "Platform",
        included: false,
        copy: SOURCE_COPY.discord,
      }),
    ).toBe("Stays in Discord with Platform");
  });
});

describe("Discord evidence", () => {
  it("says Discord where the reason names the source", () => {
    expect(discordLine({ kind: "everyoneChannel" })).toBe("Your server's main channel");
    expect(discordLine({ kind: "archived" })).toBe("Archived in Discord");
    expect(discordLine({ kind: "people" })).toBe("People write here too");
    expect(skipReasonLabel({ reason: "archived", windowDays: 30, copy: SOURCE_COPY.discord })).toBe(
      "Archived in Discord",
    );
  });
});
