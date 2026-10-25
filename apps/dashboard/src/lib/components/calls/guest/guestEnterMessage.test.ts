import { describe, expect, it } from "vitest";
import { guestEnterMessage } from "./guestEnterMessage";

describe("guestEnterMessage", () => {
  it.each([
    [{ kind: "nameInvalid", reason: "url" }, "Use a plain name without links."],
    [
      { kind: "nameInvalid", reason: "taken" },
      "That name belongs to someone in this meeting's circle. Use a different one.",
    ],
    [{ kind: "notJoinable", reason: "guestsFull" }, "The meeting is full."],
    [{ kind: "notJoinable", reason: "full" }, "The meeting is full."],
    [{ kind: "notJoinable", reason: "ended" }, "This link doesn't work anymore."],
    [{ kind: "notJoinable", reason: "cancelled" }, "This link doesn't work anymore."],
    [{ kind: "linkInvalid", reason: "unknown" }, "This link doesn't work anymore."],
    [{ kind: "notJoinable", reason: "tooEarly" }, "Couldn't join the meeting. Try again."],
    [{ kind: "unavailable" }, "Couldn't join the meeting. Try again."],
    [null, "Couldn't join the meeting. Try again."],
  ])("maps %j", (failure, message) => {
    expect(guestEnterMessage(failure)).toBe(message);
  });
});
