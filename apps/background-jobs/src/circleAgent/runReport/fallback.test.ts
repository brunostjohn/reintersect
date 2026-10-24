import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  runNeedsYouLine,
  runReportFallbackLine,
  runSteerNoteLine,
  runSteerNoteText,
} from "#circleAgent/copy";
import { CircleAgentChoice } from "#circleAgent/outcomeTools";
import { CircleAgentTurnEnding } from "#circleAgent/turnOutcomeTypes";
import { planTurn } from "#circleAgent/turnPlan";
import { proseViolations } from "#voice/check";
import { runAttentionFooter } from "./footer";

const facts = {
  trigger: "runReport" as const,
  memberSubscription: false,
  changed: false,
  decisions: true,
  request: "",
  threadRootId: "run-message-1",
};

const RUN = { task: "Stripe webhook retries", link: "https://app.reintersect.com/agents/run-1" };

const FINAL_MESSAGE = Option.some("Added retries with backoff and opened a pull request.");

const textOf = (nodes: ReadonlyArray<{ readonly text?: string }>) =>
  nodes.map(({ text }) => text ?? "").join("");

describe("run report fallback", () => {
  it.each([
    CircleAgentTurnEnding.ModelUnavailable({ reason: "pool_unavailable" }),
    CircleAgentTurnEnding.ModelFailed({ reason: "model_failed" }),
    CircleAgentTurnEnding.Exhausted(),
    CircleAgentTurnEnding.Silent(),
    CircleAgentTurnEnding.ThreadBusy(),
    CircleAgentTurnEnding.Moved({ chatId: "chat-1" }),
    CircleAgentTurnEnding.Recovered(),
  ])("posts the fixed report when the turn can't reply: %s", (ending) => {
    const plan = planTurn(ending, facts);

    expect(plan.outcome).toBe("report");
    expect(plan.step._tag).toBe("PostRunReport");
  });

  it("posts the model's report as an answer when it replies", () => {
    const plan = planTurn(
      CircleAgentTurnEnding.Chose({
        choice: CircleAgentChoice.Reply({ message: "The run fixed the retries." }),
      }),
      facts,
    );

    expect(plan.outcome).toBe("answer");
    expect(plan.step._tag).toBe("PostReply");
  });

  it("links the run's task in one line for every way a run ends", () => {
    const complete = runReportFallbackLine({
      ...RUN,
      outcome: "complete",
      finalMessage: FINAL_MESSAGE,
    });
    const waiting = runReportFallbackLine({
      ...RUN,
      outcome: "waiting",
      finalMessage: FINAL_MESSAGE,
    });

    expect(textOf(complete)).toBe(
      "The run on Stripe webhook retries finished. Its final message has the details.",
    );
    expect(complete).toContainEqual(
      expect.objectContaining({
        text: "Stripe webhook retries",
        marks: [{ type: "link", attrs: { href: RUN.link } }],
      }),
    );
    expect(textOf(waiting)).toBe(
      "The run on Stripe webhook retries is waiting on an answer before it can go on.",
    );
  });

  it("brings the starter in only when the run failed or waits on people", () => {
    const starter = { memberId: "member-maya", name: "Maya" };
    const report = (outcome: "complete" | "failed" | "waiting" | "undeclared") =>
      Option.some({
        runId: "run-1",
        link: RUN.link,
        task: RUN.task,
        brief: Option.none(),
        outcome,
        outcomeSentence: Option.none(),
        finalMessage: Option.none(),
        changes: [],
        referenced: [],
        waitingOn: [],
        starter,
      });

    expect(runAttentionFooter(report("complete"))).toEqual([]);
    expect(runAttentionFooter(report("undeclared"))).toEqual([]);
    expect(runAttentionFooter(report("failed"))).toHaveLength(1);
    expect(runAttentionFooter(report("waiting"))).toHaveLength(1);
    expect(runNeedsYouLine({ id: "member-maya", name: "Maya" })[0]).toMatchObject({
      type: "mention",
    });
  });

  it("names the run and what happens next in the steer note", () => {
    expect(textOf(runSteerNoteLine({ ...RUN, teammate: Option.none() }))).toBe(
      "The run on Stripe webhook retries will take this into account before its next step.",
    );
    expect(runSteerNoteText({ ...RUN, teammate: Option.some("Maya") })).toBe(
      "Shared with the run on Stripe webhook retries as input from Maya. It'll weigh this before its next step.",
    );
  });

  it.each([
    runSteerNoteText({ ...RUN, teammate: Option.none() }),
    runSteerNoteText({ ...RUN, teammate: Option.some("Maya") }),
    textOf(runReportFallbackLine({ ...RUN, outcome: "failed", finalMessage: FINAL_MESSAGE })),
    textOf(runReportFallbackLine({ ...RUN, outcome: "undeclared", finalMessage: FINAL_MESSAGE })),
  ])("passes the voice rules: %s", (line) => {
    expect(proseViolations(line, { emojiCap: 0 })).toEqual([]);
  });
});
