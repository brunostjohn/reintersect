/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { createUlid } from "@reintersect/database/ulid";
import { sendTimeAfter } from "./sendClock";

const NOW = Date.parse("2026-10-14T09:00:00.000Z");

describe("sendTimeAfter", () => {
  it("keeps the device time when it is already after the newest stream entry", () => {
    expect(sendTimeAfter({ at: NOW, after: [createUlid(NOW - 5000)] })).toBe(NOW);
  });

  it("moves a send from a lagging clock just past the newest entry, like the server does", () => {
    expect(sendTimeAfter({ at: NOW, after: [createUlid(NOW + 800), null] })).toBe(NOW + 801);
  });

  it("ignores missing and non-ULID ids", () => {
    expect(sendTimeAfter({ at: NOW, after: [undefined, null, "not-a-ulid"] })).toBe(NOW);
  });
});
