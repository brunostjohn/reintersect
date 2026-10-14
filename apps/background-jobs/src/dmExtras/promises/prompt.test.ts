import { describe, expect, it } from "@effect/vitest";
import { promisePrompt } from "./prompt.ts";
import { ASK, CHANGE, LEE, PROMISE, promptInput, RELEASE, STORED, target } from "./testFixtures.ts";

describe("promisePrompt", () => {
  it("marks targets and context and shows local times", () => {
    const prompt = promisePrompt(
      promptInput({ targets: [{ ...target(PROMISE), context: [ASK] }] }),
    );

    expect(prompt).toContain("a direct conversation between two people");
    expect(prompt).toContain("Target 1");
    expect(prompt).toContain("[m1]");
    expect(prompt).toContain(
      "[m2] Mon 2026-10-12 10:01 Kai (mem_kai): I'll send the contract by Friday",
    );
    expect(prompt).toContain("- Kai (mem_kai), time zone Europe/Dublin");
    expect(prompt).toContain("- Ana (mem_ana), time zone UTC");
    expect(prompt).not.toContain("Open promises");
    expect(prompt).not.toContain("can change:");
  });

  it("lists open promises by alias and name, and says which a target may change", () => {
    const prompt = promisePrompt(
      promptInput({ targets: [target(CHANGE, { canChange: ["P1"] })], openPromises: [STORED] }),
    );

    expect(prompt).toContain(
      '- P1: Kai to Ana, said Mon 2026-10-12 09:00: "Send the contract to Ana", due Fri 2026-10-16 17:00',
    );
    expect(prompt).toContain("  can change: P1");
    expect(prompt).not.toContain("can release:");
  });

  it("says which open promises a target may release", () => {
    const prompt = promisePrompt(
      promptInput({ targets: [target(RELEASE, { canRelease: ["P1"] })], openPromises: [STORED] }),
    );

    expect(prompt).toContain("  can release: P1");
    expect(prompt).not.toContain("can change:");
  });

  it("names nobody it has no name for, and says when there is no due date", () => {
    const prompt = promisePrompt(
      promptInput({
        targets: [target(CHANGE, { canChange: ["P1"] })],
        openPromises: [{ ...STORED, counterpartIds: [LEE], dueAt: null }],
      }),
    );

    expect(prompt).toContain(
      '- P1: Kai, said Mon 2026-10-12 09:00: "Send the contract to Ana", no due date',
    );
    expect(prompt).not.toContain(LEE);
  });
});
