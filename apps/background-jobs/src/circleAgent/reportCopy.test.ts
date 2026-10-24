import type { CircleAgentRunReportOutcome } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { proseViolations } from "#voice/check";
import { runReportFallbackLine, STEER_FAILED_LINE, STEER_UNCONFIRMED_LINE } from "./copy";
import {
  CHECK_BACK_FAILED_LINE,
  CHECK_BACK_UNCONFIRMED_LINE,
  NOTE_FAILED_LINE,
  NOTE_UNCONFIRMED_LINE,
  PIN_FAILED_LINE,
  PIN_UNCONFIRMED_LINE,
  ROUTINE_FAILED_LINE,
  ROUTINE_UNCONFIRMED_LINE,
  STATUS_FAILED_LINE,
  STATUS_UNCONFIRMED_LINE,
  WATCH_FAILED_LINE,
  WATCH_UNCONFIRMED_LINE,
} from "./reportCopy";

const RUN = { task: "Stripe webhook retries", link: "https://app.reintersect.com/agents/run-1" };

const withoutFinalMessage = (outcome: CircleAgentRunReportOutcome) =>
  runReportFallbackLine({ ...RUN, outcome, finalMessage: Option.none() })
    .map(({ text }) => text ?? "")
    .join("");

const LINES = [
  PIN_FAILED_LINE,
  PIN_UNCONFIRMED_LINE,
  CHECK_BACK_FAILED_LINE,
  CHECK_BACK_UNCONFIRMED_LINE,
  NOTE_FAILED_LINE,
  NOTE_UNCONFIRMED_LINE,
  ROUTINE_FAILED_LINE,
  ROUTINE_UNCONFIRMED_LINE,
  WATCH_FAILED_LINE,
  WATCH_UNCONFIRMED_LINE,
  STEER_FAILED_LINE,
  STEER_UNCONFIRMED_LINE,
  STATUS_FAILED_LINE,
  STATUS_UNCONFIRMED_LINE,
  withoutFinalMessage("complete"),
  withoutFinalMessage("failed"),
  withoutFinalMessage("undeclared"),
];

describe("report copy", () => {
  it.each(LINES)("passes the voice rules: %s", (line) => {
    expect(proseViolations(line, { emojiCap: 0 })).toEqual([]);
  });

  it("never points at a final message the run didn't leave", () => {
    expect(withoutFinalMessage("complete")).toBe("The run on Stripe webhook retries finished.");
    expect(withoutFinalMessage("failed")).toBe(
      "The run on Stripe webhook retries couldn't finish.",
    );
    expect(withoutFinalMessage("undeclared")).toBe(
      "The run on Stripe webhook retries stopped without saying it was done.",
    );
    expect(withoutFinalMessage("waiting")).toBe(
      "The run on Stripe webhook retries is waiting on an answer before it can go on.",
    );
  });
});
