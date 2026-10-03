import type { ChannelEvidence } from "./types";
import { describe, expect, it } from "vitest";
import { destinationLabel, evidenceLine, reviewLine, skipReasonLabel } from "./evidenceCopy";

const circleName = (key: string) => (key === "platform" ? "Platform" : "Design");

describe("evidenceLine", () => {
  it("names the people a placed channel shares with its circle", () => {
    expect(
      evidenceLine(
        { kind: "sharedPeople", shared: 5, total: 6, circleKey: "platform" },
        circleName,
      ),
    ).toBe("Shares 5 of 6 people with Platform");
  });

  it("points at the shared name prefix", () => {
    expect(evidenceLine({ kind: "namePrefix", prefix: "platform" }, circleName)).toBe(
      "Named like #platform-",
    );
  });

  it("never leaves a placed channel without a reason", () => {
    expect(evidenceLine({ kind: "none" }, circleName)).toBe("Closest match among your circles");
  });

  it("names the apps whose messages fill a feed", () => {
    expect(evidenceLine({ kind: "apps", names: [] }, circleName)).toBe("Messages from apps");
    expect(evidenceLine({ kind: "apps", names: ["GitHub"] }, circleName)).toBe(
      "Messages from GitHub",
    );
    expect(evidenceLine({ kind: "apps", names: ["GitHub", "Sentry"] }, circleName)).toBe(
      "Messages from GitHub and Sentry",
    );
    expect(evidenceLine({ kind: "apps", names: ["GitHub", "Sentry", "Linear"] }, circleName)).toBe(
      "Messages from GitHub, Sentry and 1 more app",
    );
    expect(
      evidenceLine({ kind: "apps", names: ["GitHub", "Sentry", "Linear", "Jira"] }, circleName),
    ).toBe("Messages from GitHub, Sentry and 2 more apps");
  });

  it("says when people write in a channel left out as a feed", () => {
    expect(evidenceLine({ kind: "people" }, circleName)).toBe("People write here too");
  });

  it("dates the last message of an inactive channel", () => {
    const year = new Date().getFullYear();

    expect(
      evidenceLine({ kind: "lastMessage", at: Date.UTC(year, 2, 14, 12) }, circleName),
    ).toMatch(/^Last message .*14/);
    expect(
      evidenceLine({ kind: "noMessagesSince", since: Date.UTC(2020, 2, 14, 12) }, circleName),
    ).toMatch(/^No messages since .*2020/);
  });

  it("states the settled reasons plainly", () => {
    expect(evidenceLine({ kind: "archived" }, circleName)).toBe("Archived in Slack");
    expect(evidenceLine({ kind: "empty" }, circleName)).toBe("No one active");
    expect(evidenceLine({ kind: "user" }, circleName)).toBe("Left out by you");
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
    expect(skipReasonLabel("archived", 90)).toBe("Archived in Slack");
    expect(skipReasonLabel("empty", 90)).toBe("No one active");
    expect(skipReasonLabel("botFeed", 90)).toBe("App feeds");
    expect(skipReasonLabel("inactive", 90)).toBe("No messages in 90 days");
    expect(skipReasonLabel("user", 90)).toBe("Left out by you");
  });
});

describe("destinationLabel", () => {
  it("labels each destination", () => {
    expect(
      destinationLabel({
        placement: { kind: "circle", key: "platform" },
        circle: "Platform",
        included: true,
      }),
    ).toBe("In Platform");
    expect(
      destinationLabel({
        placement: { kind: "fold", key: "platform" },
        circle: "Platform",
        included: true,
      }),
    ).toBe("One conversation in Platform");
    expect(
      destinationLabel({
        placement: { kind: "circle", key: "platform" },
        circle: "Platform",
        included: false,
      }),
    ).toBe("Stays in Slack with Platform");
    expect(
      destinationLabel({
        placement: { kind: "skipped", reason: "archived" },
        circle: "",
        included: false,
      }),
    ).toBe("Stays in Slack");
  });
});
