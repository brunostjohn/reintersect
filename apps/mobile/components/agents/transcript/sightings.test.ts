/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { createSightings } from "./sightings";

describe("createSightings", () => {
  it("reports a key as new only the first time it is seen", () => {
    const sightings = createSightings();

    expect(sightings.first("message-1:0/0")).toBe(true);
    expect(sightings.first("message-1:0/0")).toBe(false);
    expect(sightings.has("message-1:0/0")).toBe(true);
  });

  it("remembers marked keys without reporting them", () => {
    const sightings = createSightings();

    sightings.mark("chain");
    expect(sightings.has("chain")).toBe(true);
    expect(sightings.first("chain")).toBe(false);
  });

  it("forgets the oldest key past its limit", () => {
    const sightings = createSightings(2);

    sightings.first("a");
    sightings.first("b");
    sightings.first("c");

    expect(sightings.has("a")).toBe(false);
    expect(sightings.has("b")).toBe(true);
    expect(sightings.has("c")).toBe(true);
  });
});
