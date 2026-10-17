/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { Option } from "effect";
import { createSentLedger } from "./chatSends";

const MEMORY_MS = 1000;

describe("sent ledger", () => {
  it("remembers a message this device sent", () => {
    const ledger = createSentLedger(MEMORY_MS);

    ledger.note("m1", 100);

    expect(ledger.sentAt("m1")).toStrictEqual(Option.some(100));
    expect(Option.isNone(ledger.sentAt("m2"))).toBe(true);
  });

  it("forgets sends older than its memory when a new one is noted", () => {
    const ledger = createSentLedger(MEMORY_MS);

    ledger.note("old", 0);
    ledger.note("new", MEMORY_MS + 1);

    expect(Option.isNone(ledger.sentAt("old"))).toBe(true);
    expect(Option.isSome(ledger.sentAt("new"))).toBe(true);
  });

  it("tells subscribers about each send until they unsubscribe", () => {
    const ledger = createSentLedger(MEMORY_MS);
    const heard: string[] = [];
    const stop = ledger.subscribe((messageId) => heard.push(messageId));

    ledger.note("a", 1);
    stop();
    ledger.note("b", 2);

    expect(heard).toStrictEqual(["a"]);
  });
});
