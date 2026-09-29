import { describe, expect, it } from "@effect/vitest";
import { proseViolations } from "#voice/check";
import {
  CHECK_BACK_FAILED_LINE,
  CHECK_BACK_SET_LINE,
  CHECK_BACK_UNCONFIRMED_LINE,
  checkBackSetLine,
  PIN_FAILED_LINE,
  PIN_UNCONFIRMED_LINE,
  pinnedLine,
} from "./reportCopy";

const LINES = [
  pinnedLine("Rollback runbook"),
  PIN_FAILED_LINE,
  PIN_UNCONFIRMED_LINE,
  checkBackSetLine("Friday 2 October 2026 at 09:00"),
  CHECK_BACK_SET_LINE,
  CHECK_BACK_FAILED_LINE,
  CHECK_BACK_UNCONFIRMED_LINE,
];

describe("report copy", () => {
  it.each(LINES)("passes the voice rules: %s", (line) => {
    expect(proseViolations(line, { emojiCap: 0 })).toEqual([]);
  });
});
