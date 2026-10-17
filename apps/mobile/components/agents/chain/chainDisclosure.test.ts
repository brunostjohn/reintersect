/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import {
  chainDisclosureKey,
  isExpired,
  readDisclosure,
  resolveOpen,
  writeDisclosure,
} from "./chainDisclosure";

describe("resolveOpen", () => {
  it("opens a running chain and collapses a finished one by default", () => {
    expect(resolveOpen(undefined, true)).toBe(true);
    expect(resolveOpen(undefined, false)).toBe(false);
  });

  it("keeps a choice made after the chain finished", () => {
    expect(resolveOpen({ open: true, whileActive: false }, false)).toBe(true);
  });

  it("keeps a choice made while running only until the chain finishes", () => {
    const collapsedWhileRunning = { open: false, whileActive: true };

    expect(resolveOpen(collapsedWhileRunning, true)).toBe(false);
    expect(isExpired(collapsedWhileRunning, false)).toBe(true);
    expect(resolveOpen(collapsedWhileRunning, false)).toBe(false);
    expect(resolveOpen({ open: true, whileActive: true }, false)).toBe(false);
  });
});

describe("disclosure store", () => {
  it("remembers a choice by conversation and chain until it is cleared", () => {
    const key = chainDisclosureKey("conversation-1", "message-1:3");

    writeDisclosure(key, { open: true, whileActive: false });
    expect(readDisclosure(key)).toEqual({ open: true, whileActive: false });

    writeDisclosure(key, undefined);
    expect(readDisclosure(key)).toBeUndefined();
  });
});
