/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { stickAllowed } from "./chatStick";

const scrolledUp = { dragging: false, landing: false, endProven: true, listFollows: false };

describe("stickAllowed", () => {
  it("jumps an own send to the newest row from beyond the list's follow threshold", () => {
    expect(stickAllowed(scrolledUp)).toBe(true);
  });

  it("leaves an own send near the end to the list's own follow, so only one scroll runs", () => {
    expect(stickAllowed({ ...scrolledUp, listFollows: true })).toBe(false);
  });

  it("never moves the list under a finger, during a landing, or before the newest page is loaded", () => {
    expect(stickAllowed({ ...scrolledUp, dragging: true })).toBe(false);
    expect(stickAllowed({ ...scrolledUp, landing: true })).toBe(false);
    expect(stickAllowed({ ...scrolledUp, endProven: false })).toBe(false);
  });
});
