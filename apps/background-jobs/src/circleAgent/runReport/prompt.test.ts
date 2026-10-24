import type { CircleAgentRunReport } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { runReportSection } from "#circleAgent/promptModes";
import { runMaterialBody } from "./prompt";

const CHANGED = "What it changed, from its records:";

const REFERENCED = "What it looked at or linked, not changes it made:";

const run = (overrides: Partial<CircleAgentRunReport> = {}): CircleAgentRunReport => ({
  runId: "run-1",
  link: "https://app.reintersect.com/agents/run-1",
  task: "Stripe webhook retries",
  brief: Option.none(),
  outcome: "complete",
  outcomeSentence: Option.none(),
  finalMessage: Option.some("Opened a draft pull request."),
  changes: [],
  referenced: [],
  waitingOn: [],
  starter: { memberId: "member-ines", name: "Ines" },
  ...overrides,
});

const sectionOf = (body: string, heading: string) =>
  body.slice(body.indexOf(heading)).split("\n\n")[0] ?? "";

describe("runMaterialBody", () => {
  it("lists what the run changed apart from what it only looked at or linked", () => {
    const body = runMaterialBody(
      run({
        changes: [
          {
            kind: "pull_request",
            title: "harbor/payments-api#412",
            url: "https://github.com/harbor/payments-api/pull/412",
            state: Option.some("open"),
          },
        ],
        referenced: [
          {
            kind: "issue",
            title: "Webhook retries",
            url: "https://linear.app/harbor/issue/PAY-12",
            state: Option.none(),
          },
        ],
      }),
    );
    const changed = sectionOf(body, CHANGED);
    const referenced = sectionOf(body, REFERENCED);

    expect(changed).toContain("https://github.com/harbor/payments-api/pull/412");
    expect(changed).not.toContain("https://linear.app/harbor/issue/PAY-12");
    expect(referenced).toContain("https://linear.app/harbor/issue/PAY-12");
    expect(referenced).not.toContain("https://github.com/harbor/payments-api/pull/412");
  });

  it("says plainly when there are no changes or links on record", () => {
    const body = runMaterialBody(run());

    expect(sectionOf(body, CHANGED)).toContain("No pull requests on record.");
    expect(sectionOf(body, REFERENCED)).toContain("Nothing.");
  });
});

describe("runReportSection", () => {
  it("takes changes only from the changed list and never claims what it only cited", () => {
    const section = runReportSection("Ines");

    expect(section).toContain("using only the items listed under what it changed");
    expect(section).toContain("never as changes it made");
    expect(section).toContain("never claim the run did something they don't show");
  });
});
