import { describe, expect, it } from "@effect/vitest";
import { proseViolations } from "#voice/check";
import {
  CHECK_BACK_FAILED_LINE,
  CHECK_BACK_UNCONFIRMED_LINE,
  PIN_FAILED_LINE,
  PIN_UNCONFIRMED_LINE,
} from "./reportCopy";

const LINES = [
  PIN_FAILED_LINE,
  PIN_UNCONFIRMED_LINE,
  CHECK_BACK_FAILED_LINE,
  CHECK_BACK_UNCONFIRMED_LINE,
];

describe("report copy", () => {
  it.each(LINES)("passes the voice rules: %s", (line) => {
    expect(proseViolations(line, { emojiCap: 0 })).toEqual([]);
  });
});
