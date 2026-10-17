/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { Duration } from "effect";
import { LINE_PENDING_WINDOW, linePending, pendingLineDeadline } from "./linePending";

const AT = Date.parse("2026-10-12T09:00:00.000Z");

const WINDOW_MS = Duration.toMillis(LINE_PENDING_WINDOW);

describe("pendingLineDeadline", () => {
  it("ends the wait one window after the conversation starts", () => {
    expect(pendingLineDeadline({ whereStands: null, createdAt: AT })).toBe(AT + WINDOW_MS);
    expect(pendingLineDeadline({ whereStands: " ", createdAt: AT })).toBe(AT + WINDOW_MS);
  });

  it("has nothing to wait for once the line is written", () => {
    expect(pendingLineDeadline({ whereStands: "Kai owns the fix.", createdAt: AT })).toBeNull();
  });
});

describe("linePending", () => {
  it("covers the card refresh's longest wait with room to spare", () => {
    expect(WINDOW_MS).toBeGreaterThan(Duration.toMillis(Duration.seconds(90)));
  });

  it("holds up to the deadline and not past it", () => {
    const row = { whereStands: null, createdAt: AT };

    expect(linePending(row, AT + WINDOW_MS - 1)).toBe(true);
    expect(linePending(row, AT + WINDOW_MS)).toBe(false);
  });
});
