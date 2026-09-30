import { describe, expect, it } from "vitest";
import { guestEnterMessage } from "./guestEnterMessage";

describe("guestEnterMessage", () => {
  it.each([
    [{ kind: "nameInvalid", reason: "url" }, "Use a plain name without links."],
    [
      { kind: "nameInvalid", reason: "taken" },
      "That name belongs to someone in this call's circle. Use a different one.",
    ],
    [{ kind: "notJoinable", reason: "guestsFull" }, "The call is full."],
    [{ kind: "notJoinable", reason: "full" }, "The call is full."],
    [{ kind: "notJoinable", reason: "ended" }, "This link doesn't work anymore."],
    [{ kind: "notJoinable", reason: "cancelled" }, "This link doesn't work anymore."],
    [{ kind: "linkInvalid", reason: "unknown" }, "This link doesn't work anymore."],
    [{ kind: "notJoinable", reason: "tooEarly" }, "Couldn't join the call. Try again."],
    [{ kind: "unavailable" }, "Couldn't join the call. Try again."],
    [null, "Couldn't join the call. Try again."],
  ])("maps %j", (failure, message) => {
    expect(guestEnterMessage(failure)).toBe(message);
  });
});
