/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { createPersonSeeds } from "./dmPersonSeeds";

interface Person {
  readonly id: string;
  readonly name: string;
}

const AUSTIN: Person = { id: "member-austin", name: "Austin Powers" };

const MIRA: Person = { id: "member-mira", name: "Mira" };

describe("createPersonSeeds", () => {
  it("knows nobody before the first people list arrives", () => {
    const seeds = createPersonSeeds<Person>();

    expect(seeds.get(AUSTIN.id)).toBeUndefined();
  });

  it("returns the last row seen for a person", () => {
    const seeds = createPersonSeeds<Person>();
    const renamed = { ...AUSTIN, name: "Austin D. Powers" };

    seeds.remember({ people: [AUSTIN, MIRA], complete: true });
    seeds.remember({ people: [renamed, MIRA], complete: true });

    expect(seeds.get(AUSTIN.id)).toBe(renamed);
    expect(seeds.get(MIRA.id)).toBe(MIRA);
  });

  it("keeps known people while the list is still syncing", () => {
    const seeds = createPersonSeeds<Person>();

    seeds.remember({ people: [AUSTIN, MIRA], complete: true });
    seeds.remember({ people: [], complete: false });
    seeds.remember({ people: [MIRA], complete: false });

    expect(seeds.get(AUSTIN.id)).toBe(AUSTIN);
    expect(seeds.get(MIRA.id)).toBe(MIRA);
  });

  it("forgets people missing from a complete list", () => {
    const seeds = createPersonSeeds<Person>();

    seeds.remember({ people: [AUSTIN, MIRA], complete: false });
    seeds.remember({ people: [MIRA], complete: true });

    expect(seeds.get(AUSTIN.id)).toBeUndefined();
    expect(seeds.get(MIRA.id)).toBe(MIRA);
  });
});
